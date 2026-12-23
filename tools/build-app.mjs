/* Makes www/, the copy of the site that goes inside the Android and iOS apps:
     - only the files the app uses (not the full-size car model and recordings)
     - three.js and the fonts from node_modules in place of the internet copies, so the app works offline
     - app/native.js (phone features) and app/pages.* (one screen at a time, no scrolling) added to each page
     - app/home.html, the app's main screen
   Run from the project folder:  npm run app:build   (or npm run app:sync to update the phone projects too) */
import fs from 'fs';
import path from 'path';

const OUT = 'www', CDN = 'https://cdn.jsdelivr.net/npm/three@0.160.0/', LOCAL = '/vendor/three/';
const FONTS = { orbitron: [500, 700, 900], 'titillium-web': [300, 400, 600, 700, 900] };
const read = f => fs.readFileSync(f, 'utf8');
const write = (f, s) => { fs.mkdirSync(path.dirname(`${OUT}/${f}`), { recursive: true }); fs.writeFileSync(`${OUT}/${f}`, s); };
const copy = (from, to = from) => fs.cpSync(from, `${OUT}/${to}`, { recursive: true });
/** replace, but stop the build if the page no longer has what we expect */
const swap = (s, a, b, what) => { const r = s.replace(a, b); if (r === s) throw new Error(`${what}: could not find ${a}`); return r; };

const three = JSON.parse(read('node_modules/three/package.json')).version;
if (!CDN.includes(`@${three}/`)) throw new Error(`node_modules has three ${three}, but the site uses ${CDN}`);

fs.rmSync(OUT, { recursive: true, force: true });
['css', 'js', 'icons', 'audio/clips', 'audio/CREDITS.md', 'models/f1-2022-lite.glb', 'models/CREDITS.md'].forEach(f => copy(f));

/* ---------- three.js ---------- */
for (const f of ['build/three.module.js', 'examples/jsm/loaders/GLTFLoader.js', 'examples/jsm/utils/BufferGeometryUtils.js', 'LICENSE']) copy(`node_modules/three/${f}`, `vendor/three/${f}`);
write('js/drive.js', swap(read('js/drive.js'), new RegExp(CDN.replace(/[.]/g, '\\.'), 'g'), LOCAL, 'js/drive.js'));

/* ---------- fonts ---------- */
let css = '';
for (const [font, weights] of Object.entries(FONTS)) {
  const dir = `node_modules/@fontsource/${font}`;
  copy(`${dir}/LICENSE`, `vendor/fonts/${font}-LICENSE`);
  for (const set of ['latin-ext', 'latin']) for (const w of weights) {
    const file = `${font}-${set}-${w}-normal.woff2`;
    if (!fs.existsSync(`${dir}/files/${file}`)) continue;
    // latin comes last so it wins; latin-ext only fills in accented letters
    const range = set === 'latin-ext' ? ' unicode-range: U+0100-02BA, U+1E00-1E9F, U+20A0-20C0;' : '';
    copy(`${dir}/files/${file}`, `vendor/fonts/${file}`);
    css += `@font-face { font-family: '${font === 'orbitron' ? 'Orbitron' : 'Titillium Web'}'; font-weight: ${w}; font-display: swap; src: url(${file}) format('woff2');${range} }\n`;
  }
}
write('vendor/fonts/fonts.css', css);

/* ---------- pages ---------- */
copy('node_modules/@capacitor/core/dist/capacitor.js', 'vendor/capacitor.js');
copy('app/native.js', 'js/native.js');
copy('app/pages.js', 'js/pages.js');
copy('app/pages.css', 'css/pages.css');
copy('app/home.js', 'js/home.js');
copy('app/home.css', 'css/home.css');
for (const page of ['index.html', 'drive.html']) {
  let h = read(page);
  h = swap(h, /<noscript><link href="https:\/\/fonts\.googleapis[^\n]*\n/, '', page);
  h = swap(h, /<link rel="preconnect"[^\n]*\n/g, '', page);
  h = swap(h, /<link href="https:\/\/fonts\.googleapis[^>]*>/, '<link rel="stylesheet" href="vendor/fonts/fonts.css">', page);
  h = swap(h, '</head>', '<link rel="stylesheet" href="css/pages.css">\n</head>', page);
  h = h.replace(/<link rel="manifest"[^\n]*\n/, '').replaceAll(CDN, LOCAL);
  h = swap(h, '<script src="js/data.js', '<script src="vendor/capacitor.js"></script>\n<script src="js/native.js"></script>\n<script src="js/data.js', page);
  h = swap(h, '<html lang="en">', '<html lang="en" class="app">', page);
  h = swap(h, '</body>', '<script src="js/pages.js"></script>\n</body>', page);
  write(page, h);
}
// the main screen shows the site's own disclaimer and credits
const credits = read('index.html').match(/<div class="ft-inner">[\s\S]*?<\/footer>/)[0].match(/<p(>| class="ft-credits")[\s\S]*?<\/p>/g);
if (credits.length !== 3) throw new Error('index.html: expected the disclaimer and two credits in the footer');
write('home.html', swap(read('app/home.html'), '<!--CREDITS-->', credits.join('\n    '), 'app/home.html'));

/* ---------- nothing may be loaded from the internet ---------- */
let size = 0;
for (const f of fs.readdirSync(OUT, { recursive: true })) {
  const p = `${OUT}/${f}`; if (fs.statSync(p).isDirectory()) continue;
  size += fs.statSync(p).size;
  if (/vendor[\\/]/.test(f) || !/\.(html|css|js)$/.test(f)) continue;
  const bad = read(p).match(/https:\/\/(cdn\.|fonts\.)[^"')\s]*/); if (bad) throw new Error(`${p} still loads ${bad[0]}`);
}
console.log(`${OUT}/ ready: ${(size / 1e6).toFixed(1)} MB`);
