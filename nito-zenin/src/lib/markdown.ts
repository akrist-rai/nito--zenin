// Small purpose-built markdown renderer for the docs (no dependencies).
// Supported: ## / ### headings, paragraphs, **bold**, *italic*, `code`, [links](url), - and 1. lists,
// | tables |, ``` fences, :::aside boxes, ::diagram name | caption, ::frame /path | title, ::image /path | alt text | caption, [^n] footnotes,
// `## Heading {#anchor}` custom anchors, and {tag:measured} status labels.
import {highlight} from './highlight';

export const TAGS: Record<string, string> = {
  measured: 'measured on real data',
  simulated: 'simulated',
  assumed: 'assumed',
  unproven: 'unproven',
  'not-built': 'not built',
};

export type RenderOptions = {
  diagram: (name: string, caption: string) => string;
  href: (url: string) => string;
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const MARKS = ['*', '†', '‡', '§'];

export function inline(src: string, o: RenderOptions, notes?: string[]): string {
  const codes: string[] = [];
  let s = src.replace(/`([^`]+)`/g, (_, c) => {
    codes.push(`<code>${esc(c)}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = esc(s);
  s = s.replace(/\[\^(\w+)\]/g, (_, id) => {
    if (notes && !notes.includes(id)) notes.push(id);
    const n = notes ? notes.indexOf(id) : 0;
    return `<sup class="fn"><a href="#fn-${id}" id="fnref-${id}">${MARKS[n] ?? '*'}</a></sup>`;
  });
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, url) => {
    const href = o.href(url.replace(/&amp;/g, '&'));
    if (!/^(?:https?:\/\/|\/(?!\/)|#)/.test(href)) throw new Error('Invalid article link: ' + href);
    return `<a href="${esc(href).replaceAll('"', '&quot;')}">${text}</a>`;
  });
  s = s.replace(/\{tag:([a-z-]+)\}/g, (_, t) => {
    if (!TAGS[t]) throw new Error('Unknown status tag: ' + t);
    return `<span class="tag tag-${t}">${TAGS[t]}</span>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[Number(i)]);
}

export function render(md: string, o: RenderOptions): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const defs: Record<string, string> = {};
  const body: string[] = [];
  for (const l of lines) {
    const m = l.match(/^\[\^(\w+)\]:\s*(.*)$/);
    if (m) defs[m[1]] = m[2]; else body.push(l);
  }
  const html: string[] = [];
  let i = 0;
  const flushNotes = (notes: string[]) => {
    for (const id of notes) {
      if (!defs[id]) continue;
      const mark = MARKS[usedNotes.indexOf(id)] ?? '*';
      html.push(`<p class="footnote" id="fn-${id}"><b>${mark}</b> ${inline(defs[id], o)}</p>`);
    }
  };
  const usedNotes: string[] = [];
  const track = (text: string) => {
    const local: string[] = [];
    const out = inline(text, o, usedNotes);
    for (const m of text.matchAll(/\[\^(\w+)\]/g)) if (!local.includes(m[1])) local.push(m[1]);
    return {out, local};
  };

  while (i < body.length) {
    const line = body[i];
    if (!line.trim()) { i++; continue; }

    const fence = line.match(/^```(\w*)\s*$/);
    if (fence) {
      const code: string[] = [];
      i++;
      while (i < body.length && !/^```\s*$/.test(body[i])) code.push(body[i++]);
      i++;
      html.push(`<pre><code>${highlight(code.join('\n'), fence[1])}</code></pre>`);
      continue;
    }
    if (/^:::aside\s*$/.test(line)) {
      const chunk: string[] = [];
      i++;
      while (i < body.length && !/^:::\s*$/.test(body[i])) chunk.push(body[i++]);
      i++;
      const paras = chunk.join('\n').split(/\n\s*\n/).filter((p) => p.trim());
      html.push(`<div class="aside">${paras.map((p) => `<p>${inline(p.replace(/\n/g, ' '), o)}</p>`).join('')}</div>`);
      continue;
    }
    const dia = line.match(/^::diagram\s+([\w-]+)\s*(?:\|\s*(.*))?$/);
    if (dia) { html.push(o.diagram(dia[1], dia[2] ?? '')); i++; continue; }

    const frame = line.match(/^::frame\s+(\S+)\s*\|\s*(.+)$/);
    if (frame) {
      const src = o.href(frame[1]);
      if (!/^(?:\/(?!\/)|https?:\/\/)/.test(src)) throw new Error('Invalid frame source: ' + src);
      html.push(`<figure class="frame"><iframe src="${esc(src)}" title="${esc(frame[2].trim())}" loading="lazy"></iframe><figcaption>${inline(frame[2].trim(), o)} <a href="${esc(src)}">Open full page</a></figcaption></figure>`);
      i++; continue;
    }

    const image = line.match(/^::image\s+(\S+)\s*\|\s*([^|]+?)\s*\|\s*(.+)$/);
    if (image) {
      const src = o.href(image[1]);
      if (!/^\/(?!\/)/.test(src)) throw new Error('Invalid image source: ' + src);
      html.push(`<figure class="plot"><img src="${esc(src)}" alt="${esc(image[2]).replaceAll('"', '&quot;')}" loading="lazy"><figcaption>${inline(image[3].trim(), o)}</figcaption></figure>`);
      i++; continue;
    }
    if (/^::image/.test(line)) throw new Error('An image needs a path, alt text and a caption: ' + line);

    const h = line.match(/^(#{2,3})\s+(.*)$/);
    if (h) {
      let text = h[2].trim();
      const custom = text.match(/^(.*?)\s*\{#([\w-]+)\}$/);
      if (custom) text = custom[1];
      const id = custom ? custom[2] : text.toLowerCase().replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');
      html.push(`<h${h[1].length} id="${id}">${inline(text, o)}</h${h[1].length}>`);
      i++; continue;
    }
    if (/^\|.*\|\s*$/.test(line) && /^\|[\s:|-]+\|\s*$/.test(body[i + 1] ?? '')) {
      const cells = (r: string) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < body.length && /^\|.*\|\s*$/.test(body[i])) rows.push(cells(body[i++]));
      html.push(`<table><thead><tr>${head.map((c) => `<th scope="col">${inline(c, o)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, k) => `<td data-label="${esc(head[k] ?? '').replaceAll('"', '&quot;')}">${inline(c, o)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    const list = line.match(/^(\s*)([-*]|\d+\.)\s+/);
    if (list) {
      const ordered = /\d/.test(list[2]);
      const items: string[] = [];
      let notes: string[] = [];
      while (i < body.length && /^(\s*)([-*]|\d+\.)\s+/.test(body[i])) {
        let t = body[i++].replace(/^\s*([-*]|\d+\.)\s+/, '');
        while (i < body.length && body[i].trim() && !/^(\s*)([-*]|\d+\.)\s+/.test(body[i]) && /^\s+/.test(body[i])) t += ' ' + body[i++].trim();
        const {out, local} = track(t);
        notes = notes.concat(local);
        items.push(`<li>${out}</li>`);
      }
      html.push(`<${ordered ? 'ol' : 'ul'}>${items.join('')}</${ordered ? 'ol' : 'ul'}>`);
      flushNotes(notes);
      continue;
    }
    // paragraph
    const para: string[] = [];
    while (i < body.length && body[i].trim() && !/^(```|:::|::diagram|::frame|::image|#{2,3}\s|\|)/.test(body[i]) && !/^(\s*)([-*]|\d+\.)\s+/.test(body[i])) para.push(body[i++]);
    if (!para.length) throw new Error('Unrecognised Markdown block: ' + line);
    const {out, local} = track(para.join(' '));
    html.push(`<p>${out}</p>`);
    flushNotes(local);
  }
  return html.join('\n');
}
