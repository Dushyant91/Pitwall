/* Runs inside the page that export.mjs opens. See there. */
import * as T from 'three';
const job = new URLSearchParams(location.search).get('job');
const post = async (u, b) => (await fetch(u, { method: 'POST', body: b })).text();
const log = s => post('/log', String(s));
const done = s => post(`/done?job=${job}`, s);

/* repeatable randomness, so the same texture comes out the same on every circuit */
let seed = 1;
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
window.__seeded = (draw, w, h, run) => { const was = seed; seed = hash(`${draw}${w}x${h}`); run(); seed = was; };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const enc = c => Math.round(Math.sqrt(clamp(c, 0, 1)) * 255);          // the shader squares it again

/* ---------- a binary file: length of the header, JSON header, then 4-byte aligned blocks ---------- */
class Pack {
  constructor() { this.blocks = []; this.at = 0; }
  add(arr) { const b = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), o = this.at, pad = (4 - b.length % 4) % 4; this.blocks.push(b, new Uint8Array(pad)); this.at += b.length + pad; return { o, n: arr.length }; }
  blob(head) {
    let j = new TextEncoder().encode(JSON.stringify(head)); const pad = (4 - j.length % 4) % 4;
    const q = new Uint8Array(j.length + pad).fill(32); q.set(j); return new Blob([new Uint32Array([q.length]), q, ...this.blocks]);
  }
}

/* ---------- vertices joined and shared: 32 bytes each ----------
   position (3 floats), normal + shine (4 signed bytes), colour + opacity (4 bytes), glow colour + strength/4 (4 bytes), uv (2 floats) */
class Baker {
  constructor() { this.cap = 4096; this.buf = new ArrayBuffer(this.cap * 32); this.view(); this.n = 0; this.idx = []; this.tab = new Int32Array(16384).fill(-1); this.tmp = new ArrayBuffer(32); this.tf = new Float32Array(this.tmp); this.tb = new Uint8Array(this.tmp); this.ti = new Int8Array(this.tmp); this.tu = new Uint32Array(this.tmp); }
  view() { this.u = new Uint32Array(this.buf); }
  hashAt(u, o) { let h = 0; for (let i = 0; i < 8; i++) { h = Math.imul(h ^ u[o + i], 0x9E3779B1); h ^= h >>> 15; } return h >>> 0; }
  vert(x, y, z, nx, ny, nz, shine, r, g, b, a, er, eg, eb, ek, u, v) {
    const f = this.tf, by = this.tb, s = this.ti;
    f[0] = Math.round(x * 500) / 500 + 0; f[1] = Math.round(y * 1000) / 1000 + 0; f[2] = Math.round(z * 500) / 500 + 0;
    s[12] = Math.round(nx * 127); s[13] = Math.round(ny * 127); s[14] = Math.round(nz * 127); s[15] = Math.round(shine * 127);
    by[16] = enc(r); by[17] = enc(g); by[18] = enc(b); by[19] = Math.round(clamp(a, 0, 1) * 255);
    by[20] = enc(er); by[21] = enc(eg); by[22] = enc(eb); by[23] = Math.round(clamp(ek / 4, 0, 1) * 255);
    f[6] = Math.round(u * 8192) / 8192 + 0; f[7] = Math.round(v * 8192) / 8192 + 0;
    let k = this.hashAt(this.tu, 0) & (this.tab.length - 1);
    for (; this.tab[k] >= 0; k = (k + 1) & (this.tab.length - 1)) { const o = this.tab[k] * 8; let same = true; for (let i = 0; i < 8; i++) if (this.u[o + i] !== this.tu[i]) { same = false; break; } if (same) return this.tab[k]; }
    if (this.n >= this.cap) { this.cap *= 2; const nb = new ArrayBuffer(this.cap * 32); new Uint8Array(nb).set(new Uint8Array(this.buf)); this.buf = nb; this.view(); }
    this.u.set(this.tu, this.n * 8); this.tab[k] = this.n++;
    if (this.n * 2 > this.tab.length) { const t = new Int32Array(this.tab.length * 2).fill(-1); for (let i = 0; i < this.n; i++) { let q = this.hashAt(this.u, i * 8) & (t.length - 1); while (t[q] >= 0) q = (q + 1) & (t.length - 1); t[q] = i; } this.tab = t; }
    return this.n - 1;
  }
}

const texName = new Map();
async function saveTex(t) {
  if (!t || !t.image) return '';
  if (texName.has(t.image)) return texName.get(t.image);
  const im = t.image, c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0);
  const n = await post('/tex', await new Promise(ok => c.toBlob(ok, 'image/png'))); texName.set(im, n); return n;
}

/* one photographed tree per card, cut out along a tight outline. position = foot of the tree, normal.w = size, uv = place in the picture, colour alpha = which view, mirrored or not */
function trees(o, kind, t, bucket) {
  const m = new T.Matrix4(), p = new T.Vector3(); let n = 0; const key = [kind, '', '', 'cut', 0, 1, 0, 1].join('|'), r1 = (x, z, a) => { const s = Math.sin(x * 12.9898 + z * 78.233 + a * 37.7) * 43758.5453; return s - Math.floor(s); };
  for (let q = 0; q < o.count; q++) {
    o.getMatrixAt(q, m); m.premultiply(o.matrixWorld); p.setFromMatrixPosition(m); const k = m.getMaxScaleOnAxis(), view = Math.floor(r1(p.x, p.z, 1) * t.views) % t.views, mir = r1(p.x, p.z, 2) < .5 ? 4 : 0, a = (view + mir) * 32 / 255, f = .5 * (.84 + .32 * r1(p.x, p.z, 3)), warm = (r1(p.x, p.z, 4) - .5) * .16, bk = bucket(key, p.x, p.z), [lv, L, R] = t.poly[view], id = [];
    for (let e = 0; e < lv.length; e++) for (const x of [.5 - L[e], .5 + R[e]]) id.push(bk.vert(-p.x, p.y, p.z, r1(p.x, p.z, 5) * 2 - 1, 0, 0, k / 2.54, f * (1 + warm), f, f * (1 - warm), a, 0, 0, 0, 0, x, lv[e]));
    for (let e = 0; e + 1 < lv.length; e++) { const [A, B, C, D] = id.slice(e * 2, e * 2 + 4); if (A !== B) { bk.idx.push(A, B, C); n++; } if (C !== D) { bk.idx.push(B, D, C); n++; } }
  }
  return n;
}
async function circuit(id) {
  const P = window.__pw, ti = TRACKS.findIndex(t => t.id === id); if (ti < 0) throw new Error(`no circuit ${id}`);
  seed = hash(id);
  Object.assign(P.sel, { track: ti, team: 0, laps: 3, mode: 'rookie', aids: 'line', cam: 0, gfx: 'medium', ghost: 0, tyre: 'M', weather: 'dry', rivals: 0 });
  await P.startGame(false);
  const G = window.__pwGame; if (!G || !G.ready) throw new Error(document.querySelector('#gLoading span').textContent);
  if (G.world) for (let k = 0; k < 3; k++) G.world.tick(.3);
  const extra = (await import('/kit.js')).kit(G, T), TR = await (await fetch('/trees.json')).json();
  const sc = G.scene; sc.updateMatrixWorld(true);
  const skip = new Set([G.carGroup, G.ghostCar, G.contact, G.skids.mesh, G.sky, G.sun, G.sun.target]);
  const lightPos = [], CELL = 260, buckets = new Map(), clouds = [], texOf = new Map(), odd = {};
  // the world is cut into squares of 260 m, so that only what is in view gets drawn; four times as wide where the track is far away
  const isFar = new Map(), cell = (x, z) => { const a = Math.floor(x / CELL), b = Math.floor(z / CELL), k = `${a},${b}`; if (!isFar.has(k)) { const X = (a + .5) * CELL, Z = (b + .5) * CELL; let d = 1e9; for (let i = 0; i < G.N; i += 5) d = Math.min(d, Math.hypot(G.px[i] - X, G.pz[i] - Z)); isFar.set(k, d > 480); } return isFar.get(k) ? `F${Math.floor(a / 4)},${Math.floor(b / 4)}` : k; };
  const list = [];
  (function walk(o) { if (skip.has(o) || !o.visible) return; if (o.isMesh || o.isSprite || o.isPoints || o.isLine) list.push(o); o.children.forEach(walk); })(sc);
  // textures first (saving is asynchronous)
  for (const o of list) for (const m of [].concat(o.material)) for (const t of m.pw ? [] : [m.map, m.emissiveMap]) if (t && !texOf.has(t)) texOf.set(t, await saveTex(t));
  const nm = new T.Matrix3(), W = new T.Matrix4(), I4 = new T.Matrix4(), v = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), n3 = new T.Vector3(), ic = new T.Color(), WHITE = new T.Color(1, 1, 1), BLACK = new T.Color(0, 0, 0);
  let tris = 0;
  for (const o of list) {
    if (o.isSprite) { const p = o.getWorldPosition(new T.Vector3()); clouds.push(-p.x, p.y, p.z, o.scale.x, o.scale.y); clouds.tex = texOf.get(o.material.map); clouds.op = o.material.opacity; continue; }
    if (!o.isMesh) { odd[o.type] = (odd[o.type] || 0) + 1; continue; }
    if (o.material.polygonOffset && o.renderOrder >= 2) continue;                 // driving aid: drawn by the app itself
    if (G.lightMats.includes(o.material)) { const p = o.getWorldPosition(new T.Vector3()); lightPos.push(G.lightMats.indexOf(o.material), -p.x, p.y, p.z); continue; }
    const g = o.geometry, Pp = g.attributes.position, Nn = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color, D = g.attributes.iDim, X = g.index, total = Math.min(X ? X.count : Pp.count, g.drawRange.count);
    const ranges = Array.isArray(o.material) ? g.groups.map(q => [q.start, Math.min(q.count, total - q.start), o.material[q.materialIndex]]) : [[0, total, o.material]];
    const count = o.isInstancedMesh ? o.count : 1;
    for (const [start, cnt, m] of ranges) {
      if (!m || cnt <= 0 || m.pw === 'skip') continue;
      const kind = m.pw || (m === G.roadMat ? 'road' : m === G.groundMesh.material ? 'ground' : m.normalMap ? 'water' : 'world'), own = m.pw ? m.pwUv || [1, 1] : null;
      if (kind.startsWith('tree:')) { tris += trees(o, kind, TR[kind.slice(5)], (key, x, z) => { const k = `${key}#${cell(x, z)}`; if (!buckets.has(k)) buckets.set(k, { base: key, bk: new Baker() }); return buckets.get(k).bk; }); continue; }
      const map = own ? '' : texOf.get(m.map) || '', em = m.emissiveIntensity > 0 && (m.emissiveMap || own && m.emissive.getHex()) ? own ? 'lit' : texOf.get(m.emissiveMap) || '' : '';
      const blend = m.blending === T.AdditiveBlending ? 'add' : m.alphaTest > 0 ? 'cut' : m.transparent ? 'blend' : 'opaque';
      const unlit = !!m.isMeshBasicMaterial, two = m.side === T.DoubleSide, base = [kind, map, em, blend, unlit ? 1 : 0, two ? 1 : 0, m.fog === false ? 1 : 0, o.castShadow ? 1 : 0].join('|');
      const mc = m.color || WHITE, e = m.emissive || BLACK, ek = m.emissive ? m.emissiveIntensity : 0, shine = clamp(1 - (m.roughness ?? 1), 0, 1), op = m.transparent ? m.opacity : 1;
      const tr = m.map || m.emissiveMap, rx = tr ? tr.repeat.x : 1, ry = tr ? tr.repeat.y : 1, ox = tr ? tr.offset.x : 0, oy = tr ? tr.offset.y : 0;
      for (let q = 0; q < count; q++) {
        W.copy(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(q, I4); W.multiply(I4); }
        nm.getNormalMatrix(W); const flip = (W.determinant() < 0) !== (m.side === T.BackSide), sgn = m.side === T.BackSide ? -1 : 1;
        ic.copy(mc); if (o.instanceColor) { const k = new T.Color(); o.getColorAt(q, k); ic.multiply(k); }
        if (Math.abs(W.determinant()) < 1e-9) continue;
        const hs = kind === 'house' ? [W.elements[0], W.elements[1], W.elements[2]] : null, hw = hs ? Math.hypot(...hs) : 0, hh = hs ? Math.hypot(W.elements[4], W.elements[5], W.elements[6]) : 0, hd = hs ? Math.hypot(W.elements[8], W.elements[9], W.elements[10]) : 0, ho = hs ? [Math.floor(Math.random() * 8) / 8, Math.floor(Math.random() * 8) / 8] : null;
        const vtx = (i, face, bk) => {
          v.fromBufferAttribute(Pp, i).applyMatrix4(W);
          if (face) n3.copy(face); else n3.fromBufferAttribute(Nn, i).applyMatrix3(nm).normalize().multiplyScalar(sgn);
          let uu = 0, vv = 0;
          if (hs) { const top = Math.abs(Nn.getY(i)) > .5, w = Math.abs(Nn.getX(i)) > .5 ? hd : hw, fl = Math.max(1, Math.round((hh - 1.5) / 2.9)); uu = top ? .004 : U.getX(i) * Math.max(1, Math.round(w / 3.4)) / 8 + ho[0]; vv = top ? .004 : (U.getY(i) * hh - 1.5) / ((hh - 1.5) / fl) / 8 + ho[1]; }
          else if (U && (map || em || own)) { uu = U.getX(i); vv = U.getY(i);
            if (D) { const hy = Math.abs(Nn.getY(i)) > .5, hx = Math.abs(Nn.getX(i)) > .5; if (hy) { uu = vv = .004; } else { uu *= hx ? D.getY(q) : D.getX(q); vv *= D.getZ(q); } uu += D.getW(q); }
            uu = uu * rx + ox; vv = vv * ry + oy; if (own) { uu *= own[0]; vv *= own[1]; } }
          const vc = m.vertexColors && C;
          return bk.vert(-v.x, v.y, v.z, -n3.x, n3.y, n3.z, shine, ic.r * (vc ? C.getX(i) : 1), ic.g * (vc ? C.getY(i) : 1), ic.b * (vc ? C.getZ(i) : 1), op * (vc && C.itemSize > 3 ? C.getW(i) : 1), e.r, e.g, e.b, ek, uu, vv);
        };
        const small = o.isInstancedMesh || (g.boundingSphere || (g.computeBoundingSphere(), g.boundingSphere)).radius * W.getMaxScaleOnAxis() < 90;
        const at = small ? (v.set(0, 0, 0), g.boundingSphere ? v.copy(g.boundingSphere.center) : v, v.applyMatrix4(W), cell(v.x, v.z)) : null;
        const bucket = k => { const key = `${base}#${k}`; if (!buckets.has(key)) buckets.set(key, { base, bk: new Baker() }); return buckets.get(key).bk; };
        let bk = small ? bucket(at) : null;
        for (let k = start; k + 2 < start + cnt; k += 3) {
          let i0 = X ? X.getX(k) : k, i1 = X ? X.getX(k + 1) : k + 1, i2 = X ? X.getX(k + 2) : k + 2;
          if (flip) [i1, i2] = [i2, i1];
          a.fromBufferAttribute(Pp, i0).applyMatrix4(W); b.fromBufferAttribute(Pp, i1).applyMatrix4(W); c.fromBufferAttribute(Pp, i2).applyMatrix4(W);
          if (!small) bk = bucket(cell((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3));
          if (m.wireframe) {                                                      // drawn as thin struts
            for (const [p, r] of [[a, b], [b, c], [c, a]]) { if (p.x + p.y * 3 + p.z * 7 > r.x + r.y * 3 + r.z * 7) continue;
              const d = r.clone().sub(p).normalize(), s = d.clone().cross(new T.Vector3(.3, 1, .2)).normalize().multiplyScalar(.35);
              const V = (w, sg) => bk.vert(-(w.x + s.x * sg), w.y + s.y * sg, w.z + s.z * sg, 0, 1, 0, shine, ic.r, ic.g, ic.b, 1, 0, 0, 0, 0, 0, 0);
              const A = V(p, -1), B = V(p, 1), C2 = V(r, -1), D2 = V(r, 1); bk.idx.push(A, B, C2, B, D2, C2, A, C2, B, B, C2, D2); tris += 4; }
            continue;
          }
          let face = null; if (m.flatShading || !Nn) { face = b.clone().sub(a).cross(c.clone().sub(a)); if (face.lengthSq() < 1e-12) continue; face.normalize(); }
          const A = vtx(i0, face, bk), B = vtx(i1, face, bk), C2 = vtx(i2, face, bk);
          if (A === B || B === C2 || A === C2) continue;
          bk.idx.push(A, B, C2); tris++;                                           // mirrored x: Unity sees these from behind, so Track.cs hides fronts, not backs
        }
      }
    }
  }
  /* pack */
  const pk = new Pack(), mats = [], meshes = []; let verts = 0;
  [...buckets.values()].sort((p, q) => p.base < q.base ? -1 : 1).forEach(({ base, bk }) => {
    if (!bk.idx.length) return;
    let mi = mats.findIndex(m => m.key === base);
    if (mi < 0) { const [kind, map, em, blend, unlit, two, nofog, cast] = base.split('|'), t = kind.startsWith('tree:') ? TR[kind.slice(5)] : null; mi = mats.push({ key: base, kind, map, em, blend, unlit: +unlit, two: +two, nofog: +nofog, cast: +cast, size: t ? [t.w, t.h, t.views] : [] }) - 1; }
    const big = bk.n > 65535, ix = big ? new Uint32Array(bk.idx) : new Uint16Array(bk.idx);
    const V = pk.add(new Uint8Array(bk.buf, 0, bk.n * 32)), X = pk.add(ix); verts += bk.n;
    meshes.push({ m: mi, vo: V.o, vn: bk.n, io: X.o, in: ix.length, big: big ? 1 : 0 });
  });
  const F = arr => pk.add(Float32Array.from(arr)), B8 = arr => pk.add(Uint8Array.from(arr));
  const hex = h => { const k = new T.Color(h); return [k.r, k.g, k.b]; }, S = G.skyP, N = G.N;
  const head = {
    id, N, ds: G.ds, L: G.L, halfW: G.halfW, kerbW: G.kerbW, night: G.night ? 1 : 0, hilly: G.hilly ? 1 : 0, bbox: [G.bbox.minX, G.bbox.maxX, G.bbox.minZ, G.bbox.maxZ],
    sky: { top: hex(S ? S.top : G.night ? 0x02030a : 0x2f6fd0), hor: hex(S ? S.hor : 0xcfe4f7), sun: hex(S ? S.sun : 0xfff0d8), sunI: S ? S.sunI : 2.8, hemi: hex(S ? S.hemi[0] : 0xe6f2ff), hemiI: S ? S.hemi[1] : 1, fog0: S ? S.fog[0] : 300, fog1: S ? S.fog[1] : 1700, exp: S ? S.exp : 1, dusk: G.env.sky === 'dusk' ? 1 : 0, urban: G.env.ground === 'urban' ? 1 : 0, sandy: /desert|dunes/.test(G.env.ground || '') ? 1 : 0 },
    mats, meshes, clouds: [...clouds], cloudTex: clouds.tex || '', cloudOp: clouds.op || 0, lights: lightPos,
    floods: (G.floods || []).flatMap(f => [f[0], f[1], f[2]]), tv: G.tvCams.flatMap(q => [q.x, Math.max(q.y, (G.groundAt ? G.groundAt(q.x, q.z) : 0) + 3), q.z]),
    line: { px: F(G.px), pz: F(G.pz), tx: F(G.tx), tz: F(G.tz), nx: F(G.nx), nz: F(G.nz), k: F(G.k), ty: F(G.ty), pe: F(G.pe), off: F(G.lineOff), wall: F(G.wallOffA), wall0: F(G.wallIn[0].map(q => Math.min(q, 1e6))), wall1: F(G.wallIn[1].map(q => Math.min(q, 1e6))), gap0: B8(G.wallGap[0]), gap1: B8(G.wallGap[1]), kerb: B8(G.kerb), tunnel: B8(G.tunnel || new Uint8Array(N)) },
  };
  const blob = pk.blob(head); await post(`/file?f=circuits/${id}.bytes`, blob);
  return `${(tris / 1e3).toFixed(0)}k triangles, ${(verts / 1e3).toFixed(0)}k vertices, ${mats.length} materials, kit ${(extra / 1e3).toFixed(0)}k, ${meshes.length} pieces, ${(blob.size / 1e6).toFixed(1)} MB${Object.keys(odd).length ? ' skipped ' + JSON.stringify(odd) : ''}`;
}

/* ---------- car, sounds, texts ---------- */
async function common() {
  const P = window.__pw, bank = await P.loadAudio(); if (!bank) throw new Error('sounds did not load');
  const wav = b => { const ch = 1, n = b.length, o = new DataView(new ArrayBuffer(44 + n * 2)), s = (at, t) => [...t].forEach((q, i) => o.setUint8(at + i, q.charCodeAt(0)));
    s(0, 'RIFF'); o.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); o.setUint32(16, 16, true); o.setUint16(20, 1, true); o.setUint16(22, ch, true); o.setUint32(24, b.sampleRate, true); o.setUint32(28, b.sampleRate * 2, true); o.setUint16(32, 2, true); o.setUint16(34, 16, true); s(36, 'data'); o.setUint32(40, n * 2, true);
    const D = [...Array(b.numberOfChannels)].map((_, c) => b.getChannelData(c)); for (let i = 0; i < n; i++) { let q = 0; D.forEach(d => { q += d[i]; }); o.setInt16(44 + i * 2, clamp(q / D.length, -1, 1) * 32767, true); } return new Blob([o]); };
  for (const k of ['idle', 'high', 'tyre', 'grid', 'start', 'noise']) await post(`/file?f=audio/${k}.wav`, wav(bank[k]));

  Object.assign(P.sel, { track: 0, team: 0, laps: 3, mode: 'rookie', aids: 'off', gfx: 'medium', rivals: 0, ghost: 0, weather: 'dry', tyre: 'M' });
  await P.startGame(false); const G = window.__pwGame; if (!G || !G.ready) throw new Error('the game did not start');
  const car = G.carGroup; car.position.set(0, 0, 0); car.rotation.set(0, 0, 0); G.wheels.forEach(w => { w.spin.rotation.set(0, 0, 0); w.pivot.rotation.set(0, 0, 0); });
  if (G.steerWheel) G.steerWheel.rotation.set(0, 0, 0); G.rFlap.rotation.set(0, 0, 0); if (G.fWing) G.fWing.rotation.set(0, 0, 0); car.updateMatrixWorld(true);
  const roots = [...G.wheels.map((w, i) => [`wheel${i}`, w.pivot]), ['steer', G.steerWheel && G.steerWheel.parent], ['flap', G.rFlap], ['fwing', G.fWing], ['helmet', null]].filter(r => r[1] || r[0] === 'helmet');
  const groups = [['body', new T.Vector3()], ...roots.map(([n, o]) => [n, o ? o.position.clone() : new T.Vector3()])].map(([n, p]) => ({ n, p, subs: new Map() }));
  const own = o => { if (G.helmetParts.includes(o)) return 'helmet'; for (let q = o; q && q !== car; q = q.parent) { const r = roots.find(x => x[1] === q); if (r) return r[0]; } return 'body'; };
  const tag = m => m === G.paintMats[0] ? 'paint' : m === G.paintMats[1] || m === G.helmetParts[0].material ? 'paint2' : m === G.rearLight ? 'rear' : `c${m.color.getHexString()}_${(m.roughness ?? 1).toFixed(2)}_${(m.metalness ?? 0).toFixed(2)}`;
  const v = new T.Vector3(), nm = new T.Matrix3(), all = []; let tex = 0, tri = 0;
  car.traverse(o => {
    if (!o.isMesh || !o.material.color || o.material.colorWrite === false) return;
    if (o.material.map) tex++;
    const g = groups.find(q => q.n === own(o)), t = tag(o.material); if (!g.subs.has(t)) g.subs.set(t, { pos: [], nor: [], idx: [] });
    const s = g.subs.get(t), q = o.geometry, b = s.pos.length / 3; nm.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < q.attributes.position.count; i++) {
      v.fromBufferAttribute(q.attributes.position, i).applyMatrix4(o.matrixWorld).sub(g.p); s.pos.push(-v.x, v.y, v.z);
      v.fromBufferAttribute(q.attributes.normal, i).applyMatrix3(nm).normalize(); s.nor.push(-v.x, v.y, v.z);
    }
    const n = q.index ? q.index.count : q.attributes.position.count; for (let i = 0; i < n; i++) s.idx.push(b + (q.index ? q.index.getX(i) : i)); tri += n / 3;
    all.push({ o, t, n: g.n });
  });
  const pk = new Pack(), F = a => pk.add(Float32Array.from(a)), U = a => pk.add(Uint32Array.from(a)), parts = [];
  groups.forEach(g => g.subs.forEach((s, t) => { const p = F(s.pos), n = F(s.nor), i = U(s.idx); parts.push({ group: g.n, mat: t, po: p.o, pn: p.n, no: n.o, io: i.o, in: i.n }); }));
  /* opponents: one joined shape each, close up and far away. colour alpha: 0 fixed, 128 first paint, 255 second paint */
  const lods = [.0, .1].map(cell => {
    const pos = [], nor = [], col = [], idx = [], put = (geo, m4, c, a) => { const b = pos.length / 3; nm.getNormalMatrix(m4); for (let i = 0; i < geo.attributes.position.count; i++) { v.fromBufferAttribute(geo.attributes.position, i).applyMatrix4(m4); pos.push(-v.x, v.y, v.z); v.fromBufferAttribute(geo.attributes.normal, i).applyMatrix3(nm).normalize(); nor.push(-v.x, v.y, v.z); col.push(enc(c.r), enc(c.g), enc(c.b), a); } const n = geo.index ? geo.index.count : geo.attributes.position.count; for (let i = 0; i < n; i++) idx.push(b + (geo.index ? geo.index.getX(i) : i)); };
    all.forEach(({ o, t, n }) => { const tr = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; if (n.startsWith('wheel') || tr < 60) return; put(o.geometry, o.matrixWorld, o.material.color, t === 'paint' ? 128 : t === 'paint2' ? 255 : 0); });
    G.wheels.forEach(q => { const bx = new T.Box3().setFromObject(q.pivot), sz = bx.getSize(new T.Vector3()), mid = bx.getCenter(new T.Vector3());
      const ty = new T.CylinderGeometry(sz.y / 2, sz.y / 2, sz.x, cell ? 12 : 24); ty.rotateZ(Math.PI / 2); put(ty, new T.Matrix4().makeTranslation(mid.x, mid.y, mid.z), new T.Color(0x0c0c0e), 0);
      const rim = new T.CylinderGeometry(sz.y * .3, sz.y * .3, sz.x * 1.02, cell ? 8 : 18); rim.rotateZ(Math.PI / 2); put(rim, new T.Matrix4().makeTranslation(mid.x, mid.y, mid.z), new T.Color(0x3a3a42), 0); });
    if (cell) {   // points in the same small cube and of the same colour become one
      const ids = new Map(), at = [], P2 = [], N2 = [], C2 = [], cn = [];
      for (let i = 0; i < pos.length / 3; i++) { const k = [col[i * 4], col[i * 4 + 1], col[i * 4 + 2], col[i * 4 + 3], Math.round(pos[i * 3] / cell), Math.round(pos[i * 3 + 1] / cell * 1.4), Math.round(pos[i * 3 + 2] / cell)].join(); let q = ids.get(k); if (q == null) { q = cn.length; ids.set(k, q); P2.push(0, 0, 0); N2.push(0, 0, 0); C2.push(...col.slice(i * 4, i * 4 + 4)); cn.push(0); } at[i] = q; cn[q]++; for (let e = 0; e < 3; e++) { P2[q * 3 + e] += pos[i * 3 + e]; N2[q * 3 + e] += nor[i * 3 + e]; } }
      cn.forEach((n, q) => { const l = Math.hypot(N2[q * 3], N2[q * 3 + 1], N2[q * 3 + 2]); for (let e = 0; e < 3; e++) { P2[q * 3 + e] /= n; N2[q * 3 + e] = l > 1e-3 ? N2[q * 3 + e] / l : e === 1 ? 1 : 0; } });
      const I2 = [], seen = new Set(); for (let i = 0; i < idx.length; i += 3) { const a = at[idx[i]], b = at[idx[i + 1]], c = at[idx[i + 2]]; if (a === b || b === c || a === c) continue; const m = Math.min(a, b, c), k = m === a ? `${a},${b},${c}` : m === b ? `${b},${c},${a}` : `${c},${a},${b}`; if (seen.has(k)) continue; seen.add(k); I2.push(a, b, c); }
      const p = F(P2), n = F(N2), c = pk.add(Uint8Array.from(C2)), i = U(I2); return { po: p.o, pn: p.n, no: n.o, co: c.o, io: i.o, in: i.n };
    }
    const p = F(pos), n = F(nor), c = pk.add(Uint8Array.from(col)), i = U(idx); return { po: p.o, pn: p.n, no: n.o, co: c.o, io: i.o, in: i.n };
  });
  const w0 = new T.Box3().setFromObject(G.wheels[0].pivot);
  // the car itself is made by Tools/car_*.py

  /* texts */
  const plain = s => String(s).replace(/<[^>]+>/g, '').replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').trim(), cc = f => [...f].map(c => String.fromCharCode(c.codePointAt(0) - 0x1F1E6 + 65)).join('');
  const content = {
    teams: TEAMS.map(t => ({ ...t, drivers: t.drivers.map(d => ({ n: d.n, f: cc(d.f), note: d.note })) })),
    tracks: TRACKS.map(t => ({ ...t, flag: cc(t.flag), pts: P.trackOutline(t).flat(), medals: ['easy', 'rookie', 'pro'].flatMap(m => ['dry', 'wet'].flatMap(w => { const q = P.medalTargets(T, TRACKS.indexOf(t), m, w); return [...q.fly, ...q.stand]; })) })),
    anatomy: ANATOMY, tyres: Object.entries(TYRES).map(([id, t]) => ({ id, ...t })), flags: FLAGS.map(f => ({ name: f.name, meaning: f.meaning })), timeline: TIMELINE,
    legends: LEGENDS.map(l => ({ ...l, f: cc(l.f) })), glossary: GLOSSARY.map(([t, d, l]) => ({ t, d, l })), quiz: QUIZ, weekend: WEEKEND.map(({ icon, ...w }) => w),
    challenges: P.CHALLENGES.map(c => ({ id: c.id, title: c.title, desc: plain(c.desc).replace('Press B (or tap BOX)', 'Tap BOX'), lesson: c.lesson[0], lessonName: c.lesson[1], track: c.setup.track || '', laps: c.setup.laps || 0, weather: c.setup.weather || '', tyre: c.setup.tyre || '' })),
  };
  await post('/file?f=content.json', JSON.stringify(content));
  return `car ${(tri / 1e3).toFixed(0)}k triangles (${tex} textured parts), opponents ${lods.map(l => Math.round(l.in / 3)).join(' / ')}, ${content.tracks.length} circuits' texts`;
}
/* just the driving line of every circuit, for the physics test bench (Tools/bench) */
async function lines() {
  const P = window.__pw, out = TRACKS.map(t => { const l = P.buildLine(T, t), r = a => [...a].map(v => +v.toFixed(4)); return { id: t.id, len: t.len, rec: t.rec, N: l.N, ds: l.ds, L: l.L, tight: +(1 / Math.max(...l.k.map(Math.abs))).toFixed(1), halfW: (P.WIDTH[t.id] || 15) / 2, px: r(l.px), pz: r(l.pz), elev: P.ELEV[t.id] || null }; });
  await post('/file?f=lines.json', JSON.stringify(out)); return out.map(o => `${o.id} ${o.L.toFixed(0)}/R${o.tight}`).join(' ');
}
try { await done(await (job === 'lines' ? lines() : job === 'common' ? common() : circuit(job))); } catch (e) { await done(`FAILED: ${e && e.stack || e}`); }
