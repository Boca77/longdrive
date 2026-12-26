"""
Levels the ground under large buildings, in the finished files in `public/skopje`. The heights were measured from space,
where the roof of a steelworks looks like a hill: the ground stood out of some roofs, and the walls were half buried.
    python tools/skopje/halls.py          (after vlae.py; does nothing the second time)
"""
import numpy as np, shapely
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve
from level import Land, shape
from sheets import City, NX, NZ, Sheet, TILE, X0, X1, Z0, Z1, save

LARGE, HUMP = 1500, 1.5

def main():
    city = City(); land = Land(city); h = land.h.ravel().copy(); many = []
    for tx in range((X1 - X0) // TILE):
        for tz in range((Z1 - Z0) // TILE):
            if not tx & 1 and not tz & 1: s = Sheet(tx // 2, tz // 2)
            t = Sheet(tx // 2, tz // 2).tile(tx, tz) if tx & 1 or tz & 1 else s.tile(tx, tz)
            many += [g for q in t.houses if (g := shape(q[-1], (t.x0, t.z0))).area > LARGE]
    points = shapely.points(land.nodes); under = [inside(points, g.buffer(6)) for g in many]; new = level(h, np.unique(np.concatenate(under)))
    humps = [i for i in under if len(i) and (h[i] - new[i]).max() > HUMP]
    if not humps: return print('there already')
    ids = np.unique(np.concatenate(humps)); new = np.minimum(level(h, ids), h); print('buildings', len(humps), 'nodes', len(ids), 'lower by at most', round(float((h - new).max()), 1))
    land.h = new.reshape(NZ, NX); city.head = land.head(); save('city.sk', city.bytes())

def level(h, ids):
    """As a sheet of rubber would lie there that is held all round."""
    mask = np.zeros(NX * NZ, bool); mask[ids] = True; at = np.full(NX * NZ, -1); at[ids] = np.arange(len(ids)); rows, cols, vals, b = [np.arange(len(ids))], [np.arange(len(ids))], [np.full(len(ids), 4.0)], np.zeros(len(ids))
    for d in (1, -1, NX, -NX):
        q = ids + d; inner = mask[q]; rows.append(np.flatnonzero(inner)); cols.append(at[q[inner]]); vals.append(np.full(inner.sum(), -1.0)); b += np.where(inner, 0, h[q])
    out = h.copy(); out[ids] = spsolve(coo_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), (len(ids),) * 2).tocsr(), b); return out

def inside(points, g):
    shapely.prepare(g); x0, z0, x1, z1 = g.bounds; i = np.arange(max(0, int((x0 - X0) // 8)), int((x1 - X0) // 8) + 2); j = np.arange(max(0, int((z0 - Z0) // 8)), int((z1 - Z0) // 8) + 2)
    n = (j[:, None] * NX + i).ravel(); n = n[n < NX * NZ]; return n[shapely.contains(g, points[n])]

if __name__ == '__main__': main()
