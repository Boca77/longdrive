"""
Puts the railway through the middle of Skopje back on its viaduct. Measured from space it was a hill, with the tracks in
and out of it: the ground under it is as low now as that beside it, all the tracks run on one level top, and what stood on
the hill by mistake is gone. How the viaduct and its platforms run is written down for `src/skopje/station.ts`.
    python tools/skopje/station.py        (after known.py; does nothing the second time)
"""
import json, os
import numpy as np, shapely
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from shapely import LineString, Point, Polygon
from level import BALLAST, FINE, LOT, Land, PLAZA, RAIL, shape
from mend import flat, metres, solid
from pack import Writer
from sheets import City, Reader, Sheet, TILE, UNIT, X0, Z0, save

HALL, RAILS = 24, 5
STEP = 8

def middle(poly, first, last, step=STEP):
    """Where a long band runs: its middle, and how far it is from there to its sides, every few metres."""
    line = LineString([first, last]); ring = np.array(shapely.segmentize(poly.exterior, 2).coords)
    a, b = (int(np.hypot(*(ring - q).T).argmin()) for q in (first, last)); a, b, turn = min(a, b), max(a, b), a > b
    sides = [LineString(ring[a:b + 1]), LineString(np.r_[ring[b:], ring[1:a + 1]][::-1])]; n = max(2, int(max(s.length for s in sides) / step) + 1); t = np.linspace(0, 1, n)
    guide = sum(shapely.get_coordinates(shapely.line_interpolate_point(s, t, normalized=True)) for s in sides) / 2
    for _ in range(3):
        guide = np.c_[gaussian_filter1d(guide[:, 0], 2, mode='nearest'), gaussian_filter1d(guide[:, 1], 2, mode='nearest')]; d = np.gradient(guide, axis=0); d /= np.hypot(*d.T)[:, None]; nrm = np.c_[-d[:, 1], d[:, 0]]; half = np.zeros(n)
        for i, (p, m) in enumerate(zip(guide, nrm)):
            cut = [g for g in shapely.get_parts(LineString([p - m * 80, p + m * 80]).intersection(poly)) if g.length > 0.5]
            if not cut: half[i] = np.nan; continue
            s = (shapely.get_coordinates(min(cut, key=lambda g: g.distance(Point(p)))) - p) @ m; half[i] = (s.max() - s.min()) / 2; guide[i] = p + m * (s.max() + s.min()) / 2
        half = np.interp(np.arange(n), np.flatnonzero(np.isfinite(half)), half[np.isfinite(half)])
    return (guide[::-1], half[::-1]) if turn else (guide, half)

def main():
    city = City(); r = Reader(city.tail)
    for _ in range(r.vu()):
        for _ in range(r.vu()): r.vs(); r.vs(); r.u8(); r.u8()
        for _ in range(r.vu()): r.vu(); r.vu()
        for _ in range(r.vu()): r.vu()
    for _ in range(r.vu()):
        r.vu()
        for _ in range(r.u8()): r.raw(4)
    for _ in range(r.vu()): r.vs(); r.line()
    if not r.done: return print('there already')
    plan = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'station.json'))); top = Polygon(plan['bridge']).buffer(0); near = top.buffer(1.5); shapely.prepare(near)
    axis, half = middle(top, (715, 1086), (1665, 34)); line = LineString(axis); at = shapely.line_locate_point(line, shapely.points(axis)); land = Land(city)
    # Every track has room on it, with its sleepers and a way to walk beside them.
    rails = [e for e in city.edges if e['way'] == RAIL and len(e['line']) > 1]; bed = shapely.union_all([LineString(metres(e['line'])) for e in rails]).intersection(near); d = np.gradient(axis, axis=0); d /= np.hypot(*d.T)[:, None]; nrm = np.c_[-d[:, 1], d[:, 0]]; lo, hi = -half, half.copy()
    for i, (p, m) in enumerate(zip(axis, nrm)):
        on = shapely.get_coordinates(LineString([p - m * (half[i] + 3), p + m * (half[i] + 3)]).intersection(bed))
        if len(on): lat = (on - p) @ m; lo[i], hi[i] = min(lo[i], lat.min() - 2.4), max(hi[i], lat.max() + 2.4)
    smooth = lambda a: gaussian_filter1d(np.max(np.lib.stride_tricks.sliding_window_view(np.pad(a, 1, mode='edge'), 3), 1), 0.8, mode='nearest')
    lo, hi = -smooth(-lo), smooth(hi); axis, half = axis + nrm * ((lo + hi) / 2)[:, None], (hi - lo) / 2; line = LineString(axis); at = shapely.line_locate_point(line, shapely.points(axis))
    # As high as its tracks were measured, but without the ups and downs of that.
    seen = []
    for e in rails:
        for k, p in enumerate(metres(e['line'])):
            if e['deck'] and e['deck'][k] and near.contains(Point(p)): seen.append((line.project(Point(p)), (e['deck'][k] - 1) / FINE))
    seen = np.array(seen); far = np.abs(at[:, None] - seen[:, 0][None]); w = np.exp(-(far / 45) ** 2) + 1e-9; high = (w @ seen[:, 1]) / w.sum(1)
    print('viaduct', round(line.length), 'm, half', np.round(half[::12], 1).tolist(), 'high', np.round(high[::12], 1).tolist())
    many = 0
    for e in rails:
        p = metres(e['line']); l = LineString(p)
        if l.intersection(near).length < 4: continue
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; old = np.array([(v - 1) / FINE if v else np.nan for v in (e['deck'] or [0] * len(p))])
        u = np.unique(np.r_[s, [a + (b - a) * k / m for a, b in zip(s, s[1:]) for m in [int((b - a) // 10) + 1] for k in range(1, m)]]); q = np.c_[np.interp(u, s, p[:, 0]), np.interp(u, s, p[:, 1])]
        up = shapely.contains_xy(near, *q.T); was = [old[np.flatnonzero(np.abs(s - v) < 1e-6)[0]] if (np.abs(s - v) < 1e-6).any() else np.interp(v, s, old) for v in u]
        # Points put in elsewhere would only take up room.
        keep = up | np.array([(np.abs(s - v) < 1e-6).any() for v in u]); q, up, was = q[keep], up[keep], np.array(was)[keep]
        now = np.where(up, np.interp(shapely.line_locate_point(line, shapely.points(q)), at, high) + 0.06, was)
        e['line'] = np.round((q - (X0, Z0)) * UNIT).astype(int); e['deck'] = [0 if np.isnan(v) else max(1, round(v * FINE) + 1) for v in now]; e['flags'] |= 4; many += 1
    # The ground beside it goes on underneath.
    tracks = shapely.union_all([LineString(metres(e['line'])) for e in rails if LineString(metres(e['line'])).distance(top) < 60]).difference(top.buffer(2)); pts = shapely.points(land.nodes); h = land.h.ravel(); was = h.copy(); d = shapely.distance(top, pts)
    side = (d > 20) & (d < 44) & (h > 42) & (shapely.distance(tracks, pts) > 24); tree = cKDTree(land.nodes[side]); i = np.flatnonzero(d < 22); far, k = tree.query(land.nodes[i], k=24); w = 1 / (far + 4) ** 2; goal = (h[side][k] * w).sum(1) / w.sum(1); part = np.clip((22 - d[i]) / 10, 0, 1)
    # Where the tracks leave it the bank they come up on begins.
    part *= np.clip((shapely.distance(tracks, pts[i]) - 3) / 7, 0, 1); h[i] = np.minimum(h[i], h[i] + (goal - h[i]) * part); print('ground: nodes lower', int((h < was - 0.05).sum()), 'by at most', round(float((was - h).max()), 1))
    land.h = h.reshape(land.h.shape); city.head = land.head()
    hall = shapely.union_all([Polygon(q).buffer(0.3) for q in plan['hall']]).buffer(-0.3).simplify(0.4); names = [middle(Polygon(q).buffer(0), *(max(q, key=lambda p: f * (p[0] - p[1])) for f in (-1, 1)), 10) for q in plan['platforms']]
    names.sort(key=lambda b: b[0][0] @ (0.77, 0.64)); yard = shapely.union_all([LineString(b[0]).buffer(30) for b in names]).intersection(top.buffer(-1)); gone = [0, 0, 0]; shapely.prepare(top)
    for tx in range(int((690 - X0) // TILE), int((1690 - X0) // TILE) + 1):
        for tz in range(int((10 - Z0) // TILE), int((1110 - Z0) // TILE) + 1):
            sheet = Sheet(tx // 2, tz // 2); t = sheet.tile(tx, tz); o = np.array([t.x0, t.z0]); box = shapely.box(*o, *(o + TILE)); houses = []
            for q in t.houses:
                g = shape(q[-1], o)
                if q[4] == HALL: q = (*q[:-1], [np.round((shapely.get_coordinates(hall.exterior) - o) * UNIT).astype(int)[:-1]])
                elif g.intersection(top).area > g.area * 0.5: gone[0] += 1; continue
                houses.append(q)
            t.houses = houses; there = []
            for kind, rs in t.surfaces:
                g = shape(rs, o)
                if kind != BALLAST or not g.intersects(top): there.append((kind, rs)); continue
                gone[1] += 1
                for f in flat(shapely.difference(g, top, grid_size=1 / UNIT)):
                    if f.area > 1: there.append((kind, [np.round((shapely.get_coordinates(c) - o) * UNIT).astype(int)[:-1] for c in (f.exterior, *f.interiors)]))
            t.surfaces = there; busy = solid(shapely.union_all([shape(rs, o) for _, rs in there] + [shape(q[-1], o) for q in houses]))
            for f in flat(shapely.difference(solid(yard.intersection(box)), busy, grid_size=1 / UNIT)):
                if f.area > 12: t.surfaces.append((LOT, [np.round((shapely.get_coordinates(c) - o) * UNIT).astype(int)[:-1] for c in (f.exterior, *f.interiors)]))
            lines = []
            for kind, q in t.stripes:
                l = LineString(q / UNIT + o) if len(q) > 1 else None
                if kind != RAILS or l is None or not l.intersects(top): lines.append((kind, q)); continue
                lines += [(kind, np.round((shapely.get_coordinates(f) - o) * UNIT).astype(int)) for f in shapely.get_parts(l.difference(top)) if f.length > 1]
            t.stripes = lines; t.fences = [(k, q) for k, q in t.fences if not (len(q) > 1 and near.intersects(LineString(q / UNIT + o)))]; n = len(t.trees); t.trees = [q for q in t.trees if not near.contains(Point(q[0] / UNIT + o[0], q[1] / UNIT + o[1]))]; gone[2] += n - len(t.trees); sheet.put(tx, tz, t); save(sheet.name, sheet.bytes())
    print('tracks', many, 'gone: houses, beds, trees', gone)
    w = Writer()
    def band(line, half, more=None):
        w.vu(len(line)); x = z = 0
        for k, (p, q) in enumerate(zip(np.round((line - (X0, Z0)) * UNIT).astype(int), half)):
            w.vs(int(p[0]) - x); w.vs(int(p[1]) - z); x, z = int(p[0]), int(p[1]); w.vu(round(q * UNIT))
            if more is not None: w.vu(round(more[k] * FINE))
    band(axis, half, high); w.vu(len(names))
    for a, b in names: band(a, b); print('platform', len(a), np.round(a[[0, -1]]).tolist(), np.round(b[::4], 1).tolist())
    city.tail += bytes(w.b); save('city.sk', city.bytes())

if __name__ == '__main__': main()
