import { globSync } from 'node:fs';
import { join } from 'node:path';
import type { NextConfig } from 'next';

// ONLINE=1 makes the copy for the internet, see scripts/online.py: the files it needs lie in data/, the pages of the website in public/
const online = process.env.ONLINE === '1', root = online ? import.meta.dirname : join(import.meta.dirname, '..'); // the sharing rule is imported from the website app
// the pages of the website, each at its own address: map/index.html is /map/ and also /map
const pages = online ? globSync('**/*.html', { cwd: join(root, 'public') }).filter((f) => f !== '404.html').flatMap((f) => { const at = '/' + f.replace(/(^|\/)index\.html$|\.html$/, ''); return (at === '/' ? [at] : [at, `${at}/`]).map((source) => ({ source, destination: `/${f}` })); }) : [];
const forever = [{ key: 'cache-control', value: 'public, max-age=31536000, immutable' }];
export default {
  turbopack: { root }, outputFileTracingRoot: root, poweredByHeader: false,
  ...(online && {
    env: { ONLINE: '1' }, skipTrailingSlashRedirect: true,
    outputFileTracingIncludes: { '/api/*': ['./data/**/*'] },
    headers: async () => [{ source: '/_app/immutable/:path*', headers: forever }],
    rewrites: async () => ({ beforeFiles: [], afterFiles: [], fallback: pages })
  })
} satisfies NextConfig;
