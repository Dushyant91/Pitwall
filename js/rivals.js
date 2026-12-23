/* =========================================================
   PITWALL — DRIVE: AI opponents
   Each rival follows the lap as a distance from the line (s) and
   a sideways offset (lat). Its speed comes from the same reference
   profile as the medal times, slowed by its own pace, so nobody is
   sped up or held back to match you.
   ========================================================= */
(() => {
'use strict';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const approach = (v, t, d) => v < t ? Math.min(t, v + d) : Math.max(t, v - d);

const LEN = 5.2, WID = 1.95;                 // car size used for contact, metres
const SLOT = 8, AHEAD = 2;                   // grid: metres between slots, cars starting in front of you
// lap time against the reference lap: quickest and slowest rival. Medals: gold sits at about the quickest.
const PACE = { easy: [1.1, 1.4], rookie: [1.04, 1.24], pro: [1.02, 1.2] };

class Rivals {
  /** g: the game. n: how many. opt: { vp: reference speeds, acc: v => m/s², teams, lite } */
  constructor(g, n, opt) {
    this.g = g; this.vp = opt.vp; this.acc = opt.acc;
    const { N, k, ds, halfW } = g;
    // racing line: towards the inside of corners, smoothed so cars drift across gently
    const raw = new Float32Array(N), w = Math.round(45 / ds);
    for (let i = 0; i < N; i++) raw[i] = Math.sign(k[i]) * Math.min(1, Math.abs(k[i]) * 45) * Math.max(0, halfW - 2.4);
    this.line = new Float32Array(N);
    for (let i = 0; i < N; i++) { let a = 0; for (let d = -w; d <= w; d++) a += raw[(i + d + N) % N]; this.line[i] = a / (2 * w + 1); }
    this.build(n, opt);
  }

  /* ---------------- cars ---------------- */
  /** one mesh per rival: your car's shape joined into a single piece, coloured per team */
  build(n, { teams, lite, far }) {
    const g = this.g, T = g.T;
    this.far = far;
    this.mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .2 });
    const order = teams.filter(t => t !== g.team).sort(() => Math.random() - .5).slice(0, n);
    // a full model close up, a simplified one further away
    const near = this.shape(lite), light = this.shape(true, .1);
    this.cars = order.map(team => {
      const mk = shape => { const m = new T.Mesh(shape(team), this.mat); m.castShadow = !lite; m.receiveShadow = !lite; m.rotation.order = 'YXZ'; g.scene.add(m); return m; };
      const lod = mk(light), full = mk(near);
      const shade = new T.Mesh(g.contact.geometry, g.contact.material); shade.rotation.order = 'YXZ'; shade.renderOrder = 1;
      g.scene.add(shade);
      return { team, lod, full, shade };
    });
    this.objects = this.cars.flatMap(r => [r.lod, r.full, r.shade]);
  }
  /** joins the player's car into one geometry; returns team => painted copy. cell: merge points closer than this (m) for a simpler shape */
  shape(lite, cell = 0) {
    const g = this.g, T = g.T, src = g.carGroup, [paint, paint2] = g.paintMats;
    src.updateMatrixWorld(true);
    const inv = src.matrixWorld.clone().invert(), parts = [], wheels = new Set(g.wheels.map(q => q.pivot));
    const inWheel = o => { for (let q = o; q && q !== src; q = q.parent) if (wheels.has(q)) return true; return false; };
    const add = (geo, m4, hex, tag) => parts.push({ geo, m4, col: new T.Color(hex), tag });
    src.traverse(o => {
      if (!o.isMesh || !o.material.color || o.material.colorWrite === false) return;
      const wheel = inWheel(o), tris = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
      if (lite && (wheel || tris < 60)) return;               // phones: plain tyres, no tiny parts
      add(o.geometry, new T.Matrix4().multiplyMatrices(inv, o.matrixWorld), o.material.color, o.material === paint ? 1 : o.material === paint2 ? 2 : 0);
    });
    if (lite) g.wheels.forEach(q => {
      const box = new T.Box3().setFromObject(q.pivot), size = box.getSize(new T.Vector3()), mid = box.getCenter(new T.Vector3()).applyMatrix4(inv);
      const tyre = new T.CylinderGeometry(size.y / 2, size.y / 2, size.x, 16); tyre.rotateZ(Math.PI / 2);
      add(tyre, new T.Matrix4().makeTranslation(mid.x, mid.y, mid.z), 0x0c0c0e, 0);
    });
    let nv = 0, ni = 0;
    parts.forEach(p => { p.nv = p.geo.attributes.position.count; p.ni = p.geo.index ? p.geo.index.count : p.nv; nv += p.nv; ni += p.ni; });
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni), v = new T.Vector3(), nm = new T.Matrix3();
    let a = 0, b = 0;
    parts.forEach(p => {
      const P = p.geo.attributes.position, Q = p.geo.attributes.normal, I = p.geo.index; nm.getNormalMatrix(p.m4); p.at = a;
      for (let i = 0; i < p.nv; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(p.m4).toArray(pos, (a + i) * 3);
        v.fromBufferAttribute(Q, i).applyMatrix3(nm).normalize().toArray(nor, (a + i) * 3);
      }
      for (let i = 0; i < p.ni; i++) idx[b + i] = a + (I ? I.getX(i) : i);
      a += p.nv; b += p.ni;
    });
    const aPos = new T.BufferAttribute(pos, 3), aNor = new T.BufferAttribute(nor, 3), aIdx = new T.BufferAttribute(idx, 1);
    if (cell) return this.simplify(parts, pos, nor, idx, nv, cell);
    return team => {
      const c1 = new T.Color(team.color), c2 = new T.Color(team.color2), col = new Float32Array(nv * 3);
      parts.forEach(p => { const c = p.tag === 1 ? c1 : p.tag === 2 ? c2 : p.col; for (let i = 0; i < p.nv; i++) c.toArray(col, (p.at + i) * 3); });
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', aPos); geo.setAttribute('normal', aNor); geo.setAttribute('color', new T.BufferAttribute(col, 3)); geo.setIndex(aIdx);
      return geo;
    };
  }

  /** points in the same small cube (and of the same part colour) become one; triangles that collapse are dropped */
  simplify(parts, pos, nor, idx, nv, cell) {
    const T = this.g.T, ids = new Map(), at = new Uint32Array(nv), P = [], Q = [], cnt = [], tone = [], tones = new Map();
    parts.forEach(p => {
      const tk = p.tag + p.col.getHexString(); if (!tones.has(tk)) tones.set(tk, { n: tones.size, tag: p.tag, col: p.col });
      const to = tones.get(tk);
      for (let i = p.at; i < p.at + p.nv; i++) {
        const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
        const key = `${to.n},${Math.round(x / cell)},${Math.round(y / cell * 1.4)},${Math.round(z / cell)}`;
        let q = ids.get(key);
        if (q == null) { q = cnt.length; ids.set(key, q); P.push(0, 0, 0); Q.push(0, 0, 0); cnt.push(0); tone.push(to); }
        at[i] = q; cnt[q]++;
        P[q * 3] += x; P[q * 3 + 1] += y; P[q * 3 + 2] += z;
        Q[q * 3] += nor[i * 3]; Q[q * 3 + 1] += nor[i * 3 + 1]; Q[q * 3 + 2] += nor[i * 3 + 2];
      }
    });
    cnt.forEach((n, q) => {
      const l = Math.hypot(Q[q * 3], Q[q * 3 + 1], Q[q * 3 + 2]);
      for (let e = 0; e < 3; e++) { P[q * 3 + e] /= n; Q[q * 3 + e] = l > 1e-3 ? Q[q * 3 + e] / l : e === 1 ? 1 : 0; }
    });
    const out = [], seen = new Set();
    for (let i = 0; i < idx.length; i += 3) {
      const a = at[idx[i]], b = at[idx[i + 1]], c = at[idx[i + 2]];
      if (a === b || b === c || a === c) continue;
      const m = Math.min(a, b, c), k = m === a ? `${a},${b},${c}` : m === b ? `${b},${c},${a}` : `${c},${a},${b}`;
      if (seen.has(k)) continue; seen.add(k); out.push(a, b, c);
    }
    const aPos = new T.BufferAttribute(new Float32Array(P), 3), aNor = new T.BufferAttribute(new Float32Array(Q), 3), aIdx = new T.BufferAttribute(new Uint32Array(out), 1);
    return team => {
      const c1 = new T.Color(team.color), c2 = new T.Color(team.color2), col = new Float32Array(tone.length * 3);
      tone.forEach((to, i) => (to.tag === 1 ? c1 : to.tag === 2 ? c2 : to.col).toArray(col, i * 3));
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', aPos); geo.setAttribute('normal', aNor); geo.setAttribute('color', new T.BufferAttribute(col, 3)); geo.setIndex(aIdx);
      return geo;
    };
  }

  /** put everyone on the grid */
  reset() {
    this.youEnd = null; this.live = null;
    const g = this.g, L = g.L, n = this.cars.length, [p0, p1] = PACE[g.mode] || PACE.rookie, you = g.gridBack * g.ds;
    // quicker cars start further forward, with a little shuffle
    const pace = this.cars.map((_, i) => lerp(p0, p1, n > 1 ? i / (n - 1) : .4) + (Math.random() - .5) * .02);
    this.cars.forEach((r, i) => {
      const slot = i < AHEAD ? AHEAD - i : -(i - AHEAD + 1);   // +2, +1, [you], -1, -2 ...
      Object.assign(r, {
        s: -you + slot * SLOT, lat: slot % 2 ? 2.8 : -2.8, latV: 0, v: 0, pace: pace[i], side: 0, react: .12 + Math.random() * .3,
        wob: Math.random() * 100, t: null, pit: 0, pitDone: false, hitT: 0,
        pitLap: g.totalLaps >= 8 ? Math.round(g.totalLaps / 2) + (Math.random() * 3 | 0) - 1 : 0, fresh: 0, gone: false,
      });
      r.lat = clamp(r.lat, 1.2 - g.halfW, g.halfW - 1.2);
    });
    this.lastPos = this.position(); this.posT = 0; this.L = L;
  }

  /* ---------------- racing ---------------- */
  /** your distance since the start, on the same scale as the rivals' */
  get you() { const g = this.g; return this.youEnd != null ? this.youEnd : (g.lap - 1) * g.L + g.progress(); }
  position() { const y = this.you; return 1 + this.cars.reduce((a, r) => a + (r.s > y ? 1 : 0), 0); }
  /** signed gap along the lap from a to b, ignoring laps */
  gap(a, b) { const L = this.g.L; let d = (b - a) % L; if (d > L / 2) d -= L; if (d < -L / 2) d += L; return d; }

  tick(dt) {
    const g = this.g, { N, ds, L, halfW } = g, racing = g.state !== 'grid', c = g.car, lim = halfW - 1.15;
    const solid = !g.pitStop && g.noHit <= 0 && g.state === 'race';
    const me = solid ? { s: this.you, v: Math.max(0, c.v * Math.cos(c.h - c.beta - g.heading(g.idx))), lat: g.lat, me: true } : null;
    if (racing) for (const r of this.cars) {
      if (r.react > 0) { r.react -= dt; continue; }
      if (r.pit > 0) { r.pit -= dt; r.gone = r.pit > 0; if (!r.gone) { r.v = 18; r.fresh = r.s / L; } continue; }
      const lapPos = ((r.s % L) + L) % L, i = Math.floor(lapPos / ds) % N, f = lapPos / ds - Math.floor(lapPos / ds);
      r.wob += dt;
      // slower as the tyres wear, plus a slow wander: nobody drives every lap the same
      const wear = 1 + .0045 * Math.max(0, r.s / L - r.fresh), form = 1 + .012 * Math.sin(r.wob * .21) + .006 * Math.sin(r.wob * .9);
      let vt = lerp(this.vp[i], this.vp[(i + 1) % N], f) / (r.pace * wear * form);
      let want = this.line[(i + Math.round(r.v * .35 / ds)) % N], brake = false;
      // traffic: go round it if there is room, else queue behind
      let near = null, nd = Infinity;
      const look = o => {
        if (o === r || o.gone || (o.react > 0 && !racing)) return;
        const d = this.gap(r.s, o.s);
        if (Math.abs(d) < LEN + 2.5) {                         // side by side: leave a car's width
          const dl = r.lat - o.lat, room = o.me ? 2.9 : 2.6;
          if (Math.abs(want - o.lat) < room) want = clamp(o.lat + (dl >= 0 ? room : -room), -lim, lim);
        }
        const reach = 9 + Math.max(0, r.v - o.v) * .7 + Math.max(0, r.v * r.v - o.v * o.v) / 55;
        if (d > 0 && d < Math.max(reach, 14) && d < nd && (Math.abs(o.lat - want) < 2.4 || Math.abs(o.lat - r.lat) < 2.2)) { near = o; nd = d; }
      };
      this.cars.forEach(look); if (me) look(me);
      if (near) {
        const A = near.lat + 2.7, B = near.lat - 2.7, okA = A <= lim, okB = B >= -lim;
        if (!r.side || (r.side > 0 ? !okA : !okB)) r.side = okA && okB ? (Math.abs(A - r.lat) < Math.abs(B - r.lat) ? 1 : -1) : okA ? 1 : okB ? -1 : 0;
        if (r.side && (r.v > near.v - 1 || vt > near.v + 1)) want = r.side > 0 ? A : B;
        if (Math.abs(near.lat - r.lat) < 2.1) { const keep = LEN + (near.me ? 2.2 : 1), room = Math.max(0, nd - keep); vt = Math.min(vt, Math.sqrt(near.v * near.v + 2 * 14 * room)); if (nd < keep + .3) vt = Math.min(vt, near.v * .97); brake = true; }
      } else r.side = 0;
      want = clamp(want, -lim, lim);
      const lv = clamp((want - r.lat) * 1.6, -1, 1) * Math.min(4.2, .4 + r.v * .16);
      r.latV = approach(r.latV, lv, dt * 9);
      r.lat = clamp(r.lat + r.latV * dt, -lim, lim);
      r.v = r.v < vt ? Math.min(vt, r.v + this.acc(r.v) * .97 * dt) : Math.max(vt, r.v - (brake ? 44 : 40) * dt);
      const before = r.s; r.s += Math.max(0, r.v) * dt;
      if (r.t == null && r.s >= g.totalLaps * L) r.t = g.raceT;
      if (r.pitLap && !r.pitDone && before < r.pitLap * L && r.s >= r.pitLap * L) { r.pitDone = true; r.pit = 9 + Math.random() * .8; r.gone = true; r.v = 0; }
    }
    if (racing) this.separate(dt);
    if (me) this.contacts(dt);
    // tell the driver about places won and lost, once they have settled
    if (g.state === 'race' && g.raceT > 4) {
      const p = this.position();
      this.posT = p === this.lastPos ? 0 : this.posT + dt;
      if (this.posT > .8) { const up = p < this.lastPos; g.msg(up ? `UP TO P${p}` : `DOWN TO P${p}`, up ? '#3dff7a' : '#ff8a3d', 1100); this.lastPos = p; this.posT = 0; }
    }
  }

  /** two rivals never share the same piece of road: slide apart, or the one behind gives way */
  separate(dt) {
    const lim = this.g.halfW - 1.15, C = this.cars;
    for (let i = 0; i < C.length; i++) for (let j = 0; j < i; j++) {
      const a = C[i], b = C[j]; if (a.gone || b.gone) continue;
      const d = this.gap(a.s, b.s), dl = b.lat - a.lat, ox = LEN + .3 - Math.abs(d), oy = WID + .15 - Math.abs(dl);
      if (ox <= 0 || oy <= 0) continue;
      const q = dl || (i % 2 ? 1 : -1), side = Math.sign(q), move = Math.min(oy, 5 * dt) / 2;
      a.lat = clamp(a.lat - side * move, -lim, lim); b.lat = clamp(b.lat + side * move, -lim, lim);
      if (oy > .5) { const back = d > 0 ? a : b, front = d > 0 ? b : a; back.v = Math.min(back.v, front.v * .96); back.s -= Math.min(ox, 4 * dt); }
    }
  }
  /** bumping: cars push apart, a hard nose-to-tail hit breaks your wing */
  contacts(dt) {
    const g = this.g, c = g.car, i = g.idx;
    for (const r of this.cars) {
      r.hitT = Math.max(0, r.hitT - dt);
      if (r.gone) continue;
      const d = this.gap(this.you, r.s), dl = r.lat - g.lat, ox = LEN - Math.abs(d), oy = WID - Math.abs(dl);
      if (ox <= 0 || oy <= 0) continue;
      const first = r.hitT === 0, closing = d > 0 ? c.v - r.v : r.v - c.v;
      r.hitT = .5;
      if (oy < ox * .55) {                                     // wheel to wheel
        const push = oy / 2 * (dl >= 0 ? 1 : -1);
        r.lat = clamp(r.lat + push, 1.15 - g.halfW, g.halfW - 1.15); r.latV = Math.sign(push) * 1.2;
        c.x -= g.nx[i] * push; c.z -= g.nz[i] * push; c.v *= 1 - .25 * dt;
      } else if (d > 0) {                                      // you ran into the car in front
        r.s += ox * .5; c.x -= g.tx[i] * ox * .5; c.z -= g.tz[i] * ox * .5;
        if (closing > 0) { c.v = Math.max(0, r.v - closing * .15); r.v += closing * .35; if (first && closing > 7) g.damageWing(dl >= 0 ? 'R' : 'L', clamp((closing - 5) / 45, .08, .7)); }
      } else {                                                 // someone ran into you
        r.s -= ox * .5; c.x += g.tx[i] * ox * .5; c.z += g.tz[i] * ox * .5;
        if (closing > 0) { r.v = Math.max(0, c.v - closing * .15); if (!g.rev) c.v += closing * .3; }
      }
      if (first) {
        const rub = Math.abs(closing) < 3 || oy < ox * .55;     // a rub is felt; only a real hit gets the thud and the message
        g.shake = Math.max(g.shake, rub ? .2 : .5); g.buzz(rub ? 25 : 60, rub ? .25 : .5);
        if (!rub) { if (g.audio) g.audio.thud(); if (closing <= 7 || d <= 0) g.msg('CONTACT', '#ff8a3d', 700); }
      }
    }
  }
  /** slipstream: 0 to 1, from the car you are tucked in behind */
  towFor(c) {
    if (c.v < 40) return 0;
    let t = 0;
    for (const r of this.cars) { const d = this.gap(this.you, r.s); if (!r.gone && d > 4 && d < 38 && Math.abs(r.lat - this.g.lat) < 1.8) t = Math.max(t, 1 - (d - 4) / 34); }
    return t;
  }

  /* ---------------- drawing ---------------- */
  draw() {
    const g = this.g, { N, ds, L } = g;
    for (const r of this.cars) {
      const u = (((r.s % L) + L) % L) / ds, i = Math.floor(u) % N, j = (i + 1) % N, f = u - Math.floor(u);
      const tx = lerp(g.tx[i], g.tx[j], f), tz = lerp(g.tz[i], g.tz[j], f), nx = -tz, nz = tx;
      r.x = lerp(g.px[i], g.px[j], f) + nx * r.lat; r.z = lerp(g.pz[i], g.pz[j], f) + nz * r.lat;
      const far = Math.hypot(r.x - g.camera.position.x, r.z - g.camera.position.z);
      const show = !r.gone && far < 700;
      const full = show && far < this.far, mesh = full ? r.full : r.lod;
      r.lod.visible = show && !full; r.full.visible = full; r.shade.visible = show && far < 160;
      if (!show) continue;
      const v = Math.max(8, r.v), h = Math.atan2(tx * v + nx * r.latV, tz * v + nz * r.latV);
      const y = s => { const q = u + s / ds, a = Math.floor(q); return g.yAt((a + N) % N, q - a); };
      const yF = y(1.7), yR = y(-1.7), tilt = Math.atan((yF - yR) / 3.4), yy = (yF + yR) / 2;
      mesh.position.set(r.x, yy + .014, r.z); mesh.rotation.set(-tilt, h, 0);
      r.shade.position.set(r.x, yy + .058, r.z); r.shade.rotation.set(-tilt, h, 0);
    }
  }
  /** the loudest other engine: { vol, pan, rate } */
  sound() {
    const g = this.g, c = g.car, sx = Math.sin(c.h), sz = Math.cos(c.h);
    let best = null, bd = 90;
    for (const r of this.cars) { if (r.gone || r.x == null) continue; const d = Math.hypot(r.x - c.x, r.z - c.z); if (d < bd) { bd = d; best = r; } }
    if (!best) return null;
    const dx = best.x - c.x, dz = best.z - c.z, side = (dx * -sz + dz * sx) / Math.max(1, bd), ahead = (dx * sx + dz * sz) / Math.max(1, bd);
    return { vol: Math.pow(1 - bd / 90, 2), pan: clamp(side, -1, 1) * .8, rate: (.62 + .4 * ((best.v % 13) / 13)) * (1 - clamp((best.v - c.v) * ahead, -40, 40) / 340) };
  }

  /* ---------------- replay ---------------- */
  snap() { const a = new Float32Array(this.cars.length * 3); this.cars.forEach((r, i) => { a[i * 3] = r.s; a[i * 3 + 1] = r.lat; a[i * 3 + 2] = r.gone ? 1 : 0; }); return a; }
  save() { this.live = this.cars.map(r => [r.s, r.lat, r.gone, r.v, r.latV]); }
  restore() { if (this.live) this.cars.forEach((r, i) => { [r.s, r.lat, r.gone, r.v, r.latV] = this.live[i]; }); this.live = null; }
  show(a, b, u, span) { this.cars.forEach((r, i) => { r.s = lerp(a[i * 3], b[i * 3], u); r.lat = lerp(a[i * 3 + 1], b[i * 3 + 1], u); r.gone = !!a[i * 3 + 2]; r.v = (b[i * 3] - a[i * 3]) / Math.max(.01, span); r.latV = (b[i * 3 + 1] - a[i * 3 + 1]) / Math.max(.01, span); }); }

  /* ---------------- result ---------------- */
  /** final order. Cars still running are placed by the time they are on course for */
  result() {
    const g = this.g, end = g.totalLaps * g.L, mine = g.raceT + g.penTotal + g.penalty;
    const list = this.cars.map(r => ({ team: r.team, t: r.t != null ? r.t : g.raceT + (end - r.s) / Math.max(15, Math.max(0, r.s) / Math.max(1, g.raceT)), est: r.t == null }));
    list.push({ team: g.team, t: mine, you: true });
    list.sort((a, b) => a.t - b.t);
    this.youEnd = end;
    return { list, pos: list.findIndex(q => q.you) + 1, mine };
  }
}
window.PW_RIVALS = Rivals;
})();
