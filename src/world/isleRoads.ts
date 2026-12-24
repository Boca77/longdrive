/** The roads on the island: in from the quay, round the coast, round the hill, and back out for the leap home. */
import type { Vec2 } from './district';
import { PIERS, QUAYS, ROOT } from './docks';
import { onStraight } from './plain';
import { attach, Road, type RoadPin } from './roads';

type Via = readonly (readonly [number, number])[];

/** Points given as metres along the line of the straight and to the south of it. */
const at = (via: Via): Vec2[] => via.map(([s, lat]) => onStraight(s, lat));

/** Where a road ends on a pier or a quay. */
const DOCK: RoadPin = { reach: 6, heightAt: () => ROOT };

export function addIsleRoads(roads: Road[]): void {
  /** Joins a road there is already, near a point, leaving it squarely. */
  const join = (host: Road, s: number, lat: number): { at: Vec2; pin: RoadPin; out: Vec2 } => {
    const p = onStraight(s, lat);
    const a = attach(host, p.x, p.z);
    return { at: a.at, pin: a.pin, out: { x: a.at.x + a.side.x * 24, z: a.at.z + a.side.z * 24 } };
  };
  const [, home] = PIERS;
  // East from the quay, north round the coast, and back to the road that leads out again.
  const loop: Via = [
    [5230, 0],
    [5310, -6],
    [5378, -34],
    [5418, -82],
    [5422, -132],
    [5384, -172],
    [5310, -194],
    [5170, -205],
    [5040, -198],
    [4965, -174],
    [4925, -132],
  ];
  // Laid first without its end, for the road back to start from.
  const quay = onStraight(QUAYS[0].back - 4, 0);
  const sketch = new Road('isola', 'country', 5.4, [quay, ...at(loop)], DOCK, FREE);
  const off = join(sketch, 5418, -100);
  const back = new Road(
    'ritorno',
    'country',
    5,
    [off.at, off.out, ...at([[5352, -74], [5300, -61], [5250, -60], [home.root, -60]])], // prettier-ignore
    off.pin,
    DOCK,
  );
  const end = join(back, 4912, -64);
  const coast = new Road('isola', 'country', 5.4, [quay, ...at(loop), end.out, end.at], DOCK, end.pin);
  roads.push(coast, back);
  // Round the south of the hill.
  const [a, b] = [join(coast, 5240, 4), join(coast, 4930, 4)];
  roads.push(
    new Road(
      'cala',
      'country',
      3.9,
      [
        a.at,
        a.out,
        ...at([[5256, 60], [5254, 108], [5210, 150], [5100, 166], [4992, 150], [4942, 104], [4931, 56]]), // prettier-ignore
        b.out,
        b.at,
      ],
      a.pin,
      b.pin,
    ),
  );
}

const FREE: RoadPin = { reach: -1, heightAt: () => ROOT };
