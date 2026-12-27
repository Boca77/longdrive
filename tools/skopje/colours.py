"""
Measures what colours walls have in each part of the city, from the small pictures that `city.py` of the references
has fetched from Mapillary. Only the colours are kept, five for each square of 256 m.
    python tools/skopje/colours.py folder
"""
import glob, json, os, sys
from concurrent.futures import ProcessPoolExecutor
import cv2, numpy as np
from common import X0, Z0, first

HERE = os.path.dirname(os.path.abspath(__file__))
WANT = 5

def walls(path):
    """Pixels that are most likely plaster, brick or concrete, as if seen in white light."""
    a = cv2.imread(path)
    if a is None: return np.zeros((0, 3), np.float32)
    h, w = a.shape[:2]; f = a[..., ::-1].astype(np.float32) / 255
    # Asphalt is grey, so whatever tint it has comes from the light.
    road = f[int(h * .8):int(h * .95), int(w * .3):int(w * .7)].reshape(-1, 3); m = np.median(road, 0)
    if m.min() > 0.12: f = np.clip(f * (m.mean() / m) ** 0.75, 0, 1)
    b = f[int(h * .16):int(h * .56)]; hsv = cv2.cvtColor(b, cv2.COLOR_RGB2HSV); H, S, V = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    sky = (V > 0.72) & (S < 0.13) | (H > 180) & (H < 262) & (S > 0.1) & (V > 0.4)
    # Clouds are bright all the way up: whatever bright there is that touches the top is sky.
    n, lab = cv2.connectedComponents((V > 0.68).astype(np.uint8)); top = np.unique(lab[0]); sky |= np.isin(lab, top[top > 0])
    green = (H > 52) & (H < 170) & (S > 0.12) | (H > 38) & (H < 60) & (S > 0.42) & (V < 0.6)
    # Glass, buses and jeans are blue, and hardly any wall is.
    blue = (H > 160) & (H < 335) & (S > 0.09); grey = cv2.cvtColor((b * 255).astype(np.uint8), cv2.COLOR_RGB2GRAY); busy = cv2.blur(np.abs(cv2.Laplacian(grey, cv2.CV_32F)), (5, 5))
    ok = ~sky & ~green & ~blue & (V > 0.3) & (busy < 26) & (S < 0.62)
    return b[ok][::3]

def cell(job):
    key, paths = job; px = [walls(p) for p in paths]; px = [p[np.random.default_rng(1).permutation(len(p))[:900]] for p in px if len(p) > 60]
    if len(px) < 3: return key, None
    v = np.vstack(px); lab = cv2.cvtColor(v[None], cv2.COLOR_RGB2Lab)[0]
    # The same wall is bright in the sun and dark in the shade: tones count more than light.
    k = lab * (0.45, 1.5, 1.5); cv2.setRNGSeed(3)
    _, l, _ = cv2.kmeans(k.astype(np.float32), 7, None, (3, 30, 0.2), 2, cv2.KMEANS_PP_CENTERS); l = l.ravel()
    out = []
    for i in range(7):
        q = lab[l == i]
        if len(q) < len(v) * 0.04: continue
        c = np.r_[np.percentile(q[:, 0], 72), np.median(q[:, 1:], 0)]
        # Cars and dirt are neither light nor coloured.
        if c[0] < 46 and np.hypot(c[1], c[2]) < 9: continue
        # Much of what is grey is haze or pavement.
        out.append((len(q) / len(v) * (0.4 if np.hypot(c[1], c[2]) < 6 else 1), *c))
    return key, out or None

def inside(key): i, j = map(int, key.split('-')); return first(X0 + i * 256, Z0 + j * 256)

def main(folder):
    jobs = []
    for f in glob.glob(folder + '/*-*.json'):
        d = json.load(open(f)); p = [f"{folder}/thumbs/{i['id']}.jpg" for i in d['images']]
        if len(p) > 2 and not os.path.basename(f).startswith('-') and '--' not in f: jobs.append((os.path.basename(f)[:-5], p))
    with ProcessPoolExecutor(6) as pool: made = dict(pool.map(cell, jobs, chunksize=12))
    made = {k: v for k, v in made.items() if v}; out = {}
    for key, own in made.items():
        i, j = map(int, key.split('-')); bag = []
        # Next door it looks much the same, which evens out what a few pictures got wrong.
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1): bag += [(w * (1 if di == dj == 0 else 0.22), *c) for w, *c in made.get(f'{i + di}-{j + dj}', [])]
        bag.sort(reverse=True); keep = []
        for w, *c in bag:
            for q in keep:
                if np.hypot(q[2] - c[1], q[3] - c[2]) < 5 and abs(q[1] - c[0]) < 12: q[0] += w; break
            else: keep.append([w, *c])
        keep.sort(reverse=True); keep = keep[:WANT]; mean = np.average([q[1] for q in keep], weights=[q[0] for q in keep]); cols = []
        for w, l, a, b in keep:
            # Plaster in the sun is about this light.
            l = np.clip(78 + (l - mean) * 0.62, 52, 91); rgb = cv2.cvtColor(np.float32([[[l, a * 1.12, b * 1.12]]]), cv2.COLOR_Lab2RGB)[0, 0]; cols.append([round(w, 3), *(int(v) for v in np.clip(rgb * 255, 0, 255))])
        out[key] = cols
    if os.environ.get('AROUND'):
        # The squares of the first map stay as they were measured.
        old = json.load(open(os.path.join(HERE, 'colours.json'))); out = {**{k: v for k, v in old.items() if inside(k)}, **{k: v for k, v in out.items() if not inside(k)}}
    json.dump(out, open(os.path.join(HERE, 'colours.json'), 'w'), separators=(',', ':')); print(len(jobs), 'squares', len(out), 'with colours')

if __name__ == '__main__': main(sys.argv[1])
