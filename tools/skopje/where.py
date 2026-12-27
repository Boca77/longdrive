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
if not os.path.exists(_file): sys.exit(f'There is no city {ID}: {_file} is missing')
CITY = json.load(open(_file, encoding='utf8'))
SKOPJE = ID == 'skopje'

LON0, LAT0 = CITY['middle']['lon'], CITY['middle']['lat']
# Metres in a degree. For Skopje some scripts have a rounded number of their own, and the finished files were made with it.
KX, KY = CITY['middle']['kx'] or 111320 * math.cos(math.radians(LAT0)), 111132
X0, X1, Z0, Z1 = (CITY['area'][k] for k in ('x0', 'x1', 'z0', 'z1'))
if (X1 - X0) % 1024 or (Z1 - Z0) % 1024 or X0 % 512 or Z0 % 512: sys.exit(f'{ID}: the map has to be whole multiples of 1024 m, its edges of 512 m')
# Metres over the sea from which the game counts.
FLOOR = CITY['floor']

# Where the finished files go, each city into a folder of its own, and the lists the scripts keep about it.
OUT = os.path.join(ROOT, 'public', ID)
KEPT = HERE if SKOPJE else os.path.join(ROOT, 'tools', 'cities', ID)
DATA = os.environ.get('CITY_DATA') or (os.environ.get('SKOPJE_DATA') if SKOPJE else None) or f'/tmp/{ID}'

def box(what):
    """West, east, south, north of what has to be downloaded."""
    return CITY['boxes'].get(what) or CITY['boxes']['fetch']

def kept(name): return os.path.join(KEPT, name)

# What was measured or written down by hand for Skopje would only spoil another city.
BY_HAND = ('quay', 'station', 'square', 'vlae', 'marks', 'boulevards', 'corners', 'parks', 'cyril', 'mend', 'level', 'homes', 'halls', 'edges', 'sites')
_run = os.path.splitext(os.path.basename(sys.argv[0] or ''))[0]
if not SKOPJE and _run in BY_HAND: sys.exit(f'{_run}.py is about Skopje and has nothing to do in {CITY["name"]}')
