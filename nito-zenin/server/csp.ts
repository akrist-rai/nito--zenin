import {createHash} from 'node:crypto';
import {readdirSync, readFileSync} from 'node:fs';
import {readFile, stat} from 'node:fs/promises';
import {join} from 'node:path';

// Nothing inline and nothing from another origin. A prerendered SvelteKit page that has client code carries one inline
// bootstrap <script>; instead of allowing inline scripts, the server adds that script's sha256 to the page's own
// script-src. Pages with no client code carry no script at all.
//
// The script hashes FAIL CLOSED: only the files in INLINE_SCRIPT_ALLOWLIST may contribute hashes, and only while
// their inline script count equals the pinned one. An inline script anywhere else (a new page, a changed build) gets
// no hash, so the browser blocks it, and auditBuild() names it in a warning when the server starts.
//
// Scoped rulings, only ever added by cspFor() and never to the base policy:
//   - a page that has client code also gets `style-src-attr 'unsafe-inline'`: SvelteKit's client runtime creates its
//     screen-reader announcer with a style attribute, which a hash cannot allow. Style attributes only; <style>
//     elements and scripts stay strict, and pages without client code do not get it.
//   - `tiles` (the planner only): the map's raster tiles come from one host, added to that page's img-src. Nothing else
//     is opened: connect-src stays 'self' (the planner and lab fetch only their own /api/*), and the tile host is
//     withheld from a page whose inline script is not hashed, so the two rulings stand or fall together.
//   - `inlineStyles` (the standalone architecture diagram, a generated 1.2 MB page with its own <style> blocks and
//     style attributes and fonts embedded as data: URLs, no user input) gets `style-src 'self' 'unsafe-inline'` and
//     `font-src 'self' data:`.
//   - `framed`: frame-ancestors is enforced on the FRAMED document, so the base policy says 'none' and only the
//     document the guide embeds in an iframe (FRAMED_DOCUMENTS) says 'self'.
const DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
];

export const BASE_CSP = DIRECTIVES.join('; ');

/** HTML files (paths relative to the build root) that may carry inline scripts, how many, and why. */
export const INLINE_SCRIPT_ALLOWLIST: Record<string, {scripts: number; reason: string}> = {
  'docs/decision-log/index.html': {
    scripts: 1,
    reason: 'the single SvelteKit bootstrap script of the one page with client code (the theme filter buttons); every other guide page is built with csr=false and has none',
  },
  'planner/index.html': {
    scripts: 1,
    reason: 'the single SvelteKit bootstrap script of the trip planner, which needs client code (Leaflet map, fetches to /api/*); nothing else on the page is inline',
  },
  'lab/index.html': {
    scripts: 1,
    reason: 'the single SvelteKit bootstrap script of the Route lab, which needs client code (the replay form and its fetch to /api/coordination/replay); nothing else on the page is inline',
  },
  'architecture/target-architecture.html': {
    scripts: 2,
    reason: 'the standalone generated architecture diagram: two inline scripts (its viewer logic and its bundled library); its other script tags are JSON data blocks that are never executed',
  },
};

/** The one host the planner's map tiles come from, and the one page that may load them. */
export const TILE_HOSTS = ['https://tile.openstreetmap.org'];
export const TILE_PAGES = new Set(['planner/index.html']);
export const allowsTiles = (relPath: string): boolean => TILE_PAGES.has(relPath);

/** Built documents the guide embeds in an iframe; only these may be framed (by this site). */
export const FRAMED_DOCUMENTS = new Set(['architecture/target-architecture.html']);
export const isFramedDocument = (relPath: string): boolean => FRAMED_DOCUMENTS.has(relPath);

/** The policy for one page: the base policy plus the hashes of that page's inline scripts (see the rulings above). */
export function cspFor(hashes: readonly string[] = [], opts: {inlineStyles?: boolean; framed?: boolean; tiles?: boolean} = {}): string {
  const out = DIRECTIVES.map((d) => {
    if (d.startsWith('script-src ') && hashes.length) return `${d} ${hashes.join(' ')}`;
    if (d.startsWith('frame-ancestors ') && opts.framed) return "frame-ancestors 'self'";
    if (d.startsWith('img-src ') && opts.tiles && hashes.length) return `${d} ${TILE_HOSTS.join(' ')}`;
    return d;
  });
  if (opts.inlineStyles) out.push("style-src 'self' 'unsafe-inline'", "font-src 'self' data:");
  else if (hashes.length) out.push("style-src-attr 'unsafe-inline'");
  return out.join('; ');
}

/** Built paths (relative to the build root) that are standalone generated pages allowed inline styles. */
export const INLINE_STYLE_PREFIXES = ['architecture/'];
export const allowsInlineStyles = (relPath: string): boolean => INLINE_STYLE_PREFIXES.some((p) => relPath.startsWith(p));

const EXECUTABLE_TYPES = new Set(['', 'module', 'text/javascript', 'application/javascript']);

/** The body of every executable inline script in `html`, in order. */
export function inlineScripts(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const attrs = m[1];
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const type = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
    if (!EXECUTABLE_TYPES.has((type?.[1] ?? type?.[2] ?? type?.[3] ?? '').trim().toLowerCase())) continue;
    out.push(m[2]);
  }
  return out;
}

const hashOf = (body: string) => `'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`;

/** CSP hash sources ('sha256-...') for every executable inline script in `html` (unique). Not an allowlist check. */
export function inlineScriptHashes(html: string): string[] {
  return [...new Set(inlineScripts(html).map(hashOf))];
}

/** Hashes a page may send, or a problem. Fails closed: no hash unless the file is allowlisted with exactly its pinned count. */
function judge(relPath: string, html: string): {hashes: string[]; problem?: string} {
  const bodies = inlineScripts(html);
  if (!bodies.length) return {hashes: []};
  const plural = bodies.length === 1 ? 'script' : 'scripts';
  const entry = INLINE_SCRIPT_ALLOWLIST[relPath];
  if (!entry) return {hashes: [], problem: `${relPath}: ${bodies.length} inline ${plural}, not allowlisted (csp.ts INLINE_SCRIPT_ALLOWLIST); no hash is sent, so the browser blocks them`};
  if (bodies.length !== entry.scripts) return {hashes: [], problem: `${relPath}: ${bodies.length} inline ${plural}, expected ${entry.scripts}; no hash is sent, so the browser blocks them`};
  return {hashes: [...new Set(bodies.map(hashOf))]};
}

const cache = new Map<string, {mtimeMs: number; size: number; hashes: string[]}>();

/** Hashes for a built HTML file; re-read only when the file changed, so a rebuild needs no restart. `relPath` is relative to the build root. */
export async function hashesOfFile(file: string, relPath: string): Promise<string[]> {
  const s = await stat(file);
  const hit = cache.get(file);
  if (hit && hit.mtimeMs === s.mtimeMs && hit.size === s.size) return hit.hashes;
  const hashes = judge(relPath, await readFile(file, 'utf8')).hashes;
  cache.set(file, {mtimeMs: s.mtimeMs, size: s.size, hashes});
  return hashes;
}

/** Warnings for every HTML file under `buildDir` whose inline scripts would not be hashed (empty when the build is as expected). */
export function auditBuild(buildDir: string): string[] {
  const problems: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const e of readdirSync(dir, {withFileTypes: true})) {
      const rel = prefix + e.name;
      if (e.isDirectory()) walk(join(dir, e.name), rel + '/');
      else if (/\.html?$/.test(e.name)) {
        const p = judge(rel, readFileSync(join(dir, e.name), 'utf8')).problem;
        if (p) problems.push(p);
      }
    }
  };
  walk(buildDir, '');
  return problems.sort();
}
