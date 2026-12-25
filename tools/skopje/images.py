"""
Downloads the pictures from above that `seen.py` reads: only the part that shows the city, out of files that
cover whole countries.
    cd $SKOPJE_DATA; python images.py [names of files, if not all]
"""
import os, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np, rasterio
from rasterio.windows import from_bounds
from rasterio.warp import transform_bounds

os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY='3')
W, E, S, N = 21.31, 21.56, 41.92, 42.065
LABS = '/vsicurl/https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/tge-labs'
SCENES = '/vsicurl/https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/34/T/EM'
DAYS = [('2024/12', 'S2A', '20241228'), ('2024/12', 'S2A', '20241231'), ('2025/1', 'S2B', '20250102'), ('2025/1', 'S2A', '20250117'),
        ('2025/12', 'S2C', '20251213'), ('2024/1', 'S2B', '20240131'), ('2024/12', 'S2A', '20241218')]
BANDS = ('B02', 'B03', 'B04', 'B08')

def jobs():
    # Three summers without clouds, seven clear days in winter, and how high everything green is.
    for year in (2023, 2024, 2025):
        for b in BANDS: yield f's2_{year}Q3_{b}', f'{LABS}/sentinel-2-quarterly-cloudless-mosaics/{year}/Q3/34TEM_0_0/{b}.tif', True
    for month, craft, day in DAYS:
        for b in BANDS: yield f'w_{day}_{b}', f'{SCENES}/{month}/{craft}_34TEM_{day}_0_L2A/{b}.tif', True
    for n in (1202333122, 1202333123, 1202333300, 1202333301): yield f'chm_{n}', f'{LABS}/meta-chm-v2/chm/{n}.tif', False

def cut(job):
    """Keeps the window that shows the city, and where it lies."""
    name, url, whole = job
    with rasterio.open(url) as d:
        w = from_bounds(*transform_bounds('EPSG:4326', d.crs, W, S, E, N), d.transform).round_offsets().round_lengths()
        # The four squares of the crowns are put together later, so each ends at its own edge.
        if not whole: w = w.intersection(rasterio.windows.Window(0, 0, d.width, d.height))
        a = d.read(1, window=w, boundless=whole, fill_value=0) if whole else d.read(1, window=w)
        np.savez_compressed(f'{name}.npz', a=a, t=np.array(d.window_transform(w))[:6])
    print(name, a.shape, flush=True)

if __name__ == '__main__':
    with ThreadPoolExecutor(8) as ex: list(ex.map(cut, [j for j in jobs() if not sys.argv[1:] or j[0] in sys.argv[1:]]))
