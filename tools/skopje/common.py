"""What the scripts share: the map's frame, and reading the source data."""
import os, pickle
import numpy as np, shapely

from where import CITY, DATA, ENDED, FIRST, FLOOR, LAT0, LON0, OUT, ROW, SKOPJE, X0, X1, Z0, Z1, box, first, kept

# Metres east and south of the middle, worked out here and not rounded.
KX, KY = 111320 * np.cos(np.radians(LAT0)), 111132
# The map is made of whole sheets of 1024 m, in cells of 256 m.
SHEET, CELL, PAD, GRID = 1024, 256, 256, 8

def proj(g):
    return shapely.transform(g, lambda p: np.c_[(p[:, 0] - LON0) * KX, -(p[:, 1] - LAT0) * KY])

def load(kind, cols):
    # Straight from OpenStreetMap, as `osm.py` has put it, where there is no table of Overture's.
    if os.path.exists(own := f'{DATA}/{kind}.pkl'):
        rows, g = pickle.load(open(own, 'rb')); return [{c: r.get(c) for c in cols} for r in rows], shapely.make_valid(proj(np.array(g, dtype=object)))
    import pyarrow.parquet as pq
    t = pq.read_table(f'{DATA}/{kind}.parquet', columns=cols + ['geometry'])
    g = proj(shapely.from_wkb(np.array(t['geometry'].to_pylist(), dtype=object)))
    return t.select(cols).to_pylist(), shapely.make_valid(g)

def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
