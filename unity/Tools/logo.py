"""The PITWALL lettering for the other tools, drawn from Tools/logo/lettering.svg: kit.py puts it on the boards beside the track, car_paint.py on the cars."""
import os, re, math, numpy as np, cv2
def lettering(h):
    """two masks (0..1) of letters h pixels tall, PIT and WALL, each as wide as the whole name"""
    t = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'logo', 'lettering.svg'), encoding='utf8').read(); w = float(re.search(r'viewBox="0 0 ([\d.]+) 100"', t)[1]); shift, lean = map(float, re.search(r'translate\(([\d.]+) 0\) skewX\((-?[\d.]+)\)', t).groups()); lean = math.tan(math.radians(lean))
    s = h * 4 / 100; pit = np.zeros((h * 4, math.ceil(w * s)), np.uint8); wall = pit.copy()                 # drawn four times as large and then reduced: soft edges
    for i, (at, d) in enumerate(re.findall(r'<path transform="translate\(([\d.-]+) 0\)"[^>]* d="([^"]+)"', t)):
        rings = []
        for c, q in re.findall(r'([MLQ])([^MLQZ]+)', d):
            p = np.float64(q.split()).reshape(-1, 2)
            if c == 'M': rings.append([p[0]])
            elif c == 'L': rings[-1].append(p[0])
            else: a = rings[-1][-1]; rings[-1] += [(1 - u) ** 2 * a + 2 * u * (1 - u) * p[0] + u * u * p[1] for u in (.25, .5, .75, 1)]
        cv2.fillPoly(pit if i < 3 else wall, [np.round([((float(at) + shift + x + y * lean) * s * 256, y * s * 256) for x, y in r]).astype(np.int32) for r in rings], 255, cv2.LINE_8, 8)
    return [cv2.resize(m, (round(w * h / 100), h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255 for m in (pit, wall)]
