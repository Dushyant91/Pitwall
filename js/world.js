/* =========================================================
   PITWALL — DRIVE: circuit environments
   Each circuit gets its own surroundings, loosely based on the real place:
   sky and light, ground, water (seas, lakes, harbours, rivers), hills and
   mountains, city blocks and skylines, trees and landmarks.
   Everything is generated in code (no downloads).
   Compass: track maps are drawn north-up, so  N = -z, S = +z, E = +x, W = -x.
   ========================================================= */
(() => {
'use strict';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);

/* ---------- sky presets ---------- */
const SKY = {
  clear:    { top: 0x2a68cc, hor: 0xcfe3f6, sun: 0xfff0d8, sunI: 2.8, hemi: [0xe6f2ff, 1.05], fog: [320, 1900], exp: 1.0, clouds: 14, cloudCol: '#ffffff' },
  hazy:     { top: 0x5a8ed2, hor: 0xeae2cc, sun: 0xffe7c2, sunI: 2.6, hemi: [0xf2ead8, 1.05], fog: [260, 1600], exp: 1.0, clouds: 8, cloudCol: '#fff8ec' },
  overcast: { top: 0x7f8b98, hor: 0xc7cdd4, sun: 0xeef2f6, sunI: 1.5, hemi: [0xdfe6ee, 1.45], fog: [200, 1250], exp: 1.05, clouds: 40, cloudCol: '#d7dbe0' },
  dusk:     { top: 0x1d2d63, hor: 0xd9a487, sun: 0xffb070, sunI: 2.0, hemi: [0xe8d2c4, 1.0], fog: [450, 2300], exp: 1.0, clouds: 12, cloudCol: '#ffb88a' },
  night:    { top: 0x02030a, hor: 0x1a1c33, sun: 0xe8efff, sunI: 2.0, hemi: [0x6677aa, .9], fog: [300, 1100], exp: 1.15, clouds: 0, cloudCol: '#000' },
};

/* ---------- per-circuit design ----------
   water: lake (inside the lap) | sea / river (beyond one side) ; quay = harbour wall instead of a beach
   city:  line = blocks right behind the barriers (street circuits) ; sky = distant skyline
   terrain: hills | alps | dunes | hillside (steep slope with houses, one side) */
const ENV = {
  aus: { sky: 'clear', ground: 'park', trees: ['eucalyptus', 320], water: [{ type: 'lake' }],
         sky_line: { style: 'glass', side: 'N', n: 60, h: [60, 240] } },
  chn: { sky: 'hazy', ground: 'grass', trees: ['broad', 160], sky_line: { style: 'glass', n: 110, h: [60, 300] },
         landmarks: [['pearlTower', 'N']] },
  jpn: { sky: 'clear', ground: 'grass', trees: ['pine', 620], terrain: { type: 'hills', h: 230 },
         landmarks: [['ferrisWheel', 'inner']] },
  bhr: { sky: 'night', ground: 'desert', trees: ['palm', 70], terrain: { type: 'dunes', h: 40 },
         landmarks: [['desertTower', 'pit']] },
  sau: { sky: 'night', ground: 'urban', trees: ['palm', 90], fence: true,
         water: [{ type: 'sea', side: 'W', margin: 34, quay: true }],
         sky_line: { style: 'glass', side: 'E', n: 80, h: [50, 220] }, line: { style: 'modern', h: [10, 28], gap: .45, sides: 'E' } },
  mia: { sky: 'clear', ground: 'grass', trees: ['palm', 230], fence: true,
         landmarks: [['stadium', 'inner']], sky_line: { style: 'glass', side: 'S', n: 40, h: [60, 200] } },
  can: { sky: 'clear', ground: 'park', trees: ['broad', 260],
         water: [{ type: 'sea', side: 'S', margin: 38 }, { type: 'river', side: 'N', margin: 34, width: 70 }],
         sky_line: { style: 'glass', side: 'N', n: 70, h: [60, 230], dist: 420 }, landmarks: [['biosphere', 'W']] },
  mco: { sky: 'clear', ground: 'urban', trees: ['palm', 40], fence: true, tunnel: 'S',
         water: [{ type: 'sea', side: 'S', margin: 24, quay: true, boats: 46 }],
         line: { style: 'old', h: [14, 40], gap: .1, sides: 'both' }, terrain: { type: 'hillside', side: 'N', h: 260 },
         fill: { style: 'old', n: 160, h: [12, 34], spread: 80 },
         landmarks: [['palace', 'inner']] },
  esp: { sky: 'hazy', ground: 'dry', trees: ['umbrella', 230], terrain: { type: 'hills', h: 150, side: 'N' } },
  aut: { sky: 'clear', ground: 'grass', trees: ['pine', 380], terrain: { type: 'alps', h: 900 } },
  gbr: { sky: 'overcast', ground: 'grass', trees: ['broad', 220], terrain: { type: 'hills', h: 40 } },
  bel: { sky: 'overcast', ground: 'grass', trees: ['pine', 900], terrain: { type: 'hills', h: 220 }, fog: [150, 900] },
  hun: { sky: 'hazy', ground: 'dry', trees: ['broad', 220], terrain: { type: 'hills', h: 110 } },
  ned: { sky: 'overcast', ground: 'dunes', trees: ['pine', 60], terrain: { type: 'dunes', h: 35 },
         water: [{ type: 'sea', side: 'W', margin: 110 }], sky_line: { style: 'old', side: 'N', n: 40, h: [12, 30], dist: 250 } },
  ita: { sky: 'clear', ground: 'park', trees: ['broad', 950] },
  mad: { sky: 'clear', ground: 'dry', trees: ['broad', 120], sky_line: { style: 'glass', n: 90, h: [40, 160] },
         line: { style: 'modern', h: [10, 22], gap: .55, sides: 'both' }, landmarks: [['fourTowers', 'N']] },
  aze: { sky: 'clear', ground: 'urban', trees: ['palm', 70], fence: true,
         water: [{ type: 'sea', side: 'S', margin: 40, quay: true, boats: 10 }],
         line: { style: 'old', h: [12, 30], gap: .2, sides: 'N' }, sky_line: { style: 'glass', side: 'N', n: 60, h: [60, 180] },
         fill: { style: 'old', n: 110, h: [10, 26], spread: 120 },
         landmarks: [['flameTowers', 'N']] },
  sgp: { sky: 'night', ground: 'urban', trees: ['broad', 120], fence: true,
         water: [{ type: 'sea', side: 'E', margin: 45, quay: true }],
         line: { style: 'glass', h: [30, 120], gap: .3, sides: 'both' }, sky_line: { style: 'glass', n: 120, h: [80, 280] },
         fill: { style: 'glass', n: 120, h: [40, 160], spread: 150 },
         landmarks: [['bayTowers', 'E'], ['ferrisWheel', 'NE']] },
  usa: { sky: 'clear', ground: 'dry', trees: ['broad', 130], terrain: { type: 'hills', h: 60 }, landmarks: [['obsTower', 'inner']] },
  mex: { sky: 'clear', ground: 'dry', trees: ['broad', 120], terrain: { type: 'hills', h: 380, side: 'N' },
         landmarks: [['stadium', 'E']], sky_line: { style: 'mixed', n: 100, h: [30, 140] } },
  bra: { sky: 'hazy', ground: 'grass', trees: ['broad', 220], terrain: { type: 'hills', h: 90 },
         water: [{ type: 'sea', side: 'S', margin: 90 }], sky_line: { style: 'mixed', n: 150, h: [30, 160], dist: 260 } },
  lvg: { sky: 'night', ground: 'urban', trees: ['palm', 60], fence: true,
         line: { style: 'strip', h: [60, 180], gap: .35, sides: 'E' }, sky_line: { style: 'strip', n: 70, h: [80, 220] },
         fill: { style: 'modern', n: 70, h: [12, 40], spread: 200 },
         landmarks: [['giantSphere', 'inner']] },
  qat: { sky: 'night', ground: 'desert', trees: ['palm', 50], terrain: { type: 'dunes', h: 20 } },
  abu: { sky: 'dusk', ground: 'desert', trees: ['palm', 120],
         water: [{ type: 'sea', side: 'S', margin: 30, quay: true, boats: 30 }],
         landmarks: [['hotelBridge', 'track'], ['redRoof', 'N']], sky_line: { style: 'glass', side: 'E', n: 50, h: [50, 180] },
         fill: { style: 'modern', n: 45, h: [10, 30], spread: 160 } },
};

/* ---------- world builder ---------- */
function build(G) {
  const T = G.T, sc = G.scene, env = G.env || {}, { N, px, pz, nx, nz, halfW } = G;
  const { minX, maxX, minZ, maxZ } = G.bbox;
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  let R = 0; for (let i = 0; i < N; i++) R = Math.max(R, Math.hypot(px[i] - cx, pz[i] - cz));
  const night = G.night, ticks = [];
  const m4 = new T.Matrix4(), q = new T.Quaternion(), v3 = new T.Vector3(), s3 = new T.Vector3(1, 1, 1), up = new T.Vector3(0, 1, 0);
  const DIR = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0], NE: [.7, -.7], NW: [-.7, -.7], SE: [.7, .7], SW: [-.7, .7] };

  /* --- geometry helpers --- */
  const distTrack = (x, z, maxR = 400) => {
    const c = G.cell, gx = Math.floor(x / c), gz = Math.floor(z / c), r = Math.ceil(maxR / c);
    let best = maxR;
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const arr = G.grid.get(`${gx + a},${gz + b}`); if (!arr) continue;
      for (const j of arr) { const d = Math.hypot(px[j] - x, pz[j] - z); if (d < best) best = d; }
    }
    return best;
  };
  const inside = (x, z) => {
    let c = false;
    for (let i = 0, j = N - 1; i < N; j = i++) {
      if ((pz[i] > z) !== (pz[j] > z) && x < (px[j] - px[i]) * (z - pz[i]) / (pz[j] - pz[i]) + px[i]) c = !c;
    }
    return c;
  };
  const waterTests = [];
  const isWater = (x, z, pad = 0) => waterTests.some(f => f(x, z, pad));
  const freeSpot = (x, z, r) => distTrack(x, z, r + G.wallOff + 4) > r + G.wallOff + 2 && !isWater(x, z, r);
  const innerSpot = () => {   // the point inside the lap that's furthest from the track
    let best = null, bd = 0;
    for (let x = minX; x <= maxX; x += 14) for (let z = minZ; z <= maxZ; z += 14) {
      if (!inside(x, z) || isWater(x, z, 10)) continue;
      const d = distTrack(x, z, 400); if (d > bd) { bd = d; best = [x, z]; }
    }
    return best ? { x: best[0], z: best[1], r: bd } : { x: cx, z: cz, r: 40 };
  };
  const sideSpot = (side, extra = 120) => {
    const [dx, dz] = DIR[side] || [0, -1];
    for (let d = R * .6; d < R + 1200; d += 20) { const x = cx + dx * d, z = cz + dz * d; if (freeSpot(x, z, 60) && distTrack(x, z, extra + 60) >= extra) return { x, z }; }
    return { x: cx + dx * (R + extra), z: cz + dz * (R + extra) };
  };
  const tex = (w, h, draw, rx = 1, ry = 1) => G.tex(w, h, draw, rx, ry);

  /* --- shared environment map: sky reflections on car paint and water --- */
  let envTex = null;
  try {
    const pm = new T.PMREMGenerator(G.renderer), es = new T.Scene();
    es.add(G.sky.clone());
    envTex = pm.fromScene(es, .02).texture; pm.dispose();
    G.carGroup && G.carGroup.traverse(o => { if (o.isMesh && (o.material.isMeshPhysicalMaterial || o.material.metalness > .3)) { o.material.envMap = envTex; o.material.envMapIntensity = night ? .35 : .9; o.material.needsUpdate = true; } });
  } catch (e) { /* environment map is a nice-to-have */ }

  /* =================== SKY EXTRAS =================== */
  const preset = SKY[env.sky] || SKY.clear;
  if (preset.clouds) {
    const cloudTex = new T.CanvasTexture((() => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
      for (let i = 0; i < 26; i++) {
        const gx = rnd(50, 206), gy = rnd(50, 90), r = rnd(18, 42);
        const g = x.createRadialGradient(gx, gy, 0, gx, gy, r);
        g.addColorStop(0, preset.cloudCol); g.addColorStop(1, 'rgba(255,255,255,0)');
        x.globalAlpha = .55; x.fillStyle = g; x.beginPath(); x.arc(gx, gy, r, 0, 7); x.fill();
      }
      return c;
    })());
    cloudTex.colorSpace = T.SRGBColorSpace;
    const cm = new T.SpriteMaterial({ map: cloudTex, fog: false, depthWrite: false, transparent: true, opacity: env.sky === 'overcast' ? .85 : .95 });
    for (let i = 0; i < preset.clouds; i++) {
      const sp = new T.Sprite(cm), a = rnd(0, Math.PI * 2), d = rnd(900, 1900);
      sp.position.set(cx + Math.cos(a) * d, rnd(260, 620), cz + Math.sin(a) * d);
      const k = rnd(380, 820); sp.scale.set(k, k * .45, 1); sp.renderOrder = -1;
      sc.add(sp);
    }
  }
  if (!night) { // sun disc
    const sd = new T.Mesh(new T.CircleGeometry(60, 24), new T.MeshBasicMaterial({ color: env.sky === 'dusk' ? 0xffb066 : 0xfff6dc, fog: false }));
    const dir = new T.Vector3(.55, env.sky === 'dusk' ? .08 : .45, .35).normalize();
    sd.position.copy(dir).multiplyScalar(2300); sd.lookAt(0, 0, 0); G.sky.add(sd);
  } else { // moon
    const mn = new T.Mesh(new T.CircleGeometry(38, 24), new T.MeshBasicMaterial({ color: 0xe9eefc, fog: false }));
    mn.position.set(-1200, 900, -1500); mn.lookAt(0, 0, 0); G.sky.add(mn);
  }

  /* =================== WATER =================== */
  const waterNormal = (() => {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
    const h = new Float32Array(S * S);
    for (let k = 0; k < 90; k++) { const bx = Math.random() * S, by = Math.random() * S, br = rnd(6, 26), a = rnd(-1, 1);
      for (let yy = -br; yy <= br; yy++) for (let xx = -br; xx <= br; xx++) { const d = Math.hypot(xx, yy) / br; if (d > 1) continue;
        const ix = ((Math.floor(bx + xx) % S) + S) % S, iy = ((Math.floor(by + yy) % S) + S) % S; h[iy * S + ix] += a * (1 - d * d); } }
    const img = x.createImageData(S, S);
    for (let yy = 0; yy < S; yy++) for (let xx = 0; xx < S; xx++) {
      const hx = h[yy * S + (xx + 1) % S] - h[yy * S + (xx - 1 + S) % S], hy = h[((yy + 1) % S) * S + xx] - h[((yy - 1 + S) % S) * S + xx];
      const o = (yy * S + xx) * 4; img.data[o] = 128 - hx * 60; img.data[o + 1] = 128 - hy * 60; img.data[o + 2] = 255; img.data[o + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1, 1); return t;   // uvs are already world/70 m
  })();
  const waterMat = new T.MeshStandardMaterial({
    color: env.sky === 'night' ? 0x14304f : env.sky === 'dusk' ? 0x2a5a80 : env.sky === 'overcast' ? 0x3d5867 : 0x1d5f86,
    roughness: .1, metalness: .15, normalMap: waterNormal, normalScale: new T.Vector2(.45, .45),
    envMap: envTex, envMapIntensity: night ? 1.4 : 1.1,
    emissive: night ? 0x0a1a33 : 0x000000, emissiveIntensity: night ? .8 : 0,
  });
  ticks.push(dt => { waterNormal.offset.x += dt * .006; waterNormal.offset.y += dt * .004; });
  const sandMat = new T.MeshStandardMaterial({ color: 0xd9c49a, roughness: 1 });
  const quayMat = new T.MeshStandardMaterial({ color: 0xbfb8aa, roughness: .9 });

  /** water beyond one side: shoreline follows the track's outer edge, then open water to the horizon */
  function sideWater(w) {
    const [dx, dz] = DIR[w.side]; const horiz = dx !== 0;           // E/W: shoreline varies along z
    const sgn = horiz ? dx : dz;
    const lo = (horiz ? minZ : minX) - 2600, hi = (horiz ? maxZ : maxX) + 2600, step = 12;
    const cols = [];
    for (let u = lo; u <= hi; u += step) {
      let ext = -Infinity;
      for (let i = 0; i < N; i++) {
        const tu = horiz ? pz[i] : px[i]; if (Math.abs(tu - u) > 60) continue;
        ext = Math.max(ext, (horiz ? px[i] : pz[i]) * sgn);
      }
      cols.push(ext);
    }
    // columns with no track take the overall extreme; then smooth
    let glob = -Infinity; for (let i = 0; i < N; i++) glob = Math.max(glob, (horiz ? px[i] : pz[i]) * sgn);
    let shore = cols.map(e => (e === -Infinity ? glob : e) + w.margin);
    for (let pass = 0; pass < 4; pass++) shore = shore.map((s, i) => Math.max(s, ((shore[i - 1] ?? s) + s + (shore[i + 1] ?? s)) / 3));
    shore = shore.map(s => Math.max(s, glob + w.margin - 140));
    const near = (u, inner) => { const k = clamp(Math.round((u - lo) / step), 0, shore.length - 1); return shore[k]; };
    const far = (w.width ? null : 4200);
    const P = (u, o) => horiz ? [o * sgn, u] : [u, o * sgn];
    const strip = (o0f, o1f, y, mat) => {
      const pos = [];
      for (let k = 0; k < shore.length - 1; k++) {
        const u0 = lo + k * step, u1 = u0 + step;
        const a0 = o0f(k), a1 = o0f(k + 1), b0 = o1f(k), b1 = o1f(k + 1);
        const A = P(u0, a0), B = P(u1, a1), C = P(u0, b0), D = P(u1, b1);
        pos.push(A[0], y, A[1], C[0], y, C[1], B[0], y, B[1], B[0], y, B[1], C[0], y, C[1], D[0], y, D[1]);
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      const uv = []; for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / 70, pos[i + 2] / 70);
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
      const nrm = g.attributes.normal; for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
      const m = new T.Mesh(g, mat); m.material.side = T.DoubleSide; m.receiveShadow = true; sc.add(m); return m;
    };
    const wEnd = k => w.width ? shore[k] + w.width : far;
    strip(k => shore[k], wEnd, .03, waterMat);
    if (w.quay) {   // harbour wall: raised concrete edge
      strip(k => shore[k] - 6, k => shore[k] + .4, .25, quayMat);
    } else {
      strip(k => shore[k] - 22, k => shore[k] + 2, -.02, sandMat);
      if (w.width) strip(k => shore[k] + w.width - 2, k => shore[k] + w.width + 18, -.02, sandMat);
    }
    waterTests.push((x, z, pad) => {
      const u = horiz ? z : x, o = (horiz ? x : z) * sgn, s = near(u);
      return o > s - pad - (w.quay ? 4 : 18) && (!w.width || o < s + w.width + pad + 18);
    });
    // boats moored off the quay
    if (w.boats) {
      const hullG = new T.CylinderGeometry(1, 1, 1, 10, 1, false, 0, Math.PI); hullG.rotateZ(Math.PI / 2); hullG.rotateX(Math.PI); // keel down, length along x
      const hulls = new T.InstancedMesh(hullG, new T.MeshStandardMaterial({ color: 0xf7f7f5, roughness: .35 }), w.boats);
      const cabins = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ color: 0xe8ecef, roughness: .3, metalness: .2 }), w.boats);
      const glass = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ color: 0x101820, roughness: .1, metalness: .8 }), w.boats);
      const rot = horiz ? Math.PI / 2 : 0;     // moored parallel to the quay
      for (let b = 0; b < w.boats; b++) {
        const u = lerp(horiz ? minZ : minX, horiz ? maxZ : maxX, Math.random()), s = near(u);
        const o = s + rnd(14, 26) + (b % 3) * rnd(14, 22), L = rnd(18, 46), W = L * .22;
        const [x, z] = P(u, o);
        q.setFromAxisAngle(up, rot + (Math.random() < .5 ? 0 : Math.PI));
        m4.compose(v3.set(x, .4, z), q, s3.set(L, 1.8, W)); hulls.setMatrixAt(b, m4);
        m4.compose(v3.set(x, 1.9, z), q, s3.set(L * .55, 2.2, W * .7)); cabins.setMatrixAt(b, m4);
        m4.compose(v3.set(x, 2.1, z), q, s3.set(L * .5, .7, W * .72)); glass.setMatrixAt(b, m4);
      }
      hulls.castShadow = cabins.castShadow = true;
      sc.add(hulls, cabins, glass);
    }
  }
  /** lake inside the lap: overlapping discs make a natural, wobbly shoreline */
  function lake() {
    const discs = [];
    for (let x = minX; x <= maxX; x += 16) for (let z = minZ; z <= maxZ; z += 16) {
      if (!inside(x, z)) continue;
      const d = distTrack(x, z, 300), r = Math.min(70, d - G.wallOff - 22);
      if (r > 10) discs.push([x + rnd(-4, 4), z + rnd(-4, 4), r]);
    }
    if (!discs.length) return;
    const wg = [], sg = [];
    discs.forEach(([x, z, r]) => {
      const a = new T.CircleGeometry(r, 18); a.rotateX(-Math.PI / 2); a.translate(x, .03, z); wg.push(a);
      const b = new T.CircleGeometry(r + 7, 18); b.rotateX(-Math.PI / 2); b.translate(x, -.02, z); sg.push(b);
    });
    const merge = list => { // tiny merge (no addon needed)
      let n = 0; list.forEach(g => n += g.attributes.position.count);
      const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = []; let o = 0;
      list.forEach(g => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { pos.set([p.getX(i), p.getY(i), p.getZ(i)], (o + i) * 3); uv.set([p.getX(i) / 70, p.getZ(i) / 70], (o + i) * 2); }
        const ix = g.index.array; for (let i = 0; i < ix.length; i++) idx.push(ix[i] + o); o += p.count; g.dispose(); });
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
    };
    const wm = new T.Mesh(merge(wg), waterMat); wm.receiveShadow = true; sc.add(wm);
    sc.add(new T.Mesh(merge(sg), sandMat));
    waterTests.push((x, z, pad) => discs.some(([a, b, r]) => Math.hypot(x - a, z - b) < r + 8 + pad));
  }
  (env.water || []).forEach(w => (w.type === 'lake' ? lake() : sideWater(w)));

  /* =================== TERRAIN =================== */
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vnoise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    return lerp(lerp(hash(ix, iy), hash(ix + 1, iy), ux), lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), ux), uy);
  };
  const fbm = (x, y) => vnoise(x, y) * .55 + vnoise(x * 2.1, y * 2.1) * .28 + vnoise(x * 4.3, y * 4.3) * .17;
  function terrain(t) {
    const type = t.type, H = t.h;
    const alps = type === 'alps', dunes = type === 'dunes', slope = type === 'hillside';
    const R0 = slope ? R * .55 : R + (dunes ? 70 : alps ? 160 : 140), R1 = R + (alps ? 2400 : dunes ? 900 : 1900);
    const AS = 160, RS = 30, pos = [], col = [], idx = [];
    const cA = new T.Color(dunes ? 0xd8c08c : env.ground === 'dry' ? 0x9b9a5a : 0x4c7a34), cB = new T.Color(dunes ? 0xe6d3a6 : env.ground === 'dry' ? 0x8c7a55 : 0x2f5a26);
    const rock = new T.Color(alps || slope ? 0x8a8478 : 0x6f6a5c), snow = new T.Color(0xf4f6f8), tmp = new T.Color();
    const [sdx, sdz] = t.side ? DIR[t.side] : [0, 0];
    for (let r = 0; r <= RS; r++) for (let a = 0; a <= AS; a++) {
      const ang = a / AS * Math.PI * 2, rr = lerp(R0, R1, Math.pow(r / RS, 1.6)), ca = Math.cos(ang), sa = Math.sin(ang);
      let x = cx + ca * rr, z = cz + sa * rr;
      const rise = clamp((rr - R0) / (slope ? 380 : alps ? 700 : 500), 0, 1);
      let h = H * (fbm(ca * 3 + 11, sa * 3 + rr / 900) * .9 + .1) * (rise * rise * (3 - 2 * rise));
      if (alps) h *= .55 + .9 * Math.pow(fbm(ca * 7 + 3, sa * 7 + rr / 400), 2);   // sharper peaks
      if (dunes) h = H * (.5 + .5 * Math.sin(rr / 38 + fbm(ca * 6, sa * 6) * 6)) * fbm(ca * 5, sa * 5 + rr / 300) * rise;
      if (t.side) { const facing = ca * sdx + sa * sdz; h *= clamp((facing - (slope ? .15 : -.2)) / .5, 0, 1); }
      if (isWater(x, z, 30)) h = Math.min(h, 0);
      if (h > .5 && distTrack(x, z, 140) < G.wallOff + 60) h *= .1;
      pos.push(x, h - .3, z);
      const hn = h / Math.max(1, H);
      tmp.copy(cA).lerp(cB, fbm(x / 90, z / 90));
      if (!dunes) { const rk = alps ? .3 : .45; if (hn > rk) tmp.lerp(rock, clamp((hn - rk) / .2, 0, 1)); if (alps && hn > .62) tmp.lerp(snow, clamp((hn - .62) / .08, 0, 1)); }
      col.push(tmp.r, tmp.g, tmp.b);
    }
    for (let r = 0; r < RS; r++) for (let a = 0; a < AS; a++) {
      const i0 = r * (AS + 1) + a, i1 = i0 + 1, i2 = i0 + AS + 1, i3 = i2 + 1;
      idx.push(i0, i1, i2, i1, i3, i2);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: !dunes }));
    m.receiveShadow = true; sc.add(m);
    if (alps || H > 200) { sc.fog.far = Math.max(sc.fog.far, alps ? 3400 : 2600); }
    return { slopeHouses: slope ? { R0, H, sdx, sdz, geo: g } : null };
  }
  const terr = env.terrain ? terrain(env.terrain) : null;
  if (env.fog) { sc.fog.near = env.fog[0]; sc.fog.far = env.fog[1]; }

  /* =================== BUILDINGS =================== */
  const STYLES = {
    glass:  { tints: [0x7f93a8, 0x5f7690, 0x9db3c4, 0x445a70, 0xb7c3cc], win: night ? ['#ffd98a', '#9fdcff'] : ['#bcd3e6', '#8fb0cc'], frame: night ? '#0a0d16' : '#56657a', rows: 26, cols: 8, lit: .5 },
    modern: { tints: [0xd6d2c8, 0xbfc5cb, 0xe8e4dc, 0x9aa3ab], win: night ? ['#ffd98a', '#fff2c8'] : ['#6f8597', '#8ea2b2'], frame: night ? '#121218' : '#d0ccc4', rows: 10, cols: 8, lit: .55 },
    old:    { tints: [0xf0dcb4, 0xe9c79c, 0xf2e6d0, 0xe8b98f, 0xf4d6a2, 0xdccdb6, 0xf6efe2], win: night ? ['#ffcf7a', '#ffe3a8'] : ['#4d5a63', '#5d4a3a'], frame: '#f1e4cc', rows: 8, cols: 6, lit: .6, roof: 0xb4553a },
    mixed:  { tints: [0xd9d2c3, 0xa9b4bf, 0xe2c9a8, 0x8d98a6, 0xc4b59a], win: night ? ['#ffd98a'] : ['#7d8c99', '#62717f'], frame: night ? '#101015' : '#c8c0b2', rows: 14, cols: 7, lit: .5 },
    strip:  { tints: [0xf4e8d8, 0xd4af6a, 0x9fb8d0, 0xe8d0f0, 0xc8e0d8], win: ['#ffd98a', '#ff7ad9', '#7ae8ff', '#fff2a8'], frame: '#0b0b12', rows: 34, cols: 10, lit: .75, neon: true },
  };
  const facade = st => tex(128, 256, (c, w, h) => {
    c.fillStyle = st.frame; c.fillRect(0, 0, w, h);
    const cw = w / st.cols, rh = h / st.rows;
    for (let r = 0; r < st.rows; r++) for (let k = 0; k < st.cols; k++) {
      const on = Math.random() < st.lit;
      c.fillStyle = night ? (on ? st.win[(Math.random() * st.win.length) | 0] : '#0c0f18') : st.win[(Math.random() * st.win.length) | 0];
      c.fillRect(k * cw + cw * .18, r * rh + rh * .22, cw * .64, rh * .56);
      if (st === STYLES.old && !night) { c.fillStyle = '#6b8a5e'; c.fillRect(k * cw + cw * .08, r * rh + rh * .22, cw * .1, rh * .56); c.fillRect(k * cw + cw * .82, r * rh + rh * .22, cw * .1, rh * .56); }
    }
    if (st.neon) { ['#ff2fd0', '#2fe8ff', '#ffd12f'].forEach((nc, k) => { c.fillStyle = nc; c.fillRect(0, h * (.1 + k * .32), w, 5); }); }
  });
  /** instanced box buildings: list of [x, z, w, d, h, rotY, baseY] */
  function blocks(list, styleName, shadows = true) {
    if (!list.length) return;
    const st = STYLES[styleName] || STYLES.modern, ft = facade(st);
    const mat = new T.MeshStandardMaterial({ map: ft, roughness: styleName === 'glass' ? .25 : .75, metalness: styleName === 'glass' ? .4 : 0,
      emissive: night ? 0xffffff : 0x000000, emissiveMap: night ? ft : null, emissiveIntensity: night ? (st.neon ? 1.4 : .85) : 0, envMap: styleName === 'glass' ? envTex : null });
    const bg = new T.BoxGeometry(1, 1, 1); bg.translate(0, .5, 0);
    const im = new T.InstancedMesh(bg, mat, list.length), col = new T.Color();
    const roofM = st.roof ? new T.InstancedMesh((() => { const g = new T.ConeGeometry(.75, 1, 4, 1); g.rotateY(Math.PI / 4); g.translate(0, .5, 0); return g; })(), new T.MeshStandardMaterial({ color: st.roof, roughness: .9 }), list.length) : null;
    list.forEach(([x, z, w, d, h, ry, by = 0], k) => {
      q.setFromAxisAngle(up, ry);
      m4.compose(v3.set(x, by, z), q, s3.set(w, h, d)); im.setMatrixAt(k, m4);
      im.setColorAt(k, col.setHex(st.tints[(Math.random() * st.tints.length) | 0]));
      if (roofM) { m4.compose(v3.set(x, by + h, z), q, s3.set(w * 1.02, Math.min(w, d) * .35, d * 1.02)); roofM.setMatrixAt(k, m4); }
    });
    im.castShadow = shadows; im.receiveShadow = true; sc.add(im);
    if (roofM) { roofM.castShadow = shadows; sc.add(roofM); }
  }
  /** street circuits: blocks right behind the barriers */
  if (env.line) {
    const L = env.line, list = [];
    for (let i = 0; i < N; i += 2) {
      for (const sg of [1, -1]) {
        if (L.sides !== 'both') { const [dx, dz] = DIR[L.sides]; if ((nx[i] * sg) * dx + (nz[i] * sg) * dz < .2) continue; }
        if (Math.random() < L.gap) continue;
        const w = rnd(14, 26), d = rnd(14, 26), h = rnd(L.h[0], L.h[1]);
        const off = sg * (G.wallOffA[i] + 5 + d / 2);
        const x = px[i] + nx[i] * off, z = pz[i] + nz[i] * off;
        if (distTrack(x, z, 60) < G.wallOffA[i] + Math.max(w, d) * .62 || isWater(x, z, 8)) continue;
        if (G.py[i] > .25 || list.some(b => Math.hypot(b[0] - x, b[1] - z) < (b[2] + w) * .45)) continue;
        list.push([x, z, w, d, h, Math.atan2(G.tx[i], G.tz[i])]);
      }
    }
    blocks(list, L.style);
  }
  /** dense towns: fill empty land inside and around the lap with blocks */
  if (env.fill) {
    const F = env.fill, list = [];
    for (let k = 0; k < F.n * 6 && list.length < F.n; k++) {
      const x = rnd(minX - F.spread, maxX + F.spread), z = rnd(minZ - F.spread, maxZ + F.spread);
      const w = rnd(16, 30), d = rnd(16, 30);
      if (distTrack(x, z, 80) < G.wallOff + Math.max(w, d) * .75 + 4 || isWater(x, z, 10)) continue;
      if (list.some(b => Math.hypot(b[0] - x, b[1] - z) < (b[2] + w) * .5)) continue;
      list.push([x, z, w, d, rnd(F.h[0], F.h[1]), rnd(0, Math.PI)]);
    }
    blocks(list, F.style, false);
  }
  /** distant skyline */
  if (env.sky_line) {
    const S = env.sky_line, list = [], base = R + (S.dist || 300);
    for (let k = 0; k < S.n * 3 && list.length < S.n; k++) {
      let a = rnd(0, Math.PI * 2);
      if (S.side) { const [dx, dz] = DIR[S.side]; a = Math.atan2(dz, dx) + rnd(-.9, .9); }
      const r = base + rnd(0, 420), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (isWater(x, z, 30) || distTrack(x, z, 200) < 120) continue;
      const w = rnd(24, 55); list.push([x, z, w, w * rnd(.7, 1.3), rnd(S.h[0], S.h[1]), rnd(0, Math.PI)]);
    }
    blocks(list, S.style, false);
  }
  /** Monaco hillside: terraces of houses climbing the slope */
  if (terr && terr.slopeHouses) {
    const hs = terr.slopeHouses, list = [], pa = hs.geo.attributes.position;
    for (let k = 0; k < pa.count; k += 2) {
      const x = pa.getX(k), y = pa.getY(k), z = pa.getZ(k);
      if (y < 3 || y > hs.H * .55 || Math.random() < .35 || Math.hypot(x - cx, z - cz) > R + 700) continue;
      if (distTrack(x, z, 80) < G.wallOff + 25) continue;
      const w = rnd(14, 24); list.push([x, z, w, w * rnd(.8, 1.2), rnd(10, 26), rnd(0, Math.PI), y - 3]);
    }
    blocks(list.slice(0, 700), 'old', false);
  }

  /* =================== CATCH FENCES (street circuits) =================== */
  if (env.fence) {
    const ft = tex(64, 64, (c, w, h) => {
      c.clearRect(0, 0, w, h); c.strokeStyle = 'rgba(200,205,210,.9)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(w, h); c.moveTo(w, 0); c.lineTo(0, h); c.stroke();
    });
    ft.repeat.set(1, 1);
    const fm = new T.MeshStandardMaterial({ map: ft, transparent: true, alphaTest: .3, side: T.DoubleSide, roughness: .6, metalness: .5, depthWrite: false });
    const posts = [];
    [1, -1].forEach((sg, si) => {
      const pos = [], uv = [];
      for (let i = 0; i < N; i++) {
        if (G.wallGap[si][i] || G.py[i] > .25 || (G.tunnel && G.tunnel[i])) continue;
        const j = (i + 1) % N, oi = sg * G.wallOffA[i], oj = sg * G.wallOffA[j];
        const A = [px[i] + nx[i] * oi, 1.15, pz[i] + nz[i] * oi], C = [px[j] + nx[j] * oj, 1.15, pz[j] + nz[j] * oj];
        const top = 4.6;
        pos.push(...A, ...C, A[0], top, A[2], A[0], top, A[2], ...C, C[0], top, C[2]);
        const u0 = i * G.ds / 2.4, u1 = (i + 1) * G.ds / 2.4, vt = (top - 1.15) / 2.4;
        uv.push(u0, 0, u1, 0, u0, vt, u0, vt, u1, 0, u1, vt);
        if (i % 3 === 0) posts.push(A);
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
      sc.add(new T.Mesh(g, fm));
    });
    const pm = new T.InstancedMesh(new T.CylinderGeometry(.06, .06, 3.6, 5), new T.MeshStandardMaterial({ color: 0x6a6e75, metalness: .6, roughness: .4 }), posts.length);
    posts.forEach((p, k) => { m4.compose(v3.set(p[0], 2.9, p[2]), q.identity(), s3.set(1, 1, 1)); pm.setMatrixAt(k, m4); });
    sc.add(pm);
  }

  /* =================== TUNNEL (Monaco) =================== */
  if (G.tunnel) {
    const inT = i => G.tunnel[i], H = 6.6, w = halfW + 2.5;
    const conc = new T.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: T.DoubleSide });
    [1, -1].forEach(sg => { const m = new T.Mesh(G.wallRibbon(sg * w, H, inT, () => new T.Color(0xcfcac0)), conc); m.castShadow = true; m.receiveShadow = true; sc.add(m); });
    const roof = new T.Mesh(G.flatRibbon(-w - .5, w + .5, H, inT, null), new T.MeshStandardMaterial({ color: 0x8d8a84, roughness: .95, side: T.DoubleSide }));
    roof.castShadow = true; roof.receiveShadow = true; sc.add(roof);
    const lamps = [];
    for (let i = 0; i < N; i += 3) if (inT(i)) for (const o of [-4.5, 4.5]) lamps.push([px[i] + nx[i] * o, pz[i] + nz[i] * o, Math.atan2(G.tx[i], G.tz[i])]);
    const lm = new T.InstancedMesh(new T.BoxGeometry(.5, .12, 2.2), new T.MeshStandardMaterial({ color: 0xfff1cc, emissive: 0xffe6b0, emissiveIntensity: 3 }), lamps.length);
    lamps.forEach(([x, z, r], k) => { q.setFromAxisAngle(up, r); m4.compose(v3.set(x, H - .1, z), q, s3.set(1, 1, 1)); lm.setMatrixAt(k, m4); });
    sc.add(lm);
    // the hotel built on top of the tunnel
    const [s0, len] = G.tunnelRange, mid = (s0 + Math.floor(len / 2)) % N, list = [];
    for (let d = -len / 2 + 10; d < len / 2 - 10; d += 22) {
      const i = (mid + Math.round(d) + N) % N;
      list.push([px[i] + nx[i] * 6, pz[i] + nz[i] * 6, 24, 34, rnd(14, 22), Math.atan2(G.tx[i], G.tz[i]), H + .5]);
    }
    blocks(list, 'modern');
  }

  /* =================== TREES =================== */
  if (env.trees) {
    const [kind, count] = env.trees;
    const shapes = {
      pine:       { leaf: () => new T.ConeGeometry(3.2, 10, 7), col: 0x1f4219, trunkH: 4, leafY: 8, k: [.7, 1.6] },
      broad:      { leaf: () => new T.IcosahedronGeometry(4, 0), col: 0x335e24, trunkH: 4, leafY: 6.5, k: [.7, 1.4] },
      eucalyptus: { leaf: () => new T.IcosahedronGeometry(4.2, 0), col: 0x5d7a45, trunkH: 6, leafY: 8.5, k: [.8, 1.5] },
      umbrella:   { leaf: () => { const g = new T.SphereGeometry(4.5, 8, 5); g.scale(1, .45, 1); return g; }, col: 0x3f5f2a, trunkH: 6, leafY: 7.5, k: [.7, 1.3] },
      palm:       { leaf: null, col: 0x4f7a2a, trunkH: 9, leafY: 9, k: [.8, 1.3] },
    };
    const sh = shapes[kind] || shapes.broad;
    const trunkG = new T.CylinderGeometry(kind === 'palm' ? .22 : .25, kind === 'palm' ? .32 : .42, sh.trunkH, 6); trunkG.translate(0, sh.trunkH / 2, 0);
    let leafG;
    if (kind === 'palm') { // star of drooping fronds
      const fr = []; for (let f = 0; f < 7; f++) { const g = new T.BoxGeometry(5, .08, 1); g.translate(2.5, 0, 0); g.rotateZ(-.35); g.rotateY(f / 7 * Math.PI * 2); fr.push(g); }
      let n = 0; fr.forEach(g => n += g.attributes.position.count);
      const pos = new Float32Array(n * 3), idx = []; let o = 0;
      fr.forEach(g => { pos.set(g.attributes.position.array, o * 3); g.index.array.forEach(ix => idx.push(ix + o)); o += g.attributes.position.count; });
      leafG = new T.BufferGeometry(); leafG.setAttribute('position', new T.BufferAttribute(pos, 3)); leafG.setIndex(idx); leafG.computeVertexNormals();
    } else leafG = sh.leaf();
    const trunks = new T.InstancedMesh(trunkG, new T.MeshStandardMaterial({ color: kind === 'palm' ? 0x8a6d4a : 0x5a3d22, roughness: 1 }), count);
    const leaves = new T.InstancedMesh(leafG, new T.MeshStandardMaterial({ color: sh.col, roughness: 1, flatShading: true, side: T.DoubleSide }), count);
    const col = new T.Color(); let n = 0;
    const spread = env.line ? 260 : 420;
    for (let tries = 0; tries < count * 18 && n < count; tries++) {
      const x = rnd(minX - spread, maxX + spread), z = rnd(minZ - spread, maxZ + spread);
      if (distTrack(x, z, G.wallOff + 40) < G.wallOff + (env.line ? 9 : 26) || isWater(x, z, 6)) continue;
      if (env.line && distTrack(x, z, 60) > G.wallOff + 14 && Math.random() < .85) continue; // street circuits: trees mostly along boulevards
      const k = rnd(sh.k[0], sh.k[1]);
      q.setFromAxisAngle(up, rnd(0, 6.28));
      m4.compose(v3.set(x, 0, z), q, s3.set(k, k, k)); trunks.setMatrixAt(n, m4);
      m4.compose(v3.set(x, sh.leafY * k, z), q, s3.set(k, k, k)); leaves.setMatrixAt(n, m4);
      leaves.setColorAt(n, col.setHex(sh.col).offsetHSL(rnd(-.02, .02), 0, rnd(-.06, .06)));
      n++;
    }
    trunks.count = leaves.count = n; leaves.castShadow = true;
    sc.add(trunks, leaves);
  }

  /* =================== LANDMARKS =================== */
  const std = (c, extra = {}) => new T.MeshStandardMaterial({ color: c, roughness: .6, ...extra });
  const glow = (c, i = 2) => new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i });
  const spotFor = where => where === 'inner' ? innerSpot() : where === 'pit' ? { x: px[30] - nx[30] * (G.wallOff + 70), z: pz[30] - nz[30] * (G.wallOff + 70) } : sideSpot(where);
  const LM = {
    ferrisWheel(p) {
      const g = new T.Group(), Rw = 32, wheel = new T.Group();
      const steel = std(0xf2f2f2, { metalness: .5, roughness: .4 });
      wheel.add(new T.Mesh(new T.TorusGeometry(Rw, .7, 6, 48), steel));
      wheel.add(new T.Mesh(new T.TorusGeometry(Rw - 3, .35, 6, 48), steel));
      for (let k = 0; k < 16; k++) { const sp = new T.Mesh(new T.BoxGeometry(.3, Rw * 2, .3), steel); sp.rotation.z = k / 16 * Math.PI; wheel.add(sp); }
      const cabs = []; const cabM = night ? glow(0xffc46b, 1.2) : std(0xe33a3a);
      for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, c = new T.Mesh(new T.BoxGeometry(2.6, 3, 2.6), cabM); c.position.set(Math.cos(a) * Rw, Math.sin(a) * Rw, 0); wheel.add(c); cabs.push(c); }
      wheel.position.y = Rw + 6; g.add(wheel);
      [-1, 1].forEach(s => { const leg = new T.Mesh(new T.BoxGeometry(1.2, Rw + 8, 1.2), steel); leg.position.set(s * 9, (Rw + 8) / 2, 0); leg.rotation.z = s * .26; g.add(leg); });
      g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(cx - p.x, cz - p.z); sc.add(g);   // face the circuit
      ticks.push(dt => { wheel.rotation.z += dt * .05; cabs.forEach(c => c.rotation.z = -wheel.rotation.z); });
    },
    giantSphere(p) {
      const S = 512, c = document.createElement('canvas'); c.width = S; c.height = S / 2; const x = c.getContext('2d');
      const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
      const mat = new T.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.6, roughness: .5 });
      const sph = new T.Mesh(new T.SphereGeometry(55, 48, 32), mat); sph.position.set(p.x, 50, p.z); sc.add(sph);
      let time = 0, acc = 0;
      const paint = () => {
        const hue = (time * 25) % 360;
        const g = x.createLinearGradient(0, 0, S, S / 2);
        g.addColorStop(0, `hsl(${hue},90%,55%)`); g.addColorStop(.5, `hsl(${(hue + 120) % 360},90%,50%)`); g.addColorStop(1, `hsl(${(hue + 240) % 360},90%,55%)`);
        x.fillStyle = g; x.fillRect(0, 0, S, S / 2);
        x.fillStyle = 'rgba(255,255,255,.85)';
        for (let k = 0; k < 7; k++) { const yy = (k * 40 + time * 30) % (S / 2); x.fillRect(0, yy, S, 4); }
        t.needsUpdate = true;
      };
      paint();
      ticks.push(dt => { time += dt; acc += dt; if (acc > .1) { acc = 0; paint(); } });
    },
    bayTowers(p) {   // three slim towers joined by a long sky deck with a "boat" on top
      const g = new T.Group(), st = STYLES.glass, ft = facade(st);
      const tm = new T.MeshStandardMaterial({ map: ft, emissive: night ? 0xffffff : 0, emissiveMap: night ? ft : null, emissiveIntensity: .9, roughness: .3, metalness: .4 });
      [-38, 0, 38].forEach(o => { const t = new T.Mesh(new T.BoxGeometry(18, 190, 26), tm); t.position.set(o, 95, 0); t.castShadow = true; g.add(t); });
      const deck = new T.Mesh(new T.BoxGeometry(130, 6, 34), std(0xdfe3e6, { metalness: .4 })); deck.position.set(14, 194, 0); g.add(deck);
      if (night) { const rim = new T.Mesh(new T.BoxGeometry(131, .8, 35), glow(0xb0e6ff, 2.5)); rim.position.set(14, 191, 0); g.add(rim); }
      g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(cx - p.x, cz - p.z); sc.add(g);
    },
    flameTowers(p) {
      const prof = []; for (let k = 0; k <= 20; k++) { const t = k / 20; prof.push(new T.Vector2(16 * Math.sin(Math.PI * Math.pow(t, .6)) * (1 - t * .8) + .5, t * 170)); }
      const lg = new T.LatheGeometry(prof, 24);
      const fm = night ? new T.MeshStandardMaterial({ color: 0x331100, emissive: 0xff5a1a, emissiveIntensity: 1.8 }) : new T.MeshStandardMaterial({ color: 0x5c7590, metalness: .7, roughness: .15, envMap: envTex });
      [[0, 0, 1], [-46, 30, .82], [46, 30, .9]].forEach(([ox, oz, k]) => { const t = new T.Mesh(lg, fm); t.scale.set(k, k, k); t.position.set(p.x + ox, 0, p.z + oz); t.castShadow = true; sc.add(t); });
    },
    biosphere(p) {
      const s = new T.Mesh(new T.IcosahedronGeometry(38, 3), new T.MeshStandardMaterial({ color: 0xd8dde2, wireframe: true, metalness: .6, roughness: .4 }));
      s.position.set(p.x, 28, p.z); sc.add(s);
      const core = new T.Mesh(new T.SphereGeometry(30, 20, 14), new T.MeshStandardMaterial({ color: 0x8fb4c8, transparent: true, opacity: .35, roughness: .1 })); core.position.copy(s.position); sc.add(core);
    },
    obsTower(p) {
      const g = new T.Group(), red = std(0xc8102e), steel = std(0xdedede, { metalness: .5 });
      const col = new T.Mesh(new T.CylinderGeometry(2.2, 3, 76, 10), steel); col.position.y = 38; g.add(col);
      const deck = new T.Mesh(new T.CylinderGeometry(9, 7, 6, 16), std(0x223040, { metalness: .6, roughness: .2 })); deck.position.y = 70; g.add(deck);
      for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, ln = new T.Mesh(new T.BoxGeometry(.35, 64, .35), red); ln.position.set(Math.cos(a) * 9, 38, Math.sin(a) * 9); ln.rotation.set(Math.sin(a) * .14, 0, -Math.cos(a) * .14); g.add(ln); }
      g.position.set(p.x, 0, p.z); g.traverse(o => o.castShadow = true); sc.add(g);
    },
    pearlTower(p) {
      const g = new T.Group(), pink = std(0xd84b8a, { metalness: .5, roughness: .25, envMap: envTex }), steel = std(0xd9d9d9, { metalness: .5 });
      [0, 1, 2].forEach(k => { const a = k / 3 * Math.PI * 2, l = new T.Mesh(new T.CylinderGeometry(2.4, 2.4, 110, 8), steel); l.position.set(Math.cos(a) * 9, 55, Math.sin(a) * 9); g.add(l); });
      const core = new T.Mesh(new T.CylinderGeometry(3, 3.6, 300, 10), steel); core.position.y = 150; g.add(core);
      [[24, 100], [15, 250]].forEach(([r, y]) => { const b = new T.Mesh(new T.SphereGeometry(r, 24, 16), pink); b.position.y = y; g.add(b); });
      g.position.set(p.x, 0, p.z); sc.add(g);
    },
    fourTowers(p) {
      const st = STYLES.glass, ft = facade(st), tm = new T.MeshStandardMaterial({ map: ft, roughness: .25, metalness: .4, envMap: envTex });
      [[0, 0, 250], [70, 20, 236], [140, 0, 248], [210, 25, 224]].forEach(([ox, oz, h]) => { const t = new T.Mesh(new T.BoxGeometry(34, h, 34), tm); t.position.set(p.x + ox - 105, h / 2, p.z + oz); t.castShadow = true; sc.add(t); });
    },
    desertTower(p) {
      const g = new T.Group(), sand = std(0xd8c7a3), glass = std(0x1d2a33, { metalness: .7, roughness: .15 });
      const col = new T.Mesh(new T.CylinderGeometry(4, 6, 60, 12), sand); col.position.y = 30; g.add(col);
      const top = new T.Mesh(new T.CylinderGeometry(16, 10, 10, 16), glass); top.position.y = 64; g.add(top);
      const cap = new T.Mesh(new T.CylinderGeometry(17, 17, 2, 16), night ? glow(0xffd28a, 1.2) : sand); cap.position.y = 70; g.add(cap);
      g.position.set(p.x, 0, p.z); g.traverse(o => o.castShadow = true); sc.add(g);
    },
    stadium(p) {
      const g = new T.Group(), Rs = Math.min(110, Math.max(70, (p.r || 90) - 20));
      const seats = tex(256, 64, (c, w, h) => { c.fillStyle = '#25262c'; c.fillRect(0, 0, w, h); const cols = ['#e10600', '#ffffff', '#ffd400', '#2b6cff', '#111']; for (let i = 0; i < 1800; i++) { c.fillStyle = cols[(Math.random() * cols.length) | 0]; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); } }, 8, 1);
      const bowl = new T.Mesh(new T.CylinderGeometry(Rs + 26, Rs, 26, 48, 1, true), new T.MeshStandardMaterial({ map: seats, side: T.DoubleSide, roughness: 1 }));
      bowl.position.y = 13; g.add(bowl);
      const outer = new T.Mesh(new T.CylinderGeometry(Rs + 28, Rs + 28, 30, 48, 1, true), std(0xdedfe2)); outer.position.y = 15; g.add(outer);
      const roof = new T.Mesh(new T.RingGeometry(Rs + 4, Rs + 30, 48), std(0xf2f2f2, { side: T.DoubleSide })); roof.rotation.x = -Math.PI / 2; roof.position.y = 31; g.add(roof);
      const pitch = new T.Mesh(new T.CircleGeometry(Rs, 32), std(0x3f7d34)); pitch.rotation.x = -Math.PI / 2; pitch.position.y = .05; g.add(pitch);
      g.position.set(p.x, 0, p.z); g.traverse(o => { o.castShadow = true; o.receiveShadow = true; }); sc.add(g);
    },
    palace(p) {
      const g = new T.Group(), stone = std(0xf1e7d2), roof = std(0x6f7f73, { metalness: .3 });
      const main = new T.Mesh(new T.BoxGeometry(70, 18, 36), stone); main.position.y = 9; g.add(main);
      [-30, 30].forEach(o => { const t = new T.Mesh(new T.BoxGeometry(12, 28, 12), stone); t.position.set(o, 14, 0); g.add(t); const c = new T.Mesh(new T.ConeGeometry(8, 10, 4), roof); c.position.set(o, 33, 0); c.rotation.y = Math.PI / 4; g.add(c); });
      const dome = new T.Mesh(new T.SphereGeometry(9, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), roof); dome.position.y = 18; g.add(dome);
      g.position.set(p.x, 0, p.z); g.rotation.y = rnd(0, 3); g.traverse(o => { o.castShadow = true; o.receiveShadow = true; }); sc.add(g);
    },
    redRoof(p) {   // a theme park under a vast swooping red roof
      const shape = new T.Shape(); shape.moveTo(-120, -60); shape.lineTo(120, -60); shape.lineTo(0, 110); shape.lineTo(-120, -60);
      const geo = new T.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false }); geo.rotateX(-Math.PI / 2);
      const roof = new T.Mesh(geo, std(0xc4161c, { roughness: .4, metalness: .3 })); roof.position.set(p.x, 26, p.z); roof.castShadow = true; sc.add(roof);
      const base = new T.Mesh(new T.CylinderGeometry(70, 80, 25, 24), std(0xe6e1d8)); base.position.set(p.x, 12.5, p.z - 10); sc.add(base);
    },
    hotelBridge() {   // a hotel built across the track, with a glowing gridshell canopy
      let best = -1, bk = Infinity;
      for (let i = Math.round(N * .55); i < N * .95; i += 3) { let c = 0; for (let d = -12; d <= 12; d++) c += Math.abs(G.k[(i + d) % N]); if (c < bk && !G.py[i]) { bk = c; best = i; } }
      if (best < 0) return;
      const i = best, h = Math.atan2(G.tx[i], G.tz[i]), g = new T.Group(), side = G.wallOff + 22;
      const bm = std(0xeef0f2, { metalness: .2 });
      [-1, 1].forEach(s => { const t = new T.Mesh(new T.BoxGeometry(32, 34, 46), bm); t.position.set(s * side, 17, 0); g.add(t); });
      const bridge = new T.Mesh(new T.BoxGeometry(side * 2, 7, 22), bm); bridge.position.y = 20; g.add(bridge);
      const grid = tex(128, 128, (c, w, h2) => { c.fillStyle = 'rgba(0,0,0,0)'; c.clearRect(0, 0, w, h2); c.strokeStyle = '#fff'; c.lineWidth = 6; for (let k = 0; k <= 4; k++) { c.beginPath(); c.moveTo(k * 32, 0); c.lineTo(k * 32 - 16, h2); c.moveTo(k * 32 - 16, 0); c.lineTo(k * 32, h2); c.stroke(); } });
      grid.repeat.set(10, 4);
      const canopyM = new T.MeshStandardMaterial({ map: grid, transparent: true, alphaTest: .3, side: T.DoubleSide, color: 0xffffff, emissive: night || env.sky === 'dusk' ? 0x7fd0ff : 0x000000, emissiveMap: grid, emissiveIntensity: 1.6 });
      const canopy = new T.Mesh(new T.CylinderGeometry(side + 12, side + 12, 70, 32, 1, true, -Math.PI / 2.4, Math.PI / 1.2), canopyM);
      canopy.rotation.z = Math.PI / 2; canopy.position.y = 6; canopy.scale.set(1, 1, .5); g.add(canopy);
      g.position.set(px[i], 0, pz[i]); g.rotation.y = h + Math.PI / 2;
      g.traverse(o => { if (o.isMesh && o !== canopy) { o.castShadow = true; o.receiveShadow = true; } });
      sc.add(g);
      ticks.push((dt, t) => { canopyM.emissive.setHSL((t * .03) % 1, .7, .55); });
    },
  };
  (env.landmarks || []).forEach(([name, where]) => { try { LM[name] && LM[name](where === 'track' ? null : spotFor(where)); } catch (e) { console.warn('landmark', name, e); } });

  let t = 0;
  return { tick: dt => { t += dt; ticks.forEach(f => f(dt, t)); } };
}

window.PW_WORLD = {
  env: id => ENV[id] || {},
  sky: id => SKY[(ENV[id] || {}).sky] || null,
  build,
};
})();
