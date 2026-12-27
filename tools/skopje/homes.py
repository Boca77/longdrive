"""
Family houses that were taken for flats, in the finished files in `public/skopje`. Where nobody has counted the storeys of
a house they were guessed, and south of the railway, from Kisela Voda to the river at Aerodrom, every wide one came out
with five to seven. In photographs those are houses of one to three storeys in their gardens. Flats stay flats where they
stand wall to wall with others, where most round them are high too, or where `looks.ts` knows them. The small ones
beside them came out a storey or two too high as well, and are brought down with them.
    python tools/skopje/homes.py          (after halls.py; does nothing the second time)
"""
import os, re
from collections import Counter
import numpy as np, shapely
from shapely import Polygon, STRtree
from sheets import Sheet, ours, TILE, UNIT, X0, X1, Z0, Z1, save

HOUSE, FLATS, TOWER, SHED, CANOPY = 0, 1, 2, 11, 13
FLAT, HIP, GABLE, SHALLOW = range(4)
NAMED = 32
# West, north, east and south end of where it went wrong.
QUARTER = (250, 1300, 4300, 6600)
# In the villages round the city, for `wide.py`, it is the same all over.
if os.environ.get('AROUND'): QUARTER = (X0, Z0, X1 - 1, Z1 - 1)
# As high as a house of three storeys gets, in metres.
LOW = 10.4

def counted(*lists):
    """The middles of all houses that somebody has seen."""
    s = '\n'.join(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'skopje', f'{name}.ts'), encoding='utf8').read() for name in lists or ('looks',))
    return np.array([(int(a), int(b)) for a, b in re.findall(r'^  \[(-?\d+), (-?\d+), \d', s, flags=re.M)], float)

def main():
    x0, z0, x1, z1 = QUARTER; sheets = {}; tiles = {}; at = []; geo = []; high = []; kind = []
    for tx in range((x0 - X0) // TILE, (x1 - X0) // TILE + 1):
        for tz in range((z0 - Z0) // TILE, (z1 - Z0) // TILE + 1):
            if not ours(tx, tz): continue
            s = sheets.setdefault((tx // 2, tz // 2), Sheet(tx // 2, tz // 2)); t = tiles[tx, tz] = s.tile(tx, tz)
            for i, h in enumerate(t.houses):
                if h[0] in (SHED, CANOPY): continue
                at.append((tx, tz, i)); geo.append(Polygon(np.asarray(h[-1][0], float) / UNIT + (t.x0, t.z0)).buffer(0)); high.append(h[2] / 10); kind.append(h[0] if not h[4] else -1)
    geo = np.array(geo); high = np.array(high); kind = np.array(kind); area = shapely.area(geo); c = shapely.centroid(geo); xy = np.c_[shapely.get_x(c), shapely.get_y(c)]
    seen = counted(); known = np.array([(np.abs(seen - p).max(1) < 4).any() for p in xy]); tree = STRtree(geo)
    # How much stands wall to wall with each.
    row = np.arange(len(geo)); a, b = tree.query(geo, predicate='dwithin', distance=0.4)
    for _ in range(12):
        was = row.copy(); np.minimum.at(row, a, was[b])
        if (row == was).all(): break
    whole = np.bincount(row, area, len(geo))[row]
    maybe = (kind == FLATS) & ~known & (high > LOW) & (area < 620) & (whole < 900) & (xy > (x0, z0)).all(1) & (xy < (x1, z1)).all(1)
    # A block is known, or large and high by itself; whoever has more houses than blocks round him is a house.
    block = (known & (high > LOW)) | ((kind == FLATS) & (high > LOW) & (whole >= 900)) | (kind == TOWER) | ((kind == -1) & (high > LOW))
    small = (area > 45) & (area < 330) & ~block; count = Counter(); rng = np.random.default_rng(11); luck = rng.random((len(geo), 2))
    a, b = tree.query(geo[maybe], predicate='dwithin', distance=45); me = np.flatnonzero(maybe)[a]; other = b != me; me, b = me[other], b[other]
    houses = np.bincount(me[small[b]], minlength=len(geo)); blocks = np.bincount(me[block[b]], area[b[block[b]]], len(geo)) / 400 if len(me) else houses
    for i in np.flatnonzero(maybe & (houses >= 3) & (houses > 2.5 * blocks) & ((area < 480) | (blocks == 0))):
        tx, tz, k = at[i]; t = tiles[tx, tz]; h = t.houses[k]
        box = np.asarray(shapely.oriented_envelope(geo[i]).exterior.coords); sides = sorted(np.hypot(*(box[1:3] - box[:2]).T)); boxy = area[i] / (sides[0] * sides[1] + .01) > 0.8 and sides[0] < 17
        floors = 1 if luck[i, 0] < 0.12 else 2 if luck[i, 0] < 0.72 else 3; roof = (HIP if luck[i, 1] < 0.6 else GABLE) if boxy else SHALLOW if sides[0] < 17 else FLAT
        t.houses[k] = (HOUSE, h[1] & ~(NAMED | 3) | roof, round((floors * 3.05 + 0.5) * 10), h[3], 0, '', h[6]); count[floors] += 1
    if not count: return print('there already')
    inside = (kind == HOUSE) & (xy > (x0, z0)).all(1) & (xy < (x1, z1)).all(1); lower = Counter()
    for i in np.flatnonzero(inside & (high > 9)):
        # Of four storeys, which nearly none has, and of three, which every fourth or so has.
        four = high[i] > 12; l = luck[i, 0]; floors = (1 if l < 0.2 else 2 if l < 0.75 else 3) if four else (1 if l < 0.12 else 2 if l < 0.6 else 3)
        tx, tz, k = at[i]; h = tiles[tx, tz].houses[k]; tiles[tx, tz].houses[k] = (h[0], h[1], round((floors * 3.05 + 0.5) * 10), *h[3:]); lower[floors] += 1
    for (tx, tz), t in tiles.items(): sheets[tx // 2, tz // 2].put(tx, tz, t)
    for s in sheets.values(): save(s.name, s.bytes())
    print('flats that are houses now, by storeys:', dict(sorted(count.items())), 'left as they are:', int(maybe.sum()) - sum(count.values()), 'small houses:', dict(sorted(lower.items())))

if __name__ == '__main__': main()
