"""
Fetches what has a name in Skopje from OpenStreetMap (shops, banks, schools, hospitals, petrol stations, offices) and
lists it in `places.json`, for `known.py` to put on the walls. The courts where people play, and the roofs over petrol pumps, come along.
    python tools/skopje/places.py          (with AROUND=1 what is round the first map, from Overture Maps instead)
"""
import json, os, re, sys, time, urllib.parse, urllib.request

from where import KX, KY, LAT0, LON0, PICKED, SKOPJE, box, kept
_w, _e, _s, _n = box('places'); BOX = f'{_s},{_w},{_n},{_e}'
KINDS = ('bank|restaurant|cafe|fast_food|bar|pub|pharmacy|bureau_de_change|post_office|clinic|dentist|doctors|cinema|theatre|library|casino|ice_cream|police|townhall|'
         'community_centre|nightclub|kindergarten|university|college|school|hospital|embassy|car_wash|marketplace')
QUERY = (f'nwr[shop][name]({BOX});nwr[amenity~"^({KINDS})$"][name]({BOX});nwr[office][name]({BOX});nwr[tourism~"^(hotel|museum|gallery|hostel)$"][name]({BOX});'
         f'nwr[craft][name]({BOX});nwr[amenity=fuel]({BOX});way[leisure=pitch]({BOX});way[building=roof]({BOX});way[man_made=canopy]({BOX});')
SHOP, FOOD, BANK, PHARMACY, FUEL, SCHOOL, HOSPITAL, OFFICE, HOTEL, PUBLIC, MARKET, MALL, COURT, ROOF = range(14)
SORTS = {'bank': BANK, 'bureau_de_change': BANK, 'pharmacy': PHARMACY, 'fuel': FUEL, 'school': SCHOOL, 'kindergarten': SCHOOL, 'university': SCHOOL, 'college': SCHOOL,
         'hospital': HOSPITAL, 'clinic': HOSPITAL, 'doctors': HOSPITAL, 'dentist': HOSPITAL, 'post_office': PUBLIC, 'cinema': PUBLIC, 'theatre': PUBLIC, 'library': PUBLIC, 'police': PUBLIC,
         'townhall': PUBLIC, 'community_centre': PUBLIC, 'embassy': PUBLIC, 'marketplace': PUBLIC, 'car_wash': SHOP, 'casino': SHOP}

def sort(t):
    if t.get('leisure') == 'pitch': return COURT
    if 'amenity' not in t and 'shop' not in t and (t.get('building') == 'roof' or t.get('man_made') == 'canopy'): return ROOF
    if t.get('shop') == 'mall': return MALL
    if t.get('shop') in ('supermarket', 'department_store'): return MARKET
    a = t.get('amenity')
    if a: return SORTS.get(a, FOOD)
    if t.get('shop'): return SHOP
    if t.get('tourism'): return HOTEL if t['tourism'] in ('hotel', 'hostel') else PUBLIC
    if t.get('office'): return PUBLIC if t['office'] in ('government', 'diplomatic') else OFFICE
    return SHOP

# Letters that the signs of the game do not have, and those that stand for them.
LIKE = str.maketrans('ŠČŽĆĐËÇÖÜÁÉÍÓÚÀÈÂÊÎÔİŞĞ„“”«»‘’`´"\'', 'SCZCDECOUAEIOUAEAEIOISG' + ' ' * 11)
def said(n):
    """A name as it would be written over a door."""
    if not SKOPJE: n = re.sub(r"[‘’'`´]", '', n)
    n = re.split(r'\s+[-–—|/(]|[,(;]', n.strip())[0].upper().translate(LIKE)
    n = re.sub(r'\b(ДООЕЛ|ДОО|АД|DOOEL|DOO|ПЗУ|ЈЗУ|ЈУ|ПЗО|ООУ|ОУ|СУГС|СОУ|ОДДЕЛЕНИЕ|ЕКСПОЗИТУРА)\b\.?', ' ', n); n = re.sub(r'[^\w&+.\- ]', ' ', n); n = ' '.join(n.split()).strip(' -.' if SKOPJE else ' -.&')
    while len(n) > 26 and ' ' in n: n = n.rsplit(' ', 1)[0]
    return n[:26] if SKOPJE else n[:26].strip(' -.&')

# What Overture Maps calls them, for the land round the first map.
THERE = {FOOD: 'restaurant cafe bar coffee_shop casual_eatery lounge', FUEL: 'gas_station fueling_station', PHARMACY: 'pharmacy', BANK: 'bank bank_or_credit_union atm',
         SCHOOL: 'elementary_school middle_school high_school college_university place_of_learning preschool', HOSPITAL: 'dental_clinic hospital health_care doctors_office', HOTEL: 'hotel lodging',
         MARKET: 'supermarket grocery_store', MALL: 'shopping_mall', PUBLIC: 'government_office museum cultural_center', OFFICE: 'manufacturer professional_service corporate_or_business_office building_or_construction_service',
         SHOP: 'food_and_beverage_store hardware_home_and_garden_store automotive_service electronics_store vehicle_parts_store fashion_and_apparel_store auto_dealer vehicle_dealer casino shopping market '
               'animal_and_pet_store toys_and_games_store arts_crafts_and_hobby_store specialty_store personal_or_beauty_service'}
SURE = 0.7

def around():
    """The same for the villages and towns round the first map, out of the downloads: names that are likely right, courts and roofs."""
    import numpy as np
    from common import X0, X1, Z0, Z1, first, load
    old = []
    # A picked city has all its names from there, so nothing is left as it was.
    if not PICKED:
        with open(kept('places.json'), encoding='utf8') as f: old = json.load(f)
    of = {c: k for k, cs in THERE.items() for c in cs.split()}; out = []; at = lambda o: np.reshape(o[2], (-1, 2))[0]
    def add(k, n, p, g):
        c = g.centroid
        if not (X0 < c.x < X1 and Z0 < c.y < Z1) or first(c.x, c.y) and not PICKED: return
        q = np.round(p, 1).tolist()
        if not any(o[0] == k and o[1] == n and np.hypot(*(at(o) - np.reshape(q, (-1, 2))[0])) < 60 for o in old + out): out.append([k, n, q])
    for r, g in zip(*load('place', ['names', 'basic_category', 'confidence'])):
        k = of.get(r['basic_category'])
        if k is not None and (r['confidence'] or 0) >= SURE and (n := said(r['names']['primary'])): add(k, n, (g.x, g.y), g)
    for r, g in zip(*load('land_use', ['class', 'source_tags', 'surface'])):
        if r['class'] == 'pitch' and g.geom_type == 'Polygon': add(COURT, ' '.join(filter(None, (dict(r['source_tags'] or ()).get('sport', '').replace(';', ','), r['surface']))), np.asarray(g.exterior.coords)[:-1], g)
    for r, g in zip(*load('building', ['class'])):
        if r['class'] == 'roof' and g.geom_type == 'Polygon': add(ROOF, '', np.asarray(g.exterior.coords)[:-1], g)
    write(old + out); print(len(out), 'round it')

def write(out):
    out.sort(key=lambda o: (o[0], o[1], str(o[2])))
    with open(kept('places.json'), 'w', encoding='utf8', newline='\n') as f: f.write('[\n' + ',\n'.join(json.dumps(o, ensure_ascii=False, separators=(',', ':')) for o in out) + '\n]\n')

def main():
    if PICKED or os.environ.get('AROUND'): return around()
    body = urllib.parse.urlencode({'data': f'[out:json][timeout:180];({QUERY});out tags geom;'}).encode()
    for k in range(6):
        try: got = json.loads(urllib.request.urlopen(urllib.request.Request('https://overpass-api.de/api/interpreter', data=body, headers={'User-Agent': 'street-map-tool/1.0'}), timeout=150).read())['elements']; break
        except Exception as e:
            if k == 5: raise
            time.sleep(5 * k + 5)
    out = []
    for e in got:
        t = e['tags']; g = [e] if 'lat' in e else e.get('geometry') or next((m['geometry'] for m in e.get('members', []) if m.get('role') == 'outer' and m.get('geometry')), None)
        if not g: continue
        n = said(t.get('name:mk') or t.get('name') or t.get('brand:mk') or t.get('brand') or t.get('operator') or '')
        k = sort(t)
        if k == COURT: n = ' '.join(filter(None, (t.get('sport', '').replace(';', ','), t.get('surface'))))
        elif k == ROOF: n = ''
        elif not n and k != FUEL: continue
        p = [[round((q['lon'] - LON0) * KX, 1), round(-(q['lat'] - LAT0) * KY, 1)] for q in g]
        out.append([k, n, p[0] if len(p) == 1 else p[:-1] if p[0] == p[-1] else p])
    write(out)
    print(len(out), 'places')

if __name__ == '__main__': main()
