"""
The main roads as wide as they are, in the finished files in `public/skopje`: as many lanes as OpenStreetMap counts, with
those that are only there before a crossing, arrows as they are painted, lanes for buses, and the line on the pavement
beside which bicycles go. The middle of the road stays
where it was, and its edges move: what is no longer road becomes pavement, or grass between the two sides of a boulevard.
    python tools/skopje/avenues.py        (after edges.py; does nothing the second time)
A lane is some 3.2 metres wide. That is not measured, but what is usual there.
"""
import json, math, os, sys
from collections import Counter, defaultdict
from multiprocessing import Pool
import numpy as np, shapely
from shapely import LineString, Point, Polygon, STRtree
from crossings import ARROW, SOLID, STOP, YIELD, ZEBRA, YELLOW, Crossings
from pack import Writer
from sheets import City, Reader, Sheet, TILE, UNIT, X0, X1, Z0, Z1, save
from where import kept

ROAD, WALK, PLAZA, LOT, DIRT, VERGE, PATH, BALLAST, WATER = range(1, 10)
CENTRE, DASH, EDGE, BUS, BUSES, TRACK = 0, 1, 6, 9, 10, 11
ONEWAY, LINK, DECK, UNPAVED = 1, 2, 4, 8
STEP = 3.2

def solid(g):
    if g.is_valid and g.geom_type in ('Polygon', 'MultiPolygon'): return g
    p = [q for q in shapely.get_parts(shapely.get_parts(shapely.make_valid(g))) if q.geom_type == 'Polygon']
    return shapely.multipolygons(p) if p else Polygon()
def flat(g, least=0.4): return [p for p in shapely.get_parts(shapely.get_parts(g)) if p.geom_type == 'Polygon' and p.area > least]
def lines(g): return [p for p in shapely.get_parts(shapely.get_parts(g)) if p.geom_type == 'LineString' and p.length > 0]
def within(g, box):
    try: return g & box
    except shapely.errors.GEOSException: return shapely.intersection(shapely.make_valid(g), box, grid_size=1 / 64)
def whole(gs): gs = [g for g in gs if not g.is_empty]; return solid(shapely.union_all(gs)) if gs else Polygon()
def less(g, *off): return solid(shapely.difference(g, whole(off))) if off else g
def opened(g, r): return g.buffer(-r, join_style='mitre').buffer(r, join_style='mitre')

class Way:
    """An edge in metres, in the form that `crossings.py` knows."""
    def __init__(self, e):
        self.number, self.a, self.b, self.name = e['way'], e['a'], e['b'], ''
        self.pts = np.asarray(e['line'], float) / UNIT + (X0, Z0); self.s = np.r_[0, np.cumsum(np.hypot(*np.diff(self.pts, axis=0).T))]; self.line = LineString(self.pts)
        self.lanes = (e['lanes'] >> 4, e['lanes'] & 15); self.width = e['width'] / 10; self.oneway, self.link = bool(e['flags'] & ONEWAY), bool(e['flags'] & LINK)
        self.surface = 'unpaved' if e['flags'] & UNPAVED else ''; self.deck = np.array(e['deck'] or [0] * len(self.pts)) > 0; self.turns = {}; self.bus = False; self.ends = [0, 0]
    @property
    def half(self): return self.width / 2
    @property
    def rim(self): return 0.45 if self.number > 1 else 0.9
    @property
    def mid(self): return 0 if self.oneway else -self.half + self.rim + (self.width - 2 * self.rim) * self.lanes[1] / max(1, sum(self.lanes))
    def halves(self, s):
        """Half of its width there: it gets wider towards a wider one that goes on from it."""
        s = np.asarray(s, float); h = np.full(s.shape, self.half); long = self.s[-1]
        for d, end in zip(self.ends, (s, long - s)):
            if d: h = np.maximum(h, self.half + d * np.clip(1 - end / min(9 * d + 4, long * 0.6), 0, 1))
        return h
    def runs(self):
        i, n = 0, len(self.deck); ok = ~self.deck
        while i < n:
            if not ok[i]: i += 1; continue
            j = i
            while j + 1 < n and ok[j + 1]: j += 1
            # The first place at each end of a deck is on the ground still.
            i, k = max(0, i - 1), min(n - 1, j + 1)
            if k > i: yield i, k
            i = j + 1
    def at(self, s): return np.c_[np.interp(s, self.s, self.pts[:, 0]), np.interp(s, self.s, self.pts[:, 1])]
    def across(self, s):
        """Which way is right of it there."""
        d = self.at(np.minimum(s + 1.5, self.s[-1])) - self.at(np.maximum(s - 1.5, 0)); d /= np.hypot(*d.T)[:, None] + 1e-9; return np.c_[-d[:, 1], d[:, 0]]
    def strip(self, more=0.0):
        out = []
        for i, j in self.runs():
            if not any(self.ends): out.append(LineString(self.pts[i:j + 1]).buffer(self.half + more, cap_style='flat', join_style='mitre', mitre_limit=2)); continue
            s = np.unique(np.r_[self.s[i:j + 1], np.arange(self.s[i], self.s[j], 3)]); p, n, h = self.at(s), self.across(s), self.halves(s)[:, None] + more; l, r = p - n * h, p + n * h
            out.append(whole([solid(q).buffer(0.01) for q in shapely.polygons(np.stack([l[:-1], l[1:], r[1:], r[:-1]], 1))]))
        return whole(out)

# --- What is known of the lanes ---
class Told:
    def __init__(self):
        self.rows = json.load(open(kept('lanes.json'), encoding='utf8')); self.lines = [LineString(np.array(r['line']).reshape(-1, 2) / 10) for r in self.rows]; self.tree = STRtree(self.lines)
    def along(self, w):
        """For places along a street, which row holds there, and whether it is drawn the same way."""
        s = np.arange(2.5, max(w.s[-1], 2.6), 5.0) if w.s[-1] > 5 else np.array([w.s[-1] / 2]); p = w.at(s); r = w.across(s); out = []
        for q, n in zip(p, r):
            best = (4.0, -1, True); t = np.array([n[1], -n[0]]); g = Point(q)
            for i in self.tree.query(g, predicate='dwithin', distance=4):
                l = self.lines[i]; u = l.project(g); a, b = (np.array(l.interpolate(v).coords[0]) for v in (max(0, u - 5), min(l.length, u + 5))); d = (b - a) / (np.hypot(*(b - a)) + 1e-9); c = d @ t; far = l.distance(g)
                if abs(c) > 0.93 and far < best[0]: best = (far, int(i), c > 0)
            out.append(best[1:])
        return s, out
    def lanes(self, w, i, same):
        """Lanes along it and against it, or nothing if that is not known."""
        if i < 0: return None
        r = self.rows[i]; n = r.get('n', 0)
        if not n or bool(r.get('one')) != w.oneway or w.oneway and not same: return None
        if w.oneway: return n, 0
        f, b = r.get('f', 0), r.get('b', 0)
        if not (f and b): f = f or (n - b if b else 0) or len(r.get('turn', ())); b = b or (n - f if f else 0) or len(r.get('back', ())); f = f or n - b
        if f < 1 or b < 1 or f + b != n: f = (n + 1) // 2; b = n - f
        if n == 1: f = b = 1
        return (f, b) if same else (b, f)

def usual(w, lanes):
    """How wide a street with so many lanes is, unless it has as many as before."""
    if lanes == w.lanes: return w.width
    n = sum(lanes)
    if w.number < 2 and not w.link: return 10.4 + 3.5 * (n - 2)
    if w.oneway: return {1: 4.8}.get(n, 0.4 + 3.2 * n)
    return {2: 7.6 if w.number > 3 else 8}.get(n, 0.6 + 3.1 * n)

def split(city, i, cuts):
    """Cuts an edge at places along it. Returns the numbers of all its parts, in order."""
    e = city.edges[i]; w = Way(e); at = w.at(np.array(cuts)); out = []; s = np.r_[0, cuts, w.s[-1]]; ends = [e['a']]; line = np.asarray(e['line'])
    for p in at: q = np.round((p - (X0, Z0)) * UNIT).astype(int); city.nodes.append((int(q[0]), int(q[1]), 0)); ends.append(len(city.nodes) - 1)
    ends.append(e['b'])
    for k in range(len(s) - 1):
        within = (w.s > s[k] + 0.3) & (w.s < s[k + 1] - 0.3); up = [0, *np.array(e['deck'])[within].tolist(), 0] if e['deck'] is not None else None
        if up: up[0], up[-1] = e['deck'][0] if k == 0 else 0, e['deck'][-1] if k == len(s) - 2 else 0
        q = np.vstack([city.nodes[ends[k]][:2], line[within], city.nodes[ends[k + 1]][:2]]).astype(int); part = {**e, 'a': ends[k], 'b': ends[k + 1], 'line': q, 'deck': up if up and any(up) else None, 'flags': e['flags'] if up and any(up) else e['flags'] & ~DECK}
        if k == 0: city.edges[i] = part; out.append(i)
        else: city.edges.append(part); out.append(len(city.edges) - 1)
    return out

def plan(city, count):
    """Gives the edges their lanes. Returns those that change with what they were, and all that is painted anew."""
    told = Told(); was = [Way(e) if len(e['line']) > 1 else None for e in city.edges]; origin = list(range(len(city.edges))); lanes = {}; turns = {}; bus = set(); bikes = {}
    for i in range(len(city.edges)):
        w = was[i]
        if w is None or w.number > 4 or w.surface: continue
        s, rows = told.along(w); here = [told.lanes(w, *r) for r in rows]; km = w.s[-1] / 1000; count['km'] += km
        if not any(here): count['km not known'] += km; continue
        # Where nothing is told, what holds next to it does.
        known = [k for k, h in enumerate(here) if h]; near = [min(known, key=lambda q: abs(q - k)) for k in range(len(here))]; here = [here[k] for k in near]; rows = [rows[k] for k in near]
        runs = []
        for k, h in enumerate(here):
            if runs and runs[-1][0] == h: runs[-1][2] = k + 1
            else: runs.append([h, k, k + 1])
        long = lambda r: (r[2] - r[1]) * 5
        # Nor is one cut in two up on a bridge.
        aloft = lambda q: q > 0 and np.interp([runs[q][1] * 5 - 6, runs[q][1] * 5, runs[q][1] * 5 + 6], w.s, w.deck.astype(float)).max() > 0
        while len(runs) > 1 and (min(map(long, runs)) < 15 or any(map(aloft, range(len(runs))))):
            k = min((q for q in range(len(runs)) if long(runs[q]) < 15 or aloft(q) or aloft(q + 1 if q + 1 < len(runs) else 0)), key=lambda q: long(runs[q])); o = max((q for q in (k - 1, k + 1) if 0 <= q < len(runs)), key=lambda q: long(runs[q])); a, b = sorted((k, o)); runs[a:b + 1] = [[runs[o][0], runs[a][1], runs[b][2]]]
        ids = split(city, i, [r[1] * 5.0 for r in runs[1:]]) if len(runs) > 1 else [i]; count['cut'] += len(ids) - 1
        for j, r in zip(ids, runs):
            if j != i: origin.append(i)
            lanes[j] = r[0]; first, last = rows[r[1]], rows[r[2] - 1]
            for on, (row, same) in ((True, last), (False, first)):
                if row >= 0 and (on or not w.oneway): t = told.rows[row].get('turn' if on == same else 'back'); turns.setdefault(j, {}).update({on: t} if t else {})
            mid = [told.rows[q[0]] for q in rows[r[1]:r[2]] if q[0] >= 0]
            if sum(bool(q.get('bus')) for q in mid) > len(mid) / 2: bus.add(j)
            tracks = Counter(tuple(q.get('bike', (0, 0)) if same else q.get('bike', (0, 0))[::-1]) for q, (_, same) in zip([told.rows[q[0]] for q in rows[r[1]:r[2]]], rows[r[1]:r[2]])); t = tracks.most_common(1)[0][0]
            if any(t): bikes[j] = t
    return was, origin, lanes, turns, bus, bikes

def fit(city, was, origin, lanes, houses, count):
    """How wide each gets: not into a house, and not into the other side of a boulevard."""
    new = [Way(e) if len(e['line']) > 1 else None for e in city.edges]; two = [i for i, w in enumerate(new) if w and w.oneway and w.number < 5 and not w.link]; tree = STRtree([new[i].line for i in two]); order = sorted(lanes, key=lambda i: sum(lanes[i]))
    for i in order:
        w = new[i]; o = was[origin[i]]; want = usual(w, lanes[i])
        if lanes[i] == w.lanes: continue
        if w.deck.any(): want = max(want, o.width)
        if want > o.width + 0.05:
            s = np.arange(1, w.s[-1], 4.0) if w.s[-1] > 6 else np.array([w.s[-1] / 2]); p = w.at(s); room = np.full(len(s), 99.0); n = w.across(s); q = shapely.points(p)
            k, h = houses[1].query(q, predicate='dwithin', distance=want / 2 + 1); np.minimum.at(room, k, shapely.distance(houses[0][h], q[k]) - 0.9)
            if w.oneway and not w.link:
                k, h = tree.query(q, predicate='dwithin', distance=want + 1)
                for a, b in zip(k, h):
                    f = new[two[b]]
                    if two[b] == i: continue
                    u = f.line.project(q[a]); m = f.across(np.array([u]))[0]
                    if m @ n[a] < -0.9 and 0.5 < u < f.s[-1] - 0.5: d = f.line.distance(q[a]); room[a] = min(room[a], max((d - 0.7) / 2, d - 0.7 - f.half))
            have = 2 * np.percentile(room, 12); least = w.rim * 2 - 0.2 + 2.6 * sum(lanes[i])
            if have < least: count['km too narrow for its lanes'] += w.s[-1] / 1000; continue
            want = min(want, max(have, o.width))
        count['km changed'] += w.s[-1] / 1000; count['wider' if want > o.width else 'narrower'] += 1
        w.lanes, w.width = lanes[i], round(want, 1); e = city.edges[i]; e['lanes'] = w.lanes[0] << 4 | w.lanes[1]; e['width'] = round(w.width * 10)
    arms = defaultdict(list)
    for i, w in enumerate(new):
        if w and w.number < 8: arms[w.a].append(i); arms[w.b].append(i)
    for n, ids in arms.items():
        if len(ids) != 2 or ids[0] == ids[1]: continue
        a, b = sorted((new[i] for i in ids), key=lambda w: w.half)
        if b.half - a.half > 0.2 and not a.deck[0 if a.a == n else -1]: a.ends[0 if a.a == n else 1] = b.half - a.half
    return new, arms

# --- Paint ---
def paint(new, arms, again, city, zebras, turns, bus, bikes):
    """All that is painted on the edges that are painted anew."""
    ways = [w for w in new]; none = Way(dict(way=15, flags=0, width=0, lanes=0, name=0, a=0, b=0, line=[(0, 0), (1, 1)], deck=None)); ways = [w or none for w in ways]
    join = {n: max(ways[i].half for i in ids if ways[i].number < 8) * 1.15 + 1.6 for n, ids in arms.items() if len(ids) >= 3}
    for i, w in enumerate(ways): w.turns = turns.get(i, {}) if again[i] else {}; w.index = i
    things = [('traffic_signals', '', Point(x / UNIT + X0, z / UNIT + Z0)) for x, z, lit in city.nodes if lit] + [('crossing', '', Point(p)) for p in zebras]
    out = defaultdict(list); keep = Crossings.approach
    def approach(self, i, e, on):
        k = len(self.paint)
        if again[i] or not hasattr(e, 'pave'): keep(self, i, e, on)
        out[i] += [q for q in self.paint[k:] if q[0] in (STOP, YIELD) or q[0] >= ARROW]
    Crossings.approach = approach
    try: Crossings(ways, join, things)
    finally: Crossings.approach = keep
    middle = {n: np.array(city.nodes[n][:2]) / UNIT + (X0, Z0) for n in join}
    for i in np.flatnonzero(again):
        w = ways[i]; cut = [Point(middle[n]).buffer(join[n]) for n in (w.a, w.b) if n in join]; n1, n2 = w.lanes; total = n1 + n2; wide = w.width - 2 * w.rim; zone = whole(w.solid)
        for a, b in w.runs():
            line = LineString(w.pts[a:b + 1])
            if line.length < 9: continue
            def add(kind, lat):
                g = line if abs(lat) < 0.01 else shapely.offset_curve(line, lat, join_style='mitre')
                for c in cut: g = g - c
                # Nobody changes lanes any more just before a crossing.
                parts = [(kind, g - zone), (SOLID, g & zone)] if kind in (DASH, CENTRE) and w.solid else [(kind, g)]
                out[i].extend((k, shapely.get_coordinates(q)) for k, g in parts for q in lines(g) if q.length > 3)
            if n2 and total > 2: add(SOLID, w.mid + 0.14); add(SOLID, w.mid - 0.14)
            elif n2: add(CENTRE, 0)
            for k in range(1, total):
                if n2 and k == n2: continue
                last = i in bus and (k == total - 1 or n2 > 1 and k == 1); add(BUS if last else DASH, -w.half + w.rim + wide * k / total)
            for side, there in zip((-1, 1), bikes.get(i, (0, 0))):
                if there: add(TRACK, side * (w.half + 1.45))
            if w.number < 4 or total > 2 and not n2: add(EDGE, w.half - w.rim * 0.6); add(EDGE, -w.half + w.rim * 0.6)
        if i in bus and n1 > 1:
            lane = wide / total
            for s in np.arange(24, w.s[-1] - 24, 95):
                if np.interp(s, w.s, w.deck.astype(float)) > 0: continue
                p, q = (w.at(np.array([v]))[0] + w.across(np.array([v]))[0] * (w.half - w.rim - lane / 2) for v in (s, s + 3)); out[i].append((BUSES, np.array([p, q])))
    return out

# --- One square ---
G = {}
def setup(state): G.update(state)

def closing(tree, ways, strips, wide):
    """Everything that is road there, with rounded corners, and with what lies between the two sides of a boulevard left out."""
    ids = tree.query(wide.buffer(20)); near = [i for i in ids if strips[i] is not None]
    road = whole([strips[i] for i in near]); big = whole([strips[i] for i in near if ways[i].number < 5 and ways[i].oneway]); between = solid(big.buffer(9.5, quad_segs=2).buffer(-9.6, quad_segs=2))
    islands = less(between, road.buffer(0.05)); islands = whole([p for p in flat(islands.buffer(-0.62).buffer(0.6)) if p.area > 26])
    return less(solid(road.buffer(3.6, quad_segs=3).buffer(-3.6, quad_segs=3)), islands), between

def square(key):
    tx, tz = key; t = Sheet(tx // 2, tz // 2).tile(tx, tz); o = np.array([t.x0, t.z0]); box = shapely.box(*o, *(o + TILE)); wide = box.buffer(24, join_style='mitre'); count = Counter()
    out = lambda q: np.asarray(q, float) / UNIT + o; back = lambda p: np.round((np.asarray(p) - o) * UNIT).astype(int)
    was, new, moved, again = G['was'], G['new'], G['moved'], G['again']
    here = [i for i in G['moved_tree'].query(box.buffer(30), predicate='intersects')]; ids = [int(G['moved_ids'][i]) for i in here]
    if ids:
        a, _ = closing(G['was_tree'], was, G['was_strips'], wide); b, between = closing(G['new_tree'], new, G['new_strips'], wide)
        gain, lose = opened(less(b, a), 0.04), opened(less(a, b), 0.02); zone = whole([gain, lose]).buffer(5); shapely.prepare(zone)
        polys = [(k, rs, solid(Polygon(out(rs[0]), [out(q) for q in rs[1:] if len(q) > 2])) if len(rs[0]) > 2 and zone.intersects(shapely.box(*out(rs[0]).min(0), *out(rs[0]).max(0))) else None) for k, rs in t.surfaces]
        polys = [(k, rs, g if g is not None and g.intersects(zone) else None) for k, rs, g in polys]; have = lambda *ks: whole([g for k, _, g in polys if g is not None and k in ks])
        built = whole([solid(Polygon(out(h[-1][0]))) for h in t.houses if len(h[-1][0]) > 2 and zone.intersects(shapely.box(*out(h[-1][0]).min(0), *out(h[-1][0]).max(0)))]); L = {k: have(k) for k in range(1, 10)}
        gain = less(solid(gain & box), built.buffer(0.35), L[WATER]); road = less(whole([L[ROAD], solid(whole([L[ROAD], gain]).buffer(0.12, join_style='mitre').buffer(-0.12, join_style='mitre') & zone)]), lose)
        part = lose.buffer(1.2); road = whole([less(road, part), solid(opened(solid(road & part.buffer(0.3)), 0.22) & part)]).buffer(0.02, join_style='mitre').buffer(-0.02, join_style='mitre'); road = solid(shapely.simplify(solid(road & box), 0.06))
        # Nothing is left lying in its lanes, not even where its corners were rounded off in another way before.
        lanes = less(solid(whole([G['new_strips'][i] for i in ids if G['new_strips'][i] is not None]) & b & box), built.buffer(0.35), L[WATER], L[PLAZA]); road = whole([road, solid(lanes & zone)])
        freed = less(L[ROAD], road); count['m2 no longer road'] += round(freed.area); count['m2 of new road'] += round(less(road, L[ROAD]).area)
        # Drives and parking bays go on to the new kerb, so does the pavement; the rest is grass.
        drives = whole([w.line.buffer(w.half) for w in (new[i] for i in G['new_tree'].query(box, predicate='intersects')) if w.number == 8 and w.line.intersects(zone)]); bays = opened(less(L[LOT], drives.buffer(0.6)), 1)
        earth = solid(freed & whole([w.line.buffer(w.half) for w in (new[i] for i in G['new_tree'].query(box, predicate='intersects')) if (w.number == 9 or w.number > 4 and w.surface) and w.number < 10 and w.line.intersects(zone)])); freed = less(freed, earth)
        lot = whole([solid(freed & drives), solid(freed & bays.buffer(3.4, join_style='mitre'))]) if not freed.is_empty else Polygon(); freed = less(freed, lot)
        middle = solid(freed & between.buffer(-0.1)); thick = opened(L[WALK], 0.55); side = less(freed, middle); walk = solid(side & thick.buffer(3.7)); grass = whole([middle, less(side, walk)])
        # Where the road gets wider, the pavement moves outwards.
        grown = whole([new[i].strip(2.6) for i in ids if G['wider'][i]]); push = solid(thick & gain.buffer(3.2)).buffer(1.8) & grown & box if not gain.is_empty else Polygon()
        verge = whole([L[VERGE], grass]); push = less(solid(push), verge, L[PLAZA], L[LOT], L[DIRT], L[WATER], L[BALLAST], built.buffer(0.05)); walk = whole([L[WALK], walk, push])
        # Too narrow for anything to grow on, what is left between the two sides is road as well.
        sliver = less(solid(verge & between & zone), opened(verge, 0.42).buffer(0.1)); sliver = whole([p for p in flat(sliver, 0.05)]).buffer(0.12) & box; road = solid(whole([road, less(solid(sliver), built, L[PLAZA])])); verge = less(verge, sliver)
        thin = [p for p in flat(less(walk, thick.buffer(0.3))) if p.distance(grass) < 0.1 and p.area < 40] if not grass.is_empty else []; walk = less(walk, whole(thin)); verge = whole([verge, *thin])
        fresh = {ROAD: road}; fresh[LOT] = less(whole([L[LOT], lot]), road); hard = whole([road, fresh[LOT]]); fresh[DIRT] = less(whole([L[DIRT], earth]), hard); fresh[BALLAST] = less(L[BALLAST], hard); fresh[PLAZA] = less(L[PLAZA], hard); fresh[VERGE] = less(opened(verge, 0.12), hard, fresh[PLAZA], fresh[DIRT])
        fresh[WALK] = opened(less(walk, hard, fresh[VERGE], fresh[PLAZA], fresh[DIRT], built), 0.07); fresh[PATH] = less(L[PATH], hard, fresh[WALK], fresh[VERGE], fresh[PLAZA]); fresh[WATER] = None
        rings = lambda p: [back(np.asarray(r.coords))[:-1] for r in (p.exterior, *p.interiors)]
        t.surfaces = [(k, rs) for k, rs, g in polys if g is None or k == WATER or k > WATER] + [(k, rs) for k, g in fresh.items() if g is not None for p in flat(shapely.set_precision(solid(within(g, box)), 1 / UNIT)) for rs in [rings(p)] if len(rs[0]) > 2]
        t.surfaces.sort(key=lambda q: q[0]); count['tiles laid'] += 1
        # What stands along the kerb goes with it.
        tree = STRtree([new[i].line for i in ids]); keep_off = whole([road, less(b, box)]).buffer(-0.15); lanes = lanes.buffer(-0.2); shapely.prepare(lanes); shapely.prepare(keep_off); new_road = whole([gain, *(new[i].line.buffer(new[i].half + 0.9, cap_style='flat') - new[i].line.buffer(G['old_half'][i], cap_style='flat') for i in ids if new[i].deck.any() and G['wider'][i]), less(less(b, a), box)]).buffer(0.2); tar = whole([road, *(w.line.buffer(w.half) for w in (new[i] for i in ids) if w.deck.any())]).buffer(-0.55); shapely.prepare(tar); ways = drives.buffer(-0.4); shapely.prepare(ways); shapely.prepare(new_road); near_house = built.buffer(0.3); shapely.prepare(near_house)
        def shift(p, low, high):
            """How far a thing at a place moves, and which way."""
            best = None
            for k in tree.query(Point(p), predicate='dwithin', distance=high + 9):
                w = new[ids[k]]; s = w.line.project(Point(p)); m = w.at(np.array([s]))[0]; n = w.across(np.array([s]))[0]; lat = (p - m) @ n; h0 = G['old_half'][ids[k]]; off = abs(lat) - h0
                if 0.01 < s < w.s[-1] - 0.01 and low < off < high and (best is None or off < best[0]): best = off, n * math.copysign(float(w.halves(s)) - h0, lat), float(w.halves(s)) - h0
            return best
        for name in t.LISTS:
            kept = []
            for q in getattr(t, name):
                p = out(q[:2]); b = shift(p, -0.6, 3) if zone.intersects(Point(p)) else None; more = q[2:]
                if b and (b[2] > 0.05 or b[2] < -0.05 and b[0] < 1.7 and (name in ('lamps', 'cars') or name == 'things')): p2 = p + b[1]
                else: p2 = p
                if new_road.contains(Point(p2)) or lanes.contains(Point(p2)) or b and p2 is not p and (keep_off.contains(Point(p2)) or name != 'things' and near_house.contains(Point(p2))): count[name + ' gone'] += 1; continue
                if name == 'cars':
                    # Nor is one left that would stand in a lane.
                    turn = more[0] / 128 * math.pi; u = np.array([math.cos(turn), math.sin(turn)]); v = np.array([-u[1], u[0]])
                    body = Polygon([p2 + u * 2 + v * 0.8, p2 + u * 2 - v * 0.8, p2 - u * 2 - v * 0.8, p2 - u * 2 + v * 0.8])
                    if tar.intersects(body) and (zone.intersects(body) or new_road.intersects(body)) or p2 is not p and ways.intersects(body): count['cars gone'] += 1; continue
                if p2 is not p and not box.contains(Point(p2)): count[name + ' gone'] += 1; continue
                count[name + ' moved'] += p2 is not p; c = np.clip(back(p2), 0, TILE * UNIT - 1); kept.append((int(c[0]), int(c[1]), *more))
            setattr(t, name, kept)
        fences = []; wall = less(gain.buffer(0.45), L[ROAD]); shapely.prepare(wall)
        for k, q in t.fences:
            g = LineString(out(q)) if len(q) > 1 else None
            if g is None or k in (10, 11) or not wall.intersects(g): fences.append((k, q)); continue
            fences += [(k, back(shapely.get_coordinates(p))) for p in lines(g - wall) if p.length > 0.6]; count['fences cut'] += 1
        t.fences = [f for f in fences if len(f[1]) > 1]
    # The paint.
    road = whole([solid(Polygon(out(rs[0]), [out(q) for q in rs[1:] if len(q) > 2])) for k, rs in t.surfaces if k == ROAD and len(rs[0]) > 2]); inner = road.buffer(-0.1); shapely.prepare(inner); stripes = []; paths = whole([solid(Polygon(out(rs[0]), [out(q) for q in rs[1:] if len(q) > 2])) for k, rs in t.surfaces if k == WALK and len(rs[0]) > 2]).buffer(-0.45); shapely.prepare(paths)
    old_tree, old_ids = G['main_tree'], G['main_ids']
    def owner(p):
        k = old_tree.query(Point(p), predicate='dwithin', distance=9); best = None
        for c in k:
            i = int(old_ids[c]); d = was[i].line.distance(Point(p)) / was[i].half
            if d < 1.12 and (best is None or d < best[0]): best = d, i
        return best and best[1]
    for k, q in t.stripes:
        if len(q) < 2 or k == 5: stripes.append((k, q)); continue
        p = out(q); m = np.array(LineString(p).interpolate(0.5, normalized=True).coords[0]); i = owner(m); parts = G['parts'].get(i, []) if i is not None else []
        if not parts: stripes.append((k, q)); continue
        j = min(parts, key=lambda j: new[j].line.distance(Point(m))); w = new[j]
        if k in (CENTRE, DASH, SOLID, EDGE, STOP, YIELD) or k >= ARROW: count['stripes gone'] += 1; continue
        s = np.array([w.line.project(Point(m))]); c, n = w.at(s)[0], w.across(s)[0]; h = float(w.halves(s)[0])
        if k == ZEBRA:
            u = p[1] - p[0]; l = np.hypot(*u); u /= l + 1e-9; h = min(h / max(0.6, abs(u @ n)), h * 1.3); p = np.array([c - u * (h - 0.25), c + u * (h - 0.25)])
        elif k == YELLOW:
            v = shapely.line_locate_point(w.line, shapely.points(p)); lat = ((p - w.at(v)) * w.across(v)).sum(1); p = p + w.across(v) * (np.sign(lat) * (w.halves(v) - was[i].half))[:, None]
        stripes.append((k, back(p)))
    paint = G['paint']
    for i in G['again_ids'][G['again_tree'].query(box, predicate='intersects')]:
        for k, p in paint.get(int(i), ()):
            if k in (STOP, YIELD, BUSES) or k >= ARROW:
                if box.contains(Point(p.mean(0))) and inner.contains(Point(p.mean(0))): stripes.append((k, back(p))); count['stripes new'] += 1
                continue
            for q in lines(shapely.simplify(LineString(p) & (paths if k == TRACK else inner) & box, 0.08)):
                if q.length > (8 if k == TRACK else 3): stripes.append((k, back(shapely.get_coordinates(q)))); count['stripes new'] += 1
    t.stripes = stripes
    # The tall signs over the road know how wide it is.
    r = Reader(t.rest); w = Writer(); w.vu(n := r.vu())
    for _ in range(n):
        x, z, yaw, kind, half = r.vs(), r.vs(), r.u8(), r.u8(), r.u8(); i = owner(out((x, z))); parts = G['parts'].get(i, []) if i is not None else []
        if parts: half = min(255, round(new[min(parts, key=lambda j: new[j].line.distance(Point(out((x, z)))))].half * 8))
        w.vs(x); w.vs(z); w.u8(yaw); w.u8(kind); w.u8(half); w.vu(m := r.vu())
        for _ in range(m): w.u8(r.u8()); w.text(r.text())
    t.rest = bytes(w.b) + t.rest[r.at:]
    return key, t.bytes(), count

def main():
    city = City(); count = Counter(); tiles = [(x, z) for x in range((X1 - X0) // TILE) for z in range((Z1 - Z0) // TILE)]; zebras, houses = [], []
    for x, z in tiles:
        t = Sheet(x // 2, z // 2).tile(x, z)
        if any(k in (BUS, BUSES) for k, _ in t.stripes): return print('there already')
        zebras += [q.mean(0) / UNIT + (t.x0, t.z0) for k, q in t.stripes if k == ZEBRA]; houses += [solid(Polygon(np.asarray(h[-1][0], float) / UNIT + (t.x0, t.z0))) for h in t.houses if len(h[-1][0]) > 2 and h[0] != 13]
    was, origin, lanes, turns, bus, bikes = plan(city, count); houses = np.array(houses, object); new, arms = fit(city, was, origin, lanes, (houses, STRtree(houses)), count)
    n = len(new); moved = np.array([w is not None and w.number < 5 and (abs(w.width - was[origin[i]].width) > 0.05 or any(w.ends)) for i, w in enumerate(new)])
    again = np.array([w is not None and w.number < 5 and not w.surface and (moved[i] or w.lanes != was[origin[i]].lanes or origin.count(origin[i]) > 1 if i in lanes else moved[i]) or bool(turns.get(i)) or i in bus or i in bikes for i, w in enumerate(new)])
    # What is cut from one that is painted anew is painted anew too.
    todo = {origin[i] for i in np.flatnonzero(again)}; again = np.array([origin[i] in todo for i in range(n)]); parts = defaultdict(list); [parts[origin[i]].append(i) for i in np.flatnonzero(again)]
    count['edges moved'], count['edges painted'], count['bus lanes'] = int(moved.sum()), int(again.sum()), len(bus); print({k: round(v, 1) for k, v in count.items()}, flush=True)
    painted = paint(new, arms, again, city, zebras, turns, bus, bikes)
    lay = lambda w: w is not None and w.number < 8 and not (w.surface and w.number > 4)
    was_strips = [w.strip() if lay(w) else None for w in was]; new_strips = [w.strip() if lay(w) else None for w in new]
    line = lambda w: w.line if w is not None else LineString(); ids = np.flatnonzero(moved); main_ids = np.array([i for i, w in enumerate(was) if w and w.number < 7]); again_ids = np.flatnonzero(again)
    state = dict(was=was, new=new, moved=moved, again=again, origin=origin, parts=dict(parts), paint=dict(painted), was_strips=was_strips, new_strips=new_strips, was_tree=STRtree([line(w) for w in was]), new_tree=STRtree([line(w) for w in new]),
                 moved_ids=ids, moved_tree=STRtree([new[i].line for i in ids]), main_ids=main_ids, main_tree=STRtree([was[i].line for i in main_ids]), again_ids=again_ids, again_tree=STRtree([new[i].line.buffer(12) for i in again_ids]),
                 wider={int(i): new[i].half > was[origin[i]].half + 0.05 for i in ids}, old_half={int(i): was[origin[i]].half for i in ids})
    touched = [k for k in tiles if len(state['again_tree'].query(shapely.box(X0 + k[0] * TILE, Z0 + k[1] * TILE, X0 + (k[0] + 1) * TILE, Z0 + (k[1] + 1) * TILE).buffer(30)))]; sheets = {}; total = Counter()
    with Pool(min(6, os.cpu_count() or 1), setup, (state,)) as pool:
        for (x, z), b, c in pool.imap_unordered(square, touched, chunksize=4):
            s = sheets.setdefault((x // 2, z // 2), Sheet(x // 2, z // 2)); s.parts[(x & 1) + 2 * (z & 1)] = b; total += c
    for s in sheets.values(): save(s.name, s.bytes())
    save('city.sk', city.bytes()); print(dict(total), 'files', len(sheets))

if __name__ == '__main__': main()
