/* Parked cars: hatchbacks, saloons and SUVs with round bodies, sloped glass, alloy wheels, lights, mirrors and number plates. Far from the track they are simpler. */
window.pwCars = (T, sc, list, hAt, df, pick) => {
  const PAINT = [0xf2f2f2, 0xe8e8ea, 0x1a1a1e, 0x202226, 0x8a8f96, 0xb8bcc2, 0x9a9ea5, 0x6a1418, 0x1d3a6b, 0x2c2f35, 0xc8c4ba, 0x37524a, 0x2f4f7f];
  // sections from nose to tail: [along, sill, widest half, shoulder height, half width there, top, half width of the top]; which pieces of the sides and of the top are glass; axles
  const KINDS = [
    { S: [[2.1, .34, .6, .6, .56, .64, .4], [2.02, .22, .77, .66, .72, .73, .5], [1.7, .2, .875, .76, .83, .86, .6], [1.02, .2, .895, .9, .86, .99, .66], [.22, .2, .895, .93, .865, 1.41, .56], [-.4, .2, .895, .95, .865, 1.465, .585], [-1.12, .2, .895, .98, .86, 1.44, .575], [-1.62, .2, .89, 1, .85, 1.36, .55], [-1.98, .24, .86, 1, .8, 1.05, .62], [-2.08, .34, .8, .8, .76, .84, .6], [-2.12, .42, .66, .62, .64, .66, .48]], side: [4, 5], slope: 6, rear: 7, axle: [1.3, -1.33], wheel: .32 },
    { S: [[2.32, .34, .62, .58, .58, .62, .4], [2.22, .22, .79, .64, .74, .71, .52], [1.85, .19, .89, .74, .84, .83, .6], [.98, .19, .91, .88, .87, .95, .66], [.16, .19, .91, .91, .87, 1.38, .56], [-.45, .19, .91, .93, .87, 1.43, .575], [-1.05, .19, .91, .95, .87, 1.39, .56], [-1.72, .19, .905, .97, .86, 1.06, .62], [-2.2, .24, .87, .95, .82, 1, .62], [-2.32, .34, .8, .76, .76, .82, .6], [-2.36, .42, .66, .6, .64, .64, .48]], side: [4, 5], slope: 6, rear: 6, axle: [1.45, -1.4], wheel: .33 },
    { S: [[2.16, .42, .64, .76, .6, .8, .42], [2.08, .28, .82, .84, .77, .91, .54], [1.74, .25, .905, .95, .85, 1.03, .62], [1.06, .25, .925, 1.05, .89, 1.12, .68], [.34, .25, .925, 1.07, .89, 1.57, .59], [-.4, .25, .925, 1.09, .89, 1.64, .61], [-1.22, .25, .925, 1.12, .885, 1.62, .6], [-1.86, .25, .92, 1.15, .87, 1.54, .58], [-2.1, .3, .89, 1.12, .83, 1.16, .66], [-2.21, .4, .82, .9, .79, .95, .62], [-2.25, .48, .68, .7, .66, .74, .5]], side: [4, 5], slope: 6, rear: 7, axle: [1.33, -1.34], wheel: .36 }];
  const GLASS = [.018, .022, .027], TYRE = [.016, .016, .017], RIM = [.36, .37, .39], LAMP = [.62, .66, .70], TAIL = [.30, .008, .01], PLATE = [.70, .70, .66], PLASTIC = [.022, .023, .025];
  /** level 2: next to the track, 1: a little further. Three geometries: paint (takes the car's colour), glass and lamps, tyres and plastic */
  const shape = (K, level) => {
    const out = [[], [], []], tri = (m, a, b, c, k) => out[m].push([a, b, c, k]), quad = (m, a, b, c, d, k) => { tri(m, a, b, c, k); tri(m, a, c, d, k); }, one = [1, 1, 1], S = level > 1 ? K.S : K.S.filter((_, i) => ![0, 2, 5, 10].includes(i)), at = i => K.S.indexOf(S[i]);
    const ring = ([z, sill, wm, belt, wb, top, wt]) => { const r = [[wm - .05, sill, z], [wm, sill + (belt - sill) * .52, z], [wb + .015, belt - .035, z], [wb - .03, belt + .01, z], [wt + .03, top - .05, z], [wt - .07, top, z], [0, top + .03, z]]; return level > 1 ? r : [r[0], r[1], r[3], r[4], r[6]]; };
    const R = S.map(ring), G = level > 1 ? 3 : 2, last = R[0].length - 2, mir = p => [-p[0], p[1], p[2]], lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    for (const s of [1, -1]) {
      const P = s > 0 ? p => p : mir, Q = (m, a, b, c, d, k) => s > 0 ? quad(m, a, b, c, d, k) : quad(m, P(d), P(c), P(b), P(a), k), D = (m, a, b, c, k) => s > 0 ? tri(m, a, b, c, k) : tri(m, P(c), P(b), P(a), k);
      for (let i = 0; i + 1 < R.length; i++) for (let q = 0; q <= last; q++) {
        const [a, b, c, d] = [R[i][q], R[i][q + 1], R[i + 1][q + 1], R[i + 1][q]], n = at(i);      // a: front low, b: front high, c: rear high, d: rear low
        if (q === G && K.side.includes(n)) Q(1, d, c, b, a, GLASS);
        else if (q === G && n === 3) { D(1, d, c, a, GLASS); D(0, a, c, b, one); }                   // the front window ends along the windscreen pillar
        else if (q === G && n === K.slope) { D(1, d, b, a, GLASS); D(0, d, c, b, one); }             // and the rear one along the pillar behind it
        else if (q === last && (n === 3 || n === K.rear)) Q(1, d, c, b, a, GLASS);
        else Q(q === 0 && level > 1 && K === KINDS[2] ? 2 : 0, d, c, b, a, q === 0 && level > 1 && K === KINDS[2] ? PLASTIC : one);
      }
      for (const e of [0, R.length - 1]) for (let q = 0; q < last; q++) { const c = [0, R[e][0][1], R[e][0][2]], [a, b] = [R[e][q], R[e][q + 1]]; e ? D(0, c, b, a, one) : D(0, c, a, b, one); if (q === last - 1) e ? D(0, c, R[e][last + 1], b, one) : D(0, c, b, R[e][last + 1], one); }
      for (const z of K.axle) {
        const x = K.S[4][2], disc = (m, x, r, n, col, from = 0, to = n) => { for (let k = from; k < to; k++) { const a = k / n * 6.2832, b = (k + 1) / n * 6.2832; D(m, [x, K.wheel, z], [x, K.wheel + r * Math.sin(b), z + r * Math.cos(b)], [x, K.wheel + r * Math.sin(a), z + r * Math.cos(a)], col(k)); } };
        if (level > 1) { disc(2, x + .004, K.wheel + .045, 10, () => [.006, .006, .007], 0, 5); disc(2, x + .012, K.wheel, 10, () => TYRE); disc(1, x + .022, K.wheel * .68, 10, k => k % 2 ? [.03, .03, .032] : RIM); }
        else { disc(2, x + .01, K.wheel, 7, () => TYRE); disc(1, x + .03, K.wheel * .62, 4, () => mulc(RIM, .7)); }
      }
      if (level > 1) {
        const out2 = (p, d) => [p[0] + d, p[1], p[2]], F = [[0, 1, .012, LAMP], [1, 2, .012, LAMP], [8, 9, .012, TAIL], [9, 10, .012, TAIL]];
        for (const [i, j, d, k] of F) { const [r, g] = [K.S[i], K.S[j]].map(ring), t = i === 1 ? .62 : 1, f = i === 8 ? .3 : 0, e = i < 5 ? .35 : .12, p = (h, u) => { const a = lerp(r[1], r[2], h), b = lerp(g[1], g[2], h), c = lerp(a, b, u); c[0] += d; c[2] += i < 5 ? .012 : -.012; return c; }; Q(1, p(e, t), p(1, t), p(1, f), p(e, f), k); }
        const m = K.S[3], y = m[3] + .03, z = m[0] - .28, X = m[4]; Q(0, [X + .02, y, z + .05], [X + .02, y + .13, z + .03], [X + .19, y + .13, z + .03], [X + .19, y, z + .05], one); Q(0, [X + .19, y, z + .05], [X + .19, y + .13, z + .03], [X + .19, y + .13, z - .05], [X + .19, y, z - .05], one); Q(1, [X + .19, y, z - .05], [X + .19, y + .13, z - .05], [X + .02, y + .13, z - .05], [X + .02, y, z - .05], GLASS); Q(0, [X + .02, y + .13, z + .03], [X + .02, y + .13, z - .05], [X + .19, y + .13, z - .05], [X + .19, y + .13, z + .03], one);
      }
    }
    const face = (z, y0, y1, w, k, m) => z > 0 ? quad(m, [-w, y0, z], [w, y0, z], [w, y1, z], [-w, y1, z], k) : quad(m, [w, y0, z], [-w, y0, z], [-w, y1, z], [w, y1, z], k), nose = S[0], tail = S[S.length - 1], g0 = nose[1] + .02;
    face(nose[0] + .012, g0, g0 + .17, .44, PLASTIC, 2); face(tail[0] - .012, tail[1] - .06, tail[1] + .05, .5, PLASTIC, 2); face(nose[0] + .024, g0 + .05, g0 + .15, .25, PLATE, 1); face(tail[0] - .016, tail[1] + .09, tail[1] + .19, .25, PLATE, 1);
    const f = K.S[5][1] + .03; quad(2, [-.84, f, 1.95], [-.84, f, -1.95], [.84, f, -1.95], [.84, f, 1.95], [.006, .006, .007]);
    // soft shading over the round parts, a crease where two surfaces meet at more than 38 degrees
    const nor = t => { const [a, b, c] = t, u = [0, 1, 2].map(i => b[i] - a[i]), v = [0, 1, 2].map(i => c[i] - a[i]); return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; }, unit = v => { const l = Math.hypot(...v) || 1; return v.map(q => q / l); };
    const all = out.flat(), N = new Map(all.map(t => [t, nor(t)])), near = new Map(), key = p => p.map(v => Math.round(v * 500)).join(); all.forEach(t => t.slice(0, 3).forEach(p => { const k = key(p); near.has(k) ? near.get(k).push(t) : near.set(k, [t]); }));
    return out.map(L => { const pos = [], col = [], n = []; L.forEach(t => { const w = unit(N.get(t)); t.slice(0, 3).forEach(p => { const s = [0, 0, 0]; near.get(key(p)).forEach(o => { const m = N.get(o), u = unit(m); if (u[0] * w[0] + u[1] * w[1] + u[2] * w[2] > .79) m.forEach((v, i) => { s[i] += v; }); }); pos.push(...p); n.push(...unit(s)); col.push(...t[3]); }); });
      const g = new T.BufferGeometry(); [['position', pos], ['normal', n], ['color', col]].forEach(([k, a]) => g.setAttribute(k, new T.Float32BufferAttribute(a, 3))); return g; });
  };
  const mulc = (c, f) => c.map(v => v * f);
  /* far away: a few sloped faces are enough */
  const simple = tail => {
    const pos = [], col = [], quad = (a, b, c, d, k) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); for (let i = 0; i < 6; i++) col.push(...k); }, body = [1, 1, 1], low = [.42, .42, .42], glass = [.035, .042, .05];
    const low0 = .24, P = [[2.15, .62, .78], [2.05, .74, .84], [.95, .96, .88], [.2, 1.44, .66], [-.95, 1.46, .66], [-1.75, tail, .84], [-2.1, tail - .04, .8]];
    for (const s of [1, -1]) { quad([s * .84, low0, 2.05], [s * .89, .55, 2.0], [s * .89, .55, -2.05], [s * .84, low0, -2.05], low); quad([s * .89, .55, 2.0], [s * .88, .93, 1.0], [s * .88, .97, -1.7], [s * .86, .6, -2.1], body); quad([s * .88, .93, 1.0], [s * .66, 1.42, .2], [s * .66, 1.44, -.95], [s * .88, .97, -1.7], glass); }
    const across = (a, b, k) => quad([-a[2], a[1], a[0]], [a[2], a[1], a[0]], [b[2], b[1], b[0]], [-b[2], b[1], b[0]], k);
    across([2.12, low0, .8], P[0], low); across(P[0], P[2], body); across(P[2], P[3], glass); across(P[3], P[4], body); across(P[4], P[5], glass); across(P[5], P[6], body); across(P[6], [-2.1, low0, .8], low);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return [g];
  };
  const mat = r => Object.assign(new T.MeshStandardMaterial({ vertexColors: true, roughness: r, side: T.DoubleSide }), { pw: 'gloss' }), M = [mat(.22), mat(.06), mat(.8)], m4 = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), c = new T.Color(), sets = new Map();
  list.forEach((l, n) => { const d = df(l[0], l[1]), v = d < 48 ? 2 : d < 70 ? 1 : 0, id = `${v}${[0, 1, 0, 2, 1][n % 5]}`; if (!sets.has(id)) sets.set(id, []); sets.get(id).push(l); });
  sets.forEach((L, id) => {
    const v = +id[0], G = v ? shape(KINDS[+id[1]], v) : simple(id[1] === '1' ? 1.02 : 1.3), at = L.map(([x, z, a]) => { q.setFromAxisAngle(up, a + (Math.random() < .5 ? Math.PI : 0)); const s = .96 + Math.random() * .08; return m4.compose(new T.Vector3(x, 0, z), q, new T.Vector3(s, s, s)).clone(); });
    G.forEach((g, e) => { const im = new T.InstancedMesh(g, M[e], L.length); at.forEach((m, k) => { im.setMatrixAt(k, m); if (!e) im.setColorAt(k, c.setHex(pick(PAINT))); }); im.castShadow = v > 0 && e < 2; im.receiveShadow = v > 0; sc.add(im); });
  });
};
