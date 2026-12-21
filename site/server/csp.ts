import {createHash} from 'node:crypto';
import {readFile, stat} from 'node:fs/promises';

// Nothing inline and nothing from another origin. A prerendered SvelteKit page that has client code carries one inline
// bootstrap <script>; instead of allowing inline scripts, the server adds that script's sha256 to the page's own
// script-src (see hashesOfFile). Pages with no client code carry no script at all.
// Two scoped rulings, both only ever added by cspFor() and never to the base policy:
//   - a page that has client code also gets `style-src-attr 'unsafe-inline'`: SvelteKit's client runtime creates its
//     screen-reader announcer with a style attribute, which a hash cannot allow. Style attributes only; <style>
//     elements and scripts stay strict, and pages without client code do not get it.
//   - `inlineStyles` (the standalone architecture diagram, a generated 1.2 MB page with its own <style> blocks and
//     style attributes and fonts embedded as data: URLs, no user input) gets `style-src 'self' 'unsafe-inline'` and
//     `font-src 'self' data:`.
// frame-ancestors 'self': the guide embeds one of its own pages (the target-architecture diagram) in an iframe.
const DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self'",
  "img-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
];

export const BASE_CSP = DIRECTIVES.join('; ');

/** The policy for one page: the base policy plus the hashes of that page's inline scripts (see the rulings above). */
export function cspFor(hashes: readonly string[] = [], opts: {inlineStyles?: boolean} = {}): string {
  const out = DIRECTIVES.map((d) => (d.startsWith('script-src ') && hashes.length ? `${d} ${hashes.join(' ')}` : d));
  if (opts.inlineStyles) out.push("style-src 'self' 'unsafe-inline'", "font-src 'self' data:");
  else if (hashes.length) out.push("style-src-attr 'unsafe-inline'");
  return out.join('; ');
}

/** Built paths (relative to the build root) that are standalone generated pages allowed inline styles. */
export const INLINE_STYLE_PREFIXES = ['architecture/'];
export const allowsInlineStyles = (relPath: string): boolean => INLINE_STYLE_PREFIXES.some((p) => relPath.startsWith(p));

const EXECUTABLE_TYPES = new Set(['', 'module', 'text/javascript', 'application/javascript']);

/** CSP hash sources ('sha256-...') for every inline script in `html` that a browser would execute. */
export function inlineScriptHashes(html: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const attrs = m[1];
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const type = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
    if (!EXECUTABLE_TYPES.has((type?.[1] ?? type?.[2] ?? type?.[3] ?? '').trim().toLowerCase())) continue;
    out.add(`'sha256-${createHash('sha256').update(m[2], 'utf8').digest('base64')}'`);
  }
  return [...out];
}

const cache = new Map<string, {mtimeMs: number; size: number; hashes: string[]}>();

/** Hashes for an HTML file on disk; re-read only when the file changed, so a rebuild needs no restart. */
export async function hashesOfFile(file: string): Promise<string[]> {
  const s = await stat(file);
  const hit = cache.get(file);
  if (hit && hit.mtimeMs === s.mtimeMs && hit.size === s.size) return hit.hashes;
  const hashes = inlineScriptHashes(await readFile(file, 'utf8'));
  cache.set(file, {mtimeMs: s.mtimeMs, size: s.size, hashes});
  return hashes;
}
