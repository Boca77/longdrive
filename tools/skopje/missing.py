"""
Looks for streets that the map does not have, and writes them to `missing.json` for `mend.py`.
    python tools/skopje/missing.py osm.json roads.tsv
The first is what Overpass answers to `way["highway"]({area}); out tags geom;`, the second the lines of Microsoft's
RoadDetections that lie in the city. Nothing is taken that runs into a house, leads nowhere, or has nobody living on it.
"""
import json, os, sys
import numpy as np, shapely, shapely.ops
from shapely import LineString, Point, Polygon, STRtree
from sheets import City, Sheet, X0, X1, Z0, Z1, TILE, UNIT

HERE = os.path.dirname(os.path.abspath(__file__))
# Landmarks that the game builds wider than their outlines.
KEEP_OFF = [(-521, -170)]
LOT, WATER, ROADS = 4, 9, ('residential', 'unclassified', 'living_street', 'tertiary', 'secondary', 'service')
xz = lambda lon, lat: ((lon - 21.43322) * 82736, -(lat - 41.99707) * 111132)

def ground():
    houses, lots, wet, land = [], [], [], {}
    for tx in range((X1 - X0) // TILE):
        for tz in range((Z1 - Z0) // TILE):
            s = Sheet(tx // 2, tz // 2) if tz % 2 == 0 else s; t = s.tile(tx, tz); at = np.array([t.x0, t.z0])
            p = lambda q: shapely.make_valid(Polygon(q / UNIT + at))
            houses += [p(h[-1][0]) for h in t.houses]; lots += [p(rs[0]) for k, rs in t.surfaces if k == LOT]; wet += [p(rs[0]) for k, rs in t.surfaces if k == WATER]
            land[tx, tz] = np.frombuffer(t.land, np.uint8).reshape(TILE // 4, -1)
    return houses, lots, wet, land

def main(osm, tsv):
    houses, lots, wet, land = ground(); H, L, W = STRtree(houses), STRtree(lots), STRtree(wet)
    city = City(); at = lambda q: np.asarray(q, float) / UNIT + (X0, Z0)
    lines = [(e['way'], LineString(at(e['line'])), e['width'] / 10) for e in city.edges if len(e['line']) > 1]
    roads = [l for k, l, _ in lines if k < 10]; paths = STRtree([l for k, l, _ in lines if 10 <= k < 15]); rails = STRtree([l for k, l, _ in lines if k == 15])
    out, why = [], {}
    def no(reason): why[reason] = why.get(reason, 0) + 1
    def stretches(l, off, least):
        """The parts of a line that are farther than so much from any street."""
        s = np.arange(0, l.length + 0.01, 2.0); far = tree.query_nearest(shapely.line_interpolate_point(l, s), return_distance=True, all_matches=False)[1] > off
        cut = np.flatnonzero(np.diff(np.r_[0, far.astype(int), 0]))
        for a, b in zip(cut[::2], cut[1::2]):
            if s[b - 1] - s[a] >= least: yield s[a], s[b - 1], a > 0, b < len(s)
    def consider(l, wide, sure, source, name=''):
        nonlocal tree
        for a, b, before, after in list(stretches(l, 5 if sure else 8, 14 if sure else 18)):
            q = shapely.get_coordinates(shapely.simplify(shapely.ops.substring(l, a, b), 0.6)); ends = []
            # Each end goes on to the street it nearly reaches.
            for p, inner in ((Point(q[0]), before), (Point(q[-1]), after)):
                i = tree.nearest(p); d = roads[i].distance(p); r = shapely.shortest_line(p, roads[i]); ends.append(shapely.get_coordinates(r)[1] if d < (16 if inner or sure else 12) else None)
            if ends[0] is None and ends[1] is None: no('joins nothing'); continue
            if ends[0] is None: q, ends = q[::-1], ends[::-1]
            q = np.vstack([ends[0][None], q, *([ends[1][None]] if ends[1] is not None else [])]); g = LineString(q)
            if ends[1] is not None and np.hypot(*(ends[0] - ends[1])) < 12: no('a loop of nothing'); continue
            x0, z0, x1, z1 = g.bounds
            if x0 < X0 + 40 or z0 < Z0 + 40 or x1 > X1 - 40 or z1 > Z1 - 40: no('off the map'); continue
            ids = H.query(g, predicate='dwithin', distance=26); free = min((houses[i].distance(g) for i in ids), default=99)
            if free < 1.95 or any(g.distance(Point(p)) < 8 for p in KEEP_OFF): no('runs into a house'); continue
            if len(W.query(g, predicate='intersects')): no('in the water'); continue
            if len(rails.query(g, predicate='dwithin', distance=3)): no('on the railway'); continue
            if not sure:
                mids = shapely.line_interpolate_point(g, np.linspace(0.15, 0.95, 9), normalized=True)
                if sum(h.area > 35 for h in (houses[i] for i in ids)) < 2 + g.length / 45: no('nobody lives there'); continue
                if (paths.query_nearest(mids, return_distance=True, all_matches=False)[1] < 4).mean() > 0.4: no('a footpath'); continue
                if len(set(L.query(mids, predicate='within')[0])) > 3: no('a car park'); continue
                if np.median(tree.query_nearest(mids, return_distance=True, all_matches=False)[1]) < 9: no('beside a street'); continue
                k = [land[int((p.x - X0) // TILE), int((p.y - Z0) // TILE)][int((p.y - Z0) % TILE // 4), int((p.x - X0) % TILE // 4)] for p in mids]
                if np.isin(k, (1, 2, 3, 4, 8, 9, 10, 13)).mean() > 0.4: no('through a field or a park'); continue
                t = np.diff(q, axis=0); t = t / np.hypot(*t.T)[:, None]
                if len(t) > 1 and (t[1:] * t[:-1]).sum(1).min() < -0.2: no('doubles back'); continue
            w = round(float(np.clip(min(wide, 2 * (free - 0.4)), 3.2, 6)), 1)
            out.append(dict(source=source, name=name, width=w, line=np.round(q, 1).tolist())); roads.append(g); tree = STRtree(roads)
    tree = STRtree(roads)
    for e in json.load(open(osm, encoding='utf8'))['elements']:
        t = e['tags']
        if t['highway'] not in ROADS or t.get('service') in ('parking_aisle', 'driveway', 'drive-through') or t.get('tunnel') or t.get('covered') or t.get('layer') or t.get('area') == 'yes': continue
        consider(LineString([xz(p['lon'], p['lat']) for p in e['geometry']]), 4.2 if t['highway'] == 'service' else 5.4, True, 'osm', t.get('name', ''))
    n = len(out); print('from OpenStreetMap', n, why); why.clear()
    found = []
    for l in open(tsv, encoding='utf8'):
        if '\t' not in l: continue
        j = json.loads(l.split('\t', 1)[1]); g = LineString([xz(*p[:2]) for p in j['geometry']['coordinates']])
        if g.length > 1: found.append(g)
    # What was found comes in short pieces.
    merged = shapely.get_parts(shapely.line_merge(shapely.union_all(shapely.set_precision(np.array(found, object), 0.5))))
    for g in sorted((g for g in merged if g.geom_type == 'LineString'), key=lambda g: -g.length): consider(g, 4.6, False, 'microsoft')
    print('from Microsoft', len(out) - n, why)
    print('km', round(sum(LineString(o['line']).length for o in out) / 1000, 1))
    file = os.path.join(HERE, 'missing.json')
    if os.path.exists(file): out = [m for m in json.load(open(file, encoding='utf8')) if m['source'] == 'hand'] + out
    json.dump(out, open(file, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))

if __name__ == '__main__': main(*sys.argv[1:3])
