"""
What OpenStreetMap tells of the lanes of the main roads, and of bicycles beside them, in the few words that `avenues.py` needs: writes `lanes.json`.
    python tools/skopje/lanes.py main.json
The file is what Overpass answers when asked for every way from `motorway` to `tertiary`, with tags and geometry
(`[out:json];way[highway~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$"](41.92,21.32,42.06,21.55);out geom tags;`).
"""
import json, os, re, sys
import shapely

HERE = os.path.dirname(os.path.abspath(__file__))
LEFT, AHEAD, RIGHT = 1, 2, 4
LON0, LAT0, KX, KZ = 21.43322, 41.99707, 82736, 111132  # As in `common.py`, which wants the source data.

def turns(text):
    """What the arrows in each lane point to, from left to right; nothing where a lane has none."""
    if not text: return None
    out = [sum({LEFT if 'left' in w and 'merge' not in w else RIGHT if 'right' in w and 'merge' not in w else AHEAD if w == 'through' else 0 for w in lane.split(';')}) for lane in text.split('|')]
    return out if any(out) else None

def number(v): m = re.match(r'\d+', v or ''); return int(m[0]) if m else 0

def main(path):
    out = []
    for w in json.load(open(path, encoding='utf8'))['elements']:
        t = w['tags']; one = t.get('oneway') in ('yes', '-1') or t['highway'] == 'motorway' or t.get('junction') == 'roundabout'
        line = shapely.simplify(shapely.LineString([((p['lon'] - LON0) * KX, (LAT0 - p['lat']) * KZ) for p in w['geometry']]), 0.3); q = shapely.get_coordinates(line)
        if t.get('oneway') == '-1': q = q[::-1]
        # Only where a line on the pavement keeps bicycles apart from people on foot.
        track = lambda side: 'yes' in (t.get(f'cycleway:{side}:segregated'), t.get('cycleway:both:segregated'))
        bus = any(t.get(k, '').endswith('designated') for k in ('bus:lanes', 'psv:lanes')) or any(number(t.get(k)) for k in ('lanes:bus', 'lanes:psv', 'lanes:psv:forward', 'lanes:psv:backward'))
        r = dict(one=int(one), n=number(t.get('lanes')), f=number(t.get('lanes:forward')), b=number(t.get('lanes:backward')), turn=turns(t.get('turn:lanes') if one else t.get('turn:lanes:forward')),
                 back=None if one else turns(t.get('turn:lanes:backward')), bus=int(bus), bike=[int(track(s)) for s in ('left', 'right')], line=[round(v * 10) for v in q.ravel()])
        out.append({k: v for k, v in r.items() if v and v != [0, 0]})
    with open(os.path.join(HERE, 'lanes.json'), 'w', encoding='utf8') as f: f.write('[\n' + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in out) + '\n]\n')
    print('ways', len(out), 'with lanes', sum('n' in r for r in out), 'arrows', sum('turn' in r or 'back' in r for r in out), 'bus', sum('bus' in r for r in out), 'bikes', sum('bike' in r for r in out))

if __name__ == '__main__': main(sys.argv[1])
