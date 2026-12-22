// `bun run dev`: the Koa server (API proxy to the Python service, security headers) on PORT (default 8787) and the
// Vite dev server for the Svelte pages on 5173, which forwards /api to Koa. Open http://127.0.0.1:5173/.
// Start the Python service yourself for the planner (README); the guide and the Route lab work without it.
// Vite runs under node: SvelteKit 3 needs it (see build-site.ts). Ctrl-C stops both.
import {resolve} from 'node:path';

const root = resolve(import.meta.dir, '..');
const devPort = process.env.NITO_DEV_PORT ?? '5173';
const koa = Bun.spawn([process.execPath, '--watch', 'server/index.ts'], {cwd: root, env: process.env, stdout: 'inherit', stderr: 'inherit'});
const vite = Bun.spawn(['node', resolve(root, 'node_modules/vite/bin/vite.js'), 'dev', '--host', '127.0.0.1', '--port', devPort, '--strictPort'], {cwd: root, env: process.env, stdout: 'inherit', stderr: 'inherit'});

let stopping = false;
const stop = (code: number) => {
  if (stopping) return;
  stopping = true;
  koa.kill();
  vite.kill();
  process.exit(code);
};
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => stop(0));
// If either side dies, the other one is useless: stop both and report the exit code.
void koa.exited.then((code) => stop(code || 1));
void vite.exited.then((code) => stop(code || 1));
