"""
Numbers for the houses in `src/skopje/notable.ts`, and room for what stands out from their walls. Does nothing the second time.
    python tools/skopje/notable.py
"""
import numpy as np
from shapely import Point, Polygon
from sheets import Sheet, TILE, UNIT, X0, Z0, save

NAMED = 32
# The middle of each house, its number, and how high it is in metres.
HOUSES = [(234, 274, 129, 32.4), (1651, -190, 130, 42), (-650, 283, 131, 8.4), (2655, 472, 132, 31), (-4862, 2242, 133, 7), (543, -842, 134, 8), (561, -817, 135, 5)]
# Lodgings of the monastery at Nerezi, which had been taken for flats and a shop: middle, height. They are houses with tiled roofs.
LODGINGS = [(-4866, 2202, 6.4), (-4892, 2229, 6.4)]
HOUSE, HIP, ROOF = 0, 1, 13
# The roof before the door of the Holiday Inn, which is drawn with the hotel.
TWICE = [(282.9, 283.5)]
# What stands before a wall where the map has nothing: the slab and the way in of the hall Jane Sandanski, the porch of the mosque.
BEFORE = [Polygon([(2594.5, 447.7), (2646.5, 453.7), (2645.8, 459.5), (2604.5, 460.8), (2593.1, 459.4)]), Polygon([(531.4, -848), (542, -856), (538.8, -860), (528, -851.8)])]

sheets, tiles, changed = {}, {}, set()
def tile(x, z):
    k = int((x - X0) // TILE), int((z - Z0) // TILE)
    if k not in tiles: s = k[0] // 2, k[1] // 2; sheets.setdefault(s, Sheet(*s)); tiles[k] = sheets[s].tile(*k)
    return k, tiles[k]
def shape(t, h): return Polygon(h[-1][0] / UNIT + (t.x0, t.z0)).buffer(0)

for x, z, mark, top in HOUSES:
    k, t = tile(x, z)
    for n, h in enumerate(t.houses):
        if h[0] in (13, 11) or h[4] == mark or shape(t, h).centroid.distance(Point(x, z)) > 3: continue
        t.houses[n] = (h[0], h[1] & ~NAMED, round(top * 10), h[3], mark, '', h[6]); changed.add(k); print('number', mark, 'at', x, z)
for x, z, top in LODGINGS:
    k, t = tile(x, z)
    for n, h in enumerate(t.houses):
        if shape(t, h).centroid.distance(Point(x, z)) > 3 or (h[0], h[2]) == (HOUSE, round(top * 10)): continue
        t.houses[n] = (HOUSE, h[1] & ~3 | HIP, round(top * 10), *h[3:]); changed.add(k); print('lodgings at', x, z)
for x, z in TWICE:
    k, t = tile(x, z); left = [h for h in t.houses if not (h[0] == ROOF and shape(t, h).centroid.distance(Point(x, z)) < 2)]
    if len(left) < len(t.houses): t.houses = left; changed.add(k); print('roof gone at', x, z)
for g in BEFORE:
    k, t = tile(g.centroid.x, g.centroid.y)
    for name in ('trees', 'lamps', 'cars', 'things'):
        was = getattr(t, name); left = [q for q in was if not g.contains(Point(q[0] / UNIT + t.x0, q[1] / UNIT + t.z0))]
        if len(left) < len(was): setattr(t, name, left); changed.add(k); print(len(was) - len(left), name, 'gone')

for k in changed: s = sheets[k[0] // 2, k[1] // 2]; s.put(*k, tiles[k])
for s in {(k[0] // 2, k[1] // 2) for k in changed}: save(sheets[s].name, sheets[s].bytes())
if not changed: print('there already')
