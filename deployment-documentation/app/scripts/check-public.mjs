// A build that is published must not have the map app: it needs the route server on this machine and shows private speeds.
// usage: BASE_PATH=/nito--zenin bun run build && bun run check:public
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '../build'), problems = [];
if (!existsSync(join(root, 'index.html'))) problems.push('there is no build');
else {
  if (existsSync(join(root, 'map'))) problems.push('build/map exists');
  for (const f of readdirSync(root, { recursive: true })) {
    const path = join(root, f); if (!/\.(js|mjs|css|html|json)$/.test(f) || !statSync(path).isFile()) continue;
    const text = readFileSync(path, 'utf8');
    for (const word of ['maplibregl', 'WebGLRenderer', 'openfreemap', 'sendBeacon']) if (text.includes(word)) problems.push(`${f}: has ${word}`);
  }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('the build has no map app');
