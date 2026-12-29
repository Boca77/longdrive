"""
Puts back the bridges that got lost, in the finished files in `public/skopje`. When the quay was built, streets over the
smaller stretches of water came to lie on the bed of the river. And the bridge of the civilizations lost the ways that led
up to it, so that it stood in the middle of the Vardar and touched neither bank. The footbridge at Vlajko is made level.
    python tools/skopje/bridges.py          (after avenues.py; does nothing the second time)
"""
import numpy as np, shapely
from shapely import LineString, Point, Polygon
from sheets import City, Sheet, TILE, UNIT, X0, X1, Z0, Z1, save
from level import Land
from mend import metres

WATER, RAIL, DECK, BRIDGE, FINE = 9, 15, 4, 16, 32
# How far from the water a bridge may begin, how far apart its points are, and how high a deck lies over the ground there.
REACH, STEP, LIFT = 16, 4, 0.06
# The bridge of the civilizations: the points where its two ways part and meet, the two ends of the walks along the quay
# that it leads to, how wide it is there, and how much higher than those it is in the middle.
EYE, WAY, WIDE, RISE = (((71.2, 62.6), (84.7, 44.2)), ((47.5, 94.9), (31.8, 114.2))), 10, 5, 2.3

# The footbridge at Vlajko: its middle, which way it runs, and how high one walks there.
VLAJKO = (-4757.7, -1062.4), 1.894, 64.9

def wet():
    """The rivers, without the basins in the parks: those have their own floor, on which paths are laid."""
    parts = []
    for tx in range((X1 - X0) // TILE):
        for tz in range((Z1 - Z0) // TILE):
            t = Sheet(tx // 2, tz // 2).tile(tx, tz)
            parts += [Polygon(rs[0] / UNIT + (t.x0, t.z0), [q / UNIT + (t.x0, t.z0) for q in rs[1:] if len(q) > 2]).buffer(0.06) for k, rs in t.surfaces if k == WATER and len(rs[0]) > 2]
    g = shapely.union_all([g for g in shapely.get_parts(shapely.union_all(parts)) if g.length ** 2 / 16 / g.area > 12]); shapely.prepare(g)
    return g

def ashore(land, line, s, way):
    """Where the bank is no steeper any more, going away from the water."""
    end = line.length if way > 0 else 0; at = lambda v: land.height([line.interpolate(v).coords[0]])[0]
    for _ in range(REACH):
        if abs(end - s) < 1: return end
        if at(s + way) - at(s) < 0.09 and at(s) > land.river([line.interpolate(s).coords[0]])[0] + 0.6: return s
        s += way
    return s

def lay(land, water, e):
    """Gives a street a deck wherever it is under water. Says how long that is."""
    p = metres(e['line']); line = LineString(p); part = line.intersection(water); long = 0
    # What ends in the water, like the way down to a pond, is no bridge.
    if part.length < 4 or any(water.contains(Point(c)) for c in (p[0], p[-1])): return 0
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; own = {float(v): d for v, d in zip(s, e['deck'] or [0] * len(s))}
    spans = []
    for g in shapely.get_parts(shapely.line_merge(part) if part.geom_type != 'LineString' else part):
        if g.length < 2: continue
        a, b = sorted(line.project(Point(g.coords[k])) for k in (0, -1)); q = np.arange(a, b, 2.0); c = np.array([line.interpolate(v).coords[0] for v in q])
        if any(own[v] for v in own if a <= v <= b) or (land.height(c) - land.river(c)).min() > -0.3: continue
        a, b = ashore(land, line, a, -1), ashore(land, line, b, 1)
        # Far up a stream the water of the map lies higher than both its banks: nothing can be led over that.
        if min(land.height([line.interpolate(v).coords[0]])[0] - land.river([line.interpolate(v).coords[0]])[0] for v in (a, b)) < 0.2: continue
        if spans and a - spans[-1][1] < 6: spans[-1][1] = b
        else: spans.append([a, b])
    for a, b in spans:
        ya, yb = (land.height([line.interpolate(v).coords[0]])[0] + LIFT for v in (a, b)); n = max(2, round((b - a) / STEP)); long += b - a
        for v in [v for v in own if a - 0.5 < v < b + 0.5 and v not in (0.0, float(s[-1]))]: del own[v]
        for v in np.linspace(a, b, n + 1): own[float(v)] = round((ya + (yb - ya) * (v - a) / (b - a)) * FINE) + 1
    if not spans: return 0
    at = sorted(own); q = np.round((np.array([line.interpolate(v).coords[0] for v in at]) - (X0, Z0)) * UNIT).astype(int); q[0], q[-1] = e['line'][0], e['line'][-1]
    e.update(line=q, deck=[own[v] for v in at], flags=e['flags'] | DECK | BRIDGE)
    return long

def eye(city, land):
    """Leads the bridge of the civilizations to the quay on both sides, in one arch from the one to the other."""
    name = next(i + 1 for i, n in enumerate(city.names) if n.startswith('Мост на цивилизациите')); at = np.array([metres(n[:2]) for n in city.nodes])
    node = lambda p, used: used[int(np.hypot(*(at[used] - p).T).argmin())]
    walks = sorted({n for e in city.edges if e['way'] == WAY for n in (e['a'], e['b'])}); own = sorted({n for e in city.edges if e['name'] == name for n in (e['a'], e['b'])})
    ends = [(node(p, own), node(q, walks)) for p, q in EYE]
    if any({e['a'], e['b']} == set(ends[0]) for e in city.edges): return 0
    for a, b in ends:
        pts = np.linspace(at[a], at[b], 7); line = np.round((pts - (X0, Z0)) * UNIT).astype(int); line[0], line[-1] = city.nodes[a][:2], city.nodes[b][:2]
        city.edges.append(dict(way=WAY, flags=DECK | BRIDGE, width=round(WIDE * 10), lanes=0, name=name, a=a, b=b, line=line, deck=[1] * len(line)))
    p, q = (at[b] for _, b in ends); d = q - p; h = land.height([p, q]) + LIFT
    # What joins its two ways in the middle has no name of its own.
    mid = [e for e in city.edges if e['deck'] is not None and (e['name'] == name or {e['a'], e['b']} <= set(own))]
    for e in mid:
        t = np.clip((metres(e['line']) - p) @ d / (d @ d), 0, 1); e['deck'] = [round(v * FINE) + 1 for v in h[0] + (h[1] - h[0]) * t + RISE * 4 * t * (1 - t)]
    return len(ends)

def vlajko(city):
    """Makes the footbridge at Vlajko level from tower to tower, with the stairs outside of them."""
    (x, z), a, high = VLAJKO; cos, sin = np.cos(a), np.sin(a); there = lambda p: np.stack([(p - (x, z)) @ (cos, sin), (p - (x, z)) @ (-sin, cos)], 1); back = lambda q: np.round((np.stack([x + q[:, 0] * cos - q[:, 1] * sin, z + q[:, 0] * sin + q[:, 1] * cos], 1) - (X0, Z0)) * UNIT).astype(int)
    name = city.names.index('Влајко') + 1; main = next(e for e in city.edges if e['name'] == name and e['deck'])
    if max(main['deck']) == round(high * FINE) + 1: return 0
    own = [e for e in city.edges if e['deck'] and e['way'] == main['way'] and np.abs(there(metres(e['line']))).max() < 60]; node = min((main['a'], main['b']), key=lambda n: there(metres([city.nodes[n][:2]]))[0, 0])
    # Where the ways part moves from between the towers to behind them.
    spot = back(np.array([[-25.1, -0.3]]))[0]; city.nodes[node] = (int(spot[0]), int(spot[1]), *city.nodes[node][2:])
    for e in own:
        q = there(metres(e['line'])); first = e['a'] == node; last = e['b'] == node
        if e is main:
            u = np.array([-25.1, -19.5, -13.3, -6, 1.2, 8.5, 13.6, 20, 26, 32.6]); q = np.r_[np.stack([u, np.interp(u, [0, 18, 37], [-0.3, -0.3, 0.2])], 1), q[-1:]] if first else None; y = [*np.interp(u, [13.6, 32.6], [high, 59.95]), None]
        elif abs(q[0, 1] - q[-1, 1]) > 20:
            # The two ramps along the pavement.
            if first or last: q[:, 0] = np.where(np.abs(q[:, 1]) < 24, np.minimum(q[:, 0], -25), q[:, 0]); y = np.interp(np.abs(q[:, 1]), [0.3, 22.9], [high, 59.6])
            else: y = np.interp(np.abs(q[:, 1]), [0.4, 15.6], [63.17, 59.4])
            y = [None if abs(v) > 28 else h for v, h in zip(q[:, 1], y)]
        else:
            if first: q[0] = -25.1, -0.3
            if last: q[-1] = -25.1, -0.3
            y = [None if u < -42 else h for u, h in zip(q[:, 0], np.interp(q[:, 0], [-40.5, -25.1], [59.15, high]))]
        line = back(q); line[0], line[-1] = city.nodes[e['a']][:2], city.nodes[e['b']][:2]; e.update(line=line, deck=[0 if h is None else round(float(h) * FINE) + 1 for h in y])
    return len(own)

def drain(water):
    """Takes lamps and signs out of the rivers, where they stood along the streets that lay on the bed."""
    sheets = {}; gone = 0
    for tx in range((X1 - X0) // TILE):
        for tz in range((Z1 - Z0) // TILE):
            s = sheets.get((tx // 2, tz // 2)) or Sheet(tx // 2, tz // 2); t = s.tile(tx, tz); had = len(t.lamps) + len(t.things); dry = lambda q: not water.contains(Point(q[0] / UNIT + t.x0, q[1] / UNIT + t.z0))
            t.lamps, t.things = [q for q in t.lamps if dry(q)], [q for q in t.things if dry(q)]; n = had - len(t.lamps) - len(t.things)
            if n: gone += n; s.put(tx, tz, t); sheets[tx // 2, tz // 2] = s
    for s in sheets.values(): save(s.name, s.bytes())
    return gone

def main():
    city = City(); land = Land(city); water = wet(); laid = 0
    for i, e in enumerate(city.edges):
        if len(e['line']) < 2 or not (e['way'] < 10 or e['way'] == RAIL or e['flags'] & BRIDGE): continue
        m = lay(land, water, e)
        if m: laid += 1; print('bridge', i, 'way', e['way'], city.names[e['name'] - 1] if e['name'] else '-', metres(e['line'][:1])[0].round().tolist(), round(m), 'm')
    ends = eye(city, land); level = vlajko(city); gone = drain(water)
    if laid or ends or level: save('city.sk', city.bytes())
    print(*(('bridges put back', laid, 'ends of the bridge of the civilizations', ends, 'ways at Vlajko', level, 'out of the water', gone) if laid or ends or level or gone else ('there already',)))

if __name__ == '__main__': main()
