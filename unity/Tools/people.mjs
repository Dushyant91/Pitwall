/* Photographs 3D people in real poses for the grandstands and garages: one small see-through picture each, and under it a second one that says what is where
   (red: may be cloth, green: forearm full, upper arm half, blue: height above the ground when standing straight, 2 m = full), so that kit.py can give them other clothes.
   People and motions: Microsoft Rocketbox (MIT licence). three.js (MIT licence) poses and draws them in headless Chrome.
     node Tools/people.mjs <rocketbox folder> <three.js package folder> <output folder>
   The first folder holds one folder per person (FBX and colour pictures) and "motions" (FBX). Afterwards: python Tools/kit.py crowd garage */
import fs from 'fs'; import http from 'http'; import os from 'os'; import path from 'path'; import { spawn } from 'child_process';
const [, , SRC, THREE, OUT] = process.argv.map((a, i) => i > 1 ? path.resolve(a) : a); if (!OUT) throw new Error('three folders are needed'); fs.mkdirSync(OUT, { recursive: true }); for (const f of fs.readdirSync(OUT)) if (/^(Male|Female)_Adult_\d+-\d+-[a-z]+\.png$/.test(f)) fs.rmSync(path.join(OUT, f));   // pictures of an earlier run
const who = fs.readdirSync(SRC).filter(f => /^(Male|Female)_/.test(f)).map(f => ({ name: f, files: fs.readdirSync(path.join(SRC, f)) }));
const page = `<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.module.js"}}</script><script type="module">
import * as T from 'three'; import { FBXLoader } from '/three/examples/jsm/loaders/FBXLoader.js'; import { TGALoader } from '/three/examples/jsm/loaders/TGALoader.js';
const say = (f, b) => fetch('/save?f=' + f, { method: 'POST', body: b }), PX = 256, W = 1.7, H = 2.4, WHO = ${JSON.stringify(who)};
try {
  const r = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setSize(W * PX, 2 * H * PX); r.setClearColor(0, 0); r.autoClear = false;
  const sc = new T.Scene(), cam = new T.OrthographicCamera(-W / 2, W / 2, H - .05, -.05, .1, 20); cam.position.set(0, 0, 8); sc.add(new T.HemisphereLight(0xffffff, 0x8a8680, Math.PI * .72)); const sun = new T.DirectionalLight(0xfff6ea, Math.PI * .42); sun.position.set(-.6, 1.3, 1); sc.add(sun);
  const quiet = new T.LoadingManager(); quiet.addHandler(/\\.(tga|png|jpg|bmp)$/i, { load: () => new T.Texture(), setPath() { return this; } }); const fbx = new FBXLoader(quiet), tga = new TGALoader(), clips = {}, clip = async n => clips[n] ||= (await fbx.loadAsync('/src/motions/' + n + '.max.fbx')).animations[0];
  // which moment of which motion: [motion, seconds (or minus the share of its length), kind]
  const M = [['sit_chair_breathe_01', .5, 'sit'], ['sit_chair_idle_neutral_01', 2, 'sit'], ['sit_chair_idle_neutral_01', 7, 'sit'], ['claphands_01', 1.1, 'clap'], ['cheer_03', .8, 'cheer'], ['cheer_04', 1, 'cheer'], ['wave_01', 1, 'cheer']];
  const MEN = [...M, ['sit_chair_idle_relaxed_01', 3, 'sit'], ['sit_chair_idle_relaxed_01', 8, 'sit'], ['cheer_01', 2, 'cheer'], ['idle_neutral_01', 1, 'stand'], ['idle_look_around_01', .9, 'stand'], ['documents_idle', 2, 'stand'], ['headphones_idle', 2, 'stand'], ['take_picture', -.3, 'cheer'], ['cheer_05', -.38, 'cheer'], ['gestic_thoughtful_01', -.38, 'stand'], ['idle_waiting_01', -.22, 'stand'],
    ['gestic_thoughtful_01', -.5, 'crew'], ['idle_waiting_01', -.36, 'crew'], ['idle_angry_01', -.54, 'crew'], ['gestic_listen_relaxed_01', -.22, 'crew'], ['gestic_talk_neutral_01', -.38, 'crew'], ['idle_neutral_04', -.22, 'crew'], ['crouch_idle', -.5, 'crouch'], ['crouch_gestic', -.22, 'crouch'], ['work_table', -.38, 'work'], ['work_mid', -.38, 'work']], WOMEN = [...M.slice(0, 4), ['cheer_03', 1.7, 'cheer'], ['cheer_04', 2.1, 'cheer'], ['cheer_04', 3, 'cheer'], ['wave_01', 1.4, 'cheer'], ['claphands_01', 2, 'clap'], ['idle_neutral_02', 1, 'stand'], ['take_picture', -.3, 'cheer']];
  for (const { name, files } of WHO) {
    const man = name[0] === 'M', g = await fbx.loadAsync('/src/' + name + '/' + files.find(f => /fbx$/i.test(f))), tex = {};
    for (const k of ['body', 'head', 'opacity']) { const f = files.find(f => f.includes('_' + k + '_')); if (f) { const t = await tga.loadAsync('/src/' + name + '/' + f); t.colorSpace = T.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 8; tex[k] = t; } }
    const names = new Set(), both = []; g.traverse(o => { if (!o.isMesh) return; const swap = m => { names.add(m.name); const k = /opac/i.test(m.name) ? 'opacity' : /head/i.test(m.name) ? 'head' : 'body'; return new T.MeshLambertMaterial({ map: tex[k] || tex.head, side: T.DoubleSide, alphaTest: k === 'opacity' ? .35 : 0 }); }; const old = o.material, id = m => { const k = /opac/i.test(m.name) ? 'opacity' : /head/i.test(m.name) ? 'head' : 'body'; return new T.MeshBasicMaterial(k === 'body' ? { vertexColors: true, side: T.DoubleSide } : { color: 0, map: k === 'opacity' ? tex[k] : null, alphaTest: k === 'opacity' ? .35 : 0, side: T.DoubleSide }); };
      if (o.isSkinnedMesh) { const P = o.geometry.attributes.position, I = o.geometry.attributes.skinIndex, G = o.geometry.attributes.skinWeight, B = o.skeleton.bones.map(b => b.name), C = new Float32Array(P.count * 3), v = new T.Vector3(); o.updateMatrixWorld(true);
        for (let i = 0; i < P.count; i++) { let cloth = 0, fore = 0; for (let j = 0; j < 4; j++) { const w = G.getComponent(i, j), n = B[I.getComponent(i, j)] || ''; if (!/Hand|Finger|Head|Foot|Toe/i.test(n)) cloth += w; if (/Fore/i.test(n)) fore += w; else if (/UpperArm/i.test(n)) fore += w / 2; } v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); C[i * 3] = cloth; C[i * 3 + 1] = fore; C[i * 3 + 2] = v.y; }
        o.geometry.setAttribute('color', new T.BufferAttribute(C, 3)); }
      both.push([o, Array.isArray(old) ? old.map(swap) : swap(old), Array.isArray(old) ? old.map(id) : id(old)]); o.frustumCulled = false; });
    const hold = new T.Group(); hold.add(g); sc.add(hold); g.updateMatrixWorld(true); const box = new T.Box3().setFromObject(g, true), tall = box.max.y - box.min.y, k = tall > 50 ? .01 : 1; g.scale.multiplyScalar(k); for (const [o] of both) { const c = o.geometry.attributes.color; if (c) for (let i = 0; i < c.count; i++) c.setZ(i, (c.getZ(i) - box.min.y) * k / 2); } const mix = new T.AnimationMixer(g); let n = 0;
    for (const [m, t, kind] of man ? MEN : WOMEN) {
      mix.stopAllAction(); const c = await clip((man ? 'm_' : 'f_') + m); mix.clipAction(c).reset().play(); mix.setTime(t < 0 ? -t * c.duration : Math.min(t, c.duration - .05)); hold.rotation.y = (n * 37 % 41 - 20) / 57.3; hold.position.set(0, 0, 0); hold.updateMatrixWorld(true);
      const b = new T.Box3(), v = new T.Vector3(); g.traverse(o => { if (o.isSkinnedMesh) { o.skeleton.update(); const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i += 3) { o.getVertexPosition(i, v); b.expandByPoint(v.applyMatrix4(o.matrixWorld)); } } }); hold.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); r.clear(); for (const [pass, space] of [[1, T.SRGBColorSpace], [2, T.LinearSRGBColorSpace]]) { both.forEach(q => q[0].material = q[pass]); r.outputColorSpace = space; r.setViewport(0, pass === 1 ? H * PX : 0, W * PX, H * PX); r.render(sc, cam); }
      await say(name + '-' + n + '-' + kind + '.png', await new Promise(q => r.domElement.toBlob(q))); n++;
    }
    await say('log', name + ' ' + n + ' pictures, height ' + (tall * k).toFixed(2) + ' m, materials ' + [...names].join(' ')); sc.remove(hold);
  }
  await say('done', '');
} catch (e) { await say('fail', String(e && e.stack || e)); }
</script>`;
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-people-')); let chrome2;
const end = c => { srv.close(); chrome2.kill(); setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Chrome still closing: it is only a temp folder */ } process.exit(c); }, 600); };
const srv = http.createServer((q, s) => {
  const u = new URL(q.url, 'http://x'), f = decodeURIComponent(u.pathname);
  if (q.method === 'POST') { const L = []; q.on('data', d => L.push(d)); q.on('end', () => { s.end(); const b = Buffer.concat(L), n = u.searchParams.get('f'); if (n === 'log') console.log(b.toString()); else if (n === 'fail') { console.error(b.toString()); end(1); } else if (n === 'done') end(0); else if (/^[\w-]+\.png$/.test(n)) fs.writeFileSync(path.join(OUT, n), b); }); return; }
  if (f === '/') { s.setHeader('Content-Type', 'text/html'); return s.end(page); }
  const [root, rest] = f.startsWith('/three/') ? [THREE, f.slice(7)] : [SRC, f.slice(5)], p = path.join(root, path.normalize(rest)); if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { s.statusCode = 404; return s.end(); }
  s.setHeader('Content-Type', p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream'); fs.createReadStream(p).pipe(s);
}).listen(0, '127.0.0.1', () => {
  const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(p => fs.existsSync(p)); if (!exe) throw new Error('Chrome or Edge is needed');
  chrome2 = spawn(exe, ['--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--no-first-run', `--user-data-dir=${prof}`, '--window-size=600,800', `http://127.0.0.1:${srv.address().port}/`], { stdio: 'ignore' }); setTimeout(() => { console.error('took too long'); end(2); }, 540000);
});
