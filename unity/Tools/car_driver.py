"""car_driver.py : the driver, made from smooth blends of simple solids (nothing downloaded): helmet, suit, gloves on the wheel, arms, and the closed inside of the cockpit.
Used by car_mesh.py. App space: x right, y up, z forward, metres."""
import numpy as np
from skimage.measure import marching_cubes
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
HEAD = np.array([0, .752, .150]); WHEEL = np.array([.004, .578, .632]); GRIP = .112          # helmet, middle of the steering wheel, hands left and right of it
SHOULDER = np.array([.180, .575, .060])

def ell(p, c, r): q = p - np.asarray(c); r = np.asarray(r); a = np.linalg.norm(q / r, axis=-1); b = np.linalg.norm(q / (r * r), axis=-1); return a * (a - 1) / np.maximum(b, 1e-9)
def cap(p, a, b, ra, rb=None): a, b = np.asarray(a, float), np.asarray(b, float); d = b - a; h = np.clip((p - a) @ d / (d @ d), 0, 1); return np.linalg.norm(p - a - h[..., None] * d, axis=-1) - (ra + ((ra if rb is None else rb) - ra) * h)
def box(p, c, h, r): q = np.abs(p - np.asarray(c)) - np.asarray(h) + r; return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def solid(fn, lo, hi, step):
    lo, hi = np.asarray(lo, float), np.asarray(hi, float); n = np.ceil((hi - lo) / step).astype(int) + 1; g = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * step for i in range(3)], indexing='ij'), -1).astype(np.float32); d = fn(g); v, f, nn, _ = marching_cubes(d, 0, spacing=(step,) * 3); v = v + lo
    e = step * .5; q = lambda o: fn((v + np.array(o)).astype(np.float32)); nn = unit(np.stack([q((e, 0, 0)) - q((-e, 0, 0)), q((0, e, 0)) - q((0, -e, 0)), q((0, 0, e)) - q((0, 0, -e))], -1)); fn_ = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); f = f if (fn_ * nn[f].mean(1)).sum() > 0 else f[:, [0, 2, 1]]; return v, nn, f

def helmet(p):
    q = p - HEAD; s = ell(q, (0, .008, -.012), (.122, .134, .150)); s = smin(s, ell(q, (0, -.066, .062), (.086, .060, .088)), .055); s = smax(s, -q[..., 1] - .124, .030)
    el = np.degrees(np.arctan2(q[..., 1] - .004, np.hypot(q[..., 0], q[..., 2] + .02))); az = np.abs(np.degrees(np.arctan2(q[..., 0], q[..., 2] + .02))); m = np.clip((19 - np.abs(el - 5)) / 3, 0, 1) * np.clip((74 - az) / 4, 0, 1); s = s - .0035 * m                    # the visor stands a little proud
    s = smin(s, cap(q, (0, .118, .02), (0, .112, -.10), .016, .010), .025); s = smin(s, box(q, (0, .035, -.150), (.052, .006, .022), .005), .022); return smin(s, box(q, (0, -.070, .148), (.040, .010, .008), .006), .012)
def suit(p):
    ax = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1); s = ell(p, (0, .47, .045), (.185, .20, .125)); s = smin(s, cap(ax, (0, .575, .045), SHOULDER, .078, .066), .06); s = smin(s, cap(p, (0, .58, .06), (0, .66, .12), .066, .062), .04)
    return smin(s, cap(ax, SHOULDER, SHOULDER + [.03, -.035, .07], .062, .056), .03)
def collar(p):
    ax = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1); s = box(p, (0, .655, .015), (.105, .040, .030), .022); return smin(s, cap(ax, (.090, .650, .02), (.105, .612, .155), .024, .015), .03)
def glove(p):                     # the right hand, seen from the middle of the wheel
    s = ell(p, (GRIP + .012, -.002, -.020), (.030, .046, .026))
    for i in range(4):
        y = .036 - .0225 * i; r = .0112 - .0006 * i; f = cap(p, (GRIP + .026, y, -.014), (GRIP + .024, y + .001, .022), r); f = smin(f, cap(p, (GRIP + .024, y + .001, .022), (GRIP - .010, y, .027), r * .96), .006); s = smin(s, f, .007)
    s = smin(s, cap(p, (GRIP + .012, .030, -.034), (GRIP - .020, .049, -.030), .0135, .0115), .012); s = smin(s, cap(p, (GRIP + .016, -.014, -.036), (GRIP + .030, -.036, -.088), .0285, .0330), .022); return s
def limb(l, ra, rb): return lambda p: cap(p, (0, 0, 0), (0, 0, l), ra, rb)

def parts():
    """name, group, points, normals, triangles"""
    out = []; add = lambda n, g, m: out.append((n, g, *m)); add('helmet', 'helmet', solid(helmet, HEAD - [.16, .16, .20], HEAD + [.16, .17, .20], .0042)); add('suit', 'body', solid(suit, (-.32, .33, -.12), (.32, .74, .24), .0075)); add('collar', 'body', solid(collar, (-.16, .56, -.05), (.16, .72, .20), .005))
    add('halo', 'body', solid(halo, (-.32, .60, -.24), (.32, .91, 1.18), .0040)); v, n, f = solid(glove, (GRIP - .05, -.10, -.135), (GRIP + .085, .075, .055), .0030); add('glove', 'steer', (v + WHEEL, n, f)); add('glove', 'steer', (v * [-1, 1, 1] + WHEEL, n * [-1, 1, 1], f[:, [0, 2, 1]]))
    add('arm', 'arm', solid(limb(.310, .060, .048), (-.08, -.08, -.08), (.08, .08, .39), .008)); add('fore', 'fore', solid(limb(.285, .046, .035), (-.07, -.07, -.07), (.07, .07, .34), .008)); return out

def cylinder(p0, p1, r0, r1, n=14): pass
RING = np.array([(.262, .672, -.190), (.266, .702, -.120), (.274, .726, -.060), (.281, .741, 0), (.285, .765, .120), (.283, .789, .240), (.273, .813, .360), (.258, .826, .425), (.226, .8385, .495), (.170, .848, .552), (.092, .8545, .588), (0, .857, .600)])
def halo(p):
    """the halo: a flattened tube round the driver, running into one thin blade in front"""
    from scipy.interpolate import PchipInterpolator as I
    s = np.append(0, np.cumsum(np.linalg.norm(np.diff(RING, axis=0), axis=1))); c = I(s, RING)(np.linspace(0, s[-1], 60)).astype(np.float32); q = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1); best = np.full(q.shape[:-1], 9, np.float32)
    for a, b in zip(c[:-1], c[1:]):
        d = b - a; h = np.clip((q - a) @ d / (d @ d), 0, 1); r = q - a - h[..., None] * d; up = unit(np.array([0, 1, 0]) - d * d[1] / (d @ d)); v = r @ up; w = np.linalg.norm(r - v[..., None] * up, axis=-1); k = np.clip((a[2] - .30) / .25, 0, 1); rv, rw = .0235 - .0050 * k, .0185 + .0045 * k; best = np.minimum(best, (np.sqrt((v / rv) ** 2 + (w / rw) ** 2) - 1) * .0185)
    t = np.clip((.850 - p[..., 1]) / .218, 0, 1); hz = .030 + t ** 1.3 * .098; hx = .0125 - .0035 * np.sin(np.pi * t); zc = .642 + t * .345; blade = (np.sqrt((p[..., 0] / hx) ** 2 + ((p[..., 2] - zc) / hz) ** 2) - 1) * hx; blade = smax(blade, p[..., 1] - .846, .012); foot = ell(p, (0, .636, .985), (.030, .012, .150))
    return smin(smin(best, blade, .050), foot, .022)
def liner():
    """walls, floor and front of the cockpit seen from inside, just behind the model's own: no daylight between the panels"""
    x, y0, y1, z0, z1 = .212, .20, .605, -.06, 1.02; q = [((-x, y0, z0), (x, y0, z0), (x, y0, z1), (-x, y0, z1), (0, 1, 0)), ((x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1), (-1, 0, 0)), ((-x, y0, z0), (-x, y0, z1), (-x, y1, z1), (-x, y1, z0), (1, 0, 0)), ((-x, y0, z1), (x, y0, z1), (x, y1, z1), (-x, y1, z1), (0, 0, -1)), ((-x, y0, z0), (-x, y1 + .06, z0), (x, y1 + .06, z0), (x, y0, z0), (0, 0, 1))]; v, n, f = [], [], []
    for a, b, c, d, m in q:
        o = len(v); v += [a, b, c, d]; n += [m] * 4; g = np.cross(np.subtract(b, a), np.subtract(c, a)); f += [(o, o + 1, o + 2), (o, o + 2, o + 3)] if g @ np.array(m) > 0 else [(o, o + 2, o + 1), (o, o + 3, o + 2)]
    return np.array(v, float), np.array(n, float), np.array(f)
if __name__ == '__main__':
    import pickle, sys
    P = [p for p in pickle.load(open('Tools/work/car/lod0.pkl', 'rb'))]
    for p in P:
        if p['part'] in ('steering_21', 'Cylinder.003_22', 'Cylinder.004_23', 'Cube.012_18', 'Cube.014_19', 'Cylinder.002_20'): p['v'] = (p['v'] - [.004, .568, .725]) * 1.32 + WHEEL
    E = lambda n, m: P.append(dict(obj=n, part=n, v=m[0], n=m[1], f=m[2], c=(.5, .5, .5), r=.5, m=0))
    for n, g, v, nn, f in parts():
        if g == 'body' or g == 'helmet' and 'inside' not in sys.argv or g == 'steer': E(n, (v, nn, f))
    E('liner', liner()); print('driver', {p['part']: len(p['f']) for p in P[-9:]}); pickle.dump(P, open('Tools/work/car/test.pkl', 'wb'))
