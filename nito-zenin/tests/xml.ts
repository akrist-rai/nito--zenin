// A strict well-formedness check for the SVG this site ships (no XML parser is a dependency, and python/xmllint must not be needed).
// It enforces what a browser's XML parser enforces for inline SVG in an .svg file: matched tags, quoted attributes with no
// duplicates, no raw "<" in attribute values, only known entities, and nothing but whitespace between attributes.
// Returns the elements' attributes so tests can look at what the markup really contains.
export type XmlElement = {name: string; attrs: Record<string, string>};

const NAME = '[A-Za-z_][\\w.:-]*';
const ENTITY = /&(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/y;

function checkText(s: string, where: string) {
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '<') throw new Error(`${where}: raw "<"`);
    if (s[i] === '&') { ENTITY.lastIndex = i; if (!ENTITY.test(s)) throw new Error(`${where}: bare "&" near "${s.slice(i, i + 12)}"`); }
  }
}

export function parseXml(src: string, label = 'xml'): XmlElement[] {
  const out: XmlElement[] = [];
  const stack: string[] = [];
  let i = 0;
  const fail = (why: string) => { throw new Error(`${label}: ${why} at offset ${i} ("${src.slice(Math.max(0, i - 20), i + 60).replace(/\s+/g, ' ')}")`); };
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    const text = src.slice(i, lt < 0 ? src.length : lt);
    try { checkText(text, label); } catch (e) { fail((e as Error).message); }
    if (text.trim() && !stack.length) fail('text outside the root element');
    if (lt < 0) break;
    i = lt;
    if (src.startsWith('<!--', i)) { const e = src.indexOf('-->', i); if (e < 0) fail('unterminated comment'); i = e + 3; continue; }
    if (src.startsWith('<?', i)) { const e = src.indexOf('?>', i); if (e < 0) fail('unterminated processing instruction'); i = e + 2; continue; }
    if (src.startsWith('<![CDATA[', i)) { const e = src.indexOf(']]>', i); if (e < 0) fail('unterminated CDATA'); i = e + 3; continue; }
    if (src.startsWith('</', i)) {
      const m = new RegExp(`^<\\/(${NAME})\\s*>`).exec(src.slice(i));
      if (!m) fail('malformed closing tag');
      if (stack.pop() !== m![1]) fail(`closing tag </${m![1]}> does not match`);
      i += m![0].length;
      continue;
    }
    const open = new RegExp(`^<(${NAME})`).exec(src.slice(i));
    if (!open) fail('"<" that does not start a tag');
    const name = open![1];
    let j = i + open![0].length;
    const attrs: Record<string, string> = {};
    for (;;) {
      const ws = /^\s*/.exec(src.slice(j))![0];
      j += ws.length;
      if (src[j] === '>' || src.startsWith('/>', j)) break;
      if (!ws) { i = j; fail(`attribute not separated by whitespace in <${name}>`); }
      const a = new RegExp(`^(${NAME})\\s*=\\s*("([^"<]*)"|'([^'<]*)')`).exec(src.slice(j));
      if (!a) { i = j; fail(`malformed attribute in <${name}> (an unescaped quote or "<" in a value?)`); }
      const val = a![3] ?? a![4];
      try { checkText(val, `${label} <${name} ${a![1]}>`); } catch (e) { i = j; fail((e as Error).message); }
      if (a![1] in attrs) { i = j; fail(`duplicate attribute ${a![1]} in <${name}>`); }
      attrs[a![1]] = val;
      j += a![0].length;
    }
    out.push({name, attrs});
    const selfClose = src.startsWith('/>', j);
    i = j + (selfClose ? 2 : 1);
    if (!selfClose) stack.push(name);
  }
  if (stack.length) fail(`unclosed <${stack[stack.length - 1]}>`);
  if (!out.length) fail('no elements');
  return out;
}

// Every <svg ...>...</svg> inside an HTML page, as strings (SVG has no nested <svg> in this site).
export function inlineSvgs(html: string): string[] {
  return html.match(/<svg\b[\s\S]*?<\/svg>/g) ?? [];
}
