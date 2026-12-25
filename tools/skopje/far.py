"""Packs what `far.mjs` has painted."""
import sys
from PIL import Image
from common import *

a = np.fromfile(sys.argv[1], np.uint8).reshape((Z1 - Z0) // 8, (X1 - X0) // 8, 3)
Image.fromarray(a).save(f'{OUT}/far.webp', quality=78, method=6)
print('far', a.shape, os.path.getsize(f'{OUT}/far.webp'))
