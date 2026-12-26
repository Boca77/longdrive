"""The zoo and the city park: sand in the yards, what the houses there are, and no fences where nobody put any. Runs last,
on what `corners.py` leaves, and only once. What stands there is built by hand, in `src/skopje/zoo.ts` and `park.ts`."""
import json, math
from pathlib import Path
import numpy as np, shapely
from shapely import LineString, Point, Polygon
from corners import *
from level import FINE, Land, metres
from pack import Writer
from sheets import City, NX, NZ, Reader

CABIN, STABLE, GIRAFFES, RUIN, FAN = 111, 112, 113, 114, 115
BENCH, BIN, BELL, GREAT, WATER = 1, 8, 0, 16, 9
YARDS = json.loads((Path(__file__).parents[2] / 'src/skopje/yards.json').read_text('utf8'))
WALL = [(-1360, -994), (-1549, -1128), (-1517, -1219), (-1486, -1296), (-1316, -1232), (-1216, -1192), (-1093, -1138), (-1057, -1122), (-1076, -1089), (-1054, -1077), (-1033, -1066), (-1160, -905), (-1200, -930), (-1270, -960), (-1331, -984)]

def zoo(g):
    inside = Polygon(WALL).buffer(2.5)
    for t in g.over(inside): t.fences = [(k, q) for k, q in t.fences if len(q) < 2 or not inside.contains(LineString(g.out(t, q)))]
    for n in 'elephant zebra gnu eland bison highland camel horse giraffe llama donkey farm emu crocodile lion'.split(): g.lay(DIRT, solid(Polygon(YARDS[n]).buffer(-0.2)))
    g.lay(WALK, solid(Polygon(YARDS['hippo']).buffer(-0.2))); g.lay(PLAZA, solid(Polygon(YARDS['penguin']).buffer(-0.2)))
    for x, z in ((-1520, -1178), (-1510, -1194), (-1225, -1038), (-1150, -1022), (-1476, -1144), (-1466, -1142), (-1464, -1153), (-1461, -1161), (-1446, -1204), (-1115, -1072), (-1157, -1034), (-1353, -1011), (-1315, -1050), (-1322, -1047), (-1259, -1082)): g.house(x, z, kind=PUBLIC, mark=CABIN)
    for x, z in ((-1166, -966), (-1162, -1026), (-1320, -1176), (-1246, -987), (-1251, -1003), (-1251, -1018), (-1260, -1056), (-1286, -1154), (-1273, -1141), (-1412, -1183), (-1505, -1141), (-1392, -1077), (-1083, -1021)): g.house(x, z, kind=PUBLIC, mark=STABLE)
    g.house(-1136, -1062, kind=PUBLIC, mark=GIRAFFES)

# The city park, both halves of it. Trees higher than any other in the game grow only here and in the zoo.
GROUNDS = [(-1190, -885), (-930, -640), (-830, -590), (-770, -700), (-715, -825), (-800, -905), (-850, -962), (-1040, -1130), (-1000, -1290), (-930, -1370), (-1100, -1720), (-1480, -1640), (-1950, -1620), (-1900, -1420), (-1560, -1330)]
PLANES = [(-826, -871), (-846, -886), (-880, -913), (-906, -934), (-966, -983), (-1006, -1014), (-1029, -1032)], [(-1157, -890), (-1138, -915), (-1096, -973), (-1077, -1000), (-1050, -1038)]

def paved(g, x, z, near=0.3):
    t, p = g.at(x, z), Point(x, z); return any(k not in (DIRT, VERGE) and len(rs[0]) > 2 and solid(Polygon(g.out(t, rs[0]), [g.out(t, q) for q in rs[1:] if len(q) > 2])).distance(p) < near for k, rs in t.surfaces)

def park(g):
    ground = Polygon(GROUNDS) | Polygon(WALL)
    for t in g.over(ground): t.trees = [(*q[:2], GREAT, q[3]) if q[3] > 14.5 * 9 and ground.contains(Point(g.out(t, q[:2]))) else q for q in t.trees]
    # Two alleys of planes. Seen from above their crowns are one long roof, of which there was a tree here and there.
    for points in PLANES:
        way = Line(*points); near = way.line.buffer(8.5); old = [(*g.out(t, q[:2]), q[3] / 9) for t in g.over(near) for q in t.trees if near.contains(Point(g.out(t, q[:2])))]
        g.clear(near, 'trees')
        for i, s in enumerate(np.arange(3, way.line.length - 5, 8.5)):
            for v in (-4.6, 4.6):
                x, z = way.at(s + (2 if v > 0 else 0), v); tall = min(old, key=lambda o: math.hypot(o[0] - x, o[1] - z))[2]
                if not paved(g, x, z, 0.7): g.tree(x, z, GREAT, max(16, tall - 3 * (i * 0.618 % 1)))
            if i % 2: side = 1 if i % 4 == 1 else -1; x, z = way.at(s + 5, 2.9 * side); g.put('things', x, z, turn(way.heading(s + 5) + (-90 if side > 0 else 90)), BENCH, 0)
            if i % 4 == 2: x, z = way.at(s + 4, 3); g.put('lamps', x, z, 0, BELL)
            if i % 4 == 0: x, z = way.at(s + 4, -2.8); g.put('things', x, z, 0, BIN, 0)
    # Thujas clipped to columns, round bushes, benches and lamps where Goce Delcev stands.
    way = Line((-848, -641), (-828, -672), (-811, -697), (-778, -747))
    for v in (-13, 13):
        for i, s in enumerate(np.arange(4, 108, 3.4)):
            x, z = way.at(s, v)
            if not paved(g, x, z, 0.6): g.tree(x, z, COLUMN if i % 5 < 3 else BUSH, 3.4 if i % 5 < 3 else 1.3)
    for s, v in ((40, 9.6), (52, 9.6), (76, 9.6), (52, -9.6), (76, -9.6), (90, 9.6)): x, z = way.at(s, v); g.put('things', x, z, turn(way.heading(s) + (-90 if v > 0 else 90)), BENCH, 0)
    for s, v in ((34, 10), (58, 10), (82, 10), (46, -10), (70, -10)): x, z = way.at(s, v); g.put('lamps', x, z, 0, BELL)
    # The labyrinth has nothing in it but hedges, and dinosaurs need room.
    c, a = (-1027.5, -901.5), -0.93; maze = LineString([(c[0] + k * 10 * math.cos(a), c[1] + k * 10 * math.sin(a)) for k in (-1, 1)]).buffer(12); g.clear(maze, 'trees', 'things')
    for x, z in ((-1158, -921), (-1168, -905), (-1142, -943), (-1172, -924), (-1131, -955)): g.clear(Point(x, z).buffer(4), 'trees', 'things')
    # Houses: the stage has a roof of its own, the Kermes none at all, and a cafe in a park is no villa with a wall.
    g.raze(-898, -914.5); g.raze(-1124, -1338); g.unfence(Point(-1124, -1338).buffer(30))
    g.house(-943, -787, kind=PUBLIC, mark=RUIN, name=''); g.unfence(Point(-943, -787).buffer(26)); g.house(-1657, -1391, kind=PUBLIC, mark=FAN); g.unfence(Point(-1657, -1391).buffer(22))
    g.house(-1248, -1293, kind=SHOP, top=3.8, shape=FLAT, tint=BROWN, name='ЦЕНТРАЛ ПАРК'); g.unfence(Point(-1248, -1293).buffer(30))
    g.house(-1174, -939, kind=PUBLIC, mark=CABIN)
    for x, z in ((-1085, -903), (-1237, -1279)): yard = Point(x, z).buffer(12); g.lay(DIRT, yard, spare=(PATH, WALK, PLAZA, ROAD, WATER)); g.clear(yard, 'trees', 'things')

def lakes(g):
    """The lake, the pond and the channels in the north of the park. The heights were measured over trees and water at once,
    and put them as low as the river, eight metres down. In pictures the water is a step below the grass."""
    city = City(); land = Land(city); r = Reader(city.tail)
    for _ in range(r.vu()):
        for _ in range(r.vu()): r.vs(); r.vs(); r.u8(); r.u8()
        for _ in range(r.vu()): r.vu(); r.vu()
        for _ in range(r.vu()): r.vu()
    for _ in range(r.vu()):
        r.vu()
        for _ in range(r.u8()): r.raw(4)
    start = r.at; count = r.vu(); body = r.at; box = shapely.box(-1960, -1650, -960, -1250)
    wet = shapely.get_parts(shapely.union_all([solid(Polygon(g.out(t, rs[0]), [g.out(t, q) for q in rs[1:] if len(q) > 2])).buffer(0.06) for t in g.over(box) for k, rs in t.surfaces if k == WATER and len(rs[0]) > 2]))
    river = max(wet, key=lambda p: p.bounds[3] - p.bounds[1] + p.bounds[2] - p.bounds[0]); own = [p for p in wet if p is not river and p.area > 3000 and p.bounds[1] < -1280]; assert len(own) == 1; lake, level = own[0], 50.0; print("from the river", round(lake.distance(river), 1))
    # The banks rise to the lawns within a few steps, but not where the Vardar is close.
    h = land.h.ravel().copy(); near = lake.buffer(62); shapely.prepare(near); i = np.flatnonzero(shapely.contains_xy(near, *land.nodes.T)); q = shapely.points(land.nodes[i]); d = shapely.distance(lake, q); inside = d < 0.01; far = np.clip((shapely.distance(river, q) - 6) / 16, 0, 1)
    least = level + 0.55 + 0.13 * np.minimum(d, 12) - 0.25 * np.maximum(0, d - 30); up = ~inside & (d > 1) & (far > 0); h[i[up]] = np.where(h[i[up]] < least[up], h[i[up]] + (least[up] - h[i[up]]) * far[up], h[i[up]]); h[i[inside]] = level - 1.3; brink = ~inside & (d <= 1) & (far > 0); h[i[brink]] = np.maximum(h[i[brink]], level - 0.35)
    land.h = h.reshape(NZ, NX); city.head = land.head()
    # What led along the water on boards lies on the grass now.
    for e in city.edges:
        if not e['deck'] or e['way'] < 10: continue
        p = metres(e['line'])
        if lake.distance(LineString(p)) < 60 and river.distance(LineString(p)) > 20: e['deck'] = [v and max(v, round((y + 0.1) * FINE) + 1) for v, y in zip(e['deck'], land.height(p))]
    w = Writer(); w.vu(count + 1); rest = city.tail[body:]; w.vs(round(level * FINE)); w.line(np.round(shapely.get_coordinates(lake.exterior.simplify(1)) - (X0, Z0)).astype(int)[:-1]); city.tail = city.tail[:start] + bytes(w.b) + rest; save('city.sk', city.bytes())
    shapely.prepare(lake)
    for t in g.over(lake): t.trees = [q for q in t.trees if not lake.contains(Point(g.out(t, q[:2])))]

def main():
    g = Ground()
    if any(h[4] == GIRAFFES for h in g.at(-1136, -1062).houses): return print('there already')
    zoo(g); park(g); lakes(g); g.close()

if __name__ == '__main__': main()
