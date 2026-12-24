/** The roads to Nevola: from the hairpins of the pass, past the lake, and down to the city; and a lane round the ice. */
import type { Vec2 } from './district';
import { attach, Road, type RoadPin } from './roads';

type Via = readonly (readonly [number, number])[];

const at = (via: Via): Vec2[] => via.map(([x, z]) => ({ x, z }));

export function addNeveRoads(roads: Road[]): void {
  /** Joins a road there is already, near a point, leaving it squarely; `away` metres straight on first. */
  const join = (id: string, x: number, z: number, away: number): { at: Vec2; pin: RoadPin; out: Vec2 } => {
    const a = attach(
      roads.find((r) => r.id === id)!,
      x,
      z,
    );
    return { at: a.at, pin: a.pin, out: { x: a.at.x + a.side.x * away, z: a.at.z + a.side.z * away } };
  };
  const east = join('pass', -421, -1140, 24);
  const west = join('levante', -1868, -600, 30);
  roads.push(
    new Road(
      'neve',
      'pass',
      3.9,
      [
        east.at,
        east.out,
        ...at([[-436, -1166], [-470, -1175], [-516, -1172], [-560, -1156], [-604, -1128], [-652, -1100], [-704, -1078], [-760, -1058]]), // prettier-ignore
        // Past the lake.
        ...at([[-830, -1048], [-912, -1044], [-990, -1046], [-1050, -1052], [-1115, -1064], [-1166, -1066]]), // prettier-ignore
        // Down the outside, in long loops.
        ...at([[-1196, -1044], [-1210, -1000], [-1212, -944], [-1220, -900], [-1242, -880], [-1264, -892], [-1268, -936], [-1276, -984], [-1306, -1004], [-1346, -982], [-1396, -950], [-1440, -939], [-1480, -948], [-1511, -926], [-1490, -896], [-1440, -890], [-1385, -906], [-1342, -906], [-1322, -886], [-1332, -862], [-1360, -856], [-1400, -864], [-1450, -872], [-1510, -866], [-1566, -844], [-1606, -808], [-1632, -770], [-1656, -728], [-1700, -704], [-1760, -686], [-1812, -654]]), // prettier-ignore
        west.out,
        west.at,
      ],
      east.pin,
      west.pin,
    ),
  );
  const [a, b] = [join('neve', -798, -1080, 20), join('neve', -1030, -1080, 20)];
  roads.push(
    new Road(
      'lago',
      'country',
      3.3,
      [
        a.at,
        a.out,
        ...at([[-794, -1096], [-790, -1138], [-806, -1184], [-850, -1212], [-910, -1220], [-968, -1216], [-1014, -1190], [-1034, -1146], [-1036, -1100]]), // prettier-ignore
        b.out,
        b.at,
      ],
      a.pin,
      b.pin,
    ),
  );
}
