// Attribute escaping and source restrictions of ::figure, ::image and ::frame.
import {expect, test} from 'bun:test';
import {render, type RenderOptions} from '../src/lib/markdown';

const loaded: string[] = [];
const options: RenderOptions = {href: (u) => u, diagram: (name) => { loaded.push(name); return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>'; }};
const ALT = 'a long enough alternative text';

test('a double quote in a figure, image or frame source cannot close the attribute', () => {
  const evil = '/x.png" onerror="alert(1)';
  // \S+ stops at spaces, so the quote has to be written without one
  for (const md of [`::figure /a"onerror="x.png | ${ALT} | cap`, `::image /a"onerror="x.png | ${ALT} | cap`, `::frame /a"onerror="x | a title`]) {
    const html = render(md, options);
    expect(html, md).not.toMatch(/"onerror="/);
    expect(html, md).toContain('&quot;onerror=&quot;');
  }
  expect(evil).toContain('"');
});

test('a double quote in alt text and in a frame title is escaped too', () => {
  const html = render(`::figure /a.png | He said "hello" to the whole city | cap`, options);
  expect(html).toContain('alt="He said &quot;hello&quot; to the whole city"');
  expect(render('::frame /a | A "quoted" title', options)).toContain('title="A &quot;quoted&quot; title"');
});

test('a ::figure diagram name is a plain file name: no "..", no slash, no extension', () => {
  loaded.length = 0;
  for (const name of ['../secrets', '..', 'a/b', 'a\\b', '.hidden', 'x.svg', '-x', 'UPPER']) {
    expect(() => render(`::figure ${name} | ${ALT} | cap`, options), name).toThrow(/Invalid figure name/);
  }
  expect(loaded).toEqual([]);
  expect(render(`::figure butterfly-2 | ${ALT} | cap`, options)).toContain('<svg');
  expect(loaded).toEqual(['butterfly-2']);
});

test('a ::frame is limited to a page of this site: no other host, no protocol-relative or javascript: source', () => {
  expect(render('::frame /architecture/target-architecture.html?embed=1&theme=light | The diagram', options)).toContain('<iframe src="/architecture/target-architecture.html?embed=1&amp;theme=light"');
  for (const src of ['https://example.com/x', 'http://example.com/x', '//example.com/x', 'javascript:alert(1)', 'data:text/html,x']) {
    expect(() => render(`::frame ${src} | A title`, options), src).toThrow(/Invalid frame source/);
  }
});

test('a ::frame, its "Open full page" link, an image and a figure source all go through href(), so BASE_PATH prefixes them', () => {
  const based: RenderOptions = {...options, href: (u) => '/nito--zenin' + u};
  const frame = render('::frame /architecture/target-architecture.html?embed=1&theme=light | The diagram', based);
  expect(frame).toContain('<iframe src="/nito--zenin/architecture/target-architecture.html?embed=1&amp;theme=light"');
  expect(frame).toContain('<a href="/nito--zenin/architecture/target-architecture.html?embed=1&amp;theme=light">Open full page</a>');
  expect(render(`::image /figures/a.png | ${ALT} | cap`, based)).toContain('<img src="/nito--zenin/figures/a.png"');
  expect(render(`::figure /figures/a.png | ${ALT} | cap`, based)).toContain('<img src="/nito--zenin/figures/a.png"');
});
