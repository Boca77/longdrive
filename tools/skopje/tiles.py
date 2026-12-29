"""The city cut into squares, with everything that lies or stands in each of them."""
from collections import defaultdict
import numpy as np, shapely, shapely.ops
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from shapely.strtree import STRtree
from common import *
from pack import Writer
from relief import spline
import houses as H
from crossings import Crossings
import plots as P
import seen

TILE, UNIT, MARGIN = 512, 16, 36
ROAD, WALK, PLAZA, LOT, DIRT, VERGE, PATH, BALLAST, WATER = range(1, 10)
# What the ground is where nothing lies on it.
YARD, PARK, WOOD, SCRUB, FIELD, MEADOW, BARE, CONCRETE, PITCH, GRAVES, ORCHARD, COURT, SAND, VINES, BLOCK = range(15)
CENTRE, DASH, SOLID, STOP, ZEBRA, RAILS, EDGE = range(7)
GUARD = 4
# Whether walls along the street, cars nose to the kerb, poles, containers and posters are made up where nobody has seen them.
INVENT = CITY['invent']

def flat(g):
    """Only the areas out of whatever came of an operation."""
    if g is None or g.is_empty: return []
    return [p for p in shapely.get_parts(g) if p.geom_type == 'Polygon' and p.area > 0.4] if g.geom_type != 'GeometryCollection' \
        else [q for p in shapely.get_parts(g) for q in flat(p)]
def lines(g):
    if g is None or g.is_empty: return []
    return [p for p in shapely.get_parts(shapely.line_merge(g) if g.geom_type == 'MultiLineString' else g) if p.geom_type == 'LineString' and p.length > 0.5]
def whole(parts):
    if not len(parts): return shapely.Polygon()
    try: return shapely.union_all(parts)
    except shapely.errors.GEOSException: return shapely.union_all(shapely.make_valid(np.array(parts, dtype=object)), grid_size=1 / 64)
def less(a, *others):
    """What is left of an area without others, always on the grid and never with stray lines in it."""
    for b in others:
        if a.is_empty: break
        if b.is_empty: continue
        try: a = shapely.difference(a, b, grid_size=1 / UNIT)
        except shapely.errors.GEOSException: a = shapely.difference(shapely.make_valid(a), shapely.make_valid(b), grid_size=1 / 32)
        a = only(a)
    return a
def only(g):
    if g.geom_type in ('Polygon', 'MultiPolygon'): return g
    p = [q for q in flat(g)]
    return shapely.multipolygons(p) if p else shapely.Polygon()
def strip(p, half): return shapely.buffer(shapely.LineString(p), half, cap_style='round', quad_segs=3)

class City:
    def __init__(self, edges, nodes, grid, water, houses):
        self.edges, self.nodes, self.grid, self.water, self.houses = edges, nodes, grid, water, houses
        arms = defaultdict(list); weak = []; held = set(); self.aside()
        for i, e in enumerate(edges):
            low = spline(grid, e.pts); up = e.y - low
            deck = (up > 0.3) | (e.bridge & (up > 0.12))
            if e.number in (11, 12, 13, 14): deck &= e.bridge | ((up > 1.2) & ((e.level > 0) | ('spans' not in CITY)))
            deck &= ~e.barred
            # Too low to be a bridge is only a bump, unless it goes on from one.
            e.deck = np.zeros(len(deck), bool); cut = np.flatnonzero(np.diff(np.r_[0, deck.astype(int), 0]))
            for a, b in zip(cut[::2], cut[1::2]):
                ends = [n for n, on in ((e.a, a == 0), (e.b, b == len(deck))) if on]
                if (up[a:b] > 1.2).any() or e.bridge[a:b].any(): e.deck[a:b] = True; held.update(ends)
                elif ends: weak.append((e, a, b, ends))
            e.line = shapely.LineString(e.pts)
            if e.number < 9: arms[e.a].append(i); arms[e.b].append(i)
        more = True
        while more:
            more = [q for q in weak if held & set(q[3])]; weak = [q for q in weak if not held & set(q[3])]
            for e, a, b, ends in more: e.deck[a:b] = True; held.update(ends)
        for e in edges:
            # Nothing of the land shows through a deck, and it ends level with the street that goes on from it.
            e.y = np.where(e.deck, np.maximum(e.y, spline(grid, e.pts) + 0.06), spline(grid, e.pts) + 0.05)
        self.arms = arms
        self.tree = STRtree([e.line for e in edges])
        at = np.zeros((nodes, 2))
        for e in edges: at[e.a], at[e.b] = e.pts[0], e.pts[-1]
        self.at = at
        self.join = {}
        for n, ids in arms.items():
            real = [edges[i] for i in ids if edges[i].number < 8]
            if len(real) >= 3: self.join[n] = max(e.half for e in real) * 1.15 + 1.6
        rows, geo = load('infrastructure', ['class', 'subtype', 'names', *(() if SKOPJE else ('source_tags',))])
        # Nobody sees the cars in a garage below a square.
        hidden = lambda r: not SKOPJE and r['class'] == 'parking' and dict(r['source_tags'] or ()).get('parking') == 'underground'
        self.things = [(r['class'], (r['names'] or {}).get('primary') or '', g) for r, g in zip(rows, geo) if not hidden(r)]
        self.thing_tree = STRtree([g for *_, g in self.things])
        rows, geo = load('land_use', ['class', 'subtype', 'names']); self.use = [(r['class'], g) for r, g in zip(rows, geo)]
        self.use_tree = STRtree([g for _, g in self.use])
        rows, geo = load('land', ['class', 'subtype', 'names']); self.land = [(r['class'], g) for r, g in zip(rows, geo)]
        self.land_tree = STRtree([g for _, g in self.land])
        rows, geo = load('land_cover', ['subtype']); self.cover = [(r['subtype'], g) for r, g in zip(rows, geo)]
        self.cover_tree = STRtree([g for _, g in self.cover])
        self.house_tree = houses.tree = STRtree(houses.geo)
        # Out in the country there are neither lamps nor pavements where nobody lives along a street.
        k, _ = self.house_tree.query([e.line for e in edges], predicate='dwithin', distance=40); many = np.bincount(k, minlength=len(edges))
        for e, n in zip(edges, many): m = e.pts.mean(0); e.town = (FIRST[0] <= m[0] < FIRST[1] and FIRST[2] <= m[1] < FIRST[3]) or n > e.line.length / 45
        self.seen = seen.Seen() if seen.there() else None
        # Where people walk beside a street on a way of its own.
        self.beside = STRtree([e.line for e in edges if e.number in (10, 11, 13)])
        self.meet = Crossings(edges, self.join, self.things)
        self.paint_tree = STRtree([shapely.Point(p.mean(0)) for _, p in self.meet.paint])

    def aside(self):
        """Stairs and ramps for people on foot, where they climb beside a street, are moved out of its way."""
        Q, Y, H = [], [], []
        for e in self.edges:
            e.barred = np.zeros(len(e.pts), bool)
            if e.number > 8: continue
            s = np.arange(0, e.s[-1] + 2, 2.0); Q.append(np.c_[np.interp(s, e.s, e.pts[:, 0]), np.interp(s, e.s, e.pts[:, 1])]); Y.append(np.interp(s, e.s, e.y)); H.append(np.full(len(s), e.half))
        Q, Y, H = np.vstack(Q), np.concatenate(Y), np.concatenate(H); tree = cKDTree(Q)
        def clash(e, p, k):
            for j in tree.query(p, k=24, distance_upper_bound=14)[1]:
                if j == len(Q): break
                need = H[j] + e.half + 0.6 - np.hypot(*(p - Q[j]))
                if need > 0 and -0.6 < e.y[k] - Y[j] < 4.4: return j, need
        for e in self.edges:
            if e.number not in (10, 11, 12, 13, 14): continue
            up = e.y - spline(self.grid, e.pts)
            if not (up > 0.8).any(): continue
            for k in np.flatnonzero(up > 0.3):
                hit = clash(e, e.pts[k], k)
                if hit and 0 < k < len(e.pts) - 1:
                    d = e.pts[k] - Q[hit[0]]; l = np.hypot(*d); p = e.pts[k] + d / (l + 1e-6) * (hit[1] + 0.1)
                    if l > 1.5 and hit[1] < 6 and not clash(e, p, k): e.pts = e.pts.copy(); e.pts[k] = p; continue
                e.barred[k] = hit is not None
            # Nor does it come down steeply into the street from high above.
            for k in range(len(e.pts) - 1):
                a, b = (k, k + 1) if e.y[k] < e.y[k + 1] else (k + 1, k)
                if up[b] < 0.8 or e.barred[a] or e.barred[b]: continue
                for t in (0.2, 0.4, 0.6, 0.8):
                    p = e.pts[a] + (e.pts[b] - e.pts[a]) * t; y = e.y[a] + (e.y[b] - e.y[a]) * t; j = tree.query(p)[1]
                    if H[j] + e.half + 0.2 > np.hypot(*(p - Q[j])) and -0.6 < y - Y[j] < 3.6: e.barred[a] = True; break

    def runs(self, e, want):
        """The stretches of an edge that are on a deck, or those that are not."""
        ok = e.deck if want else ~e.deck
        # A deck reaches to the first point off it.
        if want: ok = ok | np.r_[ok[1:], False] | np.r_[False, ok[:-1]]
        else: ok = ok.copy()
        i = 0
        while i < len(ok):
            if not ok[i]: i += 1; continue
            j = i
            while j + 1 < len(ok) and ok[j + 1]: j += 1
            if j > i: yield i, j
            i = j + 1

    def tile(self, tx, tz):
        x0, z0 = X0 + tx * TILE, Z0 + tz * TILE
        box = shapely.box(x0, z0, x0 + TILE, z0 + TILE); wide = box.buffer(MARGIN, join_style='mitre')
        near = [self.edges[i] for i in self.tree.query(wide.buffer(20), predicate='intersects')]
        unpaved = lambda e: e.number == 9 or ('unpaved' in e.surface or e.surface in ('gravel', 'dirt')) and e.number > 4
        paved = [e for e in near if not unpaved(e)]
        area = lambda es, extra=0.0: whole([strip(e.pts[i:j + 1], e.half + extra) for e in es for i, j in self.runs(e, False)])
        pick = lambda tree, items, names, r=wide: [items[i][-1] for i in tree.query(r, predicate='intersects') if items[i][0] in names and items[i][-1].geom_type.endswith('Polygon')]
        grid = lambda g: only(shapely.set_precision(g, 1 / UNIT))
        road = area([e for e in paved if e.number < 8])
        # Corners are rounded off, but what lies between the two sides of a boulevard stays.
        big = area([e for e in paved if e.number in (0, 1, 2, 3, 4) and e.oneway])
        islands = less(big.buffer(9.5, quad_segs=2).buffer(-9.6, quad_segs=2), road.buffer(0.05))
        islands = whole([p for p in flat(islands.buffer(-0.62).buffer(0.6)) if p.area > 26])
        road = less(road.buffer(3.6, quad_segs=3).buffer(-3.6, quad_segs=3), islands)
        road = grid(shapely.simplify(road, 0.14))
        river = whole(pick(self.waters, self.water_items, ('river', 'still'))).intersection(wide)
        dirt = grid(shapely.simplify(area([e for e in near if e.number < 10 and unpaved(e)]).buffer(1.5).buffer(-1.5), 0.2))
        dirt = less(dirt, road)
        # Nobody parks where a bus stops, where people cross, or in front of a board.
        keep_off = [g.buffer(13) for c, _, g in (self.things[i] for i in self.thing_tree.query(wide.buffer(20), predicate='intersects')) if c in ('crossing', 'bus_stop')]
        keep_off += [shapely.Point(q[0], q[1]).buffer(9) for q in self.meet.signs if wide.buffer(20).contains(shapely.Point(q[0], q[1]))]
        bays, nose, shady = P.bays(self, near, wide, whole(keep_off) if keep_off else None) if INVENT else ([], [], [])
        lots = whole(pick(self.thing_tree, self.things, ('parking',)))
        lot = grid(shapely.simplify(shapely.union(area([e for e in paved if e.number == 8]), whole([lots.buffer(-0.2), *bays])).buffer(1.6).buffer(-1.6), 0.18))
        # Cars are parked under the large landmarks as well, but nobody sees those.
        known = [i for i in self.house_tree.query(wide, predicate='intersects') if self.houses.mark.get(i, 0) > 1]
        lot = less(lot, road, dirt, *[self.houses.geo[i].buffer(0.3) for i in known])
        rail = grid(shapely.simplify(area([e for e in near if e.number == 15], 0.1).buffer(1.2).buffer(-1.2), 0.2))
        rail = less(rail, road, lot, dirt)
        squares = whole(pick(self.use_tree, self.use, ('plaza', 'pedestrian')))
        plaza = shapely.union(area([e for e in near if e.number == 10]), squares)
        plaza = less(grid(shapely.simplify(plaza, 0.15)), road, lot, rail, dirt, river)
        hard = whole([road, lot, dirt, rail])
        # What is up on a deck is not on the ground, but nothing may stand in its way either.
        aloft = whole([strip(e.pts[i:j + 1], e.half + 0.45) for e in near if e.number < 10 or e.number == 15 for i, j in self.runs(e, True)]); shapely.prepare(aloft)
        # Houses that a street runs into give way to it.
        ids = self.house_tree.query(wide, predicate='intersects'); built = []
        gap = whole([road.buffer(0.7), lot.buffer(0.15), dirt.buffer(0.3), rail.buffer(0.8), aloft.buffer(0.3)]); shapely.prepare(gap)
        for i in ids:
            g = self.houses.geo[i]
            if shapely.intersects(gap, g):
                if self.houses.kind[i] == H.CANOPY and i not in known: continue
                parts = flat(shapely.simplify(less(g, gap), 0.3)); rest = max(parts, key=lambda p: p.area, default=None)
                if rest is None or rest.area < g.area * 0.45 or rest.area < 14: continue
                g = rest
            built.append((i, g))
        walls = whole([g for i, g in built if self.houses.kind[i] != H.CANOPY]); shapely.prepare(walls)
        near_c = np.hypot(x0 + 256, z0 + 256) < 1500
        pave = {2: 3.4, 3: 3.2, 4: 2.6 if near_c else 2, 5: 1.7 if near_c else 1.3, 6: 0.9}
        if not (FIRST[0] <= x0 < FIRST[1] and FIRST[2] <= z0 < FIRST[3]): pave = {2: 2, 3: 1.8, 4: 1.4, 5: 0.9, 6: 0.6}
        walk, lawns = self.sides([e for e in paved if e.number in pave and not e.link and e.town], pave, near_c)
        if bays: walk = shapely.union(walk, less(whole(bays).buffer(1.7, join_style='mitre'), river))
        major = area([e for e in paved if e.number in (0, 1, 2, 3, 4)])
        between = major.buffer(9.5, quad_segs=2).buffer(-9.6, quad_segs=2)
        verge = whole([*(p for p in flat(less(between, road, lot, plaza).buffer(-0.45).buffer(0.45)) if p.area > 26), *flat(less(lawns, road.buffer(0.32), lot.buffer(0.3), plaza, walls.buffer(0.6)).buffer(-0.4).buffer(0.4))])
        # People who cross a boulevard walk through what grows in the middle, not over it.
        feet = area([e for e in near if e.number in (11, 12, 13, 14)])
        verge = less(grid(shapely.simplify(verge, 0.15)), hard, plaza, feet.buffer(0.5))
        verge = whole([p for p in flat(verge) if p.area > 4])
        walk = less(grid(shapely.simplify(walk.buffer(0.9).buffer(-0.9), 0.15)), hard, plaza, river, verge, walls)
        walk = whole([p for p in flat(walk.buffer(-0.12).buffer(0.12)) if p.area > 2]) if not walk.is_empty else walk
        walk = less(grid(walk), hard)
        path = shapely.union(feet, shapely.intersection(feet.buffer(0.5), between))
        path = less(grid(shapely.simplify(path, 0.15)), hard, plaza, walk, verge, river, walls)
        # Gardens, and the way in to each.
        ways = whole([hard, walk, plaza, path, verge, river, aloft]).buffer(0.2); shapely.prepare(ways)
        plots = P.gardens(self.houses, wide, box, ways, walls)
        garden, drives = P.fences(self.houses, plots, box, ways, walls)
        if not INVENT: garden, drives = [q for q in garden if q[0] == P.SIDE], []
        if drives: path = less(grid(shapely.union(path, whole(drives))), hard, plaza, walk, verge, river, walls)
        surfaces = [(ROAD, road), (WALK, walk), (PLAZA, plaza), (LOT, lot), (DIRT, dirt), (VERGE, verge), (PATH, path), (BALLAST, rail),
                    (WATER, river.buffer(2.5) if not river.is_empty else river)]
        w = Writer()
        def put(p):
            return np.round((np.asarray(p) - (x0, z0)) * UNIT).astype(int)
        def rings(p):
            rs = [p.exterior, *p.interiors]; rs = [put(shapely.get_coordinates(r))[:-1] for r in rs]
            rs = [r[np.r_[True, np.any(np.diff(r, axis=0) != 0, axis=1)]] for r in rs]; rs = [r for k, r in enumerate(rs) if len(r) > 2 or k == 0]
            w.vu(len(rs)); at = (0, 0)
            for r in rs: w.line(r, at); at = tuple(r[0]) if len(r) else at
        polys = [(k, p) for k, g in surfaces for p in flat(shapely.intersection(g, box, grid_size=1 / UNIT))]
        w.vu(len(polys))
        for k, p in polys: w.u8(k); rings(p)
        # --- Buildings, by the square their middle is in ---
        hs = self.houses
        mine = [(i, g) for i, g in built if x0 <= hs.xy[i, 0] < x0 + TILE and z0 <= hs.xy[i, 1] < z0 + TILE]
        parts = [(i, p) for i, g in mine for p in flat(shapely.orient_polygons(g))]
        w.vu(len(parts))
        for i, p in parts:
            n = hs.sign.get(i, '') if p.area > 0.6 * hs.area[i] else ''
            w.u8(hs.kind[i]); w.u8(int(hs.roof[i]) | int(hs.tint[i]) << 2 | bool(n) << 5); w.vu(round(hs.top[i] * 10)); w.u8(hs.seed[i]); w.vu(hs.mark.get(i, 0))
            if n: w.text(n)
            rings(p)
        # --- The lie of the land, one square of four metres at a time ---
        land = self.kinds(box, wide, x0, z0, squares, plots, aloft); w.raw(land)
        self.stripes(w, near, box, put, road, near_c)
        self.stand(w, near, box, x0, z0, put, dict(road=road, aloft=aloft, hard=hard, walk=walk, plaza=plaza, verge=verge, walls=walls, river=river, lots=less(lots, road), path=path, lot=lot, nose=nose, shady=shady, garden=garden, land=bytes(land)), near_c, built)
        return bytes(w.b), len(polys), len(parts)

    def sides(self, es, pave, near_c):
        """Pavements, and the grass between them and the street. Where people walk on a way of their own there is only a kerb."""
        walk, lawn = [], []
        for e in es:
            wide = pave[e.number]
            for i, j in self.runs(e, False):
                p = e.pts[i:j + 1]; line = shapely.LineString(p); walk.append(strip(p, e.half + 0.38))
                if e.number > 5 or line.length < 24 or not self.seen: walk.append(strip(p, e.half + wide)); continue
                n = max(2, round(line.length / 12)); at = np.linspace(0, line.length, n + 1); mid = (at[1:] + at[:-1]) / 2
                a, b = (shapely.get_coordinates(shapely.line_interpolate_point(line, np.clip(mid + d, 0, line.length))) for d in (-1, 1))
                t = b - a; t /= np.hypot(*t.T)[:, None] + 1e-9; m = (a + b) / 2; v = np.c_[-t[:, 1], t[:, 0]]
                for side in (1, -1):
                    out = m + v * side * (e.half + 7)
                    # Is there a way along here already?
                    probe = shapely.linestrings(np.stack([m + v * side * (e.half + 0.9), m + v * side * (e.half + 13)], 1))
                    own = np.zeros(n, bool); q, k = self.beside.query(probe, predicate='intersects')
                    for u, c in zip(q, k):
                        g = self.beside.geometries[c]; s = g.project(shapely.Point(out[u])); f, h = (np.array(g.interpolate(w).coords[0]) for w in (max(0, s - 3), min(g.length, s + 3)))
                        w = h - f; own[u] |= abs(w @ t[u]) > 0.88 * np.hypot(*w) and np.hypot(*w) > 2
                    grass = self.seen.is_green(out[:, 0], out[:, 1]) > (0.36 if e.number < 5 else 0.5)
                    if n > 2: own = nd.median_filter(own.astype(int), 3, mode='nearest') > 0; grass = nd.median_filter(grass.astype(int), 3, mode='nearest') > 0
                    band = lambda k, lo, hi: shapely.polygons([np.vstack([(q := shapely.get_coordinates(shapely.ops.substring(line, at[k], at[k + 1]))) + (w := off(q)) * side * lo, (q + w * side * hi)[::-1]])])[0]
                    def off(q):
                        d = np.gradient(q, axis=0); d = d / (np.hypot(*d.T)[:, None] + 1e-9); return np.c_[-d[:, 1], d[:, 0]]
                    for k in range(n):
                        if e.number < 5 and grass[k]:
                            lawn.append(band(k, e.half + 0.3, e.half + (3.2 if own[k] else 2.1)))
                            if not own[k]: walk.append(band(k, e.half + 2.0, e.half + 2.0 + max(2.2, wide - 0.8)))
                        elif not own[k]: walk.append(band(k, e.half, e.half + wide))
                        elif not grass[k]: walk.append(band(k, e.half, e.half + min(wide, 1.6)))
        return whole([q.buffer(0.02) for q in shapely.make_valid(np.array(walk, object))]) if walk else shapely.Polygon(), whole([q.buffer(0.05) for q in shapely.make_valid(np.array(lawn, object))]) if lawn else shapely.Polygon()

    def kinds(self, box, wide, x0, z0, squares, plots, aloft):
        n = TILE // 4; X, Z = np.meshgrid(x0 + 2 + np.arange(n) * 4, z0 + 2 + np.arange(n) * 4); out = np.full(n * n, 255, np.uint8)
        x, z = X.ravel(), Z.ravel()
        def fill(gs, v, over=True):
            for g in sorted(gs, key=lambda g: -g.area):
                shapely.prepare(g); m = shapely.contains_xy(g, x, z); out[m if over else m & (out == 255)] = v
        q = lambda tree, items, names: [items[i][-1] for i in tree.query(box, predicate='intersects') if items[i][0] in names and items[i][-1].geom_type.endswith('Polygon')]
        for name, v in [('grass', MEADOW), ('crop', FIELD), ('shrub', SCRUB), ('forest', WOOD), ('barren', BARE), ('wetland', MEADOW), ('urban', YARD)]:
            fill(q(self.cover_tree, self.cover, (name,)), v)
        L = lambda names: q(self.land_tree, self.land, names); U = lambda names: q(self.use_tree, self.use, names)
        fill(L(('grassland', 'grass', 'heath', 'wetland')), MEADOW); fill(U(('meadow',)), MEADOW); fill(U(('farmland',)), FIELD)
        fill(U(('residential', 'garages', 'religious')), YARD)
        fill(U(('industrial', 'works', 'commercial', 'retail', 'railway', 'military', 'construction', 'brownfield', 'landfill', 'farmyard')), CONCRETE)
        fill(U(('quarry',)) + L(('bare_rock', 'scree')), BARE); fill(L(('scrub',)), SCRUB); fill(L(('sand',)), SAND)
        fill(U(('orchard', 'garden', 'allotments', 'greenhouse_horticulture')), ORCHARD); fill(U(('vineyard',)), VINES)
        fill(U(('park', 'zoo', 'university', 'hospital', 'school', 'kindergarten', 'institutional', 'theme_park', 'stadium', 'campground', 'recreation_ground', 'dog_park')), PARK)
        fill(L(('wood', 'forest')), WOOD)
        fill(U(('grass', 'village_green', 'traffic_island', 'playground')), PARK); fill(U(('cemetery', 'grave_yard')), GRAVES); fill(U(('pitch', 'track')), PITCH)
        fill(U(('plaza', 'pedestrian')), COURT)
        r = np.hypot(x, z); rest = out == 255
        out[rest] = np.where(r[rest] < 5200, YARD, MEADOW)
        # Round the blocks grows what the neighbours have planted there.
        hs = self.houses; ids = [i for i in hs.tree.query(box.buffer(42), predicate='intersects') if hs.kind[i] in P.BLOCKS]
        if ids:
            m = np.zeros(n * n, bool); g = whole([hs.geo[i].buffer(40, quad_segs=2) for i in ids]); shapely.prepare(g); m |= shapely.contains_xy(g, x, z)
            if plots: g = whole(list(plots.values())); shapely.prepare(g); m &= ~shapely.contains_xy(g, x, z)
            out[m & (out == YARD)] = BLOCK
        if self.seen:
            # Where it is grey from above, nothing grows, and where it is green, something does.
            g = self.seen.is_green(x, z); town = np.isin(out, (YARD, BLOCK, COURT, CONCRETE, BARE, PARK))
            out[town & (g < 0.27) & np.isin(out, (YARD, BLOCK, PARK))] = COURT
            out[town & (g > 0.4) & np.isin(out, (COURT, CONCRETE, BARE))] = BLOCK
            out[town & (g > 0.6) & (out != YARD)] = PARK
        # Behind the houses of the very middle there is asphalt more often than grass.
        else: out[((out == YARD) | (out == BLOCK)) & (r < 900)] = COURT
        # No wood grows up through a street that lies above it.
        if not aloft.is_empty:
            g = aloft.buffer(3.5); shapely.prepare(g); out[shapely.contains_xy(g, x, z) & np.isin(out, (WOOD, SCRUB, ORCHARD, VINES, GRAVES))] = MEADOW
        return out

    def stripes(self, w, near, box, put, road, near_c):
        """What is painted on the roads."""
        out = []
        inner = road.buffer(-0.12); shapely.prepare(inner)
        for e in near:
            if e.number > 6 or 'unpaved' in e.surface: continue
            cut = [shapely.points(self.at[n]).buffer(self.join[n]) for n in (e.a, e.b) if n in self.join]
            for i, j in self.runs(e, False):
                line = shapely.LineString(e.pts[i:j + 1])
                if line.length < 9: continue
                def add(kind, lat):
                    g = line if abs(lat) < 0.01 else shapely.offset_curve(line, lat, join_style='mitre')
                    for c in cut: g = g - c
                    g = shapely.simplify(shapely.intersection(shapely.intersection(g, inner), box), 0.08)
                    parts = [(kind, g)]
                    # Nobody changes lanes any more just before a crossing.
                    if kind in (DASH, CENTRE) and e.solid:
                        zone = whole(e.solid); parts = [(kind, g - zone), (SOLID, g & zone)]
                    out.extend((k, put(shapely.get_coordinates(q))) for k, g in parts for q in lines(g) if q.length > 3)
                n1, n2 = e.lanes; W = e.width
                if e.number >= 5:
                    if e.number == 6 and not e.oneway and W > 6: add(DASH, 0)
                    continue
                if n2 and n1 > 1: add(SOLID, 0.14); add(SOLID, -0.14)
                elif n2: add(CENTRE, 0)
                total = n1 + n2; rim = 0.45 if e.number > 1 else 0.9
                if total > 1:
                    for k in range(1, total):
                        if n2 and k == n2: continue
                        add(DASH, -W / 2 + rim + (W - 2 * rim) * k / total)
                if e.number < 4: add(EDGE, W / 2 - rim * 0.6); add(EDGE, -W / 2 + rim * 0.6)
        # Zebras lie across the street they are on.
        own = [e for e in near if e.number < 8]; tree = STRtree([e.line for e in own]) if own else None
        for i in self.thing_tree.query(box, predicate='intersects'):
            c, _, g = self.things[i]
            if c != 'crossing' or tree is None or g.geom_type != 'Point': continue
            k = tree.nearest(g); e = own[k]
            if e.line.distance(g) > 1.5: continue
            s = e.line.project(g); a, b = (np.array(e.line.interpolate(v).coords[0]) for v in (max(0, s - 1), min(e.line.length, s + 1)))
            if np.interp(s, e.s, e.deck.astype(float)) > 0: continue
            t = (b - a) / (np.hypot(*(b - a)) + 1e-9); n = np.array([-t[1], t[0]]); m = np.array(e.line.interpolate(s).coords[0])
            out.append((ZEBRA, put(np.array([m - n * (e.half - 0.25), m + n * (e.half - 0.25)]))))
        for i in self.paint_tree.query(box, predicate='intersects'):
            kind, p = self.meet.paint[i]; out.append((kind, put(p)))
        for e in near:
            if e.number != 15: continue
            for i, j in self.runs(e, False):
                g = shapely.simplify(shapely.LineString(e.pts[i:j + 1]).intersection(box), 0.05)
                out.extend((RAILS, put(shapely.get_coordinates(q))) for q in lines(g))
        w.vu(len(out))
        for k, p in out: w.u8(k); w.line(p)

    def halt(self, q, walls):
        """Where the shelter of a stop goes: on the pavement of the street the bus comes along, looking at it."""
        ids = [i for i in self.tree.query(q.buffer(22), predicate='intersects') if self.edges[i].number in (2, 3, 4, 5, 6) and not self.edges[i].link]
        if not ids: return None
        e = self.edges[min(ids, key=lambda i: self.edges[i].line.distance(q) - self.edges[i].half + (3 if self.edges[i].number > 4 else 0))]
        s = np.clip(e.line.project(q), 1, max(1, e.s[-1] - 1)); at = lambda v: np.array([np.interp(v, e.s, e.pts[:, 0]), np.interp(v, e.s, e.pts[:, 1])])
        if np.interp(s, e.s, e.deck.astype(float)) > 0: return None
        m = at(s); t = at(min(s + 6, e.s[-1])) - at(max(s - 6, 0)); t /= np.hypot(*t); v = np.array([-t[1], t[0]]); lat = (np.array([q.x, q.y]) - m) @ v
        side = 1 if lat > 0 or abs(lat) < 0.6 else -1
        for out in (np.clip(abs(lat) - e.half, 1.7, 3.2), 1.6, 1.4):
            p = m + v * side * (e.half + out)
            seat = shapely.linestrings([p - t * 2.2, p + t * 2.2])
            if any(self.edges[i].number < 10 and shapely.dwithin(self.edges[i].line, seat, self.edges[i].half + 0.9) for i in self.tree.query(shapely.buffer(seat, 12), predicate='intersects')): continue
            if not shapely.dwithin(walls, seat, 0.6): return (*p, np.arctan2(-side * v[1], -side * v[0]))
        return None

    def stand(self, w, near, box, x0, z0, put, a, near_c, built):
        """Trees, lamps, parked cars, benches and the like."""
        wide_box = box.buffer(50)
        cut_out = lambda g, *off: shapely.difference(shapely.intersection(g, box, grid_size=1e-3), whole(off), grid_size=1e-3)
        rng = np.random.default_rng(int(x0 * 7 + z0 * 13 + 1e6) % 2**32)
        block = whole([a['hard'].buffer(0.45), a['aloft'].buffer(0.9), a['walls'].buffer(1.3), a['river'].buffer(1)]); shapely.prepare(block)
        trees, lamps, cars, props = [], [], [], []
        real = self.seen is not None
        if not real: trees += a['shady']
        kerb, face = whole([a['hard'], a['aloft']]).buffer(0.25), a['walls'].buffer(0.3); shapely.prepare(kerb); shapely.prepare(face)
        joints = [shapely.points(self.at[n]).buffer(self.join[n] + 5) for e in near for n in (e.a, e.b) if n in self.join]
        corner = whole(joints); shapely.prepare(corner)
        solid = whole([a['walls'].buffer(0.55), a['aloft'], a['river'].buffer(1.5)]); shapely.prepare(solid)
        moving = whole([strip(e.pts, max(1.3, e.half - 0.38)) for e in near if e.number < 10]); shapely.prepare(moving)
        X1_, Z1_ = x0 + TILE, z0 + TILE
        inside = lambda p: (p[:, 0] >= x0) & (p[:, 0] < X1_) & (p[:, 1] >= z0) & (p[:, 1] < Z1_)
        def row(e, start, step, lat):
            """Places beside a street."""
            s = np.arange(start, e.s[-1] - 2, step)
            if not len(s): return np.zeros((0, 2)), np.zeros(0)
            up = np.interp(s, e.s, e.deck.astype(float)) > 0; s = s[~up]
            if not len(s): return np.zeros((0, 2)), np.zeros(0)
            p, q = (np.c_[np.interp(v, e.s, e.pts[:, 0]), np.interp(v, e.s, e.pts[:, 1])] for v in (s - 1.5, s + 1.5))
            t = q - p; yaw = np.arctan2(t[:, 1], t[:, 0]); m = np.c_[np.interp(s, e.s, e.pts[:, 0]), np.interp(s, e.s, e.pts[:, 1])]
            return m + np.c_[-np.sin(yaw), np.cos(yaw)] * lat, yaw
        for e in near:
            luck = np.random.default_rng(abs(hash_of(e.name or str(e.pts[0].round())))).random(4)
            if e.number in (2, 3, 4, 5, 6, 0) and not (e.number == 0) and not e.link and e.town:
                big = e.number < 5; gap = 31 if e.number < 4 else 34 if near_c else 42
                for side in ((1, -1) if e.number < 4 and not e.oneway else (1,)):
                    p, yaw = row(e, 8 + (side < 0) * gap / 2, gap, side * (e.half + 0.75))
                    ok = inside(p) & ~shapely.contains_xy(kerb, p[:, 0], p[:, 1]) & ~shapely.contains_xy(face, p[:, 0], p[:, 1])
                    lamps += [(*q, y - side * np.pi / 2, 1 if big else 0 if near_c else 3) for q, y in zip(p[ok], yaw[ok])]
            if not real and (e.number in (2, 3, 4) and luck[0] < 0.94 or e.number == 5 and luck[0] < (0.7 if near_c else 0.3)):
                for side in (1, -1):
                    p, yaw = row(e, 5 + luck[1] * 6, 8 + 2 * luck[2], side * (e.half + (2.3 if e.number < 4 else 1.7)))
                    ok = inside(p) & ~shapely.contains_xy(block, p[:, 0], p[:, 1]) & ~shapely.contains_xy(corner, p[:, 0], p[:, 1]) & (rng.random(len(p)) < 0.94)
                    trees += [(*q, 1 if luck[3] < 0.55 else 0, *rng.integers(120, 200, 1)) for q in p[ok]]
                    if e.number > 3: continue
                    # A second row where the boulevards have room for it.
                    p, yaw = row(e, 9 + luck[1] * 6, 9 + 2 * luck[2], side * (e.half + 8.6))
                    ok = inside(p) & ~shapely.contains_xy(block, p[:, 0], p[:, 1]) & ~shapely.contains_xy(corner, p[:, 0], p[:, 1]) & (rng.random(len(p)) < 0.7)
                    trees += [(*q, 0 if luck[3] < 0.55 else 1, *rng.integers(120, 200, 1)) for q in p[ok]]
            if e.number in (5, 7) or e.number == 4 and near_c:
                full = 0.72 if near_c else 0.46 if np.hypot(x0, z0) < 5000 else 0.2
                p, yaw = row(e, 7 + luck[1] * 4, 5.7, (1 if luck[2] < 0.5 or e.oneway else -1) * (e.half + 0.5))
                ok = inside(p) & (rng.random(len(p)) < full) & ~shapely.contains_xy(corner, p[:, 0], p[:, 1])
                cars += list(zip(p[ok], yaw[ok] + np.pi * (rng.random(ok.sum()) < 0.4)))
                # On the other side as well, half on the pavement, where there is room.
                if e.number == 5 and not e.oneway:
                    p, yaw = row(e, 9 + luck[3] * 4, 6.1, (-1 if luck[2] < 0.5 else 1) * (e.half + 0.55))
                    ok = inside(p) & (rng.random(len(p)) < full * 0.4) & ~shapely.contains_xy(corner, p[:, 0], p[:, 1])
                    cars += list(zip(p[ok], yaw[ok] + np.pi * (rng.random(ok.sum()) < 0.5)))
        # Those nose to the kerb come first, and nobody parks behind them.
        cars = [(p, y) for p, y in a['nose'] if x0 <= p[0] < X1_ and z0 <= p[1] < Z1_] + cars
        # Car parks, in rows.
        for g in flat(a['lots']):
            if g.area < 90 or not g.intersects(box): continue
            o = shapely.get_coordinates(shapely.get_exterior_ring(shapely.oriented_envelope(g)))
            u, v = o[1] - o[0], o[2] - o[1]
            if np.hypot(*u) < np.hypot(*v): u, v = v, -u
            L, D = np.hypot(*u), np.hypot(*v); u, v = u / L, v / D; mid = o[:4].mean(0)
            depth = 5.2; lanes = [0.0] if D < 13 else []
            if D >= 13:
                y = depth / 2
                while y < D - 2: lanes += [y - D / 2]; y += depth if len(lanes) % 2 == 0 else depth + 6.2
            for lat in lanes:
                s = np.arange(-L / 2 + 1.8, L / 2 - 1.5, 2.65); p = mid + s[:, None] * u + lat * v
                ok = inside(p) & shapely.contains_xy(g, p[:, 0], p[:, 1]) & (rng.random(len(p)) < 0.6)
                cars += [(q, np.arctan2(v[1], v[0]) + np.pi * rng.integers(0, 2)) for q in p[ok]]
        if cars:
            c = np.array([[*p, y] for p, y in cars]); ux, uz = np.cos(c[:, 2]), np.sin(c[:, 2])
            spots = shapely.polygons(np.stack([np.c_[c[:, 0] + ux * l - uz * k, c[:, 1] + uz * l + ux * k] for l, k in ((2.1, .85), (2.1, -.85), (-2.1, -.85), (-2.1, .85))], 1))
            ok = ~shapely.intersects(solid, spots) & ~shapely.intersects(moving, spots)
            idx = np.flatnonzero(ok); tree = STRtree(spots[idx]); bad = set()
            for i, j in zip(*tree.query(spots[idx], predicate='intersects')):
                if i < j and i not in bad: bad.add(j)
            cars = [tuple(c[k]) for m, k in enumerate(idx) if m not in bad]
            hulls = whole([spots[k] for m, k in enumerate(idx) if m not in bad])
        else: hulls = shapely.Polygon()
        for i in self.land_tree.query(box, predicate='intersects'):
            c, g = self.land[i]
            if c == 'tree': trees.append((g.x, g.y, rng.integers(0, 2), rng.integers(40, 75)))
            elif c == 'tree_row' and g.geom_type == 'LineString':
                for s in np.arange(0, g.length, 7): q = g.interpolate(s); trees.append((q.x, q.y, 1, rng.integers(50, 80)))
        if real:
            # Every one of them stands where it was seen from above, except in the woods, which the game grows by itself.
            c = self.seen.crowns; k = self.seen.tree.query_ball_point((x0 + TILE / 2, z0 + TILE / 2), TILE * 0.72); c = c[np.sort(k).astype(int)]
            c = c[inside(c)] if len(c) else c
            if len(c):
                what = np.frombuffer(a['land'], np.uint8).reshape(TILE // 4, -1)[((c[:, 1] - z0) // 4).astype(int), ((c[:, 0] - x0) // 4).astype(int)]
                c = c[~np.isin(what, (WOOD, SCRUB, ORCHARD, VINES)) & (self.seen.is_green(c[:, 0], c[:, 1]) > 0.24)]
            # What stands half in a wall or on the edge of a road is moved off it, as nobody measures to the metre from up there.
            c = np.vstack([self.seen.planted[inside(self.seen.planted)], c]) if len(self.seen.planted) else c
            trees += [(x, z, 1 if t > 7 else 0, int(np.clip(t * 9, 24, 255))) for x, z, t in c]
        else:
            for g in flat(a['verge'].buffer(-1.1)):
                if g.area < 8: continue
                for ring in lines(shapely.boundary(g)):
                    for s in np.arange(4, ring.length / 2, 9): q = ring.interpolate(s); trees.append((q.x, q.y, 1, 60))
        # Poles, containers, posters and kiosks.
        firm = whole([a['hard'], a['aloft'], a['walls'].buffer(0.4), a['river'].buffer(1)]); shapely.prepare(firm)
        def free(p, r=0.0):
            p = np.atleast_2d(p)
            return ~shapely.contains_xy(firm, p[:, 0], p[:, 1]) if not r else ~shapely.dwithin(firm, shapely.points(p), r)
        masts, wires = P.poles(self, near, box, free) if INVENT else ([], [])
        stops = []
        for i in self.thing_tree.query(box, predicate='intersects'):
            c, _, g = self.things[i]
            if c != 'bus_stop': continue
            q = self.halt(g.centroid, a['walls'])
            if q: stops.append(q)
        more, sights = P.clutter(self, near, box, free, stops) if INVENT else ([], [])
        big = whole([shapely.Point(q[1], q[2]).buffer(1.6 if q[0] == P.CONTAINER else 3) for q in more] + [shapely.Point(q[0], q[1]).buffer(1.1) for q in masts])
        # Boards have to be seen from the road.
        views = [strip(np.array([[sx - np.cos(v) * 45, sz - np.sin(v) * 45], [sx, sz]]) + np.array([-np.sin(v), np.cos(v)]) * (half + 2.8), 3.4)
                 for sx, sz, v, kind, half, _ in self.meet.signs if kind == 0 and wide_box.contains_properly(shapely.Point(sx, sz))]
        hulls = whole([hulls.buffer(0.7), *views, *sights, big]); shapely.prepare(hulls)
        if trees:
            t = np.array(trees, float); p = t[:, :2]
            if real:
                on = shapely.contains_xy(block, p[:, 0], p[:, 1]); rim = shapely.boundary(block); q = shapely.points(p[on])
                if on.any() and not rim.is_empty:
                    way = shapely.get_coordinates(shapely.shortest_line(q, rim)).reshape(-1, 2, 2); d = way[:, 1] - way[:, 0]; l = np.hypot(*d.T)[:, None]
                    p[on] = np.where(l < 1.9, way[:, 0] + d * (1 + 0.12 / (l + 1e-6)), p[on])
            ok = inside(p) & ~shapely.contains_xy(block, p[:, 0], p[:, 1]) & ~shapely.contains_xy(hulls, p[:, 0], p[:, 1]); t = t[ok]; kept = []
            taken = {}
            for q in t:
                key = (int(q[0] // 4), int(q[1] // 4))
                if key in taken: continue
                taken[key] = 1; kept.append(q)
            trees = kept
        if lamps:
            kept = list(masts)
            for q in lamps:
                if all((q[0] - k[0]) ** 2 + (q[1] - k[1]) ** 2 > 14 ** 2 for k in kept): kept.append(q)
            lamps = kept
        else: lamps = list(masts)
        props += more
        KIND = {'bench': 1, 'bus_stop': 2, 'fountain': 3, 'artwork': 4, 'power_tower': 5, 'drinking_water': 6, 'bollard': 7, 'waste_basket': 8, 'silo': 9, 'storage_tank': 10, 'defensive': 11, 'communication_tower': 12, 'monument': 4}
        for i in self.thing_tree.query(box, predicate='intersects'):
            c, n, g = self.things[i]
            if c not in KIND: continue
            if c == 'bus_stop':
                h = self.halt(g.centroid, a['walls'])
                if h and inside(np.array([h[:2]]))[0]: props.append((KIND[c], *h, 0))
                continue
            q = g.centroid; p = np.array([[q.x, q.y]])
            if not inside(p)[0]: continue
            if c in ('power_tower', 'silo', 'storage_tank', 'communication_tower') and shapely.dwithin(a['hard'], shapely.Point(q.x, q.y), 3.2): continue
            if shapely.contains_xy(kerb, q.x, q.y) and c != 'fountain': continue
            # On a roof or in a hall; and over a street, where that runs through the house.
            if not SKOPJE and c in ('fountain', 'artwork', 'monument') and (shapely.contains_xy(kerb, q.x, q.y) or shapely.dwithin(a['walls'], g, 0.1)): continue
            k = self.tree.nearest(q); e = self.edges[k]; s = e.line.project(q); m = e.line.interpolate(s)
            r = min(255, round(np.sqrt(g.area / np.pi) * 4)) if g.geom_type.endswith('Polygon') else 0
            props.append((KIND[c], q.x, q.y, np.arctan2(m.y - q.y, m.x - q.x), r))
        turn = lambda y: int(round(y / (2 * np.pi) * 256)) & 255
        def spread(items, more):
            items = sorted(items, key=lambda q: (int((q[0] - x0) // 32), q[1])); w.vu(len(items)); at = (0, 0)
            for q in items:
                c = put(q[:2]); w.vs(c[0] - at[0]); w.vs(c[1] - at[1]); at = c; more(q)
        spread(trees, lambda q: (w.u8(q[2]), w.u8(q[3])))
        spread(lamps, lambda q: (w.u8(turn(q[2])), w.u8(q[3])))
        spread(cars, lambda q: w.u8(turn(q[2])))
        spread([(p[1], p[2], p[3], p[0], p[4]) for p in props], lambda q: (w.u8(turn(q[2])), w.u8(q[3]), w.u8(q[4])))
        fences = [(k, put(shapely.get_coordinates(q))) for k, q in a['garden']] + [(k, put(p)) for k, p in wires]
        WALL = {'fence': 0, 'wall': 1, 'city_wall': 2, 'retaining_wall': 1, 'hedge': 3}
        for i in self.thing_tree.query(box, predicate='intersects'):
            c, _, g = self.things[i]
            if c not in WALL: continue
            g = shapely.boundary(g) if g.geom_type.endswith('Polygon') else g
            g = shapely.simplify(cut_out(g, a['hard'].buffer(0.3), a['aloft'], a['walls']), 0.3)
            fences += [(WALL[c], put(shapely.get_coordinates(q))) for q in lines(g) if q.length > 2]
        # Rails of steel along the motorway, on both sides of each way, but not across a slip road.
        for e in near:
            if e.number != 0: continue
            for i, j in self.runs(e, False):
                line = shapely.LineString(e.pts[i:j + 1])
                if line.length < 20: continue
                for side in (1, -1):
                    g = shapely.offset_curve(line, side * (e.half + 0.75), join_style='mitre')
                    g = shapely.simplify(cut_out(g, a['hard'].buffer(0.35), a['aloft'], a['walls'].buffer(0.4)), 0.15)
                    fences += [(GUARD, put(shapely.get_coordinates(q))) for q in lines(g) if q.length > 6]
        w.vu(len(fences))
        for k, p in fences: w.u8(k); w.line(p)
        signs = [s for s in self.meet.signs if x0 <= s[0] < X1_ and z0 <= s[1] < Z1_]
        w.vu(len(signs))
        for sx, sz, yaw, kind, half, rows in signs:
            q = put((sx, sz)); w.vs(q[0]); w.vs(q[1]); w.u8(turn(yaw)); w.u8(kind); w.u8(round(half * 8)); w.vu(len(rows))
            for way, text in rows: w.u8(way); w.text(text)

def hash_of(s):
    h = 2166136261
    for c in s.encode(): h = (h ^ c) * 16777619 & 0xffffffff
    return h
