"""Turns Poly Haven's HDR skies (CC0) into what the app needs: a picture of the sky, a set of blurred reflections, the soft light it
gives, and the direction, colour and strength of its sun. Run: python -I Tools/skies.py <folder with the .hdr files>"""
import sys, os, json, math, concurrent.futures as cf
os.environ['OPENCV_IO_ENABLE_OPENEXR'] = '0'
import numpy as np, cv2

SRC = sys.argv[1]; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../Assets/Resources/sky'); os.makedirs(OUT, exist_ok=True)
# id: source, brightness of a white sheet lying in the open (picks the exposure), extra colour
SKIES = {
    'fair': ('kloofendal_48d_partly_cloudy_puresky', 1.75), 'clouds': ('kloofendal_38d_partly_cloudy_puresky', 1.7), 'clear': ('kloofendal_43d_clear_puresky', 1.75), 'summer': ('sunflowers_puresky', 1.75),
    'coast': ('table_mountain_1_puresky', 1.7), 'veld': ('mpumalanga_veld_puresky', 1.7), 'grey': ('kloofendal_overcast_puresky', 1.0), 'rain': ('overcast_soil_puresky', .82), 'sunset': ('qwantani_sunset_puresky', 1.1), 'dusk': ('qwantani_dusk_2_puresky', .5),
}
LOW = math.radians(5.6)                      # the picture goes this far below the horizon

def dirs(h, w):
    v = (np.arange(h) + .5) / h * math.pi; u = (np.arange(w) + .5) / w * 2 * math.pi - math.pi
    s = np.sin(v)[:, None]; return np.stack([s * np.sin(u)[None], np.repeat(np.cos(v)[:, None], w, 1), s * np.cos(u)[None]], -1).astype(np.float32)
def octa(n):
    """directions of an octahedral map, y up"""
    a = (np.arange(n) + .5) / n * 2 - 1; x, z = np.meshgrid(a, a); y = 1 - abs(x) - abs(z); f = y < 0
    X = np.where(f, (1 - abs(z)) * np.where(x >= 0, 1, -1), x); Z = np.where(f, (1 - abs(x)) * np.where(z >= 0, 1, -1), z); d = np.stack([X, y, Z], -1); return (d / np.linalg.norm(d, axis=-1, keepdims=True)).astype(np.float32)
def look(img, d):
    h, w = img.shape[:2]; u = (np.arctan2(d[..., 0], d[..., 2]) / (2 * math.pi) + .5) * w - .5; v = np.arccos(np.clip(d[..., 1], -1, 1)) / math.pi * h - .5
    return cv2.remap(img, u.astype(np.float32), v.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
def lum(c): return c @ np.array([.2126, .7152, .0722], np.float32)

def make(name):
    src, white = SKIES[name]; img = cv2.imread(os.path.join(SRC, src, src + '_4k.hdr'), cv2.IMREAD_ANYDEPTH | cv2.IMREAD_COLOR)[..., ::-1].astype(np.float32); H, W = img.shape[:2]
    # the sun: the brightest spot, how much more it gives than the sky around it
    small = cv2.resize(img, (1024, 512), interpolation=cv2.INTER_AREA); L = lum(small); L[256:] = 0; y, x = np.unravel_index(np.argmax(cv2.GaussianBlur(L, (0, 0), 1.2)), L.shape); D = dirs(512, 1024); sun = D[y, x]
    solid = (2 * math.pi / 1024) * (math.pi / 512) * np.sin((np.arange(512) + .5) / 512 * math.pi)[:, None]; ang = np.degrees(np.arccos(np.clip(D @ sun, -1, 1))); core, ring = ang < 3.2, (ang > 4) & (ang < 6.5) & (D[..., 1] > 0)
    around = np.median(small[ring], 0).astype(np.float32); k = 1.0; extra = np.maximum(small - around, 0) * core[..., None]; Esun = (extra * solid[..., None]).sum((0, 1)); sky = np.where(core[..., None], np.minimum(small, around * 1.6), small); up = D[..., 1] > 0
    Esky = (sky * (D[..., 1:2] * solid[..., None]) * up[..., None]).sum((0, 1)); flat = (lum(Esun) * max(sun[1], .02) + lum(Esky)) / math.pi; k = np.float32(white / flat)
    if lum(Esun) * max(sun[1], .02) < .08 * lum(Esky): Esun = Esun * 0
    # the light of the sky as nine numbers per colour (spherical harmonics), already spread the way a matt surface receives it
    P = D[up]; S = sky[up] * k * np.repeat(solid, 1024, 1)[up][:, None]; X, Y, Z = P.T; B = [0.282095 * np.ones_like(X), .488603 * Y, .488603 * Z, .488603 * X, 1.092548 * X * Y, 1.092548 * Y * Z, .315392 * (3 * Z * Z - 1), 1.092548 * X * Z, .546274 * (X * X - Y * Y)]
    sh = [[float((S[:, c] * b).sum() * a) for c in range(3)] for b, a in zip(B, [math.pi] + [2 * math.pi / 3] * 3 + [math.pi / 4] * 5)]; sh = [[v / math.pi for v in q] for q in sh]
    # the picture
    n = int(round((math.pi / 2 + LOW) / math.pi * H)); pic = cv2.resize(img[:n], (4096, 1024), interpolation=cv2.INTER_AREA) * k; e = pic / (1 + pic); del pic; e = np.where(e <= .0031308, 12.92 * e, 1.055 * np.maximum(e, np.float32(1e-6)) ** np.float32(1 / 2.4) - np.float32(.055)).astype(np.float32)
    cv2.imwrite(os.path.join(OUT, name + '.jpg'), (np.clip(e, 0, 1) * 255 + .5).astype(np.uint8)[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 93, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
    # reflections, sharp to blurred. The sun itself is left out: the shaders add it. Below the horizon the colour just above it carries on.
    full = cv2.resize(img, (2048, 1024), interpolation=cv2.INTER_AREA) * k; del img; A = dirs(1024, 2048); hot = np.degrees(np.arccos(np.clip(A @ sun, -1, 1))) < 5; full = np.where(hot[..., None], np.minimum(full, around * k * 2.2), full); hz = full[500:510].mean(0, keepdims=True); full[512:] = cv2.GaussianBlur(np.repeat(hz, 9, 0), (0, 0), 30)[4:5]
    env = [look(full, octa(256))]; mid = cv2.resize(full, (256, 128), interpolation=cv2.INTER_AREA); M = dirs(128, 256).reshape(-1, 3); wm = np.repeat(np.sin((np.arange(128) + .5) / 128 * math.pi), 256).astype(np.float32); C = mid.reshape(-1, 3)
    for size, rough in [(128, .2), (64, .36), (32, .55), (16, .78), (8, 1)]:
        d = octa(size).reshape(-1, 3); a2 = rough ** 4; out = np.zeros_like(d)
        for i in range(0, len(d), 128):
            c = np.clip(d[i:i + 128] @ M.T, 0, 1); h2 = (1 + c) / 2; w = c * a2 / ((h2 * (a2 - 1) + 1) ** 2) * wm; out[i:i + 128] = (w @ C) / w.sum(1, keepdims=True)
        env.append(out.reshape(size, size, 3))
    half = np.concatenate([np.concatenate([q, np.ones_like(q[..., :1])], -1).astype(np.float16).ravel() for q in env]); half.tofile(os.path.join(OUT, name + '.bytes'))
    top, hor = mid[:40].mean((0, 1)), full[486:508].mean((0, 1)); az, el = math.degrees(math.atan2(sun[0], sun[2])), math.degrees(math.asin(sun[1]))
    # what far things fade into, seen all the way round: one colour for each eighth of the horizon
    fog = [[float(v) for v in full[470:506, q * 256:(q + 1) * 256].mean((0, 1))] for q in range(8)]
    return dict(id=name, sun=[float(v) for v in Esun * k / math.pi], dir=[float(v) for v in sun], sh=[v for q in sh for v in q], top=[float(v) for v in top], hor=[float(v) for v in hor], fog=[v for q in fog for v in q]), f'{name:7} sun {el:5.1f} up, share of the light {lum(Esun) * max(sun[1], .02) / (math.pi * flat):.2f}, sun {np.round(Esun * k / math.pi, 2)}, sky {np.round(np.array(sh[0]) * .282, 2)}, horizon {np.round(hor, 2)}'

if __name__ == '__main__':
    with cf.ProcessPoolExecutor(1) as ex: res = list(ex.map(make, SKIES))
    json.dump({'skies': [r[0] for r in res]}, open(os.path.join(OUT, 'skies.json'), 'w')); print('\n'.join(r[1] for r in res)); print(sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)) // 1024, 'KB')
