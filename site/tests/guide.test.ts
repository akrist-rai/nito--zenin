import {expect, test} from 'bun:test';
import {getHome, getPages, getPage, SLUGS} from '../src/lib/content';
import {render, type RenderOptions} from '../src/lib/markdown';

test('The guide has a complete reading order and every article is reachable', () => {
  const pages = getPages();
  expect(pages.map((p) => p.slug)).toEqual(SLUGS);
  const home = getHome();
  const base = process.env.BASE_PATH || '';
  const byPath = new Map(pages.map((p) => [base + '/docs/' + p.slug + '/', p]));
  byPath.set(base + '/', home);
  for (const [i, page] of [home, ...pages].entries()) {
    expect(page.order).toBe(i);
    if (i) expect(home.html.includes(base + '/docs/' + page.slug + '/')).toBe(true);
    const markup = page.tldr + page.html;
    expect(markup).not.toMatch(/{{|::diagram|:::aside|undefined|\[\^/);
    for (const [, href] of markup.matchAll(/href="([^"]+)"/g)) {
      if (/^https?:/.test(href)) continue;
      if (href.startsWith(base + '/architecture/')) continue; // static asset copied from static/
      const [path, id] = href.split('#');
      const target = path ? byPath.get(path) : page;
      expect(target, href).toBeTruthy();
      if (id) expect(target!.html.includes('id="' + id + '"'), href).toBe(true);
    }
  }
  expect(getPage('../reference/articles/api')).toBeUndefined();
});

test('Generated links keep the deployment prefix and use a separate planner origin', () => {
  // content.ts reads these variables when it loads, so evaluate it fresh in a child process.
  const target = new URL('../src/lib/content.ts', import.meta.url).href;
  const script = `const site = await import(${JSON.stringify(target)});
    console.log(JSON.stringify({home: site.getHome().tldr, lab: site.getPage('route-lab').tldr}));`;
  const r = Bun.spawnSync([process.execPath, '-e', script], {
    env: {...process.env, BASE_PATH: '/guide', PLANNER_URL: 'https://example.org/traffic/'},
  });
  expect(r.exitCode, r.stderr.toString()).toBe(0);
  const links = JSON.parse(r.stdout.toString().trim().split('\n').pop()!);
  expect(links.home).toMatch(/href="\/guide\/docs\/findings\/"/);
  expect(links.lab).toMatch(/href="https:\/\/example.org\/traffic\/lab.html"/);
});

test('Invalid blocks and unsafe links fail the build with a useful error', () => {
  const options: RenderOptions = {href: (url) => url};
  expect(() => render('::diagram', options)).toThrow(/Unrecognised/);
  expect(() => render('[x](javascript:bad)', options)).toThrow(/Invalid article link/);
  expect(render('[x](https://example.org/?a=1&b=2)', options)).toMatch(/a=1&amp;b=2/);
});
