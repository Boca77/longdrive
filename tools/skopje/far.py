"""Packs what `far.mjs` has painted: the city as it is, and all of the map half as fine."""
import sys
from PIL import Image
from common import *

a = Image.fromarray(np.fromfile(sys.argv[1], np.uint8).reshape((Z1 - Z0) // 8, (X1 - X0) // 8, 3))
town = a.crop([(v - o) // 8 for v, o in zip((FIRST[0], FIRST[2], FIRST[1], FIRST[3]), (X0, Z0, X0, Z0))])
for name, p in (('far', town), ('wide', a.resize((a.width // 2, a.height // 2), Image.Resampling.BOX)))[:2 if 'town' in CITY else 1]:
    p.save(f'{OUT}/{name}.webp', quality=78, method=6); print(name, p.size, os.path.getsize(f'{OUT}/{name}.webp'))
