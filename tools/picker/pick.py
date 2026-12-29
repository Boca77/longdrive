"""
Makes a new city out of one place on the map: works out its settings, downloads what is known of it, and builds it.
    python tools/picker/pick.py <name> <lat> <lon> <kilometres across> [kilometres from north to south]
It can be stopped and started again: what has been downloaded for the same frame is not fetched twice. The page in
this folder does the same with a map to click on. Lines that begin with @ and = tell that page how far it is.
"""
import importlib.util, json, math, os, re, shutil, subprocess, sys, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..')); TOOLS = os.path.join(ROOT, 'tools', 'skopje')
KY, MARGIN, REACH = 111132, 400, 25600
MOST, LEAST = 8, 2
NEEDS = dict(numpy='numpy', scipy='scipy', shapely='shapely', pyarrow='pyarrow', requests='requests', PIL='pillow', rasterio='rasterio', sklearn='scikit-learn')
# What its own maps are called already.
TAKEN = {'riviera', 'skopje', 'san-francisco'}

def slug(name):
    """What its files are called. Names in other letters than ours are written out in numbers."""
    plain = unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode().lower(); s = re.sub(r'[^a-z0-9]+', '-', plain).strip('-')
    return (s or 'city-' + '-'.join(f'{ord(c):x}' for c in name if c.isalnum()))[:40].strip('-')

def quad(lat, lon, z=10):
    """The square of the tree heights that a place lies in."""
    x = int((lon + 180) / 360 * 2 ** z); y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** z)
    return ''.join(str((x >> i & 1) + 2 * (y >> i & 1)) for i in range(z - 1, -1, -1))

def degree(lat, lon): return f"{'NS'[lat < 0]}{abs(math.floor(lat)):02}{'EW'[lon < 0]}{abs(math.floor(lon)):03}"

def zone(lat, lon):
    """The number of the UTM zone, with what is different by the sea of Norway and on Svalbard."""
    if 56 <= lat < 64 and 3 <= lon < 12: return 32
    if lat >= 72 and 0 <= lon < 42: return 31 if lon < 9 else 33 if lon < 21 else 35 if lon < 33 else 37
    return int((lon + 180) // 6) + 1

def utm(lat, lon, z):
    """Metres east and north, as in Snyder's formulas for the ellipsoid WGS 84."""
    a, e2, k0 = 6378137.0, 0.00669437999014, 0.9996; p, l = math.radians(lat), math.radians(lon - (z * 6 - 183)); f = e2 / (1 - e2)
    n = a / math.sqrt(1 - e2 * math.sin(p) ** 2); t, c, q = math.tan(p) ** 2, f * math.cos(p) ** 2, math.cos(p) * l
    m = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * math.sin(2 * p) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * math.sin(4 * p) - 35 * e2 ** 3 / 3072 * math.sin(6 * p))
    east = k0 * n * (q + (1 - t + c) * q ** 3 / 6 + (5 - 18 * t + t * t + 72 * c - 58 * f) * q ** 5 / 120) + 500000
    north = k0 * (m + n * math.tan(p) * (q * q / 2 + (5 - t + 9 * c + 4 * c * c) * q ** 4 / 24 + (61 - 58 * t + t * t + 600 * c - 330 * f) * q ** 6 / 720))
    return east, north + (0 if lat >= 0 else 10_000_000)

def squares(lat, lon, half):
    """
    The squares of 100 km that Sentinel-2 keeps its pictures by, such as 34TEM, and the zone each is measured in: those that show
    all of a frame that reaches `half` metres from its middle, the one that shows most around it first. They reach 10 km into the
    next, and by the border of a zone there are often only those of the neighbour.
    """
    band = 'CDEFGHJKLMNPQRSTUVWX'[min(19, int((lat + 80) // 8))]; own, out = zone(lat, lon), []
    for z in (own, own - 1, own + 1):
        if not 1 <= z <= 60: continue
        e, n = utm(lat, lon, z); i, j = int(e // 100000), int(n // 100000)
        for i, j in ((i, j), (i - 1, j), (i, j + 1), (i - 1, j + 1)):
            room = min(e - i * 1e5, i * 1e5 + 109800 - e, n - (j * 1e5 - 9800), (j + 1) * 1e5 - n) - half
            if 1 <= i <= 8 and room > 0: out.append((z != own, -room, f"{z}{band}{('ABCDEFGH', 'JKLMNPQR', 'STUVWXYZ')[(z - 1) % 3][i - 1]}{'ABCDEFGHJKLMNPQRSTUV'[(j + (0 if z % 2 else 5)) % 20]}", (32600 if lat >= 0 else 32700) + z))
    return [o[2:] for o in sorted(out)]

def settings(name, lat, lon, across, down):
    """Everything about a city that its place alone tells. The rest follows once there is something to look at: see `look`."""
    x, z = across * 512, down * 512; kx = 111320 * math.cos(math.radians(lat))
    def bounds(m): return [round(lon - (x + m) / kx, 5), round(lon + (x + m) / kx, 5), round(lat - (z + m) / KY, 5), round(lat + (z + m) / KY, 5)]
    w, e, s, n = bounds(MARGIN); hw, he, hs, hn = bounds(max(MARGIN, REACH + 600 - min(x, z)))
    return dict(id=slug(name), name=name, picked=True, ready=False, middle=dict(what='the place that was picked', lat=lat, lon=lon, kx=None), area=dict(x0=-x, x1=x, z0=-z, z1=z), floor=0,
                boxes=dict(fetch=[w, e, s, n]), ground={'from': 'skadi', 'step': 16, 'bare': False},
                horizon=dict(tiles=[degree(a, o) for a in range(math.floor(hs), math.floor(hn) + 1) for o in range(math.floor(hw), math.floor(he) + 1)], void=0, step=256, reach=REACH),
                utm=0, sentinel=dict(square='', winter=[]), crowns=sorted({quad(a, o) for a in (s, n) for o in (w, e)}),
                water=dict(river=[], sea=None), streets=dict(steepest=0.18, stiff=20, tunnels=False), houses=dict(highest=400, floors=100), invent=False, labels=[], starts=[], sights=[])

def sound(name, lat, lon, across, down):
    """What is wrong with what was asked for, if anything is."""
    if not 1 <= len(name) <= 40 or any(unicodedata.category(c)[0] == 'C' for c in name) or not any(c.isalnum() for c in name): return 'The name has to have 1 to 40 letters.'
    if slug(name) in TAKEN: return f'There is a map called {name} already.'
    if not all(map(math.isfinite, (lat, lon))) or not -56 <= lat <= 60 or not -179 <= lon <= 179: return 'The place has to lie between 56° south and 60° north: there are no heights beyond.'
    if not all(LEAST <= k <= MOST for k in (across, down)): return f'The map has to be {LEAST} to {MOST} km across.'

def say(k, of, text): print(f'@ {k} {of} {text}', flush=True)

class Making:
    def __init__(self, city):
        self.city, self.id = city, city['id']; self.file = os.path.join(ROOT, 'src', 'cities', 'picked', f'{self.id}.json')
        self.data = os.environ.get('CITY_DATA') or os.path.join(os.path.expanduser('~'), '.cache', 'cruisetta', self.id)
        self.out = os.path.join(ROOT, 'public', self.id); self.kept = os.path.join(ROOT, 'tools', 'cities', self.id)
        self.env = {**os.environ, 'CITY': self.id, 'CITY_DATA': self.data, 'PYTHONPATH': TOOLS, 'PYTHONUTF8': '1'}
        for k in ('CITY_OUT', 'SKOPJE_OUT', 'AROUND', 'AFRESH'): self.env.pop(k, None)

    def write(self):
        os.makedirs(os.path.dirname(self.file), exist_ok=True)
        with open(self.file, 'w', encoding='utf8', newline='\n') as f: json.dump(self.city, f, ensure_ascii=False, indent=2); f.write('\n')

    def run(self, script, *args, cwd=ROOT, node=False, folder=TOOLS):
        subprocess.run(['node' if node else sys.executable, os.path.join(folder, script), *args], cwd=cwd, env=self.env, check=True)

    def begin(self):
        """Forgets what was downloaded if it was for another frame, or half of the city would be missing."""
        frame = json.dumps([self.city[k] for k in ('middle', 'area')]); mark = os.path.join(self.data, 'frame.json')
        if os.path.exists(mark):
            if open(mark, encoding='utf8').read() != frame: shutil.rmtree(self.data)
        elif os.path.isdir(self.data) and os.listdir(self.data): sys.exit(f'{self.data} has other things in it')
        os.makedirs(self.data, exist_ok=True); open(mark, 'w', encoding='utf8').write(frame); self.write()

    def fetch(self, kind, theme):
        if os.path.exists(os.path.join(self.data, f'{kind}.parquet')): return
        self.run('fetch.py', kind, theme, cwd=self.data)

    def heights(self):
        import requests
        for n in self.city['horizon']['tiles']:
            to = os.path.join(self.data, f'{n}.hgt.gz')
            if os.path.exists(to): continue
            r = requests.get(f'https://s3.amazonaws.com/elevation-tiles-prod/skadi/{n[:3]}/{n}.hgt.gz', timeout=120); r.raise_for_status()
            with open(to + '.part', 'wb') as f: f.write(r.content)
            os.replace(to + '.part', to)

    def make(self):
        token = os.environ.get('MAPILLARY_TOKEN'); jobs = [
            ('Streets', lambda: [self.fetch(k, 'transportation') for k in ('segment', 'connector')]),
            ('Houses', lambda: self.fetch('building', 'buildings')),
            ('Water, parks and yards', lambda: [self.fetch(k, 'base') for k in ('infrastructure', 'land', 'land_cover', 'land_use', 'water')]),
            ('Names', lambda: [self.fetch('place', 'places'), self.fetch('division', 'divisions')]),
            ('Heights', self.heights),
            ('A first look at it', lambda: (self.run('look.py', folder=HERE), self.reread())),
            ('Pictures from above', lambda: self.pictures()),
            ('Roofs and trees', lambda: self.run('seen.py')),
            ('Building the city', lambda: self.build()),
            ('The mountains around', lambda: self.run('around.py')),
            ('Painting it from afar', lambda: (self.run('far.mjs', os.path.join(self.data, 'far.rgb'), node=True), self.run('far.py', os.path.join(self.data, 'far.rgb')))),
            *([('What Mapillary has seen', lambda: [self.run(s, os.path.join(self.data, 'seen')) for s in ('harvest.py', 'colours.py', 'mapped.py')])] if token else []),
            ('Names over the doors', lambda: [self.run(s) for s in ('places.py', 'known.py')]),
        ]
        self.begin()
        for k, (text, do) in enumerate(jobs): say(k, len(jobs), text); do()
        self.city['ready'] = True; self.write(); print('=', self.city['starts'][0]['id']); say(len(jobs), len(jobs), 'Ready')

    def reread(self):
        with open(self.file, encoding='utf8') as f: self.city = json.load(f)
    def square(self):
        """The first of the squares that there are pictures of, in each of the summers."""
        import requests
        m, a = self.city['middle'], self.city['area']; mosaics = 'https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/tge-labs/sentinel-2-quarterly-cloudless-mosaics'
        for name, utm in squares(m['lat'], m['lon'], math.hypot(a['x1'], a['z1']) + 2 * MARGIN):
            if all(requests.head(f'{mosaics}/{y}/Q3/{name}_0_0/B02.tif', timeout=30).ok for y in (2023, 2024, 2025)): self.city['sentinel']['square'], self.city['utm'] = name, utm; self.write(); return
        sys.exit('There are no pictures from above of this place. Try one some kilometres away.')
    def pictures(self):
        self.square()
        if not os.path.exists(mark := os.path.join(self.data, 'pictures.done')): self.run('images.py', cwd=self.data); open(mark, 'w').close()
    def build(self):
        shutil.rmtree(self.out, ignore_errors=True); os.makedirs(self.kept, exist_ok=True); self.env['AFRESH'] = '1'; self.run('build.py'); del self.env['AFRESH']

def main(args):
    if len(args) not in (4, 5): sys.exit(__doc__)
    try: name, lat, lon, across = ' '.join(args[0].split()), round(float(args[1]), 6), round(float(args[2]), 6), int(args[3]); down = int(args[4]) if len(args) > 4 else across
    except ValueError: sys.exit('Latitude, longitude and kilometres have to be numbers.')
    if wrong := sound(name, lat, lon, across, down): sys.exit(wrong)
    if gone := [p for m, p in NEEDS.items() if not importlib.util.find_spec(m)]:
        sys.exit(f"Python is missing {', '.join(gone)}. Run once:\n  python3 -m venv tools/.venv && tools/.venv/bin/pip install -r tools/picker/requirements.txt")
    city = settings(name, lat, lon, across, down); file = os.path.join(ROOT, 'src', 'cities', 'picked', f"{city['id']}.json")
    # Another place of the same name is not written over.
    if os.path.exists(file):
        with open(file, encoding='utf8') as f: old = json.load(f)
        if old['ready'] and (old['middle'], old['area']) != (city['middle'], city['area']): sys.exit(f'There is another {name} already. Choose another name, or remove that one first.')
    elif os.path.exists(os.path.join(ROOT, 'public', city['id'])): sys.exit(f"public/{city['id']} is something else. Choose another name.")
    try: Making(city).make()
    except subprocess.CalledProcessError as e: sys.exit(f'{os.path.basename(e.cmd[1])} did not finish. What has been downloaded is kept; try again to go on.')

if __name__ == '__main__': main(sys.argv[1:])
