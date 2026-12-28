"""The mountains round the map, for the horizon: heights every 256 m, as far as one can see."""
import gzip
from scipy import ndimage as nd
from common import *
from ground import mosaic

STEP, REACH = CITY['horizon']['step'], CITY['horizon']['reach']

both, north, west = mosaic(CITY['horizon']['tiles'])
both = nd.gaussian_filter(np.where(both < 0, CITY['horizon']['void'], both), 2)
at = np.arange(-REACH, REACH + 1, STEP)
J, I = np.meshgrid((north - (LAT0 - at / KY)) * 3600, (LON0 + at / KX - west) * 3600, indexing='ij')
h = nd.map_coordinates(both, [J, I], order=1)
v = np.round((h - FLOOR) * 8).astype('<i2')
d = np.diff(np.diff(v.astype(np.int32), axis=0, prepend=0), axis=1, prepend=0).astype('<i2')
with open(f'{OUT}/around.sk', 'wb') as f: f.write(gzip.compress(d.tobytes(), 9, mtime=0))
print('around', h.shape, h.min(), h.max(), os.path.getsize(f'{OUT}/around.sk'))
