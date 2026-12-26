"""
What stands in the middle of the boulevards and along their kerbs, in the finished files in `public/skopje`, as photographs
show it: lamps with two arms, hedges behind low walls, rows of firs, and posts against parking. Along the ring road these are
lamps all the way, and walls against its noise.
    python tools/skopje/boulevards.py     (after avenues.py; does nothing the second time)
Where a photograph shows a wall, some hundreds of metres to both sides of it have one: where it ends nobody has seen.
"""
import math, re
from collections import Counter, defaultdict
import numpy as np, shapely
from shapely import LineString, Point, Polygon, STRtree
from avenues import LOT, ROAD, VERGE, Way, lines, solid, whole
from sheets import City, Sheet, TILE, UNIT, X0, X1, Z0, Z1, save

MAST, ARM, TWIN, SIGN = 1, 4, 5, 6
GREEN, SCREEN, BOLLARD = 7, 12, 7
BUSH, COLUMN, FIR = 12, 14, 15
EVERY = 32
# What a street is called, between which x and which z, its lamps in the middle, what grows there, and where posts keep cars
# off the pavement: on the right as one drives.
ALL = (-1e5, -1e5, 1e5, 1e5)
BOULEVARDS = [
    ('Мајка Тереза', ALL, TWIN, '', False),
    ('Партизански', (-1000, -1000, 0, 500), SIGN, 'hedge firs', True),
    ('Партизански', (-1720, -1000, -1000, 500), 0, 'hedge firs', True),
    ('Крсте Мисирков', (-1e5, -480, 1e5, -300), 0, 'hedge columns', True),
    ('Крсте Мисирков', ALL, 0, 'hedge', True),
    ('Булевар Никола Карев', (480, -1100, 1300, 0), TWIN, 'bushes', False),
    ('Кочо Рацин', (30, 0, 1000, 1000), SIGN, 'hedge', False),
    ('Кочо Рацин', ALL, TWIN, '', True),
    ('Кузман Јосифовски', ALL, SIGN, 'hedge', False),
    ('8-ми Септември', (-1e5, -1500, 1e5, 1e5), SIGN, '', False),
    ('Климент Охридски', ALL, 0, '', True),
    ('Србија', ALL, TWIN, 'hedge', False),
    ('Трета македонска', ALL, TWIN, '', False),
    ('Тодоровски Карпош', (-1e5, -1e5, 1e5, -2300), TWIN, '', False),
    ('Јане Сандански', ALL, TWIN, '', False),
    ('Водњанска', ALL, MAST, 'hedge', False),
]
# Nobody parks along these either, though they have only two lanes on each side.
EMPTY = ('Трета македонска', 'Словенија')
# A place on the ring road beside which there is a wall, how far it goes on, on which sides, and of what: 0 is blue, 1
# frosted glass, 2 green and grey, 3 white.
SCREENS = [((-8391, -3941), 350, 'both', 0), ((-7896, -5722), 250, 'out', 1), ((-5980, -6330), 380, 'both', 1), ((740, -5340), 760, 'both', 2), ((4581, -3927), 300, 'out', 2), ((7988, -3450), 300, 'in', 3)]
MIDDLE = (0, 150)

def main():
    city = City(); ways = [Way(e) if len(e['line']) > 1 else None for e in city.edges]; name = [city.names[e['name'] - 1] if e['name'] else '' for e in city.edges]; count = Counter()
    tiles = {(x, z): Sheet(x // 2, z // 2).tile(x, z) for x in range((X1 - X0) // TILE) for z in range((Z1 - Z0) // TILE)}
    if any(q[3] == TWIN for t in tiles.values() for q in t.lamps): return print('there already')
    for i, w in enumerate(ways):
        if w: w.index = i
    arms = Counter(n for w in ways if w and w.number < 8 for n in (w.a, w.b))
    big = defaultdict(float)
    for w in ways:
        if w and w.number < 8:
            for n in (w.a, w.b): big[n] = max(big[n], w.half)
    joint = {n: big[n] * 1.15 + 1.6 for n, k in arms.items() if k >= 3}
    drive = [w for w in ways if w and w.number < 9]; drive_tree = STRtree([w.line for w in drive]); main_ = [i for i, w in enumerate(ways) if w and w.oneway and w.number < 5 and not w.link]; tree = STRtree([ways[i].line for i in main_])
    on_road = lambda p, more=0.0: any(drive[k].line.distance(Point(p)) < drive[k].half + more for k in drive_tree.query(Point(p), predicate='dwithin', distance=9))
    new = defaultdict(lambda: dict(trees=[], lamps=[], things=[], fences=[])); key = lambda p: (int((p[0] - X0) // TILE), int((p[1] - Z0) // TILE)); taken = defaultdict(list); bare = []; strip = []; cell = lambda p: (int(p[0] // EVERY), int(p[1] // EVERY)); about = lambda p: [(cell(p)[0] + a, cell(p)[1] + b) for a in (-1, 0, 1) for b in (-1, 0, 1)]
    def free(w, s): return all(n not in joint or d > joint[n] + 2.5 for n, d in ((w.a, s), (w.b, w.s[-1] - s))) and np.interp(s, w.s, w.deck.astype(float)) == 0
    def rule(i):
        w = ways[i]; x, z = w.at(np.array([w.s[-1] / 2]))[0]
        return next((r for r in BOULEVARDS if r[0] in name[i] and r[1][0] <= x <= r[1][2] and r[1][1] <= z <= r[1][3]), None)
    def middle(i, s):
        """The middle of what lies between a place and the other side of the boulevard, and how wide that is."""
        w = ways[i]; p, n = w.at(np.array([s]))[0], w.across(np.array([s]))[0]; best = None
        for k in tree.query(Point(p), predicate='dwithin', distance=34):
            f = ways[main_[k]]; u = f.line.project(Point(p)); q = f.at(np.array([u]))[0]; m = f.across(np.array([u]))[0]; d = -(q - p) @ n
            if f is w or m @ n > -0.85 or not 0.2 < u < f.s[-1] - 0.2 or d < 1: continue
            gap = d - w.half - f.half
            if best is None or gap < best[1]: best = p - n * (w.half + gap / 2), gap, n, f, u
        return best
    for i in main_:
        r = rule(i); w = ways[i]
        if not r: continue
        _, _, lamp, grows, posts = r; along = np.arange(3, w.s[-1] - 2, 1.0); mids = {}
        for s in along: mids[s] = middle(i, s) if free(w, s) else None
        # Both sides find the same middle: the one that comes first sees to it.
        first = lambda m: w.index < m[3].index
        if lamp:
            for s in along:
                m = mids[s]
                # Counted along the street as a whole, so that they go on evenly from piece to piece.
                if m: strip.append(Point(m[0]).buffer(m[1] / 2 + 0.1))
                if not m or m[1] < 0.7 or not first(m) or not free(m[3], m[4]) or any(math.dist(m[0], q) < EVERY for c in about(m[0]) for q in taken[c]): continue
                if on_road(m[0], 0.15): continue
                taken[cell(m[0])].append(tuple(m[0])); kind = lamp if lamp != SIGN or count['lamps'] % 2 else TWIN; new[key(m[0])]['lamps'].append((*m[0], round(math.atan2(m[2][1], m[2][0]) / (2 * math.pi) * 256) % 256, kind)); count['lamps'] += 1
        if lamp: bare.append(w.line.buffer(w.half + 3.2, cap_style='flat'))
        if grows:
            run = []
            def close():
                if len(run) > 5: q = shapely.simplify(LineString(run), 0.1); new[None]['fences'].append((GREEN, shapely.get_coordinates(q))); count['hedges m'] += round(q.length)
                run.clear()
            for s in along:
                m = mids[s]; p, n = w.at(np.array([s]))[0], w.across(np.array([s]))[0]
                if m and m[1] > 1.5 and 'hedge' in grows and not on_road(q := p - n * (w.half + (0.62 if m[1] > 2.6 else m[1] / 2)), 0.3) and (m[1] > 2.6 or first(m)): run.append(tuple(q))
                else: close()
                if not m or m[1] < 2.4 or not first(m) or on_road(m[0], 0.9): continue
                step, kind, size = (4, COLUMN, 34) if 'columns' in grows else (17, FIR, 44) if 'firs' in grows else (7, BUSH, 17) if 'bushes' in grows else (0, 0, 0)
                if step and int(s) % step == 0: new[key(m[0])]['trees'].append((*m[0], kind, size + int(s * 7) % 9)); count['planted'] += 1
            close()
        if posts:
            for s in np.arange(4, w.s[-1] - 4, 1.9):
                p = w.at(np.array([s]))[0] + w.across(np.array([s]))[0] * (w.half + 0.42)
                if free(w, s) and not on_road(p, 0.2): new[key(p)]['things'].append((*p, 0, BOLLARD, 0)); count['posts'] += 1
    # The walls along the ring road.
    ring = [i for i in main_ if ways[i].number == 0]
    for at, far, sides, look in SCREENS:
        for i in ring:
            w = ways[i]; run = []
            def close():
                if len(run) > 3: new[None]['fences'].append((SCREEN + look, np.array(run))); count['walls m'] += round(LineString(run).length)
                run.clear()
            for s in np.arange(1, w.s[-1], 4.0):
                p, n = w.at(np.array([s]))[0], w.across(np.array([s]))[0]; q = p + n * (w.half + 1.7); outward = n @ (q - np.array(MIDDLE)) > 0
                if math.dist(p, at) < far and (sides == 'both' or (sides == 'out') == outward) and np.interp(s, w.s, w.deck.astype(float)) == 0 and not on_road(q, 0.6): run.append(tuple(q))
                else: close()
            close()
    # What was there before gives way: lamps at the side of what has them in the middle, and cars where nobody can park.
    bare = whole(bare); shapely.prepare(bare); strip = whole(strip); shapely.prepare(strip); lane = whole([w.line.buffer(w.half + 1.3, cap_style='flat') for w in ways if w and w.number < 5 and not w.link and (sum(w.lanes) > (2 if w.oneway else 3) or w.oneway and any(n in name[w.index] for n in EMPTY))]); shapely.prepare(lane)
    fences = [(k, LineString(p)) for k, p in new.pop(None)['fences']]; fence_tree = STRtree([g for _, g in fences]); sheets = {}
    for (tx, tz), t in tiles.items():
        o = np.array([t.x0, t.z0]); box = shapely.box(*o, *(o + TILE)); was = t.bytes(); out = lambda q: Point(q[0] / UNIT + o[0], q[1] / UNIT + o[1]); lamps = []; poles = []
        for q in t.lamps:
            p = out(q)
            # What photographs were taken to show as poles there were these lamps.
            if q[3] in (2, 3) and strip.contains(p): poles.append(p); continue
            if q[3] != MAST: lamps.append(q); continue
            if bare.contains(p): count['lamps gone'] += 1; continue
            lamps.append(q if math.dist((p.x, p.y), MIDDLE) < 480 else (*q[:3], ARM))
        count['poles gone'] += len(poles)
        if poles: t.fences = [(k, l) for k, l in t.fences if k not in (10, 11) or not any(math.dist(v, (p.x, p.y)) < 1.2 for v in l / UNIT + o for p in poles)]
        t.lamps = lamps; k = len(t.cars); add = new.get((tx, tz)); mine = [g for g in (fences[j] for j in fence_tree.query(box))]
        lot = whole([solid(Polygon(rs[0] / UNIT + o, [r / UNIT + o for r in rs[1:] if len(r) > 2])) for s, rs in t.surfaces if s == LOT and len(rs[0]) > 2]); shapely.prepare(lot)
        t.cars = [q for q in t.cars if not lane.contains(out(q)) or lot.contains(out(q))]; count['cars gone'] += k - len(t.cars)
        back = lambda p: np.round((np.asarray(p) - o) * UNIT).astype(int)
        if add or mine:
            stops = [out(q) for q in t.things if q[3] == 2]; zebras = [LineString(q / UNIT + o) for k, q in t.stripes if k == 4 and len(q) > 1]; gaps = whole([z.buffer(2.6, cap_style='flat').buffer(2.2) for z in zebras]); houses = whole([solid(Polygon(h[-1][0] / UNIT + o)) for h in t.houses if len(h[-1][0]) > 2 and mine] or [Polygon()])
            paths = whole([solid(Polygon(rs[0] / UNIT + o)) for s, rs in t.surfaces if s == 7 and len(rs[0]) > 2]).buffer(0.8); off = whole([gaps, paths]); shapely.prepare(off)
            for name_ in ('lamps', 'trees', 'things'):
                for q in (add or {}).get(name_, ()):
                    p = Point(q[:2])
                    if off.contains(p) and name_ != 'lamps' or name_ == 'things' and any(p.distance(b) < 3.4 for b in stops): continue
                    c = np.clip(back(q[:2]), 0, TILE * UNIT - 1); getattr(t, name_).append((int(c[0]), int(c[1]), *q[2:]))
            for k, g in mine:
                for p in lines(shapely.intersection(g, box).difference(off if k == GREEN else houses.buffer(0.5))):
                    if p.length > 1.5: t.fences.append((k, back(shapely.get_coordinates(p))))
            # No tree stands in a hedge, on the kerb, or where a lamp is now.
            near = STRtree([g for _, g in mine] or [Point(0, 0)]); tall = [Point(q[:2]) for q in (add or {}).get('lamps', ())]
            t.trees = [q for q in t.trees if not (len(near.query(out(q), predicate='dwithin', distance=0.4)) and mine) and not any(out(q).distance(l) < 1.6 for l in tall)]
        if t.bytes() != was: sheets.setdefault((tx // 2, tz // 2), Sheet(tx // 2, tz // 2)).put(tx, tz, t)
    for s in sheets.values(): save(s.name, s.bytes())
    print(dict(count), 'files', len(sheets))

if __name__ == '__main__': main()
