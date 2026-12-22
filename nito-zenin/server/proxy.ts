import type {Middleware} from 'koa';

export const MAX_BODY_BYTES = 64 * 1024;
export const DEFAULT_TIMEOUT_MS = 30_000;

// Only these request headers are ever forwarded. Cookie, Authorization and anything else are dropped.
const FORWARD_REQUEST = ['accept', 'accept-language', 'content-type', 'x-nito-refresh'];

// Never copied from the upstream response. content-length/-encoding are recomputed here
// (fetch has already decoded the body); set-cookie is dropped; the security headers are ours.
const DROP_RESPONSE = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'trailers',
  'transfer-encoding', 'upgrade', 'content-length', 'content-encoding', 'set-cookie', 'set-cookie2',
  'content-security-policy', 'content-security-policy-report-only', 'x-content-type-options',
  'referrer-policy', 'cross-origin-opener-policy', 'strict-transport-security',
]);

export type ProxyOptions = {pythonUrl: string; timeoutMs?: number; maxBodyBytes?: number};

class TooLarge extends Error {}

/** Validate the raw (still percent-encoded) path: no traversal, no smuggled separators, no NUL, no empty segments. */
export function isSafeApiPath(rawPath: string): boolean {
  if (!rawPath.startsWith('/api/') || rawPath.includes('\\') || rawPath.includes('\0') || rawPath.includes('//')) return false;
  for (const raw of rawPath.split('/').slice(1)) {
    let seg: string;
    try {
      seg = decodeURIComponent(raw);
    } catch {
      return false;
    }
    if (seg === '.' || seg === '..' || seg.includes('/') || seg.includes('\\') || seg.includes('\0')) return false;
  }
  return true;
}

/**
 * Read the request body, rejecting with TooLarge as soon as it passes the limit. Uses plain stream
 * events and never destroys the request: breaking out of `for await` destroys it, and on Bun that
 * closes the socket before the 413 can be written.
 */
function readBody(ctx: Parameters<Middleware>[0], limit: number): Promise<Buffer> {
  const declared = Number(ctx.req.headers['content-length']);
  if (Number.isFinite(declared) && declared > limit) return Promise.reject(new TooLarge());
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    const req = ctx.req;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.on('error', () => {}); // late errors after we answered are not interesting
      req.resume(); // discard whatever is still arriving; the response closes the connection
      if (err) reject(err);
      else resolve(Buffer.concat(chunks));
    };
    const onData = (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.length;
      if (size > limit) return finish(new TooLarge());
      chunks.push(buf);
    };
    const onEnd = () => finish();
    const onError = (e: Error) => finish(e);
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
  });
}

function fail(ctx: Parameters<Middleware>[0], status: number, error: string) {
  ctx.status = status;
  ctx.type = 'application/json';
  ctx.body = {error};
}

/** Reverse proxy for every /api/* request that is not answered locally. */
export function createProxy(opts: ProxyOptions): Middleware {
  const base = new URL(opts.pythonUrl);
  if (base.protocol !== 'http:' && base.protocol !== 'https:') throw new Error('pythonUrl must be http or https');
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const limit = opts.maxBodyBytes ?? MAX_BODY_BYTES;

  return async (ctx, next) => {
    const url = ctx.req.url ?? '/';
    const q = url.indexOf('?');
    const rawPath = q === -1 ? url : url.slice(0, q);
    if (!rawPath.startsWith('/api/')) return next();

    if (!['GET', 'POST', 'HEAD'].includes(ctx.method)) {
      ctx.set('Allow', 'GET, POST, HEAD');
      return fail(ctx, 405, 'method not allowed');
    }
    if (!isSafeApiPath(rawPath)) return fail(ctx, 400, 'bad path');

    let body: Buffer | undefined;
    if (ctx.method === 'POST') {
      try {
        body = await readBody(ctx, limit);
      } catch (e) {
        if (e instanceof TooLarge) {
          // The client may still be uploading. Close the connection once the 413 is written so a
          // half-read body cannot be mistaken for the start of the next request (seen on Bun).
          ctx.set('Connection', 'close');
          ctx.res.once('finish', () => ctx.req.socket.destroy());
          return fail(ctx, 413, 'request body too large');
        }
        return fail(ctx, 400, 'bad request');
      }
    }

    const target = new URL(rawPath + (q === -1 ? '' : url.slice(q)), base);
    const headers = new Headers();
    for (const name of FORWARD_REQUEST) {
      const v = ctx.req.headers[name];
      if (typeof v === 'string') headers.set(name, v);
    }

    try {
      const res = await fetch(target, {
        method: ctx.method,
        headers,
        body: body && body.length ? new Uint8Array(body) : undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
      });
      const payload = ctx.method === 'HEAD' ? null : Buffer.from(await res.arrayBuffer());
      res.headers.forEach((value, name) => {
        if (name.toLowerCase() === 'location') return; // rewritten below: the service's own address must never reach the browser
        if (!DROP_RESPONSE.has(name.toLowerCase())) ctx.set(name, value);
      });
      const location = res.headers.get('location');
      if (location !== null) {
        // A redirect to the service itself (FastAPI's trailing-slash 307 names http://127.0.0.1:8000/...) becomes a path on this server;
        // a redirect anywhere else is dropped, so the browser never learns where the service lives or follows it off-site.
        try {
          const to = new URL(location, target);
          if (to.origin === base.origin) ctx.set('Location', to.pathname + to.search + to.hash);
        } catch { /* unparseable: dropped */ }
      }
      ctx.status = res.status;
      ctx.body = payload ?? '';
      if (payload === null) ctx.res.removeHeader('content-length');
    } catch (e) {
      const name = (e as {name?: string}).name;
      if (name === 'TimeoutError' || name === 'AbortError') return fail(ctx, 504, 'upstream timeout');
      return fail(ctx, 502, 'upstream unavailable');
    }
  };
}
