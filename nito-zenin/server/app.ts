import {existsSync, realpathSync} from 'node:fs';
import {stat} from 'node:fs/promises';
import {join, sep} from 'node:path';
import Koa, {type Context, type Middleware} from 'koa';
import compress from 'koa-compress';
import send from 'koa-send';
import Router from '@koa/router';
import {allowsInlineStyles, allowsTiles, auditBuild, BASE_CSP, cspFor, hashesOfFile, isFramedDocument} from './csp';
import {redact} from '../src/lib/generated';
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
  /** Receives the CSP audit warnings printed when the app is created (inline scripts that will not be hashed); default console.warn. */
  warn?: (message: string) => void;
};

export {BASE_CSP as CSP} from './csp';

const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': BASE_CSP,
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

/** SvelteKit puts every content-hashed file under `_app/immutable/`; nothing else is treated as immutable (date- or version-stamped names are not hashes). */
export function isHashed(relPath: string): boolean {
  return relPath.startsWith('_app/immutable/');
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
  // Resolved on the first request, not at start: a server started before the first build answers 503 until build/ exists.
  let resolved: string | undefined;

  const fileOf = async (root: string, relative: string): Promise<string | null> => {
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
    let root: string;
    try {
      root = resolved ??= realpathSync(buildDir);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      return json(ctx, 503, {error: 'the site is not built yet'});
    }
    const notFound = async () => {
      const page = await fileOf(root, '404.html');
      if (page) {
        await send(ctx, page, {root, hidden: false, index: false});
        ctx.set('Content-Security-Policy', cspFor(await hashesOfFile(join(root, page), page), {inlineStyles: allowsInlineStyles(page), framed: isFramedDocument(page), tiles: allowsTiles(page)}));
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
      const found = await fileOf(root, candidate);
      if (!found) continue;
      const html = /\.html?$/.test(found);
      const hashes = html ? await hashesOfFile(join(root, found), found) : [];
      await send(ctx, found, {
        root,
        hidden: false,
        index: false,
        setHeaders: (res) => {
          res.setHeader('Cache-Control', html ? CACHE_HTML : isHashed(found) ? CACHE_HASHED : CACHE_OTHER);
          if (html) res.setHeader('Content-Security-Policy', cspFor(hashes, {inlineStyles: allowsInlineStyles(found), framed: isFramedDocument(found), tiles: allowsTiles(found)}));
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
    // Same redaction as the rendered log and decisions.json: decision.md is written for the team and may name a private repository or a local path.
    endpoint(cachedFile(opts.decisionFile, (text) => parseDecisions(text).map((d) => ({...d, title: redact(d.title), decision: redact(d.decision), why: redact(d.why), considered: redact(d.considered), cost: redact(d.cost)}))), 'decision log'),
  );
  router.get('/api/data-status', endpoint(statusReader(opts.statusFile), 'data status snapshot'));
  // Local endpoints are never forwarded to Python, whatever the method.
  router.all(['/api/health', '/api/decisions', '/api/data-status'], (ctx) => {
    ctx.set('Allow', 'GET, HEAD');
    json(ctx, 405, {error: 'method not allowed'});
  });

  // The old Python planner served /index.html and /lab.html; those links live on in bookmarks and old guide builds.
  // Only these two exact paths (GET and HEAD) redirect, and the query string (a lab replay link) travels along.
  for (const [from, to] of [['/index.html', '/planner/'], ['/lab.html', '/lab/']] as const) {
    router.get(from, (ctx) => {
      ctx.status = 301;
      ctx.set('Location', to + (ctx.querystring ? `?${ctx.querystring}` : ''));
      ctx.set('Cache-Control', 'public, max-age=3600');
      ctx.body = '';
    });
  }

  // Fail closed and say so: inline scripts the CSP will not hash are named once, at start.
  const warn = opts.warn ?? ((m: string) => console.warn(m));
  // Only a build folder that does not exist yet is tolerated (say so, serve 404s); an unreadable folder or file is a real error.
  try {
    for (const problem of auditBuild(opts.buildDir)) warn('csp: ' + problem);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT' || existsSync(opts.buildDir)) throw e;
    warn(`build folder ${opts.buildDir} does not exist yet: run "bun run build"`);
  }

  app.use(guard);
  app.use(compress({threshold: 1024}));
  app.use(router.routes());
  app.use(createProxy({pythonUrl: opts.pythonUrl, timeoutMs: opts.proxyTimeoutMs}));
  app.use(staticMiddleware(opts.buildDir));
  return app;
}
