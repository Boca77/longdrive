"""Heights: bare ground out of a surface model that has houses and trees in it."""
import gzip, sys
import numpy as np
from scipy import ndimage as nd
from common import *

def tile(name):
    return np.frombuffer(gzip.open(f'{DATA}/{name}.hgt.gz').read(), '>i2').reshape(3601, 3601).astype(np.float32)

def dem(step=16):
    """The raw model on a grid of `step` metres over the map, a little beyond its edges."""
    both = np.vstack([tile('N42E021')[:-1], tile('N41E021')])
    x = np.arange(X0 - PAD, X1 + PAD + 1, step); z = np.arange(Z0 - PAD, Z1 + PAD + 1, step)
    lon = LON0 + x / KX; lat = LAT0 - z / KY
    J, I = np.meshgrid((43 - lat) * 3600, (lon - 21) * 3600, indexing='ij')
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
