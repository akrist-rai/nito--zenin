// Builds single/index.html, one file that opens without a server.
// The hash router does not allow page options, so this builds from a copy without them.
import { cp, mkdtemp, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import { execSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const copy = await mkdtemp(join(root, '.single-'));
try {
  for (const name of ['src', 'static', 'package.json', 'vite.config.js', 'jsconfig.json'])
    await cp(join(root, name), join(copy, name), { recursive: true });
  await symlink(join(root, 'node_modules'), join(copy, 'node_modules'), 'dir');
  await rm(join(copy, 'src/routes/map'), { recursive: true }); // the map app needs the route server, one file cannot have it
  for (const file of ['src/routes/+layout.js', 'src/routes/docs/[slug]/+page.js']) {
    const path = join(copy, file);
    const text = await readFile(path, 'utf8');
    await writeFile(path, text.replace(/^export const (prerender|entries|trailingSlash)\b.*$/gm, ''));
  }
  execSync('bunx vite build', { cwd: copy, stdio: 'inherit', env: { ...process.env, SINGLE: '1' } });
  await rm(join(root, 'single'), { recursive: true, force: true });
  await cp(join(copy, 'single'), join(root, 'single'), { recursive: true });
} finally {
  await rm(copy, { recursive: true, force: true });
}
