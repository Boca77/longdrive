"""
Lays out Skopje's airport in the finished files in `public/skopje`: runway 16/34, its taxiways and aprons, and all that is
painted on them. Where they lie is out of OpenStreetMap; how wide a taxiway is and what is painted on a runway is as such
things usually are. The terminal and the tower get their numbers here, and are built in `src/skopje/airport.ts`.
    python tools/skopje/airport.py aeroway.json     (after east.py; does nothing the second time)
The file is what Overpass answers when asked for every `aeroway` with `out tags geom`. What is needed of it is kept in
`airport.json`, so that it can be left out from then on.
"""
import json, math, os, sys
import numpy as np, shapely
from shapely import LineString, Point, Polygon
from mend import flat, solid
from level import shape
from sheets import Sheet, TILE, UNIT, X0, Z0, save
from where import KX, KY, LAT0, LON0, kept

ROAD, PLAZA, LOT, MEADOW, CONCRETE = 1, 3, 4, 5, 7
SOLID, YELLOW, RUNWAY = 2, 7, 14
# Metres: the runway, the hard edge beside it, taxiways, and lanes to a stand.
WIDE, SHOULDER, TAXI, LANE = 45, 3, 11.5, 7
# One stroke of the runway's paint, see `Stripe.Runway`: broader marks are made of several.
STROKE = 0.9
TERMINAL, TOWER = 141, 142
MARKS = {(16036, 4022): (TERMINAL, 170), (15994, 4298): (TOWER, 380)}
# In front of the terminal, up to the cars, and behind it up to the aircraft, all is paved.
COURT = [(16058, 3878), (16100, 3868), (16160, 4122), (16118, 4133), (16010, 4160), (15996, 4139), (15930, 3936), (15955, 3903)]
WORKS, SHOP, OFFICE = 5, 6, 3
# Strokes of the figures a runway is numbered with, in a box of one by one with the foot at nought.
FIGURES = {'1': [[(.5, 0), (.5, 1), (.2, .8)]], '6': [[(.95, .85), (.7, 1), (.3, 1), (.05, .75), (.05, .2), (.3, 0), (.7, 0), (.95, .2), (.95, .4), (.7, .58), (.05, .5)]],
           '3': [[(.05, .85), (.3, 1), (.7, 1), (.95, .8), (.7, .54), (.35, .54)], [(.7, .54), (.95, .28), (.7, 0), (.3, 0), (.05, .15)]], '4': [[(.75, 0), (.75, 1), (.05, .32), (1, .32)]]}

def keep(path):
    """Everything in metres from the middle of the city."""
    out = []
    for e in json.load(open(path, encoding='utf8'))['elements']:
        t = e.get('tags', {}); k = t.get('aeroway')
        if k not in ('runway', 'taxiway', 'apron') and t.get('ref') != 'SKP': continue
        out.append(dict(kind=k, ref=t.get('ref', ''), line=[[round((p['lon'] - LON0) * KX, 1), round((LAT0 - p['lat']) * KY, 1)] for p in e['geometry']]))
    with open(kept('airport.json'), 'w', encoding='utf8', newline='\n') as f: f.write('[\n' + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in out) + '\n]\n')

def paint(a, b):
    """What is on the runway, as strokes in metres: (points of a line)."""
    a, b = np.array(a), np.array(b); long = np.hypot(*(b - a)); u = (b - a) / long; v = np.array([-u[1], u[0]]); out = []
    at = lambda s, w: a + u * s + v * w
    line = lambda s0, s1, w: out.append([at(s0, w), at(s1, w)])
    def block(s0, s1, w, wide): n = round(wide / STROKE); [line(s0, s1, w + (k - (n - 1) / 2) * STROKE * .98) for k in range(n)]
    for w in (-1, 1): line(0, long, w * (WIDE / 2 - .8))
    for s in np.arange(76, long - 100, 50): line(s, s + 30, 0)
    for end, name in ((0, '16'), (1, '34')):
        # Seen by whoever lands: `s` runs on from the threshold, and `w` to the right.
        s_ = (lambda s: s) if not end else (lambda s: long - s); side = 1 if not end else -1
        both = lambda s0, s1, w, wide: [block(*sorted((s_(s0), s_(s1))), k * w, wide) for k in (-1, 1)]
        for k in range(6): both(6, 36, 3.2 + k * 3.55, 1.8)
        for k, figure in enumerate(name):
            for q in FIGURES[figure]: out.append([at(s_(46 + y * 9), side * (-4 + k * 5 + x * 3)) for x, y in q]); out.append([at(s_(46 + y * 9), side * (-4 + k * 5 + x * 3 + .7)) for x, y in q])
        both(300, 345, 9 + 3, 6)
        for s in (150, 450, 600): both(s, s + 22.5, 9 + 1.5, 2.7)
    return [LineString(q) for q in out]

def main():
    if len(sys.argv) > 1: keep(sys.argv[1])
    rows = json.load(open(kept('airport.json'), encoding='utf8')); of = lambda k: [r for r in rows if r['kind'] == k]
    way = LineString([of('runway')[0]['line'][k] for k in (0, -1)]); a, b = sorted(way.coords, key=lambda q: q[1])
    # The aprons are of concrete, and lanes on them only a line of paint.
    apron = shapely.union_all([Polygon(r['line']).buffer(0) for r in of('apron')]); lanes = [LineString(r['line']) for r in of('taxiway')]
    taxi = shapely.union_all([l.buffer(TAXI if any(r['ref'] == k for k in 'ABCDGH') or l.length > 60 else LANE, cap_style='flat') for r, l in zip(of('taxiway'), lanes)]).buffer(9).buffer(-9)
    run = LineString([a, b]).buffer(WIDE / 2 + SHOULDER, cap_style='square'); hard = shapely.union_all([run, taxi.difference(apron)]).buffer(0); apron = apron.difference(hard).buffer(0); paved = shapely.union(hard, apron); shapely.prepare(paved)
    field = next(Polygon(r['line']).buffer(0) for r in rows if r['ref'] == 'SKP'); strip = LineString([a, b]).buffer(110, cap_style='square').union(paved.buffer(24)); shapely.prepare(strip)
    court = Polygon(COURT); white = paint(a, b); near = paved.buffer(3); shapely.prepare(near); inner = shapely.union_all([run, taxi, apron]).buffer(.2); count = dict(tiles=0, marks=0, houses=0, trees=0)
    x0, z0, x1, z1 = field.union(paved).bounds
    for sx in range(int((x0 - X0) // 1024), int((x1 - X0) // 1024) + 1):
        for sz in range(int((z0 - Z0) // 1024), int((z1 - Z0) // 1024) + 1):
            s = Sheet(sx, sz); changed = False
            for tx in (2 * sx, 2 * sx + 1):
                for tz in (2 * sz, 2 * sz + 1):
                    o = np.array([X0 + tx * TILE, Z0 + tz * TILE], float); box = shapely.box(*o, *(o + TILE))
                    if not box.intersects(field) and not box.intersects(paved): continue
                    t = s.tile(tx, tz)
                    if any(k == RUNWAY for k, _ in t.stripes) or any(h[4] in (TERMINAL, TOWER) for h in t.houses): return print('there already')
                    units = lambda g: np.round((shapely.get_coordinates(g) - o) * UNIT).astype(int); place = lambda q: Point(np.asarray(q[:2], float) / UNIT + o)
                    rings = lambda p: [units(r)[:-1] for r in (p.exterior, *p.interiors)]; mine = paved.intersection(box); out = []
                    for k, rs in t.surfaces:
                        if not len(rs) or len(rs[0]) < 3: continue
                        g = shape(rs, o)
                        out += [(k, rs)] if not g.intersects(mine) else [(k, rings(p)) for p in flat(solid(shapely.difference(g, mine, grid_size=1 / UNIT))) if p.area > .5]
                    for k, g in ((ROAD, hard), (LOT, apron)): out += [(k, rings(p)) for p in flat(solid(shapely.intersection(g, box, grid_size=1 / UNIT))) if p.area > .5]
                    # Slabs lie wherever nobody drives.
                    others = shapely.union_all([shape(rs, o).buffer(.02) for k, rs in out if len(rs) and len(rs[0]) > 2] or [Polygon()]); slabs = shapely.difference(court.intersection(box), others, grid_size=1 / UNIT)
                    out += [(PLAZA, rings(p)) for p in flat(solid(slabs)) if p.area > 1]; t.surfaces = out; houses = []
                    for h in t.houses:
                        c = shape(h[6], o); m = next((v for q, v in MARKS.items() if c.contains(Point(q))), None)
                        if m: h = (*h[:2], m[1], h[3], m[0], *h[5:]); count['marks'] += 1
                        elif c.intersection(paved).area > 3: count['houses'] += 1; continue
                        # Nobody keeps a shop beside the runway, whatever the size of the house.
                        if not m and field.contains(c.centroid) and h[0] != WORKS: h = (OFFICE if h[0] == SHOP else h[0], h[1] & ~128 | 64, *h[2:])
                        houses.append(h)
                    t.houses = houses; n = len(t.trees); t.trees = [q for q in t.trees if not strip.contains(place(q)) and not court.contains(place(q))]; count['trees'] += n - len(t.trees)
                    for name in ('lamps', 'cars', 'things'): setattr(t, name, [q for q in getattr(t, name) if not near.contains(place(q))])
                    t.fences = [(k, q) for k, q in t.fences if not LineString(q / UNIT + o).intersects(near)] if len(t.fences) else []
                    lines = [(k, q) for k, q in t.stripes if len(q) < 2 or not LineString(q / UNIT + o).intersects(mine)]
                    for k, ls, only in ((RUNWAY, white, box), (YELLOW, lanes, box.intersection(inner).difference(run.buffer(-8)))):
                        for l in ls:
                            if l.intersects(only): lines += [(k, units(p)) for p in shapely.get_parts(shapely.line_merge(l.intersection(only))) if p.geom_type == 'LineString' and p.length > .6]
                    t.stripes = lines; m = TILE // 4; land = np.frombuffer(t.land, np.uint8).copy(); gx, gz = np.meshgrid(o[0] + 2 + np.arange(m) * 4, o[1] + 2 + np.arange(m) * 4)
                    land[shapely.contains_xy(strip, gx.ravel(), gz.ravel())] = MEADOW; land[shapely.contains_xy(paved.union(court), gx.ravel(), gz.ravel())] = CONCRETE; t.land = land.tobytes()
                    s.put(tx, tz, t); changed = True; count['tiles'] += 1
            if changed: save(s.name, s.bytes())
    print(count)

if __name__ == '__main__': main()
