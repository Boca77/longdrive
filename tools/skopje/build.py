"""
Makes the map of a city out of open data. See README.md here for where that comes from.
    SKOPJE_DATA=<folder with the downloads> python build.py [tx0 tz0 tx1 tz1]        (another city: see where.py)
"""
import gc, os, sys, time, pickle
from multiprocessing import get_context
import numpy as np, shapely
from scipy import ndimage as nd
from shapely.strtree import STRtree
from common import *
from ground import dem, bare, survey
from streets import read, merge, tidy, detach, resample, heights
from water import Water
from relief import calm, carve, spline, KX_, KZ_
from houses import Houses
from tiles import City, TILE
import whole

def prepare():
    keep = os.path.join(DATA, 'city.pkl')
    if os.path.exists(keep) and not os.environ.get('AFRESH'): return pickle.load(open(keep, 'rb'))
    houses = Houses()
    step = CITY['ground']['step']
    if CITY['ground']['bare']: land = survey(step)
    else:
        raw = dem(step); bins = [np.arange(Z0 - PAD - step / 2, Z1 + PAD + step / 2 + 1, step), np.arange(X0 - PAD - step / 2, X1 + PAD + step / 2 + 1, step)]
        many, *_ = np.histogram2d(houses.xy[:, 1], houses.xy[:, 0], bins=bins)
        land = bare(raw, np.clip(nd.gaussian_filter(many, 4) * 2.2, 0, 1), step)
    ground = lambda xy: spline(land, np.asarray(xy), X0 - PAD, Z0 - PAD, step)
    water = Water(ground); big = water.big; shapely.prepare(big)
    edges, nodes = read(); edges = merge(tidy(edges), nodes); nodes = detach(edges, nodes)
    for e in edges: resample(e)
    heights(edges, nodes, ground, lambda p: shapely.contains_xy(big, p[:, 0], p[:, 1]))
    base = ground(np.c_[KX_.ravel(), KZ_.ravel()]).reshape(KX_.shape)
    grid = carve(base, edges, water)
    # In the steps they are kept in, so that everything is worked out for what the game will see.
    busy = np.zeros(grid.shape, bool); at = [houses.xy, *(e.pts for e in edges if e.number < 9 or e.number in (10, 15)), shapely.get_coordinates(shapely.segmentize(big, 8))]
    i, j = np.round((np.vstack(at) - (X0, Z0)) / GRID).astype(int).T; ok = (i >= 0) & (j >= 0) & (i < grid.shape[1]) & (j < grid.shape[0]); busy[j[ok], i[ok]] = True
    grid, base = calm(np.round(grid * 32) / 32, busy); say = lambda q: print('land that is lived on', q.mean().round(3)); say(busy)
    water.ground = None
    pickle.dump((houses, water, edges, nodes, grid, base), open(keep, 'wb'))
    return houses, water, edges, nodes, grid, base

def one(at):
    try: return at, CITY.tile(*at)
    except Exception:
        import traceback; return at, traceback.format_exc()

if __name__ == '__main__':
    t = time.time(); say = lambda *a: print(*a, f'{time.time() - t:.0f}s', flush=True)
    houses, water, edges, nodes, grid, base = prepare(); say('land')
    whole.name(houses)
    CITY = City(edges, nodes, grid, water, houses)
    CITY.base = base
    CITY.water_items = [('river', water.big)] + [(k, g) for k, g, _ in water.still]
    CITY.waters = STRtree([g for _, g in CITY.water_items]); say('ready')
    nx, nz = (X1 - X0) // TILE, (Z1 - Z0) // TILE
    lim = [int(v) for v in sys.argv[1:5]] or [0, 0, nx, nz]
    # Four squares share a file, so they are always made together.
    lim = [lim[0] // 2 * 2, lim[1] // 2 * 2, min(nx, (lim[2] + 1) // 2 * 2), min(nz, (lim[3] + 1) // 2 * 2)]
    todo = [(x, z) for x in range(lim[0], lim[2]) for z in range(lim[1], lim[3])]
    # Round the city as it is, when that is all that is wanted.
    if os.environ.get('AROUND'): todo = [(x, z) for x, z in todo if not first(X0 + x * TILE, Z0 + z * TILE)]
    os.makedirs(OUT, exist_ok=True)
    # What is known by now is shared by all of them and not copied; a large city needs fewer at once.
    gc.collect(); gc.freeze(); made = {}
    with get_context('fork').Pool(int(os.environ.get('WORKERS', 4))) as pool:
        for k, (at, v) in enumerate(pool.imap_unordered(one, todo, 4), 1):
            made[at] = v
            if k % 100 == 0: say(k, 'of', len(todo))
    bad = {k: v for k, v in made.items() if isinstance(v, str)}
    for k, v in list(bad.items())[:4]: print(k, v)
    if bad: sys.exit(f'{len(bad)} squares failed: {list(bad)}')
    say('squares', len(made), sum(len(v[0]) for v in made.values()))
    pickle.dump(made, open(os.path.join(DATA, 'made.pkl'), 'wb'))
    whole.save(CITY, made, say)
