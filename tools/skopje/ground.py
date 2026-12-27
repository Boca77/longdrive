"""Heights: bare ground out of a surface model that has houses and trees in it."""
import gzip, sys
import numpy as np
from scipy import ndimage as nd
from common import *

def tile(name):
    return np.frombuffer(gzip.open(f'{DATA}/{name}.hgt.gz').read(), '>i2').reshape(3601, 3601).astype(np.float32)

def mosaic(names):
    """Squares of one degree put together, with the north and the west they begin at."""
    at = {n: ((1 if n[0] == 'N' else -1) * int(n[1:3]), (1 if n[3] == 'E' else -1) * int(n[4:7])) for n in names}
    lats, lons = sorted({a for a, _ in at.values()}, reverse=True), sorted({o for _, o in at.values()}); by = {v: k for k, v in at.items()}
    rows = [np.hstack([tile(by[a, o])[:, :None if o == lons[-1] else -1] for o in lons]) for a in lats]
    return np.vstack([r if a == lats[-1] else r[:-1] for a, r in zip(lats, rows)]), lats[0] + 1, lons[0]

def survey(step):
    """Bare ground out of a laser survey, as `survey.py` has kept it: on a grid of `step` metres over the map."""
    from rasterio.warp import transform
    d = np.load(f'{DATA}/ground.npz'); a, (px, _, west, _, py, north) = d['a'].astype(np.float32), d['t']
    x = np.arange(X0 - PAD, X1 + PAD + 1, step); z = np.arange(Z0 - PAD, Z1 + PAD + 1, step); gx, gz = np.meshgrid(x, z)
    e, n = (np.array(v) for v in transform('EPSG:4326', f"EPSG:{CITY['utm']}", (LON0 + gx.ravel() / KX).tolist(), (LAT0 - gz.ravel() / KY).tolist()))
    # Each height stands for all that lies about it, and not for one spot.
    a = nd.uniform_filter(a, max(1, round(step / px)))
    return nd.map_coordinates(a, [(north - n) / py - .5, (e - west) / px - .5], order=1, mode='nearest').reshape(gx.shape)

def dem(step=16):
    """The raw model on a grid of `step` metres over the map, a little beyond its edges."""
    both, north, west = mosaic(CITY['horizon']['tiles'])
    x = np.arange(X0 - PAD, X1 + PAD + 1, step); z = np.arange(Z0 - PAD, Z1 + PAD + 1, step)
    lon = LON0 + x / KX; lat = LAT0 - z / KY
    J, I = np.meshgrid((north - lat) * 3600, (lon - west) * 3600, indexing='ij')
    return nd.map_coordinates(both, [J, I], order=1)

def bare(raw, built, step=16):
    """`built` is how densely built up the land is, 0..1."""
    fill = np.where(raw < -100, np.median(raw), raw)
    rolling = nd.gaussian_filter(fill, 30 / step)
    low = nd.percentile_filter(fill, 28, size=int(150 / step) | 1)
    flat = nd.gaussian_filter(low, 85 / step) + 0.8
    w = nd.gaussian_filter(built, 70 / step).clip(0, 1)
    # Hills keep their shape even where people live on them.
    broad = nd.gaussian_filter(fill, 160 / step)
    gz, gx = np.gradient(broad, step); steep = np.hypot(gx, gz)
    hill = np.clip((steep - 0.035) / 0.06, 0, 1)
    w *= 1 - 0.75 * hill
    return rolling * (1 - w) + flat * w
