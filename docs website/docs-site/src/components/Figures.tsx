const INK = 'var(--color-text-primary)';
const QUIET = 'var(--color-text-secondary)';
const EDGE = 'var(--color-border-emphasized)';
const ACCENT = 'var(--color-accent)';
const ACCENT_FILL = 'color-mix(in srgb, var(--color-accent) 12%, transparent)';

function Arrow({id}: {id: string}) {
  return (
    <defs>
      <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M0 0L10 5L0 10z" fill={EDGE} />
      </marker>
    </defs>
  );
}

type Box = {x: number; y: number; w: number; h: number; name: string; body?: string; isNew?: boolean};

function B({x, y, w, h, name, body, isNew}: Box) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={8} fill={isNew ? ACCENT_FILL : 'none'} stroke={isNew ? ACCENT : EDGE} strokeWidth={isNew ? 2 : 1.25} />
      <text x={x + w / 2} y={y + (body ? 24 : h / 2 + 4)} textAnchor="middle" fontSize={13} fontWeight={600} fill={INK}>{name}</text>
      {body && <text x={x + w / 2} y={y + 42} textAnchor="middle" fontSize={11.5} fill={QUIET}>{body}</text>}
    </g>
  );
}

export function PipelineFigure() {
  const row = 92, w = 150, h = 60;
  const xs = [24, 202, 380, 558];
  const items = [
    {name: 'Sensors', body: 'speeds, 5-min steps'},
    {name: 'Mask + split', body: 'observed only, in time'},
    {name: 'GAT + Mamba', body: 'space, then time'},
    {name: 'Laplace head', body: 'mean + scale, 12 steps'},
  ];
  const row2 = [
    {name: 'Router', body: 'best + alternate route'},
    {name: 'Guarded split', body: 'max step 0.15'},
    {name: 'Simulator', body: 'vehicles take time'},
    {name: 'Travel times', body: 'computed afterwards'},
  ];
  return (
    <svg viewBox="0 0 760 290" role="img" aria-label="Sensors feed a forecaster whose output drives a router and simulator">
      <Arrow id="pipe-arrow" />
      <text x={24} y={28} fontSize={15} fontWeight={600} fill={INK}>Forecasts feed the router; the simulator scores the result</text>
      <text x={24} y={row - 14} fontSize={11.5} fontWeight={600} fill={QUIET}>Phase 1: forecast</text>
      {items.map((it, i) => <B key={it.name} x={xs[i]} y={row} w={w} h={h} name={it.name} body={it.body} />)}
      {[0, 1, 2].map((i) => <path key={i} d={`M${xs[i] + w} ${row + h / 2}H${xs[i + 1]}`} stroke={EDGE} strokeWidth={1.25} fill="none" markerEnd="url(#pipe-arrow)" />)}
      <path d={`M${xs[3] + w / 2} ${row + h}V${row + h + 28}H${xs[0] + w / 2}V${row + h + 56}`} stroke={EDGE} strokeWidth={1.25} fill="none" markerEnd="url(#pipe-arrow)" />
      <text x={xs[0] + w / 2 + 12} y={row + h + 22} fontSize={11.5} fill={QUIET}>forecast and scale</text>
      {row2.map((it, i) => <B key={it.name} x={xs[i]} y={row + h + 56} w={w} h={h} name={it.name} body={it.body} isNew={i === 3} />)}
      {[0, 1, 2].map((i) => <path key={i} d={`M${xs[i] + w} ${row + h + 56 + h / 2}H${xs[i + 1]}`} stroke={EDGE} strokeWidth={1.25} fill="none" markerEnd="url(#pipe-arrow)" />)}
    </svg>
  );
}

const LW = 158, BX = [40, 214, 388, 562];

export function V2Figure() {
  const lanes: {name: string; y: number; link: boolean; boxes: [string, string, boolean][]}[] = [
    {name: 'Data', y: 64, link: false, boxes: [['Sensors', 'speed, flow, weather', false], ['Fault + imputer', 'mask, fill gaps', true], ['Real data', 'METR-LA, LargeST', true], ['Drift scenarios', 'closure, outage', true]]},
    {name: 'Forecaster', y: 192, link: true, boxes: [['Embeddings', 'node + time of day', true], ['GAT + time Mamba', 'the v1 core', false], ['Sensor-axis Mamba', 'ordered scan', true], ['Heads', 'Laplace + conformal', true]]},
    {name: 'Adaptation', y: 320, link: false, boxes: [['Residual corrector', 'online, no retrain', true], ['Adapters', 'per city or regime', true], ['Pretraining', 'mask and rebuild', true], ['Foundation model', 'cold-start fallback', true]]},
    {name: 'Controller and test', y: 448, link: true, boxes: [['Risk cost', 'conformal upper bound', true], ['Optimal split', 'damped by interval', true], ['Simulator', 'v1 model, extended', false], ['Evaluation', 'multi-seed, p95 time', true]]},
  ];
  return (
    <svg viewBox="0 0 760 576" role="img" aria-label="v2 keeps the GAT and Mamba core and adds a layer around it">
      <Arrow id="v2-arrow" />
      <text x={24} y={28} fontSize={15} fontWeight={600} fill={INK}>v2 keeps the GAT and Mamba core and adds a layer around it</text>
      <rect x={24} y={38} width={14} height={10} rx={3} fill={ACCENT_FILL} stroke={ACCENT} strokeWidth={2} />
      <text x={44} y={47} fontSize={11.5} fill={QUIET}>new in v2</text>
      <rect x={128} y={38} width={14} height={10} rx={3} fill="none" stroke={EDGE} strokeWidth={1.25} />
      <text x={148} y={47} fontSize={11.5} fill={QUIET}>from v1</text>
      {lanes.map((l, li) => (
        <g key={l.name}>
          <rect x={24} y={l.y} width={712} height={104} rx={8} fill="none" stroke="var(--color-border)" />
          <text x={40} y={l.y + 20} fontSize={11.5} fontWeight={600} fill={QUIET}>{l.name}</text>
          {l.boxes.map(([name, body, isNew], i) => <B key={name} x={BX[i]} y={l.y + 32} w={LW} h={56} name={name} body={body} isNew={isNew} />)}
          {l.link && [0, 1, 2].map((i) => <path key={i} d={`M${BX[i] + LW} ${l.y + 60}H${BX[i + 1]}`} stroke={EDGE} strokeWidth={1.25} fill="none" markerEnd="url(#v2-arrow)" />)}
          {li === 0 && <path d={`M${BX[0] + LW} ${l.y + 60}H${BX[1]}`} stroke={EDGE} strokeWidth={1.25} fill="none" markerEnd="url(#v2-arrow)" />}
          {li < 3 && <path d={`M380 ${l.y + 104}V${l.y + 128}`} stroke={EDGE} strokeWidth={1.25} fill="none" markerEnd="url(#v2-arrow)" />}
        </g>
      ))}
    </svg>
  );
}

export function RoadmapFigure() {
  const px = [24, 200, 376, 552], W = 160, y0 = 56, H = 160;
  const phases = [
    {name: '1 Evidence', main: true, lines: ['Real METR-LA data', '3+ seeds, CI', 'Node/time embeddings', 'Conformal wrapper'], gate: ['Gate: beats v1 on', 'real data, 3 seeds']},
    {name: '2 Model', main: false, lines: ['Sensor-axis Mamba', 'Imputer front-end', 'GBM residual model', 'Ablation per part'], gate: ['Gate: each part', 'helps in ablation']},
    {name: '3 Control', main: false, lines: ['Optimal split', 'Ignoring drivers', 'Conformal risk cost', 'Incident stress test'], gate: ['Gate: lower p95 time', 'than reactive (CI)']},
    {name: '4 Adapt + scale', main: false, lines: ['Residual corrector', 'Adapters, pretraining', 'Foundation baseline', 'Region pooling', 'Serving + dashboard'], gate: ['Gate: stable under', 'drift scenario']},
  ];
  return (
    <svg viewBox="0 0 760 290" role="img" aria-label="Evidence comes first, then model, control and adaptation, each behind a gate">
      <Arrow id="road-arrow" />
      <text x={24} y={28} fontSize={15} fontWeight={600} fill={INK}>Evidence comes first; each phase ends at a gate</text>
      {phases.map((p, i) => (
        <g key={p.name}>
          <rect x={px[i]} y={y0} width={W} height={H} rx={8} fill={p.main ? ACCENT_FILL : 'none'} stroke={p.main ? ACCENT : EDGE} strokeWidth={p.main ? 2 : 1.25} />
          <text x={px[i] + 16} y={y0 + 26} fontSize={13} fontWeight={600} fill={INK}>{p.name}</text>
          {p.lines.map((t, j) => <text key={t} x={px[i] + 16} y={y0 + 54 + 20 * j} fontSize={11.5} fill={INK}>{t}</text>)}
          <path d={`M${px[i] + W / 2} ${y0 + H - 8}l8 8l-8 8l-8 -8z`} fill="var(--color-background-surface)" stroke={EDGE} strokeWidth={1.25} />
          <text x={px[i] + W / 2} y={y0 + H + 28} textAnchor="middle" fontSize={11.5} fill={QUIET}>{p.gate[0]}</text>
          <text x={px[i] + W / 2} y={y0 + H + 44} textAnchor="middle" fontSize={11.5} fill={QUIET}>{p.gate[1]}</text>
          {i < 3 && <path d={`M${px[i] + W} ${y0 + 80}H${px[i + 1]}`} stroke={EDGE} strokeWidth={1.25} fill="none" markerEnd="url(#road-arrow)" />}
        </g>
      ))}
    </svg>
  );
}

export const FIGURES: Record<string, {el: React.ReactNode; caption: string}> = {
  pipeline: {el: <PipelineFigure />, caption: 'Phase 1 forecasts, phase 2 routes and scores. Accent marks the simulator output that closes the loop.'},
  v2: {el: <V2Figure />, caption: 'v2 architecture: four layers, 13 new pieces around the v1 core.'},
  roadmap: {el: <RoadmapFigure />, caption: 'Roadmap: four phases, four gates. Phases are ordered by dependency, not scaled to dates.'},
};
