"""The TV cameras of the replays. Finds places beside the road from which nothing hides the cars, plans which camera films which stretch, and writes both into the circuit files.
Run it after exporting a circuit:  python Tools/tvcams.py [circuit ...]     (--check only reports how much of the road is hidden)"""
import gzip, json, sys, os, glob
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); DIR = os.environ.get('CIRCUITS') or os.path.join(HERE, '..', 'Assets', 'Resources', 'circuits')
SEE_THROUGH = ('fence', 'tree', 'water', 'cloud')

def load(path):
    b = gzip.decompress(open(path, 'rb').read()); n = int.from_bytes(b[:4], 'little'); return json.loads(b[4:4 + n]), b[4 + n:]

def triangles(d, raw):
    out = []
    for m in d['meshes']:
        if d['mats'][m['m']]['kind'].startswith(SEE_THROUGH): continue
        v = np.frombuffer(raw, np.float32, m['vn'] * 8, m['vo']).reshape(-1, 8)[:, :3]; i = np.frombuffer(raw, np.uint32 if m['big'] else np.uint16, m['in'], m['io']).astype(np.int64); out.append(v[i].reshape(-1, 3, 3))
    return np.concatenate(out).astype(np.float32)

class Rays:
    """triangles sorted into squares on the map, so that a ray only meets those along its way"""
    def __init__(s, t, cell=24.):
        s.a, s.e1, s.e2, s.cell = t[:, 0], t[:, 1] - t[:, 0], t[:, 2] - t[:, 0], cell; lo = t.min(1)[:, [0, 2]]; hi = t.max(1)[:, [0, 2]]; s.o = lo.min(0); s.w = int((hi[:, 0].max() - s.o[0]) // cell) + 2
        A, B = ((lo - s.o) // cell).astype(int), ((hi - s.o) // cell).astype(int); s.wide = np.nonzero(((B - A) > 12).any(1))[0]; keep = np.nonzero(~((B - A) > 12).any(1))[0]; ks, ids = [], []
        for dx in range(13):
            for dz in range(13):
                q = keep[(A[keep, 0] + dx <= B[keep, 0]) & (A[keep, 1] + dz <= B[keep, 1])]
                if len(q): ks.append((A[q, 1] + dz) * s.w + A[q, 0] + dx); ids.append(q)
        k = np.concatenate(ks); i = np.concatenate(ids); o = np.argsort(k, kind='stable'); s.k, s.i = k[o], i[o]
    def blocked(s, p, q):
        d = q - p; n = int(np.hypot(d[0], d[2]) / (s.cell * .4)) + 2; c = ((p[[0, 2]] + np.linspace(0, 1, n)[:, None] * d[[0, 2]] - s.o) // s.cell).astype(int); ids = [s.wide]
        for key in set((c[:, 1] * s.w + c[:, 0]).tolist()): a, b = np.searchsorted(s.k, [key, key + 1]); ids.append(s.i[a:b])
        i = np.concatenate(ids); a, e1, e2 = s.a[i], s.e1[i], s.e2[i]; h = np.cross(d, e2); det = (e1 * h).sum(1); ok = np.abs(det) > 1e-9; f = np.where(ok, 1 / np.where(ok, det, 1), 0); r = p - a; u = f * (r * h).sum(1); w = np.cross(r, e1); v = f * (w * d).sum(1); t = f * (e2 * w).sum(1)
        return bool((ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > .004) & (t < .985)).any())

def line(d, raw): L = d['line']; return {k: np.frombuffer(raw, np.float32, L[k]['n'], L[k]['o']) for k in ('px', 'pz', 'nx', 'nz', 'tx', 'tz', 'ty', 'pe', 'wall', 'wall0', 'wall1')}

STEP = 3; BEFORE, AFTER = 230, 130          # every third point of the road; a camera films from 230 m before it to 130 m behind it
HIDE, CUT = 1., 4.                          # what a hidden point and a cut cost in the plan

UP = np.array([0, 1.3, 0], np.float32)

class Circuit:
    def __init__(s, id):
        s.id = id; s.path = os.path.join(DIR, id + '.bytes'); s.d, s.raw = load(s.path); s.l = line(s.d, s.raw); s.N = s.d['N']; s.ds = s.d['ds']; s.R = Rays(triangles(s.d, s.raw)); s.pts = np.arange(0, s.N, STEP); s.cams = []; l = s.l
        s.car = np.stack([-l['px'], l['ty'] + .7, l['pz']], 1).astype(np.float32)
    def place(s, i, side, out, up):
        """a camera beside road point i: `out` metres behind the barrier (or a little in front of it), `up` metres above the road"""
        l = s.l; i %= s.N; w = min(l['wall'][i], l['wall0' if side > 0 else 'wall1'][i]) + out; return i, np.array([l['px'][i] + l['nx'][i] * side * w, l['pe'][i] + up, l['pz'][i] + l['nz'][i] * side * w])
    def free(s, pos, i):
        """not over another part of the road, and not beside the start lights"""
        if i * s.ds < 25 or (s.N - i) * s.ds < 45: return False
        d = np.hypot(s.l['px'] - pos[0], s.l['pz'] - pos[2]); return d.min() > s.d['halfW'] + .4
    def add(s, i, pos):
        """the cost of filming each point of the road with this camera: hidden, too far, or driving away from it"""
        rel = (s.pts - i + s.N / 2) % s.N - s.N / 2; m = rel * s.ds; ok = np.nonzero((m > -BEFORE) & (m < AFTER))[0]; c = np.full(len(s.pts), 9., np.float32); eye = np.array([-pos[0], pos[1], pos[2]], np.float32); hid = np.zeros(len(s.pts), bool)
        side = np.zeros(len(s.pts), np.float32)
        for k in ok:
            at = s.car[s.pts[k]]; hid[k] = s.R.blocked(eye, at)
            if not hid[k] and k % 2 == 0: d = at - eye; r = np.array([d[2], 0, -d[0]], np.float32); r *= 6 / max(1e-3, float(np.hypot(r[0], r[2]))); side[k:k + 2] = .45 * (s.R.blocked(eye, at + r + UP) + s.R.blocked(eye, at - r + UP))      # a wall just in front of the lens spoils the picture too
        far = np.linalg.norm(s.car[s.pts[ok]] - eye, axis=1); c[ok] = .5 * np.where(m[ok] < 0, m[ok] / BEFORE, m[ok] / AFTER) ** 2 + .25 * np.clip(9 - far, 0, 9) / 9 + HIDE * hid[ok] + side[ok]; s.cams.append((i, pos, c, hid)); return c
    def plan(s):
        C = np.stack([c[2] for c in s.cams], 1); M, K = C.shape; best = C[0].copy(); back = np.zeros((M, K), int)
        for q in range(1, M): j = best.argmin(); stay = best <= best[j] + CUT; back[q] = np.where(stay, np.arange(K), j); best = np.where(stay, best, best[j] + CUT) + C[q]
        out = np.zeros(M, int); out[-1] = best.argmin()
        for q in range(M - 1, 0, -1): out[q - 1] = back[q, out[q]]
        return out
    def hidden(s, plan): return np.array([s.cams[c][3][q] or s.cams[c][2][q] >= 9 for q, c in enumerate(plan)])

def make(id):
    s = Circuit(id); step = max(20, round(220 / s.ds)); n = 0
    for i in range(12, s.N, step):
        for side in ((1, -1) if n % 2 else (-1, 1)):
            j, p = s.place(i, side, 2.5, 6 + n % 3 * 3)
            if s.free(p, j): s.add(j, p); break
        n += 1
    first = s.hidden(s.plan()).mean()
    for turn in range(3):                       # where the road is still hidden, try many places round about and keep the ones that see most
        bad = np.nonzero(s.hidden(s.plan()))[0]
        if len(bad) < 3: break
        for run in np.split(bad, np.nonzero(np.diff(bad) > 6)[0] + 1):
            if len(run) < 3: continue
            mid = s.pts[run[len(run) // 2]]; trial = []
            for di in range(-90, 100, 18):
                for side in (1, -1):
                    for out, up in ((2.5, 6), (2.5, 11), (-.4, 4.2), (1.2, 16)) if turn < 2 else ((-.5, 3.4), (-.3, 5.2), (6, 9), (4, 22)):
                        i, p = s.place(int(mid + di / s.ds), side, out, up)
                        if not s.free(p, i): continue
                        c = s.add(i, p); trial.append((np.minimum(c[run], 1.5).sum() + .02 * c.clip(0, 1.2).sum(), len(s.cams) - 1))
            keep = {k for _, k in sorted(trial)[:2]}; s.cams = [c for k, c in enumerate(s.cams) if k not in {t[1] for t in trial} or k in keep]
    plan = s.plan(); used = sorted(set(plan.tolist())); name = {c: k for k, c in enumerate(used)}; cuts = []
    for q, c in enumerate(plan):
        if q == 0 or c != plan[q - 1]: cuts += [int(s.pts[q]), name[c]]
    s.d['tv'] = [round(float(x), 2) for c in used for x in s.cams[c][1]]; s.d['cuts'] = cuts; j = json.dumps(s.d, separators=(',', ':'), ensure_ascii=False).encode(); pad = (-(4 + len(j))) % 4; j += b' ' * pad
    with open(s.path, 'wb') as f: f.write(gzip.compress(len(j).to_bytes(4, 'little') + j + s.raw, 9, mtime=0))
    print(f"{id}: hidden {100 * first:.0f}% -> {100 * s.hidden(plan).mean():.1f}%, {len(used)} cameras, {len(cuts) // 2} cuts, shortest shot {min(np.diff(cuts[::2] + [s.N])) * s.ds:.0f} m", flush=True)

def check(id):
    s = Circuit(id); tv = np.array(s.d['tv'], float).reshape(-1, 3); cuts = s.d.get('cuts'); hid = 0
    for q in s.pts:
        k = cuts[max(i for i in range(0, len(cuts), 2) if cuts[i] <= q) + 1] if cuts else int(((s.l['px'][q] - tv[:, 0]) ** 2 + (s.l['pz'][q] - tv[:, 2]) ** 2).argmin()); hid += s.R.blocked(np.array([-tv[k, 0], tv[k, 1], tv[k, 2]], np.float32), s.car[q])
    print(f"{id}: {len(tv)} cameras, {100 * hid / len(s.pts):.1f}% of the road hidden", flush=True)

if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if not x.startswith('--')] or sorted(os.path.basename(p)[:-6] for p in glob.glob(os.path.join(DIR, '*.bytes')))
    for id in a: (check if '--check' in sys.argv else make)(id)
