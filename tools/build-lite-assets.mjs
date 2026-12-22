/* Makes the small files the game downloads from the full-size originals:
     models/f1-2022.glb  -> models/f1-2022-lite.glb   (fewer triangles, no unused texture coordinates)
     audio/*.mp3         -> audio/clips/*.mp3         (only the seconds the game plays; frames are copied, not re-encoded)
   Run from the project folder:  node tools/build-lite-assets.mjs */
import fs from 'fs';

/* ---------- car: quadric-error edge collapse ---------- */
const MAX_ERR = .00025;     // furthest a surface may move, as a share of the car's length (about 1.3 mm)
const KEEP = .12;           // never go below this share of a part's triangles

function simplify(P, I, NRM, maxErr) {
  const ids = new Map(), pos = [], nrm = [], F = [];
  const vid = I2 => { const k = P[I2 * 3] + ',' + P[I2 * 3 + 1] + ',' + P[I2 * 3 + 2]; let v = ids.get(k); if (v === undefined) { v = pos.length; ids.set(k, v); pos.push([P[I2 * 3], P[I2 * 3 + 1], P[I2 * 3 + 2]]); nrm.push([]); } nrm[v].push([NRM[I2 * 3], NRM[I2 * 3 + 1], NRM[I2 * 3 + 2]]); return v; };
  for (let t = 0; t < I.length; t += 3) { const f = [vid(I[t]), vid(I[t + 1]), vid(I[t + 2])]; if (f[0] !== f[1] && f[1] !== f[2] && f[0] !== f[2]) F.push(f); }
  const start = F.length, n = pos.length, Q = Array.from({ length: n }, () => new Float64Array(10)), W = new Float64Array(n), VF = Array.from({ length: n }, () => new Set());
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const fn = (a, b, c) => cross(sub(b, a), sub(c, a));
  const plane = (v, m, d, w) => { const q = Q[v], [a, b, c] = m; [a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d].forEach((x, i) => q[i] += x * w); W[v] += w; };
  const edges = new Map(), ek = (a, b) => a < b ? a * n + b : b * n + a;
  F.forEach((f, i) => {
    const m = fn(pos[f[0]], pos[f[1]], pos[f[2]]), l = Math.hypot(...m);
    f.forEach(v => VF[v].add(i));
    if (l > 0) { const u = m.map(x => x / l), d = -dot(u, pos[f[0]]); f.forEach(v => plane(v, u, d, l)); }
    for (let k = 0; k < 3; k++) { const e = ek(f[k], f[(k + 1) % 3]); const x = edges.get(e); x ? x.c++ : edges.set(e, { a: f[k], b: f[(k + 1) % 3], c: 1, i }); }
  });
  for (const e of edges.values()) if (e.c !== 2) {          // open edges must keep their outline
    const f = F[e.i], m = fn(pos[f[0]], pos[f[1]], pos[f[2]]), d = sub(pos[e.b], pos[e.a]), s = cross(d, m), l = Math.hypot(...s); if (!l) continue;
    const u = s.map(x => x / l), w = dot(d, d) * 20; plane(e.a, u, -dot(u, pos[e.a]), w); plane(e.b, u, -dot(u, pos[e.a]), w);
  }
  const err = (q, p) => { const [x, y, z] = p; return q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9]; };
  const heap = [], ver = new Uint32Array(n), dead = new Uint8Array(n), alive = new Uint8Array(F.length).fill(1);
  const push = x => { let i = heap.push(x) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= x[0]) break; heap[i] = heap[p]; i = p; } heap[i] = x; };
  const pop = () => { const r = heap[0], x = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= x[0]) break; heap[i] = heap[c]; i = c; } heap[i] = x; } return r; };
  const cand = (a, b) => {
    const q = Q[a].map((x, i) => x + Q[b][i]), w = (W[a] + W[b]) || 1, ea = Math.max(0, err(q, pos[a])) / w, eb = Math.max(0, err(q, pos[b])) / w, d = sub(pos[a], pos[b]), tie = dot(d, d) * 1e-7;
    ea < eb ? push([ea + tie, b, a, ver[b], ver[a]]) : push([eb + tie, a, b, ver[a], ver[b]]);
  };
  const ring = v => { const s = new Set(); VF[v].forEach(i => F[i].forEach(x => x !== v && s.add(x))); return s; };
  for (const e of edges.values()) cand(e.a, e.b);
  let count = start; const floor = Math.max(start * KEEP, 40), lim = maxErr * maxErr;
  while (heap.length && count > floor) {
    const [c, u, v, vu, vv] = pop(); if (c > lim) break;
    if (dead[u] || dead[v] || ver[u] !== vu || ver[v] !== vv) continue;
    const ru = ring(u); let common = 0; ring(v).forEach(x => ru.has(x) && common++); if (common > 2) continue;
    let ok = true;
    for (const i of VF[u]) { const f = F[i]; if (f.includes(v)) continue; const a = fn(...f.map(x => pos[x])), b = fn(...f.map(x => pos[x === u ? v : x])), la = Math.hypot(...a), lb = Math.hypot(...b); if (lb < 1e-14 || dot(a, b) < .5 * la * lb) { ok = false; break; } }
    if (!ok) continue;
    for (const i of [...VF[u]]) { const f = F[i]; if (f.includes(v)) { alive[i] = 0; count--; f.forEach(x => VF[x].delete(i)); } else { f[f.indexOf(u)] = v; VF[v].add(i); } }
    dead[u] = 1; for (let i = 0; i < 10; i++) Q[v][i] += Q[u][i]; W[v] += W[u]; ver[v]++;
    ring(v).forEach(x => cand(v, x));
  }
  // back to an indexed mesh: each corner takes the original normal that best suits its triangle
  const out = new Map(), op = [], on = [], oi = [];
  F.forEach((f, i) => { if (!alive[i]) return; const m = fn(...f.map(x => pos[x])), l = Math.hypot(...m) || 1; f.forEach(v => {
    let b = nrm[v][0], bd = -9; nrm[v].forEach(q => { const d = dot(q, m) / l; if (d > bd + 1e-4) { bd = d; b = q; } });
    const k = v + ':' + b.map(x => Math.round(x * 500)).join(); let o = out.get(k); if (o === undefined) { o = op.length / 3; out.set(k, o); op.push(...pos[v]); on.push(...b); } oi.push(o); }); });
  return { p: op, n: on, i: oi, from: start, to: oi.length / 3 };
}

function liteCar(src, dst) {
  const d = fs.readFileSync(src), jl = d.readUInt32LE(12), j = JSON.parse(d.toString('utf8', 20, 20 + jl)), bin = d.subarray(28 + jl);
  const read = (ai, n) => { const a = j.accessors[ai], bv = j.bufferViews[a.bufferView], off = (bv.byteOffset || 0) + (a.byteOffset || 0), st = bv.byteStride || n * 4, r = []; for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) { const o = off + i * st + k * 4; r.push(a.componentType === 5126 ? bin.readFloatLE(o) : bin.readUInt32LE(o)); } return r; };
  const jobs = j.meshes.flatMap((m, mesh) => m.primitives.map(p => ({ p, mesh, P: read(p.attributes.POSITION, 3), N: read(p.attributes.NORMAL, 3), I: read(p.indices, 1) })));
  // every part has its own scale: measure the whole car in shared units, then convert the allowed error back
  const mul = (A, B) => { const R = []; for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) R.push([0, 1, 2, 3].reduce((s, k) => s + A[k * 4 + r] * B[c * 4 + k], 0)); return R; };
  const local = o => { if (o.matrix) return o.matrix; const [x, y, z, w] = o.rotation || [0, 0, 0, 1], s = o.scale || [1, 1, 1], t = o.translation || [0, 0, 0];
    return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + w * z) * s[0], 2 * (x * z - w * y) * s[0], 0, 2 * (x * y - w * z) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + w * x) * s[1], 0, 2 * (x * z + w * y) * s[2], 2 * (y * z - w * x) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, ...t, 1]; };
  const world = {}, walk = (i, M) => { const o = j.nodes[i], W = mul(M, local(o)); if (o.mesh != null) world[o.mesh] = W; (o.children || []).forEach(c => walk(c, W)); };
  j.scenes[j.scene || 0].nodes.forEach(i => walk(i, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
  const acc = [], views = [], chunks = []; let len = 0, a = 0, b = 0; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  jobs.forEach(q => { const M = world[q.mesh]; q.scale = Math.max(...[0, 4, 8].map(c => Math.hypot(M[c], M[c + 1], M[c + 2])));
    for (let i = 0; i < q.P.length; i += 3) for (let k = 0; k < 3; k++) { const v = M[k] * q.P[i] + M[4 + k] * q.P[i + 1] + M[8 + k] * q.P[i + 2] + M[12 + k]; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); } });
  const span = Math.max(...hi.map((h, k) => h - lo[k]));
  const add = (buf, extra, target) => { const pad = (4 - buf.length % 4) % 4; views.push({ buffer: 0, byteOffset: len, byteLength: buf.length, target, ...(extra.stride ? { byteStride: extra.stride } : {}) }); chunks.push(buf, Buffer.alloc(pad)); len += buf.length + pad; delete extra.stride; acc.push({ bufferView: views.length - 1, ...extra }); return acc.length - 1; };
  for (const q of jobs) {
    const r = simplify(q.P, q.I, q.N, span * MAX_ERR / q.scale), n = r.p.length / 3; a += r.from; b += r.to;
    const pick = f => [0, 1, 2].map(k => f(...[Array.from({ length: n }, (_, i) => Math.fround(r.p[i * 3 + k]))].map(x => x.reduce((s, v) => f(s, v)))));
    const nb = Buffer.alloc(n * 8); r.n.forEach((v, i) => nb.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), ((i / 3) | 0) * 8 + (i % 3) * 2));
    q.p.attributes = { POSITION: add(Buffer.from(new Float32Array(r.p).buffer), { componentType: 5126, count: n, type: 'VEC3', min: pick(Math.min), max: pick(Math.max) }, 34962), NORMAL: add(nb, { componentType: 5122, normalized: true, count: n, type: 'VEC3', stride: 8 }, 34962) };
    q.p.indices = add(Buffer.from((n < 65536 ? new Uint16Array(r.i) : new Uint32Array(r.i)).buffer), { componentType: n < 65536 ? 5123 : 5125, count: r.i.length, type: 'SCALAR' }, 34963);
  }
  Object.assign(j, { accessors: acc, bufferViews: views, buffers: [{ byteLength: len }], extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'] });
  let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]);
  const h = Buffer.alloc(20), h2 = Buffer.alloc(8); h.write('glTF'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + len, 8); h.writeUInt32LE(js.length, 12); h.write('JSON', 16); h2.writeUInt32LE(len); h2.write('BIN\0', 4);
  fs.writeFileSync(dst, Buffer.concat([h, js, h2, ...chunks]));
  console.log(`${dst}: ${a} -> ${b} triangles, ${(d.length / 1e6).toFixed(1)} -> ${(fs.statSync(dst).size / 1e6).toFixed(1)} MB`);
}

/* ---------- sound: copy whole MP3 frames between two times ---------- */
function clip(src, dst, from, to) {
  const d = fs.readFileSync(src), BR = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], out = [];
  let p = d.toString('latin1', 0, 3) === 'ID3' ? 10 + ((d[6] & 127) << 21 | (d[7] & 127) << 14 | (d[8] & 127) << 7 | d[9] & 127) : 0, t = 0, first = true;
  while (p + 4 < d.length && d[p] === 255 && d[p + 1] >> 5 === 7) {
    const sr = [44100, 48000, 32000][d[p + 2] >> 2 & 3], size = Math.floor(144 * BR[d[p + 2] >> 4] * 1000 / sr) + (d[p + 2] >> 1 & 1);
    if (first) first = false;               // the information frame holds no sound
    else { if (t >= from && t < to) out.push(d.subarray(p, p + size)); t += 1152 / sr; }
    p += size;
  }
  fs.writeFileSync(dst, Buffer.concat(out)); console.log(`${dst}: ${Math.round(fs.statSync(dst).size / 1024)} KB`);
}

liteCar('models/f1-2022.glb', 'models/f1-2022-lite.glb');
fs.mkdirSync('audio/clips', { recursive: true });
clip('audio/engine-v8.mp3', 'audio/clips/engine-v8.mp3', .5, 4.5);
clip('audio/engine-v10.mp3', 'audio/clips/engine-v10.mp3', 17.8, 20.2);
clip('audio/tyres-burnout.mp3', 'audio/clips/tyres-burnout.mp3', 17.6, 20.5);
clip('audio/race-start.mp3', 'audio/clips/grid.mp3', 0, 7.4);
clip('audio/race-start.mp3', 'audio/clips/field-launch.mp3', 15.1, 23.2);
