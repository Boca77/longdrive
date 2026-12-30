"""
Puts the rest of the ten municipalities round the city as it was made first, in the finished files in `public/skopje`.
That first part, 18 by 14 km, stays just as it is, with all that has been worked on by hand: its squares only get other
names, as the map now begins further to the north-west. Outside it stand the squares that `build.py` has made, and the
streets of both are tied together where they meet.
    SKOPJE_OUT=<some folder> AROUND=1 python tools/skopje/build.py
    python tools/skopje/wide.py <that folder>          (does nothing the second time)
"""
import os, sys
from collections import Counter
import numpy as np, shapely
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from shapely import LineString, STRtree
import sheets
from common import ENDED, FIRST, ROW
from pack import Writer
from relief import smooth
from sheets import City, NX, NZ, OUT, Reader, Sheet, TILE, UNIT, X0, X1, Z0, Z1, put_heights, save, swell, take_heights

FINE, WET, PATH = 32, 64, 12
A0, A1, B0, B1 = FIRST
# From the corner of the first map to that of this one, in metres.
DX, DZ = A0 - X0, B0 - Z0
OX, OZ = (A1 - A0) // 8 + 1, (B1 - B0) // 8 + 1

def inner():
    """The city as it was made first: heights, water, streets, and what comes after them."""
    r = sheets.load('city.sk'); h = sheets._take(r, OZ, OX); w = np.cumsum([r.vs() for _ in range(((A1 - A0) // WET + 1) * ((B1 - B0) // WET + 1))]).reshape(-1, (A1 - A0) // WET + 1)
    c = City.__new__(City); c.streets(r); d = np.array((DX, DZ)) * UNIT
    c.nodes = [(x + d[0], z + d[1], lit) for x, z, lit in c.nodes]
    for e in c.edges: e['line'] = e['line'] + d
    c.tail = moved(Reader(c.tail)); return c, h, w

def moved(r):
    """What comes after the streets, measured from the new corner: the quay, colours of walls, lakes, and the station."""
    w = Writer()
    def first(i, x, z, unit): w.vs(x + (DX * unit if not i else 0)); w.vs(z + (DZ * unit if not i else 0))
    def copy(n): v = r.vu(); w.vu(v); return v
    for _ in range(copy(1)):
        for i in range(copy(1)): first(i, r.vs(), r.vs(), UNIT); w.u8(r.u8()); w.u8(r.u8())
        for _ in range(copy(1)): copy(1); copy(1)
        for _ in range(copy(1)): copy(1)
    for _ in range(copy(1)):
        k = r.vu(); w.vu((k // 64 + DX // 256) * 256 + k % 64 + DZ // 256); n = r.u8(); w.u8(n); w.b += r.raw(4 * n)
    for _ in range(copy(1)):
        w.vs(r.vs())
        for i in range(copy(1)): first(i, r.vs(), r.vs(), 1)
    def band(high):
        for i in range(copy(1)):
            first(i, r.vs(), r.vs(), UNIT); copy(1)
            if high: copy(1)
    band(True)
    for _ in range(copy(1)): band(False)
    assert r.done; return bytes(w.b)

def land(h, w, r):
    """Heights and water: those of the first map in the middle of the new ones, which bend towards them over the last metres."""
    new, base = take_heights(r); i, j = DX // 8, DZ // 8; own = np.zeros((NZ, NX), bool); own[j:j + OZ, i:i + OX] = True
    near, at = nd.distance_transform_edt(~own, return_indices=True); off = np.zeros((NZ, NX)); off[own] = (h - new[own].reshape(OZ, OX)).ravel()
    print('at the seam the two differ by', np.percentile(np.abs(off[own].reshape(OZ, OX)[[0, -1]]), [50, 90, 100]) / FINE, 'm')
    rim = off[at[0], at[1]]; w_ = smooth(0, 8, near); rim = rim * (1 - w_) + nd.gaussian_filter(rim, 3) * w_; out = np.round(new + rim * (1 - smooth(0, 22, near))).astype(np.int64); out[own] = h.ravel()
    wide = np.cumsum([r.vs() for _ in range(((X1 - X0) // WET + 1) * ((Z1 - Z0) // WET + 1))]).reshape(-1, (X1 - X0) // WET + 1); i, j = DX // WET, DZ // WET
    wide[j:j + w.shape[0], i:i + w.shape[1]] = w; q = Writer(); put_heights(q, out, base); [q.vs(v) for v in np.diff(wide.ravel(), prepend=0)]
    return bytes(q.b)

def settle(c, more):
    """
    Streets that lead out of the first map ran on over land that nobody had measured, and hung in the air or below ground
    there. Whether they are on a bridge out there, and how high, is as it is in the new streets.
    """
    p, d, way = [], [], []
    for e in more.edges: p.append(e['line'] / UNIT); d += e['deck'] or [0] * len(e['line']); way += [e['way']] * len(e['line'])
    p, d, way = np.vstack(p), np.array(d), np.array(way); trees = {w: (cKDTree(p[way == w]), d[way == w]) for w in set(way)}; count = 0
    for e in c.edges:
        q = e['line'] / UNIT; out = ((q < (DX - 1, DZ - 1)) | (q > (DX + A1 - A0 + 1, DZ + B1 - B0 + 1))).any(1)
        if not out.any() or e['way'] not in trees: continue
        t, v = trees[e['way']]; far, k = t.query(q); deck = [(int(v[j]) if f < 9 else 0) if o else a for o, a, f, j in zip(out, e['deck'] or [0] * len(q), far, k)]
        count += deck != (e['deck'] or [0] * len(q)); on = any(deck); e['deck'] = deck if on else None; e['flags'] = e['flags'] & ~4 | on << 2
    print('streets out of the first map that lie on the land now', count)
    # Out there a main road is narrower than in the city. It is cut where the first map ends, and goes on as the new one is.
    narrow = Counter(); wide = [(e['width'], e['lanes']) for e in more.edges for _ in e['line']]
    index = {w: np.flatnonzero(way == w) for w in trees}
    for e in list(c.edges):
        q = e['line'] / UNIT; out = ((q < (DX, DZ)) | (q > (DX + A1 - A0, DZ + B1 - B0))).any(1)
        if e['way'] not in (2, 3, 4) or e['way'] not in trees or not out.any(): continue
        t, _ = trees[e['way']]; mine = [wide[index[e['way']][j]] if f < 9 else (e['width'], e['lanes']) for f, j in zip(*t.query(q))]
        ends = np.flatnonzero(np.diff(out)); cuts = [0, *(int(i) + (1 if out[i + 1] else 0) for i in ends), len(q) - 1]; cuts = sorted(set(cuts)); whole = {**e}; was = e
        for n, (i, j) in enumerate(zip(cuts, cuts[1:])):
            part = e if n == 0 else {**whole}; part.update(line=whole['line'][i:j + 1], deck=whole['deck'][i:j + 1] if whole['deck'] else None)
            if out[i:j + 1].mean() > .5: part['width'], part['lanes'] = Counter(mine[i:j + 1]).most_common(1)[0][0]; narrow['cut'] += 1
            if n: c.nodes.append((*(int(v) for v in whole['line'][i]), 0)); was['b'] = part['a'] = len(c.nodes) - 1; part['b'] = whole['b']; c.edges.append(part)
            was = part
    print('main roads', dict(narrow))
    # Lanes in the last row that the newer data no longer has: houses and gardens stand there. A path is all that is left.
    every = STRtree([LineString(e['line'] / UNIT) for e in more.edges]); gone = 0
    for e in c.edges:
        q = e['line'] / UNIT
        if e['way'] > 8 or q[:, 1].min() < ROW - Z0 or q[:, 1].max() > DZ + B1 - B0: continue
        p = shapely.line_interpolate_point(LineString(q), np.linspace(0.05, 0.95, 9), normalized=True)
        if len(every.query(p, predicate='dwithin', distance=1.5)[0]) and len(set(every.query(p, predicate='dwithin', distance=1.5)[0])) == 9: continue
        e['way'], e['width'], e['lanes'] = PATH, 14, 0; gone += 1
    print('lanes that are gone', gone)

def tie(c, more):
    """Adds the streets that the first map does not have, and joins them to those that lead out of it."""
    count = Counter(); lines = [LineString(e['line'] / UNIT) for e in c.edges]; tree = STRtree(lines); box = shapely.box(DX, DZ, DX + A1 - A0, ENDED - Z0); shapely.prepare(box)
    new = []
    for e in more.edges:
        l = LineString(e['line'] / UNIT)
        if box.intersects(l): continue
        # What leads out of the first map is there up to its next junction.
        p = shapely.line_interpolate_point(l, np.linspace(0.08, 0.92, 7), normalized=True); ids = tree.query(l, predicate='dwithin', distance=1)
        there = np.min([shapely.distance(lines[k], p) for k in ids], axis=0) < 0.9 if len(ids) else np.zeros(7, bool)
        if there.all(): count['there'] += 1; continue
        # One that goes on past the end of an old one begins there.
        if there.any():
            old = shapely.union_all([lines[k] for k in ids]).buffer(0.9); rest = max(shapely.get_parts(l.difference(old)), key=lambda g: g.length, default=None); count['cut'] += 1
            if rest is None or rest.length < 4: continue
            q = np.round(shapely.get_coordinates(rest) * UNIT).astype(int); full = e['line']; keep = [int(np.argmin(np.abs(full - v).sum(1))) for v in q]
            e = {**e, 'line': q, 'deck': [e['deck'][k] for k in keep] if e['deck'] else None, 'a': None if (q[0] != full[0]).any() else e['a'], 'b': None if (q[-1] != full[-1]).any() else e['b']}
        new.append(e)
    nodes = np.array([n[:2] for n in c.nodes]) / UNIT; near = cKDTree(nodes); became = {}; split = {}
    def node(n, at, lit):
        """The junction there, an old one if there is one; one in the middle of an old street cuts it in two."""
        key = n if n is not None else tuple(at)
        if key in became: return became[key]
        p = np.asarray(at) / UNIT; d, k = near.query(p)
        if d < 1.5: became[key] = int(k); count['joined'] += 1; return int(k)
        c.nodes.append((int(at[0]), int(at[1]), lit)); became[key] = len(c.nodes) - 1
        q = shapely.Point(p); on = [k for k in tree.query(q, predicate='dwithin', distance=1.2) if c.edges[k]['way'] != 15]
        if on: k = min(on, key=lambda k: lines[k].distance(q)); split.setdefault(k, []).append((lines[k].project(q), became[key])); count['cut an old one'] += 1
        return became[key]
    names = {n: i for i, n in enumerate(['', *c.names])}
    for e in new:
        n = more.names[e['name'] - 1] if e['name'] else ''
        if n not in names: c.names.append(n); names[n] = len(c.names)
        lit = lambda k: more.nodes[k][2] if k is not None else 0
        a, b = node(e['a'], e['line'][0], lit(e['a'])), node(e['b'], e['line'][-1], lit(e['b'])); line = e['line'].copy(); line[0], line[-1] = c.nodes[a][:2], c.nodes[b][:2]
        if a == b and len(line) < 3: continue
        c.edges.append({**e, 'name': names[n], 'a': a, 'b': b, 'line': line})
    for k, cuts in split.items():
        # The first part keeps its number, as others go by those.
        e = c.edges[k]; p = e['line'] / UNIT; s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; rest = e; at = 0
        for d, n in sorted(cuts):
            line, deck = rest['line'], rest['deck']; i = int(np.searchsorted(s[at:], d)); i = min(max(i, 1), len(line) - 1); m = np.array(c.nodes[n][:2])
            same = [i] if np.abs(line[i] - m).sum() < 20 and i < len(line) - 1 else []; j = i + 1 if same else i
            tail = {**rest, 'a': n, 'line': np.vstack([m[None], line[j:]]), 'deck': [deck[i], *deck[j:]] if deck else None}
            rest.update(b=n, line=np.vstack([line[:i], m[None]]), deck=[*deck[:i], deck[i]] if deck else None); c.edges.append(tail); at += j - 1; rest = tail
    count['new'] = len(new); print('streets', dict(count), 'in all', len(c.edges), 'junctions', len(c.nodes))

def main(made):
    last = f'{(X1 - X0) // 1024 - 1}-{(Z1 - Z0) // 1024 - 1}.sk'
    if os.path.exists(os.path.join(OUT, last)): return print('there already')
    c, h, w = inner(); sheets.OUT = made; more = City(); r = sheets.load('city.sk'); c.head = land(h, w, r); settle(c, more); tie(c, more); sheets.OUT = OUT
    n, m = (A1 - A0) // 1024, (B1 - B0) // 1024; i, j = DX // 1024, DZ // 1024
    old = {(x, z): open(os.path.join(OUT, f'{x}-{z}.sk'), 'rb').read() for x in range(n) for z in range(m)}
    # The last row of the first map, half of a file each, comes from the new squares too.
    row = (ROW - Z0) // TILE
    for x in range((X1 - X0) // 1024):
        for z in range((Z1 - Z0) // 1024):
            b = old.get((x - i, z - j)) or open(os.path.join(made, f'{x}-{z}.sk'), 'rb').read()
            with open(os.path.join(OUT, f'{x}-{z}.sk'), 'wb') as f: f.write(b)
            if (x - i, z - j) not in old or z != row // 2: continue
            s = Sheet(x, z); sheets.OUT = made; t = Sheet(x, z); sheets.OUT = OUT
            for k in (0, 1): s.parts[k + 2 * (row & 1)] = t.parts[k + 2 * (row & 1)]
            save(s.name, s.bytes())
    save('city.sk', c.bytes())

if __name__ == '__main__': main(sys.argv[1])
