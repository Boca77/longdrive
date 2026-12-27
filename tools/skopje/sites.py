"""Building sites, from OpenStreetMap: what is fenced in, and the houses that are going up there. Run it to fetch
them again; it writes src/skopje/sites.json."""
import json, urllib.parse, urllib.request
from pathlib import Path
from common import KX, KY, LON0, LAT0, X0, X1, Z0, Z1, box

_w, _e, _s, _n = box('sites'); BOX = f'{_s},{_w},{_n},{_e}'
ASK = f'''[out:json][timeout:80];(way[landuse=construction]({BOX});
way[building=construction]({BOX}););out meta geom;'''
# Nobody has touched these for years, so they are done or were given up.
SINCE = '2024-07'
# Parks and halls that are open and only marked for repairs, and the quay, which is built by hand.
DONE = {176516634, 37995827, 16766223, 1180166424, 175280564, 411092504, 37997210}
SMALL, LARGE = 300, 60000


def area(ring):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1]))) / 2


def within(ring, p):
    odd = False
    for a, b in zip(ring, ring[1:] + ring[:1]):
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < a[0] + (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]):
            odd = not odd
    return odd


def middle(ring):
    return [sum(p[k] for p in ring) / len(ring) for k in (0, 1)]


def main():
    ask = urllib.request.Request('https://overpass-api.de/api/interpreter',
                                 data=urllib.parse.urlencode({'data': ASK}).encode(),
                                 headers={'User-Agent': 'skopje-class-game/1.0'})
    plots, houses = [], []
    for e in json.loads(urllib.request.urlopen(ask, timeout=100).read())['elements']:
        ring = [[round((p['lon'] - LON0) * KX, 1), round(-(p['lat'] - LAT0) * KY, 1)] for p in e['geometry'][:-1]]
        if e['id'] in DONE or e['timestamp'] < SINCE or not SMALL <= area(ring) <= LARGE:
            continue
        if not all(X0 + 20 < x < X1 - 20 and Z0 + 20 < z < Z1 - 20 for x, z in ring):
            continue
        (houses if 'building' in e['tags'] else plots).append(ring)
    sites = [{'ring': r, 'houses': []} for r in plots]
    for h in houses:
        about = next((s for s in sites if s['ring'] and within(s['ring'], middle(h))), None)
        if about:
            about['houses'].append(h)
        else:
            sites.append({'ring': None, 'houses': [h]})
    flat = lambda ring: ring and [v for p in ring for v in p]
    lines = [json.dumps({'ring': flat(s['ring']), 'houses': [flat(h) for h in s['houses']]}) for s in sites]
    out = Path(__file__).parents[2] / 'src/skopje/sites.json'
    out.write_text('[\n' + ',\n'.join(lines) + '\n]\n', 'utf8', newline='\n')
    print(len(sites), 'sites,', len(houses), 'houses')


if __name__ == '__main__':
    main()
