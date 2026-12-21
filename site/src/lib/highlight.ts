// Tiny Monokai highlighter for the handful of languages the docs use.
// Output classes: tk-c comment, tk-s string, tk-n number, tk-k keyword, tk-g name, tk-o operator.

type Rule = [RegExp, string | ((m: string) => string)];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function run(code: string, rules: Rule[]): string {
  let out = '';
  let i = 0;
  while (i < code.length) {
    let hit: [string, string] | null = null;
    for (const [re, cls] of rules) {
      re.lastIndex = i;
      const m = re.exec(code);
      if (m && m.index === i && m[0].length) {
        hit = [m[0], typeof cls === 'function' ? cls(m[0]) : cls];
        break;
      }
    }
    if (hit) {
      out += hit[1] ? `<span class="${hit[1]}">${esc(hit[0])}</span>` : esc(hit[0]);
      i += hit[0].length;
    } else {
      out += esc(code[i]);
      i++;
    }
  }
  return out;
}

const sticky = (src: string) => new RegExp(src, 'y');

const json: Rule[] = [
  [sticky('"(?:[^"\\\\]|\\\\.)*"(?=\\s*:)'), 'tk-o'],
  [sticky('"(?:[^"\\\\]|\\\\.)*"'), 'tk-s'],
  [sticky('-?\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?'), 'tk-n'],
  [sticky('\\b(?:true|false|null)\\b'), 'tk-k'],
];

const bash: Rule[] = [
  [sticky('#[^\\n]*'), 'tk-c'],
  [sticky('"(?:[^"\\\\]|\\\\.)*"|\'[^\']*\''), 'tk-s'],
  [sticky('\\s--?[A-Za-z][\\w-]*'), (m) => m.replace(/^\s+/, '') ? 'tk-k' : ''],
  [sticky('\\b\\d+(?:\\.\\d+)*\\b'), 'tk-n'],
  [sticky('(?:^|(?<=\\n)|(?<=\\|\\s)|(?<=&&\\s))[A-Za-z_./-][\\w./-]*'), 'tk-g'],
];

const python: Rule[] = [
  [sticky('#[^\\n]*'), 'tk-c'],
  [sticky('"""[\\s\\S]*?"""|"(?:[^"\\\\\\n]|\\\\.)*"|\'(?:[^\'\\\\\\n]|\\\\.)*\''), 'tk-s'],
  [sticky('\\b(?:import|from|def|return|for|in|if|else|elif|assert|with|as|print|None|True|False|and|or|not|lambda)\\b'), 'tk-k'],
  [sticky('\\b\\d+(?:\\.\\d+)?\\b'), 'tk-n'],
  [sticky('[A-Za-z_]\\w*(?=\\()'), 'tk-g'],
  [sticky('[A-Za-z_]\\w*'), 'tk-g'],
  [sticky('==|!=|[-+*/%=]'), 'tk-o'],
];

const langs: Record<string, Rule[]> = {json, bash, sh: bash, python, py: python};

export function highlight(code: string, lang: string): string {
  const rules = langs[lang];
  return rules ? run(code, rules) : esc(code);
}
