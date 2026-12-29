"""
Looks at what has been downloaded for a picked city and writes down what follows from it: whether there is a sea or a river,
how low the land lies, what its quarters are called, where one starts from, and what is worth finding. Run by `pick.py`.
"""
import json, os, re
import numpy as np, shapely
from common import *
from ground import dem
from where import _file
from streets import read

# The quarters that are written large on the map, and those that show from nearer.
LARGE, SMALL = ('macrohood', 'neighborhood', 'locality'), ('microhood',)
SIGHTS = {'museum': 'A museum', 'art_museum': 'A museum of art', 'history_museum': 'A museum of history', 'monument': 'A monument', 'historic_site': 'A place with a history', 'castle': 'A castle', 'fort': 'A fortress',
          'landmark_and_historical_building': 'A landmark', 'theatre': 'A theatre', 'library': 'A library', 'park': 'A park', 'stadium_arena': 'A stadium', 'cathedral': 'A cathedral', 'church_cathedral': 'A church',
          'mosque': 'A mosque', 'synagogue': 'A synagogue', 'buddhist_temple': 'A temple', 'hindu_temple': 'A temple', 'plaza': 'A square', 'lighthouse': 'A lighthouse', 'bridge': 'A bridge', 'beach': 'A beach'}

def called(names):
    """A name in letters that the game can write, the local one first."""
    names = names or {}; every = [names.get('primary'), dict(names.get('common') or ()).get('en')]
    # Where the signs are in other letters, what it is called in English comes first.
    if every[0] and not re.match(r'[\u0020-\u024f]+$', every[0]): every.reverse()
    return next((n.strip() for n in every if n and re.fullmatch(r'[\u0020-\u024f\u0400-\u045f\u2010-\u2019]{2,40}', n.strip())), '')

def apart(items, least):
    """Of places that are too close to each other only the first."""
    out = []
    for i in items:
        if all(np.hypot(i['x'] - o['x'], i['z'] - o['z']) > least for o in out): out.append(i)
    return out

def water(frame):
    """How high the sea stands if there is one here, or else what its river is called."""
    rows, geo = load('water', ['class', 'subtype', 'names']); salt = lambda r: r['subtype'] in ('ocean', 'physical') or r['class'] in ('ocean', 'sea', 'bay', 'strait')
    sea = sum(g.intersection(frame).area for r, g in zip(rows, geo) if g.geom_type in ('Polygon', 'MultiPolygon') and salt(r)); long = {}
    if sea > 2e4: return dict(river=[], sea=0)
    for r, g in zip(rows, geo):
        n = (r['names'] or {}).get('primary')
        if n and r['class'] == 'river' and g.geom_type in ('LineString', 'MultiLineString'): long[n] = long.get(n, 0) + g.intersection(frame).length
    best = max(long, key=long.get, default=None); return dict(river=[best] if best and long[best] > 500 else [], sea=None)

def main():
    with open(_file, encoding='utf8') as f: city = json.load(f)
    frame, inner = shapely.box(X0, Z0, X1, Z1), shapely.box(X0 + 150, Z0 + 150, X1 - 150, Z1 - 150); city['water'] = water(frame)
    land = dem(64); land = land[land > -400]; low = float(np.percentile(land, 0.1)) if len(land) else 0.
    if city['water']['sea'] is not None: low = min(low, 0.)
    city['floor'] = int((low - 20) // 10 * 10)
    # --- Quarters ---
    spots = []
    for r, g in zip(*load('division', ['subtype', 'names'])):
        c = g.centroid; n = called(r['names'])
        if n and inner.contains(c) and r['subtype'] in LARGE + SMALL: spots.append(dict(text=n, x=round(c.x), z=round(c.y), big=r['subtype'] in LARGE))
    spots.sort(key=lambda s: (not s['big'], np.hypot(s['x'], s['z']))); city['labels'] = apart(spots, 420)[:60]
    # --- Where one starts: in the middle, and in the quarters, always on a street ---
    ways = [e for e in read()[0] if e.number < 8 and not e.bridge.any() and shapely.LineString(e.pts).intersects(inner)]
    if not ways: raise SystemExit('There are no streets here that one could drive on.')
    lines = np.array([shapely.LineString(e.pts) for e in ways], object); tree = shapely.STRtree(lines)
    # Along the wider streets there is more to see than parked cars, so one of those is taken if it is near.
    wide = lines[[e.number < 5 for e in ways]]; broad = shapely.STRtree(wide)
    def start(key, name, x, z):
        p = shapely.Point(x, z); l = lines[tree.nearest(p)]
        if len(wide) and (w := wide[broad.nearest(p)]).distance(p) < 260: l = w
        s = float(np.clip(l.project(p), 0, l.length)); q = l.interpolate(s); a, b = (l.interpolate(v) for v in (max(0, s - 3), min(l.length, s + 3)))
        return dict(id=f"{city['id']}:{key}", name=name, x=round(q.x, 1), z=round(q.y, 1), yaw=round(float(np.arctan2(b.y - a.y, b.x - a.x)), 3))
    first = start('middle', f"{city['name']}, the middle", 0, 0); more = [start(f"{s['x']},{s['z']}", s['text'], s['x'], s['z']) for s in city['labels'] if s['big']]
    city['starts'] = apart([first] + [s for s in more if inner.contains(shapely.Point(s['x'], s['z']))], 400)[:14]
    # --- What is worth finding ---
    found = []
    for r, g in zip(*load('place', ['names', 'basic_category', 'confidence'])):
        n = called(r['names']); about = SIGHTS.get(r['basic_category'])
        if about and n and (r['confidence'] or 0) >= 0.85 and inner.contains(g): found.append((r['confidence'], dict(name=n, line=about, x=round(g.x), z=round(g.y))))
    found = apart([s for _, s in sorted(found, key=lambda f: -f[0])], 180)[:20]
    for s in found:
        _, n = min(((np.hypot(s['x'] - e.pts[:, 0], s['z'] - e.pts[:, 1]).min(), e.name) for e in ways if e.name), default=(0, ''))
        s.update(id=f"{city['id']}:{s['x']},{s['z']}", clue=n and f'By {n}')
    city['sights'] = found
    with open(_file, 'w', encoding='utf8', newline='\n') as f: json.dump(city, f, ensure_ascii=False, indent=2); f.write('\n')
    print('floor', city['floor'], 'water', city['water'], 'quarters', len(city['labels']), 'starts', len(city['starts']), 'sights', len(found))

if __name__ == '__main__': main()
