/**
 * Dirt trails: up to the mountain tops, along them, and through the country beside the main roads.
 *
 * They are roads like the others as far as the ground is concerned, only narrower, steeper and
 * unpaved. No traffic uses them.
 */
import type { Vec2 } from './district';
import { naturalHeight } from './nature';
import { onStraight } from './plain';
import { attach, buildRoads, resample, Road, RoadNetwork, type RoadPin } from './roads';
import { addIsleRoads } from './isleRoads';
import { addNeveRoads } from './neveRoads';
import { addSpit } from './spit';

const HALF = 2.7;
/** Tightest bend, in metres: any tighter and the inside of a climbing hairpin would be a step. */
const TIGHTEST = 11;

type Points = readonly (readonly [number, number])[];

/** Opens out the bends that are too tight, leaving the ends and all the rest where they are. */
function rounded(points: readonly Vec2[]): Vec2[] {
  const step = 4;
  const p = resample(points, step);
  for (let pass = 0; pass < 400; pass++) {
    let done = true;
    for (let i = 4; i < p.length - 4; i++) {
      const [a, b, c] = [p[i - 1]!, p[i]!, p[i + 1]!];
      const dx = (a.x + c.x) / 2 - b.x;
      const dz = (a.z + c.z) / 2 - b.z;
      // How far a point stands off the line between its neighbours, on a bend of that radius.
      const off = Math.hypot(dx, dz);
      const most = Math.hypot(c.x - a.x, c.z - a.z) ** 2 / (8 * TIGHTEST);
      if (off <= most) continue;
      const k = (0.5 * (off - most)) / off;
      p[i] = { x: b.x + dx * k, z: b.z + dz * k };
      done = false;
    }
    if (done) break;
  }
  return p;
}

/** Every road and trail there is. */
export function buildWays(): RoadNetwork {
  const roads = [...buildRoads().roads];
  /** From one road to another, or to itself elsewhere; `from` and `to` are points near them. */
  const trail = (id: string, from: string, to: string, points: Points): void => {
    const find = (name: string): Road => roads.find((r) => r.id === name)!;
    const via = points.map(([x, z]): Vec2 => ({ x, z }));
    const a = attach(find(from), via[0]!.x, via[0]!.z);
    const b = attach(find(to), via.at(-1)!.x, via.at(-1)!.z);
    roads.push(new Road(id, 'trail', HALF, rounded([a.at, ...via.slice(1, -1), b.at]), a.pin, b.pin));
  };

  // Up from the hill road into the valley, by hairpins to the summit, and all the way round the rim
  // to the pass.
  trail('bosco', 'hills', 'pass', [
    [752, -258],
    [786, -296],
    [826, -372],
    [850, -446],
    [838, -512],
    [790, -556],
    [748, -606],
    [722, -668],
    [714, -730],
    [722, -788],
    [744, -836],
    [792, -864],
    [848, -884],
    [905, -882],
    [964, -896],
    [1020, -896],
    [1078, -870],
    [1130, -830],
    [1176, -812],
    [1194, -796],
    [1178, -782],
    [1120, -776],
    [1030, -768],
    [950, -752],
    [898, -742],
    [878, -726],
    [896, -712],
    [950, -708],
    [1030, -696],
    [1100, -682],
    [1134, -668],
    [1134, -650],
    [1100, -642],
    [1040, -640],
    [1000, -640],
    [976, -633],
    [966, -620],
    [976, -605],
    [1010, -594],
    [1070, -606],
    [1140, -602],
    [1190, -606],
    [1230, -628],
    [1290, -658],
    [1352, -688],
    [1410, -724],
    [1456, -768],
    [1480, -830],
    [1482, -900],
    [1508, -968],
    [1518, -1030],
    [1494, -1084],
    [1478, -1140],
    [1440, -1192],
    [1396, -1226],
    [1340, -1262],
    [1270, -1276],
    [1200, -1262],
    [1113, -1270],
    [1024, -1280],
    [936, -1280],
    [884, -1268],
    [840, -1236],
    [776, -1192],
    [722, -1126],
    [696, -1072],
    [684, -1020],
    [682, -976],
    [656, -924],
    [618, -888],
    [588, -846],
    [560, -812],
    [500, -806],
    [444, -808],
    [396, -792],
    [352, -780],
    [322, -776],
    [292, -790],
  ]);
  // Across the valley floor and up its eastern side.
  trail('fondo', 'bosco', 'bosco', [
    [1000, -897],
    [1020, -940],
    [1070, -1000],
    [1134, -1034],
    [1194, -1024],
    [1226, -960],
    [1236, -890],
    [1262, -846],
    [1310, -838],
    [1364, -868],
    [1398, -930],
    [1412, -1000],
    [1408, -1070],
    [1380, -1130],
    [1330, -1172],
    [1270, -1190],
    [1200, -1186],
    [1130, -1198],
    [1070, -1214],
    [1010, -1230],
    [966, -1256],
    [930, -1280],
  ]);
  trail('radura', 'bosco', 'fondo', [
    [850, -884],
    [866, -940],
    [884, -1012],
    [908, -1070],
    [950, -1126],
    [1040, -1130],
    [1116, -1104],
    [1166, -1072],
    [1188, -1030],
  ]);
  // South along the eastern heights, down to the farmland.
  trail('levanto', 'bosco', 'hills', [
    [1352, -688],
    [1342, -640],
    [1320, -592],
    [1290, -540],
    [1322, -500],
    [1351, -417],
    [1312, -384],
    [1280, -345],
    [1249, -304],
    [1243, -261],
    [1248, -216],
    [1236, -130],
    [1176, -137],
    [1152, -176],
    [1109, -228],
    [1065, -209],
    [1020, -204],
    [980, -183],
    [953, -145],
    [953, -96],
    [984, -63],
    [1009, -24],
    [1001, 15],
    [1004, 60],
    [1000, 144],
    [970, 200],
    [928, 184],
    [896, 148],
    [860, 80],
    [812, 40],
  ]);
  trail('poggio', 'highway', 'levanto', [
    [648, 376],
    [690, 404],
    [770, 396],
    [850, 350],
    [900, 280],
    [918, 214],
    [924, 182],
  ]);
  // From the hill road to the highway, west of the old town, and between the two arms of the pass.
  trail('vigne', 'hills', 'highway', [
    [-738, -178],
    [-692, -150],
    [-652, -96],
    [-630, -30],
    [-600, 24],
  ]);
  trail('bassa', 'pass', 'pass', [
    [-442, -660],
    [-384, -624],
    [-345, -609],
    [-255, -625],
    [-196, -634],
    [-166, -592],
    [-136, -556],
    [-90, -566],
    [-24, -620],
  ]);
  // Over the ridge between the farmland and the city, with a view of both.
  trail('dorsale', 'riviera', 'levante', [
    [-1232, 392],
    [-1280, 356],
    [-1376, 312],
    [-1471, 264],
    [-1528, 207],
    [-1543, 169],
    [-1535, 130],
    [-1512, 88],
    [-1497, 49],
    [-1504, 8],
    [-1521, -81],
    [-1543, -127],
    [-1552, -168],
    [-1543, -209],
    [-1520, -255],
    [-1500, -277],
    [-1476, -276],
    [-1468, -254],
    [-1496, -216],
    [-1518, -176],
    [-1504, -137],
    [-1480, -103],
    [-1464, -64],
    [-1428, 12],
    [-1424, 56],
    [-1440, 96],
    [-1452, 118],
    [-1431, 151],
    [-1384, 176],
    [-1350, 186],
    [-1332, 170],
    [-1332, 140],
    [-1331, 91],
    [-1340, 44],
    [-1336, -8],
    [-1337, -57],
    [-1342, -110],
    [-1338, -160],
    [-1314, -206],
    [-1284, -254],
    [-1300, -292],
    [-1370, -306],
    [-1440, -300],
    [-1500, -316],
    [-1544, -361],
    [-1568, -399],
    [-1590, -460],
    [-1598, -530],
    [-1594, -600],
    [-1606, -660],
    [-1650, -684],
    [-1700, -650],
    [-1750, -590],
    [-1824, -534],
  ]);
  // Through the pines at the foot of the mountains, north of the city.
  trail('pineta', 'riviera', 'levante', [
    [-3130, -596],
    [-3096, -634],
    [-3032, -690],
    [-2960, -756],
    [-2884, -796],
    [-2740, -800],
    [-2600, -800],
    [-2512, -776],
    [-2425, -737],
    [-2288, -736],
    [-2214, -710],
    [-2200, -632],
  ]);
  addSpit(roads);
  addIsleRoads(roads);
  // Up the hill on the island, once round it, to the lighthouse.
  const cala = roads.find((r) => r.id === 'cala')!;
  const climb = [[5254, 104], [5222, 98], [5188, 118], [5144, 138], [5092, 142], [5046, 124], [5030, 88], [5044, 52], [5082, 34], [5122, 44], [5140, 72], [5126, 90], [5111, 88]]; // prettier-ignore
  const up = climb.map(([s, lat]) => onStraight(s!, lat));
  const foot = attach(cala, up[0]!.x, up[0]!.z);
  const top: RoadPin = { reach: -1, heightAt: naturalHeight };
  roads.push(new Road('lanterna', 'trail', HALF, rounded([foot.at, ...up.slice(1)]), foot.pin, top));
  addNeveRoads(roads);
  return new RoadNetwork(roads);
}
