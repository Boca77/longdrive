"""
Numbers for landmarks that came to be built by hand after the city was finished, in the files in `public/skopje`. What
is put there under each number is in `src/skopje/afar.ts`, `campus.ts` and `outings.ts`. What was taken for houses there
and is none (pools, slides, cages, the market of Shuto Orizari) goes, and the houses in the zoo are as low as they are.
    python tools/skopje/marks.py          (after homes.py; does nothing the second time)
"""
import math
import numpy as np
from shapely import Point, Polygon
from shapely.ops import unary_union
from sheets import Sheet, TILE, UNIT, X0, Z0, save

NAMED = 32
# The middle of each, its number, how high it is in tenths of a metre, and how much room it needs around it.
MARKS = [
    ((-1272.2, 232.9), 98, 200, 4), ((3296.2, 739.6), 99, 240, 6), ((427.9, 1297.2), 100, 560, 2.5),
    ((-3585.2, -264.7), 101, 440, 4), ((-3594, -219.1), 101, 440, 4), ((-3537.4, -257.2), 101, 440, 4), ((-3544.1, -210.9), 101, 440, 4),
    ((-3501.8, -209.8), 103, 60, 2), ((-1346, -988.6), 104, 76, 3), ((-1307, -975), 105, 160, 3), ((-1279, -951), 105, 72, 3),
]
# The tower of the cathedral stands by itself.
ALONE = [((-1280.8, 254.5), 3.5)]
# A block the map has twice, one on the other: once with its yard, and once without. The one with the yard stays.
TWICE = (-1159, -83)
# The low houses between the four towers of the halls of residence, which the map does not have: middle, half length and width, way.
LINKS = [((-3566, -231.5), 18, 4.5, 9.3), ((-3571.5, -262), 6.2, 4.5, 9.3)]
# Pools, slides and cages that were taken for houses.
# The last is the whole market of Shuto Orizari in one outline. Its halls are in `outskirts.ts`.
NONE = [(-2354, -1571), (-2434, -1565), (-2426, -1574), (-2445, -1528), (-1262, -990), (-1243, -1092), (-764.6, -4777.8)]
# What `monuments.ts` builds, and the map has as houses as well: Porta Macedonia, the rotunda and two pavilions on the
# square, a painted corner on Partizanska, the shell for music and the gazebo in the park. The shell is there as a roof.
SHELL = (-898, -914); NONE += [(-65, 291), (-132, 47), (50, -24), (109, -68), (-1283, -325), (-1124, -1338), SHELL]
# What is paved there, from the street to where the cars stand.
PAVED, PLAZA = Polygon([(-796.9, -4814.4), (-762.0, -4829.9), (-757.1, -4825.4), (-729.1, -4736.6), (-766.4, -4722.2), (-775.3, -4720.0), (-792.0, -4748.4), (-796.4, -4755.1), (-797.5, -4765.7), (-773.5, -4779.5), (-778.6, -4800.6), (-796.0, -4802.6)]), 3
# A block of nine storeys that is newer than the map: middle, half length and width, way. Where it stands is a guess.
TOWER = (-714.3, -4642.3), 9, 8, -27
# The zoo: nothing in it is higher than one storey, but for the elephants' house.
ZOO = Polygon([(-1365, -1000), (-1508, -1099), (-1549, -1128), (-1486, -1296), (-1093, -1138), (-1057, -1121), (-1076, -1088), (-1230, -960), (-1290, -985)])
LOW, ELEPHANTS = 36, ((-1320, -1176), 55)

def box(a, b, way):
    c, d = math.cos(math.radians(way)), math.sin(math.radians(way)); return np.array([(u * c - v * d, u * d + v * c) for u, v in ((-a, -b), (a, -b), (a, b), (-a, b))])

def main():
    count = dict(marked=0, gone=0, twice=0, links=0, none=0, low=0, new=0, paved=0); sheets = {}
    def tile(x, z):
        tx, tz = int((x - X0) // TILE), int((z - Z0) // TILE); s = sheets.setdefault((tx // 2, tz // 2), Sheet(tx // 2, tz // 2)); return s, tx, tz, s.tile(tx, tz)
    ring = lambda t, h: Polygon(np.asarray(h[-1][0], float) / UNIT + (t.x0, t.z0))
    near = lambda p, x, z, d=3: math.hypot(p.centroid.x - x, p.centroid.y - z) < d
    def clear(t, free):
        for name in t.LISTS:
            was = getattr(t, name); kept = [q for q in was if not any(f.contains(Point(q[0] / UNIT + t.x0, q[1] / UNIT + t.z0)) for f in free)]
            count['gone'] += len(was) - len(kept); setattr(t, name, kept)
    for (x, z), mark, top, room in MARKS:
        s, tx, tz, t = tile(x, z)
        for i, h in enumerate(t.houses):
            p = ring(t, h)
            if not near(p, x, z) or h[4] == mark: continue
            t.houses[i] = (h[0], h[1] & ~NAMED, top, h[3], mark, '', h[6]); count['marked'] += 1
            clear(t, [p.buffer(room), *(Point(a).buffer(r) for a, r in ALONE)]); s.put(tx, tz, t); break
    for (x, z), a, b, way in LINKS:
        s, tx, tz, t = tile(x, z)
        if any(h[4] == 102 and near(ring(t, h), x, z) for h in t.houses): continue
        q = box(a, b, way) + (x, z)
        t.houses.append((1, 0, 180, 7, 102, '', [np.round((q - (t.x0, t.z0)) * UNIT).astype(int)])); clear(t, [Polygon(q).buffer(2)]); s.put(tx, tz, t); count['links'] += 1
    (x, z), a, b, way = TOWER; s, tx, tz, t = tile(x, z)
    if not any(near(ring(t, h), x, z) for h in t.houses): t.houses.append((2, 0, 275, 7, 0, '', [np.round((box(a, b, way) + (x - t.x0, z - t.z0)) * UNIT).astype(int)])); s.put(tx, tz, t); count['new'] += 1
    def solid(t, h): return len(h[-1]) == 1 and near(ring(t, h), *TWICE)
    for (x, z), what, wrong in [(TWICE, 'twice', solid), *((q, 'none', lambda t, h, q=q: (h[0] != 13 or q == SHELL) and near(ring(t, h), *q, 5)) for q in NONE)]:
        s, tx, tz, t = tile(x, z); kept = [h for h in t.houses if not wrong(t, h)]
        if len(kept) < len(t.houses): count[what] += len(t.houses) - len(kept); t.houses = kept; s.put(tx, tz, t)
    s, tx, tz, t = tile(-764, -4770); place = lambda q: Polygon(np.asarray(q, float) / UNIT + (t.x0, t.z0)).buffer(0)
    if not any(k == PLAZA and place(rs[0]).intersects(PAVED.buffer(-5)) for k, rs in t.surfaces):
        rest = PAVED - unary_union([place(rs[0]) for _, rs in t.surfaces] + [ring(t, h).buffer(0.4) for h in t.houses])
        for g in getattr(rest, 'geoms', [rest]):
            if g.area < 8: continue
            q = np.asarray(g.simplify(0.1).exterior.coords)[:-1]; t.surfaces.append((PLAZA, [np.round((q - (t.x0, t.z0)) * UNIT).astype(int)])); count['paved'] += 1
        s.put(tx, tz, t)
    for x, z in [(-1300, -1100), (-1300, -1000), (-1100, -1100), (-1100, -1000), (-1540, -1100)]:
        s, tx, tz, t = tile(x, z); n = 0
        for i, h in enumerate(t.houses):
            if h[4] or not ZOO.contains(ring(t, h).centroid): continue
            top = ELEPHANTS[1] if near(ring(t, h), *ELEPHANTS[0]) else min(h[2], LOW)
            if top != h[2]: t.houses[i] = (0 if top == LOW else 4, h[1], top, *h[3:]); n += 1
        if n: count['low'] += n; s.put(tx, tz, t)
    if not any(count.values()): return print('there already')
    for s in sheets.values(): save(s.name, s.bytes())
    print(count)

if __name__ == '__main__': main()
