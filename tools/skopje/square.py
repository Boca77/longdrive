"""
Lays out Macedonia Square as it is, in the finished files in `public/skopje`. The two fountains were ponds that lay deep
in the ground: the square is level there now, and what stands on it is built in `src/skopje/square.ts`. The paving is cut
out where the stairs go down to the river, and its white stones are a piece of their own. The trees in their four rows are
those that blossom, and the pavilions that had been taken for houses are gone.
    python tools/skopje/square.py         (after station.py; does nothing the second time)
"""
import math
import numpy as np, shapely
from shapely import Point, Polygon
from level import Land, PLAZA, WATER, shape
from mend import flat
from pack import Writer
from sheets import City, NX, NZ, Reader, Sheet, TILE, UNIT, X0, Z0, save

# The middle of the field with the jets of water, the way from the bridge to the warrior, and the way to the right of it.
O = np.array([-110.5, 95.8]); TURN = 2.3993
U, V = np.array([math.cos(TURN), math.sin(TURN)]), np.array([-math.sin(TURN), math.cos(TURN)])
at = lambda a, v: O + a * U + v * V
def seen(p): d = np.asarray(p, float).reshape(-1, 2) - O; return d @ U, d @ V
area = lambda *q: Polygon([at(*p) for p in q])
# As in square.ts: where the stairs begin, and how far they have moved apart where they reach the quay.
STAIRS = area((-45, 33), (-60, 48.6), (-95, 48.6), (-95, -47.3), (-60, -47.3), (-45, -37.5)).difference(area((-96, 1.9), (-44, 1.9), (-44, -4.3), (-96, -4.3)))
WHITE = area((-45, 47), (30, 47), (62, 52), (80, 40), (80, -46), (62, -62), (-45, -47))
ROWS = (-33.9, -26.8, 25.3, 32.4)
BLOSSOM = 13
# Pavilions and ways down to garages, drawn as houses of three storeys.
GONE = [(-132, 47), (50, -24), (109, -68), (-1.8, -62)]
# The officers' house in its three parts, and the bank beside the gallery.
MARKS = {(-143, 6): 90, (-172, 65): 91, (-199, 32): 92}

def main():
    city = City(); land = Land(city); r = Reader(city.tail)
    for _ in range(r.vu()):
        for _ in range(r.vu()): r.vs(); r.vs(); r.u8(); r.u8()
        for _ in range(r.vu()): r.vu(); r.vu()
        for _ in range(r.vu()): r.vu()
    for _ in range(r.vu()):
        r.vu()
        for _ in range(r.u8()): r.raw(4)
    before = r.at; ponds = [(r.vs(), r.line()) for _ in range(r.vu())]; after = r.at
    mine = [math.hypot(*(np.asarray(q, float).mean(0) + (X0, Z0) - O)) < 60 for _, q in ponds]
    if not any(mine): return print('there already')
    # One gentle slope from the head of the stairs to the warrior, that runs out between the trees; level along the river.
    a, v = seen(land.nodes); h = land.h.ravel().copy(); ease = lambda q: (q := np.clip(q, 0, 1)) * q * (3 - 2 * q)
    i = np.flatnonzero((a > -48) & (a < 74) & (np.abs(v + 1) < 44)); b, e = a[i], np.abs(v[i] + 1); plan = 45.65 + np.clip(b + 38, 0, 84) * 0.0174
    w = ease((b + 48) / 10) * ease((74 - b) / 14) * ease((44 - e) / 20); h[i] = h[i] * (1 - w) + plan * w
    i = np.flatnonzero((a > -100) & (a < -34) & (np.abs(v + 1) < 76)); w = ease((76 - np.abs(v[i] + 1)) / 26); h[i] = h[i] * (1 - w) + 45.65 * w; land.h = h.reshape(NZ, NX)
    w = Writer(); keep = [p for p, m in zip(ponds, mine) if not m]; w.vu(len(keep))
    for lv, q in keep: w.vs(lv); w.line(q)
    city.tail = city.tail[:before] + bytes(w.b) + city.tail[after:]; city.head = land.head(); save('city.sk', city.bytes())
    for x, z in {(p // 2, q // 2) for p in (16, 17, 18) for q in (12, 13)}:
        s = Sheet(x, z)
        for tx in (2 * x, 2 * x + 1):
            for tz in (2 * z, 2 * z + 1):
                t = s.tile(tx, tz); o = (t.x0, t.z0); out = []; count = dict(gone=0, marks=0, blossom=0, trees=0)
                inside = lambda q: seen(np.array(q[:2], float) / UNIT + o)
                for kind, rs in t.surfaces:
                    g = shape(rs, o); near = g.distance(Point(O)) < 130
                    if kind == WATER and g.centroid.distance(Point(O)) < 60: continue
                    if kind != PLAZA or not near: out.append((kind, rs)); continue
                    basins = shapely.union_all([Point(at(0, 0)).buffer(16), Point(at(47, -1)).buffer(18)]); g = g.union(basins).difference(STAIRS)
                    for part in (g.intersection(WHITE), g.difference(WHITE)): out += [(PLAZA, rings(p, o)) for p in flat(part) if p.area > 1]
                t.surfaces = out; houses = []
                for q in t.houses:
                    c = Polygon(np.asarray(q[-1][0], float) / UNIT + o).centroid; near = lambda l: next((k for k in l if math.hypot(c.x - k[0], c.y - k[1]) < 3), None)
                    if near(GONE): count['gone'] += 1; continue
                    if near(MARKS): q = (*q[:4], MARKS[near(MARKS)], *q[5:]); count['marks'] += 1
                    houses.append(q)
                t.houses = houses; trees = []
                for q in t.trees:
                    a, v = (float(k[0]) for k in inside(q))
                    if -92 < a < 78 and -50 < v < 50:
                        if a < -15 - 60 or min(abs(v - k) for k in ROWS) > 2 or not -32 < a < 62: count['trees'] += 1; continue
                        q = (q[0], q[1], BLOSSOM, 42); count['blossom'] += 1
                    trees.append(q)
                t.trees = trees
                def off(q): a, v = (float(k[0]) for k in inside(q)); return -92 < a < 78 and -48 < v < 48
                t.lamps = [q for q in t.lamps if not off(q)]; t.cars = [q for q in t.cars if not off(q)]; s.put(tx, tz, t)
                if any(count.values()): print(tx, tz, count)
        save(s.name, s.bytes())

def rings(g, o):
    return [np.round((shapely.get_coordinates(r)[:-1] - o) * UNIT).astype(int) for r in (g.exterior, *g.interiors)]

if __name__ == '__main__': main()
