"""
Puts the quay of the Vardar into the finished files in `public/skopje`: the line of both banks, where a wall holds up
the city and where there is only grass, the stairs, and paths that lie on the ground. The game builds the rest, see
`src/skopje/quay.ts`.
    python tools/skopje/quay.py          (after build.py and mend.py; does nothing the second time)
"""
import numpy as np, shapely, shapely.ops
from shapely import LineString, Point, Polygon
from pack import Writer
from sheets import City, Sheet, X0, Z0, TILE, UNIT, save
from mend import flat, metres, units

WALK, PLAZA, LOT, DIRT, VERGE, PATH = range(2, 8)
WATER, FOOTWAY = 9, 11
# As in quay.ts: the stones, the lower walk, the wall, and the promenade over it.
FOOT, WALL, TOP, EDGE, GREEN = 2.4, 9.0, 9.4, 15.4, 6.0
STEP = 8
# From the bridge at the park to where the houses of Novo Maalo begin, and the walls between two of the bridges.
WEST, EAST = (-640, -1225), (1240, 150)
WALLED = ((-215, -262), (640, 226))

def river():
    """The river as the squares have it, two and a half metres wider than it is."""
    parts = []
    for tx in range(42, 51):
        for tz in range(33, 41):
            t = Sheet(tx // 2, tz // 2).tile(tx, tz); at = np.array([t.x0, t.z0])
            parts += [Polygon(rs[0] / UNIT + at).buffer(0.05) for k, rs in t.surfaces if k == WATER]
    big = max(shapely.get_parts(shapely.union_all(parts)), key=lambda p: p.area)
    return max(shapely.get_parts(Polygon(big.exterior).buffer(-2.5)), key=lambda p: p.area)

def banks(g):
    """Both banks from west to east: the northern one, then the southern one."""
    ring = shapely.get_coordinates(g.exterior)[:-1]; out = []
    cut = lambda p: LineString([np.array(p) - (0, 90), np.array(p) + (0, 90)])
    ends = [sorted(shapely.get_parts(shapely.intersection(g.exterior, cut(p))), key=lambda q: q.y) for p in (WEST, EAST)]
    for k in (0, -1):
        a, b = (g.exterior.project(e[k]) for e in ends); long = g.exterior.length
        ways = [np.arange(a, a + (b - a) % long, 2.0), np.arange(a, a - (a - b) % long, -2.0)]
        p = min(ways, key=len) % long; p = shapely.get_coordinates(shapely.line_interpolate_point(g.exterior, p))
        w = np.hanning(27)[1:-1]; w /= w.sum(); q = np.pad(p, ((12, 12), (0, 0)), 'edge'); p = np.c_[np.convolve(q[:, 0], w, 'valid'), np.convolve(q[:, 1], w, 'valid')][4:-4]
        l = LineString(p); out.append(shapely.get_coordinates(shapely.line_interpolate_point(l, np.linspace(0, l.length, round(l.length / STEP) + 1))))
    return out

def band(p, side, lo, hi):
    """What lies between two distances from a bank."""
    t = np.gradient(p, axis=0); t /= np.hypot(*t.T)[:, None]; n = np.c_[-t[:, 1], t[:, 0]] * side
    lo, hi = (np.broadcast_to(v, len(p))[:, None] for v in (lo, hi))
    return Polygon(np.vstack([p + n * lo, (p + n * hi)[::-1]])).buffer(0)

def main():
    city = City()
    if city.tail: return print('there already')
    g = river(); lines = banks(g); w = Writer(); w.vu(2); zone, plaza, walk = [], [], []
    es = [(e, LineString(metres(e['line']))) for e in city.edges if len(e['line']) > 1]
    core = g.buffer(-10)
    over = [(e, l) for e, l in es if l.intersects(core)]
    for k, p in enumerate(lines):
        side = -1 if k == 0 else 1; line = LineString(p); n = len(p)
        a, b = (line.project(Point(q)) / STEP for q in WALLED); i = np.arange(n)
        wall = np.clip(np.minimum(i - a, b - i) / 2 + 0.5, 0, 1); fade = np.clip(np.minimum(i, n - 1 - i) / 5, 0, 1)
        # Bridges: where they come to the bank, and half their width.
        far = LineString(p + 0); cross = []
        for e, l in over:
            for q in shapely.get_parts(shapely.intersection(l, far)):
                if q.geom_type == 'Point': cross.append((line.project(q), e['width'] / 20 + 1.5))
        cross.sort(); joined = []
        for s, h in cross:
            if joined and s - h < joined[-1][1] + 6: joined[-1][1] = max(joined[-1][1], s + h)
            else: joined.append([s - h, s + h])
        # Stairs, clear of the bridges, one about every ninety metres.
        stairs = []; s = a * STEP + 30
        while s < b * STEP - 34:
            if all(s + 22 < u - 3 or s - 8 > v + 3 for u, v in joined): stairs.append(s); s += 92
            else: s += 4
        w.vu(n); at = (0, 0)
        for q, c, f in zip(units(p), wall, fade): w.vs(q[0] - at[0]); w.vs(q[1] - at[1]); at = q; w.u8(round(c * 8)); w.u8(round(f * 8))
        w.vu(len(joined)); [w.vu(round(max(0, v) * 4)) for r in joined for v in r]; w.vu(len(stairs)); [w.vu(round(s * 4)) for s in stairs]
        print('bank', k, n, 'walled', round(a), round(b), 'bridges', [[round(v) for v in r] for r in joined], 'stairs', len(stairs))
        full = fade > 0.99; q = p[full]; c = wall[full]
        zone.append(band(p, side, -3, np.where(wall > 0.5, EDGE, 7)))
        inner = np.where(c > 0.5, WALL - 0.06, GREEN); m = c > 0.5
        walk.append(band(q, side, FOOT + 0.05, inner))
        plaza.append(band(q[m], side, TOP + 0.02, EDGE))
        # People walk along both levels.
        for d, on in ((5.0, np.ones(len(q), bool)), (12.6, m)):
            r = q[on]; t = np.gradient(r, axis=0); t /= np.hypot(*t.T)[:, None]; r = units(r + np.c_[-t[:, 1], t[:, 0]] * side * np.where(d < 6, 4.3, d))
            for i in range(0, len(r) - 1, 12):
                l = r[i:i + 13]; first = len(city.nodes) - 1
                if i == 0: city.nodes.append((*map(int, l[0]), 0)); first += 1
                city.nodes.append((*map(int, l[-1]), 0)); city.edges.append(dict(way=FOOTWAY, flags=0, width=30, lanes=0, name=0, a=first, b=first + 1, line=l, deck=None))
    zone = shapely.union_all(zone); shapely.prepare(zone); bridge = {id(e) for e, _ in over}
    # The paths that ran along the banks on legs, and whatever else ends on the quay but is no bridge.
    gone = {id(e) for e, l in es if e['way'] > 9 and e['way'] != 15 and id(e) not in bridge and l.intersection(zone).length > min(6, l.length * 0.4)}
    print('paths taken away', len(gone), 'roads in the way', sum(e['way'] < 9 and id(e) not in bridge and l.intersects(zone) for e, l in es))
    keep = [e for e in city.edges if id(e) not in gone]
    used = sorted({n for e in keep for n in (e['a'], e['b'])}); new = {n: i for i, n in enumerate(used)}
    for e in keep: e['a'], e['b'] = new[e['a']], new[e['b']]
    city.nodes = [city.nodes[n] for n in used]; city.edges = keep; city.tail = bytes(w.b)
    floor = [(PLAZA, shapely.union_all(plaza)), (WALK, shapely.union_all(walk))]
    x0, z0, x1, z1 = zone.bounds; sheets = {}
    for tx in range(int((x0 - X0) // TILE), int((x1 - X0) // TILE) + 1):
        for tz in range(int((z0 - Z0) // TILE), int((z1 - Z0) // TILE) + 1):
            sheet = sheets.setdefault((tx // 2, tz // 2), Sheet(tx // 2, tz // 2)); t = sheet.tile(tx, tz); at = np.array([t.x0, t.z0]); box = shapely.box(*at, *(at + TILE))
            if not zone.intersects(box): continue
            out = lambda q: np.asarray(q, float) / UNIT + at
            back = lambda c: np.round((shapely.get_coordinates(c) - at) * UNIT).astype(int)
            rings = lambda p: [back(r)[:-1] for r in (p.exterior, *p.interiors)]
            new = []
            for k, rs in t.surfaces:
                s = Polygon(out(rs[0]), [out(q) for q in rs[1:] if len(q) > 2])
                if k in (1, WATER) or not s.intersects(zone): new.append((k, rs))
                else: new += [(k, rings(p)) for p in flat(shapely.difference(shapely.make_valid(s), zone, grid_size=1 / UNIT))]
            roads = shapely.union_all([Polygon(out(rs[0])) for k, rs in new if k == 1])
            for k, s in floor: new += [(k, rings(p)) for p in flat(shapely.difference(shapely.intersection(s, box, grid_size=1 / UNIT), roads, grid_size=1 / UNIT))]
            t.surfaces = new
            for name in t.LISTS: setattr(t, name, [q for q in getattr(t, name) if not zone.buffer(1).contains(Point(out(q[:2])))])
            lines = []
            for k, q in t.fences:
                l = LineString(out(q)) if len(q) > 1 else None
                if l is None or not l.intersects(zone): lines.append((k, q)); continue
                lines += [(k, back(c)) for c in shapely.get_parts(shapely.difference(l, zone)) if c.length > 0.6]
            t.fences = [f for f in lines if len(f[1]) > 1]
            hit = [h for h in t.houses if not h[4] and Polygon(out(h[-1][0])).buffer(0).intersects(zone)]
            if hit: print('houses on the quay', tx, tz, [np.round(out(h[-1][0]).mean(0)).tolist() for h in hit]); t.houses = [h for h in t.houses if not any(h is q for q in hit)]
            sheet.put(tx, tz, t)
    for s in sheets.values(): save(s.name, s.bytes())
    save('city.sk', city.bytes()); print('squares', len(sheets) * 4)

if __name__ == '__main__': main()
