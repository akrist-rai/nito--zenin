// Builds the static site (vite runs under node, which SvelteKit 3 requires; under the Bun runtime its prerender step exits without writing anything): `vite build` (SvelteKit prerenders every page into build/), then drops the __data.json
// files that SvelteKit writes beside every page that has a server load. They only serve client-side navigation,
// which this site does not use (every link is a full page load), and each one repeats the page's whole HTML.
// Environment (all optional): BASE_PATH, NITO_BUILD_DIR, NITO_KIT_DIR, NITO_GENERATED_DIR (see vite.config.ts).
import {readdirSync, rmSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {SITE_ROOT} from '../src/lib/content';

const out = resolve(SITE_ROOT, process.env.NITO_BUILD_DIR ?? 'build');
const vite = Bun.spawnSync(['node', resolve(SITE_ROOT, 'node_modules/vite/bin/vite.js'), 'build'], {cwd: SITE_ROOT, env: process.env, stdout: 'inherit', stderr: 'inherit'});
if (vite.exitCode !== 0) process.exit(vite.exitCode ?? 1);

let removed = 0;
const walk = (dir: string) => {
  for (const e of readdirSync(dir, {withFileTypes: true})) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name === '__data.json') { rmSync(p); removed++; }
  }
};
walk(out);
console.log(`build-site: removed ${removed} __data.json files from ${out}`);
