/* Makes the exported circuits lighter to draw: flat ground needs few triangles, and things far from the track may be a little rougher.
   Uses meshoptimizer (MIT, Arseny Kapoulkine): it only drops points, the ones that stay are where they were, and the edges between pieces are kept.
   node Tools/lighten.mjs <meshoptimizer folder> [circuit ...]      run it after export.mjs and before tvcams.py */
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { fileURLToPath, pathToFileURL } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url)), DIR = process.env.CIRCUITS || path.join(here, '../Assets/Resources/circuits'), [, , lib, ...want] = process.argv;
const { MeshoptSimplifier: S } = await import(pathToFileURL(path.join(lib, 'meshopt_simplifier.js')).href), { MeshoptEncoder: E } = await import(pathToFileURL(path.join(lib, 'meshopt_encoder.js')).href); await S.ready; await E.ready;
// how far a surface may move, in metres: beside the track, and more than 300 m from it; how much shading, colour and texture count;
// the ground lies 40 cm or more below road, kerbs and lawn, fields 30 cm and the forest floor 18 cm above it, so errors must stay well below that;
// true: the edges of far pieces may move too, by less than a pixel seen from the track
const RULES = [[/^tree/, null], [/^(road|kerb|paint|crowd|crew|people|fence|screen|garage)/, null], [/^ground/, [.05, .08, .4, .5, .02]], [/^(lawn|turf|floor|gravel|sand|apron|field)/, [.012, .05, .25, .5, .02]], [/^terr/, [.02, .15, .5, .8, 0]], [/^water/, [.01, .05, .2, .3, .02]], [/^gloss$/, [.003, .10, .4, .8, 1, true]], [/^(world|house|plain|steel)$/, [.012, .10, .12, .4, 1, true]], [/./, [.012, .10, .12, .4, 1]]];
for (const id of want.length ? want : fs.readdirSync(DIR).filter(f => f.endsWith('.bytes')).map(f => f.slice(0, -6))) {
  const file = path.join(DIR, id + '.bytes'), raw = zlib.gunzipSync(fs.readFileSync(file)), n = raw.readUInt32LE(0), d = JSON.parse(raw.toString('utf8', 4, 4 + n)), data = raw.subarray(4 + n), out = []; let at = 0, t0 = 0, t1 = 0, v0 = 0, v1 = 0;
  const cut = (o, l) => new Uint8Array(data.buffer.slice(data.byteOffset + o, data.byteOffset + o + l)), add = b => { const o = at, pad = (4 - b.length % 4) % 4; out.push(Buffer.from(b.buffer, b.byteOffset, b.length), Buffer.alloc(pad)); at += b.length + pad; return o; };
  const X = new Float32Array(cut(d.line.px.o, d.N * 4).buffer), Z = new Float32Array(cut(d.line.pz.o, d.N * 4).buffer);
  // What nobody can see: ground under hills, asphalt, lawn, fields and forest floor. A map of 2 m squares tells where the ground is covered; 6 m along every edge stay.
  // The forest floor further than 640 m from the track goes too, only treetops show there.
  const E2 = 2, PAD = 700, RIM = 3; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < d.N; i++) { x0 = Math.min(x0, -X[i] - PAD); x1 = Math.max(x1, -X[i] + PAD); z0 = Math.min(z0, Z[i] - PAD); z1 = Math.max(z1, Z[i] + PAD); }      // x is stored mirrored
  const W = Math.ceil((x1 - x0) / E2), H = Math.ceil((z1 - z0) / E2), G = new Float32Array(W * H).fill(-1e9), clear = q => Math.min(255, Math.round(q * 255 / 217));      // the exporter gives the forest floor 85 % opacity at most
  const squares = (F, a, b, c, fn) => {      // every square whose middle lies in the triangle; false: the triangle leaves the map
    const [ax, az, bx, bz, cx, cz] = [F[a * 8], F[a * 8 + 2], F[b * 8], F[b * 8 + 2], F[c * 8], F[c * 8 + 2]], D = (bx - ax) * (cz - az) - (bz - az) * (cx - ax), i0 = Math.ceil((Math.min(ax, bx, cx) - x0) / E2 - .5), i1 = Math.floor((Math.max(ax, bx, cx) - x0) / E2 - .5), j0 = Math.ceil((Math.min(az, bz, cz) - z0) / E2 - .5), j1 = Math.floor((Math.max(az, bz, cz) - z0) / E2 - .5);
    if (Math.abs(D) > 1e-6) for (let j = Math.max(0, j0); j <= Math.min(H - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(W - 1, i1); i++) { const x = x0 + (i + .5) * E2 - ax, z = z0 + (j + .5) * E2 - az, u = (x * (cz - az) - z * (cx - ax)) / D, v = ((bx - ax) * z - (bz - az) * x) / D; if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) fn(j * W + i, u, v); }
    return i0 >= 0 && j0 >= 0 && i1 < W && j1 < H;
  };
  const each = (kinds, fn) => { for (const m of d.meshes) if (kinds.test(d.mats[m.m].kind)) { const V = cut(m.vo, m.vn * 32), F = new Float32Array(V.buffer), ix = new (m.big ? Uint32Array : Uint16Array)(cut(m.io, m.in * (m.big ? 4 : 2)).buffer), leaf = d.mats[m.m].kind === 'floor', o = k => leaf ? clear(V[k * 32 + 19]) : V[k * 32 + 19]; for (let i = 0; i < m.in; i += 3) { const [a, b, c] = [ix[i], ix[i + 1], ix[i + 2]], y = F[a * 8 + 1], yb = F[b * 8 + 1] - y, yc = F[c * 8 + 1] - y, oa = o(a), ob = o(b) - oa, oc = o(c) - oa; squares(F, a, b, c, (q, u, v) => fn(q, y + u * yb + v * yc, oa + u * ob + v * oc)); } } };
  let cover = new Uint8Array(W * H), gone = 0;
  if (d.meshes.some(m => d.mats[m.m].kind === 'ground' && m.in > 60)) {
    each(/^ground$/, (q, y) => { if (y > G[q]) G[q] = y; }); each(/^terr$/, (q, y) => { if (y > G[q] + .4) cover[q] = 1; }); each(/^(road|lawn|turf|gravel|sand|apron|field|floor)$/, (q, y, o) => { if (o > 253 && y > G[q] - .05 && y < G[q] + 3) cover[q] = 1; });
    for (const [n, m, step, line] of [[H, W, 1, W], [W, H, W, 1]]) { const c = new Uint8Array(W * H); for (let j = 0; j < n; j++) { let run = 0; for (let i = 0; i < m; i++) { run = cover[j * line + i * step] ? run + 1 : 0; if (run > 2 * RIM) c[j * line + (i - RIM) * step] = 1; } } cover = c; }
  }
  const far = (x, z, r) => { for (let i = 0; i < d.N; i += 3) if (Math.hypot(x + X[i], z - Z[i]) < r) return false; return true; };
  const hidden = (F, a, b, c) => { let n = 0, ok = true; const all = squares(F, a, b, c, q => { n++; ok &&= cover[q] === 1; }); return all && ok && n > 0; };
  for (const m of d.meshes) {
    const V = cut(m.vo, m.vn * 32), F = new Float32Array(V.buffer), I8 = new Int8Array(V.buffer), kind = d.mats[m.m].kind; let ix = Uint32Array.from(new (m.big ? Uint32Array : Uint16Array)(cut(m.io, m.in * (m.big ? 4 : 2)).buffer)), rule = RULES.find(r => r[0].test(kind))[1]; t0 += m.in / 3; v0 += m.vn;
    if (kind === 'floor') for (let i = 0; i < m.vn; i++) V[i * 32 + 19] = clear(V[i * 32 + 19]);
    if (kind === 'ground' || kind === 'floor') { const keep = []; for (let i = 0; i < ix.length; i += 3) { const [a, b, c] = ix.subarray(i, i + 3); if (kind === 'ground' ? hidden(F, a, b, c) : far((F[a * 8] + F[b * 8] + F[c * 8]) / 3, (F[a * 8 + 2] + F[b * 8 + 2] + F[c * 8 + 2]) / 3, 640)) gone++; else keep.push(a, b, c); } ix = Uint32Array.from(keep); }
    if (rule && ix.length >= 60) {
      const pos = new Float32Array(m.vn * 3), A = 9, att = new Float32Array(m.vn * A); let lo = [1e9, 1e9], hi = [-1e9, -1e9];
      for (let i = 0; i < m.vn; i++) { const f = i * 8, b = i * 32; for (let k = 0; k < 3; k++) { pos[i * 3 + k] = F[f + k]; att[i * A + k] = I8[b + 12 + k] / 127; } for (let k = 0; k < 4; k++) att[i * A + 3 + k] = V[b + 16 + k] / 255; att[i * A + 7] = F[f + 6]; att[i * A + 8] = F[f + 7]; lo = [Math.min(lo[0], F[f]), Math.min(lo[1], F[f + 2])]; hi = [Math.max(hi[0], F[f]), Math.max(hi[1], F[f + 2])]; }
      let near = 1e9; for (let i = 0; i < d.N; i += 3) near = Math.min(near, Math.hypot(Math.max(lo[0] + X[i], 0, -X[i] - hi[0]), Math.max(lo[1] - Z[i], 0, Z[i] - hi[1])));      // stored with x mirrored
      const [a, b, wn, wc, wu, loose] = rule, away = near > 300 && loose, err = away ? near > 700 ? .7 : .3 : near > 300 ? b : near > 120 ? (a + b) / 2 : a, w = away ? .3 : 1; [ix] = S.simplifyWithAttributes(ix, pos, 3, att, A, [wn, wn, wn, wc, wc, wc, wc, wu, wu].map(q => q * w), null, 0, err, away ? ['ErrorAbsolute', 'Prune'] : ['LockBorder', 'ErrorAbsolute']);
    }
    if (!ix.length) { m.in = 0; continue; }
    // the order in which the graphics chip meets points and triangles again soon
    const [map, cnt] = E.reorderMesh(ix, true, false), W = new Uint8Array(cnt * 32); for (let i = 0; i < m.vn; i++) if (map[i] !== 0xffffffff) W.set(V.subarray(i * 32, i * 32 + 32), map[i] * 32);
    m.vo = add(W); m.vn = cnt; m.big = cnt > 65535 ? 1 : 0; m.in = ix.length; m.io = add(new Uint8Array((m.big ? ix : Uint16Array.from(ix)).buffer)); t1 += m.in / 3; v1 += cnt;
  }
  for (const [k, b] of Object.entries(d.line)) b.o = add(cut(b.o, b.n * (/^(gap|kerb|tunnel)/.test(k) ? 1 : 4)));
  d.meshes = d.meshes.filter(m => m.in > 0); let j = Buffer.from(JSON.stringify(d)); j = Buffer.concat([j, Buffer.alloc((4 - j.length % 4) % 4, 32)]); const head = Buffer.alloc(4); head.writeUInt32LE(j.length);
  const z = zlib.gzipSync(Buffer.concat([head, j, ...out]), { level: 9 }); fs.writeFileSync(file, z); console.log(`${id}: ${(t0 / 1e3).toFixed(0)}k -> ${(t1 / 1e3).toFixed(0)}k triangles, ${(v0 / 1e3).toFixed(0)}k -> ${(v1 / 1e3).toFixed(0)}k points, ${(gone / 1e3).toFixed(0)}k hidden, ${d.meshes.length} pieces, ${(z.length / 1e6).toFixed(1)} MB`);
}
