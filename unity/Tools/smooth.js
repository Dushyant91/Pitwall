/* Circuits come as outlines with a point every 40 to 50 m. Joining those directly bunches the bend up at each point, so every
   corner is far too sharp. This lays a curve through them whose bend changes as gently as it can, the way roads are built:
   each point may move a little (its survey error), tight corners less than fast ones. Used by export.mjs. */
(function (root) {
  /* three.js measures length along a curve with 200 samples unless told otherwise: far too few for a whole lap */
  root.pwCurve = (T, P) => { const c = new T.CatmullRomCurve3(P, true, 'centripetal'); c.arcLengthDivisions = Math.max(6000, P.length * 6); return c; };
  root.pwSmooth = function (T, curve, raw, opt) {
    const { pull = .015, err = 1 } = opt || {}, step = 3; curve = root.pwCurve(T, raw); let P = null, L = curve.getLength(), n = Math.round(L / step);
    // where along the lap each outline point sits
const K = raw.length, len = curve.getLengths(K * 60), at = raw.map((_, k) => len[k * 60] / len[K * 60]);
    P = curve.getSpacedPoints(n).slice(0, n);
    // how sharply the outline turns at each point: tight corners are surveyed with closer points and must keep their shape
    const w = raw.map((b, k) => { const a = raw[(k - 1 + K) % K], c = raw[(k + 1) % K], l1 = Math.hypot(b.x - a.x, b.z - a.z), l2 = Math.hypot(c.x - b.x, c.z - b.z), t = Math.abs(Math.atan2((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x), (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z))) / ((l1 + l2) / 2); const e = err * Math.min(4, Math.max(.5, .012 / Math.max(t, 1e-4) * 1.6)); return 1 / (e * e); });
    const lam = 26000 * pull, solve = d => {
      const b = new Float64Array(n), D = new Float64Array(n); raw.forEach((r, k) => { const f = at[k] * n, i = Math.floor(f) % n, u = f - Math.floor(f), j = (i + 1) % n; b[i] += w[k] * (1 - u) * r[d]; b[j] += w[k] * u * r[d]; D[i] += w[k] * (1 - u); D[j] += w[k] * u; });
      const A = x => { const g = new Float64Array(n), o = new Float64Array(n); for (let i = 0; i < n; i++) g[i] = x[(i + 2) % n] - 3 * x[(i + 1) % n] + 3 * x[i] - x[(i - 1 + n) % n]; for (let i = 0; i < n; i++) o[i] = lam * (g[(i - 2 + n) % n] - 3 * g[(i - 1 + n) % n] + 3 * g[i] - g[(i + 1) % n]) + D[i] * x[i]; return o; };
      const x = Float64Array.from(P, p => p[d]), Ax = A(x), r = b.map((v, i) => v - Ax[i]), M = D.map(v => 1 / (v + 20 * lam)), z = r.map((v, i) => v * M[i]), p = z.slice(); let rz = r.reduce((s, v, i) => s + v * z[i], 0); const r0 = rz;
      for (let it = 0; it < 6000 && rz > r0 * 1e-12; it++) { const Ap = A(p); let pAp = 0; for (let i = 0; i < n; i++) pAp += p[i] * Ap[i]; const a = rz / pAp; let q = 0; for (let i = 0; i < n; i++) { x[i] += a * p[i]; r[i] -= a * Ap[i]; z[i] = r[i] * M[i]; q += r[i] * z[i]; } const be = q / rz; rz = q; for (let i = 0; i < n; i++) p[i] = z[i] + be * p[i]; }
      return x;
    };
    const X = solve('x'), Z = solve('z'); P = P.map((p, i) => new T.Vector3(X[i], 0, Z[i])); const c = root.pwCurve(T, P);
    c.moved = Math.max(...raw.map((r, k) => { const f = at[k] * n, i = Math.floor(f) % n, u = f - Math.floor(f), j = (i + 1) % n; return Math.hypot(X[i] + (X[j] - X[i]) * u - r.x, Z[i] + (Z[j] - Z[i]) * u - r.z); })); return c;
  };
  /* height of the hills as they are drawn. The world code works with an exact formula, but the drawn hills are a ring-shaped net with wide meshes, so trees, houses and fields
     hung metres above or below it (up to 17 m in the dunes of Zandvoort). From the moment the net exists, everything is placed on the net. */
  root.pwGround = ({ pos, idx, AS, RS, R0, R1, cx, cz }) => {
    const drawn = new Set(); for (let k = 0; k < idx.length; k += 3) drawn.add(idx[k] * 2 + (idx[k + 1] === idx[k] + 1 ? 0 : 1));
    const flat = (a, b, c, x, z) => {      // height of the triangle a b c at x, z
      const ax = pos[a * 3], az = pos[a * 3 + 2], bx = pos[b * 3] - ax, bz = pos[b * 3 + 2] - az, ex = pos[c * 3] - ax, ez = pos[c * 3 + 2] - az, det = bx * ez - ex * bz, px = x - ax, pz = z - az;
      const u = (px * ez - ex * pz) / det, v = (bx * pz - px * bz) / det; return [u, v, pos[a * 3 + 1] + u * (pos[b * 3 + 1] - pos[a * 3 + 1]) + v * (pos[c * 3 + 1] - pos[a * 3 + 1])];
    };
    return (x, z) => {
      const dx = x - cx, dz = z - cz, rr = Math.hypot(dx, dz), t = (rr - R0) / (R1 - R0); let ang = Math.atan2(dz, dx) / Math.PI / 2; if (ang < 0) ang++;
      const a = Math.min(AS - 1, Math.floor(ang * AS)), r0 = t <= 0 ? 0 : Math.min(RS - 1, Math.floor(RS * Math.pow(t, 1 / 1.7))); if (t < -.02 || t > 1) return 0;
      for (const r of [r0, r0 - 1, r0 + 1]) {      // the sides of a mesh are straight, not round, so the point may lie one ring further in or out
        if (r < 0 || r >= RS) continue; const i0 = r * (AS + 1) + a, i1 = i0 + 1, i2 = i0 + AS + 1, i3 = i2 + 1;
        for (const [p, q, w, key] of [[i0, i1, i2, i0 * 2], [i1, i3, i2, i1 * 2 + 1]]) { const [u, v, y] = flat(p, q, w, x, z); if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return drawn.has(key) ? Math.max(0, y) : 0; }
      }
      return 0;
    };
  };
  /* how much higher the corner of a field sheet has to lie, so that no crease of the hill sticks out between it and its neighbours a and b metres away */
  root.pwRise = (hAt, X, Z, ca, sa, a, b) => {
    const h = hAt(X, Z); let up = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (i || j) { const s = i * a, t = j * b, dx = s * ca - t * sa, dz = s * sa + t * ca; for (const f of [.25, .5, .75]) up = Math.max(up, hAt(X + dx * f, Z + dz * f) - h - (hAt(X + dx, Z + dz) - h) * f); }
    return Math.min(up, 3);
  };
  /* where the ground lies lower than the road, a bank of grass leads up to the foot of the barrier */
  root.pwVerge = (T, G, off, ok, sg) => {
    const { N, px, pz, nx, nz, ty } = G, p = [], n = [], c = [], at = (i, d) => { const o = off(i) - sg * d * 1.25; return [px[i] + nx[i] * o, ty[i] + .02 - d, pz[i] + nz[i] * o]; };
    for (let i = 0; i < N; i++) { if (!ok(i)) continue; const j = (i + 1) % N; for (const [k, d] of [[i, 4], [j, 4], [i, 0], [i, 0], [j, 4], [j, 0]]) { p.push(...at(k, d)); n.push(-nx[k] * sg * .35, .937, -nz[k] * sg * .35); c.push(1, 1, 1); } }
    const g = new T.BufferGeometry(); [['position', p], ['normal', n], ['color', c]].forEach(([k, v]) => g.setAttribute(k, new T.Float32BufferAttribute(v, 3))); return g;
  };
  /* hedges round the fields: low green ridges that follow the ground, with a broad top and shorter steps where they are close to the track */
  root.pwHedges = (T, sc, list, { ca, sa, hAt, df, ok, rough, tint }) => {
    const p = [], n = [], c = [], id = []; let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    list.forEach(([x, z, w, d]) => {
      const L = Math.max(w, d), D = df(x, z), k = Math.max(1, Math.round(L / (!rough ? 40 : D < 260 ? 14 : D < 500 ? 24 : 40))), [dx, dz] = w > d ? [ca, sa] : [-sa, ca], near = D < 200; let prev = -1;
      for (let q = 0; q <= k; q++) {
        const t = (q / k - .5) * L, X = x + dx * t, Z = z + dz * t; if (!ok(X, Z)) { prev = -1; continue; }
        const y = hAt(X, Z), h = 2.1 + rnd() * .9, b = 1.1 + rnd() * .3, s = near ? .6 : .06, o = p.length / 3;
        for (const [u, v, a, e] of [[-b, -.7, -.93, .36], [-s, h, -.75, .66], [s, h, .75, .66], [b, -.7, .93, .36]]) { p.push(X - dz * u, y + v, Z + dx * u); n.push(-dz * a, e, dx * a); c.push(.045, .105, .028); }
        if (prev >= 0) for (const e of near ? [0, 1, 2] : [0, 2]) id.push(prev + e, o + e, prev + e + 1, prev + e + 1, o + e, o + e + 1);
        prev = o;
      }
    });
    const g = new T.BufferGeometry(); [['position', p], ['normal', n], ['color', c]].forEach(([k, v]) => g.setAttribute(k, new T.Float32BufferAttribute(v, 3))); g.setIndex(id);
    sc.add(Object.assign(new T.Mesh(g, Object.assign(new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, color: tint, side: T.DoubleSide }), { pw: 'terr' })), { hedge: true }));
  };
  /* a volcano on the horizon: steep towards the top, with gullies running down its sides */
  root.pwPeak = T => {
    const A = 96, R = 40, p = [], id = [], h = (a, k) => Math.sin(a * k + k * 1.7), n = a => .5 * h(a, 5) + .3 * h(a, 11) + .2 * h(a, 23) + .14 * h(a, 41), e = Math.exp(-2.7);
    for (let r = 0; r <= R; r++) for (let i = 0; i <= A; i++) {
      const a = i % A / A * 2 * Math.PI, t = r / R, rad = r ? 70 + 1130 * t ** 1.12 : 0, y = 1100 * (Math.exp(-2.7 * t) - e) / (1 - e) + n(a + .2 * Math.sin(t * 8 + a * 3)) * 80 * Math.sin(Math.PI * Math.min(1, t * 1.1 + .05)) - (r ? 0 : 60);
      p.push(Math.sin(a) * rad, y - 550, Math.cos(a) * rad);
      if (r && i < A) { const o = (r - 1) * (A + 1) + i, q = o + A + 1; id.push(o, q, o + 1, o + 1, q, q + 1); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(p.length / 3 * 2), 2)); g.setIndex(id); g.computeVertexNormals(); return g;
  };
})(typeof window === 'undefined' ? globalThis : window);

/* how wide the run-off beside point i may be: it opens up over a few metres where a corner begins and closes again behind it */
window.pwTaper = (G, i) => {
  if (!G.pwOpen) {
    const N = G.N, on = [...Array(N)].map((_, q) => G.kerb[q] && G.wallOffA[q] > G.halfW + G.kerbW + 3), d = on.map(q => q ? 99 : 0);
    for (let r = 0; r < 2; r++) { for (let q = 0; q < N; q++) d[q] = Math.min(d[q], d[(q - 1 + N) % N] + 1); for (let q = N - 1; q >= 0; q--) d[q] = Math.min(d[q], d[(q + 1) % N] + 1); }
    G.pwOpen = d;
  }
  const t = Math.min(1, Math.max(0, G.pwOpen[i] - 1) * G.ds / 34); return .2 + t * t * (3 - 2 * t) * 27;      // gravel beds begin and end in a soft curve
};
