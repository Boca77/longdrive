"""
The edges of the city, in the finished files in `public/skopje`. Seen from above, two things were taken for what they are
not. Rows of long thin buildings between the fields, round Saraj above all, were houses with gardens and shops: in
photographs they are greenhouses, tunnels of plastic over hoops. And where houses stand wall to wall, as in Shuto Orizari,
one outline goes round all of them, and that was one large shop: it is cut up at its corners, as those houses are.
    python tools/skopje/edges.py          (after marks.py; does nothing the second time)
"""
import math
from collections import Counter
import numpy as np, shapely
from shapely import Polygon, STRtree, box
from shapely.affinity import rotate
from homes import counted
from sheets import Sheet, ours, TILE, UNIT, X0, X1, Z0, Z1, save

HOUSE, FLATS, TOWER, WORKS, SHOP, SCHOOL, SHED, CANOPY, TUNNEL = 0, 1, 2, 5, 6, 10, 11, 13, 15
FLAT, HIP, GABLE, SHALLOW = range(4)
NAMED, DRIVE = 32, 7
# Where there are fields. In the city garages and rows of houses look the same from above.
FIELDS = [(X0, Z0, -6000, Z1), (6300, Z0, X1, Z1), (-6000, 4000, 6300, Z1), (2500, Z0, 6300, -4400), (-3750, -2350, -3450, -2050), (-6000, Z0, 2500, -6656)]
# How large the outline of one house gets, in square metres, and how small what is cut off may be.
LARGE, SMALL = 330, 48
# Two in the villages by Saraj that photographs show to be mosques, with two minarets each.
MOSQUE, MOSQUES = 8, [(-8665.4, 628.8), (-7538.4, 229.4)]

def read():
    sheets = {}; tiles = {}; at = []; geo = []
    for tx in range((X1 - X0) // TILE):
        for tz in range((Z1 - Z0) // TILE):
            if not ours(tx, tz): continue
            s = sheets.setdefault((tx // 2, tz // 2), Sheet(tx // 2, tz // 2)); t = tiles[tx, tz] = s.tile(tx, tz)
            for i, h in enumerate(t.houses): at.append((tx, tz, i)); geo.append(Polygon(np.asarray(h[-1][0], float) / UNIT + (t.x0, t.z0)).buffer(0))
    return sheets, tiles, at, np.array(geo)

def boxes(geo):
    """Width, length and way of the narrowest box round each, and how much of it is filled."""
    w, l, a = np.zeros((3, len(geo)))
    for i, e in enumerate(shapely.oriented_envelope(geo)):
        if e.geom_type != 'Polygon': continue
        b = np.asarray(e.exterior.coords)[:3]; d = b[1:] - b[:-1]; s = np.hypot(*d.T); k = int(s.argmax()); w[i], l[i], a[i] = s[1 - k], s[k], math.atan2(d[k][1], d[k][0]) % math.pi
    return w, l, a, shapely.area(geo) / (w * l + 0.01)

def greenhouses(geo, xy, free, hall, home, w, l, a, full):
    """Three or more of a kind side by side, and then all that stand close to one and in line with it."""
    field = np.any([(xy > q[:2]).all(1) & (xy < q[2:]).all(1) for q in np.array(FIELDS)], 0); free = free & field & (full > 0.85) & (l > 11)
    long = free & (w > 3) & (w < 12.5) & (l > 2.3 * w); tree = STRtree(geo); i, j = tree.query(geo, predicate='dwithin', distance=9); ok = (i != j) & free[i] & free[j]; i, j = i[ok], j[ok]
    off = np.abs((a[i] - a[j] + math.pi / 4) % (math.pi / 2) - math.pi / 4); same = np.abs((a[i] - a[j] + math.pi / 2) % math.pi - math.pi / 2) < 0.09
    beside = long[i] & long[j] & same & (np.abs(w[i] - w[j]) < 4.5) & (np.abs(l[i] - l[j]) < 0.5 * l[i]); is_ = np.bincount(i[beside], minlength=len(geo)) >= 2; is_[j[beside & is_[i]]] = True
    # A house is about as wide as it is long; a hall of plastic is so only when it is large.
    joins = free & ((l > 1.7 * w) | (l * w > 300)); near = (off < 0.07) & (shapely.distance(geo[i], geo[j]) < 7)
    grow = lambda: [is_.__setitem__(j[near & is_[i] & joins[j]], True) for _ in range(6)]; grow()
    # Large halls a little further off, which no photograph shows as anything else.
    for _ in range(3):
        wide = np.flatnonzero(free & ~is_ & (full > 0.88) & (l * w > 300) & hall); k, _ = STRtree(geo[is_]).query(geo[wide], predicate='dwithin', distance=60); is_[wide[np.bincount(k, minlength=len(wide)) >= 4]] = True; grow()
    # Among the houses of a village a long roof is that of a barn or a workshop: there are more houses round it than greenhouses.
    lived = ~is_ & home & (l * w > 50); far = lambda q: np.bincount(tree.query(geo[q], predicate='dwithin', distance=50)[1], minlength=len(geo))
    for _ in range(3): lived |= (wrong := is_ & (far(is_) - 1 < 0.8 * far(lived))); is_ &= ~wrong
    return is_

def cut(p):
    """One outline to the houses in it, cut where the walls turn, on the shortest way across."""
    x0, y0, x1, y1 = p.bounds; far = 1e4
    if p.area < 185 and (p.area > 0.8 * (x1 - x0) * (y1 - y0) or p.area < 2.4 * SMALL): return [p]
    q = np.asarray(p.simplify(0.4).exterior.coords)[:-1]; b, n = np.roll(q, 1, 0), np.roll(q, -1, 0); turn = (q[:, 0] - b[:, 0]) * (n[:, 1] - q[:, 1]) - (q[:, 1] - b[:, 1]) * (n[:, 0] - q[:, 0])
    inner = q[(turn < -1) if p.exterior.is_ccw else (turn > 1)]; best = None
    for axis, lo, hi in ((0, x0, x1), (1, y0, y1)):
        for v, cost in [*((c, 0) for c in inner[:, axis]), *(((lo + hi) / 2 + (hi - lo) * s, 5) for s in (-0.17, 0, 0.17))]:
            if v - lo < 5 or hi - v < 5: continue
            half = box(-far, -far, v, far) if axis == 0 else box(-far, -far, far, v); parts = [g for part in (p & half, p - half) for g in getattr(part, 'geoms', [part]) if g.area > 0.5]
            if len(parts) < 2 or min(g.area for g in parts) < SMALL or min(min(g.bounds[2] - g.bounds[0], g.bounds[3] - g.bounds[1]) for g in parts) < 5: continue
            long = (sum(g.length for g in parts) - p.length) / 2 + cost + 6 * abs(parts[0].area - parts[-1].area) / p.area
            if best is None or long < best[0]: best = long, parts
    return [p] if best is None else [r for g in best[1] for r in cut(g)]

def main():
    sheets, tiles, at, geo = read(); part = [tiles[a[:2]].houses[a[2]] for a in at]; kind = np.array([h[0] for h in part]); top = np.array([h[2] for h in part]) / 10; area = shapely.area(geo); c = shapely.centroid(geo); xy = np.c_[shapely.get_x(c), shapely.get_y(c)]
    seen = STRtree(shapely.points(counted('looks', 'homes'))).query(c, predicate='dwithin', distance=5)[0]; free = np.array([not h[4] and not h[5] for h in part]); free[seen] = False
    pray = np.flatnonzero((shapely.distance(c[:, None], shapely.points(MOSQUES)[None]) < 3).any(1)); free[pray] = False
    if (kind == TUNNEL).any(): return print('there already')
    w, l, a, full = boxes(geo); farm = greenhouses(geo, xy, free & np.isin(kind, (HOUSE, FLATS, WORKS, SHOP, SHED)), kind != FLATS, np.isin(kind, (HOUSE, FLATS, SHOP, MOSQUE, SCHOOL)), w, l, a, full); count = Counter(tunnels=int(farm.sum()))
    # What stands among family houses, is larger than one of them, and has not one plain outline.
    home = (kind == HOUSE) & ~farm & (area > 50) & (area < LARGE); high = np.isin(kind, (FLATS, TOWER)) & (top > 10.5); many = free & ~farm & ((kind == SHOP) & (area > LARGE) & (area < 5000) & (full < 0.86) & (top < 9.5) | (kind == HOUSE) & (area > LARGE))
    i, j = STRtree(geo).query(geo[many], predicate='dwithin', distance=40); i = np.flatnonzero(many)[i]; homes = np.bincount(i[home[j]], minlength=len(geo)); blocks = np.bincount(i[high[j]], minlength=len(geo)); many &= (homes >= 6) & (homes > 3 * blocks)
    rng = np.random.default_rng(5); new = {}
    for i in np.flatnonzero(many):
        p = max(getattr(geo[i], 'geoms', [geo[i]]), key=lambda g: g.area); turn = math.degrees(a[i]); parts = [rotate(g, turn, origin=(0, 0)) for g in cut(rotate(p, -turn, origin=(0, 0)))]
        if len(parts) < 2: continue
        tx, tz, k = at[i]; t = tiles[tx, tz]; h = part[i]; out = []
        for g in parts:
            bw, bl, _, bf = (v[0] for v in boxes(np.array([g]))); floors = 1 if (r := rng.random()) < 0.16 else 2 if r < 0.76 else 3; roof = (HIP if rng.random() < 0.55 else GABLE) if bf > 0.8 and bw < 17 else SHALLOW if bw < 12 else FLAT
            q = np.round((np.asarray(g.simplify(0.15).exterior.coords)[:-1] - (t.x0, t.z0)) * UNIT).astype(int); q = q if Polygon(q).exterior.is_ccw == Polygon(h[-1][0]).exterior.is_ccw else q[::-1]
            out.append((HOUSE, h[1] & ~(NAMED | 3) | roof, round((floors * 2.95 + 0.4) * 10), int(rng.integers(256)), 0, '', [q]))
        new[tx, tz, k] = out; count['outlines'] += 1; count['houses in them'] += len(out)
    for i in np.flatnonzero(farm): tx, tz, k = at[i]; h = part[i]; new[tx, tz, k] = [(TUNNEL, h[1] & ~(NAMED | 3), 28, h[3], 0, '', h[6])]
    for i in pray: tx, tz, k = at[i]; h = part[i]; new[tx, tz, k] = [(MOSQUE, h[1] & ~(NAMED | 3), 100, *h[3:])]; count['mosques'] += 1
    # No walls, gates or drives between the greenhouses, but where a house is close by.
    rows = shapely.union_all(shapely.buffer(geo[farm], 9)); lived = shapely.union_all(shapely.buffer(geo[np.isin(kind, (HOUSE, FLATS, SHOP)) & ~farm & (shapely.distance(geo, rows) < 40)], 7)); bare = rows - lived; shapely.prepare(bare); tight = STRtree(geo[farm])
    for (tx, tz), t in tiles.items():
        t.houses = [g for k, h in enumerate(t.houses) for g in new.get((tx, tz, k), [h])]
        if not bare.intersects(box(t.x0, t.z0, t.x0 + TILE, t.z0 + TILE)): continue
        place = lambda q: np.asarray(q, float) / UNIT + (t.x0, t.z0); n = len(t.fences), len(t.surfaces), len(t.trees)
        t.fences = [(k, q) for k, q in t.fences if len(q) < 2 or not bare.contains(shapely.points(place(q))).mean() > 0.6]
        t.surfaces = [(k, rs) for k, rs in t.surfaces if k != DRIVE or not len(tight.query(Polygon(place(rs[0])), predicate='dwithin', distance=1.5))]
        t.trees = [q for q in t.trees if not len(tight.query(shapely.Point(*place(q[:2])), predicate='dwithin', distance=1))]
        count['fences'] += n[0] - len(t.fences); count['drives'] += n[1] - len(t.surfaces); count['trees'] += n[2] - len(t.trees)
    for (tx, tz), t in tiles.items(): sheets[tx // 2, tz // 2].put(tx, tz, t)
    for s in sheets.values(): save(s.name, s.bytes())
    print(dict(count))

if __name__ == '__main__': main()
