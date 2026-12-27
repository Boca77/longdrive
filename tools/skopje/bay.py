"""
Numbers for the landmarks of San Francisco that are built by hand, in the files in `public/san-francisco`. What is put
there under each number is in `src/skopje/golden.ts`; the numbers have nothing to do with those of Skopje.
    CITY=san-francisco python tools/skopje/bay.py          (last of all; does nothing the second time)
"""
import json, math, os, sys
import numpy as np
import shapely
from shapely import LineString, Point, Polygon, STRtree
from sheets import FINE, City, Land, Sheet, TILE, UNIT, X0, X1, Z0, Z1, save
from where import ID, ROOT
if ID != 'san-francisco': sys.exit('bay.py is about San Francisco')

NAMED = 32
ROAD, WATER = 1, 9
# Numbers of what is always there, or is no box.
ELSEWHERE = (2, 7, 8, 10, 11, 12, 13, 16, 17, 24)
# The middle of each, its number, and how high it is in tenths of a metre.
MARKS = [((416.5, -799.7), 1, 2600), ((148.4, -1600.8), 2, 640), ((931.9, -200.6), 3, 3260), ((334.9, -460.5), 4, 2370), ((1238.7, -840.4), 5, 150),
         ((-1031, 966.2), 6, 250), ((-523.6, -431.2), 7, 170), ((-239, -1514.8), 8, 180), ((1585.7, 1057.7), 9, 160),
         *(((x, z), 10, 1600) for x, z in ((1899.5, -317.0), (1918.3, -301.4), (2355.1, -854.0), (2373.4, -839.0), (2844.6, -1432.3), (2863.6, -1416.2), (3300.6, -1969.5), (3318.9, -1953.8), (2598.2, -1145.1), (2620.7, -1126.1))),
         *(((x, z), 11, 700) for x, z in ((-6328.7, -4515.4), (-6355.7, -4513.3), (-6328.6, -4615.7), (-6371.6, -4612.4), (-6173.5, -2553.1), (-6142.6, -2555.9), (-6163.5, -2439.9), (-6132.8, -2443.1))),
         ((-6330.5, -4585.0), 12, 560), ((-6364.6, -4582.3), 12, 560), ((-6130.9, -2405.1), 12, 560), ((-6155.8, -2363.7), 12, 560),
         ((-3596.1, -1661.3), 13, 490), ((-3580.8, -1592.6), 14, 175), ((-3603.2, -1731.0), 14, 175), ((-3566.4, -1559.4), 14, 175), ((-3599.6, -1767.5), 14, 175),
         *(((x, z), 15, 120) for x, z in ((-2221.5, 1278.4), (-2221.4, 1287.6), (-2220.3, 1294.5), (-2219.1, 1301.5), (-2218.3, 1308.4), (-2216.9, 1315.6), (-2215.7, 1322.6))),
         ((-1567.1, 441.3), 16, 580), ((-5383.7, 1832.7), 17, 440), ((-4637.4, 1704.7), 18, 186), ((-8963.3, 1948.0), 19, 220), ((-8901.0, 2552.5), 19, 250), ((-8201.1, 380.6), 20, 120),
         ((-1299.8, -4254.6), 21, 256), ((-1356, -4296), 22, 130), ((-1444, -4401), 23, 286), ((-3988.1, 3637.2), 24, 70)]

# Lanes and width of the great bridges in each direction, in tenths of a metre: five on each deck of the one, three on the other.
WIDE = {'bay': (164, 5), 'east': (164, 5), 'golden': (93, 3)}

def bridges():
    from streets import on_span
    city = City(); n = 0
    for e in city.edges:
        if e['way'] > 3 or e['flags'] & 2 or not e['deck'] or not e['flags'] & 1: continue
        p = np.asarray(e['line'], float) / UNIT + (X0, Z0); way = np.gradient(p, axis=0); way /= np.hypot(*way.T)[:, None] + 1e-9
        for name, (wide, lanes) in WIDE.items():
            if name != 'golden' and e['way'] or np.isnan(on_span(name, p, way)[0]).mean() > .3 or (e['width'], e['lanes']) == (wide, lanes << 4): continue
            e['width'], e['lanes'] = wide, lanes << 4; n += 1
    if n: save('city.sk', city.bytes())
    return n

# Slip roads of one lane beside the underpass on Geary Boulevard, which would lean over it: where, and how wide in tenths of a metre.
SLIPS = [((-3335, 612), 60), ((-3335, 589), 60)]

def slips():
    city = City(); n = 0
    for e in city.edges:
        if e['way'] != 3 or e['lanes'] != 16: continue
        g = LineString(np.asarray(e['line'], float) / UNIT + (X0, Z0))
        for at, wide in SLIPS:
            if e['width'] > wide and g.distance(Point(at)) < 5: e['width'] = wide; n += 1
    if n: save('city.sk', city.bytes())
    return n

def cleared():
    """Asphalt under all lanes of the motorways that lie on the ground, and no fence in them: the map draws them narrower."""
    city = City(); land = Land(city); lanes = []; n = 0
    for e in city.edges:
        if e['way'] or len(e['line']) < 2: continue
        p = np.asarray(e['line'], float) / UNIT + (X0, Z0); high = np.array(e['deck'] or [0] * len(p))
        # A deck that lies nearly on the land has everything standing in it that stands beside it.
        up = (high > 0) & ((high - 1) / FINE - land.height(p) > 1.4)
        lanes += [LineString(p[i:i + 2]).buffer(e['width'] / 20 - 0.15) for i in range(len(p) - 1) if not (up[i] and up[i + 1])]
    tree = STRtree(lanes); polygons = lambda g, least: [q for q in shapely.get_parts(shapely.get_parts(shapely.make_valid(g))) if q.geom_type == 'Polygon' and q.area > least]
    for sx in range((X1 - X0) // 1024):
        for sz in range((Z1 - Z0) // 1024):
            here = tree.query(shapely.box(X0 + sx * 1024, Z0 + sz * 1024, X0 + sx * 1024 + 1024, Z0 + sz * 1024 + 1024), predicate='intersects')
            if not len(here): continue
            s = Sheet(sx, sz); dirty = False
            for tx in (sx * 2, sx * 2 + 1):
                for tz in (sz * 2, sz * 2 + 1):
                    t = s.tile(tx, tz); o = np.array([t.x0, t.z0]); box = shapely.box(*o, *(o + TILE)); ids = tree.query(box, predicate='intersects')
                    if not len(ids): continue
                    out = lambda q: np.asarray(q, float) / UNIT + o; back = lambda q: np.clip(np.round((np.asarray(q) - o) * UNIT), 0, TILE * UNIT).astype(int)
                    road = shapely.union_all([lanes[i] for i in ids]) & box; inner = road.buffer(-0.3); shapely.prepare(road); shapely.prepare(inner); was = n; fences = []
                    for k, q in t.fences:
                        g = LineString(out(q)) if len(q) > 1 else None
                        if g is None or not g.intersects(inner): fences.append((k, q)); continue
                        fences += [(k, back(p.coords)) for p in shapely.get_parts(g - road) if p.geom_type == 'LineString' and p.length > 0.6]; n += 1
                    t.fences = fences; shape = [(k, rs, Polygon(out(rs[0]), [out(q) for q in rs[1:] if len(q) > 2]).buffer(0) if len(rs[0]) > 2 else None) for k, rs in t.surfaces]
                    bare = road - shapely.union_all([g for k, _, g in shape if g is not None and k in (ROAD, WATER) and g.intersects(road)]).buffer(0.1)
                    more = polygons(bare.buffer(-0.25).buffer(0.25), 1.5)
                    if more:
                        new = shapely.union_all(more).buffer(0.12) & box; n += 1; rows = []
                        for k, rs, g in shape:
                            if g is None or k in (ROAD, WATER) or not g.intersects(new): rows.append((k, rs)); continue
                            rows += [(k, [back(r.coords)[:-1] for r in (p.exterior, *p.interiors)]) for p in polygons(g - new, 0.4)]
                        rows += [(ROAD, [back(r.coords)[:-1] for r in (p.exterior, *p.interiors)]) for p in polygons(new, 0.4)]
                        t.surfaces = sorted(rows, key=lambda q: q[0])
                    # Sheds of the map that lie across the cut, and whatever else stands in a lane.
                    kept = [h for h in t.houses if h[4] or len(h[-1][0]) < 3 or not (g := Polygon(out(h[-1][0])).buffer(0)).intersects(inner) or g.area > 400]
                    n += len(t.houses) - len(kept); t.houses = kept
                    for name in t.LISTS:
                        if name == 'lamps': continue
                        kept = [q for q in getattr(t, name) if not inner.contains(Point(out(q[:2])))]; n += len(getattr(t, name)) - len(kept); setattr(t, name, kept)
                    if n > was: s.put(tx, tz, t); dirty = True
            if dirty: save(s.name, s.bytes())
    return n

# What is as high as this, in tenths of a metre, is seen from everywhere: boxes that stand inside the real houses.
SEEN = 650

def skyline():
    out = []
    for sx in range((X1 - X0) // 1024):
        for sz in range((Z1 - Z0) // 1024):
            s = Sheet(sx, sz)
            for tx in (sx * 2, sx * 2 + 1):
                for tz in (sz * 2, sz * 2 + 1):
                    t = s.tile(tx, tz)
                    for h in t.houses:
                        if h[2] < SEEN or h[4] in ELSEWHERE: continue
                        p = Polygon(np.asarray(h[-1][0], float) / UNIT + (t.x0, t.z0)).buffer(0); q = p.minimum_rotated_rectangle
                        if q.geom_type != 'Polygon' or p.area < 120: continue
                        a, b, c = (np.array(v) for v in q.exterior.coords[:3]); m = (a + c) / 2; u = b - a
                        # A little smaller than the house, so that nothing of them shows when that is there too.
                        k = 0.9 * math.sqrt(p.area / q.area); out.append([round(float(m[0])), round(float(m[1])), round(float(np.hypot(*u)) / 2 * k, 1), round(float(np.hypot(*(c - b))) / 2 * k, 1), round(math.atan2(u[1], u[0]), 2), round(h[2] / 10 - 1.5), int(h[4] == 1)])
    out.sort(); text = '[\n' + ',\n'.join('  ' + json.dumps(o) for o in out) + '\n]\n'; name = os.path.join(ROOT, 'src', 'cities', 'san-francisco.skyline.json')
    if not os.path.exists(name) or open(name).read() != text: open(name, 'w').write(text)
    return len(out)

def main():
    count = dict(marked=0, gone=0)
    for (x, z), mark, top in MARKS:
        # A large house is in the square where its middle was, or in one beside it.
        for tx, tz in sorted({(int((x + a - X0) // TILE), int((z + b - Z0) // TILE)) for a in (-140, 0, 140) for b in (-140, 0, 140) if x + a < X1 and z + b < Z1}):
            s = Sheet(tx // 2, tz // 2); t = s.tile(tx, tz)
            for i, h in enumerate(t.houses):
                p = Polygon(np.asarray(h[-1][0], float) / UNIT + (t.x0, t.z0)).buffer(0)
                if math.hypot(p.centroid.x - x, p.centroid.y - z) > 3 or h[4] == mark: continue
                t.houses[i] = (h[0], h[1] & ~NAMED, top, h[3], mark, '', h[6]); count['marked'] += 1; zone = p.buffer(1)
                for name in t.LISTS:
                    was = getattr(t, name); kept = [q for q in was if not zone.contains(Point(q[0] / UNIT + t.x0, q[1] / UNIT + t.z0))]
                    count['gone'] += len(was) - len(kept); setattr(t, name, kept)
                s.put(tx, tz, t); save(s.name, s.bytes())
    count['lanes'] = bridges() + slips(); count['cleared'] = cleared(); high = skyline(); print({**count, 'skyline': high} if count['marked'] or count['lanes'] or count['cleared'] else 'there already')

if __name__ == '__main__': main()
