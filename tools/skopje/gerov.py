"""Luka Gerov street in Gjorče Petrov after photographs from the street: from Partizanski Odredi boulevard past the
roundabout, over the railway and between the houses up to the school and the church. What is built by hand there is in
`src/skopje/gerov.ts`. Runs after `corners.py`, on what that leaves, and only once."""
import math
import numpy as np, shapely
from shapely import LineString, Point, Polygon
from corners import (BUSH, COLUMN, DIRT, FIR, FLAT, FLATS, GABLE, HIP, HOUSE, KIOSK, LOT, PATH, PLAZA, ROAD, SCHOOL, SHED,
                     SOLID, STOP, TWIN, ARM, VERGE, WALK, ZEBRA, BROWN, RED, Ground, Line, solid, turn)
from sheets import City, TILE, UNIT, X0, Z0, save

CENTRE, DASH, BIKES, TRACK = 0, 1, 13, 11
WALL, RAIL, PLASTER, HEDGE, GATE = 1, 5, 6, 7, 8
PARK, SCRUB, MEADOW, BARE, BLOCK = 1, 3, 5, 6, 14
POLE, LINE, DROP = 2, 10, 11
BIN, CONTAINER, BILLBOARD, PANEL, CABINET, SIGN = 8, 13, 14, 16, 17, 18
PLUM, YOUNG, CHURCH, GREEN = 17, 18, 9, 6
ALL = ('trees', 'lamps', 'cars', 'things')
LIGHTS = 1889

area = lambda points: solid(Polygon(points))

class Way(Line):
    """A line that goes on straight before its start as well."""
    def at(self, s, v=0.0):
        if s >= 0: return super().at(s, v)
        (x, z), (a, b) = super().at(0, v), super().at(1, v); return (x + s * (a - x), z + s * (b - z))

def along(city, *ids):
    """The middle of a few stretches of street, one after the other."""
    out = []
    for k, i in enumerate(ids):
        l = np.asarray(city.edges[i]['line'], float) / UNIT + (X0, Z0)
        if k: l = l if np.hypot(*(l[0] - out[-1])) < np.hypot(*(l[-1] - out[-1])) else l[::-1]
        else:
            n = np.asarray(city.edges[ids[1]]['line'], float) / UNIT + (X0, Z0) if len(ids) > 1 else l[-1:]
            l = l if min(np.hypot(*(l[-1] - q)) for q in (n[0], n[-1])) < 1 else l[::-1]
        out += [p for p in l if not out or np.hypot(*(p - out[-1])) > 0.3]
    return Way(*out)

def bare(g, points):
    """Takes up whatever is paved there."""
    p = points if hasattr(points, 'area') else solid(Polygon(points)); g.lay(99, p)
    for t in g.over(p): t.surfaces = [q for q in t.surfaces if q[0] != 99]

def grows(g, points, kind):
    """What the land is like, in squares of four metres."""
    p = points if hasattr(points, 'area') else solid(Polygon(points)); n = TILE // 4; shapely.prepare(p)
    for t in g.over(p):
        land = np.frombuffer(bytes(t.land), np.uint8).copy(); x, z = np.meshgrid(t.x0 + 4 * np.arange(n) + 2, t.z0 + 4 * np.arange(n) + 2)
        land[shapely.contains_xy(p, x.ravel(), z.ravel())] = kind; t.land = land.tobytes()

def fenced(g, kind, *points): t = g.at(*np.mean(points, 0)); t.fences.append((kind, g.back(t, points)))
def thing(g, x, z, degrees, kind, r=0): g.put('things', x, z, turn(degrees), kind, r)
def car(g, x, z, degrees):
    if not g.road(x, z, 0.9): g.put('cars', x, z, turn(degrees))

def wood(g, points, step, low, high, kind=0, seed=1):
    """A thicket: trees all over a piece of land, wherever nothing else is."""
    p = points if hasattr(points, 'area') else solid(Polygon(points)); rng = np.random.default_rng(seed); x0, z0, x1, z1 = p.bounds
    for x in np.arange(x0, x1, step):
        for z in np.arange(z0, z1, step):
            q = (x + rng.uniform(0, 0.8) * step, z + rng.uniform(0, 0.8) * step)
            if p.contains(Point(q)): g.tree(*q, kind if kind or rng.random() > 0.35 else BUSH, rng.uniform(low, high))

def block(g, places, kind, top, mark=0, name='', shape=FLAT):
    """Flats that the map has cut up into houses are one house again."""
    parts = []
    for x, z in places:
        for t in g.over(Point(x, z).buffer(1)):
            for h in t.houses:
                if len(h[-1][0]) > 2 and (p := Polygon(g.out(t, h[-1][0]))).contains(Point(x, z)): parts.append(p); g.raze(x, z)
    whole = shapely.union_all([p.buffer(0.3, join_style='mitre') for p in parts]).buffer(-0.3, join_style='mitre').simplify(0.7)
    assert whole.geom_type == 'Polygon', places
    ring = shapely.get_coordinates(whole.exterior)[:-1]; g.build([tuple(q) for q in ring], kind, top, shape, mark=mark, name=name); c = whole.centroid
    print('block', round(c.x, 1), round(c.y, 1), 'of', len(parts)); return whole

def boulevard(g, city):
    """Partizanski Odredi east of the roundabout: a middle behind low walls, and gardens behind iron on the north side."""
    west = along(city, 2955, 2953); east = along(city, 2957, 2736); s0, s1 = west.along(-5772, -1444), west.along(-5868, -1454)
    middle = (area(west.strip(s0 - 4, s1 + 26, -5.1, -8, 4)) | Polygon([(-5866, -1449), (-5820, -1450), (-5775, -1441), (-5776, -1431), (-5812, -1440), (-5850, -1442), (-5880, -1439)]))
    g.clear(middle.buffer(2), 'trees', 'things'); g.clear(east.line.buffer(12), 'things', kinds=(KIOSK, PANEL)); g.clear(west.line.buffer(12), 'things', kinds=(KIOSK, PANEL, STOP))
    # Slabs next to the kerb, then the wall, thujas in a row, shrubs further on, and planes among them.
    g.lay(WALK, west.strip(s0, s1, -4.9, -5.75, 4), spare=(ROAD,))
    for i, s in enumerate(np.arange(s0 + 2, s1 - 2, 2.3)):
        x, z = west.at(s, -7.7 + 0.2 * math.sin(i * 2.1))
        if s > west.along(-5839, -1455): g.tree(x, z, FIR, 1.7 + 0.5 * (i * 0.618 % 1))
        elif i % 2: g.tree(x, z, BUSH, 1.3 + 0.5 * (i * 0.618 % 1))
    for i, s in enumerate(np.arange(s0 + 3, west.along(-5832, -1455), 9.5)): x, z = west.at(s, -9.2 - 0.7 * (i % 2)); g.tree(x, z, YOUNG, 9.6 + 1.3 * (i * 0.618 % 1))
    for x, tall in ((-5846.5, 6.2), (-5857, 5.6)): p = west.at(west.along(x, -1455), -8.6); g.tree(*p, COLUMN, tall)
    # On the south side one sees nothing but trees, on both sides of a lane.
    lane = along(city, 2967).line
    for i, x in enumerate(np.arange(-5876, -5778, 6.3)):
        for z, tall in ((-1426, 8.6), (-1417.5 + 0.02 * (x + 5830), 9.5)):
            if not g.road(x, z, 1.4) and lane.distance(Point(x + (z % 3), z)) > 3.4: g.tree(x + (z % 3), z, YOUNG, tall + 1.6 * (i * 0.618 % 1))
    # North: a lane of asphalt for bicycles between white lines beside the slabs, a strip of earth, and the gardens.
    a, b = west.along(-5782, -1455), west.along(-5880, -1455); half = lambda s: 4.9 if s < s1 - 1 else 2.6; out = lambda k: lambda s: half(s) + k
    g.lay(WALK, west.strip(a, b, half, out(1.1), 4), spare=(ROAD,)); g.lay(LOT, west.strip(a, b, out(1.1), out(3.7), 4), spare=(ROAD, WALK)); g.lay(DIRT, west.strip(a, b, out(3.7), out(5.0), 4), spare=(ROAD, WALK))
    for k in (1.15, 3.45): g.paint(TRACK, *[west.at(s, half(s) + k) for s in np.arange(a, s1 - 1, 6)])
    yard = solid(Polygon([(-5884, -1462), (-5842, -1464.5), (-5776, -1460), (-5770, -1476), (-5838, -1492), (-5884, -1494)])); g.unfence(yard); g.clear(area(west.strip(a, b, 4.5, 11, 4)), 'trees', 'things')
    grows(g, yard, PARK); wood(g, yard - Polygon([(-5820, -1493), (-5803, -1493), (-5803, -1477), (-5820, -1477)]) - area(west.strip(a - 9, b, 0, 14, 4)) - Polygon([(-5862, -1470), (-5844, -1470), (-5844, -1500), (-5862, -1500)]), 7.5, 4.5, 8, seed=3)
    for x, z in ((-5871, -1469), (-5878, -1471), (-5866, -1474), (-5872, -1478)): g.tree(x, z, YOUNG, 8.5)
    g.tree(-5846.5, -1472, FIR, 12); g.lay(DIRT, [(-5866, -1462.5), (-5845, -1464.4), (-5846, -1480), (-5862, -1480)], spare=(ROAD, WALK))
    g.house(-5859.5, -1484, kind=SHED, top=3.4, shape=GABLE, tint=RED); g.house(-5812, -1485.5, top=3.3, shape=HIP, tint=RED)
    for x in (-5895, -5890): g.tree(x, -1464, 0, 4)

def roundabout(g, w):
    """Red strips to cross by, islands of paving, planes to the west, and to the east a thicket behind a net."""
    g.lay(WALK, [(-5957.6, -1462.6), (-5956.8, -1442.2), (-5945, -1445.8), (-5944.4, -1447), (-5951, -1455)], spare=(ROAD,)); g.lay(WALK, [(-5938, -1447.5), (-5930, -1444), (-5915, -1443), (-5909, -1444.5), (-5909, -1450), (-5925, -1449), (-5936, -1449.6)], spare=(ROAD,))
    for x, z in ((-5913.5, -1449.5), (-5912, -1440)): g.unpaint(Point(x, z).buffer(4), SOLID)
    for a, b in (((-5915.6, -1451.4), (-5913.6, -1446.6)), ((-5912.6, -1443.6), (-5910.8, -1436.6))): g.unpaint(LineString([a, b]).buffer(3), ZEBRA); g.paint(ZEBRA, a, b)
    g.bikes((-5914.6, -1449), (-5911.7, -1440))
    g.unpaint(area(w.strip(-14, 9, -7, 7)), SOLID, ZEBRA); g.paint(ZEBRA, w.at(6, -4), w.at(6, 4)); g.paint(BIKES, w.at(2.6, -4), w.at(2.6, 4)); g.raze(-5953, -1475)
    edge = [w.at(58, 8.4), w.at(30, 8.4), w.at(8, 8.4), (-5961.5, -1488), (-5954, -1481), (-5943, -1467.5), (-5931, -1461.5), (-5916, -1460.5), (-5900, -1463)]
    thicket = area([*edge, (-5902, -1492), (-5955, -1524), (-5990, -1526.5), w.at(58, 14)]); verge = area([*edge, (-5900, -1457), (-5918, -1454.6), (-5938, -1455.6), (-5946, -1464), (-5964, -1484.6), w.at(8, 5.6), w.at(58, 5.6)])
    for r in (thicket, verge): g.clear(r, 'trees', 'cars'); g.unfence(r); grows(g, r, MEADOW)
    wood(g, thicket, 5.2, 4.5, 8.5, seed=5); g.tree(*w.at(9, 7.4), YOUNG, 8.4)
    for p, q in zip(edge, edge[1:]):
        for k in np.arange(0.2, 1, 3.4 / math.dist(p, q)): g.tree(p[0] + (q[0] - p[0]) * k + 1.5, p[1] + (q[1] - p[1]) * k - 1.5, 0 if k * 7 % 1 > 0.4 else BUSH, 4 + 2 * (k * 5 % 1))
    thing(g, -5924, -1446.6, 90, CABINET); x, z = w.at(24, 6); thing(g, x, z, w.heading(24), SIGN, 5)
    # Two rows of planes on the west side.
    for i, (x, z) in enumerate(((-5971.5, -1447), (-5973, -1454), (-5975.5, -1461), (-5979.5, -1468.5), (-5985.5, -1475.5), (-5981, -1450), (-5983, -1458), (-5987, -1465), (-5993, -1471), (-5975, -1437))):
        if not g.road(x, z, 2): g.tree(x, z, YOUNG, 9.4 + 1.8 * (i * 0.618 % 1))
    grows(g, [(-5969, -1432), (-5969, -1456), (-5978, -1474), (-5986, -1482), (-6000, -1470), (-5990, -1432)], PARK)
    # Low houses with a cafe, by the lane that leaves for the flats.
    for x, z, top, shape, tint in ((-6015, -1499, 3.1, HIP, RED), (-6021, -1485, 3.3, HIP, BROWN), (-6046, -1512, 5.8, HIP, RED), (-6057, -1531, 3.2, HIP, RED), (-6065, -1530, 3.2, HIP, BROWN)): g.house(x, z, top=top, shape=shape, tint=tint)
    front = area(w.strip(28, 60, -4.6, -8)); g.unfence(front); g.lay(WALK, w.strip(27, 58, -4.1, -6.4), spare=(ROAD, LOT)); fenced(g, HEDGE, w.at(33, -7.2), w.at(41, -7.2))
    g.lay(DIRT, w.strip(68, 80, 5.6, 30), spare=(ROAD, 8)); g.lay(DIRT, w.strip(66, 82, 4, 7), spare=(ROAD, 8))

def crossing(g, w):
    """Where Mark Twain street begins: low sheds, wire fences, no paint that has not worn off, and gravel for kerbs."""
    g.raze(-6028, -1592); g.raze(-6030, -1559); g.house(-6023, -1575, kind=SHED, top=3, shape=GABLE, tint=GREEN)
    for v0, v1 in ((4.1, 6.4), (-4.1, -7.8)): g.lay(WALK if v0 > 0 else DIRT, w.strip(80, 160, v0, v1, 4), spare=(ROAD,))
    g.clear(area(w.strip(84, 160, -4, -9, 4)), 'trees'); g.clear(area(w.strip(84, 128, 4, 14, 4)), 'trees', 'things'); wood(g, w.strip(84, 118, 9, 22, 4), 5.5, 5, 9, seed=8)
    grows(g, w.strip(84, 158, -6, -60, 4), PARK); grows(g, w.strip(84, 122, 6, 24, 4), MEADOW)
    for i, s in enumerate(np.arange(109, 158, 9)): g.tree(*w.at(s, -10.5 - 2.5 * (i % 2)), YOUNG, 8.5 + 2.4 * (i * 0.618 % 1))
    for i, s in enumerate(np.arange(98, 150, 11)): g.tree(*w.at(s, -21 - 5 * (i % 3)), 0, 6 + i % 3)
    square = Polygon([(-6088, -1622.5), (-6051, -1626), (-6048, -1640), (-6036, -1640), (-6036, -1624), (-6010, -1622), (-6010, -1606), (-6040, -1606), (-6040, -1594), (-6053, -1594), (-6053, -1608), (-6088, -1605)])
    g.unpaint(square, 0, 1, 2, 3, ZEBRA); g.lay(DIRT, square, spare=(ROAD,)); g.clear(square, 'trees', 'things', 'cars')
    # Dark plums along the wire on the corner, thujas round the tavern, firs over the cars on the other side.
    for i, x in enumerate(np.arange(-6058, -6088, -4.4)): g.tree(x, -1601.5 + 0.12 * (x + 6058), PLUM, 5.2 + 0.7 * (i % 2))
    for i in range(3): g.tree(-6057.5 - i * 1.5, -1597 + i * 3.4, PLUM, 5)
    for x, z in ((-6067, -1630), (-6070.5, -1629), (-6074, -1631), (-6063, -1634), (-6064, -1639), (-6084, -1627), (-6088, -1628.5)): g.tree(x, z, COLUMN if x % 2 else FIR, 5.4)
    for x, z in ((-6023, -1632), (-6018, -1636), (-6028, -1637)): g.tree(x, z, FIR, 9)
    for i in range(6): car(g, -6018 + i * 2.7 + (i > 1) * 0.6, -1624.6 - i * 1.7, 118)
    g.unfence(Polygon([(-6052, -1609), (-6052, -1590), (-6100, -1590), (-6100, -1606)])); wood(g, [(-6046, -1624), (-6040, -1624), (-6040, -1650), (-6052, -1650)], 99, 1, 2)

def overpass(g, city, w):
    """The way over the railway: rails, railings and planes on both sides, and nobody parks there."""
    for a, b in ((166, 299), (366, 536)):
        g.clear(area(w.strip(a, b, -9.2, 9.6, 4)), *ALL); g.unfence(area(w.strip(a, b, -7.4, 8, 4)))
    beside = solid(shapely.union_all([along(city, 2512).line, along(city, 2509).line, along(city, 2511).line if len(city.edges[2511]['line']) > 1 else Point(0, 0)]).buffer(3.05, cap_style='flat'))
    gap = (area(w.strip(404, 534, -3.05, -13, 4)) - beside.buffer(0.2)); bare(g, gap); grows(g, w.strip(168, 300, -4, -16, 4), MEADOW); grows(g, w.strip(168, 300, 4, 16, 4), MEADOW); grows(g, w.strip(366, 540, -4, -9, 4), MEADOW); grows(g, w.strip(366, 545, 4, 24, 4), MEADOW)
    for a, b in ((168, 299), (367, 535)):
        for e in (-1, 1): bare(g, (area(w.strip(a, b, e * 3.05, e * 5.2, 4)))); g.lay(LOT, (area(w.strip(a + (7 if a < 300 else 0), b, e * 3.7, e * 4.75, 4)) - (beside if a > 300 and e < 0 else Point(0, 0).buffer(1))), spare=(ROAD,))
    # Planes on the bank, a little below the road.
    for i, s in enumerate([*np.arange(180, 292, 8.5), *np.arange(388, 505, 8.8)]):
        for e in (-1, 1):
            if e < 0 and s > 408 and i % 2 or s > 470 and e < 0 or 505 > s > 492: continue
            x, z = w.at(s + e * 1.7, e * (6.7 if s < 300 or e > 0 else 6.2) + 0.5 * math.sin(i * 1.7))
            if not g.road(x, z, 0.8): g.tree(x, z, YOUNG, 8.2 + 3 * ((i * 0.618 + e * 0.3) % 1))
    for s, v, kind in ((232, -4.3, TWIN), (204, -4.3, ARM), (262, -4.3, ARM), (288, -4.3, ARM), (404, -4.4, ARM), (432, -4.4, ARM), (460, -4.4, ARM), (520, -4.7, ARM)): x, z = w.at(s, v); g.put('lamps', x, z, turn(w.heading(s) + (90 if v < 0 else -90)), kind)
    # The houses one looks down on are low.
    for t in g.over(w.line.buffer(70)):
        for i, h in enumerate(t.houses):
            if h[0] != HOUSE or len(h[-1][0]) < 3: continue
            c = Polygon(g.out(t, h[-1][0])).centroid; s = w.along(c.x, c.y)
            if 180 < s < 790 and w.line.distance(c) < 70 and h[2] > 50: t.houses[i] = (h[0], h[1], 32 if (h[3] * 7 + i) % 3 else 57, *h[3:])

def foot(g, w):
    """North of the bridge: gravel, an undertaker's hut, and a yard where tyres are changed."""
    land = (area(w.strip(500, 576, 3, 34, 4))); g.clear(land, 'cars', 'things', 'lamps'); g.clear(area(w.strip(505, 576, 3, 22, 4)), 'trees'); grows(g, w.strip(500, 545, 5, 60, 4), MEADOW)
    g.lay(DIRT, (area(w.strip(508, 577, 3.05, 15, 4)) | area(w.strip(508, 530, 14, 32, 4))), spare=(ROAD,))
    grows(g, w.strip(546, 574, 17, 40, 4), BARE); wood(g, w.strip(545, 566, 26, 40), 6, 5, 8, seed=9)
    for s, v, a in ((541, 9.5, 200), (538, 12.5, 196), (521, 17.5, 90), (524, 20, 95)): x, z = w.at(s, v); car(g, x, z, w.heading(s) + a)
    # The first houses, behind iron on walls of concrete. The corner on the west has a garage.
    g.clear([(-6187, -1964), (-6190, -1952), (-6202, -1954), (-6199, -1960)], *ALL); g.unfence([(-6189, -1963.5), (-6188, -1957), (-6197, -1953), (-6199, -1957)])
    for x, z, top, shape, tint in ((-6206, -1978, 3.2, HIP, BROWN), (-6213, -2014, 3.1, GABLE, BROWN), (-6235, -2047, 3, GABLE, BROWN), (-6238, -2065, 3.2, HIP, RED), (-6224, -2098, 3.2, GABLE, BROWN), (-6236, -2118, 3.1, HIP, RED), (-6262, -2141, 3.2, HIP, BROWN), (-6253, -2145, 3.4, GABLE, RED), (-6302, -2193, 3.1, HIP, RED), (-6323, -2172, 3.2, HIP, RED), (-6337, -2193, 3.2, HIP, BROWN), (-6279, -2126, 3, GABLE, RED), (-6293, -2136, 3.1, GABLE, BROWN), (-6273, -2169, 5.6, GABLE, BROWN), (-6172, -2031, 5.6, GABLE, RED), (-6184, -2060, 3.2, GABLE, RED), (-6266, -2113, 2.8, GABLE, BROWN), (-6250, -2088, 3, GABLE, RED)): g.house(x, z, top=top, shape=shape, tint=tint)
    g.raze(-6225, -2032)

def houses(g, w):
    """The street between the gardens. Every wall, gate and hedge as it comes, from south to north."""
    g.unfence(area(w.strip(553, 822, -3.4, -6.6, 4))); g.unfence(area(w.strip(584, 812, 3.4, 6.6, 4))); g.clear(area(w.strip(550, 1076, -7, 7, 4)), 'cars'); g.clear(area(w.strip(584, 1012, -8, 8, 4)), 'things', kinds=(CONTAINER, CABINET, BIN))
    left = ((563, 566, GATE), (592, 596, GATE), (596, 599, PLASTER), (599, 603, GATE), (603, 605.5, PLASTER), (613, 635, PLASTER), (635, 638.5, GATE), (638.5, 640, PLASTER), (651, 658, PLASTER), (658, 660.5, GATE), (660.5, 668, PLASTER), (788.5, 789.5, PLASTER))
    right = ((709, 719, WALL), (719, 722.5, GATE), (722.5, 733, PLASTER), (743, 747, GATE), (757, 760, GATE), (787, 795, PLASTER), (795, 798, GATE), (798, 807, PLASTER))
    for many, v in ((left, -5), (right, 5)):
        for a, b, kind in many:
            stops = [a, *[s for s in (578.9, 610, 635.6, 663.5, 689.4, 704.4, 738.3, 762, 781.2, 807.7, 833.6) if a + 1 < s < b - 1], b]; fenced(g, kind, *[w.at(s, v) for s in stops])
    # Poles of concrete with three wires on the west side; those of wood across the street are built by hand.
    strip = area(w.strip(553, 812, -9, 9, 4)); g.clear(strip, 'lamps')
    for t in g.over(strip): t.fences = [(k, q) for k, q in t.fences if k not in (LINE, DROP) or not strip.intersects(LineString(g.out(t, q)))]
    posts = [w.at(s, -4.5) for s in (571, 602, 632, 664, 708, 747.5, 783.5)]
    for s, (x, z) in zip((571, 602, 632, 664, 708, 747.5, 783.5), posts): g.put('lamps', x, z, turn(w.heading(s) + 90), POLE)
    for a, b in zip(posts, posts[1:]): fenced(g, LINE, a, b)
    g.clear(area(w.strip(612, 637, -4, -15)), 'trees'); g.unfence([(-6178, -2004), (-6140, -2012), (-6140, -1985), (-6158, -1970), (-6178, -1990)])
    # Vines and fruit trees that hang over the walls.
    for s, v, kind, tall in ((588, -8.5, 0, 6), (595, -9, YOUNG, 7), (621, -8, COLUMN, 8.5), (623, -8.6, COLUMN, 7.4), (631, -8, 0, 5), (654, -6.6, BUSH, 2.6), (663, -6.6, BUSH, 2.6), (610, 14, 0, 6.5), (618, 10, 0, 5.5), (627, 12, 0, 6), (711, 8, YOUNG, 9.5), (714, 11, YOUNG, 10), (746, 7.2, 0, 6), (751, 7, BUSH, 3), (755, 7.6, 0, 6.6), (736, -8, 0, 5), (764, 8, 0, 5), (785, -8.6, YOUNG, 8.5), (781, -12, YOUNG, 9), (816, 9, 0, 6), (801, 14.5, 0, 6)):
        if not g.road(*w.at(s, v), 1): g.tree(*w.at(s, v), kind, tall)
    for s, v, a in ((641, -4.5, 5), (651, -4.4, 0), (647.5, 6.8, 180), (653, 7.4, 182), (699, -4.7, 2), (694.6, -4.7, 0), (712, 4.7, 180), (806, -5, 0), (758, 4.6, 180)):
        x, z = w.at(s, v)
        if not g.road(x, z, 1.0): car(g, x, z, w.heading(s) + a)
    for i, s in enumerate((667, 673, 731, 780, 800)): x, z = w.at(s, 4.1 if s == 800 else -4.1); thing(g, x, z, w.heading(s) + (90 if s != 800 else -90), BIN)
    x, z = w.at(717.5, -5.6); g.clear(Point(x, z).buffer(4), 'trees', 'lamps', 'things'); thing(g, x, z, w.heading(717) + 90, STOP)
    g.unfence(area(w.strip(694.5, 727, -5, -15))); g.clear(area(w.strip(693, 709, -6, -17)), 'trees', 'cars', 'things', 'lamps'); g.lay(WALK, w.strip(694.5, 709, -4.6, -8), spare=(ROAD,))
    g.clear(area(w.strip(640, 660, 5, 16)), 'trees', 'lamps', 'things', 'cars'); g.unfence(area(w.strip(640, 660, 4, 16))); g.lay(DIRT, w.strip(641, 659, 4.6, 14), spare=(ROAD,))
    for s, v, a in ((647, 9, 95), (653, 9.4, 88)): x, z = w.at(s, v); car(g, x, z, w.heading(s) + a)
    g.unpaint(area(w.strip(555, 1072, -4, 4, 4)), 0, 1, 2); g.paint(CENTRE, *[w.at(s) for s in (793, 801)])
    for a, b in ((822, 868), (886, 926), (978, 1062)): g.paint(CENTRE, *[w.at(s) for s in (a, (a + b) / 2, b)])

def flats(g, w):
    """Lawns with blocks of flats under red mansards, then the kindergarten, the church and the school."""
    one = block(g, [(-6385, -2308), (-6385, -2300), (-6372, -2303), (-6372, -2288), (-6361, -2292), (-6361, -2284)], FLATS, 14.6)
    two = [];  zone = Polygon([(-6336, -2295), (-6306, -2295), (-6278, -2263), (-6278, -2242), (-6308, -2242), (-6322, -2258)])
    for t in g.over(zone):
        for h in t.houses:
            if h[0] == HOUSE and len(h[-1][0]) > 2 and zone.contains(c := Polygon(g.out(t, h[-1][0])).representative_point()) and h[2] in (63, 93, 34, 32, 57): two.append((c.x, c.y))
    block(g, two, FLATS, 14.6); three = []; zone = Polygon([(-6522, -2460), (-6476, -2460), (-6476, -2420), (-6522, -2420)])
    for t in g.over(zone):
        for h in t.houses:
            if h[0] == HOUSE and len(h[-1][0]) > 2 and zone.contains(c := Polygon(g.out(t, h[-1][0])).representative_point()): three.append((c.x, c.y))
    block(g, three, FLATS, 14.6)
    # Nobody parks along the street here: slabs, and grass behind them.
    for v0, v1 in ((3.05, 11), (-3.05, -10.5)): bare(g, (area(w.strip(884, 929, v0, v1, 4)))); g.lay(WALK, w.strip(884, 929, v0 * 0.99, 4.9 * np.sign(v0), 4), spare=(ROAD,))
    g.clear(area(w.strip(880, 930, -11, 11.5, 4)), 'cars'); g.clear(area(w.strip(838, 934, 5, 12, 4)), 'trees'); grows(g, w.strip(818, 948, 5, 80, 6), PARK); g.clear(area(w.strip(836, 879, -12, 12)), 'things')
    for i, (s, v, kind, tall) in enumerate(((853, 14, 0, 6), (858, 20, YOUNG, 7), (862, 12, 0, 5.5), (867, 17, YOUNG, 7.5), (872, 23, 0, 6), (876, 11, YOUNG, 7), (880, 19, 0, 6.5), (886, 9.5, 0, 6), (893, 8.6, YOUNG, 8), (900, 9.2, FIR, 10), (905, 8.4, FIR, 11), (910, 9.4, FIR, 9.5), (915, 8.2, YOUNG, 8), (921, 9, FIR, 10.5), (938, 7.6, FIR, 9), (928, 8.4, YOUNG, 8), (842, -8.8, FIR, 7), (846, -9.4, FIR, 9), (851, -8.6, YOUNG, 9), (855, -9.6, YOUNG, 9.5), (861, -8.4, FIR, 8), (868, -8.6, 0, 6), (896, -8, 0, 4.6), (899, -9, 0, 5), (926, -9, FIR, 9), (908, -8, BUSH, 2.4))):
        if not g.road(*w.at(s, v), 1): g.tree(*w.at(s, v), kind, tall)
    for a, b in ((889, 897), (902, 913)): fenced(g, HEDGE, w.at(a, 6), w.at(b, 6))
    for s, v in ((839, 5.2), (872, 5.2), (908, 5.4)): x, z = w.at(s, v); g.clear(Point(x, z).buffer(9), 'lamps'); g.put('lamps', x, z, turn(w.heading(s) - 90), TWIN if s > 900 else ARM)
    # The stop for buses before the hut of the transformer.
    x, z = w.at(850.5, 6.6); g.clear(Point(x, z).buffer(4), 'trees', 'cars'); thing(g, x, z, w.heading(850) - 90, STOP); g.raze(-6329, -2226); g.lay(WALK, w.strip(844, 857, 4.6, 7.9), spare=(ROAD,)); g.clear(area(w.strip(828, 846, 4.5, 17)), 'trees', 'cars', 'things')

def school(g, w):
    """From the first zebra to the lights: the school behind its fence of coloured boards, the lot, and the church."""
    g.unpaint(area(w.strip(936, 960, -5, 5)), ZEBRA)
    for s in (943, 960, 1069): g.unpaint(Point(w.at(s)).buffer(3), ZEBRA); g.paint(ZEBRA, w.at(s, -3), w.at(s, 3))
    g.clear(area(w.strip(936, 966, 3, 6)), 'things', kinds=(SIGN,)); x, z = w.at(938, 4.6); thing(g, x, z, w.heading(938), SIGN, 8)
    g.house(-6470, -2305, kind=SCHOOL, top=7.2)
    g.clear(area(w.strip(950, 1066, -4, -34, 6)), 'trees'); g.unfence(area(w.strip(940, 1070, -3, -12, 6))); grows(g, w.strip(948, 1072, -4, -44, 6), PARK)
    # Planes and firs by turns behind the boards, thicker than anywhere else in the street.
    door = w.along(-6446, -2335)
    for i, s in enumerate(np.arange(952, 1064, 5.4)):
        if abs(s - door - 2) > 5: g.tree(*w.at(s, -9.6 - 1.5 * (i % 2)), FIR if i % 3 == 0 else YOUNG, 9.5 + 3 * (i * 0.618 % 1))
        if abs(s - door - 2) > 8: g.tree(*w.at(s + 2, -17 - 3 * (i % 3)), YOUNG if i % 3 == 0 else FIR, 9 + 3 * (i * 0.381 % 1))
    g.clear(area(w.strip(door - 9, door + 9, -24, -40, 4)), 'trees'); g.lay(PLAZA, w.strip(door - 0.4, door + 4.4, -4.8, -31.5, 4), spare=(ROAD, WALK)); g.lay(WALK, w.strip(950, 1066, -3.02, -5.3, 6), spare=(ROAD,))
    # The lot has fewer cars than bays, and maples along it.
    lot = Polygon([(-6446, -2345), (-6402, -2300), (-6384, -2316), (-6424, -2350)]); g.clear(lot, 'cars'); g.clear(lot, 'lamps')
    for x, z, a in ((-6433, -2327, 200), (-6430.6, -2324.4, 205), (-6424.2, -2317.6, 222), (-6421.6, -2314.8, 226), (-6418.8, -2312, 220), (-6419, -2333, 48), (-6410, -2324, 48), (-6428.6, -2341.6, 100)):
        car(g, x, z, a)
    for x, z in ((-6437.4, -2336.6), (-6431.8, -2345.6), (-6419.8, -2342), (-6413, -2335), (-6406.6, -2327.6), (-6440, -2342)): g.tree(x, z, YOUNG, 7)
    # The church stands where the map has four houses, and its hall beside it.
    block(g, church(g), CHURCH, 8, mark=140)
    g.raze(-6445, -2362); g.raze(-6453, -2370); front = area(w.strip(1001, 1066, 3.3, 30, 6)); g.unfence(area(w.strip(1000, 1068, 3.4, 26, 6))); g.clear(area(w.strip(1001, 1066, 3.2, 9, 6)), 'trees', 'things'); g.clear(front, 'cars'); grows(g, front, PARK)
    for i, s in enumerate((1005, 1009, 1013, 1032, 1036, 1040, 1044, 1048, 1053)): g.tree(*w.at(s, 7.5 + i % 2), YOUNG if i % 3 else BUSH, 5.6 if i % 3 else 2.8)
    # Beyond the lights: the white house with columns, and birches before the flats.
    g.house(-6519, -2398, top=6.2, shape=HIP, tint=RED); near = Polygon([(-6494, -2404), (-6478, -2418), (-6470, -2428), (-6500, -2430), (-6512, -2420)])
    for x, z in ((-6494.6, -2409.5), (-6490, -2414.4), (-6486, -2418.6), (-6499.6, -2414), (-6503.6, -2418.6)):
        if not g.road(x, z, 1): g.tree(x, z, COLUMN, 10)
    y = w.at(1048, 4.6); g.tree(*w.at(1057, 8), COLUMN, 9); g.tree(*w.at(1061, 9.5), COLUMN, 10)

def church(g):
    zone = Polygon([(-6454, -2380), (-6436, -2364), (-6421, -2380), (-6436, -2395)]); out = []
    for t in g.over(zone):
        for h in t.houses:
            if h[0] == HOUSE and len(h[-1][0]) > 2 and (p := Polygon(g.out(t, h[-1][0]))).area > 100 and zone.contains(p.centroid): out.append((p.centroid.x, p.centroid.y))
    return out

def main():
    g, city = Ground(), City()
    if any(h[4] == 140 for h in g.at(-6437, -2379).houses): return print('there already')
    w = along(city, 2720, 2718, 2715, 2713, 2702, 2699, 2507, 2505, 35687, 2502, 2496, 2494, 2492, 2490, 2488, 2486, 2484, 2483, 2479, 2476, 2198, 2197, 2191)
    boulevard(g, city); roundabout(g, w); crossing(g, w); overpass(g, city, w); foot(g, w); houses(g, w); flats(g, w); school(g, w); g.close()
    # There are lights where the street meets Nikolaj Ostrovski.
    x, z, _ = city.nodes[LIGHTS]; assert math.dist((x / UNIT + X0, z / UNIT + Z0), (-6498, -2395)) < 1; city.nodes[LIGHTS] = (x, z, 1); save('city.sk', city.bytes())

if __name__ == '__main__': main()
