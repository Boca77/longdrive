"""
Numbers for the landmarks of San Francisco that are built by hand, in the files in `public/san-francisco`. What is put
there under each number is in `src/skopje/golden.ts`; the numbers have nothing to do with those of Skopje.
    CITY=san-francisco python tools/skopje/bay.py          (last of all; does nothing the second time)
"""
import math, sys
import numpy as np
from shapely import Point, Polygon
from sheets import City, Sheet, TILE, UNIT, X0, X1, Z0, Z1, save
from where import ID
if ID != 'san-francisco': sys.exit('bay.py is about San Francisco')

NAMED = 32
# The middle of each, its number, and how high it is in tenths of a metre.
MARKS = [((416.5, -799.7), 1, 2600), ((148.4, -1600.8), 2, 640), ((931.9, -200.6), 3, 3260), ((334.9, -460.5), 4, 2370), ((1238.7, -840.4), 5, 150),
         ((-1031, 966.2), 6, 250), ((-523.6, -431.2), 7, 170), ((-239, -1514.8), 8, 180), ((1585.7, 1057.7), 9, 160),
         ((1899, -317), 10, 1600), ((1918, -301), 10, 1600)]

# The Bay Bridge. The map only says that it is a bridge, so it came down to the water behind the hill it begins on. From there
# the lower deck, on which one leaves the city, climbs to some sixty metres over the sea at the first tower, and the upper
# one lies above it all the way. Between those two places the slope is even, which is a guess.
START, TOWER, LOW, HIGH, APART, FINE = (1402, 265), (1908.5, -309), 43.3, 71.0, 6.0, 32
WIDE, LANES = 164, 5

def bridge():
    city = City(); at = lambda e: np.asarray(e['line'], float) / UNIT + (X0, Z0); long = math.hypot(TOWER[0] - START[0], TOWER[1] - START[1])
    way = np.array([TOWER[0] - START[0], TOWER[1] - START[1]]) / long; up = lambda p: LOW + (HIGH - LOW) * np.clip((p - START) @ way / long, 0, 1)
    units = lambda h: [int(round(v * FINE)) + 1 for v in h]
    far = [e for e in city.edges if e['way'] == 0 and e['deck'] and at(e)[:, 0].max() > 3000]
    if len(far) != 2 or any(e['width'] == WIDE for e in far): return 0
    out = next(e for e in far if at(e)[0][0] < at(e)[-1][0]); back = next(e for e in far if e is not out)
    for e, more in ((out, 0), (back, APART)):
        # Beyond the first tower it was one piece of two kilometres, of which nothing is drawn.
        p = at(e); q = [p[0]]
        for a, b in zip(p, p[1:]):
            l = math.hypot(*(b - a)); n = math.ceil(l / 8) if l > 100 else 1; q += [a + (b - a) * k / n for k in range(1, n + 1)]
        ends = e['line'][0], e['line'][-1]; e['line'] = np.round((np.array(q) - (X0, Z0)) * UNIT).astype(int); e['line'][0], e['line'][-1] = ends
        e['deck'] = units(up(at(e)) + more); e['width'], e['lanes'] = WIDE, LANES << 4
    n = 0
    for e in city.edges:
        if e['b'] != out['a'] or e['way'] != 0: continue
        # What leads onto it no longer goes down to the ground before it.
        p = at(e); d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; h = np.array(e['deck'] or [0] * len(p), float) / FINE; i = max(np.flatnonzero((h > 0) & (p[:, 0] < 1410)), default=0)
        end = up(p[-1:])[0]; h[i:] = h[i] + (end - h[i]) * (d[i:] - d[i]) / max(1e-6, d[-1] - d[i]); e['deck'] = [0 if v <= 0 else units([v])[0] for v in h]; e['flags'] |= 4; n += 1
    for e in far: e['flags'] |= 4
    save('city.sk', city.bytes()); return 2 + n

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
    count['bridge'] = bridge(); print(count if count['marked'] or count['bridge'] else 'there already')

if __name__ == '__main__': main()
