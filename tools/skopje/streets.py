"""The street network: edges between junctions, how wide they are, and how high they run."""
from collections import defaultdict
from dataclasses import dataclass, field
from scipy.spatial import cKDTree
import numpy as np, shapely
from scipy import sparse
from scipy.sparse.linalg import spsolve
from shapely.strtree import STRtree
from common import *

# Class: (number, metres across if two-way, if one-way, lanes each way, one-way lanes, pavement)
KINDS = {
    'motorway': (0, 11, 10.4, 2, 2, 0), 'trunk': (1, 11, 9.4, 1, 2, 0), 'primary': (2, 13, 9.8, 2, 3, 3.2),
    'secondary': (3, 12.6, 9.8, 2, 3, 3.2), 'tertiary': (4, 8.2, 6.8, 1, 2, 2.4),
    'residential': (5, 6, 4.6, 1, 1, 1.5), 'unclassified': (6, 6.4, 5, 1, 1, 0.9),
    'living_street': (7, 5, 4.4, 1, 1, 0), 'service': (8, 4.2, 3.8, 1, 1, 0), 'track': (9, 3, 3, 1, 1, 0),
    'pedestrian': (10, 5.5, 5.5, 0, 0, 0), 'footway': (11, 2.2, 2.2, 0, 0, 0), 'path': (12, 1.5, 1.5, 0, 0, 0),
    'cycleway': (13, 2.2, 2.2, 0, 0, 0), 'steps': (14, 2.4, 2.4, 0, 0, 0), 'rail': (15, 3.4, 3.4, 0, 0, 0),
}
# How many lanes the great boulevards have on each side, which the map data does not tell.
WIDE = {
    'Партизански одреди': 3, 'Илинден': 3, '8-ми Септември': 3, 'Србија': 3, 'Јане Сандански': 3, 'Гоце Делчев': 3,
    'Крсте Мисирков': 3, 'Кочо Рацин': 3, 'АСНОМ': 3, 'Александар Македонски': 3, 'Кузман Јосифовски Питу': 3,
    'Свети Климент Охридски': 3, 'Киро Глигоров': 3, 'Никола Карев': 3,
}
# How steep streets are before they are cut into the hill, over how many metres they bend, and whether there are tunnels.
STEEPEST, STIFF, TUNNELS = (CITY['streets'][k] for k in ('steepest', 'stiff', 'tunnels'))
# Streets whose tunnels stay open even where others end at the portals.
THROUGH = set(CITY['streets'].get('through', ()))
# Streets that the map puts under ground, although they only pass below a house.
LEVEL = set(CITY['streets'].get('level', ()))
# Where a ramp crosses a street on the map only because it has already joined it.
JOINS = CITY['streets'].get('joins', ())
# How much higher than usual bridges pass, for wide streets that slope under a stiff deck.
OVER = CITY['streets'].get('over', 0)
# How little the land pulls at what is on a bridge: where ramps are long they would sag.
LOOSE = 1e-7 if 'spans' in CITY else 1e-5
DRIVEN = set(range(10))
UNKNOWN = {'unknown': 'service', 'bridleway': 'path'}

@dataclass
class Edge:
    kind: str; a: int; b: int; pts: np.ndarray
    oneway: bool = False; link: bool = False; name: str = ''; level: np.ndarray = None
    bridge: np.ndarray = None; surface: str = ''; speed: int = 0; width: float = 0
    y: np.ndarray = None; deck: np.ndarray = None; lanes: tuple = (1, 1)
    @property
    def number(self): return KINDS[self.kind][0]
    @property
    def half(self): return self.width / 2

def spans(rules, key='value'):
    for r in rules or []:
        lo, hi = r.get('between') or (0, 1)
        yield (0 if lo is None else lo), (1 if hi is None else hi), r[key]

def read():
    rows, geo = load('segment', ['id', 'subtype', 'class', 'names', 'connectors', 'access_restrictions', 'level_rules',
                                 'road_flags', 'width_rules', 'speed_limits', 'road_surface'])
    pieces, nodes, use = [], {}, defaultdict(int)
    box = shapely.box(X0 - PAD, Z0 - PAD, X1 + PAD, Z1 + PAD)
    keep = []
    for r, g in zip(rows, geo):
        kind = r['class']
        if r['subtype'] == 'rail':
            if kind not in ('standard_gauge', 'narrow_gauge'): continue
            kind = 'rail'
        kind = UNKNOWN.get(kind, kind)
        if kind not in KINDS or g.geom_type != 'LineString' or not g.intersects(box): continue
        flags = [v for f in r['road_flags'] or [] for v in f['values']]
        if {'is_under_construction', 'is_abandoned', 'is_indoor'} & set(flags): continue
        keep.append((r, g, kind))
        for c in r['connectors'] or []: use[c['connector_id']] += 1
    for r, g, kind in keep:
        cs = sorted({(c['at'], c['connector_id']) for c in r['connectors'] or []})
        cuts = [c for i, c in enumerate(cs) if i in (0, len(cs) - 1) or use[c[1]] > 1]
        p = shapely.get_coordinates(g); at = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        long = at[-1]
        if long < 0.5: continue
        if len(cuts) < 2: cuts = [(0, r['id'] + 'a'), (1, r['id'] + 'b')]
        oneway = any(a['access_type'] == 'denied' and (a['when'] or {}).get('heading') == 'backward'
                     and not (a['when'] or {}).get('mode') for a in r['access_restrictions'] or [])
        flags = [(lo, hi, v) for f in r['road_flags'] or [] for lo, hi, v in
                 [((f.get('between') or (0, 1))[0] or 0, (f.get('between') or (0, 1))[1] or 1, x) for x in f['values']]]
        levels = list(spans(r['level_rules']))
        width = next((w for *_, w in spans(r['width_rules'])), 0) or 0
        limits = [s['max_speed']['value'] for s in r['speed_limits'] or [] if s.get('max_speed')]
        n = KINDS[kind]
        link = any(v == 'is_link' for *_, v in flags)
        surf = next((w for *_, w in spans(r['road_surface'])), '') or ''
        name = ((r['names'] or {}).get('primary') or '').strip()
        for (s0, c0), (s1, c1) in zip(cuts, cuts[1:]):
            if (s1 - s0) * long < 0.4: continue
            inner = (at > s0 * long + 0.05) & (at < s1 * long - 0.05)
            s = np.r_[s0 * long, at[inner], s1 * long]
            # Level and bridges change along the way, so there have to be points where they do.
            for lo, hi, _ in levels + [f for f in flags if f[2] == 'is_bridge']:
                for q in (lo * long, hi * long):
                    if s[0] < q < s[-1]: s = np.sort(np.append(s, q))
            s = s[np.r_[True, np.diff(s) > 0.05]]
            q = np.c_[np.interp(s, at, p[:, 0]), np.interp(s, at, p[:, 1])]
            f = s / long; e = 1e-4
            br = np.zeros(len(s), bool); lv = np.zeros(len(s), int)
            for lo, hi, v in flags:
                if v == 'is_bridge': br |= (f >= lo - e) & (f <= hi + e)
                if v == 'is_tunnel': lv = np.where((f > lo + e) & (f < hi - e) | (hi - lo > .999), np.minimum(lv, -1), lv)
            lv = np.where(br & (lv == 0), 1, lv)
            for lo, hi, v in levels: lv = np.where((f >= lo - e) & (f <= hi + e), v, lv)
            if name in LEVEL: lv = np.maximum(lv, 0)
            ids = [nodes.setdefault(c, len(nodes)) for c in (c0, c1)]
            w = (n[2] if oneway else n[1]) if not link else (5.4 if n[0] < 3 else 4.8)
            # In the country round the city a main road has one lane each way.
            out = 1 < n[0] < 5 and not link and not (FIRST[0] <= q[:, 0].mean() < FIRST[1] and FIRST[2] <= q[:, 1].mean() < FIRST[3])
            if out: w = 7 if oneway else 6.6 if n[0] == 4 else 7.4
            if width and 2 < width < 30: w = width
            lanes = (n[4], 0) if oneway else (n[3], n[3])
            if out: lanes = (2, 0) if oneway else (1, 1)
            if link: lanes = (1, 0 if oneway else 1)
            elif oneway and 1 < n[0] < 5 and not out and WIDE.get(name.removeprefix('Булевар ')): lanes, w = (3, 0), 9.8
            elif name == 'Митрополит Теодосиј Гологанов' and not oneway: lanes, w = (2, 2), 12.6
            pieces.append(Edge(kind, *ids, q, oneway, link, name, lv, br, surf, limits[0] if limits else 0, w, lanes=lanes))
    return (pieces, len(nodes)) if TUNNELS else portals(pieces, len(nodes))

def portals(edges, count, most=150):
    """Without long tunnels, which would come out on top of the hill they go through: streets and rails end at their portals."""
    at = lambda e: np.r_[0, np.cumsum(np.hypot(*np.diff(e.pts, axis=0).T))]
    under = {i: (at(e), e.level[:-1] < 0) for i, e in enumerate(edges) if (e.number < 10 or e.number == 15) and (e.level < 0).any()}
    # What is under ground, piece by piece: only between two places that both are.
    for i, (s, _) in list(under.items()): under[i] = s, (edges[i].level[:-1] < 0) & (edges[i].level[1:] < 0)
    # A tunnel is often drawn in several parts, so its length is that of all of them that hang together.
    group = {}; find = lambda n: n if group.setdefault(n, n) == n else find(group[n])
    for i, (s, low) in under.items():
        if low.any(): group[find(edges[i].a)] = find(edges[i].b)
    long = defaultdict(float)
    for i, (s, low) in under.items():
        if low.any(): long[find(edges[i].a)] = max(long[find(edges[i].a)], 0) + np.diff(s)[low].sum()
    # Some lie so shallow, or lead to so much, that they are kept: they run over the land, and what crosses passes above.
    open_ = {find(edges[i].a) for i, (s, low) in under.items() if low.any() and edges[i].name in THROUGH}
    out = []
    for i, e in enumerate(edges):
        if i not in under or not under[i][1].any() or long[find(e.a)] < most or find(e.a) in open_: out.append(e); continue
        up = np.flatnonzero(np.diff(np.r_[0, (~under[i][1]).astype(int), 0]))
        for j, k in zip(up[::2], up[1::2]):
            if np.hypot(*np.diff(e.pts[j:k + 1], axis=0).T).sum() < 3: continue
            a, b = e.a, e.b
            if j: a = count; count += 1
            if k < len(e.pts) - 1: b = count; count += 1
            out.append(Edge(e.kind, a, b, e.pts[j:k + 1], e.oneway, e.link, e.name, np.maximum(e.level[j:k + 1], 0), e.bridge[j:k + 1], e.surface, e.speed, e.width, lanes=e.lanes))
    return out, count

def merge(edges, count):
    """Joins what runs on unchanged where nothing else meets it."""
    at = defaultdict(list)
    for i, e in enumerate(edges):
        at[e.a].append(i); at[e.b].append(i)
    like = lambda e, f: (e.kind, e.oneway, e.link, e.name, e.width) == (f.kind, f.oneway, f.link, f.name, f.width)
    alive = dict(enumerate(edges))
    def flip(e):
        e.a, e.b = e.b, e.a; e.pts = e.pts[::-1]; e.level = e.level[::-1]; e.bridge = e.bridge[::-1]
    for n, ids in at.items():
        ids = [i for i in ids if i in alive]
        if len(ids) != 2 or ids[0] == ids[1]: continue
        i, j = ids; e, f = alive[i], alive[j]
        if not like(e, f) or e.a == e.b or f.a == f.b: continue
        if e.b != n:
            if e.oneway:
                (i, e), (j, f) = (j, f), (i, e)
                if e.b != n or f.a != n: continue
            else: flip(e)
        if f.a != n:
            if f.oneway: continue
            flip(f)
        if e.a == f.b: continue
        e.pts = np.vstack([e.pts, f.pts[1:]]); e.bridge = np.r_[e.bridge[:-1], e.bridge[-1] | f.bridge[0], f.bridge[1:]]
        e.level = np.r_[e.level[:-1], max(e.level[-1], f.level[0], key=abs), f.level[1:]]
        e.b = f.b; del alive[j]
        at[f.b] = [i if k == j else k for k in at[f.b]]
    return list(alive.values())

def tidy(edges):
    """Without what lies underground, or leads from one bit of nothing to another."""
    out = []
    for e in edges:
        if (e.level < 0).mean() > 0.6 and e.number not in (0, 1, 2, 3, 4, 5, 6): continue
        if e.number in (11, 12, 13, 14) and (e.level < 0).any(): continue
        out.append(e)
    return out

def detach(edges, count):
    """Where a street passes under or over the rails, the two share a point on paper only. Gives the rails one of their own."""
    at = defaultdict(list)
    for e in edges: at[e.a].append((e, 0)); at[e.b].append((e, -1))
    for arms in at.values():
        rails, rest = ([q for q in arms if (q[0].number == 15) == on] for on in (True, False))
        if not rails or not rest or {e.level[k] for e, k in rails} == {e.level[k] for e, k in rest}: continue
        for e, k in rails:
            if k: e.b = count
            else: e.a = count
        count += 1
    return count

def resample(e, step=8.0):
    p = e.pts; s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    n = max(1, int(np.ceil(s[-1] / step))); t = np.unique(np.r_[s, np.linspace(0, s[-1], n + 1)])
    t = t[np.r_[True, np.diff(t) > 0.4]]; t[-1] = s[-1]
    if len(t) < 2: t = np.array([0, s[-1]])
    seg = np.clip(np.searchsorted(s, t, 'right') - 1, 0, len(s) - 2)
    e.bridge = np.array([(e.bridge[i] and e.bridge[i + 1]) or (abs(s[i] - q) < 1e-6 and e.bridge[i]) for i, q in zip(seg, t)])
    e.level = np.array([e.level[i] if q - s[i] < s[i + 1] - q else e.level[i + 1] for i, q in zip(seg, t)])
    e.pts = np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]
    e.s = t

# Over a quay with nobody but people on foot a bridge passes low, as all of them over the Vardar do.
CLEAR = lambda up, low: OVER + (7.0 if low == 15 else 3.3 if 10 <= low < 15 and up != 15 else 5.9 if up == 15 else 5.7 if up < 10 else 5.2)

def crossings(edges):
    lines = [shapely.LineString(e.pts) for e in edges]; tree = STRtree(lines)
    a, b = tree.query(lines, predicate='intersects'); out = []
    for i, j in zip(a, b):
        if i >= j: continue
        e, f = edges[i], edges[j]
        both = {e.a, e.b} & {f.a, f.b}
        if both and not (SPANS and max(e.number, f.number) > 7): continue
        x = shapely.get_coordinates(shapely.intersection(lines[i], lines[j]))
        # A path that meets a street somewhere may still pass over it elsewhere.
        for n in both: x = x[np.hypot(*(x - e.pts[0 if e.a == n else -1]).T) > 22]
        for q in x[:4]:
            k = int(np.argmin(np.hypot(*(e.pts - q).T))); m = int(np.argmin(np.hypot(*(f.pts - q).T)))
            u, v = e.level[k], f.level[m]
            # Rails that run along a street lie in its asphalt, and neither passes over the other.
            if SPANS and (e.number == 15) != (f.number == 15) and u >= 0 and v >= 0:
                p, r = (w.pts[min(n + 1, len(w.pts) - 1)] - w.pts[max(n - 1, 0)] for w, n in ((e, k), (f, m)))
                if abs(p @ r) > .9 * np.hypot(*p) * np.hypot(*r): continue
            if u == v:
                if e.bridge[k] == f.bridge[m]: continue
                u, v = int(e.bridge[k]), int(f.bridge[m])
            out.append((i, k, j, m) if u > v else (j, m, i, k))
    return out

def flush(edges, index):
    """Each point of a street that lies on the asphalt of another one, and between which two points of that."""
    cars = [m for m, e in enumerate(edges) if e.number <= 8]; lines = [shapely.LineString(edges[m].pts) for m in cars]
    half = np.array([edges[m].width / 2 for m in cars]); tree = STRtree(lines); out = []
    P = np.vstack([edges[m].pts for m in cars]); own = np.concatenate([np.full(len(edges[m].pts), c) for c, m in enumerate(cars)])
    ids = np.concatenate([index[m] for m in cars]); pts = shapely.points(P)
    high = np.concatenate([edges[m].level for m in cars])
    a, b = tree.query(pts, predicate='dwithin', distance=half[own] + half.max() + 0.6)
    ok = own[a] != b; a, b = a[ok], b[ok]; L = np.array(lines, dtype=object)[b]
    ok = shapely.distance(pts[a], L) < half[own[a]] + half[b] + 0.6; a, b, L = a[ok], b[ok], L[ok]
    for p, c, s in zip(a, b, shapely.line_locate_point(L, pts[a])):
        e, ix = edges[cars[c]], index[cars[c]]; k = min(max(np.searchsorted(e.s, s, 'right') - 1, 0), len(e.s) - 2)
        if ids[p] in (ix[k], ix[k + 1]): continue
        # A street in an underpass shares no asphalt with the one above it, however close they still are on paper.
        if SPANS and min(high[p], e.level[k], e.level[k + 1]) < 0 and high[p] not in (e.level[k], e.level[k + 1]): continue
        out.append((ids[p], ix[k], ix[k + 1], np.clip((s - e.s[k]) / (e.s[k + 1] - e.s[k]), 0, 1), cars[own[p]], cars[c]))
    i, j, k, t, e, f = (np.array(v) for v in zip(*out))
    return i, j, k, t, e, f

def stacked(edges, count, beside, levels, pos, met, reach=130):
    """Which points of ramps lie above those of others, rather than beside them: where one of the two strands crosses the other nearby."""
    i, a, b, t, e, f = beside; out = np.zeros(len(i), bool); by = out.copy(); merged = set(); at = defaultdict(set)
    for n, q in enumerate(edges):
        if q.number < 5: at[q.a].add(n); at[q.b].add(n)
    kin = lambda n: at[edges[n].a] | at[edges[n].b] | {n}
    where = defaultdict(list)
    for m, k, n, _ in met:
        if edges[m].level[k] > 0 and min(edges[m].number, edges[n].number) < 4: where[m, n].append(edges[m].pts[k])
    found = defaultdict(list)
    for q in np.flatnonzero((levels[i] != levels[a]) & (levels[i] > 0) & (levels[a] > 0)):
        m, n = (edges[e[q]], edges[f[q]])
        if m.number > 3 or n.number > 3: continue
        # Side by side, or just before they join, they may well be on their way to each other.
        # A junction belongs to streets of several levels.
        over = min(i[q], a[q], b[q]) >= count and not {m.a, m.b} & {n.a, n.b} and np.hypot(*(pos[i[q]] - pos[a[q]] * (1 - t[q]) - pos[b[q]] * t[q])) < .75 * (m.half + n.half)
        up, low = (e[q], f[q]) if levels[i[q]] > levels[a[q]] else (f[q], e[q])
        for u in kin(up):
            for v in kin(low):
                for n, p in enumerate(where.get((u, v), ())): found[u, v, n].append((np.hypot(*(p - pos[i[q]])), q, over))
    joined = {pair for pair, ps in where.items() for p in ps for q in JOINS if np.hypot(*(p - q)) < 15}; merged |= joined
    least = defaultdict(lambda: np.inf)
    for near in found.values():
        for d, q, _ in near: least[q] = min(least[q], d)
    for (u, v, _), near in found.items():
        # Where they go on together further than that they are one street in two parts, whatever is said about their levels.
        if (u, v) in joined or any(over and d < reach * 2 and least[q] >= reach for d, q, over in near): merged.add((u, v)); continue
        for d, q, over in near:
            if d < reach: out[q] |= over; by[q] = True
    # Near there neither they nor what goes on from them is tied, or they lift each other without end.
    # The two themselves are not for a while longer.
    pairs = {(e[q], f[q]) for q in np.flatnonzero(out)}
    for q, d in least.items():
        if d < reach * 2 and ((e[q], f[q]) in pairs or (f[q], e[q]) in pairs): by[q] = True
    return out | by, out, merged

# The great bridges, whose roads run as high as is published: `src/skopje/spans.ts` hangs them up.
SPANS = CITY.get('spans', {})
# How far the lower deck of the Bay Bridge is below the upper one, on which one comes into the city.
APART = 6.0

def on_span(name, pts, way):
    """How far along a great bridge points are that lie on it and run the same way; elsewhere it is not a number."""
    q = SPANS[name]; a, b = np.array(q['a']), np.array(q['b']); u = (b - a) / np.hypot(*(b - a)); d = pts - a; s = d @ u
    ok = (abs(d[:, 1] * u[0] - d[:, 0] * u[1]) < q.get('wide', 16)) & (s >= q['road'][0][0]) & (s <= q['road'][-1][0]) & (abs(way @ u) > .9)
    return np.where(ok, s, np.nan), way @ u

def split(e):
    """Where a street runs through a hill in a cut on the way to a great bridge, and whether it is the upper of two decks there."""
    out = np.zeros(len(e.pts), bool); upper = False
    for name, q in SPANS.items():
        if 'cut' not in q or e.number: continue
        way = np.gradient(e.pts, axis=0); way /= np.hypot(*way.T)[:, None] + 1e-9; s, along = on_span(name, e.pts, way)
        with np.errstate(invalid='ignore'): m = (s > q['cut'][0]) & (s < q['cut'][1])
        if m.any(): out |= m; upper = along[m].mean() < 0
    return out, upper

def hung(edges, index, g, hold):
    for name, q in SPANS.items():
        for e, ix in zip(edges, index):
            if name != 'golden' and (e.number not in (0, 13) or e.link) or not (e.bridge | (e.level > 0)).any(): continue
            way = np.gradient(e.pts, axis=0); way /= np.hypot(*way.T)[:, None] + 1e-9
            s, along = on_span(name, e.pts, way); k = np.flatnonzero(~np.isnan(s) & (e.bridge | (name != 'golden')))
            if not len(k): continue
            g[ix[k]] = np.interp(s[k], *zip(*q['road'])) - (APART if name == 'bay' and along[k].mean() > 0 else 0); hold[ix[k]] = 5000
            # The upper deck comes down beside the lower one only where there is room for both.
            if 'upper' in q and along[k].mean() < 0: g[ix[k]] += np.interp(s[k], *zip(*q['upper']))

def taut(edges, index, g, hold):
    """Pulls what stands free straight from where it leaves the land to where it comes down again, so that it neither sags nor swings."""
    free = hold <= LOOSE * 1.01; R, C, V = [], [], []
    for e, ix in zip(edges, index):
        k = 1 / np.maximum(np.diff(e.s), .5); a, b = ix[:-1], ix[1:]
        for i, j, v in ((a, a, k), (b, b, k), (a, b, -k), (b, a, -k)): R.append(i); C.append(j); V.append(v)
    A = sparse.csr_matrix((np.concatenate(V), (np.concatenate(R), np.concatenate(C))), (len(g), len(g))); f, h = np.flatnonzero(free), np.flatnonzero(~free)
    g[f] = spsolve((A[f][:, f] + 1e-9 * sparse.eye(len(f))).tocsc(), -A[f][:, h] @ g[h] + 1e-9 * g[f]); hold[f] = 3e-2

def lid(e, g, reach=180, over=1.5, sheer=.25):
    """Where the land over an underpass is what lies on top of it: a hump with sheer sides between two places where the street is seen from above."""
    out = np.zeros(len(g), bool); d = e.s[None] - e.s[:, None]; steep = np.abs(np.diff(g)) / np.maximum(np.diff(e.s), 1) > sheer
    left, right = (np.where((d * way >= 0) & (d * way <= reach), g, np.inf).min(1) for way in (1, -1))
    for a, b in runs((e.level < 0) & (g > np.maximum(left, right) + over)):
        # A hill rises little by little, and a street that goes through one stays on top of it.
        out[a:b] = steep[max(0, a - 3):a + 3].any() and steep[max(0, b - 4):b + 3].any()
    return out

def runs(on):
    """Where stretches begin, and where they are over."""
    c = np.flatnonzero(np.diff(np.r_[0, np.asarray(on).astype(int), 0])); return list(zip(c[::2], c[1::2]))

def heights(edges, count, ground, wet):
    """
    How high everything runs: as the land lies, but evenly, straight across water, and well over
    whatever it crosses. A beam on springs, more or less.
    """
    index, total = [], count
    for e in edges:
        n = len(e.pts); index.append(np.r_[e.a, np.arange(total, total + n - 2), e.b]); total += n - 2
    pos = np.zeros((total, 2)); hold = np.zeros(total)
    for e, ix in zip(edges, index):
        pos[ix] = e.pts
        free = e.bridge | wet(e.pts)
        # Ramps are often only said to be on another level, and not that they are bridges.
        if SPANS: free |= e.level > 0
        d = np.gradient(e.s) if len(e.s) > 1 else np.ones(1)
        hold[ix] = np.maximum(hold[ix], np.where(free, LOOSE, np.minimum(d, 8)) * (3 if e.number == 15 else 1))
    g = ground(pos); hung(edges, index, g, hold)
    for e, ix in zip(edges, index) if SPANS else ():
        if e.number < 9 and (e.level < 0).any() and not split(e)[0].any(): hold[ix[lid(e, g[ix])]] = LOOSE
    if SPANS: taut(edges, index, g, hold)
    R, C, V, B = [], [], [], []; row = 0
    def term(cols, vals, rhs, w):
        nonlocal row
        R.extend([row] * len(cols)); C.extend(cols); V.extend(np.asarray(vals) * w); B.append(rhs * w); row += 1
    for i in range(total):
        term([i], [1], g[i], np.sqrt(max(hold[i], LOOSE)))
    stiff = {15: 95, 0: 62, 1: 55}
    def bend(i, j, k, h1, h2, L):
        h1, h2 = max(h1, 2), max(h2, 2); w = L ** 2 * np.sqrt(2 / (h1 + h2))
        term([i, j, k], [1 / h1 * 2 / (h1 + h2), -(1 / h1 + 1 / h2) * 2 / (h1 + h2), 1 / h2 * 2 / (h1 + h2)], 0, w * (h1 + h2) / 2)
    at = defaultdict(list)
    for m, (e, ix) in enumerate(zip(edges, index)):
        L = stiff.get(e.number, STIFF if e.number < 10 else min(STIFF, 16)); h = np.diff(e.s)
        # Where a street bends as little as the hills want it to, a bridge would only be a bump.
        if SPANS and e.number < 9 and (e.bridge | (e.level > 0)).any(): L = max(L, 30)
        for k in range(1, len(ix) - 1): bend(ix[k - 1], ix[k], ix[k + 1], h[k - 1], h[k], L)
        d0 = e.pts[1] - e.pts[0]; d1 = e.pts[-2] - e.pts[-1]
        at[e.a].append((ix[1], h[0], d0 / (np.hypot(*d0) + 1e-9), L)); at[e.b].append((ix[-2], h[-1], d1 / (np.hypot(*d1) + 1e-9), L))
    for n, arms in at.items():
        for x in range(len(arms)):
            for y in range(x + 1, len(arms)):
                (i, h1, u, L1), (j, h2, v, L2) = arms[x], arms[y]
                if i != j and u @ v < -0.8: bend(i, n, j, h1, h2, min(L1, L2))
    inside = [split(e)[0] for e in edges]
    # In the cut to a great bridge nothing is passed over but its other deck.
    met = [(i, k, j, m) for i, k, j, m in crossings(edges) if not inside[i][k]]
    # A path on the roof of a tunnel stays there, although the street is said to be up on a bridge a few steps too early.
    roof = lambda e, k: e.number < 5 and e.level[k] > 0 and not e.bridge[k] and (e.level[np.abs(e.s - e.s[k]) < 20] < 0).any()
    if SPANS: met = [(j, m, i, k) if edges[j].number >= 10 and edges[j].level[m] == 0 and roof(edges[i], k) else (i, k, j, m) for i, k, j, m in met]
    cross = [(index[i][k], index[j][m], CLEAR(edges[i].number, edges[j].number)) for i, k, j, m in met]
    # In an underpass it is the lower street that goes down.
    dug = [bool(SPANS) and (edges[j].level[m] < 0 or edges[i].level[k] < edges[j].level[m]) for i, k, j, m in met]
    # It is down there under all of the street above, and not only under the middle of it.
    for (i, k, j, m), (u, l, c), down in list(zip(met, cross, dug)):
        if not down or edges[j].number > 8: continue
        e = edges[j]
        for q in np.flatnonzero((np.abs(e.s - e.s[m]) < edges[i].half + 3) & ((e.level < 0) | (e.level[m] > 0))):
            if q != m: cross.append((u, index[j][q], c)); dug.append(True)
    # What crosses a river side by side lies on one bridge, and that is level from rail to rail.
    P, D, I, O = [], [], [], []
    for m, (e, ix) in enumerate(zip(edges, index)):
        if e.number == 15 or not (e.bridge & wet(e.pts)).any(): continue
        d = np.gradient(e.pts, axis=0); d /= np.hypot(*d.T)[:, None] + 1e-9; k = np.flatnonzero(e.bridge)
        P.append(e.pts[k]); D.append(d[k]); I.append(ix[k]); O.append(np.full(len(k), m))
    if P: P, D, I, O = np.vstack(P), np.vstack(D), np.concatenate(I), np.concatenate(O)
    for i, near in enumerate(cKDTree(P).query_ball_point(P, 27) if len(P) else ()):
        best = {}
        for j in near:
            to = P[j] - P[i]
            if O[j] > O[i] and I[i] != I[j] and abs(D[i] @ D[j]) > 0.96 and abs(to @ D[i]) < 6: best[O[j]] = min(best.get(O[j], (9e9, 0)), (abs(to @ D[i]), j))
        for _, j in best.values(): term([I[i], I[j]], [1, -1], 0, 12)
    A = sparse.csr_matrix((V, (R, C)), (row, total)); b = np.array(B)
    AtA, Atb = (A.T @ A).tocsc(), A.T @ b
    ease = np.zeros(total); y = spsolve(AtA, Atb)
    beside, over = flush(edges, index), {(e, f) for i, k, j, m in crossings(edges) for e, f in ((i, j), (j, i))}
    levels = np.zeros(total, int)
    for e, ix in zip(edges, index): levels[ix] = np.where(np.abs(e.level) > np.abs(levels[ix]), e.level, levels[ix])
    apart, above, merged = stacked(edges, count, beside, levels, pos, met) if SPANS else (False, np.zeros(len(beside[0]), bool), ())
    for i, a, b, t in zip(*(v[above] for v in beside[:4])):
        l = b if t > .5 else a
        if levels[i] > levels[l]: cross.append((i, l, CLEAR(0, 0))); dug.append(False)
    # What the survey saw at quite different heights shares no asphalt either: lanes beside the way down into an underpass.
    bank = (levels[beside[0]] == 0) & (levels[beside[1]] == 0) & (np.abs(g[beside[0]] - g[beside[1]] * (1 - beside[3]) - g[beside[2]] * beside[3]) > 3) & bool(SPANS)
    asked = {n: 0 for n, (i, k, j, m) in enumerate(met) if (i, j) in merged}; turns = 8 if SPANS else 5
    for turn in range(turns):
        # Streets that share their asphalt, side by side or where one leaves the other, are level there.
        i, j0, j1, t, e, f = beside
        gap = np.abs(y[i] - y[j0] * (1 - t) - y[j1] * t); far = np.array([(a, b) in over and not ((a, b) in merged or (b, a) in merged) for a, b in zip(e, f)])
        # What lies on different levels side by side is only tied towards the end, or ramps and motorways lift each other.
        if SPANS: gap[(far | (turn < 3) | (np.minimum(levels[i], levels[j0]) == 0) & (np.maximum(levels[i], levels[j0]) > 1)) & (levels[i] != levels[j0]) | apart | bank] = np.inf
        k = np.flatnonzero(gap < np.where(far, 1.6, np.where(SPANS and (turn > 2) & (levels[i] > 0) & (levels[j0] > 0), 5, 2.6))); n = np.arange(len(k))
        T = sparse.csr_matrix((np.r_[np.ones(len(k)), t[k] - 1, -t[k]] * 14, (np.r_[n, n, n], np.r_[i[k], j0[k], j1[k]])), (len(k), total))
        tie = (T.T @ T).tocsc() if turn else 0 * AtA
        # What passes over makes way for what passes under, and not the other way round.
        pull = np.zeros(total); goal = np.zeros(total)
        for n, ((u, l, c), down) in enumerate(zip(cross, dug)):
            if down:
                top = max(g[u], y[u]) - c
                if y[l] > top - .2: goal[l] = min(goal[l], top) if pull[l] else top; pull[l] = 3e3
                continue
            # Great bridges pass far above what is below them: there it is the least that is asked, and not what has to be.
            if not SPANS:
                if y[l] + c > goal[u] and (turn or y[u] - y[l] < c): pull[u], goal[u] = 3e3, y[l] + c
                continue
            # A deck that something else holds higher is let go little by little, or all of it would come down at once.
            free, w = y[u] - y[l] - c, asked.get(n)
            if w == 0: continue
            if free < .2: w = 3e3 if w is None or free < -.1 else w
            elif w: w = w * .15 if w > 1 else None
            asked[n] = w
            if w and y[l] + c > goal[u]: pull[u], goal[u] = w, y[l] + c
        # Streets up a hill are cut into it rather than follow every bump.
        for e, ix in zip(edges, index):
            if e.number > 8: continue
            s = np.abs(np.diff(y[ix])) / np.maximum(np.diff(e.s), 1)
            bad = np.flatnonzero(s > STEEPEST)
            ease[ix[bad]] = ease[ix[bad + 1]] = np.maximum(ease[ix[bad]], 0.93)
        slack = -hold * ease
        y = spsolve((AtA + tie + sparse.diags(pull + slack)).tocsc(), Atb + pull * goal + slack * g)
    for e, ix in zip(edges, index): e.y = y[ix]
    # Jetties float, and nothing else dips into the sea either.
    if CITY['water']['sea'] is not None:
        for e in edges: e.y = np.where(wet(e.pts) | (e.number >= 8), np.maximum(e.y, CITY['water']['sea'] + 1), e.y)
    return y, cross
