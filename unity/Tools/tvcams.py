"""The TV cameras of the replays. Finds places beside the road from which nothing hides the cars, plans which camera films which stretch, and writes both into the circuit files.
Run it after exporting a circuit:  python Tools/tvcams.py [circuit ...]     (--check only reports how much of the road is hidden, and how
often a house or a wall close to the lens covers more than a quarter of the picture; --mend keeps the cameras a circuit has and only
looks for better places where one of them is blocked)"""
import gzip, json, sys, os, glob
for k in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS'): os.environ.setdefault(k, '1')
from multiprocessing import Pool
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
    def firsts(s, p, Q):
        """how far along each way p -> Q the first thing is, 0 to 1, for all ways of one picture at once; 9: nothing"""
        n = int(max(np.hypot(*(q - p)[[0, 2]]) for q in Q) / (s.cell * .4)) + 2; ids = [s.wide]; keys = set()
        for q in Q: c = ((p[[0, 2]] + np.linspace(0, 1, n)[:, None] * (q - p)[[0, 2]] - s.o) // s.cell).astype(int); keys |= set((c[:, 1] * s.w + c[:, 0]).tolist())
        for key in keys: a, b = np.searchsorted(s.k, [key, key + 1]); ids.append(s.i[a:b])
        i = np.unique(np.concatenate(ids)); a, e1, e2 = s.a[i], s.e1[i], s.e2[i]; r = p - a; w = np.cross(r, e1); e2w = (e2 * w).sum(1); out = []
        for q in Q: d = q - p; h = np.cross(d, e2); det = (e1 * h).sum(1); ok = np.abs(det) > 1e-9; f = np.where(ok, 1 / np.where(ok, det, 1), 0); u = f * (r * h).sum(1); v = f * (w @ d); t = f * e2w; g = ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > .002); out.append(t[g].min() if g.any() else 9.)
        return np.array(out)

def tunnel(d, raw):
    """the lower part of the tunnel's walls, which Town.cs builds on a PC"""
    b = d['line'].get('tunnel'); l = line(d, raw); out = []
    if not b: return np.zeros((0, 3, 3), np.float32)
    on = np.frombuffer(raw, np.uint8, b['n'], b['o'])
    for i in np.nonzero(on)[0]:
        j = (i + 1) % d['N']
        for side in (1, -1):
            a, e = [np.array([-(l['px'][q] + l['nx'][q] * side * (d['halfW'] + 2.46)), l['ty'][q], l['pz'][q] + l['nz'][q] * side * (d['halfW'] + 2.46)]) for q in (i, j)]; up = np.array([0, 1.9, 0]); out += [[a, e, a + up], [e, e + up, a + up]]
    return np.array(out, np.float32).reshape(-1, 3, 3)

def line(d, raw): L = d['line']; return {k: np.frombuffer(raw, np.float32, L[k]['n'], L[k]['o']) for k in ('px', 'pz', 'nx', 'nz', 'tx', 'tz', 'ty', 'pe', 'wall', 'wall0', 'wall1')}

STEP = 3; BEFORE, AFTER = 230, 130          # every third point of the road; a camera films from 230 m before it to 130 m behind it
HIDE, CUT, VEIL = 2.5, 4., 4.               # what a hidden point, a cut and a covered picture cost in the plan
HID = .2                                    # the cars count as hidden when more than this much of them is
SPOILT = 5.                                 # and what every such point costs on top: more than a cut, so that even a short one is worth another camera
MUCH = .25                                  # a picture is spoiled when something close to the lens covers more than this much of it

class Circuit:
    def __init__(s, id):
        s.id = id; s.path = os.path.join(DIR, id + '.bytes'); s.d, s.raw = load(s.path); s.l = line(s.d, s.raw); s.N = s.d['N']; s.ds = s.d['ds']; s.R = Rays(np.concatenate([triangles(s.d, s.raw), tunnel(s.d, s.raw)])); s.pts = np.arange(0, s.N, STEP); s.cams = []; l = s.l
        s.car = np.stack([-l['px'], l['ty'] + .7, l['pz']], 1).astype(np.float32); ahead = np.stack([-l['tx'], 0 * l['tx'], l['tz']], 1); right = np.stack([-l['nx'], 0 * l['nx'], l['nz']], 1); low = np.array([0, -.35, 0])
        s.body = np.stack([s.car + right * side * (s.d['halfW'] - 1) + part for side in (-1, 0, 1) for part in (0, ahead * 2.4 + low)] + [s.car - ahead * 2.2], 1).astype(np.float32)      # a car on the left, in the middle and on the right of the road: cockpit and nose, and one rear wing
    def place(s, i, side, out, up):
        """a camera beside road point i: `out` metres behind the barrier (or a little in front of it), `up` metres above the road"""
        l = s.l; i %= s.N; w = min(l['wall'][i], l['wall0' if side > 0 else 'wall1'][i]) + out; return i, np.array([l['px'][i] + l['nx'][i] * side * w, l['pe'][i] + up, l['pz'][i] + l['nz'][i] * side * w])
    def free(s, pos, i):
        """not over another part of the road, and not beside the start lights"""
        if i * s.ds < 25 or (s.N - i) * s.ds < 45: return False
        d = np.hypot(s.l['px'] - pos[0], s.l['pz'] - pos[2]); return d.min() > s.d['halfW'] + .4
    def veil(s, eye, q, nx=7, ny=4):
        """how much of the picture is covered by something much closer than the car, when this camera films road point q; the lens is that of Race.cs. The ground and barriers in the foreground do not count"""
        to = s.car[q] - eye; far = float(np.linalg.norm(to)); f = to / far; h = np.tan(np.clip(2 * np.arctan(7 / far), np.radians(5), np.radians(55)) / 2); r = np.cross([0, 1, 0], f); r /= max(1e-6, np.linalg.norm(r)); up = np.cross(f, r)
        Q = [(eye + (f + r * x * h * 16 / 9 + up * y * h) * far * .8).astype(np.float32) for y in np.linspace(-.85, .85, ny) for x in np.linspace(-.92, .92, nx)]; t = s.R.firsts(eye, Q); high = eye[1] + (np.array([w[1] for w in Q]) - eye[1]) * t; return float(((t <= 1) & (high > s.l['ty'][q] + 2.2)).mean())
    def lost(s, eye, q):
        """how much of the cars at road point q is hidden, 0 to 1"""
        return float((s.R.firsts(eye, s.body[q]) < .985).mean())
    def film(s, i, pos):
        """the cost of filming each point of the road with a camera at `pos`: hidden, too far, or driving away from it"""
        rel = (s.pts - i + s.N / 2) % s.N - s.N / 2; m = rel * s.ds; ok = np.nonzero((m > -BEFORE) & (m < AFTER))[0]; c = np.full(len(s.pts), 9., np.float32); eye = np.array([-pos[0], pos[1], pos[2]], np.float32); gone = np.zeros(len(s.pts), np.float32)
        for k in ok: gone[k] = s.lost(eye, s.pts[k])
        far = np.linalg.norm(s.car[s.pts[ok]] - eye, axis=1); c[ok] = .5 * np.where(m[ok] < 0, m[ok] / BEFORE, m[ok] / AFTER) ** 2 + .25 * np.clip(9 - far, 0, 9) / 9 + HIDE * gone[ok] + SPOILT * (gone[ok] > HID); return [i, pos, c, gone > HID, np.zeros(len(s.pts), np.float32)]
    def look(s, cam):
        """adds to the cost of a camera what is covered in its pictures"""
        i, pos, c, hid, cov = cam; eye = np.array([-pos[0], pos[1], pos[2]], np.float32)
        for q in np.nonzero((c < 9) & ~hid)[0]: cov[q] = s.veil(eye, s.pts[q]); c[q] += VEIL * max(0, cov[q] - .08) + SPOILT * (cov[q] > MUCH)
        return cam
    def plan(s):
        """which camera films which point; planned over two laps in a row, and the middle of them kept, so that a shot can run on across the line"""
        C = np.stack([c[2] for c in s.cams], 1); M, K = C.shape; C = np.concatenate([C, C]); best = C[0].copy(); back = np.zeros((2 * M, K), int)
        for q in range(1, 2 * M): j = best.argmin(); stay = best <= best[j] + CUT; back[q] = np.where(stay, np.arange(K), j); best = np.where(stay, best, best[j] + CUT) + C[q]
        out = np.zeros(2 * M, int); out[-1] = best.argmin()
        for q in range(2 * M - 1, 0, -1): out[q - 1] = back[q, out[q]]
        h = M // 2; return np.concatenate([out[M:M + h], out[h:M]])
    def hidden(s, plan): return np.array([s.cams[c][3][q] or s.cams[c][2][q] >= 9 for q, c in enumerate(plan)])
    def covered(s, plan): return np.array([s.cams[c][4][q] > MUCH for q, c in enumerate(plan)])

ME = None
def begin(id): global ME; ME = Circuit(id)
def film(a): return ME.film(*a)
def look(cam): return ME.look(cam)

def present(s):
    """the cameras a circuit already has, each with the road point it stands beside"""
    tv = np.array(s.d['tv'], float).reshape(-1, 3); cuts = s.d['cuts'] + [s.N]; out = []
    for k in range(len(tv)):
        own = np.concatenate([np.arange(cuts[q] - int(130 / s.ds), cuts[q + 2] + int(230 / s.ds)) for q in range(0, len(cuts) - 1, 2) if cuts[q + 1] == k]) % s.N
        out.append((int(own[np.hypot(s.l['px'][own] - tv[k, 0], s.l['pz'][own] - tv[k, 2]).argmin()]), tv[k]))
    return out

def make(id, pool, mend=False):
    s = Circuit(id); step = max(20, round(220 / s.ds)); n = 0; first = present(s) if mend else []
    for i in range(12, 0 if mend else s.N, step):
        for side in ((1, -1) if n % 2 else (-1, 1)):
            j, p = s.place(i, side, 2.5, 6 + n % 3 * 3)
            if s.free(p, j): first.append((j, p)); break
        n += 1
    s.cams = pool.map(look, pool.map(film, first, 1), 1)
    if mend:
        c = s.d['cuts']; own = np.array([c[max(i for i in range(0, len(c), 2) if c[i] <= q) + 1] for q in s.pts])
        if not (s.hidden(own) | s.covered(own)).any(): print(f"{id}: nothing to mend", flush=True); return
    p0 = s.plan(); first = s.hidden(p0).mean(), s.covered(p0).mean()
    for turn in range(4):                       # where the road is still hidden or the picture covered, try many places round about and keep the ones that see most
        now = s.plan(); bad = np.nonzero(s.hidden(now) | s.covered(now))[0]
        if not len(bad): break
        for run in np.split(bad, np.nonzero(np.diff(bad) > 6)[0] + 1):
            mid = s.pts[run[len(run) // 2]]; score = lambda c: np.minimum(c[2][run], 9).sum() + .02 * c[2].clip(0, 1.2).sum(); trial = []
            for di in range(-90, 100, 18):
                for side in (1, -1):
                    for out, up in ((2.5, 6), (2.5, 11), (-.4, 4.2), (1.2, 16)) if turn % 2 == 0 else ((-.5, 3.4), (-.3, 5.2), (6, 9), (4, 22)):
                        i, p = s.place(int(mid + di / s.ds), side, out, up)
                        if s.free(p, i): trial.append((i, p))
            good = sorted(pool.map(film, trial, 2), key=score)[:16]; s.cams += sorted(pool.map(look, good, 1), key=score)[:2]
    plan = s.plan(); used = sorted(set(plan.tolist())); name = {c: k for k, c in enumerate(used)}; cuts = []
    for q, c in enumerate(plan):
        if q == 0 or c != plan[q - 1]: cuts += [int(s.pts[q]), name[c]]
    s.d['tv'] = [round(float(x), 2) for c in used for x in s.cams[c][1]]; s.d['cuts'] = cuts; j = json.dumps(s.d, separators=(',', ':'), ensure_ascii=False).encode(); pad = (-(4 + len(j))) % 4; j += b' ' * pad
    with open(s.path, 'wb') as f: f.write(gzip.compress(len(j).to_bytes(4, 'little') + j + s.raw, 9, mtime=0))
    shots = np.diff(cuts[::2] + [s.N]).tolist()
    if len(shots) > 1 and cuts[1] == cuts[-1]: shots[0] += shots.pop()        # one shot runs on across the line
    print(f"{id}: hidden {100 * first[0]:.0f}% -> {100 * s.hidden(plan).mean():.1f}%, covered {100 * first[1]:.1f}% -> {100 * s.covered(plan).mean():.1f}%, {len(used)} cameras, {len(shots)} shots, shortest shot {min(shots) * s.ds:.0f} m", flush=True)

def check(id):
    s = Circuit(id); tv = np.array(s.d['tv'], float).reshape(-1, 3); cuts = s.d.get('cuts'); hid = cov = 0
    for q in s.pts:
        k = cuts[max(i for i in range(0, len(cuts), 2) if cuts[i] <= q) + 1] if cuts else int(((s.l['px'][q] - tv[:, 0]) ** 2 + (s.l['pz'][q] - tv[:, 2]) ** 2).argmin()); eye = np.array([-tv[k, 0], tv[k, 1], tv[k, 2]], np.float32); hid += s.lost(eye, q) > HID; cov += s.veil(eye, q) > MUCH
    print(f"{id}: {len(tv)} cameras, {100 * hid / len(s.pts):.1f}% of the road hidden, {100 * cov / len(s.pts):.1f}% with a covered picture", flush=True)

if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if not x.startswith('--')] or sorted(os.path.basename(p)[:-6] for p in glob.glob(os.path.join(DIR, '*.bytes')))
    for id in a:
        if '--check' in sys.argv: check(id); continue
        with Pool(int(os.environ.get('JOBS', max(1, min(6, os.cpu_count() - 2)))), begin, (id,)) as pool: make(id, pool, '--mend' in sys.argv)
