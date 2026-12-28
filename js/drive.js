/* =========================================================
   PITWALL — DRIVE: 3D lap simulator
   three.js is loaded on demand when the player presses Start,
   so the rest of the site stays light.
   ========================================================= */
(() => {
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const approach = (v, t, d) => v < t ? Math.min(t, v + d) : Math.max(t, v - d);
const wrapAng = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const fmt = s => s == null ? '—' : `${Math.floor(s / 60)}:${(s % 60).toFixed(3).padStart(6, '0')}`;

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
let threeP = null;
const loadThree = () => threeP || (threeP = import(THREE_URL).catch(e => { threeP = null; throw e; }));

/* ---------- realistic car model ----------
   "F1 2022 {FREE!!}" by 3dblender_1 (Sketchfab), CC BY 4.0.
   Loaded once, flattened into game space (front = +z, ground = y 0) and
   split into body panels, wheels, steering wheel and the rear-wing flap.
   If it fails to load, the game falls back to the simple built-in car. */
const CAR_URL = 'models/f1-2022-lite.glb';           // made from f1-2022.glb by tools/build-lite-assets.mjs
// phones and tablets: cheaper shadows, paint and depth buffer
const LITE = matchMedia('(pointer: coarse)').matches;
const GLTF_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js';
let carP = null;
const BODY_NODES = ['Cube_3', 'Cube009_12', 'Cube008_13'];            // nose + tub, sidepods, engine cover
const WING_NODES = ['Cube006_10', 'Cube015_26', 'Cube017_28'];        // front wing, rear wing, wing pillar
const WHEEL_NODES = ['Cylinder_4', 'Cylinder007_36', 'Cylinder001_14', 'Cylinder006_35'];
function loadCarModel(T) {
  if (carP) return carP;
  carP = import(GLTF_URL)
    .then(({ GLTFLoader }) => new GLTFLoader().loadAsync(CAR_URL))
    .then(gltf => prepareCar(T, gltf.scene))
    .catch(e => { console.warn('Car model unavailable, using the simple car:', e); carP = null; return null; });
  return carP;
}
function prepareCar(T, root) {
  root.updateMatrixWorld(true);
  const parts = [];
  const top = root.getObjectByName('GLTF_SceneRootNode') || root;
  top.children.forEach(node => node.traverse(o => {
    if (!o.isMesh) return;
    parts.push({ node: node.name, geo: o.geometry.clone().applyMatrix4(o.matrixWorld), mat: o.material });
  }));
  // fit: wheelbase centre at z = .05, tyres on the ground, ~5.3 m long
  const box = new T.Box3(), wb = new T.Box3();
  parts.forEach(p => { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox); if (WHEEL_NODES.includes(p.node)) wb.union(p.geo.boundingBox); });
  const S = 5.3 / (box.max.z - box.min.z);
  const m = new T.Matrix4().makeScale(S, S, S);
  m.premultiply(new T.Matrix4().makeTranslation(-(wb.min.x + wb.max.x) / 2 * S, -wb.min.y * S, .05 - (wb.min.z + wb.max.z) / 2 * S));
  parts.forEach(p => { p.geo.applyMatrix4(m); p.geo.computeBoundingBox(); });
  // split the upper rear-wing element off as the moving flap
  const rw = parts.find(p => p.node === 'Cube015_26');
  if (rw && rw.geo.index) {
    const pos = rw.geo.attributes.position, idx = rw.geo.index.array, keep = [], flap = [];
    const yCut = rw.geo.boundingBox.min.y + (rw.geo.boundingBox.max.y - rw.geo.boundingBox.min.y) * .58, xCut = .53 * S;
    for (let t = 0; t < idx.length; t += 3) {
      let up = true;
      for (let k = 0; k < 3; k++) { const v = idx[t + k]; if (pos.getY(v) < yCut || Math.abs(pos.getX(v)) > xCut) up = false; }
      (up ? flap : keep).push(idx[t], idx[t + 1], idx[t + 2]);
    }
    if (flap.length) {
      const fg = rw.geo.clone(); fg.setIndex(flap); fg.computeBoundingBox();
      rw.geo.setIndex(keep);
      parts.push({ node: 'flap', geo: fg, mat: rw.mat });
    }
  }
  return { parts, S };
}

const NIGHT = ['bhr', 'sau', 'sgp', 'lvg', 'qat', 'abu'];
const DESERT = ['bhr', 'sau', 'qat', 'abu', 'lvg'];
const SCALE = 0.62;               // tracks are built at 62% of real length for snappier laps
const sel = JSON.parse(localStorage.getItem('pw-drive') || 'null') || { track: 0, team: 0, laps: 3, mode: 'easy', aids: 'line', cam: 0 };
const MODE_NAME = { easy: 'Easy', rookie: 'Rookie', pro: 'Pro' }, modeMu = m => m === 'pro' ? 1 : 1.12;   // extra grip outside Pro
// saves from before the 2027 calendar only kept the circuit's place in the list of 2026
const ROUNDS_2026 = ['aus', 'chn', 'jpn', 'bhr', 'sau', 'mia', 'can', 'mco', 'esp', 'aut', 'gbr', 'bel', 'hun', 'ned', 'ita', 'mad', 'aze', 'sgp', 'usa', 'mex', 'bra', 'lvg', 'qat', 'abu'];
if (localStorage.getItem('pw-drive')) sel.track = Math.max(0, TRACKS.findIndex(t => t.id === (sel.trackId || ROUNDS_2026[sel.track])));
if (!sel.gfx) sel.gfx = 'auto';
if (sel.ghost == null) sel.ghost = 1;
if (!sel.tyre) sel.tyre = 'M';
if (!sel.weather) sel.weather = 'dry';
if (!sel.aids) sel.aids = 'off';
if (sel.rivals == null) sel.rivals = LITE ? 3 : 5;
if (!sel.steer) sel.steer = 'buttons';
if (sel.vibe == null) sel.vibe = 1;

/* ---------- graphics quality ----------
   pr: sharpest picture (pixel ratio). log: extra depth precision, slow on basic
   graphics chips. sparse: shadows drawn now and then, as on phones. */
const GFX = {
  low: { pr: .85, log: false, res: 1024, soft: false, sparse: true, coat: false, lights: 2, mirror: false, far: 18 },
  medium: { pr: 1, log: false, res: 2048, soft: false, sparse: false, coat: false, lights: 2, mirror: true, far: 28 },
  high: { pr: 1.75, log: true, res: 3072, soft: true, sparse: false, coat: true, lights: 4, mirror: true, far: 45 },
};
const GFX_PHONE = { low: 1, medium: 1.5, high: 2.25, auto: 2.25 };
/** Auto on computers: what this one last ran smoothly, else a guess from the graphics chip */
function autoGfx() {
  const was = localStorage.getItem('pw-gfx-auto');
  if (GFX[was]) return was;
  let name = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl'), x = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
  } catch (e) { /* no answer: assume a good one */ }
  return /swiftshader|basic render|llvmpipe/i.test(name) ? 'low' : /intel(?!.*\barc\b)|radeon(\(tm\))? (vega|graphics)/i.test(name) ? 'medium' : 'high';
}
function gfxFor(want) {
  if (LITE) return { ...GFX.low, level: want, mirror: true, pr: GFX_PHONE[want] || 2.25, res: 2048, far: 22 };
  const level = GFX[want] ? want : autoGfx();
  return { ...GFX[level], level };
}

/* ---------- tyres ----------
   grip: share of full dry grip, on a dry or a wet track. win: working
   temperature window (°C). wear: wear per second at moderate load.
   Inters and wets overheat and wear fast on a dry track. */
const COMPOUNDS = {
  S: { name: 'Soft', short: 'S', color: '#ff2d2d', dry: 1.045, wet: .55, win: [80, 105], wear: .0067, start: 75 },
  M: { name: 'Medium', short: 'M', color: '#ffd400', dry: 1, wet: .55, win: [90, 115], wear: .0042, start: 82 },
  H: { name: 'Hard', short: 'H', color: '#f2f2f2', dry: .965, wet: .52, win: [100, 125], wear: .0026, start: 90 },
  I: { name: 'Intermediate', short: 'I', color: '#2fd35a', dry: .86, wet: .84, win: [55, 85], wear: .0036, start: 50 },
  W: { name: 'Full wet', short: 'W', color: '#2f8cff', dry: .78, wet: .9, win: [45, 75], wear: .005, start: 45 },
};
const DRY_TYRES = ['S', 'M', 'H'];
const PIT_LANE = 6.5;                 // seconds spent driving through the pit lane (62% scale); the clock runs through all of it
const WET_REF = COMPOUNDS.W.wet;      // medal targets in the rain assume full wets

/* ---------- ERS deployment modes (2026 cars: half the power is electric) ---------- */
const ERS_MODES = [
  { id: 'balanced', name: 'BALANCED', tip: 'Deploys a little on full throttle, harvests under braking' },
  { id: 'overtake', name: 'OVERTAKE', tip: 'Deploys hard whenever you are on the throttle' },
  { id: 'harvest', name: 'HARVEST', tip: 'No deployment; harvests at the end of straights too' },
];

/* ---------- track width (metres) where circuits are narrower than 15 m ---------- */
const WIDTH = { mco: 10, sgp: 12, aze: 12, sau: 12, lvg: 13, mia: 13, mad: 13, can: 12, hun: 12.5, ned: 12, por: 14, aus: 13, bra: 13.5, jpn: 13, bel: 14 };

/* ---------- elevation ----------
   Approximate height profiles: [share of the lap from the line, metres].
   Shaped after the real circuits' best-known climbs and drops (Eau Rouge,
   COTA's turn 1, the Red Bull Ring's hill, Monaco's climb to Casino), then
   scaled like the track (62%) so the gradients stay true. Circuits not
   listed are flat. */
const ELEV = {
  bel: [[0, 0], [.03, 2], [.085, -18], [.115, 12], [.25, 30], [.3, 24], [.36, 4], [.48, -20], [.56, -30], [.64, -50], [.78, -30], [.93, -10], [1, 0]],
  usa: [[0, 0], [.035, 6], [.06, 30], [.12, 22], [.3, 5], [.38, -4], [.58, -10], [.75, -4], [.9, -2], [1, 0]],
  jpn: [[0, 0], [.08, -6], [.16, 4], [.25, 15], [.33, 10], [.42, 4], [.6, 18], [.8, 8], [.9, 2], [1, 0]],
  aut: [[0, 0], [.12, 25], [.3, 60], [.42, 40], [.62, 15], [.8, 5], [.93, 0], [1, 0]],
  bra: [[0, 0], [.06, -10], [.12, -18], [.3, -30], [.42, -15], [.5, -5], [.6, -15], [.66, -12], [.73, -22], [.8, -30], [.95, 4], [1, 0]],
  hun: [[0, 0], [.1, -8], [.2, -18], [.3, -5], [.4, -12], [.55, -8], [.7, 5], [.8, 8], [.95, 3], [1, 0]],
  mco: [[0, 0], [.05, 0], [.2, 30], [.25, 32], [.32, 18], [.38, 10], [.45, 3], [.5, 0], [.58, -2], [.65, 0], [1, 0]],
  esp: [[0, 0], [.18, -6], [.27, 8], [.32, 0], [.38, -12], [.5, 10], [.6, 6], [.7, -4], [.8, 2], [1, 0]],
  ned: [[0, 0], [.1, 0], [.2, 8], [.3, 5], [.5, 10], [.7, -2], [1, 0]],
  por: [[0, 0], [.05, -2], [.125, 1], [.2, 4], [.26, 7], [.31, 5], [.375, 14], [.43, 11], [.49, 17], [.53, 14], [.575, 19], [.65, 7], [.74, 15], [.785, 13], [.87, -4], [.94, 0], [1, 0]],
  tur: [[0, 0], [.075, -10], [.11, -6], [.17, 8], [.22, 8], [.345, -12], [.42, 2], [.5, 6], [.62, -22], [.72, -16], [.79, -8], [.86, -9], [1, 0]],
};

/* ---------- challenges, each linked to a lesson ---------- */
const CHALLENGES = [
  { id: 'ers', title: 'Energy saver', lesson: ['car', 'The Car: ERS'], desc: 'Finish a clean lap using less than half of the battery.',
    setup: { laps: 1 }, live: g => `Battery used ${Math.round(g.ersUsedLap * 100)}%`,
    check: g => g.laps.some(l => l.valid && !l.pen && !l.ai && l.ers < .5) || 'No clean lap under 50% battery use' },
  { id: 'monaco', title: 'Barrier-free Monaco', lesson: ['tracks', 'Tracks'], desc: 'Three laps of Monaco without touching a wall.',
    setup: { track: 'mco', laps: 3 }, live: g => `Wall contacts ${g.wallHits}`,
    check: g => g.wallHits === 0 || `${g.wallHits} wall contact${g.wallHits > 1 ? 's' : ''}` },
  { id: 'strategy', title: 'Two-compound strategy', lesson: ['strategy', 'Strategy'], desc: 'Race five laps in the dry and use two different dry compounds. Press B (or tap BOX) to box at the end of a lap.',
    setup: { laps: 5, weather: 'dry' }, live: g => `Compounds used: ${[...g.compoundsUsed].join(' + ')}`,
    check: g => [...g.compoundsUsed].filter(c => DRY_TYRES.includes(c)).length >= 2 || 'Only one dry compound used' },
  { id: 'rain', title: 'Rain master', lesson: ['tyres', 'Tyres'], desc: 'Set a clean lap at a wet Silverstone on intermediates or full wets.',
    setup: { track: 'gbr', laps: 3, weather: 'wet', tyre: 'I' }, live: g => `On ${COMPOUNDS[g.tyre.c].name}s`,
    check: g => g.laps.some(l => l.valid && !l.pen && !l.ai && (l.tyre === 'I' || l.tyre === 'W')) || 'No clean lap on wet-weather tyres' },
  { id: 'limits', title: 'Inside the lines', lesson: ['basics', 'Basics'], desc: 'Three laps at Spa with no track-limit warnings.',
    setup: { track: 'bel', laps: 3 }, live: g => `Track-limit warnings ${g.limits}`,
    check: g => g.limits === 0 || `${g.limits} track-limit warning${g.limits > 1 ? 's' : ''}` },
  { id: 'whisper', title: 'Tyre whisperer', lesson: ['tyres', 'Tyres'], desc: 'Five laps on softs, no pit stop, with the tyres worn less than 90%.',
    setup: { laps: 5, tyre: 'S', weather: 'dry' }, live: g => `Tyre wear ${Math.round(g.tyre.wear * 100)}%`,
    check: g => (g.pits === 0 && g.tyre.wear < .9) || (g.pits ? 'You pitted' : `Tyres ${Math.round(g.tyre.wear * 100)}% worn`) },
  { id: 'gold', title: 'Gold standard', lesson: ['quiz', 'Quiz'], desc: 'Win a gold medal on any circuit.',
    setup: {}, live: g => (g.raceMedal == null ? 'No medal yet' : `${MEDALS[g.raceMedal].icon} so far`),
    check: g => g.raceMedal === 0 || 'No gold medal this race' },
];
const chalDone = () => JSON.parse(localStorage.getItem('pw-challenges') || '{}');

/* ---------- circuit centreline: shared by the game and the medal targets ---------- */
const R_MIN = 16;   // tightest centreline radius (m) the game will build
/** the real outline (js/circuits.js) where there is one, else the hand-drawn map */
const trackOutline = t => (window.PW_CIRCUITS && PW_CIRCUITS[t.id] ? PW_CIRCUITS[t.id].pts : t.pts);
const lineCache = new Map();
/** push apart sections of the lap that run closer together than `need` metres (never a crossing) */
const SPREAD = { aze: 25 };
function spreadLine(T, curve, need) {
  const n = Math.round(curve.getLength() / 3), P = curve.getSpacedPoints(n).slice(0, n), far = Math.round(130 / 3);
  for (let pass = 0; pass < 60; pass++) {
    const dx = new Float32Array(n), dz = new Float32Array(n); let any = false;
    const X = Float64Array.from(P, p => p.x), Z = Float64Array.from(P, p => p.z);
    for (let i = 0; i < n; i++) {
      let bd = need * need, bj = -1; const x = X[i], z = Z[i];
      for (let k = far; k <= n - far; k++) { const j = i + k < n ? i + k : i + k - n, a = X[j] - x, b = Z[j] - z, d = a * a + b * b; if (d < bd) { bd = d; bj = j; } }
      if (bj < 0) continue;
      bd = Math.sqrt(bd);
      const k = (need - bd) * .5 / Math.max(bd, .5); dx[i] = (P[i].x - P[bj].x) * k; dz[i] = (P[i].z - P[bj].z) * k; any = true;
    }
    if (!any) break;
    const W = 14;                                             // ease the shift in and out along the road
    for (let i = 0; i < n; i++) { let a = 0, b = 0, t = 0; for (let d = -W; d <= W; d++) { const w = 1 + Math.cos(Math.PI * d / (W + 1)), j = (i + d + n) % n; a += dx[j] * w; b += dz[j] * w; t += w; } P[i].x += a / t; P[i].z += b / t; }
  }
  return new T.CatmullRomCurve3(P, true, 'centripetal');
}
function buildLine(T, tr) {
  if (lineCache.has(tr.id)) return lineCache.get(tr.id);
  let raw = trackOutline(tr).map(([x, y]) => new T.Vector3(x - 50, 0, y - 50));
  const L0 = new T.CatmullRomCurve3(raw, true, 'centripetal').getLength();
  const S = (tr.simLen || tr.len) * 1000 * SCALE / L0;
  raw = raw.map(p => p.multiplyScalar(S));
  let curve = new T.CatmullRomCurve3(raw, true, 'centripetal');
  if (SPREAD[tr.id]) curve = spreadLine(T, curve, SPREAD[tr.id]);
  // open up corners tighter than R_MIN: at this scale the tightest real hairpins would fold the road over itself
  {
    const n = Math.round(curve.getLength() / 3);
    let P = curve.getSpacedPoints(n).slice(0, n);
    const turn = i => { const a = P[(i - 3 + n) % n], b = P[i], c = P[(i + 3) % n];
      const ang = Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z);
      const arc = (Math.hypot(b.x - a.x, b.z - a.z) + Math.hypot(c.x - b.x, c.z - b.z)) / 2;
      return Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang))) / arc * 1.08; };   // a little margin over the game's own measure
    const respace = () => { P = new T.CatmullRomCurve3(P, true, 'centripetal').getSpacedPoints(n).slice(0, n); };
    // a light smoothing everywhere first: the surveyed line has small kinks between its points
    for (let pass = 0; pass < 3; pass++) {
      const Q = P.map((p, i) => { const a = P[(i - 1 + n) % n], b = P[(i + 1) % n]; return new T.Vector3((a.x + b.x) / 4 + p.x / 2, 0, (a.z + b.z) / 4 + p.z / 2); });
      Q.forEach((q, i) => P[i].copy(q));
    }
    respace();
    for (let pass = 0; pass < 600; pass++) {
      if (pass % 15 === 14) respace();         // smoothing bunches points up in corners
      const tight = [];
      for (let i = 0; i < n; i++) if (turn(i) > 1 / R_MIN) tight.push(i);
      if (!tight.length) break;
      const move = new Set(); tight.forEach(i => { for (let d = -6; d <= 6; d++) move.add((i + d + n) % n); });
      const Q = P.map(p => p.clone());
      move.forEach(i => { const a = P[(i - 1 + n) % n], b = P[(i + 1) % n]; Q[i].set((a.x + b.x) / 2 * .6 + P[i].x * .4, 0, (a.z + b.z) / 2 * .6 + P[i].z * .4); });
      Q.forEach((q, i) => P[i].copy(q));
    }
    curve = new T.CatmullRomCurve3(P, true, 'centripetal');
  }
  const L = curve.getLength(), N = Math.max(400, Math.round(L / 3)), ds = L / N;
  const pts = curve.getSpacedPoints(N);
  const px = new Float32Array(N), pz = new Float32Array(N), tx = new Float32Array(N), tz = new Float32Array(N);
  const nx = new Float32Array(N), nz = new Float32Array(N), k = new Float32Array(N);
  for (let i = 0; i < N; i++) { px[i] = pts[i].x; pz[i] = pts[i].z; }
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N;
    const dx = px[b] - px[a], dz = pz[b] - pz[a], l = Math.hypot(dx, dz) || 1;
    tx[i] = dx / l; tz[i] = dz / l; nx[i] = -tz[i]; nz[i] = tx[i];
  }
  for (let i = 0; i < N; i++) {
    const a = (i - 3 + N) % N, b = (i + 3) % N;
    k[i] = Math.atan2(tx[a] * tz[b] - tz[a] * tx[b], tx[a] * tx[b] + tz[a] * tz[b]) / (6 * ds);
  }
  const line = { S, N, L, ds, px, pz, tx, tz, nx, nz, k };
  lineCache.set(tr.id, line);
  return line;
}

/* ---------- medals ----------
   The reference lap is a speed profile along the centreline with this game's
   own physics (corner grip, aero, traction, brakes; no battery boost), taking
   corners at 88% of the grip limit. Checked against the AI demo driver on all
   24 circuits: its laps land within about 3% of the reference. Gold means
   beating the AI by a little, which takes the boost and a good line. Bronze is
   set so that a keyboard player with ordinary reactions can reach it. */
const EASY_F = [1.04, 1.12, 1.35];   // Easy: the car brakes itself and leaves a margin, so its medals are slower
const MEDALS = [
  { id: 'gold', name: 'Gold', icon: '🥇', f: 1, color: '#ffd400' },
  { id: 'silver', name: 'Silver', icon: '🥈', f: 1.09, color: '#d8dde6' },
  { id: 'bronze', name: 'Bronze', icon: '🥉', f: 1.22, color: '#e0915a' },
];
const CORNER_F = .88, CORNER_WIN = 4;   // corner speed factor; curvature taken as the max over ±4 points
const GRID_BACK = 7;               // grid slot: this many centreline points behind the line
const ACC = v => Math.max(3, 15.5 - .105 * v) - .00062 * v * v - .35;      // flat out, straight mode
/** reference speed (m/s) at every centreline point: corners, then braking and traction passes */
function refProfile(line, mu) {
  const { N, ds, k } = line, acc = ACC;
  const dec = v => 34 + .0013 * v * v + .00074 * v * v + .35;               // full brakes plus drag
  const vp = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let km = 0;
    for (let d = -CORNER_WIN; d <= CORNER_WIN; d++) km = Math.max(km, Math.abs(k[(i + d + N) % N]));
    const d = km - .0023 * mu;
    vp[i] = d > 0 ? Math.min(100, CORNER_F * Math.sqrt(9.81 * 1.7 * mu / d)) : 100;
  }
  for (let pass = 0; pass < 3; pass++) {
    for (let i = N - 1; i >= 0; i--) { const n = vp[(i + 1) % N]; vp[i] = Math.min(vp[i], Math.sqrt(n * n + 2 * dec(n) * ds)); }
    for (let i = 0; i < N; i++) { const p = vp[(i - 1 + N) % N]; vp[i] = Math.min(vp[i], Math.sqrt(p * p + 2 * Math.max(0, acc(p)) * ds)); }
  }
  return vp;
}
function idealLap(line, mu) {
  const { N, ds } = line, acc = ACC, vp = refProfile(line, mu);
  let fly = 0;
  for (let i = 0; i < N; i++) fly += 2 * ds / (vp[i] + vp[(i + 1) % N]);
  // lap 1: from a standstill in the grid slot, timed from lights out
  let stand = 0, v = 0;
  for (let s = 0, i = (N - GRID_BACK) % N; s < N + GRID_BACK; s++) {
    const j = (i + 1) % N, vn = Math.min(vp[j], Math.sqrt(v * v + 2 * Math.max(0, acc(v)) * ds));
    stand += 2 * ds / (v + vn); v = vn; i = j;
  }
  return { fly, stand };
}
const HELP = [.3, .3];   // Easy: share of the steering done for you mid-road, and extra near the edge
const STEER_OVER = 1.12;            // full lock asks for this much of the front tyres' grip
const TURN_GRIP = 1.18;             // extra cornering grip on top of the reference laps, so the car answers the wheel
// how fast the wheel turns, in locks per second: keys and arrows, back to straight, sticks and tilt, the AI demo driver
const WHEEL = { key: 9, back: 10, analog: 12, ai: 3.4 };
const CUT_PEN = 2;                  // seconds a corner cut costs on top of the time it gained
const OFFS_MAX = 3;                 // run-offs in one lap before it is deleted
const targetCache = new Map();
/** medal lap times for a track, difficulty and weather: { fly: [gold, silver, bronze], stand: [...] } */
function medalTargets(T, trIdx, mode, weather = 'dry') {
  const tr = TRACKS[trIdx], key = `${tr.id}|${mode}|${weather}`;
  if (!targetCache.has(key)) {
    const mu = modeMu(mode) * (weather === 'wet' ? WET_REF : 1);
    const ideal = idealLap(buildLine(T, tr), mu), f = MEDALS.map((m, i) => mode === 'easy' ? EASY_F[i] : m.f), r = t => Math.ceil(t * 10) / 10;
    targetCache.set(key, { fly: f.map(q => r(ideal.fly * q)), stand: f.map(q => r(ideal.stand * q)) });
  }
  return targetCache.get(key);
}
const medalKey = (id, mode) => `pw-medal-${id}-${mode}`;
/** best medal won: 0 gold, 1 silver, 2 bronze, or null */
const getMedal = (id, mode) => { const v = localStorage.getItem(medalKey(id, mode)); return v == null ? null : +v; };

/* ---------- ghost of your best lap ----------
   Two per track: lap 1 from the grid ('stand') and a flying lap ('fly'), so
   each lap races a ghost that started the same way. Stored as flat integers,
   GHOST_HZ samples a second from the start of the lap: x, z (cm), heading
   (mrad), height (cm), distance from the line (dm), speed (dm/s), brake (%).
   The coach compares braking points and apex speeds against it. */
const GHOST_HZ = 20, GHOST_F = 7, GHOST_V = 3;
const ghostKey = (id, kind) => `pw-ghost-${id}-${kind}`;
function unpackGhost(g) {
  const n = g.d.length / GHOST_F, x = new Float32Array(n), z = new Float32Array(n), h = new Float32Array(n), y = new Float32Array(n), s = new Float32Array(n), v = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * GHOST_F;
    x[i] = g.d[o] / 100; z[i] = g.d[o + 1] / 100; h[i] = g.d[o + 2] / 1000; y[i] = g.d[o + 3] / 100;
    s[i] = Math.max(i ? s[i - 1] : -Infinity, g.d[o + 4] / 10);     // keep distance increasing for the delta lookup
    v[i] = g.d[o + 5] / 10; b[i] = g.d[o + 6] / 100;
  }
  return { t: g.t, n, x, z, h, y, s, v, b };
}
function loadGhost(id, line, kind) {
  try {
    const g = JSON.parse(localStorage.getItem(ghostKey(id, kind)) || 'null');
    if (!g || g.v !== GHOST_V || g.N !== line.N || Math.abs(g.L - Math.round(line.L)) > 1 || !g.d || g.d.length < GHOST_F * 2) return null;
    return unpackGhost(g);
  } catch (e) { return null; }
}
{ // "Drive this track" on the main page opens drive.html?track=<id>
  const q = new URLSearchParams(location.search).get('track'), qi = TRACKS.findIndex(t => t.id === q);
  if (qi >= 0) sel.track = qi;
}
const bestKey = () => `pw-best-${TRACKS[sel.track].id}`;

/* ---------- small helpers shared with the setup screen ---------- */
function miniPath(pts) {
  const n = pts.length; let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  return d + 'Z';
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = amt < 0 ? 0 : 255, p = Math.abs(amt);
  return `rgb(${Math.round((f - r) * p + r)},${Math.round((f - g) * p + g)},${Math.round((f - b) * p + b)})`;
}
function paintSvg(el, t) {
  el.style.setProperty('--car', t.color);
  el.style.setProperty('--car-hi', shade(t.color, .3));
  el.style.setProperty('--car-lo', shade(t.color, -.55));
  el.style.setProperty('--car-2', t.color2);
}

/* =========================================================
   SETUP SCREEN
   ========================================================= */
$('#dsTracks').innerHTML = TRACKS.map((t, i) => `
  <button class="ds-track" data-i="${i}">
    <svg viewBox="-6 -6 112 112"><path d="${miniPath(trackOutline(t))}"/></svg>
    <span>${t.gp.replace(/ GP$/, '')}</span>
  </button>`).join('');
$('#dsCars').innerHTML = TEAMS.map((t, i) => `
  <button class="ds-car" data-i="${i}" style="--tc:${t.color}">
    <svg viewBox="0 0 1000 300"><use href="#carSide"/></svg><span>${t.name}</span>
  </button>`).join('');
$$('.ds-car').forEach(b => paintSvg($('svg', b), TEAMS[+b.dataset.i]));

$$('.ds-track').forEach(b => b.addEventListener('click', () => { sel.track = +b.dataset.i; syncSetup(); }));
$$('.ds-car').forEach(b => b.addEventListener('click', () => { sel.team = +b.dataset.i; syncSetup(); if (window.PW_Engine && PW_Engine.on) PW_Engine.rev('blip'); }));
$$('.ds-seg').forEach(seg => $$('button', seg).forEach(b => b.addEventListener('click', () => {
  const k = seg.dataset.opt, v = b.dataset.v;
  sel[k] = ['mode', 'tyre', 'weather', 'aids', 'steer', 'gfx'].includes(k) ? v : +v;
  if (k === 'steer' && v === 'tilt') askTilt();
  if (k === 'mode' && v === 'easy' && sel.aids === 'off') sel.aids = 'line';
  if (k === 'weather') sel.tyre = v === 'wet' ? 'I' : (DRY_TYRES.includes(sel.tyre) ? sel.tyre : 'M');
  syncSetup();
})));

/** iPhones ask before a page may read the phone's tilt; it has to happen inside a tap */
function askTilt() {
  const D = window.DeviceOrientationEvent;
  if (D && D.requestPermission) D.requestPermission().catch(() => {});
}
function syncSetup() {
  sel.trackId = TRACKS[sel.track].id;
  localStorage.setItem('pw-drive', JSON.stringify(sel));
  const t = TRACKS[sel.track], team = TEAMS[sel.team];
  $$('.ds-track').forEach(b => b.classList.toggle('active', +b.dataset.i === sel.track));
  $$('.ds-car').forEach(b => b.classList.toggle('active', +b.dataset.i === sel.team));
  $$('.ds-seg').forEach(seg => $$('button', seg).forEach(b => b.classList.toggle('active', String(sel[seg.dataset.opt]) === b.dataset.v)));
  $('#dspPath').setAttribute('d', miniPath(trackOutline(t)));
  $('.ds-preview').style.setProperty('--tc', team.color);
  paintSvg($('#dspCar'), team);
  $('#dspTeam').textContent = team.full;
  $('#dspTrack').textContent = t.gp;
  $('#dqTrack').textContent = `${t.gp} · ${sel.rivals ? `${sel.rivals + 1} cars` : 'Solo'}`;
  $('#dspMeta').textContent = `${t.circuit} · ${t.turns} corners · ${sel.laps} lap${sel.laps > 1 ? 's' : ''}${sel.rivals ? ` · ${sel.rivals + 1} cars` : ' · Solo'}${NIGHT.includes(t.id) ? ' · Night race' : ''}${sel.weather === 'wet' ? ' · Wet' : ''}${ELEV[t.id] ? ' · Hilly' : ''}`;
  $('#dspBest').textContent = fmt(+localStorage.getItem(bestKey()) || null);
  $('#dsModeNote').innerHTML = (sel.mode === 'easy'
    ? '<b>Easy:</b> the car brakes for corners and helps you steer. Hold the gas and guide it. Running wide costs no penalty.'
    : sel.mode === 'rookie' ? '<b>Rookie:</b> a little extra tyre grip to forgive mistakes. You still do all the braking and steering.'
    : '<b>Pro:</b> real-world grip levels. Miss a braking point and you\'re in the gravel.')
    + (sel.rivals ? ` <b>Opponents:</b> ${sel.rivals} cars race you for position. You start third.` : ' <b>Solo:</b> the track is all yours, no other cars.' + (sel.ghost ? ' <b>Ghost:</b> race a see-through copy of your best lap on this track.' : ''))
    + (sel.laps >= 10 ? ' <b>10 laps:</b> long enough for a pit stop to pay off.' : '')
    + ` <b>${COMPOUNDS[sel.tyre].name} tyres:</b> ${{ S: 'most grip, wears fastest.', M: 'the all-rounder.', H: 'least grip, lasts longest.', I: 'for a damp or wet track; overheat in the dry.', W: 'for heavy rain; slow and overheating in the dry.' }[sel.tyre]}`
    + (sel.weather === 'wet' ? ' <b>Wet:</b> about half the grip on slicks. Use inters or wets.' : '')
    + (sel.aids !== 'off' ? ` <b>Aids:</b> a racing line coloured by braking${sel.aids === 'full' ? ', brake markers and a BRAKE cue' : ''}.` : '');
  renderChallenges();
  // medals won in this difficulty, on every track button and for the selected track
  $$('.ds-track').forEach(b => {
    const m = getMedal(TRACKS[+b.dataset.i].id, sel.mode);
    b.dataset.medal = m == null ? '' : MEDALS[m].icon;
  });
  const won = getMedal(t.id, sel.mode), tg = T3 && medalTargets(T3, sel.track, sel.mode, sel.weather);
  $('#dspMedals').innerHTML = MEDALS.map((m, r) => `<span class="${won != null && won <= r ? 'won' : ''}" style="--mc:${m.color}">${m.icon} <b>${tg ? fmt(tg.fly[r]) : '…'}</b></span>`).join('');
}
// three.js computes the medal targets; fetch it once the page is idle (it's needed to drive anyway)
let T3 = null;
(window.requestIdleCallback || (f => setTimeout(f, 800)))(() => loadThree().then(T => { T3 = T; syncSetup(); }).catch(() => {}));
syncSetup();


/* =========================================================
   GAME AUDIO — real F1 recordings (Wikimedia Commons, CC BY-SA 3.0,
   by Edvvc). Seamless loops are cut from them at load time and
   pitch-shifted with the engine revs.
   ========================================================= */
const AUDIO_FILES = { v10: 'audio/clips/engine-v10.mp3', v8: 'audio/clips/engine-v8.mp3', tyre: 'audio/clips/tyres-burnout.mp3', grid: 'audio/clips/grid.mp3', start: 'audio/clips/field-launch.mp3' };
let audioBankP = null, audioCtx = null;
let gameSound = localStorage.getItem('pw-game-sound') !== 'off';

/** Cut [start, start+len) out of a recording and make it loop seamlessly:
 *  equal-power crossfade of the tail into the head, then even out the loudness. */
function makeLoop(ctx, buf, start, len, fade) {
  const sr = buf.sampleRate, n = Math.round(len * sr), f = Math.round(fade * sr), s0 = Math.round(start * sr);
  const out = ctx.createBuffer(buf.numberOfChannels, n, sr);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const src = buf.getChannelData(c), dst = out.getChannelData(c);
    for (let i = 0; i < n; i++) {
      let v = src[s0 + i];
      if (i < f) { const t = i / f; v = v * Math.sqrt(t) + src[s0 + i + n] * Math.sqrt(1 - t); }
      dst[i] = v;
    }
  }
  // flatten the volume envelope (roadside recordings swell as the car passes)
  const B = 2048, d0 = out.getChannelData(0), nb = Math.ceil(n / B), rms = new Float32Array(nb);
  for (let b = 0; b < nb; b++) { let e = 0, k = 0; for (let i = b * B; i < Math.min(n, (b + 1) * B); i++, k++) e += d0[i] * d0[i]; rms[b] = Math.sqrt(e / k) || 1e-4; }
  const mean = rms.reduce((a, b) => a + b, 0) / nb;
  let peak = 0;
  for (let c = 0; c < out.numberOfChannels; c++) {
    const d = out.getChannelData(c);
    for (let i = 0; i < n; i++) {
      const bp = i / B - .5, b0 = clamp(Math.floor(bp), 0, nb - 1), b1 = clamp(b0 + 1, 0, nb - 1), t = clamp(bp - b0, 0, 1);
      d[i] *= clamp(mean / lerp(rms[b0], rms[b1], t), .4, 3);
      peak = Math.max(peak, Math.abs(d[i]));
    }
  }
  for (let c = 0; c < out.numberOfChannels; c++) { const d = out.getChannelData(c); for (let i = 0; i < n; i++) d[i] *= .9 / peak; }
  return out;
}
function noiseBuffer(ctx, secs = 2) {
  const b = ctx.createBuffer(1, ctx.sampleRate * secs, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function loadAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)(); // created inside the click
  if (audioCtx.state !== 'running') audioCtx.resume();
  if (audioBankP) return audioBankP;
  const ctx = audioCtx;
  audioBankP = Promise.all(Object.entries(AUDIO_FILES).map(async ([k, u]) => {
    const r = await fetch(u); if (!r.ok) throw new Error(u);
    return [k, await ctx.decodeAudioData(await r.arrayBuffer())];
  })).then(list => {
    const raw = Object.fromEntries(list);
    return {
      ctx,
      idle: makeLoop(ctx, raw.v8, .5, 2.4, .3),      // Williams FW32 V8 sitting on the line
      high: makeLoop(ctx, raw.v10, .5, 1.0, .2),    // Red Bull RB1 V10 at full chat
      tyre: makeLoop(ctx, raw.tyre, .5, 1.4, .25),  // Toro Rosso STR1 burnout squeal
      grid: makeLoop(ctx, raw.grid, .4, 5.4, .6),    // Goodwood ambience
      start: raw.start,
      noise: noiseBuffer(ctx),
    };
  }).catch(e => { console.warn('Game audio unavailable:', e); audioBankP = null; return null; });
  return audioBankP;
}

class GameAudio {
  constructor(bank) {
    const ctx = this.ctx = bank.ctx;
    this.bank = bank; this.srcs = [];
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.master = ctx.createGain(); this.master.gain.value = 0;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.nodes = [comp, this.master];
    // engine: idle layer + high-rev layer -> shift-cut bus -> throttle filter
    this.engFilter = this.node(ctx.createBiquadFilter(), this.master);
    this.engFilter.type = 'lowpass'; this.engFilter.Q.value = .8;
    this.engBus = this.node(ctx.createGain(), this.engFilter);
    this.gIdle = this.node(ctx.createGain(), this.engBus);
    this.gHigh = this.node(ctx.createGain(), this.engBus);
    this.idle = this.loop(bank.idle, this.gIdle);
    this.high = this.loop(bank.high, this.gHigh);
    // tyres: squeal from the burnout recording, engine filtered out
    const tyreHp = this.node(ctx.createBiquadFilter(), null); tyreHp.type = 'highpass'; tyreHp.frequency.value = 1100;
    this.gTyre = this.node(ctx.createGain(), this.master); this.gTyre.gain.value = 0;
    tyreHp.connect(this.gTyre);
    this.tyre = this.loop(bank.tyre, tyreHp);
    // wind roar and kerb/gravel rumble from noise
    const windBp = this.node(ctx.createBiquadFilter(), null); windBp.type = 'bandpass'; windBp.frequency.value = 700; windBp.Q.value = .5;
    this.gWind = this.node(ctx.createGain(), this.master); this.gWind.gain.value = 0; windBp.connect(this.gWind);
    this.loop(bank.noise, windBp);
    this.rumbleLp = this.node(ctx.createBiquadFilter(), null); this.rumbleLp.type = 'lowpass'; this.rumbleLp.frequency.value = 160;
    this.gRumble = this.node(ctx.createGain(), this.master); this.gRumble.gain.value = 0; this.rumbleLp.connect(this.gRumble);
    this.loop(bank.noise, this.rumbleLp);
    // grid ambience
    this.gGrid = this.node(ctx.createGain(), this.master); this.gGrid.gain.value = 0;
    this.loop(bank.grid, this.gGrid);
    // ERS: the MGU-K's electric whine, pitched with road speed
    this.whine = this.node(ctx.createOscillator(), null); this.whine.type = 'sawtooth';
    const wBp = this.node(ctx.createBiquadFilter(), null); wBp.type = 'bandpass'; wBp.Q.value = 6;
    this.gWhine = this.node(ctx.createGain(), this.master); this.gWhine.gain.value = 0;
    this.whine.connect(wBp); wBp.connect(this.gWhine); this.wBp = wBp;
    this.whine.start(); this.srcs.push(this.whine);
    // rain hiss
    const rHp = this.node(ctx.createBiquadFilter(), null); rHp.type = 'highpass'; rHp.frequency.value = 2400;
    this.gRain = this.node(ctx.createGain(), this.master); this.gRain.gain.value = 0; rHp.connect(this.gRain);
    this.loop(bank.noise, rHp);
    // the nearest opponent
    this.rivalPan = ctx.createStereoPanner ? this.node(ctx.createStereoPanner(), this.master) : this.master;
    this.gRival = this.node(ctx.createGain(), this.rivalPan); this.gRival.gain.value = 0;
    this.rival = this.loop(bank.high, this.gRival);
    this.setOn(gameSound);
  }
  node(n, to) { if (to) n.connect(to); this.nodes.push(n); return n; }
  loop(buf, to) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf; s.loop = true; s.connect(to);
    s.start(0, Math.random() * buf.duration);
    this.srcs.push(s); return s;
  }
  setOn(on) {
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(on ? .95 : 0, t, .08);
  }
  update(st) {
    const t = this.ctx.currentTime, k = .035, r = st.rpm;
    this.idle.playbackRate.setTargetAtTime(clamp(r / 4300, .85, 2.1), t, k);
    this.high.playbackRate.setTargetAtTime(clamp(r / 14800, .42, 1.08), t, k);
    const x = clamp((r - 5200) / 4200, 0, 1), load = .5 + .5 * st.thr;
    this.gIdle.gain.setTargetAtTime(Math.cos(x * Math.PI / 2) * .8, t, k);
    this.gHigh.gain.setTargetAtTime(Math.sin(x * Math.PI / 2) * load, t, k);
    this.engFilter.frequency.setTargetAtTime(Math.min(18000, st.thr > .1 ? 4000 + st.thr * 12000 : 1500 + r / 10), t, .06);
    const squeal = st.v > 4 ? clamp(st.slip * 1.6 + st.lock, 0, 1) : 0;
    this.gTyre.gain.setTargetAtTime(squeal * .55, t, .05);
    this.tyre.playbackRate.setTargetAtTime(.85 + clamp(st.v / 250, 0, .4), t, .1);
    this.gWind.gain.setTargetAtTime(Math.pow(clamp(st.v / 95, 0, 1), 2) * .22, t, .1);
    const rough = st.surface === 'kerb' ? .7 : st.surface === 'gravel' ? .8 : st.surface === 'grass' ? .4 : 0;
    this.gRumble.gain.setTargetAtTime(rough * clamp(st.v / 30, 0, 1), t, .04);
    this.rumbleLp.frequency.setTargetAtTime(st.surface === 'kerb' ? 90 + st.v * 1.5 : 160, t, .05);
    this.gGrid.gain.setTargetAtTime(st.state === 'grid' ? .5 : .06, t, .6);
    const rv = st.rival;
    this.gRival.gain.setTargetAtTime(rv ? rv.vol * .6 : 0, t, .08);
    if (rv) { this.rival.playbackRate.setTargetAtTime(clamp(rv.rate, .4, 1.3), t, .08); if (this.rivalPan.pan) this.rivalPan.pan.setTargetAtTime(rv.pan, t, .08); }
    const wf = 900 + st.v * 42;
    this.whine.frequency.setTargetAtTime(wf, t, .05); this.wBp.frequency.setTargetAtTime(wf, t, .05);
    this.gWhine.gain.setTargetAtTime(st.deploy ? .05 + .04 * st.deploy : st.harvest ? .035 : 0, t, .08);
    this.gRain.gain.setTargetAtTime(st.wet ? .16 + clamp(st.v / 90, 0, 1) * .12 : 0, t, .3);
  }
  /** exhaust crackle when lifting or downshifting at high revs */
  pops(n = 3) {
    const ctx = this.ctx, t0 = ctx.currentTime;
    for (let k = 0; k < n; k++) {
      const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), t = t0 + .02 + Math.random() * .28;
      s.buffer = this.bank.noise; bp.type = 'bandpass'; bp.frequency.value = 700 + Math.random() * 1400; bp.Q.value = 1.4;
      s.connect(bp); bp.connect(g); g.connect(this.master);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.5 + Math.random() * .5, t + .004); g.gain.exponentialRampToValueAtTime(.001, t + .05);
      s.start(t, Math.random(), .06); s.onended = () => { bp.disconnect(); g.disconnect(); };
    }
  }
  /** upshift: F1 seamless gearboxes still cut power for a few milliseconds */
  shift(up) {
    const g = this.engBus.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(1, t);
    g.linearRampToValueAtTime(up ? .3 : .55, t + .025);
    g.linearRampToValueAtTime(1, t + (up ? .09 : .14));
  }
  /** lights out: the rest of the field launching around you */
  launch() {
    const ctx = this.ctx, s = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime;
    s.buffer = this.bank.start; s.connect(g); g.connect(this.master);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.55, t + .15); g.gain.setTargetAtTime(0, t + 3.5, 1.2);
    s.start(t, .5, 7); this.srcs.push(s); this.nodes.push(g);
  }
  thud() {
    const ctx = this.ctx, s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
    s.buffer = this.bank.noise; lp.type = 'lowpass'; lp.frequency.value = 300;
    s.connect(lp); lp.connect(g); g.connect(this.master);
    g.gain.setValueAtTime(1.2, t); g.gain.exponentialRampToValueAtTime(.001, t + .4);
    s.start(t, Math.random(), .45); this.nodes.push(lp, g);
  }
  pause(p) { if (p) this.setOn(false); else this.setOn(gameSound); }
  destroy() {
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(0, t, .05);
    setTimeout(() => {
      this.srcs.forEach(s => { try { s.stop(); } catch (e) { /* already stopped */ } s.disconnect(); });
      this.nodes.forEach(n => n.disconnect());
    }, 300);
  }
}

/* =========================================================
   GAME OVERLAY CONTROL
   ========================================================= */
const overlay = $('#game');
/* ---------- phones and tablets ---------- */
const asTouch = () => overlay.classList.add('touch');
if (matchMedia('(pointer: coarse)').matches) asTouch();
overlay.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') asTouch(); });
// no double-tap or pinch zoom while driving. Menus keep their taps and scrolling.
overlay.addEventListener('touchstart', e => {
  if (e.target.closest('[data-k]') || !e.target.closest('button, a, input, label, .g-panel, .g-loading')) e.preventDefault();
}, { passive: false });
['gesturestart', 'dblclick', 'contextmenu'].forEach(ev => overlay.addEventListener(ev, e => e.preventDefault()));
// the zoom lock and full-width view apply only during a game; the setup page can still be zoomed
const vpMeta = $('meta[name=viewport]'), vpPage = vpMeta.content;
const lockZoom = on => { vpMeta.content = on ? 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover' : vpPage; };

/** Run fn on a tap or click. Browsers send no click for a finger that taps while another one is
 *  held down (GAS, say), so touches are handled directly; mouse and keyboard still use click. */
function onTap(el, fn, o = {}) {
  let start = null;
  el.addEventListener('touchstart', e => { const t = e.changedTouches[0]; start = { id: t.identifier, x: t.clientX, y: t.clientY }; }, { ...o, passive: true });
  el.addEventListener('touchcancel', () => { start = null; }, o);
  el.addEventListener('touchend', e => {
    const t = start && [...e.changedTouches].find(q => q.identifier === start.id);
    if (!t) return;
    const moved = Math.hypot(t.clientX - start.x, t.clientY - start.y);
    start = null;
    if (!e.cancelable) return;       // the browser took it as a scroll
    e.preventDefault();              // no second, emulated click
    if (moved < 24) fn(e);
  }, o);
  el.addEventListener('click', fn, o);
}

/* ---------- full screen ---------- */
// iPhone browsers may not offer this for a page: there the button stays hidden and the setup page
// explains the Home Screen app instead, which opens without browser bars
const docEl = document.documentElement, fullBtn = $('#gFull');
const fullOn = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
const canFull = !!((document.fullscreenEnabled && docEl.requestFullscreen) || (document.webkitFullscreenEnabled && docEl.webkitRequestFullscreen));
const setFull = async on => {
  if (on === fullOn()) return;
  try { await (on ? (docEl.requestFullscreen || docEl.webkitRequestFullscreen).call(docEl) : (document.exitFullscreen || document.webkitExitFullscreen).call(document)); }
  catch (e) { /* the browser refused: keep playing in the window */ }
};
const syncFull = () => {
  fullBtn.setAttribute('aria-pressed', fullOn());
  $('span', fullBtn).textContent = fullOn() ? 'Exit full screen' : 'Full screen';
  fullBtn.setAttribute('aria-label', fullOn() ? 'Exit full screen' : 'Full screen');
};
fullBtn.hidden = !canFull;
onTap(fullBtn, () => setFull(!fullOn()));
['fullscreenchange', 'webkitfullscreenchange'].forEach(ev => document.addEventListener(ev, syncFull));
const inApp = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
$('#dsAppTip').hidden = canFull || inApp || !/iPhone|iPod/.test(navigator.userAgent);

let game = null;
/** let the browser draw and answer taps between two pieces of heavy work */
const breathe = () => new Promise(r => setTimeout(r, 0));

/* ---------- keep the screen on while driving ---------- */
let wakeLock = null, wakeWant = false;
async function keepAwake(on) {
  wakeWant = on;
  if (!on) { if (wakeLock) wakeLock.release().catch(() => {}); wakeLock = null; return; }
  if (wakeLock || !navigator.wakeLock || document.hidden) return;
  try {
    const l = await navigator.wakeLock.request('screen');
    if (!wakeWant || wakeLock) return void l.release().catch(() => {});
    wakeLock = l; l.addEventListener('release', () => { if (wakeLock === l) wakeLock = null; });
  } catch (e) { /* battery saver: the phone's own setting applies */ }
}

/* ---------- the phone's Back button: pause first, then leave the game ---------- */
const inHist = () => !!(history.state && history.state.pwGame);
const markHist = () => { if (!inHist()) history.pushState({ pwGame: true }, ''); };
addEventListener('popstate', () => {
  if (!overlay.classList.contains('open') || inHist()) return;
  const g = game;
  if (g && g.ready) {
    if (g.photo) { g.exitPhoto(); return markHist(); }
    if (g.replayMode) { g.exitReplay(); return markHist(); }
    if (!g.paused && g.state !== 'done') { g.togglePause(); return markHist(); }
  }
  closeGame();
});
let loadId = 0;                 // goes up whenever a load is started or cancelled
$('#gLoadCancel').addEventListener('click', () => closeGame());
$('#dsStart').addEventListener('click', () => startGame(false));
$('#dqStart').addEventListener('click', () => startGame(false));
new IntersectionObserver(e => $('#dsQuick').classList.toggle('off', e[0].isIntersecting || e[0].boundingClientRect.top < 0)).observe($('#dsStart'));
$('#dsDemo').addEventListener('click', () => startGame(true));

/* ---------- challenges list ---------- */
function renderChallenges() {
  const done = chalDone();
  $('#dsChallenges').innerHTML = CHALLENGES.map(ch => {
    const tr = ch.setup.track ? TRACKS.find(t => t.id === ch.setup.track) : null;
    return `<div class="dc-card${done[ch.id] ? ' done' : ''}">
      <div class="dc-top"><b>${ch.title}</b>${done[ch.id] ? '<span class="dc-tick">✓ Done</span>' : ''}</div>
      <p>${ch.desc}</p>
      <small>${tr ? tr.gp : 'Selected circuit'} · ${ch.setup.laps || sel.laps} lap${(ch.setup.laps || sel.laps) > 1 ? 's' : ''}${ch.setup.weather === 'wet' ? ' · Wet' : ''}</small>
      <div class="dc-btns"><button class="btn btn-red" data-ch="${ch.id}">Start</button><a href="index.html#${ch.lesson[0]}">📖 ${ch.lesson[1]}</a></div>
    </div>`;
  }).join('');
  $$('#dsChallenges [data-ch]').forEach(b => b.addEventListener('click', () => startGame(false, b.dataset.ch)));
}

async function startGame(ai, chId = null) {
  if (LITE && sel.steer === 'tilt') askTilt();
  const id = ++loadId, alive = () => id === loadId;
  lockZoom(true); markHist();
  if (game) { game.destroy(); game = null; }
  overlay.classList.add('open');
  document.body.classList.add('in-game');
  document.body.style.overflow = 'hidden';
  $('#gPanel').classList.remove('show');
  const ld = $('#gLoading'), say = t => { $('span', ld).textContent = t; };
  ld.classList.add('show'); ld.classList.remove('failed');
  say('LOADING…');
  const fail = t => { say(t); ld.classList.add('failed'); $('#gLoadCancel').textContent = 'Back'; };
  $('#gLoadCancel').textContent = 'Cancel';
  const audioP = loadAudio(); // start inside the click so the browser allows sound
  let T, bank, car;
  try {
    const threeP = loadThree();
    [T, bank, car] = await Promise.all([threeP, audioP, threeP.then(loadCarModel)]);
  }
  catch (e) { if (alive()) fail('Could not load the 3D engine. Check your internet connection.'); return; }
  if (!alive()) return;
  say('BUILDING CIRCUIT…');
  await new Promise(r => setTimeout(r, 40));
  if (!alive()) return;
  const ch = chId ? CHALLENGES.find(c => c.id === chId) : null, opt = { ...sel, ai, challenge: ch };
  if (ch) {
    const cs = ch.setup;
    if (cs.track) opt.track = TRACKS.findIndex(t => t.id === cs.track);
    ['laps', 'weather', 'tyre'].forEach(k => { if (cs[k] != null) opt[k] = cs[k]; });
    if (opt.mode === 'easy') opt.mode = 'rookie';        // challenges test your own braking and steering
    if (cs.weather === 'dry' && !DRY_TYRES.includes(opt.tyre)) opt.tyre = 'M';
  }
  let g = null;
  try {
    g = new Game(T, opt, bank, car);
    g.reload = () => startGame(ai, chId);
    if (!await g.build(alive)) return g.destroy();
  }
  catch (e) {
    console.error(e);
    if (g) { try { g.destroy(); } catch (e2) { /* half built */ } }
    if (alive()) fail('Your browser could not start the 3D graphics.');
    return;
  }
  game = g; window.__pwGame = g; g.ready = true;
  ld.classList.remove('show');
  if (document.hidden) g.togglePause(); else keepAwake(true);
}
function closeGame() {
  loadId++;
  lockZoom(false);
  setFull(false);
  keepAwake(false);
  if (game) { game.destroy(); game = null; }
  overlay.classList.remove('open');
  document.body.classList.remove('in-game');
  document.body.style.overflow = '';
  $('#gLoading').classList.remove('show');
  if (inHist()) history.back();         // drop the entry the game added
  syncSetup();
}

/* LEDs on the dash */
$('#gLeds').innerHTML = Array.from({ length: 15 }, (_, i) => `<i class="${i < 5 ? 'g' : i < 10 ? 'r' : 'b'}"></i>`).join('');

/* =========================================================
   THE GAME
   ========================================================= */
class Game {
  constructor(T, opt, bank, carModel) {
    this.T = T; this.opt = opt;
    this.carModel = carModel;
    this.audio = bank ? new GameAudio(bank) : null;
    const tr0 = TRACKS[opt.track], C = window.PW_CIRCUITS && PW_CIRCUITS[tr0.id];
    this.track = C ? { ...tr0, pts: C.cp } : tr0;   // scenery anchors sit on the real lap
    this.team = TEAMS[opt.team];
    this.totalLaps = opt.laps;
    this.mode = opt.mode;
    this.easy = opt.mode === 'easy'; this.rookie = opt.mode !== 'pro';   // Easy has everything Rookie has, plus the driving help
    this.camMode = opt.cam;
    this.ghostOn = !!opt.ghost;
    this.ai = this.aiStart = !!opt.ai;
    this.night = NIGHT.includes(this.track.id);
    this.desert = DESERT.includes(this.track.id);
    this.wet = opt.weather === 'wet';
    this.weather = this.wet ? 'wet' : 'dry';
    this.startTyre = COMPOUNDS[opt.tyre] ? opt.tyre : 'M';
    this.aids = opt.aids || 'off';
    this.challenge = opt.challenge || null;
    this.rivalN = opt.ai || opt.challenge || !window.PW_RIVALS ? 0 : opt.rivals | 0;   // demo laps and challenges are driven alone
    this.gridBack = GRID_BACK;
    this.mirrorOn = localStorage.getItem('pw-mirror') !== 'off' && matchMedia('(pointer: fine)').matches;
    this.env = (window.PW_WORLD && PW_WORLD.env(this.track.id)) || {};
    this.keys = {};
    this.pad = { steer: 0, thr: 0, brk: 0, boost: false };
    this.timers = [];
  }
  /** Build the circuit in short steps so the loading screen stays alive. `alive()` turns false when the player cancels. */
  async build(alive) {
    const T = this.T;
    let trackObjs;
    const steps = [
      () => this.initRenderer(),
      () => this.initWorld(),
      () => this.initTrack(),
      () => this.initTrackMeshes(),
      () => { this.initAids(); trackObjs = new Set(this.scene.children); },      // everything so far sits on the track itself
      () => this.initScenery(),
      () => { this.initCar(); this.initGhost(); },
      () => { this.targets = medalTargets(T, this.opt.track, this.opt.mode, this.weather); },
      () => { if (window.PW_WORLD) { try { this.world = PW_WORLD.build(this); } catch (e) { console.warn('World build failed:', e); } } },
      () => { if (this.hilly) { try { this.initTerrain(trackObjs); } catch (e) { console.warn('Terrain failed:', e); } } },
      () => { this.initWeather(); this.initNightLights(); this.initReplayCams(); this.initMinimap(); this.initContactShadow(); this.initSkids(); },
      () => { if (this.rivalN) { try { this.rivals = new PW_RIVALS(this, this.rivalN, { vp: refProfile(this.line, modeMu(this.mode) * (this.wet ? WET_REF : 1)), acc: ACC, teams: TEAMS, lite: this.q.sparse, far: this.q.far }); } catch (e) { console.warn('Opponents unavailable:', e); } } },
      () => { if (LITE) { try { this.mergeStatic(); } catch (e) { console.warn('Scenery left unmerged:', e); } } },
    ];
    for (const step of steps) { step(); await breathe(); if (!alive()) return false; }
    this.bind();
    this.restart();
    this.updateVisuals(0);
    // prepare the graphics programs before the lights, not during them
    if (this.renderer.compileAsync) { try { await Promise.race([this.renderer.compileAsync(this.scene, this.camera), new Promise(r => setTimeout(r, 8000))]); } catch (e) { /* compiled on first use instead */ } }
    if (!alive()) return false;
    this.last = performance.now();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
    return true;
  }

  /** setTimeout that is cleared when the game closes */
  later(fn, ms) { const id = setTimeout(() => { this.timers = this.timers.filter(t => t !== id); fn(); }, ms); this.timers.push(id); return id; }

  /* ---------------- renderer, sky, light ---------------- */
  initRenderer() {
    const T = this.T, host = $('#gCanvas'), q = this.q = gfxFor(this.opt.gfx);
    const r = this.renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: q.log });   // big landscapes: no far-off flicker. Phones move the near plane instead (updateVisuals)
    // sharpest picture allowed; phones start lower, at whatever this phone last ran smoothly
    this.maxPR = Math.min(devicePixelRatio || 1, q.pr);
    r.setPixelRatio(LITE ? clamp(+localStorage.getItem('pw-res2') || 1.75, Math.min(1, this.maxPR), this.maxPR) : this.maxPR);
    r.setSize(host.clientWidth, host.clientHeight, false);
    r.shadowMap.enabled = true;
    r.shadowMap.type = q.soft ? T.PCFSoftShadowMap : T.PCFShadowMap;
    r.toneMapping = T.ACESFilmicToneMapping;
    r.toneMappingExposure = this.night ? 1.15 : 1.0;
    r.outputColorSpace = T.SRGBColorSpace;
    host.appendChild(r.domElement);
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(65, host.clientWidth / host.clientHeight, 0.1, 4000);
    this.host = host;
    this.onResize = () => {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      this.viewW = w; this.viewH = h;
      r.setSize(w, h, false);          // the stylesheet stretches the canvas; no fixed pixel size to go stale
      this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    };
    this.aniso = Math.min(8, r.capabilities.getMaxAnisotropy());
  }
  tex(w, h, draw, rx = 1, ry = 1) {
    const T = this.T, c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = this.aniso;
    return t;
  }
  noise(ctx, w, h, base, n, shades, size = 2) {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = shades[(Math.random() * shades.length) | 0];
      ctx.fillRect(Math.random() * w, Math.random() * h, size, size);
    }
  }
  initWorld() {
    const T = this.T, sc = this.scene;
    let P = (window.PW_WORLD && PW_WORLD.sky(this.track.id)) || null;
    if (this.wet) {   // rain: low grey cloud, dim light, short visibility
      const base = P || { top: 0x2f6fd0, hor: 0xcfe4f7, sun: 0xfff0d8, sunI: 2.8, hemi: [0xe6f2ff, 1.05], fog: [300, 1700], exp: 1 };
      P = this.night ? { ...base, fog: [140, 700], sunI: base.sunI * .7 }
        : { ...base, top: 0x59626e, hor: 0x9aa3ad, sun: 0xdfe6ee, sunI: 1.1, hemi: [0xcfd8e2, 1.35], fog: [90, 620], exp: 1.05 };
    }
    this.skyP = P;
    const skyTop = P ? P.top : this.night ? 0x02030a : 0x2f6fd0;
    const skyHor = P ? P.hor : this.night ? 0x1a1c33 : (this.desert ? 0xe8d9bd : 0xcfe4f7);
    sc.fog = new T.Fog(skyHor, P ? P.fog[0] : 300, P ? P.fog[1] : this.night ? 1100 : 1700);
    if (P) this.renderer.toneMappingExposure = P.exp;
    sc.background = new T.Color(skyHor);
    // gradient sky dome
    const sg = new T.SphereGeometry(2600, 32, 16), col = [], ct = new T.Color(skyTop), ch = new T.Color(skyHor), tmp = new T.Color();
    const pa = sg.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const y = pa.getY(i) / 2600;
      tmp.copy(ch).lerp(ct, clamp(Math.pow(Math.max(0, y), .55), 0, 1));
      col.push(tmp.r, tmp.g, tmp.b);
    }
    sg.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    const sky = new T.Mesh(sg, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false }));
    sc.add(sky); this.sky = sky;
    if (this.night && this.env.sky !== 'dusk') { // stars
      const sp = [];
      for (let i = 0; i < 1500; i++) {
        const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * .45;
        sp.push(Math.cos(th) * Math.sin(ph) * 2400, Math.cos(ph) * 2400, Math.sin(th) * Math.sin(ph) * 2400);
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(sp, 3));
      sky.add(new T.Points(g, new T.PointsMaterial({ color: 0xffffff, size: 2.2, fog: false, sizeAttenuation: false })));
    }
    const gType = this.env.ground || (this.desert ? 'desert' : 'grass');
    const sandy = gType === 'desert' || gType === 'dunes';
    const hemi = new T.HemisphereLight(P ? P.hemi[0] : this.night ? 0x6677aa : 0xe6f2ff, sandy ? 0xa8987c : gType === 'urban' ? 0x74767b : 0x74805f, (P ? P.hemi[1] : this.night ? .9 : 1.05) * (gType === 'urban' && !this.night && !this.wet ? 1.75 : 1));   // tall buildings shade the whole street: more light from the sky
    sc.add(hemi);
    const sun = this.sun = new T.DirectionalLight(P ? P.sun : this.night ? 0xe8efff : 0xfff0d8, P ? P.sunI : this.night ? 2.0 : 2.8);
    sun.castShadow = true;
    // shadows reach well down the road; phones get a smaller map, redrawn only now and then
    const big = matchMedia('(pointer: fine)').matches && this.renderer.capabilities.maxTextureSize >= 4096, half = this.shHalf = big && !this.night ? 125 : 85, res = big && !this.night ? this.q.res : Math.min(2048, this.q.res);
    this.shTexel = 2 * half / res;
    sun.shadow.mapSize.set(res, res);
    const sh = sun.shadow.camera; sh.left = sh.bottom = -half; sh.right = sh.top = half; sh.near = 1; sh.far = 620;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = .05;
    const D = this.sunDir = (this.night ? new T.Vector3(40, 90, 25) : new T.Vector3(58, 74, 36)).normalize();   // daytime sun low enough for the car's shadow to show beside it
    this.sunR = new T.Vector3(0, 1, 0).cross(D).normalize(); this.sunU = D.clone().cross(this.sunR);
    sc.add(sun, sun.target);
    // ground
    const ground = this.tex(512, 512, (c, w, h) => {
      if (gType === 'desert' && this.env.sky === 'dusk') this.noise(c, w, h, '#e9dfcf', 26000, ['#ddd2bf', '#f3ebdd', '#d3c7b2', '#f8f2e6']);   // pale coral sand: the low sun warms it
      else if (gType === 'desert') this.noise(c, w, h, '#c9a56c', 26000, ['#b8925a', '#d8b680', '#a8844e', '#e0c08c']);
      else if (gType === 'dunes') { this.noise(c, w, h, '#d9c69a', 22000, ['#cdb98a', '#e4d4ab', '#c2ad7c']); for (let i = 0; i < 900; i++) { c.fillStyle = Math.random() < .5 ? '#7d8a4a' : '#93a05a'; c.fillRect(Math.random() * w, Math.random() * h, 3, 3); } }
      else if (gType === 'dry') { this.noise(c, w, h, '#8d8f4e', 26000, ['#7f8344', '#a09a5c', '#6f7a3c', '#b0a46a']); }
      else if (gType === 'urban') {
        this.noise(c, w, h, '#8b8c90', 20000, ['#7f8084', '#96979b', '#85868a']);
        c.strokeStyle = 'rgba(60,60,64,.35)'; c.lineWidth = 2;
        for (let k = 0; k <= 8; k++) { c.beginPath(); c.moveTo(k * w / 8, 0); c.lineTo(k * w / 8, h); c.moveTo(0, k * h / 8); c.lineTo(w, k * h / 8); c.stroke(); }
      } else {
        this.noise(c, w, h, gType === 'park' ? '#467a2e' : '#3f6d2a', 26000, ['#36612a', '#4a7a32', '#335a24', '#56843a']);
      }
    }, gType === 'urban' ? 400 : 260, gType === 'urban' ? 400 : 260);
    // night shading of the ground (world.js matches it): sand stays pale under the floodlights
    this.groundTint = !this.night ? 0xffffff : this.env.sky === 'dusk' ? 0xcfdcf0 : gType === 'urban' ? 0x4a4e58 : sandy ? 0xb4aca2 : 0x6a6a70;
    const gMat = new T.MeshStandardMaterial({ map: ground, roughness: 1, color: this.groundTint });
    // broad patches of lighter and darker ground, so the texture never repeats visibly
    const patch = this.tex(128, 128, (c, w, h) => {   // soft blotches that wrap at the edges
      c.fillStyle = '#808080'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 130; i++) {
        const x = Math.random() * w, y = Math.random() * h, r = 6 + Math.random() * 20, v = Math.random() < .5 ? 0 : 255;
        for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); g.addColorStop(0, `rgba(${v},${v},${v},.34)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`); c.fillStyle = g; c.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r); }
      }
    });
    patch.colorSpace = T.NoColorSpace; patch.anisotropy = 1;
    gMat.onBeforeCompile = s => {
      s.uniforms.uPatch = { value: patch };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGW = (modelMatrix * vec4(position, 1.)).xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGW;\nuniform sampler2D uPatch;')
        .replace('#include <map_fragment>', `#include <map_fragment>
diffuseColor.rgb *= mix(vec3(.80, .84, .78), vec3(1.2, 1.15, 1.08), texture2D(uPatch, vGW / 610.).r * .6 + texture2D(uPatch, vGW.yx / 143.).r * .4);`);
    };
    const gm = new T.Mesh(new T.PlaneGeometry(8000, 8000), gMat);
    gm.rotation.x = -Math.PI / 2; gm.position.y = -0.06; gm.receiveShadow = true;
    this.groundMesh = gm;
    sc.add(gm);
  }

  /* ---------------- track geometry ---------------- */
  initTrack() {
    // S = metres per map unit (world.js anchors scenery to the map's control points)
    this.line = buildLine(this.T, this.track);
    const halfW = (WIDTH[this.track.id] || 15) / 2;
    Object.assign(this, this.line, { halfW, kerbW: 1.8, wallOff: halfW + 12 });
    const { N, px, pz, k } = this;
    // kerbs & gravel only where the track actually bends
    this.kerb = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      let on = 0;
      for (let j = -6; j <= 6; j++) if (Math.abs(k[(i + j + N) % N]) > 1 / 190) { on = 1; break; }
      this.kerb[i] = on;
    }
    // spatial hash for "is there other track nearby?" queries
    this.cell = 40; this.grid = new Map();
    for (let i = 0; i < N; i++) {
      const key = `${Math.floor(px[i] / 40)},${Math.floor(pz[i] / 40)}`;
      if (!this.grid.has(key)) this.grid.set(key, []);
      this.grid.get(key).push(i);
    }
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < N; i++) { minX = Math.min(minX, px[i]); maxX = Math.max(maxX, px[i]); minZ = Math.min(minZ, pz[i]); maxZ = Math.max(maxZ, pz[i]); }
    this.bbox = { minX, maxX, minZ, maxZ };
    this.initElevation();
    if (this.env.tunnel) this.pickTunnel();
  }
  /** Hills from the circuit's height profile (pe), plus a real bridge where the track
   *  crosses itself (Suzuka's figure-8, py). The road surface is ty = pe + py. */
  initElevation() {
    const { N, px, pz, halfW, k } = this, ds = this.ds;
    const py = this.py = new Float32Array(N), pe = this.pe = new Float32Array(N), prof = ELEV[this.track.id];
    this.hilly = !!prof;
    if (prof) {
      const sm = t => t * t * (3 - 2 * t);
      for (let i = 0; i < N; i++) {
        const f = i / N; let q = 0;
        while (q < prof.length - 2 && prof[q + 1][0] <= f) q++;
        const [f0, h0] = prof[q], [f1, h1] = prof[q + 1];
        pe[i] = lerp(h0, h1, sm(clamp((f - f0) / ((f1 - f0) || 1), 0, 1))) * SCALE;
      }
      // round off crests and dips: two moving averages over ±60 m
      const w = Math.round(60 / ds), tmp = Float32Array.from(pe);
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < N; i++) { let sum = 0; for (let d = -w; d <= w; d++) sum += tmp[(i + d + N) % N]; pe[i] = sum / (2 * w + 1); }
        tmp.set(pe);
      }
      let mn = Infinity; for (let i = 0; i < N; i++) mn = Math.min(mn, pe[i]);
      for (let i = 0; i < N; i++) pe[i] -= mn;                // lowest point at ground level
    }
    // street circuits: barriers right at the edge of the kerbs, no gravel traps
    this.wallOffA = new Float32Array(N).fill(this.env.fence ? halfW + this.kerbW + 3 : this.wallOff);
    {   // in tight corners the inside barrier comes in, so it doesn't fold over itself
      const W = Math.round(this.wallOff / ds);
      this.wallIn = [new Float32Array(N).fill(1e9), new Float32Array(N).fill(1e9)];   // [left (+n), right (-n)]
      for (let i = 0; i < N; i++) for (let d = -W; d <= W; d++) {
        const kk = this.k[(i + d + N) % N]; if (Math.abs(kk) < 1e-4) continue;
        const side = kk > 0 ? 0 : 1;            // k > 0 bends towards +n: the inside is the +n side
        this.wallIn[side][i] = Math.min(this.wallIn[side][i], Math.max(halfW + this.kerbW + 1.4, .8 / Math.abs(kk)));
      }
    }
    this.bridges = [];
    const cdist = (a, b) => { const d = Math.abs(a - b); return Math.min(d, N - d); };
    const gap = Math.round(120 / ds), crossR = halfW * 2 + 4;
    // closest pair per crossing
    const hits = [];
    for (let i = 0; i < N; i++) {
      let bj = -1, bd = crossR;
      const c = this.cell, cx = Math.floor(px[i] / c), cz = Math.floor(pz[i] / c);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const arr = this.grid.get(`${cx + a},${cz + b}`); if (!arr) continue;
        for (const j of arr) { if (cdist(i, j) < gap) continue; const d = Math.hypot(px[j] - px[i], pz[j] - pz[i]); if (d < bd) { bd = d; bj = j; } }
      }
      if (bj >= 0) hits.push([i, bj, bd]);
    }
    const pairs = [];
    hits.forEach(([i, j, d]) => {
      const p = pairs.find(q => (cdist(q.a, i) < gap && cdist(q.b, j) < gap) || (cdist(q.a, j) < gap && cdist(q.b, i) < gap));
      if (!p) pairs.push({ a: i, b: j, d });
      else if (d < p.d) { if (cdist(p.a, i) < gap) { p.a = i; p.b = j; } else { p.a = j; p.b = i; } p.d = d; }
    });
    // only real crossings get a bridge: sections that merely run close together stay on the ground
    const segX = (i, j) => {
      const i2 = (i + 1) % N, j2 = (j + 1) % N, d1x = px[i2] - px[i], d1z = pz[i2] - pz[i], d2x = px[j2] - px[j], d2z = pz[j2] - pz[j];
      const den = d1x * d2z - d1z * d2x; if (Math.abs(den) < 1e-9) return false;
      const ex = px[j] - px[i], ez = pz[j] - pz[i], t = (ex * d2z - ez * d2x) / den, u = (ex * d1z - ez * d1x) / den;
      return t >= 0 && t <= 1 && u >= 0 && u <= 1;
    };
    const crosses = ({ a, b }) => { for (let d = -12; d <= 12; d++) for (let e = -12; e <= 12; e++) if (segX((a + d + N) % N, (b + e + N) % N)) return true; return false; };
    const H = 8.5, ramp = Math.round(130 / ds);
    pairs.filter(crosses).forEach(({ a, b }) => {
      // lift the straighter branch: bridges carry the fast road
      const curv = c => { let s = 0; for (let d = -15; d <= 15; d++) s += Math.abs(k[(c + d + N) % N]); return s; };
      const up = curv(a) <= curv(b) ? a : b, low = up === a ? b : a;
      // plateau: as long as the lower road (plus run-off) is underneath
      let half = 0;
      while (half < N / 4) {
        const ok = [-1, 1].some(sg => { const i = (up + sg * half + N) % N; for (let d = -60; d <= 60; d++) { const j = (low + d + N) % N; if (Math.hypot(px[j] - px[i], pz[j] - pz[i]) < this.wallOff + 6) return true; } return false; });
        if (!ok) break; half++;
      }
      half += 3;
      for (let d = -(half + ramp); d <= half + ramp; d++) {
        const i = (up + d + N) % N, t = Math.abs(d) <= half ? 1 : .5 - .5 * Math.cos(Math.PI * (1 - (Math.abs(d) - half) / ramp));
        py[i] = Math.max(py[i], Math.max(0, pe[low] + H - pe[up]) * t);   // clear the lower road, whatever the hills do
      }
      this.bridges.push({ up, low, half, ramp });
    });
    // elevated road: narrow concrete-walled carriageway, no gravel
    for (let i = 0; i < N; i++) if (py[i] > .25) this.wallOffA[i] = halfW + this.kerbW + 1.4;
    this.ty = new Float32Array(N);
    for (let i = 0; i < N; i++) this.ty[i] = pe[i] + py[i];
    // where another part of the lap runs alongside, gravel, grass and barriers stop half-way: they never lie across its road
    const base = halfW + this.kerbW + 1.2;
    for (let i = 0; i < N; i++) for (const sg of [1, -1]) {
      const s = sg > 0 ? 0 : 1, max = Math.min(this.wallOffA[i], this.wallIn[s][i]);
      let near = Infinity;
      const gx = Math.floor(px[i] / this.cell), gz = Math.floor(pz[i] / this.cell);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of this.grid.get(`${gx + a},${gz + b}`) || []) {
        if (cdist(i, j) * ds < 70 || Math.abs(this.ty[i] - this.ty[j]) > 5) continue;
        const dx = px[j] - px[i], dz = pz[j] - pz[i], lat = (dx * this.nx[i] + dz * this.nz[i]) * sg, lon = Math.abs(dx * this.tx[i] + dz * this.tz[i]);
        if (lat > 0 && lon < 6 && lat < near) near = lat;
      }
      if (near / 2 < max) this.wallIn[s][i] = Math.max(base, near / 2 - .2);
    }
  }
  /** Monaco-style tunnel: the longest gentle bend on the sea side of the lap */
  pickTunnel() {
    const { N, k, pz, px } = this, len = Math.round(190 / this.ds), side = this.env.tunnel;
    let best = -Infinity, bi = -1;
    for (let i = Math.round(N * .2); i < N * .85; i += 2) {
      let ok = true, sea = 0;
      for (let d = 0; d < len; d++) { const j = (i + d) % N; if (Math.abs(k[j]) > 1 / 60 || this.py[j] > .1) { ok = false; break; } sea += side === 'S' ? pz[j] : side === 'N' ? -pz[j] : side === 'E' ? px[j] : -px[j]; }
      if (ok && sea / len > best) { best = sea / len; bi = i; }
    }
    if (bi < 0) return;
    this.tunnel = new Uint8Array(N);
    for (let d = 0; d < len; d++) { const j = (bi + d) % N; this.tunnel[j] = 1; this.wallOffA[j] = this.halfW + 2.2; }
    this.tunnelRange = [bi, len];
  }
  yAt(i, t = 0) { const N = this.N; return lerp(this.ty[i], this.ty[(i + 1) % N], t); }
  /** true if any centreline point (index further than `win` from i, or any point if win < 0) lies within r */
  nearTrack(x, z, r, i = 0, win = -1, y = null) {
    const c = this.cell, cx = Math.floor(x / c), cz = Math.floor(z / c), R = Math.ceil(r / c), N = this.N;
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
      const arr = this.grid.get(`${cx + a},${cz + b}`); if (!arr) continue;
      for (const j of arr) {
        if (win >= 0) { let d = Math.abs(j - i); d = Math.min(d, N - d); if (d <= win) continue; }
        if (y !== null && this.ty && Math.abs(this.ty[j] - y) > 3.5) continue;   // a bridge above/below doesn't count
        if (Math.hypot(this.px[j] - x, this.pz[j] - z) < r) return true;
      }
    }
    return false;
  }
  /** is a box (centre x, z; turned by ry; half-sizes hx, hz) more than m metres from every centreline point? */
  boxFree(x, z, ry, hx, hz, m) {
    const { N, px, pz } = this, c = Math.cos(ry), s = Math.sin(ry);
    for (let i = 0; i < N; i++) {
      const dx = px[i] - x, dz = pz[i] - z, a = Math.max(0, Math.abs(dx * c - dz * s) - hx), b = Math.max(0, Math.abs(dx * s + dz * c) - hz);
      if (a * a + b * b < m * m) return false;
    }
    return true;
  }
  heading(i) { return Math.atan2(this.tx[i], this.tz[i]); }

  flatRibbon(a, b, y, mask, colorFn, vLen = 30) {
    const T = this.T, { N, px, pz, nx, nz, ds } = this, py = this.ty, pos = [], uv = [], col = [], nor = [];
    const fa = typeof a === 'function' ? a : () => a, fb = typeof b === 'function' ? b : () => b;
    for (let i = 0; i < N; i++) {
      if (mask && !mask(i)) continue;
      const j = (i + 1) % N, v0 = i * ds / vLen, v1 = (i + 1) * ds / vLen;
      const ai = fa(i), bi = fb(i), aj = fa(j), bj = fb(j), yi = y + py[i], yj = y + py[j];
      const A = [px[i] + nx[i] * ai, yi, pz[i] + nz[i] * ai], B = [px[i] + nx[i] * bi, yi, pz[i] + nz[i] * bi];
      const C = [px[j] + nx[j] * aj, yj, pz[j] + nz[j] * aj], D = [px[j] + nx[j] * bj, yj, pz[j] + nz[j] * bj];
      pos.push(...A, ...B, ...C, ...B, ...D, ...C);
      uv.push(0, v0, 1, v0, 0, v1, 1, v0, 1, v1, 0, v1);
      if (colorFn) { const c = colorFn(i); for (let q = 0; q < 6; q++) col.push(c.r, c.g, c.b); }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    if (colorFn) g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }
  /** vertical ribbon at lateral offset `off` (number or fn(i)); from base (track height, or the ground if fromGround) up to h above the track */
  wallRibbon(off, h, mask, colorFn, fromGround = false) {
    const T = this.T, { N, px, pz, nx, nz, pe } = this, py = this.ty, pos = [], col = [], nor = [];
    const fo = typeof off === 'function' ? off : () => off, s = Math.sign(fo(0)) || 1;
    for (let i = 0; i < N; i++) {
      if (mask && !mask(i)) continue;
      const j = (i + 1) % N, oi = fo(i), oj = fo(j);
      const yi = fromGround === true ? pe[i] - .05 : fromGround ? py[i] - fromGround : py[i], yj = fromGround === true ? pe[j] - .05 : fromGround ? py[j] - fromGround : py[j];
      const A = [px[i] + nx[i] * oi, yi, pz[i] + nz[i] * oi], C = [px[j] + nx[j] * oj, yj, pz[j] + nz[j] * oj];
      const B = [A[0], py[i] + h, A[2]], D = [C[0], py[j] + h, C[2]];
      pos.push(...A, ...C, ...B, ...B, ...C, ...D);
      for (let q = 0; q < 6; q++) nor.push(-nx[i] * s, 0, -nz[i] * s);
      const c = colorFn(i); for (let q = 0; q < 6; q++) col.push(c.r, c.g, c.b);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    return g;
  }
  initTrackMeshes() {
    const T = this.T, sc = this.scene, { halfW, kerbW, ds, N } = this;
    const asphalt = this.tex(1024, 1024, (c, w, h) => {   // fine grain: the camera sits close to the road
      this.noise(c, w, h, '#47494f', 90000, ['#3c3e44', '#55575d', '#404248', '#5e6066', '#35373c'], 2);
      c.fillStyle = 'rgba(0,0,0,.16)'; c.fillRect(w * .3, 0, w * .12, h); c.fillRect(w * .58, 0, w * .12, h); // rubbered-in line
      c.fillStyle = '#efefef'; c.fillRect(0, 0, 24, h); c.fillRect(w - 24, 0, 24, h);                       // white edge lines
    });
    // night: brighter pools of light under each floodlight (they stand every 22 points)
    const pool = i => { const d = Math.min(i % 22, 22 - i % 22) * ds, b = .62 + .55 * Math.exp(-((d / 11) ** 2)); return new T.Color(b, b, b); };
    // wet: darker, shinier tarmac that picks up the sky
    this.roadMat = new T.MeshStandardMaterial({ map: asphalt, roughness: this.wet ? .3 : .88, metalness: this.wet ? .12 : 0, color: this.wet ? 0x8d939b : 0xffffff, vertexColors: this.night, side: T.DoubleSide });
    const road = new T.Mesh(this.flatRibbon(-halfW, halfW, 0.02, null, this.night ? pool : null, 15), this.roadMat);
    road.receiveShadow = true; sc.add(road);

    const red = new T.Color(0xd40d0d), white = new T.Color(0xf3f3f3);
    const kerbCol = i => (Math.floor(i * ds / 4) % 2 ? red : white);
    const kerbMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .6, side: T.DoubleSide });
    const km = i => this.kerb[i];
    [[halfW, halfW + kerbW], [-halfW - kerbW, -halfW]].forEach(([a, b]) => {
      const m = new T.Mesh(this.flatRibbon(a, b, 0.05, km, kerbCol), kerbMat); m.receiveShadow = true; sc.add(m);
    });
    const gravel = this.tex(256, 256, (c, w, h) => this.noise(c, w, h, '#cdb487', 14000, ['#b9a074', '#dcc59a', '#a88f63', '#e6d2ab'], 2));
    const gravMat = new T.MeshStandardMaterial({ map: gravel, roughness: 1, side: T.DoubleSide });
    const runoff = i => km(i) && this.wallOffA[i] > halfW + kerbW + 3;
    [[halfW + kerbW, i => this.wo(i, 1) - .5], [i => -this.wo(i, -1) + .5, -halfW - kerbW]].forEach(([a, b]) => {
      const m = new T.Mesh(this.flatRibbon(a, b, 0.01, runoff, null, 12), gravMat); m.receiveShadow = true; sc.add(m);
    });
    // mown grass between the road and the barriers (the only place with mowing stripes)
    if (!this.env.fence && /^(grass|park|dry)$/.test(this.env.ground || 'grass') && !this.desert) {
      const dry = this.env.ground === 'dry';
      const mown = this.tex(128, 256, (c, w, h) => {
        this.noise(c, w, h, dry ? '#7f8a45' : '#4c8433', 5000, dry ? ['#74803d', '#8c9650', '#6b7838'] : ['#447a2d', '#568f3a', '#3e7029'], 2);
        c.fillStyle = 'rgba(255,255,255,.09)'; c.fillRect(0, 0, w, h / 2);
      });
      const vm = new T.MeshStandardMaterial({ map: mown, roughness: 1, side: T.DoubleSide }), plainV = i => !runoff(i) && this.wallOffA[i] >= this.wallOff - .1;
      const e = i => halfW + (km(i) ? kerbW : 0);
      [[e, i => this.wo(i, 1) - .3], [i => -this.wo(i, -1) + .3, i => -e(i)]].forEach(([a, b]) => { const m = new T.Mesh(this.flatRibbon(a, b, .006, plainV, null, 26), vm); m.receiveShadow = true; sc.add(m); });
    }
    // elevated sections and tunnel: tarmac run-off up to the wall
    const narrow = i => this.wallOffA[i] < this.wallOff - .1;
    const apron = new T.MeshStandardMaterial({ color: 0x5b5d63, roughness: .95, side: T.DoubleSide });
    [[halfW + kerbW, i => this.wo(i, 1)], [i => -this.wo(i, -1), -halfW - kerbW]].forEach(([a, b]) => {
      const m = new T.Mesh(this.flatRibbon(a, b, 0.015, i => narrow(i) && !this.kerb[i] || narrow(i), null, 12), apron); m.receiveShadow = true; sc.add(m);
    });
    // barriers with advertising-board colours; dropped where they'd cut across another part of the track
    const pal = [0xf2f2f2, 0xd01010, 0x13162a, 0xffcc00, new T.Color(this.team.color).getHex()].map(c => new T.Color(c));
    const wallCol = i => pal[Math.floor(i * ds / 15) % pal.length];
    const wallMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .7, side: T.DoubleSide });
    this.wallGap = [new Uint8Array(N), new Uint8Array(N)];
    const concreteCol = new T.Color(0xc9cbd0), street = /Street/.test(this.track.type);
    [1, -1].forEach((sg, si) => {
      const off = i => sg * this.wo(i, sg);
      for (let i = 0; i < N; i++) {
        const x = this.px[i] + this.nx[i] * off(i), z = this.pz[i] + this.nz[i] * off(i);
        this.wallGap[si][i] = this.nearTrack(x, z, halfW + 5, i, 2, this.ty[i]) ? 1 : 0;
      }
      const m = new T.Mesh(this.wallRibbon(off, 1.15, i => !this.wallGap[si][i], i => (street || narrow(i)) && Math.floor(i * ds / 15) % 3 ? concreteCol : wallCol(i)), wallMat);
      m.castShadow = true; m.receiveShadow = true; sc.add(m);
      if (this.hilly) {
        const bank = new T.Color(street ? 0x8b8c90 : /dunes|desert/.test(this.env.ground || '') ? 0xc2ad7c : this.env.ground === 'dry' ? 0x83874a : 0x47702f);
        const b = new T.Mesh(this.wallRibbon(off, .02, i => !this.wallGap[si][i], () => bank, 4), new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: T.DoubleSide })); b.receiveShadow = true; sc.add(b);
      }
    });
    this.initBridges();
    // start / finish line
    const chq = this.tex(128, 32, (c, w, h) => {
      for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { c.fillStyle = (x + y) % 2 ? '#111' : '#fff'; c.fillRect(x * 8, y * 8, 8, 8); }
    });
    const line = new T.Mesh(new T.PlaneGeometry(halfW * 2, 2.2), new T.MeshStandardMaterial({ map: chq, roughness: .7 }));
    line.rotation.set(-Math.PI / 2, this.heading(0), 0, 'YXZ');
    line.position.set(this.px[0], this.ty[0] + 0.035, this.pz[0]);
    line.receiveShadow = true; sc.add(line);
    // grid boxes
    const gridMat = new T.MeshBasicMaterial({ color: 0xffffff });
    for (let s = 0; s < 6; s++) {
      const i = (N - 6 - s * 3) % N, side = s % 2 ? 2.8 : -2.8;
      const b = new T.Mesh(new T.PlaneGeometry(2.4, .25), gridMat);
      b.rotation.set(-Math.PI / 2, this.heading(i), 0, 'YXZ');
      b.position.set(this.px[i] + this.nx[i] * side, this.ty[i] + 0.035, this.pz[i] + this.nz[i] * side);
      sc.add(b);
    }
  }

  /** deck, side skirts and pillars for every elevated section */
  initBridges() {
    const T = this.T, sc = this.scene, { N, halfW, py } = this;
    if (!this.bridges.length) return;
    const up = i => py[i] > .25;
    const conc = new T.MeshStandardMaterial({ color: 0xb4b6bb, roughness: .85, side: T.DoubleSide });
    const under = new T.MeshStandardMaterial({ color: 0x7d7f85, roughness: .9, side: T.DoubleSide });
    // outer faces of the carriageway, from the ground up to the parapet
    [1, -1].forEach(sg => {
      // solid skirt on the ramps, open span where the lower road runs underneath
      const skirt = i => {
        if (!up(i)) return false;
        const o = sg * (this.wo(i, sg) + .35), x = this.px[i] + this.nx[i] * o, z = this.pz[i] + this.nz[i] * o;
        return !(py[i] > 4 && this.nearTrack(x, z, this.wallOff + 3, i, 40, this.pe[i]));
      };
      const m = new T.Mesh(this.wallRibbon(i => sg * (this.wo(i, sg) + .35), 1.15, skirt, () => new T.Color(0xb4b6bb), true), new T.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: T.DoubleSide }));
      m.castShadow = true; m.receiveShadow = true; sc.add(m);
    });
    // bridge girder: a deep concrete beam along the open span
    [1, -1].forEach(sg => {
      const beam = this.wallRibbon(i => sg * (this.wallOffA[i] + .36), 1.15, i => py[i] > 4, () => new T.Color(0x9fa2a8));
      const m = new T.Mesh(beam, new T.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: T.DoubleSide })); sc.add(m);
      const g2 = this.wallRibbon(i => sg * (this.wallOffA[i] + .36), -1.3, i => py[i] > 4, () => new T.Color(0x8e9197));
      const m2 = new T.Mesh(g2, new T.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: T.DoubleSide })); m2.castShadow = true; sc.add(m2);
    });
    // deck underside (only where it's high enough to drive beneath)
    const high = i => py[i] > 5;
    const deck = new T.Mesh(this.flatRibbon(i => -this.wallOffA[i] - .35, i => this.wallOffA[i] + .35, -1.3, high, null), under);
    deck.receiveShadow = true; sc.add(deck);
    // pillars beside the lower road
    const pg = new T.BoxGeometry(1.4, 1, 1.4);
    const spots = [];
    for (let i = 0; i < N; i += 4) {
      if (!high(i)) continue;
      for (const sg of [-1, 1]) {
        const off = sg * (halfW + 1), x = this.px[i] + this.nx[i] * off, z = this.pz[i] + this.nz[i] * off;
        if (!this.nearTrack(x, z, this.wallOff + 1.5, i, 40, this.pe[i])) spots.push([x, z, py[i] - 1.3, this.pe[i]]);
      }
    }
    spots.forEach(([x, z, h, g0]) => { const p = new T.Mesh(pg, conc); p.scale.y = h; p.position.set(x, g0 + h / 2, z); p.castShadow = true; p.receiveShadow = true; sc.add(p); });
  }

  /* ---------------- scenery ---------------- */
  initScenery() {
    const T = this.T, sc = this.scene, { N, halfW, kerbW } = this;
    const place = (obj, i, off) => {
      obj.position.set(this.px[i] + this.nx[i] * off, 0, this.pz[i] + this.nz[i] * off);
      obj.rotation.y = this.heading(i);
      sc.add(obj);
    };
    const clear = (i, off, r) => !this.nearTrack(this.px[i] + this.nx[i] * off, this.pz[i] + this.nz[i] * off, r, i, 25);

    /* start-light gantry over the grid */
    const gantry = new T.Group(), dark = new T.MeshStandardMaterial({ color: 0x1b1b20, metalness: .6, roughness: .4 });
    const span = halfW + 1.5;
    [-span, span].forEach(x => { const p = new T.Mesh(new T.BoxGeometry(.45, 7.4, .45), dark); p.position.set(x, 3.7, 0); p.castShadow = true; gantry.add(p); });
    const beam = new T.Mesh(new T.BoxGeometry(span * 2 + .5, .8, .6), dark); beam.position.y = 7.2; beam.castShadow = true; gantry.add(beam);
    const housing = new T.Mesh(new T.BoxGeometry(5.2, 1.7, .5), new T.MeshStandardMaterial({ color: 0x050505 })); housing.position.set(0, 6.1, -.1); gantry.add(housing);
    this.lightMats = [];
    for (let c = 0; c < 5; c++) {
      const m = new T.MeshStandardMaterial({ color: 0x220000, emissive: 0xff1a0d, emissiveIntensity: 0 });
      this.lightMats.push(m);
      [6.45, 5.8].forEach(y => { const s = new T.Mesh(new T.SphereGeometry(.24, 14, 10), m); s.position.set((c - 2) * .95, y, -.4); gantry.add(s); });
    }
    place(gantry, 2, 0);

    /* grandstands along the right of the start straight */
    const crowd = this.tex(512, 64, (c, w, h) => {
      c.fillStyle = '#1a1a22'; c.fillRect(0, 0, w, h);
      const cols = ['#e10600', '#ff8000', '#ffffff', '#ffd400', '#27f4d2', '#3671c6', '#229971', '#ff87bc', '#111'];
      for (let i = 0; i < 1400; i++) { c.fillStyle = cols[(Math.random() * cols.length) | 0]; c.beginPath(); c.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 2, 0, 7); c.fill(); }
    });
    const concrete = new T.MeshStandardMaterial({ color: 0x9a9aa2, roughness: .9 });
    const crowdMat = new T.MeshStandardMaterial({ map: crowd, roughness: 1 });
    const roofMat = new T.MeshStandardMaterial({ color: 0xeeeeee, roughness: .5, metalness: .1 });
    const ceilMat = new T.MeshStandardMaterial({ color: 0xd4d7dc, roughness: .9, emissive: 0xb9bec6, emissiveIntensity: this.night ? .3 : .42 });   // underside: lit by the seats below, not green from the grass
    const roofMats = [roofMat, roofMat, roofMat, ceilMat, roofMat, roofMat];
    const standAt = (i, side) => {
      const off = side * (halfW + 17), mid = side * (halfW + 23.7), bx = this.px[i] + this.nx[i] * mid, bz = this.pz[i] + this.nz[i] * mid;
      if (!this.boxFree(bx, bz, this.heading(i), 8.8, 16, halfW + 9)) return false;   // never over any part of the road
      this.built.push([bx, bz, 17]);
      const g = new T.Group(), dir = -side; // local -X points away from track on the right side
      for (let t = 0; t < 5; t++) {
        const tier = new T.Mesh(new T.BoxGeometry(3.4, 1.4 + t * 1.5, 30), concrete);
        tier.position.set(dir * t * 3.2, (1.4 + t * 1.5) / 2, 0); tier.castShadow = tier.receiveShadow = true; g.add(tier);
        const fans = new T.Mesh(new T.PlaneGeometry(30, 1.3), crowdMat);
        fans.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        fans.position.set(dir * t * 3.2 - dir * 1.71, 1.4 + t * 1.5 + .55, 0); g.add(fans);
      }
      const roof = new T.Mesh(new T.BoxGeometry(17, .3, 31), roofMats); roof.position.set(dir * 6.5, 12.5, 0); roof.castShadow = true; g.add(roof);
      [-14, 14].forEach(z => { const p = new T.Mesh(new T.BoxGeometry(.4, 12.5, .4), roofMat); p.position.set(dir * 13.5, 6.25, z); g.add(p); });
      place(g, i, off);
      return true;
    };
    this.built = [];                       // ground taken by stands and pits: world.js builds around it
    if (!this.env.ownStands) {
      let n = 0;
      for (const d of [14, 25, 36, 47, 58, -40, -51, -62, -73, -84, -95]) if (n < 8 && standAt((d + N) % N, 1)) n++;
    }

    /* pit building on the left */
    const garage = this.tex(1024, 128, (c, w, h) => {
      c.fillStyle = '#d9dbe0'; c.fillRect(0, 0, w, h);
      TEAMS.forEach((t, k) => {
        const x = 12 + k * 92;
        c.fillStyle = '#0d0d12'; c.fillRect(x, 46, 80, 82);
        c.fillStyle = t.color; c.fillRect(x, 34, 80, 10);
      });
      c.fillStyle = '#20232c'; c.fillRect(0, 0, w, 22);
    });
    const pitMats = [0, 0, 0, 0, 0, 0].map(() => new T.MeshStandardMaterial({ color: 0xd9dbe0, roughness: .7 }));
    pitMats[1] = new T.MeshStandardMaterial({ map: garage, roughness: .7 });
    // the pit building goes on the straightest piece of the start straight that has room for all of it
    const pitOff = -(halfW + 24);
    let pitI = -1, pitL = 0;
    for (const L of [110, 90, 70, 50]) {
      for (const d of [20, 10, 0, -10, -20, -30, -40, -50, -60, -70, 30]) {
        const i = (d + N) % N, o = -(halfW + 26.5);
        if (this.boxFree(this.px[i] + this.nx[i] * o, this.pz[i] + this.nz[i] * o, this.heading(i), 12.5, L / 2 + 1, halfW + 9)) { pitI = i; pitL = L; break; }
      }
      if (pitI >= 0) break;
    }
    if (pitI >= 0) {
      const pit = new T.Group();
      const b = new T.Mesh(new T.BoxGeometry(14, 8, pitL), pitMats); b.position.set(7, 4, 0); b.castShadow = b.receiveShadow = true;
      pit.add(b);
      const lane = new T.Mesh(new T.PlaneGeometry(10, pitL), new T.MeshStandardMaterial({ color: 0x5a5c62, roughness: .9 }));
      lane.rotation.x = -Math.PI / 2; lane.position.set(-5, .015, 0); lane.receiveShadow = true; pit.add(lane);
      place(pit, pitI, pitOff);
      const h = this.heading(pitI);
      for (let z = -pitL / 2; z <= pitL / 2; z += 12) this.built.push([this.px[pitI] + this.nx[pitI] * -(halfW + 27) + Math.sin(h) * z, this.pz[pitI] + this.nz[pitI] * -(halfW + 27) + Math.cos(h) * z, 13]);
    }

    /* 150 / 100 / 50 m braking boards before each real corner */
    const boardTex = n => this.tex(128, 160, (c, w, h) => {
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#111'; c.font = 'bold 86px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(n, w / 2, h / 2 + 4);
      c.strokeStyle = '#e10600'; c.lineWidth = 10; c.strokeRect(5, 5, w - 10, h - 10);
    });
    const boardMats = { 150: boardTex('150'), 100: boardTex('100'), 50: boardTex('50') };
    const plain = new T.MeshStandardMaterial({ color: 0xeeeeee, roughness: .6 });
    const boardG = new T.BoxGeometry(1.3, 1.7, .12), postG = new T.BoxGeometry(.09, 1.9, .09), postM = new T.MeshStandardMaterial({ color: 0x6b7078, metalness: .5, roughness: .5 });
    // ideal speed profile: corner speed limits, then braking (backward) and traction (forward) passes
    const vp = new Float32Array(N);
    for (let i = 0; i < N; i++) { const d = Math.abs(this.k[i]) - .0023; vp[i] = d > 0 ? Math.min(92, Math.sqrt(9.81 * 1.7 / d)) : 92; }
    for (let pass = 0; pass < 2; pass++) for (let i = N - 1; i >= 0; i--) vp[i] = Math.min(vp[i], Math.sqrt(vp[(i + 1) % N] ** 2 + 2 * 30 * this.ds));
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) vp[i] = Math.min(vp[i], Math.sqrt(vp[(i - 1 + N) % N] ** 2 + 2 * 9 * this.ds));
    this.speedProfile = vp;
    for (let i = 0; i < N; i++) {
      const prev = vp[(i - 1 + N) % N], next = vp[(i + 1) % N];
      if (!(vp[i] >= prev && next < vp[i] - .01)) continue;         // braking starts here
      let j = i; while (vp[(j + 1) % N] < vp[j % N] - .001 && j - i < N / 2) j++;
      const turnIn = j % N;
      if (vp[i] - vp[turnIn] < 12) continue;                         // only real braking zones (>~45 km/h drop)
      const off = -Math.sign(this.k[turnIn] || 1) * (halfW + kerbW + 3); // outside of the corner
      [150, 100, 50].forEach(d => {
        const back = Math.round(d / this.ds);
        if (back > j - i + Math.round(60 / this.ds)) return;         // don't place boards before a previous corner
        const bi = (turnIn - back + N) % N;
        if (!clear(bi, off, halfW + 2) || this.py[bi] > .25 || (this.tunnel && this.tunnel[bi])) return;
        const mats = [plain, plain, plain, plain, plain, new T.MeshStandardMaterial({ map: boardMats[d], roughness: .5 })];
        const b = new T.Mesh(boardG, mats); b.castShadow = true;
        const g = new T.Group(); b.position.y = 1.45; g.add(b);
        [-.5, .5].forEach(x => { const p = new T.Mesh(postG, postM); p.position.set(x, .7, .1); p.castShadow = true; g.add(p); });
        place(g, bi, off);
      });
    }

    /* trees (or sparse desert palms) — world.js replaces these with per-circuit scenery */
    const { minX, maxX, minZ, maxZ } = this.bbox;
    const m = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), s = new T.Vector3();
    if (!window.PW_WORLD) {
    const count = this.desert ? 140 : 420;
    const trunkG = new T.CylinderGeometry(.25, .4, 4, 6), leafG = this.desert ? new T.SphereGeometry(2.6, 7, 5) : new T.ConeGeometry(3.2, 9, 7);
    const trunks = new T.InstancedMesh(trunkG, new T.MeshStandardMaterial({ color: 0x5a3d22, roughness: 1 }), count);
    const leaves = new T.InstancedMesh(leafG, new T.MeshStandardMaterial({ color: this.desert ? 0x5f7a2c : 0x24481c, roughness: 1 }), count);
    let n = 0;
    for (let tries = 0; tries < 6000 && n < count; tries++) {
      const x = minX - 300 + Math.random() * (maxX - minX + 600), z = minZ - 300 + Math.random() * (maxZ - minZ + 600);
      if (this.nearTrack(x, z, halfW + 45)) continue;
      const k = .7 + Math.random() * .8;
      s.set(k, k, k);
      m.compose(v.set(x, 2 * k, z), q, s); trunks.setMatrixAt(n, m);
      m.compose(v.set(x, (this.desert ? 5 : 7.5) * k, z), q, s); leaves.setMatrixAt(n, m);
      n++;
    }
    trunks.count = leaves.count = n;
    leaves.castShadow = true;
    sc.add(trunks, leaves);
    }

    /* floodlights for night races */
    if (this.night) {
      const pts = this.floods = [];
      for (let i = 0; i < N; i += 22) {
        const off = (i / 22) % 2 ? this.wallOff + 2 : -this.wallOff - 2;
        const x = this.px[i] + this.nx[i] * off, z = this.pz[i] + this.nz[i] * off;
        if (!this.nearTrack(x, z, halfW + 3, i, 30)) pts.push([x, z, i]);
      }
      if (!this.env.floods) {   // Bahrain and Lusail have their own tall pylons (world.js)
      const poles = new T.InstancedMesh(new T.CylinderGeometry(.2, .3, 16, 6), new T.MeshStandardMaterial({ color: 0x44464e }), pts.length);
      const heads = new T.InstancedMesh(new T.BoxGeometry(2.6, .7, 1.2), new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6dd, emissiveIntensity: 2.5 }), pts.length);
      pts.forEach(([x, z], i) => {
        m.compose(v.set(x, 8, z), q, s.set(1, 1, 1)); poles.setMatrixAt(i, m);
        m.compose(v.set(x, 16.2, z), q, s); heads.setMatrixAt(i, m);
      });
      sc.add(poles, heads);
      }
    }
    /* city skyline around street and night circuits (fallback without world.js) */
    if (!window.PW_WORLD && (this.night || /Street/.test(this.track.type))) {
      const win = this.tex(64, 128, (c, w, h) => {
        c.fillStyle = this.night ? '#090b14' : '#7d8796'; c.fillRect(0, 0, w, h);
        for (let y = 4; y < h; y += 8) for (let x = 4; x < w; x += 8) {
          if (Math.random() < (this.night ? .45 : .6)) { c.fillStyle = this.night ? (Math.random() < .8 ? '#ffd98a' : '#8fd8ff') : '#a9c6e0'; c.fillRect(x, y, 4, 5); }
        }
      });
      const bm = new T.MeshStandardMaterial({ map: win, emissive: this.night ? 0xffffff : 0x000000, emissiveMap: this.night ? win : null, emissiveIntensity: this.night ? .9 : 0, roughness: .6 });
      const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2, R = Math.max(maxX - minX, maxZ - minZ) / 2 + 380;
      const bld = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), bm, 90);
      for (let i = 0; i < 90; i++) {
        const a = i / 90 * Math.PI * 2 + Math.random() * .05, r = R + Math.random() * 260;
        const h = 40 + Math.random() * (this.night ? 180 : 120), w = 25 + Math.random() * 35;
        q.setFromAxisAngle(v.set(0, 1, 0), Math.random() * Math.PI);
        m.compose(v.set(cx + Math.cos(a) * r, h / 2, cz + Math.sin(a) * r), q, s.set(w, h, w));
        bld.setMatrixAt(i, m);
      }
      q.identity();
      sc.add(bld);
    }
  }

  /** barrier offset on one side (sg = 1: +n, -1: -n) */
  wo(i, sg) { return Math.min(this.wallOffA[i], this.wallIn[sg > 0 ? 0 : 1][i]); }

  /* ---------------- reference lap, corners and driving aids ---------------- */
  initAids() {
    const T = this.T, { N, ds, halfW, px, pz, nx, nz } = this;
    const vp = this.refVp = refProfile(this.line, modeMu(this.mode) * (this.wet ? WET_REF : 1));
    // reference time to reach each point (the coach uses it before there is a ghost)
    const rt = this.refT = new Float32Array(N + 1);
    for (let i = 0; i < N; i++) rt[i + 1] = rt[i] + 2 * ds / (vp[i] + vp[(i + 1) % N]);
    // corners: every real braking zone, numbered from the line
    const cs = [];
    for (let i = 0; i < N; i++) {
      const prev = vp[(i - 1 + N) % N], next = vp[(i + 1) % N];
      if (!(vp[i] >= prev && next < vp[i] - .01)) continue;
      let j = i; while (vp[(j + 1) % N] < vp[j % N] - .001 && j - i < N / 2) j++;
      if (vp[i] - vp[j % N] < 8) continue;
      cs.push({ brake: i, apex: j % N, vIn: vp[i], vMin: vp[j % N] });
    }
    cs.sort((a, b) => a.apex - b.apex).forEach((c, n) => c.n = n + 1);
    this.corners = cs;
    if (this.aids === 'off') return;
    // racing line: an elastic band pulled tight inside the track edges, coarse to fine
    const lim = halfW - 1.3, off = this.lineOff = new Float32Array(N);
    for (const st of [24, 12, 6, 3, 1]) for (let it = 0; it < 140; it++) for (let i = 0; i < N; i++) {
      const a = (i - st + N) % N, b = (i + st) % N;
      const mx = (px[a] + nx[a] * off[a] + px[b] + nx[b] * off[b]) / 2, mz = (pz[a] + nz[a] * off[a] + pz[b] + nz[b] * off[b]) / 2;
      off[i] = clamp((mx - px[i]) * nx[i] + (mz - pz[i]) * nz[i], -lim, lim);
    }
    // colour: red where you brake, yellow through the slow part of a corner, green on the throttle
    const red = new T.Color(0xff2a2a), yel = new T.Color(0xffd21f), grn = new T.Color(0x2bdc5a);
    const col = i => {
      const ahead = vp[(i + 3) % N];
      if (ahead < vp[i] - .25) return red;
      return cs.some(c => { const d = (i - c.apex + N) % N; return d * ds < 45; }) ? yel : grn;
    };
    const mat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .72, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    const lineMesh = new T.Mesh(this.flatRibbon(i => off[i] - .4, i => off[i] + .4, .05, null, col, 30), mat);
    lineMesh.renderOrder = 2; this.scene.add(lineMesh);
    if (this.aids !== 'full') return;
    // brake markers: a red bar across the road where the reference lap starts braking
    const at = new Set(); cs.forEach(c => { at.add(c.brake); at.add((c.brake + 1) % N); });
    const bar = new T.Mesh(this.flatRibbon(-halfW, halfW, .055, i => at.has(i), () => red, 30),
      new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .55, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 }));
    bar.renderOrder = 3; this.scene.add(bar);
  }

  /* ---------------- hills: ground and scenery follow the road ---------------- */
  initTerrain(trackObjs) {
    const T = this.T, { N, px, pz, pe, bbox } = this, STEP = 8, PAD = 340, FADE = 290, NEAR = this.wallOff + 2;
    const x0 = bbox.minX - PAD, z0 = bbox.minZ - PAD;
    const W = Math.ceil((bbox.maxX - bbox.minX + 2 * PAD) / STEP) + 1, H = Math.ceil((bbox.maxZ - bbox.minZ + 2 * PAD) / STEP) + 1;
    const D = new Float32Array(W * H).fill(1e9), Hn = new Float32Array(W * H), Lo = new Float32Array(W * H).fill(1e9), R = Math.ceil((FADE + 40) / STEP);
    // nearest road height and distance for every ground cell
    for (let i = 0; i < N; i += 2) {
      const gx = Math.round((px[i] - x0) / STEP), gz = Math.round((pz[i] - z0) / STEP);
      for (let b = Math.max(0, gz - R); b <= Math.min(H - 1, gz + R); b++) for (let a = Math.max(0, gx - R); a <= Math.min(W - 1, gx + R); a++) {
        const o = b * W + a, d = Math.hypot(x0 + a * STEP - px[i], z0 + b * STEP - pz[i]);
        if (d < D[o]) { D[o] = d; Hn[o] = pe[i]; }
        if (d < 22 && pe[i] < Lo[o]) Lo[o] = pe[i];      // the lowest road nearby (hairpins on a slope)
      }
    }
    const sm = t => t * t * (3 - 2 * t);
    let F = new Float32Array(W * H);
    for (let o = 0; o < W * H; o++) F[o] = Hn[o] * (D[o] <= 30 ? 1 : D[o] >= 30 + FADE ? 0 : 1 - sm((D[o] - 30) / FADE));
    // soften the seams where two parts of the lap at different heights meet
    for (let pass = 0; pass < 4; pass++) {
      const G = new Float32Array(W * H);
      for (let b = 0; b < H; b++) for (let a = 0; a < W; a++) {
        let s = 0, n = 0;
        for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const aa = a + x, bb = b + y; if (aa >= 0 && bb >= 0 && aa < W && bb < H) { s += F[bb * W + aa]; n++; } }
        G[b * W + a] = s / n;
      }
      F = G;
    }
    // under the road, run-off and barriers: never above the road itself
    for (let o = 0; o < W * H; o++) {
      if (D[o] > NEAR + 10) continue;
      const low = Math.min(F[o], Hn[o] - .3, Lo[o] - .3), w = clamp((D[o] - NEAR) / 10, 0, 1);
      F[o] = lerp(low, F[o], w);
    }
    const hAt = this.groundAt = (x, z) => {
      const fx = (x - x0) / STEP, fz = (z - z0) / STEP;
      if (fx < 0 || fz < 0 || fx >= W - 1 || fz >= H - 1) return 0;
      const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, o = iz * W + ix;
      return lerp(lerp(F[o], F[o + 1], tx), lerp(F[o + W], F[o + W + 1], tx), tz);
    };
    // the ground itself: a height-mapped sheet with the same texture as the flat ground beyond it
    const pos = new Float32Array(W * H * 3), uv = new Float32Array(W * H * 2), idx = [];
    for (let b = 0; b < H; b++) for (let a = 0; a < W; a++) {
      const o = b * W + a, x = x0 + a * STEP, z = z0 + b * STEP;
      pos[o * 3] = x; pos[o * 3 + 1] = F[o] - .06; pos[o * 3 + 2] = z;
      uv[o * 2] = x / 8000 + .5; uv[o * 2 + 1] = -z / 8000 + .5;
      if (a < W - 1 && b < H - 1) idx.push(o, o + W, o + 1, o + 1, o + W, o + W + 1);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(idx);
    g.computeVertexNormals();
    const terrain = new T.Mesh(g, this.groundMesh.material); terrain.receiveShadow = true;
    this.groundMesh.position.y = -.45;
    this.scene.add(terrain);
    // set everything else (scenery from both files) onto the new ground
    const skip = new Set([...trackObjs, this.carGroup, this.ghostCar, terrain]);
    const uses = new Map();
    this.scene.traverse(o => { if (o.geometry) uses.set(o.geometry, (uses.get(o.geometry) || 0) + 1); });
    const v = new T.Vector3(), m = new T.Matrix4(), inv = new T.Matrix4(), box = new T.Box3(), size = new T.Vector3();
    const drape = o => {
      if (o.isLight || o.isCamera) return;
      o.updateMatrixWorld(true);
      if (o.isInstancedMesh) {
        const sy = o.matrixWorld.elements[5] || 1;
        for (let k = 0; k < o.count; k++) {
          o.getMatrixAt(k, m); v.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld);
          m.elements[13] += hAt(v.x, v.z) / sy; o.setMatrixAt(k, m);
        }
        o.instanceMatrix.needsUpdate = true;
        if (o.computeBoundingSphere) o.computeBoundingSphere();
        return;
      }
      if (o.isMesh || o.isPoints || o.isLine) {
        let geo = o.geometry; if (!geo.boundingSphere) geo.computeBoundingSphere();
        const r = geo.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis();
        if (r < 40) { v.copy(geo.boundingSphere.center).applyMatrix4(o.matrixWorld); o.position.y += hAt(v.x, v.z); return; }
        if ((uses.get(geo) || 0) > 1) { geo = o.geometry = geo.clone(); }
        inv.copy(o.matrixWorld).invert();
        const p = geo.attributes.position;
        for (let k = 0; k < p.count; k++) {
          v.fromBufferAttribute(p, k).applyMatrix4(o.matrixWorld); v.y += hAt(v.x, v.z); v.applyMatrix4(inv);
          p.setXYZ(k, v.x, v.y, v.z);
        }
        p.needsUpdate = true; geo.computeBoundingSphere(); geo.computeBoundingBox();
        return;
      }
      if (o.children.length) {
        box.setFromObject(o).getSize(size);
        if (Math.max(size.x, size.z) < 80) { box.getCenter(v); o.position.y += hAt(v.x, v.z); return; }
        o.children.slice().forEach(drape);
      }
    };
    this.scene.children.slice().forEach(o => { if (!skip.has(o)) drape(o); });
  }

  /* ---------------- rain ---------------- */
  initWeather() {
    if (!this.wet) return;
    const T = this.T, n = 1400, B = 40, pos = new Float32Array(n * 2 * 6);
    // two stacked copies of the same streaks, so moving them down by one copy's height loops seamlessly
    for (let k = 0; k < n; k++) {
      const x = (Math.random() - .5) * 80, y = Math.random() * B, z = (Math.random() - .5) * 80;
      for (let c = 0; c < 2; c++) pos.set([x, y + c * B, z, x + .05, y + c * B - 1.1, z], (k * 2 + c) * 6);
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
    this.rain = new T.LineSegments(g, new T.LineBasicMaterial({ color: this.night ? 0x9aa6bb : 0xc4ccd6, transparent: true, opacity: .42, depthWrite: false }));
    this.rain.frustumCulled = false; this.rainB = B; this.rainT = 0;
    this.scene.add(this.rain);
    // spray thrown up by the tyres
    const sn = 160, sp = new Float32Array(sn * 3).fill(-1000);
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(sp, 3));
    sg.setAttribute('color', new T.BufferAttribute(new Float32Array(sn * 4).fill(1), 4));   // the fourth value is how solid each puff is
    const dot = this.tex(64, 64, (c, w, h) => { const gr = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
    this.spray = new T.Points(sg, new T.PointsMaterial({ map: dot, size: 1.5, color: this.night ? 0x8e97a6 : 0xc3cad3, vertexColors: true, transparent: true, opacity: .2, depthWrite: false }));
    this.spray.frustumCulled = false;
    this.sprayP = Array.from({ length: sn }, () => ({ life: 0, x: 0, y: -1000, z: 0, vx: 0, vy: 0, vz: 0 }));
    this.sprayK = this.sprayN = 0;
    this.scene.add(this.spray);
  }
  tickWeather(dt) {
    if (!this.rain) return;
    const cam = this.camera, c = this.car;
    this.rainT = (this.rainT + dt * 26) % this.rainB;
    this.rain.position.set(cam.position.x, cam.position.y - this.rainB * 1.25 - this.rainT + this.rainB, cam.position.z);
    // emit spray behind the rear wheels
    const P = this.sprayP, mh = c.h - (c.beta || 0), sx = Math.sin(mh), sz = Math.cos(mh), y0 = (this.carY || 0) + .3;
    // the same amount at any frame rate, more with speed
    this.sprayN += !this.paused && this.state !== 'grid' && c.v > 10 ? Math.min(140, c.v * 2.2) * dt : 0;
    const emit = Math.floor(this.sprayN); this.sprayN -= emit;
    for (let e = 0; e < emit; e++) {
      const p = P[this.sprayK = (this.sprayK + 1) % P.length], side = this.sprayK % 2 ? 1 : -1;
      p.life = .7 + Math.random() * .4;
      p.x = c.x - sx * 2.2 + sz * side * .75; p.z = c.z - sz * 2.2 - sx * side * .75; p.y = y0;
      p.vx = sx * c.v * .2 + (Math.random() - .5) * 3; p.vz = sz * c.v * .2 + (Math.random() - .5) * 3; p.vy = 1 + Math.random() * 2.4;
    }
    const arr = this.spray.geometry.attributes.position.array, tint = this.spray.geometry.attributes.color.array, eye = cam.position;
    P.forEach((p, k) => {
      if (p.life > 0) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx *= .96; p.vz *= .96; p.vy -= 3 * dt; }
      arr[k * 3] = p.x; arr[k * 3 + 1] = p.life > 0 ? p.y : -1000; arr[k * 3 + 2] = p.z;
      // thin out with age, and vanish before reaching the camera so the road stays visible
      tint[k * 4 + 3] = clamp(p.life / .7, 0, 1) * clamp((Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) - 2.5) / 4, 0, 1);
    });
    this.spray.geometry.attributes.position.needsUpdate = this.spray.geometry.attributes.color.needsUpdate = true;
  }

  /* ---------------- night: the nearest floodlights really light the road ---------------- */
  initNightLights() {
    if (!this.night) return;
    if (!this.floods || !this.floods.length) {   // the atlas scenery has its own light towers: light the road at the same spacing as the light pools
      this.floods = [];
      for (let i = 0; i < this.N; i += 22) { const s = (i / 22) % 2 ? 1 : -1, o = s * (this.halfW + 4); this.floods.push([this.px[i] + this.nx[i] * o, this.pz[i] + this.nz[i] * o, i]); }
    }
    this.nightLights = [0, 1, 2, 3].slice(0, this.q.lights).map(() => { const l = new this.T.PointLight(0xfff1dc, 480, 95, 1.5); this.scene.add(l); return l; });
  }
  tickNightLights() {
    if (!this.nightLights) return;
    const N = this.N, i = this.idx || 0;
    const near = this.floods.map(f => [((f[2] - i + N) % N), f]).map(([d, f]) => [d > N / 2 ? (N - d) * 1.6 : d, f]).sort((a, b) => a[0] - b[0]);
    this.nightLights.forEach((l, k) => { const f = near[k] && near[k][1]; if (f) l.position.set(f[0], this.pe[f[2]] + 18, f[1]); });
  }

  /* ---------------- trackside TV cameras for replays ---------------- */
  initReplayCams() {
    const { N, ds } = this, step = Math.max(20, Math.round(220 / ds));
    this.tvCams = [];
    for (let i = 0, n = 0; i < N; i += step, n++) {
      const sg = n % 2 ? 1 : -1, off = sg * (this.wallOffA[i] + 2.5), x = this.px[i] + this.nx[i] * off, z = this.pz[i] + this.nz[i] * off;
      if (this.nearTrack(x, z, this.halfW + 4, i, 20)) continue;
      this.tvCams.push({ i, x, z, y: this.pe[i] + 6 + (n % 3) * 3 });
    }
  }

  /* ---------------- the car ---------------- */
  initCar() {
    if (this.carModel) { try { this.initModelCar(); return; } catch (e) { console.warn('Model car failed, using the simple car:', e); } }
    this.flapRel = false;
    const T = this.T, team = this.team;
    const paint = new T.MeshStandardMaterial({ color: new T.Color(team.color), metalness: .45, roughness: .3 });
    const paint2 = new T.MeshStandardMaterial({ color: new T.Color(team.color2), metalness: .3, roughness: .35 });
    this.paintMats = [paint, paint2];
    const carbon = new T.MeshStandardMaterial({ color: 0x111115, metalness: .35, roughness: .5 });
    const rubber = new T.MeshStandardMaterial({ color: 0x161616, roughness: .95 });
    const rimM = new T.MeshStandardMaterial({ color: 0x2b2b30, metalness: .85, roughness: .3 });
    const stripe = new T.MeshStandardMaterial({ color: 0xff2d2d, roughness: .5 });
    this.rearLight = new T.MeshStandardMaterial({ color: 0x330000, emissive: 0xff0000, emissiveIntensity: 0 });
    const g = new T.Group();
    const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m; };
    const ext = (pts, width, mat, x = 0, bevel = .04) => {
      const s = new T.Shape(); pts.forEach(([a, b], i) => i ? s.lineTo(a, b) : s.moveTo(a, b));
      const geo = new T.ExtrudeGeometry(s, { depth: width, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 4 });
      geo.translate(0, 0, -width / 2); geo.rotateY(-Math.PI / 2);
      const m = new T.Mesh(geo, mat); m.position.x = x; g.add(m); return m;
    };
    // nose, tub/engine cover, sidepods
    ext([[2.7, .15], [2.72, .24], [1.9, .36], [1.0, .48], [1.0, .2], [1.9, .15]], .3, paint);
    ext([[1.15, .14], [1.15, .5], [.55, .6], [.2, .62], [-.05, .58], [-.25, .86], [-.7, .96], [-1.2, .78], [-2.3, .44], [-2.55, .3], [-2.55, .12]], .58, paint);
    [-1, 1].forEach(sd => {
      ext([[.55, .14], [.55, .48], [.3, .55], [-.6, .5], [-1.6, .3], [-1.95, .16]], .4, paint, sd * .48);
      add(new T.BoxGeometry(.36, .26, .05), carbon, sd * .5, .36, .6);
      add(new T.BoxGeometry(.12, .06, .03), paint2, sd * .43, .66, .5);                    // mirrors
      add(new T.BoxGeometry(.5, .025, .05), carbon, sd * .58, .34, 1.78);                  // suspension
      add(new T.BoxGeometry(.5, .025, .05), carbon, sd * .58, .24, 1.66);
      add(new T.BoxGeometry(.5, .025, .05), carbon, sd * .56, .34, -1.62);
    });
    add(new T.BoxGeometry(1.5, .04, 3.6), carbon, 0, .09, -.45);                            // floor
    add(new T.BoxGeometry(1.0, .22, .32), carbon, 0, .2, -2.45, .25);                       // diffuser
    add(new T.BoxGeometry(.18, .16, .06), carbon, 0, .86, -.2);                             // airbox
    add(new T.BoxGeometry(.14, .05, .07), paint2, 0, 1.0, -.48);                            // T-cam
    // front wing
    add(new T.BoxGeometry(1.95, .035, .42), carbon, 0, .12, 2.5);
    this.fFlap = add(new T.BoxGeometry(1.8, .03, .22), paint2, 0, .21, 2.4, -.28);
    [-1, 1].forEach(sd => add(new T.BoxGeometry(.03, .24, .55), carbon, sd * .98, .2, 2.47));
    // rear wing
    add(new T.BoxGeometry(1.0, .05, .32), paint, 0, .93, -2.5);
    this.rFlap = add(new T.BoxGeometry(1.0, .04, .2), paint2, 0, 1.06, -2.62, .32);
    [-1, 1].forEach(sd => add(new T.BoxGeometry(.03, .62, .62), carbon, sd * .5, .8, -2.52));
    add(new T.BoxGeometry(.9, .03, .2), carbon, 0, .46, -2.55);
    add(new T.BoxGeometry(.05, .45, .08), carbon, 0, .66, -2.42);
    add(new T.BoxGeometry(.1, .05, .03), this.rearLight, 0, .38, -2.6);
    // halo + driver
    const halo = add(new T.TorusGeometry(.3, .028, 8, 20, Math.PI), carbon, 0, .78, .06, Math.PI / 2);
    add(new T.BoxGeometry(.04, .17, .04), carbon, 0, .69, .37);
    const helmet = add(new T.SphereGeometry(.14, 18, 14), new T.MeshStandardMaterial({ color: new T.Color(team.color2), metalness: .4, roughness: .25 }), 0, .74, -.08);
    const visor = add(new T.BoxGeometry(.2, .05, .1), new T.MeshStandardMaterial({ color: 0x050505, metalness: .9, roughness: .1 }), 0, .76, .0);
    this.helmetParts = [helmet, visor];
    this.cockpit = { y: .8, z: .02 };
    // wheels
    const tyreG = new T.CylinderGeometry(.36, .36, .38, 28); tyreG.rotateZ(Math.PI / 2);
    const rimG = new T.CylinderGeometry(.23, .23, .4, 20); rimG.rotateZ(Math.PI / 2);
    const ringG = new T.TorusGeometry(.3, .014, 6, 30); ringG.rotateY(Math.PI / 2);
    const spokeG = new T.BoxGeometry(.405, .42, .05), spokeG2 = new T.BoxGeometry(.405, .05, .42);
    const spokeM = new T.MeshStandardMaterial({ color: 0x6a6a72, metalness: .8, roughness: .35 });
    const wheel = (x, z, front) => {
      const pivot = new T.Group(), spin = new T.Group();
      pivot.position.set(x, .36, z); pivot.add(spin); g.add(pivot);
      spin.add(new T.Mesh(tyreG, rubber), new T.Mesh(rimG, rimM), new T.Mesh(spokeG, spokeM), new T.Mesh(spokeG2, spokeM));
      [-.195, .195].forEach(ox => { const r = new T.Mesh(ringG, stripe); r.position.x = ox; spin.add(r); });
      return { pivot, spin, front };
    };
    this.wheels = [wheel(-.82, 1.75, true), wheel(.82, 1.75, true), wheel(-.8, -1.65, false), wheel(.8, -1.65, false)];
    // front wing on its own pivot so damage can bend it
    const fw = new T.Group(); fw.position.set(0, .2, 2.3); g.add(fw);
    g.children.filter(o => o.isMesh && o.position.z > 2.2).forEach(o => fw.attach(o));
    this.fWing = fw;
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.carGroup = g;
    this.scene.add(g);
  }

  /** the realistic Sketchfab model, painted in the selected team's colours */
  initModelCar() {
    const T = this.T, team = this.team, { parts } = this.carModel;
    // phones: plain paint without the second clear-coat layer
    const plain = !this.q.coat, Paint = plain ? T.MeshStandardMaterial : T.MeshPhysicalMaterial, coat = (a, b) => plain ? {} : { clearcoat: a, clearcoatRoughness: b };
    const paint = new Paint({ color: new T.Color(team.color), metalness: .35, roughness: .32, ...coat(.8, .15) });
    const paint2 = new Paint({ color: new T.Color(team.color2), metalness: .32, roughness: .35, ...coat(.6, .2) });
    this.paintMats = [paint, paint2];
    const carbon = new T.MeshStandardMaterial({ color: 0x17171c, metalness: .45, roughness: .42 });
    this.rearLight = new T.MeshStandardMaterial({ color: 0x330000, emissive: 0xff1a1a, emissiveIntensity: 0 });
    const isBlack = m => m.color && m.color.r + m.color.g + m.color.b < .1;
    const matFor = p => {
      if (p.node === 'Cube020_33' && !isBlack(p.mat)) return this.rearLight;        // rain light
      if (BODY_NODES.includes(p.node)) return isBlack(p.mat) ? paint : paint2;
      if (WING_NODES.includes(p.node) || p.node === 'flap') return isBlack(p.mat) ? (p.node === 'Cube006_10' ? paint : paint2) : paint2;
      if (p.node === 'Cube007_11' && !isBlack(p.mat)) return paint2;
      if (WHEEL_NODES.includes(p.node)) return p.mat;                             // tyres, rims, compound stripe
      return isBlack(p.mat) ? carbon : p.mat;
    };
    const g = new T.Group();
    const mesh = (geo, mat) => { const o = new T.Mesh(geo, mat); o.castShadow = true; o.receiveShadow = true; return o; };
    const centreOf = list => { const b = new T.Box3(); list.forEach(p => b.union(p.geo.boundingBox)); return b.getCenter(new T.Vector3()); };
    const pivotAround = (list, c) => {        // pivot group at c holding meshes offset by -c (geometry is shared, so offset the mesh)
      const pivot = new T.Group(), inner = new T.Group();
      pivot.position.copy(c); pivot.add(inner);
      list.forEach(p => { const o = mesh(p.geo, matFor(p)); o.position.copy(c).negate(); inner.add(o); });
      g.add(pivot); return { pivot, inner };
    };
    // wheels: steer pivot -> spin group
    this.wheels = WHEEL_NODES.map(name => {
      const list = parts.filter(p => p.node === name);
      const c = centreOf(list), { pivot, inner } = pivotAround(list, c);
      inner.traverse(o => { if (o.isMesh) o.castShadow = false; }); // 100k-triangle tyres: a plain cylinder casts their shadow instead
      const bb = new T.Box3(); list.forEach(p => bb.union(p.geo.boundingBox));
      const d = bb.max.y - bb.min.y, cyl = new T.CylinderGeometry(d / 2, d / 2, bb.max.x - bb.min.x, 20); cyl.rotateZ(Math.PI / 2);
      const cast = new T.Mesh(cyl, new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); cast.castShadow = true;
      if (!this.q.sparse) pivot.add(cast);
      return { pivot, spin: inner, front: c.z > 0 };
    });
    // steering wheel turns with your inputs
    const sw = parts.filter(p => p.node === 'steering_21' || p.node === 'Cylinder003_22' || p.node === 'Cylinder004_23');
    this.steerWheel = sw.length ? pivotAround(sw, centreOf(sw)).inner : null;
    // rear-wing flap: hinge on its leading edge
    const flap = parts.filter(p => p.node === 'flap');
    if (flap.length) {
      const bb = flap[0].geo.boundingBox, hinge = new T.Vector3(0, (bb.min.y + bb.max.y) / 2, bb.max.z);
      this.rFlap = pivotAround(flap, hinge).pivot;
    } else this.rFlap = new T.Object3D();
    this.fFlap = new T.Object3D();
    this.flapRel = true;
    // front wing on its own pivot (behind its middle, under the nose) so damage can bend it
    const fwParts = parts.filter(p => p.node === 'Cube006_10');
    if (fwParts.length) {
      const b = new T.Box3(); fwParts.forEach(p => b.union(p.geo.boundingBox));
      this.fWing = pivotAround(fwParts, new T.Vector3(0, b.max.y, (b.min.z + b.max.z) / 2)).pivot;
    } else this.fWing = null;
    // everything else is static bodywork
    const skip = new Set([...WHEEL_NODES, 'steering_21', 'Cylinder003_22', 'Cylinder004_23', 'flap', 'Cube006_10']);
    parts.filter(p => !skip.has(p.node)).forEach(p => g.add(mesh(p.geo, matFor(p))));
    // onboard T-cam sits on top of the airbox, like the real one
    const cover = new T.Box3(); parts.filter(p => p.node === 'Cube008_13').forEach(p => cover.union(p.geo.boundingBox));
    this.tcam = { y: cover.max.y + .14, z: cover.max.z - .35 };
    // the model has an empty cockpit: add a driver helmet
    const cockpit = centreOf(parts.filter(p => p.node === 'steering_21'));
    const helmet = new T.Mesh(new T.SphereGeometry(.15, 24, 18), new T.MeshPhysicalMaterial({ color: new T.Color(team.color2), metalness: .3, roughness: .25, clearcoat: 1 }));
    helmet.position.set(0, cockpit.y + .13, cockpit.z - .6); helmet.castShadow = true; g.add(helmet);
    const visor = new T.Mesh(new T.SphereGeometry(.152, 24, 10, -Math.PI * .3, Math.PI * .6, Math.PI * .38, Math.PI * .2), new T.MeshStandardMaterial({ color: 0x050505, metalness: .9, roughness: .08 }));
    visor.position.copy(helmet.position); g.add(visor);
    this.helmetParts = [helmet, visor];
    this.cockpit = { y: helmet.position.y + .06, z: helmet.position.z + .1 };
    this.carGroup = g;
    this.scene.add(g);
  }

  /* ---------------- ghost car ---------------- */
  /** a see-through copy of the car (simple tyres: the model's are too heavy to draw twice) */
  initGhost() {
    const T = this.T, src = this.carGroup;
    const w = this.wet ? '-wet' : '';
    this.ghosts = { ['stand' + w]: loadGhost(this.track.id, this.line, 'stand' + w), ['fly' + w]: loadGhost(this.track.id, this.line, 'fly' + w) };
    const mat = this.ghostMat = new T.MeshStandardMaterial({ color: 0xb48cff, emissive: 0x6a3fd0, emissiveIntensity: .6, roughness: .5, transparent: true, opacity: .38, depthWrite: false });
    const g = src.clone(true);
    this.wheels.forEach(w => {
      const k = src.children.indexOf(w.pivot); if (k < 0) return;
      const box = new T.Box3().setFromObject(w.pivot), size = box.getSize(new T.Vector3()), mid = box.getCenter(new T.Vector3());
      const tyre = new T.Mesh(new T.CylinderGeometry(size.y / 2, size.y / 2, size.x, 20), mat);
      tyre.rotation.z = Math.PI / 2;
      tyre.position.copy(mid).sub(w.pivot.position);
      g.children[k].clear(); g.children[k].add(tyre);
    });
    g.traverse(o => { if (o.isMesh) { o.material = mat; o.castShadow = o.receiveShadow = false; } });
    g.rotation.order = 'YXZ';
    g.visible = false;
    this.ghostCar = g;
    this.scene.add(g);
  }
  /** soft dark patch under the car, so it sits on the road. On phones it is the car's only shadow:
   *  the scenery's shadows are then redrawn only now and then instead of every frame. */
  initContactShadow() {
    const T = this.T;
    const W = 3.6, L = 7;                                            // metres; reaches past the tyres, or the car hides it
    const map = this.tex(256, 512, (c, w, h) => {
      const blob = (x, z, rx, rz, a) => {
        c.save(); c.translate((x / W + .5) * w, (z / L + .5) * h); c.scale(rx / W * w, rz / L * h);
        const gr = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        [[0, 1], [.5, .85], [.75, .4], [1, 0]].forEach(([p, k]) => gr.addColorStop(p, `rgba(0,0,0,${a * k})`));
        c.fillStyle = gr; c.fillRect(-1, -1, 2, 2); c.restore();
      };
      blob(0, -.2, 1.6, 2.9, .8); blob(0, 2.5, 1.4, .8, .6);           // floor, front wing
      this.wheels.forEach(q => { const o = q.pivot.position; blob(o.x, o.z, .55, .72, .75); blob(o.x, o.z, .34, .34, .95); });   // tyres, darkest where they touch
    });
    map.anisotropy = 1;
    const geo = new T.PlaneGeometry(W, L); geo.rotateX(-Math.PI / 2);
    const m = this.contact = new T.Mesh(geo, new T.MeshBasicMaterial({ map, transparent: true, opacity: .95, depthWrite: false }));
    m.rotation.order = 'YXZ'; m.renderOrder = 1;
    this.scene.add(m);
    if (this.q.sparse) { this.carGroup.traverse(o => { o.castShadow = false; }); this.renderer.shadowMap.autoUpdate = false; }
  }
  /* ---------------- skid marks ---------------- */
  /** one mesh holds every mark; when it is full the oldest marks are reused */
  initSkids() {
    const T = this.T, max = LITE ? 700 : 2400;
    const map = this.tex(32, 128, (c, w, h) => {
      for (let x = 0; x < w; x++) {                                    // soft edges, streaks along the tread
        const e = Math.min(1, Math.min(x + .5, w - x - .5) / 5);
        c.fillStyle = `rgba(255,255,255,${e * (.72 + Math.random() * .28)})`; c.fillRect(x, 0, 1, h);
      }
    });
    const geo = new T.BufferGeometry(), at = (name, n) => { const a = new T.BufferAttribute(new Float32Array(max * 4 * n), n); a.setUsage(T.DynamicDrawUsage); geo.setAttribute(name, a); return a; };
    const pos = at('position', 3), col = at('color', 4), uv = at('uv', 2), idx = new Uint16Array(max * 6);
    for (let q = 0; q < max; q++) idx.set([0, 1, 2, 1, 3, 2].map(k => q * 4 + k), q * 6);
    geo.setIndex(new T.BufferAttribute(idx, 1));
    const mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ map, color: 0x08080a, vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
    mesh.frustumCulled = false; mesh.renderOrder = 0;
    this.skids = { mesh, pos, col, uv, max, n: 0, last: [null, null, null, null] };
    this.scene.add(mesh);
  }
  clearSkids() {
    const k = this.skids; if (!k) return;
    k.n = 0; k.last.fill(null); k.col.array.fill(0); k.col.needsUpdate = true;
  }
  /** lay rubber under each tyre that is braking hard, locked or sliding */
  tickSkids() {
    const k = this.skids, c = this.car; if (!k || this.replayMode || this.photo || this.paused) return;
    const h = this.carGroup.rotation.y, sx = Math.sin(h), sz = Math.cos(h), edge = this.halfW + this.kerbW;
    const brake = c.v > 4 ? clamp((c.brk - .6) / .35, 0, 1) * (.8 + .2 * (this.lock || 0)) : 0;
    const slide = c.v > 6 ? clamp((Math.abs(c.beta) - .1) / .25, 0, 1) : 0, wash = c.v > 12 ? clamp((c.slip - .35) / .5, 0, 1) * .6 : 0;
    this.wheels.forEach((w, n) => {
      const o = w.pivot.position, x = c.x + sz * o.x + sx * o.z, z = c.z - sx * o.x + sz * o.z;
      let a = w.front ? Math.max(brake, wash) : Math.max(brake * .7, slide);
      const lat = (x - this.px[this.idx]) * this.nx[this.idx] + (z - this.pz[this.idx]) * this.nz[this.idx];
      if (Math.abs(lat) > edge) a = 0;                                 // rubber only shows on tarmac and kerbs
      a *= this.wet ? .35 : .95;
      const p = k.last[n];
      if (p) a = Math.max(a, p.a * .82);                               // fade out, no hard gaps when the pedal flutters
      if (a < .04) { k.last[n] = null; return; }
      const y = this.roadY(o.z) + (Math.abs(lat) > this.halfW ? .062 : .034);
      if (!p) { k.last[n] = { x, y, z, a: 0, d: 0, ex: null }; return; }
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (d < .35) return;
      if (d > 8) { k.last[n] = null; return; }                         // the car was moved, not driven
      const hw = w.front ? .15 : .19, ex = dz / d * hw, ez = -dx / d * hw, q = p.ex == null ? [ex, ez] : [p.ex, p.ez];
      const v = (k.n++ % k.max) * 4, d1 = p.d + d;
      k.pos.array.set([p.x - q[0], p.y, p.z - q[1], p.x + q[0], p.y, p.z + q[1], x - ex, y, z - ez, x + ex, y, z + ez], v * 3);
      k.uv.array.set([0, p.d / 3, 1, p.d / 3, 0, d1 / 3, 1, d1 / 3], v * 2);
      k.col.array.set([1, 1, 1, p.a, 1, 1, 1, p.a, 1, 1, 1, a, 1, 1, 1, a], v * 4);
      [[k.pos, 3], [k.uv, 2], [k.col, 4]].forEach(([t, m]) => { t.addUpdateRange(v * m, 4 * m); t.needsUpdate = true; });
      k.last[n] = { x, y, z, a, d: d1, ex, ez };
    });
  }
  /** road height `s` metres ahead of the car's middle (negative: behind), measured along the car */
  roadY(s = 0) {
    const c = this.car, ci = this.idx || 0, N = this.N;
    const t = ((c.x + Math.sin(c.h) * s - this.px[ci]) * this.tx[ci] + (c.z + Math.cos(c.h) * s - this.pz[ci]) * this.tz[ci]) / this.ds, f = Math.floor(t);
    return this.yAt((ci + f + N * 2) % N, t - f);
  }
  /** Phones: every separate mesh costs time to draw, so join the still scenery into a few big ones.
   *  Pieces with the same finish are joined; plain colours are stored per corner, so they can differ. */
  mergeStatic() {
    const T = this.T, sc = this.scene;
    sc.updateMatrixWorld(true);
    // find what moves, blinks or hides by letting the world run for a moment
    const look = m => m.color ? [m.color.getHex(), m.emissive ? m.emissive.getHex() : 0, m.emissiveIntensity, m.opacity, m.map && m.map.offset.x + m.map.offset.y].join() : '';
    const list = [], skipObj = new Set([this.carGroup, this.ghostCar, this.contact, this.skids.mesh, this.sky, this.groundMesh, ...(this.rivals ? this.rivals.objects : [])]);
    const walk = o => { if (skipObj.has(o)) return; if (o.isMesh) list.push(o); o.children.forEach(walk); };
    sc.children.forEach(walk);
    const shown = o => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
    const state = o => [...o.matrixWorld.elements].join() + shown(o) + [].concat(o.material).map(look).join('|');
    const before = list.map(state);
    if (this.world) for (let k = 0; k < 4; k++) this.world.tick(.4);
    sc.updateMatrixWorld(true);
    const keepMat = new Set([...this.lightMats, this.rearLight, this.roadMat]), id = t => t ? t.uuid : '';
    const plainHook = T.Material.prototype.onBeforeCompile;
    const groups = new Map(), used = new Set();
    list.forEach((o, n) => {
      const g = o.geometry, mats = [].concat(o.material), idx = g.index, total = idx ? idx.count : g.attributes.position.count;
      if (o.isInstancedMesh || o.isSkinnedMesh || state(o) !== before[n] || !shown(o) || total > 9000 || !total || o.matrixWorld.determinant() <= 0 || g.drawRange.count !== Infinity) return;
      if (Object.values(g.attributes).some(a => a.isInterleavedBufferAttribute) || !g.attributes.normal || o.renderOrder) return;
      if (mats.some(m => m.transparent || keepMat.has(m) || m.onBeforeCompile !== plainHook || m.isMeshPhysicalMaterial || !(m.isMeshStandardMaterial || m.isMeshBasicMaterial || m.isMeshLambertMaterial) || m.normalMap || m.bumpMap || m.alphaMap || m.lightMap)) return;
      const ranges = Array.isArray(o.material) ? g.groups.map(q => [q.start, Math.min(q.count, total - q.start), o.material[q.materialIndex]]) : [[0, total, o.material]];
      if (ranges.some(q => !q[2] || ((q[2].map || q[2].emissiveMap) && !g.attributes.uv))) return;
      used.add(o);
      ranges.forEach(([start, count, m]) => {
        const textured = !!(m.map || m.emissiveMap);
        const key = [m.type, id(m.map), id(m.emissiveMap), id(m.envMap), m.envMapIntensity, m.emissive ? m.emissive.getHex() : '', m.emissiveIntensity, (m.roughness || 0).toFixed(1), (m.metalness || 0).toFixed(1), m.side, m.flatShading, m.fog, m.toneMapped, m.alphaTest, m.depthWrite, m.polygonOffset, m.wireframe, o.castShadow, o.receiveShadow].join();
        if (!groups.has(key)) groups.set(key, { m, textured, cast: o.castShadow, recv: o.receiveShadow, parts: [] });
        groups.get(key).parts.push({ o, g, start, count, m });
      });
    });
    const v = new T.Vector3(), nm = new T.Matrix3();
    groups.forEach(G => {
      const n = G.parts.reduce((a, q) => a + q.count, 0);
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = G.textured ? new Float32Array(n * 2) : null;
      let k = 0;
      G.parts.forEach(({ o, g, start, count, m }) => {
        const P = g.attributes.position, N = g.attributes.normal, C = m.vertexColors && g.attributes.color, U = g.attributes.uv, I = g.index, c = m.color;
        nm.getNormalMatrix(o.matrixWorld);
        for (let q = start; q < start + count; q++, k++) {
          const i = I ? I.getX(q) : q;
          v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).toArray(pos, k * 3);
          v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nor, k * 3);
          col[k * 3] = c.r * (C ? C.getX(i) : 1); col[k * 3 + 1] = c.g * (C ? C.getY(i) : 1); col[k * 3 + 2] = c.b * (C ? C.getZ(i) : 1);
          if (uv) { uv[k * 2] = U.getX(i); uv[k * 2 + 1] = U.getY(i); }
        }
      });
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
      geo.setAttribute('color', new T.BufferAttribute(col, 3));
      if (uv) geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
      const mat = G.m.clone(); mat.color.set(0xffffff); mat.vertexColors = true;
      const mesh = new T.Mesh(geo, mat); mesh.castShadow = G.cast; mesh.receiveShadow = G.recv; mesh.matrixAutoUpdate = false;
      sc.add(mesh);
    });
    // the joined pieces go; anything hanging from them stays where it was
    used.forEach(o => {
      if (o.children.length) { const e = new T.Group(); e.position.copy(o.position); e.quaternion.copy(o.quaternion); e.scale.copy(o.scale); [...o.children].forEach(c => e.add(c)); o.parent.add(e); }
      o.parent.remove(o);
    });
    this.merged = [used.size, groups.size];
  }
  /** the ghost for the current lap: lap 1 starts from the grid */
  get ghostKind() { return (this.lap === 1 ? 'stand' : 'fly') + (this.wet ? '-wet' : ''); }
  get ghost() { return this.ghosts[this.ghostKind]; }
  updateGhost() {
    const G = this.ghost, gm = this.ghostCar;
    gm.visible = false;
    if (!G || !this.ghostOn || this.rivals || this.state !== 'race') return;      // with real opponents a ghost only gets in the way
    const f = (this.raceT - this.lapStart) * GHOST_HZ, i = Math.floor(f);
    if (i >= G.n - 1) return;                                  // the ghost has finished its lap
    const u = f - i, j = i + 1;
    gm.visible = true;
    gm.position.set(lerp(G.x[i], G.x[j], u), lerp(G.y[i], G.y[j], u), lerp(G.z[i], G.z[j], u));
    gm.rotation.y = G.h[i] + wrapAng(G.h[j] - G.h[i]) * u;
    // fade out when it overlaps your car so it never hides the road
    const d = Math.hypot(gm.position.x - this.car.x, gm.position.z - this.car.z);
    this.ghostMat.opacity = .38 * clamp((d - 2) / 8, .2, 1);
  }
  /** distance driven this lap, in metres from the line (negative on the grid before the line) */
  progress() {
    const c = this.car, i = this.idx, along = (c.x - this.px[i]) * this.tx[i] + (c.z - this.pz[i]) * this.tz[i];
    return i * this.ds + along - (!this.halfway && i > this.N * .8 ? this.L : 0);
  }
  /** time the reference lap took to reach distance s, or null outside it */
  refTimeAt(s) {
    const G = this.ghost; if (!G) return null;
    const a = G.s;
    if (s <= a[0]) return 0;
    if (s > a[G.n - 1]) return null;
    let lo = 0, hi = G.n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] < s) lo = m; else hi = m; }
    return (lo + (a[hi] > a[lo] ? (s - a[lo]) / (a[hi] - a[lo]) : 0)) / GHOST_HZ;
  }
  recordGhost() {
    const c = this.car, s = this.progress();
    if (this.rec.length / GHOST_F > (this.raceT - this.lapStart) * GHOST_HZ) return;
    this.rec.push(Math.round(c.x * 100), Math.round(c.z * 100), Math.round(wrapAng(c.h) * 1000), Math.round((this.carY || 0) * 100), Math.round(s * 10), Math.round(c.v * 10), Math.round(c.brk * 100));
  }
  saveGhost(t) {
    const kind = this.ghostKind, data = { v: GHOST_V, N: this.N, L: Math.round(this.L), t, mode: this.mode, team: this.team.name, d: this.rec };
    try { localStorage.setItem(ghostKey(this.track.id, kind), JSON.stringify(data)); }
    catch (e) { console.warn('Could not save the ghost lap:', e); }
    this.ghosts[kind] = unpackGhost(data);
  }
  /** the medal to chase on the current lap (lap 1 starts from the grid, so it has its own times) */
  syncTarget() {
    const tg = this.lap === 1 ? this.targets.stand : this.targets.fly, won = getMedal(this.track.id, this.mode);
    const r = won == null ? 2 : Math.max(0, won - 1), m = MEDALS[r], el = $('#gTarget');
    el.innerHTML = `<small>TARGET</small>${m.icon} ${fmt(tg[r])}${won === 0 ? ' ✓' : ''}`;
    el.style.color = m.color;
  }

  /* ---------------- minimap ---------------- */
  initMinimap() {
    const cv = $('#gMap'), size = cv.width, pad = 16;
    const { minX, maxX, minZ, maxZ } = this.bbox;
    const sc = (size - pad * 2) / Math.max(maxX - minX, maxZ - minZ);
    const ox = pad + ((size - pad * 2) - (maxX - minX) * sc) / 2, oz = pad + ((size - pad * 2) - (maxZ - minZ) * sc) / 2;
    this.mapXY = (x, z) => [ox + (x - minX) * sc, oz + (z - minZ) * sc];
    const off = document.createElement('canvas'); off.width = off.height = size;
    const c = off.getContext('2d');
    c.lineJoin = 'round';
    const path = () => { c.beginPath(); for (let i = 0; i <= this.N; i++) { const [x, y] = this.mapXY(this.px[i % this.N], this.pz[i % this.N]); i ? c.lineTo(x, y) : c.moveTo(x, y); } };
    path(); c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 9; c.stroke();
    path(); c.strokeStyle = '#d8d8e0'; c.lineWidth = 4; c.stroke();
    const [sx, sy] = this.mapXY(this.px[0], this.pz[0]);
    c.fillStyle = '#e10600'; c.fillRect(sx - 4, sy - 4, 8, 8);
    // corner numbers, so the coach's "corner 3" can be found
    c.font = 'bold 10px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle';
    this.corners.forEach(cn => {
      const i = cn.apex, s = -Math.sign(this.k[i] || 1) * 26;
      const [x, y] = this.mapXY(this.px[i] + this.nx[i] * s, this.pz[i] + this.nz[i] * s);
      c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.8)'; c.strokeText(cn.n, x, y);
      c.fillStyle = '#ffd400'; c.fillText(cn.n, x, y);
    });
    this.mapImg = off; this.mapCtx = cv.getContext('2d');
    $('#gTrackName').innerHTML = `<b>${this.track.gp}</b>${this.track.circuit}`;
  }
  drawMap() {
    const c = this.mapCtx, s = c.canvas.width;
    c.clearRect(0, 0, s, s);
    c.drawImage(this.mapImg, 0, 0);
    if (this.rivals) this.rivals.cars.forEach(r => {
      if (r.gone || r.x == null) return;
      const [a, b] = this.mapXY(r.x, r.z);
      c.fillStyle = r.team.color; c.beginPath(); c.arc(a, b, 4.5, 0, 7); c.fill();
    });
    const [x, y] = this.mapXY(this.car.x, this.car.z);
    c.fillStyle = this.team.color; c.shadowColor = this.team.color; c.shadowBlur = LITE ? 0 : 12;
    c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill();
    c.shadowBlur = 0; c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
  }

  /* ---------------- input ---------------- */
  bind() {
    // every listener shares one signal, so destroy() removes them all
    this.ac = new AbortController();
    const on = (el, ev, fn, o = {}) => el.addEventListener(ev, fn, { ...o, signal: this.ac.signal });
    const map = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Space: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ShiftLeft: 'boost', ShiftRight: 'boost', KeyE: 'boost' };
    const onKey = e => {
      const down = e.type === 'keydown';
      if (map[e.code]) { this.steerAmt = 1; this.keys[map[e.code]] = down; e.preventDefault(); }
      if (!down || e.repeat) return;
      if (e.code === 'Escape') { if (this.photo) return this.exitPhoto(); if (this.replayMode) return this.exitReplay(); }
      if (this.photo || this.replayMode) return;
      if (e.code === 'KeyC') this.cycleCam();
      if (e.code === 'KeyM') this.toggleSound();
      if (e.code === 'KeyQ') this.cycleErs();
      if (e.code === 'KeyB') this.callBox();
      if (e.code === 'KeyV') this.toggleMirror();
      if (e.code === 'KeyR') this.tryReset();
      if (e.code === 'Escape' || e.code === 'KeyP') this.togglePause();
    };
    on(window, 'keydown', onKey); on(window, 'keyup', onKey);
    on(window, 'resize', this.onResize);
    // phones report the old size while they rotate: follow the real size of the view instead
    if (window.ResizeObserver) { this.ro = new ResizeObserver(() => this.onResize()); this.ro.observe($('#gCanvas')); }
    // leaving the page pauses the game, during the start lights too
    const away = () => { this.keys = {}; if (this.ready && !this.paused) this.togglePause(); };
    on(window, 'blur', away);
    on(document, 'visibilitychange', () => { if (document.hidden) away(); });
    // touch pedals and steering: each finger drives the button it is on, and can slide to the next one
    const pad = $('#gTouch'), fingers = new Map(), pads = $$('[data-k]', pad);
    const steers = b => b.dataset.k === 'left' || b.dataset.k === 'right';
    // BOOST also presses GAS, so one thumb can do both: hold it, or slide up from GAS
    const sync = () => {
      const held = new Set([...fingers.values()].map(b => b.dataset.k));
      if (held.has('boost')) held.add('up');
      pads.forEach(b => {
        const on = held.has(b.dataset.k);
        if (on !== b.classList.contains('on')) { b.classList.toggle('on', on); this.keys[b.dataset.k] = on; }
      });
    };
    this.releaseTouch = () => { fingers.clear(); sync(); };
    /** the button under a finger, or the closest one if it landed just beside it */
    const padAt = (x, y, slop) => {
      let best = null, bd = slop;
      pads.forEach(b => { const r = b.getBoundingClientRect(), d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)); if (d <= bd) { bd = d; best = b; } });
      return best;
    };
    // steering: the side of the middle picks the direction, the distance from it how much
    // (gentler close to the middle, full lock on the arrows)
    const [cl, cr] = ['left', 'right'].map(k => pads.find(b => b.dataset.k === k));
    const mid = b => { const r = b.getBoundingClientRect(); return (r.left + r.right) / 2; };
    const steerTo = (id, x) => {
      const a = mid(cl), z = mid(cr), m = (a + z) / 2;
      this.steerAmt = .5 + .5 * clamp(Math.abs(x - m) / ((z - a) / 2 * .5), 0, 1);
      fingers.set(id, x < m ? cl : cr); sync();
    };
    on(overlay, 'pointerdown', e => {
      if (this.paused || this.photo || this.replayMode || e.target.closest('button:not([data-k]), a, input, .g-panel, .g-loading')) return;
      const b = e.target.closest('[data-k]') || (e.pointerType === 'mouse' ? null : padAt(e.clientX, e.clientY, 26));
      if (!b) return;
      e.preventDefault();
      if (e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
      if (steers(b)) steerTo(e.pointerId, e.clientX); else { fingers.set(e.pointerId, b); sync(); }
    });
    on(window, 'pointermove', e => {
      const cur = fingers.get(e.pointerId); if (!cur) return;
      if (steers(cur)) return steerTo(e.pointerId, e.clientX);
      const b = padAt(e.clientX, e.clientY, 0);
      if (b && b !== cur && b.parentElement === cur.parentElement && !(cur.dataset.k === 'down' && b.dataset.k === 'boost')) { fingers.set(e.pointerId, b); sync(); }
    });
    ['pointerup', 'pointercancel'].forEach(ev => on(window, ev, e => { if (fingers.delete(e.pointerId)) sync(); }));
    on(window, 'blur', this.releaseTouch);
    const tap = (el, fn) => onTap(el, fn, { signal: this.ac.signal });
    tap($('#gReset'), () => this.tryReset());
    tap($('#gBox'), () => this.callBox());
    tap($('#gCam'), () => this.cycleCam());
    tap($('#gPauseBtn'), () => this.togglePause());
    tap($('#gSound'), () => this.toggleSound());
    tap($('#gErsBtn'), () => this.cycleErs());
    // replay bar
    $$('#gReplay [data-r]').forEach(b => { const f = () => this.replayCtl(b.dataset.r, b); b.dataset.r === 'seek' ? on(b, 'input', f) : tap(b, f); });
    // photo mode: drag to orbit, wheel to zoom
    $$('#gPhoto [data-p]').forEach(b => { const f = () => this.photoCtl(b.dataset.p, b); b.dataset.p === 'fov' ? on(b, 'input', f) : tap(b, f); });
    const cv = this.renderer.domElement;
    on(cv, 'webglcontextlost', e => {
      e.preventDefault(); this.ctxLost = true;
      this.exitReplay(true); this.exitPhoto(true);
      if (!this.paused) { this.paused = true; if (this.audio) this.audio.pause(true); keepAwake(false); }
      this.lostPanel();
    });
    const pts = new Map();             // one finger orbits, two pinch
    const gap = () => { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    on(cv, 'pointerdown', e => { if (this.photo) { pts.set(e.pointerId, [e.clientX, e.clientY]); cv.setPointerCapture(e.pointerId); } });
    on(cv, 'pointermove', e => {
      const p = pts.get(e.pointerId); if (!this.photo || !p) return;
      const was = pts.size === 2 ? gap() : 0;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { this.photo.dist = clamp(this.photo.dist * was / Math.max(10, gap()), 3, 60); return; }
      this.photo.yaw -= (e.clientX - p[0]) * .008; this.photo.pitch = clamp(this.photo.pitch + (e.clientY - p[1]) * .006, -.05, 1.45);
    });
    ['pointerup', 'pointercancel'].forEach(ev => on(cv, ev, e => pts.delete(e.pointerId)));
    on(cv, 'wheel', e => { if (this.photo) { e.preventDefault(); this.photo.dist = clamp(this.photo.dist * (1 + Math.sign(e.deltaY) * .1), 3, 60); } }, { passive: false });
    this.syncSoundBtn();
    this.bindTilt(on);
  }
  /** rumble: the phone's motor and the gamepad's */
  buzz(ms, k = .5) {
    if (this.ai || this.opt.vibe === 0) return;
    if (LITE && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) { /* not allowed yet */ } }
    const gp = this.padOn && this.padDev, m = gp && gp.vibrationActuator;
    if (m && m.playEffect) m.playEffect('dual-rumble', { duration: ms + 30, strongMagnitude: k, weakMagnitude: Math.min(1, k * 1.4) }).catch(() => {});
  }
  /** gamepad, standard layout: left stick, RT gas, LT brake, A boost, B box, X reset, Y camera, LB ERS mode, Start pause */
  pollPad() {
    const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(q => q && q.connected && q.mapping === 'standard') : null, p = this.pad;
    this.padDev = gp;
    if (!gp) { if (this.padOn) { this.padOn = false; Object.assign(p, { steer: 0, thr: 0, brk: 0, boost: false }); if (!this.paused && this.state !== 'done') this.togglePause(); } return; }
    if (!this.padOn) { this.padOn = true; this.padWas = []; this.msg('GAMEPAD READY', '#3dff7a', 1100); }
    const b = n => (gp.buttons[n] ? gp.buttons[n].value : 0), x = gp.axes[0] || 0, dead = .1;
    const st = Math.abs(x) < dead ? 0 : (Math.abs(x) - dead) / (1 - dead);
    p.steer = b(14) ? 1 : b(15) ? -1 : -Math.sign(x) * Math.pow(st, 1.4);          // finer near the middle
    p.thr = b(7); p.brk = b(6); p.boost = b(0) > .5;
    const hit = n => { const on = b(n) > .5, was = this.padWas[n]; this.padWas[n] = on; return on && !was; };
    const pause = hit(9), box = hit(1), rst = hit(2), cam = hit(3), ers = hit(4);
    if (pause) { if (this.photo) this.exitPhoto(); else if (this.replayMode) this.exitReplay(); else this.togglePause(); }
    if (this.paused || this.photo || this.replayMode) return;
    if (box) this.callBox(); if (rst) this.tryReset(); if (cam) this.cycleCam(); if (ers) this.cycleErs();
  }
  /** steering by tilting the phone: 0 when off or while a finger holds an arrow */
  tiltSteer() {
    if (!this.tiltOn || this.tilt == null) return 0;
    const a = Math.abs(this.tilt) - 2;                         // degrees; 2 of dead zone, full lock at 18
    return a <= 0 ? 0 : -Math.sign(this.tilt) * Math.pow(Math.min(1, a / 16), 1.1);
  }
  bindTilt(on) {
    this.tiltOn = overlay.classList.contains('touch') && this.opt.steer === 'tilt';
    overlay.classList.toggle('tilt', this.tiltOn);
    if (!this.tiltOn) return;
    on(window, 'deviceorientation', e => {
      if (e.beta == null || e.gamma == null) return;
      const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180, th = ((screen.orientation ? screen.orientation.angle : window.orientation) || 0) * Math.PI / 180;
      // how far "down" points to the right-hand side of the screen
      const r = Math.cos(b) * Math.sin(g) * Math.cos(th) + Math.sin(b) * Math.sin(th);
      this.tilt = Math.asin(clamp(r, -1, 1)) * 180 / Math.PI;
    });
    this.later(() => {
      if (this.tilt != null) return;
      this.tiltOn = false; overlay.classList.remove('tilt');
      this.coach('Tilt steering is not available here, so the arrow buttons are back.', 5000);
    }, 2500);
  }
  toggleSound() {
    gameSound = !gameSound;
    localStorage.setItem('pw-game-sound', gameSound ? 'on' : 'off');
    if (this.audio && !this.paused) this.audio.setOn(gameSound);
    this.syncSoundBtn();
    this.msg(gameSound ? 'SOUND ON' : 'SOUND OFF', '#fff', 700);
  }
  syncSoundBtn() {
    $('#gSound').innerHTML = `${gameSound ? '🔊' : '🔇'} <span>Sound</span>`;
  }
  cycleCam() {
    this.camMode = (this.camMode + 1) % 4;
    this.msg(['CHASE CAM', 'T-CAM', 'HELICOPTER', 'COCKPIT'][this.camMode], '#fff', 900);
    this.camSnap = true;
  }
  cycleErs() {
    this.ersMode = (this.ersMode + 1) % ERS_MODES.length;
    const m = ERS_MODES[this.ersMode];
    this.msg(`ERS · ${m.name}`, '#27f4d2', 1200);
    this.coach(m.tip, 2600);
  }
  toggleMirror() {
    if (!this.q.mirror && !LITE) return this.msg('MIRROR IS OFF IN LOW GRAPHICS', '#ffd400', 1300);
    this.mirrorOn = !this.mirrorOn;
    localStorage.setItem('pw-mirror', this.mirrorOn ? 'on' : 'off');
    this.msg(this.mirrorOn ? 'MIRROR ON' : 'MIRROR OFF', '#fff', 700);
  }
  /** BOX and RESET need the car to be racing under your control; say so when it isn't */
  canAct() {
    if (this.state === 'grid') this.msg('WAIT FOR LIGHTS OUT', '#ffd400', 1000);
    else if (this.state === 'race' && this.ai) this.msg('THE AI IS DRIVING · TAKE OVER FIRST', '#ffd400', 1300);
    return this.state === 'race' && !this.ai;
  }
  tryReset() { if (!this.paused && !this.pitStop && this.canAct()) this.respawn(); }
  /** B: box at the end of this lap. Each press picks the next tyre; a last press cancels. */
  callBox() {
    if (this.paused || this.pitStop || !this.canAct()) return;
    if (this.lap >= this.totalLaps) return this.msg('LAST LAP · NO PIT STOP', '#ffd400', 1300);
    const order = this.wet ? ['I', 'W', 'M', 'S', 'H'] : ['M', 'H', 'S', 'I', 'W'];
    const opts = order.filter(c => c !== this.tyre.c || this.tyre.wear > .15);
    const k = this.boxReq ? opts.indexOf(this.boxReq) + 1 : 0;
    this.boxReq = k < opts.length ? opts[k] : null;
    this.msg(this.boxReq ? `BOX THIS LAP · ${COMPOUNDS[this.boxReq].name.toUpperCase()}` : 'BOX CANCELLED', this.boxReq ? COMPOUNDS[this.boxReq].color : '#fff', 1300);
  }

  /* ---------------- race flow ---------------- */
  restart() {
    this.timers.forEach(clearTimeout); this.timers = [];
    if (this.replayMode) this.exitReplay(true);
    if (this.photo) this.exitPhoto(true);
    const N = this.N, i = (N - GRID_BACK) % N;
    this.car = { x: this.px[i] - this.nx[i] * 2.8, z: this.pz[i] - this.nz[i] * 2.8, h: this.heading(i), v: 0, thr: 0, brk: 0, steer: 0, slip: 0, beta: 0, ers: 1, spin: 0 };
    this.idx = i; this.prevIdx = i;
    this.camH = this.car.h; this.camSnap = true;
    this.state = 'grid'; this.cd = 0; this.cdOut = 4.6 + Math.random() * 1.4;
    this.raceT = 0; this.lapStart = 0; this.lap = 1; this.laps = [];
    this.halfway = false; this.lapInvalid = false; this.offTrack = null; this.limits = 0; this.offs = 0; this.lapPen = 0; this.penTotal = 0;
    this.rev = false; this.revT = 0; this.noHit = 0; this.kerbT = 0; this.tow = 0; this.maxSteer = .5;
    this.jump = false; this.penalty = 0; this.topSpeed = 0; this.shake = 0; this.wallHit = false;
    this.best = +localStorage.getItem(`pw-best-${this.track.id}`) || null;
    this.rec = []; this.raceMedal = null; this.deltaT = 0;
    // tyres, energy, damage, strategy
    const tc = this.startTyre;
    this.tyre = { c: tc, temp: COMPOUNDS[tc].start, wear: 0 };
    this.ersMode = 0; this.ersUsedLap = 0; this.deploy = 0; this.harvesting = false;
    this.dmg = { L: 0, R: 0 }; this.wingGone = false; this.debris = this.debris || [];
    if (this.fWing) { this.fWing.visible = true; this.fWing.rotation.set(0, 0, 0); }
    this.boxReq = null; this.pitStop = null; this.pits = 0; this.lapExtra = 0; this.lapPit = false;
    this.compoundsUsed = new Set([tc]); this.wallHits = 0;
    this.ax = 0; this.spinning = false; this.wrongShown = false; this.popT = 0; this.lastThr = 0;
    this.replayBuf = []; this.replayAcc = 0;
    this.clearSkids();
    this.newLapLog(); this.coachLog = [];
    this.chalResult = null;
    this.ui.delta.classList.remove('show');
    this.syncTarget();
    this.paused = false;
    if (this.audio) this.audio.pause(false);              // restarting from the pause menu
    this.ai = this.aiLap = this.aiStart;
    $('#gPanel').classList.remove('show');
    $('#gLights').classList.add('show');
    $$('#gLights .light-col').forEach(c => c.classList.remove('on'));
    this.lightMats.forEach(m => m.emissiveIntensity = 0);
    $('#gBest').textContent = fmt(this.best);
    $('#gLast').textContent = '—';
    const ch = this.challenge;
    $('#gChal').classList.toggle('show', !!ch);
    this.msg(this.ai ? `AI DEMO LAP · ${overlay.classList.contains('touch') ? 'TOUCH A PEDAL' : 'PRESS ANY ARROW'} TO TAKE OVER` : ch ? `CHALLENGE · ${ch.title.toUpperCase()}` : 'GET READY', '#fff', this.ai ? 2600 : 1800);
    if (ch && !this.ai) this.coach(ch.desc, 5000);
    if (this.rivals) this.rivals.reset();
    $('#gPosBox').classList.toggle('show', !!this.rivals);
    overlay.classList.toggle('racing', !!this.rivals);
  }
  respawn() {
    const i = this.idx, c = this.car;
    const cut = this.endOff();
    c.x = this.px[i]; c.z = this.pz[i]; c.h = this.heading(i); c.v = 0; c.steer = 0; c.beta = 0;
    this.spinning = this.rev = false; this.revT = 0; this.noHit = 2.5;
    this.camSnap = true;
    if (this.easy) return this.msg(cut ? `CAR RESET · CORNER CUT +${cut} s` : 'CAR RESET', '#ffd400', 1200);
    this.addPen(3);
    this.msg(`CAR RESET · +${3 + cut} s`, '#ffd400', 1500);
  }
  togglePause() {
    if (this.state === 'done' || this.replayMode || this.photo || (this.ctxLost && this.paused)) return;
    this.paused = !this.paused;
    if (window.PW_Engine && PW_Engine.on && PW_Engine.nodes) PW_Engine.vol(0, .1);
    if (this.audio) this.audio.pause(this.paused);
    keepAwake(!this.paused);
    if (this.paused && this.releaseTouch) this.releaseTouch();   // a thumb still down must not keep driving afterwards
    if (this.paused) this.pausePanel();
    else $('#gPanel').classList.remove('show');
  }
  pausePanel() {
    if (this.ctxLost) return this.lostPanel();
    this.panel(`<h3>PAUSED</h3><p>${this.track.gp} · ${this.team.name}</p>
      <div class="gp-btns"><button class="btn btn-red" data-a="resume">Resume</button><button class="btn btn-ghost" data-a="restart">Restart</button>
      ${this.replayBuf.length > 30 ? '<button class="btn btn-ghost" data-a="replay15">⏪ Instant replay</button>' : ''}
      <button class="btn btn-ghost" data-a="photo">📷 Photo mode</button><button class="btn btn-ghost" data-a="exit">Exit to setup</button></div>`);
  }
  /** the phone took the graphics memory back: stop the clock and offer a fresh start */
  lostPanel() {
    this.panel(`<h3>PICTURE LOST</h3><p>Your phone or browser reset the graphics. The race is stopped.</p>
      <div class="gp-btns"><button class="btn btn-red" data-a="reload">Restart race</button><button class="btn btn-ghost" data-a="exit">Exit to setup</button></div>`);
  }
  panel(html) {
    const p = $('#gPanel');
    this.panelHtml = html;
    p.innerHTML = `<div class="gp-card">${html}</div>`;
    p.classList.add('show');
    $$('[data-a]', p).forEach(b => onTap(b, () => {
      const a = b.dataset.a;
      if (a === 'resume') this.togglePause();
      if (a === 'restart') this.restart();
      if (a === 'exit') closeGame();
      if (a === 'reload') this.reload();
      if (a === 'replay') this.startReplay(this.replayBuf[0] ? this.replayBuf[0].t : 0);
      if (a === 'replay15') this.startReplay(Math.max(0, this.raceT - 15));
      if (a === 'photo') this.startPhoto();
    }));
  }
  msg(text, color = '#fff', ms = 1600) {
    const el = $('#gMsg');
    el.textContent = text; el.style.color = color; el.classList.toggle('long', text.length > 22);
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(this.msgT);
    this.msgT = setTimeout(() => el.classList.remove('show'), ms);
  }
  /** coaching / hint toast, bottom left */
  coach(text, ms = 5000) {
    const el = $('#gCoach');
    el.innerHTML = text; el.classList.add('show');
    clearTimeout(this.coachT);
    this.coachT = setTimeout(() => el.classList.remove('show'), ms);
  }

  /* ---------------- lap log & coaching ---------------- */
  newLapLog() {
    const N = this.N;
    this.lapLog = { v: new Float32Array(N), b: new Float32Array(N), t: new Float32Array(N).fill(-1) };
    this.lapInc = [];   // [track index, 'wall' | 'off' | 'spin'] this lap
  }
  /** store speed, brake and time at every centreline point the car passes */
  logLap() {
    const L = this.lapLog, N = this.N, c = this.car, t = this.raceT - this.lapStart;
    let d = (this.idx - this.prevIdx + N) % N;
    if (d > 40) d = 0;                                   // went backwards or reset: just this point
    for (let q = d; q >= 0; q--) { const j = (this.idx - q + N) % N; L.v[j] = c.v; L.b[j] = c.brk; L.t[j] = t; }
  }
  /** compare this lap's corners with the ghost (or the reference lap); worst first */
  analyzeLap() {
    const L = this.lapLog, N = this.N, ds = this.ds, G = this.ghost, out = [];
    const sampleMin = (s0, s1) => { let m = Infinity; for (let k = 0; k < G.n; k++) if (G.s[k] >= s0 && G.s[k] <= s1) m = Math.min(m, G.v[k]); return m; };
    const sampleBrake = (s0, s1) => { for (let k = 0; k < G.n; k++) if (G.s[k] >= s0 && G.s[k] <= s1 && G.b[k] > .3) return G.s[k]; return null; };
    this.corners.forEach((cn, ci) => {
      // from well before the braking zone (but after the previous corner) to the exit
      const prev = this.corners[(ci - 1 + this.corners.length) % this.corners.length];
      const gap = (cn.brake - prev.apex + N) % N, back = Math.min(Math.round(140 / ds), Math.max(2, gap - Math.round(30 / ds)));
      const i0 = (cn.brake - back + N) % N, i1 = (cn.apex + Math.round(80 / ds)) % N;
      if (i1 <= i0 || L.t[i0] < 0 || L.t[i1] < 0) return;        // skip corners across the line
      const tMe = L.t[i1] - L.t[i0];
      let tRef, bRef, vRef;
      if (G) {
        const a = this.refTimeAt(i0 * ds), b = this.refTimeAt(i1 * ds);
        if (a == null || b == null) return;
        tRef = b - a; bRef = sampleBrake(i0 * ds, cn.apex * ds); vRef = sampleMin(cn.brake * ds, (cn.apex + Math.round(25 / ds)) * ds);
      } else { tRef = this.refT[i1] - this.refT[i0]; bRef = cn.brake * ds; vRef = cn.vMin; }
      let bMe = null, vMe = Infinity;
      for (let j = i0; j <= cn.apex; j++) if (L.b[j] > .3) { bMe = j * ds; break; }
      for (let j = cn.brake; j <= Math.min(N - 1, cn.apex + Math.round(25 / ds)); j++) vMe = Math.min(vMe, L.v[j]);
      // what went wrong here, if anything: the worst incident between the braking zone and the exit
      const inc = (this.lapInc || []).filter(([j]) => (j - i0 + N) % N <= (i1 - i0 + N) % N).map(x => x[1]);
      const what = ['wall', 'spin', 'off'].find(k => inc.includes(k)) || null;
      out.push({ n: cn.n, loss: tMe - tRef, late: bMe != null && bRef != null ? bMe - bRef : null, apex: (vMe - vRef) * 3.6, inc: what });
    });
    out.sort((a, b) => b.loss - a.loss);
    return { ref: G ? 'your best lap' : 'the reference lap', tips: out };
  }
  tipText(t, ref) {
    const late = t.late, ap = Math.round(t.apex);
    let what;
    if (t.inc === 'wall') what = late != null && late > 8 ? `you hit the wall after braking ${Math.round(late)} m late. Brake earlier and turn in a little later.` : 'you hit the wall. Turn in a little later and take less speed in, so the car stays inside the barrier on the way out.';
    else if (t.inc === 'spin') what = 'you spun. Too much throttle with the wheel turned: squeeze the throttle on as you straighten up (or use the throttle in short taps).';
    else if (t.inc === 'off') what = late != null && late > 8 ? `you braked ${Math.round(late)} m late and ran off the track. Brake earlier.` : 'you ran off the track. Take a little less speed in and aim for the inside kerb.';
    else if (ap < -40) what = `you nearly stopped here (${-ap} km/h slower than ${ref}). Brake less: the car can take this corner much faster.`;
    else if (late != null && late > 12 && ap < -4) what = `braked ${Math.round(late)} m later than ${ref} and ran out of grip: ${-ap} km/h slower at the apex. Brake a little earlier.`;
    else if (late != null && late < -15) what = `braked ${Math.round(-late)} m earlier than ${ref}. You can brake later.`;
    else if (ap < -5) what = `${-ap} km/h slower than ${ref} through the apex. Carry more speed in.`;
    else if (ap > 5) what = `${ap} km/h faster at the apex but slower out. Get the car turned, then go to full throttle.`;
    else what = 'lost time on the way out. Straighten the wheel and go to full throttle sooner.';
    return `<b>Corner ${t.n}</b>: ${what} <em>(${t.loss >= 0 ? 'lost' : 'gained'} ${Math.abs(t.loss).toFixed(2)} s)</em>`;
  }

  completeLap() {
    let t = this.raceT - this.lapStart + this.lapExtra;
    if (this.lap === 1 && this.penalty) t += this.penalty;
    t += this.lapPen;
    const valid = !this.lapInvalid, ai = this.aiLap, pitLap = this.lapPit;
    const lap = { t, valid, ai, tyre: this.tyre.c, ers: this.ersUsedLap, pit: pitLap, pen: this.lapPen };
    this.laps.push(lap);
    $('#gLast').textContent = fmt(t) + (valid ? '' : ' ✗');
    let pb = false;
    const vsGhost = this.ghost && !ai ? t - this.ghost.t : null;
    // coaching: before this lap can replace the ghost it is compared with
    if (!ai && !pitLap) {
      const a = this.analyzeLap();
      if (this.easy) a.tips = a.tips.filter(x => x.inc).map(x => ({ ...x, late: null }));   // the car does the braking: only talk about mistakes
      const worst = a.tips.find(x => x.loss > .08);
      lap.coach = a.tips.slice(0, 3).filter(x => x.loss > .05).map(x => this.tipText(x, a.ref));
      if (worst) this.later(() => this.coach(`🎧 Coach: ${this.tipText(worst, a.ref)}`, 6500), 2200);
    }
    if (valid && !ai && !pitLap && (!this.best || t < this.best)) {
      pb = true; this.best = t;
      localStorage.setItem(`pw-best-${this.track.id}`, t);
      $('#gBest').textContent = fmt(t);
    }
    // your fastest clean lap becomes the ghost (and the reference for the delta)
    if (valid && !ai && !pitLap && !lap.pen && (!this.ghost || t < this.ghost.t)) this.saveGhost(t);   // a ghost must have driven the time it shows
    // medals
    let medal = null, newMedal = false;
    if (valid && !ai && !pitLap) {
      const tg = this.lap === 1 ? this.targets.stand : this.targets.fly, r = tg.findIndex(x => t <= x);
      if (r >= 0) {
        medal = r; lap.medal = r;
        if (this.raceMedal == null || r < this.raceMedal) this.raceMedal = r;
        const won = getMedal(this.track.id, this.mode);
        if (won == null || r < won) { newMedal = true; localStorage.setItem(medalKey(this.track.id, this.mode), r); }
      }
    }
    const dTxt = vsGhost == null ? '' : ` · ${vsGhost < 0 ? '−' : '+'}${Math.abs(vsGhost).toFixed(3)}`;
    const tag = ai ? ' · AI LAP' : pitLap ? ' · PIT LAP' : !valid ? ' · DELETED' : newMedal ? ` · ${MEDALS[medal].icon} ${MEDALS[medal].name.toUpperCase()} MEDAL` : pb ? ' · PERSONAL BEST' : '';
    const col = !valid ? '#ff5a50' : newMedal ? MEDALS[medal].color : pb ? '#b48cff' : '#3dff7a';
    this.msg(`LAP ${this.lap} · ${fmt(t)}${dTxt}${tag}`, col, 2600);
    if (window.PW_Engine && PW_Engine.on) PW_Engine.rev('blip');
    this.lapStart = this.raceT; this.lapInvalid = false; this.lapPen = 0; this.offs = 0; this.aiLap = this.ai;
    this.rec = []; this.ersUsedLap = 0; this.lapExtra = 0; this.lapPit = false;
    this.newLapLog();
    if (this.lap >= this.totalLaps) return this.finish();
    this.lap++;
    this.syncTarget();
    if (this.boxReq) this.startPit();
  }
  /** pit stop at the line: the crew changes tyres (and the nose if it's damaged) */
  startPit() {
    const nose = this.dmg.L + this.dmg.R > .05;
    const stop = 2.2 + Math.random() * .6 + (nose ? 3.5 : 0);
    this.pitStop = { t: stop + PIT_LANE, total: stop, c: this.boxReq, nose };
    this.rev = false;
    this.lapPit = true; this.pits++;
    this.boxReq = null;
    this.msg(`PIT STOP · ${COMPOUNDS[this.pitStop.c].name.toUpperCase()}${nose ? ' + NEW NOSE' : ''}`, COMPOUNDS[this.pitStop.c].color, 1800);
  }
  finishPit() {
    const p = this.pitStop;
    this.tyre = { c: p.c, temp: COMPOUNDS[p.c].start, wear: 0 };
    this.compoundsUsed.add(p.c);
    if (p.nose) { this.dmg = { L: 0, R: 0 }; this.wingGone = false; if (this.fWing) { this.fWing.visible = true; this.fWing.rotation.set(0, 0, 0); } }
    this.msg(`GO GO GO · ${p.total.toFixed(1)} s STOP`, '#3dff7a', 1400);
    this.coach(`Pit stop: ${p.total.toFixed(1)} s stationary plus ${PIT_LANE} s in the pit lane. Fresh ${COMPOUNDS[p.c].name}s start cold: build temperature before you push.`, 6000);
    this.pitStop = null; this.noHit = 2.5;
  }
  finish() {
    this.state = 'done';
    const human = this.laps.filter(l => !l.ai);
    const validLaps = this.laps.filter(l => l.valid && !l.pit), bestLap = validLaps.length ? Math.min(...validLaps.map(l => l.t)) : null;
    const total = this.laps.reduce((a, l) => a + l.t, 0);
    const avg = (this.L * this.laps.length) / total * 3.6;
    const status = l => l.ai ? 'AI driven' : l.pit ? `🔧 pit stop · ${COMPOUNDS[l.tyre].name}s` : l.valid ? (l.medal != null ? MEDALS[l.medal].icon : '✓') + (l.pen ? ` +${l.pen}s` : '') : '✗ deleted';
    const rows = this.laps.map((l, i) => `<tr class="${l.t === bestLap ? 'best' : ''}"><td>Lap ${i + 1} <span class="gp-tyre" style="--tc:${COMPOUNDS[l.tyre].color}">${COMPOUNDS[l.tyre].short}</span></td><td>${fmt(l.t)}</td><td>${status(l)}</td></tr>`).join('');
    const rm = this.raceMedal, tg = this.targets;
    const medals = `
      <div class="gp-medal${rm != null ? ' won' : ''}" style="--mc:${rm != null ? MEDALS[rm].color : '#555'}">
        <i>${rm != null ? MEDALS[rm].icon : '🏁'}</i>
        <div><b>${rm != null ? `${MEDALS[rm].name} medal` : 'No medal this time'}</b>
        <small>${rm === 0 ? 'Top of the timesheet. Can you go even faster?' : rm != null ? `Next: ${MEDALS[rm - 1].icon} ${fmt(tg.fly[rm - 1])} on a flying lap` : `Bronze needs ${fmt(tg.fly[2])} on a flying lap (${fmt(tg.stand[2])} on lap 1)`}</small></div>
      </div>
      <div class="gp-targets">${MEDALS.map((m, r) => `<span class="${rm != null && rm <= r ? 'won' : ''}" style="--mc:${m.color}"><small>${m.name}</small>${m.icon} ${fmt(tg.fly[r])}</span>`).join('')}</div>`;
    // where you finished
    const R = this.rivals && this.rivals.result();
    const nth = n => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
    const order = R ? `<table class="gp-table gp-order">${R.list.map((q, i) => `<tr class="${q.you ? 'you' : ''}"><td><i style="--tc:${q.team.color}"></i>P${i + 1} ${q.team.name}${q.you ? ' (you)' : ''}</td><td>${i ? `+${(q.t - R.list[0].t).toFixed(1)} s` : fmt(q.t)}</td></tr>`).join('')}</table>` : '';
    // challenge
    let chal = '';
    const ch = this.challenge;
    if (ch && human.length) {
      const res = ch.check(this), ok = res === true;
      if (ok) { const d = chalDone(); d[ch.id] = Date.now(); localStorage.setItem('pw-challenges', JSON.stringify(d)); }
      chal = `<div class="gp-chal ${ok ? 'ok' : ''}"><b>${ok ? '✓ Challenge complete' : '✗ Challenge not complete'}: ${ch.title}</b><small>${ok ? 'Saved on the setup page.' : res}</small> <a href="index.html#${ch.lesson[0]}">📖 ${ch.lesson[1]}</a></div>`;
    }
    // coaching from the last lap with tips
    const tips = (human.filter(l => l.coach && l.coach.length).at(-1) || {}).coach || [];
    const coachHtml = tips.length ? `<div class="gp-coach"><b>🎧 Coach</b><ul>${tips.map(t => `<li>${t}</li>`).join('')}</ul></div>` : '';
    const notes = [
      this.penalty ? `⚠ Jump start: +${this.penalty}s added to lap 1.` : '',
      this.penTotal ? `⚠ Time penalties: +${this.penTotal}s (1 s for running off, 3 s for a reset, and the time gained plus 2 s for cutting a corner). These laps don't become your ghost.` : '',
      this.pits ? `🔧 ${this.pits} pit stop${this.pits > 1 ? 's' : ''}: pit laps don't count for medals, best laps or the ghost.` : '',
      this.wet ? '🌧 Wet race: medal targets assume full wet tyres; wet laps get their own ghost.' : '',
    ].filter(Boolean).map(n => `<p class="gp-note">${n}</p>`).join('');
    this.later(() => this.panel(`
      <div class="gp-flag"></div>
      <h3>${R ? (R.pos === 1 ? '🏆 YOU WON' : `YOU FINISHED ${nth(R.pos).toUpperCase()}`) : 'CHEQUERED FLAG'}</h3>
      <p>${this.track.gp} · ${this.team.full} · ${MODE_NAME[this.mode]}${this.wet ? ' · Wet' : ''}</p>
      ${chal}
      ${order}
      ${human.length ? medals : ''}
      <table class="gp-table">${rows}</table>
      ${coachHtml}
      <div class="gp-stats">
        <div><small>BEST LAP</small><b>${fmt(bestLap)}</b></div>
        <div><small>TOP SPEED</small><b>${Math.round(this.topSpeed * 3.6)} km/h</b></div>
        <div><small>AVG SPEED</small><b>${Math.round(avg)} km/h</b></div>
        <div><small>TRACK LIMITS</small><b>${this.limits}</b></div>
        <div><small>WALL CONTACT</small><b>${this.wallHits}</b></div>
        <div><small>TYRE WEAR</small><b>${Math.round(this.tyre.wear * 100)}% ${COMPOUNDS[this.tyre.c].short}</b></div>
      </div>
      ${notes}
      <p class="gp-note">Real-world lap record: <b>${this.track.rec}</b>. This sim runs the circuit on the real layout at ${Math.round(SCALE * 100)}% scale, with the tightest hairpins opened out a little, so times aren't directly comparable. Try to beat your own best.</p>
      <div class="gp-btns"><button class="btn btn-red" data-a="restart">Race again</button><button class="btn btn-ghost" data-a="replay">▶ Watch replay</button><button class="btn btn-ghost" data-a="exit">Change car / track</button></div>`), 1200);
  }

  /* ---------------- replay ---------------- */
  startReplay(from) {
    const B = this.replayBuf;
    if (B.length < 2) return;
    this.liveCar = this.car; this.liveIdx = [this.idx, this.prevIdx];
    this.car = { ...this.car };
    if (this.rivals) this.rivals.save();
    const t0 = B[0].t, t1 = B[B.length - 1].t;
    this.replayMode = { t: clamp(from, t0, t1), t0, t1, speed: 1, playing: true, cam: 0, tv: null, back: this.state === 'done' ? 'done' : 'pause' };
    $('#gPanel').classList.remove('show');
    overlay.classList.add('replaying');
    this.syncReplayBar();
    this.camSnap = true;
  }
  exitReplay(silent = false) {
    const r = this.replayMode; if (!r) return;
    this.replayMode = null;
    this.car = this.liveCar; [this.idx, this.prevIdx] = this.liveIdx;
    if (this.rivals) this.rivals.restore();
    overlay.classList.remove('replaying');
    this.camSnap = true;
    if (silent) return;
    if (r.back === 'done') this.panel(this.panelHtml); else this.pausePanel();
  }
  replayCtl(a, el) {
    const r = this.replayMode; if (!r) return;
    if (a === 'start') { r.t = r.t0; r.playing = true; }
    if (a === 'play') { if (r.t >= r.t1) r.t = r.t0; r.playing = !r.playing; }
    if (a === 'speed') r.speed = r.speed === 1 ? .5 : r.speed === .5 ? .25 : r.speed === .25 ? 2 : 1;
    if (a === 'cam') { r.cam = (r.cam + 1) % 4; this.camSnap = true; }
    if (a === 'seek') { r.t = lerp(r.t0, r.t1, +el.value / 1000); this.camSnap = true; }
    if (a === 'exit') return this.exitReplay();
    this.syncReplayBar();
  }
  syncReplayBar() {
    const r = this.replayMode, bar = $('#gReplay');
    $('[data-r=play]', bar).textContent = r.playing ? '❚❚' : '▶';
    $('[data-r=speed]', bar).textContent = `${r.speed}×`;
    $('[data-r=cam]', bar).textContent = ['TV cameras', 'Chase', 'Onboard', 'Helicopter'][r.cam];
  }
  tickReplay(dt) {
    const r = this.replayMode, B = this.replayBuf;
    if (r.playing) { r.t += dt * r.speed; if (r.t >= r.t1) { r.t = r.t1; r.playing = false; this.syncReplayBar(); } }
    let lo = 0, hi = B.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (B[m].t <= r.t) lo = m; else hi = m; }
    const a = B[lo], b = B[hi], u = b.t > a.t ? clamp((r.t - a.t) / (b.t - a.t), 0, 1) : 0, c = this.car;
    c.x = lerp(a.x, b.x, u); c.z = lerp(a.z, b.z, u); c.h = a.h + wrapAng(b.h - a.h) * u;
    c.v = lerp(a.v, b.v, u); c.steer = lerp(a.st, b.st, u); c.brk = lerp(a.br, b.br, u); c.thr = lerp(a.th, b.th, u); c.beta = 0;
    if (this.rivals && a.rv) this.rivals.show(a.rv, b.rv, u, b.t - a.t);
    this.locate();
    this.straightMode = c.v > 45 && c.thr > .9 && Math.abs(c.steer) < .12 && c.brk < .05;
    this.rpm = clamp(10600 + (c.v % 11) / 11 * 4400, 4000, 15000);
    $('#gReplay [data-r=seek]').value = Math.round((r.t - r.t0) / Math.max(.01, r.t1 - r.t0) * 1000);
  }
  recordReplay(dt) {
    this.replayAcc += dt;
    if (this.replayAcc < 1 / 30 || this.replayBuf.length > 30 * 60 * 15) return;
    this.replayAcc = 0;
    const c = this.car;
    this.replayBuf.push({ t: this.raceT, x: c.x, z: c.z, h: c.h, v: c.v, st: c.steer, br: c.brk, th: c.thr, rv: this.rivals ? this.rivals.snap() : null });
  }

  /* ---------------- photo mode ---------------- */
  startPhoto() {
    this.photo = { yaw: this.car.h + Math.PI * .8, pitch: .22, dist: 9, fov: 45, hud: false };
    $('#gPanel').classList.remove('show');
    overlay.classList.add('photo');
    $('#gPhoto [data-p=fov]').value = 45;
    $('#gPhoto [data-p=hud]').textContent = 'Show HUD';
  }
  exitPhoto(silent = false) {
    if (!this.photo) return;
    this.photo = null;
    overlay.classList.remove('photo', 'photo-hud');
    this.camSnap = true;
    if (!silent) this.pausePanel();
  }
  photoCtl(a, el) {
    const p = this.photo; if (!p) return;
    if (a === 'fov') p.fov = +el.value;
    if (a === 'hud') { p.hud = !p.hud; overlay.classList.toggle('photo-hud', p.hud); el.textContent = p.hud ? 'Hide HUD' : 'Show HUD'; }
    if (a === 'exit') this.exitPhoto();
    if (a === 'save') {
      this.renderer.render(this.scene, this.camera);          // the canvas keeps no copy, so draw it again first
      const link = document.createElement('a');
      link.download = `pitwall-${this.track.id}-${Date.now()}.png`;
      link.href = this.renderer.domElement.toDataURL('image/png');
      link.click();
      this.msg('PHOTO SAVED', '#fff', 900);
    }
  }

  /* ---------------- main loop ---------------- */
  loop(now) {
    this.raf = requestAnimationFrame(this.loop);
    if (this.ctxLost) { this.last = now; return; }
    const real = Math.max(0, now - this.last) / 1000;
    const dt = Math.min(.05, real);   // the first frame can be stamped before the game was ready
    this.last = now;
    // paused behind the menu: nothing moves, so stop drawing and let the phone rest
    const still = this.paused && !this.replayMode && !this.photo;
    const view = still ? `${this.host.clientWidth}x${this.host.clientHeight}` : '';
    if (view !== this.stillView) { this.stillView = view; this.stillN = 0; }
    if (still && ++this.stillN > 3) { this.perfT = this.perfF = 0; return; }
    this.pollPad();
    if (this.dead) return;
    if (this.replayMode) this.tickReplay(dt);
    else if (!this.paused) {
      const steps = 2;
      for (let s = 0; s < steps; s++) this.update(dt / steps);
    }
    this.updateVisuals(dt);
    this.renderer.render(this.scene, this.camera);
    this.renderMirror();
    if (real < .5) this.tuneResolution(real);
  }
  /** keep the game smooth: less sharp when the frame rate sags, sharper again when there is room */
  tuneResolution(real) {
    if (this.state === 'grid' || (!LITE && this.opt.gfx === 'high')) return;      // High was asked for: leave it alone. The first frames after loading are always uneven
    this.perfT = (this.perfT || 0) + real; this.perfF = (this.perfF || 0) + 1;
    if (this.perfT < 1) return;
    const fps = this.perfF / this.perfT, r = this.renderer, pr = r.getPixelRatio();
    this.perfT = this.perfF = 0;
    let to = pr;
    // phones: a sharp picture at 45 fps beats a blurry one at 60; below a pixel ratio of 1 only when it is really slow
    const low = LITE ? 42 : 52, floor = Math.min(this.maxPR, LITE && fps > 28 ? 1 : .75);
    this.perfBad = fps < low ? (this.perfBad || 0) + 1 : 0;
    // Auto on a computer: still slow at the least sharp picture? Use the next level down from the next race on
    if (!LITE && this.opt.gfx === 'auto') {
      this.perfLow = fps < 45 && pr <= Math.max(floor, .8) + .06 ? (this.perfLow || 0) + 1 : 0;
      if (this.perfLow === 5 && this.q.level !== 'low') { localStorage.setItem('pw-gfx-auto', this.q.level === 'high' ? 'medium' : 'low'); this.coach('Running slowly? The next race will use lighter graphics. You can also set <b>Graphics</b> on the setup page.', 6000); }
    }
    const was = this.dropped; this.dropped = null;
    if (this.holdRes > 0) this.holdRes--;
    if (was && fps < was.fps * 1.06) { to = was.pr; this.prCap = 0; this.holdRes = 20; }   // less sharp did not make it smoother: put it back for a while
    else if (this.perfBad >= (LITE ? 2 : 1) && pr > floor && !this.holdRes) { to = Math.max(floor, pr - .25); this.perfBad = 0; this.prCap = pr; this.perfOk = 0; this.dropped = { fps, pr }; }
    else if (fps > (LITE ? 54 : 57)) {   // go up only after ten smooth seconds, and never back to a sharpness that was too slow
      this.perfOk = (this.perfOk || 0) + 1;
      if (this.perfOk >= 10) { this.perfOk = 0; to = Math.min(pr + .125, this.maxPR, (this.prCap || 9) - .125); if (to < pr) to = pr; }
    } else this.perfOk = 0;
    if (Math.abs(to - pr) < .01) return;
    r.setPixelRatio(to); this.onResize();
    if (LITE) localStorage.setItem('pw-res2', to);
  }
  /** rear-view mirror: a second, small render looking backwards */
  renderMirror() {
    const show = this.mirrorOn && this.q.mirror && !this.replayMode && !this.photo && this.camMode !== 2 && this.state !== 'done';
    this.ui.mirror.classList.toggle('show', show);
    overlay.classList.toggle('mirror-on', show);
    if (!show) return;
    const T = this.T, r = this.renderer, c = this.car, el = this.ui.mirror;
    if (!this.mirrorCam) this.mirrorCam = new T.PerspectiveCamera(42, 4, .3, 1500);
    const m = this.mirrorCam, sx = Math.sin(c.h), sz = Math.cos(c.h), y = (this.carY || 0) + 1.1;
    m.position.set(c.x - sx * 3, y, c.z - sz * 3);             // just behind the rear wing: what the mirrors see
    m.lookAt(c.x - sx * 40, y - .9, c.z - sz * 40);
    const host = r.domElement.getBoundingClientRect(), b = el.getBoundingClientRect();
    const x = b.left - host.left + 3, w = b.width - 6, h = b.height - 6, top = b.top - host.top + 3;
    if (w < 10 || h < 10) return;
    m.aspect = w / h; m.updateProjectionMatrix();
    r.shadowMap.autoUpdate = false;
    r.setScissorTest(true);
    r.setScissor(x, host.height - top - h, w, h); r.setViewport(x, host.height - top - h, w, h);
    if (this.spray) this.spray.visible = false;                // it starts right in front of this camera and would hide everything
    r.render(this.scene, m);
    if (this.spray) this.spray.visible = true;
    r.setScissorTest(false);
    r.setViewport(0, 0, host.width, host.height);
    r.shadowMap.autoUpdate = !this.q.sparse;
  }
  locate() {
    const c = this.car, N = this.N;
    let best = Infinity, bi = this.idx;
    for (let d = -30; d <= 30; d++) {
      const i = (this.idx + d + N) % N, dd = (this.px[i] - c.x) ** 2 + (this.pz[i] - c.z) ** 2;
      if (dd < best) { best = dd; bi = i; }
    }
    if (best > 60 * 60) { // lost: full search
      for (let i = 0; i < N; i++) { const dd = (this.px[i] - c.x) ** 2 + (this.pz[i] - c.z) ** 2; if (dd < best) { best = dd; bi = i; } }
    }
    this.prevIdx = this.idx; this.idx = bi;
    this.lat = (c.x - this.px[bi]) * this.nx[bi] + (c.z - this.pz[bi]) * this.nz[bi];
  }
  /** grip from the tyres: compound and weather, temperature window, wear */
  tyreGrip() {
    const ty = this.tyre, C = COMPOUNDS[ty.c], [lo, hi] = C.win;
    const tf = clamp(1 - .006 * Math.max(0, lo - ty.temp) - .004 * Math.max(0, ty.temp - hi), .86, 1);
    const wf = 1 - .16 * Math.min(ty.wear, 1.4);              // steady loss: about half a second a lap on mediums, so a fresh set can pay for a stop
    return (this.wet ? C.wet : C.dry) * tf * wf;
  }

  /** Easy mode: follow the road for the driver, more firmly as the car nears the edge. The driver still picks the line */
  helpSteer(u) {
    const c = this.car, i = this.idx, j = (i + 4 + Math.round(c.v * .32 / this.ds)) % this.N, lim = this.halfW - 2, mh = c.h - c.beta;
    const to = clamp(this.lat, -lim, lim) * .96;               // keep the side of the road you are on
    const ang = wrapAng(Math.atan2(this.px[j] + this.nx[j] * to - c.x, this.pz[j] + this.nz[j] * to - c.z) - mh);
    if (Math.abs(ang) > 1.2) return u;                         // facing the wrong way: all yours
    const road = clamp(ang * 3.2 * lerp(.5, .075, clamp(c.v / 75, 0, 1)) / (this.maxSteer || .5), -1, 1);
    const soon = this.lat + (Math.sin(mh) * this.nx[i] + Math.cos(mh) * this.nz[i]) * c.v * .6;   // where you will be in 0.6 s
    const edge = clamp((Math.abs(soon) - (this.halfW - 3.5)) / 2.5, 0, 1);
    const leftN = Math.cos(mh) * this.nx[i] - Math.sin(mh) * this.nz[i];                          // does steering left move you towards +lat?
    // steering towards an edge you are about to cross: eased off a little there, but never taken away
    const out = u * leftN * soon > 0 ? .5 * clamp((Math.abs(soon) - (this.halfW - 1)) / 2.5, 0, 1) : 0;
    return clamp(road * (HELP[0] + HELP[1] * edge) + u * (1 - out), -1, 1);
  }

  /* ---------------- physics ---------------- */
  update(dt) {
    const c = this.car, k = this.keys, N = this.N;
    if (this.state === 'grid') {
      this.cd += dt;
      const lit = clamp(Math.floor((this.cd - .8) / .8) + 1, 0, 5);
      if (this.cd < this.cdOut) {
        if (lit !== this.litShown) { this.litShown = lit; $$('#gLights .light-col').forEach((col, i) => col.classList.toggle('on', i < lit)); }
        this.lightMats.forEach((m, i) => m.emissiveIntensity = i < lit ? 4 : 0);
        if (lit > 0 && (k.up || this.pad.thr > .2) && !this.jump && !this.ai && this.easy) { this.jump = true; this.msg('WAIT FOR THE LIGHTS', '#ffd400', 1400); }
        else if (lit > 0 && (k.up || this.pad.thr > .2) && !this.jump && !this.ai) { this.jump = true; this.penalty = 5; this.msg('JUMP START · +5s PENALTY', '#ffd400', 2000); }
      } else {
        this.state = 'race'; this.litShown = -1;
        $$('#gLights .light-col').forEach(col => col.classList.remove('on'));
        this.lightMats.forEach(m => m.emissiveIntensity = 0);
        this.later(() => $('#gLights').classList.remove('show'), 600);
        this.msg('GO GO GO!', '#3dff7a', 1200);
        if (this.audio) this.audio.launch();
      }
      c.thr = approach(c.thr, Math.max(k.up ? 1 : 0, this.pad.thr), dt * 6);
      this.rpm = 6500 + c.thr * 6500;
      return;
    }
    const racing = this.state === 'race';
    // ---- pit stop: the car waits while the crew works; the clock keeps running
    if (this.pitStop) {
      this.pitStop.t -= dt; this.raceT += dt;
      c.v = 0; c.thr = 0; c.brk = 1; this.rpm = 5200; this.deploy = 0;
      if (this.pitStop.t <= 0) this.finishPit();
      if (this.rivals) this.rivals.tick(dt);
      return;
    }
    // ---- inputs
    const pad = this.pad, digital = (k.left ? 1 : 0) - (k.right ? 1 : 0);
    let thrIn = racing ? Math.max(k.up ? 1 : 0, pad.thr) : 0, brkIn = racing ? Math.max(k.down ? 1 : 0, pad.brk) : .35;
    let steerIn = !racing ? 0 : digital ? digital * (this.steerAmt || 1) : pad.steer || this.tiltSteer();
    const analog = !digital && !this.ai;
    this.locate();
    const absLat = Math.abs(this.lat), i = this.idx;
    if (this.ai && racing) this.aiLap = true;
    if (this.ai && racing) {
      if (k.up || k.down || k.left || k.right || pad.thr > .2 || pad.brk > .2 || Math.abs(pad.steer) > .3) { this.ai = false; this.msg('YOU HAVE CONTROL', '#3dff7a', 1400); }
      else { // follow a point further down the centreline
        const j = (i + 4 + Math.round(c.v * .32 / this.ds)) % N;
        const want = Math.atan2(this.px[j] - c.x, this.pz[j] - c.z);
        steerIn = clamp(wrapAng(want - (c.h - c.beta)) * 3.2 * lerp(.5, .075, clamp(c.v / 75, 0, 1)) / (this.maxSteer || .5), -1, 1);
        thrIn = 1;
      }
    }
    if (this.easy && racing && !this.ai && !this.spinning && !this.rev && c.v > 4) steerIn = this.helpSteer(steerIn);
    const kerbHere = this.kerb[i];
    const surface = absLat <= this.halfW ? 'road' : (absLat <= this.halfW + this.kerbW && kerbHere) ? 'kerb' : (kerbHere ? 'gravel' : 'grass');
    const onRoad = surface === 'road' || surface === 'kerb';
    const tGrip = this.tyreGrip();
    const surfMu = { road: 1, kerb: this.wet ? .72 : .92, grass: this.wet ? .4 : .55, gravel: .4 }[surface];
    const mu = surfMu * modeMu(this.mode) * tGrip;
    const extraDrag = { road: 0, kerb: 0, grass: .3, gravel: .85 }[surface];
    const assist = this.rookie || (this.ai && this.aiAssist !== false);   // stability help: rookies and the AI demo driver
    // ---- AI demo driver, and Easy mode: look ahead for the tightest corner and brake for it
    if ((this.ai || this.easy) && racing && c.v > 15) {
      const look = c.v * c.v / (2 * 30) + 30, steps = Math.ceil(look / this.ds);
      let kmax = 0;
      for (let j = 2; j <= steps; j++) kmax = Math.max(kmax, Math.abs(this.k[(i + j) % N]));
      const denom = kmax - .0023 * mu;
      const vt = denom > 0 ? Math.sqrt(9.81 * 1.7 * mu / denom) * (this.ai ? .92 : .88 * (1 - .15 * Math.min(1, this.dmg.L + this.dmg.R))) : Infinity;
      if (c.v > vt) { brkIn = Math.max(brkIn, clamp((c.v - vt) / 6, .35, 1)); thrIn = 0; }
      if (c.slip > .4) thrIn = 0;           // the front is washing out: lift
    }
    // ---- reverse: stopped and still holding the brake. Gas (or letting go) ends it
    if (racing && !this.ai && !this.spinning) {
      if (!this.rev) { this.revT = brkIn > .5 && thrIn < .1 && c.v < .5 ? this.revT + dt : 0; if (this.revT > .35) { this.rev = true; c.beta = c.slip = 0; } }
      else if (c.v > -.25 && (thrIn > .1 || brkIn < .1)) { this.rev = false; this.revT = 0; c.v = 0; }
    } else if (this.rev) { this.rev = false; this.revT = 0; c.v = Math.max(0, c.v); }
    if (this.spinning) thrIn = 0;            // no drive in a spin, so holding the gas can't keep it going
    c.thr = approach(c.thr, this.rev ? brkIn * .5 : thrIn, dt * 6);
    c.brk = approach(c.brk, this.rev ? thrIn : brkIn, dt * 9);
    c.steer = approach(c.steer, steerIn, dt * (this.ai ? (steerIn ? WHEEL.ai : 5.5) : !steerIn ? WHEEL.back : analog ? WHEEL.analog : WHEEL.key));
    // traction control for rookies and the AI: ease the throttle when the rear starts to slide
    if (assist && Math.abs(c.beta) > .05 && c.thr > .35) c.thr = Math.max(.35, c.thr - dt * 5);
    // ---- active aero: straight mode when flat out and not turning
    this.straightMode = racing && c.v > 45 && c.thr > .9 && Math.abs(c.steer) < .12 && c.brk < .05 && Math.abs(c.beta) < .05;
    // ---- ERS: deploy by mode (Shift = full boost in any mode), harvest under braking and lift
    const em = ERS_MODES[this.ersMode].id;
    let deploy = 0, drain = 0, harvest = 0, clip = 0;
    if (racing && c.ers > 0 && !this.rev) {
      if ((k.boost || pad.boost) && c.thr > .5) { deploy = 3.2; drain = .22; }
      else if (em === 'overtake' && c.thr > .5) { deploy = 2.6; drain = .17; }
      else if (em === 'balanced' && c.thr > .9 && c.v > 25) { deploy = 1.1; drain = .055; }
    }
    if (racing) {
      harvest = c.brk * c.v / 90 * .35 * (em === 'harvest' ? 1.35 : 1);
      if (c.thr < .1 && c.v > 20) harvest += .025;
      if (em === 'harvest' && c.thr > .9 && c.v > 70 && !deploy) { harvest += .05; clip = .9; }   // "super-clipping" at the end of straights
    }
    c.ers = clamp(c.ers - drain * dt + harvest * dt, 0, 1);
    this.ersUsedLap += drain * dt;
    this.deploy = deploy; this.harvesting = harvest > .03; this.boosting = deploy >= 3;
    let latReq = 0, base = 1, mh = c.h;
    if (this.rev) {
      c.v = approach(c.v, thrIn > .1 ? 0 : -7 * brkIn, dt * (thrIn > .1 ? 14 : 5));
      this.maxSteer = .45;
      const yaw = this.yaw = c.v / 3.6 * Math.tan(c.steer * .45);
      c.h += yaw * dt; mh = c.h; this.ax = 0;
    } else {
      // ---- longitudinal
      this.tow = this.rivals ? this.rivals.towFor(c) : 0;       // slipstream behind another car
      const drive = c.thr * Math.max(3, 15.5 - c.v * .105) * (onRoad ? 1 : .75) * (this.wet ? .9 : 1) + deploy - clip;
      let a = drive - (this.straightMode ? .00062 : .00074) * (1 - .3 * this.tow) * c.v * c.v - (c.v > .5 ? .35 : 0) - extraDrag * c.v;
      a -= c.brk * (34 + .0013 * c.v * c.v) * Math.min(1, mu + .1);
      const slope = (this.ty[(i + 1) % N] - this.ty[(i - 1 + N) % N]) / (2 * this.ds);
      a -= 9.81 * slope * Math.sign(Math.sin(c.h) * this.tx[i] + Math.cos(c.h) * this.tz[i]);   // hills and bridges
      c.v = Math.max(0, c.v + a * dt);
      this.ax = lerp(this.ax, a, 1 - Math.exp(-dt * 8));
      // ---- lateral: bicycle model with separate front and rear grip
      const dmgSum = Math.min(1, this.dmg.L + this.dmg.R);
      const bias = (this.dmg.L - this.dmg.R) * .16;            // a damaged wing pulls the car to that side
      base = mu * (9.81 * 1.7 + .0023 * c.v * c.v * (onRoad ? 1 : .3) * (1 - .3 * dmgSum));
      const ls = clamp(-this.ax / 25, -.3, .45);               // load moves forward under braking, back under power
      const bf = c.brk * (assist ? .4 : .65);                 // a braking tyre has less left for cornering: ease off the pedal to turn
      const fGrip = base * TURN_GRIP * (1 + .45 * ls) * (this.wingGone ? .7 : 1 - .22 * dmgSum) * Math.sqrt(1 - bf * bf);
      // full lock asks for just over what the front tyres can give at this speed: the whole
      // range of a key, thumb or stick is usable, and holding it on scrubs only a little
      const maxSteer = this.maxSteer = Math.min(.5, Math.atan(STEER_OVER * fGrip * 3.6 / Math.max(1, c.v * c.v)));
      let yaw = c.v / 3.6 * Math.tan(clamp(c.steer + bias, -1, 1) * maxSteer);
      const u = clamp(Math.max(0, drive) / (base * (assist ? .95 : .98)), 0, .95);   // rear tyres also have to put the power down
      const rGrip = base * TURN_GRIP * (1 - .45 * ls) * (assist ? 1.08 : 1) * Math.sqrt(1 - u * u);
      latReq = Math.abs(c.v * yaw);
      if (latReq > fGrip && c.v > 1) {                         // understeer: the front washes out
        yaw *= fGrip / latReq;
        c.slip = Math.min(1, (latReq / fGrip - 1) / .3);
        c.v = Math.max(0, c.v - (latReq - fGrip) * .1 * dt);
        latReq = fGrip;
      } else c.slip *= .9;
      // oversteer: past the rear's limit the back steps out (body slip angle beta); countersteer to catch it
      const over = latReq - rGrip;
      let betaRate = over > 0 && c.v > 8 ? Math.sign(yaw) * over / Math.max(c.v, 12) * (assist ? .9 : 1.6) : 0;
      const counter = c.steer && Math.sign(c.steer) !== Math.sign(c.beta) ? Math.abs(c.steer) : 0;
      betaRate -= c.beta * ((over > 0 ? .5 - .9 * u : 2.2) + 3.2 * counter + (assist ? 1.6 : 0));   // staying on the power keeps the slide growing
      if (this.spinning) betaRate = Math.sign(c.beta || 1) * 3.6;
      c.beta += betaRate * dt;
      if (!this.spinning && Math.abs(c.beta) > (assist ? 1.2 : .85) && c.v > 10) {
        this.spinning = true; this.spinT = 0; this.msg('SPIN!', '#ff5a50', 1200); this.lapInc.push([this.idx, 'spin']); this.buzz(120, .7);
      }
      if (this.spinning) {
        c.v *= Math.exp(-dt * 2.2); this.spinT += dt;
        if (c.v < 3 || this.spinT > 2.5) { this.spinning = false; c.beta = 0; c.v = Math.min(c.v, 3); }
      } else c.v = Math.max(0, c.v - Math.abs(c.beta) * c.v * .5 * dt);   // sliding scrubs speed
      c.slip = Math.max(c.slip, Math.min(1, Math.abs(c.beta) * 2.5));
      this.yaw = yaw;
      c.h += (yaw + betaRate) * dt;
      mh = c.h - c.beta;                                       // the car travels where it's going, not where it points
    }
    c.x += Math.sin(mh) * c.v * dt;
    c.z += Math.cos(mh) * c.v * dt;
    // ---- tyres: temperature and wear
    {
      const ty = this.tyre, C = COMPOUNDS[ty.c], amb = this.wet ? 14 : 30;
      const usage = clamp(latReq / Math.max(1, base * TURN_GRIP), 0, 1.3) + c.brk * .8 + Math.abs(c.beta) * 1.5;
      // lock-ups: hard braking on low grip (cold or worn tyres, wet, grass)
      const lockNow = c.brk > .85 && c.v > 20 ? clamp((1 - mu) * 2.5 + (this.wet ? .15 : 0), 0, 1) * (c.brk - .85) / .15 : 0;
      const heat = 7 * usage + 3.4 * c.v / 90 + (c.v > 5 ? 5 * c.slip : 0) + 9 * lockNow;
      const cool = ((ty.temp - amb) * .045 + Math.max(0, ty.temp - C.win[1]) * .14) * (1 + c.v / 70) * (this.wet ? 2.2 : 1);   // a hot tyre sheds heat faster, so it comes back if you ease off
      ty.temp = Math.min(150, ty.temp + (heat - cool) * dt);
      if (racing) ty.wear += C.wear * (.1 + usage * .35 + c.slip * .6 + lockNow + clamp((ty.temp - C.win[1]) / 40, 0, .6)) * dt;
      this.lock = lockNow;
    }
    // ---- barriers
    const side = this.lat > 0 ? 0 : 1, lim = this.wo(i, this.lat > 0 ? 1 : -1) - 1.1;
    if (absLat > lim && !this.wallGap[side][i]) {
      const s = Math.sign(this.lat), push = absLat - lim;
      c.x -= this.nx[i] * s * push; c.z -= this.nz[i] * s * push;
      const rel = wrapAng(mh - this.heading(i)), into = Math.abs(Math.sin(rel)), v0 = Math.abs(c.v);
      if (!this.wallHit) {
        this.wallHit = true; this.wallHits++; this.lapInc.push([i, 'wall']);
        // a brush along the wall costs a little speed; the more head-on, the more speed and wing it takes
        const sev = clamp((v0 - 10) / 40, 0, .8) * (.1 + into * 1.5);
        c.v *= .9 * (1 - .8 * into); this.shake = Math.min(1, .3 + into * 2); c.beta *= .3;
        if (!this.rev) c.h += wrapAng(this.heading(i) - c.h) * .4;
        if (sev > .08) this.damageWing(this.lat > 0 ? 'R' : 'L', sev);
        else if (v0 > 3) this.msg('CONTACT!', '#ff5a50', 900);
        if (v0 > 3) { if (this.audio) this.audio.thud(); this.buzz(40 + 160 * Math.min(1, into * 2), .4 + .6 * into); }
      } else c.v = approach(c.v, 0, (v0 * into * 6 + 4) * dt);   // scraping along it, or pushing against it
    } else this.wallHit = false;
    // ---- track limits: one second for running off, the time gained and more for a short cut, the lap for doing it too often
    if (racing) {
      if ((surface === 'grass' || surface === 'gravel') && absLat > this.halfW + this.kerbW + .6) {
        if (!this.offTrack) {
          this.offTrack = { i, d: 0, t: 0 }; this.limits++; this.offs++; this.lapInc.push([i, 'off']);
          if (this.easy) this.msg('OFF THE TRACK', '#ffd400', 1000);
          else if (this.offs > OFFS_MAX) { this.lapInvalid = true; this.msg('TRACK LIMITS · LAP DELETED', '#ff5a50', 1400); }
          else { this.addPen(1); this.msg('TRACK LIMITS · +1 s', '#ffd400', 1400); }
        }
      } else if (this.offTrack && absLat < this.halfW) this.endOff();
      if (this.offTrack) { this.offTrack.d += Math.abs(c.v) * dt; this.offTrack.t += dt; }
    }
    if (surface === 'kerb' && c.v > 12) { this.kerbT -= dt; if (this.kerbT <= 0) { this.kerbT = .12; this.buzz(18, .25); } }
    if (surface === 'kerb' && c.v > 12) this.shake = Math.max(this.shake, .25);
    if (surface === 'gravel' && c.v > 8) this.shake = Math.max(this.shake, .45);
    // ---- lap logic
    if (racing) {
      this.raceT += dt;
      this.topSpeed = Math.max(this.topSpeed, c.v);
      const p = this.prevIdx, n = this.idx;
      if (n > N * .45 && n < N * .55) this.halfway = true;
      this.logLap();
      if (p > N * .8 && n < N * .2) { if (this.halfway) this.completeLap(); this.halfway = false; }
      if (this.state === 'race') { this.recordGhost(); this.recordReplay(dt); }
      const fwdDot = Math.sin(c.h) * this.tx[n] + Math.cos(c.h) * this.tz[n];
      if (fwdDot < -.4 && c.v > 5 && !this.wrongShown && !this.spinning) { this.wrongShown = true; this.msg('WRONG WAY', '#ffd400', 1500); this.later(() => this.wrongShown = false, 2500); }
      // braking cue (driving aids): you are faster than the reference can stop for
      if (this.aids === 'full' && !this.ai) {
        // the braking needed to make the next apexes, against what the brakes can do at this speed
        let need = 0;
        for (const cn of this.corners) {
          const d = ((cn.apex - i + N) % N) * this.ds, vt = cn.vMin * 1.03;
          if (d > 450 || d < 5 || c.v <= vt) continue;
          need = Math.max(need, (c.v * c.v - vt * vt) / (2 * d));
        }
        this.cue = need > (34 + .0013 * c.v * c.v) * Math.min(1, mu) * .62;
      } else this.cue = false;
    }
    // ---- opponents
    this.noHit = Math.max(0, this.noHit - dt);
    if (this.rivals) this.rivals.tick(dt);
    // ---- rpm / gear
    const gears = [0, 20, 30, 40, 50, 60, 71, 82];
    let g = 1; for (let q = 1; q < gears.length; q++) if (c.v > gears[q]) g = q + 1;
    const newGear = this.rev ? 'R' : c.v < .5 && !c.thr ? 'N' : g;
    if (this.audio && typeof newGear === 'number' && typeof this.gear === 'number' && newGear !== this.gear) {
      this.audio.shift(newGear > this.gear);
      if (newGear < this.gear && c.thr < .3 && c.v > 25) this.audio.pops(2 + (Math.random() * 3 | 0));
    }
    // exhaust crackle on a sharp lift at speed
    this.popT -= dt;
    if (this.audio && this.lastThr > .9 && c.thr < .5 && c.v > 40 && this.popT <= 0) { this.audio.pops(3); this.popT = .7; }
    this.lastThr = c.thr;
    this.gear = newGear;
    this.surface = surface;
    const lo = gears[g - 1], hi = gears[g] || 100;
    this.rpm = g === 1 ? 5500 + Math.abs(c.v) / 20 * 9000 : 10600 + (c.v - lo) / (hi - lo) * 4400;
    this.rpm = clamp(this.rpm, 4000, 15000);
  }
  addPen(t) { this.lapPen += t; this.penTotal += t; }
  /** back on the road (or reset): was it a short cut? Compare the lap distance gained with the distance driven.
      A cut costs the time it gained, rounded up, plus CUT_PEN. Returns the seconds added */
  endOff() {
    const o = this.offTrack; if (!o) return 0;
    this.offTrack = null;
    const adv = ((this.idx - o.i + this.N) % this.N) * this.ds;
    if (adv >= this.L / 2 || adv - o.d <= 12) return 0;
    const rt = this.refT, ref = rt[this.idx] - rt[o.i] + (this.idx < o.i ? rt[this.N] : 0);   // a good lap's time for the part skipped
    const pen = CUT_PEN + Math.ceil(Math.max(ref - o.t, (adv - o.d) / Math.max(20, o.d / Math.max(o.t, .01))));
    this.addPen(pen);
    this.msg(`CORNER CUT · +${pen} s`, '#ff5a50', 1800);
    return pen;
  }
  damageWing(side, sev) {
    if (this.wingGone) return this.msg('CONTACT!', '#ff5a50', 900);   // nothing left to break until a new nose is fitted
    if (this.easy) sev *= .4;
    const d = this.dmg, was = d.L + d.R;
    d[side] = Math.min(1, d[side] + sev);
    const tot = d.L + d.R;
    if (tot > .9 && !this.wingGone) {
      this.wingGone = true;
      if (this.fWing) this.fWing.visible = false;
      const last = this.lap >= this.totalLaps;             // no pit stop left to fix it
      this.msg(last ? 'FRONT WING GONE' : 'FRONT WING GONE · BOX FOR A NEW NOSE', '#ff5a50', 2200);
      if (!last) this.coach(`No front wing: much less grip at the front. ${overlay.classList.contains('touch') ? 'Tap <b>BOX</b>' : 'Press <b>B</b>'} to box at the end of the lap for a new nose.`, 6000);
    } else this.msg(`FRONT WING DAMAGE · ${Math.min(100, Math.round(tot * 100))}%`, '#ff8a3d', 1500);
    this.spawnDebris(side, Math.min(5, 1 + Math.round((tot - was) * 8)));
  }
  spawnDebris(side, n) {
    const T = this.T, c = this.car, sx = Math.sin(c.h), sz = Math.cos(c.h), s = side === 'R' ? -1 : 1;
    if (!this.debrisMat) { this.debrisMat = new T.MeshStandardMaterial({ color: 0x15151a, roughness: .5 }); this.debrisGeo = new T.BoxGeometry(.32, .03, .18); }
    for (let k = 0; k < n; k++) {
      const m = new T.Mesh(this.debrisGeo, this.debrisMat);
      m.position.set(c.x + sx * 2.5 + sz * s * .7, (this.carY || 0) + .3, c.z + sz * 2.5 - sx * s * .7);
      this.scene.add(m);
      this.debris.push({ m, vx: sx * c.v * .6 + (Math.random() - .5) * 6 + sz * s * 3, vy: 3 + Math.random() * 4, vz: sz * c.v * .6 + (Math.random() - .5) * 6 - sx * s * 3, life: 3, r: Math.random() * 10 });
    }
  }

  /* ---------------- visuals, camera, HUD ---------------- */
  /** HUD elements, looked up once */
  get ui() {
    if (this._ui) return this._ui;
    const ids = ['gSpeed', 'gGear', 'gThr', 'gBrk', 'gErs', 'gAero', 'gLap', 'gTime', 'gDelta', 'gErsMode', 'gTyre', 'gDmg', 'gBoxCall', 'gCue', 'gChal', 'gMirror', 'gPos'];
    const u = this._ui = {};
    ids.forEach(id => u[id.slice(1, 2).toLowerCase() + id.slice(2)] = $('#' + id));
    u.leds = $$('#gLeds i'); u.tyreI = $('i', u.tyre); u.tyreTemp = $('.g-ttemp', u.tyre); u.tyreWear = $('.g-twear', u.tyre);
    u.last = {};
    return u;
  }
  /** write text/style only when it changed */
  set(key, el, val, fn) { if (this.ui.last[key] === val) return; this.ui.last[key] = val; fn(el, val); }
  updateVisuals(dt) {
    // a phone can rotate without a (correct) resize event: compare the real size every frame
    const vw = this.host.clientWidth, vh = this.host.clientHeight;
    if (vw !== this.viewW || vh !== this.viewH) this.onResize();
    const T = this.T, c = this.car, g = this.carGroup, u = this.ui;
    // stand on the road: height under each axle, so all four tyres touch it on hills and crests too
    const zF = this.wheels[0].pivot.position.z, zR = this.wheels[2].pivot.position.z, yF = this.roadY(zF), yR = this.roadY(zR);
    const tilt = Math.atan((yF - yR) / (zF - zR)), cy = this.carY = yR - zR * (yF - yR) / (zF - zR);
    const onKerb = Math.abs(this.lat || 0) > this.halfW - .8 && Math.abs(this.lat || 0) < this.halfW + this.kerbW && this.kerb[this.idx || 0];
    // the body leans, dives and shivers over the bumps; the wheels stay down
    const roll = clamp(-(this.yaw || 0) * c.v * .0016, -.035, .035), dive = clamp(c.brk * .012 - c.thr * .006, -.02, .02);
    const run = c.spin * .36, rough = onKerb ? .012 : this.surface && this.surface !== 'road' ? .016 : .003;
    const bump = (Math.sin(run * 1.7) + Math.sin(run * 2.9 + 1)) * .5 * rough * clamp(c.v / 40, 0, 1), lift = onKerb ? .035 : .014;
    g.position.set(c.x, cy + lift + bump, c.z);
    g.rotation.order = 'YXZ';
    g.rotation.y = c.h + c.steer * c.slip * .18;
    g.rotation.z = roll;
    g.rotation.x = dive - tilt;
    this.wheels.forEach(w => { const o = w.pivot.position; if (w.y0 == null) w.y0 = o.y; o.y = w.y0 - o.x * roll + o.z * dive - bump; });
    const maxSteer = this.maxSteer || .5;
    c.spin += c.v * dt / .36;
    this.wheels.forEach(w => { w.spin.rotation.x = c.spin; if (w.front) w.pivot.rotation.y = c.steer * maxSteer * 1.4; });
    if (this.flapRel) this.rFlap.rotation.x = lerp(this.rFlap.rotation.x, this.straightMode ? .42 : 0, .15); // model: flap opens up from rest
    else {
      this.rFlap.rotation.x = lerp(this.rFlap.rotation.x, this.straightMode ? .02 : .32, .15);
      this.fFlap.rotation.x = lerp(this.fFlap.rotation.x, this.straightMode ? -.08 : -.28, .15);
    }
    // damaged wing droops and twists towards the broken side
    if (this.fWing && this.dmg) { const d = this.dmg; this.fWing.rotation.set((d.L + d.R) * .12, 0, (d.R - d.L) * .22); }
    // debris
    if (this.debris && this.debris.length) {
      this.debris = this.debris.filter(p => {
        p.life -= dt;
        if (p.life <= 0) { this.scene.remove(p.m); return false; }
        const gy = this.groundAt ? this.groundAt(p.m.position.x, p.m.position.z) : 0;
        p.vy -= 9.81 * dt; p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
        if (p.m.position.y < Math.max(gy, cy) + .02) { p.m.position.y = Math.max(gy, cy) + .02; p.vy *= -.3; p.vx *= .6; p.vz *= .6; }
        p.m.rotation.x += p.r * dt; p.m.rotation.y += p.r * .7 * dt;
        return true;
      });
    }
    if (this.world) this.world.tick(dt);
    if (this.steerWheel) this.steerWheel.rotation.z = lerp(this.steerWheel.rotation.z, -c.steer * 1.6, .3);
    // brake lights; in the rain the rear light stays flashing, as the rules require
    this.contact.position.set(c.x, cy + (onKerb ? .085 : .06), c.z); this.contact.rotation.set(-tilt, g.rotation.y, 0);
    this.tickSkids();
    this.rearLight.emissiveIntensity = (c.brk > .1 || this.state === 'grid' || this.wet) ? (Math.floor(performance.now() / 120) % 2 ? 4 : 0) : 0;
    // sun follows car so shadows stay crisp
    // (centred ahead of the car, and moved in whole shadow pixels so edges don't shimmer)
    const ahead = this.shHalf * .5, sx = c.x + Math.sin(c.h) * ahead, sz = c.z + Math.cos(c.h) * ahead, st = this.sun.target.position;
    if (!this.q.sparse || !this.shDrawn || Math.hypot(sx - st.x, sz - st.z) > 14) {
      st.set(sx, cy, sz);
      for (const ax of [this.sunR, this.sunU]) { const a = st.dot(ax); st.addScaledVector(ax, Math.round(a / this.shTexel) * this.shTexel - a); }
      this.sun.position.copy(st).addScaledVector(this.sunDir, 300);
      if (this.q.sparse) this.renderer.shadowMap.needsUpdate = this.shDrawn = true;
    }
    // camera
    const cam = this.camera, f = 1 - Math.exp(-dt * 5);
    this.camH += wrapAng(c.h - this.camH) * (this.camSnap ? 1 : f);
    const fx = Math.sin(this.camH), fz = Math.cos(this.camH);
    this.shake *= Math.pow(.9, dt * 60);
    const sh = this.shake * .12, jx = (Math.random() - .5) * sh, jy = (Math.random() - .5) * sh;
    const hx = Math.sin(c.h), hz = Math.cos(c.h);
    let fov = 62, mode = this.camMode;
    if (this.replayMode) mode = ['tv', 0, 1, 2][this.replayMode.cam];
    if (this.photo) mode = 'photo';
    const cockpit = mode === 3;
    (this.helmetParts || []).forEach(o => o.visible = !cockpit);
    if (this.camOverride) {   // debug camera: game.camOverride = { pos: [x,y,z], at: [x,y,z], fov }
      const o = this.camOverride; cam.position.set(...o.pos); cam.lookAt(...o.at); fov = o.fov || 60;
    } else if (mode === 'photo') {
      const p = this.photo, cp = Math.cos(p.pitch);
      cam.position.set(c.x + Math.sin(p.yaw) * cp * p.dist, cy + .6 + Math.sin(p.pitch) * p.dist, c.z + Math.cos(p.yaw) * cp * p.dist);
      cam.lookAt(c.x, cy + .5, c.z);
      fov = p.fov;
      cam.fov = fov; cam.updateProjectionMatrix();
    } else if (mode === 'tv') {
      // the nearest trackside camera, with a little stickiness so it doesn't flick between two
      const r = this.replayMode, d2 = q => (q.x - c.x) ** 2 + (q.z - c.z) ** 2;
      let best = r.tv; this.tvCams.forEach(q => { if (!best || d2(q) < d2(best) * .6) best = q; });
      if (best !== r.tv) { r.tv = best; this.camSnap = true; }
      const q = r.tv || { x: c.x + 20, y: cy + 5, z: c.z };
      const gy = this.groundAt ? this.groundAt(q.x, q.z) : 0;
      cam.position.set(q.x, Math.max(q.y, gy + 3), q.z);
      cam.lookAt(c.x, cy + .6, c.z);
      fov = clamp(2 * Math.atan(7 / Math.sqrt(d2(q))) * 180 / Math.PI, 5, 55);
      cam.fov = fov; cam.updateProjectionMatrix();
    } else if (mode === 0) {
      const back = 7.2 + c.v * .012; // pull back slightly with speed
      this.camY = this.camY == null || this.camSnap ? cy : lerp(this.camY, cy, 1 - Math.exp(-dt * 7.7));
      cam.position.set(c.x - fx * back + jx, 2.5 + this.camY + jy, c.z - fz * back);
      cam.lookAt(c.x + fx * 5, (overlay.classList.contains('touch') ? 1 : .55) + cy, c.z + fz * 5);   // desktop: car sits higher, clear of the dash
      fov = 60 + c.v * .16;
    } else if (mode === 1 || mode === 3) {
      const tc = cockpit ? this.cockpit : (this.tcam || { y: 1.18, z: -.55 });
      const ahead = this.yAt((this.idx + Math.round(25 / this.ds)) % this.N);
      cam.position.set(c.x + hx * tc.z + jx * .5, tc.y + cy + jy * .5, c.z + hz * tc.z);
      cam.lookAt(c.x + hx * 25, (cockpit ? .75 : .9) + ahead, c.z + hz * 25);
      fov = (cockpit ? 72 : 66) + c.v * .12;
    } else {
      const tgt = new T.Vector3(c.x - fx * 34, cy + 38, c.z - fz * 34);
      this.camSnap ? cam.position.copy(tgt) : cam.position.lerp(tgt, 1 - Math.exp(-dt * 3));
      cam.lookAt(c.x + fx * 10, cy, c.z + fz * 10);
      fov = 55;
    }
    this.camSnap = false;
    if (!this.q.log) { const near = mode === 1 || mode === 3 ? .2 : 1; if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); } }
    // upright phone: widen the view so the road ahead still fits across the narrow screen
    if (cam.aspect < 1 && typeof mode === 'number' && !this.camOverride) fov = Math.max(fov, 2 * Math.atan(.5 / cam.aspect) * 180 / Math.PI);
    if (Math.abs(cam.fov - fov) > .05) { cam.fov = lerp(cam.fov, fov, 1 - Math.exp(-dt * 6.3)); cam.updateProjectionMatrix(); }
    this.tickWeather(dt);
    this.tickNightLights();
    // HUD (written only when a value changes; phones refresh it 15 times a second)
    this.hudT = (this.hudT || 0) + dt;
    if (!LITE || this.hudT >= .066 || !dt) { this.hudT = 0; this.updateHud(); }
    this.updateGhost();
    if (this.rivals) this.rivals.draw();
    // live delta to the reference lap, ten times a second so it can be read
    this.deltaT += dt;
    if (this.deltaT >= .1) {
      this.deltaT = 0;
      const el = u.delta, ref = this.state === 'race' && !this.pitStop && !this.lapPit ? this.refTimeAt(this.progress()) : null;
      if (ref == null) el.classList.remove('show');
      else {
        const d = this.raceT - this.lapStart - ref;
        el.textContent = `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`;
        el.classList.toggle('ahead', d < 0);
        el.classList.add('show');
      }
    }
    // engine sound
    const quiet = this.paused && !this.replayMode;
    if (this.audio) {
      if (!quiet) this.audio.update({ rival: this.rivals && this.state !== 'grid' ? this.rivals.sound() : null, rpm: this.rpm || 4000, thr: c.thr, v: Math.abs(c.v), slip: c.slip, lock: this.lock || 0, surface: this.surface || 'road', state: this.state, deploy: this.replayMode ? 0 : this.deploy, harvest: !this.replayMode && this.harvesting, wet: this.wet });
    } else {
      const E = window.PW_Engine; // synth fallback if the recordings couldn't load
      if (E && E.on && !quiet) E.drive(this.rpm || 4000, .05 + c.thr * .09);
    }
  }

  updateHud() {
    const c = this.car, u = this.ui;
    const txt = (el, v) => { el.textContent = v; };
    this.set('speed', u.speed, Math.round(Math.abs(c.v) * 3.6), txt);
    this.set('gear', u.gear, this.gear || 'N', txt);
    this.set('thr', u.thr, Math.round(c.thr * 50), (el, v) => el.style.height = v * 2 + '%');
    this.set('brk', u.brk, Math.round(c.brk * 50), (el, v) => el.style.height = v * 2 + '%');
    this.set('ers', u.ers, Math.round(c.ers * 200), (el, v) => el.style.width = v / 2 + '%');
    this.set('ersB', u.ers, !!this.boosting, (el, v) => el.classList.toggle('boost', v));
    this.set('ersM', u.ersMode, `${ERS_MODES[this.ersMode].name}${this.harvesting ? ' ↓' : this.deploy ? ' ↑' : ''}`, txt);
    this.set('aero', u.aero, this.tow > .15 ? 2 : this.straightMode ? 1 : 0, (el, v) => { el.textContent = ['CORNER MODE', 'STRAIGHT MODE', 'SLIPSTREAM'][v]; el.classList.toggle('on', !!v); });
    if (this.rivals && this.state !== 'done') this.set('pos', u.pos, `${this.rivals.position()}/${this.rivals.cars.length + 1}`, txt);
    const lit = Math.round(clamp((this.rpm - 10000) / 5000, 0, 1) * 15);
    const flash = lit >= 15 && Math.floor(performance.now() / 80) % 2;
    this.set('leds', null, flash ? -1 : lit, (el, v) => u.leds.forEach((l, j) => l.classList.toggle('on', j < v)));
    this.set('lap', u.lap, `${Math.min(this.lap, this.totalLaps)}/${this.totalLaps}`, txt);
    const lt = this.state === 'race' ? this.raceT - this.lapStart + this.lapExtra + this.lapPen : (this.state === 'done' ? (this.laps.at(-1) || {}).t || 0 : 0);
    this.set('time', u.time, fmt(lt), txt);
    this.set('inv', u.time, this.lapInvalid && this.state === 'race', (el, v) => el.classList.toggle('invalid', v));
    // tyres
    const ty = this.tyre, C = COMPOUNDS[ty.c], [lo, hi] = C.win;
    this.set('tyC', u.tyreI, ty.c, (el, v) => { el.textContent = v; el.style.setProperty('--tc', COMPOUNDS[v].color); });
    this.set('tyT', u.tyreTemp, Math.round(ty.temp), (el, v) => { el.textContent = `${v}°`; el.className = 'g-ttemp ' + (v < lo ? 'cold' : v > hi ? 'hot' : 'ok'); });
    this.set('tyW', u.tyreWear, Math.round(ty.wear * 100), (el, v) => { el.textContent = `${v}% worn`; el.classList.toggle('bad', v > 75); });
    const dm = this.dmg ? Math.round((this.dmg.L + this.dmg.R) * 100) : 0;
    this.set('dmg', u.dmg, this.wingGone ? 'gone' : dm, (el, v) => { el.textContent = v === 'gone' ? 'FRONT WING GONE' : v ? `WING DAMAGE ${Math.min(100, v)}%` : ''; el.classList.toggle('show', !!v); });
    const box = this.pitStop ? `PIT · ${Math.max(0, this.pitStop.t).toFixed(1)}s` : this.boxReq ? `BOX · ${COMPOUNDS[this.boxReq].short}` : '';
    this.set('box', u.boxCall, box, (el, v) => { el.textContent = v; el.classList.toggle('show', !!v); });
    this.set('cue', u.cue, !!this.cue && !this.replayMode, (el, v) => el.classList.toggle('show', v));
    if (this.challenge) this.set('chal', u.chal, `🎯 ${this.challenge.title} · ${this.challenge.live(this)}`, txt);
    this.drawMap();
  }

  destroy() {
    if (this.dead) return;
    this.dead = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.msgT); clearTimeout(this.coachT);
    this.timers.forEach(clearTimeout); this.timers = [];
    if (this.ac) this.ac.abort();
    if (this.ro) this.ro.disconnect();
    overlay.classList.remove('replaying', 'photo', 'photo-hud', 'mirror-on', 'tilt', 'racing');
    ['gPosBox', 'gCoach', 'gCue', 'gChal', 'gMirror', 'gDmg', 'gBoxCall'].forEach(id => $('#' + id).classList.remove('show'));
    if (window.PW_Engine && PW_Engine.nodes) PW_Engine.vol(0, .2);
    if (this.audio) this.audio.destroy();
    if (!this.scene) return;               // cancelled before anything was drawn
    this.scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) [].concat(o.material).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    $('#gPanel').classList.remove('show');
    $('#gLights').classList.remove('show');
  }
}
})();
