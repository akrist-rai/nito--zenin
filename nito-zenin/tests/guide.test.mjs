import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {getHome, getPages, getPage, SLUGS} from '../src/lib/content.ts';
import {render} from '../src/lib/markdown.ts';

test('The guide has a complete reading order and every article is reachable', () => {
  const pages = getPages();
  assert.deepEqual(pages.map(p => p.slug), SLUGS);
  const home = getHome();
  const base = process.env.NEXT_PUBLIC_BASE_PATH || '';
  const byPath = new Map(pages.map(p => [base + '/docs/' + p.slug + '/', p]));
  byPath.set(base + '/', home);
  for (const [i, page] of [home, ...pages].entries()) {
    assert.equal(page.order, i);
    if (i) assert.ok(home.html.includes(base + '/docs/' + page.slug + '/'));
    const markup = page.tldr + page.html;
    assert.doesNotMatch(markup, /{{|::diagram|:::aside|undefined|\[\^/);
    for (const [,href] of markup.matchAll(/href="([^"]+)"/g)) {
      if (/^https?:/.test(href)) continue;
      if (href.startsWith(base + '/architecture/')) continue; // static asset copied from public/
      const [path, id] = href.split('#');
      const target = path ? byPath.get(path) : page;
      assert.ok(target, href);
      if (id) assert.ok(target.html.includes('id="' + id + '"'), href);
    }
  }
  assert.equal(getPage('../reference/articles/api'), undefined);
});

test('Generated links keep the deployment prefix and use a separate planner origin', () => {
  // content.ts reads these variables when it loads, so evaluate it fresh in a child process.
  const target = new URL('../src/lib/content.ts', import.meta.url).href;
  const script = `const loaded = await import(${JSON.stringify(target)});
    const site = typeof loaded.getHome === 'function' ? loaded : loaded.default;
    console.log(JSON.stringify({home: site.getHome().tldr, lab: site.getPage('route-lab').tldr}));`;
  const out = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
    env: {...process.env, NEXT_PUBLIC_BASE_PATH: '/guide', NEXT_PUBLIC_APP_URL: 'https://example.org/traffic/'},
    encoding: 'utf8',
  });
  const links = JSON.parse(out.trim().split('\n').pop());
  assert.match(links.home, /href="\/guide\/docs\/scoreboard\/"/);
  assert.match(links.lab, /href="https:\/\/example.org\/traffic\/lab.html"/);
});

test('Invalid blocks and unsafe links fail the build with a useful error', () => {
  const options = {href: url => url};
  assert.throws(() => render('::diagram', options), /Unrecognised/);
  assert.throws(() => render('[x](javascript:bad)', options), /Invalid article link/);
  assert.match(render('[x](https://example.org/?a=1&b=2)', options), /a=1&amp;b=2/);
});
