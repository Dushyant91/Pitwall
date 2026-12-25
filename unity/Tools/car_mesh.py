"""car_mesh.py : step 1 of the app's car. Takes the full model apart (models/f1-2022.glb, "F1 2022 {FREE!!}" by 3dblender_1, CC BY 4.0),
keeps only what can be seen from outside, slims it, unwraps the painted panels and works out how much open sky every point sees.
   python Tools/car_mesh.py [stage ...]      stages: see lod unwrap shade (all when left out). Results in Tools/work/car
Everything is in the app's space: x right, y up, z forward, metres, middle of the wheelbase at 0, tyres on the ground."""
import os, sys, pickle, struct, subprocess, time
import numpy as np, trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector
W = 'Tools/work/car/'; SCALE = 1.09; T0 = time.time()
say = lambda *a: print(f'{time.time()-T0:5.1f}s', *a, flush=True)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

# which named part of the model goes where, and what it is made of
GROUP = {'Cube.006_10': 'fwing', 'Cube.015_26': 'rwing', 'steering_21': 'steer', 'Cylinder.003_22': 'steer', 'Cylinder.004_23': 'steer', 'Cube.012_18': 'steer', 'Cube.014_19': 'steer', 'Cylinder.002_20': 'steer'}
WHEEL = {'Cylinder_4', 'Cylinder.007_36', 'Cylinder.001_14', 'Cylinder.006_35'}
THIN = {'Cube.006_10'}
PAINT = {'Cube_3', 'Cube.009_12', 'Cube.008_13', 'Cube.006_10', 'Cube.015_26', 'Cube.017_28', 'Cube.047_34', 'Cube.005_9'}          # nose and tub, sidepods, engine cover, wings, wing pillar, mirrors, halo

def full():
    """the downloaded model as it is: object, part, points, triangles, directions, colour, roughness, metalness"""
    cache = 'Tools/work/car_full.pkl'
    if not os.path.exists(cache):
        import trimesh; sc = trimesh.load('../models/f1-2022.glb'); L = []; os.makedirs(W, exist_ok=True)
        for name in sc.graph.nodes_geometry:
            M, g = sc.graph[name]; m = sc.geometry[g]; c = getattr(m.visual, 'material', None); some = lambda x, d: d if x is None else x
            L.append((name, sc.graph.transforms.parents.get(name, ''), trimesh.transform_points(m.vertices, M).astype(np.float32), np.asarray(m.faces, np.int32), np.asarray(m.vertex_normals @ np.linalg.inv(M[:3, :3]), np.float32),
                      np.array(c.baseColorFactor[:3]) / 255. if c is not None and c.baseColorFactor is not None else np.ones(3) * .5, float(some(getattr(c, 'roughnessFactor', None), 1)), float(some(getattr(c, 'metallicFactor', None), 1))))
        pickle.dump(L, open(cache, 'wb'))
    return pickle.load(open(cache, 'rb'))
def load():
    L = full(); wh = [v for n, p, v, *_ in L if p in WHEEL]; lo = np.min([v.min(0) for v in wh], 0); hi = np.max([v.max(0) for v in wh], 0); mid = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
    names = sorted({p for n, p, *_ in L}); out = []
    for n, p, v, f, nn, c, r, m in L:
        v = (v - mid) * SCALE * [-1, 1, 1]; nn = unit(nn * [-1, 1, 1]); f = f[:, [0, 2, 1]]; out.append(dict(obj=n, part=p, v=v, n=nn, f=f, c=c, r=r, m=m))
    return out

def rays(n):                      # evenly spread directions
    i = np.arange(n) + .5; y = 1 - 2 * i / n; a = np.pi * (1 + 5 ** .5) * i; r = np.sqrt(1 - y * y); return np.stack([np.cos(a) * r, y, np.sin(a) * r], 1)

def see():
    """keeps each side of each triangle only if some ray leaves it for the open air. The result can be drawn one-sided"""
    P = load(); V = np.vstack([p['v'] for p in P]); base = np.cumsum([0] + [len(p['v']) for p in P]); F = np.vstack([p['f'] + b for p, b in zip(P, base)]); part = np.repeat(np.arange(len(P)), [len(p['f']) for p in P]); wheel = np.array([p['part'] in WHEEL for p in P])[part]
    scene = trimesh.Trimesh(V, F, process=False); R = RayMeshIntersector(scene); fn = scene.face_normals.copy(); mid = V[F].mean(1); D = rays(96); area = scene.area_faces; todo = ~wheel & (area > 1e-10); keep = np.zeros((len(F), 2), bool); ids = np.where(todo)[0]; say('parts', len(P), 'triangles', len(F), 'to test', len(ids))
    e = np.linalg.norm(V[F] - V[F[:, [1, 2, 0]]], axis=2).max(1)
    def seen(tri, s, w):          # is the point w (barycentric) of these triangles in view of the open air?
        nn = fn[tri] * s; o = (V[F[tri]] * np.asarray(w)[None, :, None]).sum(1) + nn * 4e-4; r = np.zeros(len(tri), bool)
        for q in np.array_split(np.arange(len(tri)), max(1, len(tri) // 9000)):
            a, b = np.where(nn[q] @ D.T > .06); d = D[b]; p = o[q][a]; k = np.minimum(d[:, 1], -.02); down = (d[:, 1] < -.02) & (np.abs(p[:, 0] - d[:, 0] / k * p[:, 1]) < .7) & (np.abs(p[:, 2] - d[:, 2] / k * p[:, 1]) < 1.6)      # straight down onto the road under the car: nobody looks from there
            a, d, p = a[~down], d[~down], p[~down]; r[q] = np.bincount(a[~R.intersects_any(p, d)], minlength=len(q)) >= 1
        return r
    # the middle first, then, for what still looks hidden, points out towards the corners and along the edges: long triangles are often half covered
    W3 = [(1/3, 1/3, 1/3)] + [tuple(np.roll(q, i)) for q in ((.90, .05, .05), (.48, .48, .04), (.70, .15, .15), (.74, .23, .03), (.74, .03, .23)) for i in range(3)]
    for side, s in enumerate((1, -1)):
        for i, w in enumerate(W3): left = ids[~keep[ids, side] & ((e[ids] > .012) | (i < 1))]; keep[left, side] = seen(left, s, w)
        if side == 0: keep[np.isin(part, [k for k, p in enumerate(P) if p['part'] in THIN]), 0] = True            # wings are thin sheets: keep both faces whole
        say('side', side, 'seen', keep[:, side].sum())
    out = []
    for k, p in enumerate(P):
        if p['part'] in WHEEL: continue
        q = np.where(part == k)[0]; f = p['f']; vis = keep[q]
        # do the point normals agree with the way round the triangles run?
        agree = np.sum(np.sum(fn[q] * p['n'][f].mean(1), 1) * area[q]) >= 0; nn = p['n'] if agree else -p['n']; vs, ns, fs, at = [], [], [], 0
        for side in (0, 1):
            g = f[vis[:, side]]
            if not len(g): continue
            u, inv = np.unique(g, return_inverse=True); g = inv.reshape(-1, 3); g = g if side == 0 else g[:, [0, 2, 1]]; vs.append(p['v'][u]); ns.append(nn[u] * (1 if side == 0 else -1)); fs.append(g + at); at += len(u)
        if at: out.append(dict(p, v=np.vstack(vs), n=np.vstack(ns), f=np.vstack(fs)))
    say('left', sum(len(p['f']) for p in out)); pickle.dump(out, open(W + 'seen.pkl', 'wb'))

def slim(v, att, wt, f, want, err, flags, lock=None):
    head = struct.pack('<5If', len(v), f.size, att.shape[1], int(want) * 3, flags, err); a, b = W + f'in{os.getpid()}.bin', W + f'out{os.getpid()}.bin'
    with open(a, 'wb') as h: h.write(head); [h.write(np.ascontiguousarray(x, t).tobytes()) for x, t in ((v, '<f4'), (att, '<f4'), (wt, '<f4'), (np.zeros(len(v)) if lock is None else lock, '<u4'), (f, '<u4'))]
    r = subprocess.run(['node', 'Tools/car_simplify.mjs', 'Tools/src/meshopt/package', a, b], capture_output=True, text=True); assert r.returncode == 0, r.stderr[-800:]; g = np.fromfile(b, '<u4').reshape(-1, 3).astype(np.int64); os.remove(a); os.remove(b); return g, r.stdout.strip()

def weld(v, att, f):
    key = np.round(np.hstack([v * 20000, att * 60]).astype(np.float64)).astype(np.int64); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); f = inv.reshape(-1)[f]; f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]; return v[first], att[first], f
def tidy(v, att, f): u, inv = np.unique(f, return_inverse=True); return v[u], att[u], inv.reshape(-1, 3)

def smooth(p, crease=42):
    """new point normals: smooth across the surface, sharp where two faces meet at more than `crease` degrees"""
    v, f = p['v'], p['f']; _, first, inv = np.unique(np.round(v * 20000).astype(np.int64), axis=0, return_index=True, return_inverse=True); v = v[first]; f = inv.reshape(-1)[f]; f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); un = unit(fn); by = [[] for _ in v]; [by[a].append(i) for i, t in enumerate(f) for a in t]; c = np.cos(np.radians(crease)); nn = np.zeros((len(f), 3, 3))
    for i, t in enumerate(f):
        for k, a in enumerate(t): q = by[a]; nn[i, k] = fn[q][un[q] @ un[i] > c].sum(0)
    return dict(p, v=v[f].reshape(-1, 3), n=unit(nn.reshape(-1, 3)), f=np.arange(len(f) * 3).reshape(-1, 3))
def lod():
    """level 0: the player's car"""
    P = pickle.load(open(W + 'seen.pkl', 'rb')); out = []; ERR = {'Cube.005_9': .0011, 'Cube.017_28': .0012, 'Cube.010_16': .0009, 'Cube.006_10': 1e-6}
    for p in P:
        if p['part'] in THIN: p = smooth(p, 50); p['v'] = p['v'] + p['n'] * .0028          # a sheet without thickness: move its two faces apart
        if p['part'] == 'Cube.017_28': p = smooth(p)
        v, n, f = weld(p['v'], p['n'], p['f']); g, msg = slim(v, n, [.12] * 3, f, min(60, len(f)), ERR.get(p['part'], .0007), 4 | 8); v, n, g = tidy(v, n, g); out.append(dict(p, v=v, n=unit(n), f=g))
        if len(f) > 2500: say(p['obj'], p['part'], msg)
    say('level 0:', sum(len(p['f']) for p in out)); pickle.dump(out, open(W + 'lod0.pkl', 'wb'))

ORDER = ['Cube_3', 'Cube.009_12', 'Cube.008_13', 'Cube.006_10', 'Cube.015_26', 'Cube.017_28', 'Cube.047_34', 'Cube.005_9']      # the numbers car_paint.py knows them by
def unwrap():
    """lays the painted panels out flat, without overlaps, on one square picture"""
    import xatlas
    P = pickle.load(open(W + 'lod0.pkl', 'rb')); A = [p for p in P if p['part'] in PAINT]; size = {'Cube.005_9': .62, 'Cube.017_28': .6, 'Cube.047_34': .8, 'Cube.006_10': .85, 'Cube.015_26': .95}; base = np.cumsum([0] + [len(p['v']) for p in A])
    v = np.vstack([p['v'] for p in A]); n = np.vstack([p['n'] for p in A]); f = np.vstack([p['f'] + b for p, b in zip(A, base)]); k = np.repeat([ORDER.index(p['part']) for p in A], [len(p['f']) for p in A]); scaled = np.vstack([p['v'] * size.get(p['part'], 1) + [0, i * 50, 0] for i, p in enumerate(A)])
    # what faces the road needs little paint
    at = xatlas.Atlas(); at.add_mesh(scaled.astype(np.float32), f.astype(np.uint32), n.astype(np.float32)); co = xatlas.ChartOptions(); co.max_iterations = 2; co.normal_deviation_weight = 1.2; co.max_cost = 3; po = xatlas.PackOptions(); po.resolution = 2048; po.padding = 5; po.bilinear = True; po.create_image = False
    at.generate(chart_options=co, pack_options=po); m, g, uv = at[0]; say('pieces', at.chart_count, 'atlases', at.atlas_count, 'size', at.width, at.height, 'filled', [round(at.get_utilization(i), 2) for i in range(at.atlas_count)])
    pickle.dump(dict(v=v[m], n=n[m], f=g.astype(np.int64), uv=uv, part=k), open(W + 'atlas.pkl', 'wb'))

if __name__ == '__main__':
    os.makedirs(W, exist_ok=True)
    for s in sys.argv[1:] or ['see', 'lod', 'unwrap', 'shade']: globals()[s]()
