"""Joins the pictures from trees.mjs into <name>.png (colour and outline) and <name>_n.png (which way the leaves face, how much sky they see). python -I Tools/trees.py <folder> <out> names..."""
import sys, os, json
import numpy as np, cv2
src, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True); meta = {}
def bleed(c, a, r=14):
    """carries the leaf colours outwards, so the outline has no dark rim when it is shrunk"""
    m = (a > .02).astype(np.float32); x = c * m[..., None]; f = c.copy(); known = m.copy()
    for s in [1, 2, 4, 8, 24]:
        w = cv2.GaussianBlur(m, (0, 0), s); b = cv2.GaussianBlur(x, (0, 0), s) / np.maximum(w, 1e-4)[..., None]; t = (known < .5) & (w > .003); f[t] = b[t]; known[t] = 1
    f[known < .5] = (x.sum((0, 1)) / m.sum()); return f
for n in sys.argv[3:]:
    j = json.load(open(os.path.join(src, n + '.json'))); C, N = [], []
    for v in range(j['views']):
        a = np.fromfile(os.path.join(src, f'{n}.{v}.rgba'), np.uint8).reshape(j['ch'], j['cw'], 4).astype(np.float32) / 255; b = np.fromfile(os.path.join(src, f'{n}.{v}.nrm'), np.uint8).reshape(j['ch'], j['cw'], 4).astype(np.float32) / 255
        al = np.clip(a[..., 3] * 1.12, 0, 1); C.append(np.dstack([bleed(a[..., :3], a[..., 3]), al])); N.append(bleed(b[..., :3], a[..., 3]))
    c, q = np.hstack(C), np.hstack(N); cv2.imwrite(os.path.join(out, n + '.png'), (c[..., [2, 1, 0, 3]] * 255 + .5).astype(np.uint8)); cv2.imwrite(os.path.join(out, n + '_n.png'), (q[..., [2, 1, 0]] * 255 + .5).astype(np.uint8)); print(n, c.shape, j, 'mean colour', (c[..., :3][c[..., 3] > .5].mean(0) * 255).round())
