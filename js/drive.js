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
const CAR_URL = 'models/f1-2022.glb';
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
const sel = JSON.parse(localStorage.getItem('pw-drive') || 'null') || { track: 0, team: 0, laps: 3, mode: 'rookie', cam: 0 };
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
    <svg viewBox="-6 -6 112 112"><path d="${miniPath(t.pts)}"/></svg>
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
  sel[k] = k === 'mode' ? v : +v;
  syncSetup();
})));

function syncSetup() {
  localStorage.setItem('pw-drive', JSON.stringify(sel));
  const t = TRACKS[sel.track], team = TEAMS[sel.team];
  $$('.ds-track').forEach(b => b.classList.toggle('active', +b.dataset.i === sel.track));
  $$('.ds-car').forEach(b => b.classList.toggle('active', +b.dataset.i === sel.team));
  $$('.ds-seg').forEach(seg => $$('button', seg).forEach(b => b.classList.toggle('active', String(sel[seg.dataset.opt]) === b.dataset.v)));
  $('#dspPath').setAttribute('d', miniPath(t.pts));
  $('.ds-preview').style.setProperty('--tc', team.color);
  paintSvg($('#dspCar'), team);
  $('#dspTeam').textContent = team.full;
  $('#dspTrack').textContent = t.gp;
  $('#dspMeta').textContent = `${t.circuit} · ${t.turns} corners · ${sel.laps} lap${sel.laps > 1 ? 's' : ''}${NIGHT.includes(t.id) ? ' · Night race' : ''}`;
  $('#dspBest').textContent = fmt(+localStorage.getItem(bestKey()) || null);
  $('#dsModeNote').innerHTML = sel.mode === 'rookie'
    ? '<b>Rookie:</b> a little extra tyre grip to forgive mistakes. You still do all the braking and steering.'
    : '<b>Pro:</b> real-world grip levels. Miss a braking point and you\'re in the gravel.';
}
syncSetup();


/* =========================================================
   GAME AUDIO — real F1 recordings (Wikimedia Commons, CC BY-SA 3.0,
   by Edvvc). Seamless loops are cut from them at load time and
   pitch-shifted with the engine revs.
   ========================================================= */
const AUDIO_FILES = { v10: 'audio/engine-v10.mp3', v8: 'audio/engine-v8.mp3', tyre: 'audio/tyres-burnout.mp3', start: 'audio/race-start.mp3' };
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
      idle: makeLoop(ctx, raw.v8, 1.0, 2.4, .3),      // Williams FW32 V8 sitting on the line
      high: makeLoop(ctx, raw.v10, 18.3, 1.0, .2),    // Red Bull RB1 V10 at full chat
      tyre: makeLoop(ctx, raw.tyre, 18.1, 1.4, .25),  // Toro Rosso STR1 burnout squeal
      grid: makeLoop(ctx, raw.start, .4, 5.4, .6),    // Goodwood ambience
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
    s.start(t, 15.6, 7); this.srcs.push(s); this.nodes.push(g);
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
let game = null;
$('#dsStart').addEventListener('click', () => startGame(false));
$('#dsDemo').addEventListener('click', () => startGame(true));

async function startGame(ai) {
  overlay.classList.add('open');
  document.body.classList.add('in-game');
  document.body.style.overflow = 'hidden';
  $('#gPanel').classList.remove('show');
  const ld = $('#gLoading');
  ld.classList.add('show');
  $('span', ld).textContent = 'BUILDING CIRCUIT…';
  const audioP = loadAudio(); // start inside the click so the browser allows sound
  let T, bank;
  let car = null;
  try {
    [T, bank] = await Promise.all([loadThree(), audioP]);
    $('span', ld).textContent = 'ROLLING THE CAR OUT…';
    car = await loadCarModel(T);
  }
  catch (e) {
    $('span', ld).innerHTML = 'Could not load the 3D engine. Check your internet connection.<br><button class="btn btn-ghost" id="gFailClose">Back</button>';
    $('#gFailClose').addEventListener('click', closeGame);
    return;
  }
  await new Promise(r => setTimeout(r, 40));
  if (game) game.destroy();
  try { game = new Game(T, { ...sel, ai }, bank, car); window.__pwGame = game; }
  catch (e) {
    console.error(e);
    $('span', ld).innerHTML = 'Your browser could not start WebGL.<br><button class="btn btn-ghost" id="gFailClose">Back</button>';
    $('#gFailClose').addEventListener('click', closeGame);
    return;
  }
  ld.classList.remove('show');
}
function closeGame() {
  if (game) { game.destroy(); game = null; }
  overlay.classList.remove('open');
  document.body.classList.remove('in-game');
  document.body.style.overflow = '';
  $('#gLoading').classList.remove('show');
  syncSetup();
}

/* LEDs on the dash */
$('#gLeds').innerHTML = Array.from({ length: 15 }, (_, i) => `<i class="${i < 5 ? 'g' : i < 10 ? 'r' : 'b'}"></i>`).join('');

/* =========================================================
   THE GAME
   ========================================================= */
class Game {
  constructor(T, opt, bank, carModel) {
    this.T = T;
    this.carModel = carModel;
    this.audio = bank ? new GameAudio(bank) : null;
    this.track = TRACKS[opt.track];
    this.team = TEAMS[opt.team];
    this.totalLaps = opt.laps;
    this.rookie = opt.mode === 'rookie';
    this.camMode = opt.cam;
    this.ai = this.aiStart = !!opt.ai;
    this.night = NIGHT.includes(this.track.id);
    this.desert = DESERT.includes(this.track.id);
    this.env = (window.PW_WORLD && PW_WORLD.env(this.track.id)) || {};
    this.keys = {};
    this.timers = [];
    this.initRenderer();
    this.initWorld();
    this.initTrack();
    this.initTrackMeshes();
    this.initScenery();
    this.initCar();
    if (window.PW_WORLD) { try { this.world = PW_WORLD.build(this); } catch (e) { console.warn('World build failed:', e); } }
    this.initMinimap();
    this.bind();
    this.restart();
    this.last = performance.now();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  /* ---------------- renderer, sky, light ---------------- */
  initRenderer() {
    const T = this.T, host = $('#gCanvas');
    const r = this.renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true });   // big landscapes: no far-off flicker
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
    r.setSize(host.clientWidth, host.clientHeight);
    r.shadowMap.enabled = true;
    r.shadowMap.type = T.PCFSoftShadowMap;
    r.toneMapping = T.ACESFilmicToneMapping;
    r.toneMappingExposure = this.night ? 1.15 : 1.0;
    r.outputColorSpace = T.SRGBColorSpace;
    host.appendChild(r.domElement);
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(65, host.clientWidth / host.clientHeight, 0.1, 4000);
    this.onResize = () => {
      const w = host.clientWidth, h = host.clientHeight;
      r.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    };
    addEventListener('resize', this.onResize);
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
    const P = (window.PW_WORLD && PW_WORLD.sky(this.track.id)) || null;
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
    if (this.night) { // stars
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
    const hemi = new T.HemisphereLight(P ? P.hemi[0] : this.night ? 0x6677aa : 0xe6f2ff, sandy ? 0x9a7b4f : gType === 'urban' ? 0x5c5e63 : 0x41622c, P ? P.hemi[1] : this.night ? .9 : 1.05);
    sc.add(hemi);
    const sun = this.sun = new T.DirectionalLight(P ? P.sun : this.night ? 0xe8efff : 0xfff0d8, P ? P.sunI : this.night ? 2.0 : 2.8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sh = sun.shadow.camera; sh.left = sh.bottom = -45; sh.right = sh.top = 45; sh.near = 1; sh.far = 300;
    sun.shadow.bias = -0.0004;
    sc.add(sun, sun.target);
    // ground
    const ground = this.tex(512, 512, (c, w, h) => {
      if (gType === 'desert') this.noise(c, w, h, '#c9a56c', 26000, ['#b8925a', '#d8b680', '#a8844e', '#e0c08c']);
      else if (gType === 'dunes') { this.noise(c, w, h, '#d9c69a', 22000, ['#cdb98a', '#e4d4ab', '#c2ad7c']); for (let i = 0; i < 900; i++) { c.fillStyle = Math.random() < .5 ? '#7d8a4a' : '#93a05a'; c.fillRect(Math.random() * w, Math.random() * h, 3, 3); } }
      else if (gType === 'dry') { this.noise(c, w, h, '#8d8f4e', 26000, ['#7f8344', '#a09a5c', '#6f7a3c', '#b0a46a']); }
      else if (gType === 'urban') {
        this.noise(c, w, h, '#8b8c90', 20000, ['#7f8084', '#96979b', '#85868a']);
        c.strokeStyle = 'rgba(60,60,64,.35)'; c.lineWidth = 2;
        for (let k = 0; k <= 8; k++) { c.beginPath(); c.moveTo(k * w / 8, 0); c.lineTo(k * w / 8, h); c.moveTo(0, k * h / 8); c.lineTo(w, k * h / 8); c.stroke(); }
      } else {
        this.noise(c, w, h, gType === 'park' ? '#467a2e' : '#3f6d2a', 26000, ['#36612a', '#4a7a32', '#335a24', '#56843a']);
        c.fillStyle = 'rgba(255,255,255,.035)'; c.fillRect(0, 0, w, h / 2); // mowing stripes
      }
    }, gType === 'urban' ? 400 : 260, gType === 'urban' ? 400 : 260);
    const gm = new T.Mesh(new T.PlaneGeometry(8000, 8000), new T.MeshStandardMaterial({ map: ground, roughness: 1, color: this.night ? (gType === 'urban' ? 0x3c4049 : 0x6a6a70) : 0xffffff }));
    gm.rotation.x = -Math.PI / 2; gm.position.y = -0.06; gm.receiveShadow = true;
    sc.add(gm);
  }

  /* ---------------- track geometry ---------------- */
  initTrack() {
    const T = this.T, tr = this.track;
    let raw = tr.pts.map(([x, y]) => new T.Vector3(x - 50, 0, y - 50));
    const L0 = new T.CatmullRomCurve3(raw, true, 'centripetal').getLength();
    const S = tr.len * 1000 * SCALE / L0;
    raw = raw.map(p => p.multiplyScalar(S));
    this.S = S;            // metres per map unit (world.js anchors scenery to the map's control points)
    const curve = new T.CatmullRomCurve3(raw, true, 'centripetal');
    const L = curve.getLength(), N = Math.max(400, Math.round(L / 3));
    const pts = curve.getSpacedPoints(N);
    Object.assign(this, { N, L, ds: L / N, halfW: 7.5, kerbW: 1.8, wallOff: 7.5 + 12 });
    const px = this.px = new Float32Array(N), pz = this.pz = new Float32Array(N);
    const tx = this.tx = new Float32Array(N), tz = this.tz = new Float32Array(N);
    const nx = this.nx = new Float32Array(N), nz = this.nz = new Float32Array(N);
    const k = this.k = new Float32Array(N);
    for (let i = 0; i < N; i++) { px[i] = pts[i].x; pz[i] = pts[i].z; }
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N, b = (i + 1) % N;
      const dx = px[b] - px[a], dz = pz[b] - pz[a], l = Math.hypot(dx, dz) || 1;
      tx[i] = dx / l; tz[i] = dz / l; nx[i] = -tz[i]; nz[i] = tx[i];
    }
    for (let i = 0; i < N; i++) {
      const a = (i - 3 + N) % N, b = (i + 3) % N;
      k[i] = Math.atan2(tx[a] * tz[b] - tz[a] * tx[b], tx[a] * tx[b] + tz[a] * tz[b]) / (6 * this.ds);
    }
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
  /** Where the track crosses itself (Suzuka's figure-8), lift one branch onto a real bridge. */
  initElevation() {
    const { N, px, pz, halfW, k } = this, ds = this.ds;
    const py = this.py = new Float32Array(N);
    // street circuits: barriers right at the edge of the kerbs, no gravel traps
    this.wallOffA = new Float32Array(N).fill(this.env.fence ? halfW + this.kerbW + 3 : this.wallOff);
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
    const H = 8.5, ramp = Math.round(130 / ds);
    pairs.forEach(({ a, b }) => {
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
        py[i] = Math.max(py[i], H * t);
      }
      this.bridges.push({ up, low, half, ramp });
    });
    // elevated road: narrow concrete-walled carriageway, no gravel
    for (let i = 0; i < N; i++) if (py[i] > .25) this.wallOffA[i] = halfW + this.kerbW + 1.4;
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
  yAt(i, t = 0) { const N = this.N; return lerp(this.py[i], this.py[(i + 1) % N], t); }
  /** true if any centreline point (index further than `win` from i, or any point if win < 0) lies within r */
  nearTrack(x, z, r, i = 0, win = -1, y = null) {
    const c = this.cell, cx = Math.floor(x / c), cz = Math.floor(z / c), R = Math.ceil(r / c), N = this.N;
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
      const arr = this.grid.get(`${cx + a},${cz + b}`); if (!arr) continue;
      for (const j of arr) {
        if (win >= 0) { let d = Math.abs(j - i); d = Math.min(d, N - d); if (d <= win) continue; }
        if (y !== null && this.py && Math.abs(this.py[j] - y) > 3.5) continue;   // a bridge above/below doesn't count
        if (Math.hypot(this.px[j] - x, this.pz[j] - z) < r) return true;
      }
    }
    return false;
  }
  heading(i) { return Math.atan2(this.tx[i], this.tz[i]); }

  flatRibbon(a, b, y, mask, colorFn, vLen = 30) {
    const T = this.T, { N, px, pz, nx, nz, ds, py } = this, pos = [], uv = [], col = [], nor = [];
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
    const T = this.T, { N, px, pz, nx, nz, py } = this, pos = [], col = [], nor = [];
    const fo = typeof off === 'function' ? off : () => off, s = Math.sign(fo(0)) || 1;
    for (let i = 0; i < N; i++) {
      if (mask && !mask(i)) continue;
      const j = (i + 1) % N, oi = fo(i), oj = fo(j);
      const yi = fromGround ? -0.05 : py[i], yj = fromGround ? -0.05 : py[j];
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
    const asphalt = this.tex(512, 512, (c, w, h) => {
      this.noise(c, w, h, '#47494f', 30000, ['#3c3e44', '#55575d', '#404248', '#5e6066', '#35373c'], 2);
      c.fillStyle = 'rgba(0,0,0,.16)'; c.fillRect(w * .3, 0, w * .12, h); c.fillRect(w * .58, 0, w * .12, h); // rubbered-in line
      c.fillStyle = '#efefef'; c.fillRect(0, 0, 12, h); c.fillRect(w - 12, 0, 12, h);                       // white edge lines
    });
    const road = new T.Mesh(this.flatRibbon(-halfW, halfW, 0.02, null, null, 30),
      new T.MeshStandardMaterial({ map: asphalt, roughness: .88, side: T.DoubleSide }));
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
    [[halfW + kerbW, i => this.wallOffA[i] - .5], [i => -this.wallOffA[i] + .5, -halfW - kerbW]].forEach(([a, b]) => {
      const m = new T.Mesh(this.flatRibbon(a, b, 0.01, runoff, null, 12), gravMat); m.receiveShadow = true; sc.add(m);
    });
    // elevated sections and tunnel: tarmac run-off up to the wall
    const narrow = i => this.wallOffA[i] < this.wallOff - .1;
    const apron = new T.MeshStandardMaterial({ color: 0x5b5d63, roughness: .95, side: T.DoubleSide });
    [[halfW + kerbW, i => this.wallOffA[i]], [i => -this.wallOffA[i], -halfW - kerbW]].forEach(([a, b]) => {
      const m = new T.Mesh(this.flatRibbon(a, b, 0.015, i => narrow(i) && !this.kerb[i] || narrow(i), null, 12), apron); m.receiveShadow = true; sc.add(m);
    });
    // barriers with advertising-board colours; dropped where they'd cut across another part of the track
    const pal = [0xf2f2f2, 0xd01010, 0x13162a, 0xffcc00, new T.Color(this.team.color).getHex()].map(c => new T.Color(c));
    const wallCol = i => pal[Math.floor(i * ds / 15) % pal.length];
    const wallMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .7, side: T.DoubleSide });
    this.wallGap = [new Uint8Array(N), new Uint8Array(N)];
    const concreteCol = new T.Color(0xc9cbd0), street = /Street/.test(this.track.type);
    [1, -1].forEach((sg, si) => {
      const off = i => sg * this.wallOffA[i];
      for (let i = 0; i < N; i++) {
        const x = this.px[i] + this.nx[i] * off(i), z = this.pz[i] + this.nz[i] * off(i);
        this.wallGap[si][i] = this.nearTrack(x, z, halfW + 5, i, 2, this.py[i]) ? 1 : 0;
      }
      const m = new T.Mesh(this.wallRibbon(off, 1.15, i => !this.wallGap[si][i], i => (street || narrow(i)) && Math.floor(i * ds / 15) % 3 ? concreteCol : wallCol(i)), wallMat);
      m.castShadow = true; m.receiveShadow = true; sc.add(m);
    });
    this.initBridges();
    // start / finish line
    const chq = this.tex(128, 32, (c, w, h) => {
      for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { c.fillStyle = (x + y) % 2 ? '#111' : '#fff'; c.fillRect(x * 8, y * 8, 8, 8); }
    });
    const line = new T.Mesh(new T.PlaneGeometry(halfW * 2, 2.2), new T.MeshStandardMaterial({ map: chq, roughness: .7 }));
    line.rotation.set(-Math.PI / 2, this.heading(0), 0, 'YXZ');
    line.position.set(this.px[0], 0.035, this.pz[0]);
    line.receiveShadow = true; sc.add(line);
    // grid boxes
    const gridMat = new T.MeshBasicMaterial({ color: 0xffffff });
    for (let s = 0; s < 6; s++) {
      const i = (N - 6 - s * 3) % N, side = s % 2 ? 2.8 : -2.8;
      const b = new T.Mesh(new T.PlaneGeometry(2.4, .25), gridMat);
      b.rotation.set(-Math.PI / 2, this.heading(i), 0, 'YXZ');
      b.position.set(this.px[i] + this.nx[i] * side, 0.035, this.pz[i] + this.nz[i] * side);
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
        const o = sg * (this.wallOffA[i] + .35), x = this.px[i] + this.nx[i] * o, z = this.pz[i] + this.nz[i] * o;
        return !(py[i] > 4 && this.nearTrack(x, z, this.wallOff + 3, i, 40, 0));
      };
      const m = new T.Mesh(this.wallRibbon(i => sg * (this.wallOffA[i] + .35), 1.15, skirt, () => new T.Color(0xb4b6bb), true), new T.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: T.DoubleSide }));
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
        if (!this.nearTrack(x, z, this.wallOff + 1.5, i, 40, 0)) spots.push([x, z, py[i] - 1.3]);
      }
    }
    spots.forEach(([x, z, h]) => { const p = new T.Mesh(pg, conc); p.scale.y = h; p.position.set(x, h / 2, z); p.castShadow = true; p.receiveShadow = true; sc.add(p); });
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
    const roofMat = new T.MeshStandardMaterial({ color: 0xeeeeee, roughness: .5, metalness: .3 });
    const standAt = (i, side) => {
      const off = side * (halfW + 17);
      for (const d of [-5, 0, 5]) if (!clear((i + d + N) % N, off, halfW + 6) || !clear((i + d + N) % N, off + side * 14, halfW + 6)) return;
      const g = new T.Group(), dir = -side; // local -X points away from track on the right side
      for (let t = 0; t < 5; t++) {
        const tier = new T.Mesh(new T.BoxGeometry(3.4, 1.4 + t * 1.5, 30), concrete);
        tier.position.set(dir * t * 3.2, (1.4 + t * 1.5) / 2, 0); tier.castShadow = tier.receiveShadow = true; g.add(tier);
        const fans = new T.Mesh(new T.PlaneGeometry(30, 1.3), crowdMat);
        fans.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        fans.position.set(dir * t * 3.2 - dir * 1.71, 1.4 + t * 1.5 + .55, 0); g.add(fans);
      }
      const roof = new T.Mesh(new T.BoxGeometry(17, .3, 31), roofMat); roof.position.set(dir * 6.5, 12.5, 0); roof.castShadow = true; g.add(roof);
      [-14, 14].forEach(z => { const p = new T.Mesh(new T.BoxGeometry(.4, 12.5, .4), roofMat); p.position.set(dir * 13.5, 6.25, z); g.add(p); });
      place(g, i, off);
    };
    for (let s = 0; s < 5; s++) standAt((14 + s * 11) % N, 1);
    for (let s = 0; s < 3; s++) standAt((N - 40 - s * 11) % N, 1);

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
    const pitI = 20, pitOff = -(halfW + 24);
    let pitOk = true;
    for (const d of [-20, -10, 0, 10, 20]) if (!clear((pitI + d) % N, pitOff, halfW + 8)) pitOk = false;
    if (pitOk) {
      const pit = new T.Group();
      const b = new T.Mesh(new T.BoxGeometry(14, 8, 110), pitMats); b.position.set(7, 4, 0); b.castShadow = b.receiveShadow = true;
      pit.add(b);
      const lane = new T.Mesh(new T.PlaneGeometry(10, 110), new T.MeshStandardMaterial({ color: 0x5a5c62, roughness: .9 }));
      lane.rotation.x = -Math.PI / 2; lane.position.set(-5, .015, 0); lane.receiveShadow = true; pit.add(lane);
      place(pit, pitI, pitOff);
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
    const boardG = new T.BoxGeometry(1.3, 1.7, .12);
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
        const g = new T.Group(); b.position.y = 1.25; g.add(b);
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
      const pts = [];
      for (let i = 0; i < N; i += 22) {
        const off = (i / 22) % 2 ? this.wallOff + 2 : -this.wallOff - 2;
        const x = this.px[i] + this.nx[i] * off, z = this.pz[i] + this.nz[i] * off;
        if (!this.nearTrack(x, z, halfW + 3, i, 30)) pts.push([x, z]);
      }
      const poles = new T.InstancedMesh(new T.CylinderGeometry(.2, .3, 16, 6), new T.MeshStandardMaterial({ color: 0x44464e }), pts.length);
      const heads = new T.InstancedMesh(new T.BoxGeometry(2.6, .7, 1.2), new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6dd, emissiveIntensity: 2.5 }), pts.length);
      pts.forEach(([x, z], i) => {
        m.compose(v.set(x, 8, z), q, s.set(1, 1, 1)); poles.setMatrixAt(i, m);
        m.compose(v.set(x, 16.2, z), q, s); heads.setMatrixAt(i, m);
      });
      sc.add(poles, heads);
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

  /* ---------------- the car ---------------- */
  initCar() {
    if (this.carModel) { try { this.initModelCar(); return; } catch (e) { console.warn('Model car failed, using the simple car:', e); } }
    this.flapRel = false;
    const T = this.T, team = this.team;
    const paint = new T.MeshStandardMaterial({ color: new T.Color(team.color), metalness: .45, roughness: .3 });
    const paint2 = new T.MeshStandardMaterial({ color: new T.Color(team.color2), metalness: .3, roughness: .35 });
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
    add(new T.BoxGeometry(.2, .05, .1), new T.MeshStandardMaterial({ color: 0x050505, metalness: .9, roughness: .1 }), 0, .76, .0);
    void helmet;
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
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.carGroup = g;
    this.scene.add(g);
  }

  /** the realistic Sketchfab model, painted in the selected team's colours */
  initModelCar() {
    const T = this.T, team = this.team, { parts } = this.carModel;
    const paint = new T.MeshPhysicalMaterial({ color: new T.Color(team.color), metalness: .35, roughness: .32, clearcoat: .8, clearcoatRoughness: .15 });
    const paint2 = new T.MeshPhysicalMaterial({ color: new T.Color(team.color2), metalness: .3, roughness: .35, clearcoat: .6, clearcoatRoughness: .2 });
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
      inner.traverse(o => { if (o.isMesh) o.castShadow = false; }); // 100k-triangle tyres: skip the shadow pass, the body shadow covers them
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
    // everything else is static bodywork
    const skip = new Set([...WHEEL_NODES, 'steering_21', 'Cylinder003_22', 'Cylinder004_23', 'flap']);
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
    this.carGroup = g;
    this.scene.add(g);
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
    this.mapImg = off; this.mapCtx = cv.getContext('2d');
    $('#gTrackName').innerHTML = `<b>${this.track.gp}</b>${this.track.circuit}`;
  }
  drawMap() {
    const c = this.mapCtx, s = c.canvas.width;
    c.clearRect(0, 0, s, s);
    c.drawImage(this.mapImg, 0, 0);
    const [x, y] = this.mapXY(this.car.x, this.car.z);
    c.fillStyle = this.team.color; c.shadowColor = this.team.color; c.shadowBlur = 12;
    c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill();
    c.shadowBlur = 0; c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
  }

  /* ---------------- input ---------------- */
  bind() {
    const map = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Space: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ShiftLeft: 'boost', ShiftRight: 'boost', KeyE: 'boost' };
    this.onKey = e => {
      const down = e.type === 'keydown';
      if (map[e.code]) { this.keys[map[e.code]] = down; e.preventDefault(); }
      if (!down) return;
      if (e.code === 'KeyC') this.cycleCam();
      if (e.code === 'KeyM') this.toggleSound();
      if (e.code === 'KeyR' && this.state === 'race') this.respawn();
      if (e.code === 'Escape' || e.code === 'KeyP') this.togglePause();
    };
    addEventListener('keydown', this.onKey);
    addEventListener('keyup', this.onKey);
    this.onBlur = () => { this.keys = {}; if (this.state === 'race' && !this.paused) this.togglePause(); };
    addEventListener('blur', this.onBlur);
    this.touchHandlers = [];
    $$('#gTouch button').forEach(b => {
      const k = b.dataset.k;
      const on = e => { e.preventDefault(); this.keys[k] = true; b.classList.add('on'); };
      const off = () => { this.keys[k] = false; b.classList.remove('on'); };
      const evs = [['pointerdown', on], ['pointerup', off], ['pointerleave', off], ['pointercancel', off]];
      evs.forEach(([ev, fn]) => b.addEventListener(ev, fn));
      this.touchHandlers.push([b, evs]);
    });
    this.onCamBtn = () => this.cycleCam();
    this.onPauseBtn = () => this.togglePause();
    $('#gCam').addEventListener('click', this.onCamBtn);
    $('#gPauseBtn').addEventListener('click', this.onPauseBtn);
    this.onSoundBtn = () => this.toggleSound();
    $('#gSound').addEventListener('click', this.onSoundBtn);
    this.syncSoundBtn();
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
    this.camMode = (this.camMode + 1) % 3;
    this.msg(['CHASE CAM', 'T-CAM', 'HELICOPTER'][this.camMode], '#fff', 900);
    this.camSnap = true;
  }

  /* ---------------- race flow ---------------- */
  restart() {
    const N = this.N, i = (N - 7) % N;
    this.car = { x: this.px[i] - this.nx[i] * 2.8, z: this.pz[i] - this.nz[i] * 2.8, h: this.heading(i), v: 0, thr: 0, brk: 0, steer: 0, slip: 0, ers: 1, spin: 0 };
    this.idx = i; this.prevIdx = i;
    this.camH = this.car.h; this.camSnap = true;
    this.state = 'grid'; this.cd = 0; this.cdOut = 4.6 + Math.random() * 1.4;
    this.raceT = 0; this.lapStart = 0; this.lap = 1; this.laps = [];
    this.halfway = false; this.lapInvalid = false; this.offTrack = false; this.limits = 0;
    this.jump = false; this.penalty = 0; this.topSpeed = 0; this.shake = 0; this.wallHit = false;
    this.best = +localStorage.getItem(`pw-best-${this.track.id}`) || null;
    this.paused = false;
    this.ai = this.aiLap = this.aiStart;
    $('#gPanel').classList.remove('show');
    $('#gLights').classList.add('show');
    $$('#gLights .light-col').forEach(c => c.classList.remove('on'));
    this.lightMats.forEach(m => m.emissiveIntensity = 0);
    $('#gBest').textContent = fmt(this.best);
    $('#gLast').textContent = '—';
    this.msg(this.ai ? 'AI DEMO LAP · PRESS ANY ARROW TO TAKE OVER' : 'GET READY', '#fff', this.ai ? 2600 : 1500);
  }
  respawn() {
    const i = this.idx, c = this.car;
    c.x = this.px[i]; c.z = this.pz[i]; c.h = this.heading(i); c.v = 0; c.steer = 0;
    this.camSnap = true; this.lapInvalid = true;
    this.msg('CAR RESET · LAP INVALID', '#ffd400', 1500);
  }
  togglePause() {
    if (this.state === 'done') return;
    this.paused = !this.paused;
    if (window.PW_Engine && PW_Engine.on && PW_Engine.nodes) PW_Engine.vol(0, .1);
    if (this.audio) this.audio.pause(this.paused);
    if (this.paused) {
      this.panel(`<h3>PAUSED</h3><p>${this.track.gp} · ${this.team.name}</p>
        <div class="gp-btns"><button class="btn btn-red" data-a="resume">Resume</button><button class="btn btn-ghost" data-a="restart">Restart</button><button class="btn btn-ghost" data-a="exit">Exit to setup</button></div>`);
    } else $('#gPanel').classList.remove('show');
  }
  panel(html) {
    const p = $('#gPanel');
    p.innerHTML = `<div class="gp-card">${html}</div>`;
    p.classList.add('show');
    $$('[data-a]', p).forEach(b => b.addEventListener('click', () => {
      const a = b.dataset.a;
      if (a === 'resume') this.togglePause();
      if (a === 'restart') this.restart();
      if (a === 'exit') closeGame();
    }));
  }
  msg(text, color = '#fff', ms = 1600) {
    const el = $('#gMsg');
    el.textContent = text; el.style.color = color;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(this.msgT);
    this.msgT = setTimeout(() => el.classList.remove('show'), ms);
  }
  completeLap() {
    let t = this.raceT - this.lapStart;
    if (this.lap === 1 && this.penalty) t += this.penalty;
    const valid = !this.lapInvalid;
    this.laps.push({ t, valid });
    $('#gLast').textContent = fmt(t) + (valid ? '' : ' ✗');
    let pb = false;
    const ai = this.aiLap;
    this.laps.at(-1).ai = ai;
    if (valid && !ai && (!this.best || t < this.best)) {
      pb = true; this.best = t;
      localStorage.setItem(`pw-best-${this.track.id}`, t);
      $('#gBest').textContent = fmt(t);
    }
    this.msg(`LAP ${this.lap} · ${fmt(t)}${ai ? ' · AI LAP' : valid ? (pb ? ' · PERSONAL BEST' : '') : ' · DELETED (TRACK LIMITS)'}`, valid ? (pb ? '#b48cff' : '#3dff7a') : '#ff5a50', 2600);
    if (window.PW_Engine && PW_Engine.on) PW_Engine.rev('blip');
    this.lapStart = this.raceT; this.lapInvalid = false; this.aiLap = this.ai;
    if (this.lap >= this.totalLaps) return this.finish();
    this.lap++;
  }
  finish() {
    this.state = 'done';
    const validLaps = this.laps.filter(l => l.valid), bestLap = validLaps.length ? Math.min(...validLaps.map(l => l.t)) : null;
    const total = this.laps.reduce((a, l) => a + l.t, 0);
    const avg = (this.L * this.laps.length) / total * 3.6;
    const rows = this.laps.map((l, i) => `<tr class="${l.t === bestLap ? 'best' : ''}"><td>Lap ${i + 1}</td><td>${fmt(l.t)}</td><td>${l.ai ? 'AI driven' : l.valid ? '✓' : '✗ track limits'}</td></tr>`).join('');
    setTimeout(() => this.panel(`
      <div class="gp-flag"></div>
      <h3>CHEQUERED FLAG</h3>
      <p>${this.track.gp} · ${this.team.full}</p>
      <table class="gp-table">${rows}</table>
      <div class="gp-stats">
        <div><small>BEST LAP</small><b>${fmt(bestLap)}</b></div>
        <div><small>TOP SPEED</small><b>${Math.round(this.topSpeed * 3.6)} km/h</b></div>
        <div><small>AVG SPEED</small><b>${Math.round(avg)} km/h</b></div>
        <div><small>TRACK LIMITS</small><b>${this.limits}</b></div>
      </div>
      ${this.penalty ? `<p class="gp-note">⚠ Jump start: +${this.penalty}s added to lap 1.</p>` : ''}
      <p class="gp-note">Real-world lap record: <b>${this.track.rec}</b>. This sim runs the circuit at ${Math.round(SCALE * 100)}% scale with simplified corners, so times aren't directly comparable. Try to beat your own best.</p>
      <div class="gp-btns"><button class="btn btn-red" data-a="restart">Race again</button><button class="btn btn-ghost" data-a="exit">Change car / track</button></div>`), 1200);
  }

  /* ---------------- main loop ---------------- */
  loop(now) {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(.05, (now - this.last) / 1000);
    this.last = now;
    if (!this.paused) {
      const steps = 2;
      for (let s = 0; s < steps; s++) this.update(dt / steps);
    }
    this.updateVisuals(dt);
    this.renderer.render(this.scene, this.camera);
    // adaptive resolution: drop the pixel ratio if the frame rate sags for a couple of seconds
    this.perfT = (this.perfT || 0) + dt; this.perfF = (this.perfF || 0) + 1;
    if (this.perfT > 2) {
      const fps = this.perfF / this.perfT, r = this.renderer, pr = r.getPixelRatio();
      if (fps < 42 && pr > .75) { r.setPixelRatio(Math.max(.75, pr - .25)); this.onResize(); }
      else if (fps > 58 && pr < Math.min(devicePixelRatio || 1, 1.75) - .01) { r.setPixelRatio(Math.min(pr + .25, Math.min(devicePixelRatio || 1, 1.75))); this.onResize(); }
      this.perfT = this.perfF = 0;
    }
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
  update(dt) {
    const c = this.car, k = this.keys, N = this.N;
    if (this.state === 'grid') {
      this.cd += dt;
      const lit = clamp(Math.floor((this.cd - .8) / .8) + 1, 0, 5);
      if (this.cd < this.cdOut) {
        $$('#gLights .light-col').forEach((col, i) => col.classList.toggle('on', i < lit));
        this.lightMats.forEach((m, i) => m.emissiveIntensity = i < lit ? 4 : 0);
        if (lit > 0 && k.up && !this.jump && !this.ai) { this.jump = true; this.penalty = 5; this.msg('JUMP START · +5s PENALTY', '#ffd400', 2000); }
      } else {
        this.state = 'race';
        $$('#gLights .light-col').forEach(col => col.classList.remove('on'));
        this.lightMats.forEach(m => m.emissiveIntensity = 0);
        setTimeout(() => $('#gLights').classList.remove('show'), 600);
        this.msg('GO GO GO!', '#3dff7a', 1200);
        if (this.audio) this.audio.launch();
      }
      c.thr = approach(c.thr, k.up ? 1 : 0, dt * 6);
      this.rpm = 6500 + c.thr * 6500;
      return;
    }
    const racing = this.state === 'race';
    // ---- inputs
    let thrIn = racing && k.up ? 1 : 0, brkIn = racing && k.down ? 1 : (racing ? 0 : .35);
    let steerIn = racing ? (k.left ? 1 : 0) - (k.right ? 1 : 0) : 0;
    this.locate();
    const absLat = Math.abs(this.lat), i = this.idx;
    if (this.ai && racing) this.aiLap = true;
    if (this.ai && racing) {
      if (k.up || k.down || k.left || k.right) { this.ai = false; this.msg('YOU HAVE CONTROL', '#3dff7a', 1400); }
      else { // follow a point further down the centreline
        const j = (i + 4 + Math.round(c.v * .45 / this.ds)) % N;
        const want = Math.atan2(this.px[j] - c.x, this.pz[j] - c.z);
        steerIn = clamp(wrapAng(want - c.h) * 3.2, -1, 1);
        thrIn = 1;
      }
    }
    const kerbHere = this.kerb[i];
    const surface = absLat <= this.halfW ? 'road' : (absLat <= this.halfW + this.kerbW && kerbHere) ? 'kerb' : (kerbHere ? 'gravel' : 'grass');
    const mu = { road: 1, kerb: .92, grass: .55, gravel: .4 }[surface] * (this.rookie ? 1.12 : 1);
    const extraDrag = { road: 0, kerb: 0, grass: .3, gravel: .85 }[surface];
    // ---- AI demo driver only: look ahead for the tightest corner and brake for it
    //      (the human driver always has full control, with no braking aids)
    if (this.ai && racing && c.v > 15) {
      const look = c.v * c.v / (2 * 30) + 30, steps = Math.ceil(look / this.ds);
      let kmax = 0;
      for (let j = 2; j <= steps; j++) kmax = Math.max(kmax, Math.abs(this.k[(i + j) % N]));
      const denom = kmax - .0023 * mu;
      const vt = denom > 0 ? Math.sqrt(9.81 * 1.7 * mu / denom) * .92 : Infinity;
      if (c.v > vt) { brkIn = Math.max(brkIn, clamp((c.v - vt) / 6, .35, 1)); thrIn = 0; }
    }
    c.thr = approach(c.thr, thrIn, dt * 6);
    c.brk = approach(c.brk, brkIn, dt * 9);
    c.steer = approach(c.steer, steerIn, dt * (steerIn ? 3.4 : 5.5));
    // ---- active aero: straight mode when flat out and not turning
    this.straightMode = racing && c.v > 45 && c.thr > .9 && Math.abs(c.steer) < .12 && c.brk < .05;
    // ---- ERS boost & harvesting
    let boost = 0;
    if (racing && k.boost && c.ers > 0 && c.thr > .5) { boost = 3.2; c.ers = Math.max(0, c.ers - dt * .22); }
    c.ers = Math.min(1, c.ers + c.brk * c.v / 90 * dt * .35);
    this.boosting = boost > 0;
    // ---- longitudinal
    let a = c.thr * Math.max(3, 15.5 - c.v * .105) * (surface === 'road' || surface === 'kerb' ? 1 : .75) + boost;
    a -= (this.straightMode ? .00062 : .00074) * c.v * c.v + (c.v > .5 ? .35 : 0) + extraDrag * c.v;
    a -= c.brk * (34 + .0013 * c.v * c.v) * Math.min(1, mu + .1);
    const slope = (this.py[(i + 1) % N] - this.py[(i - 1 + N) % N]) / (2 * this.ds);
    a -= 9.81 * slope * Math.sign(Math.sin(c.h) * this.tx[i] + Math.cos(c.h) * this.tz[i]);   // climbing onto a bridge costs speed
    c.v = Math.max(0, c.v + a * dt);
    // ---- lateral (bicycle model with grip limit)
    const maxSteer = lerp(.5, .075, clamp(c.v / 75, 0, 1));
    let yaw = c.v / 3.6 * Math.tan(c.steer * maxSteer);
    const latMax = mu * (9.81 * 1.7 + .0023 * c.v * c.v * (surface === 'road' || surface === 'kerb' ? 1 : .3));
    const latReq = Math.abs(c.v * yaw);
    if (latReq > latMax && c.v > 1) {
      yaw *= latMax / latReq;
      c.slip = Math.min(1, (latReq - latMax) / latMax);
      c.v = Math.max(0, c.v - (latReq - latMax) * .1 * dt);
    } else c.slip *= .9;
    this.yaw = yaw;
    c.h += yaw * dt;
    c.x += Math.sin(c.h) * c.v * dt;
    c.z += Math.cos(c.h) * c.v * dt;
    // ---- barriers
    const lim = this.wallOffA[i] - 1.1, side = this.lat > 0 ? 0 : 1;
    if (absLat > lim && !this.wallGap[side][i]) {
      const s = Math.sign(this.lat), push = absLat - lim;
      c.x -= this.nx[i] * s * push; c.z -= this.nz[i] * s * push;
      if (!this.wallHit) {
        this.wallHit = true;
        c.v *= .55; this.shake = 1;
        c.h += wrapAng(this.heading(i) - c.h) * .4;
        this.lapInvalid = true;
        this.msg('CONTACT!', '#ff5a50', 900);
        if (this.audio) this.audio.thud();
      }
    } else this.wallHit = false;
    // ---- track limits
    if (racing) {
      if ((surface === 'grass' || surface === 'gravel') && absLat > this.halfW + this.kerbW + .6) {
        if (!this.offTrack) { this.offTrack = true; this.lapInvalid = true; this.limits++; this.msg('TRACK LIMITS · LAP INVALID', '#ff5a50', 1400); }
      } else if (absLat < this.halfW) this.offTrack = false;
    }
    if (surface === 'kerb' && c.v > 12) this.shake = Math.max(this.shake, .25);
    if (surface === 'gravel' && c.v > 8) this.shake = Math.max(this.shake, .45);
    // ---- lap logic
    if (racing) {
      this.raceT += dt;
      this.topSpeed = Math.max(this.topSpeed, c.v);
      const p = this.prevIdx, n = this.idx;
      if (n > N * .45 && n < N * .55) this.halfway = true;
      if (p > N * .8 && n < N * .2) { if (this.halfway) this.completeLap(); this.halfway = false; }
      const fwdDot = Math.sin(c.h) * this.tx[n] + Math.cos(c.h) * this.tz[n];
      if (fwdDot < -.4 && c.v > 5 && !this.wrongShown) { this.wrongShown = true; this.msg('WRONG WAY', '#ffd400', 1500); setTimeout(() => this.wrongShown = false, 2500); }
    }
    // ---- rpm / gear
    const gears = [0, 20, 30, 40, 50, 60, 71, 82];
    let g = 1; for (let q = 1; q < gears.length; q++) if (c.v > gears[q]) g = q + 1;
    const newGear = c.v < .5 && !c.thr ? 'N' : g;
    if (this.audio && typeof newGear === 'number' && typeof this.gear === 'number' && newGear !== this.gear) this.audio.shift(newGear > this.gear);
    this.gear = newGear;
    this.lock = c.brk > .8 && c.v > 20 ? (c.brk - .8) * 3.5 : 0; // heavy braking: tyres on the edge of locking
    this.surface = surface;
    const lo = gears[g - 1], hi = gears[g] || 100;
    this.rpm = g === 1 ? 5500 + c.v / 20 * 9000 : 10600 + (c.v - lo) / (hi - lo) * 4400;
    this.rpm = clamp(this.rpm, 4000, 15000);
  }

  /* ---------------- visuals, camera, HUD ---------------- */
  updateVisuals(dt) {
    const T = this.T, c = this.car, g = this.carGroup;
    const ci = this.idx || 0, N = this.N, nI = (ci + 1) % N;
    const along = (c.x - this.px[ci]) * this.tx[ci] + (c.z - this.pz[ci]) * this.tz[ci];
    const cy = this.carY = along >= 0 ? this.yAt(ci, clamp(along / this.ds, 0, 1)) : this.yAt((ci - 1 + N) % N, clamp(1 + along / this.ds, 0, 1));
    const slope = (this.py[nI] - this.py[(ci - 1 + N) % N]) / (2 * this.ds);
    const fwd = Math.sign(Math.sin(c.h) * this.tx[ci] + Math.cos(c.h) * this.tz[ci]) || 1;
    g.position.set(c.x, cy, c.z);
    g.rotation.order = 'YXZ';
    g.rotation.y = c.h + c.steer * c.slip * .18;
    g.rotation.z = clamp(-(this.yaw || 0) * c.v * .0016, -.035, .035);
    g.rotation.x = clamp(c.brk * .012 - c.thr * .006, -.02, .02) - Math.atan(slope * fwd);
    const maxSteer = lerp(.5, .075, clamp(c.v / 75, 0, 1));
    c.spin += c.v * dt / .36;
    this.wheels.forEach(w => { w.spin.rotation.x = c.spin; if (w.front) w.pivot.rotation.y = c.steer * maxSteer * 1.4; });
    if (this.flapRel) this.rFlap.rotation.x = lerp(this.rFlap.rotation.x, this.straightMode ? .42 : 0, .15); // model: flap opens up from rest
    else {
      this.rFlap.rotation.x = lerp(this.rFlap.rotation.x, this.straightMode ? .02 : .32, .15);
      this.fFlap.rotation.x = lerp(this.fFlap.rotation.x, this.straightMode ? -.08 : -.28, .15);
    }
    if (this.world) this.world.tick(dt);
    if (this.steerWheel) this.steerWheel.rotation.z = lerp(this.steerWheel.rotation.z, -c.steer * 1.6, .3);
    this.rearLight.emissiveIntensity = (c.brk > .1 || this.state === 'grid') ? (Math.floor(performance.now() / 120) % 2 ? 4 : 0) : 0;
    // sun follows car so shadows stay crisp
    this.sun.position.set(c.x + 40, 90, c.z + 25);
    this.sun.target.position.set(c.x, 0, c.z);
    // camera
    const cam = this.camera, f = 1 - Math.exp(-dt * 5);
    this.camH += wrapAng(c.h - this.camH) * (this.camSnap ? 1 : f);
    const fx = Math.sin(this.camH), fz = Math.cos(this.camH);
    this.shake *= .9;
    const sh = this.shake * .12, jx = (Math.random() - .5) * sh, jy = (Math.random() - .5) * sh;
    let fov = 62;
    if (this.camOverride) {   // debug / photo camera: game.camOverride = { pos: [x,y,z], at: [x,y,z], fov }
      const o = this.camOverride; cam.position.set(...o.pos); cam.lookAt(...o.at); fov = o.fov || 60;
    } else if (this.camMode === 0) {
      const back = 7.2 + c.v * .012; // pull back slightly with speed
      const cy = this.carY || 0;
      this.camY = this.camY == null || this.camSnap ? cy : lerp(this.camY, cy, .12);
      cam.position.set(c.x - fx * back + jx, 2.5 + this.camY + jy, c.z - fz * back);
      cam.lookAt(c.x + fx * 5, 1.0 + cy, c.z + fz * 5);
      fov = 60 + c.v * .16;
    } else if (this.camMode === 1) {
      const hx = Math.sin(c.h), hz = Math.cos(c.h);
      const tc = this.tcam || { y: 1.18, z: -.55 };
      const cy = this.carY || 0, ahead = this.yAt((this.idx + Math.round(25 / this.ds)) % this.N);
      cam.position.set(c.x + hx * tc.z + jx * .5, tc.y + cy + jy * .5, c.z + hz * tc.z);
      cam.lookAt(c.x + hx * 25, .9 + ahead, c.z + hz * 25);
      fov = 66 + c.v * .12;
    } else {
      const tgt = new T.Vector3(c.x - fx * 34, 38, c.z - fz * 34);
      this.camSnap ? cam.position.copy(tgt) : cam.position.lerp(tgt, 1 - Math.exp(-dt * 3));
      cam.lookAt(c.x + fx * 10, 0, c.z + fz * 10);
      fov = 55;
    }
    this.camSnap = false;
    if (Math.abs(cam.fov - fov) > .05) { cam.fov = lerp(cam.fov, fov, .1); cam.updateProjectionMatrix(); }
    // HUD
    const kmh = Math.round(c.v * 3.6);
    $('#gSpeed').textContent = kmh;
    $('#gGear').textContent = this.gear || 'N';
    $('#gThr').style.height = c.thr * 100 + '%';
    $('#gBrk').style.height = c.brk * 100 + '%';
    $('#gErs').style.width = c.ers * 100 + '%';
    $('#gErs').classList.toggle('boost', !!this.boosting);
    const aero = $('#gAero');
    aero.textContent = this.straightMode ? 'STRAIGHT MODE' : 'CORNER MODE';
    aero.classList.toggle('on', !!this.straightMode);
    const lit = Math.round(clamp((this.rpm - 10000) / 5000, 0, 1) * 15);
    const flash = lit >= 15 && Math.floor(performance.now() / 80) % 2;
    $$('#gLeds i').forEach((el, j) => el.classList.toggle('on', j < lit && !flash));
    $('#gLap').textContent = `${Math.min(this.lap, this.totalLaps)}/${this.totalLaps}`;
    const lt = this.state === 'race' ? this.raceT - this.lapStart : (this.state === 'done' ? (this.laps.at(-1) || {}).t || 0 : 0);
    $('#gTime').textContent = fmt(lt);
    $('#gTime').classList.toggle('invalid', this.lapInvalid && this.state === 'race');
    this.drawMap();
    // engine sound
    if (this.audio) {
      if (!this.paused) this.audio.update({ rpm: this.rpm || 4000, thr: c.thr, v: c.v, slip: c.slip, lock: this.lock || 0, surface: this.surface || 'road', state: this.state });
    } else {
      const E = window.PW_Engine; // synth fallback if the recordings couldn't load
      if (E && E.on && !this.paused) E.drive(this.rpm || 4000, .05 + c.thr * .09);
    }
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.msgT);
    removeEventListener('resize', this.onResize);
    removeEventListener('keydown', this.onKey);
    removeEventListener('keyup', this.onKey);
    removeEventListener('blur', this.onBlur);
    this.touchHandlers.forEach(([b, evs]) => evs.forEach(([ev, fn]) => b.removeEventListener(ev, fn)));
    $('#gCam').removeEventListener('click', this.onCamBtn);
    $('#gPauseBtn').removeEventListener('click', this.onPauseBtn);
    if (window.PW_Engine && PW_Engine.nodes) PW_Engine.vol(0, .2);
    if (this.audio) this.audio.destroy();
    $('#gSound').removeEventListener('click', this.onSoundBtn);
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
