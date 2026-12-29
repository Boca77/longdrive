"""
Asks Mapillary what stands along the streets of all of the city, one square of 256 m at a time.
    MAPILLARY_TOKEN=... python tools/skopje/harvest.py folder        (can be stopped and started again)
The small pictures are only there for `colours.py` to measure; none of them goes into the game.
"""
import collections, json, os, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from sheets import City, TILE, UNIT, X0, Z0, ours
from where import KX, KY, LAT0, LON0
PICTURES = not os.environ.get('NO_PICTURES')
T = os.environ['MAPILLARY_TOKEN']; OUT = sys.argv[1]
os.makedirs(OUT + '/thumbs', exist_ok=True)
lon = lambda x: LON0 + x / KX
lat = lambda z: LAT0 - z / KY
def fetch(url, auth):
    for k in range(5):
        try:
            h = {'User-Agent': 'street-map-tool/1.0', **({'Authorization': 'OAuth ' + T} if auth else {})}
            return urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=60).read()
        except Exception as e:
            code = getattr(e, 'code', 0)
            if code in (400, 401, 403, 404) or k == 4: raise
            time.sleep(2 ** k)
def ask(path, **q): return json.loads(fetch('https://graph.mapillary.com/' + path + '?' + urllib.parse.urlencode(q), True))['data']
def pick(images, n=10):
    """Different places and different ways of looking, before more of the same."""
    seen, out = {}, []
    for i in images:
        x, y = (i.get('computed_geometry') or {'coordinates': (0, 0)})['coordinates']
        k = (round(x * 1200), round(y * 1600), round((i.get('compass_angle') or 0) / 90) % 4); seen.setdefault(k, i)
    many = list(seen.values()); step = max(1, len(many) / n)
    while len(out) < min(n, len(many)): out.append(many[int(len(out) * step)])
    return out
def one(c):
    i, j = map(int, c.split(',')); f = f'{OUT}/{i}-{j}.json'
    # Made before without pictures: once more, now with them.
    if os.path.exists(f) and (not PICTURES or all(os.path.exists(f"{OUT}/thumbs/{q['id']}.jpg") for q in json.load(open(f))['images'])): return 0
    x, z = X0 + i * 256, Z0 + j * 256; bbox = f'{lon(x)},{lat(z + 256)},{lon(x + 256)},{lat(z)}'
    try:
        things = ask('map_features', fields='object_value,geometry,aligned_direction,last_seen_at', bbox=bbox, limit=5000)
        images = ask('images', fields='id,computed_geometry,compass_angle,captured_at,is_pano,thumb_256_url', bbox=bbox, limit=200)
        chosen = pick([q for q in images if not q.get('is_pano') and q.get('thumb_256_url')])
        for q in chosen:
            p = f"{OUT}/thumbs/{q['id']}.jpg"
            # Without the pictures there are no colours, but all the rest is as good.
            if PICTURES and not os.path.exists(p): b = fetch(q['thumb_256_url'], False); open(p, 'wb').write(b)
            q.pop('thumb_256_url', None)
        json.dump(dict(n=len(images), things=things, images=chosen), open(f, 'w'))
        return len(chosen)
    except Exception as e: print(c, type(e).__name__, getattr(e, 'code', ''), flush=True); return 0
def squares():
    """Metres of street in each square."""
    out = collections.Counter()
    for e in City().edges:
        if e['way'] > 8: continue
        l = np.asarray(e['line'], float) / UNIT; long = np.hypot(*np.diff(l, axis=0).T); m = (l[1:] + l[:-1]) / 2 // 256
        for (i, j), d in zip(m.astype(int), long): out[f'{i},{j}'] += d * ours(i * 256 // TILE, j * 256 // TILE)
    return out

if __name__ == '__main__':
    # Squares may be given by name in a file, to begin before the city is finished: see `squares`.
    cells = json.load(open(sys.argv[2])) if len(sys.argv) > 2 else squares(); todo = sorted((c for c, l in cells.items() if l > 60 and '-' not in c), key=lambda c: -cells[c]); t = time.time(); got = 0
    with ThreadPoolExecutor(8) as pool:
        for k, n in enumerate(pool.map(one, todo), 1):
            got += n
            if k % 100 == 0: print(k, 'of', len(todo), got, 'pictures', f'{time.time() - t:.0f}s', flush=True)
    print('done', len(todo), got)
