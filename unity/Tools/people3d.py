"""Packs the 3D people of people3d.mjs for the best graphics on a PC (Folk.cs, PWPeople.shader). Writes into Assets/Resources/surf:
people3d.png       numbers, not a picture: where every corner of every person is in every moment of every pose, which way it faces, how much light gets there, and the triangles of four levels of detail
people3d_skin.png  what they wear; see-through is hair, and on bodies how much of a spot is cloth and not skin
and Assets/Resources/people3d.json: who is where in those, and who sits where in crowd.png, so that a 3D person takes over from the picture of the same person.
Run: python Tools/people3d.py <rocketbox folder> <folder of people3d.mjs>       (PW_PEOPLE: the pictures of people.mjs, as for kit.py)"""
import sys, os, json, glob, struct, re, numpy as np, cv2, trimesh
from PIL import Image
import kit
SRC, BIN = sys.argv[1:3]; OUT = os.path.join(kit.RES, 'surf'); W = 2048; LOD = [1800, 640, 220, 84]; CELL = 512; AW, AH = 4096, 2048
files = sorted(glob.glob(BIN + '/*.bin')); assert len(files) == 13, len(files)
atlas = np.zeros((AH, AW, 4), np.uint8); frames, infos, tris, folk = [], [], [], []; first = 0; info0 = 0; tri0 = 0
def cell(i, size=CELL): n = AW // size; return (i % n) * size, (i // n) * size
def tga(name, kind):
    f = glob.glob(f'{SRC}/{name}/*_{kind}_color.tga'); return np.asarray(Image.open(f[0]).convert('RGBA')) if f else None
def spread(a):
    """the black between the pieces of a picture takes the colour next to it, so that nobody gets dark seams from afar"""
    a = a[..., :3].astype(np.float32); k = (a.max(-1) > 6).astype(np.float32)[..., None]; out, w = a * k, k.copy(); full = out / np.maximum(w, 1e-3); have = k > 0
    for s in (2, 5, 12, 30, 80): b = cv2.GaussianBlur(a * k, (0, 0), s); q = cv2.GaussianBlur(k, (0, 0), s)[..., None]; new = ~have & (q > .02); full = np.where(new, b / np.maximum(q, 1e-3), full); have |= new
    return np.clip(np.where(have, full, 60), 0, 255).astype(np.uint8)
def octa(n):
    n = n / np.maximum(np.abs(n).sum(-1, keepdims=True), 1e-9); xy = n[..., :2].copy(); low = n[..., 2] < 0; s = np.where(n[..., :2] >= 0, 1, -1); xy[low] = ((1 - np.abs(n[..., 1::-1])) * s)[low]; return np.clip((xy * .5 + .5) * 255 + .5, 0, 255).astype(np.uint8)
rays = np.random.RandomState(3).normal(size=(56, 3)); rays /= np.linalg.norm(rays, axis=1, keepdims=True)
for i, f in enumerate(files):
    b = open(f, 'rb').read(); n = struct.unpack('<I', b[:4])[0]; h = json.loads(b[4:4 + n]); o = 4 + n + (4 - n % 4) % 4; V = h['corners']; name = h['name']
    info = np.frombuffer(b, '<f4', V * 6, o).reshape(-1, 6); o += V * 24; ix = []
    for c in h['levels']: ix.append(np.frombuffer(b, '<u4', c, o).astype(np.int64)); o += c * 4
    F = sum(p['frames'] for p in h['poses']); P = np.frombuffer(b, '<f4', F * V * 3, o).reshape(F, V, 3).copy(); same = np.unique(np.round(P[0] * 2e3).astype(int), axis=0, return_inverse=True)[1].ravel(); T0 = ix[0].reshape(-1, 3)
    # ---- the pictures: body, head, hair
    q = kit.WEAR[name]; uv = info[:, :2] - np.floor(info[:, :2] - 1e-6); mat = info[:, 2].astype(int); at = np.zeros((V, 2)); body = spread(tga(name, 'body')); small = lambda a, s: cv2.resize(a, (s, s), interpolation=cv2.INTER_AREA); small_b = small(body, CELL); hsv = cv2.cvtColor(small_b.astype(np.float32) / 255, cv2.COLOR_RGB2HSV)
    skin = ((hsv[..., 0] > 7) & (hsv[..., 0] < 31) & (hsv[..., 1] > .24) & (hsv[..., 1] < .72) & (hsv[..., 2] > .12)).astype(np.float32); skin = np.clip(cv2.GaussianBlur(skin, (0, 0), 1.2) * 2 - .7, 0, 1)
    x, y = cell(i); atlas[y:y + CELL, x:x + CELL] = np.dstack([small_b, ((1 - skin) * 255).astype(np.uint8)]); x1, y1 = cell(13 + i); atlas[y1:y1 + CELL, x1:x1 + CELL] = np.dstack([small(spread(tga(name, 'head')), CELL), np.full((CELL, CELL), 255, np.uint8)])
    hair = tga(name, 'opacity'); hx, hy = (26 + i // 4) % 8 * CELL + i % 2 * 256, (26 + i // 4) // 8 * CELL + i % 4 // 2 * 256
    if hair is not None:
        a = hair[..., 3:].astype(np.float32) / 255; c = hair[..., :3].astype(np.float32); s = lambda e: cv2.resize(e, (256, 256), interpolation=cv2.INTER_AREA).reshape(256, 256, -1); k = s(a); col = s(c * a) / np.maximum(k, 1e-3); blur = cv2.GaussianBlur(s(c * a), (0, 0), 12) / np.maximum(cv2.GaussianBlur(k, (0, 0), 12)[..., None], 1e-3)
        atlas[hy:hy + 256, hx:hx + 256] = np.clip(np.dstack([np.where(k > .1, col, blur), np.clip(k * 1.25, 0, 1) * 255]), 0, 255).astype(np.uint8)
    pad = 1.5
    for m, (cx, cy, s) in enumerate([(x, y, CELL), (x1, y1, CELL), (hx, hy, 256)]): k = mat == m; at[k, 0] = (cx + np.clip(uv[k, 0] * s, pad, s - pad)) / AW; at[k, 1] = 1 - (cy + np.clip((1 - uv[k, 1]) * s, pad, s - pad)) / AH
    # ---- how bright shirt and trousers are, so that new colours keep the folds
    lum = small_b.astype(np.float32) @ np.float32([.3, .59, .11]) / 255; px = np.clip((uv[:, 0] * CELL).astype(int), 0, CELL - 1), np.clip(((1 - uv[:, 1]) * CELL).astype(int), 0, CELL - 1); L = lum[px[1], px[0]]; cl = (1 - skin)[px[1], px[0]]; up = (mat == 0) & (info[:, 3] > .7); sh = up & (info[:, 5] > q['hem']) & ((cl > .5) | bool(q.get('long'))); lg = up & (info[:, 5] < q['hem']) & ((cl > .5) | (not q.get('bare')))
    ref = [max(float(np.percentile(L[k], 60)) if k.sum() > 9 else .3, .05) for k in (sh, lg)]
    # ---- poses
    poses = []; f0 = 0; tex = np.zeros((F, V, 2, 4), np.uint8)
    for p in h['poses']:
        A = P[f0:f0 + p['frames']]; mid = A[len(A) // 2]; mesh = trimesh.Trimesh(mid, T0, process=False)
        for k, X in enumerate(A):
            fn = np.cross(X[T0[:, 1]] - X[T0[:, 0]], X[T0[:, 2]] - X[T0[:, 0]]); N = np.zeros((same.max() + 1, 3)); [np.add.at(N, same[T0[:, c]], fn) for c in range(3)]; N = N[same]; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
            if k == 0 and ((X - X.mean(0)) * N).sum() < 0: raise SystemExit('inside out: ' + name)
            Q = [np.clip(np.round((X[:, 0] + 1.2) / 2.4 * 2047), 0, 2047), np.clip(np.round((X[:, 1] + .05) / 2.4 * 2047), 0, 2047), np.clip(np.round((X[:, 2] + 1.2) / 2.4 * 1023), 0, 1023)]; code = (Q[0].astype(np.uint32) | Q[1].astype(np.uint32) << 11 | Q[2].astype(np.uint32) << 22); tex[f0 + k, :, 0] = code.view(np.uint8).reshape(-1, 4); tex[f0 + k, :, 1, :2] = octa(N)
        X = mid; N = np.zeros((same.max() + 1, 3)); fn = np.cross(X[T0[:, 1]] - X[T0[:, 0]], X[T0[:, 2]] - X[T0[:, 0]]); [np.add.at(N, same[T0[:, c]], fn) for c in range(3)]; N = N[same]; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        D = N[:, None] * 1.02 + rays[None]; D /= np.linalg.norm(D, axis=2, keepdims=True); hit = mesh.ray.intersects_any((X[:, None] + N[:, None] * .012 + D * .004).repeat(1, 1).reshape(-1, 3), D.reshape(-1, 3)).reshape(V, -1).mean(1); ao = np.zeros(same.max() + 1); cnt = np.bincount(same); np.add.at(ao, same, 1 - hit); ao = (ao / cnt)[same]; tex[f0:f0 + p['frames'], :, 1, 2] = (np.clip(.12 + .88 * ao, 0, 1) * 255).astype(np.uint8)
        back = mid[(mid[:, 1] > .42) & (mid[:, 1] < .75)][:, 2]; poses.append(dict(kind=p['kind'], first=first + f0 * V, frames=p['frames'], dt=p['dt'], back=round(float(np.percentile(back, 2)), 3))); f0 += p['frames']
    frames.append(tex.reshape(-1, 4)); t = np.zeros((V, 2, 4), np.uint8); t[:, 0] = (np.clip(np.round(at * 65535), 0, 65535).astype(np.uint16)).view(np.uint8).reshape(-1, 4); t[:, 1] = np.clip(np.stack([info[:, 3] * (mat == 0), info[:, 4], info[:, 5] / 2.4, mat / 2], 1) * 255 + .5, 0, 255).astype(np.uint8); infos.append(t.reshape(-1, 4)); starts = []
    for l, c in enumerate(LOD):
        a = ix[l][:c * 3]; a = np.concatenate([a, np.full(c * 3 - len(a), a[-1])]); starts.append(tri0); tris.append(a.astype(np.uint16)); tri0 += c * 3
    folk.append(dict(name=name, corners=V, info=info0, tris=starts, shirt=round(ref[0], 3), legs=round(ref[1], 3), hem=q['hem'], sleeves=int(bool(q.get('long'))), bare=int(bool(q.get('bare'))), poses=poses)); first += F * V; info0 += V; print(name, V, 'corners', F, 'moments, shirt', round(ref[0], 2), 'legs', round(ref[1], 2), 'backs', [p['back'] for p in poses if p['kind'] == 'sit'])
A, B, C = np.concatenate(frames), np.concatenate(infos), np.concatenate(tris).view(np.uint8).reshape(-1, 4); data = np.concatenate([A, B, C]); rows = -(-len(data) // W); data = np.concatenate([data, np.zeros((rows * W - len(data), 4), np.uint8)]).reshape(rows, W, 4)
def png(name, a): p = os.path.join(OUT, name); Image.fromarray(a[::-1] if 'skin' not in name else a, 'RGBA').save(p, optimize=True); print(name, a.shape, os.path.getsize(p) // 1024, 'KB')
png('people3d.png', data); png('people3d_skin.png', atlas)
# ---- who sits where in crowd.png
seats = []; real = kit.save; kit.save = lambda *a, **k: None; kit.rs = np.random.RandomState(7); kit.crowd(seats); kit.save = real; who = {q['name']: i for i, q in enumerate(folk)}
MAN = [0, 1, 1, 2, 3, 4, 4, 5, 5, 3, 6, 6, 7, 6, 4, 3, 7, 6]; WOMAN = [0, 1, 5, 2, 3, 4, 4, 3, 2, 6, 7]; pics = {}
for f in sorted(glob.glob(kit.PEOPLE + '/*-*-*.png')): w, n, k = os.path.basename(f)[:-4].split('-'); pics.setdefault(k, []).append((w, int(n)))
out = []
for r, lay, x, w, kind, n, turned, size, shirt, legs in seats:
    name, num = pics[kind][n]; assert name == w; pose = (MAN if w[0] == 'M' else WOMAN)[num]; out += [r, lay, round(x, 3), who[w], pose, num * 37 % 41 - 20, int(turned), round(size, 3), kit.SHIRT.index(shirt) if shirt else -1, [None, '#23262e', '#8d8168', '#31415c'].index(legs) if legs else -1]
json.dump(dict(width=W, info=len(A), tris=len(A) + len(B), lod=LOD, folk=folk, shirts=[int(c[1:], 16) for c in kit.SHIRT], trousers=[0, 0x23262e, 0x8d8168, 0x31415c], seats=out), open(os.path.join(kit.RES, 'people3d.json'), 'w'), separators=(',', ':')); print(len(out) // 10, 'people in crowd.png, front ones', sum(1 for q in seats if q[1]))
