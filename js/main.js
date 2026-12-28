/* =========================================================
   PITWALL — INTERACTIONS & ANIMATION
   ========================================================= */
(() => {
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const isFine = matchMedia('(pointer: fine)').matches;
/* flag emoji -> country-code badge (Windows can't render flag emoji) */
const cc = f => `<span class="cc">${[...f].map(c => String.fromCharCode(c.codePointAt(0) - 0x1F1E6 + 65)).join('')}</span>`;

/* ---------- color helpers ---------- */
function shade(hex, amt) {
  let c = hex.replace('#', '');
  if (c.length === 3) c = c.split('').map(x => x + x).join('');
  const n = parseInt(c, 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = amt < 0 ? 0 : 255, p = Math.abs(amt);
  r = Math.round((f - r) * p + r); g = Math.round((f - g) * p + g); b = Math.round((f - b) * p + b);
  return `rgb(${r},${g},${b})`;
}
function paintCar(el, color, color2, helmet) {
  el.style.setProperty('--car', color);
  el.style.setProperty('--car-hi', shade(color, .3));
  el.style.setProperty('--car-lo', shade(color, -.55));
  el.style.setProperty('--car-2', color2 || '#fff');
  if (helmet) el.style.setProperty('--helmet', helmet);
}

/* =========================================================
   HOVER GLOSSARY — paddock words get a dotted underline and
   a tooltip, so the full Glossary section is only for browsing
   ========================================================= */
const TERM_SKIP = new Set(['Grid', 'Drag', 'Delta', 'Box, box', 'Dirty Air Wake', 'Sprint', 'Pit Stop']);
const TERMS = [];
GLOSSARY.forEach(([t, d]) => {
  if (TERM_SKIP.has(t)) return;
  t.split(' / ').forEach(v => TERMS.push({ key: v.toLowerCase(), term: t, def: d }));
});
TERMS.sort((a, b) => b.key.length - a.key.length);
const termRe = new RegExp(`(?<![\\w-])(${TERMS.map(x => x.key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\w-])`, 'gi');
const TERM_NO = 'h1,h2,h3,h4,button,a,select,label,input,svg,.gl-term,.sec-num,.tv-stats,.qz-a,.pp-tag,.aero-toggle,.tyre-pick,.tyre-bars';
/* wrap the first mention of each term inside root */
function linkTerms(root, used = new Set()) {
  if (!root) return;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: n => n.parentElement.closest(TERM_NO) || !n.nodeValue.trim() ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
  });
  const nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
  nodes.forEach(node => {
    const txt = node.nodeValue; termRe.lastIndex = 0;
    let m, last = 0, frag = null;
    while ((m = termRe.exec(txt))) {
      const hit = TERMS.find(x => x.key === m[1].toLowerCase());
      if (!hit || used.has(hit.term)) continue;
      used.add(hit.term);
      frag = frag || document.createDocumentFragment();
      frag.append(txt.slice(last, m.index));
      const span = document.createElement('span');
      span.className = 'gl-term'; span.tabIndex = 0; span.dataset.term = hit.term; span.textContent = m[1];
      frag.append(span); last = m.index + m[1].length;
    }
    if (frag) { frag.append(txt.slice(last)); node.replaceWith(frag); }
  });
}
(function termTips() {
  const tip = $('#glTip');
  let cur = null;
  function show(el) {
    const t = GLOSSARY.find(g => g[0] === el.dataset.term); if (!t) return;
    cur = el;
    tip.querySelector('b').textContent = t[0];
    tip.querySelector('p').textContent = t[1];
    tip.classList.add('show');
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    const x = clamp(r.left + r.width / 2 - w / 2, 12, innerWidth - w - 12);
    const above = r.top - h - 10 > 70;
    tip.style.left = x + 'px';
    tip.style.top = (above ? r.top - h - 10 : r.bottom + 10) + 'px';
    tip.classList.toggle('below', !above);
  }
  function hide() { cur = null; tip.classList.remove('show'); }
  // a tap also sends hover and focus events first: ignore those, so the tap itself opens and closes the tip
  let touch = false;
  document.addEventListener('pointerdown', e => { touch = e.pointerType !== 'mouse'; }, true);
  document.addEventListener('keydown', () => { touch = false; }, true);
  document.addEventListener('mouseover', e => { const el = !touch && e.target.closest('.gl-term'); if (el) show(el); });
  document.addEventListener('mouseout', e => { if (e.target.closest('.gl-term')) hide(); });
  document.addEventListener('focusin', e => { if (!touch && e.target.classList.contains('gl-term')) show(e.target); });
  document.addEventListener('focusout', e => { if (e.target.classList.contains('gl-term')) hide(); });
  document.addEventListener('click', e => { const el = e.target.closest('.gl-term'); if (el) { cur === el && touch ? hide() : show(el); } else hide(); });
  addEventListener('scroll', hide, { passive: true });
})();

/* =========================================================
   ENGINE SOUND (Web Audio synth — no files needed)
   ========================================================= */
const Engine = {
  ctx: null, on: false, nodes: null,
  init() {
    if (this.ctx) return;
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = ctx.createGain(); master.gain.value = 0;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 1800; filter.Q.value = 4;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 3); }
    shaper.curve = curve;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
    const o2 = ctx.createOscillator(); o2.type = 'square';
    const o3 = ctx.createOscillator(); o3.type = 'sawtooth';
    const g1 = ctx.createGain(); g1.gain.value = .5;
    const g2 = ctx.createGain(); g2.gain.value = .18;
    const g3 = ctx.createGain(); g3.gain.value = .25;
    o1.connect(g1); o2.connect(g2); o3.connect(g3);
    [g1, g2, g3].forEach(g => g.connect(shaper));
    shaper.connect(filter); filter.connect(master); master.connect(ctx.destination);
    [o1, o2, o3].forEach(o => o.start());
    this.nodes = { master, filter, o1, o2, o3 };
    this.setRpm(4000);
  },
  setRpm(rpm, t = 0) {
    if (!this.nodes) return;
    const now = this.ctx.currentTime + t;
    const f = rpm / 60 * 3; // V6 firing frequency
    this.nodes.o1.frequency.linearRampToValueAtTime(f, now);
    this.nodes.o2.frequency.linearRampToValueAtTime(f / 2, now);
    this.nodes.o3.frequency.linearRampToValueAtTime(f * 2.01, now);
    this.nodes.filter.frequency.linearRampToValueAtTime(800 + rpm / 6, now);
  },
  vol(v, t = .05) { if (this.nodes) this.nodes.master.gain.linearRampToValueAtTime(v, this.ctx.currentTime + t); },
  rev(seq = 'launch') {
    this.init(); this.ctx.resume();
    const n = this.nodes, now = this.ctx.currentTime;
    const freq = r => r / 60 * 3;
    [n.o1, n.o2, n.o3].forEach(o => o.frequency.cancelScheduledValues(now));
    n.master.gain.cancelScheduledValues(now);
    n.master.gain.setValueAtTime(0, now);
    n.master.gain.linearRampToValueAtTime(.16, now + .05);
    let t = now;
    const pts = seq === 'blip'
      ? [[5000, 0], [12500, .25], [5500, .7]]
      : [[4500, 0], [13500, .5], [8000, .6], [14000, 1.2], [9500, 1.3], [14500, 1.9], [10500, 2.0], [15000, 2.6], [6000, 3.4]];
    pts.forEach(([r, dt]) => {
      const tt = now + dt;
      n.o1.frequency.linearRampToValueAtTime(freq(r), tt);
      n.o2.frequency.linearRampToValueAtTime(freq(r) / 2, tt);
      n.o3.frequency.linearRampToValueAtTime(freq(r) * 2.01, tt);
      n.filter.frequency.linearRampToValueAtTime(800 + r / 6, tt);
      t = tt;
    });
    n.master.gain.linearRampToValueAtTime(.16, t - .2);
    n.master.gain.linearRampToValueAtTime(0, t + .4);
  }
};
/* continuous engine note for the driving game */
Engine.drive = function (rpm, vol) {
  this.init(); if (this.ctx.state !== 'running') this.ctx.resume();
  const n = this.nodes, now = this.ctx.currentTime, f = rpm / 60 * 3;
  n.o1.frequency.setTargetAtTime(f, now, .03);
  n.o2.frequency.setTargetAtTime(f / 2, now, .03);
  n.o3.frequency.setTargetAtTime(f * 2.01, now, .03);
  n.filter.frequency.setTargetAtTime(700 + rpm / 5, now, .03);
  n.master.gain.setTargetAtTime(vol, now, .06);
};
window.PW_Engine = Engine;
const soundBtn = $('#soundBtn');
soundBtn.addEventListener('click', () => {
  Engine.on = !Engine.on;
  soundBtn.textContent = Engine.on ? '🔊' : '🔇';
  if (Engine.on) Engine.rev('blip');
});
$('#revBtn').addEventListener('click', () => {
  Engine.on = true; soundBtn.textContent = '🔊';
  Engine.rev('launch');
  boostWarp(3.2);
  const car = $('.hero-car');
  car.style.animation = 'none'; void car.offsetWidth; car.style.animation = '';
});

/* =========================================================
   LOADER — LIGHTS OUT SEQUENCE
   ========================================================= */
function runLoader() {
  const loader = $('#loader'), cols = $$('.light-col', loader.querySelector('.gantry'));
  const bar = $('#ldBar'), status = $('#ldStatus'), rpmEl = $('#ldRpm'), gearEl = $('#ldGear');
  const needle = $('#tachoNeedle'), arc = $('#tachoArc');
  const msgs = ['WARMING UP TYRES…', 'FIRING UP POWER UNIT…', 'LOADING TELEMETRY…', 'MAPPING 24 CIRCUITS…', 'BRIEFING 22 DRIVERS…', 'FORMATION LAP COMPLETE'];
  const DUR = isFine ? 1500 : 800;          // phones are slower to open, so their intro is shorter
  let start = performance.now(), done = false, pageLoaded = document.readyState === 'complete';
  window.addEventListener('load', () => pageLoaded = true);
  let rpm = 3000, gear = 0;

  function frame(now) {
    if (done) return;
    let p = clamp((now - start) / DUR, 0, 1);
    if (!pageLoaded && now - start < 2500) p = Math.min(p, .9);   // a slow file must not hold the page back
    bar.style.width = (p * 100) + '%';
    const lit = Math.floor(p * 5 + 0.0001);
    cols.forEach((c, i) => c.classList.toggle('on', i < lit));
    status.textContent = msgs[Math.min(msgs.length - 1, Math.floor(p * msgs.length))];
    // rpm sawtooth through gears
    const g = Math.min(8, 1 + Math.floor(p * 8));
    if (g !== gear) { gear = g; rpm = 9000; }
    rpm = Math.min(15000, rpm + 180 + Math.random() * 60);
    const r = p >= 1 ? 12000 + Math.sin(now / 60) * 600 : rpm;
    rpmEl.textContent = Math.round(r).toLocaleString();
    gearEl.textContent = p >= 1 ? 'N' : gear;
    const frac = r / 15000;
    needle.style.transform = `rotate(${-90 + frac * 180}deg)`;
    arc.style.strokeDashoffset = 252 * (1 - frac);
    if (p >= 1) { finish(); return; }
    requestAnimationFrame(frame);
  }
  function finish() {
    done = true;
    cols.forEach(c => c.classList.add('on'));
    status.textContent = 'ALL LIGHTS ON…';
    const hold = isFine ? 250 + Math.random() * 350 : 150;
    setTimeout(lightsOut, hold);
  }
  let out = false;
  function lightsOut() {
    if (out) return; out = true; done = true;
    cols.forEach(c => c.classList.remove('on'));
    loader.classList.add('go', 'flash');
    if (Engine.on) Engine.rev('launch');
    for (let i = 0; i < 26; i++) {
      const s = document.createElement('div');
      s.className = 'streak';
      s.style.top = Math.random() * 100 + '%';
      s.style.width = (20 + Math.random() * 40) + 'vw';
      s.style.animationDelay = (Math.random() * .4) + 's';
      s.style.opacity = Math.random();
      if (Math.random() < .3) s.style.background = 'linear-gradient(90deg,transparent,#e10600,transparent)';
      loader.appendChild(s);
    }
    setTimeout(() => {
      loader.classList.add('exit');
      revealPage();
      boostWarp(4);
    }, isFine ? 800 : 550);
    setTimeout(() => loader.remove(), 2000);
  }
  $('#ldSkip').addEventListener('click', () => { done = true; lightsOut(); });
  requestAnimationFrame(frame);
}
function revealPage() {
  document.body.classList.remove('loading');
  document.body.classList.add('ready');
  startCounters($('#hero'));
}
/* play the lights-out intro once per visit, and never on a deep link */
function startIntro() {
  let seen = false;
  try { seen = sessionStorage.getItem('pw-intro') === '1'; sessionStorage.setItem('pw-intro', '1'); } catch (e) {}
  const deep = location.hash && location.hash !== '#hero';
  if (seen || deep || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    $('#loader').remove();
    revealPage();
    if (deep) goToHash();
  } else runLoader();
}
/* open on the linked section. The browser's own jump is lost while the page is still taking shape, so
   repeat it as the fonts and layout settle, until the reader touches the page */
function goToHash() {
  let el = null;
  try { el = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch (e) {}
  if (!el) return;
  let stop = false;
  const go = () => { if (!stop) el.scrollIntoView({ behavior: 'instant', block: 'start' }); };
  ['pointerdown', 'touchstart', 'wheel', 'keydown'].forEach(ev => addEventListener(ev, () => { stop = true; }, { once: true, passive: true, capture: true }));
  go(); requestAnimationFrame(go);
  addEventListener('load', go, { once: true });
  if (document.fonts) document.fonts.ready.then(go);
  [150, 500, 1000, 1800].forEach(ms => setTimeout(go, ms));
}

/* =========================================================
   HERO — WARP SPEED CANVAS
   ========================================================= */
const warp = $('#warp'), wctx = warp.getContext('2d');
let W, H, DPR, stars = [], warpSpeed = 1, warpBoost = 0, mouse = { x: .5, y: .5 };
// measuring the page makes the browser lay all of it out, so the first size is read once it has been drawn
function sizeWarp() {
  DPR = Math.min(2, devicePixelRatio || 1);
  W = warp.clientWidth; H = warp.clientHeight;
  warp.width = W * DPR; warp.height = H * DPR;
  wctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
function makeStar() {
  return { x: (Math.random() - .5) * 2, y: (Math.random() - .5) * 2, z: Math.random(), pz: 0, red: Math.random() < .18 };
}
for (let i = 0; i < 420; i++) stars.push(makeStar());
function boostWarp(v) { warpBoost = Math.max(warpBoost, v); }
let heroVisible = true;
new IntersectionObserver(e => heroVisible = e[0].isIntersecting).observe($('#hero'));
function drawWarp() {
  requestAnimationFrame(drawWarp);
  if (!heroVisible) return;
  warpBoost *= .97;
  const sp = (0.004 + warpBoost * .006) * warpSpeed;
  wctx.fillStyle = 'rgba(7,7,11,.35)';
  wctx.fillRect(0, 0, W, H);
  const cx = W * (0.5 + (mouse.x - .5) * .15), cy = H * (0.5 + (mouse.y - .5) * .15);
  const fov = Math.max(W, H) * .5;
  for (const s of stars) {
    s.pz = s.z;
    s.z -= sp;
    if (s.z <= .01) { Object.assign(s, makeStar(), { z: 1 }); s.pz = 1; continue; }
    const x = cx + s.x / s.z * fov, y = cy + s.y / s.z * fov;
    const px = cx + s.x / s.pz * fov, py = cy + s.y / s.pz * fov;
    if (x < -50 || x > W + 50 || y < -50 || y > H + 50) { Object.assign(s, makeStar(), { z: 1 }); s.pz = 1; continue; }
    const a = (1 - s.z);
    wctx.strokeStyle = s.red ? `rgba(255,40,20,${a})` : `rgba(255,255,255,${a * .8})`;
    wctx.lineWidth = (1 - s.z) * 2.4;
    wctx.beginPath(); wctx.moveTo(px, py); wctx.lineTo(x, y); wctx.stroke();
  }
}
addEventListener('resize', sizeWarp);
W = screen.width; H = screen.height; DPR = 1;
requestAnimationFrame(sizeWarp); drawWarp();

/* split hero title into chars */
$$('[data-split]').forEach(el => {
  el.innerHTML = el.textContent.split('').map((c, i) => `<span class="ch" style="--i:${i}">${c}</span>`).join('');
});

/* =========================================================
   CURSOR + MAGNETIC + TILT
   ========================================================= */
if (isFine) {
  const cur = $('#cursor'), dot = $('#cursorDot');
  let cx = 0, cy = 0, tx = 0, ty = 0;
  addEventListener('mousemove', e => {
    tx = e.clientX; ty = e.clientY;
    dot.style.transform = `translate(${tx}px,${ty}px) translate(-50%,-50%)`;
    mouse.x = tx / innerWidth; mouse.y = ty / innerHeight;
  });
  (function loop() { cx = lerp(cx, tx, .18); cy = lerp(cy, ty, .18); cur.style.transform = `translate(${cx}px,${cy}px) translate(-50%,-50%)`; requestAnimationFrame(loop); })();
  document.addEventListener('mouseover', e => {
    if (e.target.closest('a,button,.hotspot,.team-card,.flag-card,.tl-btn,input,.react')) cur.classList.add('hover');
  });
  document.addEventListener('mouseout', e => {
    if (e.target.closest('a,button,.hotspot,.team-card,.flag-card,.tl-btn,input,.react')) cur.classList.remove('hover');
  });
  $$('.magnetic').forEach(b => {
    b.addEventListener('mousemove', e => {
      const r = b.getBoundingClientRect();
      b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .25}px,${(e.clientY - r.top - r.height / 2) * .35}px)`;
    });
    b.addEventListener('mouseleave', () => b.style.transform = '');
  });
}
function bindTilt(root = document) {
  $$('.info-card', root).forEach(c => {
    c.addEventListener('mousemove', e => {
      const r = c.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      c.style.setProperty('--mx', x * 100 + '%'); c.style.setProperty('--my', y * 100 + '%');
      if (c.classList.contains('tilt')) c.style.transform = `perspective(800px) rotateY(${(x - .5) * 10}deg) rotateX(${(.5 - y) * 10}deg)`;
    });
    c.addEventListener('mouseleave', () => c.style.transform = '');
  });
}

/* =========================================================
   NAV / SCROLL
   ========================================================= */
const nav = $('#nav'), prog = $('#scrollProgress');
let lastY = 0;
addEventListener('scroll', () => {
  const y = scrollY;
  nav.classList.toggle('scrolled', y > 40);
  if (Math.abs(y - lastY) > 2) boostWarp(Math.min(2, Math.abs(y - lastY) / 40));
  lastY = y;
  prog.style.transform = `scaleX(${y / (document.documentElement.scrollHeight - innerHeight)})`;
}, { passive: true });
const menuOpen = on => { $('.nav-links').classList.toggle('open', on); $('#burger').setAttribute('aria-expanded', on); };
$('#burger').addEventListener('click', () => menuOpen(!$('.nav-links').classList.contains('open')));
$$('.nav-links a').forEach(a => a.addEventListener('click', () => menuOpen(false)));
document.addEventListener('pointerdown', e => { if (!e.target.closest('.nav-links, #burger')) menuOpen(false); });
let activeSec = null;
const secObs = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (!e.isIntersecting) return;
    activeSec = e.target.id;
    $$('.nav-links a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + e.target.id));
  });
}, { rootMargin: '-40% 0px -55% 0px' });
$$('main section[id]').forEach(s => secObs.observe(s));

/* reveal + counters */
const revObs = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in');
    startCounters(e.target);
    if (e.target.id === 'points') animatePoints();
    revObs.unobserve(e.target);
  });
}, { threshold: .15 });
function observeReveals(root = document) { $$('.reveal', root).forEach(el => revObs.observe(el)); }

function startCounters(root) {
  $$('[data-count]', root).forEach(el => {
    if (el.dataset.done) return; el.dataset.done = 1;
    const to = +el.dataset.count, dec = +(el.dataset.decimal || 0), suf = el.dataset.suffix || '';
    const t0 = performance.now(), dur = 1800;
    (function step(now) {
      const p = clamp((now - t0) / dur, 0, 1), e = 1 - Math.pow(1 - p, 4);
      el.textContent = (to * e).toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + suf;
      if (p < 1) requestAnimationFrame(step);
    })(t0);
  });
}


/* =========================================================
   BASICS: WEEKEND, POINTS, FLAGS
   ========================================================= */
const wkTrack = $('#wkTrack'), wkDetail = $('#wkDetail');
WEEKEND.forEach((w, i) => {
  const b = document.createElement('button');
  b.className = 'wk-item';
  b.innerHTML = `<span class="wk-day">${w.day}</span><span class="wk-title">${w.title}</span>`;
  b.addEventListener('click', () => selectWeekend(i));
  wkTrack.appendChild(b);
});
let wkSeen = false;
function selectWeekend(i) {
  $$('.wk-item').forEach((b, j) => b.classList.toggle('active', i === j));
  const w = WEEKEND[i];
  let extra = '';
  if (w.title === 'Qualifying') extra = `<div class="quali"><div><b>Q1</b>18 min · 22 → 16</div><div><b>Q2</b>15 min · 16 → 10</div><div><b>Q3</b>12 min · Top 10</div></div>`;
  if (w.title === 'The Grand Prix') extra = `<div class="quali"><div><b>~305 km</b>distance</div><div><b>2 hrs</b>max time</div><div><b>≥1</b>pit stop</div></div>`;
  wkDetail.innerHTML = `<div class="big-icon">${w.icon}</div><h4>${w.title}</h4><p>${w.d}</p>${extra}`;
  linkTerms(wkDetail);
}
/* keep the box as tall as its longest slide, so the page below never moves when it changes */
function fitWeekend() {
  const now = Math.max(0, $$('.wk-item').findIndex(b => b.classList.contains('active')));
  wkDetail.style.minHeight = '';
  let h = 0;
  WEEKEND.forEach((w, i) => { selectWeekend(i); h = Math.max(h, wkDetail.scrollHeight); });
  selectWeekend(now);
  wkDetail.style.minHeight = Math.ceil(h) + 2 + 'px';
}
selectWeekend(0);
setTimeout(fitWeekend, 300);
if (document.fonts) document.fonts.ready.then(fitWeekend);
{ let w = 0, t; addEventListener('resize', () => { if (innerWidth === w) return; w = innerWidth; clearTimeout(t); t = setTimeout(fitWeekend, 200); }); }
new IntersectionObserver(e => { wkSeen = e[0].isIntersecting; }).observe(wkDetail);
let wkAuto = setInterval(() => {
  if (!wkSeen) return;
  const i = $$('.wk-item').findIndex(b => b.classList.contains('active'));
  selectWeekend((i + 1) % WEEKEND.length);
}, 4500);
wkTrack.addEventListener('click', () => clearInterval(wkAuto), { once: true });

const PTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
$('#points').innerHTML = PTS.map((p, i) => `<div class="pt-bar" title="P${i + 1}: ${p} points"><span class="pt-val">${p}</span><div class="pt-col" data-h="${p / 25 * 100}"></div><span class="pt-pos">P${i + 1}</span></div>`).join('');
function animatePoints() {
  $$('.pt-col').forEach((c, i) => setTimeout(() => c.style.height = `max(6px, calc((100% - 56px) * ${c.dataset.h / 100}))`, i * 80));
}

$('#flags').innerHTML = FLAGS.map((f, i) => `<button class="flag-card"><div class="flag-wrap"><div class="flag-pole"></div><div class="flag" style="${f.css};animation-delay:${-i * .3}s"></div></div><h4>${f.name}</h4><p>${f.meaning}</p></button>`).join('');
$$('.flag-card').forEach(c => c.addEventListener('click', () => c.classList.toggle('open')));

/* =========================================================
   CAR ANATOMY
   ========================================================= */
const carStage = $('#carStage'), panel = $('#partPanel');
let currentPart = null;
paintCar($('#carBig'), '#e10600', '#ffffff', '#ffd400');
paintCar($('.hero-car'), '#e10600', '#ffffff', '#ffd400');
$('#hotspots').innerHTML = ANATOMY.map(p => `<button class="hotspot" data-id="${p.id}" style="left:${p.x}%;top:${p.y}%"><span>${p.name}</span></button>`).join('');
// the dots sit close together on a phone: a tap anywhere on the car picks the nearest one
$('.car-frame').addEventListener('click', e => {
  let best = null, bd = 44;
  $$('.hotspot').forEach(h => { const r = h.getBoundingClientRect(), d = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2); if (d < bd) { bd = d; best = h; } });
  const hit = isFine ? e.target.closest('.hotspot') : best;
  if (hit) showPart(hit.dataset.id);
  else if (e.detail === 0 && e.target.closest('.hotspot')) showPart(e.target.closest('.hotspot').dataset.id);
});
$('#partChips').innerHTML = ANATOMY.map(p => `<button data-id="${p.id}">${p.name}</button>`).join('');
$('#partChips').addEventListener('click', e => { const b = e.target.closest('button'); if (b) showPart(b.dataset.id); });
let pageOut = false; setTimeout(() => { pageOut = true; }, 500);   // nothing to scroll to before the page is drawn
function showPart(id, silent) {
  currentPart = id;
  const i = ANATOMY.findIndex(p => p.id === id), p = ANATOMY[i];
  $$('.hotspot').forEach(h => h.classList.toggle('active', h.dataset.id === id));
  $$('#partChips button').forEach(b => {
    b.classList.toggle('active', b.dataset.id === id);
    if (b.dataset.id === id && pageOut) { const l = $('#partChips'); l.scrollTo({ left: b.offsetLeft - l.offsetLeft - (l.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' }); }
  });
  panel.innerHTML = `<div class="pp-content">
    <div class="pp-tag">COMPONENT ${String(i + 1).padStart(2, '0')} / ${String(ANATOMY.length).padStart(2, '0')}</div>
    <h3>${p.name}</h3>
    <p>${p.basic}</p>
    <div class="pp-adv"><b>GO DEEPER</b>${p.adv}</div>
    <div class="pp-nav"><button data-d="-1">← Prev</button><button data-d="1">Next →</button></div>
  </div>`;
  linkTerms(panel);
  $$('.pp-nav button', panel).forEach(b => b.addEventListener('click', () => {
    const n = (i + +b.dataset.d + ANATOMY.length) % ANATOMY.length;
    showPart(ANATOMY[n].id);
  }));
  if (id === 'rw' && !silent) setAero(true);
}
showPart(ANATOMY[0].id, true);
function setAero(straight) {
  carStage.classList.toggle('straight', straight);
  $('#aeroStraight').classList.toggle('active', straight);
  $('#aeroCorner').classList.toggle('active', !straight);
}
$('#aeroStraight').addEventListener('click', () => setAero(true));
$('#aeroCorner').addEventListener('click', () => setAero(false));
$('#airBtn').addEventListener('click', () => {
  const on = carStage.classList.toggle('air');
  $('#airBtn').classList.toggle('active', on);
});

/* airflow particles over the car profile */
(function airflow() {
  const cv = $('#airflow'), ctx = cv.getContext('2d');
  // body top profile in SVG coords (x -> y)
  const prof = [[0, 262], [8, 214], [32, 212], [60, 236], [120, 226], [320, 198], [405, 180], [470, 140], [585, 96], [622, 98], [690, 150], [830, 176], [868, 102], [880, 80], [966, 72], [975, 262]];
  const top = x => {
    for (let i = 0; i < prof.length - 1; i++) {
      const [x1, y1] = prof[i], [x2, y2] = prof[i + 1];
      if (x >= x1 && x <= x2) return lerp(y1, y2, (x - x1) / (x2 - x1));
    }
    return 270;
  };
  let parts = [], sx = 1, ox = 0, oy = 0;
  function size() {
    const r = cv.getBoundingClientRect(), f = cv.parentElement.getBoundingClientRect();
    const d = Math.min(2, devicePixelRatio || 1);
    cv.width = r.width * d; cv.height = r.height * d;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    sx = f.width / 1000; ox = f.left - r.left; oy = f.top - r.top;
  }
  function spawn(initial) {
    const under = Math.random() < .2;
    return { x: initial ? Math.random() * 1150 - 100 : -100 - Math.random() * 100, y0: under ? 258 + Math.random() * 14 : -10 + Math.random() * 250, under, trail: [] };
  }
  for (let i = 0; i < 90; i++) parts.push(spawn(true));
  setTimeout(size, 200); addEventListener('resize', size);
  function step() {
    requestAnimationFrame(step);
    if (!carStage.classList.contains('air')) return;
    const straight = carStage.classList.contains('straight');
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const p of parts) {
      const v = (p.under ? 13 : 8) * (straight ? 1.35 : 1);
      p.x += v;
      let y = p.y0;
      if (!p.under && p.x > 0 && p.x < 975) {
        const d = top(p.x) - 10, band = 70;
        if (y > d - band) y = (d - band) + (y - (d - band)) * band / Math.max(1, (262 - (d - band)));
      }
      if (!p.under && p.x >= 966) { // wake behind rear wing
        const k = Math.min(1, (p.x - 966) / 160);
        y = y - (straight ? 6 : 30) * k * (p.y0 > 60 ? 1 : 0) + Math.sin(p.x / 18 + p.y0) * (straight ? 2 : 6) * k;
      }
      p.trail.push([p.x, y]);
      if (p.trail.length > 14) p.trail.shift();
      if (p.x > 1150) Object.assign(p, spawn(false));
      ctx.beginPath();
      p.trail.forEach(([tx, ty], i) => {
        const X = ox + tx * sx, Y = oy + ty * sx;
        i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
      });
      const g = p.under ? '0,224,255' : '255,255,255';
      ctx.strokeStyle = `rgba(${g},${p.under ? .8 : .45})`;
      ctx.lineWidth = p.under ? 1.6 : 1.1;
      ctx.stroke();
    }
  }
  step();
})();

/* =========================================================
   POWER UNIT
   ========================================================= */
(function powerUnit() {
  const pu = $('.pu'), mode = $('#puMode'), fill = $('#batFill'), txt = $('#batTxt'), kw = $('#puKw');
  let bat = 50, state = 'idle', power = 0;
  const btnT = $('#btnThrottle'), btnB = $('#btnBrake');
  function bind(btn, s) {
    const on = e => { e.preventDefault(); state = s; btn.classList.add('pressed'); if (Engine.on) { Engine.init(); Engine.ctx.resume(); Engine.vol(.12); } };
    const off = () => { if (state === s) state = 'idle'; btn.classList.remove('pressed'); Engine.vol(0, .3); };
    btn.addEventListener('pointerdown', on);
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, off));
  }
  bind(btnT, 'throttle'); bind(btnB, 'brake');
  let rpm = 4000;
  setInterval(() => {
    if (state === 'throttle') { bat = Math.max(0, bat - .7); rpm = Math.min(15000, rpm + 400); }
    else if (state === 'brake') { bat = Math.min(100, bat + .9); rpm = Math.max(5000, rpm - 500); }
    else rpm = Math.max(4000, rpm - 200);
    if (Engine.on && state !== 'idle') Engine.setRpm(rpm, .05);
    const elec = state === 'throttle' && bat > 0 ? 350 : 0;
    const target = state === 'throttle' ? 400 + elec : 0;
    power = lerp(power, target, .2);
    pu.classList.toggle('throttle', state === 'throttle');
    pu.classList.toggle('brake', state === 'brake');
    pu.classList.toggle('empty', bat <= 0);
    fill.style.width = bat + '%';
    txt.textContent = Math.round(bat) + '%';
    kw.textContent = Math.round(power) + ' kW · ' + Math.round(power * 1.341) + ' hp';
    mode.textContent = state === 'throttle' ? (bat > 0 ? 'DEPLOYING ⚡' : 'BATTERY FLAT') : state === 'brake' ? 'HARVESTING ♻' : 'IDLE';
    mode.style.color = state === 'throttle' ? (bat > 0 ? '#00e0ff' : '#ffd400') : state === 'brake' ? '#3dffb0' : '#fff';
  }, 50);
})();

/* =========================================================
   TYRES
   ========================================================= */
const TYRE_STATS = { soft: [95, 35, 95, 100], medium: [78, 65, 70, 105], hard: [58, 95, 40, 110], inter: [50, 60, 80, 70], wet: [36, 62, 85, 55] };
$('#tyrePick').innerHTML = Object.entries(TYRES).map(([k, t]) => `<button class="tp-btn" data-k="${k}" style="color:${t.color}"><i></i><span style="color:#fff">${t.name}</span></button>`).join('');
$$('.tp-btn').forEach(b => b.addEventListener('click', () => setTyre(b.dataset.k)));
function setTyre(k) {
  const t = TYRES[k], s = TYRE_STATS[k];
  $$('.tp-btn').forEach(b => b.classList.toggle('active', b.dataset.k === k));
  $('#tyre').style.setProperty('--tc', t.color);
  $('#tyre').style.animationDuration = (k === 'soft' ? 1.2 : k === 'medium' ? 1.8 : k === 'hard' ? 2.6 : 3.2) + 's';
  $('.tyre-info').style.setProperty('--tc', t.color);
  document.documentElement.style.setProperty('--tyre', t.color);
  $('#tyreText').textContent = 'P ZERO · ' + t.name.toUpperCase();
  $('#tyreName').textContent = t.name; $('#tyreName').style.color = t.color;
  $('#tyreDesc').textContent = t.desc; linkTerms($('#tyreDesc'));
  $('#tbGrip').style.width = s[0] + '%'; $('#tbDur').style.width = s[1] + '%'; $('#tbWarm').style.width = s[2] + '%';
  $('#tyreTemp').textContent = s[3] + '°C';
  $('#tyreTempBar').style.left = `calc(${clamp((s[3] - 40) / 80, 0, 1) * 100}% - 2px)`;
}
setTyre('soft');

/* =========================================================
   TEAMS
   ========================================================= */
const carSvg = cls => `<svg class="${cls}" viewBox="0 0 1000 300"><use href="#carSide"/></svg>`;
$('#teamsGrid').innerHTML = TEAMS.map((t, i) => `
  <button class="team-card" data-i="${i}" style="--tc:${t.color}">
    <div class="tc-titles"><b>${t.wcc}</b><small>TEAM TITLES</small></div>
    <div class="tc-name">${t.name}</div>
    <div class="tc-pu">⚙ ${t.pu} power</div>
    <div class="tc-drivers">${t.drivers.map(d => `<div>${cc(d.f)} ${d.n}</div>`).join('')}</div>
    ${carSvg('tc-car')}
  </button>`).join('');
$$('.team-card').forEach(c => {
  const t = TEAMS[+c.dataset.i];
  paintCar($('svg', c), t.color, t.color2);
  c.addEventListener('click', () => openTeam(t));
});
const teamObs = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (!e.isIntersecting) return;
    const idx = $$('.team-card').indexOf(e.target) % 3;
    setTimeout(() => e.target.classList.add('in'), idx * 120);
    teamObs.unobserve(e.target);
  });
}, { threshold: .1 });
$$('.team-card').forEach(c => teamObs.observe(c));

const modal = $('#teamModal'), mcard = $('#teamModalCard');
function openTeam(t) {
  mcard.style.setProperty('--tc', t.color);
  mcard.innerHTML = `
    <button class="mc-close">✕</button>
    <div class="mc-hero"><p>${t.full}</p><h3>${t.name}</h3>${carSvg('mc-car')}</div>
    <div class="mc-body">
      <div class="mc-stats">
        <div><small>Base</small><b>${t.base}</b></div>
        <div><small>Power unit</small><b>${t.pu}</b></div>
        <div><small>First entry</small><b>${t.founded}</b></div>
        <div><small>Constructors' titles</small><b>${t.wcc}</b></div>
        <div><small>Drivers' titles</small><b>${t.wdc}</b></div>
      </div>
      <p>${t.story}</p>
      <div class="mc-drivers">${t.drivers.map(d => `<div class="mc-driver"><b>${cc(d.f)} ${d.n}</b><small>${d.note}</small></div>`).join('')}</div>
    </div>`;
  paintCar($('.mc-car', mcard), t.color, t.color2);
  linkTerms($('.mc-body', mcard));
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
  $('.mc-close', mcard).addEventListener('click', closeTeam);
  if (Engine.on) Engine.rev('blip');
}
function closeTeam() { modal.classList.remove('open'); document.body.style.overflow = ''; }
$('.modal-bg', modal).addEventListener('click', closeTeam);
addEventListener('keydown', e => { if (e.key === 'Escape') closeTeam(); });

/* =========================================================
   TRACKS
   ========================================================= */
function catmull(pts) {
  const n = pts.length; let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const t = .5;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6 * t * 2, p1[1] + (p2[1] - p0[1]) / 6 * t * 2];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6 * t * 2, p2[1] - (p3[1] - p1[1]) / 6 * t * 2];
    d += ` C${c1[0].toFixed(2)},${c1[1].toFixed(2)} ${c2[0].toFixed(2)},${c2[1].toFixed(2)} ${p2[0]},${p2[1]}`;
  }
  return d + 'Z';
}
const parseLap = s => { const m = /(\d+):(\d+\.\d+)/.exec(s); return m ? +m[1] * 60 + +m[2] : null; };
const fmtLap = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(3).padStart(6, '0')}`;

$('#trackList').innerHTML = TRACKS.map((t, i) => `<button class="tl-btn" data-i="${i}"><span class="rn">R${String(i + 1).padStart(2, '0')}</span><span class="fl">${cc(t.flag)}</span><span><b>${t.gp}</b><small>${t.date}${t.sprint ? ' · Sprint' : ''}</small></span></button>`).join('');
$$('.tl-btn').forEach(b => b.addEventListener('click', () => selectTrack(+b.dataset.i)));

const tPath = $('#trackPath'), tGlow = $('#trackGlow'), tTrail = $('#trackTrail'), tCar = $('#trackCar'), tStart = $('#trackStart');
let trackAnim = { samples: [], times: [], total: 1, lap: 90, t0: 0, len: 1 };
function selectTrack(i) {
  const t = TRACKS[i];
  $$('.tl-btn').forEach((b, j) => b.classList.toggle('active', i === j));
  const d = catmull(t.pts);
  [tPath, tGlow, tTrail].forEach(p => p.setAttribute('d', d));
  const L = tPath.getTotalLength();
  tPath.style.strokeDasharray = L; tPath.style.strokeDashoffset = L;
  tPath.classList.remove('track-draw'); void tPath.getBBox(); tPath.classList.add('track-draw');
  tTrail.style.strokeDasharray = L;
  // samples with curvature-based speed
  const N = 500, S = [];
  for (let k = 0; k < N; k++) { const p = tPath.getPointAtLength(k / N * L); S.push([p.x, p.y]); }
  const times = [0]; let T = 0;
  for (let k = 0; k < N; k++) {
    const a = S[(k - 3 + N) % N], b = S[k], c = S[(k + 3) % N];
    const a1 = Math.atan2(b[1] - a[1], b[0] - a[0]), a2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
    let da = Math.abs(a2 - a1); if (da > Math.PI) da = 2 * Math.PI - da;
    const v = 1 / (1 + da * 9);
    T += 1 / v; times.push(T);
  }
  const lapSec = parseLap(t.rec) || (t.len / 225 * 3600);
  trackAnim = { samples: S, times, total: T, lap: lapSec, t0: performance.now() + 1200, len: L };
  tStart.setAttribute('cx', S[0][0]); tStart.setAttribute('cy', S[0][1]);
  $('#tvFlag').innerHTML = cc(t.flag);
  $('#tvName').textContent = t.gp;
  $('#tvCircuit').textContent = `${t.circuit} · ${t.city} · ${t.date} 2027${t.sprint ? ' · Sprint weekend' : ''}`;
  $('#tvRound').textContent = 'R' + String(i + 1).padStart(2, '0');
  $('#tvLen').textContent = t.len.toFixed(3) + ' km';
  $('#tvLaps').textContent = t.laps;
  $('#tvTurns').textContent = t.turns;
  $('#tvFirst').textContent = t.first;
  $('#tvDist').textContent = (t.len * t.laps).toFixed(1) + ' km';
  $('#tvType').textContent = t.type;
  $('#tvFact').textContent = t.fact; linkTerms($('#tvFact'));
  $('#tvRec').textContent = t.rec;
}
$('#tvDrive').addEventListener('click', () => {
  const a = $('.tl-btn.active'), t = TRACKS[a ? +a.dataset.i : 0];
  location.href = 'drive.html?track=' + t.id;
});
(function trackLoop() {
  requestAnimationFrame(trackLoop);
  const A = trackAnim; if (!A.samples.length) return;
  const now = performance.now();
  if (now < A.t0) { tCar.setAttribute('cx', A.samples[0][0]); tCar.setAttribute('cy', A.samples[0][1]); tTrail.style.strokeDashoffset = A.len; return; }
  const visualLap = clamp(A.lap / 10, 6, 11) * 1000; // compressed lap
  const el = ((now - A.t0) % visualLap) / visualLap;
  const target = el * A.total;
  let lo = 0, hi = A.times.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (A.times[m] < target) lo = m + 1; else hi = m; }
  const k = Math.min(A.samples.length - 1, Math.max(0, lo - 1));
  const [x, y] = A.samples[k];
  tCar.setAttribute('cx', x); tCar.setAttribute('cy', y);
  tTrail.style.strokeDashoffset = A.len * (1 - k / A.samples.length);
  $('#tvTimer').textContent = fmtLap(el * A.lap);
})();
setTimeout(() => { if (!$('.tl-btn.active')) selectTrack(0); }, 400);

/* =========================================================
   STRATEGY SIMULATOR
   ========================================================= */
(function strategy() {
  const LAPS = 57, BASE = 92, PIT = 22;
  const sel = { t1: 'medium', t2: 'hard', t3: 'soft' };
  const C = ['soft', 'medium', 'hard'];
  $$('.seg').forEach(seg => {
    seg.innerHTML = C.map(c => `<button data-c="${c}" style="color:${TYRES[c].color}">${TYRES[c].name}</button>`).join('');
    const key = seg.dataset.key;
    const upd = () => $$('button', seg).forEach(b => b.classList.toggle('active', b.dataset.c === sel[key]));
    $$('button', seg).forEach(b => b.addEventListener('click', () => { sel[key] = b.dataset.c; upd(); }));
    upd();
  });
  const p1 = $('#p1'), p2 = $('#p2'), two = $('#twoStop'), strat = $('.strat');
  p1.addEventListener('input', () => { $('#p1Val').textContent = p1.value; if (+p2.value <= +p1.value) { p2.value = +p1.value + 3; $('#p2Val').textContent = p2.value; } });
  p2.addEventListener('input', () => { if (+p2.value <= +p1.value) p2.value = +p1.value + 1; $('#p2Val').textContent = p2.value; });
  two.addEventListener('change', () => strat.classList.toggle('two', two.checked));

  function lapTime(c, age, lap) {
    const t = TYRES[c];
    const cliff = age > t.cliff ? .22 * Math.pow(age - t.cliff, 1.45) : 0;
    return BASE + t.pace + t.deg * age + cliff + (LAPS - lap) * .055;
  }
  function sim(plan) { // plan: [{c, from}] stints
    const laps = []; let total = 0;
    for (let lap = 1; lap <= LAPS; lap++) {
      let si = 0; for (let s = 0; s < plan.length; s++) if (lap >= plan[s].from) si = s;
      const st = plan[si], age = lap - st.from + 1;
      let lt = lapTime(st.c, age, lap);
      const pit = si > 0 && lap === st.from;
      if (pit) lt += PIT;
      laps.push({ lt, c: st.c, pit }); total += lt;
    }
    return { laps, total };
  }
  const legal = plan => new Set(plan.map(s => s.c)).size >= 2;
  let best = null;
  function findBest() {
    let b = { total: Infinity };
    for (const a of C) for (const c of C) {
      if (a === c) continue;
      for (let p = 5; p <= 52; p++) { const r = sim([{ c: a, from: 1 }, { c, from: p }]); if (r.total < b.total) b = { ...r, plan: [{ c: a, from: 1 }, { c, from: p }] }; }
    }
    for (const a of C) for (const c of C) for (const d of C) {
      const pl0 = [a, c, d]; if (new Set(pl0).size < 2) continue;
      for (let p = 8; p <= 40; p++) for (let q = p + 6; q <= 54; q++) {
        const plan = [{ c: a, from: 1 }, { c, from: p }, { c: d, from: q }];
        const r = sim(plan); if (r.total < b.total) b = { ...r, plan };
      }
    }
    return b;
  }
  const cv = $('#stratCanvas'), ctx = cv.getContext('2d');
  let user = null, anim = 0;
  function size() {
    const d = Math.min(2, devicePixelRatio || 1), r = cv.getBoundingClientRect();
    if (!r.width) return;
    cv.width = r.width * d; cv.height = r.height * d;
    const k = cv.width / cv.clientWidth; ctx.setTransform(k, 0, 0, k, 0, 0);     // the app shows this page zoomed
    if (!best) best = findBest();
    draw(1);
  }
  function draw(prog) {
    const w = cv.clientWidth, h = cv.clientHeight, pad = { l: 50, r: 16, t: 20, b: 34 };
    ctx.clearRect(0, 0, w, h);
    const series = [best, user].filter(Boolean);
    const all = series.flatMap(s => s.laps.map(l => l.pit ? l.lt - PIT : l.lt));
    const mn = all.length ? Math.min(...all) - .5 : 88, mx = all.length ? Math.min(Math.max(...all) + .5, mn + 12) : 98;
    const X = l => pad.l + (l - 1) / (LAPS - 1) * (w - pad.l - pad.r);
    const Y = v => pad.t + (1 - (clamp(v, mn, mx) - mn) / (mx - mn)) * (h - pad.t - pad.b);
    ctx.font = '11px Titillium Web, sans-serif'; ctx.fillStyle = '#6a6a7a'; ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.lineWidth = 1;
    for (let i = 0; i <= 5; i++) { const v = mn + (mx - mn) * i / 5, y = Y(v); ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke(); ctx.fillText(v.toFixed(1) + 's', 4, y + 4); }
    for (let l = 1; l <= LAPS; l += 7) ctx.fillText('L' + l, X(l) - 8, h - 10);
    if (!user) {
      if (best) {
        ctx.setLineDash([4, 5]); ctx.strokeStyle = 'rgba(180,140,255,.7)'; ctx.lineWidth = 1.5; ctx.beginPath();
        best.laps.forEach((l, i) => { const v = l.pit ? l.lt - PIT : l.lt; i ? ctx.lineTo(X(i + 1), Y(v)) : ctx.moveTo(X(1), Y(v)); });
        ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.fillStyle = '#c8c8d4'; ctx.font = '15px Titillium Web'; ctx.textAlign = 'center';
      ctx.fillText('The dashed line is the computer\'s best strategy.', w / 2, pad.t + 30);
      ctx.fillStyle = '#9a9aab';
      ctx.fillText('Set your tyres and pit lap, then press "Simulate Race" to try to beat it.', w / 2, pad.t + 52);
      ctx.textAlign = 'left';
      return;
    }
    const upto = Math.max(1, Math.floor(prog * LAPS));
    // best (dashed ghost)
    ctx.setLineDash([4, 5]); ctx.strokeStyle = 'rgba(180,140,255,.7)'; ctx.lineWidth = 1.5; ctx.beginPath();
    best.laps.slice(0, upto).forEach((l, i) => { const v = l.pit ? l.lt - PIT : l.lt; i ? ctx.lineTo(X(i + 1), Y(v)) : ctx.moveTo(X(1), Y(v)); });
    ctx.stroke(); ctx.setLineDash([]);
    // user
    ctx.lineWidth = 3;
    for (let i = 1; i < upto; i++) {
      const a = user.laps[i - 1], b = user.laps[i];
      ctx.strokeStyle = TYRES[b.c].color; ctx.shadowColor = TYRES[b.c].color; ctx.shadowBlur = 8;
      if (b.pit) { ctx.shadowBlur = 0; ctx.strokeStyle = '#00e0ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X(i + 1), pad.t); ctx.lineTo(X(i + 1), h - pad.b); ctx.stroke(); ctx.lineWidth = 3; ctx.fillStyle = '#00e0ff'; ctx.fillText('PIT', X(i + 1) + 4, pad.t + 12); continue; }
      ctx.beginPath(); ctx.moveTo(X(i), Y(a.pit ? a.lt - PIT : a.lt)); ctx.lineTo(X(i + 1), Y(b.lt)); ctx.stroke();
    }
    ctx.shadowBlur = 0;
    const last = user.laps[upto - 1];
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(X(upto), Y(last.pit ? last.lt - PIT : last.lt), 5, 0, 7); ctx.fill();
  }
  const fmt = s => `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${(s % 60).toFixed(3).padStart(6, '0')}`;
  $('#runStrat').addEventListener('click', () => {
    if (!best) best = findBest();
    const plan = [{ c: sel.t1, from: 1 }, { c: sel.t2, from: +p1.value }];
    if (two.checked) plan.push({ c: sel.t3, from: +p2.value });
    user = sim(plan);
    const res = $('#stratResult');
    const delta = user.total - best.total;
    const bestDesc = best.plan.map((s, i) => `${TYRES[s.c].name}${i ? ' (L' + s.from + ')' : ''}`).join(' → ');
    let verdict;
    if (!legal(plan)) verdict = `<span class="big bad">DISQUALIFIED</span>You must use at least two different dry compounds!`;
    else if (delta < .5) verdict = `<span class="big good">PERFECT CALL 🏆</span>${fmt(user.total)}: you matched the optimal strategy!`;
    else if (delta < 8) verdict = `<span class="big warn">+${delta.toFixed(1)} s</span>${fmt(user.total)}: close! Optimal was ${bestDesc}.`;
    else verdict = `<span class="big bad">+${delta.toFixed(1)} s</span>${fmt(user.total)}. Watch for the tyre "cliff". Optimal: ${bestDesc}.`;
    res.innerHTML = verdict;
    if (Engine.on) Engine.rev('blip');
    const t0 = performance.now();
    cancelAnimationFrame(anim);
    (function a(now) { const p = clamp((now - t0) / 1800, 0, 1); draw(p); if (p < 1) anim = requestAnimationFrame(a); })(t0);
  });
  addEventListener('resize', size);
  new IntersectionObserver(e => { if (e[0].isIntersecting) size(); }).observe(cv);
})();

/* =========================================================
   REACTION GAME
   ========================================================= */
(function reaction() {
  const box = $('#react'), msg = $('#reactMsg'), cols = $$('.light-col', $('#reactGantry'));
  let state = 'idle', timers = [], outAt = 0;
  let best = +localStorage.getItem('pw-react') || null;
  if (best) $('#rBest').textContent = best.toFixed(3);
  const clear = () => { timers.forEach(clearTimeout); timers = []; };
  function start() {
    state = 'arming'; box.classList.remove('jump', 'goflash');
    cols.forEach(c => c.classList.remove('on'));
    msg.innerHTML = 'WAIT FOR IT…<small>Hold back until the lights go out</small>';
    cols.forEach((c, i) => timers.push(setTimeout(() => { c.classList.add('on'); if (Engine.on) { Engine.init(); Engine.rev('blip'); } }, 900 * (i + 1))));
    timers.push(setTimeout(() => {
      cols.forEach(c => c.classList.remove('on'));
      outAt = performance.now(); state = 'go'; box.classList.add('goflash');
    }, 900 * 5 + 300 + Math.random() * 2800));
  }
  function hit() {
    if (state === 'idle' || state === 'result') return start();
    if (state === 'arming') {
      clear(); state = 'result'; cols.forEach(c => c.classList.remove('on')); box.classList.add('jump');
      msg.innerHTML = '🚨 JUMP START!<small>That\'s a 5-second penalty. Tap to try again</small>';
      return;
    }
    if (state === 'go') {
      const rt = (performance.now() - outAt) / 1000;
      state = 'result';
      $('#rLast').textContent = rt.toFixed(3);
      if (!best || rt < best) { best = rt; localStorage.setItem('pw-react', rt); $('#rBest').textContent = rt.toFixed(3); }
      const verdict = rt < .2 ? 'WORLD CHAMPION REFLEXES 🏆' : rt < .26 ? 'F1 GRADE ⚡' : rt < .35 ? 'F2 MATERIAL' : rt < .5 ? 'GOOD ROAD DRIVER' : 'STILL ON THE GRID 🐢';
      msg.innerHTML = `${rt.toFixed(3)}s<small>${verdict} · tap to go again</small>`;
    }
  }
  // reacting counts from the moment of the press; starting waits for a full tap, so scrolling past never starts it
  let used = false;
  box.addEventListener('pointerdown', () => { used = state === 'arming' || state === 'go'; if (used) hit(); });
  box.addEventListener('click', () => { if (!used) hit(); used = false; });
  addEventListener('keydown', e => {
    if (e.code !== 'Space' || document.body.classList.contains('in-game')) return;
    const r = box.getBoundingClientRect();
    if (r.top < innerHeight && r.bottom > 0 && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); hit(); }
  });
})();

/* =========================================================
   HISTORY TIMELINE + LEGENDS
   ========================================================= */
$('#tlTrack').innerHTML = TIMELINE.map(t => `<div class="tl-item"><div class="yr">${t.y}</div><div class="tl-card"><h4>${t.t}</h4><p>${t.d}</p></div></div>`).join('');
(function timeline() {
  const tl = $('#timeline');
  let down = false, sx = 0, sl = 0, vel = 0, lastX = 0;
  tl.addEventListener('pointerdown', e => { down = true; sx = e.clientX; sl = tl.scrollLeft; lastX = e.clientX; tl.classList.add('drag'); });
  addEventListener('pointerup', () => {
    if (!down) return; down = false; tl.classList.remove('drag');
    (function glide() { if (Math.abs(vel) < .5) return; tl.scrollLeft -= vel; vel *= .94; requestAnimationFrame(glide); })();
  });
  addEventListener('pointermove', e => { if (!down) return; tl.scrollLeft = sl - (e.clientX - sx); vel = e.clientX - lastX; lastX = e.clientX; });
  tl.addEventListener('wheel', e => {
    if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
    const max = tl.scrollWidth - tl.clientWidth;
    if ((e.deltaY > 0 && tl.scrollLeft < max - 2) || (e.deltaY < 0 && tl.scrollLeft > 2)) { e.preventDefault(); tl.scrollLeft += e.deltaY; }
  }, { passive: false });
  new IntersectionObserver((en, o) => {
    if (!en[0].isIntersecting) return;
    $$('.tl-item').forEach((it, i) => setTimeout(() => it.classList.add('in'), i * 90));
    o.disconnect();
  }, { threshold: .2 }).observe(tl);
})();
$('#legends').innerHTML = LEGENDS.map(l => `<div class="legend reveal"><div class="lt">${l.titles}</div><div class="crowns">${'★'.repeat(l.titles)}</div><b>${cc(l.f)} ${l.n}</b><small>${l.titles} titles · ${l.wins} wins · ${l.era}</small></div>`).join('');

/* =========================================================
   GLOSSARY
   ========================================================= */
const glInput = $('#glSearch');
function renderGlossary() {
  const q = glInput.value.trim().toLowerCase();
  const items = GLOSSARY.filter(([t, d]) => (!q || t.toLowerCase().includes(q) || d.toLowerCase().includes(q)));
  const hl = s => q ? s.replace(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'), '<mark>$1</mark>') : s;
  $('#glossaryList').innerHTML = items.map(([t, d], i) => `<div class="gl-item" style="animation-delay:${Math.min(i, 12) * 30}ms"><h4><span>${hl(t)}</span></h4><p>${hl(d)}</p></div>`).join('') || '<p class="note">No terms found. Try another word.</p>';
  $('#glCount').textContent = `${items.length} terms`;
}
glInput.addEventListener('input', renderGlossary);

/* =========================================================
   QUIZ
   ========================================================= */
(function quiz() {
  const box = $('#quizBox');
  let qs, i, score;
  const tag = ['', 'EASY', 'MEDIUM', 'HARD'];
  function startQuiz() {
    qs = [...QUIZ].sort((a, b) => a.lvl - b.lvl || Math.random() - .5);
    i = 0; score = 0; render();
  }
  function render() {
    if (i >= qs.length) return end();
    const q = qs[i];
    box.innerHTML = `
      <div class="qz-top"><span>QUESTION ${i + 1} / ${qs.length} <span class="qz-lvl">${tag[q.lvl]}</span></span><span>SCORE ${score}</span></div>
      <div class="qz-prog"><i style="width:${i / qs.length * 100}%"></i></div>
      <div class="qz-q">${q.q}</div>
      <div class="qz-a">${q.a.map((a, j) => `<button data-j="${j}">${String.fromCharCode(65 + j)}. ${a}</button>`).join('')}</div>`;
    $$('.qz-a button', box).forEach(b => b.addEventListener('click', () => answer(+b.dataset.j)));
  }
  function answer(j) {
    const q = qs[i], btns = $$('.qz-a button', box);
    btns.forEach(b => b.disabled = true);
    btns[q.c].classList.add('right');
    if (j === q.c) score++; else btns[j].classList.add('wrong');
    setTimeout(() => { i++; render(); }, 1100);
  }
  function end() {
    const pct = score / qs.length;
    const title = pct === 1 ? 'WORLD CHAMPION 🏆' : pct >= .75 ? 'RACE WINNER 🥇' : pct >= .5 ? 'POINTS FINISH' : 'BACK TO THE SIMULATOR';
    box.innerHTML = `<div class="qz-end"><div class="score">${score}/${qs.length}</div><h3 style="font-family:var(--display);margin-top:10px">${title}</h3><p>${pct < 1 ? 'Revisit the chapters you have not finished, then try again.' : 'You truly speak paddock.'}</p><button class="btn btn-red" id="qzAgain">Restart Quiz ↻</button></div>`;
    $('#qzAgain').addEventListener('click', startQuiz);
    Progress.quiz(score, qs.length);
    if (pct >= .75) confetti();
  }
  function confetti() {
    const cols = ['#e10600', '#fff', '#ffd400', '#00e0ff', '#000'];
    for (let k = 0; k < 120; k++) {
      const c = document.createElement('div'); c.className = 'confetti';
      c.style.left = Math.random() * 100 + 'vw';
      c.style.background = cols[k % cols.length];
      c.style.animationDuration = 2 + Math.random() * 2.5 + 's';
      c.style.animationDelay = Math.random() * .6 + 's';
      c.style.width = c.style.height = 6 + Math.random() * 8 + 'px';
      document.body.appendChild(c);
      setTimeout(() => c.remove(), 5500);
    }
  }
  startQuiz();
})();

/* =========================================================
   LEARNING PROGRESS — saved in localStorage
   ========================================================= */
const Progress = (() => {
  const KEY = 'pw-progress';
  const IDS = $$('main section[data-label]').map(s => s.id).filter(id => id !== 'drive');
  let st = { done: [], quiz: 0 };
  try { Object.assign(st, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const RANKS = [[0, 'Rookie'], [3, 'Racer'], [6, 'Pro'], [IDS.length, 'Champion']];
  function rank() {
    const n = st.done.length;
    let r = RANKS[0][1];
    RANKS.forEach(([min, name]) => { if (n >= min) r = name; });
    if (r === 'Champion' && st.quiz < .75) r = 'Pro';
    return r;
  }
  const listeners = [];
  function changed() { save(); listeners.forEach(f => f()); }
  return {
    IDS,
    has: id => st.done.includes(id),
    count: () => st.done.length,
    rank,
    onChange: f => listeners.push(f),
    mark(id) {
      if (!IDS.includes(id) || st.done.includes(id)) return;
      const before = rank();
      st.done.push(id); changed();
      const lbl = document.getElementById(id).dataset.label;
      toast(`✓ ${lbl} done · ${st.done.length}/${IDS.length}`);
      if (rank() !== before) setTimeout(() => toast(`Rank up: ${rank()}!`, true), 1600);
    },
    quiz(score, total) {
      st.quiz = Math.max(st.quiz, score / total);
      if (!st.done.includes('quiz')) this.mark('quiz'); else changed();
    }
  };
})();
function toast(msg, big) {
  const t = document.createElement('div');
  t.className = 'toast' + (big ? ' big' : '');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('out'), 2600);
  setTimeout(() => t.remove(), 3200);
}
/* a section counts as done once you have spent a few seconds in it and reached
   its end (the quiz once you finish it), so jumping past it does not count */
const dwell = {}, endsVisible = new Set(), DWELL_MIN = 5;
function checkDone() { endsVisible.forEach(id => { if ((dwell[id] || 0) >= DWELL_MIN) { Progress.mark(id); endsVisible.delete(id); } }); }
const endObs = new IntersectionObserver(entries => entries.forEach(e => {
  const id = e.target.parentElement.id;
  if (e.isIntersecting && !Progress.has(id)) endsVisible.add(id); else endsVisible.delete(id);
  checkDone();
}), { rootMargin: '0px 0px -15% 0px' });
setInterval(() => {
  if (!activeSec || activeSec === 'hero' || activeSec === 'drive' || document.hidden) return;
  dwell[activeSec] = (dwell[activeSec] || 0) + 1;
  checkDone();
}, 1000);
Progress.IDS.forEach(id => {
  if (id === 'quiz' || Progress.has(id)) return;
  const end = document.createElement('div'); end.className = 'sec-end';
  document.getElementById(id).appendChild(end);
  endObs.observe(end);
});
function paintRank() {
  const frac = Progress.count() / Progress.IDS.length;
  $('#rankRing').style.strokeDashoffset = 94.25 * (1 - frac);
  $('#rankName').textContent = Progress.rank();
  $('#rankChip').title = `${Progress.count()} of ${Progress.IDS.length} sections done`;
}

function paintDone() {
  $$('.nav-links a').forEach(a => a.classList.toggle('done', Progress.has(a.getAttribute('href').slice(1))));
}
Progress.onChange(() => { paintRank(); paintDone(); });
paintRank(); paintDone();

/* =========================================================
   TEAM HEAD TO HEAD
   ========================================================= */
(function compare() {
  const A = $('#cmpA'), B = $('#cmpB'), body = $('#cmpBody');
  const opts = TEAMS.map((t, i) => `<option value="${i}">${t.name}</option>`).join('');
  A.innerHTML = opts; B.innerHTML = opts; A.value = 0; B.value = 1;
  const maxW = Math.max(...TEAMS.map(t => t.wcc)), maxD = Math.max(...TEAMS.map(t => t.wdc));
  function bar(v, max, side, color) {
    return `<div class="cmp-bar ${side}"><i style="width:${max ? Math.max(v / max * 100, v ? 4 : 0) : 0}%;background:${color}"></i><b>${v}</b></div>`;
  }
  function render() {
    const a = TEAMS[+A.value], b = TEAMS[+B.value];
    const row = (label, va, vb) => `<div class="cmp-row"><div class="cv l">${va}</div><span class="cl">${label}</span><div class="cv r">${vb}</div></div>`;
    body.innerHTML = `
      <div class="cmp-cars">
        <div class="cmp-team" style="--tc:${a.color}">${carSvg('cmp-car')}<b>${a.name}</b><small>${a.full}</small></div>
        <div class="cmp-team" style="--tc:${b.color}">${carSvg('cmp-car flip')}<b>${b.name}</b><small>${b.full}</small></div>
      </div>
      ${row("Constructors' titles", bar(a.wcc, maxW, 'l', a.color), bar(b.wcc, maxW, 'r', b.color))}
      ${row("Drivers' titles", bar(a.wdc, maxD, 'l', a.color), bar(b.wdc, maxD, 'r', b.color))}
      ${row('First entry', a.founded, b.founded)}
      ${row('Power unit', a.pu, b.pu)}
      ${row('Base', a.base, b.base)}
      ${row('Drivers', a.drivers.map(d => `${cc(d.f)} ${d.n}`).join('<br>'), b.drivers.map(d => `${cc(d.f)} ${d.n}`).join('<br>'))}`;
    const cars = $$('.cmp-car', body);
    paintCar(cars[0], a.color, a.color2); paintCar(cars[1], b.color, b.color2);
  }
  [A, B].forEach(s => s.addEventListener('change', render));
  render();
})();

/* =========================================================
   KEYBOARD SHORTCUTS
   ========================================================= */
(function shortcuts() {
  const km = $('#keysModal');
  const open = () => { km.classList.add('open'); };
  const close = () => { km.classList.remove('open'); };
  $('#keysClose').addEventListener('click', close);
  $('.modal-bg', km).addEventListener('click', close);
  addEventListener('keydown', e => {
    if (e.key === 'Escape') return close();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    if ($('#teamModal').classList.contains('open')) return;
    const k = e.key;
    if (k === 'j' || k === 'J' || k === 'k' || k === 'K') {
      const secs = $$('main section[id]');
      const i = Math.max(0, secs.findIndex(x => x.id === activeSec));
      const n = clamp(i + (k.toLowerCase() === 'j' ? 1 : -1), 0, secs.length - 1);
      secs[n].scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (k === 'h' || k === 'H') { scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (k === 'd' || k === 'D') { location.href = 'drive.html'; return; }
    if (k === '?') { km.classList.contains('open') ? close() : open(); return; }
    if (k === '/') {
      e.preventDefault();
      $('#glossary').scrollIntoView({ behavior: 'smooth' });
      $('#glSearch').focus({ preventScroll: true });
      return;
    }
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      const r = $('#tracks').getBoundingClientRect();
      if (r.top > innerHeight * .6 || r.bottom < innerHeight * .4) return;
      e.preventDefault();
      const a = $('.tl-btn.active'), i = a ? +a.dataset.i : 0;
      const n = (i + (k === 'ArrowRight' ? 1 : -1) + TRACKS.length) % TRACKS.length;
      selectTrack(n);
      const btn = $$('.tl-btn')[n], list = $('#trackList');
      if (getComputedStyle(list).flexDirection === 'row') list.scrollLeft = btn.offsetLeft - list.clientWidth / 2;
      else list.scrollTop = btn.offsetTop - list.offsetTop - list.clientHeight / 2 + btn.offsetHeight / 2;
    }
  });
})();

/* =========================================================
   INIT
   ========================================================= */
$$('main section[data-label]').forEach(sec => { if (sec.id !== 'glossary' && sec.id !== 'quiz') linkTerms(sec); });
renderGlossary();
bindTilt();
observeReveals();
startIntro();
})();
