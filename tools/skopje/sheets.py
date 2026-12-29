"""Reads the finished files of a city back, and writes them again just as they were."""
import gzip, os
import numpy as np
from pack import Writer
from where import OUT, X0, X1, Z0, Z1, first

TILE, UNIT = 512, 16
GRID, WET, FINE = 8, 64, 32
NX, NZ = (X1 - X0) // GRID + 1, (Z1 - Z0) // GRID + 1
WX, WZ = (X1 - X0) // WET + 1, (Z1 - Z0) // WET + 1

# Heights are kept as what is left once a smooth surface over every eighth of them has been taken off. Where nobody
# lives that surface is all there is, so hills and mountains take up next to nothing.
WIDE = 8
MX, MZ = (NX - 1) // WIDE + 1, (NZ - 1) // WIDE + 1

def _swell(a, n):
    """The same quadratic spline as between the heights themselves, in whole numbers, along the first axis."""
    i = np.arange(n); c = (i + WIDE // 2) // WIDE; k = (i - c * WIDE)[:, None]; at = lambda q: a[np.clip(q, 0, len(a) - 1)]
    return at(c - 1) * (4 - k) ** 2 + at(c) * (96 - 2 * k * k) + at(c + 1) * (4 + k) ** 2

def swell(base): return (_swell(_swell(base.astype(np.int64), NZ).T, NX).T + 8192) >> 14

def _bend(h):
    """How each differs from what those to the west and north of it say."""
    d = np.diff(np.diff(h, axis=0, prepend=0), axis=1, prepend=0); return np.where(d >= 0, d * 2, -d * 2 - 1).ravel()
def _put(w, z): w.raw(np.where(z < 255, z, 255).astype(np.uint8)); big = z[z >= 255]; w.vu(len(big)); [w.vu(q) for q in big]
def _take(r, nz, nx):
    z = np.frombuffer(bytes(r.raw(nx * nz)), np.uint8).astype(np.int64); z[z == 255] = [r.vu() for _ in range(r.vu())]
    return np.where(z & 1, -(z + 1) // 2, z // 2).reshape(nz, nx).cumsum(0).cumsum(1)

def put_heights(w, h, base):
    """Heights in 32nds of a metre, and the few that the smooth surface goes by."""
    _put(w, _bend(base)); _put(w, _bend(h - swell(base)))
def take_heights(r): base = _take(r, MZ, MX); return _take(r, NZ, NX) + swell(base), base

def ours(tx, tz):
    """Whether a square is to be worked on: all of them, or with AROUND=1 only those round the city as it was made first, see `wide.py`."""
    x, z = X0 + tx * TILE, Z0 + tz * TILE; return not os.environ.get('AROUND') or not first(x, z)

class Reader:
    def __init__(self, b): self.b, self.at = b, 0
    def u8(self): self.at += 1; return self.b[self.at - 1]
    def vu(self):
        v = k = 0
        while True:
            c = self.b[self.at]; self.at += 1; v |= (c & 127) << k; k += 7
            if c < 128: return v
    def vs(self): v = self.vu(); return -(v + 1) // 2 if v & 1 else v // 2
    def raw(self, n): self.at += n; return self.b[self.at - n:self.at]
    def text(self): return self.raw(self.vu()).decode()
    def line(self, at=(0, 0)):
        x, z = at; out = []
        for _ in range(self.vu()): x += self.vs(); z += self.vs(); out.append((x, z))
        return np.array(out, int).reshape(-1, 2)
    @property
    def done(self): return self.at >= len(self.b)

def load(name): return Reader(gzip.decompress(open(os.path.join(OUT, name), 'rb').read()))

class Tile:
    """One square, in sixteenths of a metre from its corner."""
    LISTS = ('trees', 'lamps', 'cars', 'things')
    def __init__(self, b, tx, tz):
        r = Reader(b); self.x0, self.z0 = X0 + tx * TILE, Z0 + tz * TILE
        def rings():
            out, at = [], (0, 0)
            for _ in range(r.vu()):
                q = r.line(at); out.append(q)
                if len(q): at = tuple(q[0])
            return out
        def spots(more):
            x = z = 0; out = []
            for _ in range(r.vu()): x += r.vs(); z += r.vs(); out.append((x, z, *(r.u8() for _ in range(more))))
            return out
        lines = lambda: [(r.u8(), r.line()) for _ in range(r.vu())]
        self.surfaces = [(r.u8(), rings()) for _ in range(r.vu())]; self.houses = []
        for _ in range(r.vu()):
            kind, roof, top, seed, mark = r.u8(), r.u8(), r.vu(), r.u8(), r.vu()
            self.houses.append((kind, roof, top, seed, mark, r.text() if roof & 32 else '', rings()))
        self.land = r.raw((TILE // 4) ** 2); self.stripes = lines()
        self.trees, self.lamps, self.cars, self.things = spots(2), spots(2), spots(1), spots(3)
        self.fences = lines(); self.rest = r.b[r.at:]
    def bytes(self):
        w = Writer()
        def rings(rs):
            w.vu(len(rs)); at = (0, 0)
            for q in rs:
                w.line(q, at)
                if len(q): at = tuple(q[0])
        def lines(ls):
            w.vu(len(ls))
            for k, q in ls: w.u8(k); w.line(q)
        w.vu(len(self.surfaces))
        for k, rs in self.surfaces: w.u8(k); rings(rs)
        w.vu(len(self.houses))
        for kind, roof, top, seed, mark, name, rs in self.houses:
            w.u8(kind); w.u8(roof); w.vu(top); w.u8(seed); w.vu(mark)
            if roof & 32: w.text(name)
            rings(rs)
        w.raw(np.frombuffer(self.land, np.uint8)); lines(self.stripes)
        for name in self.LISTS:
            many = getattr(self, name); w.vu(len(many)); x = z = 0
            for a, c, *more in many:
                w.vs(a - x); w.vs(c - z); x, z = a, c
                for v in more: w.u8(v)
        lines(self.fences); w.b += self.rest
        return bytes(w.b)

class Sheet:
    """Four squares in one file."""
    def __init__(self, x, z): r = load(f'{x}-{z}.sk'); self.name = f'{x}-{z}.sk'; self.x, self.z = x, z; self.parts = [r.raw(r.vu()) for _ in range(4)]
    def tile(self, tx, tz): return Tile(self.parts[(tx & 1) + 2 * (tz & 1)], tx, tz)
    def put(self, tx, tz, t): self.parts[(tx & 1) + 2 * (tz & 1)] = t.bytes()
    def bytes(self):
        w = Writer()
        for b in self.parts: w.vu(len(b)); w.b += b
        return bytes(w.b)

class City:
    """The streets, and all before and after them as it was."""
    def __init__(self):
        r = load('city.sk')
        for nz, nx in ((MZ, MX), (NZ, NX)): r.raw(nx * nz); [r.vu() for _ in range(r.vu())]
        for _ in range(((X1 - X0) // 64 + 1) * ((Z1 - Z0) // 64 + 1)): r.vs()
        self.head = r.b[:r.at]; self.streets(r)
    def streets(self, r):
        self.names = [r.text() for _ in range(r.vu())]; self.nodes = []; x = z = 0
        for _ in range(r.vu()): x += r.vs(); z += r.vs(); self.nodes.append((x, z, r.u8()))
        self.edges = []; a = 0
        for _ in range(r.vu()):
            way, flags, width, lanes, name = r.u8(), r.u8(), r.vu(), r.u8(), r.vu(); a += r.vs(); b = a + r.vs(); line = r.line(self.nodes[a][:2])
            self.edges.append(dict(way=way, flags=flags, width=width, lanes=lanes, name=name, a=a, b=b, line=line, deck=[r.vu() for _ in line] if flags & 4 else None))
        self.tail = r.b[r.at:]
    def bytes(self):
        w = Writer(); w.b += self.head; w.vu(len(self.names)); [w.text(n) for n in self.names]; w.vu(len(self.nodes)); x = z = 0
        for a, c, lit in self.nodes: w.vs(a - x); w.vs(c - z); w.u8(lit); x, z = a, c
        w.vu(len(self.edges)); was = 0
        for e in self.edges:
            w.u8(e['way']); w.u8(e['flags']); w.vu(e['width']); w.u8(e['lanes']); w.vu(e['name']); w.vs(e['a'] - was); was = e['a']; w.vs(e['b'] - was)
            w.line(e['line'], self.nodes[e['a']][:2])
            for v in e['deck'] or (): w.vu(v)
        w.b += self.tail
        return bytes(w.b)

class Land:
    """Heights every eight metres and how high water stands every 64, as `lie.ts` reads them."""
    def __init__(self, city):
        r = Reader(city.head); h, self.base = take_heights(r); self.h = h / FINE
        self.w = np.cumsum([r.vs() for _ in range(WX * WZ)]).reshape(WZ, WX) / FINE
        self.nodes = np.stack(np.meshgrid(np.arange(X0, X1 + 1, GRID), np.arange(Z0, Z1 + 1, GRID)), -1).reshape(-1, 2).astype(float); self.still = []
    def head(self):
        w = Writer(); put_heights(w, np.round(self.h * FINE).astype(np.int64), self.base)
        q = np.round(self.w * FINE).astype(int).ravel(); [w.vs(v) for v in np.diff(q, prepend=0)]
        return bytes(w.b)
    def height(self, p):
        p = np.asarray(p, float).reshape(-1, 2); u, v = (p[:, 0] - X0) / GRID, (p[:, 1] - Z0) / GRID; i, j = np.floor(u + .5).astype(int), np.floor(v + .5).astype(int); s, t = u - i, v - j; out = 0
        a, b = ([.5 * (.5 - q) ** 2, .75 - q * q, .5 * (.5 + q) ** 2] for q in (s, t))
        for m in range(3):
            for n in range(3): out = out + a[m] * b[n] * self.h[np.clip(j + n - 1, 0, NZ - 1), np.clip(i + m - 1, 0, NX - 1)]
        return out
    def river(self, p):
        p = np.asarray(p, float).reshape(-1, 2); u, v = np.clip((p[:, 0] - X0) / WET, 0, WX - 1.001), np.clip((p[:, 1] - Z0) / WET, 0, WZ - 1.001); i, j = u.astype(int), v.astype(int); s, t = u - i, v - j; w = self.w
        return (w[j, i] * (1 - s) + w[j, i + 1] * s) * (1 - t) + (w[j + 1, i] * (1 - s) + w[j + 1, i + 1] * s) * t

def save(name, b):
    with open(os.path.join(OUT, name), 'wb') as f: f.write(gzip.compress(b, 9, mtime=0))
