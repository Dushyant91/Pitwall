"""Puts the finished tree pictures into the app: sizes the graphics chip likes, and for each view a tight outline (8 corners) so little empty picture is drawn.
Run: python Tools/treepack.py   (after trees.mjs and trees.py) -> Assets/Resources/tree/*.png, Tools/trees.json"""
import json, os, cv2, numpy as np
from itertools import combinations
from scipy.optimize import linprog
SRC, OUT = 'Tools/work/trees', 'Assets/Resources/tree'; os.makedirs(OUT, exist_ok=True)
KINDS = ['pine', 'spruce', 'broad', 'oak', 'eucalyptus', 'umbrella', 'poplar', 'shrub', 'marram', 'palm']; info = {}
def fit(ys, need, lv):
    """narrowest outline through the levels lv that still covers every row"""
    n = len(lv); A, b = [], []; c = np.zeros(n)
    for i in range(n - 1): c[i] += (lv[i + 1] - lv[i]) / 2; c[i + 1] += (lv[i + 1] - lv[i]) / 2
    for y, w in zip(ys, need):
        i = min(max(np.searchsorted(lv, y, 'right') - 1, 0), n - 2); t = (y - lv[i]) / (lv[i + 1] - lv[i]); r = np.zeros(n); r[i] = -(1 - t); r[i + 1] = -t; A.append(r); b.append(-w)
    q = linprog(c, A_ub=np.array(A), b_ub=np.array(b), bounds=[(0, .5)] * n, method='highs'); return (q.fun, q.x) if q.status == 0 else (9, None)
for k in KINDS:
    j = json.load(open(f'{SRC}/{k}.json')); im = cv2.imread(f'{SRC}/out/{k}.png', -1); nm = cv2.imread(f'{SRC}/out/{k}_n.png', -1); H, W = im.shape[:2]; V = j['views']; cw = W // V; polys = []; cover = 0
    for v in range(V):
        a = cv2.dilate(im[:, v * cw:(v + 1) * cw, 3], np.ones((5, 5), np.uint8)) > 40; rows = 48; ys, L, R = [], [], []
        for r in range(rows):
            s = a[int(H * r / rows):int(H * (r + 1) / rows)].any(0); x = np.where(s)[0]; l, q = (0, 0) if len(x) == 0 else (max(0, .5 - x[0] / cw), max(0, (x[-1] + 1) / cw - .5))
            for e in (r, r + 1): ys.append(1 - e / rows); L.append(min(.5, l)); R.append(min(.5, q))
        full = np.where(a.any(1))[0]; top = min(1, 1 - full[0] / H + .005); best = None; ys = np.array(ys); keep = ys <= top + .021; Y, L, R = np.minimum(ys[keep], top), np.array(L)[keep], np.array(R)[keep]
        for p, q in combinations(np.linspace(.04, .96, 13) * top, 2):
            lv = np.array([0, p, q, top]); fl, wl = fit(Y, L, lv)
            if fl < 9:
                fr, wr = fit(Y, R, lv)
                if fr < 9 and (best is None or fl + fr < best[0]): best = (fl + fr, lv, wl, wr)
        if best is None: best = (1, np.array([0, .33, .66, 1]) * top, np.full(4, .5), np.full(4, .5))
        cover += best[0]; polys.append([[round(float(e), 4) for e in best[i]] for i in (1, 2, 3)])
    pw = 4096 if W >= 2500 else 2048; ph = 1024      # phones get half of it, see Importers in ProjectSetup.cs
    if k in ('shrub', 'marram'): pw, ph = 2048, 512
    al = im[..., 3:].astype(np.float32) / 255; c = cv2.resize(im[..., :3], (pw, ph), interpolation=cv2.INTER_AREA if pw < W else cv2.INTER_CUBIC); a = cv2.resize(im[..., 3], (pw, ph), interpolation=cv2.INTER_AREA if pw < W else cv2.INTER_CUBIC)
    cv2.imwrite(f'{OUT}/{k}.png', np.dstack([c, a])); cv2.imwrite(f'{OUT}/{k}_n.png', cv2.resize(nm, (pw // 2, ph // 2), interpolation=cv2.INTER_AREA)); lin = (im[..., :3][im[..., 3] > 128] / 255.) ** 2.2
    info[k] = {'w': j['w'], 'h': j['h'], 'views': V, 'poly': polys}; print(f'{k:10s} {W}x{H} -> {pw}x{ph}  {j["w"]} x {j["h"]} m  drawn {cover / V:.0%} of the picture, real {np.mean(al > .4):.0%}  colour {lin.mean(0)[::-1].round(3)}')
json.dump(info, open('Tools/trees.json', 'w'))
