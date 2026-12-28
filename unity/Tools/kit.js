/* Dresses the trackside for the app: kerbs, barriers, catch fences, boards, grid, stands, pit building, marshal posts, spectators.
   Runs in the page export.mjs opens, on the finished web circuit G, and replaces that circuit's simple versions of the same things.
   Each part is a mesh whose material carries .pw, the kind of surface Track.cs in the app gives it. */
export function kit(G, T) {
  const { N, px, pz, nx, nz, tx, tz, ty, k, ds, halfW, kerbW } = G, W = i => ((i % N) + N) % N, L = N * ds;
  let seed = 77; const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * (seed / 2147483647); }, h1 = i => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const parts = new Map();
  const part = (pw, o = {}) => { const id = pw + JSON.stringify(o); if (!parts.has(id)) parts.set(id, { pw, o, p: [], n: [], c: [], u: [] }); return parts.get(id); };
  const V = (a, b, c) => [a, b, c], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const tri = (m, a, b, c, n, ua, ub, uc, col) => { const g = cross(sub(b, a), sub(c, a)); if (dot(g, g) < 1e-10) return; if (dot(g, Array.isArray(n[0]) ? n[0] : n) < 0) { [b, c] = [c, b]; [ub, uc] = [uc, ub]; if (Array.isArray(n[0])) n = [n[0], n[2], n[1]]; } [[a, ua, 0], [b, ub, 1], [c, uc, 2]].forEach(([p, u, i]) => { m.p.push(...p); m.n.push(...(Array.isArray(n[0]) ? n[i] : n)); m.u.push(...u); m.c.push(...col); }); };
  /** four corners a, b (bottom), d, c (top): a-b-c-d goes round */
  const quad = (m, a, b, c, d, n, u, col = [1, 1, 1]) => { const nn = Array.isArray(n[0]) ? n : null; tri(m, a, b, c, nn ? [nn[0], nn[1], nn[2]] : n, u[0], u[1], u[2], col); tri(m, a, c, d, nn ? [nn[0], nn[2], nn[3]] : n, u[0], u[2], u[3], col); };
  const P = (i, o, y) => V(px[i] + nx[i] * o, ty[i] + y, pz[i] + nz[i] * o), U0 = [[0, 0], [0, 0], [0, 0], [0, 0]];
  const lin = h => { const c = new T.Color(h); return [c.r, c.g, c.b]; }, mul = (c, f) => c.map(v => v * f);
  /** a strip along the road from i to i + 1 with the given outline: [sideways, height] points, sg = side. uv = metres along, metres round the outline */
  const strip = (m, i, sg, off, prof, col, v0 = 0) => {
    const j = W(i + 1), oi = off(i), oj = off(j); let v = v0;
    for (let q = 0; q + 1 < prof.length; q++) { const [a, b] = [prof[q], prof[q + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], n = i2 => unit([nx[i2] * sg * n2[0], n2[1], nz[i2] * sg * n2[0]]);
      quad(m, P(i, sg * (oi + a[0]), a[1]), P(j, sg * (oj + a[0]), a[1]), P(j, sg * (oj + b[0]), b[1]), P(i, sg * (oi + b[0]), b[1]), [n(i), n(j), n(j), n(i)], [[i * ds, v], [(i + 1) * ds, v], [(i + 1) * ds, v + l], [i * ds, v + l]], col); v += l; }
  };
  const ground = (x, z, y) => G.groundAt ? G.groundAt(x, z) : 0;
  const street = /Street/.test(G.track.type) || !!G.env.fence, narrow = i => G.wallOffA[i] < G.wallOff - .1, tunnel = i => G.tunnel && G.tunnel[i], cd = (a, b) => { const d = Math.abs(W(a) - W(b)); return Math.min(d, N - d); };

  /* ---------- kerbs: a gentle ramp up, a flat top, a drop into the grass ---------- */
  const kb = part('kerb');
  for (let i = 0; i < N; i++) if (G.kerb[i]) for (const sg of [1, -1]) strip(kb, i, sg, () => halfW, [[-.02, .021], [.35, .047], [kerbW - .3, .062], [kerbW, .004]], [1, 1, 1]);

  /* ---------- asphalt run-off with painted bands, at the circuits that have it instead of gravel ---------- */
  const BANDS = { bhr: [0xa8182a, 0xd4d2cc], abu: [0x1763a8, 0x2fa0b4], usa: [0xb0202c, 0xd8d8d4, 0x1c3f94], mex: [0x0a7a48, 0xd8d8d4, 0xb0202c], bra: [0x0d7a3c, 0xe0bc1c] }[G.track.id];
  if (BANDS) {
    const ap = part('apron'), bare = lin(0x5b5d63), paint = BANDS.map(c => mul(lin(c), .6)), a = halfW + kerbW, w = 1.7, n = [0, 1, 0];
    for (let i = 0; i < N; i++) for (const sg of [1, -1]) {
      if (!(G.kerb[i] && G.wallOffA[i] > a + 3)) continue; const j = W(i + 1), lim = q => Math.max(a, Math.min(G.wo(q, sg) - .3, a + window.pwTaper(G, q))), e = [a, ...[0, 1, 2, 3, 4].map(q => a + .7 + q * w), 1e4];
      for (let q = 0; q + 1 < e.length; q++) { const at = (p, o) => P(p, sg * Math.min(o, lim(p)), .012); if (e[q] >= lim(i) && e[q] >= lim(j)) break; quad(ap, at(i, e[q]), at(j, e[q]), at(j, e[q + 1]), at(i, e[q + 1]), n, [[0, 0], [0, 0], [0, 0], [0, 0]], q > 0 && q < 5 ? paint[(q - 1) % paint.length] : bare); }
    }
  }

  /* ---------- barriers ---------- */
  const stands = G.pwStands || [], pit = G.pwPit, busy = i => stands.some(([s]) => cd(s, i) < 9) || (pit && cd(pit[0], i) < pit[1] / ds / 2 + 12);
  const out = [new Int8Array(N), new Int8Array(N)];           // 1: a car that runs wide ends up here
  for (let i = 0; i < N; i++) for (let j = -26; j <= 7; j++) { const c = k[W(i - j)]; if (Math.abs(c) > 1 / 130 && j >= -4) out[c > 0 ? 1 : 0][i] = 1; }
  const type = (i, si) => street || narrow(i) || busy(i) ? 'conc' : out[si][i] ? 'tec' : 'armco', PAINT = { gbr: [0x0d2f7a, 0xe9e9e6], bra: [0xe8c51c, 0x0d6b3c], ita: [0xc2141b, 0xe9e9e6], aut: [0xc2141b, 0xe9e9e6], ned: [0xe06a10, 0xe9e9e6], mex: [0x0d6b3c, 0xe9e9e6], usa: [0xc2141b, 0x16336e], abu: [0x1b6fae, 0xe9e9e6], hun: [0xc2141b, 0xe9e9e6], por: [0x0d6b3c, 0xc2141b], tur: [0xc2141b, 0xe9e9e6] }[G.track.id] || [0xc2141b, 0xe9e9e6], pl = PAINT.map(lin), blue = lin(0x27415f), grey = lin(0xa9adb2);
  const F = [new Uint8Array(N), new Uint8Array(N)], gate = (i, si) => { let any = false; for (let d = -2; d <= 2; d++) any = any || !!G.wallGap[si][W(i + d)]; return any; };
  [1, -1].forEach((sg, si) => {
    const off = i => G.wo(i, sg);
    for (let i = 0; i < N; i++) {
      if (G.wallGap[si][i]) continue; const t = type(i, si), v = .9 + .16 * h1(Math.floor(i * ds / 4) + si * 991);
      if (t === 'conc') strip(part('wall:conc'), i, sg, off, [[0, 0], [.035, .24], [.12, 1.02], [.15, 1.06], [.33, 1.06], [.36, 1.02], [.40, -.6]], mul(lin(0xc3c4c2), v));
      else if (t === 'tec') { const b = Math.floor(i / 2) % 6; strip(part('wall:tec'), i, sg, off, [[0, -.05], [.02, 1.12], [.06, 1.17], [.94, 1.17], [.98, 1.12], [1, -.6]], b < 2 ? pl[0] : b < 4 ? pl[1] : b === 4 ? blue : grey); }
      else { strip(part('wall:armco', { two: 1 }), i, sg, off, [[0, 0], [0, 1.08]], [1, 1, 1]); }
      F[si][i] = t === 'conc' || h1(Math.floor(i / 70) + si * 57) < .5 || t === 'tec' ? 1 : 0;
    }
  });

  /* ---------- see-through safety fences, their posts and cables ---------- */
  const fen = part('fence', { blend: 1, two: 1 }), steel = lin(0x7f858b);
  [1, -1].forEach((sg, si) => {
    for (let i = 0; i < N; i++) {
      if (!F[si][i] || G.wallGap[si][i] || tunnel(i)) continue; const j = W(i + 1), on = q => type(q, si) === 'conc', cc = on(i), y0 = cc && on(j) ? 1.02 : .1, o = q => G.wo(q, sg) + (on(q) ? .22 : 1.5), n = [-nx[i] * sg, 0, -nz[i] * sg], pr = [[0, y0], [0, 3.1], [-.42, 3.75]]; let v = 0;
      for (let q = 0; q < 2; q++) { const [b, t] = [pr[q], pr[q + 1]], l = Math.hypot(t[0] - b[0], t[1] - b[1]); if (!G.wallGap[si][j] && F[si][j]) quad(fen, P(i, sg * (o(i) + b[0]), b[1]), P(j, sg * (o(j) + b[0]), b[1]), P(j, sg * (o(j) + t[0]), t[1]), P(i, sg * (o(i) + t[0]), t[1]), n, [[i * ds, v], [(i + 1) * ds, v], [(i + 1) * ds, v + l], [i * ds, v + l]]); v += l; }
      if (i % 2 === 0) { const ps = part('steel', { cast: 1 }), w = .045, t3 = [tx[i], 0, tz[i]], at = (dx, y, e) => { const b = P(i, sg * (o(i) + dx), y); return [b[0] + t3[0] * e, b[1], b[2] + t3[2] * e]; };
        for (const [[x0, y0b], [x1, y1]] of [[[.04, cc ? .9 : -.6], [.04, 3.12]], [[.04, 3.12], [-.42, 3.8]]]) { quad(ps, at(x0, y0b, -w), at(x0, y0b, w), at(x1, y1, w), at(x1, y1, -w), n, U0, steel); quad(ps, at(x0, y0b, -w), at(x0 + .09, y0b, -w), at(x1 + .09, y1, -w), at(x1, y1, -w), [-t3[0], 0, -t3[2]], U0, steel); quad(ps, at(x0, y0b, w), at(x0 + .09, y0b, w), at(x1 + .09, y1, w), at(x1, y1, w), t3, U0, steel); } }
    }
  });

  /* ---------- boards on the barriers, 9 m long, the same one several times over ---------- */
  [1, -1].forEach((sg, si) => {
    let i = 3 + si * 11; while (i < N - 12) {
      const n = 2 + Math.floor(rnd(0, 5)), gp = rnd() < .3, row = gp ? Math.floor(rnd(0, 2)) : Math.floor(rnd(0, 8)), here = rnd() < (street ? .5 : .55);
      for (let q = 0; q < n && i < N - 12; q++, i += 3) {
        if (!here || [0, 1, 2, 3].some(d => G.wallGap[si][i + d] || type(i + d, si) === 'tec' || type(i + d, si) !== type(i, si) || tunnel(i + d))) continue;
        const m = part(gp ? 'board:gp' : 'board:all'), rows = gp ? 2 : 8, v0 = 1 - (row + 1) / rows, v1 = 1 - row / rows, c = type(i, si) === 'conc';
        for (let d = 0; d < 3; d++) { const a = i + d, b = i + d + 1, uu = t => sg > 0 ? 1 - t / 3 : t / 3, ob = c ? -.02 : -.09, ot = c ? .10 : -.09, nn = q2 => [-nx[q2] * sg, .06, -nz[q2] * sg]; quad(m, P(a, sg * (G.wo(a, sg) + ob), .06), P(b, sg * (G.wo(b, sg) + ob), .06), P(b, sg * (G.wo(b, sg) + ot), 1.0), P(a, sg * (G.wo(a, sg) + ot), 1.0), [nn(a), nn(b), nn(b), nn(a)], [[uu(d), v0], [uu(d + 1), v0], [uu(d + 1), v1], [uu(d), v1]]); }
      }
      i += 1 + Math.floor(rnd(0, 6));
    }
  });

  /* ---------- the painted grid: 22 boxes, 8 m apart, left and right in turn (as Sim.cs and Rivals.cs line the cars up) ---------- */
  const pt = part('paint'), white = [.68, .68, .66], sAt = s => { const q = ((s % L) + L) % L, i = Math.floor(q / ds), f = q / ds - i, j = W(i + 1), m = a => a[W(i)] + (a[j] - a[W(i)]) * f; return { x: m(px), y: m(ty), z: m(pz), nx: m(nx), nz: m(nz), tx: m(tx), tz: m(tz) }; };
  const mark = (s, lat, len, wid, col = white) => { const c = sAt(s), e = (a, b) => [c.x + c.nx * (lat + b) + c.tx * a, c.y + .031, c.z + c.nz * (lat + b) + c.tz * a]; quad(pt, e(-len / 2, -wid / 2), e(-len / 2, wid / 2), e(len / 2, wid / 2), e(len / 2, -wid / 2), [0, 1, 0], U0, col); };
  for (let slot = 2; slot > -20; slot--) { const s = -7 * ds + slot * 8, lat = slot % 2 ? 2.8 : -2.8; mark(s + 2.95, lat, .2, 2.7); mark(s + 2.95 - .75, lat - 1.25, 1.5, .2); mark(s + 2.95 - .75, lat + 1.25, 1.5, .2); mark(s + 1.2, lat > 0 ? lat - 1.75 : lat + 1.75, .12, 1.1, [.72, .5, .03]); }

  /* ---------- things built in their own corner of the world: x away from the track, y up, z along the road ---------- */
  const site = (i, off, base, lift) => { const sg = Math.sign(off), O = P(i, off, 0), a = [nx[i] * sg, 0, nz[i] * sg], t = [tx[i], 0, tz[i]]; O[1] = base; const at = (x, y, z) => [O[0] + a[0] * x + t[0] * z, O[1] + y + (lift ? lift(z) : 0), O[2] + a[2] * x + t[2] * z], dir = (x, y, z) => unit([a[0] * x + t[0] * z, y, a[2] * x + t[2] * z]);
    const face = (m, p, n, u, col) => {                       // lift: how high the ground is along the way. Long things follow it piece by piece
      const l = lift ? Math.abs(p[1][2] - p[0][2]) : 0, h = lift ? Math.abs(p[3][2] - p[0][2]) : 0, K = Math.ceil(Math.max(l, h) / 7); if (K < 2) return quad(m, ...p.map(q => at(...q)), dir(...n), u, col); const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
      for (let k = 0; k < K; k++) { const A = k / K, B = (k + 1) / K, cut = q => l >= h ? [mix(q[0], q[1], A), mix(q[0], q[1], B), mix(q[3], q[2], B), mix(q[3], q[2], A)] : [mix(q[0], q[3], A), mix(q[1], q[2], A), mix(q[1], q[2], B), mix(q[0], q[3], B)]; quad(m, ...cut(p).map(q => at(...q)), dir(...n), cut(u), col); }
    }, box = (m, x0, x1, y0, y1, z0, z1, col, skip = '') => { const f = (id, p, n, w, h) => { if (!skip.includes(id)) face(m, p, n, [[0, 0], [w, 0], [w, h], [0, h]], col); }, dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
      f('f', [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], dz, dy); f('b', [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], dz, dy); f('l', [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], dx, dy); f('r', [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], dx, dy); f('t', [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], dx, dz); f('u', [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], dx, dz); }; return { at, dir, face, box, sg }; };
  const low = (i, off, x1, z1) => { if (!G.groundAt) return 0; let m = Infinity; const sg = Math.sign(off); for (const x of [0, x1]) for (const z of [-z1, 0, z1]) { const X = px[i] + nx[i] * (off + sg * x) + tx[i] * z, Z = pz[i] + nz[i] * (off + sg * x) + tz[i] * z; m = Math.min(m, ground(X, Z)); } return m; };

  /* grandstands: 16 rows of seats and people, a roof on steel frames */
  const conc = part('conc', { cast: 1 }), clad = part('plain', { cast: 1 }), crowd = part('crowd', { cut: 1 }), SEAT = [0x1d4f91, 0xb5161c, 0xd8d9da, 0x23262d].map(lin), len = 30, R = 16, D = .85, Hr = .48;
  stands.forEach(([i, side], q) => {
    const off = side * (halfW + 17), s = site(i, off, low(i, off, 14, 15)), z0 = -len / 2, z1 = len / 2, y = r => 1.5 + r * Hr, col = SEAT[q % 3], cc = lin(0xa7a8a8), lay = lin(0xdfe2e5), roof = lin(0xe9ebed), sd = part('plain'), top = y(R) + .2, X = R * D;
    s.box(conc, -.25, 0, -2, 2.4, z0, z1, cc, 'u'); { const m = part('board:gp'), g = q % 2; for (let e = 0; e < 3; e++) { const a = z0 + 1.5 + e * 9, f = s.sg > 0; s.face(m, [[-.27, 1.2, a], [-.27, 1.2, a + 9], [-.27, 2.25, a + 9], [-.27, 2.25, a]], [-1, 0, 0], [[f ? 1 : 0, g ? 0 : .5], [f ? 0 : 1, g ? 0 : .5], [f ? 0 : 1, g ? .5 : 1], [f ? 1 : 0, g ? .5 : 1]], [1, 1, 1]); } }
    for (let r = 0; r < R; r++) { const x = r * D; s.face(sd, [[x, y(r), z0], [x + D, y(r), z0], [x + D, y(r), z1], [x, y(r), z1]], [0, 1, 0], U0, mul(cc, .8)); if (r) s.face(sd, [[x, y(r - 1), z0], [x, y(r - 1), z1], [x, y(r), z1], [x, y(r), z0]], [-1, 0, 0], U0, mul(cc, .62)); s.face(sd, [[x + .62, y(r) + .12, z0 + .4], [x + .62, y(r) + .12, z1 - .4], [x + .68, y(r) + .72, z1 - .4], [x + .68, y(r) + .72, z0 + .4]], [-1, .15, 0], U0, col);
      const u = rnd(0, 1), v = Math.floor(rnd(0, 4)) / 4, a = z0 + .5, b = z1 - .5, n = [-.75, .65, 0]; s.face(crowd, [[x + .5, y(r) - .02, a], [x + .5, y(r) - .02, b], [x + .42, y(r) + 1.88, b], [x + .42, y(r) + 1.88, a]], n, [[u, v + .002], [u + (b - a) / 32, v + .002], [u + (b - a) / 32, v + .236], [u, v + .236]], [1, 1, 1]); }
    for (const z of [z0, z1]) { s.face(clad, [[0, -2, z], [X, -2, z], [X, top + 1.1, z], [0, 2.4, z]], [0, 0, Math.sign(z)], [[0, 0], [X, 0], [X, top + 3], [0, 4.4]], lay); } s.box(clad, X, X + .3, -2, top + 1.2, z0, z1, lay, 'u');
    const yf = top + 5.6, yb = top + 4.2; for (const [dy, n, c] of [[0, -1, mul(roof, .82)], [.28, 1, roof]]) s.face(clad, [[-2, yf + dy, z0 - .6], [X + 1.2, yb + dy, z0 - .6], [X + 1.2, yb + dy, z1 + .6], [-2, yf + dy, z1 + .6]], [0, n, 0], [[0, 0], [16, 0], [16, 31], [0, 31]], c); s.face(clad, [[-2, yf, z0 - .6], [-2, yf, z1 + .6], [-2, yf + .28, z1 + .6], [-2, yf + .28, z0 - .6]], [-1, 0, 0], U0, lin(0xb5161c));
    for (let e = 0; e < 5; e++) { const z = z0 + e * len / 4; s.box(clad, X + .4, X + .75, -2, yb, z - .16, z + .16, steel, 'tu'); s.face(clad, [[-1.8, yf - .02, z - .1], [X + .7, yb - .02, z - .1], [X + .7, yb - .85, z - .1], [-1.8, yf - .22, z - .1]], [0, 0, -1], U0, steel); s.face(clad, [[-1.8, yf - .02, z + .1], [X + .7, yb - .02, z + .1], [X + .7, yb - .85, z + .1], [-1.8, yf - .22, z + .1]], [0, 0, 1], U0, steel); }
  });

  /* how high the pits lie on uneven ground: level with the highest spot of the lane, at most .8 m above the lowest one under the building */
  const level = (i, off, z1) => { const base = low(i, off, 13, z1); if (!G.groundAt) return base; const sg = Math.sign(off); let m = base; for (let x = -12; x <= 1; x += 2.6) for (let z = -z1 - 5; z <= z1 + 5; z += 5) m = Math.max(m, ground(px[i] + nx[i] * (off + sg * x) + tx[i] * z, pz[i] + nz[i] * (off + sg * x) + tz[i] * z)); return Math.min(m, base + .8); };

  /* pit building: garages, a glass storey with a balcony, a roof terrace under a light canopy; pit lane, painted lines, the teams' stands on the pit wall */
  if (pit) {
    const [i, PL, po] = pit, along = z => { const q = (((i + z / ds) % N) + N) % N, j = Math.floor(q); return ty[j] + (ty[W(j + 1)] - ty[j]) * (q - j); }, hill = ty.length && Math.max(...[-.5, -.25, 0, .25, .5].map(f => Math.abs(along(f * PL) - along(0)))) > .15, s = hill ? site(i, po, 0, along) : site(i, po, level(i, po, PL / 2)), z0 = -PL / 2, bays = Math.floor(PL / 6), bw = PL / bays, wh = lin(0xe6e8ea), dk = lin(0x2a2d33), gar = part('garage'), gl = part('facade:modern'), TEAM = (typeof TEAMS === 'undefined' ? [] : TEAMS).map(t => lin(t.color)), whose = b => !TEAM.length || b < 1 || b > bays - 2 ? -1 : Math.min(TEAM.length - 1, Math.floor((b - 1) * TEAM.length / (bays - 2)));       // every team has its garages side by side; the first and the last one are shut
    for (let b = 0; b < bays; b++) { const a = z0 + b * bw, w = whose(b), k = w < 0 || w > 10 ? 11 : w, f = (s.sg > 0) !== (b % 2 === 1), e = .005, q = [(k % 4 + e) / 4, (k % 4 + 1 - e) / 4], u0 = q[f ? 1 : 0], u1 = q[f ? 0 : 1], v0 = 1 - (Math.floor(k / 4) + 1 - e) / 3, v1 = 1 - (Math.floor(k / 4) + e) / 3;      // garage.py: 4 x 3 pictures, every other one mirrored (blue 0 tells PWGarage.shader)
      s.face(gar, [[0, 0, a], [0, 0, a + bw], [0, 4.5, a + bw], [0, 4.5, a]], [-1, 0, 0], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [1, 1, b % 2 === 1 ? 0 : 1]); const c = w < 0 ? [.45, .46, .48] : TEAM[w]; s.box(clad, -.12, 0, 3.62, 4.02, a + .3, a + bw - .3, c, 'bu'); s.box(clad, -.3, 0, 0, 4.5, a - .14, a + .14, wh, 'bu'); }
    s.box(clad, .02, 13, -2, 4.5, z0, -z0, wh, 'uf'); s.box(clad, -2.4, 13, 4.5, 4.85, z0 - .5, -z0 + .5, wh); const bay = 3.3, nb = Math.round(PL / bay); s.face(gl, [[.6, 4.85, z0], [.6, 4.85, -z0], [.6, 8.25, -z0], [.6, 8.25, z0]], [-1, 0, 0], [[0, 0], [nb / 8, 0], [nb / 8, .1], [0, .1]], [1, 1, 1]); s.box(clad, .62, 13, 4.85, 8.25, z0, -z0, wh, 'uf'); s.box(clad, -1.2, 13.2, 8.25, 8.6, z0 - .5, -z0 + .5, wh);
    const rail = part('fence', { blend: 1, two: 1 }); s.box(clad, -2.3, -2.22, 5.85, 5.93, z0 - .4, -z0 + .4, steel); s.box(clad, -1.1, -1.02, 9.6, 9.68, z0 - .4, -z0 + .4, steel); s.face(rail, [[-2.26, 4.85, z0], [-2.26, 4.85, -z0], [-2.26, 5.85, -z0], [-2.26, 5.85, z0]], [-1, 0, 0], [[0, 0], [PL, 0], [PL, 1], [0, 1]]); s.face(rail, [[-1.06, 8.6, z0], [-1.06, 8.6, -z0], [-1.06, 9.6, -z0], [-1.06, 9.6, z0]], [-1, 0, 0], [[0, 0], [PL, 0], [PL, 1], [0, 1]]);
    for (let z = z0 + 1; z < -z0; z += 6) { s.box(clad, 1, 1.14, 8.6, 11.9, z - .07, z + .07, steel, 'tu'); s.box(clad, 9, 9.14, 8.6, 11.6, z - .07, z + .07, steel, 'tu'); } s.box(clad, -1.6, 10.4, 11.7, 11.95, z0, -z0, lin(0xf0f1f2));
    const row = Math.floor(rnd(0, 4)) / 4; s.face(crowd, [[-.7, 8.6, z0 + 2], [-.7, 8.6, -z0 - 2], [-.75, 10.5, -z0 - 2], [-.75, 10.5, z0 + 2]], [-.8, .6, 0], [[0, row + .002], [(PL - 4) / 32, row + .002], [(PL - 4) / 32, row + .236], [0, row + .236]], [1, 1, 1]);
    const yR = ty[i] - s.at(0, 0, 0)[1], lane = part('apron'); s.face(lane, [[-10, .035, z0 - 6], [0, .035, z0 - 6], [0, .035, -z0 + 6], [-10, .035, -z0 + 6]], [0, 1, 0], [[0, 0], [10, 0], [10, PL], [0, PL]], lin(0x55575c)); for (const x of [-9.6, -5.2]) s.face(pt, [[x, .05, z0 - 6], [x + .14, .05, z0 - 6], [x + .14, .05, -z0 + 6], [x, .05, -z0 + 6]], [0, 1, 0], U0, white);
    for (let b = 0; b < bays; b++) { const a = z0 + (b + .5) * bw, c = whose(b) < 0 ? [.45, .46, .48] : TEAM[whose(b)]; s.face(pt, [[-4.6, .05, a - 2.4], [-1.4, .05, a - 2.4], [-1.4, .05, a - 2.25], [-4.6, .05, a - 2.25]], [0, 1, 0], U0, white); s.face(pt, [[-4.6, .05, a + 2.25], [-1.4, .05, a + 2.25], [-1.4, .05, a + 2.4], [-4.6, .05, a + 2.4]], [0, 1, 0], U0, white);
    }
    if (Math.abs(po) - G.wo(i, Math.sign(po)) > 15) s.box(part('wall:conc'), -12.66, -12.32, -.6, 1.06, z0 - 6, -z0 + 6, lin(0xc3c4c2), 'u');          // street circuits: their barrier stands closer to the track
    if ((bays - 2) * bw / Math.max(1, TEAM.length) > 4.5) TEAM.forEach((c, w) => {                                                      // one stand per team, in front of its garages
      const a = z0 + (1 + (w + .5) * (bays - 2) / TEAM.length) * bw, f = s.sg > 0, k = Math.min(w, 11), u0 = (k % 6 + (f ? .996 : .004)) / 6, u1 = (k % 6 + (f ? .004 : .996)) / 6, v0 = 1 - (Math.floor(k / 6) + .99) / 2, v1 = 1 - (Math.floor(k / 6) + .01) / 2;
      s.box(clad, -11.6, -10.9, -.6, 1.15, a - 1.9, a + 1.9, dk, 'u'); s.box(clad, -11.63, -11.6, -.1, 1.09, a - 1.86, a + 1.86, c, 'bu'); s.box(clad, -12, -10.1, 2.5, 2.62, a - 2.1, a + 2.1, c); for (const z of [a - 1.95, a + 1.95]) s.box(clad, -11.8, -11.7, -.6, 2.5, z - .05, z + .05, steel, 'tu');
      for (let j = 0; j < 4; j++) { const z = a - 1.41 + j * .94; s.box(clad, -11.56, -11.5, 1.2, 1.62, z - .4, z + .4, [.02, .021, .024]); s.box(part('screen'), -11.49, -11.48, 1.22, 1.6, z - .38, z + .38, [.10, .22, .34], 'flrtu'); }
      s.face(part('crew', { cut: 1, two: 1 }), [[-10.8, .82, a - 1.9], [-10.8, .82, a + 1.9], [-10.8, 2.32, a + 1.9], [-10.8, 2.32, a - 1.9]], [-.8, .6, 0], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [1, 1, 1]);      // the engineers behind their screens, looking at the track (garage.py: 6 x 2 pictures of 3.8 x 1.5 m)
    });
  }

  /* hedges end where something is built */
  { const foot = (i, off, x0, x1, z1) => { const sg = Math.sign(off), O = P(i, off, 0); return (X, Z) => { const dx = X - O[0], dz = Z - O[2], x = (dx * nx[i] + dz * nz[i]) * sg, z = dx * tx[i] + dz * tz[i]; return x > x0 && x < x1 && Math.abs(z) < z1; }; }, built = stands.map(([i, side]) => foot(i, side * (halfW + 17), -3, 19, 18)); if (pit) built.push(foot(pit[0], pit[2], -14, 17, pit[1] / 2 + 9));
    G.scene.traverse(o => { if (!o.hedge) return; const p = o.geometry.attributes.position, ix = o.geometry.index.array, left = [], hit = (a, b) => [0, .2, .4, .6, .8].some(f => { const X = p.getX(a) + (p.getX(b) - p.getX(a)) * f, Z = p.getZ(a) + (p.getZ(b) - p.getZ(a)) * f; return built.some(q => q(X, Z)); }); for (let k = 0; k < ix.length; k += 3) if (!hit(ix[k], ix[k + 1]) && !hit(ix[k + 1], ix[k + 2]) && !hit(ix[k + 2], ix[k])) left.push(ix[k], ix[k + 1], ix[k + 2]); if (left.length < ix.length) o.geometry.setIndex(left); }); }

  /* start gantry: an aluminium truss that stands behind the barriers, the name of the race on it, the start lights under it in five hooded panels */
  { const lamps = []; G.scene.traverse(o => { if (o.isMesh && G.lightMats.includes(o.material)) lamps.push(o); }); lamps[0].parent.children.forEach(q => { if (!lamps.includes(q)) q.visible = false; });
    const s = site(2, .001, ty[2]); lamps.forEach(o => { const q = o.position.clone(); G.scene.add(o); o.position.set(...s.at(q.x, q.y, q.z)); });      // they light up from left to right
    const m = part('board:gp'), tr = part('plain'), dk = lin(0x17181d), bk = lin(0x0b0c0e), al = lin(0xaeb3b9), X0 = -(G.wo(2, -1) + 1.1), X1 = G.wo(2, 1) + 1.1;
    const bar = (a, b, r) => { const d = unit(sub(b, a)), e = unit(cross(d, Math.abs(d[1]) > .8 ? [1, 0, 0] : [0, 1, 0])), f = cross(d, e), c = (p, u, v) => p.map((q, k) => q + (e[k] * u + f[k] * v) * r); [[-1, -1, 1, -1, f, -1], [1, -1, 1, 1, e, 1], [1, 1, -1, 1, f, 1], [-1, 1, -1, -1, e, -1]].forEach(([u, v, g, h, n, k]) => s.face(tr, [c(a, u, v), c(a, g, h), c(b, g, h), c(b, u, v)], n.map(q => q * k), U0, al)); };
    const lattice = (at, l, h, bay) => { const c = [[-h, -h], [h, -h], [h, h], [-h, h]], n = Math.round(l / bay), d = l / n; c.forEach(([u, v]) => bar(at(0, u, v), at(l, u, v), .04)); for (let q = 0; q < n; q++) c.forEach(([u, v], e) => { const [g, h] = c[(e + 1) % 4], f = (q + e) % 2; bar(at(q * d, u, v), at(q * d, g, h), .02); bar(at((q + f) * d, u, v), at((q + 1 - f) * d, g, h), .02); }); };
    for (const x of [X0, X1]) { lattice((t, u, v) => [x + u, t - .3, v], 7.86, .3, .78); s.box(clad, x - .75, x + .75, -2, .55, -.9, .9, lin(0xa7a8a8), 'u'); } lattice((t, u, v) => [X0 + t, 7.2 + u, v], X1 - X0, .3, .95);
    for (const [z, d] of [[-.36, -1], [.36, 1]]) for (const e of [-1, 1]) { const w = 4.6, x0 = e * w - w, x1 = e * w + w, f = d > 0 ? 1 : 0; quad(m, s.at(x0, 7.62, z), s.at(x1, 7.62, z), s.at(x1, 8.72, z), s.at(x0, 8.72, z), s.dir(0, 0, d), [[f ? 1 : 0, .5], [f ? 0 : 1, .5], [f ? 0 : 1, 1], [f ? 1 : 0, 1]]); } s.box(clad, -9.3, 9.3, 7.55, 8.8, -.33, .33, dk);
    s.box(clad, -2.5, 2.5, 6.8, 6.92, -.34, .02, dk); for (let c = -2; c <= 2; c++) { const x = c * .95; s.box(clad, x - .43, x + .43, 5.32, 6.84, -.36, -.08, bk); for (const y of [6.45, 5.8]) { s.box(tr, x - .31, x + .31, y + .28, y + .31, -.68, -.36, bk); for (const e of [-1, 1]) s.box(tr, x + e * .295 - .015, x + e * .295 + .015, y + .02, y + .28, -.6, -.36, bk); } } }

  /* footbridges with the race's name, on straight, open stretches */
  let last = -1e9; for (let i = 60, n = 0; i < N - 90 && n < 3; i += 5) {
    let c = 0; for (let d = -14; d <= 14; d++) c = Math.max(c, Math.abs(k[W(i + d)])); if (c > 1 / 700 || i - last < 330 || narrow(i) && !street || tunnel(i) || busy(i) || G.py && G.py[i] > .1) continue; const o = Math.max(G.wo(i, 1), G.wo(i, -1)) + 3.4; if (G.wallGap[0][i] || G.wallGap[1][i] || G.nearTrack(px[i] + nx[i] * o, pz[i] + nz[i] * o, halfW + 6, i, 40) || G.nearTrack(px[i] - nx[i] * o, pz[i] - nz[i] * o, halfW + 6, i, 40)) continue;
    const s = site(i, .001, ty[i]), y0 = 6.3, y1 = 8.7, dk = lin(0x2a2d33); s.box(clad, -o, o, y0, y0 + .35, -1.3, 1.3, dk); s.box(clad, -o, o, y1 - .2, y1, -1.3, 1.3, lin(0xe6e8ea)); for (const x of [-o, o]) { s.box(clad, x - .5, x + .5, -2, y1, -1.6, 1.6, lin(0xc9ccd0), 'u'); }
    for (const [z, d] of [[-1.32, -1], [1.32, 1]]) { const m = part(n % 2 ? 'board:all' : 'board:gp'), rows = n % 2 ? 8 : 2, r = 0, w = 7.2, cnt = Math.floor((2 * o - 1) / (2 * w)); s.box(clad, -o, o, y0 + .35, y1 - .2, d > 0 ? 1.2 : -1.3, d > 0 ? 1.3 : -1.2, lin(0xc2141b)); for (let e = 0; e < Math.max(1, cnt); e++) { const x = (e - (Math.max(1, cnt) - 1) / 2) * 2 * w, f = d > 0; quad(m, s.at(x - w, y0 + .38, z), s.at(x + w, y0 + .38, z), s.at(x + w, y1 - .22, z), s.at(x - w, y1 - .22, z), s.dir(0, 0, d), [[f ? 1 : 0, 1 - 1 / rows], [f ? 0 : 1, 1 - 1 / rows], [f ? 0 : 1, 1], [f ? 1 : 0, 1]]); } }
    last = i; n++;
  }

  /* marshal posts with a light panel, every 380 m or so */
  for (let i = 40, n = 0; i < N - 20; i += Math.round(380 / ds), n++) { const sg = n % 2 ? 1 : -1, si = sg > 0 ? 0 : 1; if (G.wallGap[si][i] || tunnel(i) || G.nearTrack(px[i] + nx[i] * sg * (G.wo(i, sg) + 4), pz[i] + nz[i] * sg * (G.wo(i, sg) + 4), halfW + 4, i, 30)) continue; const off = sg * (G.wo(i, sg) + 2.4), s = site(i, off, ty[i] - .1), or = lin(0xd9581a); s.box(clad, 0, 1.6, -1, 2.3, -1.1, 1.1, lin(0xb4b9bc), 'u'); s.box(clad, -.03, 1.63, 1.9, 2.3, -1.13, 1.13, or, 't');
    s.box(clad, -1.15, .1, -1.4, .02, -3.4, -1.1, lin(0x9a9c9e)); { const f = s.sg > 0, h = (5 + (n % 4 < 2 ? 0 : .5)) / 6, u0 = h + (f ? .495 : .005) / 6, u1 = h + (f ? .005 : .495) / 6; s.face(part('crew', { cut: 1, two: 1 }), [[-.65, .42, -3.2], [-.65, .42, -1.3], [-.65, 1.92, -1.3], [-.65, 1.92, -3.2]], [-.8, .6, 0], [[u0, .005], [u1, .005], [u1, .495], [u0, .495]], [1, 1, 1]); }      // two marshals on their platform, seen from the knees up
    s.box(clad, -.4, 1.9, 2.3, 2.42, -1.4, 1.4, lin(0xe8e9ea)); s.box(clad, -.75, -.65, 0, 3.4, 1.75, 1.85, steel, 'tu'); s.box(clad, -.85, -.55, 2.5, 3.7, 1.2, 2.4, lin(0x0b0c0e)); s.box(part('screen'), -.87, -.84, 2.6, 3.6, 1.3, 2.3, [.02, .16, .04], 'blrtu'); }

  /* spectators on the grass behind the fence, at the corners people go to watch */
  if (!street) [1, -1].forEach((sg, si) => { for (let i = 4; i < N - 5; i += 4) {
    if (!out[si][i] || h1(Math.floor(i / 24) + si * 91) < .42 || narrow(i) || busy(i)) continue; const o = G.wo(i, sg);
    for (let r = 0; r < 3; r++) { const a = sg * (o + 4.2 + r * 1.5), j = W(i + 4), xa = px[i] + nx[i] * a, za = pz[i] + nz[i] * a, xb = px[j] + nx[j] * a, zb = pz[j] + nz[j] * a; if (rnd() < .25 || G.wallGap[si][i] || G.wallGap[si][j] || G.nearTrack(xa, za, halfW + 10, i, 30) || G.nearTrack(xb, zb, halfW + 10, j, 30) || Math.hypot(xb - xa, zb - za) < 5) continue;
      const ya = Math.max(ground(xa, za), G.groundAt ? -1e9 : 0) + r * .28 - .05, yb = Math.max(ground(xb, zb), G.groundAt ? -1e9 : 0) + r * .28 - .05, u = rnd(), v = Math.floor(rnd(0, 4)) / 4, l = Math.hypot(xb - xa, zb - za) / 32; quad(crowd, [xa, ya, za], [xb, yb, zb], [xb, yb + 1.9, zb], [xa, ya + 1.9, za], unit([-nx[i] * sg * .8, .6, -nz[i] * sg * .8]), [[u, v + .002], [u + l, v + .002], [u + l, v + .236], [u, v + .236]], [.95, .95, .95]); }
  } });

  /* hand the parts over as ordinary meshes */
  let tris = 0; const grp = new T.Group(), pitFront = 'facade:modern'; grp.name = 'kit';
  parts.forEach(m => { if (!m.p.length) return; const g = new T.BufferGeometry(); [['position', m.p, 3], ['normal', m.n, 3], ['color', m.c, 3], ['uv', m.u, 2]].forEach(([n, a, s]) => g.setAttribute(n, new T.Float32BufferAttribute(a, s))); tris += m.p.length / 9;
    const lamps = m.pw === 'garage' || pitFront && m.pw === pitFront, mat = m.pw === 'screen' ? new T.MeshBasicMaterial({ vertexColors: true }) : new T.MeshStandardMaterial({ vertexColors: true, roughness: m.pw === 'plain' ? .6 : m.pw === 'steel' ? .5 : .85, side: m.o.two ? T.DoubleSide : T.FrontSide, transparent: !!m.o.blend, alphaTest: m.o.cut ? .4 : 0, ...(lamps ? { emissive: 0xffffff, emissiveIntensity: m.pw === 'garage' ? .85 : G.night ? .7 : .12 } : {}) }); mat.pw = m.pw; const o = new T.Mesh(g, mat); o.castShadow = !!m.o.cast || m.pw.startsWith('wall') || m.pw === 'crowd' || m.pw === 'crew'; grp.add(o); });
  G.scene.add(grp); return tris;
}
