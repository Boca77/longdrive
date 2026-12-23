import { describe, expect, it } from 'vitest';
import { Car, type CarInput, FIXED_DT } from '../src/vehicle/car';
import { boxCollider, ColliderGrid } from '../src/world/colliders';
import { Surface } from '../src/world/surfaces';
import type { DrivingWorld } from '../src/world/world';

const flat = (surface: Surface = Surface.Asphalt, height: (x: number, z: number) => number = () => 0) => {
  const colliders = new ColliderGrid();
  const world: DrivingWorld = {
    colliders,
    movers: [],
    ground(x, _y, z, out) {
      out.y = height(x, z);
      out.surface = surface;
      return out;
    },
  };
  return world;
};

const coast: CarInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const drive = (car: Car, world: DrivingWorld, seconds: number, input: Partial<CarInput>): void => {
  const full = { ...coast, ...input };
  for (let i = 0; i < seconds / FIXED_DT; i++) car.step(full, world);
};
const fresh = (world: DrivingWorld): Car => {
  const car = new Car();
  car.place({ x: 0, z: 0, yaw: 0 }, world);
  return car;
};

describe('Car', () => {
  it('sits still when untouched, even on a slope', () => {
    for (const world of [flat(), flat(Surface.Asphalt, (x) => x * 0.06)]) {
      const car = fresh(world);
      drive(car, world, 5, {});
      expect(Math.hypot(car.x, car.z)).toBeLessThan(0.6);
      expect(car.speed).toBeLessThan(0.1);
    }
  });

  it('accelerates briskly to 100 km/h and tops out below the limiter', () => {
    const world = flat();
    const car = fresh(world);
    let t = 0;
    while (car.speed < 100 / 3.6 && t < 20) {
      drive(car, world, 0.05, { throttle: 1 });
      t += 0.05;
    }
    expect(t).toBeGreaterThan(4);
    expect(t).toBeLessThan(9);
    drive(car, world, 50, { throttle: 1 });
    expect(car.speed * 3.6).toBeGreaterThan(170);
    expect(car.speed * 3.6).toBeLessThan(212);
  });

  it('stops from 100 km/h in a sensible distance without reversing past zero', () => {
    const world = flat();
    const car = fresh(world);
    car.vx = 100 / 3.6;
    const from = car.x;
    while (car.forward > 0.5 || car.x === from) drive(car, world, 0.05, { brake: 1 });
    expect(car.x - from).toBeGreaterThan(25);
    expect(car.x - from).toBeLessThan(60);
  });

  it('reverses when braking from a standstill, and drives off forwards again', () => {
    const world = flat();
    const car = fresh(world);
    drive(car, world, 2, { brake: 1 });
    expect(car.forward).toBeLessThan(-2);
    drive(car, world, 4, { throttle: 1 });
    expect(car.forward).toBeGreaterThan(5);
  });

  it('steers right for positive input and mirrors exactly', () => {
    const run = (steer: number): Car => {
      const world = flat();
      const car = fresh(world);
      drive(car, world, 3, { throttle: 0.6 });
      drive(car, world, 1, { throttle: 0.3, steer });
      return car;
    };
    const right = run(0.5);
    const left = run(-0.5);
    expect(right.z).toBeGreaterThan(1);
    expect(left.z).toBeCloseTo(-right.z, 6);
  });

  it('slides on the handbrake and recovers when released', () => {
    const world = flat();
    const car = fresh(world);
    car.vx = 20;
    drive(car, world, 0.3, { throttle: 0.4, steer: 0.8 });
    drive(car, world, 0.7, { steer: 1, handbrake: true });
    expect(Math.abs(car.driftAngle)).toBeGreaterThan(0.25);
    drive(car, world, 3, { throttle: 0.3 });
    expect(Math.abs(car.driftAngle)).toBeLessThan(0.08);
  });

  it('has less grip on a field than on tarmac', () => {
    const corner = (surface: Surface): number => {
      const world = flat(surface);
      const car = fresh(world);
      car.vx = 22;
      drive(car, world, 1.2, { steer: 1, throttle: 0.2 });
      return Math.abs(car.z);
    };
    expect(corner(Surface.Field)).toBeLessThan(corner(Surface.Asphalt) * 0.85);
  });

  it('never tunnels through a wall at top speed', () => {
    const world = flat();
    world.colliders.add(boxCollider(60, 0, 0.12, 30, 0, -1, 5));
    const car = fresh(world);
    car.vx = 58;
    drive(car, world, 3, { throttle: 1 });
    expect(car.x).toBeLessThan(60);
    expect(car.takeImpact()).toBeGreaterThan(20);
    expect(car.takeImpact()).toBe(0);
  });

  it('flies off a crest and lands upright', () => {
    const world = flat(Surface.Asphalt, (x) => (x > 40 && x < 60 ? (x - 40) * 0.16 : x >= 60 ? 0 : 0));
    const car = fresh(world);
    car.vx = 28;
    let airborne = false;
    for (let i = 0; i < 480; i++) {
      car.step({ ...coast, throttle: 0.5 }, world);
      airborne ||= !car.grounded;
    }
    expect(airborne).toBe(true);
    expect(car.grounded).toBe(true);
    expect(Math.abs(car.pitch)).toBeLessThan(0.1);
    expect(car.y).toBeCloseTo(0.315, 1);
  });

  it('stays finite under erratic input', () => {
    const world = flat(Surface.Cobble, (x, z) => Math.sin(x * 0.2) * 0.6 + Math.cos(z * 0.17) * 0.5);
    const car = fresh(world);
    for (let i = 0; i < 12000; i++) {
      car.step(
        {
          throttle: Math.sin(i * 0.013) > -0.3 ? 1 : 0,
          brake: Math.sin(i * 0.031) > 0.8 ? 1 : 0,
          steer: Math.sin(i * 0.007) > 0 ? 1 : -1,
          handbrake: Math.sin(i * 0.019) > 0.9,
        },
        world,
      );
    }
    for (const v of [car.x, car.y, car.z, car.yaw, car.pitch, car.roll, car.vx, car.vy, car.vz]) {
      expect(Number.isFinite(v)).toBe(true);
    }
    expect(Math.abs(car.y)).toBeLessThan(6);
  });
});
