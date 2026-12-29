"""The finished heights: the lie of the land, cut to fit the streets and the rivers."""
import numpy as np, shapely
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from common import *
from sheets import WIDE, swell

NX, NZ = (X1 - X0) // GRID + 1, (Z1 - Z0) // GRID + 1
KX_, KZ_ = np.meshgrid(np.arange(NX) * GRID + X0, np.arange(NZ) * GRID + Z0)

def spline(grid, xy, x0=X0, z0=Z0, step=GRID):
    """The smooth surface that the game puts over the grid: a quadratic B-spline."""
    return nd.map_coordinates(grid, [(xy[:, 1] - z0) / step, (xy[:, 0] - x0) / step], order=2, prefilter=False, mode='nearest')

def calm(grid, busy):
    """
    Out where there is nobody, the land is no more than a smooth surface over one height in eight: see `sheets.py`. Gives
    those as well. `busy` says where there are houses, streets and water.
    """
    base = np.round((nd.gaussian_filter(grid, 5, mode='nearest')[::WIDE, ::WIDE] - FLOOR) * 32).astype(np.int64)
    w = 1 - smooth(5, 16, nd.distance_transform_edt(~busy)); plain = swell(base) / 32 + FLOOR
    return np.where(w > 0, np.round((plain + (grid - plain) * w) * 32) / 32, plain), base

def carve(base, edges, water, deck_from=0.3):
    """`base` holds the land on the grid. Returns the grid as cut."""
    out = base.copy(); nodes = np.c_[KX_.ravel(), KZ_.ravel()]; flat = out.ravel()
    # Rivers first.
    pts = shapely.points(nodes)
    big = water.big; shapely.prepare(big)
    near = np.zeros(len(nodes), bool)
    ring = big.buffer(34); shapely.prepare(ring)
    near = shapely.contains_xy(ring, nodes[:, 0], nodes[:, 1]); ix = np.flatnonzero(near)
    own = water.river.buffer(260); shapely.prepare(own)
    d = shapely.distance(big, pts[ix]); lv = np.where(shapely.contains_xy(own, nodes[ix, 0], nodes[ix, 1]),
                                                     water.level(nodes[ix]), nd.minimum_filter(base, 5).ravel()[ix] - 2.4)
    inside = shapely.contains_xy(big, nodes[ix, 0], nodes[ix, 1])
    bed = lv - 1.9
    t = smooth(1, 24, d); t[inside] = 0
    flat[ix] = np.minimum(flat[ix], bed * (1 - t) + flat[ix] * t)
    wetness = np.zeros(len(nodes)); wetness[ix] = 1 - t
    for k, g, lv in water.still:
        if k == 'pool': continue
        b = g.buffer(14); sel = np.flatnonzero(shapely.contains_xy(b, nodes[:, 0], nodes[:, 1])) if g.area > 3e4 else None
        if sel is None:
            x0, z0, x1, z1 = b.bounds
            i = np.arange(max(0, int((x0 - X0) / GRID)), min(NX, int((x1 - X0) / GRID) + 2)); j = np.arange(max(0, int((z0 - Z0) / GRID)), min(NZ, int((z1 - Z0) / GRID) + 2))
            if not len(i) or not len(j): continue
            sel = (j[:, None] * NX + i).ravel()
        dd = shapely.distance(g, pts[sel]); tt = smooth(0, 13, dd)
        flat[sel] = np.where(dd < 13, (lv - 1.3) * (1 - tt) + np.maximum(flat[sel], lv + 0.3) * tt, flat[sel])
    # Then the streets, wherever they do not run on a bridge.
    every = [(e.half, np.c_[np.interp(s, e.s, e.pts[:, 0]), np.interp(s, e.s, e.pts[:, 1])], np.interp(s, e.s, e.y)) for e in edges for s in [np.arange(0, e.s[-1] + 4, 4.0)]]
    all_q, all_y, all_h = np.vstack([q for _, q, _ in every]), np.concatenate([y for *_, y in every]), np.concatenate([np.full(len(y), h) for h, _, y in every])
    under = cKDTree(all_q)
    def passes(q, y, half):
        """Where there is something below that a bank of earth would bury."""
        d, k = under.query(q, k=24, distance_upper_bound=18); ok = np.isfinite(d); k = np.where(ok, k, 0)
        return (ok & (d < half + all_h[k] + 5) & (all_y[k] < y[:, None] - 2.6)).any(1)
    from streets import split
    P, Y, H, D = [], [], [], []
    for e in edges:
        if e.number in (11, 12, 13, 14) : continue
        s = np.arange(0, e.s[-1], 4.0)
        q = np.c_[np.interp(s, e.s, e.pts[:, 0]), np.interp(s, e.s, e.pts[:, 1])]; y = np.interp(s, e.s, e.y)
        # What rises over the land lies on a bank of earth, as streets on hills do, unless it is a bridge, far up, or passes over something.
        up = np.zeros(len(s), bool); span = np.interp(s, e.s, e.bridge.astype(float)) > 0.01
        high = y - spline(base, q); tall = np.flatnonzero(high > deck_from + 0.5)
        if len(tall): up[tall] = span[tall] | (high[tall] > 8) | passes(q[tall], y[tall], e.half) | shapely.contains_xy(big, q[tall, 0], q[tall, 1])
        # Of two decks that run through a hill together only the lower one lies on the ground.
        inside, upper = split(e); inside = np.interp(s, e.s, inside.astype(float)) > .5
        if upper: up |= inside
        D.append(inside[~up])
        P.append(q[~up]); Y.append(y[~up]); H.append(np.full((~up).sum(), e.half))
    P, Y, H, D = np.vstack(P), np.concatenate(Y), np.concatenate(H), np.concatenate(D)
    d, k = cKDTree(P).query(nodes, k=6, distance_upper_bound=26, workers=-1)
    some = np.isfinite(d[:, 0]); ok = np.isfinite(d[some]); k = np.where(ok, k[some], 0); dd = np.where(ok, d[some], 99)
    edge = np.maximum(0, dd - H[k])
    w = np.exp(-(dd - dd[:, :1]) / 3.0) * ok; y = (Y[k] * w).sum(1) / w.sum(1)
    t = smooth(4, 17, edge.min(1))
    ground = flat[some]; far = (np.abs(y - ground) > 14) & ~D[k[:, 0]]
    t = np.where(far, 1, t)
    flat[some] = y * (1 - t) + ground * t
    # The surface over the grid is smoother than the streets are, so what it misses is made good, a little closer each time.
    for _ in range(5):
        off = np.clip(Y - spline(out, P), -1.5, 1.5)
        flat[some] += (off[k] * w).sum(1) / w.sum(1) * (1 - t)
    opened(out, edges)
    return out

def opened(out, edges):
    """Where a street runs through a hill with no tunnel to go through: room for its lanes, and slopes on both sides."""
    from streets import split
    nodes = np.c_[KX_.ravel(), KZ_.ravel()]; flat = out.ravel()
    # Under a bridge the bank it comes down on begins only beyond the lanes, and a motorway has more of them than are drawn.
    if 'spans' in CITY:
        q, y, h = [], [], []
        for e, m in beneath(edges):
            s = np.arange(max(0, e.s[m] - 26), min(e.s[-1], e.s[m] + 26), 2.); q.append(np.c_[np.interp(s, e.s, e.pts[:, 0]), np.interp(s, e.s, e.pts[:, 1])]); y.append(np.interp(s, e.s, e.y))
            h.append(np.full(len(s), e.half + (11 if e.number == 0 and not e.link else 5)))
        lower(flat, nodes, q, y, h)
        # In an underpass nothing covers its lanes, and nothing is dug below them: what runs on right beside or above them is carried.
        q, y, h = [], [], []
        for e in edges:
            if e.number > 7 or not (e.level < 0).any() or split(e)[0].any(): continue
            s = np.arange(0, e.s[-1], 2.); s = s[np.interp(s, e.s, (e.level < 0).astype(float)) > .5]
            if len(s): q.append(np.c_[np.interp(s, e.s, e.pts[:, 0]), np.interp(s, e.s, e.pts[:, 1])]); y.append(np.interp(s, e.s, e.y)); h.append(np.full(len(s), e.half + 7))
        lower(flat, nodes, q, y, h, 4)
    at, low = [], []
    for e in edges:
        inside, upper = split(e)
        if not inside.any(): continue
        a, b = e.s[inside][[0, -1]]; s = np.arange(a, b, 2.); at.append(np.c_[np.interp(s, e.s, e.pts[:, 0]), np.interp(s, e.s, e.pts[:, 1])])
        if not upper: low.append((at[-1], np.interp(s, e.s, e.y)))
    if not low: return
    q, y = np.vstack([p for p, _ in low]), np.concatenate([h for _, h in low])
    d, _ = cKDTree(np.vstack(at)).query(nodes, distance_upper_bound=90); near = np.flatnonzero(np.isfinite(d)); _, k = cKDTree(q).query(nodes[near])
    flat[near] = np.minimum(flat[near], y[k] - .05 + np.maximum(0, d[near] - 22) * 1.1)
    f, k = cKDTree(q).query(nodes[near]); f = f < 12; flat[near[f]] = y[k[f]] - .05

def beneath(edges):
    """The streets on the ground that something passes over, and at which of their points."""
    from streets import crossings, split
    for i, k, j, m in crossings(edges):
        e = edges[j]
        if e.number < 8 and edges[i].y[k] > e.y[m] + 3 and not e.bridge[m] and e.level[m] >= 0 and not split(e)[0].any(): yield e, m

def lower(flat, nodes, q, y, h, level=None):
    """Takes off what lies higher than these points, as far as `h` to the side; nearer than `level` of that rim the land is just as high."""
    if not q: return
    q, y, h = np.vstack(q), np.concatenate(y), np.concatenate(h)
    d, k = cKDTree(q).query(nodes, distance_upper_bound=h.max()); near = np.flatnonzero(np.isfinite(d)); near = near[d[near] < h[k[near]]]; k, d = k[near], d[near]
    flat[near] = np.minimum(flat[near], y[k] - .05)
    if level is not None: on = d < h[k] - level; flat[near[on]] = y[k[on]] - .05
