// A small TeX-subset to MathML compiler for the guide's formulas. Build time only: no fonts, no scripts, no requests.
// Browsers render MathML natively and screen readers read it; the TeX source is kept in `alttext`.
//
// Supported: letters (one <mi> each), numbers, + - = < > , ; : ( ) [ ] | / ! ' and
//   x_{..}  x^{..}  x_a^b       sub/superscripts on the previous atom
//   \frac{a}{b}  \sqrt{x}  \text{words}  \mathrm{name}  \hat{x}  \bar{x}  \tilde{x}
//   \sum \prod (limits under/over in display mode)  \max \min \ln \log \exp \arg \Pr (upright operator names)
//   greek letters (\alpha .. \omega, \Delta, \Sigma, ...) and \ell, \cdot \times \le \ge \ne \approx \in \to \leftarrow \infty
//   \mid \lbrace \rbrace \{ \} \, \; \quad \left( \right) (treated as plain fences)

const GREEK: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', eta: 'η', theta: 'θ', lambda: 'λ', mu: 'μ', nu: 'ν',
  pi: 'π', ell: 'ℓ', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', kappa: 'κ', xi: 'ξ', zeta: 'ζ',
  Delta: 'Δ', Sigma: 'Σ', Theta: 'Θ', Lambda: 'Λ', Phi: 'Φ', Omega: 'Ω', Gamma: 'Γ', Pi: 'Π',
};
const OPS: Record<string, string> = {
  cdot: '·', times: '×', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', in: '∈', to: '→', leftarrow: '←',
  rightarrow: '→', infty: '∞', mid: '|', lbrace: '{', rbrace: '}', pm: '±', sim: '∼', propto: '∝', ldots: '…', cdots: '⋯',
  forall: '∀', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', gets: '←', mapsto: '↦', sqcup: '⊔', cup: '∪', cap: '∩',
};
const BIG: Record<string, string> = {sum: '∑', prod: '∏'};
const NAMED = new Set(['max', 'min', 'ln', 'log', 'exp', 'arg', 'Pr', 'softmax', 'argmax', 'argmin', 'median', 'mean', 'sd']);
const ACCENT: Record<string, string> = {hat: '^', bar: '¯', tilde: '~'};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

class Parser {
  i = 0;
  constructor(private s: string, private display: boolean) {}
  fail(why: string): never { throw new Error(`Formula "${this.s}": ${why}`); }
  ws() { while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++; }
  group(): string {
    this.ws();
    if (this.s[this.i] === '{') {
      this.i++;
      const out = this.list('}');
      if (this.s[this.i] !== '}') this.fail('missing }');
      this.i++;
      return `<mrow>${out}</mrow>`;
    }
    const a = this.atom();
    if (a === null) this.fail('expected an argument');
    return a.xml;
  }
  rawGroup(): string {
    this.ws();
    if (this.s[this.i] !== '{') this.fail('expected {');
    const end = this.s.indexOf('}', this.i);
    if (end < 0) this.fail('missing }');
    const t = this.s.slice(this.i + 1, end);
    this.i = end + 1;
    return t;
  }
  // One atom: returns its MathML and whether scripts on it go under/over (display big operators).
  atom(): {xml: string; big?: boolean} | null {
    this.ws();
    const c = this.s[this.i];
    if (c === undefined || c === '}') return null;
    if (c === '{') return {xml: this.group()};
    if (c === '\\') {
      const m = this.s.slice(this.i + 1).match(/^([A-Za-z]+|.)/);
      if (!m) this.fail('dangling backslash');
      const name = m![1];
      this.i += 1 + name.length;
      if (name === 'frac') { const a = this.group(), b = this.group(); return {xml: `<mfrac>${a}${b}</mfrac>`}; }
      if (name === 'sqrt') return {xml: `<msqrt>${this.group()}</msqrt>`};
      if (name === 'text') return {xml: `<mtext>${esc(this.rawGroup()).replace(/^ +| +$/g, (m) => '\u00a0'.repeat(m.length))}</mtext>`}; // edge spaces would collapse in <mtext>
      if (name === 'mathrm' || name === 'operatorname') return {xml: `<mi mathvariant="normal">${esc(this.rawGroup())}</mi>`};
      if (ACCENT[name]) return {xml: `<mover accent="true">${this.group()}<mo>${ACCENT[name]}</mo></mover>`};
      if (name === 'left' || name === 'right') { this.ws(); const f = this.s[this.i] === '\\' ? (this.i += 2, this.s[this.i - 1]) : this.s[this.i++]; return {xml: `<mo>${esc(f === '.' ? '' : f)}</mo>`}; }
      if (GREEK[name]) return {xml: `<mi>${GREEK[name]}</mi>`};
      if (OPS[name]) return {xml: `<mo>${OPS[name]}</mo>`};
      if (BIG[name]) return {xml: `<mo largeop="true">${BIG[name]}</mo>`, big: this.display};
      if (NAMED.has(name)) return {xml: `<mi mathvariant="normal">${name}</mi>`, big: this.display && (name === 'max' || name === 'min' || name === 'argmax' || name === 'argmin')};
      if (name === ',') return {xml: '<mspace width="0.17em"/>'};
      if (name === ';') return {xml: '<mspace width="0.28em"/>'};
      if (name === 'quad') return {xml: '<mspace width="1em"/>'};
      if (name === '{' || name === '}' || name === '|' || name === '%' || name === '_' || name === '#') return {xml: `<mo>${esc(name)}</mo>`};
      this.fail(`unknown command \\${name}`);
    }
    const num = this.s.slice(this.i).match(/^\d+(?:\.\d+)?/);
    if (num) { this.i += num[0].length; return {xml: `<mn>${num[0]}</mn>`}; }
    if (/[A-Za-z]/.test(c)) { this.i++; return {xml: `<mi>${c}</mi>`}; }
    if ('+-=<>,;:()[]|/!\'.*'.includes(c)) {
      this.i++;
      const ch = c === '-' ? '−' : c === '*' ? '∗' : c === '\'' ? '′' : c;
      const fence = '()[]|'.includes(c) ? ' stretchy="false"' : '';
      return {xml: `<mo${fence}>${esc(ch)}</mo>`};
    }
    this.fail(`unexpected character "${c}"`);
  }
  list(stop?: string): string {
    const out: string[] = [];
    for (;;) {
      this.ws();
      if (this.i >= this.s.length || (stop && this.s[this.i] === stop)) break;
      const a = this.atom();
      if (!a) break;
      let sub = '', sup = '';
      for (;;) {
        this.ws();
        const ch = this.s[this.i];
        if (ch === '_' && !sub) { this.i++; sub = this.group(); }
        else if (ch === '^' && !sup) { this.i++; sup = this.group(); }
        else break;
      }
      if (sub && sup) out.push(a.big ? `<munderover>${a.xml}${sub}${sup}</munderover>` : `<msubsup>${a.xml}${sub}${sup}</msubsup>`);
      else if (sub) out.push(a.big ? `<munder>${a.xml}${sub}</munder>` : `<msub>${a.xml}${sub}</msub>`);
      else if (sup) out.push(a.big ? `<mover>${a.xml}${sup}</mover>` : `<msup>${a.xml}${sup}</msup>`);
      else out.push(a.xml);
    }
    return out.join('');
  }
}

export function texToMathML(tex: string, display = false): string {
  const p = new Parser(tex.trim(), display);
  const body = p.list();
  if (p.i < tex.trim().length) p.fail('unbalanced }');
  if (!body) p.fail('empty formula');
  return `<math xmlns="http://www.w3.org/1998/Math/MathML"${display ? ' display="block"' : ''} alttext="${esc(tex.trim())}"><mrow>${body}</mrow></math>`;
}

// A tiny well-formedness check used by the tests: every opened tag is closed in order.
export function balancedXml(xml: string): boolean {
  const stack: string[] = [];
  for (const m of xml.matchAll(/<(\/?)([a-z]+)\b[^>]*?(\/?)>/g)) {
    if (m[3]) continue;
    if (!m[1]) stack.push(m[2]);
    else if (stack.pop() !== m[2]) return false;
  }
  return stack.length === 0;
}
