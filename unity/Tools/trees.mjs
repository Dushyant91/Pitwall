/* Photographs 3D trees (scans from Poly Haven, CC0, and trees grown by EZ-Tree by Daniel Greenheck, MIT) from several sides, for the flat cards the app draws trees with.
   node Tools/trees.mjs <folder with the models> <output folder> [names...]     needs Chrome and a graphics chip */
import fs from 'fs'; import http from 'http'; import os from 'os'; import path from 'path'; import { spawn } from 'child_process'; import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url)), [src, out, ...names] = process.argv.slice(2), three = [path.resolve(here, '../../node_modules/three'), path.resolve(here, '../node_modules/three')].find(p => fs.existsSync(p)); fs.mkdirSync(out, { recursive: true });
const waiting = new Map(), T = { '.js': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png' };
const server = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), p = decodeURIComponent(u.pathname);
  if (q.method === 'POST') { const a = []; q.on('data', d => a.push(d)); q.on('end', () => { const b = Buffer.concat(a); if (p === '/file') fs.writeFileSync(path.join(out, path.basename(u.searchParams.get('f'))), b); else if (p === '/log') console.log('  ' + b); else if (p === '/done') waiting.get(u.searchParams.get('job'))?.(b.toString()); r.end('ok'); }); return; }
  if (p === '/') { r.setHeader('Content-Type', 'text/html'); return r.end('<script type="importmap">{"imports":{"three":"/three/build/three.module.js"}}</script><body style="background:#345"></body><script type="module" src="/page.js"></script>'); }
  const f = p === '/page.js' ? path.join(here, 'trees.page.js') : p.startsWith('/three/') ? path.join(three, path.normalize(p.slice(7))) : p.startsWith('/ez/') ? path.join(src, 'eztree/package', path.normalize(p.slice(4))) : path.join(src, path.normalize(p.slice(5)));
  if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('Content-Type', T[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r);
});
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => fs.existsSync(p));
server.listen(0, '127.0.0.1', async () => {
  for (const job of names) {
    const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-trees-')), t0 = Date.now(), c = spawn(chrome, ['--headless=new', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--no-first-run', `--user-data-dir=${prof}`, '--window-size=800,600', `http://127.0.0.1:${server.address().port}/?job=${job}`], { stdio: 'ignore' });
    const res = await new Promise(ok => { waiting.set(job, ok); setTimeout(() => ok('FAILED: timed out'), 170000).unref(); }); console.log(`${job}: ${res} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    await new Promise(ok => { c.once('exit', ok); c.kill(); setTimeout(ok, 3000); }); try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* temp folder */ }
  }
  process.exit(0);
});
