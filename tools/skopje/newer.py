"""
Adds what OpenStreetMap has got since the city was made, in the finished files in `public/skopje`: streets and tracks, a bridge
over the Vardar, houses and halls, and the roofs over the toll station and the borders. They are listed in `newer.json`, as of
29 December 2026, and each was looked for in pictures from above first. How high the houses are is a guess.
    python tools/skopje/newer.py          (last of all, after free.py; does nothing the second time)
"""
import json, os
import numpy as np, shapely
from shapely import LineString, Point, Polygon
from bridges import WATER, lay
from corners import DIRT, LOT, PLAZA, ROAD, WALK, Ground, solid
from free import cut, along
from level import Land
from mend import Net, metres, street, units
from sheets import City, save

UNPAVED, CANOPY = 8, 13
ALL = ('trees', 'lamps', 'cars', 'things')

def water(g, line):
    """The river below a bridge."""
    near = line.buffer(60); return shapely.union_all([solid(Polygon(g.out(t, rs[0]), [g.out(t, r) for r in rs[1:] if len(r) > 2])).buffer(0.06) for t in g.over(near) for k, rs in t.surfaces if k == WATER and len(rs[0]) > 2])

def made(g, city, net, land, s):
    """Lays one street. What is made of earth or lies in a yard has no kerb."""
    line = street(city, net, s['name'], s['width'], s['line'])
    if line is None: return 0
    e = city.edges[-1]; e.update(way=s['way'], flags=UNPAVED if s['made'] == DIRT else 0)
    if s['bridge']: print('bridge', round(lay(land, water(g, line), e)), 'm')
    g.lay(s['made'], line.buffer(s['width'] / 2 + 0.1, quad_segs=3), spare=(ROAD, PLAZA, LOT, WATER) if s['made'] == DIRT else (ROAD,))
    room = line.buffer(s['width'] / 2 + 0.5, quad_segs=3); g.clear(room.buffer(0.9), 'trees', 'cars'); g.clear(room, 'lamps', 'things'); g.unfence(room)
    return line.length

def shorten(g, city, drive):
    """Leaves only the beginning of a drive that ran through three houses."""
    x, z = drive['at']; i = min((i for i, e in enumerate(city.edges) if e['way'] == 8 and len(e['line']) > 1), key=lambda i: LineString(metres(city.edges[i]['line'])).distance(Point(x, z)))
    e = city.edges[i]; p = metres(e['line']); first = np.hypot(*(p[0] - (x, z))) < np.hypot(*(p[-1] - (x, z))); p = p[::-1] if first else p; q = cut(p, [drive['keep']]); q = q[along(q) <= drive['keep'] + 0.41]
    n = e['a'] if first else e['b']; assert sum(n in (f['a'], f['b']) for f in city.edges) == 1, 'only the end of a blind alley may move'
    strip = LineString(p).buffer(e['width'] / 20 + 0.3, cap_style='flat') - LineString(q).buffer(e['width'] / 20 + 0.3)
    for t in g.over(strip):
        kept = []
        for k, rs in t.surfaces:
            s = solid(Polygon(g.out(t, rs[0]), [g.out(t, r) for r in rs[1:] if len(r) > 2])) if k in (LOT, WALK) and len(rs[0]) > 2 else None
            if s is None or not s.intersects(strip): kept.append((k, rs)); continue
            kept += [(k, [g.back(t, r.coords)[:-1] for r in (a.exterior, *a.interiors)]) for a in shapely.get_parts(solid(s - strip)) if a.area > 0.5]
        t.surfaces = kept
    line = units(q); e['line'] = line[::-1] if first else line; city.nodes[n] = (*map(int, line[-1]), city.nodes[n][2])

def main():
    data = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'newer.json'), encoding='utf8')); g = Ground(); first = Polygon(data['houses'][0]['ring']).representative_point()
    if any(len(h[-1][0]) > 2 and Polygon(g.out(t, h[-1][0])).contains(first) for t in g.over(first.buffer(1)) for h in t.houses): return print('there already')
    city = City(); land = Land(city); net = Net(city)
    for y in data['yards']: p = solid(Polygon(y)); g.lay(LOT, p, spare=(ROAD,)); g.clear(p, 'trees', 'things', 'lamps'); g.unfence(p)
    long = [made(g, city, net, land, s) for s in data['streets']]; shorten(g, city, data['drive'])
    for h in data['houses']:
        for x, z in h['instead']: g.raze(x, z)
        p = Polygon(h['ring'])
        # Below a roof on posts there may be cars and paving.
        g.clear(p.buffer(0.6), *(('trees',) if h['kind'] == CANOPY else ALL)); g.clear(p.buffer(1.4), 'trees')
        if h['kind'] != CANOPY: g.clear(p.buffer(1.8), 'cars'); g.unfence(p)
        g.build(h['ring'], h['kind'], h['top'], h['roof'], name=h['name'], seed=h['osm'] % 251)
    g.close(); save('city.sk', city.bytes()); print('streets', sum(v > 0 for v in long), 'of', len(long), 'km', round(sum(long) / 1000, 2), 'houses', len(data['houses']))

if __name__ == '__main__': main()
