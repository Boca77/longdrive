"""
Porta Vlae as it is, in the finished files in `public/skopje`: its five halls were drawn as sheds of two storeys, but they
are towers on a deck, which are built in `src/skopje/porta.ts`. Nothing else stands on the deck, and the names of the shops
hang over its arches. Between it and the road are cars in a row, and planes over them.
    python tools/skopje/vlae.py           (after square.py; does nothing the second time)
"""
import math
import numpy as np
from shapely import LineString, Point, Polygon, STRtree
from pack import Writer
from sheets import City, Reader, Sheet, UNIT, X0, Z0, save

# The middle of each, its number in porta.ts, its height in tenths of a metre, and how high the arches end over the ground.
HOUSES = [((-5372, -1128), 93, 330, 6.1), ((-5329, -1210), 94, 480, 6.7), ((-5240, -1193), 95, 338, 6.9), ((-5157, -1162), 96, 338, 6.9), ((-5072, -1131), 97, 338, 6.9)]
FLATS, NAMED = 1, 32
DECK = 6.6
PLANE, BOLLARD = 10, 7

def boards(rest):
    """What is written on walls, and the bytes before and after that."""
    r = Reader(rest)
    for _ in range(r.vu()):
        r.vs(); r.vs(); r.raw(3)
        for _ in range(r.vu()): r.u8(); r.text()
    a = r.at; out = [(r.vs(), r.vs(), r.vu(), r.u8(), r.u8(), r.u8(), r.text()) for _ in range(r.vu())]
    return rest[:a], out, rest[r.at:]

def main():
    found = []; sheets = {}
    for tx in (7, 8):
        for tz in (10,):
            s = sheets.setdefault((tx // 2, tz // 2), Sheet(tx // 2, tz // 2)); t = s.tile(tx, tz); o = (t.x0, t.z0)
            for i, h in enumerate(t.houses):
                p = Polygon(np.asarray(h[-1][0], float) / UNIT + o); c = p.centroid
                for (x, z), mark, top, arch in HOUSES:
                    if math.hypot(c.x - x, c.y - z) > 3: continue
                    if h[4] == mark: return print('there already')
                    t.houses[i] = (FLATS, h[1] & ~NAMED, top, h[3], mark, '', h[6]); found.append((p, arch))
            s.put(tx, tz, t)
    decks = [(p, p.buffer(DECK, join_style='mitre'), arch) for p, arch in found]; count = dict(houses=len(found), gone=0, boards=0)
    streets = [(LineString(np.asarray(e['line'], float) / UNIT + (X0, Z0)), e['width'] / 20, e['way']) for e in City().edges if len(e['line']) > 1 and e['way'] < 9]
    streets = [q for q in streets if q[0].distance(Point(-5215, -1165)) < 300]; more = dict(cars=[], trees=[], things=[]); rng = np.random.default_rng(7)
    for p, d, _ in decks:
        q = np.asarray(p.exterior.coords)[::1 if p.exterior.is_ccw else -1]
        for a, b in zip(q, q[1:]):
            l = math.hypot(*(b - a))
            if l < 40: continue
            u = (b - a) / l; n = np.array([u[1], -u[0]]); taken = 0
            for s in np.arange(0, l, 2.75):
                # Out from the wall to where a wide street begins.
                far = next((k for k in np.arange(DECK, 34, 0.25) if any(g.distance(Point(a + u * s + n * k)) < w for g, w, way in streets if way < 6)), None)
                if far is None or far < DECK + 6.6: continue
                at = a + u * s + n * (far - 3.6); clear = lambda c, r: all(g.distance(Point(c)) > w + r for g, w, _ in streets) and all(o.distance(Point(c)) > r for _, o, _ in decks)
                if clear(at, 2.7) and rng.random() < 0.8: more['cars'].append((*at, int(round(math.atan2(n[1], n[0]) / (2 * math.pi) * 256 + 128 * (rng.random() < 0.7))) % 256))
                if clear(a + u * s + n * (far - 0.7), 0.4): more['things'].append((*(a + u * s + n * (far - 0.7)), BOLLARD, 0, 0))
                at = a + u * s + n * (far - 7); taken -= 1
                if taken <= 0 and clear(at, 1.2): more['trees'].append((*at, PLANE if rng.random() < 0.6 else 0, int(rng.integers(70, 96)))); taken = 5
    for tx in (7, 8):
        for tz in (10,):
            s = sheets[tx // 2, tz // 2]; t = s.tile(tx, tz); on = lambda q: any(d.contains(Point(q[0] / UNIT + t.x0, q[1] / UNIT + t.z0)) for _, d, _ in decks)
            for name in t.LISTS: was = getattr(t, name); kept = [q for q in was if not on(q)]; count['gone'] += len(was) - len(kept); setattr(t, name, kept)
            for name, l in more.items():
                mine = [(round((q[0] - t.x0) * UNIT), round((q[1] - t.z0) * UNIT), *q[2:]) for q in l if t.x0 <= q[0] < t.x0 + 512 and t.z0 <= q[1] < t.z0 + 512]; old = getattr(t, name); near = STRtree([Point(q[:2]) for q in mine]) if mine else None
                if mine: old = [q for q in old if not len(near.query(Point(q[:2]), predicate='dwithin', distance=2.5 * UNIT))]
                setattr(t, name, old + mine); count[name] = count.get(name, 0) + len(mine)
            t.fences = [(k, l) for k, l in t.fences if not any(LineString(np.asarray(l, float) / UNIT + (t.x0, t.z0)).intersects(d) for _, d, _ in decks if len(l) > 1)]
            before, names, after = boards(t.rest); w = Writer(); w.vu(len(names))
            for x, z, a, sort, wide, high, text in names:
                for p, d, arch in decks:
                    if d.contains(Point(x / UNIT + t.x0, z / UNIT + t.z0)):
                        # Out in front of the arches, just under the first balconies.
                        k = a / 4096 * 2 * math.pi; x, z, high = round(x - math.sin(k) * 0.12 * UNIT), round(z + math.cos(k) * 0.12 * UNIT), round((arch - 1.15) * 20); count['boards'] += 1
                w.vs(x); w.vs(z); w.vu(a); w.u8(sort); w.u8(wide); w.u8(high); w.text(text)
            t.rest = before + bytes(w.b) + after; s.put(tx, tz, t)
    for s in sheets.values(): save(s.name, s.bytes())
    print(count)

if __name__ == '__main__': main()
