/* Downloads the open-source material the app is built from into Tools/src (not kept in git): skies, ground and trees from Poly Haven and ambientCG (both CC0), EZ-Tree, meshoptimizer, three.js and the people of Microsoft Rocketbox (MIT).
   Only needed to change how they are packed; the finished files are in Assets/Resources. What is what: CREDITS.md.
     node Tools/sources.mjs             everything, about 1.7 GB
     node Tools/sources.mjs Grass004    only these */
import fs from 'fs'; import path from 'path'; import crypto from 'crypto'; import { execFileSync } from 'child_process'; import { fileURLToPath } from 'url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'src'), UA = { 'User-Agent': 'game-asset-fetch/1.0' };
const LIST = {
  hdri: 'kloofendal_48d_partly_cloudy_puresky kloofendal_38d_partly_cloudy_puresky kloofendal_43d_clear_puresky kloofendal_overcast_puresky sunflowers_puresky table_mountain_1_puresky mpumalanga_veld_puresky overcast_soil_puresky qwantani_sunset_puresky qwantani_dusk_2_puresky',
  tex: 'withered_grass forrest_ground_01 aerial_sand sand_01 clean_asphalt corrugated_iron_02', acg: 'Asphalt031 Concrete034 Grass004 Grass005 Gravel041',
  model: 'fir_tree_01 fir_sapling_medium island_tree_01 searsia_lucida grass_medium_01', npm: '@dgreenheck/ez-tree@1.1.0>eztree meshoptimizer@1.3.0>meshopt three@0.170.0>three', people: 'rocketbox'
};
const FOLK = 'Male_Adult_01 Male_Adult_05 Male_Adult_06 Male_Adult_08 Male_Adult_09 Male_Adult_11 Male_Adult_12 Male_Adult_16 Male_Adult_17 Female_Adult_01 Female_Adult_08 Female_Adult_12 Female_Adult_17'.split(' ');
const json = u => fetch(u, { headers: UA }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status} ${u}`); return r.json(); });
async function get(url, file, size, md5) {
  if (fs.existsSync(file) && (!size || fs.statSync(file).size === size)) return; fs.mkdirSync(path.dirname(file), { recursive: true });
  const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`); const b = Buffer.from(await r.arrayBuffer());
  if (size && b.length !== size) throw new Error(`${url}: ${b.length} bytes, expected ${size}`); if (md5 && crypto.createHash('md5').update(b).digest('hex') !== md5) throw new Error(`${url}: checksum differs`); fs.writeFileSync(file, b);
}
const inside = (dir, n) => { const f = path.resolve(dir, n); if (!f.startsWith(path.resolve(dir) + path.sep)) throw new Error('unsafe path ' + n); return f; };
const only = process.argv.slice(2); let bad = 0;
for (const [kind, ids] of Object.entries(LIST)) for (const item of ids.split(' ')) {
  const [id, name = id] = item.split('>'), dir = path.join(ROOT, name); if (only.length && !only.includes(name)) continue;
  try {
    if (kind === 'npm') { fs.mkdirSync(dir, { recursive: true }); const at = id.lastIndexOf('@'), pkg = id.slice(0, at), v = id.slice(at + 1), d = (await json(`https://registry.npmjs.org/${pkg.replace('/', '%2F')}/${v}`)).dist; await get(d.tarball, path.join(dir, 'package.tgz')); execFileSync('tar', ['-xzf', 'package.tgz'], { cwd: dir }); }
    else if (kind === 'people') {                                              // of each person the model and the colours, and the motions people.mjs asks for
      const repo = 'microsoft/Microsoft-Rocketbox', all = (await json(`https://api.github.com/repos/${repo}/git/trees/master?recursive=1`)).tree.filter(f => f.type === 'blob' && f.path.startsWith('Assets/')), ask = fs.readFileSync(path.join(ROOT, '../people.mjs'), 'utf8'), names = new Set([...ask.matchAll(/\['([a-z_0-9]+)', -?[\d.]+, '/g)].map(m => m[1]));
      for (const f of all) { const p = f.path, who = p.split('/')[3], file = p.split('/').pop(), move = p.includes('_static/') && names.has(file.replace('.max.fbx', '').slice(2)); if (!move && !(FOLK.includes(who) && (/_(body|head|opacity)_color\.tga$/.test(file) || p.includes('/Export/') && file === who + '.fbx'))) continue; await get(`https://raw.githubusercontent.com/${repo}/master/${p.split('/').map(encodeURIComponent).join('/')}`, inside(dir, (move ? 'motions' : who) + '/' + file), f.size); }
    }
    else if (kind === 'acg') await get(`https://ambientcg.com/get?file=${id}_2K-JPG.zip`, path.join(dir, id + '.zip'));
    else {
      const f = await json(`https://api.polyhaven.com/files/${id}`);
      if (kind === 'hdri') { const q = f.hdri['4k'].hdr; await get(q.url, path.join(dir, `${id}_4k.hdr`), q.size, q.md5); }
      else if (kind === 'model') { const q = f.gltf['1k'].gltf; await get(q.url, path.join(dir, `${id}.gltf`), q.size, q.md5); for (const [n, i] of Object.entries(q.include)) await get(i.url, inside(dir, n), i.size, i.md5); }
      else for (const [k, n] of [['Diffuse', 'diff'], ['nor_gl', 'nor'], ['arm', 'arm'], ['Displacement', 'disp']]) { const q = f[k] || f[k.toLowerCase()], g = q && q['2k'] && (q['2k'].jpg || q['2k'].png); if (g) await get(g.url, path.join(dir, `${n}.${g.url.split('.').pop()}`), g.size, g.md5); }
    }
    console.log('ok', name);
  } catch (e) { bad++; console.log('FAILED', name, e.message); }
}
process.exit(bad ? 1 : 0);
