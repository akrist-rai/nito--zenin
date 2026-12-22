// Small purpose-built markdown renderer for the docs (no dependencies). Moved unchanged from the old React site
// (nito-zenin/src/lib/markdown.ts); the only addition is renderMarkdown() at the end, which wraps render() and also
// reports the headings and the status tags the page uses.
// Supported: ## / ### headings, paragraphs, **bold**, *italic*, `code`, [links](url), - and 1. lists,
// | tables |, ``` fences, :::aside boxes, ::diagram name | caption, ::frame /path | title, ::image /path | alt text | caption, [^n] footnotes,
// `## Heading {#anchor}` custom anchors, and {tag:measured} status labels.
// Essay blocks:
//   ::tldr text                                  the monospace summary paragraph
//   :::callout note|warning|pointer|claim | Title  ... :::      a full-width solid box (title optional)
//   ::figure diagram-name-or-/path | alt text | caption       alt text is required; a diagram name loads src/diagrams
//   :::annotated Title | json|python  ... :::      code lines with a trailing `;; note` shown grey beside each
//   ::decisionlog                                the filterable decision table (decision log page only)
// Visual blocks (see VISUALS.md for the full syntax):
//   :::metrics ... :::          stat cards, one per line: value | label | status | source link | optional ±delta text
//   ::chart name | caption      a build-time SVG chart from content/data/charts/<name>.json (src/lib/charts.ts)
//   :::compare Title ... :::    two or more panels, each starting "### Panel title", separated by a "+++" line
//   :::steps Title ... :::      a numbered pipeline strip, one step per line: title | text | optional status
//   :::matrix Caption ... :::   a table whose cells that start with a status word are coloured by that status
// Technical blocks:
//   :::math Caption ... :::     one TeX-subset formula per line (optional " ;; note"), rendered as MathML (src/lib/math.ts)
//   \( ... \)                   an inline formula inside any text
//   :::walkthrough diagram | alt text | caption ... :::   a diagram with numbered markers and a numbered list below it;
//                               every marker in the SVG needs a list item with the same number and vice versa
import {highlight} from './highlight';
import {texToMathML} from './math';

export const TAGS: Record<string, string> = {
  measured: 'measured on real data',
  simulated: 'simulated',
  assumed: 'assumed',
  unproven: 'unproven',
  'not-built': 'not built',
};

export type RenderOptions = {
  diagram?: (name: string, caption: string) => string;
  href: (url: string) => string;
  decisions?: () => string;
  chart?: (name: string, caption: string) => string;
  // Raw SVG of a hand-drawn diagram (src/diagrams/<name>.svg), for ::walkthrough.
  diagramSvg?: (name: string) => string;
  // Called with every number shown in a ::metrics card; throws when the number is not in the pinned registry.
  checkNumber?: (value: string, where: string) => void;
};

const block = (body: string[], i: number, line: string, what: string) => {
  const chunk: string[] = [];
  while (i < body.length && !/^:::\s*$/.test(body[i])) chunk.push(body[i++]);
  if (i >= body.length) throw new Error(`${what} is missing its closing ::: line: ${line}`);
  if (!chunk.join('').trim()) throw new Error(`An empty ${what}: ${line}`);
  return {chunk: chunk.filter((l) => l.trim()), next: i + 1};
};
const tagWord = (t: string, where: string) => {
  if (!TAGS[t]) throw new Error(`Unknown status "${t}" in ${where} (use ${Object.keys(TAGS).join(', ')})`);
  return `<span class="tag tag-${t}">${TAGS[t]}</span>`;
};
const DELTA: Record<string, [string, string]> = {'+': ['▲', 'up'], '-': ['▼', 'down'], '=': ['◆', 'flat']};

export const CALLOUT_TONES: Record<string, string> = {note: 'Note', warning: 'Warning', pointer: 'Pointer', claim: 'What we are not claiming'};

const needDiagram = (o: RenderOptions) => {
  if (!o.diagram) throw new Error('No diagram loader supplied');
  return o.diagram;
};
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** For text placed inside a double-quoted attribute: esc() plus the quote itself. */
const attr = (s: string) => esc(s).replaceAll('"', '&quot;');
const MARKS = ['*', '†', '‡', '§'];

export function inline(src: string, o: RenderOptions, notes?: string[]): string {
  const codes: string[] = [];
  let s = src.replace(/`([^`]+)`/g, (_, c) => {
    codes.push(`<code>${esc(c)}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = s.replace(/\\\((.+?)\\\)/g, (_, t) => {
    codes.push(texToMathML(t, false));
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
      html.push(`<pre tabindex="0" role="region" aria-label="Code example"><code>${highlight(code.join('\n'), fence[1])}</code></pre>`);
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
    if (dia) { html.push(needDiagram(o)(dia[1], dia[2] ?? '')); i++; continue; }

    const tldr = line.match(/^::tldr\s+(.+)$/);
    if (tldr) { html.push(`<p class="tldr"><strong>tl;dr:</strong> ${inline(tldr[1].trim(), o)}</p>`); i++; continue; }
    if (/^::tldr/.test(line)) throw new Error('::tldr needs text: ' + line);

    if (/^::decisionlog\s*$/.test(line)) {
      if (!o.decisions) throw new Error('::decisionlog is only available on the decision log page');
      html.push(o.decisions()); i++; continue;
    }

    const metrics = line.match(/^:::metrics\s*(?:\|\s*(.+))?$/);
    if (metrics) {
      const {chunk, next} = block(body, i + 1, line, 'metrics block');
      i = next;
      const cards = chunk.map((row) => {
        const f = row.split('|').map((c) => c.trim());
        if (f.length < 4 || !f[0] || !f[1]) throw new Error('A metric needs: value | label | status | source link [| ±delta]: ' + row);
        const [value, label, status, src, delta] = f;
        if (o.checkNumber) o.checkNumber(value, 'metric "' + label + '"');
        const href = o.href(src);
        if (!/^(?:\/(?!\/)|#|https?:\/\/)/.test(href)) throw new Error('Invalid metric source: ' + src);
        let d = '';
        if (delta) {
          const sign = DELTA[delta[0]];
          d = sign ? `<p class="m-delta m-${sign[1]}"><span aria-hidden="true">${sign[0]}</span> ${inline(delta.slice(1).trim(), o)}</p>` : `<p class="m-delta">${inline(delta, o)}</p>`;
        }
        return `<div class="metric" role="listitem"><p class="m-value">${esc(value)}</p><p class="m-label">${inline(label, o)}</p>${d}<p class="m-foot">${tagWord(status, 'metric "' + label + '"')} <a href="${esc(href).replaceAll('"', '&quot;')}">source</a></p></div>`;
      });
      const title = metrics[1] ? `<p class="m-title">${inline(metrics[1].trim(), o)}</p>` : '';
      html.push(`<div class="metrics-wrap">${title}<div class="metrics" role="list">${cards.join('')}</div></div>`);
      continue;
    }
    if (/^:::metrics/.test(line)) throw new Error('Bad metrics line: ' + line);

    const chart = line.match(/^::chart\s+([\w-]+)\s*(?:\|\s*(.*))?$/);
    if (chart) {
      if (!o.chart) throw new Error('No chart loader supplied');
      html.push(o.chart(chart[1], chart[2]?.trim() ? inline(chart[2].trim(), o) : ''));
      i++; continue;
    }
    if (/^::chart/.test(line)) throw new Error('A chart needs a name: ' + line);

    const compare = line.match(/^:::compare\s*(?:\|?\s*(.+))?$/);
    if (compare) {
      const raw: string[] = [];
      let k = i + 1;
      while (k < body.length && !/^:::\s*$/.test(body[k])) raw.push(body[k++]);
      if (k >= body.length) throw new Error('A compare block is missing its closing ::: line');
      i = k + 1;
      const panels = raw.join('\n').split(/^\+\+\+\s*$/m).map((p) => p.trim()).filter(Boolean);
      if (panels.length < 2) throw new Error('A compare block needs at least two panels separated by +++: ' + line);
      const out = panels.map((p, n) => {
        const m = p.match(/^### (.+)\n?([\s\S]*)$/);
        if (!m) throw new Error('Each compare panel must start with "### Title": ' + p.split('\n')[0]);
        return `<section class="cmp-panel"><p class="cmp-title"><span class="cmp-key">${String.fromCharCode(65 + n)}</span> ${inline(m[1].trim(), o)}</p>${m[2].trim() ? render(m[2], o) : ''}</section>`;
      });
      const title = compare[1] ? `<p class="cmp-head">${inline(compare[1].trim(), o)}</p>` : '';
      html.push(`<div class="compare-wrap">${title}<div class="compare">${out.join('')}</div></div>`);
      continue;
    }

    const steps = line.match(/^:::steps\s*(?:\|?\s*(.+))?$/);
    if (steps) {
      const {chunk, next} = block(body, i + 1, line, 'steps block');
      i = next;
      const items = chunk.map((row, n) => {
        const [title, text = '', status] = row.replace(/^\s*(?:\d+\.|-)\s+/, '').split('|').map((c) => c.trim());
        if (!title) throw new Error('A step needs a title: ' + row);
        return `<li class="step"><span class="step-n" aria-hidden="true">${n + 1}</span><p class="step-title">${inline(title, o)}${status ? ' ' + tagWord(status, 'step "' + title + '"') : ''}</p>${text ? `<p class="step-text">${inline(text, o)}</p>` : ''}</li>`;
      });
      const title = steps[1] ? `<p class="steps-head">${inline(steps[1].trim(), o)}</p>` : '';
      html.push(`<div class="steps-wrap">${title}<ol class="steps">${items.join('')}</ol></div>`);
      continue;
    }

    const matrix = line.match(/^:::matrix\s+(.+)$/);
    if (matrix) {
      const {chunk, next} = block(body, i + 1, line, 'matrix block');
      i = next;
      if (chunk.length < 3 || !/^\|[\s:|-]+\|\s*$/.test(chunk[1])) throw new Error('A matrix needs a markdown table (header, separator, rows): ' + line);
      const cells = (r: string) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(chunk[0]);
      const rows = chunk.slice(2).map(cells);
      const cell = (c: string, k: number) => {
        const m = c.match(/^(measured|simulated|assumed|unproven|not-built)\b:?\s*(.*)$/);
        const lab = esc(head[k] ?? '').replaceAll('"', '&quot;');
        if (!m) return `<td data-label="${lab}">${inline(c, o)}</td>`;
        return `<td data-label="${lab}" class="mx mx-${m[1]}"><span class="mx-word">${TAGS[m[1]]}</span>${m[2] ? ' ' + inline(m[2], o) : ''}</td>`;
      };
      html.push(`<table class="matrix"><caption>${inline(matrix[1].trim(), o)}</caption><thead><tr>${head.map((c) => `<th scope="col">${inline(c, o)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map(cell).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if (/^:::matrix/.test(line)) throw new Error('A matrix needs a caption: ' + line);

    const math = line.match(/^:::math\s*(?:\|?\s*(.+))?$/);
    if (math) {
      const {chunk, next} = block(body, i + 1, line, 'math block');
      i = next;
      const rows = chunk.map((r) => {
        const at = r.indexOf(' ;; ');
        const tex = at < 0 ? r : r.slice(0, at), note = at < 0 ? '' : r.slice(at + 4).trim();
        return `<div class="f-row">${texToMathML(tex, true)}${note ? `<span class="f-note">${inline(note, o)}</span>` : ''}</div>`;
      });
      const label = math[1] ? inline(math[1].trim(), o) : '';
      html.push(`<figure class="formula" tabindex="0" role="group"${label ? ` aria-label="${attr(math[1].trim().replace(/[`*]/g, ''))}"` : ''}>${rows.join('')}${label ? `<figcaption>${label}</figcaption>` : ''}</figure>`);
      continue;
    }

    const walk = line.match(/^:::walkthrough\s+([\w-]+)\s*\|\s*([^|]+?)\s*(?:\|\s*(.*))?$/);
    if (walk) {
      if (!o.diagramSvg) throw new Error('No diagram loader supplied for ::walkthrough');
      const [, name, alt, caption = ''] = walk;
      if (alt.trim().length < 12) throw new Error('A walkthrough needs real alt text: ' + line);
      const {chunk, next} = block(body, i + 1, line, 'walkthrough block');
      i = next;
      const items = chunk.map((r) => {
        const m = r.match(/^\s*(\d+)\.\s+(.+)$/);
        if (!m) throw new Error(`Walkthrough ${name}: every line must be "N. text": ${r}`);
        return {n: Number(m[1]), text: m[2]};
      });
      let svg = o.diagramSvg(name);
      const marks = [...svg.matchAll(/data-step="(\d+)"/g)].map((m) => Number(m[1]));
      const want = items.map((x) => x.n);
      const missing = want.filter((n) => !marks.includes(n)), extra = marks.filter((n) => !want.includes(n));
      if (missing.length || extra.length || new Set(want).size !== want.length) throw new Error(`Walkthrough ${name}: markers ${JSON.stringify(marks)} and list ${JSON.stringify(want)} must match one to one`);
      const label = attr(alt);
      svg = /<svg\b[^>]*\baria-label="/.test(svg) ? svg.replace(/(<svg\b[^>]*?\s)aria-label="[^"]*"/, `$1aria-label="${label}"`) : svg.replace('<svg', `<svg role="img" aria-label="${label}"`);
      const list = items.sort((a, b) => a.n - b.n).map((x) => `<li class="wt-item" value="${x.n}"><span class="wt-n" aria-hidden="true">${x.n}</span><span>${inline(x.text, o)}</span></li>`);
      const open = svg.match(/^\s*<svg\b[^>]*>/)?.[0] ?? '';
      if (!/^\s*<svg(\s+[\w:-]+="[^"<]*")*\s*>$/.test(open)) throw new Error(`Walkthrough ${name}: the diagram's <svg> tag is malformed after the label was set (an unescaped quote or "<" in its aria-label?): ${open.slice(0, 120)}`);
      html.push(`<figure class="walk"><div class="walk-fig diagram">${svg}</div>${caption.trim() ? `<figcaption>${inline(caption.trim(), o)}</figcaption>` : ''}<ol class="walk-list">${list.join('')}</ol></figure>`);
      continue;
    }
    if (/^:::walkthrough/.test(line)) throw new Error('A walkthrough needs a diagram name and alt text: ' + line);
    const callout = line.match(/^:::callout\s+([\w-]+)\s*(?:\|\s*(.+))?$/);
    if (callout) {
      const tone = callout[1];
      if (!CALLOUT_TONES[tone]) throw new Error('Unknown callout tone: ' + tone + ' (use ' + Object.keys(CALLOUT_TONES).join(', ') + ')');
      const chunk: string[] = [];
      i++;
      while (i < body.length && !/^:::\s*$/.test(body[i])) chunk.push(body[i++]);
      if (i >= body.length) throw new Error('A callout is missing its closing ::: line');
      i++;
      if (!chunk.join('').trim()) throw new Error('An empty callout: ' + line);
      const title = callout[2]?.trim() || CALLOUT_TONES[tone];
      html.push(`<div class="callout callout-${tone}" role="note"><p class="callout-title">${inline(title, o)}</p>${render(chunk.join('\n'), o)}</div>`);
      continue;
    }
    if (/^:::callout/.test(line)) throw new Error('A callout needs a tone: ' + line);

    const annotated = line.match(/^:::annotated\s+(.+?)(?:\s*\|\s*(\w+))?\s*$/);
    if (annotated) {
      const lang = annotated[2] ?? 'json';
      const rows: string[] = [];
      i++;
      while (i < body.length && !/^:::\s*$/.test(body[i])) rows.push(body[i++]);
      if (i >= body.length) throw new Error('An annotated block is missing its closing ::: line');
      i++;
      const lines = rows.map((r) => {
        const at = r.indexOf(' ;; ');
        const code = at < 0 ? r : r.slice(0, at);
        const note = at < 0 ? '' : r.slice(at + 4).trim();
        return `<span class="aline"><span class="acode">${highlight(code, lang)}</span>${note ? `<span class="anote"> (${esc(note)})</span>` : ''}</span>`;
      });
      if (!rows.some((r) => r.includes(' ;; '))) throw new Error('An annotated block needs at least one ";; note": ' + line);
      html.push(`<figure class="annotated"><figcaption class="acap">${inline(annotated[1].trim(), o)}</figcaption><pre tabindex="0" role="region" aria-label="${esc(annotated[1].trim()).replaceAll('"', '&quot;')}"><code>${lines.join('\n')}</code></pre></figure>`);
      continue;
    }
    if (/^:::annotated/.test(line)) throw new Error('An annotated block needs a title: ' + line);

    const figure = line.match(/^::figure\s+(\S+)\s*\|\s*([^|]+?)\s*(?:\|\s*([^|]*))?$/);
    if (figure) {
      const [, name, alt, caption = ''] = figure;
      if (alt.trim().length < 12) throw new Error('A figure needs real alt text (at least 12 characters): ' + line);
      if (name.startsWith('/')) {
        const src = o.href(name);
        if (!/^\/(?!\/)/.test(src)) throw new Error('Invalid figure source: ' + src);
        html.push(`<figure class="plot"><img src="${attr(src)}" alt="${attr(alt)}" loading="lazy">${caption.trim() ? `<figcaption>${inline(caption.trim(), o)}</figcaption>` : ''}</figure>`);
      } else {
        // A diagram name is a file name in src/diagrams: nothing that could climb out of that folder.
        if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new Error('Invalid figure name "' + name + '" (lower-case letters, digits and hyphens only): ' + line);
        let svg = needDiagram(o)(name, caption.trim() ? inline(caption.trim(), o) : '');
        const label = attr(alt);
        svg = /<svg\b[^>]*\baria-label="/.test(svg) ? svg.replace(/(<svg\b[^>]*?\s)aria-label="[^"]*"/, `$1aria-label="${label}"`) : svg.replace('<svg', `<svg role="img" aria-label="${label}"`);
        html.push(svg);
      }
      i++; continue;
    }
    if (/^::figure/.test(line)) throw new Error('A figure needs a source, alt text and optionally a caption: ' + line);

    const frame = line.match(/^::frame\s+(\S+)\s*\|\s*(.+)$/);
    if (frame) {
      const src = o.href(frame[1]);
      // Only a page of this site (the guide embeds just the target-architecture diagram); no content uses another host.
      if (!/^\/(?!\/)/.test(src)) throw new Error('Invalid frame source (a frame must be a page of this site): ' + src);
      html.push(`<figure class="frame"><iframe src="${attr(src)}" title="${attr(frame[2].trim())}" loading="lazy"></iframe><figcaption>${inline(frame[2].trim(), o)} <a href="${attr(src)}">Open full page</a></figcaption></figure>`);
      i++; continue;
    }

    const image = line.match(/^::image\s+(\S+)\s*\|\s*([^|]+?)\s*\|\s*(.+)$/);
    if (image) {
      const src = o.href(image[1]);
      if (!/^\/(?!\/)/.test(src)) throw new Error('Invalid image source: ' + src);
      if (!image[2].trim()) throw new Error('An image needs alt text: ' + line);
      html.push(`<figure class="plot"><img src="${attr(src)}" alt="${attr(image[2])}" loading="lazy"><figcaption>${inline(image[3].trim(), o)}</figcaption></figure>`);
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
    while (i < body.length && body[i].trim() && !/^(```|:::|::diagram|::frame|::image|::tldr|::figure|::chart|::decisionlog|#{2,3}\s|\|)/.test(body[i]) && !/^(\s*)([-*]|\d+\.)\s+/.test(body[i])) para.push(body[i++]);
    if (!para.length) throw new Error('Unrecognised Markdown block: ' + line);
    const {out, local} = track(para.join(' '));
    html.push(`<p>${out}</p>`);
    flushNotes(local);
  }
  return html.join('\n');
}

export type Heading = {id: string; text: string; level: number};
export type Rendered = {html: string; headings: Heading[]; tags: string[]};

const unescapeHtml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

// The renderer's output with the page outline (## and ### headings, in order) and the distinct status tags
// ({tag:...} labels, metric, step, matrix and chart statuses) found in it.
export function renderMarkdown(src: string, opts: RenderOptions): Rendered {
  const html = render(src, opts);
  const headings = [...html.matchAll(/<h([23]) id="([^"]+)">([\s\S]*?)<\/h\1>/g)].map((m) => ({
    id: m[2], text: unescapeHtml(m[3].replace(/<[^>]+>/g, '')).trim(), level: Number(m[1]),
  }));
  const tags = [...new Set([...html.matchAll(/class="tag tag-([a-z-]+)"/g)].map((m) => m[1]))];
  return {html, headings, tags};
}
