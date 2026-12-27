"""Puts the finished squares into files, and with them one for all that has to be known from the start."""
import json, os
import numpy as np, shapely
from scipy.spatial import cKDTree
from common import *
from pack import Writer
from relief import NX, NZ
from tiles import *

# Buildings that the game puts up by hand, by a place inside each. The numbers are known to it.
BY_HAND = {
    1: (-65, 291), 2: (-412, -253), 3: (102, 30), 4: (-71, -168), 5: (-278, -142), 6: (312, -53), 7: (95, 276), 8: (-345, 684),
    9: (-563, -162), 10: (181, -551), 11: (709, -685), 12: (670, -551), 13: (207, -184), 14: (296, -338), 15: (375, -511), 16: (316, -672),
    17: (-63, 484), 18: (-387, -394), 19: (2611, 1896), 20: (2685, 1879), 21: (2772, 1887), 22: (2736, 1833), 23: (-2943, 3506),
    24: (1048, 679), 25: (507, -101), 26: (240, -604), 27: (-31, -768), 28: (691, 84), 29: (14, -155), 30: (-7, -102), 31: (-31, 123),
    32: (348, -412), 33: (679, -497), 34: (741, -1163), 35: (543, -842), 36: (309, -543), 37: (-1385, -239), 38: (-2416, -1407), 39: (207, -417),
    40: (511, 105), 41: (154, -125), 42: (251, 89), 43: (305, 120), 44: (439, 87),
    45: (79, 4), 46: (129, 51), 47: (164, 69), 48: (-227, 107), 49: (-76, 153), 50: (220, -54), 51: (-195, 360), 52: (-184, 164), 53: (-150, 183), 54: (-202, 410),
    55: (94, -156), 56: (114, -34), 57: (674, -56), 58: (-151, -110), 59: (102, 123), 60: (290, 200), 61: (337, -454), 62: (316, -489),
    63: (1585, -68), 64: (-3421, -836), 65: (-490, 597), 66: (690, 453), 67: (-334, 737), 68: (2712, 1932), 69: (3241, 2492), 70: (2761, 1237), 71: (2688, 1340),
    72: (513, -262), 73: (-1055, -196), 74: (-1131, 471), 75: (18, 663), 76: (2637, 408), 77: (998, -19), 78: (-4307, -973), 79: (-4258, -956), 80: (-4291, -1023),
    81: (787, 342), 82: (-2086, -574), 83: (1440, 883), 84: (193, -2103), 85: (-2346, 7), 86: (-1398, 376), 87: (-2292, -1542), 88: (-546, -1058),
}
TALL = {1: 21, 3: 17, 4: 17, 5: 17, 6: 17, 7: 13, 8: 11, 9: 19, 10: 13, 11: 12, 12: 37, 17: 15, 18: 17, 19: 128, 20: 128, 21: 128, 22: 128, 23: 155,
        25: 16, 26: 13, 27: 9, 28: 11, 29: 15, 30: 18, 37: 15, 38: 19, 41: 17, 42: 24, 43: 22, 44: 19, 45: 17, 46: 18, 47: 18, 48: 30, 49: 21, 50: 14, 51: 11, 52: 20, 53: 17, 54: 14, 55: 9, 56: 20, 57: 62,
        63: 17, 64: 20, 65: 14, 66: 17, 67: 21, 68: 13, 69: 8, 70: 29, 71: 9, 72: 11, 73: 12, 74: 14, 75: 7, 76: 14, 77: 16, 78: 63, 79: 63, 80: 63,
        81: 27, 82: 13, 83: 12, 84: 11, 85: 7, 86: 11, 87: 17, 88: 14}

# These places are in Skopje. Another city has landmarks once somebody has built them.
if not SKOPJE: BY_HAND, TALL = {}, {}

def name(hs):
    hs.mark = {}; tree = cKDTree(hs.xy)
    for n, at in BY_HAND.items():
        d, i = tree.query(at, k=6); i = [int(k) for k, q in zip(i, d) if q < 40]
        if not i: print('nobody at', n, at); continue
        k = max(i, key=lambda k: hs.area[k] - 25 * np.hypot(*(hs.xy[k] - at)))
        hs.mark[k] = n
        if n in TALL: hs.top[k] = TALL[n]
        if n in (77, 81, 87, 88): hs.kind[k] = 3
    for i, r in enumerate(hs.rows):
        n = (r['names'] or {}).get('primary') or ''
        if 'џамија' in n.lower() and hs.area[i] > 60: hs.kind[i], hs.top[i] = 8, 8
        elif n.startswith(('Св', 'Црква', 'Манастир')) and hs.kind[i] == 0: hs.kind[i], hs.top[i] = 9, 7


def save(city, made, say):
    for (x, z) in {(tx // 2, tz // 2) for tx, tz in made}:
        w = Writer()
        for dz in (0, 1):
            for dx in (0, 1):
                b = made.get((x * 2 + dx, z * 2 + dz), (b'',))[0]; w.vu(len(b)); w.b += b
        w.save(os.path.join(OUT, f'{x}-{z}.sk'))
    say('sheets')
    w = Writer(); grid = city.grid
    v = np.round((grid - FLOOR) * 32).astype(np.int64)
    r = v.copy(); r[1:, 1:] = v[1:, 1:] - v[:-1, 1:] - v[1:, :-1] + v[:-1, :-1]; r[0, 1:] = v[0, 1:] - v[0, :-1]; r[1:, 0] = v[1:, 0] - v[:-1, 0]
    z = np.where(r >= 0, r * 2, -r * 2 - 1).ravel()
    # One byte for nearly all of them; what does not fit follows an escape.
    for q in (np.where(z < 255, z, 255).astype(np.uint8),): w.raw(q)
    big = z[z >= 255]; w.vu(len(big)); [w.vu(q) for q in big]
    # How high water stands, every 64 metres.
    gx, gz = np.arange(X0, X1 + 1, 64), np.arange(Z0, Z1 + 1, 64); p = np.stack(np.meshgrid(gx, gz), -1).reshape(-1, 2).astype(float)
    river = city.water.big; lv = city.water.level(p)
    far = shapely.distance(city.water.river, shapely.points(p))
    low = np.minimum.reduceat(np.minimum.reduceat(grid, np.arange(0, NZ, 8), 0), np.arange(0, NX, 8), 1).ravel()[: len(p)]
    lv = np.where(far < 200, lv, low + 1.5)
    for k, g, at in city.water.still:
        if k != 'pool': lv = np.where(shapely.distance(g, shapely.points(p)) < 95, at, lv)
    q = np.round((lv - FLOOR) * 32).astype(int); last = 0
    for a in q: w.vs(a - last); last = a
    # --- Streets ---
    # The ways through houses, and the car parks under them, are left out, as nobody can get in there.
    walls = np.array([g.buffer(-0.4) for g in city.houses.geo], dtype=object); near = STRtree(walls)
    shut = lambda e: e.number == 8 and shapely.length(shapely.intersection(e.line, walls[near.query(e.line, predicate='intersects')])).sum() > 1
    box = shapely.box(X0, Z0, X1, Z1); es = [e for e in city.edges if e.line.intersects(box) and not shut(e)]
    names = sorted({e.name for e in es if e.name}); num = {n: i + 1 for i, n in enumerate(names)}
    w.vu(len(names)); [w.text(n) for n in names]
    used = sorted({n for e in es for n in (e.a, e.b)}, key=lambda n: (int((city.at[n][0] - X0) // 256), city.at[n][1])); new = {n: i for i, n in enumerate(used)}
    lights = np.array([[g.centroid.x, g.centroid.y] for c, _, g in city.things if c == 'traffic_signals']); tree = cKDTree(lights)
    w.vu(len(used)); at = (0, 0)
    for n in used:
        c = np.round((city.at[n] - (X0, Z0)) * 16).astype(int); w.vs(c[0] - at[0]); w.vs(c[1] - at[1]); at = c
        lit = n in city.join and any(city.edges[i].number < 5 for i in city.arms[n]) and tree.query(city.at[n])[0] < 19
        w.u8(int(lit))
    es.sort(key=lambda e: new[e.a]); w.vu(len(es)); was = 0; decks = 0
    for e in es:
        w.u8(e.number); deck = e.deck.any(); decks += deck
        w.u8(e.oneway | e.link << 1 | deck << 2 | ('unpaved' in e.surface or e.surface in ('gravel', 'dirt')) << 3 | bool(e.bridge.any()) << 4)
        w.vu(round(e.width * 10)); w.u8(e.lanes[0] << 4 | e.lanes[1]); w.vu(num.get(e.name, 0))
        w.vs(new[e.a] - was); was = new[e.a]; w.vs(new[e.b] - was)
        keep = np.zeros(len(e.pts), bool); keep[[0, -1]] = True
        near = e.deck | (np.r_[e.deck[1:], False] | np.r_[False, e.deck[:-1]]) & ~e.barred; keep |= near
        i = 0
        while i < len(keep) - 1:
            j = i + 1
            while not keep[j]: j += 1
            if j > i + 1:
                s = shapely.get_coordinates(shapely.simplify(shapely.LineString(e.pts[i:j + 1]), 0.12)); m = {tuple(q) for q in s}
                for k in range(i + 1, j): keep[k] = keep[k] or tuple(e.pts[k]) in m
                i = j
            else: i = j
        pts = np.round((e.pts[keep] - (X0, Z0)) * 16).astype(int); w.line(pts, tuple(np.round((city.at[e.a] - (X0, Z0)) * 16).astype(int)))
        if deck:
            for y, d in zip(e.y[keep], near[keep]): w.vu(round((y - FLOOR) * 32) + 1 if d else 0)
    say('streets', len(es), 'decks', decks, 'names', len(names), 'bytes', w.save(os.path.join(OUT, 'city.sk')))
