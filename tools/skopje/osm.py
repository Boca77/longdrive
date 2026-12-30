"""
The tables that `build.py` reads, out of OpenStreetMap itself instead of Overture's copy of it: for a strip of land that is
soon asked for, where a whole city would be too much. It has only the houses that somebody has drawn.
    python tools/skopje/osm.py ways.json houses.json land.json things.json     (into CITY_DATA)
Those are answers of Overpass with `out body geom`: every `highway` and `railway=rail`; every `building`; every `landuse`,
`natural`, `leisure`, `waterway`, `amenity` and `aeroway`; and points and fences, as `east.py` says.
"""
import json, pickle, re, sys
from collections import defaultdict
import numpy as np, shapely
from shapely import LineString, Point, Polygon
from where import DATA

LINK, SOFT = '_link', {'unpaved', 'gravel', 'dirt', 'ground', 'earth', 'grass', 'compacted', 'fine_gravel', 'sand', 'mud', 'pebblestone'}
RAILS = {'rail': 'standard_gauge', 'narrow_gauge': 'narrow_gauge'}

def number(v): m = re.match(r'\s*(\d+(\.\d+)?)', str(v or '')); return float(m[1]) if m else None
def called(t): return {'primary': t['name']} if t.get('name') else None
def path(g): return [(p['lon'], p['lat']) for p in g]

def area(e):
    """The outline of a way that is closed, or of a relation put together from its parts."""
    if e['type'] == 'way': p = path(e['geometry']); return Polygon(p) if len(p) > 3 and p[0] == p[-1] else None
    def rings(role):
        ls = [LineString(path(m['geometry'])) for m in e['members'] if m['type'] == 'way' and (m['role'] or 'outer') == role and len(m.get('geometry') or ()) > 1]
        return shapely.union_all(list(shapely.get_parts(shapely.polygonize(ls)))) if ls else Polygon()
    g = shapely.make_valid(shapely.difference(rings('outer'), rings('inner'))); return None if g.is_empty else g

def segments(ways):
    rows, geo = [], []
    for e in ways:
        t = e['tags']; kind = t.get('highway') or ''; rail = RAILS.get(t.get('railway')); link = kind.endswith(LINK); p, ids = path(e['geometry']), e['nodes']
        if not rail and not kind or len(p) < 2: continue
        flags = [f for f, on in (('is_link', link), ('is_bridge', t.get('bridge', 'no') != 'no'), ('is_tunnel', t.get('tunnel', 'no') not in ('no', 'culvert'))) if on]
        kind = kind.removesuffix(LINK); one = t.get('oneway'); oneway = one in ('yes', '-1', '1') or one != 'no' and (kind == 'motorway' or t.get('junction') in ('roundabout', 'circular'))
        if one == '-1': p, ids = p[::-1], ids[::-1]
        g = LineString(p); q = np.array(p) * (np.cos(np.radians(42)), 1); s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
        surface = t.get('surface'); wide, limit, level = number(t.get('width')), number(t.get('maxspeed')), int(number(t.get('layer', '').lstrip('-')) or 0) * (-1 if t.get('layer', '').startswith('-') else 1)
        # What leads past a terminal has two lanes, which nobody expects of a service road.
        if not wide and kind == 'service' and (number(t.get('lanes')) or 1) > 1: wide = 5.4
        rows.append(dict(id=str(e['id']), subtype='rail' if rail else 'road', **{'class': rail or kind}, names=called(t), connectors=[dict(connector_id=n, at=float(a / s[-1])) for n, a in zip(ids, s)] if s[-1] else [],
                         access_restrictions=[dict(access_type='denied', when=dict(heading='backward'))] if oneway and not rail else [], level_rules=[dict(value=level)] if level else [],
                         road_flags=[dict(values=flags)] if flags else [], width_rules=[dict(value=wide)] if wide else [], speed_limits=[dict(max_speed=dict(value=int(limit)))] if limit else [],
                         road_surface=[dict(value='unpaved' if surface in SOFT else 'paved')] if surface else []))
        geo.append(g)
    # A street is only cut where another one meets it.
    use = defaultdict(int)
    for r in rows:
        for c in r['connectors']: use[c['connector_id']] += 1
    for r in rows: n = len(r['connectors']); r['connectors'] = [c for i, c in enumerate(r['connectors']) if i in (0, n - 1) or use[c['connector_id']] > 1]
    return rows, geo

def houses(all_):
    from houses import CLASS
    out = []
    for e in all_:
        t = e['tags']; k = t.get('building')
        if k in (None, 'no', 'ruins') or t.get('location') == 'underground': continue
        out.append((dict(num_floors=number(t.get('building:levels')), height=number(t.get('height')), **{'class': k if k in CLASS else None}, names=called(t), roof_shape=t.get('roof:shape'), is_underground=False), area(e)))
    return out

def tables(ways, built, land, things):
    use, lie, water, stuff = [], [], [], []
    def put(where, name, t, g, subtype=None): where.append(({'class': name, 'subtype': subtype, 'names': called(t)}, g))
    for e in land:
        t = e.get('tags', {}); g = area(e)
        if t.get('waterway') in ('river', 'stream', 'canal') and e['type'] == 'way': put(water, t['waterway'], t, LineString(path(e['geometry'])))
        if t.get('natural') == 'tree_row' and e['type'] == 'way': put(lie, 'tree_row', t, LineString(path(e['geometry'])))
        if g is None: continue
        if t.get('natural') == 'water' or t.get('waterway') == 'riverbank' or t.get('landuse') in ('reservoir', 'basin'):
            k = t.get('water') or ('river' if t.get('waterway') else 'water'); put(water, k, t, g, 'river' if k == 'river' else None)
        elif t.get('natural'): put(lie, t['natural'], t, g)
        if t.get('landuse') == 'forest': put(lie, 'forest', t, g)
        elif t.get('landuse') or t.get('leisure'): put(use, t.get('landuse') or t['leisure'], t, g)
        elif t.get('amenity') in ('school', 'hospital', 'university', 'kindergarten'): put(use, t['amenity'], t, g)
        if t.get('leisure') == 'swimming_pool': put(water, 'swimming_pool', t, g)
        if t.get('amenity') == 'parking': put(stuff, 'parking', t, g)
    for e in things:
        t = e.get('tags', {}); g = Point(e['lon'], e['lat']) if e['type'] == 'node' else LineString(path(e['geometry']))
        k = t.get('highway') if t.get('highway') in ('crossing', 'bus_stop', 'traffic_signals') else 'power_tower' if t.get('power') == 'tower' else t.get('barrier') or t.get('man_made') or t.get('amenity')
        if t.get('natural') == 'tree': put(lie, 'tree', t, g)
        elif k: put(stuff, {'mast': 'communication_tower'}.get(k, k), t, g)
    rows = lambda q: ([r for r, _ in q], [g for _, g in q])
    return dict(segment=segments(ways), building=rows([q for q in houses(built) if q[1] is not None]), land_use=rows(use), land=rows(lie), water=rows(water), infrastructure=rows(stuff), land_cover=([], []))

if __name__ == '__main__':
    made = tables(*(json.load(open(f, encoding='utf8'))['elements'] for f in sys.argv[1:5]))
    for k, v in made.items(): pickle.dump(v, open(f'{DATA}/{k}.pkl', 'wb')); print(k, len(v[0]))
