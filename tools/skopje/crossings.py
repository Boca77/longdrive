"""
What drivers are told by paint and signs where streets meet: where to stop and to give way, which lane
goes where, and what the streets ahead are called.
"""
from collections import defaultdict
import numpy as np, shapely
from shapely.strtree import STRtree

SOLID, STOP, ZEBRA, YELLOW, YIELD, ARROW = 2, 3, 4, 7, 8, 16
LEFT, AHEAD, RIGHT = 1, 2, 4
INSIDE = 27  # Shorter ones lie within a crossing, as between the two sides of a boulevard.

def at(e, s):
    return np.array([np.interp(s, e.s, e.pts[:, 0]), np.interp(s, e.s, e.pts[:, 1])])

def heading(e, s, on):
    """Which way one goes there: `on` along the edge, or else against it."""
    a, b = at(e, max(0, s - 4)), at(e, min(e.s[-1], s + 4)); d = (b - a) if on else (a - b)
    return d / (np.hypot(*d) + 1e-9)

def bend(u, v): return np.degrees(np.arctan2(u[0] * v[1] - u[1] * v[0], u @ v))

class Crossings:
    def __init__(self, edges, join, things):
        self.edges, self.join = edges, join
        self.paint, self.signs = [], []
        arms = defaultdict(list)
        for i, e in enumerate(edges):
            e.solid = []
            if e.number < 8: arms[e.a].append(i); arms[e.b].append(i)
        self.arms = arms
        spots = lambda *names: [g for c, _, g in things if c in names and g.geom_type == 'Point']
        self.lights = STRtree(spots('traffic_signals') or [shapely.Point(1e7, 0)])
        self.round = self.rings()
        self.zebras = defaultdict(list)
        own = [i for i, e in enumerate(edges) if e.number < 8]; tree = STRtree([edges[i].line for i in own])
        for g in spots('crossing'):
            i = own[tree.nearest(g)]; e = edges[i]
            if e.line.distance(g) < 1.5: self.zebras[i].append(e.line.project(g))
        for i in own:
            e = edges[i]
            if e.number > 6 or 'unpaved' in e.surface: continue
            for on in (True, False):
                if on or not e.oneway: self.approach(i, e, on)
        for g in spots('bus_stop'): self.halt(g, tree, own)

    def rings(self):
        """Roundabouts: a few one-way streets that lead round to where they began, always to the left."""
        E, out = self.edges, set(); leave = defaultdict(list)
        for i, e in enumerate(E):
            if e.oneway and e.number < 8: leave[e.a].append(i)
        for i, e in enumerate(E):
            if not e.oneway or e.number > 7 or i in out: continue
            path, long = [i], e.s[-1]
            while long < 420 and len(path) < 16 and E[path[-1]].b != e.a:
                l = E[path[-1]]; d = l.pts[-1] - l.pts[-2]
                go = [(bend(d, E[j].pts[1] - E[j].pts[0]), j) for j in leave[l.b]]
                if not go: break
                path.append(min(go)[1]); long += E[path[-1]].s[-1]
            if E[path[-1]].b != e.a: continue
            p = shapely.Polygon(np.vstack([E[k].pts for k in path]))
            if p.is_valid and p.area > 30 and 4 * np.pi * p.area / p.length ** 2 > 0.8: out |= set(path)
        return out

    def exits(self, n, i, way):
        """Every way out of a crossing that is entered at a junction: how far one has to turn, and into what."""
        E = self.edges; seen, todo, out = {n}, [n], {}
        while todo:
            m = todo.pop()
            for j in self.arms[m]:
                f = E[j]
                for on in (True, False):
                    if (f.a if on else f.b) != m or (not on and f.oneway) or (j == i and f.a != f.b): continue
                    if f.s[-1] < INSIDE and f.number < 7:
                        o = f.b if on else f.a
                        if o not in seen and len(seen) < 9: seen.add(o); todo.append(o)
                    else:
                        d = heading(f, min(14, f.s[-1] / 2) if on else max(f.s[-1] - 14, f.s[-1] / 2), on)
                        out[j, on] = bend(way, d)
        return [(a, *k) for k, a in out.items() if abs(a) < 150]

    def across(self, e, s, l0, l1):
        t = heading(e, s, True); n = np.array([-t[1], t[0]]); m = at(e, s)
        return np.array([m + n * l0, m + n * l1])

    def approach(self, i, e, on):
        n = e.b if on else e.a; long = e.s[-1]
        if n not in self.join or long < INSIDE or i in self.round: return
        E = self.edges; mates = [E[j] for j in self.arms[n] if j != i]
        if e.number == 0 or any(f.number == 0 for f in mates):
            if e.number == 0 and on: self.gantry(i, e, n)
            return
        r = self.join[n]; far = lambda d: long - d if on else d
        node = shapely.Point(at(e, far(0)))
        lit = self.lights.query(node.buffer(38), predicate='intersects').size > 0
        into_ring = any(j in self.round for j in self.arms[n])
        yields = into_ring or e.link or e.number > min(f.number for f in mates) and e.number > 3
        deck = lambda d: np.interp(far(d), e.s, e.deck.astype(float)) > 0
        way = heading(e, far(6), on); ways = self.exits(n, i, way)
        # The zebra one stops before, if need be a new one.
        own = [d for d in ((long - s if on else s) for s in self.zebras[i]) if r - 5 < d < 34]
        line = r + 0.8
        if own: line = max(line, min(own) + 2.7)
        elif lit and e.number < 6 and long > 40 and not deck(r + 2) and not into_ring:
            s = far(r + 2.2); self.zebras[i].append(s)
            self.paint.append((ZEBRA, self.across(e, s, 0.25 - e.half, e.half - 0.25))); line = r + 4.9
        if line > long * 0.6 or deck(line): return
        side = 1 if on else -1
        # The middle line is not in the middle where there are more lanes one way than the other.
        lanes = max(1, e.lanes[0 if on else 1]); w0 = -e.half if e.oneway else side * getattr(e, 'mid', 0)
        if lit or yields:
            a, b = w0 + (0.35 if e.oneway else 0.2), e.half - 0.35
            self.paint.append((STOP if lit else YIELD, self.across(e, far(line), a * side, b * side)))
        if lanes < 2 and not lit: return
        e.solid.append(shapely.Point(at(e, far(0))).buffer(min(line + 26, long * 0.5)))
        turns = [LEFT if a < -35 else RIGHT if a > 35 else AHEAD for a, *_ in ways]; have = set(turns)
        # What the arrows are in truth, where that is known.
        told = getattr(e, 'turns', {}).get(on); told = told if told and len(told) == lanes else None
        if not told and len(have) < 2 and lanes < 2: return
        rim = 0.45; w = (e.half - w0 - (rim if not e.oneway else 2 * rim)) / lanes; w0 += rim if e.oneway else 0.05
        for d in (line + 5, line + 36):
            if d + 5 > long * 0.8 or deck(d): break
            for k in range(lanes):
                go = set()
                if AHEAD in have: go.add(AHEAD)
                if lanes == 1: go = set(have)
                elif AHEAD not in have: go = {LEFT} if k < lanes / 2 and LEFT in have else {RIGHT} if RIGHT in have else {LEFT}
                else:
                    if k == 0 and LEFT in have: go = {LEFT} if lanes > 2 else {LEFT, AHEAD}
                    if k == lanes - 1 and RIGHT in have: go = {RIGHT, AHEAD}
                if told: go = {told[k]}
                if not sum(go): continue
                lat = (w0 + (k + 0.5) * w) * side
                tail, head = self.across(e, far(d + 4.6), lat, lat)[0], self.across(e, far(d), lat, lat)[0]
                self.paint.append((ARROW + sum(go), np.array([tail, head])))
        if e.number < 5 and lit and long > 95: self.board(i, e, on, line + 62, ways, 0)

    def halt(self, g, tree, own):
        """The yellow line along a bus stop."""
        e = self.edges[own[tree.nearest(g)]]
        if e.number > 5 or e.number == 0 or e.line.distance(g) > e.half + 7: return
        s = e.line.project(g); t = heading(e, s, True); d = np.array([g.x, g.y]) - at(e, s)
        side = 1 if t[0] * d[1] - t[1] * d[0] > 0 else -1
        a, b = max(e.s[-1] * 0.05, s - 13), min(e.s[-1] * 0.95, s + 13)
        if b - a < 8: return
        self.paint.append((YELLOW, np.vstack([self.across(e, q, 0, side * (e.half - 0.75))[1] for q in np.linspace(a, b, 7)])))

    # --- Signs ---
    def called(self, j, on):
        """What a street is called, or the one that a slip road leads to."""
        E = self.edges
        for _ in range(7):
            e = E[j]
            if e.name and not e.link: return short(e.name)
            n = e.b if on else e.a
            go = [(abs(bend(heading(e, e.s[-1] if on else 0, on), heading(E[k], 0 if o else E[k].s[-1], o))), k, o)
                  for k in self.arms[n] if k != j for o in (True, False) if (E[k].a if o else E[k].b) == n and (o or not E[k].oneway)]
            if not go: return ''
            _, j, on = min(go)
        return ''

    def board(self, i, e, on, back, ways, kind):
        far = e.s[-1] - back if on else back
        if back > e.s[-1] - 12 or np.interp(far, e.s, e.deck.astype(float)) > 0: return
        rows, seen = [], set()
        for a, j, o in sorted(ways, key=lambda w: (self.edges[w[1]].number, abs(w[0]))):
            if self.edges[j].number > (5 if kind == 0 else 9): continue
            turn = LEFT if a < -35 else RIGHT if a > 35 else AHEAD
            if kind: turn = RIGHT if self.edges[j].link else AHEAD
            name = self.called(j, o)
            if name and turn not in seen: seen.add(turn); rows.append((turn, name))
        if len(rows) < (2 if kind == 0 else 1): return
        t = heading(e, far, on); p = at(e, far)
        self.signs.append((*p, float(np.arctan2(t[1], t[0])), kind, e.half, sorted(rows)))

    def gantry(self, i, e, n):
        go = [(j, True) for j in self.arms[n] if j != i and self.edges[j].a == n]
        if not any(self.edges[j].link for j, _ in go): return
        way = heading(e, e.s[-1] - 4, True)
        ways = [(bend(way, heading(self.edges[j], 10, True)), j, o) for j, o in go]
        for back in (150, 420): self.board(i, e, True, back, ways, 1)

def short(name):
    for w in ('Булевар ', 'Улица ', 'бул. ', 'ул. '): name = name.removeprefix(w)
    return name.strip().upper()[:24]
