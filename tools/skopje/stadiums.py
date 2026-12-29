"""
Gives the stadiums their numbers, see `src/skopje/stadiums.ts`: the national arena becomes one house again instead of forty slices,
and the stands that the map lacks are put where photographs from Mapillary show them. Hedges and walls of gardens, which `gaps.py` and the like made up, are cut off where they ran over football pitches. Does nothing the second time.
    SKOPJE_DATA=/some/large/disk python tools/skopje/stadiums.py
"""
import os
import numpy as np, pyarrow.parquet as pq, shapely
from shapely import LineString, Point, Polygon
from sheets import Sheet, TILE, UNIT, X0, X1, Z0, Z1, save

STAND = 18
KX, KZ, LON0, LAT0 = 82736, 111132, 21.43322, 41.99707
# Where a house stands that is there already, and what it becomes.
KNOWN = [(893.6, -2040.1, 121), (5806, -358.7, 122), (-6007.5, -606.6, 124), (-6096.3, -588.5, 124), (-10176.7, 1934.5, 128)]
# Houses whose roof is blue from above.
ROOFS = [(5752.3, -431.4, 7)]
# And those that are missing: corners, height, number. How deep the one behind the goal is nobody could see.
MISSING = [([(5769.5, -438.5), (5812, -434.2), (5810.6, -420.8), (5768.1, -425.1)], 7.6, 123),
    ([(886.5, -1979), (904, -1978.2), (904.8, -1962.5), (887.3, -1963.3)], 13.6, 126), ([(980.8, -2113), (987, -2113.3), (992, -1999.3), (985.8, -1999)], 3.6, 127),
    ([(-5606.6, -5942), (-5600.4, -5860), (-5597, -5860.3), (-5603.2, -5942.3)], 3.5, 125)]

sheets, tiles, changed = {}, {}, set()
def tile(x, z):
    k = int((x - X0) // TILE), int((z - Z0) // TILE)
    if k not in tiles: s = k[0] // 2, k[1] // 2; sheets.setdefault(s, Sheet(*s)); tiles[k] = sheets[s].tile(*k)
    return k, tiles[k]
def ring(t, p): return np.round((np.asarray(p, float) - (t.x0, t.z0)) * UNIT).astype(int)
def shape(t, h): return Polygon(h[-1][0] / UNIT + (t.x0, t.z0)).buffer(0)

for x, z, mark in KNOWN:
    k, t = tile(x, z)
    for n, h in enumerate(t.houses):
        if shape(t, h).centroid.distance(Point(x, z)) < 3 and h[4] != mark: t.houses[n] = (*h[:4], mark, *h[5:]); changed.add(k); print('number', mark, 'at', x, z)

for x, z, tint in ROOFS:
    k, t = tile(x, z)
    for n, h in enumerate(t.houses):
        if shape(t, h).centroid.distance(Point(x, z)) < 3 and h[1] >> 2 & 7 != tint: t.houses[n] = (h[0], h[1] & ~28 | tint << 2, *h[2:]); changed.add(k); print('roof at', x, z)

for p, top, mark in MISSING:
    g = Polygon(p); k, t = tile(g.centroid.x, g.centroid.y)
    if any(h[4] == mark for h in t.houses): continue
    if any(shape(t, h).intersects(g) for h in t.houses): print('something stands at', p[0], 'already'); continue
    t.houses.append((STAND, 0, round(top * 10), 0, mark, 0, [ring(t, p)])); changed.add(k); print('new', mark, 'at', p[0])
    t.trees = [q for q in t.trees if g.buffer(1).disjoint(Point(q[0] / UNIT + t.x0, q[1] / UNIT + t.z0))]

k, t = tile(-634, -960)
if not any(h[4] == 120 for h in t.houses):
    for r in pq.read_table(os.path.join(os.environ['SKOPJE_DATA'], 'building.parquet'), filters=[('class', '=', 'stadium')]).to_pylist():
        g = shapely.transform(shapely.from_wkb(r['geometry']), lambda c: np.column_stack([(c[:, 0] - LON0) * KX, (LAT0 - c[:, 1]) * KZ]))
        if g.distance(Point(-634, -960)) > 200: continue
        whole = Polygon(g.exterior)
        for x in (-900, -600, -400):
            for z in (-1200, -960, -800):
                j, u = tile(x, z); left = [h for h in u.houses if not (h[0] == STAND and whole.contains(shape(u, h).centroid))]
                if len(left) < len(u.houses): print(len(u.houses) - len(left), 'slices gone'); u.houses = left; changed.add(j)
        t.houses.append((STAND, 0, 276, 0, 120, 0, [ring(t, c.coords[:-1]) for c in (g.exterior, *g.interiors)])); changed.add(k)

# What belongs to football, and nobody's garden: pitches of full size with a strip beside them, and all between the stands of a stadium.
fields = [Polygon([(5737, -406), (5798, -403), (5791, -298), (5730, -301)]), Polygon([(-10282, 1869), (-10265, 1982), (-10206, 1967), (-10218, 1869)])]
for r in pq.read_table(os.path.join(os.environ['SKOPJE_DATA'], 'land_use.parquet'), filters=[('class', 'in', ['pitch', 'stadium'])]).to_pylist():
    if 'soccer' not in str(r['source_tags']): continue
    g = shapely.transform(shapely.from_wkb(r['geometry']), lambda c: np.column_stack([(c[:, 0] - LON0) * KX, (LAT0 - c[:, 1]) * KZ]))
    if g.area > 3500: fields.append(g.buffer(1.5 if r['class'] == 'pitch' else -2))
cut = 0
for g in fields:
    a, b, c, d = g.bounds
    if a < X0 or b < Z0 or c >= X1 or d >= Z1: continue
    for i in range(int((a - X0) // TILE), int((c - X0) // TILE) + 1):
        for j in range(int((b - Z0) // TILE), int((d - Z0) // TILE) + 1):
            k, t = tile(X0 + (i + 0.5) * TILE, Z0 + (j + 0.5) * TILE); left = []
            for kind, q in t.fences:
                l = LineString(q / UNIT + (t.x0, t.z0)) if len(q) > 1 else None
                if l is None or l.intersection(g).length < 0.5: left.append((kind, q)); continue
                rest = l.difference(g); cut += 1; changed.add(k)
                left += [(kind, ring(t, p.coords)) for p in getattr(rest, 'geoms', [rest]) if p.length > 1.5]
            t.fences = left
if cut: print(cut, 'fences cut')

for k in changed: s = sheets[k[0] // 2, k[1] // 2]; s.put(*k, tiles[k])
for s in {(k[0] // 2, k[1] // 2) for k in changed}: save(sheets[s].name, sheets[s].bytes())
