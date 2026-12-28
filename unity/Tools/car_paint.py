"""car_paint.py : step 4 of the app's car. Paints every team's bodywork, helmet and suit on the panels unwrapped by car_build.py.
   python Tools/car_paint.py [texels] [level=0 ...] [team ids ...]      -> Assets/Resources/car/paint/<team><level>.png (colour; alpha: 0 bare carbon, 0.5 matt paint, 1 gloss)
Every texel knows which point of the car it covers, so shapes and lettering are drawn in the car's own space (x right, y up, z forward, metres) and run on across panels.
No sponsor logos: only team names, driver names and numbers in the app's own font."""
import sys, os, pickle, numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage
from logo import lettering
N = 2048; EDGE = .0011; W = 'Tools/work/car/'; OUT = 'Assets/Resources/car/paint/'; FONT = 'Assets/Resources/fonts/'
NOSE, POD, COVER, FWING, RWING, PILLAR, MIRROR, HALO, HELMET, SUIT, GLOVE, ARM = range(12)

def texels(L):
    """for every texel: the point, the way it faces and the part, and for the empty ones the nearest full one"""
    a = pickle.load(open(W + f'atlas{L}.pkl', 'rb')); N = a['size']; v, n, f, uv, pid = a['v'], a['n'], a['f'], a['uv'] * N, a['part']; P = np.zeros((N, N, 3), np.float32); Q = np.zeros((N, N, 3), np.float32); K = np.full((N, N), -1, np.int8)
    sure = np.zeros((N, N), bool)
    for margin in (False, True):              # first the texels that lie inside a triangle, then a rim round it, which never covers a neighbour
        for t, k in zip(f, pid):
            q = uv[t]; x0, y0 = np.maximum(np.floor(q.min(0) - .5), 0).astype(int); x1, y1 = np.minimum(np.ceil(q.max(0) + .5), N).astype(int); d = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1])
            if abs(d) < 1e-9 or x1 <= x0 or y1 <= y0: continue
            X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5); b = ((X - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (Y - q[0, 1])) / d; c = ((q[1, 0] - q[0, 0]) * (Y - q[0, 1]) - (X - q[0, 0]) * (q[1, 1] - q[0, 1])) / d; e = .75 / max(1, np.sqrt(abs(d))) if margin else 1e-6; m = (b > -e) & (c > -e) & (b + c < 1 + e)
            if margin: m &= ~sure[y0:y1, x0:x1]
            elif not m.any(): i = np.argmin((X - q[:, 0].mean()) ** 2 + (Y - q[:, 1].mean()) ** 2); m.flat[i] = not sure[y0:y1, x0:x1].flat[i]          # thinner than a texel
            if not m.any(): continue
            b, c = b[m][:, None], c[m][:, None]; w = 1 - b - c; yy, xx = np.mgrid[y0:y1, x0:x1]; yy, xx = yy[m], xx[m]; P[yy, xx] = v[t[0]] * w + v[t[1]] * b + v[t[2]] * c; Q[yy, xx] = n[t[0]] * w + n[t[1]] * b + n[t[2]] * c; K[yy, xx] = k
            if not margin: sure[yy, xx] = True
    full = K >= 0; near = ndimage.distance_transform_edt(~full, return_distances=False, return_indices=True).astype(np.int16); Q /= np.maximum(np.linalg.norm(Q, axis=2, keepdims=True), 1e-6); np.savez(W + f'texels{L}.npz', p=P[full], n=Q[full], k=K[full], full=full, near=near); print('level', L, 'texels used', full.mean().round(3), flush=True)

hexc = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
soft = lambda d, w=0: np.clip(d / (2 * max(w, EDGE)) + .5, 0, 1)                    # 1 where d > 0, with an edge about 2 mm wide
def text(s, font='Titillium-Bold', slant=.0):
    f = ImageFont.truetype(FONT + font + '.ttf', 300); x0, y0, x1, y1 = f.getbbox(s); im = Image.new('L', (x1 - x0 + 260, y1 - y0 + 40)); ImageDraw.Draw(im).text((20 - x0, 20 - y0), s, 255, font=f)
    if slant: im = im.transform(im.size, Image.AFFINE, (1, slant, -slant * im.size[1] + 4, 0, 1, 0), Image.BICUBIC)
    a = np.asarray(im, np.float32) / 255; c = np.where(a.max(0) > 0)[0]; r = np.where(a.max(1) > 0)[0]; return np.pad(a[r[0]:r[-1] + 1, c[0]:c[-1] + 1], 6)

class Car:
    def __init__(s, L):
        z = np.load(W + f'texels{L}.npz'); s.p, s.n, s.k, s.full, s.near = (z[k] for k in ('p', 'n', 'k', 'full', 'near')); s.x, s.y, s.z = s.p.T; s.ax = np.abs(s.x); s.side = np.where(s.x >= 0, 1, -1); s.nx, s.ny, s.nz = s.n.T; s.out = s.nx * s.side; s.c = np.zeros((len(s.x), 4), np.float32)
        s.body = np.isin(s.k, (NOSE, POD, COVER))
    def fill(s, m, colour, a=1.):
        """lays colour over the car where m is 1; `a` is its finish: 1 gloss, .5 matt, 0 bare carbon"""
        m = np.clip(np.broadcast_to(m, s.x.shape), 0, 1)[:, None]; c = np.append(hexc(colour) if isinstance(colour, str) else colour, a).astype(np.float32); s.c = s.c * (1 - m) + c * m
    def stamp(s, img, u, v, w=None, h=None):
        """samples a picture laid flat: u, v are metres from its middle, w or h its size in metres"""
        H, Wd = img.shape; k = (Wd - 12) / w if w else (H - 12) / h; ky = (H - 12) / h if h else k; X, Y = (u * k + Wd / 2).astype(np.float32), (H / 2 - v * ky).astype(np.float32); at = np.where((X > 0) & (X < Wd) & (Y > 0) & (Y < H))[0]; r = np.zeros(len(X), np.float32)
        if len(at):
            q = 30000; m = -(-len(at) // q); g = np.zeros(m * q, np.float32) - 9; gx, gy = g.copy(), g.copy(); gx[:len(at)] = X[at]; gy[:len(at)] = Y[at]; small = max(1., k * EDGE * 1.7); im = cv2.GaussianBlur(img, (0, 0), .42 * small) if small > 1.2 else img; r[at] = cv2.remap(im, gx.reshape(m, q), gy.reshape(m, q), cv2.INTER_LINEAR, borderValue=0).reshape(-1)[:len(at)]
        return r
    def flank(s, t, z, y, parts, w=None, h=None, tilt=0.):
        """lettering on both sides of the car, the right way round on each"""
        u, v = (s.z - z) * s.side, s.y - y; c, q = np.cos(np.radians(tilt)), np.sin(np.radians(tilt)) * s.side; return s.stamp(t, u * c + v * q, -u * q + v * c, w, h) * np.isin(s.k, parts) * (s.out > .25)
    def lid(s, t, x, z, parts, w=None, h=None): return s.stamp(t, -(s.x - x), -(s.z - z), w, h) * np.isin(s.k, parts) * (s.ny > .3)               # on top, read from the front
    def tail(s, t, x, y, parts, w=None, h=None): return s.stamp(t, s.x - x, s.y - y, w, h) * np.isin(s.k, parts) * (s.nz < -.05)                  # read from behind
    def save(s, name):
        os.makedirs(OUT, exist_ok=True); N = s.full.shape[0]; im = np.zeros((N, N, 4), np.float32); im[s.full] = s.c; im = im[s.near[0], s.near[1]]; Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8)).save(OUT + name + '.png', optimize=True)

def line(c, pts, axis='z'):
    """height of a bent line over z, smooth through the points (z, y)"""
    q = np.array(sorted(pts), float); return np.interp(c.z, q[:, 0], q[:, 1])
def curve(c, pts):
    from scipy.interpolate import PchipInterpolator as I
    q = np.array(sorted(pts), float); return I(q[:, 0], q[:, 1], extrapolate=True)(np.clip(c.z, q[0, 0], q[-1, 0]))

# the paint of each team: number and name of its first driver, colours, finish
TEAMS = {
    'mclaren': ('1', 'NORRIS', 'McLAREN'), 'ferrari': ('16', 'LECLERC', 'FERRARI'), 'redbull': ('3', 'VERSTAPPEN', 'RED BULL'), 'mercedes': ('12', 'ANTONELLI', 'MERCEDES'), 'aston': ('14', 'ALONSO', 'ASTON MARTIN'), 'alpine': ('10', 'GASLY', 'ALPINE'),
    'williams': ('23', 'ALBON', 'WILLIAMS'), 'rb': ('30', 'LAWSON', 'RACING BULLS'), 'audi': ('27', 'HULKENBERG', 'AUDI'), 'haas': ('87', 'BEARMAN', 'HAAS'), 'cadillac': ('11', 'PEREZ', 'CADILLAC'), 'pitwall': ('26', 'LIGHTS OUT', 'PITWALL'),
}
# helmets as (base, second, third) and race suits as (main, sleeves)
HELMETS = {'mclaren': ('#dfef2a', '#1b5fd8', '#ffffff'), 'ferrari': ('#f4f4f2', '#d4001a', '#15161a'), 'redbull': ('#f2f3f5', '#d5123a', '#1a2a5e'), 'mercedes': ('#f2f4f5', '#0e1013', '#00d7bd'), 'aston': ('#0b46a8', '#ffcf00', '#e0182d'), 'alpine': ('#f2f4f7', '#0072ce', '#ff6fb1'),
           'williams': ('#f0f2f4', '#c8102e', '#0a2463'), 'rb': ('#f2f3f5', '#1b43d8', '#e0182d'), 'audi': ('#131416', '#e2f02a', '#a9adb2'), 'haas': ('#f0f1f2', '#d8101c', '#15161a'), 'cadillac': ('#15161a', '#caa24a', '#f0f1f2'), 'pitwall': ('#f2f2f2', '#e10600', '#15161a')}
SUITS = {'mclaren': ('#e86c00', '#17181b'), 'ferrari': ('#c40018', '#c40018'), 'redbull': ('#101d40', '#101d40'), 'mercedes': ('#121316', '#00a894'), 'aston': ('#00493b', '#00493b'), 'alpine': ('#0065b8', '#e862a4'), 'williams': ('#0a2463', '#1f6fe0'), 'rb': ('#e9ebee', '#1b43d8'), 'audi': ('#1a1b1e', '#c80028'), 'haas': ('#e4e6e8', '#17181b'), 'cadillac': ('#141518', '#c9ccd0'), 'pitwall': ('#b80500', '#15161a')}
CARBON = np.array([.115, .116, .122], np.float32)          # what bare carbon looks like through its lacquer (sRGB)
def paint(id, lod):
    global EDGE; EDGE = (.0011, .0021, .0042, .0084)[lod]; c = Car(lod); num, driver, team = TEAMS[id]; y, z, ax = c.y, c.z, c.ax; up = c.ny; T = lambda s, **k: text(s, slant=.18, **k); number = text(num, 'Orbitron-Bold', .12); c.fill(1, CARBON, 0)
    body, wing, rear = c.body, c.k == FWING, c.k == RWING; low = curve(c, [(-1.8, .47), (-1.2, .43), (-.6, .33), (.2, .29), (.85, .30), (1.2, .36), (1.8, .34), (2.4, .24), (2.9, .07)]); under = soft(y - low) * (up > -.55); end = rear & (ax > .5145); flap = rear & ~end & (z < -2.05) & (y > .862); face = wing & (ax < .955); tip = wing & ~face
    halo, mirror, pillar = c.k == HALO, c.k == MIRROR, c.k == PILLAR; back = lambda z0, k=.55, w=0: soft(z0 - z + (y - .5) * k, w)          # everything behind a slanting cut
    fade = lambda z0, z1: np.clip((z - z0) / (z1 - z0), 0, 1); cell = lambda s: (np.abs(((z / s) % 1) - .5) + np.abs((((y + ax * .7) / s * .58) % 1) - .5)); dots = lambda f, s=.034: soft((f * 1.15 - cell(s)) * s * .5)       # a fade made of diamonds that grow
    ink, name, nose = '#ffffff', '#ffffff', '#ffffff'; wt, bt = '#ffffff', '#ffffff'       # lettering: number, team name, nose; rear wing, front wing
    if id == 'mclaren':
        P = '#ff7a00'; c.fill(body * under, P, .85); s = curve(c, [(-1.8, .60), (-1.1, .60), (-.4, .47), (.3, .375), (.9, .36), (1.25, .40)]); c.fill(body * soft(s - y) * (z < 1.25), '#101114', .5); c.fill(body * soft(.009 - np.abs(y - s - .012)) * (z < 1.1), '#47c7fc', .8); c.fill(c.k == COVER, P, .85); c.fill((c.k == COVER) * back(-1.12, .9), '#101114', .5); c.fill((c.k == COVER) * soft(.012 - np.abs(z + 1.10 - (y - .5) * .9)), '#47c7fc', .8)
        c.fill(end | tip, P, .85); c.fill(flap, '#101114', .6); c.fill(face * soft(.30 - ax), P, .85); c.fill(face * soft(z - 2.62 + ax * .10), P, .85); c.fill(halo | mirror, P, .85); wt = P; bt = '#101114'; c.fill(pillar, '#101114', .5)
    elif id == 'pitwall':
        P = '#d90500'; c.fill(body * under, P, .95); c.fill(body * under * back(-.62, 1.3), '#f1f1f1', .95); c.fill(body * under * back(-.92, 1.3), '#121214', .6); c.fill(body * under * soft(.012 - np.abs(z + .56 - (y - .5) * 1.3)), '#f1f1f1', .95); s = curve(c, [(-1.8, .50), (-1.0, .45), (-.3, .355), (.4, .325), (1.0, .33), (1.8, .36), (2.9, .10)]); c.fill(body * soft(s - y), '#121214', .6); c.fill((c.k == NOSE) * soft(z - 2.34 + ax), '#f1f1f1', .95); c.fill(end | tip, '#121214', .6); c.fill(flap, P, .95); c.fill(face, P, .95); c.fill(face * soft(z - 2.66 + ax * .10), '#f1f1f1', .95); c.fill(end * soft(y - .90), P, .95); c.fill(mirror, '#f1f1f1', .95); c.fill(halo | pillar, '#121214', .6); ink = '#121214'
    elif id == 'ferrari':
        P = '#d4001a'; c.fill(body * under, P, .8); c.fill((c.k == COVER) * soft(.052 - np.abs(z + .30 - (y - .8) * .8)), '#ffffff', .8); c.fill((c.k == COVER) * soft(.010 - np.abs(z + .385 - (y - .8) * .8)), '#ffeb00', .8); c.fill(body * back(-1.32, .6) * (y < .62), '#17171a', .5); c.fill(end | tip | mirror, P, .8); c.fill(flap, P, .8); c.fill(face, P, .8); c.fill(face * soft(z - 2.70 + ax * .12), '#17171a', .5); c.fill(end * soft(.70 - y), '#17171a', .5); c.fill(halo, '#17171a', .5); c.fill(pillar, P, .8); name = '#ffffff'; ink = '#ffeb00'
    elif id == 'redbull':
        P = '#0f1e42'; c.fill(body * under, P, .45); c.fill((c.k == NOSE) * soft(z - 2.30 + ax * 1.2), '#ffc906', .5); c.fill((c.k == NOSE) * soft(.020 - np.abs(z - 2.27 + ax * 1.2)), '#d5123a', .5); s = curve(c, [(-1.8, .52), (-1.0, .60), (-.3, .52), (.5, .40), (1.1, .37)]); c.fill(body * soft(.026 - np.abs(y - s)) * (z < 1.1) * (up < .8), '#d5123a', .5); c.fill(body * soft(.007 - np.abs(y - s + .038)) * (z < 1.1) * (up < .8), '#ffc906', .5)
        c.fill((c.k == COVER) * soft(z + .22 - (y - .9) * .4), '#ffc906', .5); c.fill(end | tip | mirror | face, P, .45); c.fill(flap, P, .45); c.fill(end * soft(y - .90), '#d5123a', .5); c.fill(face * soft(z - 2.66 + ax * .10), '#d5123a', .5); c.fill(halo | pillar, P, .45); ink = '#ffc906'; nose = '#ffffff'
    elif id == 'mercedes':
        P = '#c3c9cd'; D = '#0c0d0f'; c.fill(body * under, D, .6); c.fill(body * under * dots(fade(.15, 1.55)), P, .95); c.fill(body * under * (z > 1.55), P, .95); s = curve(c, [(-1.8, .50), (-1.1, .56), (-.4, .50), (.4, .43), (1.0, .43), (1.6, .47), (2.4, .33), (2.9, .13)])
        for o, w in ((0, .010), (.026, .0045), (-.024, .0035)): c.fill(body * soft(w - np.abs(y - s - o)) * (up < .75), '#00d7bd', .9)
        c.fill(end | tip | flap, D, .6); c.fill(end * soft(.006 - np.abs(y - .83 - (z + 2) * .3)), '#00d7bd', .9); c.fill(face, P, .95); c.fill(face * soft(z - 2.66 + ax * .10), D, .6); c.fill(mirror, '#00d7bd', .9); c.fill(halo | pillar, D, .6); nose = D; wt = P; bt = '#00d7bd'
    elif id == 'aston':
        P = '#00493b'; L = '#cedc00'; c.fill(body * under, P, .95); s = curve(c, [(-1.8, .49), (-1.0, .47), (-.3, .39), (.4, .345), (.95, .36), (1.4, .42), (2.2, .36), (2.8, .16)]); c.fill(body * soft(.0055 - np.abs(y - s)) * (up < .7), L, .9); c.fill(body * soft(s - .022 - y), '#0c1412', .5); c.fill(end | tip | flap | face | mirror | pillar, P, .95); c.fill(end * soft(.005 - np.abs(y - .80)), L, .9); c.fill(face * soft(.006 - np.abs(z - 2.66 + ax * .10)), L, .9); c.fill(halo, '#0c1412', .5); ink = L; wt = '#ffffff'
    elif id == 'alpine':
        P = '#0072ce'; K = '#ff6fb1'; c.fill(body * under, P, .75); c.fill(body * under * back(.62, 1.1), K, .75); c.fill(body * under * back(-.62, 1.1), P, .75); c.fill(body * under * soft(.017 - np.abs(z - .67 - (y - .5) * 1.1)), '#ffffff', .75); c.fill(body * under * soft(.017 - np.abs(z + .57 - (y - .5) * 1.1)), '#ffffff', .75); c.fill((c.k == NOSE) * soft(z - 2.42 + ax), K, .75); c.fill(end | tip, K, .75); c.fill(flap | face, P, .75); c.fill(face * soft(z - 2.66 + ax * .10), '#0d0f14', .5); c.fill(mirror, K, .75); c.fill(halo, '#0d0f14', .5); c.fill(pillar, P, .75)
    elif id == 'williams':
        P = '#0a2463'; B = '#1f6fe0'; L = '#64c4ff'; c.fill(body * under, P, .8); c.fill(body * under * dots(fade(-.9, .75), .042) * (z < .75), B, .8); c.fill(body * under * soft(z - .75) * (z < 1.35), B, .8); c.fill(body * under * soft(1.35 - np.abs(z)) * dots(np.clip((1.95 - z) / .6, 0, 1), .042) * (z > 1.35), B, .8); c.fill(body * soft(.008 - np.abs(z + 1.02 - (y - .5) * 1.2)), L, .8); c.fill((c.k == COVER) * back(-1.05, 1.2), L, .8); c.fill(end | tip, B, .8); c.fill(flap | face, P, .8); c.fill(face * soft(z - 2.66 + ax * .10), L, .8); c.fill(mirror, L, .8); c.fill(halo | pillar, P, .8); bt = P
    elif id == 'rb':
        P = '#f3f4f6'; B = '#1b43d8'; c.fill(body * under, P, .85); c.fill(body * under * back(-.50, 1.4), B, .85); c.fill(body * under * soft(.03 - np.abs(z + .40 - (y - .5) * 1.4)), B, .85); c.fill((c.k == NOSE) * soft(z - 2.22 + ax * 1.6), B, .85); c.fill((c.k == NOSE) * soft(.013 - np.abs(z - 2.17 + ax * 1.6)), '#e0182d', .85); c.fill(end | tip | mirror, B, .85); c.fill(flap | face, P, .85); c.fill(face * soft(z - 2.66 + ax * .10), B, .85); c.fill(halo, B, .85); c.fill(pillar, P, .85); ink = '#ffffff'; name = B; nose = B; wt = B; bt = '#ffffff'
    elif id == 'audi':
        P = '#a9adb2'; R = '#e4002e'; D = '#101113'; c.fill(body * under, P, .5); c.fill(body * under * back(.10, .8), D, .5); c.fill(body * under * soft(.085 - np.abs(z - .02 - (y - .5) * .8)), R, .6); c.fill((c.k == COVER) * back(-1.22, .8), R, .6); c.fill(end | tip, D, .5); c.fill(flap, D, .5); c.fill(face, P, .5); c.fill(face * soft(z - 2.66 + ax * .10), R, .6); c.fill(end * soft(y - .88), R, .6); c.fill(mirror, R, .6); c.fill(halo | pillar, D, .5); nose = D; ink = R
    elif id == 'haas':
        P = '#eef0f1'; R = '#d8101c'; D = '#111215'; c.fill(body * under, P, .7); c.fill(body * under * back(-.05, 1.5), D, .5); c.fill(body * under * soft(.032 - np.abs(z - .03 - (y - .5) * 1.5)), R, .8); c.fill(body * under * soft(.010 - np.abs(z - .10 - (y - .5) * 1.5)), R, .8); c.fill((c.k == NOSE) * soft(z - 2.40 + ax), R, .8); c.fill(end | tip, R, .8); c.fill(flap, D, .5); c.fill(face, P, .7); c.fill(face * soft(z - 2.66 + ax * .10), D, .5); c.fill(mirror, R, .8); c.fill(halo | pillar, D, .5); nose = '#ffffff'; name = '#ffffff'
    else:
        P = '#0b0c0e'; S = '#d9dcdf'; G = '#caa24a'; c.fill(body * under, S, .8); c.fill(body * under * dots(1 - fade(-.25, .85), .05), P, .8); c.fill(body * under * soft(-.25 - z), P, .8); c.fill(body * soft(.007 - np.abs(y - curve(c, [(-1.8, .50), (-1.0, .50), (-.3, .42), (.5, .36), (1.1, .38), (2.0, .38), (2.9, .10)]))) * (up < .7), G, .95); c.fill(end | tip, P, .8); c.fill(flap, P, .8); c.fill(face, S, .8); c.fill(face * soft(z - 2.66 + ax * .10), P, .8); c.fill(mirror, G, .95); c.fill(halo | pillar, P, .8); nose = P; ink = G; wt = S; bt = G
    # inside the cockpit and round the driver's head: dark foam and carbon, whatever the team
    fine = lambda d: soft(d, .003); both = lambda *q: np.minimum.reduce([np.broadcast_to(k, z.shape) for k in q]); deep = fine(np.where(z < -.05, .145, .186) - ax); pad = both(fine(.234 - ax), fine(z + .05), fine(.392 - z), y > .60, up > -.4); wall = both(c.out < -.25, ax < .27, y < .66, z > -.10, z < .95)
    c.fill(np.maximum(both(c.k == NOSE, z > -.50, fine(.86 - z), np.maximum(z < .72, up < .3), np.maximum(deep, pad)), both(np.isin(c.k, (NOSE, POD)), wall)), '#141417', .15); c.fill((c.k == COVER) & (z > -.13) & (ax < .085) & (c.nz < -.2), '#0a0a0b', .1)
    # the driver: helmet in the driver's own colours, suit in the team's
    A, B2, C3 = HELMETS[id]; h = c.k == HELMET; hx, hy, hz = c.x, y - .752, z - .150; el = np.degrees(np.arctan2(hy - .004, np.hypot(hx, hz + .02))); az = np.degrees(np.arctan2(hx, hz + .02)); aa = np.abs(az); deg = lambda d, w=1.2: np.clip(d / max(w, EDGE * 500) + .5, 0, 1); c.fill(h, A, .95)
    c.fill(h * deg(el - 62), B2, .95); c.fill(h * deg(3.0 - np.abs(el - 56)), C3, .95); sweep = -26 + np.clip(aa - 30, 0, 200) * .42; c.fill(h * deg(sweep - el) * (el < 58), B2, .95); c.fill(h * deg(3.4 - np.abs(el - sweep - 7)) * (el < 50), C3, .95); c.fill(h * c.stamp(number, -hx * np.sign(-hz + 1e-6), hy - .055, h=.050) * (hz < -.08), C3, .95)
    vis = deg(17.5 - np.abs(el - 5)) * deg(76 - aa, 2); c.fill(h * deg(20.5 - np.abs(el - 5)) * deg(80 - aa, 2), '#0c0c0e', .4); c.fill(h * vis, '#07080b', 1); c.fill(h * vis * deg(el - 15.5), B2 if B2 != '#ffffff' else '#111317', 1); c.fill(h * (hy < -.118), '#0b0b0c', .1)
    S0, S1 = SUITS[id]; u = c.k == SUIT; c.fill(u, S0, .28); c.fill(u * soft(ax - .150), S1, .28); c.fill(u * soft(.005 - np.abs(ax - .150)), '#ffffff', .28); c.fill(u * soft(.021 - np.abs(ax - .078)) * (y < .69), '#15161a', .2); c.fill(u * soft(.0025 - np.abs(np.abs(ax - .078) - .017)) * (y < .69), '#c9ccd2', .2); c.fill(u * (y > .640) * (np.hypot(ax, z - .06) > .075) * (ax < .13), '#121215', .12)
    g = c.k == GLOVE; c.fill(g, S0, .22); c.fill(g * soft(z - .632 + .004), '#17181b', .15); c.fill(g * soft(.545 - z), S1, .22); c.fill(c.k == ARM, S0, .26); c.fill((c.k == ARM) * soft(.012 - np.abs(z - .20)), S1, .26); c.fill((c.k == ARM) * soft(.004 - np.abs(z - .218)), '#ffffff', .26)
    c.fill((c.k == COVER) * (y > 1.0) * (z > -.30) * (z < -.10), '#0d0d0f', .5)            # the camera on top
    # lettering
    logo = np.pad(sum(lettering(240)), 6); tm = logo if id == 'pitwall' else T(team); wide = tm.shape[1] / tm.shape[0]; at, tall = {'haas': (-.50, .385), 'audi': (-.47, .385), 'cadillac': (-.62, .375)}.get(id, (-.02, .435)); c.fill(c.flank(tm, at, tall, (POD,), w=min(1.05, (.135 if at > -.1 else .115) * wide)), name, .9); c.fill(c.flank(number, -.80, .665, (COVER,), h=.150), ink, .9); c.fill(c.flank(T(driver), -.11, .675, (NOSE,), h=.040), name, .9)
    c.fill(c.tail(tm, 0, .934, (RWING,), w=min(.90, .082 * wide * 1.35), h=.082), wt, .9); c.fill(c.lid(number, 0, 1.92, (NOSE,), w=min(.17, .11 * number.shape[1] / number.shape[0])), nose, .9)
    for x in (-.60, .60): c.fill(c.lid(logo, x, 2.548, (FWING,), w=.44), '#ffffff' if id not in ('mercedes', 'rb', 'haas', 'audi', 'cadillac') else '#15161a', .9)
    c.fill(c.flank(logo, -2.09, .70, (RWING,), w=.24), wt if id != 'mclaren' else '#101114', .9)
    c.save(id + (str(lod) if lod else ''))

if __name__ == '__main__':
    a = sys.argv[1:]; Ls = [int(x[6:]) for x in a if x.startswith('level=')] or [0, 1, 2, 3]
    if 'texels' in a: [texels(L) for L in Ls]
    ids = [x for x in a if x in TEAMS] or ([] if 'texels' in a else list(TEAMS))
    for t in ids: [paint(t, L) for L in (Ls if t != 'pitwall' else [0])]; print(t, 'painted', flush=True)
