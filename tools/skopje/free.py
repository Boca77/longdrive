"""
Frees the last lanes that something stood in, in the finished files in `public/skopje`: seams of bare ground between a road
and the car park behind it, bridges that begin higher or lower than the street that leads up to them or hang too low over
another, cars and lamps in a lane, and alleys that ended inside of a house. `roads.mjs` found them, and finds nothing after it.
Does nothing the second time.
    python tools/skopje/free.py
"""
import collections, math
import numpy as np, shapely
from shapely import LineString, Point, Polygon, STRtree
from shapely.ops import substring
from sheets import City, NX, NZ, Sheet, TILE, UNIT, X0, X1, Z0, Z1, load, save, take_heights

ROAD, WALK, LOT, DIRT, VERGE, PATH, PLAZA, BALLAST = 1, 2, 4, 5, 6, 7, 3, 8
# Half of what a car needs.
HALF = 0.95
WIDE = 1 << 20

class Town:
    def __init__(self):
        self.city = City(); self.high = take_heights(load('city.sk'))[0].reshape(NZ, NX).astype(float) / 32
        self.count = collections.Counter(); self.sheets = {}; self.tiles = {}; self.changed = set()
        self.arms = collections.Counter(n for e in self.city.edges if e['way'] <= 8 for n in (e['a'], e['b']))
    # --- The ground, as lie.ts has it ---
    def land(self, x, z):
        u, v = (x - X0) / 8, (z - Z0) / 8; i, j = math.floor(u + .5), math.floor(v + .5); s, t = u - i, v - j
        w = lambda q: np.array([.5 * (.5 - q) ** 2, .75 - q * q, .5 * (.5 + q) ** 2])
        return float(w(t) @ self.high[np.clip([j - 1, j, j + 1], 0, NZ - 1)][:, np.clip([i - 1, i, i + 1], 0, NX - 1)] @ w(s))
    def street(self, x, z): return self.land(x, z) + 0.05
    # --- Streets: x, z and the height of the deck, or not a number ---
    def take(self, i):
        e = self.city.edges[i]; p = np.asarray(e['line'], float) / UNIT + (X0, Z0)
        return np.column_stack([p, [(v - 1) / 32 if v else np.nan for v in e['deck']] if e['deck'] else np.full(len(p), np.nan)])
    def give(self, i, q):
        e = self.city.edges[i]; line = np.round((q[:, :2] - (X0, Z0)) * UNIT).astype(int); keep = [0] + [k for k in range(1, len(q)) if (line[k] != line[k - 1]).any()]
        if keep[-1] != len(q) - 1: keep[-1] = len(q) - 1
        line, h = line[keep], q[keep, 2]
        for n, k in ((e['a'], 0), (e['b'], -1)):
            if (line[k] != e['line'][k]).any():
                assert self.arms[n] == 1, 'only the end of a blind alley may move'
                self.city.nodes[n] = (int(line[k][0]), int(line[k][1]), self.city.nodes[n][2])
        e['line'] = line
        if np.isnan(h).all(): e['deck'] = None; e['flags'] &= ~4
        else: e['deck'] = [0 if np.isnan(v) else round(v * 32) + 1 for v in h]; e['flags'] |= 4
    def tile(self, x, z):
        k = int((x - X0) // TILE), int((z - Z0) // TILE)
        if k not in self.tiles:
            s = k[0] // 2, k[1] // 2; self.sheets.setdefault(s, Sheet(*s)); self.tiles[k] = self.sheets[s].tile(*k)
        return k, self.tiles[k]
    def save(self):
        for k in self.changed: s = self.sheets[k[0] // 2, k[1] // 2]; s.put(*k, self.tiles[k])
        for s in {(k[0] // 2, k[1] // 2) for k in self.changed}: save(self.sheets[s].name, self.sheets[s].bytes())
        save('city.sk', self.city.bytes())

def along(q): return np.concatenate([[0], np.hypot(*np.diff(q[:, :2], axis=0).T).cumsum()])

def cut(q, at):
    """The same line with points at those distances from its start as well."""
    s = along(q); at = sorted(set(np.concatenate([s, [a for a in at if 0 < a < s[-1] and np.abs(s - a).min() > 0.4]]))); out = []
    for a in at:
        k = min(int(np.searchsorted(s, a, 'right')) - 1, len(q) - 2); t = (a - s[k]) / (s[k + 1] - s[k] or 1); p = q[k] + (q[k + 1] - q[k]) * t
        out.append(q[k] if t == 0 else q[k + 1] if t == 1 else p)
    return np.array(out)

ease = lambda t: (lambda u: u * u * (3 - 2 * u))(np.clip(t, 0, 1))

def where(town, x, z, name=None):
    """The street that is nearest to a place, and how far along that is; numbers change, places do not."""
    p = Point(x, z); best = None
    for i in town.near.query(p, predicate='dwithin', distance=6):
        e = town.city.edges[i]
        if name is not None and i != name and e['way'] > 8: continue
        d = town.lines[i].distance(p)
        if best is None or d < best[0]: best = d, int(i), town.lines[i].project(p)
    return best[1], best[2]

def ends(town):
    """A bridge begins as high as the street that leads up to it."""
    up = collections.defaultdict(set)
    for i, e in enumerate(town.city.edges):
        if e['deck'] and e['way'] <= 8:
            if e['deck'][0] and e['deck'][1]: up[e['a']].add(i)
            if e['deck'][-1] and e['deck'][-2]: up[e['b']].add(i)
    for i, e in enumerate(town.city.edges):
        d = e['deck']
        if not d or e['way'] > 8 or len(d) < 3: continue
        for k in range(len(d)):
            if not d[k]: continue
            first, last = k == 0, k == len(d) - 1; n = e['a'] if first else e['b']
            free = up[n] == {i} and town.arms[n] > 1 if first or last else not d[k - 1] or not d[k + 1]
            if not free or (not first and not last and not d[k - 1] and not d[k + 1]): continue
            x, z = e['line'][k] / UNIT + (X0, Z0); by = town.street(x, z) - (d[k] - 1) / 32
            if 0.09 < abs(by) < 0.6: d[k] = round(town.street(x, z) * 32) + 1; town.count['ends of bridges'] += 1

def lift(town, i, s0, more, far, on=None):
    """Raises a bridge above a place, and lets it down again little by little to both sides."""
    on = on or far
    q = town.take(i); q = cut(q, np.arange(s0 - far, s0 + far + 1, 8)); s = along(q)
    for k in range(len(q)):
        w = 1 - ease((abs(s[k] - s0) - 9) / ((far if s[k] < s0 else on) - 9))
        if w > 0: q[k, 2] = (town.street(*q[k, :2]) if np.isnan(q[k, 2]) else q[k, 2]) + more * w
    town.give(i, q); town.count['raised'] += 1

def shift(town, i, s0, s1, by, soft=9):
    """Moves a stretch of a street to its right, or to its left if that is less than nothing."""
    q = cut(town.take(i), np.arange(max(0.6, s0 - soft), s1 + soft + 1, 3)); s = along(q); d = np.gradient(q[:, :2], axis=0); d /= np.hypot(*d.T)[:, None] + 1e-9
    w = ease((s - s0 + soft) / soft) * ease((s1 + soft - s) / soft); w[0] = w[-1] = 0
    q[:, :2] += np.column_stack([-d[:, 1], d[:, 0]]) * (by * w)[:, None]; town.give(i, q); town.count['moved aside'] += 1

def slope(town, i, heights):
    """Lays a street on a ramp: how high it is at some distances from its start, and None where it is on the ground."""
    q = cut(town.take(i), [s for s, _ in heights]); s = along(q)
    for a, h in heights:
        k = int(np.abs(s - a).argmin()); q[k, 2] = np.nan if h is None else town.street(*q[k, :2]) if h == 'ground' else h
    lo, hi = heights[0][0], heights[-1][0]; known = [(a, q[int(np.abs(s - a).argmin()), 2]) for a, h in heights if h is not None]
    for k in range(len(q)):
        if lo < s[k] < hi: q[k, 2] = np.interp(s[k], *zip(*known))
    town.give(i, q); town.count['ramps'] += 1

def trim(town, i, start=0, end=0):
    """Ends a blind alley a little earlier."""
    q = town.take(i); l = LineString(q[:, :2]); q = cut(q, [start, l.length - end]); s = along(q); town.give(i, q[(s >= start - 0.41) & (s <= l.length - end + 0.41)]); town.count['alleys'] += 1

def lanes(e):
    """How far to the right of its middle one drives, both ways, as `latsOf` in streets.ts has it."""
    w = e['width'] / 10; n, m = (max(1, v) for v in (e['lanes'] >> 4, e['lanes'] & 15))
    if e['flags'] & 1: return [(k - (n - 1) / 2) * ((w - 0.8) / n if n > 1 else 0) for k in range(n)]
    def way(n, o):
        if n != o: return [((o - n) / 2 + k + 0.5) * (w - 0.9) / (n + o) for k in range(n)]
        return [(k + 0.5) * (w / 2 - (0.4 if n > 1 else 0)) / n - (0.12 if n == 1 and w < 7 else 0) for k in range(n)]
    # On narrow ones the sweep keeps to the middle.
    return way(n, m) + [-v for v in way(m, n)] + ([0] if e['way'] == 8 or w < 4.4 else [])

def seams(town):
    """Paves the bare ground, less than a car is long, that lies across a lane."""
    by = collections.defaultdict(list)
    for e in town.city.edges:
        if e['way'] > 8 or len(e['line']) < 2: continue
        p = np.asarray(e['line'], float) / UNIT + (X0, Z0); d = e['deck'] or [0] * len(p); k = 0
        while k < len(p) - 1:
            if d[k] and d[k + 1]: k += 1; continue
            j = k + 1
            while j < len(p) - 1 and not (d[j] and d[j + 1]): j += 1
            l = LineString(p[k:j + 1]); k = j
            if l.length < 1: continue
            at = shapely.get_coordinates(shapely.line_interpolate_point(l, np.arange(0, l.length, 0.2))); u = np.gradient(at, axis=0); u /= np.hypot(*u.T)[:, None] + 1e-9
            for lat in lanes(e):
                # The game asks for the middle of the cell of half a metre that one is in.
                c = (at + np.column_stack([-u[:, 1], u[:, 0]]) * lat - (X0, Z0)) * 2; c = np.floor(np.concatenate([c + (a, b) for a in (-.25, .25) for b in (-.25, .25)])).astype(int)
                c = np.unique(c[:, 0] * WIDE + c[:, 1]); t = c // WIDE // (TILE * 2) * WIDE + c % WIDE // (TILE * 2)
                for v in np.unique(t).tolist(): by[v // WIDE, v % WIDE].append((c[t == v], e['way'], e['flags']))
    for (tx, tz), many in by.items():
        if not (0 <= tx < (X1 - X0) // TILE and 0 <= tz < (Z1 - Z0) // TILE): continue
        _, t = town.tile(X0 + (tx + .5) * TILE, Z0 + (tz + .5) * TILE); o = (t.x0, t.z0); whole = shapely.box(*o, o[0] + TILE, o[1] + TILE)
        solid = [Polygon(r[0] / UNIT + o, [h / UNIT + o for h in r[1:] if len(h) > 2]) for kind, r in t.surfaces if kind and kind != 9 and len(r[0]) > 2]
        if not solid: continue
        solid = [g if g.is_valid else g.buffer(0) for g in solid]; shapely.prepare(solid); sort = {}
        for c, way, flags in sorted(many, key=lambda m: (-m[1], -m[2])): sort.update(dict.fromkeys(c.tolist(), (way, flags)))
        cells = np.array(list(sort)); cells = np.column_stack([cells // WIDE, cells % WIDE]); at = cells / 2 + 0.25 + (X0, Z0); points = shapely.points(at); bare = np.ones(len(cells), bool)
        # What lies right on the rim counts as bare, for so it does in tile.ts.
        for g in solid: b = g.bounds; k = np.flatnonzero(bare & (at[:, 0] >= b[0]) & (at[:, 0] <= b[2]) & (at[:, 1] >= b[1]) & (at[:, 1] <= b[3])); bare[k[shapely.contains_xy(g, at[k])]] = False
        if not bare.any(): continue
        holes = shapely.union_all([p.buffer(0.55, cap_style='square') for p in points[bare]]); where_ = STRtree(points[bare]); kinds = [sort[a * WIDE + c] for a, c in cells[bare].tolist()]
        for h in getattr(holes, 'geoms', [holes]):
            if math.dist(h.bounds[:2], h.bounds[2:]) > 25: continue
            way, flags = min(kinds[k] for k in where_.query(h, predicate='intersects')); pave(town, h.intersection(whole), DIRT if flags & 8 else ROAD if way < 8 else LOT, 'seams')

def pave(town, g, kind, what):
    """Puts a surface below all that is there."""
    for p in getattr(g, 'geoms', [g]):
        if p.geom_type != 'Polygon' or p.area < 0.05: continue
        c = p.representative_point(); k, t = town.tile(c.x, c.y); ring = np.round((np.asarray(p.exterior.coords)[:-1] - (t.x0, t.z0)) * UNIT).astype(int)
        t.surfaces.insert(0, (kind, [ring])); town.changed.add(k); town.count[what] += 1

def carve(town, g, kinds):
    """Takes kerbs and grass from where one drives."""
    for x, z in {(int((x - X0) // TILE), int((z - Z0) // TILE)) for x, z in shapely.get_coordinates(g)}:
        k, t = town.tile(X0 + (x + .5) * TILE, Z0 + (z + .5) * TILE); o = (t.x0, t.z0); out = []
        for kind, rings in t.surfaces:
            p = Polygon(rings[0] / UNIT + o, [r / UNIT + o for r in rings[1:] if len(r) > 2]).buffer(0) if kind in kinds and len(rings[0]) > 2 else None
            if p is None or p.intersection(g).area < 0.01: out.append((kind, rings)); continue
            q = p.difference(g); town.changed.add(k); town.count['kerbs'] += 1
            for r in getattr(q, 'geoms', [q]):
                if r.geom_type == 'Polygon' and r.area > 0.5: out.append((kind, [np.round((np.asarray(c.coords)[:-1] - o) * UNIT).astype(int) for c in (r.exterior, *r.interiors)]))
        t.surfaces = out

# What stands in a lane: which list it is in, where, how wide half of it is, and how far from the middle of the street that lane is.
OBJECTS = [('cars', -8376.875, -1055, .84, 1.38), ('cars', -8389, -1056.875, .84, 1.38), ('lamps', -8394.3125, -1057.8125, .13, 1.38), ('things', -6773.9375, -3524.875, .68, 1.13),
           ('cars', -3730.875, -2134.75, .84, 1.13), ('lamps', 279.6875, 302.0625, .13, 0), ('cars', 1397.5, -260.1875, .84, 1.5), ('lamps', 4430.625, -517.1875, .13, 0),
           ('lamps', 5026.6875, 5421.6875, .13, 0), ('things', 12789, -15881.4375, .68, 1.38), ('cars', 7903.5, 7570, .84, 1.38)]

def aside(town):
    for name, x, z, half, lat in OBJECTS:
        k, t = town.tile(x, z); many = getattr(t, name); at = lambda q: (q[0] / UNIT + t.x0, q[1] / UNIT + t.z0); n = next((n for n, q in enumerate(many) if math.dist(at(q), (x, z)) < 0.1), None)
        if n is None: print('not there:', name, x, z); continue
        i, s = where(town, x, z); l = town.lines[i]; m = np.array(l.interpolate(s).coords[0]); a, b = (np.array(l.interpolate(v).coords[0]) for v in (max(0, s - 1), s + 1)); d = (b - a) / math.dist(a, b); u = np.array([-d[1], d[0]])
        u *= 1 if (np.array([x, z]) - m) @ u >= 0 else -1; p = m + u * (lat + HALF + half + 0.2); g = Point(p).buffer(half + 0.1)
        blocked = any(Polygon(h[-1][0] / UNIT + (t.x0, t.z0)).buffer(0).intersects(g) for h in t.houses if len(h[-1][0]) > 2) or town.tile(*p)[0] != k or any(j != i and town.city.edges[j]['way'] <= 8 and town.lines[j].distance(Point(p)) < HALF + half for j in town.near.query(g.buffer(3)))
        if blocked: many.pop(n); town.count[name + ' gone'] += 1
        else: many[n] = (*(int(v) for v in np.round((p - (t.x0, t.z0)) * UNIT)), *many[n][2:]); town.count[name + ' aside'] += 1
        town.changed.add(k)

def right(town, i, s, x, z):
    """1 where a direction points to the right of a street, and -1 where to its left."""
    a, b = (np.array(town.lines[i].interpolate(v).coords[0]) for v in (s - 1, s + 1)); d = b - a
    return 1 if -d[1] * x + d[0] * z > 0 else -1

def hollows(town):
    """Where two bridges of a street follow one another, the street between them lies on the ground."""
    for i, e in enumerate(town.city.edges):
        if not e['deck'] or e['way'] > 8: continue
        q = town.take(i); s = along(q); found = []
        for k in range(len(q) - 1):
            if s[k + 1] - s[k] < 24 or np.isnan(q[k, 2] + q[k + 1, 2]) or max(abs(q[j, 2] - town.street(*q[j, :2])) for j in (k, k + 1)) > 0.2: continue
            if max(abs(q[k, 2] + (q[k + 1, 2] - q[k, 2]) * t - town.street(*(q[k, :2] + (q[k + 1, :2] - q[k, :2]) * t))) for t in np.linspace(0, 1, 9)) < 1.5: found.append((s[k], s[k + 1]))
        for a, b in found: q = cut(q, np.arange(a + 4, b - 2, 4))
        if not found: continue
        u = along(q)
        for k in range(len(q)):
            if any(a + 0.5 < u[k] < b - 0.5 for a, b in found): q[k, 2] = town.street(*q[k, :2])
        town.give(i, q); town.count['between bridges'] += len(found)

def jumps(town):
    """Two points of a bridge that all but touch may not differ much in height."""
    for i, e in enumerate(town.city.edges):
        if not e['deck'] or e['way'] > 8: continue
        q = town.take(i); s = along(q); bad = [k for k in range(1, len(q) - 1) if s[k] - s[k - 1] < 1.2 and abs(q[k, 2] - q[k - 1, 2]) > max(0.1, (s[k] - s[k - 1]) * 0.2)]
        if bad: town.give(i, np.delete(q, bad, 0)); town.count['steps in bridges'] += len(bad)

def match(town, i, j, s0, soft=25):
    """From some place on a slip road is as high as the bridge that it runs into."""
    q = town.take(i); s = along(q); m = town.take(j); l = LineString(m[:, :2]); u = along(m)
    want = lambda p: np.interp(l.project(Point(p)), u, m[:, 2]); by = want(LineString(q[:, :2]).interpolate(s0)) - np.interp(s0, s, q[:, 2])
    for k in range(len(q)): q[k, 2] = want(q[k, :2]) if s[k] >= s0 else q[k, 2] + by * ease((s[k] - s0 + soft) / soft)
    town.give(i, q); town.count['ramps'] += 1

def corridor(town, i, s0, s1, wide): return substring(LineString(town.take(i)[:, :2]), s0, s1).buffer(wide, cap_style='flat')

def main():
    town = Town(); edges = town.city.edges
    _, t = town.tile(*OBJECTS[0][1:3])
    if not any(math.dist((x / UNIT + t.x0, z / UNIT + t.z0), OBJECTS[0][1:3]) < 0.1 for x, z, *_ in t.cars): print('done before'); return
    town.lines = [LineString(town.take(i)[:, :2]) for i in range(len(edges))]; town.near = STRtree(town.lines)
    for i, x, z in PLACES: assert town.lines[i].distance(Point(x, z)) < 8, f'street {i} is no longer at {x}, {z}'
    aside(town)
    # Alleys that end in a fountain, a house, and the wall of a mall.
    trim(town, 13976, end=12); trim(town, 35808, end=1.2); trim(town, 26393, start=1.4)
    # Along the wall of the railway, beside a house, and below the motorway.
    for i, s0, s1, by, x, z, wide in ((13624, 225, 250, 0.95, 0, -1, 2.1), (18766, 24, 36, 0.55, 0, 1, 1.9), (38043, 33, 100, 3, 0, -1, 2.3)):
        shift(town, i, s0, s1, by * right(town, i, s0, x, z)); pave(town, corridor(town, i, s0 - 9, s1 + 9, wide), LOT, 'alleys paved')
    hollows(town); jumps(town); ends(town)
    match(town, 150, 9, 276); slope(town, 149, [(748.94, 76.25), (759.43, 76.19)])
    slope(town, 9118, [(8, 'ground'), (14.21, 54.28), (16.3, 54.31)]); slope(town, 15816, [(38, 'ground'), (49.86, 'ground')]); slope(town, 15812, [(3, 'ground'), (12.7, 'ground')])
    slope(town, 21255, [(0, 52.81), (8, 'ground')]); slope(town, 21247, [(16, 'ground'), (19.3, 51.12), (23.6, 51.13)])
    # Room for a van below.
    lift(town, 21258, 20, 0.15, 16); lift(town, 36850, 146, 0.2, 24); lift(town, 36794, 3068, 1.05, 44, 56); lift(town, 36, 127, 0.35, 40); lift(town, 39202, 690, 0.95, 45); lift(town, 36944, 9135, 1.2, 70); lift(town, 38084, 365, 1.3, 70, 30)
    # The tip of an island in the crossing of 11 Oktomvri, and a street that was cut off where the map used to end.
    tip = shapely.union_all([town.lines[i].offset_curve(v) for i in (16998, 17000) for v in lanes(edges[i])]).buffer(1.3) & Point(32, 471).buffer(7)
    carve(town, tip, (VERGE, WALK)); pave(town, tip, ROAD, 'crossings')
    pave(town, town.lines[35540].buffer(6.3) & shapely.box(9216, 3900, 9240, 3960), ROAD, 'crossings')
    seams(town); town.save(); print(dict(town.count))

# Where the streets are that are corrected by their number.
PLACES = [(13976, -524.4, -165), (35808, -8186, -1119), (26393, 2800.6, 1245), (13624, -429, -3368), (18766, 505, -815), (38043, -15118.9, 2049.6), (150, -9087, -1290), (9, -9087, -1290), (149, -9357, -943), (9118, -2145.8, -1758.4),
          (15816, -115, -250), (15812, -115, -250), (21255, 1210, -305), (21247, 1192, -322), (21258, 1224, -290), (36850, 1224, -286), (36794, -8979, -1414), (39202, -11116, -17512), (36944, -15142, 2070), (38084, -15138, 2060), (35540, 9216, 3930), (16998, 32, 472), (17000, 32, 472), (36, -8964, -1407.5)]

if __name__ == '__main__': main()
