import { beforeAll, describe, expect, it } from 'vitest';
import { Car, FIXED_DT } from '../src/vehicle/car';
import { CARS, type CarId } from '../src/vehicle/specs';
import { circleContact } from '../src/world/colliders';
import { type Pier, onPier, onQuay, PIERS, quayLength, QUAYS, runUp } from '../src/world/docks';
import { isleDistance } from '../src/world/isle';
import { offshore } from '../src/world/nature';
import { HEADING, onStraight } from '../src/world/plain';
import { World } from '../src/world/world';

let world: World;
beforeAll(() => {
  world = World.create();
}, 90_000);

const go = { throttle: 1, brake: 0, steer: 0, handbrake: false };

/** Drives on from where the car is until it is wet, or has come down from a leap and rolled on for a second. */
function leap(car: Car): { wet: boolean; left: number; knock: number } {
  let [left, air, down, knock] = [0, 0, 0, 0];
  for (let t = 0; t < 70 && down < 1; t += FIXED_DT) {
    car.step(go, world);
    knock = Math.max(knock, car.takeImpact());
    if (car.grounded) {
      if (air > 0.4) down += FIXED_DT;
      else left = car.speed;
    } else air += FIXED_DT;
    if (world.outOfBounds(car.x, car.y, car.z)) return { wet: true, left, knock };
  }
  expect(down).toBeGreaterThan(0.9);
  return { wet: false, left, knock };
}

/** As {@link leap}, already at a speed some way along a pier. */
function fling(id: CarId, pier: Pier, speed: number, off = 0): ReturnType<typeof leap> {
  const car = new Car(CARS[id].spec);
  const yaw = HEADING + (pier.dir < 0 ? Math.PI : 0);
  car.place({ ...onPier(pier, 60, off), yaw, y: 20 }, world);
  car.vx = Math.cos(yaw) * speed;
  car.vz = Math.sin(yaw) * speed;
  return leap(car);
}

describe('the leap', () => {
  it.each(['rondine', 'toro', 'saetta'] as const)('carries a %s over from a standing start', (id) => {
    for (const pier of PIERS) {
      const car = new Car(CARS[id].spec);
      // Landing does no harm either.
      car.crash = true;
      car.place(runUp(pier), world);
      const { wet, left, knock } = leap(car);
      expect(wet).toBe(false);
      expect(left).toBeGreaterThan(pier.needs);
      expect(knock).toBe(0);
      expect(isleDistance(car.x, car.z) < 0).toBe(pier.dir > 0);
    }
  });

  it('takes the speed it says it does', () => {
    for (const pier of PIERS) {
      for (const off of [-3, 0, 3]) {
        const over = fling('saetta', pier, pier.needs + 1.5, off);
        expect(over).toMatchObject({ wet: false, knock: 0 });
      }
    }
    // Slower than that and it ends in the water, or against the wall of the quay and then in the water.
    for (const speed of [25, 32, 38, 44]) {
      const { wet, left } = fling('rondine', PIERS[0], speed);
      expect(wet).toBe(true);
      expect(left).toBeLessThan(PIERS[0].needs);
    }
  });

  it('can be made going home in all but the slowest cars', () => {
    for (const id of ['cicala', 'mulo', 'colosso'] as const) {
      const car = new Car(CARS[id].spec);
      car.place(runUp(PIERS[1]), world);
      expect(leap(car).wet).toBe(false);
    }
  });
});

describe('the island', () => {
  it('can only be reached over water', () => {
    for (let lat = -400; lat <= 400; lat += 10) {
      const wet = Array.from({ length: 60 }, (_, i) => onStraight(4600 + i * 3, lat)).some(
        (p) => world.terrain.height(p.x, p.z) < -3,
      );
      expect(wet).toBe(true);
    }
  });

  it('has its roads on dry land, joined to one another', () => {
    for (const id of ['isola', 'ritorno', 'cala', 'lanterna']) {
      const road = world.road(id);
      expect(road.quiet).toBe(true);
      expect(road.fill.every((f) => f === 1)).toBe(true);
      for (let i = 0; i < road.n; i++) {
        expect(isleDistance(road.x[i]!, road.z[i]!)).toBeLessThan(-20);
        const p = road.at(i);
        const under = world.ground(p.x, p.y + 0.5, p.z, { y: 0, surface: 0 });
        expect(Math.abs(under.y - p.y)).toBeLessThan(0.12);
      }
    }
  });

  it('leaves the docks and the way off them free', () => {
    const clear = (x: number, z: number, y: number): void => {
      world.colliders.query(x, z, 1.2, (c) => {
        if (c.y1 > y + 0.2 && c.y0 < y + 1.2 && circleContact(c, x, z, 1.2))
          throw new Error(`Something stands at ${x},${z}`);
      });
    };
    for (const p of PIERS) {
      for (let u = 1; u < p.long; u += 3) {
        for (const v of [-3, 0, 3]) {
          const at = onPier(p, u, v);
          clear(at.x, at.z, world.ground(at.x, 50, at.z, { y: 0, surface: 0 }).y);
        }
      }
    }
    for (const q of QUAYS) {
      for (let u = quayLength(q) - 3; u > -90; u -= 3) {
        for (const v of [-10, -5, 0, 5, 10]) {
          const at = onQuay(q, u, v);
          clear(at.x, at.z, world.ground(at.x, 50, at.z, { y: 0, surface: 0 }).y);
        }
      }
    }
  });

  it('lets nothing grow up through the docks', () => {
    const spots = [
      ...PIERS.flatMap((p) => Array.from({ length: 40 }, (_, u) => onPier(p, u, (u % 9) - 4))),
      ...QUAYS.flatMap((q) => Array.from({ length: 80 }, (_, u) => onQuay(q, u, (u % 41) - 20))),
    ];
    for (const { x, z } of spots) {
      const { tall, tuft, flower } = world.paint.sample(x, z);
      expect(Math.max(tall, tuft, flower)).toBeLessThan(0.05);
    }
  });

  it('has trees and houses, none of them in the sea or beyond the edge of the map', () => {
    const here = <T extends { x: number; z: number }>(all: readonly T[]): T[] =>
      all.filter((t) => isleDistance(t.x, t.z) < 40);
    expect(here(world.scatter.trees).length).toBeGreaterThan(250);
    expect(here(world.scatter.farms).length).toBeGreaterThan(3);
    for (const t of [...here(world.scatter.trees), ...here(world.scatter.farms)]) {
      expect(offshore(t.x, t.z)).toBeLessThan(0);
    }
    expect(world.scatter.trees.every((t) => t.x < 1664 || t.z > 640)).toBe(true);
  });
});
