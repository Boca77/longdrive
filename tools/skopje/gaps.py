"""
Closes the gaps between the buildings, in the finished files in `public/skopje`. When those were made, a house gave way
to every lane, car park and railway that touched it: garages of several storeys became car parks, halls that tracks run
into went, and blocks that a lane passes below were cut in two from the ground to the roof. Here all of them are looked
up again in the buildings of Overture Maps. What stands there is put back, and what is above a lane is put up over it.
    SKOPJE_DATA=<folder with building, land_use and infrastructure> python tools/skopje/gaps.py
                                          (after edges.py; does nothing the second time)
"""
import math
from collections import Counter
import numpy as np, shapely
from shapely import LineString, Polygon, STRtree
from edges import read
from common import load
from houses import CANOPY, FLAT, HOUSE, SHED, Houses
from marks import NONE
from sheets import City, TILE, UNIT, X0, X1, Z0, Z1, save

# Sorts of building that only this script makes: above a lane, a garage of several storeys, seats round a pitch.
OVER, GARAGE, STAND = 16, 17, 18
BITS = 32 | 64 | 128
ROAD, LOT, RAIL = 0, 8, 15
# How far a house keeps from a street, a lane, a track of earth and a railway.
KEEP = {**{k: 1.1 for k in range(8)}, 8: 0.15, 9: 0.3, 15: 0.8}
# A house has to be so high to have a lane below it, in metres.
LEAST = 5.8
# Storeys that nobody has counted: of garages with a name, and of those without, which are likely low.
GARAGES, PLAIN = 5, 3

flat = lambda g: [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and not p.is_empty]
whole = lambda gs: shapely.union_all(np.array(list(gs), object)) if len(gs) else Polygon()

def lanes(city):
    """The middle of every street, lane and track on the ground, and the room it needs. And the room of what is on a bridge."""
    low, room, way, aloft = [], [], [], []
    for e in city.edges:
        if e['way'] not in KEEP or len(e['line']) < 2: continue
        p = e['line'] / UNIT + (X0, Z0); half = e['width'] / 20 + KEEP[e['way']]; up = np.array(e['deck'] or [0] * len(p)) > 0
        for i, j in zip(range(len(p) - 1), range(1, len(p))):
            if (p[i] == p[j]).all(): continue
            l = LineString(p[[i, j]])
            if up[i] or up[j]: aloft.append(l.buffer(half, quad_segs=2))
            else: low.append(l); room.append(l.buffer(half, quad_segs=2)); way.append(e['way'])
    return np.array(low, object), np.array(room, object), np.array(way), np.array(aloft, object)

def solid(g, least):
    """What of it is wide enough to be part of a house."""
    g = whole(flat(shapely.make_valid(g))).buffer(0); g = shapely.simplify(g.buffer(-0.7, join_style='mitre').buffer(0.72, join_style='mitre').intersection(g), 0.1)
    return [p for p in flat(g) if p.area > least]

def main():
    sheets, tiles, at, have = read(); hs = [tiles[a[:2]].houses[a[2]] for a in at]
    if any(h[0] == OVER for h in hs): return print('there already')
    stand = STRtree(have); city = City(); low, room, way, aloft = lanes(city); near, high = STRtree(low), STRtree(aloft)
    pumps = [np.array(p, float) for p in roofs(tiles)]; pumps = STRtree(shapely.points(pumps)) if pumps else None
    src = Houses(); count = Counter(); added = []; change = set()
    c = shapely.centroid(src.geo); inside = shapely.contains(shapely.box(X0 + 4, Z0 + 4, X1 - 4, Z1 - 4), c) & [(int((p.x - X0) // TILE), int((p.y - Z0) // TILE)) in tiles for p in c]
    marked = STRtree([g for g, h in zip(have, hs) if h[4]])
    # The larger ones first: of two in one place that one stays.
    for i in np.argsort(-src.area):
        if not inside[i]: continue
        b, row = src.geo[i], src.rows[i]; cls = row['class']; x, z = c[i].x, c[i].y; name = src.sign.get(i, '')
        ids = [k for k in stand.query(b, predicate='intersects') if have[k].intersection(b).area > min(4, 0.3 * have[k].area)]
        got = whole([have[k].buffer(0.25, join_style='mitre') for k in ids]).intersection(b); share = got.area / b.area
        if cls == 'grandstand':
            for k in ids:
                if not hs[k][4] and have[k].intersection(b).area > 0.6 * have[k].area: change.add(k)
            added += [(p, STAND, 0, 13, 0, '', x, z) for p in flat(b)]; count['stand'] += 1; continue
        # All of a stadium in one outline, with the pitch in it.
        if cls == 'stadium': continue
        if share > 0.985 or b.area * (1 - share) < 6: continue
        if any(hs[k][4] for k in ids) or len(marked.query(b, predicate='dwithin', distance=0.5)): count['by a landmark, left'] += 1; continue
        if any(math.hypot(x - p, z - q) < 5 for p, q in NONE): continue
        up = aloft[high.query(b, predicate='intersects')]; free = b.difference(whole(up)) if len(up) else b
        hit = near.query(b.buffer(4), predicate='intersects'); hit = hit[shapely.intersects(room[hit], b)] if len(hit) else hit
        gone = whole(room[hit])
        # Only where the middle of a lane runs below it does a house reach over it.
        inner = b.buffer(-0.5); under = [k for k in hit if low[k].intersection(inner).length > 1.5]; below = whole(room[under]); streets = whole([room[k] for k in under if way[k] < 8])
        fresh = share < 0.4
        if fresh:
            if cls == 'roof' or src.kind[i] == CANOPY:
                if b.area < 14 or pumps is not None and len(pumps.query(b, predicate='dwithin', distance=9)): count['roof over pumps, there'] += 1; continue
                if streets.intersection(b).area > 1: count['on a street, left'] += 1; continue
                added.append((free, CANOPY, 0, 5.2, src.seed[i], '', x, z)); count['roof'] += 1; continue
            if cls == 'parking':
                n = row['num_floors'] or (GARAGES if row['names'] else PLAIN)
                # Ten half storeys are five whole ones.
                n = n / 2 if n > 7 else max(n, 2); added.append((free, GARAGE, 0, n * 3.1 + 1.1, src.seed[i], name or label(row), x, z)); count['garage'] += 1; continue
            kind, top, seed, roof = int(src.kind[i]), float(src.top[i]), int(src.seed[i]), int(src.roof[i]) | int(src.tint[i]) << 2
            # Cars and lorries on a street look like houses from above.
            if b.area < 200 and b.intersection(streets).area > 0.35 * b.area: count['on a street, left'] += 1; continue
            rest = free.difference(gone); by = whole(room[[k for k in hit if way[k] < 8]]); parts = [p for p in solid(rest, 9) if p.area > 16 or by.is_empty or p.distance(by) > 1]; host = None
            if sum(p.area for p in parts) < 0.3 * b.area and top < LEAST: count['in a lane, left'] += 1; continue
        else:
            host = max(ids, key=lambda k: have[k].intersection(b).area); kind, roof, top, seed = hs[host][0], hs[host][1] & ~BITS, hs[host][2] / 10, hs[host][3]
            if kind in (CANOPY, OVER, GARAGE, STAND, 15): continue
            parts = solid(free.difference(got).difference(gone), 30)
        over = solid(free.difference(got).intersection(below), 5) if top >= LEAST else []
        if len(parts) > 1 or not fresh: roof &= ~3
        for p in parts: added.append((p, kind, roof, top, seed, name if fresh and p.area > 0.6 * b.area else '', x, z))
        for p in over: added.append((p, OVER, roof & ~3, top, seed, '', *((x, z) if host is None else shapely.get_coordinates(have[host].centroid)[0])))
        count['new' if fresh else 'made whole'] += bool(parts or over); count['over a lane'] += len(over); count['part'] += len(parts)
    # Nothing twice: what has been added first is larger.
    kept = []; tree = STRtree([a[0] for a in added]); done = set()
    for n, a in enumerate(added):
        g = a[0]
        for k in tree.query(g, predicate='intersects'):
            if k in done: g = g.difference(added[k][0])
        done.add(n); kept += [(p, *a[1:]) for p in (solid(g, 5) if g is not a[0] else flat(g))]
    pitches = [g for r, g in zip(*load('land_use', ['class'])) if r['class'] == 'pitch' and g.area > 3000]; pitches = pitches, STRtree(pitches)
    kept = [q for a in kept for q in ([(w, *a[1:4], f, *a[5:]) for w, f in wedges(a[0], *pitches)] if a[1] == STAND else [a])]
    for g, kind, roof, top, seed, name, x, z in kept:
        tx, tz = int((x - X0) // TILE), int((z - Z0) // TILE); t = tiles[tx, tz]; rs = [np.round((np.asarray(r.coords)[:-1] - (t.x0, t.z0)) * UNIT).astype(int) for r in (g.exterior, *g.interiors)]
        t.houses.append((kind, roof | (32 if name else 0), round(top * 10), int(seed), 0, name, rs))
    for tx, tz, n in sorted((at[k] for k in change), reverse=True):
        t = tiles[tx, tz]; t.houses.pop(n); count['stand'] += 1
    # Nobody parks in a wall, and nothing grows there; below what is up in the air there may be cars.
    walls = np.array([a[0] for a in kept if a[1] not in (OVER, CANOPY, GARAGE)], object); most = np.array([a[0] for a in kept], object); tw, tm = STRtree(walls), STRtree(most)
    for t in tiles.values():
        o = (t.x0, t.z0)
        if not len(tm.query(shapely.box(t.x0, t.z0, t.x0 + TILE, t.z0 + TILE))): continue
        for name, tree, d in (('trees', tm, 1), ('lamps', tm, 0.4), ('things', tm, 0.6), ('cars', tw, 2.2)):
            was = getattr(t, name)
            if was: hit = np.zeros(len(was), bool); hit[tree.query(shapely.points(np.array([q[:2] for q in was], float) / UNIT + o), predicate='dwithin', distance=d)[0]] = True; setattr(t, name, [q for q, k in zip(was, hit) if not k]); count[name + ' gone'] += int(hit.sum())
        n = len(t.fences); t.fences = [(k, q) for k, q in t.fences if len(q) < 2 or not len(tm.query(LineString(q / UNIT + o), predicate='intersects'))]; count['fences gone'] += n - len(t.fences)
    for (tx, tz), t in tiles.items(): sheets[tx // 2, tz // 2].put(tx, tz, t)
    for s in sheets.values(): save(s.name, s.bytes())
    print(dict(count))

def label(row):
    from houses import plain
    return plain((row['names'] or {}).get('primary') or '')

def wedges(g, pitches, tree):
    """A stand in pieces, each with the way its seats look, in parts of a whole turn: straight at the pitch, also in a bend."""
    pitch = shapely.oriented_envelope(pitches[tree.nearest(g)]); c = pitch.centroid; out = []; n = 36 if g.area > 1500 else 1
    for k in range(n):
        a, b = math.tau * k / n, math.tau * (k + 1) / n; far = 400
        part = g if n == 1 else g.intersection(Polygon([(c.x, c.y), (c.x + far * math.cos(a), c.y + far * math.sin(a)), (c.x + far * math.cos(b), c.y + far * math.sin(b))]))
        for p in flat(part):
            if p.area < 4: continue
            m = p.centroid; q = shapely.get_coordinates(shapely.shortest_line(m, pitch))[1]; out.append((p, round(math.atan2(q[1] - m.y, q[0] - m.x) / math.tau * 256) % 256))
    return out

def roofs(tiles):
    """The middle of every roof over petrol pumps: what comes after boards and courts in a square."""
    from sheets import Reader
    for t in tiles.values():
        r = Reader(t.rest)
        for _ in range(r.vu()):
            r.vs(); r.vs(); r.u8(); r.u8(); r.u8()
            for _ in range(r.vu()): r.u8(); r.text()
        if r.done: continue
        for _ in range(r.vu()): r.vs(); r.vs(); r.vu(); r.u8(); r.u8(); r.u8(); r.text()
        if r.done: continue
        for _ in range(r.vu()): r.vs(); r.vs(); [r.vu() for _ in range(3)]; r.u8(); r.u8()
        if r.done: continue
        for _ in range(r.vu()): x, z = r.vs(), r.vs(); [r.vu() for _ in range(3)]; r.vs(); r.vs(); r.vu(); r.text(); yield t.x0 + x / UNIT, t.z0 + z / UNIT

if __name__ == '__main__': main()
