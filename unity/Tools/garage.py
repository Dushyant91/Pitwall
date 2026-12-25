"""garage.py : the garages along the pit lane, one per team with its car and crew, and a closed one. All are ray traced here: the room is made in code, the car is the app's own model in the team's paint,
the crew are the people of people.mjs. Writes three pictures into Assets/Resources/surf, each with 4 x 3 garages of 6 x 4.5 m: garage.png (the wall; see-through where the door is open), garage_lit.jpg (the rooms, taken from near) and
garage_men.png (what stands near the door, on nothing). PWGarage.shader makes a room of them again that looks right from every side: its numbers and those here belong together.
   PW_PEOPLE=<folder of pictures> python Tools/garage.py            all, about 3 minutes
   ... python Tools/garage.py stands                                only crew.png: the engineers on the pit wall and four marshals, 6 x 2 pictures of 3.8 x 1.5 m
   ... python Tools/garage.py ferrari audi                          only these, large, to look at: Tools/work/garage_<team>.jpg"""
import os, sys, json, gzip, struct, time
import numpy as np, cv2, trimesh
from concurrent.futures import ProcessPoolExecutor
from trimesh.ray.ray_pyembree import RayMeshIntersector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import kit
OUT = 'Assets/Resources/'; N = 1024; EYE = np.array([3., 1.8, -7.]); FAR = np.array([3., 1.9, -22.]); X0, X1, TOP, DEEP = .35, 5.65, 3.45, 8.6       # pixels a picture, the camera for the room and the one for what stands in front, the opening and the room (x right, y up, z into the garage)
lin = lambda h: kit.hexc(h) ** 2.2; unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
# walls, second colour, bright colour, shirts, trousers
TEAM = dict(mclaren=('#26282c', '#3a3d43', '#ff8000', ['#ff8000', '#2b2c30'], '#1d1e21'), ferrari=('#a3101c', '#7c0b15', '#f4f1ea', ['#c8101c'], '#1c1d22'), redbull=('#14244a', '#0e1a36', '#d8263f', ['#16264e', '#16264e'], '#141c33'), mercedes=('#1b1d20', '#2b2e32', '#19c9b4', ['#e8eaec', '#1a1b1e'], '#17181b'),
    aston=('#0c5a4a', '#083f35', '#c8d63a', ['#0d6552'], '#12201d'), alpine=('#123f86', '#0c2c60', '#f27bb0', ['#17509f', '#17509f'], '#141c30'), williams=('#0f2358', '#0a183e', '#58b7ee', ['#14307a', '#14307a'], '#131a30'), rb=('#d9dde6', '#b9c0d0', '#2347c4', ['#f1f3f7', '#2247b8'], '#1a2140'),
    audi=('#2a2a2d', '#3b3b3f', '#e3123c', ['#2b2b2f', '#dcdcdd'], '#1a1a1c'), haas=('#dadcdd', '#a9adb1', '#d81a2c', ['#1d1e21', '#e6e7e8'], '#1a1b1d'), cadillac=('#1a1b1e', '#2d2e33', '#d6b768', ['#efefec', '#1b1c1f'], '#17181a'))
ORDER = list(TEAM)

class Room:
    def __init__(s): s.v, s.n, s.c, s.m, s.q, s.near = [], [], [], [], [], False                                              # corners, normals at the corners, colour, (mirror strength, roughness, lamp, picture number)
    def add(s, v, c, shine=.03, rough=.25, lamp=0, tag=-1, n=None):
        v = np.asarray(v, float).reshape(-1, 3, 3); k = len(v); f = unit(np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0])); s.v.append(v); s.n.append(np.repeat(f[:, None], 3, 1) if n is None else n); s.c.append(np.broadcast_to(np.asarray(c, float), (k, 3, 3))); s.m.append(np.tile([shine, rough, lamp, tag], (k, 1)).astype(float)); s.q.append(np.full(k, s.near))
    def quad(s, a, b, c, d, col, **k): s.add([[a, b, c], [a, c, d]], col, **k)
    def box(s, x0, x1, y0, y1, z0, z1, col, **k):
        p = [np.array([x, y, z]) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]; [s.quad(p[a], p[b], p[c], p[d], col, **k) for a, b, c, d in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3))]
    def mesh(s, m, at, col, **k): v = np.asarray(m.vertices)[m.faces] + at; s.add(v, col, n=np.asarray(m.vertex_normals)[m.faces], **k)
    def done(s):
        s.v, s.n, s.m = np.vstack(s.v), np.vstack(s.n), np.vstack(s.m); s.c = np.vstack(s.c); s.q = np.concatenate(s.q); s.f = unit(np.cross(s.v[:, 1] - s.v[:, 0], s.v[:, 2] - s.v[:, 0])); s.ray = RayMeshIntersector(trimesh.Trimesh(s.v.reshape(-1, 3), np.arange(len(s.v) * 3).reshape(-1, 3), process=False)); s.first = s.ray.intersects_first
        s.rest = np.flatnonzero(~s.q); s.bare = RayMeshIntersector(trimesh.Trimesh(s.v[s.rest].reshape(-1, 3), np.arange(len(s.rest) * 3).reshape(-1, 3), process=False))
    def behind(s, o, d): i = s.bare.intersects_first(o, d); return np.where(i < 0, -1, s.rest[i])                                     # the room as if nothing stood in it
    def lamplist(s):
        s.lamps = np.flatnonzero(s.m[:, 2] > 5); a = np.linalg.norm(np.cross(s.v[s.lamps, 1] - s.v[s.lamps, 0], s.v[s.lamps, 2] - s.v[s.lamps, 0]), axis=1) / 2; s.area = a.sum(); s.pick = np.cumsum(a) / s.area

def car(room, team, z):
    """the app's car (the version for cars nearby), nose towards the pit lane"""
    raw = gzip.decompress(open(OUT + 'car/car.bytes', 'rb').read()); n = struct.unpack('<I', raw[:4])[0]; m = [m for m in json.loads(raw[4:4 + n])['meshes'] if m['n'] == 'far1'][0]; b = 4 + n
    q = np.frombuffer(raw, np.dtype([('p', '<f4', 3), ('n', 'i1', 4), ('c', 'u1', 4), ('uv', '<u2', 2), ('m', 'u1', 4)]), m['vn'], b + m['vo']); f = np.frombuffer(raw, '<u4' if m['big'] else '<u2', m['in'], b + m['io']).reshape(-1, 3); paint = cv2.imread(f'{OUT}car/paint/{team}1.png', cv2.IMREAD_UNCHANGED).astype(np.float32) / 255
    turn = np.array([-1, 1, -1.]); v = q['p'].astype(float) * turn + [3, .02, z]; nor = unit(q['n'][:, :3].astype(float)) * turn; uv = q['uv'] / 65535.; kind = q['m'][:, 3] / 255.; c = (q['c'][:, :3] / 255.) ** 2; H, W = paint.shape[:2]
    # large panels are cut into small triangles, so that the colours of the corners carry the whole paint
    T = v[f]; U = uv[f]; NN = nor[f]; C = c[f]; K = kind[f][:, 0]; S = (q['m'][:, 0] / 255.)[f][:, 0]
    for _ in range(4):
        e = np.linalg.norm(T - np.roll(T, -1, 1), axis=2).max(1); big = (K > .9) & (e > .03)
        if not big.any(): break
        def split(A): a, b, c = A[big, 0], A[big, 1], A[big, 2]; ab, bc, ca = (a + b) / 2, (b + c) / 2, (c + a) / 2; return np.concatenate([A[~big]] + [np.stack(t, 1) for t in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))])
        T, U, NN, C = split(T), split(U), split(NN), split(C); K, S = [np.concatenate([a[~big]] + [a[big]] * 4) for a in (K, S)]
    px = paint[np.clip(((1 - U[..., 1]) * H).astype(int), 0, H - 1), np.clip((U[..., 0] * W).astype(int), 0, W - 1)]; col = np.where((K > .9)[:, None, None], np.where(px[..., 3:] < .05, .022, px[..., 2::-1] ** 2.2), np.where((K > .4)[:, None, None], .030, np.maximum(C, .012)))
    room.add(T, col, n=unit(NN)); room.m[-1][:, 0] = np.where(K > .9, .05, np.where(K > .4, .012, .03)); room.m[-1][:, 1] = np.where(K > .9, .03, np.where(K > .4, .5, .15))

def screens(r):
    """pictures on the monitors: timing tables, speed traces, a map of the track"""
    out = []
    for k in range(6):
        a = np.full((72, 128, 3), [.012, .02, .035], np.float32)
        if k % 3 == 0:
            for j in range(3): y = 14 + j * 21 + np.cumsum(r.normal(0, 1.6, 128)) * .5; pts = np.stack([np.arange(128), np.clip(y, 3 + j * 21, 21 + j * 21)], 1).astype(np.int32); cv2.polylines(a, [pts], False, [(.1, .8, 1.), (1., .75, .1), (.3, 1., .35)][j], 1, cv2.LINE_AA); a[24 + j * 21] = .10
        elif k % 3 == 1:
            for j in range(11): w = r.randint(18, 40); a[4 + j * 6:7 + j * 6, 6:6 + w] = .75; a[4 + j * 6:7 + j * 6, 62:62 + r.randint(12, 26)] = [(.9, .85, .1), (.2, .9, .3), (.75, .2, .9)][r.randint(3)]; a[4 + j * 6:7 + j * 6, 98:118] = .4
        else: t = np.linspace(0, 6.283, 60); R = 24 + 7 * np.sin(3 * t + r.rand() * 6) + 4 * np.sin(5 * t); cv2.polylines(a, [np.stack([64 + 1.5 * R * np.cos(t), 36 + R * np.sin(t)], 1).astype(np.int32)], True, (.85, .9, 1.), 2, cv2.LINE_AA); [cv2.circle(a, (int(64 + 1.5 * R[i] * np.cos(t[i])), int(36 + R[i] * np.sin(t[i]))), 3, c, -1) for i, c in ((7, (1., .2, .15)), (22, (.1, .8, 1.)), (41, (1., .8, .1)))]
        out.append(a)
    return np.stack(out)

def build(team, r):
    wall, dark, hot, _, _ = TEAM[team]; wall, dark, hot = lin(wall), lin(dark), lin(hot); R = Room(); steel, white = np.full(3, .30), np.full(3, .72); black = np.full(3, .018)
    R.quad((-6, 0, -16), (12, 0, -16), (12, 0, 0), (-6, 0, 0), np.full(3, .16), shine=0); R.quad((X0 - .1, 0, 0), (X1 + .1, 0, 0), (X1 + .1, 0, DEEP), (X0 - .1, 0, DEEP), np.full(3, .40), shine=.07, rough=.05, tag=100)      # pit lane, painted floor
    R.quad((X0, TOP, 0), (X1, TOP, 0), (X1, TOP, DEEP), (X0, TOP, DEEP), black, shine=.01); R.quad((X0, 0, DEEP), (X1, 0, DEEP), (X1, TOP, DEEP), (X0, TOP, DEEP), wall, tag=101); [R.quad((x, 0, 0), (x, 0, DEEP), (x, TOP, DEEP), (x, TOP, 0), wall, tag=102) for x in (X0, X1)]
    for x in (X0, X1 - .05): R.box(x, x + .05, 0, TOP, 0, .06, white)
    R.quad((-6, TOP, 0), (12, TOP, 0), (12, 9, 0), (-6, 9, 0), white, shine=0); [R.quad((a, 0, 0), (b, 0, 0), (b, TOP, 0), (a, TOP, 0), white, shine=0) for a, b in ((-6, X0), (X1, 12))]
    for x in (1.30, 4.52): R.box(x, x + .18, 3.12, 3.16, .7, 7.6, np.zeros(3), lamp=15); R.box(x - .05, x + .23, 3.17, 3.26, .6, 7.7, black)                                                       # two long lamps and two across
    for z in (.7, 3.9, 7.3): R.box(1.5, 4.5, 3.12, 3.16, z, z + .16, np.zeros(3), lamp=15); R.box(1.45, 4.55, 3.17, 3.26, z - .05, z + .21, black)
    R.box(2.45, 3.55, 2.66, 2.80, 2.2, 6.4, wall * .8, shine=.05); R.box(2.45, 3.55, 2.69, 2.76, 2.18, 2.2, hot); [R.box(x, x + .05, 2.80, 3.3, z, z + .06, steel) for z in (2.8, 5.8) for x in (2.6, 3.35)]           # the boom above the car with air and power
    for x in (X0 + .03, X1 - .68): R.box(x, x + .65, 0, 2.55, DEEP - .62, DEEP - .02, dark, shine=.05, tag=104)
    n = 0
    for x in (1.18, 2.12, 3.10, 4.04):                                                                                                                                                                # monitors on the back wall
        for y in (2.32, 1.72): R.box(x - .03, x + .81, y - .03, y + .50, DEEP - .10, DEEP - .03, black); R.quad((x, y, DEEP - .11), (x + .78, y, DEEP - .11), (x + .78, y + .47, DEEP - .11), (x, y + .47, DEEP - .11), black, lamp=1.5, tag=int(r.randint(6)) + 10 * n); R.shown = getattr(R, 'shown', []) + [(x, y, .78, .47)]; n += 1
    R.box(1.0, 5.0, 0, .90, DEEP - .75, DEEP - .12, dark, shine=.05, tag=103); R.box(.98, 5.02, .90, .94, DEEP - .78, DEEP - .10, np.full(3, .5), shine=.06)                                                  # benches and cabinets
    for x0, x1 in ((X0 + .02, X0 + .55), (X1 - .55, X1 - .02)): R.box(x0, x1, 0, .92, 3.6, DEEP - .8, dark, shine=.05, tag=103); R.box(x0, x1, .92, .96, 3.58, DEEP - .8, np.full(3, .5), shine=.06)
    for _ in range(9): x, w, h = r.uniform(1.2, 4.6), r.uniform(.12, .34), r.uniform(.08, .28); R.box(x, x + w, .94, .94 + h, DEEP - .6, DEEP - .35, [black, hot, steel, white * .8][r.randint(4)])       # odds and ends
    R.near = True
    for s, x in ((1, X0 + .47), (-1, X1 - .47)):
        if r.rand() < .55 or s * (1 if ORDER.index(team) % 2 else -1) > 0:                                                                                                                           # sets of tyres in their blankets
            z = r.uniform(1.5, 1.9)
            for j in range(4): t = trimesh.creation.revolve([[0, -.185], [.26, -.185], [.325, -.172], [.350, -.135], [.360, -.08], [.360, .08], [.350, .135], [.325, .172], [.26, .185], [0, .185]], sections=48); t.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, [1, 0, 0])); R.mesh(t, (x, .20 + j * .375, z), np.full(3, .035) if j % 2 else dark * .7 + .01, shine=.012, rough=.5); b = trimesh.creation.cylinder(.364, .05, sections=48); b.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, [1, 0, 0])); R.mesh(b, (x, .20 + j * .375, z), hot)
        else:                                                                                                                                                                                        # or a trolley
            R.box(x - .33, x + .33, .14, .98, 2.0, 2.45, hot * .85, shine=.05, tag=103); R.box(x - .35, x + .35, .98, 1.02, 1.98, 2.47, steel); [R.box(x + d - .04, x + d + .04, 0, .14, 2.05, 2.13, black) for d in (-.27, .27)]
    car(R, team, r.uniform(4.1, 4.4)); R.done(); R.lamplist(); R.pics = screens(r); R.hot, R.wall = hot, wall; return R

def colour(R, i, p, c):
    """what is painted on the thing that was hit"""
    t = R.m[i, 3]; k = t == 100; x, z = p[:, 0], p[:, 2]
    if k.any():
        a = c[k]; X, Z = np.abs(x[k] - 3), z[k]; mat = (X < 1.22) & (Z > .9) & (Z < 7.4); edge = (X < 1.30) & (Z > .82) & (Z < 7.48) & ~mat; a[mat] = .11; a[edge] = R.hot * .9; a[(Z > .10) & (Z < .22)] = R.hot * .9; g = np.minimum(np.abs((x[k] + .5) % 1 - .5), np.abs((Z + .5) % 1 - .5)); a *= np.where((g < .004) & ~mat, .75, 1)[:, None]; c[k] = a
    k = t == 101
    if k.any(): a = c[k]; y = p[k, 1]; a[(y > 2.92) & (y < 3.05)] = R.hot; a *= np.where(np.abs((x[k] % 1.06) - .53) > .525, .5, 1)[:, None]; c[k] = a
    k = t == 102
    if k.any(): a = c[k]; y = p[k, 1]; a[(y > 1.55) & (y < 1.70)] = R.hot; a[y < 1.0] *= .55; a *= np.where((z[k] % 1.2) < .012, .4, 1)[:, None]; c[k] = a
    k = t == 104
    if k.any(): a = c[k]; y = p[k, 1]; a *= np.where((np.abs((y % .85) - .02) < .008) | (np.abs(((x[k] + z[k]) % .325) - .01) < .006), .35, 1)[:, None]; c[k] = a
    k = t == 103
    if k.any(): a = c[k]; y = p[k, 1]; a *= np.where((np.abs((y % .225) - .02) < .007) | (np.abs(((x[k] + z[k]) % .62) - .01) < .006), .35, 1)[:, None]; a[(np.abs((y % .225) - .18) < .008) & (np.abs(((x[k] + z[k]) % .62) - .31) < .10)] = .40; c[k] = a
    return c

def light(R, o, d, r, depth=0, seen=True, first=None, even=None):
    """radiance coming along the rays"""
    out = np.zeros((len(o), 3)); i = R.first(o, d) if first is None else first; miss = i < 0; up = np.clip(d[miss, 1:2], 0, 1); out[miss] = np.where(d[miss, 1:2] > 0, .75 * (1 - up * .3) * np.array([.86, .94, 1.05]), .1); h = np.flatnonzero(~miss)
    if not len(h): return out
    i = i[h]; o, d = o[h], d[h]; a, f = R.v[i, 0], R.f[i]; dn = (d * f).sum(1); t = ((a - o) * f).sum(1) / np.where(np.abs(dn) < 1e-9, 1e-9, dn); p = o + d * t[:, None]; e1, e2, w = R.v[i, 1] - a, R.v[i, 2] - a, p - a; d11, d12, d22, d31, d32 = [(x * y).sum(1) for x, y in ((e1, e1), (e1, e2), (e2, e2), (w, e1), (w, e2))]; q = np.maximum(d11 * d22 - d12 * d12, 1e-14)
    b1 = np.clip((d22 * d31 - d12 * d32) / q, 0, 1); b2 = np.clip((d11 * d32 - d12 * d31) / q, 0, 1); b = np.stack([np.clip(1 - b1 - b2, 0, 1), b1, b2], 1)[..., None]; f = np.where(dn[:, None] > 0, -f, f); n = unit((R.n[i] * b).sum(1)); n = np.where((n * f).sum(1, keepdims=True) < 0, -n, n); n = np.where((n * d).sum(1, keepdims=True) > -.02, f, n)
    alb = colour(R, i, p, (R.c[i] * b).sum(1)); m = R.m[i]; L = np.zeros((len(i), 3)); scr = (m[:, 2] > 1) & (m[:, 2] < 5); start = p + f * 1.5e-3
    if seen: L[m[:, 2] > 5] = m[m[:, 2] > 5, 2:3] * [1, .985, .95]
    for s in np.flatnonzero(np.bincount((m[scr, 3] // 10).astype(int), minlength=1)) if scr.any() else []: k = scr & ((m[:, 3] // 10).astype(int) == s); x, y, W, H = R.shown[s]; pic = R.pics[int(m[k, 3][0]) % 10]; L[k] = pic[np.clip((1 - (p[k, 1] - y) / H) * 72, 0, 71).astype(int), np.clip((p[k, 0] - x) / W * 128, 0, 127).astype(int)] * m[k, 2:3]
    k = np.flatnonzero(m[:, 2] < 1)
    j = R.lamps[np.minimum(np.searchsorted(R.pick, r.random(len(k)) if even is None else even[h][k]), len(R.lamps) - 1)]; u, v = r.random((2, len(k), 1)); s = np.sqrt(u); g = R.v[j, 0] * (1 - s) + R.v[j, 1] * s * (1 - v) + R.v[j, 2] * s * v; l = g - start[k]; rr = (l * l).sum(1); l /= np.sqrt(rr)[:, None]; cos = (n[k] * l).sum(1) * ((f[k] * l).sum(1) > 0); cl = np.abs((R.f[j] * l).sum(1)); ok = np.flatnonzero((cos > 0) & (cl > 1e-3))
    hit = R.first(start[k][ok], l[ok]); ok = ok[(hit >= 0) & (R.m[hit, 2] > 5)]; add = np.zeros((len(k), 3)); add[ok] = (cos[ok] * cl[ok] * R.area / np.maximum(rr[ok], .02))[:, None] / np.pi * R.m[j[ok], 2:3]; L[k] += alb[k] * np.minimum(add, 6)
    if depth < 2:
        z = r.random((2, len(k))); s = np.sqrt(z[0]); a = z[1] * 2 * np.pi; t = unit(np.cross(np.where(np.abs(n[k, 1:2]) < .9, [[0, 1., 0]], [[1., 0, 0]]), n[k])); w = unit(t * (s * np.cos(a))[:, None] + np.cross(n[k], t) * (s * np.sin(a))[:, None] + n[k] * np.sqrt(1 - z[0])[:, None]); L[k] += alb[k] * light(R, start[k], w, r, depth + 1, False)
    else: L[k] += alb[k] * .18
    if depth == 0:
        g = np.flatnonzero((m[:, 0] > .02) & (m[:, 2] < 1)); c = np.clip(-(d[g] * n[g]).sum(1), 0, 1); w = unit(d[g] + 2 * c[:, None] * n[g] + r.normal(0, 1, (len(g), 3)) * m[g, 1:2] * .5); up = (w * f[g]).sum(1) > .01; g, w, c = g[up], w[up], c[up]; F = m[g, 0] + (1 - m[g, 0]) * (1 - c) ** 5; L[g] += np.minimum(light(R, start[g], w, r, 2, True), 9) * F[:, None]
    out[h] = L; return out

def plan(r, folk, team):
    """who stands where: crouching beside the car, at work, watching; the last ones right at the back"""
    spots = dict(crouch=[(1.72, 2.5), (4.28, 2.4)], work=[(1.42, 3.5), (4.60, 3.4)], crew=[(1.58, 4.3), (4.44, 4.2)], back=[(1.75, 7.1), (4.2, 7.2), (3.05, 7.3), (2.4, 7.2)]); used, out = set(), []; _, _, _, shirts, legs = TEAM[team]
    for kind, n in (('crouch', 1), ('work', r.randint(0, 2)), ('crew', r.randint(1, 3)), ('back', r.randint(1, 3))):
        q = spots[kind]; r.shuffle(q)
        for x, z in q[:n]:
            men = [q for q in folk['crew' if kind == 'back' else kind] if q[0] != 'Male_Adult_01']; k = r.randint(len(men))                            # nobody works in shorts
            while men[k][0] in used: k = r.randint(len(men))
            used.add(men[k][0]); a = kit.dress(*men[k], shirts[r.randint(len(shirts))], legs); out.append((x + r.uniform(-.08, .08), z, a[:, ::-1] if r.random() < .5 else a))
    return sorted(out, key=lambda q: -q[1])
def stand(size, eye, x, z, a):
    """one of them as seen from there, on nothing"""
    s = -eye[2] / (z - eye[2]); sx, sy = N / 6 * s / kit.P0, N / 4.5 * s / kit.P0; p = np.dstack([a[..., :3] ** 2.2 * a[..., 3:], a[..., 3]]); p = cv2.resize(p, None, fx=sx, fy=sy, interpolation=cv2.INTER_AREA); p[..., :3] *= .80 if z < 6 else .66
    cx, fy = (eye[0] + (x - eye[0]) * s) * N / 6, N - (eye[1] - eye[1] * s) * N / 4.5; x0 = int(round(cx - p.shape[1] / 2)); y1 = int(round(fy + .05 * kit.P0 * sy)); y0 = y1 - p.shape[0]; ys, xs = slice(max(0, y0), min(N, y1)), slice(max(0, x0), min(N, x0 + p.shape[1])); out = np.zeros((N, N, 4)); out[ys, xs] = p[ys.start - y0:ys.stop - y0, xs.start - x0:xs.stop - x0]; return out

def calm(img, al, no, Z, keep):
    """takes out the grain of the rays: averages the light, not the colours, over neighbours on the same surface, in wider and wider steps"""
    al = np.maximum(al, .03); e = (img / al).astype(np.float32); al = al.astype(np.float32); no = no.astype(np.float32); z = Z.astype(np.float32); w5 = [1 / 16, 1 / 4, 3 / 8, 1 / 4, 1 / 16]
    for step in (1, 2, 4, 8):
        lum = cv2.GaussianBlur(e.mean(2), (0, 0), 1.5 * step); s, tot = np.zeros_like(e), np.zeros(z.shape, np.float32)
        for a in range(-2, 3):
            for b in range(-2, 3):
                go = lambda q: np.roll(q, (a * step, b * step), (0, 1)); w = w5[a + 2] * w5[b + 2] * np.clip((no * go(no)).sum(2) * 6 - 5, 0, 1) * np.exp(-np.abs(z - go(z)) / (.02 + .05 * step)) * np.exp(-np.abs(al - go(al)).sum(2) / .15) * np.exp(-np.abs(lum - go(lum)) / (.30 * lum + .02)); s += go(e) * w[..., None]; tot += w
        e = s / np.maximum(tot, 1e-6)[..., None]
    return np.where(keep[..., None], img, e * al)

def shoot(R, eye, near, r, passes):
    """what the camera sees: the bare room, or only what stands near the door. Light, how much of a pixel it covers, places, floor"""
    yy, xx = np.mgrid[0:N, 0:N]; Y, X = np.nonzero((xx + .5 > X0 * N / 6) & (xx + .5 < X1 * N / 6) & (yy + .5 > N - TOP * N / 4.5)); acc, tot, base = np.zeros((len(X), 3)), np.zeros(len(X)), r.random(len(X)); P, al, no = np.zeros((3, N, N, 3)); Z = np.full((N, N), 99.); bright, flr = np.zeros((2, N, N), bool)
    for k in range(passes + 1):
        j = r.random((2, len(X))) if k else np.full((2, len(X)), .5); g = np.stack([(X + j[0]) * 6 / N, (N - Y - j[1]) * 4.5 / N, np.zeros(len(X))], 1); d = unit(g - eye); o = np.broadcast_to(eye, d.shape) + d * (np.linalg.norm(g - eye, axis=1) - .02)[:, None]; i = R.first(o, d) if near else R.behind(o, d); w = np.flatnonzero((i >= 0) & (R.q[i] if near else True))
        if k:
            for w in np.array_split(w, 5): acc[w] += np.minimum(light(R, o[w], d[w], r, first=i[w], even=(base[w] + k * .61803) % 1), 4); tot[w] += 1
            continue
        i, a, b, e = i[w], Y[w], X[w], d[w]; f = R.f[i]; t = ((R.v[i, 0] - o[w]) * f).sum(1) / (e * f).sum(1); p = o[w] + e * t[:, None]; P[a, b] = p; Z[a, b] = p[:, 2]; flr[a, b] = R.m[i, 3] == 100; al[a, b] = colour(R, i, p, R.c[i].mean(1)); no[a, b] = f * -np.sign((f * e).sum(1))[:, None]; bright[a, b] = R.m[i, 2] > 0
    img = np.zeros((N, N, 3)); img[Y, X] = acc / np.maximum(tot, 1)[:, None]; cover = np.zeros((N, N)); cover[Y, X] = tot / passes; return calm(img, al, no, Z, bright | (Z > 90)), cover, P, Z, flr

def garage(team, passes=8):
    """the room (N, N, 3) and what stands near the door (N, N, 4)"""
    r = np.random.default_rng(100 + ORDER.index(team)); q = np.random.RandomState(100 + ORDER.index(team)); R = build(team, q); men = plan(q, kit.people(), team)
    room, _, P, Z, flr = shoot(R, EYE, False, r, passes)
    for x, z, a in men: d = np.hypot((P[..., 0] - x) / .30, (P[..., 2] - z) / .30); room *= np.where(flr, 1 - .55 * np.exp(-d * d), 1)[..., None]                          # shadows at their feet
    for x, z, a in men:
        if z > 6: p = stand(N, EYE, x, z, a); room = room * (1 - p[..., 3:]) + p[..., :3]
    img, cover, _, Z, _ = shoot(R, FAR, True, r, passes); car = np.dstack([img * cover[..., None], cover]); back = np.zeros((N, N, 4)); front = np.zeros((N, N, 4))
    for x, z, a in men:
        if z < 6: p = stand(N, FAR, x, z, a); hid = (Z < z)[..., None]; back = np.where(hid, p + back * (1 - p[..., 3:]), back); front = np.where(hid, front, p + front * (1 - p[..., 3:]))
    m = car + back * (1 - car[..., 3:]); m = front + m * (1 - front[..., 3:]); y = np.clip(np.arange(N), int(N - TOP * N / 4.5) + 3, N - 1); x = np.clip(np.arange(N), int(X0 * N / 6) + 3, int(X1 * N / 6) - 3); return (np.clip(room, 0, 1) ** (1 / 2.2))[y][:, x], m      # the edges of the room go on behind the wall

def shutter():
    """a garage nobody uses: the door is down"""
    y = (N - np.arange(N) - .5) * 4.5 / N; x = (np.arange(N) + .5) * 6 / N; k = (y % .11) / .11; a = np.repeat((.50 + .16 * np.sin(k * np.pi) - .22 * (k < .08))[:, None], N, 1); a *= .93 + .1 * kit.noise(N, N, 9, 5); a[y < .12] *= .55; return np.repeat(a[..., None], 3, 2).astype(np.float32) * np.float32([.97, 1, 1.03])

def stands():
    """the engineers on the pit wall: four of each team sit side by side with their headsets on"""
    r = np.random.RandomState(5); sit = [q for q in kit.people()['sit'] if q[0] not in ('Female_Adult_12', 'Male_Adult_01', 'Male_Adult_05')]; W, H, px = 342, 128, 2048 / 6 / 3.8; out = np.zeros((H * 2, 2048, 4), np.float32)
    for k, t in enumerate(ORDER):
        last = set()
        for j in range(4):
            i = r.randint(len(sit))
            while sit[i][0] in last: i = r.randint(len(sit))
            last.add(sit[i][0]); a = kit.dress(*sit[i], TEAM[t][3][r.randint(len(TEAM[t][3]))], TEAM[t][4]); a = np.ascontiguousarray(a[:, ::-1] if r.rand() < .5 else a); o = a[..., 3] > .5; top = int(np.flatnonzero(o.any(1))[0]); e = np.flatnonzero(o[top + int(.11 * kit.P0)]); cx, w = int(e.mean()), (e[-1] - e[0]) / 2; y = top + int(.115 * kit.P0)
            for s in (-1, 1): cv2.ellipse(a, (int(cx + s * (w - 1)), y + 4), (8, 11), 0, 0, 360, (.05, .052, .058, 1.), -1, cv2.LINE_AA)
            cv2.ellipse(a, (cx, y), (int(w + 1), y - top + 3), 0, 180, 360, (.05, .052, .058, 1.), 5, cv2.LINE_AA); s = px / kit.P0; p = np.dstack([a[..., :3] * a[..., 3:], a[..., 3]]); p = cv2.resize(p, None, fx=s, fy=(H / 1.5) / kit.P0, interpolation=cv2.INTER_AREA)
            x0 = int(round((k % 6) * 2048 / 6 + (.49 + j * .94) * px - p.shape[1] / 2)); y1 = (k // 6 + 1) * H + int(.05 * H / 1.5); y0 = y1 - p.shape[0]; b = (k // 6 + 1) * H; p = p[:p.shape[0] - (y1 - b)]; lo, hi = max(0, x0), min(2048, x0 + p.shape[1]); p = p[max(0, (k // 6) * H - y0):, lo - x0:hi - x0]; box = np.s_[b - len(p):b, lo:hi]; out[box] = p + out[box] * (1 - p[..., 3:])
    al = kit.people()['crew']                                                      # the last picture: marshals in overalls, from the knees up
    for j, who in enumerate(('Male_Adult_06', 'Male_Adult_08', 'Male_Adult_17', 'Male_Adult_05')):
        q = [q for q in al if q[0] == who]; q = q[(j * 2 + 1) % len(q)]; a = kit.dress(*q, '#e8641a', '#e8641a'); tall, cloth = q[2][..., 2] * 2, q[2][..., 0]
        for y in (1.20, .52): m = (np.abs(tall - y) < .03) * np.clip(cloth * 2 - 1, 0, 1) * (a[..., 3] > .5); a[..., :3] = a[..., :3] * (1 - m[..., None]) + .80 * m[..., None]
        s = px / kit.P0; p = np.dstack([a[..., :3] * a[..., 3:], a[..., 3]]); p = cv2.resize(p, None, fx=s, fy=(H / 1.5) / kit.P0, interpolation=cv2.INTER_AREA); x0 = int(round(5 * 2048 / 6 + (.49 + j * .94) * px - p.shape[1] / 2)); y1 = 2 * H + int((.42 + .05) * H / 1.5); y0 = y1 - p.shape[0]; p = p[max(0, H - y0):p.shape[0] - (y1 - 2 * H)]; lo, hi = max(0, x0), min(2048, x0 + p.shape[1]); p = p[:, lo - x0:hi - x0]; box = np.s_[2 * H - len(p):2 * H, lo:hi]; out[box] = p + out[box] * (1 - p[..., 3:])
    a = out[..., 3:]; far = sum(cv2.GaussianBlur(out, (0, 0), s) * w for s, w in ((2, 1), (12, .05), (50, .002))); kit.save('crew', np.where(a > .02, out[..., :3] / np.maximum(a, .02), far[..., :3] / np.maximum(far[..., 3:], 1e-5)), a[..., 0])

def job(t): t0 = time.time(); a = garage(t); print(f'{t} {time.time() - t0:.0f} s', flush=True); return a

if __name__ == '__main__':
    only = sys.argv[1:]
    if not only or 'stands' in only: stands(); only = [q for q in only if q != 'stands']
    if 'stands' in sys.argv: sys.exit()
    with ProcessPoolExecutor(int(os.environ.get('JOBS', 4))) as ex: A = list(ex.map(job, only or ORDER))
    if only:
        os.makedirs('Tools/work', exist_ok=True)
        for t, (a, m) in zip(only, A): b = (m[..., :3] + .2 * (1 - m[..., 3:])); cv2.imwrite(f'Tools/work/garage_{t}.jpg', (cv2.resize(np.hstack([a, np.clip(b, 0, 1) ** (1 / 2.2)]), (1600, 600), interpolation=cv2.INTER_AREA)[..., ::-1] * 255).astype(np.uint8), [1, 93])
        sys.exit()
    lit = np.zeros((N * 3, N * 4, 3), np.float32); men = np.zeros((N * 3, N * 4, 4), np.float32); day = np.zeros_like(men); yy, xx = np.mgrid[0:N, 0:N]; X, Y = (xx + .5) * 6 / N, (N - yy - .5) * 4.5 / N; hole = (X > X0) & (X < X1) & (Y < TOP); wall = np.where((Y > 3.50) & (Y < 3.62), .38, .86)[..., None] * np.ones(3) * (.95 + .08 * kit.noise(N, N, 12, 9))[..., None]
    for k in range(12):
        c, w = k % 4 * N, k // 4 * N; box = np.s_[w:w + N, c:c + N]
        if k < len(A): lit[box], men[box] = A[k]; day[box] = np.dstack([np.where(hole[..., None], .3, wall), ~hole])
        else: day[box] = np.dstack([np.where(hole[..., None], shutter(), wall), np.ones((N, N))])
    fit = lambda a, w, h: cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA); men = fit(men, 2048, 1024); a = men[..., 3:]; far = sum(cv2.GaussianBlur(men, (0, 0), s) * w for s, w in ((3, 1), (12, .05), (60, .002))); c = np.where(a > .02, men[..., :3] / np.maximum(a, .02), far[..., :3] / np.maximum(far[..., 3:], 1e-5))       # the colours go on past the outlines
    kit.save('garage_lit', fit(lit, 2048, 1024), jpg=True); kit.save('garage_men', np.clip(c, 0, 1) ** (1 / 2.2), a[..., 0]); day = fit(day, 1024, 512); kit.save('garage', day[..., :3], day[..., 3])
