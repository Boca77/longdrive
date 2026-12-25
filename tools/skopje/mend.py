"""
Adds streets that the open data does not have yet to the finished files in `public/skopje`.
    python tools/skopje/mend.py          (after build.py; does nothing where a street is there already)
They are listed in `missing.json`: what `missing.py` has found, and a few put down by hand. An end within five metres of a
street, or of the end of one, is joined to it.
"""
import json, os
import numpy as np, shapely, shapely.ops
from shapely import LineString, Point, Polygon
from sheets import City, Sheet, X0, Z0, TILE, UNIT, save

ROAD, WALK, PLAZA, LOT, DIRT, VERGE, PATH = range(1, 8)
RESIDENTIAL, RAIL, LINE, DROP = 5, 5, 10, 11

def metres(q): return np.asarray(q, float) / UNIT + (X0, Z0)
def units(p): return np.round((np.asarray(p, float) - (X0, Z0)) * UNIT).astype(int)
def flat(g): return [p for p in shapely.get_parts(shapely.get_parts(shapely.make_valid(g) if not g.is_valid else g)) if p.geom_type == 'Polygon' and p.area > 0.4]

def solid(g):
    """Only the areas of whatever came of an operation."""
    if g.is_valid and g.geom_type in ('Polygon', 'MultiPolygon'): return g
    p = [q for q in shapely.get_parts(shapely.get_parts(shapely.make_valid(g))) if q.geom_type == 'Polygon']
    return shapely.multipolygons(p) if p else Polygon()

class Net:
    """The streets once more, in a form in which the nearest is quickly found."""
    def __init__(self, city):
        self.at = [metres(q[:2]) for q in city.nodes]; self.used = np.zeros(len(self.at), bool)
        for e in city.edges:
            if e['way'] < 10: self.used[[e['a'], e['b']]] = True
        self.lines = [self.line(e) for e in city.edges]
    def line(self, e): return LineString(metres(e['line'])) if len(e['line']) > 1 and e['way'] < 10 else LineString()
    def node(self, p): self.at.append(metres(p)); self.used = np.append(self.used, True)

def join(city, net, p):
    """The junction at a place, for which a street is cut in two if need be."""
    q = Point(p); far = np.hypot(*(np.array(net.at) - p).T); far[~net.used] = 1e9; best = int(far.argmin())
    if far[best] < 3.5: return best
    d = shapely.distance(np.array(net.lines, object), q); d = np.where(np.isnan(d), 1e9, d); i = int(d.argmin())
    city.nodes.append((*map(int, units(p)), 0)); n = len(city.nodes) - 1
    if d[i] > 5 or city.edges[i]['deck'] is not None: net.node(units(p)); return n
    e = city.edges[i]; line = LineString(metres(e['line'])); s = line.project(q); at = units(line.interpolate(s).coords[0])
    if min(s, line.length - s) < 1.5: city.nodes.pop(); return e['a'] if s < 2 else e['b']
    city.nodes[n] = (*map(int, at), 0); net.node(at)
    a, b = (np.round((shapely.get_coordinates(shapely.ops.substring(line, *r)) - (X0, Z0)) * UNIT).astype(int) for r in ((0, s), (s, line.length)))
    a[-1] = b[0] = at; city.edges.append({**e, 'a': n, 'line': b}); e.update(b=n, line=a); net.lines[i] = net.line(e); net.lines.append(net.line(city.edges[-1]))
    return n

def street(city, net, name, width, pts):
    """Puts one in the network. Returns the line it has there, or nothing if it was there before."""
    mid = LineString(pts); ends = [join(city, net, np.array(p, float)) for p in (pts[0], pts[-1])]
    line = np.array([city.nodes[ends[0]][:2], *(units(pts[1:-1]) if len(pts) > 2 else []), city.nodes[ends[1]][:2]])
    if ends[0] == ends[1] or any({e['a'], e['b']} == set(ends) and abs(LineString(metres(e['line'])).length - mid.length) < 4 for e in city.edges if len(e['line']) > 1): return None
    if name and name not in city.names: city.names.append(name)
    city.edges.append(dict(way=RESIDENTIAL, flags=0, width=round(width * 10), lanes=0x11, name=city.names.index(name) + 1 if name else 0, a=ends[0], b=ends[1], line=line, deck=None))
    net.lines.append(net.line(city.edges[-1]))
    return LineString(metres(line))

def pave(squares, line, width):
    """Lays it, with a kerb on both sides, and takes away what was in its way."""
    road = line.buffer(width / 2, quad_segs=3); walk = line.buffer(width / 2 + 0.95, quad_segs=3); clear = walk.buffer(0.35)
    x0, z0, x1, z1 = clear.bounds
    for tx in range(int((x0 - X0) // TILE), int((x1 - X0) // TILE) + 1):
        for tz in range(int((z0 - Z0) // TILE), int((z1 - Z0) // TILE) + 1):
            t = squares.get((tx, tz)) or squares.setdefault((tx, tz), Sheet(tx // 2, tz // 2).tile(tx, tz)); at = np.array([t.x0, t.z0]); box = shapely.box(*at, *(at + TILE))
            out = lambda q: np.asarray(q, float) / UNIT + at
            back = lambda g: np.round((shapely.get_coordinates(g) - at) * UNIT).astype(int)
            poly = lambda rs: Polygon(out(rs[0]), [out(q) for q in rs[1:] if len(q) > 2])
            around = clear.buffer(12); here = [h for h in t.houses if around.intersects(shapely.box(*out(h[-1][0]).min(0), *out(h[-1][0]).max(0)))]
            for h in here:
                g = poly(h[-1]); assert g.distance(line) > width / 2 + 0.3, f'a house stands in the way at {g.centroid}'
            built = shapely.union_all([solid(poly(h[-1])).buffer(0.1) for h in here] or [Polygon()])
            near = lambda g: g is not None and g.intersects(walk); reach = shapely.box(*walk.bounds)
            old = [(k, solid(poly(rs)) if reach.intersects(shapely.box(*out(rs[0]).min(0), *out(rs[0]).max(0))) else None, rs) for k, rs in t.surfaces]
            new = []
            for k, g, rs in old:
                if not near(g): new.append((k, rs)); continue
                if k == ROAD: continue
                new += [(k, p) for p in flat(shapely.difference(g, road if k in (WALK, PLAZA, LOT, DIRT) else walk, grid_size=1 / UNIT))]
            paved = shapely.union_all([g for k, g, _ in old if k == ROAD and near(g)] + [road], grid_size=1 / UNIT)
            # Corners are rounded off, as they are everywhere else.
            corner = paved.buffer(3, quad_segs=3).buffer(-3, quad_segs=3).intersection(line.interpolate(0).buffer(9).union(line.interpolate(1, normalized=True).buffer(9)))
            paved = shapely.simplify(shapely.union(paved, shapely.difference(corner, built.buffer(0.6)), grid_size=1 / UNIT), 0.05).intersection(box); paved = solid(paved)
            new = [(k, q) for k, g in new for q in ([g] if isinstance(g, list) else [p for p in flat(shapely.difference(g, paved, grid_size=1 / UNIT))])]
            taken = shapely.union_all([paved, built, *[poly(rs) if isinstance(rs, list) else rs for k, rs in new if not isinstance(rs, list) and rs.intersects(walk)]])
            kerb = shapely.difference(walk, taken, grid_size=1 / UNIT).intersection(box)
            new += [(ROAD, p) for p in flat(paved)] + [(WALK, p) for p in flat(kerb.buffer(-0.1).buffer(0.1))]
            rings = lambda p: [back(r)[:-1] for r in (p.exterior, *p.interiors)]
            t.surfaces = [(k, g if isinstance(g, list) else rings(shapely.set_precision(g, 1 / UNIT))) for k, g in new]
            for name in t.LISTS: setattr(t, name, [q for q in getattr(t, name) if Point(out(q[:2])).distance(walk) > (1.6 if name in ('trees', 'cars') else 0.2)])
            fences = []
            for k, q in t.fences:
                g = LineString(out(q)) if len(q) > 1 else None
                if g is None or k in (LINE, DROP) or not g.intersects(clear): fences.append((k, q)); continue
                fences += [(k, back(p)) for p in shapely.get_parts(shapely.difference(g, clear)) if p.length > 0.6]
            # Gardens end in a low wall along it, but for the ways in.
            others = shapely.union_all([paved.buffer(0.5), built.buffer(0.4), *[g.buffer(0.9) for k, g, _ in old if g is not None and k in (LOT, DIRT, PATH, PLAZA)]])
            for side in (1, -1):
                g = shapely.offset_curve(line, side * (width / 2 + 1.1), join_style='mitre').intersection(box)
                for p in shapely.get_parts(shapely.difference(g, others)):
                    for s in np.arange(0, p.length - 2, 15): fences.append((RAIL, back(shapely.ops.substring(p, s, min(p.length, s + 11.5)))))
            t.fences = [f for f in fences if len(f[1]) > 1]

def main():
    city = City(); net = Net(city); laid = []; there = 0
    for name, width, pts in [(m['name'], m['width'], m['line']) for m in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'missing.json'), encoding='utf8'))]:
        line = street(city, net, name, width, pts)
        if line is None: there += 1
        else: laid.append((line, width))
    print('streets laid', len(laid), 'there already', there)
    if not laid: return
    squares = {}
    for line, width in laid: pave(squares, line, width)
    # A wall along one of them may have been put across the next, or reach over from the square beside it.
    for line, _ in laid:
        x0, z0, x1, z1 = line.buffer(30).bounds
        for tx in range(int((x0 - X0) // TILE), int((x1 - X0) // TILE) + 1):
            for tz in range(int((z0 - Z0) // TILE), int((z1 - Z0) // TILE) + 1):
                if (tx, tz) not in squares: squares[tx, tz] = Sheet(tx // 2, tz // 2).tile(tx, tz)
    every = shapely.union_all([l.buffer(w / 2 + 0.9) for l, w in laid]); shapely.prepare(every)
    for (tx, tz), t in squares.items():
        at = np.array([t.x0, t.z0]); fences = []
        for k, q in t.fences:
            g = LineString(q / UNIT + at) if k not in (LINE, DROP) and len(q) > 1 else None
            if g is None or not every.intersects(g): fences.append((k, q)); continue
            fences += [(k, np.round((shapely.get_coordinates(p) - at) * UNIT).astype(int)) for p in shapely.get_parts(g - every) if p.length > 0.6]
        t.fences = fences
    sheets = {}
    for (tx, tz), t in squares.items(): sheets.setdefault((tx // 2, tz // 2), Sheet(tx // 2, tz // 2)).put(tx, tz, t)
    for sheet in sheets.values(): save(sheet.name, sheet.bytes())
    save('city.sk', city.bytes()); print('streets', len(city.edges), 'files', len(sheets))

if __name__ == '__main__': main()
