"""
Fetches what has a name in Skopje from OpenStreetMap (shops, banks, schools, hospitals, petrol stations, offices) and
lists it in `places.json`, for `known.py` to put on the walls. The courts where people play, and the roofs over petrol pumps, come along.
    python tools/skopje/places.py
"""
import json, os, re, sys, time, urllib.parse, urllib.request

from where import KX, KY, LAT0, LON0, SKOPJE, box, kept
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

def main():
    body = urllib.parse.urlencode({'data': f'[out:json][timeout:120];({QUERY});out tags geom;'}).encode()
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
    out.sort(key=lambda o: (o[0], o[1], str(o[2])))
    with open(kept('places.json'), 'w', encoding='utf8', newline='\n') as f: f.write('[\n' + ',\n'.join(json.dumps(o, ensure_ascii=False, separators=(',', ':')) for o in out) + '\n]\n')
    print(len(out), 'places')

if __name__ == '__main__': main()
