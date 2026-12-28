"""What the buildings are like: what they are for, how many floors they have, and what roof."""
import json, os, re
import numpy as np, shapely
from scipy.spatial import cKDTree
from shapely.strtree import STRtree
from common import *
import seen, streets

HOUSE, FLATS, TOWER, OFFICE, PUBLIC, WORKS, SHOP, BAZAAR, MOSQUE, CHURCH, SCHOOL, SHED, LANDMARK, CANOPY, WALL = range(15)
FLAT, HIP, GABLE, SHALLOW = range(4)

CLASS = {
    'house': HOUSE, 'detached': HOUSE, 'terrace': HOUSE, 'apartments': FLATS, 'residential': FLATS, 'dormitory': FLATS,
    'industrial': WORKS, 'warehouse': WORKS, 'hangar': WORKS, 'greenhouse': WORKS, 'garages': SHED, 'garage': SHED,
    'commercial': OFFICE, 'office': OFFICE, 'hotel': OFFICE, 'retail': SHOP, 'supermarket': SHOP, 'roof': CANOPY,
    'school': SCHOOL, 'kindergarten': SCHOOL, 'university': SCHOOL, 'college': SCHOOL, 'hospital': SCHOOL,
    'church': CHURCH, 'cathedral': CHURCH, 'chapel': CHURCH, 'mosque': MOSQUE, 'public': PUBLIC, 'government': PUBLIC,
    'civic': PUBLIC, 'library': PUBLIC, 'post_office': PUBLIC, 'train_station': PUBLIC, 'shed': SHED, 'hut': SHED,
    'shelter': CANOPY, 'service': SHED, 'guardhouse': SHED, 'parking': SHOP,
}

if not SKOPJE: CLASS['bridge_structure'] = WORKS

# Old quarters with rows of little shops: the bazaar between the fortress and Bit Pazar.
HIGHEST, MOST = CITY['houses']['highest'], CITY['houses']['floors']

BAZAAR_AREA = shapely.Polygon([(150, -250), (215, -420), (300, -700), (430, -860), (640, -860), (700, -640), (640, -470), (470, -300), (330, -245)])

class Houses:
    def __init__(self):
        rows, geo = load('building', ['num_floors', 'height', 'class', 'names', 'roof_shape', 'is_underground'])
        lu, lug = load('land_use', ['class', 'subtype', 'names'])
        geo = shapely.simplify(geo, 0.35)
        ok = np.array([not r['is_underground'] for r in rows]) & (shapely.area(geo) > 9) & \
            np.isin(shapely.get_type_id(geo), [3, 6])
        # Of two in one place the better known one stays: those drawn by hand come with a class or a name.
        # But the stands of a stadium stay, and not the outline round all of it.
        own = np.array([bool(r['class'] or r['num_floors'] or r['names']) and r['class'] != 'stadium' for r in rows])
        tree = STRtree(geo); c = shapely.centroid(geo)
        a, b = tree.query(shapely.buffer(c, 0.5), predicate='intersects')
        for i, j in zip(a, b):
            if i != j and ok[i] and ok[j] and (own[j], -j) > (own[i], -i) and geo[i].area < geo[j].area * 1.2: ok[i] = False
        self.rows = [r for r, k in zip(rows, ok) if k]; self.geo = geo[ok]
        if not SKOPJE: self.open(); c, ok = shapely.centroid(self.geo), slice(None)
        self.area = shapely.area(self.geo); c = c[ok]
        self.xy = np.c_[shapely.get_x(c), shapely.get_y(c)]
        box = shapely.get_coordinates(shapely.get_exterior_ring(shapely.oriented_envelope(shapely.convex_hull(self.geo)))).reshape(-1, 5, 2)
        s1 = np.hypot(*(box[:, 1] - box[:, 0]).T); s2 = np.hypot(*(box[:, 2] - box[:, 1]).T)
        self.long, self.wide = np.maximum(s1, s2), np.minimum(s1, s2) + 0.01
        self.full = self.area / (s1 * s2 + 0.01)
        self.use = np.full(len(c), '', object)
        big = np.argsort([-g.area for g in lug])
        for name in ('residential', 'industrial', 'works', 'commercial', 'retail', 'school', 'hospital', 'university', 'military'):
            sel = [g for r, g in zip(lu, lug) if r['class'] == name]
            if not sel: continue
            i, _ = STRtree(c).query(sel, predicate='contains')[::-1]; self.use[i] = name
        # The bazaar as it is drawn, and what was built round the centre as its wall after the earthquake.
        named = [g for r, g in zip(lu, lug) if ((r['names'] or {}).get('primary') or '') == 'Стара скопска чаршија']
        self.bazaar = shapely.union_all([BAZAAR_AREA, *named] if SKOPJE else named)
        self.wall = np.array([((r['names'] or {}).get('primary') or '').startswith(('Кула Градски', 'Блок Градски')) for r in self.rows])
        self.tint = np.zeros(len(self.rows), int); self.guess = None
        if seen.there():
            d = np.load(seen.FILE)
            if len(d['floors']) == len(self.rows): self.guess, self.tint = d['floors'].astype(float), d['roofs'].astype(int)
        self.steep = self.measured(); self.kinds(); self.sign = names(self)

    def open(self):
        """Leaves room where a street runs through a house: halls stand over it, and towers of bridges on both sides of it."""
        # Those marked as under ground too: long tunnels are out already, and the others pass below a house at the level of the street.
        ways = [e for e in streets.read()[0] if e.number < 8]
        lines = np.array([shapely.LineString(e.pts) for e in ways], object); cut = {}
        for i, j in zip(*STRtree(lines).query(self.geo, predicate='intersects')):
            kind, e = self.rows[i]['class'], ways[j]
            # A roof is high enough as it is, and what stands under a bridge is not in its way.
            if CLASS.get(kind) == CANOPY or e.bridge.any() and kind != 'bridge_structure': continue
            if shapely.length(shapely.intersection(self.geo[i], lines[j])) > 1: cut.setdefault(i, []).append(shapely.buffer(lines[j], e.width / 2 + 2.6, cap_style='flat'))
        rows, geo = [], []
        for i, (r, g) in enumerate(zip(self.rows, self.geo)):
            if i not in cut: rows.append(r); geo.append(g); continue
            left = [p for p in shapely.get_parts(shapely.difference(g, shapely.union_all(cut[i]))) if shapely.get_type_id(p) == 3 and p.area > 9]
            for k, p in enumerate(sorted(left, key=lambda p: -p.area)): rows.append(r if not k else {**r, 'names': None}); geo.append(p)
        print('opened', len(cut), 'houses for streets'); self.rows, self.geo = rows, np.array(geo, object)

    def measured(self):
        """Heights from a laser survey for houses that the map has none of, and which of all of them have a ridge."""
        file = f'{DATA}/measured.json'
        if not os.path.exists(file): return None
        with open(file) as f: rows = json.load(f)
        geo = shapely.make_valid(proj(shapely.from_geojson([json.dumps(r['shape']) for r in rows]))); of = lambda k: np.array([float(r.get(k) or 0) / 100 for r in rows])
        mid, most, rough = of('hgt_mediancm'), of('hgt_maxcm'), of('hgt_stdcm'); i, j = STRtree(geo).query(self.geo, predicate='intersects')
        share = shapely.area(shapely.intersection(self.geo[i], geo[j])) / self.area[i]; steep = np.zeros(len(self.geo), bool); given = 0
        for a, b, s in zip(i, j, share):
            if s < 0.6: continue
            if not self.rows[a]['height'] and not self.rows[a]['num_floors'] and mid[b] > 2.2: self.rows[a]['height'] = float(mid[b]); given += 1
            # Over a ridge the heights vary, but not as much as they do where there is a tower on a hall.
            steep[a] = 0.7 < rough[b] < 2.4 and 1.4 < most[b] - mid[b] < 5
        print('measured', given, 'more heights,', int(steep.sum()), 'with a ridge'); return steep

    def kinds(self):
        n = len(self.rows); rng = np.random.default_rng(2)
        floors = np.array([r['num_floors'] or (round(r['height'] / 3.1) if r['height'] else 0) for r in self.rows], float)
        floors[floors > MOST] = 0
        known = (floors > 0) & (self.area > 230)
        tree = cKDTree(self.xy[known]); kf = floors[known]
        d, k = tree.query(self.xy, k=5, distance_upper_bound=260)
        r = np.hypot(*self.xy.T); luck = rng.random(n)
        dense = cKDTree(self.xy[self.area > 60]).query_ball_point(self.xy, 60, return_length=True, workers=-1)
        kind = np.zeros(n, int); top = np.zeros(n); roof = np.zeros(n, int); seed = rng.integers(0, 256, n)
        old = shapely.contains(self.bazaar, shapely.points(self.xy)); g = self.guess
        # Those counted are mostly high, so what is learnt from them says too much of small houses; their order holds.
        small = np.zeros(n, int); low = self.area < 330
        if g is not None: small[low] = np.searchsorted([0.2, 0.7, 0.975], np.argsort(np.argsort(g[low])) / low.sum()) + 1
        for i, row in enumerate(self.rows):
            a = self.area[i]; w = self.wide[i]; ratio = self.long[i] / w; u = self.use[i]
            t = CLASS.get(row['class']); f = floors[i]
            if old[i] and not f and t in (None, FLATS, HOUSE, OFFICE, SHOP) and a < 1300: t = BAZAAR
            near = [kf[j] for j, q in zip(k[i], d[i]) if np.isfinite(q)]
            around = float(np.median(near)) if near else 0
            if g is not None: around = g[i]
            if t is None or (t == FLATS and row['class'] == 'residential' and a < 260):
                works = u in ('industrial', 'works') or (a > 1500 and r[i] > 1800 and u != 'residential')
                if a < 32: t = SHED
                # Where heights are measured, those tell more than the area does.
                elif self.steep is not None and f >= 5 and u not in ('industrial', 'works', 'school', 'hospital', 'university'): t = FLATS if u == 'residential' or a < 650 else OFFICE
                elif works: t = WORKS if a > 160 else SHED
                elif old[i] and a < 420: t = BAZAAR
                elif u in ('school', 'hospital', 'university') and a > 250: t = SCHOOL
                elif u == 'retail': t = SHOP
                elif a < 330: t = FLATS if g is not None and g[i] > 5.4 and w > 9 else HOUSE
                elif a < 1500 and w > 8.5: t = FLATS if around > 3.5 or g is None and (r[i] < 1900 or luck[i] < 0.25) else HOUSE if a < 480 else SHOP
                else: t = SHOP
            if t == HOUSE and f > 4: t = FLATS
            if not f and g is not None and t in (HOUSE, FLATS, OFFICE, PUBLIC, SCHOOL):
                f = small[i] if t == HOUSE and low[i] else np.clip(round(g[i]), 2, 4) if t == HOUSE else np.clip(round(g[i]), *((3, 24) if t == FLATS else (2, 20) if t == OFFICE else (1, 6)))
            if not f:
                if t == HOUSE:
                    f = 1 if a < 70 else 2 if luck[i] < 0.62 else 3
                    if a > 150 and luck[i] > 0.5: f = 3
                    if r[i] < 2200 and a > 110 and luck[i] > 0.45: f = 3
                elif t == FLATS: f = np.clip(round((around or 5) + (luck[i] - 0.5) * 2.2), 3, 14)
                elif t == OFFICE: f = np.clip(round((around or 4) + (luck[i] - 0.4) * 3), 2, 14)
                elif t in (PUBLIC, SCHOOL): f = 2 if a < 700 else 3 if luck[i] < 0.7 else 4
                elif t == WORKS: f = 2 if a < 900 else 2.6
                elif t == SHOP: f = 1.4 if a < 500 else np.clip(g[i] - 0.9, 1.5, 3.4) if g is not None else 2
                elif t == BAZAAR: f = 1.3 if luck[i] < 0.6 else 2
                elif t in (MOSQUE, CHURCH): f = 3
                else: f = 1
            if old[i] and t in (FLATS, OFFICE, SHOP): f = min(f, 4)
            if t == FLATS and f >= 11 and ratio < 1.9: t = TOWER
            if t == OFFICE and f >= 15: t = TOWER
            h = f * (3.05 if t in (HOUSE, FLATS, TOWER) else 3.5) + (0.5 if t in (HOUSE, BAZAAR) else 0.9)
            if row['height'] and row['height'] < HIGHEST: h = row['height']
            if t in (SHED, CANOPY): h = 2.6 if t == SHED else 4.4
            boxy = self.full[i] > 0.8
            if t == HOUSE: q = (HIP if luck[i] * 7 % 1 < 0.62 else GABLE) if boxy and w < 17 else (SHALLOW if luck[i] * 7 % 1 < .5 and w < 17 else FLAT)
            elif t == BAZAAR: q = HIP if boxy else SHALLOW
            elif t == WORKS: q = GABLE if boxy and w < 42 else FLAT
            elif t in (FLATS, SCHOOL) and f < 5 and boxy and w < 17: q = HIP if luck[i] < 0.6 else FLAT
            else: q = FLAT
            if self.steep is not None and q != FLAT and not self.steep[i]: q = FLAT
            if self.wall[i]:
                t, q = WALL, FLAT
                if not f or 'Блок' in row['names']['primary'] and not row['num_floors']: h = 8 * 3 + 1
            kind[i], top[i], roof[i] = t, h, q
        self.kind, self.top, self.roof, self.seed = kind, top, roof, seed

# What the names on houses are not: who owns them, and quotation marks.
JUNK = re.compile(r'["„“”‘’\'«»()]|\b(ДООЕЛ|ДОО|АД|DOOEL|DOO|LTD|ЈЗУ|ЈУ|ОУ|СОУ|ОС|JZU|PZU|ПЗУ)\b\.?', re.I)
SHOWN = re.compile(r'[A-ZА-ЯЃЌЅЈЉЊЏ0-9 .&+-]{3,44}$')
# Places people drive to, and would look for the name of.
KNOWN = ('shopping_mall', 'supermarket', 'grocery_store', 'department_store', 'hotel', 'furniture_store', 'hardware_store', 'home_improvement_store', 'electronics_store',
         'car_dealer', 'bank', 'casino', 'movie_theater', 'hospital', 'theater', 'museum', 'gym', 'sports_complex', 'college_university', 'gas_station', 'shoe_store', 'toy_store', 'wholesale_store')

def plain(n):
    n = re.sub(r'\s+', ' ', JUNK.sub(' ', n)).strip(' .-').upper()
    while len(n) > 44 and ' ' in n: n = n.rsplit(' ', 1)[0]
    n = re.sub(r'( ЗА| НА| И| ОД| OF| AND| &| -)+$', '', n)
    return n if SHOWN.match(n) else ''

def names(hs):
    """What is written on the larger houses: their own name, or that of the best known place in them."""
    out = {}
    for i, r in enumerate(hs.rows):
        n = (r['names'] or {}).get('primary') or ''
        if n and hs.area[i] > 260 and hs.kind[i] in (OFFICE, PUBLIC, WORKS, SHOP, SCHOOL): n = plain(n); out.update({i: n} if n else {})
    if not os.path.exists(f'{DATA}/place.parquet'): return out
    rows, geo = load('place', ['names', 'basic_category', 'confidence'])
    ok = [k for k, r in enumerate(rows) if r['basic_category'] in KNOWN and (r['confidence'] or 0) > 0.72]
    a, b = STRtree(hs.geo).query(geo[ok], predicate='within'); best = {}
    for k, i in zip(a, b):
        r = rows[ok[k]]; n = plain(r['names']['primary'])
        if n and i not in out and hs.area[i] > 420 and hs.kind[i] in (OFFICE, PUBLIC, WORKS, SHOP): best[i] = max(best.get(i, (0, 9, '')), (r['confidence'], -KNOWN.index(r['basic_category']), n))
    out.update({i: v[2] for i, v in best.items()}); return out
