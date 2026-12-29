"""
Puts what Mapillary has seen along the streets into the finished files in `public/skopje`, in place of what was only
made up there: lamps, poles and their wires, bins, posters, traffic signs, zebras, and which houses have shops. The
colours of `colours.json` go into `city.sk` as well.
    python tools/skopje/mapped.py folder          (last of all; does nothing the second time; with AROUND=1 only outside the first map)
The folder holds what the map features of Mapillary's API are for each square of 256 m.
"""
import collections, glob, json, os, sys
import cv2, numpy as np, shapely
from scipy.spatial import cKDTree
from shapely import LineString, Point, Polygon, STRtree
from pack import Writer
from sheets import City, Reader, Sheet, X0, X1, Z0, Z1, TILE, UNIT, ours, save
from where import CITY, FIRST, KX, KY, LAT0, LON0, SKOPJE, kept as list_of
from mend import solid
if SKOPJE: import quay as Q

BELL, MAST, POLE, POST = range(4)
BIN, BILLBOARD, CONTAINER, PANEL, CABINET, SIGN = 8, 14, 13, 16, 17, 18
LINE, DROP, ZEBRA = 10, 11, 4
KNOWN, SHOP = 64, 128
# What a sign says, by how its name begins; see `SIGNS` in signpost.ts.
SAYS = [('regulatory--yield', 1), ('regulatory--stop', 2), ('regulatory--priority-road', 3), ('information--pedestrians-crossing', 4), ('regulatory--no-stopping', 5),
        ('regulatory--no-parking', 5), ('information--parking', 6), ('regulatory--no-entry', 7), ('regulatory--maximum-speed-limit-30', 8), ('regulatory--maximum-speed-limit-40', 9),
        ('regulatory--maximum-speed-limit-50', 10), ('regulatory--maximum-speed-limit-20', 11), ('regulatory--keep-right', 12), ('regulatory--one-way', 12), ('regulatory--go-straight', 12),
        ('regulatory--turn-right', 12), ('regulatory--pass-on', 12), ('warning--roadworks', 13), ('warning--road-bump', 14), ('regulatory--roundabout', 15), ('warning--', 16)]

# Signs of America, which look otherwise, by the numbers that `signpost.ts` has for them. Elsewhere there are lamps only as
# close to each other as they stand there, bins and no containers, and what one finds along no street in Skopje.
if not SKOPJE:
    SAYS = [('regulatory--yield', 1), ('regulatory--stop--', 2), ('regulatory--no-parking', 5), ('regulatory--no-stopping', 5), ('information--parking', 6), ('regulatory--no-entry', 7),
            ('regulatory--one-way-left', 20), ('regulatory--one-way-right', 21), ('regulatory--no-left-turn', 22), ('regulatory--no-right-turn', 23), ('regulatory--no-u-turn', 24), ('regulatory--no-turn-on-red', 25),
            *((f'regulatory--maximum-speed-limit-{v}', 26 + k) for k, v in enumerate((15, 20, 25, 30, 35, 40, 45, 50))), ('warning--pedestrians-crossing', 34), ('warning--school-zone', 35), ('warning--', 36)]
HYDRANT, METER, MAILBOX, BENCH, RACK = 19, 20, 21, 1, 22
MORE = [('object--fire-hydrant', HYDRANT, 12, 0.6, 1.6), ('object--parking-meter', METER, 4.5, 0.5, 1.2), ('object--mailbox', MAILBOX, 8, 0.8, 2.5), ('object--bench', BENCH, 3, 1.4, 4.5), ('object--bike-rack', RACK, 3, 0.8, 2.5)]
# How close two of a kind may stand: the same thing is often seen more than once, some metres apart.
APART, BINS, BOXES = (8, 1.6, 4) if SKOPJE else (22, 14, 14)

def read(folder):
    out = collections.defaultdict(list)
    for f in glob.glob(folder + '/*-*.json'):
        for t in json.load(open(f))['things']:
            lon, lat = t['geometry']['coordinates'][:2]; out[t['object_value']].append(((lon - LON0) * KX, -(lat - LAT0) * KY))
    return out

def calm(c):
    """A colour as plaster has it: pictures taken in the evening make walls pinker or bluer than they are."""
    l, a, b = cv2.cvtColor(np.float32([[c]]) / 255, cv2.COLOR_RGB2Lab)[0, 0]; most = 4 if b < 0 else np.interp(np.degrees(np.arctan2(b, a)), [0, 35, 60, 80], [6, 10, 19, 24]); k = min(1, most / (np.hypot(a, b) + 1e-6))
    return [int(v) for v in np.clip(cv2.cvtColor(np.float32([[[l, a * k, b * k]]]), cv2.COLOR_Lab2RGB)[0, 0] * 255, 0, 255)]

def apart(p, far):
    """Leaves out whatever is too close to one that has been taken already."""
    if not len(p): return np.zeros((0, 2))
    p = np.array(p); tree = cKDTree(p); gone = np.zeros(len(p), bool); keep = []
    for i in range(len(p)):
        if gone[i]: continue
        keep.append(i); gone[tree.query_ball_point(p[i], far)] = True
    return p[keep]

class Town:
    def __init__(self):
        self.city = City(); r = Reader(self.city.tail)
        for _ in range(r.vu() if SKOPJE else 0):
            for _ in range(r.vu()): r.vs(); r.vs(); r.u8(); r.u8()
            for _ in range(r.vu()): r.vu(); r.vu()
            for _ in range(r.vu()): r.vu()
        self.done = not r.done; self.before = self.city.tail[:r.at]; self.after = b''; around = os.environ.get('AROUND')
        # Where there is no quay, a nought says so.
        if not SKOPJE: self.done = bool(self.city.tail); self.before = b'\0'
        elif around:
            # There are colours of the first map already, and more after them. A few of those lie just past its edge;
            # once there are many out there, this has been done.
            keys = []
            for _ in range(r.vu()): keys.append(r.vu()); r.raw(4 * r.u8())
            self.after = self.city.tail[r.at:]; self.done = sum(not (FIRST[0] <= X0 + k // 256 * 256 < FIRST[1] and FIRST[2] <= Z0 + k % 256 * 256 < FIRST[3]) for k in keys) > 100
        if self.done: return
        at = lambda q: np.asarray(q, float) / UNIT + (X0, Z0)
        self.roads = [e for e in self.city.edges if e['way'] < 9 and len(e['line']) > 1]; self.lines = [LineString(at(e['line'])) for e in self.roads]; self.tree = STRtree(self.lines)
        self.tiles = {(tx, tz): Sheet(tx // 2, tz // 2).tile(tx, tz) for tx in range((X1 - X0) // TILE) for tz in range((Z1 - Z0) // TILE) if ours(tx, tz)}
        self.houses, self.of = [], []
        for t in self.tiles.values():
            for k, h in enumerate(t.houses): self.houses.append(solid(Polygon(h[-1][0] / UNIT + (t.x0, t.z0)))); self.of.append((t, k))
        self.built = STRtree(self.houses); g = Q.river() if SKOPJE else Polygon(); self.wet = g.buffer(17); shapely.prepare(self.wet)
    def tile(self, x, z): return self.tiles.get((int((x - X0) // TILE), int((z - Z0) // TILE)))
    def beside(self, p, least, most=4.0, reach=15, round_=0.45, widest=8):
        """The place next to a street that belongs to one that was measured: street, side, how far along, place and direction."""
        q = Point(p); ids = [i for i in self.tree.query(q.buffer(reach), predicate='intersects') if self.roads[i]['way'] <= widest and self.roads[i]['deck'] is None]
        if not ids or self.wet.contains(q): return None
        half = lambda i: self.roads[i]['width'] / 20; i = min(ids, key=lambda i: self.lines[i].distance(q) - half(i) + (self.roads[i]['way'] == 8) * 3); l = self.lines[i]
        s = float(np.clip(l.project(q), 0.5, max(0.5, l.length - 0.5))); a, b, m = (np.array(l.interpolate(v).coords[0]) for v in (max(0, s - 1.5), min(l.length, s + 1.5), s))
        t = b - a; t /= np.hypot(*t) + 1e-9; n = np.array([-t[1], t[0]]); lat = (np.array(p) - m) @ n; side = 1 if lat >= 0 else -1
        for d in (np.clip(abs(lat), half(i) + least, half(i) + most), half(i) + least):
            r = m + n * side * d; pt = Point(r)
            if any(self.lines[j].distance(pt) < half(j) + (3 if least > 4 else min(least, 0.5)) for j in self.tree.query(pt.buffer(12), predicate='intersects')): continue
            if len(self.built.query(pt, predicate='dwithin', distance=round_)): continue
            return i, side, s, r, float(np.arctan2(t[1], t[0]))
        return None

def facing(town, b, wrong=False):
    """Which way somebody drives who is to read it: on the right, or the only way there is."""
    back = b[1] < 0 if not town.roads[b[0]]['flags'] & 1 else wrong
    return b[4] + np.pi * back

turn = lambda a: int(round(a / (2 * np.pi) * 256)) & 255

def main(folder):
    town = Town()
    if town.done: return print('there already')
    seen = read(folder); count = collections.Counter(); stuff = {k: collections.defaultdict(list) for k in ('lamps', 'things', 'fences', 'stripes')}
    def put(kind, x, z, *more):
        t = town.tile(x, z)
        if t is None: return False
        stuff[kind][id(t)].append((int(round((x - t.x0) * UNIT)), int(round((z - t.z0) * UNIT)), *more)); return True
    # --- Lamps and poles ---
    poles = apart(seen['object--support--utility-pole'], 5); lights = apart(seen['object--street-light'], 5)
    if len(poles): lights = lights[cKDTree(poles).query(lights)[0] > 3.5]
    rows = collections.defaultdict(list); had = collections.Counter()
    for kind, many in ((POLE, poles), (None, lights)):
        for p in many:
            b = town.beside(p, 0.75, 3.4)
            if b: rows[b[0], b[1]].append((b[2], b[3], b[4], kind)); had[b[0]] += 1
    for (i, side), row in rows.items():
        e = town.roads[i]; row.sort(key=lambda q: q[0]); kept = []
        for s, r, yaw, kind in row:
            if kept and s - kept[-1][0] < APART:
                if kind == POLE and kept[-1][3] != POLE: kept[-1] = (s, r, yaw, kind)
                continue
            kept.append((s, r, yaw, kind))
        for s, r, yaw, kind in kept:
            k = POLE if kind == POLE else MAST if e['way'] <= (4 if SKOPJE else 6) else POST if not SKOPJE else BELL if np.hypot(*r) < 1100 else POST
            count['pole' if k == POLE else 'lamp'] += put('lamps', *r, turn(yaw - side * np.pi / 2), k)
        wired = [q for q in kept if q[3] == POLE]
        for a, b in zip(wired, wired[1:]):
            if b[0] - a[0] < 58:
                m = (a[1] + b[1]) / 2; t = town.tile(*m)
                if t: stuff['fences'][id(t)].append((LINE, np.round((np.array([a[1], b[1]]) - (t.x0, t.z0)) * UNIT).astype(int))); count['wire'] += 1
        # Which house a wire goes to is a guess, and downtown they lie under the ground.
        for s, r, yaw, _ in wired if CITY['invent'] else ():
            j = town.built.query_nearest(Point(r), max_distance=20, all_matches=False)
            if len(j) and (t := town.tile(*r)):
                w = shapely.get_coordinates(shapely.shortest_line(Point(r), town.houses[j[0]]))
                if np.hypot(*(w[1] - w[0])) > 2.5: stuff['fences'][id(t)].append((DROP, np.round((w - (t.x0, t.z0)) * UNIT).astype(int))); count['drop'] += 1
    # A street that has been looked at has only the lamps that were seen there.
    looked = {i for i, n in had.items() if n >= max(2, town.lines[i].length / 80)}
    # --- What stands on the pavement ---
    solid_ = []
    for p in apart(seen['object--sign--advertisement'], 13):
        b = town.beside(p, 4.6, 7, 16, 3.6, 4)
        if b and (not solid_ or np.min(np.hypot(*(np.array(solid_) - b[3]).T)) > 70): solid_.append(b[3]); count['billboard'] += put('things', *b[3], turn(facing(town, b)), BILLBOARD, 8); continue
        b = town.beside(p, 1.1, 3.2, 12, 1.1)
        if b: count['panel'] += put('things', *b[3], turn(facing(town, b)), PANEL, 4)
    for p in apart(seen['object--trash-can'], BINS):
        b = town.beside(p, 1.0, 4.5, 14, 0.8)
        if b: big = SKOPJE and town.roads[b[0]]['way'] > 3; count['container' if big else 'bin'] += put('things', *b[3], turn(b[4]), CONTAINER if big else BIN, 4)
    for p in apart(seen['object--junction-box'], BOXES):
        b = town.beside(p, 1.2, 4.5, 14, 0.6)
        if b: count['cabinet'] += put('things', *b[3], turn(b[4] - b[1] * np.pi / 2), CABINET, 4)
    for name, kind, far, least, most in () if SKOPJE else MORE:
        for p in apart(seen[name], far):
            b = town.beside(p, least, most, 12, 0.4, 7 if kind != BENCH else 8)
            if b: count[name.split('--')[1]] += put('things', *b[3], turn(b[4] - b[1] * np.pi / 2), kind, 4)
    for name, places in seen.items():
        say = next((k for start, k in SAYS if name.startswith(start)), None)
        if say is None: continue
        for p in apart(places, 9):
            b = town.beside(p, 0.6, 2.4, 12, 0.5, 7)
            if b: count['sign'] += put('things', *b[3], turn(facing(town, b, say == 7)), SIGN, say)
    for p in apart(seen['marking--discrete--crosswalk-zebra'], 12):
        q = Point(p); ids = [i for i in town.tree.query(q.buffer(7), predicate='intersects') if town.roads[i]['way'] < 7 and town.roads[i]['deck'] is None]
        if not ids: continue
        i = min(ids, key=lambda i: town.lines[i].distance(q)); l = town.lines[i]; s = l.project(q); h = town.roads[i]['width'] / 20 - 0.25
        if min(s, l.length - s) < h + 3: continue
        a, b, m = (np.array(l.interpolate(v).coords[0]) for v in (s - 1, s + 1, s)); t = (b - a) / np.hypot(*(b - a)); n = np.array([-t[1], t[0]]) * h; T = town.tile(*m)
        if T is None: continue
        at = (T.x0, T.z0); own = [q[0] / UNIT + at for k, q in T.stripes if k == ZEBRA]
        if any(np.hypot(*(o - m)) < 16 for o in own): continue
        stuff['stripes'][id(T)].append((ZEBRA, np.round((np.array([m - n, m + n]) - at) * UNIT).astype(int))); count['zebra'] += 1
    # --- Shops, only where one has seen a sign ---
    every = np.array([p for ps in seen.values() for p in ps]); near = cKDTree(every); shops = set()
    for p in seen['object--sign--store']:
        j = town.built.query_nearest(Point(p), max_distance=16, all_matches=False)
        if len(j): shops.add(int(j[0]))
    for j, (t, k) in enumerate(town.of):
        c = town.houses[j].centroid
        if c.is_empty: continue
        h = t.houses[k]; flag = (KNOWN if near.query((c.x, c.y))[0] < 32 else 0) | (KNOWN | SHOP if j in shops else 0)
        if flag: t.houses[k] = (h[0], h[1] | flag, *h[2:]); count['known house'] += 1; count['shop'] += j in shops
    # --- Out with what was made up, and in with what is there ---
    centre = np.array([p for k in ('object--trash-can',) for p in seen[k]]); bins = cKDTree(centre); ads = cKDTree(np.array(seen['object--sign--advertisement']))
    for t in town.tiles.values():
        at = np.array([t.x0, t.z0]); out = []; gone = []
        for q in t.lamps:
            p = np.array(q[:2]) / UNIT + at; i = town.tree.nearest(Point(p))
            (gone if i in looked and not town.wet.contains(Point(p)) else out).append(q)
        t.lamps = out + stuff['lamps'][id(t)]; lost = np.array([q[:2] for q in gone if q[3] == POLE]).reshape(-1, 2)
        loose = lambda c: len(lost) and np.hypot(*(lost - c).T).min() < 24
        lines = [(k, q) for k, q in t.fences if k not in (LINE, DROP)]
        for k, q in t.fences:
            if k == DROP and not loose(q[0]) and not loose(q[-1]): lines.append((k, q))
            elif k == LINE:
                run = [q[:0]]
                for c in q:
                    if loose(c): run.append(q[:0])
                    else: run[-1] = np.vstack([run[-1], c])
                lines += [(k, r) for r in run if len(r) > 1]
        t.fences = lines + stuff['fences'][id(t)]
        keep = lambda q: not (q[3] in (BIN, CONTAINER) and bins.query(np.array(q[:2]) / UNIT + at)[0] < 60 or q[3] == BILLBOARD and ads.query(np.array(q[:2]) / UNIT + at)[0] < 130)
        was = len(t.things); t.things = [q for q in t.things if keep(q)]; count['made up, taken away'] += was - len(t.things) + len(gone); t.things += stuff['things'][id(t)]; t.stripes += stuff['stripes'][id(t)]
    sheets = {}
    for (tx, tz), t in town.tiles.items(): sheets.setdefault((tx // 2, tz // 2), Sheet(tx // 2, tz // 2)).put(tx, tz, t)
    for s in sheets.values(): save(s.name, s.bytes())
    w = Writer(); tones = json.load(open(list_of('colours.json'))); w.vu(len(tones))
    for k, cs in tones.items():
        i, j = map(int, k.split('-')); w.vu(i * 256 + j); w.u8(len(cs)); top = max(c[0] for c in cs)
        for c in cs: w.u8(max(1, round(c[0] / top * 255))); [w.u8(v) for v in calm(c[1:])]
    town.city.tail = town.before + bytes(w.b) + town.after; save('city.sk', town.city.bytes()); print(dict(count))

if __name__ == '__main__': main(sys.argv[1])
