import { beforeAll, describe, expect, it } from 'vitest';
import { People } from '../src/life/people';
import { type Driver, Traffic, type Vehicle, type VehicleKind, WRECKED } from '../src/life/traffic';
import { BURNING, Car, type CarInput, FIXED_DT } from '../src/vehicle/car';
import { CAR_IDS, type CarId, CARS } from '../src/vehicle/specs';
import { type Knock, Tumbling } from '../src/vehicle/tumble';
import { boxCollider } from '../src/world/colliders';
import { Surface } from '../src/world/surfaces';
import { type DrivingWorld, World } from '../src/world/world';
import { coast, flat } from '../src/vehicle/proving';

const at = (world: DrivingWorld, id: CarId, speed: number, crash = true): Car => {
  const car = new Car(CARS[id].spec);
  car.crash = crash;
  car.place({ x: 0, z: 0, yaw: 0 }, world);
  car.vx = speed;
  return car;
};
/** A plain with a wall across it. */
const walled = (angle: number, high = 5): DrivingWorld => {
  const world = flat();
  world.colliders.add(boxCollider(30, 0, 0.5, 60, angle, -1, high));
  return world;
};
/** Watches a car until it is over, one way or another. */
function watch(car: Car, world: DrivingWorld, seconds = 14) {
  const seen = { tumbled: 0, least: 1, hit: 0, high: 0 };
  for (let t = 0; t < seconds && !car.stranded; t += FIXED_DT) {
    car.step(coast, world);
    if (car.tumbling) seen.tumbled += FIXED_DT;
    seen.least = Math.min(seen.least, Math.cos(car.pitch) * Math.cos(car.roll));
    seen.hit = Math.max(seen.hit, car.takeImpact());
    seen.high = Math.max(seen.high, car.y);
    for (const v of [car.x, car.y, car.z, car.yaw, car.pitch, car.roll])
      expect(Number.isFinite(v)).toBe(true);
  }
  return seen;
}

describe('a crash', () => {
  it('only stops the car as long as it is switched off', () => {
    for (const id of CAR_IDS) {
      const world = walled(0.78);
      const { tumbled, least } = watch(at(world, id, 40, false), world, 5);
      expect(tumbled).toBe(0);
      expect(least).toBeGreaterThan(0.7);
    }
  });

  it('changes nothing about driving until something is hit', () => {
    const lap = (crash: boolean): number[] => {
      const world = flat(Surface.Asphalt, (x, z) => Math.sin(x * 0.05) * 0.8 + Math.cos(z * 0.04) * 0.6);
      const car = at(world, 'rondine', 0, crash);
      for (let i = 0; i < 40 / FIXED_DT; i++) {
        const input: CarInput = {
          throttle: i % 900 < 700 ? 1 : 0,
          brake: i % 900 > 800 ? 1 : 0,
          steer: Math.sin(i * 0.004),
          handbrake: i % 1500 > 1400,
        };
        car.step(input, world);
      }
      return [car.x, car.y, car.z, car.yaw, car.vx, car.vz];
    };
    expect(lap(true)).toEqual(lap(false));
  });

  it('is the end of the car if it is bad enough, or one too many', () => {
    for (const id of CAR_IDS) {
      const after = (speed: number): string[] => {
        const world = walled(0);
        const car = at(world, id, speed);
        const news: string[] = [];
        for (let t = 0; t < 4; t += FIXED_DT) {
          car.step(coast, world);
          news.push(car.suffer(car.takeImpact()) ?? '');
        }
        return news.filter(Boolean);
      };
      expect(after(12)).toEqual([]);
      expect(after(25)).toEqual(['struggling']);
      expect(after(50)[0]).toBe('gone');
    }
    const car = at(flat(), 'rondine', 0);
    expect([1, 14, 14, 14, 14].map((hit) => car.suffer(hit))).toEqual([
      null,
      null,
      'struggling',
      'burning',
      'gone',
    ]);
    expect(BURNING).toBeLessThan(car.wear);
  });

  it('throws the car up when it blows up, and leaves it lying to be fetched', () => {
    for (const id of CAR_IDS) {
      for (const side of [-1, 1]) {
        const world = flat();
        const car = at(world, id, 20);
        car.step(coast, world);
        const rest = car.y;
        car.blast(side);
        const { high, tumbled } = watch(car, world);
        expect(high - rest).toBeGreaterThan(1);
        expect(high - rest).toBeLessThan(6);
        expect(tumbled).toBeGreaterThan(0.5);
        expect(car.speed).toBeLessThan(12);
      }
    }
  });

  it('leaves the car on its wheels after a bump', () => {
    for (const id of CAR_IDS) {
      const world = walled(0);
      const { tumbled, hit } = watch(at(world, id, 8), world, 5);
      expect(hit).toBeGreaterThan(4);
      expect(tumbled).toBe(0);
    }
  });

  it('throws the car about at speed, and is over within a few seconds', () => {
    let over = 0;
    for (const id of CAR_IDS) {
      for (const speed of [20, 32, 55]) {
        const world = walled(0.78);
        const car = at(world, id, speed);
        const { tumbled, least, high } = watch(car, world);
        expect(tumbled).toBeGreaterThan(0.2);
        expect(high).toBeLessThan(9);
        // Lying there to be picked up, or back on its wheels.
        if (!car.stranded) expect(car.tumbling).toBe(false);
        if (least < 0) over++;
      }
    }
    expect(over).toBeGreaterThan(5);
    // Not every time, though.
    expect(over).toBeLessThan(CAR_IDS.length * 3);
  });

  it('is worse the faster it was', () => {
    const lift = [12, 20, 30].map((v) => {
      const world = walled(0);
      return watch(at(world, 'rondine', v), world).least;
    });
    expect(lift[0]).toBeGreaterThan(lift[1]!);
    expect(lift[1]).toBeGreaterThan(lift[2]!);
  });

  it('tells where the bodywork hit the ground', () => {
    const world = flat();
    const car = at(world, 'mulo', 0);
    car.y += 4;
    car.roll = 2.6;
    car.vx = 12;
    let roof = false;
    for (let t = 0; t < 8 && !car.stranded; t += FIXED_DT) {
      car.step(coast, world);
      if (car.takeImpact() > 2.5) roof ||= car.knock.nh < -0.5 && car.knock.h > 1;
    }
    expect(roof).toBe(true);
  });

  it('ends once the car is placed somewhere', () => {
    const world = walled(0.78);
    const car = at(world, 'mulo', 34);
    for (let t = 0; t < 1.5; t += FIXED_DT) car.step(coast, world);
    expect(car.tumbling).toBe(true);
    car.place({ x: -50, z: 0, yaw: 1 }, world);
    expect(car.tumbling).toBe(false);
    for (let t = 0; t < 2; t += FIXED_DT) car.step({ ...coast, throttle: 1 }, world);
    expect(car.forward).toBeGreaterThan(4);
  });
});

describe('a tumbling body', () => {
  it('never gains by it, and comes to rest whichever way up and however steep', () => {
    for (const slope of [0, 0.08, 0.2]) {
      for (const roll of [0, 0.9, 1.6, 3.1]) {
        const world = flat(Surface.Asphalt, (x) => x * slope);
        const knocks: Knock[] = [];
        const { spec } = CARS.rondine;
        const body = new Tumbling(
          {
            mass: spec.mass,
            inertia: [spec.rollInertia, spec.yawInertia, spec.pitchInertia],
            cg: spec.cgHeight,
            axles: [spec.front, -spec.rear],
            track: spec.halfTrack,
            long: 1.9,
            wide: 0.8,
            top: spec.top,
            offsets: spec.collisionOffsets,
            radius: spec.collisionRadius,
          },
          (_, k) => knocks.push(k),
        );
        body.start({ x: 0, y: 1.6, z: 0 }, 0.2, 0.3, 0, roll);
        body.v.x = 14;
        body.w.x = 3;
        const energy = (): number =>
          0.5 * body.speed ** 2 + 9.81 * body.at.y + 0.5 * (spec.yawInertia / spec.mass) * body.spin ** 2;
        const start = energy();
        let t = 0;
        for (; t < 15 && body.still < 1; t += FIXED_DT) {
          body.step(world, FIXED_DT);
          expect(energy()).toBeLessThan(start * 1.02);
        }
        expect(t, `${slope} ${roll}`).toBeLessThan(14);
        expect(knocks.every((k) => Object.values(k).every(Number.isFinite))).toBe(true);
      }
    }
  });
});

describe('traffic', () => {
  let world: World;
  let traffic: Traffic;
  beforeAll(() => {
    world = World.create();
  }, 90_000);

  /** Somebody of a kind waiting on a main road, and a car that runs into them from behind. */
  function shunt(kind: VehicleKind, speed: number, crash = true): { v: Vehicle; car: Car; most: number } {
    traffic = new Traffic(world, 5);
    traffic.setCrash(crash);
    const lane = traffic.lanes.filter((l) => l.kind === 'highway').sort((a, b) => b.length - a.length)[0]!;
    const p = lane.pose(lane.length * 0.4, 0, { x: 0, y: 0, z: 0, yaw: 0 });
    let v: Vehicle | undefined;
    for (let k = 0; k < 80 && !v; k++) {
      traffic.populate({ ...p, vx: 0, vz: 0 });
      v = traffic.vehicles.find((o) => o.kind === kind);
    }
    expect(v).toBeDefined();
    const o = v!;
    traffic.vehicles.length = 0;
    traffic.vehicles.push(o);
    o.v = o.vx = o.vz = 0;
    o.dazed = 3;
    const car = new Car();
    car.crash = crash;
    const [c, s] = [Math.cos(o.yaw), Math.sin(o.yaw)];
    car.place({ x: o.x - c * 9, z: o.z - s * 9, y: o.y + 1, yaw: o.yaw }, world);
    car.vx = c * speed;
    car.vz = s * speed;
    let most = 0;
    for (let i = 0; i < 9 / FIXED_DT; i++) {
      if (!car.stranded) car.step({ ...coast, brake: i > 100 ? 1 : 0, handbrake: i > 100 }, world);
      if (i % 4 === 0) traffic.update(FIXED_DT * 4, car);
      if (o.loose) most++;
    }
    return { v: o, car, most };
  }

  it('is only pushed aside as long as crashes are switched off', () => {
    const { v, most } = shunt('hatch', 25, false);
    expect(most).toBe(0);
    expect(v.harm).toBe(0);
    expect(v.blows).toHaveLength(0);
  });

  it('is sent flying by a hard knock, and stays where it ends up', () => {
    const { v } = shunt('hatch', 32);
    expect(v.harm).toBeGreaterThan(WRECKED);
    expect(v.blows.length).toBeGreaterThan(0);
    expect(v.loose?.still).toBeGreaterThan(1);
    expect(v.y - world.ground(v.x, v.y + 2, v.z, { y: 0, surface: 0 }).y).toBeGreaterThan(-0.4);
    expect(traffic.crashes.length).toBeGreaterThan(0);
    // Tidied up once crashes are switched off.
    traffic.setCrash(false);
    expect(traffic.vehicles).not.toContain(v);
    expect(traffic.vehicles.some((o) => o.loose || o.crash)).toBe(false);
  });

  it('drives on after a light one', () => {
    const { v, most } = shunt('hatch', 9);
    expect(most).toBeGreaterThan(0);
    expect(v.loose).toBeNull();
    expect(v.harm).toBeGreaterThan(0);
    expect(v.harm).toBeLessThan(WRECKED);
    expect(v.hx).toBeCloseTo(v.spec.length / 2);
  });

  it('never throws anybody off a scooter', () => {
    const { v, most } = shunt('scooter', 30);
    expect(most).toBe(0);
    expect(v.loose).toBeNull();
    expect(v.roll).toBeLessThan(0.7);
  });

  it('is nothing for people to stand in the way of', () => {
    const people = new People(world);
    const p = people.all.find((o) => o.path && o.act !== 'sit')!;
    const car: Driver = { x: p.x + 90, y: p.y, z: p.z, yaw: 0, vx: 0, vz: 0 };
    const wreck: Driver = { x: p.x - 24, y: p.y, z: p.z, yaw: 0, vx: 12, vz: 0 };
    let scared = 0;
    for (let i = 0; i < 90; i++) {
      wreck.x += wreck.vx / 30;
      people.update(1 / 30, car, 0, [wreck]);
      scared = Math.max(scared, p.fear);
      const [f, r] = [Math.abs(p.x - wreck.x), Math.abs(p.z - wreck.z)];
      expect(f < 1.9 && r < 0.75).toBe(false);
    }
    expect(scared).toBeGreaterThan(0);
  });
});
