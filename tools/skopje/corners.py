"""Puts right what lies about a few places that are built by hand, after photographs taken from the street: the yards,
bays, paint, trees and lamps round them. Runs last, on what `boulevards.py` leaves, and only once."""
import math
import numpy as np, shapely
from shapely import LineString, Point, Polygon
from sheets import Sheet, TILE, UNIT, X0, Z0, save

ROAD, WALK, PLAZA, LOT, DIRT, VERGE, PATH = range(1, 8)
SOLID, ZEBRA, YELLOW, DASHES, BAY, BIKES = 2, 4, 7, 9, 12, 13
HOUSE, FLATS, TOWER, OFFICE, PUBLIC, WORKS, SHOP, SCHOOL, SHED = 0, 1, 2, 3, 4, 5, 6, 10, 11
PLANE, BUSH, COLUMN, FIR = 10, 12, 14, 15
ARM, TWIN = 4, 5
KIOSK, STOP, BOLLARD = 15, 2, 7
FLAT, HIP, GABLE = 0, 1, 2
RED, BROWN, WHITE, PALE, DARK = 1, 2, 3, 4, 5
NAMED = 32

solid = lambda g: shapely.union_all([p for p in shapely.get_parts(shapely.get_parts(shapely.make_valid(g))) if p.geom_type == 'Polygon'])
flat = lambda g, least=0.3: [p for p in shapely.get_parts(shapely.get_parts(g)) if p.geom_type == 'Polygon' and p.area > least]
turn = lambda degrees: round(degrees / 360 * 256) % 256

class Ground:
    """All squares together, opened when something is asked of them."""
    def __init__(self): self.sheets, self.tiles = {}, {}
    def tile(self, tx, tz):
        if (tx, tz) not in self.tiles:
            s = self.sheets.setdefault((tx // 2, tz // 2), Sheet(tx // 2, tz // 2)); self.tiles[tx, tz] = s.tile(tx, tz)
        return self.tiles[tx, tz]
    def at(self, x, z): return self.tile(int((x - X0) // TILE), int((z - Z0) // TILE))
    def over(self, g):
        x0, z0, x1, z1 = g.bounds
        return [self.tile(tx, tz) for tx in range(int((x0 - X0) // TILE), int((x1 - X0) // TILE) + 1) for tz in range(int((z0 - Z0) // TILE), int((z1 - Z0) // TILE) + 1)]
    @staticmethod
    def back(t, p): return np.round((np.asarray(p, float) - (t.x0, t.z0)) * UNIT).astype(int)
    @staticmethod
    def out(t, q): return np.asarray(q, float) / UNIT + (t.x0, t.z0)
    def close(self):
        for (tx, tz), t in self.tiles.items(): self.sheets[tx // 2, tz // 2].put(tx, tz, t)
        for s in self.sheets.values(): save(s.name, s.bytes())
        print('files', len(self.sheets))
    # What lies on the ground, and what stands on it.
    def lay(self, kind, points, spare=()):
        """Paves a piece, and takes it away from all that lay there, but for the kinds in `spare`, which it goes round."""
        g = points if hasattr(points, 'area') else solid(Polygon(points))
        for t in self.over(g):
            box = shapely.box(t.x0, t.z0, t.x0 + TILE, t.z0 + TILE); mine = solid(g & box); kept, rings = [], lambda p: [self.back(t, r.coords)[:-1] for r in (p.exterior, *p.interiors)]
            shape = [solid(Polygon(self.out(t, rs[0]), [self.out(t, q) for q in rs[1:] if len(q) > 2])) if len(rs[0]) > 2 else None for _, rs in t.surfaces]
            for (k, _), s in zip(t.surfaces, shape):
                if k in spare and s is not None: mine = solid(mine - s)
            for (k, rs), s in zip(t.surfaces, shape):
                if s is None or k in spare or not s.intersects(mine): kept.append((k, rs)); continue
                if k == kind: mine = solid(mine | s); continue
                kept += [(k, rings(p)) for p in flat(shapely.set_precision(solid(s - mine), 1 / UNIT))]
            t.surfaces = sorted(kept + [(kind, rings(p)) for p in flat(shapely.set_precision(mine, 1 / UNIT))], key=lambda q: q[0])
    def put(self, name, x, z, *more):
        t = self.at(x, z); getattr(t, name).append((*map(int, self.back(t, (x, z))), *more))
    def road(self, x, z, near=0.4):
        t, p = self.at(x, z), Point(x, z); return any(k == ROAD and len(rs[0]) > 2 and solid(Polygon(self.out(t, rs[0]), [self.out(t, q) for q in rs[1:] if len(q) > 2])).distance(p) < near for k, rs in t.surfaces)
    def tree(self, x, z, kind, tall): self.put('trees', x, z, kind, min(255, round(tall * 9)))
    def paint(self, kind, *points): t = self.at(*np.mean(points, 0)); t.stripes.append((kind, self.back(t, points)))
    def clear(self, points, *names, kinds=None):
        """Takes away what stands within an outline."""
        g = points if hasattr(points, 'area') else Polygon(points); shapely.prepare(g)
        for t in self.over(g):
            for n in names: setattr(t, n, [q for q in getattr(t, n) if not (g.contains(Point(self.out(t, q[:2]))) and (kinds is None or q[2] in kinds or n == 'things' and q[3] in kinds))])
    def unpaint(self, points, *kinds):
        g = points if hasattr(points, 'area') else Polygon(points)
        for t in self.over(g): t.stripes = [(k, q) for k, q in t.stripes if not (k in kinds and len(q) > 1 and g.contains(LineString(self.out(t, q)).interpolate(0.5, normalized=True)))]
    def unfence(self, points):
        g = points if hasattr(points, 'area') else Polygon(points)
        for t in self.over(g): t.fences = [(k, q) for k, q in t.fences if len(q) < 2 or not g.intersects(LineString(self.out(t, q)))]
    def house(self, x, z, **new):
        """Changes the house that stands at a place."""
        t = self.at(x, z); near = min(range(len(t.houses)), key=lambda i: Polygon(self.out(t, t.houses[i][-1][0])).distance(Point(x, z)) if len(t.houses[i][-1][0]) > 2 else 1e9)
        assert Polygon(self.out(t, t.houses[near][-1][0])).distance(Point(x, z)) < 3, f'no house at {x}, {z}'
        kind, roof, top, seed, mark, name, rings = t.houses[near]; name = new.get('name', name)
        if 'shape' in new or 'tint' in new: roof = new.get('shape', roof & 3) | new.get('tint', roof >> 2 & 7) << 2
        roof = roof & ~NAMED | (NAMED if name else 0)
        if 'ring' in new: rings = [self.back(t, new['ring'])]
        t.houses[near] = (new.get('kind', kind), roof, round(new['top'] * 10) if 'top' in new else top, seed, new.get('mark', mark), name, rings)
    def raze(self, x, z):
        t = self.at(x, z); t.houses = [h for h in t.houses if len(h[-1][0]) < 3 or not Polygon(self.out(t, h[-1][0])).contains(Point(x, z))]
    def build(self, ring, kind, top, shape=FLAT, tint=0, mark=0, name='', seed=77):
        t = self.at(*np.mean(ring, 0)); t.houses.append((kind, shape | tint << 2 | (NAMED if name else 0), round(top * 10), seed, mark, name, [self.back(t, ring)]))

    def bikes(self, *spots):
        """A red strip for bicycles beside each of the zebras that are nearest to some places."""
        for x, z in spots:
            best = min(((LineString(self.out(t, q)).distance(Point(x, z)), self.out(t, q)) for t in self.over(Point(x, z).buffer(9)) for k, q in t.stripes if k == ZEBRA and len(q) == 2), key=lambda b: b[0])
            assert best[0] < 6, f'no zebra at {x}, {z}'
            (ax, az), (bx, bz) = best[1]; l = math.hypot(bx - ax, bz - az); ox, oz = (bz - az) / l * 3.42, -(bx - ax) / l * 3.42; self.paint(BIKES, (ax + ox, az + oz), (bx + ox, bz + oz))

class Line:
    """Along a street: so far on, and so far to the right of it."""
    def __init__(self, *points): self.line = LineString(points)
    def at(self, s, v=0.0):
        a, b = (np.array(self.line.interpolate(k).coords[0]) for k in (max(0, s - 1), min(self.line.length, s + 1))); d = (b - a) / np.hypot(*(b - a)); p = np.array(self.line.interpolate(s).coords[0]) + (s - min(max(s, 0), self.line.length)) * d
        return tuple(p + v * np.array([-d[1], d[0]]))
    def along(self, x, z): return self.line.project(Point(x, z))
    def heading(self, s): a, b = self.at(s - 1), self.at(s + 1); return math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
    def strip(self, s0, s1, v0, v1, step=8.0):
        s = np.linspace(s0, s1, max(2, round((s1 - s0) / step) + 1)); f = lambda v, k: v(k) if callable(v) else v
        return [self.at(k, f(v0, k)) for k in s] + [self.at(k, f(v1, k)) for k in s[::-1]]

def bay(g, way, edge, s, walk=2.2, deep=3.0, half=16.0, slope=12.0):
    """A bay where buses stop, with its paint; `edge` is how far right of the line the kerb was."""
    wide = lambda k, more=0.0: edge + more + deep * min(1, max(0, (half + slope - abs(k - s)) / slope))
    whole = way.strip(s - half - slope, s + half + slope, edge - 0.4, wide, 2)
    path = way.strip(s - half - slope, s + half + slope, wide, lambda k: wide(k, walk), 2)
    g.lay(WALK, path, spare=(ROAD,)); g.lay(ROAD, whole)
    for n in ('trees', 'lamps', 'cars', 'things'): g.clear(way.strip(s - half - slope, s + half + slope, edge - 0.6, lambda k: wide(k, 0.35), 2), n)
    g.unfence(way.strip(s - half - slope, s + half + slope, edge - 0.6, lambda k: wide(k, walk), 2))
    g.unpaint(way.strip(s - half - slope, s + half + slope, edge - 1.4, wide, 2), 6, 7)
    g.paint(DASHES, way.at(s - half, edge + 0.1), way.at(s + half, edge + 0.1))
    g.paint(BAY, way.at(s - 17, edge + deep / 2 + 0.1), way.at(s + 17, edge + deep / 2 + 0.1))

def aerodrom(g):
    """Third Macedonian Brigade boulevard from the old warehouses to the crossing with the golden cross."""
    south = Line((2070.8, 1883.9), (2140.6, 1928.2), (2219.2, 1976.9), (2237.4, 1989), (2311.6, 2035.4), (2368.3, 2070.1), (2457.1, 2126.7), (2546, 2181.9))
    north = Line((2529.2, 2155.2), (2446.1, 2104.8), (2391.1, 2069.9), (2364.9, 2053), (2253.7, 1984.5), (2225.3, 1966.7), (2077.1, 1874.2))
    # Lamps with one arm along the south side and with two along the north: none in the middle.
    whole = shapely.union(south.line.buffer(9.5, cap_style='flat'), north.line.buffer(9.5, cap_style='flat')); g.clear(whole, 'lamps')
    lamp = lambda x, z, *more: None if g.road(x, z) else g.put('lamps', x, z, *more)
    for s in np.arange(14, south.line.length - 8, 33): lamp(*south.at(s, 4.3), turn(south.heading(s) - 90), ARM)
    for s in np.arange(10, north.line.length - 8, 33): lamp(*north.at(s, 4.3), turn(north.heading(s) - 90), TWIN)
    # The strip of grass in the middle: small thujas in a row, further on slender young trees with tiny ones between, then roses.
    g.clear(Polygon(south.strip(2, south.line.length - 2, -3.6, -9.0)), 'trees')
    def row(x0, x1, step, kind, tall, shift=0.0):
        a, b = (next(s for s in np.arange(0, south.line.length, 0.5) if south.at(s)[0] >= x) for x in (x0, x1))
        for i, s in enumerate(np.arange(a + shift, b, step)): x, z = south.at(s, -5.9 + 0.25 * math.sin(i * 2.4)); g.tree(x, z, kind, tall * (0.88 + 0.24 * (i * 0.618 % 1)))
    for a, b in ((2088, 2217), (2252, 2286), (2331, 2357), (2383, 2438)): row(a, b, 3.5, FIR, 2.3)
    row(2288, 2329, 6.5, COLUMN, 4.6); row(2289.5, 2329, 2.2, FIR, 0.75); row(2466, 2521, 2.6, BUSH, 0.8)
    # Where the buses stop, opposite each other.
    s = south.along(2288.4, 2031.7); g.clear(Polygon(south.strip(s - 34, s + 34, 3, 7.4)), 'things', kinds=(KIOSK, STOP)); bay(g, south, 3.4, s)
    n = north.along(2339.7, 2027); g.clear(Polygon(north.strip(n - 34, n + 34, 3, 9.5)), 'things', kinds=(KIOSK, STOP)); bay(g, north, 3.4, n)
    # Pabau: its yard of asphalt behind the hedge, and the gravel before it where cars stand nose to the hedge on both sides.
    g.house(2268, 2059, kind=OFFICE, top=8.7, shape=FLAT, tint=PALE, mark=106)
    yard = [(2264.5, 2034), (2299.5, 2052.5), (2293.5, 2064), (2283.5, 2081), (2241.5, 2057.5), (2249, 2045), (2257.5, 2032.5)]; gravel = [(2262, 2026), (2270, 2022.4), (2280.4, 2025.5), (2291.4, 2033), (2304, 2040.5), (2303, 2046), (2298.7, 2051.2), (2267.6, 2033.6)]
    g.clear(yard, 'trees', 'cars', 'things', 'lamps'); g.clear(gravel, 'trees', 'cars', 'things'); g.unfence(yard); g.unfence(gravel); g.lay(LOT, yard, spare=(ROAD,)); g.lay(DIRT, gravel, spare=(ROAD, WALK))
    g.lay(DIRT, [(2226, 2077), (2243, 2063), (2272, 2081), (2262, 2106), (2246, 2114)], spare=(ROAD, WALK, LOT)); g.clear([(2226, 2077), (2243, 2063), (2272, 2081), (2262, 2106), (2246, 2114)], 'trees')
    hedge = Line((2266.7, 2033), (2283, 2042.4), (2298.7, 2051))
    for i, s in enumerate(np.arange(2.5, 35, 2.75)):
        if i not in (4,): x, z = hedge.at(s, -3.4); g.put('cars', x, z, 87 if i % 3 else 215)
        if i not in (5, 6, 9): x, z = hedge.at(s, 3.5); g.put('cars', x, z, 215 if i % 4 else 87)
    back = Line((2246, 2064.5), (2279, 2084))
    for s in (3, 6, 12, 15.2, 24): x, z = back.at(s, 4.7); g.put('cars', x, z, 215)
    # The sheds beside it, under tiles and sheet.
    g.house(2235.5, 2020, kind=SHED, top=3.2, shape=GABLE, tint=RED)
    for ring, tint in (([(2252.1, 2013.4), (2263, 2023), (2259.4, 2028.5), (2247.1, 2020.7)], BROWN), ([(2245.7, 2003.4), (2251.6, 2013), (2245.7, 2019.3), (2239.7, 2005.6)], PALE)):
        g.clear(Polygon(ring).buffer(1.5), 'trees', 'cars', 'things'); g.build(ring, SHED, 4.2, GABLE, tint)
    # Across the road a low white workshop, and the school of Marie Curie under its red roofs.
    g.house(2330, 1997, kind=SHOP, top=3.8, shape=FLAT, tint=WHITE, name='СЕРВИС МЕХАТРОНИК')
    g.house(2548, 2063, kind=SCHOOL, shape=HIP, tint=RED, name='СУГС МАРИЈА КИРИ СКЛОДОВСКА'); g.house(2529, 2035, kind=SCHOOL, shape=HIP, tint=RED); g.house(2574, 2009, kind=SCHOOL, shape=HIP, tint=RED)

    # Behind it on this side the school of Vlado Tasevski, whose gym is low and red as well, and past the path more gravel.
    g.house(2284, 2112, kind=PUBLIC, top=9, shape=HIP, tint=RED); g.house(2332, 2145, kind=PUBLIC, top=9.5, shape=HIP, tint=RED)
    lot = [(2363.4, 2094), (2371, 2081), (2412.7, 2104), (2408.4, 2120.4), (2390.8, 2120.4), (2384, 2111.6), (2376, 2107), (2366.7, 2103)]; g.clear(lot, 'trees', 'cars', 'things'); g.unfence(lot); g.lay(DIRT, lot, spare=(ROAD, WALK))
    for i in range(8): g.put('cars', 2375 + i * 2.55, 2087.2 + i * 1.6, 215 if i % 3 else 87)
    for i in range(4): g.put('cars', 2391 + i * 3.4, 2112 + i * 1.3, 40 + i * 9)

def makpetrol(g):
    """Partizanski Odredi and 8th September: the yard of the station, what stands behind it, and red strips at the zebras."""
    g.house(-2453.5, -608.6, kind=WORKS, top=5.4, shape=FLAT, tint=PALE, mark=107); g.house(-2310.7, -583.1, top=43.6, shape=FLAT, mark=109)
    site = [(-2453.8, -665.2), (-2387, -658.1), (-2391.2, -631.4), (-2458.3, -639.3)]; bare = Polygon(site).buffer(4, join_style='mitre')
    g.clear(bare, 'trees', 'cars', 'things', 'lamps'); g.lay(DIRT, bare, spare=(ROAD, WALK, LOT)); g.build(site, FLATS, 25, FLAT, PALE, mark=108)
    yard = [(-2449, -634.5), (-2389.5, -626.8), (-2386, -606), (-2390, -580), (-2397.5, -566), (-2411, -562.8), (-2441, -567.5), (-2447.5, -574), (-2459, -590), (-2462.5, -628)]
    g.clear(yard, 'trees', 'cars', 'things', 'lamps'); g.unfence(Polygon(yard).buffer(3)); g.lay(LOT, yard, spare=(ROAD, WALK)); g.unpaint(yard, YELLOW, SOLID)
    # Cars before the shop, by the back wall, and beside the car wash.
    east = Line((-2397.5, -603.5), (-2401.6, -580))
    for i, s in enumerate((2, 4.7, 7.4, 13, 15.8, 21)): x, z = east.at(s, -1.6); g.put('cars', x, z, turn(190 if i % 3 else 10))
    row = Line((-2446, -630.5), (-2393, -624.3))
    for i in (5, 6, 9, 11, 12, 13, 15, 17, 18): x, z = row.at(1.5 + i * 2.75); g.put('cars', x, z, turn(97 if i % 4 else 277))
    for z, u in ((-620, 0), (-617, 0.2), (-611, 0)): g.put('cars', -2445.4 + u + (z + 620) * -0.18, z, turn(10))
    for x, z, a in ((-2424.5, -577, 10), (-2414.6, -585.2, 190), (-2432.5, -583.6, 10), (-2420.6, -600.4, 190)): g.put('cars', x, z, turn(a))
    # Tall planes along the boulevard, low bushes in the walls of the strips in the middle.
    for x, z in ((-2433, -560.5), (-2424, -558.8), (-2415, -557), (-2405.5, -558.2)): g.tree(x, z, PLANE, 9.5)
    way = Line((-2559, -565), (-2441.5, -544.2)); east = Line((-2318, -534.8), (-2200, -513.4))
    for l in (way, east):
        g.clear(l.line.buffer(2), 'trees')
        for i, s in enumerate(np.arange(1.5, l.line.length, 2.6)): x, z = l.at(s, 0.3 * math.sin(i * 1.9)); g.tree(x, z, BUSH, 0.75 + 0.35 * (i * 0.618 % 1))
    for i, s in enumerate(np.arange(8, way.line.length, 14)): x, z = way.at(s); g.tree(x, z, PLANE, 4.5)
    # Firs before the block of the lottery, and cars nose to it.
    for x, z, tall in ((-2321.5, -603, 12), (-2324.2, -589.5, 13.5), (-2326, -580.5, 12), (-2324.6, -585, 11)): g.tree(x, z, FIR, tall)
    g.bikes((-2412.5, -532), (-2299.5, -524), (-2379.5, -538), (-2354, -543.4), (-2379.8, -550), (-2342, -547.6), (-2346.3, -520), (-2371.5, -510), (-2383.5, -511.8), (-2348.2, -506.8), (-2345.5, -564.3))

def silbo(g):
    """Partizanski Odredi and Kostur Heroes: the round house, the wall beside it, green posts all along."""
    arc = [(-1307.2 + 6 * math.cos(math.radians(a)), -341.8 + 6 * math.sin(math.radians(a))) for a in np.linspace(14.3, 138.3, 13)]
    g.house(-1308, -341, kind=OFFICE, top=14.9, shape=FLAT, tint=DARK, mark=110, ring=[(-1300, -343), *arc, (-1318.4, -345.3), (-1309.2, -353.6)])
    front = Point(-1307.2, -341.8).buffer(9.2) & Polygon([(-1298, -345), (-1290, -330), (-1312, -326), (-1322, -346), (-1307, -342)]); lane = shapely.union(LineString([(-1306, -327.4), (-1390.2, -421.9)]).buffer(1.75, cap_style='flat'), LineString([(-1307.4, -325.4), (-1280.8, -363.7)]).buffer(3.05, cap_style='flat'))
    g.lay(WALK, solid(front - lane)); g.unfence(Point(-1307.2, -341.8).buffer(9.5)); g.clear(Point(-1307.2, -341.8).buffer(9), 'trees', 'cars', 'things', 'lamps')
    # Where a house of three storeys stood on the map there is a wall that everybody has painted on, and trees behind.
    g.raze(-1282, -323); wall = Polygon([(-1297.5, -321.5), (-1276.6, -314.2), (-1274.5, -324), (-1296, -329)]); g.unfence(wall.buffer(1.5)); g.clear(wall, 'trees', 'cars', 'things')
    for x, z, tall in ((-1283.5, -327.5, 8), (-1277.8, -326, 8.5), (-1290.5, -324.6, 6.5), (-1296.8, -331, 6)): g.tree(x, z, PLANE, tall)
    g.lay(WALK, [(-1298.5, -319.6), (-1293.4, -324.5), (-1277, -319.8), (-1275.2, -313.4), (-1276.5, -311.2), (-1292.5, -315)], spare=(ROAD,))
    # In the middle of the boulevard: no fences of iron but walls of stone, which are built by hand, and red strips to cross by.
    island = Polygon([(-1345, -316.6), (-1343.8, -309.5), (-1296, -296.7), (-1297.2, -304)]); g.unfence(island); g.clear(Polygon([(-1328.4, -311.5), (-1314, -308), (-1312.5, -302), (-1327.5, -305.5)]), 'trees', 'things')
    g.lay(WALK, [(-1328.9, -310.9), (-1312.9, -306.6), (-1313.4, -303.2), (-1329.2, -307.3)], spare=(ROAD,))
    g.bikes((-1311.5, -312), (-1330, -302), (-1318.8, -321.5), (-1299, -316.2), (-1338.8, -293), (-1329, -290.2))
    # The posts along this boulevard are green.
    street = LineString([(-1618, -387), (-1446.5, -338), (-1311, -304), (-1142, -258)]).buffer(24)
    for t in g.over(street): t.things = [(*q[:4], 1) if q[3] == BOLLARD and street.contains(Point(g.out(t, q[:2]))) else q for q in t.things]
    for x, z in ((-1303.6, -331.4), (-1301.6, -333.8), (-1299.4, -329.5), (-1297.6, -326.4), (-1295.4, -323.6), (-1311.6, -330.8), (-1309.4, -329.2), (-1300.2, -323.4), (-1297.2, -319.4)):
        if not g.road(x, z): g.put('things', x, z, 0, BOLLARD, 1)

def main():
    g = Ground()
    if any(h[4] == 106 for h in g.at(2268, 2059).houses): return print('there already')
    aerodrom(g); makpetrol(g); silbo(g); g.close()

if __name__ == '__main__': main()
