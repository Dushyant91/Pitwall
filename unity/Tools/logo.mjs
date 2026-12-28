/* The PITWALL logo lives in Tools/logo: icon.svg, lettering.svg, and the icon's two layers for Android (foreground.svg, background.svg).
   node Tools/logo.mjs                              draws the app's icons again (Assets/Icons)
   node Tools/logo.mjs icon 512 C:/out/icon.png     one picture in any size, for a store or a web page; for the lettering the size is its height
   The lettering in the main menu is drawn by Ui.Logo (Ui.cs) from the same outlines. */
import fs from 'fs'; import os from 'os'; import path from 'path'; import { execFileSync } from 'child_process'; import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url)), icons = path.join(here, '../Assets/Icons');
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(p => fs.existsSync(p));
if (!chrome) throw new Error('Chrome or Edge is needed to draw the logo');
function draw(name, size, to) {
  const t = fs.readFileSync(path.join(here, 'logo', name + '.svg'), 'utf8'), [w, h] = t.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).slice(1).map(Number), W = Math.ceil(1024 * w / h), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-logo-')), page = path.join(tmp, 'p.html');
  fs.writeFileSync(page, `<!doctype html><style>*{margin:0}body{overflow:hidden}svg{display:block;width:${1024 * w / h}px;height:1024px}</style>${t}`); fs.rmSync(to, { force: true });
  try { execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${path.join(tmp, 'profile')}`, `--force-device-scale-factor=${size / 1024}`, `--window-size=${W},1024`, ...(name === 'icon' ? [] : ['--default-background-color=00000000']), `--screenshot=${path.resolve(to)}`, 'file:///' + page.replace(/\\/g, '/')], { stdio: 'ignore', timeout: 60000 }); }
  finally { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 }); } catch { /* Chrome is still closing */ } }
  if (!fs.existsSync(to)) throw new Error(`no picture of ${name}`); console.log(`${name} ${size}: ${to}`);
}
const [name, size, to] = process.argv.slice(2);
if (name) draw(name, +size, to); else for (const [n, s, f] of [['icon', 1024, 'icon1024'], ['foreground', 432, 'foreground'], ['background', 432, 'background']]) draw(n, s, path.join(icons, f + '.png'));
