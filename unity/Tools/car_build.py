"""car_build.py : step 3 of the app's car. Puts the slimmed model, the new parts, the wheels and the driver together, unwraps what gets painted, makes the simpler versions for cars further away,
works out by rays how much open sky every point sees, and writes Assets/Resources/car/car.bytes.
   python Tools/car_build.py [stage ...]      stages: assemble levels unwrap shade pack (all when left out). Afterwards: car_paint.py"""
import os, sys, pickle, json, gzip, struct, time
import numpy as np, trimesh, cv2
from trimesh.ray.ray_pyembree import RayMeshIntersector
sys.path.insert(0, os.path.dirname(__file__)); import car_mesh as M, car_driver as D, car_parts as Q
from car_parts import PLAIN, LAMP, SIDE, TREAD, PAINT, AXLE, grid, join, flip, box
W = 'Tools/work/car/'; T0 = time.time(); say = lambda *a: print(f'{time.time()-T0:5.1f}s', *a, flush=True); unit = M.unit
CARBON = 32; WEAVE = ((.021, .021, .023), (.56, 0, .55)); CUT = .515
NOSE, POD, COVER, FWING, RWING, PILLAR, MIRROR, HALO, HELMET, SUIT, GLOVE, ARM = range(12)

def part(name, group, v, n, f, kind=PLAIN, c=(.02, .02, .02), mat=(.5, 0, 0), paint=-1, wheel=0, uv=None):
    k = len(v); return dict(name=name, group=group, v=np.asarray(v, float), n=unit(np.asarray(n, float)), f=np.asarray(f, np.int64), kind=np.broadcast_to(kind, k).copy(), c=np.broadcast_to(np.asarray(c, float), (k, 3)).copy(), mat=np.broadcast_to(np.asarray(mat, float), (k, 3)).copy(), paint=paint, wheel=wheel, uv=np.zeros((k, 2)) if uv is None else uv)
def hard(m, crease=40): p = M.smooth(dict(v=m[0], f=m[1]), crease); v, n, f = M.weld(p['v'], p['n'], p['f']); return v, unit(n), f
def slim(v, n, f, want, err, w=.12, flags=4 | 8): v, n, f = M.weld(v, n, f); g, _ = M.slim(v, n, [w] * 3, f, min(want, len(f)), err, flags); v, n, g = M.tidy(v, n, g); return v, unit(n), g
def clip(v, n, f, axis, at, keep):
    """cuts triangles exactly at a plane and keeps one side"""
    d = (v[:, axis] - at) * keep; F, V, N = [], list(v), list(n)
    for t in f:
        s = d[t] >= 0
        if s.all(): F.append(t); continue
        if not s.any(): continue
        q = []
        for i in range(3):
            a, b = t[i], t[(i + 1) % 3]
            if d[a] >= 0: q.append(a)
            if (d[a] >= 0) != (d[b] >= 0): k = d[a] / (d[a] - d[b]); q.append(len(V)); V.append(v[a] + (v[b] - v[a]) * k); N.append(n[a] + (n[b] - n[a]) * k)
        for i in range(1, len(q) - 1): F.append((q[0], q[i], q[i + 1]))
    V, N, F = np.array(V), np.array(N), np.array(F); u, inv = np.unique(F, return_inverse=True); return V[u], unit(N[u]), inv.reshape(-1, 3)

def foil(z0, y0, z1, y1, thick, sag, x, n=11):
    """a wing from the leading edge (z0, y0) to the trailing edge (z1, y1), hollow side up, from -x to x"""
    s = (1 - np.cos(np.linspace(0, np.pi, n))) / 2; t = thick * 5 * (.2969 * np.sqrt(s) - .1260 * s - .3516 * s ** 2 + .2843 * s ** 3 - .1000 * s ** 4); e = np.array([z1 - z0, y1 - y0]); up = np.array([e[1], -e[0]]) / np.hypot(*e); up = up if up[1] > 0 else -up; m = np.array([z0, y0]) + s[:, None] * e - np.outer(4 * sag * s * (1 - s), up); a, b = m + t[:, None] * up, m - t[:, None] * up; X = np.linspace(-x, x, 9); L = []
    for q, d in ((a, up), (b, -up)): L.append(grid([[(k, p[1], p[0]) for p in q] for k in X], (0, d[1], d[0])))
    for k, d in ((-x, -1), (x, 1)): L.append(grid([[(k, p[1], p[0]) for p in q] for q in (a, b)], (d, 0, 0)))
    return join(L)
def wing(P):
    """the rear wing: tips and lower parts from the model, main plane and opening flap new"""
    p = P[0]; v, n, f = p['v'], p['n'], p['f']; low = v[f].mean(1)[:, 1] < .79; out = []; a = M.tidy(v, n, f[low]); out.append((a[0], a[1], a[2])); u = f[~low]; r = clip(v, n, u, 0, CUT, 1); l = clip(v, n, u, 0, -CUT, -1); out += [r, l]
    z = np.linspace(-1.862, -2.288, 13); mid = np.interp(-z, [1.862, 1.90, 1.977, 2.054, 2.131, 2.17, 2.208, 2.247, 2.288], [.8245, .825, .831, .841, .874, .899, .914, .941, .985]); rib = []
    for s in (1, -1):
        for o, d in ((-.0022, -1), (.0022, 1)): rib.append(grid([[(s * CUT + o, y + g, k) for k, y in zip(z, mid)] for g in (-.020, .018)], (d, 0, 0)))
        rib.append(grid([[(s * CUT + o, y + .018, k) for k, y in zip(z, mid)] for o in (-.0022, .0022)], (0, 1, 0))); rib.append(grid([[(s * CUT + o, y - .020, k) for k, y in zip(z, mid)] for o in (-.0022, .0022)], (0, -1, 0)))
    main = foil(-1.858, .826, -2.092, .858, .115 * .234, .016, CUT - .002); flap = foil(-2.056, .8755, -2.288, .992, .085 * .26, .024, CUT - .008); a = np.linspace(0, 2 * np.pi, 11); pod = []
    for s, r in ((0, .001), (.08, .011), (.25, .017), (.6, .018), (.9, .013), (1, .002)): pod.append(np.stack([np.cos(a) * r * .85, .862 + s * .030 + np.sin(a) * r * 1.25 + .012, np.full(11, -1.925 - s * .175)], 1))
    v, f = grid(pod, (0, 0, 0)); g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); c = v[f].mean(1); f = f if (g[:, 0] * c[:, 0]).sum() > 0 else f[:, [0, 2, 1]]; b = np.cumsum([0] + [len(q[0]) for q in out]); fixed = (np.vstack([q[0] for q in out]), np.vstack([q[1] for q in out]), np.vstack([q[2] + o for q, o in zip(out, b)])); return fixed, hard(main, 50), hard(flap, 50), hard(join(rib), 30), hard((v, f), 60)

STEER0, STEER1 = np.array([.004, .568, .725]), 1.32
def assemble():
    P = pickle.load(open(W + 'lod0.pkl', 'rb')); by = lambda k: [p for p in P if p['part'] == k]; out = []; add = lambda *a, **k: out.append(part(*a, **k)); weave = dict(kind=CARBON, c=WEAVE[0], mat=WEAVE[1])
    for i, k in enumerate(M.ORDER):
        for p in by(k):
            v, n, f = p['v'], p['n'], p['f']
            if i in (RWING, HALO): continue        # both are made new
            if i == MIRROR:
                g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); c = v[f].mean(1); glass = (unit(g)[:, 2] < -.80) & (np.abs(c[:, 0]) > .285) & (c[:, 1] > .668) & (c[:, 1] < .705) & (c[:, 2] < .72); a = M.tidy(v, n, f[glass]); add('glass', 'body', a[0], a[1], a[2], c=(.86, .87, .88), mat=(.985, 1, 0)); v, n, f = M.tidy(v, n, f[~glass])
            add(k, 'fwing' if i == FWING else 'body', v, n, f, kind=PAINT, paint=i)
    fixed, main, flap, rib, pod = wing(by('Cube.015_26')); add('rwing', 'body', *fixed, kind=PAINT, paint=RWING); add('main', 'body', *main, kind=PAINT, paint=RWING); add('flap', 'flap', *flap, kind=PAINT, paint=RWING); add('rib', 'body', *rib, **weave); add('pod', 'body', *pod, **weave)
    for p in P:
        k = p['part']; q = (p['v'], p['n'], p['f'])
        if k in M.PAINT or k in ('Cube.013_24', 'Cube.020_33'): continue
        if k == 'Cube.007_11':         # the little wings over the front wheels turn with them
            x = p['v'][p['f']].mean(1)[:, 0]
            for s, w in ((-1, 5), (1, 6)): a = M.tidy(q[0], q[1], q[2][x * s > 0]); add(k, 'hub' + 'LR'[s > 0], *a, wheel=w, **weave)
        elif k in M.GROUP: c = np.asarray(p['c'], float); screen = p['m'] > .9; add(k, 'steer', (q[0] - STEER0) * STEER1 + D.WHEEL, q[1], q[2], c=(.006, .007, .009) if screen else c * .55 + .004, mat=(.85, 0, .3) if screen else (.42, 0, .15))
        elif k == 'Cylinder.011_32': add(k, 'body', *q, c=(.23, .20, .18), mat=(.62, .9, 0))
        elif k == 'Cube.011_17': add(k, 'body', *q, c=(.050, .038, .026), mat=(.25, 0, 0))
        else: add(k, 'body', *q, **weave)
    add('diffuser', 'body', *hard(Q.diffuser(), 38), **weave); add('tail', 'body', *hard(Q.tail(), 40), **weave); a, b = Q.lamps(); add('house', 'body', *hard(a), c=(.012, .008, .008), mat=(.6, 0, .2)); add('lamp', 'body', *hard(b), kind=LAMP, c=(.42, .010, .008), mat=(.7, 0, 0)); v, n, f = D.liner(); add('liner', 'body', v, n, f, c=(.010, .010, .011), mat=(.2, 0, 0))
    want = dict(helmet=(2300, .0009, 'helmet', HELMET), halo=(2600, .0007, 'body', HALO), suit=(900, .0022, 'body', SUIT), collar=(420, .0016, 'body', SUIT), glove=(1500, .0009, 'steer', GLOVE), arm=(260, .0025, 'arm', ARM), fore=(260, .0025, 'fore', ARM))
    for name, g, v, n, f in D.parts(): k, e, grp, pt = want[name]; add(name, grp, *slim(v, n, f, k, e), kind=PAINT, paint=pt)
    for i, (h, g) in enumerate(((Q.FRONT, 'wheelF'), (Q.REAR, 'wheelR'))): w = Q.wheel(h, 3, 60); add(g, g, w['v'], w['n'], w['f'], kind=w['kind'], c=w['c'], mat=w['mat'], uv=w['uv'], wheel=i * 2 + 2)
    say('level 0', {g: sum(len(p['f']) for p in out if p['group'] == g) for g in dict.fromkeys(p['group'] for p in out)}); pickle.dump(out, open(W + 'set0.pkl', 'wb'))

LEVEL = {1: dict(err=.0040, wheel=(2, 36), hold=['liner']), 2: dict(err=.0075, wheel=(1, 22), hold=['liner']), 3: dict(err=.024, wheel=(0, 12), hold=[])}
def levels():
    A = pickle.load(open(W + 'set0.pkl', 'rb'))
    for L, o in LEVEL.items():
        out = []
        for p in A:
            if p['group'] in ('steer', 'arm', 'fore', 'wheelF', 'wheelR') or p['name'] in ('house',) and L > 1 or p['name'] in ('liner', 'glass', 'pod', 'rib', 'core') and L > 2: continue
            v, n, f = p['v'], p['n'], p['f']; e = o['err'] * (.5 if p['name'] in ('main', 'flap', 'lamp', 'glass') else 1)
            if p['name'] == 'lamp' and L > 1: v, n, f = hard(join([box((0, .312, -2.0745), (.033, .040, .0015)), box((-.612, .862, -2.2835), (.012, .062, .0012)), box((.612, .862, -2.2835), (.012, .062, .0012))]))
            elif p['name'] not in o['hold']:
                fl = 4 | 8 | (32 if L > 1 else 0); at = np.hstack([p['v'], p['n']]); v, n, f = M.weld(v, n, f); g, _ = M.slim(v, n, [.10 if L == 1 else .06 if L == 2 else .03] * 3, f, 8 if L < 3 else 4, e, fl)
                if not len(g): continue
                v, n, f = M.tidy(v, n, g); n = unit(n)
            q = part(p['name'], 'near', v, n, f, kind=int(p['kind'][0]), c=p['c'][0], mat=p['mat'][0], paint=p['paint'], wheel=p['wheel']); out.append(q)
        for i, h in enumerate((Q.FRONT, Q.REAR)):
            w = Q.wheel(h, *o['wheel'])
            for s in (-1, 1): t = [s, 1, s]; out.append(part('wheel', 'near', w['v'] * t + AXLE[i] * [s, 1, 1], w['n'] * t, w['f'], kind=w['kind'], c=w['c'], mat=w['mat'], uv=w['uv'], wheel=i * 2 + (2 if s > 0 else 1)))
        say('level', L, sum(len(p['f']) for p in out), 'triangles, wheels', sum(len(p['f']) for p in out if p['name'] == 'wheel')); pickle.dump(out, open(W + f'set{L}.pkl', 'wb'))

SIZE = {HALO: .62, PILLAR: .6, MIRROR: .8, FWING: .85, RWING: .95, HELMET: 1.0, SUIT: .6, GLOVE: .8, ARM: .5}
def mend(p, res):
    """triangles the unwrapper gave no room to borrow the colour next to them"""
    from scipy.spatial import cKDTree
    q = p['uv'][p['f']] * res; d, e = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]; w = p['v'][p['f']]; bad = (np.abs(d[:, 0] * e[:, 1] - d[:, 1] * e[:, 0]) < .3) & (np.linalg.norm(np.cross(w[:, 1] - w[:, 0], w[:, 2] - w[:, 0]), axis=1) > 2e-8)
    if not bad.any() or bad.all(): return 0
    good = np.unique(p['f'][~bad]); j = good[cKDTree(p['v'][good]).query(w[bad].mean(1))[1]]; k = len(p['v']); at = p['f'][bad].ravel(); [p.__setitem__(x, np.concatenate([p[x], p[x][at]])) for x in ('v', 'n', 'kind', 'c', 'mat')]
    p['uv'] = np.concatenate([p['uv'], np.repeat(p['uv'][j], 3, 0)]); p['f'][bad] = k + np.arange(len(at)).reshape(-1, 3); return int(bad.sum())
def unwrap():
    """lays what gets painted out flat, one square picture per level"""
    import xatlas
    for L, (res, pad) in enumerate(((2048, 5), (1024, 4), (512, 4), (256, 3))):
        S = pickle.load(open(W + f'set{L}.pkl', 'rb')); A = [p for p in S if p['paint'] >= 0]; b = np.cumsum([0] + [len(p['v']) for p in A]); v = np.vstack([p['v'] * SIZE.get(p['paint'], 1) + [0, i * 50, 0] for i, p in enumerate(A)]); n = np.vstack([p['n'] for p in A]); f = np.vstack([p['f'] + o for p, o in zip(A, b)]); fb = np.cumsum([0] + [len(p['f']) for p in A])
        at = xatlas.Atlas(); at.add_mesh(v.astype(np.float32), f.astype(np.uint32), n.astype(np.float32)); co = xatlas.ChartOptions(); co.max_iterations = 3; co.normal_deviation_weight = 1.0; co.max_cost = 4 if L == 0 else 6; po = xatlas.PackOptions(); po.resolution = res; po.padding = pad; po.bilinear = True; po.create_image = False
        at.generate(chart_options=co, pack_options=po); m, g, uv = at[0]; g = g.astype(np.int64); say('level', L, 'pieces', at.chart_count, 'size', at.width, at.height, 'of', res, 'atlases', at.atlas_count); P = np.vstack([p['v'] for p in A]); tex = []
        for i, p in enumerate(A):
            q = g[fb[i]:fb[i + 1]]; u, inv = np.unique(q, return_inverse=True); o = m[u] - b[i]; new = dict(p, f=inv.reshape(-1, 3), uv=uv[u].astype(float)); [new.__setitem__(k, p[k][o]) for k in ('v', 'n', 'kind', 'c', 'mat')]; p.update(new); tex.append(mend(p, res))
        say('mended', sum(tex)); pickle.dump(dict(v=np.vstack([p['v'] for p in A]), n=np.vstack([p['n'] for p in A]), uv=np.vstack([p['uv'] for p in A]), f=np.vstack([p['f'] + o for p, o in zip(A, np.cumsum([0] + [len(p['v']) for p in A]))]), part=np.repeat([p['paint'] for p in A], [len(p['f']) for p in A]), size=res), open(W + f'atlas{L}.pkl', 'wb')); pickle.dump(S, open(W + f'set{L}.pkl', 'wb'))

def cosine(n, k):                 # k directions round each of the given normals, more of them near the middle, so that every one counts the same
    i = np.arange(k) + .5; r = np.sqrt(i / k); a = np.pi * (1 + 5 ** .5) * i; x, y, z = r * np.cos(a), r * np.sin(a), np.sqrt(1 - r * r); t = np.where(np.abs(n[:, 1:2]) < .9, [[0, 1., 0]], [[1., 0, 0]]); b = unit(np.cross(t, n)); c = np.cross(n, b); return x[None, :, None] * b[:, None] + y[None, :, None] * c[:, None] + z[None, :, None] * n[:, None]
def shade():
    S = pickle.load(open(W + 'set0.pkl', 'rb')); V, F, o = [], [], 0
    for p in S:
        if p['group'] in ('arm', 'fore'): continue
        for s in ((1, -1) if p['group'].startswith('wheel') else (0,)): v = p['v'] if not s else p['v'] * [s, 1, s] + AXLE[int(p['group'] == 'wheelR')] * [s, 1, 1]; V.append(v); F.append(p['f']); 
    b = np.cumsum([0] + [len(v) for v in V]); ray = RayMeshIntersector(trimesh.Trimesh(np.vstack(V), np.vstack([f + q for f, q in zip(F, b)]), process=False)); say('scene', b[-1], 'points')
    # the road under and round the car first
    gx, gz = np.meshgrid(np.linspace(-1.6, 1.6, 64), np.linspace(-3.1, 3.7, 136)); g = np.stack([gx.ravel(), np.full(gx.size, .0005), gz.ravel()], 1); d = cosine(np.tile([0, 1., 0], (len(g), 1)), 220); hit = np.concatenate([ray.intersects_any(np.repeat(g[q], 220, 0), d[q].reshape(-1, 3)).reshape(-1, 220).mean(1) for q in np.array_split(np.arange(len(g)), 12)]); road = 1 - hit.reshape(gx.shape); road = cv2.GaussianBlur(road.astype(np.float32), (0, 0), .8); edge = np.minimum.reduce([gx + 1.6, 1.6 - gx, gz + 3.1, 3.7 - gz]); k = np.clip(edge / .35, 0, 1); dark = (1 - road) * k * k * (3 - 2 * k); cv2.imwrite('Assets/Resources/car/shade.png', (np.clip(dark[::-1], 0, 1) * 255 + .5).astype(np.uint8)); say('road under the car, darkest', dark.max().round(2))
    look = lambda p: np.where((np.abs(p[:, 0]) < 1.6) & (p[:, 2] > -3.1) & (p[:, 2] < 3.7), road[np.clip(((p[:, 2] + 3.1) / 6.8 * 135 + .5).astype(int), 0, 135), np.clip(((p[:, 0] + 1.6) / 3.2 * 63 + .5).astype(int), 0, 63)], 1)
    def sky(v, n, k):
        r = np.zeros(len(v))
        for q in np.array_split(np.arange(len(v)), max(1, len(v) * k // 700000)):
            d = cosine(n[q], k).reshape(-1, 3); p = np.repeat(v[q] + n[q] * 2.5e-3, k, 0); free = ~ray.intersects_any(p, d); w = np.ones(len(d)); down = d[:, 1] < -.02; w[down] = look((p - d * (p[:, 1] / np.where(down, d[:, 1], -1))[:, None])[down]); r[q] = (free * w).reshape(-1, k).mean(1)
        return r
    for L in range(4):
        S = pickle.load(open(W + f'set{L}.pkl', 'rb'))
        for p in S:
            if p['group'] in ('arm', 'fore'): p['ao'] = np.clip(.62 - p['v'][:, 2] * .5, .35, .62); continue
            v, n = p['v'], p['n']
            if p['group'].startswith('wheel'): v = v + AXLE[int(p['group'] == 'wheelR')]
            p['ao'] = sky(v, n, 128 if L else 170)
            if p['name'] in ('wheel', 'wheelF', 'wheelR'):       # it turns: the same shade all the way round
                c = v - (AXLE[int(p['wheel'] > 2)] * [1 if p['wheel'] % 2 == 0 else -1, 1, 1]); key = np.round(np.stack([c[:, 0], np.hypot(c[:, 1], c[:, 2])], 1) * 4000).astype(int); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.reshape(-1); p['ao'] = (np.bincount(inv, p['ao']) / np.bincount(inv))[inv]; p['ao'] = np.maximum(p['ao'], .18)
        pickle.dump(S, open(W + f'set{L}.pkl', 'wb')); say('level', L, 'shaded')

def pack():
    S = [pickle.load(open(W + f'set{L}.pkl', 'rb')) for L in range(4)]; groups = {}; blob = bytearray(); out = []
    for p in S[0]: groups.setdefault(p['group'], []).append(p)
    for L in (1, 2, 3): groups[f'far{L}'] = S[L]
    pivot = dict(flap=(0, .992, -2.286), fwing=(0, .15, 2.35), steer=tuple(D.WHEEL), helmet=(0, 0, 0), hubL=(-AXLE[0, 0], Q.R, AXLE[0, 2]), hubR=(AXLE[0, 0], Q.R, AXLE[0, 2]))
    for name, P in groups.items():
        b = np.cumsum([0] + [len(p['v']) for p in P]); at = np.array(pivot.get(name, (0, 0, 0)), float); n = b[-1]; q = np.zeros(n, dtype=[('p', '<f4', 3), ('n', 'i1', 4), ('c', 'u1', 4), ('uv', '<u2', 2), ('m', 'u1', 4)]); cat = lambda k: np.concatenate([p[k] for p in P]); v = cat('v') - at; q['p'] = v; far = name.startswith('far'); w = np.concatenate([np.full(len(p['v']), p['wheel'] if far else 0) for p in P]); q['n'] = np.concatenate([np.round(cat('n') * 127), w[:, None] * 16], 1); q['c'] = np.round(np.clip(np.concatenate([np.sqrt(cat('c')), cat('ao')[:, None]], 1), 0, 1) * 255); uv = cat('uv'); q['uv'] = np.round(np.clip(np.stack([uv[:, 0], 1 - uv[:, 1]], 1), 0, 1) * 65535); q['m'] = np.round(np.concatenate([np.clip(cat('mat'), 0, 1) * 255, cat('kind')[:, None]], 1)); f = np.vstack([p['f'] + o for p, o in zip(P, b)]).ravel(); big = n > 65535
        vo = len(blob); blob += q.tobytes(); io = len(blob); blob += f.astype('<u4' if big else '<u2').tobytes(); blob += b'\0' * (-len(blob) % 4); out.append(dict(n=name, vo=vo, vn=int(n), io=io, big=int(big), lo=[round(float(x), 4) for x in v.min(0)], hi=[round(float(x), 4) for x in v.max(0)], at=[round(float(x), 4) for x in at], **{'in': len(f)}))
    h = json.dumps(dict(meshes=out, axle=[float(x) for x in (AXLE[0, 0], AXLE[0, 2], AXLE[1, 0], AXLE[1, 2])], wheelR=Q.R, hand=[float(D.GRIP + .024), -.030, -.080], shoulder=[float(x) for x in D.SHOULDER + [.03, -.035, .07]], arm=[.310, .285], tcamY=1.115, tcamZ=-.20, cockpitY=.79, cockpitZ=.26), separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); raw = struct.pack('<I', len(h)) + h + bytes(blob); open('Assets/Resources/car/car.bytes', 'wb').write(gzip.compress(raw, 9, mtime=0)); say('packed', round(os.path.getsize('Assets/Resources/car/car.bytes') / 1e6, 2), 'MB', {o['n']: (o['vn'], o['in'] // 3) for o in out})

if __name__ == '__main__':
    for s in sys.argv[1:] or ['assemble', 'levels', 'unwrap', 'shade', 'pack']: globals()[s]()
