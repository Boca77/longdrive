"""
Which city the scripts are about. Everything that is about one city only stands in `src/cities/<city>.json`, which the
game reads as well.
    CITY=san-francisco CITY_DATA=<folder with its downloads> python tools/skopje/build.py
Without CITY it is Skopje, as it always was.
"""
import json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..')
ID = os.environ.get('CITY') or 'skopje'
_file = os.path.join(ROOT, 'src', 'cities', f'{ID}.json')
# Those that were picked on the map, see `tools/picker`.
if not os.path.exists(_file): _file = os.path.join(ROOT, 'src', 'cities', 'picked', f'{ID}.json')
if not os.path.exists(_file): sys.exit(f'There is no city {ID}: {_file} is missing')
CITY = json.load(open(_file, encoding='utf8'))
SKOPJE = ID == 'skopje'
# Made by itself out of one place on the map, with nothing in it that somebody has looked after.
PICKED = CITY.get('picked', False)

LON0, LAT0 = CITY['middle']['lon'], CITY['middle']['lat']
# Metres in a degree. For Skopje some scripts have a rounded number of their own, and the finished files were made with it.
KX, KY = CITY['middle']['kx'] or 111320 * math.cos(math.radians(LAT0)), 111132
X0, X1, Z0, Z1 = (CITY['area'][k] for k in ('x0', 'x1', 'z0', 'z1'))
# Only a strip in the east of it, while `east.py` makes that.
X0 = int(os.environ.get('CITY_X0') or X0)
if (X1 - X0) % 1024 or (Z1 - Z0) % 1024 or X0 % 512 or Z0 % 512: sys.exit(f'{ID}: the map has to be whole multiples of 1024 m, its edges of 512 m')
# What of it was made first, and has a finer picture from afar. In Skopje all that is worked on by hand lies in there, and
# `wide.py` puts the rest round it. Another city is made all at once.
FIRST = tuple((CITY.get('town') or CITY['area'])[k] for k in ('x0', 'x1', 'z0', 'z1'))
# What had been downloaded for it ended at z = 7453, so its last row of squares, in Dračevo, was made again with the rest.
ROW, ENDED = (7168, 7440) if SKOPJE else (Z1, Z1)
def first(x, z): return FIRST[0] <= x < FIRST[1] and FIRST[2] <= z < ROW
# Metres over the sea from which the game counts.
FLOOR = CITY['floor']

# Where the finished files go, each city into a folder of its own, and the lists the scripts keep about it.
OUT = os.environ.get('CITY_OUT') or (os.environ.get('SKOPJE_OUT') if SKOPJE else None) or os.path.join(ROOT, 'public', ID)
KEPT = HERE if SKOPJE else os.path.join(ROOT, 'tools', 'cities', ID)
DATA = os.environ.get('CITY_DATA') or (os.environ.get('SKOPJE_DATA') if SKOPJE else None) or f'/tmp/{ID}'

def box(what):
    """West, east, south, north of what has to be downloaded."""
    return CITY['boxes'].get(what) or CITY['boxes']['fetch']

def kept(name): return os.path.join(KEPT, name)

# What was measured or written down by hand for Skopje would only spoil another city.
BY_HAND = ('quay', 'station', 'square', 'vlae', 'marks', 'boulevards', 'corners', 'parks', 'cyril', 'mend', 'level', 'homes', 'halls', 'edges', 'sites', 'wide', 'gaps', 'clear', 'free', 'stadiums', 'notable', 'newer', 'heights', 'laser', 'east', 'airport')
_run = os.path.splitext(os.path.basename(sys.argv[0] or ''))[0]
if not SKOPJE and _run in BY_HAND: sys.exit(f'{_run}.py is about Skopje and has nothing to do in {CITY["name"]}')
