"""Packs photographed surfaces (Poly Haven and ambientCG, both CC0) for the app. Each one becomes <name>.jpg (colour) and <name>_n.png (slope left-right, slope up-down, height, roughness).
Asphalt is grey, so it is one file: <name>_n.png with brightness in place of height. Run: python -I Tools/surfaces.py <folder with the downloads>"""
import sys, os, glob, zipfile, json
import numpy as np, cv2
SRC = sys.argv[1]; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../Assets/Resources/surf'); os.makedirs(OUT, exist_ok=True)

def maps(i):
    """colour, normal (OpenGL: green up), height, roughness, each 0..1 float"""
    z = os.path.join(SRC, i, i + '.zip')
    if os.path.exists(z):
        z = zipfile.ZipFile(z); f = lambda m: next((q for q in z.namelist() if m in q), None); rd = lambda m, fl: cv2.imdecode(np.frombuffer(z.read(f(m)), np.uint8), fl) if f(m) else None
        return rd('_Color.', 1), rd('_NormalGL.', 1), rd('_Displacement.', 0), rd('_Roughness.', 0)
    g = lambda m: next((q for q in glob.glob(os.path.join(SRC, i, '**', '*'), recursive=True) if os.path.basename(q).lower().startswith(m)), None); rd = lambda m, fl: cv2.imread(g(m), fl)
    return rd('diff', 1), rd('nor', 1), rd('disp', 0), rd('arm', 1)[..., 1]
def small(a, n): return cv2.resize(a, (n, n), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
def lin(c): return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - .055)
def even(c, k, sigma):
    """takes out the slow light and dark areas that give a repeating picture away"""
    b = cv2.GaussianBlur(np.concatenate([np.concatenate([c] * 3, 1)] * 3, 0), (0, 0), sigma); n = c.shape[0]; b = b[n:2 * n, n:2 * n]; m = c.mean((0, 1)); return np.clip(c * (m / np.maximum(b, .02)) ** k, 0, 1)
def turn(c, hue=None, sat=1, gain=1):
    """target colour (mean, sRGB) and saturation"""
    l = lin(c); g = (l @ np.float32([.0722, .7152, .2126]))[..., None]; l = g + (l - g) * sat
    if hue is not None: l = l * (lin(np.float32(hue[::-1]) / 255) / np.maximum(l.mean((0, 1)), 1e-4))
    return srgb(l * gain)
def save(name, src, size=1024, hue=None, sat=1, flat=.85, sigma=60, rough=None):
    c, n, h, r = maps(src); c, n, h, r = small(c, size), small(n, size), small(h, size), small(r, size); c = turn(even(c, flat, sigma), hue, sat); h = (h - h.min()) / max(np.ptp(h), 1e-3)
    if rough is not None: r = np.clip(r - r.mean() + rough, 0, 1)
    cv2.imwrite(os.path.join(OUT, name + '.jpg'), (c * 255 + .5).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 93, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
    pk = np.stack([h, n[..., 1], n[..., 2], r], -1); cv2.imwrite(os.path.join(OUT, name + '_n.png'), (pk * 255 + .5).astype(np.uint8)); print(name, src, 'mean', (c.mean((0, 1))[::-1] * 255).round().astype(int), 'rough %.2f' % r.mean())
def grey(name, src, size=1024, rough=.8, gain=1):
    """brightness (average one half), slopes, roughness"""
    c, n, h, r = maps(src); c, n, r = small(c, size), small(n, size), small(r, size); g = lin(even(c, .95, 50)) @ np.float32([.0722, .7152, .2126]); g = np.clip(.5 + (g / g.mean() - 1) * .5 * gain, 0, 1); r = np.clip(r - r.mean() + rough, 0, 1)
    pk = np.stack([g, n[..., 1], n[..., 2], r], -1); cv2.imwrite(os.path.join(OUT, name + '_n.png'), (pk * 255 + .5).astype(np.uint8)); print(name, src, 'spread %.3f' % g.std())

if __name__ == '__main__':
    grey('asphalt', 'Asphalt031', rough=.78); grey('concrete', 'Concrete034', rough=.8, gain=1.2)
    save('grass', 'Grass004', hue=(88, 106, 48), sat=.9); save('lawn', 'Grass005', hue=(84, 112, 44), sat=.85); save('dry', 'withered_grass', hue=(150, 138, 96), sat=.9); save('forest', 'forrest_ground_01', hue=(98, 92, 60))
    save('gravel', 'Gravel041', hue=(186, 172, 146), sat=1.1); save('sand', 'aerial_sand', hue=(196, 170, 132), flat=.6); save('earth', 'sand_01', hue=(150, 128, 94), flat=.7); save('pave', 'clean_asphalt', hue=(112, 110, 106), flat=.5); save('iron', 'corrugated_iron_02', flat=.3, hue=(170, 172, 174), sat=.4)
    print(sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT) if not f.endswith('.meta')) // 1024, 'KB')
