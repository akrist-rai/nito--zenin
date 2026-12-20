import test from 'node:test';
import assert from 'node:assert/strict';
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
      const [path, id] = href.split('#');
      const target = path ? byPath.get(path) : page;
      assert.ok(target, href);
      if (id) assert.ok(target.html.includes('id="' + id + '"'), href);
    }
  }
  assert.equal(getPage('../reference/articles/api'), undefined);
});

test('Generated links keep the deployment prefix and use a separate planner origin', async () => {
  const previous = {...process.env};
  try {
    process.env.NEXT_PUBLIC_BASE_PATH = '/guide';
    process.env.NEXT_PUBLIC_APP_URL = 'https://example.org/traffic/';
    const loaded = await import('../src/lib/content.ts?subpath');
    const site = typeof loaded.getHome === 'function' ? loaded : loaded.default;
    assert.match(site.getHome().tldr, /href="\/guide\/docs\/trip-planner\/"/);
    assert.match(site.getPage('route-lab').tldr, /href="https:\/\/example.org\/traffic\/lab.html"/);
  } finally {
    for (const k of ['NEXT_PUBLIC_BASE_PATH','NEXT_PUBLIC_APP_URL']) {
      if (previous[k] === undefined) delete process.env[k];
      else process.env[k] = previous[k];
    }
  }
});

test('Invalid blocks and unsafe links fail the build with a useful error', () => {
  const options = {href: url => url};
  assert.throws(() => render('::diagram', options), /Unrecognised/);
  assert.throws(() => render('[x](javascript:bad)', options), /Invalid article link/);
  assert.match(render('[x](https://example.org/?a=1&b=2)', options), /a=1&amp;b=2/);
});
