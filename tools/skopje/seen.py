"""
What can be seen of the city from above, for all that no map tells: how many floors the houses have, by the
shadows they throw in winter; what colour their roofs are; where it is green; and where every tree stands.
    SKOPJE_DATA=<folder with the downloads> python seen.py
"""
import json, os, time
import numpy as np, shapely
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from common import *

FILE = os.path.join(DATA, 'seen.npz')
# Clear days in winter, and where the sun stood when the satellite came by.
DAYS = {d[2]: (d[3], d[4]) for d in CITY['sentinel']['winter']}
STEP, FRAME = 10, {}
# The grid of what is green, in metres.
CELL_ = 8
# Roofs: 0 is not known.
RED, BROWN, WHITE, PALE, DARK, GREEN, BLUE = range(1, 8)

def utm(x, z):
    from rasterio.warp import transform
    a, b = transform('EPSG:4326', f"EPSG:{CITY['utm']}", (LON0 + np.ravel(x) / KX).tolist(), (LAT0 - np.ravel(z) / KY).tolist())
    return np.array(a), np.array(b)
def image(name):
    d = np.load(f'{DATA}/{name}.npz'); FRAME['at'] = float(d['t'][2]), float(d['t'][5]); return d['a'].astype(np.float32)
def sample(a, x, z, order=1):
    e, n = utm(x, z); E0, N0 = FRAME['at']
    return nd.map_coordinates(a, [(N0 - n) / STEP - 0.5, (e - E0) / STEP - 0.5], order=order).reshape(np.shape(x))
def summer(band): return np.median([image(f's2_{y}Q3_{band}') for y in (2023, 2024, 2025)], 0)

def shadows(hs, bands):
    """How dark it is behind each house, away from the sun, at more and more metres from it."""
    far = np.array([5, 12, 20, 28, 37, 47, 58, 70, 85, 100, 125, 150, 190, 240, 300.]); out = []
    p, ix = shapely.get_coordinates(hs.geo, return_index=True); lit = bands['B08'] + bands['B04'] + bands['B03']
    for day, (az, el) in DAYS.items():
        w = sum(image(f'w_{day}_{b}') for b in ('B08', 'B04', 'B03'))
        q = np.log((w + 50) / (lit + 200)); m = nd.median_filter(q[::4, ::4], 25).repeat(4, 0).repeat(4, 1)
        m = np.pad(m, [(0, max(0, q.shape[k] - m.shape[k])) for k in (0, 1)], 'edge')[:q.shape[0], :q.shape[1]]; q = q - m
        d = np.array([np.sin(np.radians(az + 180)), -np.cos(np.radians(az + 180))])
        half = np.full(len(hs.geo), -1e9); np.maximum.at(half, ix, (p * d).sum(1)); half -= (hs.xy * d).sum(1)
        l = half[:, None] + far[None] * np.tan(np.radians(23)) / np.tan(np.radians(el))
        out.append(sample(q, hs.xy[:, :1] + d[0] * l, hs.xy[:, 1:] + d[1] * l))
    return np.median(out, 0)

def floors(hs, dark):
    """Learnt from the houses whose floors somebody has counted. Theirs are among the neighbours', but never their own."""
    from sklearn.ensemble import ExtraTreesRegressor, HistGradientBoostingRegressor
    count = np.array([r['num_floors'] or (round(r['height'] / 3.1) if r['height'] else 0) for r in hs.rows], float); count[count > 45] = 0
    known = np.flatnonzero((count > 0) & (hs.area > 40)); tree = cKDTree(hs.xy[known])
    def code(v): n = {c: i for i, c in enumerate(sorted(set(v)))}; return np.array([n[c] for c in v], float)
    run = np.cumsum(np.minimum(dark, 0), 1)
    x = np.c_[np.log(hs.area), hs.wide, hs.long / hs.wide, hs.full, np.hypot(*hs.xy.T), hs.xy, code([str(r['class']) for r in hs.rows]), code(hs.use), dark, run[:, [4, 7, 11]]]
    d, k = tree.query(hs.xy, k=9); w = np.exp(-d / 120); w[known[k] == np.arange(len(x))[:, None]] = 0
    x = np.c_[x, (count[known][k] * w).sum(1) / (w.sum(1) + 1e-3), w.sum(1)]; y = np.log(count[known])
    a = ExtraTreesRegressor(400, min_samples_leaf=2, max_features=.5, n_jobs=-1, random_state=1).fit(x[known], y).predict(x)
    b = HistGradientBoostingRegressor(max_iter=160, learning_rate=.05, min_samples_leaf=8, random_state=1).fit(x[known], y).predict(x)
    return np.exp((a + b) / 2)

def roofs(hs, bands):
    """The colour of each roof, as far as squares of ten metres tell it."""
    r, g, b, n = (sample(bands[k], hs.xy[:, 0], hs.xy[:, 1]) for k in ('B04', 'B03', 'B02', 'B08'))
    light = (r + g + b) / 3; warm = r / (b + 1); big = hs.area > 420; out = np.zeros(len(r), np.uint8)
    mid = lambda v, q: np.percentile(v[big], q)
    out[big] = PALE
    out[big & (light > mid(light, 82))] = WHITE; out[big & (light < mid(light, 30))] = DARK
    out[big & (warm > 1.62)] = RED; out[big & (warm > 1.42) & (warm <= 1.62) & (light < mid(light, 60))] = BROWN
    out[big & (b > r * 1.12) & (b > g * 1.02)] = BLUE; out[big & (g > r * 1.12) & (g > b * 1.08) & (n < g * 1.7)] = GREEN
    # Between small ones there is always something else in the picture as well, so only how they differ counts.
    small = ~big; near = cKDTree(hs.xy[small]); _, k = near.query(hs.xy[small], k=24); v = warm[small]; rel = v - np.median(v[k], 1)
    out[small] = np.where(rel < -0.17, DARK, np.where(rel < -0.09, BROWN, 0))
    return out

def crowns(green):
    """Every tree by the top of its crown: x, z, and how tall it is."""
    from rasterio.warp import transform
    from affine import Affine
    # However many squares there are: from the north down, and in each row from the west.
    quads = sorted((np.load(f'{DATA}/chm_{n}.npz') for n in CITY['crowns']), key=lambda q: (-q['t'][5], q['t'][2])); rows = {}
    for q in quads: rows.setdefault(float(q['t'][5]), []).append(q['a'])
    a = np.vstack([np.hstack(r) for r in rows.values()])
    t = Affine(*quads[0]['t'][:6]); R, C, T = [], [], []
    # In strips that reach a little into each other, as all of it at once would not fit.
    for y in range(0, len(a), 3000):
        up = min(y, 24); q = a[y - up:y + 3024]; s = nd.gaussian_filter(q.astype(np.float32), 1.3)
        r, c = np.nonzero((nd.maximum_filter(s, 5) == s) & (s > 1.6)); ok = (r >= up) & (r < up + 3000); r, c = r[ok], c[ok]
        T.append(nd.maximum_filter(q, 3)[r, c].astype(float)); R.append(r + y - up); C.append(c)
    r, c, tall = np.concatenate(R), np.concatenate(C), np.concatenate(T)
    lon, lat = transform('EPSG:3857', 'EPSG:4326', *(np.array(v).tolist() for v in t * (c + .5, r + .5)))
    p = np.c_[(np.array(lon) - LON0) * KX, -(np.array(lat) - LAT0) * KY]
    ok = (p[:, 0] > X0) & (p[:, 0] < X1) & (p[:, 1] > Z0) & (p[:, 1] < Z1) & (tall >= 3); p, tall = p[ok], tall[ok]
    # The tallest first, and none within the crown of another.
    order = np.argsort(-tall, kind='stable'); p, tall = p[order], tall[order]; gone = np.zeros(len(p), bool); tree = cKDTree(p)
    for i, near in enumerate(tree.query_ball_point(p, 2.6 + 0.24 * tall, workers=-1)):
        if gone[i]: continue
        for j in near:
            if j > i: gone[j] = True
    return np.c_[p, tall][~gone]

def planted(crowns):
    """Trees from the register of the city, which stand where it says, as tall as the crown seen there; and the crowns left over."""
    file = f'{DATA}/planted.json'
    if not os.path.exists(file): return np.zeros((0, 3)), crowns
    with open(file) as f: rows = [r for r in json.load(f) if r.get('latitude') and r.get('planttype', 'Tree').lower() == 'tree']
    p = np.array([[(float(r['longitude']) - LON0) * KX, -(float(r['latitude']) - LAT0) * KY] for r in rows]); thick = np.array([float(r.get('mapdbh') or 4) for r in rows])
    _, first = np.unique(np.round(p), axis=0, return_index=True); p, thick = p[first], thick[first]
    d, k = cKDTree(crowns[:, :2]).query(p); tall = np.where(d < 4, crowns[k, 2], np.clip(2.6 + 0.42 * thick, 3, 14))
    alone = cKDTree(p).query(crowns[:, :2])[0] > 4
    return np.c_[p, tall], crowns[alone]

class Seen:
    def __init__(self):
        d = np.load(FILE); self.floors, self.roofs, self.green, self.crowns = (d[k] for k in ('floors', 'roofs', 'green', 'crowns'))
        self.tree = cKDTree(self.crowns[:, :2]); self.planted = d['planted'] if 'planted' in d else np.zeros((0, 3))
    def is_green(self, x, z):
        """From 0 for stone to 1 for a meadow in summer."""
        return nd.map_coordinates(self.green, [(np.asarray(z) - Z0) / CELL_, (np.asarray(x) - X0) / CELL_], order=1, mode='nearest')

def there(): return os.path.exists(FILE)

if __name__ == '__main__':
    from houses import Houses
    t = time.time(); say = lambda *a: print(*a, f'{time.time() - t:.0f}s', flush=True)
    hs = Houses(); say('houses', len(hs.geo)); bands = {b: summer(b) for b in ('B02', 'B03', 'B04', 'B08')}
    gx, gz = np.meshgrid(np.arange(X0, X1 + 1, CELL_), np.arange(Z0, Z1 + 1, CELL_)); r, n = (sample(bands[b], gx, gz) for b in ('B04', 'B08'))
    green = np.clip((n - r) / (n + r + 1), 0, 1).astype(np.float32); say('green', np.percentile(green, [10, 25, 50, 75, 90]).round(2))
    trees = crowns(green); say('trees', len(trees), 'tall', np.percentile(trees[:, 2], [10, 50, 90, 99]))
    tint = roofs(hs, bands); say('roofs', np.bincount(tint, minlength=8))
    if DAYS: high = floors(hs, shadows(hs, bands))
    else:
        # Without days in winter: as it was measured or counted, and between those as with the neighbours.
        high = np.array([r['num_floors'] or (r['height'] or 0) / 3.1 for r in hs.rows], float); known = np.flatnonzero((high > 0) & (hs.area > 40))
        gap = high <= 0
        if not len(known): high[gap] = 2; gap[:] = False
        if gap.any(): high[gap] = np.median(high[known][cKDTree(hs.xy[known]).query(hs.xy[gap], k=5)[1]], 1)
    say('floors', np.percentile(high, [10, 50, 90, 99, 99.9]).round(1))
    more, trees = planted(trees); say('planted', len(more), 'others', len(trees)); more = dict(planted=more.astype(np.float32)) if len(more) else {}
    np.savez_compressed(FILE, floors=high.astype(np.float32), roofs=tint, green=green, crowns=trees.astype(np.float32), **more); say('kept')
