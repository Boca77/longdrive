"""
Puts what `places.json` lists into the finished files in `public/skopje`: names on the walls of shops, banks and
offices where they really are, courts to play on, and petrol stations. Trees that stood in the middle of boulevards,
where there are only hedges, become bushes, and posters stay only along the wide streets.
    python tools/skopje/known.py          (after level.py; does nothing the second time; with AROUND=1 only outside the first map)
"""
import collections, json, math, os
import numpy as np, shapely, shapely.affinity
from shapely import LineString, Point, Polygon, STRtree
from pack import Writer
from places import BANK, COURT, FOOD, FUEL, HOSPITAL, MALL, MARKET, OFFICE, PHARMACY, PUBLIC, ROOF, SCHOOL, SHOP
from sheets import City, Reader, Sheet, TILE, UNIT, X0, X1, Z0, Z1, ours, save
from where import SKOPJE, kept

AROUND = os.environ.get('AROUND')
NAMED, KNOWN, SHOPS = 32, 64, 128
CANOPY, SHED = 13, 11
BILLBOARD, PANEL = 14, 16
BUSH, PLANE = 12, 10
SPORTS = ('soccer', 'basketball', 'tennis', 'volleyball', 'handball', 'multi', 'other')
GROUNDS = ('hard', 'grass', 'red', 'sand')
turn = lambda a: int(round(a / (2 * math.pi) * 4096)) % 4096

class Town:
    def __init__(self):
        self.city = City(); self.tiles = {(x, z): Sheet(x // 2, z // 2).tile(x, z) for x in range((X1 - X0) // TILE) for z in range((Z1 - Z0) // TILE) if ours(x, z)}
        self.done = any(self.more(t) for t in self.tiles.values())
        at = lambda e: np.asarray(e['line'], float) / UNIT + (X0, Z0)
        self.streets = [(e, LineString(at(e))) for e in self.city.edges if e['way'] < 9 and len(e['line']) > 1]; self.near = STRtree([l for _, l in self.streets])
        self.houses = [(k, i, self.outline(t, h[-1])) for k, t in self.tiles.items() for i, h in enumerate(t.houses)]; self.houses = [h for h in self.houses if h[2] is not None]; self.stand = STRtree([h[2] for h in self.houses])
        self.out = {k: dict(boards=[], courts=[], pumps=[]) for k in self.tiles}; self.count = collections.Counter()
    @staticmethod
    def outline(t, rings):
        p = Polygon(np.asarray(rings[0], float) / UNIT + (t.x0, t.z0)); return p if p.is_valid else p.buffer(0) if p.buffer(0).geom_type == 'Polygon' else None
    @staticmethod
    def more(t):
        """Whether there is anything after the boards that name the streets."""
        r = Reader(t.rest)
        for _ in range(r.vu()):
            r.vs(); r.vs(); r.raw(3)
            for _ in range(r.vu()): r.u8(); r.text()
        return not r.done
    def tile(self, x, z):
        k = int((x - X0) // TILE), int((z - Z0) // TILE); return k if k in self.tiles else None
    def street(self, x, z, most=80, widest=8):
        """The street that is nearest, how far it is, and where on it."""
        p = Point(x, z); best = None
        for j in self.near.query(p, predicate='dwithin', distance=most):
            e, l = self.streets[j]
            if e['way'] > widest or e['flags'] & 4: continue
            d = l.distance(p) - e['width'] / 20
            if best is None or d < best[0]: best = d, e, l, l.project(p)
        return best

def walls(p):
    """Each wall by its ends, and the way out of it."""
    q = np.asarray(p.exterior.coords)[:-1]; side = 1 if p.exterior.is_ccw else -1; out = []
    for a, b in zip(q, np.roll(q, -1, 0)):
        l = math.hypot(*(b - a))
        if l > 1.5: d = (b - a) / l; out.append((a, d, l, np.array([d[1], -d[0]]) * side))
    return out

def trees(town):
    """Hedges, not trees, grow between the two halves of a boulevard."""
    ways = [(e, l) for e, l in town.streets if e['way'] < 6 and e['flags'] & 1]; near = STRtree([l for _, l in ways])
    for t in town.tiles.values():
        if not t.trees: continue
        p = np.array([q[:2] for q in t.trees], float) / UNIT + (t.x0, t.z0); sides = collections.defaultdict(list)
        for i, j in zip(*near.query(shapely.points(p), predicate='dwithin', distance=14)):
            l = ways[j][1]; s = l.project(Point(p[i])); a, b = (np.array(l.interpolate(v).coords[0]) for v in (max(0, s - 2), s + 2)); d = b - a; n = math.hypot(*d)
            if n > 0.5: d /= n; v = p[i] - (a + b) / 2; sides[i].append((d, d[0] * v[1] - d[1] * v[0]))
        for i, l in sides.items():
            if any(a[0] @ b[0] < -0.85 and a[1] < 0 and b[1] < 0 for k, a in enumerate(l) for b in l[k + 1:]):
                x, z, kind, size = t.trees[i]
                if kind >= PLANE: continue
                # One in four is a small tree after all.
                t.trees[i] = (x, z, 0, min(size, 40)) if (x * 7 + z) % 4 == 0 else (x, z, BUSH, 14 + (x + z) % 7); town.count['hedge'] += 1

def posters(town):
    """What Mapillary takes for posters is a shop sign more often than not: only those stay that stand free by a wide street."""
    kept = collections.defaultdict(list)
    for t in town.tiles.values():
        out = []
        for q in t.things:
            if q[3] not in (BILLBOARD, PANEL): out.append(q); continue
            x, z = q[0] / UNIT + t.x0, q[1] / UNIT + t.z0; big = q[3] == BILLBOARD; s = town.street(x, z, 25, 4)
            free = not len(town.stand.query(Point(x, z), predicate='dwithin', distance=9 if big else 6)); far = all(math.hypot(x - a, z - b) > (220 if big else 110) for a, b in kept[q[3]])
            if s and free and far: kept[q[3]].append((x, z)); out.append(q)
            else: town.count['poster gone'] += 1
        t.things = out

LETTER = 6 * 0.066
def boards(town, places):
    """Names over the doors, on the wall that looks at the street, one beside the other."""
    taken = collections.defaultdict(list)
    for sort, name, at in places:
        if sort in (COURT, ROOF, FUEL) or not name: continue
        area = isinstance(at[0], list); g = Polygon(at) if area and len(at) > 3 else Point(at[0] if area else at); c = g.representative_point()
        k = town.tile(c.x, c.y)
        if k is None: continue
        ids = town.stand.query(c, predicate='dwithin', distance=14); best = None
        if area and g.geom_type == 'Polygon':
            g = g.buffer(0); most = max(((g.intersection(town.houses[i][2]).area, i) for i in town.stand.query(g, predicate='intersects')), default=(0, 0))
            if most[0] < 25: continue
            ids = [most[1]]
        for i in ids:
            key, n, p = town.houses[i]; h = town.tiles[key].houses[n]
            if h[4] or h[0] in (8, 9, CANOPY) or h[2] < 28: continue
            for w, (a, d, l, out) in enumerate(walls(p)):
                if l < 2.5: continue
                s = float(np.clip((np.array([c.x, c.y]) - a) @ d, 0, l)); q = a + d * s
                if area: s = l / 2; q = a + d * s
                f = q + out * 1.2
                if any(j != i and town.houses[j][2].contains(Point(f)) for j in town.stand.query(Point(f))): continue
                by = town.street(*(q + out * 2), 60); score = (0 if area else math.hypot(q[0] - c.x, q[1] - c.y)) + 0.6 * (by[0] if by else 60) - 0.12 * min(l, 30)
                if by:
                    v = np.array(by[2].interpolate(by[3]).coords[0]) - q; score += 12 * (v @ out < 0.3 * math.hypot(*v))
                if best is None or score < best[0]: best = score, i, w, a, d, l, out, s
        if best is None: town.count['no wall'] += 1; continue
        _, i, w, a, d, l, out, s = best; key, n, p = town.houses[i]; h = town.tiles[key].houses[n]
        big = area and p.area > 260 and sort != PHARMACY
        if big and not h[5]:
            # The whole house is theirs, and has their name on it.
            town.tiles[key].houses[n] = (h[0], h[1] | NAMED, *h[2:5], name, h[6]); town.count['house named'] += 1; continue
        if big: continue
        wide = min(l - 0.3, len(name) * LETTER + 0.7); room = taken[i, w]; row = 0; spot = None
        for off in sorted(np.arange(-l, l, 0.4), key=abs):
            v = s + off
            if v - wide / 2 < 0.1 or v + wide / 2 > l - 0.1: continue
            if all(abs(v - u) > (wide + o) / 2 + 0.25 for u, o in room): spot = v; break
        if spot is None or wide < 1.2: town.count['no room'] += 1; continue
        room.append((spot, wide)); q = a + d * spot; x, z = q; k = town.tile(x, z)
        if k is None: continue
        town.out[k]['boards'].append((x, z, turn(math.atan2(-out[0], out[1])), sort, wide, min(3.05, h[2] / 10 - 0.85), name)); town.count['board'] += 1
        if sort in (SHOP, FOOD, BANK, PHARMACY, MARKET): h = town.tiles[key].houses[n]; town.tiles[key].houses[n] = (h[0], h[1] | KNOWN | SHOPS, *h[2:])

def box(g):
    """The rectangle round it: middle, way of its length, and half its sides."""
    q = np.asarray(shapely.minimum_rotated_rectangle(g).exterior.coords)[:4]; a, b = q[1] - q[0], q[2] - q[1]; la, lb = math.hypot(*a), math.hypot(*b)
    if la < lb: a, la, lb = b, lb, la
    return (*q.mean(0), math.atan2(a[1], a[0]) % math.pi, la / 2, lb / 2)

def place(x, z, a, long, wide): return shapely.affinity.translate(shapely.affinity.rotate(shapely.box(-long, -wide, long, wide), a, (0, 0), use_radians=True), x, z)

def clear(town, g, houses=()):
    """Takes away what stands on a place that is needed."""
    x0, z0, x1, z1 = g.bounds
    for k in {town.tile(x, z) for x in (x0, x1) for z in (z0, z1)} - {None}:
        t = town.tiles[k]; on = lambda q: g.contains(Point(q[0] / UNIT + t.x0, q[1] / UNIT + t.z0))
        for name in t.LISTS: setattr(t, name, [q for q in getattr(t, name) if not on(q)])
        if houses: t.houses = [h for h in t.houses if not (h[0] in houses and not h[4] and (p := town.outline(t, h[-1])) is not None and p.intersection(g).area > 0.4 * p.area)]

def courts(town, places):
    for sort, name, at in places:
        if sort != COURT or len(at) < 4: continue
        x, z, a, long, wide = box(Polygon(at)); k = town.tile(x, z)
        if k is None or not 5 < long < 75 or not 3 < wide < 50: continue
        sport = next((i for i, s in enumerate(SPORTS) if s in name), None)
        if ',' in name or 'futsal' in name: sport = 5
        if sport is None:
            # By its size, where nobody has said what is played there.
            sport = 0 if long > 28 else 2 if abs(long - 12) < 1.5 and wide < 7 else 1 if long > 11 and wide > 6 else 6
        ground = 3 if 'sand' in name else 2 if any(w in name for w in ('clay', 'tartan')) or sport == 2 else 1 if 'grass' in name or 'turf' in name or (sport == 0 and long > 24 and 'asphalt' not in name and 'concrete' not in name) else 0
        g = place(x, z, a, long, wide)
        if len(town.near.query(g.buffer(-1.5), predicate='intersects')) or any(town.houses[i][2].intersection(g).area > 20 for i in town.stand.query(g)): town.count['court in the way'] += 1; continue
        clear(town, g.buffer(0.5)); town.out[k]['courts'].append((x, z, turn(a), long, wide, sport, ground)); town.count['court ' + SPORTS[sport]] += 1

def beside(town, g):
    """Whether a house is near, with no street between: out there some of the places are only roughly known."""
    for i in town.stand.query(g, predicate='dwithin', distance=22):
        l = shapely.shortest_line(g, town.houses[i][2])
        if not any(town.streets[j][0]['way'] < 8 for j in town.near.query(l, predicate='intersects')): return True
    return False

def pumps(town, places):
    """Petrol stations: the roof over the pumps, whose they are, and where the tall sign with the prices stands."""
    roofs = [Polygon(at) for s, _, at in places if s == ROOF and len(at) > 3]; roofs += [p for k, i, p in town.houses if town.tiles[k].houses[i][0] == CANOPY]; tree = STRtree(roofs); got = []
    for sort, name, at in sorted((p for p in places if p[0] == FUEL), key=lambda p: not isinstance(p[2][0], list)):
        area = isinstance(at[0], list); g = Polygon(at).buffer(0) if area and len(at) > 3 else Point(at[0] if area else at); c = g.centroid; k = town.tile(c.x, c.y)
        if k is None or any(math.hypot(c.x - x, c.y - z) < 45 for x, z in got): continue
        near = [roofs[i] for i in tree.query(g, predicate='dwithin', distance=6 if area else 40) if 40 < roofs[i].area < 900]; s = town.street(c.x, c.y, 90, 7)
        if near: x, z, a, long, wide = box(max(near, key=lambda r: r.area))
        else:
            if not s: continue
            p = np.array(s[2].interpolate(max(0, s[3] - 2)).coords[0]); q = np.array(s[2].interpolate(s[3] + 2).coords[0]); a = math.atan2(*(q - p)[::-1]) % math.pi; spot = None
            # Beside the house of the station, as near to the middle of it as there is room.
            for long, wide in ((8, 4.5), (6, 3.5)):
                for r, w in sorted((r, w) for r in range(0, 33, 4) for w in range(0, 360, 30 if r else 360)):
                    x, z = c.x + r * math.cos(math.radians(w)), c.y + r * math.sin(math.radians(w)); g = place(x, z, a, long, wide)
                    if any(town.houses[i][2].intersects(g) and town.tiles[town.houses[i][0]].houses[town.houses[i][1]][0] not in (CANOPY, SHED) for i in town.stand.query(g)): continue
                    if any(town.streets[j][0]['way'] < 8 and town.streets[j][1].distance(g) < town.streets[j][0]['width'] / 20 + 1 for j in town.near.query(g.buffer(9))): continue
                    if AROUND and not beside(town, g): continue
                    spot = x, z; break
                if spot: break
            if not spot: town.count['no room for pumps'] += 1; continue
            x, z = spot
        long, wide = min(long, 17), min(max(wide, 3), 9); g = place(x, z, a, long, wide)
        clear(town, g.buffer(1), (CANOPY, SHED)); sign = None; s = town.street(x, z, 90, 7)
        if s:
            for off in (long + 6, -long - 6, long + 12, -long - 12, 0):
                q = np.array(s[2].interpolate(float(np.clip(s[3] + off, 0, s[2].length))).coords[0]); d = np.array([x, z]) - q; d /= math.hypot(*d) + 1e-9; q = q + d * (s[1]['width'] / 20 + 3.2)
                if all(l.distance(Point(q)) > e['width'] / 20 + 1.5 for e, l in (town.streets[j] for j in town.near.query(Point(q).buffer(16)))) and not g.buffer(1.5).contains(Point(q)) and not len(town.stand.query(Point(q), predicate='dwithin', distance=1.5)): sign = q; break
        sign = sign if sign is not None else np.array([x, z]); town.out[k]['pumps'].append((x, z, turn(a), long, wide, *sign, turn(math.atan2(*(np.diff([s[2].interpolate(max(0, s[3] - 2)).coords[0], s[2].interpolate(s[3] + 2).coords[0]], axis=0)[0][::-1]))) if s else 0, name)); got.append((c.x, c.y)); town.count['petrol'] += 1

def main():
    town = Town()
    if town.done: return print('there already')
    with open(kept('places.json'), encoding='utf8') as f: places = json.load(f)
    # Between the halves of the Embarcadero there are palms, and no hedges.
    if SKOPJE: trees(town)
    posters(town); boards(town, places); courts(town, places); pumps(town, places); sheets = {}
    for (tx, tz), t in town.tiles.items():
        w = Writer(); o = town.out[tx, tz]; at = lambda x, z: (w.vs(round((x - t.x0) * UNIT)), w.vs(round((z - t.z0) * UNIT)))
        w.vu(len(o['boards']))
        for x, z, a, sort, wide, high, name in o['boards']: at(x, z); w.vu(a); w.u8(sort); w.u8(min(255, round(wide * 10))); w.u8(round(high * 20)); w.text(name)
        w.vu(len(o['courts']))
        for x, z, a, long, wide, sport, ground in o['courts']: at(x, z); w.vu(a); w.vu(round(long * 10)); w.vu(round(wide * 10)); w.u8(sport); w.u8(ground)
        w.vu(len(o['pumps']))
        for x, z, a, long, wide, sx, sz, sa, name in o['pumps']: at(x, z); w.vu(a); w.vu(round(long * 10)); w.vu(round(wide * 10)); at(sx, sz); w.vu(sa); w.text(name)
        t.rest = bytes(t.rest) + bytes(w.b); sheets.setdefault((tx // 2, tz // 2), Sheet(tx // 2, tz // 2)).put(tx, tz, t)
    for s in sheets.values(): save(s.name, s.bytes())
    print(dict(town.count))

if __name__ == '__main__': main()
