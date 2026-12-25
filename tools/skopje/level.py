"""
Puts right what the heights got wrong, in the finished files in `public/skopje`: they were measured from space, where a
river and its banks run into each other. Water no longer floats over the land beside it, the city behind the quay is as
high as the quay, paths lie on the ground unless they cross something, and the bridges for people end where the ground is.
    python tools/skopje/level.py          (last of all; does nothing the second time)
"""
import heapq, sys
import numpy as np, shapely
from scipy.spatial import cKDTree
from shapely import LineString, Point, Polygon, STRtree
from pack import Writer
from sheets import City, NX, NZ, Reader, Sheet, TILE, UNIT, X0, X1, Z0, Z1, save
from mend import flat, metres, solid
import quay as Q

GRID, WET, FINE = 8, 64, 32
WX, WZ = (X1 - X0) // WET + 1, (Z1 - Z0) // WET + 1
ROAD, WALK, PLAZA, LOT, DIRT, VERGE, PATH, BALLAST, WATER = range(1, 10)
RAIL = 15
# Steeper than this no path goes down from a bridge.
DOWN = 0.1

class Land:
    """Heights every eight metres and how high water stands every 64, as `lie.ts` reads them."""
    def __init__(self, city):
        r = Reader(city.head); z = np.frombuffer(bytes(r.raw(NX * NZ)), np.uint8).astype(np.int64); more = [r.vu() for _ in range(r.vu())]; z[z == 255] = more
        self.h = np.where(z & 1, -(z + 1) // 2, z // 2).reshape(NZ, NX).cumsum(0).cumsum(1) / FINE
        self.w = np.cumsum([r.vs() for _ in range(WX * WZ)]).reshape(WZ, WX) / FINE
        self.nodes = np.stack(np.meshgrid(np.arange(X0, X1 + 1, GRID), np.arange(Z0, Z1 + 1, GRID)), -1).reshape(-1, 2).astype(float); self.still = []
    def head(self):
        w = Writer(); h = np.round(self.h * FINE).astype(np.int64); d = np.diff(np.diff(h, axis=0, prepend=0), axis=1, prepend=0); z = np.where(d >= 0, d * 2, -d * 2 - 1).ravel()
        w.raw(np.where(z < 255, z, 255).astype(np.uint8)); big = z[z >= 255]; w.vu(len(big)); [w.vu(q) for q in big]
        q = np.round(self.w * FINE).astype(int).ravel(); [w.vs(v) for v in np.diff(q, prepend=0)]
        return bytes(w.b)
    def height(self, p):
        p = np.asarray(p, float).reshape(-1, 2); u, v = (p[:, 0] - X0) / GRID, (p[:, 1] - Z0) / GRID; i, j = np.floor(u + .5).astype(int), np.floor(v + .5).astype(int); s, t = u - i, v - j; out = 0
        a, b = ([.5 * (.5 - q) ** 2, .75 - q * q, .5 * (.5 + q) ** 2] for q in (s, t))
        for m in range(3):
            for n in range(3): out = out + a[m] * b[n] * self.h[np.clip(j + n - 1, 0, NZ - 1), np.clip(i + m - 1, 0, NX - 1)]
        return out
    def river(self, p):
        p = np.asarray(p, float).reshape(-1, 2); u, v = np.clip((p[:, 0] - X0) / WET, 0, WX - 1.001), np.clip((p[:, 1] - Z0) / WET, 0, WZ - 1.001); i, j = u.astype(int), v.astype(int); s, t = u - i, v - j; w = self.w
        return (w[j, i] * (1 - s) + w[j, i + 1] * s) * (1 - t) + (w[j + 1, i] * (1 - s) + w[j + 1, i + 1] * s) * t

def shape(rs, at): return solid(Polygon(rs[0] / UNIT + at, [q / UNIT + at for q in rs[1:] if len(q) > 2]))

def waters(land, tiles):
    """One level for each lake, and a river that knows nothing of the lakes beside it."""
    parts = [shape(rs, (t.x0, t.z0)).buffer(0.06) for t in tiles.values() for k, rs in t.surfaces if k == WATER]
    parts = sorted(shapely.get_parts(shapely.union_all(parts)), key=lambda g: -g.area); running, still = [], []
    for g in parts: (running if g.length ** 2 / 16 / g.area > 12 else still).append(g)
    grid = np.stack(np.meshgrid(np.arange(X0, X1 + 1, WET), np.arange(Z0, Z1 + 1, WET)), -1).reshape(-1, 2).astype(float); pts = shapely.points(grid); w = land.w.ravel(); known = np.zeros(len(w), bool); lake = np.zeros(len(w), bool)
    known[shapely.distance(running[0], pts) < 130] = True
    for g in still:
        near = shapely.distance(g, pts) < 97; own = land.river([g.centroid.coords[0]])[0]; lake |= near & (np.abs(w - own) < 0.6)
    known &= ~lake; tree = cKDTree(grid[known]); d, k = tree.query(grid, k=10); m = np.exp(-(d / 90) ** 2) + 1e-12; fill = (w[known][k] * m).sum(1) / m.sum(1)
    reach = shapely.distance(shapely.union_all(running), pts) < 260; land.w = np.where(known | ~reach, w, fill).reshape(WZ, WX)
    for g in still:
        q = shapely.get_coordinates(shapely.line_interpolate_point(g.buffer(12).exterior, np.arange(0, g.exterior.length, 6))); land.still.append((g, float(np.percentile(land.height(q), 15) - 0.25)))
    return running, still

def banks(land, running, still):
    """Beds under the water, and land next to it that is higher than it is."""
    pts = shapely.points(land.nodes); h = land.h.ravel().copy(); was = h.copy()
    for g, lv in [(g, None) for g in running] + land.still:
        shapely.prepare(g); wide = g.buffer(62); shapely.prepare(wide); i = np.flatnonzero(shapely.contains_xy(wide, *land.nodes.T)); d = shapely.distance(g, pts[i]); inside = shapely.contains_xy(g, *land.nodes[i].T)
        level = land.river(land.nodes[i]) if lv is None else np.full(len(i), lv); deep = 1.9 if lv is None else 1.3
        least = level + 0.45 + 0.03 * np.minimum(d, 25) - 0.25 * np.maximum(0, d - 25); out = ~inside & (d > 2.5); h[i[out]] = np.maximum(h[i[out]], least[out]); h[i[inside]] = np.minimum(h[i[inside]], level[inside] - deep)
    land.h = h.reshape(NZ, NX); print('banks: nodes raised', int((h > was + 0.05).sum()), 'by at most', round(float((h - was).max()), 1), 'cut', int((h < was - 0.05).sum()))

def behind_the_quay(land, city):
    """The city goes on from the promenade nearly level, until it is that high by itself."""
    r = Reader(city.tail); h = land.h.ravel().copy(); was = h.copy()
    for k in range(r.vu()):
        n = r.vu(); p, wall, fade = np.zeros((n, 2)), np.zeros(n), np.zeros(n); x = z = 0
        for i in range(n): x += r.vs(); z += r.vs(); p[i] = X0 + x / UNIT, Z0 + z / UNIT; wall[i] = r.u8() / 8; fade[i] = r.u8() / 8
        for _ in range(r.vu()): r.vu(); r.vu()
        for _ in range(r.vu()): r.vu()
        t = np.gradient(p, axis=0); t /= np.hypot(*t.T)[:, None]; side = -1 if k == 0 else 1; nrm = np.c_[-t[:, 1], t[:, 0]] * side
        raw = land.height(p + nrm * 17); w = 6 - np.abs(np.arange(-5, 6)); pad = np.pad(raw, 5, constant_values=np.nan); view = np.lib.stride_tricks.sliding_window_view(pad, 11); ok = np.isfinite(view); mean = np.where(ok, view, 0) @ w / (ok @ w)
        high = np.maximum(mean, land.river(p) + 1.75 + np.where(wall > 0.5, 2.7, 0.5)); line = LineString(p); zone = Q.band(p, side, 13, 150); shapely.prepare(zone); i = np.flatnonzero(shapely.contains_xy(zone, *land.nodes.T)); q = shapely.points(land.nodes[i])
        s = shapely.line_locate_point(line, q) / (line.length / (n - 1)); d = shapely.distance(line, q); take = lambda a: np.interp(s, np.arange(n), a); least = take(high) - 0.03 * (d - 15); on = np.minimum(take(wall), take(fade)) > 0.9; h[i] = np.where(on, np.maximum(h[i], least), h[i])
    land.h = h.reshape(NZ, NX); print('behind the quay: nodes raised', int((h > was + 0.05).sum()), 'by at most', round(float((h - was).max()), 1))

def closed(s, y, far=42):
    """Without the dips that are shorter than that between two places that are higher."""
    u = np.arange(0, s[-1] + 1, 1.0); q = np.interp(u, s, y); view = np.lib.stride_tricks.sliding_window_view(np.pad(q, far, constant_values=-1e9), far + 1)
    return np.interp(s, u, np.minimum(view[:len(u)].max(1), view[far:far + len(u)].max(1)))

def paths(land, city, tiles, running):
    """Takes the legs from under every path that crosses nothing, and brings the others down as soon as they are over."""
    es = city.edges; wet = shapely.union_all(running + [g for g, _ in land.still]); shapely.prepare(wet); deep = wet.buffer(-3); shapely.prepare(deep)
    streets = [(e, LineString(metres(e['line']))) for e in es if (e['way'] < 10 or e['way'] == RAIL) and len(e['line']) > 1]; tree = STRtree([l for _, l in streets]); level = {}
    def y(e, k): return (e['deck'][k] - 1) / FINE if e['deck'] and e['deck'][k] else np.nan
    def street(m, q):
        """How high a street runs at the place on it that is nearest."""
        e, l = streets[m]; p = metres(e['line']); g = land.height(p); a = np.array([y(e, k) for k in range(len(p))]); a = np.where(np.isfinite(a), a, g); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        return np.interp(l.project(q), s, a)
    def low(s, p, h):
        """Metres of a path that hang so low over a street that nobody could drive there."""
        u = np.arange(0, s[-1], 1.0); q = np.c_[np.interp(u, s, p[:, 0]), np.interp(u, s, p[:, 1])]; n = 0
        for a, b in zip(q, np.interp(u, s, h)):
            c = Point(a)
            for m in tree.query(c.buffer(9), predicate='intersects'):
                f, l = streets[m]
                if f['way'] != RAIL and l.distance(c) < f['width'] / 20 + 1.2 and 0.35 < b - street(m, c) < 4.8: n += 1; break
        return n
    mine = [i for i, e in enumerate(es) if 9 < e['way'] < RAIL and e['deck']]; need = {}; made = {}
    for i in mine:
        e = es[i]; p = metres(e['line']); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; old = np.array([y(e, k) for k in range(len(p))]); raw = np.where(np.isfinite(old), old, land.height(p) + 0.05); old = np.where(np.isfinite(old), closed(s, raw), raw)
        if low(s, p, old) > low(s, p, raw): old = raw
        u = np.unique(np.r_[s, np.arange(0, s[-1], 1.0)]); q = np.c_[np.interp(u, s, p[:, 0]), np.interp(u, s, p[:, 1])]; h = np.interp(u, s, old); hold = shapely.contains_xy(deep, *q.T); stone = e['name'] and city.names[e['name'] - 1] == 'Камен мост'
        if not stone:
            for k, (a, b) in enumerate(zip(q, h)):
                if hold[k]: continue
                c = Point(a)
                for m in tree.query(c.buffer(12), predicate='intersects'):
                    f, l = streets[m]
                    if l.distance(c) < f['width'] / 20 + 0.8 and b - street(m, c) > 2.4: hold[k] = True; break
        made[i] = (p, s, u, q, h, hold)
        for n, a, b in ((e['a'], u, h), (e['b'], u[-1] - u, h)):
            if hold.any(): need[n] = max(need.get(n, -1e9), float((b[hold] - DOWN * a[hold]).max()))
    # A path that leads up to a street on a bridge has to arrive there.
    for e, l in streets:
        for n, k in ((e['a'], 0), (e['b'], -1)):
            v = y(e, k)
            if np.isfinite(v) and v > land.height(metres(e['line'][k:][:1]))[0] + 0.6: need[n] = max(need.get(n, -1e9), v)
    arms = {}
    for i in mine: arms.setdefault(es[i]['a'], []).append(i); arms.setdefault(es[i]['b'], []).append(i)
    heap = [(-v, n) for n, v in need.items()]; heapq.heapify(heap)
    while heap:
        v, n = heapq.heappop(heap)
        if -v < need.get(n, -1e9) - 1e-6: continue
        for i in arms.get(n, ()):
            e = es[i]; o = e['b'] if e['a'] == n else e['a']; w = -v - DOWN * made[i][1][-1]
            if w > need.get(o, -1e9) + 0.05: need[o] = w; heapq.heappush(heap, (-w, o))
    down, shorter, floor = 0, 0, []
    for i in mine:
        e = es[i]; p, s, u, q, h, hold = made[i]; g = land.height(p); top = np.interp(s, u, h); want = np.maximum(need.get(e['a'], -1e9) - DOWN * s, need.get(e['b'], -1e9) - DOWN * (s[-1] - s))
        if hold.any(): want = np.maximum(want, (h[hold][None] - DOWN * np.abs(s[:, None] - u[hold][None])).max(1))
        # Along the water it is a walk of boards.
        by = shapely.dwithin(wet, shapely.points(p), 4); lv = np.array([next((v for w, v in land.still if w.distance(Point(c)) < 5), land.river([c])[0]) for c in p]); want = np.where(by, np.maximum(want, lv + 0.5), want)
        new = np.minimum(np.maximum(want, g + 0.06), np.maximum(top, g + 0.06)); new = np.where(by, np.maximum(new, lv + 0.5), new); full = closed(s, new); near = np.array([(new > g + 0.6)[np.abs(s - v) < 30].any() for v in s]); full = np.where(near & (full > new + 0.4), full, new); new = full if low(s, p, full) <= low(s, p, new) else new; up = new > g + 0.2
        # It takes two points to make a bridge, and it begins and ends on the ground.
        up &= np.r_[up[1:], False] | np.r_[False, up[:-1]]; keep = up | np.r_[up[1:], False] | np.r_[False, up[:-1]]
        if keep.any(): shorter += not keep.all(); e['deck'] = [max(1, round(v * FINE) + 1) if k else 0 for v, k in zip(new, keep)]; e['flags'] |= 4
        else: down += 1; e['deck'] = None; e['flags'] &= ~4
        a = None
        for k in range(len(p) - 1):
            on = not (keep[k] and keep[k + 1])
            if on: a = k if a is None else a
            if a is not None and (not on or k == len(p) - 2): floor.append((e['way'], LineString(p[a:(k + 2 if on else k + 1)]).buffer(e['width'] / 20, cap_style='flat'))); a = None
    print('paths on legs', len(mine), 'now on the ground', down, 'shorter', shorter)
    lay = STRtree([g for _, g in floor])
    for t in tiles.values():
        at = np.array([t.x0, t.z0]); box = shapely.box(*at, *(at + TILE)); own = lay.query(box, predicate='intersects')
        if not len(own): continue
        there = solid(shapely.union_all([shape(rs, at) for _, rs in t.surfaces] + [shape(h[-1], at).buffer(0.2) for h in t.houses]))
        for kind, ways in ((PLAZA, (10,)), (PATH, (11, 12, 13, 14))):
            new = [floor[m][1] for m in own if floor[m][0] in ways]
            if not new: continue
            g = shapely.difference(solid(shapely.intersection(solid(shapely.union_all(new, grid_size=1 / UNIT)), box, grid_size=1 / UNIT)), there, grid_size=1 / UNIT)
            for f in flat(g):
                if f.area > 0.6: t.surfaces.append((kind, [np.round((shapely.get_coordinates(r) - at) * UNIT).astype(int)[:-1] for r in (f.exterior, *f.interiors)]))
            trees = shapely.union_all(new).buffer(0.8); t.trees = [q for q in t.trees if not trees.contains(Point(q[0] / UNIT + at[0], q[1] / UNIT + at[1]))]

def main():
    city = City(); r = Reader(city.tail)
    for _ in range(r.vu()):
        for _ in range(r.vu()): r.vs(); r.vs(); r.u8(); r.u8()
        for _ in range(r.vu()): r.vu(); r.vu()
        for _ in range(r.vu()): r.vu()
    for _ in range(r.vu()):
        r.vu()
        for _ in range(r.u8()): r.raw(4)
    if not r.done: return print('there already')
    tiles = {(tx, tz): Sheet(tx // 2, tz // 2).tile(tx, tz) for tx in range((X1 - X0) // TILE) for tz in range((Z1 - Z0) // TILE)}
    land = Land(city); running, still = waters(land, tiles); banks(land, running, still); behind_the_quay(land, city); paths(land, city, tiles, running)
    w = Writer(); w.vu(len(land.still))
    for g, lv in land.still: w.vs(round(lv * FINE)); w.line(np.round(shapely.get_coordinates(g.exterior.simplify(1)) - (X0, Z0)).astype(int)[:-1])
    city.head = land.head(); city.tail += bytes(w.b); save('city.sk', city.bytes()); sheets = {}
    for (tx, tz), t in tiles.items(): sheets.setdefault((tx // 2, tz // 2), Sheet(tx // 2, tz // 2)).put(tx, tz, t)
    for s in sheets.values(): save(s.name, s.bytes())

if __name__ == '__main__': main()
