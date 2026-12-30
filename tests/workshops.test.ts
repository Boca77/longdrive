import { describe, expect, it } from 'vitest';
import { buildLanes } from '../src/life/lanes';
import { Router } from '../src/life/routes';
import { COURSES } from '../src/race/courses';
import { Track } from '../src/race/track';
import { Car, FIXED_DT } from '../src/vehicle/car';
import { CAR_IDS, type CarId, CARS } from '../src/vehicle/specs';
import { GARAGE, toWorld, workshopPose } from '../src/world/landmarks';
import { World } from '../src/world/world';

const world = World.create();
const { workshops } = world.sites;
const router = new Router(buildLanes(world));
const starts = COURSES.map((c) => new Track(c, router).at(12));

/** Seconds of gentle gas to the workbench, for those that take their time. */
const LONGER: Partial<Record<CarId, number>> = { cicala: 3.4, pulce: 3.6, lumaca: 3.8 };

describe('the workshops', () => {
  it('stand in every part of the map', () => {
    expect(workshops.map((w) => w.name.split(' ')[1])).toEqual([
      'Costa',
      'Centro',
      'Lido',
      'Colline',
      'Bosco',
      'Volo',
      'Isola',
      'Neve',
    ]);
  });

  it.each(workshops.map((w) => [w.name, w] as const))('%s is on level ground beside the road', (_, w) => {
    const p = w.place;
    const at = (x: number, z: number): number => {
      const q = toWorld(p, x, z);
      return world.terrain.height(q.x, q.z);
    };
    const floor = [];
    for (let x = GARAGE.left; x <= GARAGE.right; x += 1.1)
      for (let z = GARAGE.back; z <= 7; z += 1.2) floor.push(at(x, z));
    expect(Math.max(...floor) - Math.min(...floor)).toBeLessThan(1);
    // Doors that nothing sticks through.
    for (let x = GARAGE.left; x <= GARAGE.right; x += 1.1)
      expect(Math.abs(at(x, -1.4) - p.y)).toBeLessThan(0.45);
    // Not where a race wants people to stop as well.
    for (const s of starts) expect(Math.hypot(s.x - p.x, s.z - p.z)).toBeGreaterThan(45);
    // No road leads to the island.
    if (w.name !== 'Officina Isola') expect(router.route([starts[0]!, p])).not.toBeNull();
  });

  it.each(CAR_IDS)('let the %s in, out, and back on the road', (id) => {
    for (const { place } of workshops) {
      const car = new Car(CARS[id].spec);
      const pose = workshopPose(place);
      car.place(pose, world);
      const drive = (seconds: number, throttle: number, brake = 0): void => {
        for (let t = 0; t < seconds; t += FIXED_DT)
          car.step({ throttle, brake, steer: 0, handbrake: !throttle && !brake }, world);
      };
      drive(1.5, 0);
      // Stands where it was put, wedged into nothing.
      expect(Math.hypot(car.x - pose.x, car.z - pose.z)).toBeLessThan(0.5);
      // Into the bay, nose first, as far as the workbench.
      const door = toWorld(place, (GARAGE.door.x0 + GARAGE.door.x1) / 2, 5.5);
      car.place({ ...door, yaw: place.angle - Math.PI / 2 }, world);
      drive(LONGER[id] ?? 2.2, 0.35);
      drive(1.5, 0);
      const c = Math.cos(place.angle);
      const s = Math.sin(place.angle);
      const deep = -(car.x - place.x) * s + (car.z - place.z) * c;
      expect(deep, place.kind).toBeLessThan(-1);
      expect(deep).toBeGreaterThan(GARAGE.back);
    }
  });
});
