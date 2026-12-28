"""Draws the pictures the trackside is dressed with: spectators, fences, boards, building fronts and house walls (garages: garage.py).
Everything here is made in code, apart from the people (people.mjs) and the lettering, which uses the app's own open-source fonts. Each front has the glass in its alpha channel, so windows can mirror the sky.
Run: python Tools/kit.py [crowd fence boards fronts house]"""
import os, sys, json, math, glob
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from logo import lettering
HERE = os.path.dirname(os.path.abspath(__file__)); RES = os.path.join(HERE, '../Assets/Resources'); OUT = os.path.join(RES, 'surf'); os.makedirs(OUT, exist_ok=True)
rs = np.random.RandomState(7)

def noise(h, w, cells, seed=0, octaves=4):
    """soft patches that repeat at the edges, 0..1"""
    r = np.random.RandomState(seed); out = np.zeros((h, w), np.float32); amp, tot = 1, 0
    for o in range(octaves):
        n = cells * 2 ** o; g = r.rand(max(1, round(n * h / w)), n).astype(np.float32); g = np.pad(g, 2, mode='wrap'); k = w / n; q = cv2.resize(g, (int(g.shape[1] * k), int(g.shape[0] * k)), interpolation=cv2.INTER_CUBIC); a = int(2 * k); out += cv2.resize(q[a:a + h, a:a + w], (w, h)) * amp; tot += amp; amp *= .5
    return np.clip(out / tot, 0, 1)
def save(name, rgb, a=None, jpg=False):
    im = (np.clip(rgb, 0, 1) * 255 + .5).astype(np.uint8)[..., ::-1]
    if a is not None: im = np.dstack([im, (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)])
    p = os.path.join(OUT, name + ('.jpg' if jpg else '.png')); cv2.imwrite(p, im, [cv2.IMWRITE_JPEG_QUALITY, 92] if jpg else [cv2.IMWRITE_PNG_COMPRESSION, 9]); print(name, im.shape, os.path.getsize(p) // 1024, 'KB')
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def hexc(h): return np.float32([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255

# ---------- people: photographs of posed 3D people (people.mjs) ----------
PEOPLE = os.environ.get('PW_PEOPLE', os.path.join(HERE, 'work/people')); P0 = 256       # pixels a metre; the feet stand 5 cm above the lower edge
SHIRT = ['#e8e6e1', '#f4f3f0', '#d9dce0', '#1c1d22', '#2a2c33', '#20304e', '#8c9197', '#4a4d55', '#b3181f', '#c8131b', '#c8131b', '#e0701c', '#e0701c', '#d8b13a', '#1f6d58', '#2f62a8', '#7fb2cf', '#c98fa6', '#6d5a49', '#a99b84', '#51613f', '#8a2432', '#ece3cf', '#33383f']
# hem: where the shirt ends (metres above the ground), long: sleeves down to the hand, bare: legs in shorts, soft: evens out a worn cloth
WEAR = {'Female_Adult_01': dict(hem=.92), 'Female_Adult_08': dict(hem=.94), 'Female_Adult_12': dict(hem=.95, long=1, bare=1), 'Female_Adult_17': dict(hem=.93), 'Male_Adult_01': dict(hem=.895, bare=1), 'Male_Adult_05': dict(hem=.865, long=1), 'Male_Adult_06': dict(hem=.88, long=1),
    'Male_Adult_08': dict(hem=.885), 'Male_Adult_09': dict(hem=.87), 'Male_Adult_11': dict(hem=.89), 'Male_Adult_12': dict(hem=.945, long=1, soft=.45), 'Male_Adult_16': dict(hem=.88), 'Male_Adult_17': dict(hem=.885, long=1)}
def people():
    """{pose: [(person, picture 0..1 with opacity, what is where)]}"""
    out = {}
    for f in sorted(glob.glob(PEOPLE + '/*-*-*.png')):
        who, _, kind = os.path.basename(f)[:-4].split('-'); a = cv2.imread(f, cv2.IMREAD_UNCHANGED)[..., [2, 1, 0, 3]].astype(np.float32) / 255; h = a.shape[0] // 2; out.setdefault(kind, []).append((who, a[:h], a[h:, :, :3]))
    if not out: raise SystemExit(f'no pictures of people in {PEOPLE}: make them with people.mjs, or set PW_PEOPLE')
    return out
def dress(who, a, where, shirt=None, legs=None):
    """the same person in other colours: cloth takes the new colour and keeps its folds, skin stays"""
    a = a.copy(); q = WEAR[who]; cloth, arm, tall = where[..., 0], where[..., 1], where[..., 2] * 2; hsv = cv2.cvtColor(a[..., :3], cv2.COLOR_RGB2HSV); hue, sat, val = hsv[..., 0], hsv[..., 1], hsv[..., 2]; lum = a[..., :3] @ np.float32([.3, .59, .11])
    skin = cv2.GaussianBlur(((hue > 7) & (hue < 31) & (sat > .24) & (sat < .72) & (val > .12)).astype(np.float32), (0, 0), 1.2); skin = np.clip(skin * 2 - .7, 0, 1); up = smooth(q['hem'] - .012, q['hem'] + .012, tall)
    for tint, m in ((shirt, up * (1 if q.get('long') else 1 - skin * smooth(.1, .3, arm + (tall > 1.33)))), (legs, (1 - up) * (1 - np.clip(arm * 2, 0, 1)) * (1 - skin if q.get('bare') else 1))):
        m = np.clip(m * cloth, 0, 1) * (a[..., 3] > .02)
        if tint is None or (m > .5).sum() < 50: continue
        k = (lum / max(np.percentile(lum[m > .5], 60), .05)) ** (q.get('soft', 1) if tint is shirt else 1); k = np.maximum(np.where(k > 1, 1 + .45 * (1 - np.exp(-(k - 1) / .45)), k), .25); w = cv2.GaussianBlur(m, (0, 0), .7)[..., None]; a[..., :3] = a[..., :3] * (1 - w) + np.clip(hexc(tint) * k[..., None], 0, 1) * w
    return a

# ---------- spectators: 4 rows of 32 m, each 2 m high ----------
def crowd():
    W, H = 4096, 256; px = W / 32; rows = []; ALL = people(); mix = [('sit', .78), ('clap', .08), ('cheer', .08), ('stand', .06)]
    for r in range(4):
        C = np.zeros((H, W, 3), np.float32); A = np.zeros((H, W, 1), np.float32); last = None
        for lay in range(2):                          # the ones sitting further back first
            x = .1 + lay * .27
            while x < 32:
                if rs.rand() < (.92 if lay else .80):
                    kind = mix[np.searchsorted(np.cumsum([m[1] for m in mix]), rs.rand() * .999)][0]; L = ALL[kind]; who, a, where = L[rs.randint(len(L))]
                    while who == last: who, a, where = L[rs.randint(len(L))]
                    last = who
                    if rs.rand() < .66: a = dress(who, a, where, SHIRT[rs.randint(len(SHIRT))], [None, '#23262e', '#8d8168', '#31415c'][rs.randint(4)])
                    if rs.rand() < .5: a = a[:, ::-1]
                    k = px / P0 * rs.uniform(.94, 1.05); p = np.dstack([a[..., :3] * a[..., 3:], a[..., 3]]); p = cv2.resize(p, (round(p.shape[1] * k), round(p.shape[0] * k)), interpolation=cv2.INTER_AREA); p[..., :3] *= rs.uniform(.86, 1.10) * (1 if lay else .74)
                    foot = H + round(.05 * px) - (0 if lay else round(.10 * px)); y0 = foot - p.shape[0]; p = p[max(0, -y0):p.shape[0] - max(0, foot - H)]; y0 = max(0, y0); at = (round(x * px) - p.shape[1] // 2 + np.arange(p.shape[1])) % W; q = p[..., 3:]
                    C[y0:y0 + len(p), at] = p[..., :3] + C[y0:y0 + len(p), at] * (1 - q); A[y0:y0 + len(p), at] = q + A[y0:y0 + len(p), at] * (1 - q)
                x += rs.uniform(.47, .56)
        c = C / np.maximum(A, 1e-3); soft = cv2.GaussianBlur(A[..., 0], (0, 0), 14); yy = np.linspace(0, 1, H)[:, None]; shade = 1.06 - .50 * np.clip((yy - .38) / .62, 0, 1) - .10 * soft; rows.append(np.dstack([np.clip(c * shade[..., None], 0, 1), A[..., 0]]))
    a = np.vstack(rows); k = a[..., 3:]; m = cv2.GaussianBlur(a[..., :3] * k, (0, 0), 5) / np.maximum(cv2.GaussianBlur(k, (0, 0), 5), 1e-3)[..., None]; save('crowd', np.where(k > .5, a[..., :3], m), k[..., 0])

# ---------- see-through fence: one square metre ----------
def fence():
    n = 256; S = 4; im = Image.new('L', (n * S, n * S), 0); g = ImageDraw.Draw(im); c = n * S / 14
    for k in range(-15, 30): g.line([(k * c, 0), (k * c + n * S, n * S)], fill=255, width=int(1.5 * S)); g.line([(k * c, 0), (k * c - n * S, n * S)], fill=215, width=int(1.5 * S))
    g.rectangle([0, n * S - 3.4 * S, n * S, n * S], fill=255); g.rectangle([0, 0, n * S, .8 * S], fill=255); a = np.asarray(im.resize((n, n), Image.LANCZOS)).astype(np.float32) / 255; save('fence', np.dstack([np.full((n, n), v, np.float32) for v in (.60, .62, .63)]) * (.75 + .25 * a[..., None]), a)

# ---------- lettering on boards: 8 rows of 8 x 1 m, and two rows per circuit ----------
def text(d, box, s, font, fill, track=0):
    f = ImageFont.truetype(os.path.join(RES, 'fonts', font), box[3] - box[1]); w = d.textlength(s, font=f) + track * (len(s) - 1)
    if w > box[2] - box[0]: f = ImageFont.truetype(os.path.join(RES, 'fonts', font), int((box[3] - box[1]) * (box[2] - box[0]) / w)); w = d.textlength(s, font=f) + track * (len(s) - 1)
    x = (box[0] + box[2] - w) / 2; b = f.getbbox('H'); y = (box[1] + box[3]) / 2 - (b[1] + b[3]) / 2
    for ch in s: d.text((x, y), ch, font=f, fill=fill); x += d.textlength(ch, font=f) + track
def worn(a, seed):
    h, w = a.shape[:2]; n = noise(h, w, 24, seed, 4); y = np.linspace(0, 1, 128)[np.arange(h) % 128][:, None]; a = a * (.93 + .1 * n[..., None]); dirt = np.clip((y - .78) * 3.2, 0, 1) * (.25 + .5 * n); return a * (1 - .5 * dirt[..., None]) + np.float32([.35, .30, .22]) * .5 * dirt[..., None]
def boards():
    W, R = 1024, 128; im = Image.new('RGB', (W, R * 8)); d = ImageDraw.Draw(im)
    rows = [('#c8101a', '#ffffff', 'PITWALL', 'Orbitron-Bold.ttf'), ('#f2f2ef', '#15161c', 'PITWALL', 'Orbitron-Bold.ttf'), ('#14161d', '#ffffff', 'LIGHTS OUT', 'Titillium-Bold.ttf'), ('#f2f2ef', '#c8101a', 'BRAKE LATE', 'Titillium-Bold.ttf'), ('#123b7a', '#ffffff', 'RACE WEEKEND', 'Titillium-Bold.ttf'), ('#f0c419', '#15161c', 'BOX BOX BOX', 'Titillium-Bold.ttf'), ('#0f6a4a', '#ffffff', 'EVERY TENTH COUNTS', 'Titillium-Bold.ttf'), ('#14161d', '#e33a2e', 'PITWALL', 'Orbitron-Bold.ttf')]
    for i, (bg, fg, s, f) in enumerate(rows):
        y = i * R; d.rectangle([0, y, W, y + R], fill=bg)
        if s == 'PITWALL':
            for m, col in zip(lettering(74), {0: ('#ffffff', '#ffffff'), 1: ('#15161c', '#c8101a'), 7: ('#ffffff', '#ff2a1f')}[i]): im.paste(col, ((W - m.shape[1]) // 2, y + (R - 78) // 2), Image.fromarray((m * 255).astype(np.uint8)))
        else: text(d, (70, y + 24, W - 70, y + R - 24), s, f, fg, 5)
        if i in (0, 7): d.polygon([(0, y), (46, y), (16, y + R), (0, y + R)], fill=fg); d.polygon([(W, y), (W - 16, y), (W - 46, y + R), (W, y + R)], fill=fg)
        d.rectangle([0, y + R - 4, W, y + R], fill='#2a2b30'); d.line([(0, y), (0, y + R)], fill='#333333', width=2)
    save('boards', worn(np.asarray(im).astype(np.float32) / 255, 3), jpg=True)
    tr = json.load(open(os.path.join(RES, 'content.json'), encoding='utf8'))['tracks']; im = Image.new('RGB', (W * 2, 128 * 24)); d = ImageDraw.Draw(im); order = []
    for i, t in enumerate(tr):
        gp = t.get('gp') or t.get('name'); order.append(t['id']); a = t.get('circuit') or t.get('name'); y = i * 128
        d.rectangle([0, y, W, y + 128], fill='#c8101a' if i % 2 else '#14161d'); text(d, (40, y + 26, W - 40, y + 102), gp.upper(), 'Titillium-Bold.ttf', '#ffffff', 4); d.rectangle([W, y, 2 * W, y + 128], fill='#f2f2ef'); text(d, (W + 40, y + 28, 2 * W - 40, y + 100), a.upper(), 'Titillium-Bold.ttf', '#15161c', 4)
    a = worn(np.asarray(im).astype(np.float32) / 255, 5); os.makedirs(os.path.join(OUT, 'gp'), exist_ok=True)
    for i, t in enumerate(order): q = np.vstack([a[i * 128:i * 128 + 128, :W], a[i * 128:i * 128 + 128, W:]]); cv2.imwrite(os.path.join(OUT, 'gp', t + '.jpg'), (np.clip(q, 0, 1) * 255).astype(np.uint8)[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 90])
    print('names for', len(order), 'circuits, e.g.', tr[0].get('gp'), '|', tr[0].get('circuit'), '|', tr[0].get('name'))


# ---------- fronts of buildings: 8 windows by 8 storeys ----------
# w, h: window size as part of the bay; frame, wall colours; kind of window; deep: how far it sits back
STY = {
    'glass':   dict(kind='curtain', wall='#5a646e', frame='#39424b', w=.94, h=.80, base=.10, lit=.45), 'modern': dict(kind='wide', wall='#e6e3dc', frame='#4b5057', w=.80, h=.56, base=.24, lit=.5), 'old': dict(kind='shutter', wall='#eee6d4', frame='#e9e4d8', w=.36, h=.60, base=.18, lit=.5, shut='#5f7a5a'),
    'mixed':   dict(kind='pair', wall='#dcd6ca', frame='#5b5f66', w=.58, h=.50, base=.28, lit=.45), 'strip': dict(kind='curtain', wall='#d8d2c6', frame='#4a4038', w=.92, h=.62, base=.22, lit=.75), 'riviera': dict(kind='balcony', wall='#f1e9da', frame='#f0ece2', w=.50, h=.70, base=.06, lit=.5, shut='#c9c3b2'),
    'stone':   dict(kind='arch', wall='#dccfae', frame='#6a5a42', w=.34, h=.58, base=.18, lit=.4), 'hotel': dict(kind='balcony', wall='#f2f1ee', frame='#d9dadb', w=.82, h=.72, base=.05, lit=.6), 'villa': dict(kind='shutter', wall='#f0e4c8', frame='#efe9da', w=.34, h=.56, base=.22, lit=.4, shut='#6f7f64'),
    'mbs':     dict(kind='curtain', wall='#b8bdc4', frame='#6b737d', w=.90, h=.78, base=.10, lit=.8), 'gold': dict(kind='curtain', wall='#a8842f', frame='#7a5c1c', w=.93, h=.80, base=.10, lit=.7), 'shed': dict(kind='shed', wall='#e3e5e6', frame='#5b6168', w=.86, h=.34, base=.52, lit=.3), 'house': dict(kind='shutter', wall='#f3efe6', frame='#f4f2ec', w=.32, h=.46, base=.32, lit=.5, shut='#6b6f66'),
}
def front(name, q, seed):
    r = np.random.RandomState(seed); N = 1024; S = 2; n = 8; c = N * S / n; wall = Image.new('RGB', (N * S, N * S), q['wall']); d = ImageDraw.Draw(wall); hmap = Image.new('L', wall.size, 128); hd = ImageDraw.Draw(hmap); gl = Image.new('L', wall.size, 0); gd = ImageDraw.Draw(gl); lit = Image.new('RGB', wall.size, 0); ld = ImageDraw.Draw(lit); K = q['kind']
    def shade(h, k): v = np.clip(hexc(h) * k, 0, 1) * 255; return tuple(int(e) for e in v)
    for j in range(n):
        for i in range(n):
            x, y = i * c, j * c; w, h = q['w'] * c, q['h'] * c; x0, x1 = x + (c - w) / 2, x + (c + w) / 2; y1 = y + c * (1 - q['base']); y0 = y1 - h; panes = {'curtain': 2, 'wide': 3, 'pair': 2, 'balcony': 2 if q['w'] < .6 else 4, 'shutter': 2, 'arch': 2, 'shed': 5}[K]
            if K == 'shed' and j % 2: continue
            tone = r.uniform(.75, 1.2); top, bot = np.float32([.20, .235, .27]) * tone, np.float32([.085, .10, .12]) * tone                     # glass: what little of the room shows
            for k in range(24): v = top + (bot - top) * k / 23; d.rectangle([x0, y0 + h * k / 24, x1, y0 + h * (k + 1) / 24 + 1], fill=tuple(int(e * 255) for e in np.clip(v, 0, 1)))
            blind = r.rand()
            if blind < .30: b = r.uniform(.15, .85) * h; g = r.uniform(.55, .8); d.rectangle([x0, y0, x1, y0 + b], fill=tuple(int(255 * g * e) for e in (1, .98, .93)))
            elif blind < .55 and K != 'curtain': cw = w * r.uniform(.12, .3); g = r.uniform(.5, .8); d.rectangle([x0, y0, x0 + cw, y1], fill=tuple(int(255 * g * e) for e in (1, .97, .9))); d.rectangle([x1 - cw, y0, x1, y1], fill=tuple(int(255 * g * e) for e in (1, .97, .9)))
            gd.rectangle([x0, y0, x1, y1], fill=255); hd.rectangle([x0, y0, x1, y1], fill=100 if K != 'curtain' else 121)
            if r.rand() < q['lit']:
                kel = r.rand(); col = np.float32([1, .78, .48]) if kel < .55 else np.float32([1, .90, .70]) if kel < .85 else np.float32([.82, .92, 1]); e = r.uniform(.35, 1)
                for k in range(24): t = k / 23; ld.rectangle([x0, y0 + h * k / 24, x1, y0 + h * (k + 1) / 24 + 1], fill=tuple(int(255 * v) for v in np.clip(col * e * (1.0 - .45 * t), 0, 1)))
                if blind < .55: b = r.uniform(.15, .6) * h; ld.rectangle([x0, y0, x1, y0 + b], fill=tuple(int(255 * v) for v in col * e * .62))
                for _ in range(3): a = r.uniform(x0, x1 - w * .15); ld.rectangle([a, y1 - h * r.uniform(.15, .5), a + w * r.uniform(.08, .2), y1], fill=tuple(int(255 * v) for v in col * e * .3))
            fw = max(2, c * (.016 if K == 'curtain' else .022)); fr = shade(q['frame'], 1)                                              # frames
            for k in range(panes + 1): a = x0 + w * k / panes; [im.rectangle([a - fw / 2, y0, a + fw / 2, y1], fill=f) for im, f in ((d, fr), (gd, 0), (ld, 0), (hd, 118 if K != 'curtain' else 134))]
            for a in ([y0, y1] + ([y0 + h * .28] if K in ('shutter', 'arch') else [])): [im.rectangle([x0, a - fw / 2, x1, a + fw / 2], fill=f) for im, f in ((d, fr), (gd, 0), (ld, 0), (hd, 118 if K != 'curtain' else 134))]
            if K == 'arch': [im.pieslice([x0 - 1, y0 - w * .5, x1 + 1, y0 + w * .5], 180, 360, fill=f) for im, f in ((d, (26, 30, 34)), (gd, 255), (hd, 100))]; d.arc([x0 - c * .05, y0 - w * .5 - c * .05, x1 + c * .05, y0 + w * .5 + c * .05], 180, 360, fill=shade(q['wall'], 1.1), width=int(c * .05))
            if K in ('shutter', 'pair', 'wide', 'arch'): d.rectangle([x0 - c * .04, y1, x1 + c * .04, y1 + c * .035], fill=shade(q['wall'], 1.07)); hd.rectangle([x0 - c * .04, y1, x1 + c * .04, y1 + c * .035], fill=150)          # sill
            if 'shut' in q and (K == 'shutter' or r.rand() < .5):
                sw = w * .5
                for sx in (x0 - sw - c * .01, x1 + c * .01):
                    d.rectangle([sx, y0, sx + sw, y1], fill=shade(q['shut'], r.uniform(.92, 1.06))); hd.rectangle([sx, y0, sx + sw, y1], fill=139)
                    for k in range(1, int(h / 9)): d.line([(sx + 4, y0 + k * 9), (sx + sw - 4, y0 + k * 9)], fill=shade(q['shut'], .72), width=2)
            if K == 'balcony':
                yb = y + c * .985; bw = c * (.40 if q['w'] < .6 else .495); xm = x + c / 2; rail = yb - c * .30
                d.rectangle([xm - bw, yb - c * .035, xm + bw, yb], fill=shade(q['wall'], 1.05)); hd.rectangle([xm - bw, yb - c * .04, xm + bw, yb], fill=220); gd.rectangle([xm - bw, yb - c * .035, xm + bw, yb], fill=0); ld.rectangle([xm - bw, yb - c * .035, xm + bw, yb], fill=0)
                if q['w'] < .6:                                       # iron railing
                    for k in range(17): a = xm - bw + 2 * bw * k / 16; d.line([(a, rail), (a, yb)], fill=(46, 48, 50), width=3)
                    d.line([(xm - bw, rail), (xm + bw, rail)], fill=(40, 42, 44), width=6)
                else: ov = Image.new('RGBA', (int(2 * bw), int(c * .27)), (150, 178, 186, 110)); wall.paste(ov, (int(xm - bw), int(rail)), ov); d.line([(xm - bw, rail), (xm + bw, rail)], fill=(196, 200, 202), width=5)      # glass railing
        if K in ('mixed', 'modern', 'wide', 'pair', 'stone', 'shutter'): d.rectangle([0, (j + 1) * c - c * .025, N * S, (j + 1) * c], fill=shade(q['wall'], 1.05)); hd.rectangle([0, (j + 1) * c - c * .03, N * S, (j + 1) * c], fill=140)
    if K == 'shed':
        for k in range(int(N * S / 14)): hd.line([(k * 14, 0), (k * 14, N * S)], fill=118, width=4)
    dn = lambda im: np.asarray(im.resize((N, N), Image.LANCZOS)).astype(np.float32) / 255
    col, hm, g, em = dn(wall), dn(hmap), dn(gl), dn(lit); wrap = lambda a, s: cv2.GaussianBlur(np.tile(a, (3, 3)), (0, 0), s)[N:2 * N, N:2 * N]
    ao = np.clip(1 - np.clip(wrap(hm, 5) - hm, 0, 1) * 3.2 - np.clip(wrap(hm, 16) - hm, 0, 1) * 1.6, .25, 1); over = np.zeros_like(hm)                  # corners get less light, ledges throw a shadow downwards
    for k in range(1, 30): over = np.maximum(over, np.roll(hm, k, 0) - hm - k * .010)
    ao *= 1 - np.clip(over * 2.6, 0, .55); grain = noise(N, N, 32, seed, 4); streak = cv2.GaussianBlur(noise(N, N, 90, seed + 1, 2), (0, 0), sigmaX=.8, sigmaY=22); wl = (.90 + .16 * grain) * (.90 + .20 * streak)
    col = col * (ao * (g + (1 - g) * wl))[..., None]; save('f_' + name, col, g); cv2.imwrite(os.path.join(OUT, 'f_' + name + '_lit.jpg'), (cv2.resize(np.clip(em, 0, 1), (512, 512), interpolation=cv2.INTER_AREA) * 255).astype(np.uint8)[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 90])
def fronts(names=None):
    for i, (n, q) in enumerate(STY.items()):
        if not names or n in names: front(n, q, 100 + i)

if __name__ == '__main__':
    todo = sys.argv[1:] or ['crowd', 'fence', 'boards', 'fronts']
    for t in todo: fronts([t]) if t in STY else globals()[t]()
