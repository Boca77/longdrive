/**
 * The roads on the plain: one from the city that ends in a dead straight, the old runway it carries on
 * as, and the side roads that cross the lagoon to it. All of them are free of traffic.
 */
import type { Vec2 } from './district';
import { onStraight, RUNWAY_FROM, STRAIGHT } from './plain';
import { attach, Road, type RoadPin } from './roads';

/** Half the width of the straight, and of the runway. */
const HALF = 6.2;
const RUNWAY_HALF = 15;
/** Radius of the bend that leads on to the straight. */
const BEND = 225;

type Via = readonly (readonly [number, number])[];

/** A free end, at whatever height the ground has. */
const FREE: RoadPin = { reach: -1, heightAt: () => 6.5 };

/** Adds the roads of the plain to those there are. */
export function addSpit(roads: Road[]): void {
  const find = (id: string): Road => roads.find((r) => r.id === id)!;
  const line = (from: number, to: number): Vec2[] => {
    const n = Math.max(1, Math.round((to - from) / 60));
    return Array.from({ length: n + 1 }, (_, i) => onStraight(from + ((to - from) * i) / n));
  };
  const total = Math.hypot(STRAIGHT.x1 - STRAIGHT.x0, STRAIGHT.z1 - STRAIGHT.z0);
  const runway = new Road('pista', 'runway', RUNWAY_HALF, line(RUNWAY_FROM, total), FREE, FREE);

  // South down the neck, left round one long bend, and then nothing but straight on.
  const from = attach(find('riviera'), -3205, 400);
  const heading = Math.atan2(STRAIGHT.z1 - STRAIGHT.z0, STRAIGHT.x1 - STRAIGHT.x0);
  const middle = onStraight(0, -BEND);
  const bend = Array.from({ length: 9 }, (_, i): Vec2 => {
    const a = Math.PI + ((heading + Math.PI / 2 - Math.PI) * i) / 9;
    return { x: middle.x + BEND * Math.cos(a), z: middle.z + BEND * Math.sin(a) };
  });
  const start = bend[0]!;
  const straight = new Road(
    'rettilineo',
    'straight',
    HALF,
    [
      from.at,
      { x: from.at.x + from.side.x * 40, z: from.at.z + from.side.z * 40 },
      { x: -3232, z: 500 },
      { x: -3262, z: 590 },
      { x: start.x, z: start.z - 60 },
      ...bend,
      ...line(0, RUNWAY_FROM),
    ],
    from.pin,
    { reach: 12, heightAt: (): number => runway.y[0]! },
  );
  roads.push(straight, runway);

  /** From a road on the mainland to a place `s` metres along the straight, by way of some points. */
  const side = (id: string, host: string, x: number, z: number, via: Via, s: number): void => {
    const a = attach(find(host), x, z);
    const near = onStraight(s, -20);
    const b = attach(s > RUNWAY_FROM ? runway : straight, near.x, near.z);
    const out = (e: typeof a, d: number): Vec2 => ({ x: e.at.x + e.side.x * d, z: e.at.z + e.side.z * d });
    const middle = via.map(([px, pz]): Vec2 => ({ x: px, z: pz }));
    roads.push(new Road(id, 'country', 3.9, [a.at, out(a, 34), ...middle, out(b, 46), b.at], a.pin, b.pin));
  };
  // From the lido, by the salt pans.
  side(
    'saline',
    'riviera',
    -2170,
    380,
    [
      [-2176, 480],
      [-2206, 620],
      [-2212, 760],
      [-2176, 880],
    ],
    900,
  );
  side(
    'laguna',
    'riviera',
    -905,
    450,
    [
      [-916, 540],
      [-948, 660],
      [-944, 800],
      [-898, 920],
    ],
    2170,
  );
  // Past the lighthouse.
  side(
    'faro',
    'highway',
    -128,
    450,
    [
      [-132, 520],
      [-112, 640],
      [-64, 780],
      [-44, 920],
    ],
    3010,
  );
  // The long bridge from the coast road to the airfield.
  side(
    'aeroporto',
    'highway',
    505,
    450,
    [
      [522, 510],
      [580, 610],
      [690, 710],
      [800, 800],
      [866, 900],
    ],
    3950,
  );
}
