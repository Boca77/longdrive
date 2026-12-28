"""
What a city has measured itself, for places where that is open: bare ground from a laser survey, how high each house is,
and every tree along the streets. `ground.py`, `houses.py` and `tiles.py` use it if it is there.
    cd <folder with the downloads>; CITY=san-francisco python survey.py [ground] [houses] [trees]
"""
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np, requests
from where import CITY, box

os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY='3')
W, E, S, N = box('survey')
USGS = '/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects'
SFGOV = 'https://data.sfgov.org/resource'

def ground():
    """Heights every two metres, out of files that have them every metre, all put into one."""
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.warp import transform_bounds
    from rasterio.windows import Window, from_bounds
    g, step = CITY['ground'], 2; w, s, e, n = transform_bounds('EPSG:4326', f"EPSG:{CITY['utm']}", W, S, E, N)
    w, s, e, n = (int(v // 10 * 10) for v in (w, s, e + 10, n + 10)); out = np.full(((n - s) // step, (e - w) // step), np.nan, np.float32)
    def one(name):
        with rasterio.open(f"{USGS}/{g['project']}/TIFF/USGS_1M_{CITY['utm'] % 100}_{name}_{g['project']}.tif") as d:
            # Only whole steps, so that all of them fit together.
            b = d.bounds; l, r = max(w, -(-b.left // 10) * 10), min(e, b.right // 10 * 10); lo, hi = max(s, -(-b.bottom // 10) * 10), min(n, b.top // 10 * 10)
            if l >= r or lo >= hi: return None
            a = d.read(1, window=from_bounds(l, lo, r, hi, d.transform), out_shape=(int(hi - lo) // step, int(r - l) // step), resampling=Resampling.average, masked=True)
            return int(n - hi) // step, int(l - w) // step, a.astype(np.float32).filled(np.nan)
    with ThreadPoolExecutor(4) as ex: parts = [p for p in ex.map(one, g['tiles']) if p]
    for j, i, a in parts: v = out[j:j + a.shape[0], i:i + a.shape[1]]; v[:] = np.where(np.isnan(v), a, v)
    gone = np.isnan(out); sea = CITY['water']['sea']
    # Out on open water nobody measures, and where the survey ends on land the coarser heights go on.
    out[gone] = sea if sea is not None else np.nanmedian(out)
    if sea is not None: beyond(out, gone, w, n, step, sea)
    np.savez_compressed('ground.npz', a=out, t=np.array([step, 0, w, 0, step, n], float)); print('ground', out.shape, 'without heights', f'{gone.mean():.1%}', 'from', out.min(), 'to', out.max(), flush=True)

def beyond(out, gone, w, n, step, sea):
    """Puts the heights that are kept for the horizon where the survey has none, but only what clearly is land."""
    from rasterio.warp import transform
    from scipy import ndimage as nd
    from ground import mosaic
    both, north, west = mosaic(CITY['horizon']['tiles']); many = 20
    # Every forty metres is enough for heights that are thirty apart.
    j, i = np.meshgrid(np.arange(0, out.shape[0] + many, many), np.arange(0, out.shape[1] + many, many), indexing='ij')
    lon, lat = (np.array(v) for v in transform(f"EPSG:{CITY['utm']}", 'EPSG:4326', (w + i.ravel() * step).tolist(), (n - j.ravel() * step).tolist()))
    h = nd.map_coordinates(np.where(both < -100, 0, both), [(north - lat) * 3600, (lon - west) * 3600], order=1).reshape(i.shape); filled = 0
    for a in range(0, out.shape[0], 1000):
        J, I = np.meshgrid(np.arange(a, min(a + 1000, out.shape[0])) / many, np.arange(out.shape[1]) / many, indexing='ij')
        v = nd.map_coordinates(h, [J, I], order=1); land = gone[a:a + 1000] & (v > sea + 3); out[a:a + 1000][land] = v[land]; filled += land.sum()
    print('from the coarser heights', f'{filled * step * step / 1e6:.1f} km2')

def every(name, **q):
    """All rows of one table, some thousands at a time."""
    out, many = [], 20000
    while True:
        r = requests.get(f'{SFGOV}/{name}.json', params={'$limit': many, '$offset': len(out), '$order': ':id', **q}, timeout=90); r.raise_for_status(); rows = r.json(); out += rows
        if len(rows) < many: return out

def houses():
    around = f"intersects(shape, 'POLYGON(({W} {S}, {E} {S}, {E} {N}, {W} {N}, {W} {S}))')"
    rows = every('ynuv-fyni', **{'$select': 'sf16_bldgid,hgt_mediancm,hgt_majoritycm,hgt_maxcm,hgt_stdcm,shape', '$where': around})
    json.dump(rows, open('measured.json', 'w')); print('houses', len(rows), flush=True)

def trees():
    rows = every('tkzw-k3nq', **{'$select': 'species,mapdbh,planttype,latitude,longitude', '$where': f'latitude between {S} and {N} and longitude between {W} and {E}'})
    json.dump(rows, open('planted.json', 'w')); print('trees', len(rows), flush=True)

if __name__ == '__main__':
    for f in (ground, houses, trees):
        if not sys.argv[1:] or f.__name__ in sys.argv[1:]: f()
