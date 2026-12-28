/* Bakes the web game's circuits, car, sounds, fonts and texts into files the Unity app loads.
   The web game already builds all 24 circuits in code; this runs it in headless Chrome, takes the
   finished geometry and writes it to unity/Assets/Resources. Nothing is downloaded.
   Run from the project folder (after npm run app:build):
     node unity/Tools/export.mjs              everything
     node unity/Tools/export.mjs mco bel      only these circuits
     node unity/Tools/export.mjs common       only car, sounds, fonts and texts                      */
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(here, '../..');
const OUT = path.resolve(here, '../Assets/Resources'), WWW = path.join(ROOT, 'www');
const ALL = ['bhr','sau','aus','jpn','chn','mia','can','mco','por','gbr','aut','bel','hun','ita','mad','aze','tur','sgp','usa','mex','bra','lvg','qat','abu'];
const args = process.argv.slice(2), jobs = args.length ? args : ['common', ...ALL];
for (const d of ['circuits', 'tex', 'car', 'audio', 'fonts']) fs.mkdirSync(path.join(OUT, d), { recursive: true });

/* ---------- fonts: woff is a zipped ttf ---------- */
function woffToTtf(file, to) {
  const b = fs.readFileSync(file); if (b.toString('latin1', 0, 4) !== 'wOFF') throw new Error(`${file} is not woff`);
  const n = b.readUInt16BE(12), tabs = [];
  for (let i = 0; i < n; i++) {
    const o = 44 + i * 20, off = b.readUInt32BE(o + 4), cl = b.readUInt32BE(o + 8), ol = b.readUInt32BE(o + 12);
    const raw = b.subarray(off, off + cl);
    tabs.push({ tag: b.subarray(o, o + 4), sum: b.readUInt32BE(o + 16), data: cl < ol ? zlib.inflateSync(raw) : raw });
  }
  const p2 = 2 ** Math.floor(Math.log2(n)), head = Buffer.alloc(12 + n * 16);
  b.copy(head, 0, 4, 8); head.writeUInt16BE(n, 4); head.writeUInt16BE(p2 * 16, 6); head.writeUInt16BE(Math.log2(p2), 8); head.writeUInt16BE((n - p2) * 16, 10);
  let at = head.length; const parts = [head];
  tabs.forEach((t, i) => {
    const o = 12 + i * 16; t.tag.copy(head, o); head.writeUInt32BE(t.sum, o + 4); head.writeUInt32BE(at, o + 8); head.writeUInt32BE(t.data.length, o + 12);
    const pad = (4 - t.data.length % 4) % 4; parts.push(t.data, Buffer.alloc(pad)); at += t.data.length + pad;
  });
  fs.writeFileSync(to, Buffer.concat(parts));
}

/* ---------- local server: the built site, plus the exporter ---------- */
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
const waiting = new Map();
const server = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  if (q.method === 'POST') {
    const parts = []; q.on('data', d => parts.push(d)); q.on('end', () => {
      const b = Buffer.concat(parts); let out = 'ok';
      if (u.pathname === '/tex') {
        const h = crypto.createHash('sha1').update(b).digest('hex').slice(0, 12);
        const f = path.join(OUT, 'tex', `t${h}.png`); if (!fs.existsSync(f)) fs.writeFileSync(f, b); out = `t${h}`;
      } else if (u.pathname === '/file' && u.searchParams.get('f') === 'content.json' && fs.existsSync(path.join(OUT, 'content.json'))) {      // the medal times were driven in the game (Tools/medals.py): keep them
        const now = JSON.parse(b), old = JSON.parse(fs.readFileSync(path.join(OUT, 'content.json'), 'utf8')); for (const t of now.tracks) t.medals = old.tracks.find(o => o.id === t.id)?.medals ?? t.medals; fs.writeFileSync(path.join(OUT, 'content.json'), JSON.stringify(now));
      } else if (u.pathname === '/file' && u.searchParams.get('f') === 'lines.json') fs.writeFileSync(path.join(here, 'bench/lines.json'), b);
      else if (u.pathname === '/file') fs.writeFileSync(path.join(OUT, path.normalize(u.searchParams.get('f')).replace(/^(\.\.[\\/])+/, '')), /\.bytes$/.test(u.searchParams.get('f')) ? zlib.gzipSync(b, { level: 9 }) : b);
      else if (u.pathname === '/log') console.log(`  ${b}`);
      else if (u.pathname === '/done') { const w = waiting.get(u.searchParams.get('job')); if (w) w(b.toString()); }
      r.end(out);
    }); return;
  }
  if (u.pathname === '/kit.js' || u.pathname === '/trees.json') { r.setHeader('Content-Type', u.pathname === '/kit.js' ? 'text/javascript' : 'application/json'); return r.end(fs.readFileSync(path.join(here, u.pathname.slice(1)))); }
  let f = u.pathname === '/export' ? '/drive.html' : decodeURIComponent(u.pathname);
  const p = path.join(WWW, path.normalize(f)); if (!p.startsWith(WWW) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.statusCode = f === '/exporter.js' ? 200 : 404; r.setHeader('Content-Type', 'text/javascript'); return r.end(f === '/exporter.js' ? fs.readFileSync(path.join(here, 'exporter.page.js')) : ''); }
  let body = fs.readFileSync(p);
  if (f === '/drive.html') body = body.toString().replace(/<script src="js\/(pages|native)\.js"><\/script>/g, '').replace('<head>', `<head><script>${fs.readFileSync(path.join(here, 'smooth.js'), 'utf8')}\n${fs.readFileSync(path.join(here, 'cars.js'), 'utf8')}</script>` + '<script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.js"}}</script>').replace('</body>', '<script type="module" src="/exporter.js"></script></body>');
  let s = ''; const must = (a, b2) => { if (!(a instanceof RegExp ? a.test(s) : s.includes(a))) throw new Error(`${f} changed: ${a}`); s = s.replace(a, () => b2); }, tag = (line, kind) => must(line, line.replace(/;$/, `; ${line.match(/const (\w+)/)[1]}.pw = '${kind}';`));
  if (f === '/js/drive.js') {
    s = body.toString();
    const end = s.lastIndexOf('})();');
    s = `${s.slice(0, end)}\nwindow.__pw = { sel, startGame, closeGame, loadAudio, trackOutline, CHALLENGES, medalTargets, buildLine, WIDTH, ELEV };\n${s.slice(end)}`;
    must('const SCALE = 0.62;', 'const SCALE = 1;');                             // the app builds the circuits at their real length
    must('const R_MIN = 16;', 'const R_MIN = 10.5;');                            // so the real hairpins fit
    must(/const WIDTH = \{[^}]*\};/, 'const WIDTH = { usa: 14.5, hun: 12, esp: 12.5, aus: 13, mex: 13, can: 12, ita: 12, bhr: 14, bra: 13, chn: 14, gbr: 14.5, bel: 12.5, aut: 12.5, jpn: 12, abu: 14, ned: 12, mco: 10, sgp: 12, aze: 12, sau: 12, lvg: 13, mia: 13, mad: 13, qat: 14, por: 14, tur: 15 };');
    s = s.replace(/new T\.CatmullRomCurve3\((\w+), true, 'centripetal'\)/g, 'window.pwCurve(T, $1)');
    must('let curve = window.pwCurve(T, raw);', 'let curve = window.pwSmooth(T, null, raw, { pull: .003 });');   // see smooth.js
    must('if (this.renderer.compileAsync)', 'if (false)');                       // nothing is drawn here
    must('this.raf = requestAnimationFrame(this.loop);\n    return true;', 'return true;');
    must("draw(c.getContext('2d'), w, h);", "window.__seeded(draw, w, h, () => draw(c.getContext('2d'), w, h));");
    // what each surface is made of: the app has its own photographs and shaders for these. 'skip' = kit.js builds a better one
    tag("const kerbMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .6, side: T.DoubleSide });", 'skip');
    must("const gravMat = new T.MeshStandardMaterial({ map: gravel, roughness: 1, side: T.DoubleSide });", "const gravMat = new T.MeshStandardMaterial({ map: gravel, roughness: 1, side: T.DoubleSide }); gravMat.pw = /^(bhr|abu|usa|mex|bra)$/.test(this.track.id) ? 'skip' : 'gravel';");       // those five have asphalt run-off: kit.js
    must("const runoff = i => km(i) && this.wallOffA[i] > halfW + kerbW + 3;", "const runoff = i => km(i) && this.wallOffA[i] > halfW + kerbW + 3 && this.wallOffA[i] >= this.wallOff - .1;");       // no gravel under the asphalt of the narrow parts: it lay 5 mm below and showed through
    must("[[halfW + kerbW, i => this.wo(i, 1) - .5], [i => -this.wo(i, -1) + .5, -halfW - kerbW]]", "[[halfW + kerbW, i => Math.min(this.wo(i, 1) - .5, halfW + kerbW + window.pwTaper(this, i))], [i => -Math.min(this.wo(i, -1) - .5, halfW + kerbW + window.pwTaper(this, i)), -halfW - kerbW]]");
    must("const vm = new T.MeshStandardMaterial({ map: mown, roughness: 1, side: T.DoubleSide }), plainV", "const vm = Object.assign(new T.MeshStandardMaterial({ map: mown, roughness: 1, side: T.DoubleSide }), { pw: 'lawn' }), plainV");
    tag("const apron = new T.MeshStandardMaterial({ color: 0x5b5d63, roughness: .95, side: T.DoubleSide });", 'apron');
    tag("const wallMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .7, side: T.DoubleSide });", 'skip');
    tag("const gridMat = new T.MeshBasicMaterial({ color: 0xffffff });", 'skip');
    // the side of a raised road, under the barrier: grass or sand like the land beside it, not a strip of plain colour (cities keep their concrete)
    must("new T.Mesh(this.wallRibbon(off, .02, i => !this.wallGap[si][i], () => bank, 4), new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: T.DoubleSide }));", "new T.Mesh(street ? this.wallRibbon(off, .02, i => !this.wallGap[si][i], () => bank, 4) : window.pwVerge(T, this, off, i => !this.wallGap[si][i], sg), Object.assign(new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: T.DoubleSide }), street ? {} : { pw: 'ground' }));");
    // braking boards: sharper, and with digits that fit on the board
    must("const boardTex = n => this.tex(128, 160, (c, w, h) => {", "const boardTex = n => this.tex(256, 320, (c, w, h) => {");
    must("c.font = 'bold 86px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle';", "c.font = 'bold 130px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle';");
    must("c.strokeStyle = '#e10600'; c.lineWidth = 10; c.strokeRect(5, 5, w - 10, h - 10);", "c.fillStyle = '#e10600'; c.fillRect(0, 0, w, 34); c.fillRect(0, h - 34, w, 34);");
    must("this.built.push([bx, bz, 17]);", "this.built.push([bx, bz, 17]); (this.pwStands = this.pwStands || []).push([i, side]); return true;");
    must("if (pitI >= 0) {\n      const pit = new T.Group();", "if (pitI >= 0) {\n      this.pwPit = [pitI, pitL, pitOff];\n      const pit = new T.Group(); pit.visible = false;");
    body = s;
  }
  if (f === '/js/world.js') {
    s = body.toString();
    // Baku: the site now keeps the walls of the Old City to the castle section by itself. This swap only helps a www/ built before that fix (there they hid the pits); on a newer one it finds nothing to do
    s = s.replace("const a = anchorIdx(o.from), b = anchorIdx(o.to), len = wrap(b - a), wallPts = [];", "const a = Math.round(.388 * N), b = Math.round(.655 * N), len = wrap(b - a), wallPts = [];");
    must("emissiveIntensity: night ? (dusk ? .45 : .75) : 0, ...extra }); };", "emissiveIntensity: night ? (dusk ? .45 : .75) : 0, ...extra }); };\n  const litMat0 = litMat, pwName = st => Object.keys(STYLES).find(k => STYLES[k] === st);");
    must("const litMat = (st, extra = {}) => {", "const litMat = (st, extra = {}) => Object.assign(litRaw(st, extra), { pw: 'facade:' + Object.keys(STYLES).find(k => STYLES[k] === st), pwUv: [st.cols / 8, st.rows / 8] });\n  const litRaw = (st, extra = {}) => {");
    must("\n  const litMat0 = litMat, pwName = st => Object.keys(STYLES).find(k => STYLES[k] === st);", "");
    must("new T.MeshStandardMaterial({ map: houseTex,", "Object.assign(new T.MeshStandardMaterial({ map: houseTex,");
    must("emissiveMap: night ? houseEm : null, emissiveIntensity: night ? 1 : 0 }), n);", "emissiveMap: night ? houseEm : null, emissiveIntensity: night ? 1 : 0 }), { pw: 'house' }), n);");
    must("terrMesh = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, color: nightTint, flatShading: !layers.every(l => l.dunes), side: T.DoubleSide }));", "terrMesh = new T.Mesh(g, Object.assign(new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, color: nightTint, side: T.DoubleSide }), { pw: 'terr' }));");
    must("env.lawns.forEach(l => {", "lawnMat.pw = 'turf'; env.lawns.forEach(l => {");
    tag("const sandMat = new T.MeshStandardMaterial({ color: 0xd9c49a, roughness: 1, side: T.DoubleSide });", 'sand');
    must("floorB = bake(floorF, box, 10), g = isoGeo(floorB, box, 10,", "floorB = bake(floorF, box, 10), g = isoGeo(floorB, box, 16,");
    must("const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1, color: nightTint })); m.receiveShadow = true; m.renderOrder = -1;", "const m = new T.Mesh(g, Object.assign(new T.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1, color: nightTint }), { pw: 'floor' })); m.receiveShadow = true; m.renderOrder = -1;");
    must("const pm = new T.Mesh(fg, new T.MeshStandardMaterial({ map: stripes, vertexColors: true, roughness: 1, color: nightTint, side: T.DoubleSide }));", "const pm = new T.Mesh(fg, Object.assign(new T.MeshStandardMaterial({ map: stripes, vertexColors: true, roughness: 1, color: nightTint, side: T.DoubleSide }), { pw: 'field' }));");
    must("const g = new T.Mesh(new T.ConeGeometry(900, 1100, 24, 4), new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));", "const g = new T.Mesh(window.pwPeak(T), Object.assign(new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), { pw: 'terr' }));");
    must("g.position.set(p.x, 420, p.z); sc.add(g);", "g.scale.set(1.35, .5, 1.35); g.position.set(p.x * 1.9, 250, p.z * 1.9); sc.add(g);");        // further off and not so tall
    // from the moment the hills are drawn, everything stands on them as they are drawn: see pwGround in smooth.js
    must("  const hAt = (x, z) => {\n    if (!layers.length) return 0;", "  let pwNet = null; const hAt = (x, z) => pwNet ? pwNet(x, z) : hRaw(x, z), hRaw = (x, z) => {\n    if (!layers.length) return 0;");
    must("    terrMesh.receiveShadow = true; sc.add(terrMesh);", "    terrMesh.receiveShadow = true; sc.add(terrMesh); pwNet = window.pwGround({ pos, idx, AS, RS, R0, R1, cx, cz });");
    // Monaco: the palms on the Rock turn with it, or some of them hang beside it
    must("addTree('palm', p.x + Math.cos(a) * rnd(60, 130), p.z + Math.sin(a) * rnd(20, 55));", "const lx = Math.cos(a) * rnd(60, 125), lz = Math.sin(a) * rnd(20, 50); addTree('palm', p.x + lx * Math.cos(ry) + lz * Math.sin(ry), p.z - lx * Math.sin(ry) + lz * Math.cos(ry));");
    // the sheets of far fields need fewer squares
    must("const nU = rough ? Math.ceil(w / 9) : 1, nV = rough ? Math.ceil(d / 9) : 1;", "const cell = df(x, z) < 300 ? 9 : df(x, z) < 600 ? 16 : 25, nU = rough ? Math.ceil(w / cell) : 1, nV = rough ? Math.ceil(d / cell) : 1;");
    // hedges round the fields: smooth.js draws them as ridges, not as thousands of boxes
    must("    if (hedges.length) {\n      const H = [];", "    if (hedges.length) {\n      window.pwHedges(T, sc, hedges, { ca, sa, hAt, df, rough, tint: nightTint, ok: (X, Z) => df(X, Z) >= G.wallOff + 8 && !isWater(X, Z, 2) });\n      const H = [];");
    must("hm.castShadow = true; sc.add(hm);\n      if (F.hedgeTrees)", "if (F.hedgeTrees)");
    // field sheets lie a little higher, so that the ground never shows through on slopes: pwRise in smooth.js
    must("hAt(X, Z) + (rough ? .18 : .035)", "hAt(X, Z) + (rough ? .3 + window.pwRise(hAt, X, Z, ca, sa, w / nU, d / nV) : .06)");
    // rows of fans
    must("new T.MeshStandardMaterial({ map: ct, side: T.DoubleSide, roughness: 1 })", "Object.assign(new T.MeshStandardMaterial({ map: ct, side: T.DoubleSide, roughness: 1 }), { pw: 'people', pwUv: [1.25, .25] })");
    must("crowdM = new T.MeshStandardMaterial({ map: crowd, roughness: 1 });", "crowdM = Object.assign(new T.MeshStandardMaterial({ map: crowd, roughness: 1 }), { pw: 'people', pwUv: [1.25, .25] });");
    must("const crowdM = new T.MeshStandardMaterial({ map: crowd, roughness: 1, side: T.DoubleSide }), conc", "const crowdM = Object.assign(new T.MeshStandardMaterial({ map: crowd, roughness: 1, side: T.DoubleSide }), { pw: 'people', pwUv: [1.25, .25] }), conc");
    // each tree is one card with a photographed tree on it
    must("  function renderTrees() {", "  function renderTrees() {\n    Object.entries(treeBuckets).forEach(([kind, list]) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, .1, 0, 0, 0, .1, 0], 3)); g.computeVertexNormals(); const im = new T.InstancedMesh(g, Object.assign(new T.MeshStandardMaterial(), { pw: 'tree:' + (TREE[kind] ? kind : 'broad') }), list.length); list.forEach(([x, y, z, k], n) => { m4.compose(v3.set(x, y - .12, z), q.identity(), s3.set(k, k, k)); im.setMatrixAt(n, m4); }); im.castShadow = true; sc.add(im); });\n    return;");
    // parked cars: a proper little body instead of two boxes
    must("  function renderCars() {\n    if (!carList.length) return;", "  function renderCars() {\n    if (!carList.length) return;\n    window.pwCars(T, sc, carList, hAt, df, pick); return;");
    must("  if (env.fence) {\n    const ft", "  if (false) {\n    const ft");                 // catch fences: kit.js
    body = s;
  }
  r.setHeader('Content-Type', TYPES[path.extname(p)] || 'application/octet-stream'); r.end(body);
});

const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(p => fs.existsSync(p));
if (!chrome) throw new Error('Chrome or Edge is needed for the export');
if (!fs.existsSync(path.join(WWW, 'drive.html'))) throw new Error('Run  npm run app:build  first');

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port; let bad = 0;
  if (jobs.includes('common')) for (const [f, w, n] of [['orbitron', 500, 'Orbitron-Medium'], ['orbitron', 800, 'Orbitron-Bold'], ['titillium-web', 400, 'Titillium-Regular'], ['titillium-web', 600, 'Titillium-SemiBold'], ['titillium-web', 700, 'Titillium-Bold']])
    woffToTtf(path.join(ROOT, `node_modules/@fontsource/${f}/files/${f}-latin-${w}-normal.woff`), path.join(OUT, `fonts/${n}.ttf`));
  for (const job of jobs) {
    const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-export-')), t0 = Date.now();
    const c = spawn(chrome, ['--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--no-first-run', `--user-data-dir=${prof}`, '--window-size=900,500', `http://127.0.0.1:${port}/export?job=${job}`], { stdio: 'ignore' });
    const res = await new Promise(ok => { waiting.set(job, ok); setTimeout(() => ok('FAILED: timed out'), 150000).unref(); });
    if (res.startsWith('FAILED')) bad++;
    console.log(`${job}: ${res} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    await new Promise(ok => { c.once('exit', ok); c.kill(); setTimeout(ok, 3000); });
    try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { /* Chrome still closing: it is only a temp folder */ }
  }
  process.exit(bad ? 1 : 0);
});
