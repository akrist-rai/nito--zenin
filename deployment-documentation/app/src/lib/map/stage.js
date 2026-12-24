// The map: MapLibre draws the streets, three.js everything that stands on them. One stage shows both views, the plan and the drive.
import * as maplibre from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import worker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import * as THREE from 'three';
import { INK, WHITE, YELLOW, air, hatch, lines, look, style } from './paint.js';
import { print, rgb, strip } from './print.js';
import { LENGTH, models } from './models.js';
import { chance, library } from './houses.js';
import { town } from './town.js';
import { towers } from './towers.js';
import { along, flat, measure, place } from './ride.js';
import { field, reached } from './race.js';
import { atlas, lane, shift } from './roads.js';
import { lights, rain, stars } from './sky.js';
import { vehicle } from './traffic.js';
import { long, urgent } from './words.js';

maplibre.setWorkerUrl(worker);
const NONE = lines([]), KEPT = 380; // metres of road that are already clear in front of the ambulance
const mix = (a, b, u) => a + (b - a) * u, turnTo = (a, b, u) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u;

/** onpick: a tap on the map, as longitude and latitude. reduced: nothing moves by itself. */
export async function stage(node, { onpick, reduced = false, city: first, centre, night = false }) {
  await Promise.all(['700 20px "NL Grot"', '700 20px "NL Type"'].map((f) => document.fonts.load(f)));
  const small = () => node.clientWidth < 700;
  let state = { city: first, who: 'everyone', driving: false, slow: NONE, answer: null, from: null, to: null, night, wet: false, view: 'behind' };
  const map = new maplibre.Map({
    container: node, attributionControl: false, maxPitch: 80, minZoom: 9.5, center: centre, zoom: 12.2, pitch: 50, canvasContextAttributes: { antialias: true }, dragRotate: true,
    style: style({ colours: look(false, night), driving: false, small: small(), slow: NONE, others: [], hide: [] })
  });
  map.touchZoomRotate.enable(); map.keyboard.enable();
  for (const [tone, late] of [[false, false], [true, false], [false, true], [true, true]]) map.once('styledata', () => { const c = look(tone, late); if (!map.hasImage(`${c.name} plan`)) map.addImage(`${c.name} plan`, ...hatch(c.tone, 'plan')); });
  map.once('styledata', () => { if (map.hasImage('land street')) return; map.addImage('land street', ...hatch('#A5C084', 'street', '#BFD3A0')); map.addImage('dark street', ...hatch('#1D3330', 'street', '#182A2B')); });
  map.on('click', (e) => { if (!state.driving) onpick?.([e.lngLat.lng, e.lngLat.lat]); });

  // --- three.js ---
  const scene = new THREE.Scene(), top = new THREE.Scene(), floor = new THREE.Scene(), camera = new THREE.Camera(), kit = print(), pixel = { value: 1 }, half = { value: 1 }, edgeHalf = { value: 1 }, stripeHalf = { value: 1 }, lift = { value: 0 }, gone = { value: -1 };
  const books = {}, files = () => (books[state.city] ??= library(state.city)), maps = {}, streets = () => (maps[state.city] ??= atlas(state.city)), kinds = {}, hues = {};
  let racers = null, glow = null, drops = null; // the vehicles of a race, the lamps of the night, and rain
  let world = flat(centre), trip = null, city = null, set = {}, shapes = null, renderer = null, paper = null;
  const spot = new THREE.Object3D(), things = {
    /** Shows a list of {x, y, z, turn, size, hue} with one model. */
    fill(kind, list) {
      const g = shapes[kind], had = set[kind];
      let m = had;
      if (!had || had.room < list.length) {
        if (had) scene.remove(had.body, had.shade);
        const room = Math.ceil(Math.max(16, list.length) * 1.5), body = new THREE.InstancedMesh(g, kit.solid, room), shade = new THREE.InstancedMesh(g, kit.solidShade, room);
        shade.instanceMatrix = body.instanceMatrix; body.renderOrder = 7; shade.renderOrder = 8; body.frustumCulled = shade.frustumCulled = false;
        scene.add(body, shade); m = set[kind] = { room, body, shade };
      }
      list.forEach((t, i) => { spot.position.set(t.x, t.y, t.z ?? 0.25); spot.rotation.set(0, 0, t.turn); spot.scale.setScalar(Math.max(0.001, t.size)); spot.updateMatrix(); m.body.setMatrixAt(i, spot.matrix); if (t.hue) m.body.setColorAt(i, (hues[t.hue] ??= rgb(t.hue))); });
      m.body.count = m.shade.count = list.length; m.body.instanceMatrix.needsUpdate = true; if (m.body.instanceColor) m.body.instanceColor.needsUpdate = true;
    }
  };
  function clear() {
    racers = glow = drops = null;
    for (const part of [scene, top, floor]) { part.traverse((o) => { if (o.geometry && !Object.values(kinds).some((k) => Object.values(k).includes(o.geometry))) o.geometry.dispose(); }); part.clear(); }
    set = {}; city?.drop(); city = null;
  }
  const add = (g, material, order, where = scene) => { const o = new THREE.Mesh(g, material); o.frustumCulled = false; o.renderOrder = order; where.add(o); return o; };

  /** Three layers: the streets of the drive, under their names, what stands in the city, and the trip of the plan, above everything. */
  const layer = (id, part) => ({
    id, type: 'custom', renderingMode: '3d',
    onAdd(m, gl) { if (renderer) return; renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true }); renderer.autoClear = false; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; },
    render(gl, args) {
      if (!part.children.length) return;
      const { x0, y0, unit } = world;
      camera.projectionMatrix = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix).multiply(new THREE.Matrix4().makeTranslation(x0, y0, 0).scale(new THREE.Vector3(unit, -unit, unit)));
      const e = new THREE.Vector4(0, 0, 1, 0).applyMatrix4(camera.projectionMatrix.clone().invert()), eye = kit.uniforms.eye.value.set(e.x / e.w, e.y / e.w); // where the camera stands
      kit.uniforms.up.value = state.driving && state.view !== 'seat' ? e.z / e.w : 1e6; // from the seat no house stands in the way
      kit.uniforms.high.value = e.z / e.w; kit.uniforms.size.value = map.getCanvas().height / 2 / Math.tan((map.getVerticalFieldOfView() * Math.PI) / 360); kit.uniforms.small.value = state.driving || map.getZoom() > 15.5 ? 0 : 1;
      pixel.value = 40075016.686 * Math.cos((map.getCenter().lat * Math.PI) / 180) / 512 / 2 ** map.getZoom();
      const s = small() ? 0.72 : 1;
      if (state.driving) { [half.value, edgeHalf.value] = BAND[state.view]; lift.value = 0; }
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

  const BAND = { behind: [1.6, 2.15], seat: [0.7, 0.95], sky: [2.3, 3.2] }; // half its width in metres, without and with its edge
  const LENS = { behind: 46, seat: 56, sky: 42 }; // degrees
  let hidden = [];
  const sheet = () => { const { who, driving, answer, slow, night, wet } = state, colours = look(urgent(who), night); return style({ colours, driving, small: small(), slow: driving ? NONE : slow, others: driving ? [] : (answer?.others ?? []).slice(0, small() ? 2 : 3).map((o) => o.line), hide: hidden, far: driving ? air(night, wet) : colours.air }); };
  /** The lamps, the stars and the rain of the drive, put up new. */
  function weather() {
    for (const part of [scene, floor]) for (const o of [...part.children]) if (o.isPoints || o.isLineSegments && o.material === kit.drop || o.material === kit.pool) { part.remove(o); o.geometry.dispose(); }
    glow = drops = null;
    if (state.night) { glow = lights(kit, floor, scene); if (!state.wet) stars(kit, scene, chance); }
    if (state.wet) drops = rain(kit, scene, chance);
  }
  /** Another light on the drive, without building the city again. */
  function relight() {
    const next = sheet(); kit.mood({ night: state.night, wet: state.wet, air: air(state.night, state.wet) });
    for (const l of next.layers) if (map.getLayer(l.id)) for (const [k, v] of Object.entries(l.paint)) map.setPaintProperty(l.id, k, v);
    map.setSky(next.sky); weather();
  }

  function draw() {
    const { who, driving, answer, slow, from, to } = state, colours = look(urgent(who), state.night);
    signs.forEach((m) => m.remove()); signs = []; turn = null;
    clear(); detail = -1; kit.tones(colours); kit.mood({ night: state.night, wet: driving && state.wet, air: driving ? air(state.night, state.wet) : colours.air }); shapes = kinds[state.city] ??= models(state.city);
    hidden = driving ? (answer?.steps ?? []).map((s) => s.street) : [from, to].filter(Boolean).map((p) => p.name.toLowerCase());
    for (const id of ['trip', 'city', 'road']) if (map.getLayer(id)) map.removeLayer(id); // the style is compared layer by layer, and does not know these
    map.setMaxPitch(driving ? 88 : 80); map.setMaxZoom(driving ? 24 : 22);
    map.setStyle(sheet(), { diff: true });
    if (driving && !map.getLayer('road')) map.addLayer(layer('road', floor), 'names');
    if (!map.getLayer('city')) map.addLayer(layer('city', scene), driving ? undefined : 'others edge');
    if (!map.getLayer('trip')) map.addLayer(layer('trip', top));
    map.setVerticalFieldOfView(driving ? LENS[state.view] : 36.87);
    world = flat(answer ? answer.line[Math.floor(answer.line.length / 2)] : map.getCenter().toArray());
    if (answer) {
      const middle = answer.line.map(world.metres), lanes = driving && shift(middle, answer.clock, answer.road), { line: route, far, clock } = lanes || { line: middle, far: measure(middle), clock: answer.clock };
      trip = { route, far, total: far[far.length - 1], clock, steps: lanes ? answer.steps.map((s) => ({ ...s, at: lanes.now(s.at) })) : answer.steps, road: answer.road.map(([i, , n, width, oneway]) => ({ from: lanes ? lanes.now(measure(middle)[i]) : 0, width, oneway, ...lane(n, width, oneway) })) };
      const round = strip(route, far), thin = strip(route, far, false);
      if (driving) {
        paper = add(new THREE.PlaneGeometry(9000, 9000), kit.paper, 0);
        const ahead = 'if(run<gone)discard;';
        add(round, kit.band({ top: WHITE, half: edgeHalf, lift, gone, arrows: ahead }), 1); add(round, kit.band({ top: INK, half, lift, gone, arrows: ahead }), 2);
        add(thin, kit.band({ top: YELLOW, half, lift, gone, arrows: 'if(run<gone+9.||abs(across)>.74||mod(run+abs(across)*2.2,11.)>1.7)discard;' }), 3);
        city = town({ map, scene, kit, things, metres: world.metres, globe: world.globe, route, files: files(), floor, streets: streets(), road: answer.road, scale: size() });
        weather();
      } else {
        // the trip lies on the city like a strip of card
        const down = { value: 0 };
        add(round, kit.band({ top: WHITE, half: edgeHalf, lift: down }), 1, top);
        add(round, kit.band({ top: state.night ? YELLOW : INK, side: colours.dark, half, lift, flat: false }), 2, top);
        add(thin, kit.band({ top: state.night ? INK : WHITE, half: stripeHalf, lift, arrows: 'if(mod(run/half_,14.)>6.)discard;' }), 3, top);
      }
    } else trip = null;
    if (!driving) {
      add(new THREE.PlaneGeometry(200000, 200000), kit.paper, 0);
      const base = (at, colour) => sign(at, 'foot', `<i style="background:${colour}"></i>`, [0, 0], 'center');
      if (from) { base([from.lon, from.lat], WHITE); sign([from.lon, from.lat], 'name', safe(brief(from.name)), [0, -8]); }
      if (to) { base([to.lon, to.lat], YELLOW); sign([to.lon, to.lat], 'name', safe(brief(to.name)), [0, -8]); }
    }
    map.triggerRepaint(); if (!driving && answer) fetchAhead();
  }

  /** The buildings of the plan: only the high ones from far away, all of them from close by. */
  let detail = -1, tall = 0, fitting = false; // while the trip is being fitted into the picture nothing is built
  const way = () => (state.answer?.line ?? [map.getCenter().toArray()]).filter((_, i) => i % 12 === 0), wide = (z) => (z < 13 ? 0.06 : 0.035); // degrees on each side of the trip
  function raise(z = map.getZoom(), middle = map.getCenter().toArray()) {
    if (state.driving) return;
    const now = z < 11.8 ? 0 : z < 14.2 ? 1 : 2, [x, y] = world.metres(middle), more = { map, scene, kit, things, metres: world.metres, globe: world.globe }, high = z < 13 ? 2.4 : 1.8;
    if (now !== detail || (now === 1 && high !== tall)) { city?.drop(); city = now === 2 ? town({ ...more, reach: 2200, files: files() }) : now ? town({ ...more, stretch: high }) : null; detail = now; tall = high; }
    if (now === 2) city.grow({ x, y });
    if (now !== 1) return;
    const line = way(), d = wide(z), mine = city, near = (b) => !state.answer || line.some((p) => Math.abs(p[0] - b.rings[0][0][0]) + Math.abs(p[1] - b.rings[0][0][1]) < d), want = files().far(line, state.answer ? d : d * 0.7), most = Math.max(500, Math.round(6000 / want.length));
    // the files have the highest first
    const some = (list) => list.filter((b) => b.height > (z < 13 ? 20 : 15) && near(b)).slice(0, most);
    mine.keep([...want, 'map']);
    Promise.all(want.map((name) => files().tile(name).then((list) => { if (city === mine) mine.add(name, some(list)); }))).then(async () => {
      if (!files().none() || city !== mine) return;
      const list = await towers(map, line); if (city !== mine) return;
      mine.add('map', list.map((f) => ({ rings: [f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0]].map((r) => r.slice(0, -1)), height: Number(f.properties.render_height), base: 0, kind: 'flats', shops: 0, signs: [] })));
    });
  }
  for (const when of ['idle', 'moveend']) map.on(when, () => { if (state.driving || fitting) return; const had = city?.counts.buildings; raise(); if (detail === 2 && city.counts.buildings !== had) map.triggerRepaint(); });
  /** Asks for what will be drawn next, before it is needed: the high buildings along the trip, then the streets and houses where it starts. */
  async function fetchAhead() {
    const book = files(), roads = streets(), line = state.answer?.line; await Promise.all(book.far(way(), 0.035).map(book.tile));
    if (!line || state.answer?.line !== line) return;
    for (const name of roads.around(...line[0], 1250 / 111195)) roads.tile(name);
    for (const name of book.around(...line[0], 1150 / 111195)) await book.tile(name);
  }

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
    fitting = true;
    for (let i = 0; i < 14; i++) {
      map.jumpTo({ center: centre, zoom, pitch: 50, bearing: lean });
      const on = points.map((p) => map.project(p)), xs = on.map((p) => p.x), ys = on.map((p) => p.y), [l, r, t, d] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const room = Math.max((r - l) / (w - pad.l - pad.r), (d - t) / (h - pad.t - pad.b));
      centre = map.unproject([(l + r) / 2 + (pad.r - pad.l) / 2, (t + d) / 2 + (pad.b - pad.t) / 2]).toArray();
      zoom = Math.min(16, zoom - Math.log2(room) * 0.8);
    }
    const goal = { center: centre, zoom, pitch: 50, bearing: lean };
    map.jumpTo(goal); if (state.answer) minutes(state.answer);
    const glide = animate && !reduced; if (glide) map.jumpTo(now);
    fitting = false; raise(goal.zoom, goal.center); if (glide) map.easeTo({ ...goal, duration: 900 });
  }

  // --- driving ---
  let eye = null, before = 0, seen = null, turned = null; // seen: the last picture. turned: the one from before another camera was chosen, and when
  const heading = (d) => { const a = along(trip.route, trip.far, d - 9), b = along(trip.route, trip.far, d + 9); return Math.atan2(b.y - a.y, b.x - a.x); };
  /** The road under the trip after some metres. */
  const under = (d) => { let out = trip.road[0]; for (const r of trip.road) { if (r.from > d) break; out = r; } return out; };
  /** How much larger than real vehicles are drawn: not at all, only on a phone a little, where they would be too small to tell apart. */
  const size = () => (small() ? 1.2 : 1);
  function camera3(me, d, seconds) {
    const s = small(), ahead = along(trip.route, trip.far, Math.min(trip.total, d + (s ? 44 : 58))), goal = { x: ahead.x, y: ahead.y, turn: Math.atan2(ahead.y - me.y, ahead.x - me.x) };
    if (Math.hypot(ahead.x - me.x, ahead.y - me.y) < 20) { goal.turn = eye?.turn ?? me.turn; goal.x = me.x + Math.cos(goal.turn) * 48; goal.y = me.y + Math.sin(goal.turn) * 48; }
    const u = eye ? 1 - Math.exp(-seconds * 1.6) : 1;
    eye = eye ? { x: mix(eye.x, goal.x, Math.min(1, u * 2)), y: mix(eye.y, goal.y, Math.min(1, u * 2)), turn: turnTo(eye.turn, goal.turn, u) } : goal;
    const bearing = 90 - (eye.turn * 180) / Math.PI; let to = { center: world.globe(eye.x, eye.y), zoom: s ? 18.6 : 19.2, pitch: 73, bearing };
    if (state.view === 'seat') { // the driver sits on the right
      const f = [Math.cos(me.turn), Math.sin(me.turn)], look = map.calculateCameraOptionsFromCameraLngLatAltRotation(world.globe(me.x + f[0] * 0.9 + f[1] * 0.35, me.y + f[1] * 0.9 - f[0] * 0.35), SEAT[state.who] * size(), bearing, 86.5);
      to = { center: maplibre.LngLat.convert(look.center).toArray(), zoom: look.zoom, pitch: 86.5, bearing };
    } else if (state.view === 'sky') { round_ += reduced ? 0 : seconds ? 0.12 : 0; to = { center: world.globe(me.x, me.y), zoom: s ? 17.2 : 17.9, pitch: 60, bearing: bearing + 40 * Math.sin((round_ * Math.PI) / 180) }; }
    const u2 = turned && !reduced ? Math.min(1, (performance.now() - turned.at) / 1000) : 1;
    if (u2 < 1) {
      const v = u2 * u2 * (3 - 2 * u2), a = turned.from, b = to;
      to = { center: [mix(a.center[0], b.center[0], v), mix(a.center[1], b.center[1], v)], zoom: mix(a.zoom, b.zoom, v), pitch: mix(a.pitch, b.pitch, v), bearing: a.bearing + ((((b.bearing - a.bearing) % 360) + 540) % 360 - 180) * v };
      map.setVerticalFieldOfView(mix(a.lens, LENS[state.view], v));
    } else if (turned) { turned = null; map.setVerticalFieldOfView(LENS[state.view]); }
    seen = { ...to, lens: map.getVerticalFieldOfView() }; map.jumpTo(to);
  }
  const SEAT = { ambulance: 2, fire: 2.45, cab: 1.4, everyone: 1.4 }; // metres from the road to the eyes
  let round_ = 0;

  /** Shows the trip after some seconds of driving. Returns where the vehicle is. */
  function ride(seconds) {
    const d = place(trip.clock, trip.far, seconds), step = Math.max(0, Math.min(4, seconds - before)), at = along(trip.route, trip.far, d), me = { ...at, turn: heading(d) }, hot = urgent(state.who), K = size();
    if (import.meta.env.DEV) window.me = [...world.globe(me.x, me.y), me.turn];
    before = seconds; gone.value = d; kit.uniforms.car.value.set(me.x, me.y); paper.position.set(me.x, me.y, 0);
    kit.uniforms.near.value = small() ? 380 : 420; kit.uniforms.end.value = small() ? 1000 : 1120;
    camera3(me, d, step); city.grow(me);
    kit.uniforms.blink.value = reduced ? 0 : Math.floor(performance.now() / 280) % 2;
    const lists = Object.fromEntries(Object.keys(LENGTH).flatMap((k) => [[k, []], [`far ${k}`, []]])), put = (kind, x, y, turn, size, hue) => lists[Math.hypot(x - me.x, y - me.y) > 130 ? `far ${kind}` : kind].push({ x, y, z: 0, turn, size: size * K, hue });
    city.move(reduced ? 0 : step, me, put);
    // The traffic on the trip itself. For an ambulance it has pulled over to the left and stands; otherwise it flows along in the other lanes. What comes towards it has its own pace.
    const APART = 15 * K, flow = (from, against) => {
      const first = Math.ceil((d - 240 - from) / APART), last = Math.floor((d + 520 - from) / APART);
      for (let i = first; i <= last; i++) {
        const n = ((i % 1009) + 1009) % 1009, on = i * APART + ((n * 37) % 7) + from; if (on < 4 || on > trip.total - 4) continue;
        const r = under(on); if (against && r.oneway) continue;
        const clear = hot && !against && on - d < KEPT, count = r.own, k = n % count, mine = !against && k === r.mine; if (mine && (count > 1 || !hot) && !(hot && !clear)) continue;
        if (mine && Math.abs(on - d) < 20) continue;
        const v = vehicle(((n * 0.618) % 1 + 1) % 1, ((n * 0.377) % 1 + 1) % 1, r.width > 6.5), p = along(trip.route, trip.far, on), face = heading(on), u = clear ? Math.min(1, (KEPT - on + d) / 70) : 0;
        // metres left of the lane of the trip
        const off = (against ? -r.at(k) : r.at(k)) - r.at(r.mine) + u * (mine ? r.width / 2 - r.at(r.mine) + 0.4 : Math.sign(k - r.mine) * 0.5) - (against && hot && Math.abs(on - d) < KEPT ? Math.min(1, r.width / 8) : 0);
        put(v.kind, p.x - Math.sin(face) * off, p.y + Math.cos(face) * off, face + (against ? Math.PI : 0) + (mine ? u * 0.12 : 0), 1, v.hue);
      }
    };
    flow(hot ? 0 : d * 0.8, false); flow(reduced ? 0 : -(hot ? 2 : 7) * seconds, true);
    for (const [k, list] of Object.entries(lists)) things.fill(k, list);
    things.fill(state.who, state.view === 'seat' && !turned ? [] : [{ x: me.x, y: me.y, z: 0.1, turn: me.turn, size: K * (state.view === 'sky' ? 1.6 : 1) }]);
    if (glow) glow.show({ lamps: city.lamps.filter((l) => Math.hypot(l.x - me.x, l.y - me.y) < 420), eye: kit.uniforms.eye.value, wet: state.wet, own: { ...me, long: 5 * K }, urgent: hot, blink: kit.uniforms.blink.value,
      cars: Object.entries(lists).flatMap(([k, list]) => { const long = LENGTH[k.replace('far ', '')] * K; return list.filter((c) => Math.hypot(c.x - me.x, c.y - me.y) < 330).map((c) => ({ x: c.x, y: c.y, turn: c.turn, long })); }) });
    if (drops) { kit.uniforms.time.value = reduced ? 0 : (performance.now() / 1000) % 1000; drops.visible = d < trip.total; }
    const next = trip.steps.findIndex((s) => s.at > d + 4), s = trip.steps[next];
    if (s) {
      const p = along(trip.route, trip.far, Math.min(s.at, d + (state.view === 'sky' && small() ? 100 : 240))), where = world.globe(p.x, p.y), words = `${s.turn}|${s.street}|${long(s.at - d)}`;
      turn ??= sign(where, 'turn', ''); turn.setLngLat(where);
      if (turn.words !== words) { turn.words = words; turn.getElement().firstElementChild.innerHTML = `${arrow(s.turn)}<span>${safe(s.street.toLowerCase() || 'a street without a name')}<br><small>${long(s.at - d)}</small></span>`; }
      hold(turn);
    } else if (turn) { turn.remove(); turn = null; }
    return { d, at: world.globe(at.x, at.y), step: next < 0 ? trip.steps.length - 1 : Math.max(0, next - 1), next: s ? { turn: s.turn, street: s.street, at: s.at, metres: s.at - d } : null };
  }
  const arrow = (t) => `<svg viewBox="0 0 26 26" aria-hidden="true"${t === 'left' ? ' style="transform:scaleX(-1)"' : ''}><path d="${t === 'straight' ? 'M13 24V4M6 11l7-7 7 7' : t === 'back' ? 'M7 24V9a5 5 0 0 1 11 0v11M12 15l6 6 6-6' : 'M6 24V12h11M12 5l7 7-7 7'}" fill="none" stroke="${INK}" stroke-width="4"/></svg>`;

  // --- the race on the plan ---
  /** Shows where everybody is after some seconds. crowd: a hundred drivers who are shared out, instead of one vehicle on every way. null ends it. */
  function race(seconds, crowd = false) {
    if (seconds === null) { if (racers) top.remove(racers.body); racers = null; map.triggerRepaint(); return; }
    if (!trip || state.driving) return;
    if (!racers) {
      const { answer } = state, line = (l) => { const m = l.map(world.metres); return { line: m, far: measure(m) }; };
      const ways = [{ line: trip.route, far: trip.far, clock: trip.clock, minutes: answer.minutes, cars: answer.cars }, ...answer.others.map((o) => ({ ...line(o.line), minutes: o.minutes, cars: o.cars }))];
      const list = field(ways, crowd), body = new THREE.InstancedMesh(shapes[crowd ? 'hatch' : state.who], kit.toy, list.length); body.frustumCulled = false; body.renderOrder = 9; top.add(body);
      list.forEach((v, i) => body.setColorAt(i, rgb(v.way ? WHITE : YELLOW)));
      racers = { ways, list, body };
    }
    const { ways, list, body } = racers, big = ((crowd ? 17 : 40) * (small() ? 0.8 : 1) * pixel.value) / 4; let n = 0;
    list.forEach((v) => {
      const w = ways[v.way], d = reached(w, seconds - v.start), here = d ?? (crowd ? null : seconds > 0 ? w.far.at(-1) : 0); if (here === null) return;
      const p = along(w.line, w.far, here); spot.position.set(p.x, p.y, lift.value + 0.5); spot.rotation.set(0, 0, p.turn); spot.scale.setScalar(big); spot.updateMatrix(); body.setMatrixAt(n, spot.matrix); body.setColorAt(n++, (hues[v.way ? WHITE : YELLOW] ??= rgb(v.way ? WHITE : YELLOW)));
    });
    body.count = n; body.instanceMatrix.needsUpdate = body.instanceColor.needsUpdate = true; map.triggerRepaint();
  }

  if (import.meta.env.DEV) Object.assign(window, { map, town: () => city?.counts, scenes: { scene, floor } });
  // Not 'load': that waits for every tile, and one late tile of the background would keep the trip and the buildings from being drawn.
  await new Promise((done) => map.once('style.load', done));
  draw(); raise();
  return {
    map,
    /** Any of who, driving, slow, answer, from and to. */
    show(change) {
      const old = state, next = { ...state, ...change };
      const changed = Object.keys(next).filter((k) => next[k] !== old[k]); if (!changed.length) return;
      if (next.driving && old.driving && changed.every((k) => ['night', 'wet', 'view'].includes(k))) {
        if (next.view !== old.view && seen) turned = { from: seen, at: performance.now() };
        state = next; if (next.night !== old.night || next.wet !== old.wet) relight();
        return;
      }
      state = next; seen = turned = null; draw();
      if (next.driving) {
        eye = null; before = 0; const at = along(trip.route, trip.far, 0); camera3({ ...at, turn: heading(0) }, 0, 0);
        map.once('idle', () => { if (state === next) { city?.grow(at, true); map.triggerRepaint(); } });
      } else if (next.answer && (next.answer !== old.answer || old.driving)) frame(next.answer.line, true);
      else if (next.city === old.city) { raise(); if (next.answer) minutes(next.answer); } // otherwise the map first moves to the other city
    },
    look: (centre, zoom = 12.2) => map.jumpTo({ center: centre, zoom, pitch: 50, bearing: 0 }),
    ride, race,
    get counts() { return city?.counts; },
    remove() { clear(); renderer?.dispose(); map.remove(); }
  };
}
