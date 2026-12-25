"""car_parts.py : what the downloaded model lacks or gets wrong, made here from measurements: an open diffuser with fins, the crash structure with its rain light,
tyres with real sidewalls and covers, and the picture that goes on them (Assets/Resources/car/tyre.png). App space: x right, y up, z forward, metres."""
import numpy as np, sys
from PIL import Image, ImageDraw, ImageFont
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
R, RIM = .360, .235; FRONT, REAR = .170, .210          # tyre radius, rim radius, half widths
AXLE = np.array([[.830, R, 1.720], [.770, R, -1.710]])   # middle of the right front and right rear wheel
PLAIN, LAMP, SIDE, TREAD, PAINT = 0, 64, 128, 192, 255    # what a point is made of (the shader's `kind`)

def grid(P, out):
    """a surface from a table of points [i][j]; `out` tells which way it faces: a direction, or a point it looks away from"""
    P = np.asarray(P, float); a, b = P.shape[:2]; i, j = np.meshgrid(np.arange(a - 1), np.arange(b - 1), indexing='ij'); q = (i * b + j).ravel(); f = np.vstack([np.stack([q, q + 1, q + b + 1], 1), np.stack([q, q + b + 1, q + b], 1)]); v = P.reshape(-1, 3); g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); f = f[np.linalg.norm(g, axis=1) > 1e-10]; g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    return v, (f if (g * np.asarray(out, float)).sum() > 0 else f[:, [0, 2, 1]])
def join(L): b = np.cumsum([0] + [len(v) for v, f in L]); return np.vstack([v for v, f in L]), np.vstack([f + o for (v, f), o in zip(L, b)])
def flip(m): return m[0] * [-1, 1, 1], m[1][:, [0, 2, 1]]
def box(c, h): 
    c, h = np.asarray(c, float), np.asarray(h, float); L = []
    for k in range(3):
        for s in (-1, 1):
            u, w = (k + 1) % 3, (k + 2) % 3; p = np.zeros((2, 2, 3)); 
            for i in (0, 1):
                for j in (0, 1): p[i, j, k] = s; p[i, j, u] = i * 2 - 1; p[i, j, w] = j * 2 - 1
            d = np.zeros(3); d[k] = s; L.append(grid(c + p * h, d))
    return join(L)

# ---------- the diffuser: the floor sweeps up behind the axle, open to the back ----------
Z0, Z1, WIDE, LOW = -1.300, -2.045, .497, .058
roof = lambda s: .070 + .262 * (s * (1.22 - .22 * s))
def outline(s, grow=0., n=7):
    """right half of the opening at s (0 front, 1 back), from the foot of the wall up and over to the middle"""
    h, w = roof(s) + grow, WIDE + grow; r = min(.085, max(.004, (h - LOW) * .8)); a = np.linspace(0, np.pi / 2, n); p = [(w, LOW)] + [(w - r + r * np.cos(t), h - r + r * np.sin(t)) for t in a] + [(x, h) for x in (.30, .20, .105)]; return np.array(p)
def diffuser():
    S = np.linspace(0, 1, 11); z = lambda s: Z0 + (Z1 - Z0) * s; L = []; ring = lambda s, g: np.array([(x, y, z(s)) for x, y in outline(s, g)])
    L.append(grid([ring(s, 0) for s in S], (-1, -1, 0)))                                        # inside
    top = [ring(s, .009) for s in S]; lip = ring(1, .009); lip[1:, 1] += .016 * np.clip((lip[1:, 1] - .20) / .12, 0, 1); lip[:, 2] -= .010; L.append(grid(top + [lip], (1, 1, 0)))      # outside, with a small lip along the back edge
    L.append(grid([lip, ring(1, 0)], (0, 0, -1)))
    # the boat tail in the middle: wide at the top, narrow at the foot
    for a, b in ((1, 0),):
        q = []
        for s in np.linspace(0, .86, 7): k = 1 - max(0, s - .55) * 1.1; q.append([(.112 * k, roof(s) + .004, z(s)), (.098 * k, roof(s) - .035 * s, z(s)), (.066 * k, LOW + (roof(s) - LOW) * .45, z(s)), (.052 * k, LOW - .006, z(s))])
        L.append(grid(q, (1, -.2, 0))); e = np.array(q[-1]); L.append(grid([e, e * [0, 1, 1] + [0, 0, -.022]], (.3, 0, -1)))
    for x, s0 in ((.185, .42), (.290, .36), (.392, .46)):                                     # fins
        s = np.linspace(s0, .985, 5); t = .0028; up = np.array([(roof(k) - .002, z(k)) for k in s]); lo = np.array([(max(LOW + .012, roof(k) - .022 - .235 * min(1, (k - s0) * 2.6)), z(k)) for k in s]); lean = lambda y: (.332 - y) * .10
        for g in (1, -1): L.append(grid([[(x + g * t + lean(a), a, c), (x + g * t + lean(b), b, c)] for (a, c), (b, _) in zip(up, lo)], (g, 0, 0)))
        a, b = up[-1], lo[-1]; L.append(grid([[(x + g * t + lean(a[0]), a[0], a[1]), (x + g * t + lean(b[0]), b[0], b[1])] for g in (1, -1)], (0, 0, -1)))
    m = join(L); return join([m, flip(m)])
def tail():
    """gearbox end and crash structure"""
    q = []; n = 20
    for s in np.linspace(0, 1, 7):
        w, h, y, zz = .098 - .052 * s, .080 - .026 * s, .300 + .012 * s, -1.50 - .565 * s; a = np.linspace(0, 2 * np.pi, n + 1); p = 3.2; c, d = np.cos(a), np.sin(a); q.append(np.stack([np.sign(c) * np.abs(c) ** (2 / p) * w, y + np.sign(d) * np.abs(d) ** (2 / p) * h, np.full(n + 1, zz)], 1))
    e = q[-1]; mid = e.mean(0) * [0, 1, 1]; back = grid([e, mid + (e - mid) * .02], (0, 0, -1)); v, f = grid(q, (0, 0, 0)); c = v[f].mean(1); g = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); f = f if (g * ((c - [0, .306, 0]) * [1, 1, 0])).sum() > 0 else f[:, [0, 2, 1]]; return join([(v, f), back])
def lamps():
    """the rain light at the end of the crash structure and the thin ones on the wing's endplates: (housing, glowing cells)"""
    cells = [box((x, y, -2.0745), (.0072, .0062, .0015)) for x in (-.0265, -.0088, .0088, .0265) for y in np.linspace(.276, .348, 6)]; strip = []
    for i, y in enumerate(np.linspace(.800, .925, 9)): x = np.interp(y, [.802, .862, .917], [.603, .619, .629]) - .004; strip += [box((s * x, y, -2.2835), (.0040, .0056, .0012)) for s in (-1, 1)]
    return box((0, .312, -2.066), (.040, .049, .008)), join(cells + strip)

# ---------- wheels ----------
ROW = 512.; side_row = lambda r: (R - r) / R * 288                       # one picture for all tyres: rows 0-287 run from the tread edge to the hub, below them the wet weather treads
def profile(h, detail):
    """the wheel's cross-section from the inner side over the tread to the hub cap: (x, r, row, kind, colour, smooth, metal, coat)"""
    rub = (.030, .030, .031); dark = (.022, .022, .024); P = []; add = lambda x, r, row, kind, c=rub, s=.3, m=0., k=0.: P.append((x, r, row, kind, c, s, m, k))
    for x, r in {3: ((0, 0), (0, .085), (-.030, .100), (-.030, .165), (.004, .205), (.010, .228)), 2: ((-.012, 0), (-.026, .150), (.010, .228)), 1: ((0, 0), (.006, .228)), 0: ((.006, .16),)}[detail]: add(-h + x, r, 0, PLAIN, dark, .45, 0, .2)                                      # brake duct on the inner side
    wall = {3: ((.013, .2355), (.004, .256), (0, .284), (.003, .310), (.010, .330), (.021, .345)), 2: ((.012, .2355), (0, .284), (.009, .330)), 1: ((.008, .236), (.002, .300)), 0: ((.004, .262),)}[detail]; tread = {3: ((.036, .3535), (.060, .3580), (.105, .3595)), 2: ((.034, .3530), (.075, .3590)), 1: ((.030, .355),), 0: ((.026, .354),)}[detail]
    for x, r in wall: add(-h + x, r, side_row(r), SIDE)
    a = tread[0][0]; w = lambda x: 306 + 92 * (x + h - a) / (2 * (h - a))
    for x, r in ((a, tread[0][1]),): add(-h + x, r, side_row(r), SIDE)
    T = [(-h + x, r) for x, r in tread] + ([(0, R)] if detail > 1 else []) + [(h - x, r) for x, r in reversed(tread)]
    for x, r in T: add(x, r, w(x), TREAD)
    add(h - a, tread[0][1], side_row(tread[0][1]), SIDE)
    for x, r in reversed(wall): add(h - x, r, side_row(r), SIDE)
    for x, r in {3: ((.016, .2345), (.022, .2290), (.027, .2270), (.020, .200), (.026, .130), (.037, .062), (.040, .046), (.026, .043), (.013, .030), (.013, 0)), 2: ((.018, .2340), (.026, .2270), (.022, .180), (.038, .050), (.015, .030), (.015, 0)), 1: ((.022, .232), (.026, .10), (.020, 0)), 0: ((.012, 0),)}[detail]: add(h - x, r, side_row(r), SIDE, dark, .55, .3, .5)
    return P
def lathe(P, n):
    """turns the section round the axle. Right-hand wheel, axle at 0. Gives points, normals, triangles, uv, kind, colour, material"""
    x = np.array([p[0] for p in P]); r = np.array([p[1] for p in P]); d = np.stack([np.diff(x), np.diff(r)], 1); d = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9); nn = np.zeros((len(P), 2))
    for i, q in enumerate(d): m = np.array([-q[1], q[0]]); nn[i] += m; nn[i + 1] += m
    for i in range(len(P) - 1):                   # doubled points (tread edge): same normal on both
        if abs(x[i] - x[i + 1]) + abs(r[i] - r[i + 1]) < 1e-6: s = nn[i] + nn[i + 1]; nn[i] = nn[i + 1] = s
    nn = unit(nn); a = np.arange(n + 1) / n * 2 * np.pi; k = len(P); V = np.stack([np.broadcast_to(x, (n + 1, k)), r * np.cos(a)[:, None], r * np.sin(a)[:, None]], -1); N = np.stack([np.broadcast_to(nn[:, 0], (n + 1, k)), nn[:, 1] * np.cos(a)[:, None], nn[:, 1] * np.sin(a)[:, None]], -1)
    kind = np.array([p[3] for p in P]); inner = x < 0; u = np.broadcast_to((np.arange(n + 1) / n)[:, None], (n + 1, k)); u = np.where(inner & (kind == SIDE), 1 - u, u); uv = np.stack([u, np.broadcast_to(np.array([p[2] for p in P]) / ROW, (n + 1, k))], -1); f = []
    for i in range(n):
        for j in range(k - 1):
            if kind[j] != kind[j + 1] and abs(x[j] - x[j + 1]) + abs(r[j] - r[j + 1]) < 1e-6: continue
            p = i * k + j; f += [(p, p + 1, p + k + 1), (p, p + k + 1, p + k)]
    V, N, uv = V.reshape(-1, 3), N.reshape(-1, 3), uv.reshape(-1, 2); f = np.array(f); g = np.cross(V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]]); ok = np.linalg.norm(g, axis=1) > 1e-11; f, g = f[ok], g[ok]; f = f if (g * N[f].mean(1)).sum() > 0 else f[:, [0, 2, 1]]
    rep = lambda c: np.tile(np.array(c, float), (n + 1, 1)); return dict(v=V, n=N, f=f, uv=uv, kind=np.tile(kind, n + 1), c=rep([p[4] for p in P]), mat=rep([(p[5], p[6], p[7]) for p in P]))
def wheel(h, detail, n):
    # a wheel cover that starts at the same edge as the inner side's last point must not share its normal
    return lathe(profile(h, detail), n)

def picture(out, W=2048):
    """red: how light (root of the colour), green: compound colour here, blue: team colour here, alpha: smoothness"""
    ss = 2; H = 512; y, x = np.mgrid[0:H * ss, 0:W * ss].astype(np.float32); y = (y + .5) / ss; u = (x + .5) / ss / W; ang = u * 360; r = R - y / 288 * R; lin = np.full(y.shape, .030, np.float32); g = np.zeros_like(lin); b = np.zeros_like(lin); s = np.full_like(lin, .30); px = R / 288; S = lambda d, w=px: np.clip(d / w + .5, 0, 1); rng = np.random.RandomState(3)
    band = lambda c, w: S(w / 2 - np.abs(r - c)); wall = (y < 288 * (R - RIM) / R)
    # rubber: fine moulded rings, a scuffed shoulder
    lin += wall * (.006 * band(.3445, .004) + .007 * band(.249, .003) + .005 * band(.2425, .002) + .010 * np.clip((r - .338) / .02, 0, 1)); lin *= 1 + .10 * np.sin(r * 2900) * wall * (r < .262)
    # lettering in the compound's colour, and the bands between it
    def word(t, mid, r0, h, wide=1.0):
        f = ImageFont.truetype('Assets/Resources/fonts/Titillium-Bold.ttf', 260); a, q, c, d = f.getbbox(t); im = Image.new('L', (c - a + 40, d - q + 40)); ImageDraw.Draw(im).text((20 - a, 20 - q), t, 255, font=f); m = np.asarray(im, np.float32) / 255; m = m[20:-20, 20:-20]; k = m.shape[0] / h; du = (ang - mid + 180) % 360 - 180; X = np.radians(du) * r0 * k / wide + m.shape[1] / 2; Y = (r0 + h / 2 - r) * k; ok = (X >= 0) & (X < m.shape[1] - 1) & (Y >= 0) & (Y < m.shape[0] - 1) & wall; o = np.zeros_like(lin); o[ok] = m[Y[ok].astype(int), X[ok].astype(int)]; return o, np.degrees(m.shape[1] / k * wide / r0) / 2
    for mid in (0, 180): w, half = word('PITWALL', mid, .2985, .0400, 1.12); g = np.maximum(g, w)
    for mid in (90, 270):
        du = np.abs((ang - mid + 180) % 360 - 180); arc = S((90 - half - 9 - du) * .3 / 57.3); g = np.maximum(g, arc * band(.2985, .0125)); w, hh = word('RACE', mid, .3225, .0120, 1.25); g = np.maximum(g, w * .9)
    # wheel cover: dark satin disc, ten vents, a ring in the team's colour, the nut
    cov = r < RIM; lin = np.where(cov, .018, lin); s = np.where(cov, .55, s); lin = np.where(cov & (r > .2275), .16, lin); s = np.where(cov & (r > .2275), .72, s); b = np.maximum(b, band(.2115, .0085) * cov); a = (ang % 36) - 18; d = np.hypot(np.maximum(np.abs(r - .150) - .030, 0), np.radians(a) * r * 1.0); hole = S(.0105 - d); lin = lin * (1 - hole) + .004 * hole; s = s * (1 - hole) + .15 * hole; edge = S(.0022 - np.abs(d - .0125)); lin += edge * .035
    lin = np.where(r < .098, .030, lin); lin += .05 * band(.098, .003); s = np.where(r < .098, .62, s); a = (ang % 72) - 36; pin = S(.0062 - np.hypot(r - .072, np.radians(a) * r)); lin += pin * .16; b = np.maximum(b, S(.027 - r) * cov); lin = np.where(r < .044, .055, lin); lin *= 1 - .8 * band(.0445, .004) * cov; a = (ang + 9) % 360; mark = S(.0032 - np.abs(np.radians(a - 18) * r)) * (np.abs(r - .19) < .009); lin += mark * .35
    # rain tyres: rows 304-399 half wet, 400-495 full wet; the strip goes round the tyre twice
    for top, full in ((304, 0), (400, 1)):
        m = (y >= top) & (y < top + 96); t = np.clip((y - top - 2) / 92, 0, 1) * 2 - 1; q = np.abs(t); rep = 26 if full else 34; p = u * rep; gr = np.zeros_like(lin); w = .17 if full else .105
        tri = lambda v: np.abs((v % 1) - .5) * 2; cut = lambda v, w: np.clip((w - tri(v)) * (9 if full else 11) + .5, 0, 1)
        gr = np.maximum(gr, cut(p + q * 1.7 + .5, w) * (q > .10) * (q < (.97 if full else .93))); gr = np.maximum(gr, cut(p * (1 if full else 2) - q * .9 + np.where(t > 0, .25, 0), w * .8) * (q > .42) * (q < 1.1))
        for c in ((.0, .30, .62) if full else (.16, .46)): gr = np.maximum(gr, np.clip((.030 if full else .016) - np.abs(q - c), 0, 1) * 60)
        gr = np.clip(gr, 0, 1); lin = np.where(m, .036 * (1 - gr) + .006 * gr, lin); s = np.where(m, .34 * (1 - gr) + .12 * gr, s)
    m = y >= 496; n = rng.rand(1, W * ss).astype(np.float32); lin = np.where(m, .034 + .004 * n, lin); s = np.where(m, .36, s)
    im = np.stack([np.sqrt(np.clip(lin, 0, 1)), g, b, s], -1); im = im.reshape(H, ss, W, ss, 4).mean((1, 3)); Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8)).save(out + 'tyre.png', optimize=True)
    # the same, spinning: every row averaged round
    a = im.mean(1, keepdims=True); Image.fromarray((np.clip(np.repeat(a, 8, 1), 0, 1) * 255 + .5).astype(np.uint8)).save(out + 'tyre_spin.png', optimize=True)
if __name__ == '__main__':
    import pickle, os; from car_mesh import smooth
    os.makedirs('Assets/Resources/car', exist_ok=True); picture('Assets/Resources/car/')
    if 'picture' in sys.argv: sys.exit()
    P = [p for p in pickle.load(open('Tools/work/car/lod0.pkl', 'rb')) if p['part'] not in ('Cube.013_24', 'Cube.020_33')]; E = lambda n, m, c: P.append(dict(smooth(dict(v=m[0], f=m[1]), 40), obj=n, part=n, c=c, r=.5, m=0)); E('diffuser', diffuser(), (.05, .05, .055)); E('tail', tail(), (.05, .05, .055)); a, b = lamps(); E('house', a, (.03, .01, .01)); E('lamp', b, (.9, .03, .02))
    for k, (h, at) in enumerate(((FRONT, AXLE[0]), (REAR, AXLE[1]))):
        w = wheel(h, 3, 60); print('wheel', len(w['v']), len(w['f']))
        for s in (1, -1): P.append(dict(obj='w', part='w', v=w['v'] * [s, 1, s] + at * [s, 1, 1], n=w['n'] * [s, 1, s], f=w['f'], c=w['c'], r=.5, m=0))
    print({p['part']: len(p['f']) for p in P[-8:]}); pickle.dump(P, open('Tools/work/car/test.pkl', 'wb'))
