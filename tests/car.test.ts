import { describe, expect, it } from 'vitest';
import { Car, type CarInput, FIXED_DT } from '../src/vehicle/car';
import { Cruise } from '../src/vehicle/cruise';
import { boxCollider } from '../src/world/colliders';
import { Surface } from '../src/world/surfaces';
import type { DrivingWorld } from '../src/world/world';
import { coast, flat } from '../src/vehicle/proving';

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

  it('knows when it is hung up at an angle, but not when it is parked or in flight', () => {
    // A deck that ends under its right-hand wheels, with something to hold it there.
    const ledge = flat(Surface.Asphalt, (_x, z) => (z > 0.3 ? -20 : 0));
    const car = fresh(flat());
    for (let i = 0; i < 360; i++) {
      car.x = car.z = car.vx = car.vz = 0;
      car.step(coast, ledge);
    }
    expect(car.stranded).toBe(true);
    car.place({ x: 0, z: -5, yaw: 0 }, ledge);
    expect(car.stranded).toBe(false);
    drive(car, flat(), 3, {});
    expect(car.stranded).toBe(false);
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

describe('Grip in bad weather', () => {
  it('takes longer to stop on a slippery road', () => {
    const stop = (traction: number): number => {
      const world = flat();
      const car = fresh(world);
      drive(car, world, 6, { throttle: 1 });
      car.traction = traction;
      const from = car.x;
      drive(car, world, 12, { brake: 1 });
      return car.x - from;
    };
    expect(stop(0.68)).toBeGreaterThan(stop(1) * 1.15);
  });
});

describe('Cruise control', () => {
  const MPH = 1 / 2.23694;
  const ride = (
    car: Car,
    cruise: Cruise,
    world: DrivingWorld,
    seconds: number,
    input: Partial<CarInput> = {},
  ): void => {
    for (let i = 0; i < seconds / FIXED_DT; i++) {
      const full = { ...coast, ...input };
      cruise.drive(full, car.forward, FIXED_DT);
      car.step(full, world);
    }
  };

  it('holds any speed it is set to, uphill too', () => {
    for (const mph of [12, 45]) {
      for (const slope of [0, 0.05]) {
        const world = flat(Surface.Asphalt, (x) => x * slope);
        const car = fresh(world);
        while (car.forward < mph * MPH) drive(car, world, 0.05, { throttle: 1 });
        const cruise = new Cruise();
        cruise.toggle(mph * MPH, MPH);
        ride(car, cruise, world, 15);
        expect(car.forward / MPH).toBeGreaterThan(mph - 1);
        expect(car.forward / MPH).toBeLessThan(mph + 1);
      }
    }
  });

  it('pulls away to its lowest speed from a standstill', () => {
    const world = flat();
    const car = fresh(world);
    const cruise = new Cruise();
    cruise.toggle(0, MPH);
    ride(car, cruise, world, 10);
    expect(car.forward / MPH).toBeGreaterThan(4);
    expect(car.forward / MPH).toBeLessThan(6);
  });

  it('gives way to the brake, the handbrake and the gas', () => {
    for (const input of [{ brake: 1 }, { handbrake: true }, { throttle: 0.6 }]) {
      const cruise = new Cruise();
      cruise.toggle(20, MPH);
      expect(cruise.drive({ ...coast }, 20, FIXED_DT)).toBe(false);
      expect(cruise.drive({ ...coast, ...input }, 20, FIXED_DT)).toBe(true);
      expect(cruise.target).toBeNull();
    }
  });

  it('takes over from a foot already on the gas, which only counts once pressed anew', () => {
    const cruise = new Cruise();
    cruise.toggle(20, MPH);
    const foot = { ...coast, throttle: 1 };
    expect(cruise.drive(foot, 20, FIXED_DT)).toBe(false);
    expect(foot.throttle).toBeLessThan(0.5);
    cruise.drive({ ...coast }, 20, FIXED_DT);
    expect(cruise.drive({ ...coast, throttle: 1 }, 20, FIXED_DT)).toBe(true);
  });

  it('changes by one at a tap and by fives when held', () => {
    const cruise = new Cruise();
    const set = (): number => Math.round(cruise.target! / MPH);
    cruise.toggle(42 * MPH, MPH);
    cruise.adjust(1, MPH, 0.02);
    cruise.adjust(0, MPH, 0.02);
    expect(set()).toBe(43);
    for (let t = 0; t < 0.7; t += 0.02) cruise.adjust(1, MPH, 0.02);
    expect(set()).toBe(50);
    cruise.adjust(0, MPH, 0.02);
    for (let t = 0; t < 9; t += 0.02) cruise.adjust(-1, MPH, 0.02);
    expect(set()).toBe(5);
  });
});
