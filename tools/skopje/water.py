"""Rivers, streams and lakes: where they are, and how high they stand."""
import numpy as np, shapely
from scipy import ndimage as nd
from scipy.interpolate import interp1d
from common import *
from where import PICKED

# What a city lies on: its river by name, or the sea and how high that stands.
RIVER, SEA = CITY['water']['river'], CITY['water']['sea']
# How far below its banks each river runs, in metres.
DEEP = {'Вардар': 4.8, 'Треска': 3, 'Лепенец': 3, 'Серава': 1.6, 'Маркова Река': 1.6}

def bodies():
    """Areas of water, and lines of streams given a width."""
    rows, geo = load('water', ['class', 'subtype', 'names'])
    areas, lines = [], []
    for r, g in zip(rows, geo):
        name = ((r['names'] or {}).get('primary') or '')
        c = r['class']
        if g.geom_type in ('Polygon', 'MultiPolygon'):
            if SEA is not None and (r['subtype'] in ('ocean', 'physical') or c in ('ocean', 'sea', 'bay', 'strait')): areas.append((name, 'sea', g)); continue
            if c in ('river', 'canal') or r['subtype'] == 'river': areas.append((name or 'river', 'river', g))
            elif c in ('lake', 'pond', 'reservoir', 'water', 'basin') and g.area > 60: areas.append((name, 'still', g))
            elif c == 'swimming_pool': areas.append((name, 'pool', g))
        elif g.geom_type in ('LineString', 'MultiLineString') and c in ('river', 'stream', 'canal'):
            lines.append((name, c, g))
    return areas, lines

def vardar(lines):
    """The middle of the river from where it comes in to where it leaves."""
    own = shapely.line_merge(shapely.union_all([g for n, c, g in lines if n in RIVER and c == 'river']))
    parts = sorted(shapely.get_parts(own), key=lambda g: -g.length)
    # Side channels are shorter than the river itself.
    line = parts[0]
    p = shapely.get_coordinates(line)
    return shapely.LineString(p if p[0, 0] < p[-1, 0] else p[::-1])

class Water:
    def __init__(self, ground):
        self.areas, self.lines = bodies()
        if SEA is not None: self.coast(ground); return
        if not RIVER: self.inland(ground); return
        line = self.river = vardar(self.lines)
        rivers = [g for n, k, g in self.areas if k == 'river']
        # Where nobody has drawn its banks, the river is about as wide as it is elsewhere.
        extra = [g.buffer(w, cap_style='flat') for n, c, g in self.lines
                 for w in [{'Треска': 9, 'Лепенец': 8, 'Маркова Река': 3}.get(n, 0)] if w]
        big = shapely.union_all(rivers + extra)
        self.big = big
        s = np.arange(0, line.length, 60); p = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
        t = shapely.get_coordinates(shapely.line_interpolate_point(line, np.minimum(s + 5, line.length))) - p
        n = np.c_[-t[:, 1], t[:, 0]] / (np.hypot(*t.T)[:, None] + 1e-9)
        banks = np.array([ground(p + n * d) for d in (-140, -110, -85, -65, 65, 85, 110, 140)])
        low = np.sort(banks, axis=0)[1:4].mean(axis=0)
        low = nd.gaussian_filter1d(nd.median_filter(low, 21), 14)
        level = (np.minimum.accumulate(low) + np.maximum.accumulate(low[::-1])[::-1]) / 2
        self.s, self.at = s, level - (DEEP['Вардар'] if SKOPJE else 2.6)
        self.still = [(k, g, float(np.percentile(ground(shapely.get_coordinates(g.boundary)), 25)) - (0.5 if k == 'still' else 0))
                      for n, k, g in self.areas if k != 'river']
        self.ground = ground

    def coast(self, ground):
        """By the sea all of it stands at one height, up to the quays. What is built out over it on piers is land."""
        sea = shapely.union_all([g for _, k, g in self.areas if k in ('sea', 'river')])
        rows, geo = load('infrastructure', ['class', 'subtype'])
        piers = [g for r, g in zip(rows, geo) if r['class'] in ('pier', 'quay', 'breakwater') and g.geom_type in ('Polygon', 'MultiPolygon')]
        self.piers = shapely.union_all(piers) if piers else shapely.Polygon()
        frame = shapely.box(X0 - 4 * PAD, Z0 - 4 * PAD, X1 + 4 * PAD, Z1 + 4 * PAD)
        self.big = self.river = shapely.simplify(shapely.difference(sea, self.piers).intersection(frame), 0.3)
        # A river that comes down from the hills is not as low as the sea: away from it the land beside it tells.
        if PICKED: self.river = shapely.union_all([g for _, k, g in self.areas if k == 'sea']).intersection(frame)
        self.still = [(k, g, float(np.percentile(ground(shapely.get_coordinates(g.boundary)), 25)) - (0.5 if k == 'still' else 0))
                      for _, k, g in self.areas if k in ('still', 'pool') and g.intersects(frame)]
        self.ground = ground

    def inland(self, ground):
        """Where there is no river to speak of: what there is of streams lies a little below its banks, wherever it is."""
        self.big = shapely.union_all([g for _, k, g in self.areas if k == 'river']); self.ground = ground
        # Far off, so that nothing is as high as this.
        self.river = shapely.LineString([(X0 - 9e5, Z0), (X0 - 9e5, Z1)]); self.s, self.at = np.array([0., 1.]), np.array([0., 0.])
        self.still = [(k, g, float(np.percentile(ground(shapely.get_coordinates(g.boundary)), 25)) - (0.5 if k == 'still' else 0)) for _, k, g in self.areas if k != 'river']

    def level(self, xy):
        """Height of the river's surface nearest to a place."""
        if SEA is not None: return np.full(len(xy), float(SEA))
        return np.interp(shapely.line_locate_point(self.river, shapely.points(xy)), self.s, self.at)
