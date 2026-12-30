/* Takes the 3D people of people.mjs apart for the grandstands of the best graphics on a PC: each person in four levels of detail, in a few poses that move.
   People and motions: Microsoft Rocketbox (MIT licence). three.js (MIT licence) poses them, meshoptimizer (MIT licence) thins them out, in headless Chrome.
     node Tools/people3d.mjs <rocketbox folder> <three.js package folder> <meshoptimizer package folder> <output folder>
   Writes one file per person: length of the header, header (JSON), numbers. Afterwards: python Tools/people3d.py <rocketbox folder> <output folder> */
import fs from 'fs'; import http from 'http'; import os from 'os'; import path from 'path'; import { spawn } from 'child_process';
const [, , SRC, THREE, MESHOPT, OUT] = process.argv.map((a, i) => i > 1 ? path.resolve(a) : a); if (!OUT) throw new Error('four folders are needed'); fs.mkdirSync(OUT, { recursive: true });
const only = process.env.ONLY, who = fs.readdirSync(SRC).filter(f => /^(Male|Female)_/.test(f) && (!only || f.includes(only))).map(f => ({ name: f, files: fs.readdirSync(path.join(SRC, f)) }));
const page = `<!doctype html><script>for (const e of ["error", "unhandledrejection"]) addEventListener(e, q => fetch("/save?f=fail", { method: "POST", body: e + " " + (q.message || q.reason || (q.target && (q.target.src || q.target.outerHTML || "").slice(0, 200))) }), true)</script><script type="importmap">{"imports":{"three":"/three/build/three.module.js"}}</script><script type="module">
import * as T from 'three'; import { FBXLoader } from '/three/examples/jsm/loaders/FBXLoader.js'; import { MeshoptSimplifier as S } from '/meshopt/meshopt_simplifier.js';
const say = (f, b) => fetch('/save?f=' + f, { method: 'POST', body: b }), WHO = ${JSON.stringify(who)}, LOD = [1800, 640, 220, 84];
/// the same corner only once, so that neighbouring triangles hang together
function mergeVertices(g) {
  const A = Object.entries(g.attributes), n = A[0][1].count, seen = new Map(), keep = [], to = new Uint32Array(n); for (let i = 0; i < n; i++) { let k = ''; for (const [, a] of A) for (let j = 0; j < a.itemSize; j++) k += Math.round(a.getComponent(i, j) * 1e5) + ','; let q = seen.get(k); if (q === undefined) { seen.set(k, q = keep.length); keep.push(i); } to[i] = q; }
  const o = new T.BufferGeometry(); for (const [name, a] of A) { const v = new a.array.constructor(keep.length * a.itemSize); keep.forEach((i, q) => { for (let j = 0; j < a.itemSize; j++) v[q * a.itemSize + j] = a.array[i * a.itemSize + j]; }); o.setAttribute(name, new T.BufferAttribute(v, a.itemSize, a.normalized)); }
  const src = g.index ? g.index.array : null, m = src ? src.length : n, ix = new Uint32Array(m); for (let i = 0; i < m; i++) ix[i] = to[src ? src[i] : i]; o.setIndex(new T.BufferAttribute(ix, 1)); return o;
}
try {
  await S.ready; const quiet = new T.LoadingManager(); quiet.addHandler(/\\.(tga|png|jpg|bmp)$/i, { load: () => new T.Texture(), setPath() { return this; } }); const fbx = new FBXLoader(quiet), clips = {}, clip = async n => clips[n] ||= (await fbx.loadAsync('/src/motions/' + n + '.max.fbx')).animations[0];
  // [motion, from which second (or minus the share of its length), kind, frames, seconds between them]
  const BOTH = [['sit_chair_breathe_01', .5, 'sit', 4, .8], ['sit_chair_idle_neutral_01', 2, 'sit', 4, .8], ['claphands_01', 1.1, 'clap', 6, .09], ['cheer_03', .8, 'cheer', 8, .13], ['cheer_04', 1, 'cheer', 8, .13]];
  const MEN = [...BOTH, ['sit_chair_idle_relaxed_01', 3, 'sit', 4, .8], ['idle_look_around_01', .9, 'stand', 4, .7], ['gestic_thoughtful_01', -.38, 'stand', 4, .5]], WOMEN = [...BOTH, ['sit_chair_idle_neutral_01', 7, 'sit', 4, .8], ['idle_neutral_02', 1, 'stand', 4, .7], ['take_picture', -.3, 'stand', 4, .4]];
  for (const { name, files } of WHO) {
    const man = name[0] === 'M', g = await fbx.loadAsync('/src/' + name + '/' + files.find(f => /fbx$/i.test(f))), skins = []; g.traverse(o => { if (o.isSkinnedMesh) skins.push(o); });
    const box = new T.Box3().setFromObject(g, true), tall = box.max.y - box.min.y, k = tall > 50 ? .01 : 1; g.scale.multiplyScalar(k); const hold = new T.Group(); hold.add(g); hold.updateMatrixWorld(true);
    // one list of corners for the whole person: place, picture position, material, what is where
    const parts = []; let before = 0;
    for (const o of skins) {
      const names = (Array.isArray(o.material) ? o.material : [o.material]).map(m => /opac/i.test(m.name) ? 2 : /head/i.test(m.name) ? 1 : 0), src = o.geometry, geo = new T.BufferGeometry(); for (const a of ['position', 'uv', 'skinIndex', 'skinWeight']) geo.setAttribute(a, src.attributes[a].clone());
      const mat = new Float32Array(src.attributes.position.count), groups = src.groups.length ? src.groups : [{ start: 0, count: mat.length, materialIndex: 0 }]; for (const q of groups) for (let i = q.start; i < q.start + q.count; i++) mat[src.index ? src.index.getX(i) : i] = names[q.materialIndex] ?? 0; geo.setAttribute('mat', new T.BufferAttribute(mat, 1)); if (src.index) geo.setIndex(src.index.clone());
      const w = mergeVertices(geo), P = w.attributes.position, I = w.attributes.skinIndex, G = w.attributes.skinWeight, B = o.skeleton.bones.map(b => b.name), what = new Float32Array(P.count * 3), v = new T.Vector3();
      for (let i = 0; i < P.count; i++) { let cloth = 0, fore = 0; for (let j = 0; j < 4; j++) { const a = G.getComponent(i, j), n = B[I.getComponent(i, j)] || ''; if (!/Hand|Finger|Head|Foot|Toe/i.test(n)) cloth += a; if (/Fore/i.test(n)) fore += a; else if (/UpperArm/i.test(n)) fore += a / 2; } v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); what.set([cloth, fore, v.y - box.min.y * k], i * 3); }
      const old = o.geometry; w.boundingSphere = old.boundingSphere; o.geometry = w; parts.push({ o, w, what, base: before }); before += P.count;
    }
    // thin out, material by material; every level takes its corners from the one before
    const levels = LOD.map(() => []); let total = 0; for (const p of parts) total += p.w.index.count / 3;
    for (const p of parts) for (const m of [0, 1, 2]) {
      let ix = []; const X = p.w.index.array, M = p.w.attributes.mat; for (let i = 0; i < X.length; i += 3) if (M.getX(X[i]) === m) ix.push(X[i], X[i + 1], X[i + 2]); if (!ix.length) continue; ix = new Uint32Array(ix); const share = ix.length / 3 / total, P = new Float32Array(p.w.attributes.position.array), U = new Float32Array(p.w.attributes.uv.array), size = 1 / Math.max(tall, 1e-6);
      LOD.forEach((want, l) => { const part = m === 1 ? [.26, .24, .20, .22][l] : m === 2 ? [.12, .10, .08, 0][l] : [.62, .66, .72, .78][l], n = Math.max(m === 2 && l === 3 ? 0 : 4, Math.round(want * part)) * 3; if (n === 0) { ix = new Uint32Array(0); return; } if (ix.length > n) { const [a, e] = S.simplifyWithAttributes(ix, P, 3, U, 2, [l < 2 ? .6 : .15, l < 2 ? .6 : .15], null, n, 1, l > 1 ? ['Prune', 'Permissive'] : ['Prune']); ix = a.length > n * 1.25 && l > 1 ? S.simplifySloppy(ix, P, 3, null, n, 1)[0] : a; } for (const i of ix) levels[l].push(i + p.base); });
    }
    const used = [...new Set(levels[0].concat(levels[1], levels[2], levels[3]))].sort((a, b) => a - b), at = new Map(used.map((u, i) => [u, i])), find = u => parts.find(p => u >= p.base && u < p.base + p.w.attributes.position.count), info = new Float32Array(used.length * 6); used.forEach((u, i) => { const p = find(u), q = u - p.base; info.set([p.w.attributes.uv.getX(q), p.w.attributes.uv.getY(q), p.w.attributes.mat.getX(q), p.what[q * 3], p.what[q * 3 + 1], p.what[q * 3 + 2]], i * 6); });
    const mix = new T.AnimationMixer(g), poses = [], frames = [], v = new T.Vector3();
    for (const [m, t, kind, F, dt] of man ? MEN : WOMEN) {
      mix.stopAllAction(); const c = await clip((man ? 'm_' : 'f_') + m); mix.clipAction(c).reset().play(); let move = null;
      for (let f = 0; f < F; f++) { mix.setTime(Math.min((t < 0 ? -t * c.duration : t) + f * dt, c.duration - .02)); hold.updateMatrixWorld(true); for (const p of parts) p.o.skeleton.update(); const a = new Float32Array(used.length * 3); used.forEach((u, i) => { const p = find(u); p.o.getVertexPosition(u - p.base, v).applyMatrix4(p.o.matrixWorld); a[i * 3] = v.x; a[i * 3 + 1] = v.y; a[i * 3 + 2] = v.z; });
        if (!move) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < a.length; i++) { lo[i % 3] = Math.min(lo[i % 3], a[i]); hi[i % 3] = Math.max(hi[i % 3], a[i]); } move = [-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2]; } for (let i = 0; i < a.length; i++) a[i] += move[i % 3]; frames.push(a); }
      poses.push({ motion: m, kind, frames: F, dt });
    }
    const head = new TextEncoder().encode(JSON.stringify({ name, corners: used.length, levels: levels.map(l => l.length), poses, full: total })), out = [new Uint32Array([head.length]), head, new Uint8Array((4 - head.length % 4) % 4), info, new Uint32Array(levels.flat().map(u => at.get(u))), ...frames];
    await say(name + '.bin', new Blob(out)); await say('log', name + ': ' + total + ' triangles, now ' + levels.map(l => l.length / 3).join(' ') + ', corners ' + used.length + ', height ' + (tall * k).toFixed(2));
  }
  await say('done', '');
} catch (e) { await say('fail', String(e && e.stack || e)); }
</script>`;
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-people-')); let chrome2;
const end = c => { srv.close(); chrome2.kill(); setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Chrome still closing: it is only a temp folder */ } process.exit(c); }, 600); };
const srv = http.createServer((q, s) => {
  const u = new URL(q.url, 'http://x'), f = decodeURIComponent(u.pathname);
  if (q.method === 'POST') { const L = []; q.on('data', d => L.push(d)); q.on('end', () => { s.end(); const b = Buffer.concat(L), n = u.searchParams.get('f'); if (n === 'log') console.log(b.toString()); else if (n === 'fail') { console.error(b.toString()); end(1); } else if (n === 'done') end(0); else if (/^[\w-]+\.bin$/.test(n)) fs.writeFileSync(path.join(OUT, n), b); }); return; }
  if (f === '/') { s.setHeader('Content-Type', 'text/html'); return s.end(page); }
  const [root, rest] = f.startsWith('/three/') ? [THREE, f.slice(7)] : f.startsWith('/meshopt/') ? [MESHOPT, f.slice(9)] : [SRC, f.slice(5)], p = path.join(root, path.normalize(rest)); if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { s.statusCode = 404; return s.end(); }
  s.setHeader('Content-Type', p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream'); fs.createReadStream(p).pipe(s);
}).listen(0, '127.0.0.1', () => {
  const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(p => fs.existsSync(p)); if (!exe) throw new Error('Chrome or Edge is needed');
  chrome2 = spawn(exe, ['--headless=new', '--disable-gpu', '--mute-audio', '--no-first-run', `--user-data-dir=${prof}`, '--window-size=300,300', `http://127.0.0.1:${srv.address().port}/`], { stdio: 'ignore' }); setTimeout(() => { console.error('took too long'); end(2); }, 240000);
});
