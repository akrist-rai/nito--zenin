import {realpathSync} from 'node:fs';
import {stat} from 'node:fs/promises';
import {basename, join, sep} from 'node:path';
import Koa, {type Context, type Middleware} from 'koa';
import compress from 'koa-compress';
import send from 'koa-send';
import Router from '@koa/router';
import {parseDecisions} from './decisions';
import {createProxy} from './proxy';
import {cachedFile, statusReader} from './status';

export type AppOptions = {
  buildDir: string;
  pythonUrl: string;
  decisionFile: string;
  statusFile: string;
  /** Upstream timeout for the Python proxy; default 30 s. Injectable for tests. */
  proxyTimeoutMs?: number;
};

// No inline script and nothing from another origin. Svelte's inline styles are set through the CSSOM,
// which this policy allows; if the build ever needs an inline <script>, add its sha256 here, do not loosen it.
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "img-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

const setSecurityHeaders = (ctx: Context) => {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) ctx.set(k, v);
};

const CACHE_HASHED = 'public, max-age=31536000, immutable';
const CACHE_HTML = 'no-cache';
const CACHE_OTHER = 'public, max-age=3600';

/** Files whose name carries a content hash: SvelteKit's `_app/immutable/`, or `name-HASH.ext` / `name.HASH.ext` (8+ chars with at least two capitals or digits, as Vite and SvelteKit emit). */
export function isHashed(relPath: string): boolean {
  if (relPath.startsWith('_app/immutable/')) return true;
  return /[-.](?=(?:[a-z_-]*[A-Z0-9]){2})[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/.test(basename(relPath)) && !/\.html?$/.test(relPath);
}

/** Security headers on every response, including errors (Koa's own error handler would strip them). */
const guard: Middleware = async (ctx, next) => {
  setSecurityHeaders(ctx);
  try {
    await next();
  } catch (err) {
    const e = err as {status?: number; expose?: boolean; message?: string};
    const status = typeof e.status === 'number' && e.status >= 400 && e.status < 600 ? e.status : 500;
    for (const name of ctx.res.getHeaderNames()) ctx.res.removeHeader(name);
    setSecurityHeaders(ctx);
    ctx.status = status;
    ctx.type = 'application/json';
    // Only messages we wrote ourselves are exposed (decision.md line errors); never a stack or a path.
    ctx.body = {error: status < 500 || e.expose ? (e.message ?? 'error') : 'internal error'};
    if (status >= 500) console.error(`server error: ${(err as Error).name} on ${ctx.method} ${ctx.path}`);
  }
};

const json = (ctx: Context, status: number, body: unknown) => {
  ctx.status = status;
  ctx.type = 'application/json';
  ctx.body = body;
};

/** Run a loader for a local endpoint; turn a missing or invalid file into a clear JSON error. */
function endpoint<T>(load: () => Promise<T>, what: string): Middleware {
  return async (ctx) => {
    try {
      json(ctx, 200, await load());
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') return json(ctx, 503, {error: `${what} is not available`});
      if (err instanceof SyntaxError) return json(ctx, 500, {error: `${what} is not valid JSON`});
      // parseDecisions errors name the line ("decision.md line 9: ...") and carry no filesystem path
      json(ctx, 500, {error: (err as Error).message});
      console.error(`${what}: ${(err as Error).name}`);
    }
  };
}

/** Static files from buildDir only. Returns a path relative to the real build root, or null. */
function staticMiddleware(buildDir: string): Middleware {
  const root = realpathSync(buildDir);

  const fileOf = async (relative: string): Promise<string | null> => {
    try {
      const real = realpathSync(join(root, relative));
      if (real !== root && !real.startsWith(root + sep)) return null; // symlink (or anything) escaping the root
      const s = await stat(real);
      return s.isFile() ? real.slice(root.length + 1) : null;
    } catch {
      return null;
    }
  };

  return async (ctx) => {
    if (ctx.method !== 'GET' && ctx.method !== 'HEAD') {
      ctx.set('Allow', 'GET, HEAD');
      return json(ctx, 405, {error: 'method not allowed'});
    }
    const notFound = async () => {
      const page = await fileOf('404.html');
      if (page) {
        await send(ctx, page, {root, hidden: false, index: false});
        ctx.status = 404;
        ctx.set('Cache-Control', CACHE_HTML);
      } else {
        json(ctx, 404, {error: 'not found'});
      }
    };

    const url = ctx.req.url ?? '/';
    const rawPath = url.split('?')[0];
    // Reject before decoding what could never be a legitimate file name.
    if (rawPath.includes('\\') || rawPath.includes('\0') || rawPath.includes('%00')) return notFound();
    let decoded: string;
    try {
      decoded = decodeURIComponent(rawPath);
    } catch {
      return notFound();
    }
    if (decoded.includes('\\') || decoded.includes('\0') || !decoded.startsWith('/')) return notFound();
    const segments = decoded.split('/').slice(1);
    // "..", "." and dotfiles are never served; empty segments only allowed as a trailing slash.
    if (segments.some((s, i) => s === '..' || s === '.' || s.startsWith('.') || (s === '' && i !== segments.length - 1))) return notFound();

    const rel = segments.join('/');
    const candidates = rel === '' || rel.endsWith('/') ? [`${rel}index.html`] : [rel, `${rel}.html`, `${rel}/index.html`];
    for (const candidate of candidates) {
      const found = await fileOf(candidate);
      if (!found) continue;
      await send(ctx, found, {
        root,
        hidden: false,
        index: false,
        setHeaders: (res) => {
          res.setHeader('Cache-Control', /\.html?$/.test(found) ? CACHE_HTML : isHashed(found) ? CACHE_HASHED : CACHE_OTHER);
        },
      });
      return;
    }
    return notFound();
  };
}

export function createApp(opts: AppOptions): Koa {
  const app = new Koa();
  app.proxy = false;

  const router = new Router();
  router.get('/api/health', (ctx) => json(ctx, 200, {ok: true}));
  router.get(
    '/api/decisions',
    endpoint(cachedFile(opts.decisionFile, parseDecisions), 'decision log'),
  );
  router.get('/api/data-status', endpoint(statusReader(opts.statusFile), 'data status snapshot'));
  // Local endpoints are never forwarded to Python, whatever the method.
  router.all(['/api/health', '/api/decisions', '/api/data-status'], (ctx) => {
    ctx.set('Allow', 'GET, HEAD');
    json(ctx, 405, {error: 'method not allowed'});
  });

  app.use(guard);
  app.use(compress({threshold: 1024}));
  app.use(router.routes());
  app.use(createProxy({pythonUrl: opts.pythonUrl, timeoutMs: opts.proxyTimeoutMs}));
  app.use(staticMiddleware(opts.buildDir));
  return app;
}
