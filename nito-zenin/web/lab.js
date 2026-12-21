import './lab.css'
import {replaySettings} from './replay.js'
import {saving, describe} from './savings.js'

const el = id => document.getElementById(id)
const percent = v => Math.round(v * 100) + '%'
const minutes = v => Math.round(v).toLocaleString('en-IN')
const names = {fastest:'Fastest (herd)', logit:'Softmax riders', split:'Split', periodic:'Split + learned wait', coordinated:'Coordinated'}
const guide = (import.meta.env.VITE_GUIDE_URL || 'http://127.0.0.1:8788/').replace(/\/*$/, '/')
el('guideLink').href = guide + 'docs/evidence/'
el('detectorLink').href = guide + 'docs/detector/'
const signed = v => v === null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%'
let result

for (const [key,value] of Object.entries(replaySettings(location.search))) {
  el(key).value = String(value)
}

function inspect() {
  const i = Number(el('step').value)
  const {windows, policies, model, detection_s, event} = result
  const w = windows[i]
  const params = new URLSearchParams({event,seed:result.seed,demand:result.demand,step:i})
  history.replaceState(null,'','?' + params)
  const base = policies.fastest.history[i]
  const soft = policies.logit.history[i]
  const plan = policies.coordinated.history[i]
  el('clock').textContent = Math.floor(w.elapsed_s / 60) + (w.elapsed_s % 60 ? ':30' : ':00')
  for (const bar of el('bars').children) bar.classList.toggle('active', Number(bar.dataset.i) === i)
  const state = w.alert ? 'Avoidance warning' : 'Monitoring'
  const eventInfo = event === 'none' ? 'No change injected.' :
    `Choices shift from minute 6 to 12. ${detection_s ? 'The monitor raised a warning during the shift.' : 'The monitor raised no warning during the shift.'}`
  el('signal').textContent = `${state} · ${percent(w.share)} chose B against a ${percent(w.reference)} reference. ${eventInfo}`
  el('routes').innerHTML = ['A','B','C','D','E'].map(k => {
    const values = [base.counts[k] || 0, soft.counts[k] || 0, plan.counts[k] || 0]
    const max = Math.max(1, result.demand - Math.floor(result.demand / 3))
    return `<div class="route"><b>${k}</b><div>${values.map(n =>
      `<div><i style="width:${percent(n / max)}"></i>${n}</div>`).join('')}</div></div>`
  }).join('')
  el('junction').textContent = `Junction J load · ${percent(base.usage.J)} with fastest routes, ${percent(soft.usage.J)} with softmax riders, ${percent(plan.usage.J)} with coordination. ${plan.usage.J > 1 ? 'J remains overloaded.' : ''}`
  el('waits').innerHTML = [['Predicted wait',w.predicted_s],['Simulated wait',w.wait_s],
    ['Typical wait model · mean error',model.typical_mae_s],['Learned model · mean error',model.replay_mae_s]]
    .map(([title,v]) => `<dt>${title}</dt><dd>${v.toFixed(1)} s</dd>`).join('')
}

function render() {
  const {policies, windows, model} = result
  el('vsFastest').textContent = describe(saving(policies, 'fastest'))
  el('vsLogit').textContent = describe(saving(policies, 'logit'))
  document.querySelector('tbody').innerHTML = Object.entries(names).map(([key, name]) => {
    const p = policies[key]
    const own = key === 'coordinated'
    const cells = ['fastest', 'logit'].map(b => key === b ? '<td>baseline</td>' : `<td>${signed(saving(policies, b, key))}</td>`).join('')
    return `<tr${own ? ' class="ours"' : ''}><th scope="row">${name}</th><td>${minutes(p.minutes)}</td><td>${minutes(p.other_minutes)}</td><td>${percent(p.peak)}</td>${cells}</tr>`
  }).join('')
  el('cycle').textContent = model.period_s ? `The best recurring pattern repeats every ${model.period_s} seconds.` :
    'No reliable cycle emerged. Using the typical wait.'
  el('bars').innerHTML = windows.map((w,i) =>
    `<div data-i="${i}"><i style="height:${percent(w.share)}"></i></div>`).join('')
  inspect()
}

async function run(e) {
  e?.preventDefault()
  const form = document.querySelector('form')
  const query = new URLSearchParams(['event','seed','demand'].map(key=>[key, el(key).value]))
  for (const control of form.elements) control.disabled = true
  el('status').textContent = 'Running five policies…'
  el('results').hidden = true
  try {
    const response = await fetch('/api/coordination/replay?' + query, {signal:AbortSignal.timeout(30000)})
    if (!response.ok) throw Error()
    result = await response.json()
    render()
    el('results').hidden = false
    el('status').textContent = ''
  } catch {
    el('status').textContent = 'Replay unavailable. Check the local server and try again.'
  } finally {
    for (const control of form.elements) control.disabled = false
  }
}
el('bars').onclick = e => {
  const bar = e.target.closest('[data-i]')
  if (bar) { el('step').value = bar.dataset.i; inspect() }
}
el('step').oninput = inspect
document.querySelector('form').onsubmit = run
document.querySelector('form').oninput = () => { el('results').hidden = true }
run()
