"""What lies between the streets and the houses: gardens with walls round them, places to park, poles and wires."""
import numpy as np, shapely, shapely.ops
from shapely.strtree import STRtree
import houses as H

RAIL, PLASTER, HEDGE, GATE, SIDE, WIRE, DROP = range(5, 12)
CONTAINER, BILLBOARD, KIOSK = 13, 14, 15
BLOCKS = (H.FLATS, H.TOWER, H.WALL)
# How far a garden goes out from the house.
DEEP = 11

def pieces(g):
    if g.is_empty: return []
    parts = shapely.get_parts(shapely.line_merge(g) if g.geom_type == 'MultiLineString' else g)
    return [p for p in parts if p.geom_type == 'LineString' and p.length > 1.2]

def flats(g):
    p = [p for p in shapely.get_parts(shapely.get_parts(g)) if p.geom_type == 'Polygon']
    return shapely.multipolygons(p) if p else shapely.Polygon()

def about(g, h, r=1):
    """The part of a large area that lies round a small one."""
    x0, z0, x1, z1 = h.bounds; return shapely.make_valid(shapely.clip_by_rect(g, x0 - r, z0 - r, x1 + r, z1 + r))

def only(g):
    """The lines out of whatever came of an operation."""
    p = [p for p in shapely.get_parts(g) if p.geom_type == 'LineString']
    return shapely.multilinestrings(p) if p else shapely.MultiLineString()

def gardens(hs, wide, box, ways, walls):
    """The land that goes with each house: nearer to it than to any other, and not a street. By the number of the house."""
    ids = hs.tree.query(wide.buffer(30), predicate='intersects')
    ids = ids[(hs.kind[ids] != H.CANOPY) & (hs.kind[ids] != H.SHED)]
    mine = [i for i in ids if hs.kind[i] == H.HOUSE and shapely.intersects(hs.geo[i], wide)]
    if not mine: return {}
    pts, own = [], []
    for i in ids:
        g = hs.geo[i]; c = shapely.get_coordinates(shapely.segmentize(g.exterior if g.geom_type == 'Polygon' else g.convex_hull.exterior, 4))
        pts.append(c); own.append(np.full(len(c), i))
    pts, own = np.round(np.concatenate(pts) * 4) / 4, np.concatenate(own)
    _, first = np.unique(pts, axis=0, return_index=True); pts, own = pts[first], own[first]
    if len(pts) < 4: return {}
    cells = shapely.get_parts(shapely.voronoi_polygons(shapely.multipoints(pts), extend_to=wide.buffer(60)))
    c, p = STRtree(cells).query(shapely.points(pts), predicate='intersects')[::-1]
    whose = {}
    for a, b in zip(c, p): whose.setdefault(own[b], []).append(cells[a])
    out = {}
    for i in mine:
        if i not in whose: continue
        try: cell = shapely.coverage_union_all(whose[i])
        except shapely.errors.GEOSException: cell = shapely.union_all([q.buffer(0.02) for q in whose[i]])
        g = shapely.intersection(cell, hs.geo[i].buffer(DEEP, join_style='mitre', mitre_limit=1.5), grid_size=1 / 16)
        g = [q for q in shapely.get_parts(g) if q.geom_type == 'Polygon']
        if not g: continue
        g = shapely.multipolygons(g)
        g = shapely.difference(g, flats(about(ways, g)), grid_size=1 / 16)
        parts = [q for q in shapely.get_parts(g) if q.geom_type == 'Polygon' and q.area > 12]
        # What lies beyond the street belongs to nobody.
        parts = [q for q in parts if q.distance(hs.geo[i]) < 0.5]
        if parts: out[i] = max(parts, key=lambda q: q.area)
    return out

def fences(hs, plots, box, ways, walls):
    """Walls and gates along the street, plainer ones between neighbours, and the way in from the gate."""
    if not plots: return [], []
    by = ways.buffer(0.75); shapely.prepare(by); house = walls.buffer(0.35)
    out, drives, sides = [], [], []
    for i, plot in plots.items():
        rim = shapely.boundary(plot); street = flats(about(by, plot))
        sides.append(only(shapely.difference(rim, street, grid_size=1 / 16)))
        if not shapely.contains_xy(box, *hs.xy[i]): continue
        luck = np.random.default_rng(int(hs.seed[i]) * 7919 + int(abs(hs.xy[i, 0]) * 8)).random(4)
        if luck[0] < 0.07: continue
        sort = RAIL if luck[0] < 0.5 else PLASTER if luck[0] < 0.965 else HEDGE
        front = [shapely.simplify(q, 0.3) for q in pieces(shapely.difference(only(shapely.intersection(rim, street, grid_size=1 / 16)), flats(about(house, plot)), grid_size=1 / 16))]
        if not front: continue
        front.sort(key=lambda q: -q.length); best = front[0]
        for k, q in enumerate(front):
            if k or q.length < 6: out.append((sort, q)); continue
            # The gate, in a straight stretch of it.
            c = shapely.get_coordinates(q); d = np.hypot(*np.diff(c, axis=0).T); s = np.r_[0, np.cumsum(d)]; j = int(d.argmax())
            if d[j] < 4.4: out.append((sort, q)); continue
            a = s[j] + 0.4 + luck[1] * (d[j] - 4.2); b = a + 3.4
            cut = lambda u, v: shapely.ops.substring(q, u, v)
            if a > 0.7: out.append((sort, cut(0, a)))
            if q.length - b > 0.7: out.append((sort, cut(b, q.length)))
            gate = cut(a, b); out.append((GATE, gate))
            m = gate.interpolate(1.7); near = shapely.shortest_line(m, hs.geo[i])
            e = shapely.get_coordinates(near); t = e[1] - e[0]; l = np.hypot(*t)
            if l > 0.8:
                t = t / l
                drives.append(shapely.intersection(shapely.LineString([e[0] - t * 0.6, e[1]]).buffer(1.45, cap_style='flat'), plot.buffer(0.7)))
    # Between two gardens there is one fence, not two.
    if sides:
        g = only(shapely.union_all(sides, grid_size=1 / 8))
        g = shapely.difference(only(shapely.intersection(g, box)), house, grid_size=1 / 16)
        for q in pieces(g):
            q = shapely.simplify(q, 0.55)
            if q.length > 2.2: out.append((SIDE, q))
    return out, drives

def bays(city, near, wide, avoid):
    """Cars stand nose to the kerb wherever people live in blocks: what is paved for that, and the cars."""
    hs = city.houses; ids = hs.tree.query(wide.buffer(40), predicate='intersects')
    solid = [hs.geo[i] for i in ids if hs.kind[i] != H.CANOPY]
    big = [hs.geo[i] for i in ids if hs.kind[i] in BLOCKS or hs.kind[i] in (H.OFFICE, H.SHOP) and hs.area[i] > 500]
    if not big: return [], [], []
    high, stop = STRtree(big), STRtree(solid)
    streets = [e for e in near if e.number < 16]; lines = STRtree([e.line for e in streets])
    half = np.array([e.half for e in streets])
    # Boulevards have rows of trees there instead.
    wide_ones = STRtree([e.line.buffer(e.half + 7) for e in streets if e.number < 4])
    paved, cars, trees = [], [], []
    for e in near:
        if e.number not in (4, 5, 6, 7, 8) or e.link or e.number == 4 and e.oneway or e.s[-1] < 26: continue
        luck = np.random.default_rng(int(abs(e.pts[0][0]) * 16) * 31 + int(abs(e.pts[0][1]) * 16)).random(4)
        for n, side in enumerate((1, -1)):
            if luck[n] > (0.8 if e.number > 4 else 0.45): continue
            s = np.arange(9, e.s[-1] - 9, 2.6)
            if len(s) < 4: continue
            at = lambda v: np.c_[np.interp(v, e.s, e.pts[:, 0]), np.interp(v, e.s, e.pts[:, 1])]
            t = at(s + 1.3) - at(s - 1.3); yaw = np.arctan2(t[:, 1], t[:, 0]); u = np.c_[np.cos(yaw), np.sin(yaw)]; v = np.c_[-u[:, 1], u[:, 0]] * side
            m = at(s)
            def rects(lo, hi, w=1.32): return shapely.polygons(np.stack([m + u * -w + v * lo, m + u * w + v * lo, m + u * w + v * hi, m + u * -w + v * hi], 1))
            test = rects(e.half + 0.5, e.half + 6.1)
            ok = np.interp(s, e.s, e.deck.astype(float)) == 0
            ok &= ~np.isin(np.arange(len(s)), stop.query(test, predicate='dwithin', distance=0.7)[0])
            ok &= np.isin(np.arange(len(s)), high.query(test, predicate='dwithin', distance=26)[0])
            i, j = lines.query(test, predicate='dwithin', distance=np.full(len(test), 8.0))
            clash = np.array([streets[b] is not e and test[a].distance(streets[b].line) < half[b] + 0.4 for a, b in zip(i, j)], bool)
            ok[np.unique(i[clash])] = False
            ok[np.unique(wide_ones.query(test, predicate='intersects')[0])] = False
            if avoid is not None: ok &= ~shapely.intersects(avoid, test)
            i = 0
            while i < len(s):
                if not ok[i]: i += 1; continue
                j = i
                while j < len(s) and ok[j]: j += 1
                if j - i >= 4:
                    paved += list(rects(e.half - 0.3, e.half + 5, 1.36)[i:j])
                    rng = np.random.default_rng(int(m[i][0] * 4) & 0xffffff)
                    trees += [(*(m[k] + v[k] * (e.half + 6.5)), 1, int(rng.integers(130, 200))) for k in range(i + 1, j, 3)]
                    for k in range(i, j):
                        if rng.random() < 0.84:
                            cars.append((m[k] + v[k] * (e.half + 2.75 + rng.random() * 0.3), np.arctan2(v[k][1], v[k][0]) + np.pi * (rng.random() < 0.3)))
                i = j
    return paved, cars, trees

def poles(city, near, box, free):
    """Along the lanes the wires go from pole to pole, with a lamp on each of them."""
    hs = city.houses; out, wires = [], []
    for e in near:
        if e.number not in (5, 6, 7) or e.link or e.s[-1] < 34: continue
        mid = e.line.interpolate(0.5, normalized=True)
        if np.hypot(mid.x, mid.y) < 1050: continue
        luck = np.random.default_rng(int(abs(e.pts[0][0]) * 16) * 17 + int(abs(e.pts[-1][1]) * 16)).random(2)
        if luck[0] > 0.86: continue
        ids = hs.tree.query(e.line, predicate='dwithin', distance=26)
        if not len(ids) or np.mean(hs.kind[ids] == H.HOUSE) < 0.45: continue
        n = max(1, round((e.s[-1] - 10) / 31)); s = np.linspace(5, e.s[-1] - 5, n + 1); side = 1 if luck[1] < 0.5 else -1
        s = s[np.interp(s, e.s, e.deck.astype(float)) == 0]
        at = lambda v: np.c_[np.interp(v, e.s, e.pts[:, 0]), np.interp(v, e.s, e.pts[:, 1])]
        t = at(s + 1) - at(s - 1); yaw = np.arctan2(t[:, 1], t[:, 0])
        p = at(s) + np.c_[-np.sin(yaw), np.cos(yaw)] * side * (e.half + (0.95 if e.number < 7 else 0.55))
        ok = free(p); p, yaw = p[ok], yaw[ok]
        inside = shapely.contains_xy(box, p[:, 0], p[:, 1])
        out += [(*q, y - side * np.pi / 2, 2) for q, y in zip(p[inside], yaw[inside])]
        if len(p) > 1 and shapely.contains_xy(box, mid.x, mid.y): wires.append((WIRE, p))
        # And to a house from each of them.
        for q in p[inside]:
            c = shapely.Point(q); i = hs.tree.query_nearest(c, max_distance=22)
            if len(i) and hs.kind[i[0]] == H.HOUSE and hs.top[i[0]] > 4:
                wires.append((DROP, np.array([q, shapely.get_coordinates(shapely.shortest_line(c, hs.geo[i[0]]))[1]])))
    return out, wires

def clutter(city, near, box, free, stops):
    """Containers for rubbish, boards with posters, and kiosks by the bus stops."""
    out, views = [], []
    inside = lambda p: shapely.contains_xy(box, *p)
    for e in near:
        luck = np.random.default_rng(int(abs(e.pts[0][0]) * 16) * 13 + int(abs(e.pts[-1][1]) * 16) + 5).random(3)
        at = lambda v: np.array([np.interp(v, e.s, e.pts[:, 0]), np.interp(v, e.s, e.pts[:, 1])])
        def beside(s, lat):
            t = at(s + 1) - at(s - 1); t = t / (np.hypot(*t) + 1e-9); return at(s) + np.array([-t[1], t[0]]) * lat, np.arctan2(t[1], t[0]), t
        if e.number in (5, 6, 7) and e.s[-1] > 50 and luck[0] < 0.6:
            for s in np.arange(18 + luck[1] * 20, e.s[-1] - 12, 120):
                side = 1 if luck[2] < 0.5 else -1
                p, yaw, t = beside(s, side * (e.half + 0.85))
                for k in range(2 + int(luck[1] * 2.4)):
                    q = p + t * k * 1.55
                    if inside(q) and free(q[None])[0]: out.append((CONTAINER, *q, yaw + (side > 0) * np.pi, 0))
        if e.number in (1, 2, 3, 4) and e.s[-1] > 90 and not e.link:
            for s in np.arange(60 + luck[1] * 90, e.s[-1] - 30, 210):
                p, yaw, t = beside(s, e.half + 6.5)
                if not inside(p) or np.interp(s, e.s, e.deck.astype(float)) > 0: continue
                foot = np.array([p + np.array([-t[1], t[0]]) * k for k in (-2.4, 0, 2.4)])
                if not free(foot, 0.7).all(): continue
                out.append((BILLBOARD, *p, yaw, 0))
                a = p - t * 45; views.append(shapely.LineString([a - np.array([-t[1], t[0]]) * 5, p]).buffer(2.6))
    for x, z, a in stops:
        t = np.array([-np.sin(a), np.cos(a)])
        for d in (6.6, -6.6):
            q = np.array([x, z]) + t * d - np.array([np.cos(a), np.sin(a)]) * 0.5
            if inside(q) and free(q[None], 1.7)[0]: out.append((KIOSK, *q, a, 0)); break
    return out, views
