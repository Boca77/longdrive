"""What the scripts share: the map's frame, and reading the source data."""
import os
import numpy as np, shapely, pyarrow.parquet as pq

DATA = os.environ.get('SKOPJE_DATA', '/tmp/skopje')
OUT = os.environ.get('SKOPJE_OUT') or os.path.join(os.path.dirname(__file__), '../../public/skopje')
# The middle of the Stone Bridge. Metres east and south of it.
LON0, LAT0 = 21.43322, 41.99707
KX, KY = 111320 * np.cos(np.radians(LAT0)), 111132
# The map: whole sheets of 1024 m, in cells of 256 m.
X0, X1, Z0, Z1 = -23552, 13312, -18944, 9728
# What of it was made first. All that is worked on by hand lies in there, and `wide.py` puts the rest round it.
FIRST = (-9216, 9216, -6656, 7680)
# What had been downloaded for it ended at z = 7453, so its last row of squares, in Dračevo, was made again with the rest.
ROW, ENDED = 7168, 7440
def first(x, z): return FIRST[0] <= x < FIRST[1] and FIRST[2] <= z < ROW
SHEET, CELL, PAD, GRID = 1024, 256, 256, 8

def proj(g):
    return shapely.transform(g, lambda p: np.c_[(p[:, 0] - LON0) * KX, -(p[:, 1] - LAT0) * KY])

def load(kind, cols):
    t = pq.read_table(f'{DATA}/{kind}.parquet', columns=cols + ['geometry'])
    g = proj(shapely.from_wkb(np.array(t['geometry'].to_pylist(), dtype=object)))
    return t.select(cols).to_pylist(), shapely.make_valid(g)

def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
