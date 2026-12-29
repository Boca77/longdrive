"""
Measures the houses in the middle of Skopje in the laser survey of the land registry (AKN), and writes `heights.json` for
`heights.py`. Only to be run again when there are new measurements; the folder needs 1 GB.
    CHECK=1 python tools/skopje/laser.py $SKOPJE_DATA/laser      (CHECK: only says how far the game is off, and changes nothing)

1. Downloads the points that AKN shows to everybody, `Skopje_Centar` on aknlidarappprod.katastar.gov.mk: 22 million of them on
   1.8 square km. They are packed as in github.com/Esri/lepcc (Apache 2.0). Only ground and bridges are labelled, houses are not.
2. Makes a grid of half a metre: the highest point in each cell, and the bare ground below.
3. Compares each house with what the game draws there (`shown.mjs`), over all of its roof that is smooth, as crowns of trees
   are not, and moves it by the middle of the differences. So eaves, ridges and parapets need no rules of their own.
`buildings.json` in that folder, the houses of OpenStreetMap as Overpass gives them (`out geom`), is used if it is there: where a
house is far lower by laser, and the map as high as the game, it was built since.
"""
import json, math, os, struct, subprocess, sys
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import cv2, numpy as np, requests, shapely
from scipy import ndimage
from shapely import Polygon
import heights
from where import FLOOR, KX, KY, LAT0, LON0

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
BASE = 'https://aknlidarappprod.katastar.gov.mk/arcgis/rest/services/Hosted/Skopje_Centar/SceneServer/layers/0'
X, Z, CELL, NX, NZ = -640, -760, 0.5, 2300, 3400    # as in shown.mjs
GROUND, NOISE = 2, (7, 18)
CANOPY, TUNNEL = 13, 15
FIXED = (5, 6, 9, 90, 91, 92)                # landmarks that do not go by the height in the squares: post, opera, St Clement, officers
LIDS = {50: 29.0}                            # the lids of the Philharmonic slope: its ridge as high as measured, not its middle

# --- 1. the points

def fetch(folder):
    s = requests.Session(); s.mount('https://', requests.adapters.HTTPAdapter(pool_maxsize=8, max_retries=3)); os.makedirs(f'{folder}/raw', exist_ok=True); listed = f'{folder}/nodes.json'
    def page(p): r = s.get(f'{BASE}/nodepages/{p}', timeout=40); return json.loads(r.content.decode('utf-8-sig')).get('nodes', []) if r.ok else []
    if not os.path.exists(listed):
        nodes, at = [], 0
        with ThreadPoolExecutor(6) as ex:
            while True:
                got = list(ex.map(page, range(at, at + 12))); nodes += [n for q in got for n in q]; at += 12
                if not got[-1]: break
        json.dump(nodes, open(listed, 'w'))
    leaves = [n['resourceId'] for n in json.load(open(listed)) if not n.get('childCount')]
    def one(a):
        n, what = a; p = f'{folder}/raw/{n}-{what[0]}'
        if os.path.exists(p): return
        r = s.get(f'{BASE}/nodes/{n}/{what}', timeout=40); r.raise_for_status()
        with open(p + '.part', 'wb') as f: f.write(r.content)
        os.replace(p + '.part', p)
    with ThreadPoolExecutor(8) as ex: list(ex.map(one, [(n, w) for n in leaves for w in ('geometries/0', 'attributes/8')]))
    return leaves

def _bits(b, at, n, k):
    """So many whole numbers of k bits each, lowest bit first."""
    size = (n * k + 7) // 8
    if not k: return np.zeros(n, np.int64), at
    u = np.unpackbits(np.frombuffer(b, np.uint8, size, at), bitorder='little')[:n * k].reshape(n, k); return u.astype(np.int64) @ (1 << np.arange(k, dtype=np.int64)), at + size
def _block(b, at):
    h = b[at]; at += 1; wide = {0: 4, 1: 2, 2: 1}[h >> 6]; k = h & 31; n = int.from_bytes(b[at:at + wide], 'little'); at += wide
    if not h & 32: return _bits(b, at, n, k)
    m = b[at] - 1; at += 1; t, at = _bits(b, at, m, k); i, at = _bits(b, at, n, m.bit_length()); return np.r_[0, t][i], at
def _parts(b, at):
    low, at = _block(b, at); out = []
    for m in low: v, at = _block(b, at); out.append(v + m)
    return np.concatenate(out), at
def points(b):
    assert b[:5] == b'LEPCC'; size, *f, n, _ = struct.unpack_from('<q9dII', b, 16); lo, hi, err = np.array(f[:3]), np.array(f[3:6]), np.array(f[6:])
    dy, at = _parts(b, 104); per, at = _parts(b, at); dx, at = _parts(b, at); z, at = _parts(b, at); assert at == size and len(z) == n
    row = np.repeat(np.arange(len(dy)), per); c = np.cumsum(dx); first = np.r_[0, np.cumsum(per)[:-1]]
    return np.minimum(lo + np.c_[c - (c[first] - dx[first])[row], np.cumsum(dy)[row], z] * 2 * err, hi)

# --- 2. the grid

def cells(path):
    q = points(open(path + '-g', 'rb').read()); c = np.frombuffer(open(path + '-a', 'rb').read(), np.uint8); assert len(q) == len(c); r = 6378137.0
    x = (np.degrees(q[:, 0] / r) - LON0) * KX; z = -(np.degrees(2 * np.arctan(np.exp(q[:, 1] / r)) - math.pi / 2) - LAT0) * KY; h = q[:, 2] - FLOOR
    u, i = np.unique(np.floor((z - Z) / CELL).astype(int) * NX + np.floor((x - X) / CELL).astype(int), return_inverse=True)
    hi, lo = np.full(len(u), -9e3), np.full(len(u), 9e3); ok, g = ~np.isin(c, NOISE), c == GROUND; np.maximum.at(hi, i[ok], h[ok]); np.minimum.at(lo, i[g], h[g]); return u, hi, lo

def grid(folder):
    kept = f'{folder}/grid.npz'
    if not os.path.exists(kept):
        top, low = np.full(NX * NZ, -9e3), np.full(NX * NZ, 9e3)
        with ProcessPoolExecutor(4) as ex:
            for u, hi, lo in ex.map(cells, [f'{folder}/raw/{n}' for n in fetch(folder)], chunksize=30): top[u] = np.maximum(top[u], hi); low[u] = np.minimum(low[u], lo)
        top[top < -1e3] = np.nan; low[low > 1e3] = np.nan; np.savez_compressed(kept, top=top.reshape(NZ, NX).astype(np.float32), low=low.reshape(NZ, NX).astype(np.float32))
    q = np.load(kept); top, low = q['top'], q['low']; have = np.isfinite(top)
    ground = ndimage.gaussian_filter(low[tuple(ndimage.distance_transform_edt(~np.isfinite(low), return_distances=False, return_indices=True))], 6)
    far, near = ndimage.distance_transform_edt(~have, return_indices=True); full = np.where(far <= 2, top[tuple(near)], np.nan)
    # Smooth is what a plane fits over five by five cells.
    v = np.nan_to_num(full, nan=-99); y, x = np.mgrid[-2:3, -2:3]; slope = [cv2.filter2D(v, cv2.CV_32F, (k / 50).astype(np.float32)).astype(float) for k in (x, y)]
    rough = np.sqrt(np.maximum(0, cv2.blur(v.astype(float) ** 2, (5, 5)) - cv2.blur(v, (5, 5)).astype(float) ** 2 - 2 * slope[0] ** 2 - 2 * slope[1] ** 2))
    return full, ground, ndimage.binary_closing(have, iterations=6), rough < 0.25

# --- 3. the houses

def shown(folder):
    r = subprocess.run(['node', 'tools/skopje/shown.mjs', f'{folder}/shown'], cwd=ROOT, capture_output=True, text=True); assert not r.returncode, r.stderr[-900:]
    return json.load(open(f'{folder}/shown.json', encoding='utf8')), np.fromfile(f'{folder}/shown.f32', np.float32).reshape(NZ, NX)

def compare(h, game, full, ground, reach, smooth):
    """How much higher a house is by laser than the game shows it, `d`, and how sure that is; None where there is no survey."""
    rings = [(np.array(r).reshape(-1, 2) - (X, Z)) / CELL for r in h['rings']]; a = rings[0]; lo = np.floor(a.min(0)).astype(int) - 2; hi = np.ceil(a.max(0)).astype(int) + 2
    if (lo < 0).any() or hi[0] >= NX or hi[1] >= NZ: return None
    m = np.zeros((hi[1] - lo[1], hi[0] - lo[0]), np.uint8); cv2.fillPoly(m, [np.round(r - 0.5 - lo).astype(np.int32) for r in rings], 1); s = np.s_[lo[1]:hi[1], lo[0]:hi[0]]
    if m.sum() < 8 or (reach[s] * m).sum() < m.sum() * 0.95: return None
    inner = ndimage.distance_transform_edt(m) * CELL > 1; inner = inner if inner.sum() >= 20 else m > 0
    c = np.floor(a).astype(int); g = ground[c[:, 1], c[:, 0]]; laser = full[s] - (g.min() + g.max()) / 2; drawn = game[s] - (h['low'] + h['high']) / 2
    ok = inner & np.isfinite(laser) & (drawn > -50); sure = ok & smooth[s] & (laser > 2); n = ok.sum()
    if n < 12: return None
    q = dict(up=(laser[ok] > 2).mean(), smooth=sure.sum() / n, d=None)
    if sure.sum() >= 8: d = (laser - drawn)[sure]; q.update(d=float(np.median(d)), spread=np.percentile(d, 80) - np.percentile(d, 20), near=(abs(d) < 2.5).mean())
    return q

def stated(folder):
    """How high the map says that a house is, if it does."""
    path = f'{folder}/buildings.json'; at = []
    for e in json.load(open(path, encoding='utf8'))['elements'] if os.path.exists(path) else ():
        t = e['tags']; v = t.get('height') or t.get('building:levels')
        if not v or len(e.get('geometry', ())) < 4: continue
        try: v = float(v.split()[0].replace(',', '.').rstrip('m')) * (1 if t.get('height') else 3.1)
        except ValueError: continue
        at.append((Polygon([((p['lon'] - LON0) * KX, -(p['lat'] - LAT0) * KY) for p in e['geometry']]).buffer(0), v))
    tree = shapely.STRtree([p for p, _ in at])
    def find(p): best = max(((p.intersection(at[k][0]).area, at[k][1]) for k in tree.query(p)), default=(0, None)); return best[1] if best[0] > p.area / 2 else None
    return find

def verdict(h, q, said):
    """Why a house stays as it is, or nothing."""
    if h['kind'] in (CANOPY, TUNNEL): return 'roof on posts'
    if h['mark'] in FIXED: return 'landmark with its own heights'
    if not q: return 'outside the survey'
    if q['up'] < 0.3: return 'not in the survey'
    if q['d'] is None or q['up'] < 0.5 or q['smooth'] < 0.12 or q['smooth'] < 0.3 and q['spread'] > 1.5: return 'trees over it, or too small'
    now = h['top'] + q['d']
    if q['d'] < -5 and q['near'] > 0.25: return 'a tower on part of it'
    if now < 2.2 or q['d'] < -7.5 and now < 0.7 * h['top'] and (h['own'] or now < 4.5 and h['look'] or said and said > h['top'] * 0.7): return 'built since'
    return 'landmark that is right' if h['own'] and abs(q['d']) < 1.5 else None

def main(folder):
    survey = grid(folder); say = stated(folder); houses, game = shown(folder); at = [heights.middle(np.array(h['rings'][0]).reshape(-1, 2)) for h in houses]; w, e, n, s = heights.PART
    ours = [i for i, (x, z) in enumerate(at) if w < x < e and n < z < s]; q = [compare(h, game, *survey) for h in houses]; why = {i: verdict(houses[i], q[i], say(Polygon(np.array(houses[i]['rings'][0]).reshape(-1, 2)).buffer(0))) for i in ours}
    move = [i for i in ours if not why[i]]; top = {i: houses[i]['top'] for i in ours}; off = lambda i: abs(q[i]['d']) if q[i] and q[i]['d'] is not None else 99
    count = {k: list(why.values()).count(k) for k in {*why.values()} - {None}}
    def tell(what): d = np.array([off(i) for i in move]); print(f'{what}: {len(d)} houses are {np.median(d):.2f} m off in the middle, {(d > 1).sum()} over 1 m, {(d > 3).sum()} over 3 m')
    print('left as they are:', count); tell('now')
    if os.environ.get('CHECK'): return
    was = {i: (off(i), top[i]) for i in move}; best = dict(was)
    def put():
        rows = [[round(float(v), 1) for v in (*at[i], top[i])] for i in ours]
        with open(f'{HERE}/heights.json', 'w', newline='\n') as f: f.write('[' + ',\n'.join(map(json.dumps, rows)) + ']\n')
        heights.main(); h, g = shown(folder); assert len(h) == len(houses); return h, [compare(a, g, *survey) for a in h]
    for _ in range(2):
        for i in move: top[i] = LIDS.get(houses[i]['mark'], max(2.2, top[i] + (q[i]['d'] or 0) if q[i] else top[i]))
        _, q = put()
        for i in move:
            if off(i) < best[i][0]: best[i] = (off(i), top[i])
    for i in move:
        # A landmark that hardly gets better has heights of its own.
        if houses[i]['mark'] not in LIDS: top[i] = was[i][1] if houses[i]['own'] and best[i][0] > 0.6 * was[i][0] else best[i][1]
    _, q = put(); tell('then')

if __name__ == '__main__': main(sys.argv[1].replace('\\', '/'))
