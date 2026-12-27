"""
Takes small sheds off the main roads, which somebody's computer saw there from above, and lets a bridge begin as high as the
street that leads to it, in the finished files in `public/skopje`. Does nothing the second time.
    python tools/skopje/clear.py
"""
import numpy as np, shapely
from shapely import LineString, STRtree
from edges import SHED, read
from sheets import City, NX, NZ, UNIT, X0, Z0, load, save, take_heights

def main():
    city = City(); high = take_heights(load('city.sk'))[0].reshape(NZ, NX) / 32; count = 0
    def ground(x, z): x, z = x / 8, z / 8; i, j = min(max(int(x), 0), NX - 2), min(max(int(z), 0), NZ - 2); u, v = x - i, z - j; return (high[j, i] * (1 - u) + high[j, i + 1] * u) * (1 - v) + (high[j + 1, i] * (1 - u) + high[j + 1, i + 1] * u) * v
    for e in city.edges:
        d = e['deck']
        if not d or e['way'] > 8: continue
        for i, j in [*zip(range(len(d) - 1), range(1, len(d))), *zip(range(1, len(d)), range(len(d) - 1))]:
            # From the ground, at i, up on a bridge, at j.
            if d[i] or not d[j]: continue
            low = round(ground(*(e['line'][j] / UNIT)) * 32) + 1; step = d[j] - low
            if 14 < step < 38: d[j] = low + 2; count += 1
    roads = np.array([LineString(e['line'] / UNIT + (X0, Z0)).buffer(e['width'] / 20 - 0.3) for e in city.edges if e['way'] <= 4 and not e['deck'] and len(e['line']) > 1], object); tree = STRtree(roads)
    sheets, tiles, at, have = read(); gone = []
    for k in np.unique(tree.query(have, predicate='intersects')[0]):
        tx, tz, n = at[k]; h = tiles[tx, tz].houses[n]
        if h[0] == SHED and not h[4] and have[k].area < 40: gone.append(at[k])
    for tx, tz, n in sorted(gone, reverse=True): tiles[tx, tz].houses.pop(n)
    for tx, tz in {a[:2] for a in gone}: s = sheets[tx // 2, tz // 2]; s.put(tx, tz, tiles[tx, tz]); save(s.name, s.bytes())
    if count: save('city.sk', city.bytes())
    print('sheds', len(gone), 'steps at bridges', count)

if __name__ == '__main__': main()
