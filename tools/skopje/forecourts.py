"""
Opens the forecourts of the petrol stations, in the finished files in `public/skopje`. The gardens were fenced before
anybody knew where the stations are, so that hedges and gates ran between the pumps and cut them off from the street.
    python tools/skopje/forecourts.py          (after known.py; does nothing the second time)
"""
import math
import numpy as np, shapely
from shapely import LineString, Point, STRtree
from known import place
from mend import metres
from sheets import City, Reader, Sheet, TILE, UNIT, X0, X1, Z0, Z1, save

# What stands round gardens; the lines of wire overhead have higher numbers. What is left of a hedge has to be this long.
WIRE, SHORT = 10, 2.5
# How far round the roof one drives, how wide the way in from the street is, and how far away that street may be.
ROUND, WAY_IN, FAR = 6, 7, 40

def stations(t):
    """The roofs over the pumps in a square, after the boards, the names on walls and the courts."""
    r = Reader(t.rest); at = lambda: (r.vs() / UNIT + t.x0, r.vs() / UNIT + t.z0)
    for _ in range(r.vu()):
        r.vs(); r.vs(); r.raw(3)
        for _ in range(r.vu()): r.u8(); r.text()
    if r.done: return []
    for _ in range(r.vu()): at(); r.vu(); r.raw(3); r.text()
    for _ in range(r.vu()): at(); r.vu(); r.vu(); r.vu(); r.raw(2)
    out = []
    for _ in range(r.vu()):
        x, z = at(); a, long, wide = r.vu() / 4096 * 2 * math.pi, r.vu() / 10, r.vu() / 10; at(); r.vu(); r.text(); out.append((x, z, a, long, wide))
    return out

def court(streets, near, x, z, a, long, wide):
    """Where one drives: round the roof, and from both its ends to the street."""
    g = place(x, z, a, long + ROUND, wide + ROUND); best = min(near.query(Point(x, z), predicate='dwithin', distance=FAR), key=lambda i: streets[i].distance(Point(x, z)), default=None)
    if best is None: return g
    line = streets[best]; ends = [Point(x + s * long * math.cos(a), z + s * long * math.sin(a)) for s in (-1, 1)]
    return shapely.union_all([g, *(LineString([p, line.interpolate(line.project(p))]).buffer(WAY_IN / 2, cap_style='flat') for p in ends)])

def main():
    streets = [LineString(metres(e['line'])) for e in City().edges if e['way'] < 8 and e['deck'] is None and len(e['line']) > 1]; near = STRtree(streets)
    tiles = {(x, z): Sheet(x // 2, z // 2).tile(x, z) for x in range((X1 - X0) // TILE) for z in range((Z1 - Z0) // TILE)}
    courts = [court(streets, near, *s) for t in tiles.values() for s in stations(t)]; tree = STRtree(courts); sheets = {}; opened = set(); gone = 0
    for (tx, tz), t in tiles.items():
        out = []; hit = False
        for k, l in t.fences:
            on = [] if k >= WIRE or len(l) < 2 else tree.query(g := LineString(np.asarray(l, float) / UNIT + (t.x0, t.z0)), predicate='intersects')
            cut = g.difference(shapely.union_all([courts[i] for i in on])) if len(on) else None
            # What a cut leaves touches the forecourt still, by a sixteenth of a metre at most.
            if cut is None or g.length - cut.length < 0.2: out.append((k, l)); continue
            hit = True; opened.update(int(i) for i in on); gone += g.length - cut.length
            out += [(k, np.round((shapely.get_coordinates(p) - (t.x0, t.z0)) * UNIT).astype(int)) for p in shapely.get_parts(cut) if p.length > SHORT]
        if hit: t.fences = out; sheets.setdefault((tx // 2, tz // 2), Sheet(tx // 2, tz // 2)).put(tx, tz, t)
    if not sheets: return print('there already')
    for s in sheets.values(): save(s.name, s.bytes())
    print('forecourts', len(opened), 'of', len(courts), 'fence gone', round(gone), 'm')

if __name__ == '__main__': main()
