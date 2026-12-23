// The map: MapLibre draws the streets, three.js everything that stands on them. One stage shows both views, the plan and the drive.
import * as maplibre from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import worker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import * as THREE from 'three';
import { INK, WHITE, YELLOW, hatch, lines, look, style } from './paint.js';
import { print, strip } from './print.js';
import { models } from './models.js';
import { library } from './houses.js';
import { town } from './town.js';
import { towers } from './towers.js';
import { along, flat, measure, place } from './ride.js';
import { long, urgent } from './words.js';

maplibre.setWorkerUrl(worker);
const NONE = lines([]), KEPT = 380; // metres of road that are already clear in front of the ambulance
const mix = (a, b, u) => a + (b - a) * u, turnTo = (a, b, u) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u;

/** onpick: a tap on the map, as longitude and latitude. reduced: nothing moves by itself. */
export async function stage(node, { onpick, reduced = false, centre }) {
  await Promise.all(['700 20px "NL Grot"', '700 20px "NL Type"'].map((f) => document.fonts.load(f)));
  const small = () => node.clientWidth < 700;
  let state = { city: 'bengaluru', who: 'everyone', driving: false, slow: NONE, answer: null, from: null, to: null };
  const map = new maplibre.Map({
    container: node, attributionControl: false, maxPitch: 80, minZoom: 9.5, center: centre, zoom: 12.2, pitch: 50, canvasContextAttributes: { antialias: true }, dragRotate: true,
    style: style({ colours: look(false), driving: false, small: small(), slow: NONE, others: [], hide: [] })
  });
  map.touchZoomRotate.enable(); map.keyboard.enable();
  for (const tone of [false, true]) for (const view of ['plan', 'street']) map.once('styledata', () => { const c = look(tone); if (!map.hasImage(`${c.name} ${view}`)) map.addImage(`${c.name} ${view}`, ...hatch(c.tone, view)); });
  map.on('click', (e) => { if (!state.driving) onpick?.([e.lngLat.lng, e.lngLat.lat]); });

  // --- three.js ---
  const scene = new THREE.Scene(), top = new THREE.Scene(), camera = new THREE.Camera(), kit = print(), pixel = { value: 1 }, half = { value: 1 }, edgeHalf = { value: 1 }, stripeHalf = { value: 1 }, lift = { value: 0 }, gone = { value: -1 };
  const books = {}, files = () => (books[state.city] ??= library(state.city));
  let world = flat(centre), trip = null, city = null, set = {}, shapes = null, renderer = null, paper = null;
  const spot = new THREE.Object3D(), things = {
    /** Shows a list of {x, y, z, turn, size} with one model. */
    fill(kind, list) {
      const g = shapes[kind], had = set[kind];
      let m = had;
      if (!had || had.room < list.length) {
        if (had) scene.remove(had.body, had.shade);
        const room = Math.ceil(Math.max(16, list.length) * 1.5), body = new THREE.InstancedMesh(g, kit.solid, room), shade = new THREE.InstancedMesh(g, kit.solidShade, room);
        shade.instanceMatrix = body.instanceMatrix; body.renderOrder = 7; shade.renderOrder = 8; body.frustumCulled = shade.frustumCulled = false;
        scene.add(body, shade); m = set[kind] = { room, body, shade };
      }
      list.forEach((t, i) => { spot.position.set(t.x, t.y, t.z ?? 0.25); spot.rotation.set(0, 0, t.turn); spot.scale.setScalar(Math.max(0.001, t.size)); spot.updateMatrix(); m.body.setMatrixAt(i, spot.matrix); });
      m.body.count = m.shade.count = list.length; m.body.instanceMatrix.needsUpdate = true;
    }
  };
  function clear() {
    for (const part of [scene, top]) { part.traverse((o) => { if (o.geometry && !Object.values(shapes ?? {}).includes(o.geometry)) o.geometry.dispose(); }); part.clear(); }
    set = {}; city?.drop(); city = null;
  }
  const add = (g, material, order, where = scene) => { const o = new THREE.Mesh(g, material); o.frustumCulled = false; o.renderOrder = order; where.add(o); return o; };

  /** Two layers: what stands in the city, under the names, and the trip of the plan, above everything. */
  const layer = (id, part) => ({
    id, type: 'custom', renderingMode: '3d',
    onAdd(m, gl) { if (renderer) return; renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true }); renderer.autoClear = false; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; },
    render(gl, args) {
      if (!part.children.length) return;
      const { x0, y0, unit } = world;
      camera.projectionMatrix = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix).multiply(new THREE.Matrix4().makeTranslation(x0, y0, 0).scale(new THREE.Vector3(unit, -unit, unit)));
      const e = new THREE.Vector4(0, 0, 1, 0).applyMatrix4(camera.projectionMatrix.clone().invert()), eye = kit.uniforms.eye.value.set(e.x / e.w, e.y / e.w); // where the camera stands
      kit.uniforms.up.value = state.driving ? e.z / e.w : 1e6; kit.uniforms.small.value = state.driving || map.getZoom() > 15.5 ? 0 : 1;
      pixel.value = 40075016.686 * Math.cos((map.getCenter().lat * Math.PI) / 180) / 512 / 2 ** map.getZoom();
      const s = small() ? 0.72 : 1;
      if (state.driving) { edgeHalf.value = 4.3; half.value = 3.3; lift.value = 0; }
      else {
        edgeHalf.value = 8.5 * s * pixel.value; half.value = 5.4 * s * pixel.value; stripeHalf.value = 1.25 * s * pixel.value; lift.value = 9 * s * pixel.value;
        const c = world.metres(map.getCenter().toArray()), away = Math.max(200, Math.hypot(c[0] - eye.x, c[1] - eye.y));
        kit.uniforms.car.value.copy(eye); kit.uniforms.near.value = away * 1.5; kit.uniforms.end.value = away * 3.6;
      }
      renderer.resetState(); renderer.clearStencil(); if (part === top) renderer.clearDepth(); renderer.render(part, camera);
    }
  });

  // --- signs ---
  let signs = [], turn = null;
  function sign(at, kind, html, offset = [0, 0], anchor = 'bottom') {
    const el = document.createElement('div'); el.className = `sign ${kind}`; el.innerHTML = kind === 'foot' ? html : `<div class="board">${html}</div>`;
    const m = new maplibre.Marker({ element: el, anchor, offset }).setLngLat(at).addTo(map); signs.push(m); return m;
  }
  /** Slides the board of a sign sideways so that it stays in the picture while its post does. */
  function hold(m) {
    const board = m.getElement().firstElementChild, x = map.project(m.getLngLat()).x, w = node.clientWidth, h = board.offsetWidth / 2 + 6;
    board.style.transform = x < -20 || x > w + 20 ? '' : `translateX(${Math.round(Math.max(h, Math.min(w - h, x)) - x)}px)`;
  }
  map.on('move', () => { for (const m of signs) if (!m.getElement().classList.contains('foot') && !m.getElement().classList.contains('way')) hold(m); });
  const brief = (s) => { const n = s.toLowerCase(); const most = small() ? 18 : 28; return n.length > most ? `${n.slice(0, most - 2).trim()}…` : n; };
  const safe = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

  function draw() {
    const { who, driving, answer, slow, from, to } = state, colours = look(urgent(who));
    signs.forEach((m) => m.remove()); signs = []; turn = null;
    clear(); detail = -1; kit.tones(colours); shapes = models(colours);
    const hide = driving ? (answer?.steps ?? []).map((s) => s.street) : [from, to].filter(Boolean).map((p) => p.name.toLowerCase());
    for (const id of ['trip', 'city']) if (map.getLayer(id)) map.removeLayer(id); // the style is compared layer by layer, and does not know these two
    map.setStyle(style({ colours, driving, small: small(), slow: driving ? NONE : slow, others: driving ? [] : (answer?.others ?? []).slice(0, small() ? 2 : 3).map((o) => o.line), hide }), { diff: true });
    if (!map.getLayer('city')) map.addLayer(layer('city', scene), driving ? undefined : 'others edge');
    if (!map.getLayer('trip')) map.addLayer(layer('trip', top));
    map.setVerticalFieldOfView(driving ? 46 : 36.87);
    world = flat(answer ? answer.line[Math.floor(answer.line.length / 2)] : map.getCenter().toArray());
    if (answer) {
      const route = answer.line.map(world.metres), far = measure(route);
      trip = { route, far, total: far[far.length - 1], clock: answer.clock, steps: answer.steps };
      const round = strip(route, far), thin = strip(route, far, false);
      if (driving) {
        paper = add(new THREE.PlaneGeometry(9000, 9000), kit.paper, 0);
        add(round, kit.band({ top: WHITE, half: edgeHalf, lift }), 1); add(round, kit.band({ top: INK, done: colours.mid, half, lift, gone }), 2);
        add(thin, kit.band({ top: YELLOW, half, lift, gone, arrows: 'if(run<gone+9.||abs(across)>.78||mod(run+abs(across)*4.2,17.)>2.6)discard;' }), 3);
        city = town({ map, scene, kit, things, metres: world.metres, globe: world.globe, route, files: files() });
      } else {
        // the trip lies on the city like a strip of card
        const down = { value: 0 };
        add(round, kit.band({ top: WHITE, half: edgeHalf, lift: down }), 1, top);
        add(round, kit.band({ top: INK, side: colours.dark, half, lift, flat: false }), 2, top);
        add(thin, kit.band({ top: WHITE, half: stripeHalf, lift, arrows: 'if(mod(run/half_,14.)>6.)discard;' }), 3, top);
      }
    } else trip = null;
    if (!driving) {
      add(new THREE.PlaneGeometry(200000, 200000), kit.paper, 0);
      const base = (at, colour) => sign(at, 'foot', `<i style="background:${colour}"></i>`, [0, 0], 'center');
      if (from) { base([from.lon, from.lat], WHITE); sign([from.lon, from.lat], 'name', safe(brief(from.name)), [0, -8]); }
      if (to) { base([to.lon, to.lat], YELLOW); sign([to.lon, to.lat], 'name', safe(brief(to.name)), [0, -8]); }
    }
    map.triggerRepaint();
  }

  /** The buildings of the plan: only the high ones from far away, all of them from close by. */
  let detail = -1, asked = '';
  async function raise() {
    if (state.driving) return;
    const z = map.getZoom(), now = z < 11.8 ? 0 : z < 14.2 ? 1 : 2, c = map.getCenter().toArray(), [x, y] = world.metres(c), more = { map, scene, kit, things, metres: world.metres, globe: world.globe };
    if (now !== detail) { city?.drop(); city = now === 2 ? town({ ...more, reach: 2200, stretch: 1.3, files: files() }) : null; detail = now; asked = ''; }
    if (now === 2) city.grow({ x, y });
    const key = `${world.x0} ${Math.round(x / 1500)} ${Math.round(y / 1500)} ${Math.round(z)}`;
    if (now !== 1 || key === asked) return;
    asked = key;
    const way = (state.answer?.line ?? [c]).filter((_, i) => i % 12 === 0), near = (b) => way.some((p) => Math.abs(p[0] - b.rings[0][0][0]) + Math.abs(p[1] - b.rings[0][0][1]) < (z < 13 ? 0.06 : 0.035));
    const list = (await files().has()) ? (await files().tile('tall')).filter((b) => b.height > (z < 13 ? 20 : 15) && near(b)).slice(0, 9000) : (await towers(map, state.answer?.line ?? [c])).map((f) => ({ rings: [f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0]].map((r) => r.slice(0, -1)), height: Number(f.properties.render_height), kind: 'flats', shops: 0, signs: [] }));
    if (asked !== key || detail !== 1) return; // the map has moved on
    city?.drop(); city = town({ ...more, reach: 12000, stretch: z < 13 ? 2.4 : 1.8, list }); city.grow({ x, y }); map.triggerRepaint();
  }
  map.on('idle', () => { if (state.driving) return; const had = city?.counts.buildings; raise(); if (detail === 2 && city.counts.buildings !== had) map.triggerRepaint(); });

  /** The minutes of each other way, where it is furthest from this one and no other sign stands. Needs the final camera. */
  function minutes({ line, others }) {
    const signsAt = [line[0], line.at(-1)].map((p) => map.project(p)).map((p) => ({ x: p.x, y: p.y - 40 })), taken = [...line], w = node.clientWidth, h = node.clientHeight;
    for (const o of others.slice(0, small() ? 2 : 3)) {
      const span = Math.hypot(line[0][0] - line.at(-1)[0], line[0][1] - line.at(-1)[1]);
      let best = span * 0.03, where = null, at = null;
      for (const p of o.line) {
        const d = Math.min(...taken.map((r) => Math.hypot(r[0] - p[0], r[1] - p[1]))); if (d <= best) continue;
        const q = map.project(p); if (q.x < 45 || q.x > w - 45 || q.y < (q.x < 360 || small() ? 160 : 30) || q.y > h - 60 || signsAt.some((s) => Math.abs(s.x - q.x) < 140 && Math.abs(s.y - q.y) < 52)) continue;
        [best, where, at] = [d, p, q];
      }
      taken.push(...o.line); if (where) { signsAt.push(at); sign(where, 'way', `${o.minutes} min`, [0, 0], 'center'); }
    }
  }

  /** Moves the camera so that all points fit, seen from 50 degrees. The far side of the trip lies at the top. */
  function frame(points, animate) {
    const w = node.clientWidth, h = node.clientHeight, s = small(), pad = s ? { l: 44, r: 44, t: 150, b: 48 } : { l: 125, r: 125, t: 195, b: 84 };
    const now = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
    const [a, b] = [points[0], points.at(-1)], heading = (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;
    // turned towards the trip, so that it runs into the picture, but never so far that north is lost
    const steep = Math.abs(heading), side = Math.sign(heading), lean = steep <= 110 ? side * Math.min(38, steep * 0.55) : -side * Math.min(38, (180 - steep) * 0.55);
    let centre = [(Math.min(...points.map((p) => p[0])) + Math.max(...points.map((p) => p[0]))) / 2, (Math.min(...points.map((p) => p[1])) + Math.max(...points.map((p) => p[1]))) / 2], zoom = 16;
    for (let i = 0; i < 14; i++) {
      map.jumpTo({ center: centre, zoom, pitch: 50, bearing: lean });
      const on = points.map((p) => map.project(p)), xs = on.map((p) => p.x), ys = on.map((p) => p.y), [l, r, t, d] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const room = Math.max((r - l) / (w - pad.l - pad.r), (d - t) / (h - pad.t - pad.b));
      centre = map.unproject([(l + r) / 2 + (pad.r - pad.l) / 2, (t + d) / 2 + (pad.b - pad.t) / 2]).toArray();
      zoom = Math.min(16, zoom - Math.log2(room) * 0.8);
    }
    const goal = { center: centre, zoom, pitch: 50, bearing: lean };
    map.jumpTo(goal); if (state.answer) minutes(state.answer);
    if (animate && !reduced) { map.jumpTo(now); map.easeTo({ ...goal, duration: 900 }); }
  }

  // --- driving ---
  let eye = null, before = 0;
  const heading = (d) => { const a = along(trip.route, trip.far, d - 9), b = along(trip.route, trip.far, d + 9); return Math.atan2(b.y - a.y, b.x - a.x); };
  const oneway = (d) => { let on = false; for (const s of trip.steps) { if (s.at > d) break; on = s.oneway; } return on; };
  function camera3(me, d, seconds) {
    const s = small(), ahead = along(trip.route, trip.far, Math.min(trip.total, d + (s ? 52 : 74))), goal = { x: ahead.x, y: ahead.y, turn: Math.atan2(ahead.y - me.y, ahead.x - me.x) };
    if (Math.hypot(ahead.x - me.x, ahead.y - me.y) < 20) { goal.turn = eye?.turn ?? me.turn; goal.x = me.x + Math.cos(goal.turn) * 60; goal.y = me.y + Math.sin(goal.turn) * 60; }
    const u = eye ? 1 - Math.exp(-seconds * 1.6) : 1;
    eye = eye ? { x: mix(eye.x, goal.x, Math.min(1, u * 2)), y: mix(eye.y, goal.y, Math.min(1, u * 2)), turn: turnTo(eye.turn, goal.turn, u) } : goal;
    map.jumpTo({ center: world.globe(eye.x, eye.y), zoom: s ? 18.35 : 18.85, pitch: 73, bearing: 90 - (eye.turn * 180) / Math.PI });
  }

  /** Shows the trip after some seconds of driving. Returns where the vehicle is. */
  function ride(seconds) {
    const d = place(trip.clock, trip.far, seconds), step = Math.max(0, Math.min(4, seconds - before)), at = along(trip.route, trip.far, d), me = { ...at, turn: heading(d) }, hot = urgent(state.who), K = small() ? 2 : 1.75;
    before = seconds; gone.value = d; kit.uniforms.car.value.set(me.x, me.y); paper.position.set(me.x, me.y, 0);
    kit.uniforms.near.value = small() ? 380 : 420; kit.uniforms.end.value = small() ? 1000 : 1120;
    camera3(me, d, step); city.grow(me);
    const lists = { white: [], ink: [], tone: [], auto: [], bus: [], 'bus tone': [] }, put = (kind, x, y, turn, size = 1) => lists[kind].push({ x, y, turn, size: size * K * (kind.startsWith('bus') ? 0.88 : 0.95) });
    city.move(reduced ? 0 : step, me, put);
    // the traffic on the trip itself stands at fixed places for an ambulance, and flows along for everyone else
    const drift = hot ? 0 : d * 0.82, first = Math.ceil((d - 260 - drift) / 19), last = Math.floor((d + 560 - drift) / 19);
    for (let i = first; i <= last; i++) {
      const n = ((i % 1009) + 1009) % 1009, on = i * 19 + ((n * 37) % 11) + drift, side = n % 2 ? 1 : -1; if (Math.abs(on - d) < 24 || on < 0 || on > trip.total) continue;
      const p = along(trip.route, trip.far, on), face = heading(on), aside = hot ? 1 - Math.max(0, Math.min(1, (on - d - KEPT + 80) / 80)) : 0, off = side * mix(4, 5.6, aside), against = side < 0 && !oneway(on);
      const kind = n % 11 === 5 ? (n % 2 ? 'bus tone' : 'bus') : n % 5 === 2 ? 'auto' : n % 4 === 0 ? 'ink' : n % 7 === 1 ? 'tone' : 'white';
      const x = p.x - Math.sin(face) * off, y = p.y + Math.cos(face) * off; if (hot && city.onLane(x, y)) continue; // at a corner this is the lane again
      put(kind, x, y, face + (against ? Math.PI : 0) + aside * side * (against ? 0.1 : -0.1));
    }
    for (const [k, list] of Object.entries(lists)) things.fill(k, list);
    things.fill(state.who, [{ x: me.x, y: me.y, turn: me.turn, size: K * (hot ? 1.5 : 1.45) }]);
    const next = trip.steps.findIndex((s) => s.at > d + 4), s = trip.steps[next];
    if (s) {
      const p = along(trip.route, trip.far, Math.min(s.at, d + 240)), where = world.globe(p.x, p.y), words = `${s.turn}|${s.street}|${long(s.at - d)}`;
      turn ??= sign(where, 'turn', ''); turn.setLngLat(where);
      if (turn.words !== words) { turn.words = words; turn.getElement().firstElementChild.innerHTML = `${arrow(s.turn)}<span>${safe(s.street.toLowerCase() || 'a street without a name')}<br><small>${long(s.at - d)}</small></span>`; }
      hold(turn);
    } else if (turn) { turn.remove(); turn = null; }
    return { d, at: world.globe(at.x, at.y), step: next < 0 ? trip.steps.length - 1 : Math.max(0, next - 1) };
  }
  const arrow = (t) => `<svg viewBox="0 0 26 26" aria-hidden="true"${t === 'left' ? ' style="transform:scaleX(-1)"' : ''}><path d="${t === 'straight' ? 'M13 24V4M6 11l7-7 7 7' : t === 'back' ? 'M7 24V9a5 5 0 0 1 11 0v11M12 15l6 6 6-6' : 'M6 24V12h11M12 5l7 7-7 7'}" fill="none" stroke="${INK}" stroke-width="4"/></svg>`;

  if (import.meta.env.DEV) Object.assign(window, { map, town: () => city?.counts });
  await new Promise((done) => map.once('load', done));
  draw();
  return {
    map,
    /** Any of who, driving, slow, answer, from and to. */
    show(change) {
      const old = state, next = { ...state, ...change };
      if (Object.keys(next).every((k) => next[k] === old[k])) return;
      state = next; draw();
      if (next.driving) {
        eye = null; before = 0; const at = along(trip.route, trip.far, 0); camera3({ ...at, turn: heading(0) }, 0, 0);
        map.once('idle', () => { if (state === next) { city?.grow(at, true); map.triggerRepaint(); } });
      } else if (next.answer && (next.answer !== old.answer || old.driving)) frame(next.answer.line, true);
    },
    look: (centre, zoom = 12.2) => map.jumpTo({ center: centre, zoom, pitch: 50, bearing: 0 }),
    ride,
    get counts() { return city?.counts; },
    remove() { clear(); renderer?.dispose(); map.remove(); }
  };
}
