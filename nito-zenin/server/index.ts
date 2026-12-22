import http from 'node:http';
import {resolve} from 'node:path';
import {createApp} from './app';

// nito-zenin/server/index.ts -> the repository root is two levels up
const REPO = resolve(import.meta.dir, '../..');

const port = Number(process.env.PORT ?? 8787);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be an integer between 0 and 65535');
const pythonUrl = process.env.NITO_PY_URL ?? 'http://127.0.0.1:8000';

const app = createApp({
  buildDir: resolve(process.env.NITO_BUILD_DIR ?? resolve(import.meta.dir, '../build')),
  pythonUrl,
  decisionFile: resolve(process.env.NITO_DECISION_FILE ?? resolve(REPO, 'decision.md')),
  statusFile: resolve(process.env.NITO_STATUS_FILE ?? resolve(import.meta.dir, '../content/data/data-status.json')),
});

// Always loopback: the planner and Route lab are private same-origin tools.
const server = http.createServer(app.callback());
server.listen(port, '127.0.0.1', () => {
  const addr = server.address() as {port: number};
  console.log(`nito-zenin site on http://127.0.0.1:${addr.port} (python at ${new URL(pythonUrl).origin})`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    server.closeAllConnections();
  });
}
