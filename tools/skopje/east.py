"""
Four more kilometres in the east of the finished map of Skopje, from Kadino and Petrovec to the airport. Nothing of the
squares that are there already is changed: their numbers stay, as the corner in the north-west does. The land comes from the
heights round the map (`around.sk`), which are 320 m apart: good enough for the plain, and rough for the hills in the north.
    export CITY_DATA=<folder with what osm.py has made> CITY_X0=11264 SKOPJE_OUT=<an empty folder>
    python tools/skopje/east.py land                 (heights and streets of the strip)
    python tools/skopje/east.py squares 0 4          (a quarter of its squares; also 1 4, 2 4 and 3 4, at the same time)
    python tools/skopje/east.py file
    unset CITY_X0 SKOPJE_OUT; python tools/skopje/east.py join <that folder>     (does nothing the second time)
    node tools/skopje/roads.mjs roads.json; python tools/skopje/east.py clear roads.json     (what stands in the way)
"""
import glob, os, pickle, shutil, sys, time
import numpy as np, shapely
from scipy import ndimage as nd
from shapely.strtree import STRtree
import gzip, sheets
from pack import Writer
from sheets import NX, NZ, TILE, UNIT, X0, X1, Z0, Z1
from where import CITY, DATA, FLOOR, OUT, ROOT

# Where the map ended before.
WAS = 13312
# Where the houses of a village are not drawn: how far apart they are put along its lanes, and how large they are.
APART, LONG, DEEP = 21, (8.5, 12.5), (8, 10)
# The ends of the runway of the airport, 16 and 34.
RUNWAY = (15267.1, 2760.0), (16008.3, 5621.1)
CITY_FILE = os.path.join(ROOT, 'public', 'skopje', 'city.sk')

def before(r):
    """The heights of the map as it was, those they go by, and how high water stands; `r` is left at the streets."""
    corner = CITY['area']['x0']; nx = (WAS - corner) // 8 + 1; mx = (nx - 1) // 8 + 1; mz = (NZ - 1) // 8 + 1
    base = sheets._take(r, mz, mx); s = sheets._swell(sheets._swell(base, NZ).T, nx).T + 8192 >> 14; h = sheets._take(r, NZ, nx) + s
    wx = (WAS - corner) // 64 + 1; w = np.cumsum([r.vs() for _ in range(wx * ((Z1 - Z0) // 64 + 1))]).reshape(-1, wx); return h, base, w

def ground(step):
    """The land under the strip: as the map has it where there is one, and on from there as the land round it lies."""
    from common import PAD, smooth
    from relief import spline
    reach, coarse = CITY['horizon']['reach'], CITY['horizon']['step']; n = 2 * reach // coarse + 1
    d = np.frombuffer(gzip.decompress(open(os.path.join(ROOT, 'public', 'skopje', 'around.sk'), 'rb').read()), '<i2').astype(np.int32).reshape(n, n)
    far = (d.cumsum(0).cumsum(1) + 2**15) % 2**16 - 2**15; old, *_ = before(sheets.Reader(gzip.decompress(open(CITY_FILE, 'rb').read()))); corner = CITY['area']['x0']
    x, z = np.arange(X0 - PAD, X1 + PAD + 1, step), np.arange(Z0 - PAD, Z1 + PAD + 1, step); gx, gz = np.meshgrid(x, z); shape = gx.shape
    wide = lambda x, z: nd.map_coordinates(far / 8 + FLOOR, [(z + reach) / coarse, (x + reach) / coarse], order=3).reshape(np.shape(x))
    mine = lambda x, z: spline(old / 32 + FLOOR, np.c_[np.ravel(x), np.ravel(z)], x0=corner).reshape(np.shape(x))
    rim = np.full(len(z), WAS - 24.); off = nd.gaussian_filter1d(mine(rim, np.clip(z, Z0 + 24, Z1 - 24)) - wide(rim, z), 40 / step); print('the two differ at the seam by', np.percentile(abs(off), [50, 90, 100]).round(1), 'm')
    out = wide(gx, gz) + off[:, None] * (1 - smooth(0, 1800, gx - WAS)); there = gx <= WAS - 24
    out[there] = mine(gx[there], np.clip(gz[there], Z0, Z1))
    # An airfield is as good as level: it only follows the land along the runway, and that evenly.
    (ax, az), (bx, bz) = RUNWAY; long = np.hypot(bx - ax, bz - az); ux, uz = (bx - ax) / long, (bz - az) / long; s, v = (gx - ax) * ux + (gz - az) * uz, (gx - ax) * uz - (gz - az) * ux
    beyond = np.hypot(np.maximum(0, np.maximum(-150 - s, s - long - 150)), np.maximum(0, np.maximum(-130 - v, v - 540))); on = beyond == 0
    even = np.polyval(np.polyfit(s[on], out[on], 1), np.clip(s, -150, long + 150)); k = smooth(0, 260, beyond); print('the airfield lies', even[on].min().round(1), 'to', even[on].max().round(1), 'm high, and was up to', abs(out - even)[on].max().round(1), 'm off'); out = even * (1 - k) + out * k
    return out.reshape(shape)

def villages(houses, edges):
    """Houses along the lanes of villages where nobody has drawn any: made up, all of them."""
    from common import load
    rows, geo = load('land_use', ['class']); lived = shapely.union_all([g for r, g in zip(rows, geo) if r['class'] == 'residential']); shapely.prepare(lived)
    rng = np.random.default_rng(5); lines = [shapely.LineString(e.pts) for e in edges]; ways = STRtree(lines); half = np.array([e.half for e in edges]); there = list(houses); out = []
    for e, line in zip(edges, lines):
        if e.number not in (5, 6, 7) or line.length < 30: continue
        for side in (1, -1):
            for s in np.arange(12 + rng.random() * 8, line.length - 10, APART):
                a, b = (np.array(line.interpolate(v).coords[0]) for v in (s - 1, s + 1)); t = (b - a) / np.hypot(*(b - a)); v = np.array([-t[1], t[0]]) * side; l, d = rng.uniform(*LONG) / 2, rng.uniform(*DEEP)
                m = (a + b) / 2 + v * (e.half + rng.uniform(4, 7)); g = shapely.Polygon([m - t * l, m + t * l, m + t * l + v * d, m - t * l + v * d])
                if m[0] < WAS + 8 or not lived.contains(g) or rng.random() < .16: continue
                near = ways.query(g.buffer(12)); out += [] if any(lines[k].distance(g) < half[k] + 2.5 for k in near) else [g]
    tree = STRtree(there); out = [g for g in out if not len(tree.query(g.buffer(5), predicate='intersects'))]; keep = []; tree = STRtree(out); gone = set()
    for i, g in enumerate(out):
        if i in gone: continue
        gone |= {int(k) for k in tree.query(g.buffer(4), predicate='intersects') if k > i}; keep.append(g)
    print('houses drawn', len(there), 'and made up', len(keep)); return keep

def land():
    import common, whole
    from common import GRID, KX, KY, LAT0, LON0
    from houses import Houses
    from relief import KX_, KZ_, calm, carve
    from streets import detach, heights, merge, read, resample, tidy
    from tiles import City
    from water import Water
    g = ground(16); at = lambda xy: nd.map_coordinates(g, [(np.asarray(xy)[:, 1] - Z0 + common.PAD) / 16, (np.asarray(xy)[:, 0] - X0 + common.PAD) / 16], order=2, prefilter=False, mode='nearest')
    edges, nodes = read(); edges = merge(tidy(edges), nodes); nodes = detach(edges, nodes); [resample(e) for e in edges]
    file = f'{DATA}/building.pkl'; rows, geo = pickle.load(open(file, 'rb'))
    if not any(r.get('guess') for r in rows):
        more = villages(common.load('building', [])[1], edges); back = lambda p: np.c_[p[:, 0] / KX + LON0, LAT0 - p[:, 1] / KY]
        pickle.dump((rows + [{'class': 'house', 'guess': True}] * len(more), [*geo, *(shapely.transform(q, back) for q in more)]), open(file, 'wb'))
    houses = Houses(); water = Water(at); big = water.big; shapely.prepare(big)
    heights(edges, nodes, at, lambda p: shapely.contains_xy(big, p[:, 0], p[:, 1]))
    base = at(np.c_[KX_.ravel(), KZ_.ravel()]).reshape(KX_.shape); grid = carve(base, edges, water); busy = np.zeros(grid.shape, bool)
    p = [houses.xy, *(e.pts for e in edges if e.number < 9 or e.number in (10, 15)), shapely.get_coordinates(shapely.segmentize(big, 8))]
    i, j = np.round((np.vstack(p) - (X0, Z0)) / GRID).astype(int).T; ok = (i >= 0) & (j >= 0) & (i < grid.shape[1]) & (j < grid.shape[0]); busy[j[ok], i[ok]] = True
    grid, base = calm(np.round(grid * 32) / 32, busy); water.ground = None; whole.BY_HAND.clear(); whole.name(houses); shapely.prepare(big)
    pickle.dump((houses, water, edges, nodes, grid, base), open(f'{DATA}/strip.pkl', 'wb'))

def city():
    from tiles import City
    houses, water, edges, nodes, grid, base = pickle.load(open(f'{DATA}/strip.pkl', 'rb')); c = City(edges, nodes, grid, water, houses); c.base = base
    c.water_items = [('river', water.big)] + [(k, g) for k, g, _ in water.still]; c.waters = STRtree([g for _, g in c.water_items]); return c

def squares(k, n):
    c = city(); t = time.time(); todo = [(x, z) for z in range((Z1 - Z0) // TILE) for x in range((X1 - X0) // TILE) if X0 + x * TILE >= WAS][k::n]
    pickle.dump({at: c.tile(*at) for at in todo}, open(f'{DATA}/made-{k}.pkl', 'wb')); print(k, len(todo), f'{time.time() - t:.0f}s')

def lower(b, tx, tz):
    """Nobody has measured the trees along the roads out here. Those made up for a boulevard are too high for a village, and too many."""
    t = sheets.Tile(b, tx, tz); t.trees = [(x, z, k, round(v * .5) if v >= 120 else v) for x, z, k, v in t.trees if v < 120 or (x * 7 + z * 13) % 5 < 3]; return t.bytes()

def file():
    import whole
    made = {}; [made.update(pickle.load(open(f, 'rb'))) for f in glob.glob(f'{DATA}/made-*.pkl')]; assert len(made) == (X1 - WAS) // TILE * (Z1 - Z0) // TILE
    made = {at: (lower(v[0], *at), *v[1:]) for at, v in made.items()}; os.makedirs(OUT, exist_ok=True); whole.save(city(), made, print); r = sheets.load('city.sk'); h, base = sheets.take_heights(r)
    w = np.cumsum([r.vs() for _ in range(((X1 - X0) // 64 + 1) * ((Z1 - Z0) // 64 + 1))]).reshape(-1, (X1 - X0) // 64 + 1); c = sheets.City()
    pickle.dump(dict(x0=X0, h=h, base=base, water=w, names=c.names, nodes=c.nodes, edges=c.edges), open(os.path.join(OUT, 'strip.pkl'), 'wb'))

def ends(c):
    """Where a bridge begins and ends the road runs onto it without a step."""
    from level import FINE, Land
    land = Land(c); n = 0
    for e in c.edges:
        if not e['deck'] or e['way'] > 8 or (e['line'][:, 0] / UNIT + X0).max() < WAS: continue
        d = e['deck']; h = land.height(e['line'] / UNIT + (X0, Z0))
        for k in {k for k in range(len(d)) for o in (-1, 1) if d[k] and 0 <= k + o < len(d) and not d[k + o]}:
            if .1 < abs((d[k] - 1) / FINE - h[k] - .05) < 1 and e['line'][k][0] / UNIT + X0 > WAS: d[k] = round((h[k] + .05) * FINE) + 1; n += 1
    print('ends of bridges put right', n)

def clear(found):
    """What `roads.mjs` found in the way: parked cars go, and where a lane meets a street the asphalt goes on."""
    import json
    from level import shape
    from mend import flat, solid
    from shapely.ops import substring
    c = sheets.City(); lines = {}; todo = [q for q in json.load(open(found, encoding='utf8')) if q['x'] >= WAS - 2 and q['what'] in ('parked car', 'paving')]; n = [0, 0]; sheet = {}
    for i, e in enumerate(c.edges):
        if e['way'] < 9: lines.setdefault(e['way'], []).append(shapely.LineString(e['line'] / UNIT + (X0, Z0)))
    trees = {k: STRtree(v) for k, v in lines.items()}
    for q in todo:
        line = lines[q['way']][trees[q['way']].nearest(shapely.Point(q['x'], q['z']))]; strip = substring(line, max(0, q['from'] - 5), q['to'] + 5).buffer(q['width'] / 2, cap_style='flat')
        for tx, tz in {(int((x - X0) // TILE), int((z - Z0) // TILE)) for x, z in shapely.get_coordinates(strip) if x > WAS}:
            s = sheet.setdefault((tx // 2, tz // 2), sheets.Sheet(tx // 2, tz // 2)); t = s.tile(tx, tz); o = np.array([X0 + tx * TILE, Z0 + tz * TILE], float); was = len(t.cars)
            t.cars = [v for v in t.cars if np.hypot(*(np.array(v[:2]) / UNIT + o - (q['x'], q['z']))) > 5]; n[0] += was - len(t.cars)
            if q['what'] == 'paving':
                rings = lambda p: [np.round((shapely.get_coordinates(r) - o) * UNIT).astype(int)[:-1] for r in (p.exterior, *p.interiors)]; mine = strip.intersection(shapely.box(*o, *(o + TILE))); out = []
                for k, rs in t.surfaces:
                    g = shape(rs, o) if len(rs) and len(rs[0]) > 2 else None
                    out += [(k, rs)] if g is None or not g.intersects(mine) else [(k, rings(p)) for p in flat(solid(shapely.difference(g, mine, grid_size=1 / UNIT))) if p.area > .1]
                t.surfaces = [*out, *((1, rings(p)) for p in flat(solid(mine)))]; n[1] += 1
            s.put(tx, tz, t)
    for s in sheet.values(): sheets.save(s.name, s.bytes())
    print('cars', n[0], 'lanes', n[1])

def join(made):
    import wide
    from common import smooth
    n = (WAS - X0) // 1024
    if os.path.exists(os.path.join(OUT, f'{n}-0.sk')): return print('there already')
    r = sheets.load('city.sk'); h, base, w = before(r); s = pickle.load(open(os.path.join(made, 'strip.pkl'), 'rb')); c = sheets.City.__new__(sheets.City); c.streets(r)
    at = WAS - s['x0']; new = s['h'][:, at // 8 + 1:]; off = h[:, -1] - s['h'][:, at // 8]; print('at the seam the two differ by', np.percentile(abs(off), [50, 90, 99, 100]) / 32, 'm')
    # The rest of the difference is lost over the first metres.
    far = np.arange(1, new.shape[1] + 1); soft = nd.gaussian_filter1d(off.astype(float), 3); k = smooth(0, 8, far); new = new + (off[:, None] * (1 - k) + soft[:, None] * k) * (1 - smooth(0, 22, far))
    q = Writer(); all_ = np.hstack([h, np.round(new).astype(np.int64)]); assert all_.shape == (NZ, NX)
    sheets.put_heights(q, all_, np.hstack([base, s['base'][:, at // 64 + 1:]])); [q.vs(v) for v in np.diff(np.hstack([w, s['water'][:, at // 64 + 1:]]).ravel(), prepend=0)]; c.head = bytes(q.b)
    # The streets are tied together just as those round the first map were.
    more = sheets.City.__new__(sheets.City); d = np.array((s['x0'] - X0, 0)) * UNIT; more.names = s['names']; more.nodes = [(x + d[0], z, lit) for x, z, lit in s['nodes']]; more.edges = [{**e, 'line': e['line'] + d} for e in s['edges']]
    wide.DX = wide.DZ = 0; wide.A0, wide.A1, wide.B0, wide.B1 = X0, WAS, Z0, Z1; wide.ROW, wide.ENDED = 10**6, Z1; wide.settle(c, more); wide.tie(c, more)
    for x in range(n, (X1 - X0) // 1024):
        for z in range((Z1 - Z0) // 1024): shutil.copyfile(os.path.join(made, f"{x - (s['x0'] - X0) // 1024}-{z}.sk"), os.path.join(OUT, f'{x}-{z}.sk'))
    ends(c); sheets.save('city.sk', c.bytes())

if __name__ == '__main__':
    what, *rest = sys.argv[1:]; {'land': land, 'squares': lambda: squares(*map(int, rest)), 'file': file, 'join': lambda: join(*rest), 'clear': lambda: clear(*rest)}[what]()
