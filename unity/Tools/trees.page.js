/* Runs in the page that trees.mjs opens. */
import * as T from 'three';
import { GLTFLoader } from '/three/examples/jsm/loaders/GLTFLoader.js';
const job = new URLSearchParams(location.search).get('job'), post = (u, b) => fetch(u, { method: 'POST', body: b }), log = s => post('/log', String(s));
/* name: a scanned model (f, node) or a grown one (tree: preset of EZ-Tree, MIT), height and width of the picture in metres.
   sq: squeeze sideways, hue: recolour the leaves (red, green, blue), seeds: another tree for each view */
const KINDS = {
  spruce: { f: 'fir_tree_01', nodes: [2, 1, 0, 1], h: 17, w: 9 }, pine: { f: 'fir_sapling_medium', nodes: [0, 1, 2, 0], h: 13, w: 10.4 },
  broad: { tree: 'Ash Medium', mix: 3, set: o => { o.leaves.count = Math.round(o.leaves.count * 1.7); o.leaves.size *= .82; o.branch.gnarliness[0] *= .4; }, h: 12, w: 13.5, seeds: [11, 25, 37, 48], hue: [.86, .92, .62] }, oak: { tree: 'Oak Medium', mix: 3, set: o => { o.leaves.count = Math.round(o.leaves.count * 1.6); o.leaves.size *= .85; o.branch.start[1] *= .8; }, h: 11.5, w: 14.5, seeds: [3, 14, 29, 40], hue: [.80, .86, .60] },
  eucalyptus: { tree: 'Ash Large', set: o => { o.leaves.count = Math.round(o.leaves.count * 1.4); o.leaves.size *= .7; }, h: 14, w: 15.5, seeds: [5, 16, 31, 44], hue: [.86, .92, .74] }, poplar: { tree: 'Oak Medium', mix: 3, set: o => { o.leaves.count = Math.round(o.leaves.count * 1.5); o.leaves.size *= .9; o.branch.start[1] = .12; o.branch.angle[1] = 34; o.branch.length[1] *= .8; }, h: 15, w: 6.4, sq: .42, seeds: [2, 13, 22, 35], hue: [.92, 1, .62] },
  umbrella: { f: 'island_tree_01', h: 9.5, w: 11 }, plane: { f: 'jacaranda_tree', h: 13, w: 15.6 }, shrub: { f: 'searsia_lucida', nodes: [0, 1, 2, 0], h: 2.2, w: 2.8 }, marram: { f: 'grass_medium_01', nodes: [0, 1, 0, 1], h: 1.1, w: 2.2 }, palm: { palm: 1, h: 11, w: 8.5, seeds: [1, 2, 3, 4] },
};
/* a date palm: ringed trunk, arching fronds with leaflets on both sides */
function palm(seed) {
  let q = seed * 7919 + 13; const rnd = (a, b) => { q = (q * 16807) % 2147483647; return a + (b - a) * (q / 2147483647); }, V = T.Vector3, leaf = { p: [], n: [], c: [], i: [] }, wood = { p: [], n: [], c: [], i: [] }, H = 7.6, lean = rnd(-.5, .5), top = new V(lean, H, rnd(-.3, .3));
  const at = t => new V(lean * t * t, H * t, top.z * t * t), R = 26, S = 14;
  for (let r = 0; r <= R; r++) { const t = r / R, c = at(t), w = .21 + .10 * Math.pow(1 - t, 6) + .035 * (r % 2) + (t > .93 ? .08 : 0); for (let k = 0; k <= S; k++) { const a = k / S * 6.2832; wood.p.push(c.x + Math.cos(a) * w, c.y, c.z + Math.sin(a) * w); wood.n.push(Math.cos(a), .1, Math.sin(a)); const b = (.75 + .35 * (r % 2)) * rnd(.8, 1.1); wood.c.push(.30 * b, .225 * b, .155 * b); if (r < R && k < S) { const o = r * (S + 1) + k; wood.i.push(o, o + S + 1, o + 1, o + 1, o + S + 1, o + S + 2); } } }
  const tri = (a, b, c, col) => { const o = leaf.p.length / 3, n = b.clone().sub(a).cross(c.clone().sub(a)).normalize(); for (const v of [a, b, c]) { leaf.p.push(v.x, v.y, v.z); leaf.n.push(n.x, n.y, n.z); leaf.c.push(...col); } leaf.i.push(o, o + 1, o + 2); };
  for (let f = 0; f < 58; f++) {
    const age = f / 58, az = f * 2.39996 + rnd(-.15, .15), up = 1.42 - 1.75 * age + rnd(-.1, .1), len = rnd(3.3, 4.1) * (.78 + .3 * Math.sin(age * 3)), sag = rnd(.75, 1.05), pts = []; let p = top.clone(), an = up;
    for (let k = 0; k <= 26; k++) { pts.push(p.clone()); an -= sag * (.02 + .075 * k / 26); p = p.clone().add(new V(Math.cos(az) * Math.cos(an), Math.sin(an), Math.sin(az) * Math.cos(an)).multiplyScalar(len / 26)); }
    const dry = age > .86, tone = rnd(.8, 1.15), col = dry ? [.24 * tone, .17 * tone, .085 * tone] : [.085 * tone * (1 + age * .5), .135 * tone, .036 * tone];
    for (let k = 1; k < 26; k++) {
      const d = pts[k + 1].clone().sub(pts[k]).normalize(), sd = new V(-Math.sin(az), 0, Math.cos(az)), u = sd.clone().cross(d).normalize(), t = k / 26, L = .62 * Math.sin(Math.PI * Math.min(1, t * 1.05 + .08)) + .1, wd = .034;
      tri(pts[k].clone().addScaledVector(u, .02), pts[k].clone().addScaledVector(u, -.02), pts[k + 1], dry ? col : [.19 * tone, .19 * tone, .07 * tone]); tri(pts[k].clone().addScaledVector(sd, .02), pts[k].clone().addScaledVector(sd, -.02), pts[k + 1], dry ? col : [.19 * tone, .19 * tone, .07 * tone]);
      for (const s of [-1, 1]) for (const o of [0, .5]) { const b = pts[k].clone().lerp(pts[k + 1], o), tip = b.clone().addScaledVector(sd, s * L * .8).addScaledVector(d, L * .62).addScaledVector(u, L * (.18 - .34 * rnd(.6, 1.3))); tri(b.clone().addScaledVector(d, -wd), b.clone().addScaledVector(d, wd), tip, col); }
    }
  }
  const g = new T.Group(); for (const m of [wood, leaf]) { const q2 = new T.BufferGeometry(); q2.setAttribute('position', new T.Float32BufferAttribute(m.p, 3)); q2.setAttribute('normal', new T.Float32BufferAttribute(m.n, 3)); q2.setAttribute('color', new T.Float32BufferAttribute(m.c, 3)); q2.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(m.p.length / 3 * 2), 2)); q2.setIndex(m.i); g.add(new T.Mesh(q2, new T.MeshStandardMaterial({ side: T.DoubleSide }))); } return g;
}
async function grow(K, seed) {
  const { Tree } = await import('/ez/build/ez-tree.es.js'), g = new T.Group();
  for (let i = 0; i < (K.mix || 1); i++) { const t = new Tree(); t.loadPreset(K.tree); t.options.seed = seed * 1373 + 7 + i * 511; if (K.set) K.set(t.options); t.generate(); if (K.sq) t.scale.set(K.sq, 1, K.sq); t.rotation.y = i * 2.1; if (i) t.scale.multiplyScalar(.9); g.add(t); } return g;   // several grown into one make a full crown
}
const VIEWS = 4, CELL = 1024, SS = 3;      // phones get half of it, see Importers in ProjectSetup.cs
async function run() {
  const K = KINDS[job], R = new T.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true }), gl = R.getContext(); R.domElement.addEventListener('webglcontextlost', () => log('graphics chip gave up')); const info = gl.getExtension('WEBGL_debug_renderer_info'); if (info && !/D3D11|Metal|OpenGL/.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))) await log('no graphics chip');
  const scan = K.f && (await new GLTFLoader().loadAsync(`/src/${K.f}/${K.f}.gltf`)).scene, sc = new T.Scene(), pivot = new T.Group(); sc.add(pivot); let mats = [], size, tris = 0, built = -1;
  /* puts the tree for this view into the scene */
  const prepare = async v => {
    const key = K.nodes ? K.nodes[v] : K.seeds ? K.seeds[v] : 0; if (built === key) return; built = key; pivot.clear(); mats.forEach(m => m.dispose()); mats = []; const g = scan || (K.palm ? palm(key) : await grow(K, key)); g.updateMatrixWorld(true);
    const tops = g.children.length === 1 && g.children[0].children.length > 1 && !g.children[0].isMesh ? g.children[0].children : g.children; if (K.nodes) tops.forEach((o, i) => { o.visible = i === key % tops.length; });
    const list = []; g.traverse(o => { let on = true; for (let p = o; p; p = p.parent) on = on && p.visible; if (o.isMesh && on && o.geometry.attributes.position && o.geometry.attributes.position.count) list.push(o); });
    const box = new T.Box3(); list.forEach(o => { o.geometry.computeBoundingBox(); box.expandByObject(o); }); const mid = box.getCenter(new T.Vector3()), k = K.h / (box.max.y - Math.max(0, box.min.y)), M0 = new T.Matrix4().makeScale(k, k, k).multiply(new T.Matrix4().makeTranslation(-mid.x, 0, -mid.z)), alb = new T.Group();
    size = box.getSize(new T.Vector3()).multiplyScalar(k); if (size.x > K.w * 1.02 || size.z > K.w * 1.02) await log(`${job}: ${size.x.toFixed(1)} x ${size.z.toFixed(1)} m is wider than its picture (${K.w})`); tris = Math.round(list.reduce((s, o) => s + (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3, 0) / 1000);
    for (const o of list) {
      if (o.geometry.attributes.color && K.f) o.geometry.deleteAttribute('color'); if (K.f) for (const n of Object.keys(o.geometry.attributes)) if (!['position', 'normal', 'uv'].includes(n)) o.geometry.deleteAttribute(n);
      const m = [].concat(o.material)[0], tex = m.map || null, cut = tex && (m.transparent || m.alphaTest > 0); for (let w = 0; tex && !(tex.image && (tex.image.complete !== false) && (tex.image.width || tex.image.naturalWidth)) && w < 100; w++) await new Promise(ok => setTimeout(ok, 100)); if (tex) tex.needsUpdate = true;
      const mat = new T.ShaderMaterial({ side: T.DoubleSide, vertexColors: !!o.geometry.attributes.color, defines: { TEX: tex ? 1 : 0 }, uniforms: { map: { value: tex }, mode: { value: 0 }, sm: { value: null }, L: { value: new T.Matrix4() }, ld: { value: new T.Vector3() }, cut: { value: cut ? .45 : 0 }, tint: { value: (cut && K.hue ? new T.Color(...K.hue) : new T.Color(1, 1, 1)).multiply(K.f || !m.color || K.palm ? new T.Color(1, 1, 1) : m.color) } },
        vertexShader: 'varying vec2 u; varying vec3 n, w, vc; void main() { u = uv; vc = vec3(1.);\n#ifdef USE_COLOR\nvc = color;\n#endif\nn = normalize(mat3(modelMatrix) * normal); vec4 q = modelMatrix * vec4(position, 1.); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }',
        fragmentShader: `varying vec2 u; varying vec3 n, w, vc; uniform sampler2D map, sm; uniform int mode; uniform mat4 L; uniform vec3 ld, tint; uniform float cut;
void main() { vec4 c = vec4(1.);
#if TEX
c = texture2D(map, u); if (c.a < cut) discard;
#endif
c.rgb *= vc * tint; vec3 N = normalize(gl_FrontFacing ? n : -n);
  if (mode == 0) gl_FragColor = vec4(pow(clamp(c.rgb, 0., 1.), vec3(1. / 2.2)), 1.);
  else if (mode == 1) gl_FragColor = vec4((mat3(viewMatrix) * N) * .5 + .5, 1.);
  else if (mode == 2) gl_FragColor = vec4(gl_FragCoord.z, 0., 0., 1.);
  else { vec4 p = L * vec4(w + N * .02 + ld * .05, 1.); vec3 q = p.xyz * .5 + .5; float s = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += step(q.z - .0012, texture2D(sm, q.xy + vec2(x, y) / 2048.).r) / 9.; gl_FragColor = vec4(vec3(s * (.35 + .65 * abs(dot(N, ld)))), 1.); } }` });
      mats.push(mat); const q = new T.Mesh(o.geometry, mat); q.matrixAutoUpdate = false; q.matrix.copy(M0).multiply(o.matrixWorld); alb.add(q);
    }
    pivot.add(alb);
  };
  await prepare(0);
  const W = K.w, H = K.h * 1.02, cw = Math.round(CELL * Math.min(1, W / H) / 4) * 4, ch = Math.round(CELL * Math.min(1, H / W) / 4) * 4, rt = new T.WebGLRenderTarget(cw * SS, ch * SS, { type: T.UnsignedByteType, colorSpace: T.NoColorSpace }), sh = new T.WebGLRenderTarget(2048, 2048, { type: T.FloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
  const cam = new T.OrthographicCamera(-W / 2, W / 2, H, 0, .1, 200), lc = new T.OrthographicCamera(-1, 1, 1, -1, 1, 120), rad = Math.hypot(K.w, K.h, K.w) / 2 + .3; Object.assign(lc, { left: -rad, right: rad, top: rad, bottom: -rad }); lc.updateProjectionMatrix();
  R.setClearColor(0, 0); R.outputColorSpace = T.LinearSRGBColorSpace; const set = f => mats.forEach(f), big = new Uint8Array(cw * SS * ch * SS * 4), down = (acc, w) => { R.readRenderTargetPixels(rt, 0, 0, cw * SS, ch * SS, big); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { let a = 0, b = 0, c = 0, d = 0; for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) { const o = ((y * SS + j) * cw * SS + x * SS + i) * 4; if (big[o + 3] > 0) { a += big[o]; b += big[o + 1]; c += big[o + 2]; d++; } } const q = (y * cw + x) * 4; if (d) { acc[q] += a / d * w; acc[q + 1] += b / d * w; acc[q + 2] += c / d * w; } if (w === 1) acc[q + 3] = d / SS / SS * 255; } };
  const sheet = (n) => { const c = document.createElement('canvas'); c.width = cw * VIEWS; c.height = ch; return c; }, A = sheet(), B = sheet();
  for (let v = 0; v < VIEWS; v++) {
    await prepare(v); pivot.rotation.y = v / VIEWS * Math.PI * 2; pivot.updateMatrixWorld(true); cam.position.set(0, 0, 100); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    const col = new Float32Array(cw * ch * 4), nor = new Float32Array(cw * ch * 4), occ = new Float32Array(cw * ch * 4); const draw = (mode, acc, w) => { set(m => { m.uniforms.mode.value = mode; }); R.setRenderTarget(rt); R.clear(); R.render(sc, cam); down(acc, w); };
    draw(0, col, 1); const er = gl.getError(); if (er) await log('graphics error ' + er); draw(1, nor, 1);
    const LN = 14, dirs = []; for (let i = 0; i < LN; i++) { const y = 1 - (i + .5) / LN * .92, r = Math.sqrt(1 - y * y), a = i * 2.39996; dirs.push(new T.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)); }
    for (const d of dirs) { lc.position.copy(d).multiplyScalar(60).add(new T.Vector3(0, K.h / 2, 0)); lc.lookAt(0, K.h / 2, 0); lc.updateMatrixWorld(); set(m => { m.uniforms.mode.value = 2; m.uniforms.sm.value = null; }); R.setRenderTarget(sh); R.setClearColor(0xffffff, 1); R.clear(); R.render(sc, lc); R.setClearColor(0, 0);
      const Lm = new T.Matrix4().multiplyMatrices(lc.projectionMatrix, lc.matrixWorldInverse); set(m => { m.uniforms.sm.value = sh.texture; m.uniforms.L.value.copy(Lm); m.uniforms.ld.value.copy(d); }); draw(3, occ, 1 / LN + 1e-9); }
    const ia = new ImageData(cw, ch), ib = new ImageData(cw, ch); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const s = ((ch - 1 - y) * cw + x) * 4, t = (y * cw + x) * 4; for (let e = 0; e < 3; e++) ia.data[t + e] = col[s + e]; ia.data[t + 3] = col[s + 3]; ib.data[t] = nor[s]; ib.data[t + 1] = nor[s + 1]; ib.data[t + 2] = Math.min(255, occ[s] * 1.25); ib.data[t + 3] = 255; }
    post(`/file?f=${job}.${v}.rgba`, new Uint8Array(ia.data.buffer)); await post(`/file?f=${job}.${v}.nrm`, new Uint8Array(ib.data.buffer));
  }
  return JSON.stringify({ name: job, cw, ch, views: VIEWS, w: W, h: H, real: [size.x, size.y, size.z].map(q => +q.toFixed(1)), tris });
}
run().then(r => post(`/file?f=${job}.json`, r).then(() => post(`/done?job=${job}`, r)), e => post(`/done?job=${job}`, 'FAILED ' + (e && e.stack || e)));
