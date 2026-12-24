import { beforeAll, describe, expect, it } from 'vitest';
import { Car, FIXED_DT } from '../src/vehicle/car';
import { HOLD, JET, PROPLINER } from '../src/world/aircraft';
import { AIRFIELD, airfieldToWorld, BACK_TRACK, TAXIWAYS } from '../src/world/airfield';
import { circleContact } from '../src/world/colliders';
import { Land, landAt, type LandInfo } from '../src/world/land';
import { HEADING } from '../src/world/plain';
import { Surface } from '../src/world/surfaces';
import { type GroundSample, World } from '../src/world/world';

let world: World;
beforeAll(() => {
  world = World.create();
}, 60_000);

const sample: GroundSample = { y: 0, surface: Surface.Asphalt };

const blockers = (x: number, z: number, y: number, r: number): string[] => {
  const out: string[] = [];
  world.colliders.query(x, z, r, (c) => {
    if (c.y1 < y || c.y0 > y + 1.5) return;
    if (circleContact(c, x, z, r)) out.push(`${x.toFixed(1)},${z.toFixed(1)}`);
  });
  return out;
};

describe('the airfield', () => {
  const field = AIRFIELD;
  const wheels = { throttle: 0, brake: 0, steer: 0, handbrake: false };

  it('is paved level with the runway, with the ground just below it everywhere', () => {
    const wrong: string[] = [];
    let paved = 0;
    for (let x = -470; x < 300; x += 3) {
      for (let z = -100; z < 86; z += 3) {
        const p = airfieldToWorld(x, z);
        if (world.terrain.paving.distance(p.x, p.z) > 0) continue;
        paved++;
        const level = world.terrain.paving.level(p.x, p.z);
        if (world.terrain.height(p.x, p.z) > level - 0.05) wrong.push(`ground ${x},${z}`);
        const g = world.ground(p.x, level + 0.5, p.z, sample);
        if (g.surface !== Surface.Asphalt || Math.abs(g.y - level) > 0.05) {
          if (world.terrain.paving.hold(p.x, level + 2, p.z) === null) wrong.push(`paving ${x},${z}`);
        }
      }
    }
    expect(paved * 9).toBeGreaterThan(55000);
    expect(wrong).toEqual([]);
  });

  it('leaves the taxiways and the way along the front of the apron free', () => {
    const hit: string[] = [];
    const clear = (x: number, z: number): void => {
      const p = airfieldToWorld(x, z);
      if (blockers(p.x, p.z, world.terrain.paving.level(p.x, p.z) + 0.3, 3).length) hit.push(`${x},${z}`);
    };
    for (const x of TAXIWAYS) for (let z = 33; z < 84; z += 2) clear(x, z);
    for (let x = -190; x < 186; x += 2) clear(x, 33);
    for (let x: number = BACK_TRACK.from; x < BACK_TRACK.to; x += 2) clear(x, BACK_TRACK.z);
    // And in from the road over the lagoon.
    for (let x = 190; x < 250; x += 2) clear(x, -16);
    expect(hit).toEqual([]);
  });

  it('has nothing tall beside the taxiways for a wing to catch on', () => {
    const near = world.scatter.trees.filter(
      (t) => t.kind !== 'bush' && world.terrain.paving.distance(t.x, t.z) < 6,
    );
    expect(near).toEqual([]);
  });

  it('lets a car up the ramp into the freighter, and out again', () => {
    const { x, z, angle } = field.freighter;
    const on = (u: number): { x: number; z: number } =>
      airfieldToWorld(x + u * Math.cos(angle), z + u * Math.sin(angle));
    const car = new Car();
    car.place({ ...on(-24), yaw: HEADING + angle }, world);
    const floor = car.y;
    let hits = 0;
    const along = (): number => {
      const o = on(0);
      return (car.x - o.x) * Math.cos(HEADING + angle) + (car.z - o.z) * Math.sin(HEADING + angle);
    };
    for (let i = 0; i < 12 / FIXED_DT && along() < 2; i++) {
      car.step({ ...wheels, throttle: car.speed < 4 ? 0.6 : 0 }, world);
      if (car.takeImpact() > 0.5) hits++;
    }
    for (let i = 0; i < 2 / FIXED_DT; i++) car.step({ ...wheels, brake: car.speed > 0.2 ? 1 : 0, handbrake: true }, world); // prettier-ignore
    expect(along()).toBeGreaterThan(1.5);
    expect(car.y - floor).toBeGreaterThan(HOLD.floor - 0.15);
    expect(world.ceiling(car.x, car.y, car.z)).toBeLessThan(car.y + 5);
    for (let i = 0; i < 20 / FIXED_DT && along() > -20; i++) car.step({ ...wheels, brake: 0.5 }, world);
    expect(along()).toBeLessThan(-19);
    expect(Math.abs(car.y - floor)).toBeLessThan(0.1);
    expect(hits).toBe(0);
  });

  it('has room for a car under the bodies of the airliners, but not through their wheels', () => {
    for (const { at, plane } of [
      { at: field.liner, plane: JET },
      { at: field.propliner, plane: PROPLINER },
    ]) {
      const on = (u: number, v: number): string[] => {
        const p = airfieldToWorld(
          at.x + u * Math.cos(at.angle) - v * Math.sin(at.angle),
          at.z + u * Math.sin(at.angle) + v * Math.cos(at.angle),
        );
        // As high as the car reaches, from as low.
        const y = world.terrain.paving.level(p.x, p.z) + 0.5;
        const out: string[] = [];
        world.colliders.query(p.x, p.z, 0.9, (c) => {
          if (y <= c.y1 && y + 1.2 >= c.y0 && circleContact(c, p.x, p.z, 0.9)) out.push(`${u},${v}`);
        });
        return out;
      };
      expect(on(6, 0)).toEqual([]);
      expect(on(plane.gear.nose, 0)).not.toEqual([]);
      for (const side of [-1, 1]) expect(on(plane.gear.x, side * plane.gear.z)).not.toEqual([]);
    }
  });

  it('lies among fields and open grass', () => {
    const info: LandInfo = { land: Land.Meadow, edge: 0, fu: 0, fv: 0, id: 0 };
    const count = new Map<Land, number>();
    for (let x = 380; x < 1500; x += 10) {
      for (let z = 660; z < 1300; z += 10) {
        const { land } = landAt(x, z, info);
        count.set(land, (count.get(land) ?? 0) + 1);
      }
    }
    expect(count.get(Land.Plain)! / 100).toBeGreaterThan(20);
    for (const crop of [Land.Lavender, Land.Sunflowers, Land.Wheat, Land.Poppies]) {
      expect(count.get(crop)! / 100, `${crop}`).toBeGreaterThan(0.9);
    }
  });
});
