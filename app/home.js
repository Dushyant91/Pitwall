/* PITWALL app: main screen. A slowly turning F1 car, the start lights, and the two ways in. */
import * as T from 'three';
import { GLTFLoader } from '/vendor/three/examples/jsm/loaders/GLTFLoader.js';

const $ = s => document.querySelector(s);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Learn picks up where you left off ---------- */
try {
  const at = localStorage.getItem('pw-learn-at'), done = (JSON.parse(localStorage.getItem('pw-progress')) || { done: [] }).done.length;
  if (at && !at.startsWith('drive'))          // the last chapter: start again from the beginning
    $('#goLearn').href = `index.html?resume#${at.split('/')[0]}`;
  if (done) $('#learnNote').textContent = `${done} of 10 chapters done`;
} catch (e) { /* first visit */ }

/* ---------- about ---------- */
const sheet = on => { $('#sheet').hidden = !on; };
$('#about').addEventListener('click', () => sheet(true));
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet' || e.target.id === 'sheetClose') sheet(false); });
window.pwBack = () => { const open = !$('#sheet').hidden; sheet(false); return open; };      // Android's Back button

/* ---------- five lights on, then out ---------- */
const lights = [...document.querySelectorAll('#lights i')];
lights.forEach((l, i) => setTimeout(() => l.classList.add('on'), still ? 0 : 500 + i * 450));
if (!still) setTimeout(() => lights.forEach(l => l.classList.remove('on')), 500 + 5 * 450 + 700);

/* ---------- the car ----------
   The game's own model and paint rules (see prepareCar and initModelCar in js/drive.js) */
const BODY = ['Cube_3', 'Cube009_12', 'Cube008_13'], WING = ['Cube006_10', 'Cube015_26', 'Cube017_28'];
const WHEEL = ['Cylinder_4', 'Cylinder007_36', 'Cylinder001_14', 'Cylinder006_35'];

async function showCar() {
  const canvas = $('#car');
  const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.1;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(24, 2, .1, 60);

  // a dark studio with long strip lights: these are what shine along the bodywork
  const studio = new T.Scene(); studio.background = new T.Color(0x07070a);
  const strip = (w, h, x, y, z, k, c = 0xffffff) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m); };
  strip(9, .7, 0, 5, 1.6, 16); strip(9, .5, 0, 5, -2, 9); strip(.6, 5, 6, 1.6, 3, 9); strip(3, 4, -7, 2, -3, 3, 0xff2a1f); strip(6, 1, 0, 1, 8, 2.5);
  const pm = new T.PMREMGenerator(r); scene.environment = pm.fromScene(studio, .015).texture;
  const key = new T.DirectionalLight(0xffffff, 1.6); key.position.set(3, 6, 4); scene.add(key);

  const gltf = await new GLTFLoader().loadAsync('models/f1-2022-lite.glb');
  gltf.scene.updateMatrixWorld(true);
  const car = new T.Group(), black = m => m.color && m.color.r + m.color.g + m.color.b < .1;
  const red = new T.MeshPhysicalMaterial({ color: 0xe10600, metalness: .35, roughness: .3, clearcoat: 1, clearcoatRoughness: .1 });
  const white = new T.MeshPhysicalMaterial({ color: 0xf2f2f2, metalness: .2, roughness: .35, clearcoat: .6 });
  const carbon = new T.MeshStandardMaterial({ color: 0x17171c, metalness: .45, roughness: .42 });
  const box = new T.Box3(), wheels = new T.Box3(), seat = new T.Box3();
  (gltf.scene.getObjectByName('GLTF_SceneRootNode') || gltf.scene).children.forEach(node => node.traverse(o => {
    if (!o.isMesh) return;
    const n = node.name, dark = black(o.material), geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const mat = BODY.includes(n) || n === 'Cube006_10' ? (dark ? red : white) : WING.includes(n) || (n === 'Cube007_11' && !dark) ? white : WHEEL.includes(n) || !dark ? o.material : carbon;
    geo.computeBoundingBox(); box.union(geo.boundingBox); if (WHEEL.includes(n)) wheels.union(geo.boundingBox); if (n === 'steering_21') seat.union(geo.boundingBox);
    car.add(new T.Mesh(geo, mat));
  }));
  const S = 5.3 / (box.max.z - box.min.z);
  car.scale.setScalar(S);
  car.position.set(-(wheels.min.x + wheels.max.x) / 2 * S, -wheels.min.y * S, -(box.min.z + box.max.z) / 2 * S);
  const turn = new T.Group(); turn.add(car);
  if (!seat.isEmpty()) {          // the model has an empty cockpit
    const c = seat.getCenter(new T.Vector3()).multiplyScalar(S).add(car.position), at = new T.Vector3(c.x, c.y + .13, c.z - .6);
    const helmet = new T.Mesh(new T.SphereGeometry(.15, 24, 18), white), visor = new T.Mesh(new T.SphereGeometry(.152, 24, 10, -Math.PI * .3, Math.PI * .6, Math.PI * .38, Math.PI * .2), new T.MeshStandardMaterial({ color: 0x050505, metalness: .9, roughness: .08 }));
    helmet.position.copy(at); visor.position.copy(at); turn.add(helmet, visor);
  }
  scene.add(turn);

  // shadow on the floor
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d');
  x.translate(64, 128); x.scale(1, 2); const g = x.createRadialGradient(0, 0, 0, 0, 0, 64); g.addColorStop(0, 'rgba(0,0,0,.95)'); g.addColorStop(.6, 'rgba(0,0,0,.75)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(-64, -64, 128, 128);
  const floor = new T.Mesh(new T.PlaneGeometry(3.6, 7.4), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false })); floor.rotation.x = -Math.PI / 2; floor.position.y = .004; turn.add(floor);

  const size = () => {
    const w = innerWidth, h = innerHeight, tall = h > w;
    r.setPixelRatio(Math.min(2, devicePixelRatio)); r.setSize(w, h, false);
    cam.aspect = w / h;
    // the car fills the space beside the menu, below the title
    const free = tall ? 1 : 1 - Math.min(400, Math.max(230, w * .34)) / w - .03;
    const wide = 5.7 / (free * cam.aspect), dist = Math.max(wide, tall ? 0 : 2.75) / (2 * Math.tan(cam.fov * Math.PI / 360));
    cam.position.set(0, dist * .2 + .3, dist); cam.lookAt(0, .5, 0);
    cam.setViewOffset(w, h, tall ? 0 : w * (1 - free) / 2, tall ? h * .12 : -h * .13, w, h);
    cam.updateProjectionMatrix();
  };
  size(); addEventListener('resize', size);
  let last = -1;
  const draw = t => {
    if (!still) requestAnimationFrame(draw);
    if (t - last < 30) return; last = t;            // about 30 pictures a second is plenty here, and saves battery
    turn.rotation.y = .82 + (still ? 0 : Math.sin(t / 5200) * .3);
    r.render(scene, cam);
  };
  draw(performance.now());
  if (still) addEventListener('resize', () => { last = -1; draw(performance.now()); });
  canvas.classList.add('in');
}
showCar().catch(e => console.warn('Car not shown:', e));
