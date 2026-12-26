"""
Numbers for landmarks that came to be built by hand after the city was finished, in the files in `public/skopje`. What
is put there under each number is in `src/skopje/afar.ts`.
    python tools/skopje/marks.py          (after homes.py; does nothing the second time)
"""
import math
import numpy as np
from shapely import Point, Polygon
from sheets import Sheet, TILE, UNIT, X0, Z0, save

NAMED = 32
# The middle of each, its number, how high it is in tenths of a metre, and how much room it needs around it.
MARKS = [((-1272.2, 232.9), 98, 200, 4), ((3296.2, 739.6), 99, 240, 6), ((427.9, 1297.2), 100, 560, 2.5)]
# The tower of the cathedral stands by itself.
ALONE = [((-1280.8, 254.5), 3.5)]
# A block the map has twice, one on the other: once with its yard, and once without. The one with the yard stays.
TWICE = (-1159, -83)

def main():
    count = dict(marked=0, gone=0)
    for (x, z), mark, top, room in MARKS:
        tx, tz = int((x - X0) // TILE), int((z - Z0) // TILE); s = Sheet(tx // 2, tz // 2); t = s.tile(tx, tz)
        for i, h in enumerate(t.houses):
            p = Polygon(np.asarray(h[-1][0], float) / UNIT + (t.x0, t.z0))
            if math.hypot(p.centroid.x - x, p.centroid.y - z) > 3 or h[4] == mark: continue
            t.houses[i] = (h[0], h[1] & ~NAMED, top, h[3], mark, '', h[6]); count['marked'] += 1
            free = [p.buffer(room), *(Point(a).buffer(r) for a, r in ALONE)]
            for name in t.LISTS:
                was = getattr(t, name); kept = [q for q in was if not any(f.contains(Point(q[0] / UNIT + t.x0, q[1] / UNIT + t.z0)) for f in free)]
                count['gone'] += len(was) - len(kept); setattr(t, name, kept)
            s.put(tx, tz, t); save(s.name, s.bytes()); break
    x, z = TWICE; tx, tz = int((x - X0) // TILE), int((z - Z0) // TILE); s = Sheet(tx // 2, tz // 2); t = s.tile(tx, tz)
    def solid(h):
        p = Polygon(np.asarray(h[-1][0], float) / UNIT + (t.x0, t.z0))
        return len(h[-1]) == 1 and math.hypot(p.centroid.x - x, p.centroid.y - z) < 3
    kept = [h for h in t.houses if not solid(h)]
    if len(kept) < len(t.houses):
        count['twice'] = len(t.houses) - len(kept); t.houses = kept; s.put(tx, tz, t); save(s.name, s.bytes())
    print(count if any(count.values()) else 'there already')

if __name__ == '__main__': main()
