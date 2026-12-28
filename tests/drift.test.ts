import { describe, expect, it } from 'vitest';
import { Car, type CarInput, FIXED_DT } from '../src/vehicle/car';
import { coast, flat } from '../src/vehicle/proving';
import { CAR_IDS, CARS } from '../src/vehicle/specs';

const world = flat();
const fresh = (id: (typeof CAR_IDS)[number], drifty = false): Car => {
  const car = new Car(CARS[id].spec);
  car.place({ x: 0, z: 0, yaw: 0 }, world);
  car.drifty = drifty;
  return car;
};
/** Drives, and tells how far it turned, the most and least it was sideways, and how far it got from its start. */
const drive = (car: Car, seconds: number, input: Partial<CarInput>) => {
  const from = { x: car.x, z: car.z };
  const seen = { turned: 0, angle: 0, least: Infinity, away: 0 };
  for (let i = 0; i < seconds / FIXED_DT; i++) {
    car.step({ ...coast, ...input }, world);
    seen.turned += car.yawRate * FIXED_DT;
    seen.angle = Math.max(seen.angle, Math.abs(car.driftAngle));
    seen.least = Math.min(seen.least, Math.abs(car.driftAngle));
    seen.away = Math.max(seen.away, Math.hypot(car.x - from.x, car.z - from.z));
  }
  return seen;
};

describe.each(CAR_IDS)('sliding about in the %s', (id) => {
  it('does donuts after a pull at the handbrake, for as long as one likes, either way', () => {
    for (const steer of [1, -1]) {
      const car = fresh(id);
      drive(car, 0.8, { throttle: 1, steer, handbrake: true });
      const { turned, away } = drive(car, 8, { throttle: 1, steer });
      expect((turned * steer) / (2 * Math.PI)).toBeGreaterThan(2);
      // On the spot, more or less.
      expect(away).toBeLessThan(9);
      expect(car.wheels[2].slip).toBeGreaterThan(0.8);
      // And then it drives off as if nothing had been.
      drive(car, 3, { throttle: 0.5 });
      expect(car.donut).toBe(0);
      expect(Math.abs(car.driftAngle)).toBeLessThan(0.08);
      expect(car.forward).toBeGreaterThan(3);
    }
  });

  it('does none without being asked to', () => {
    const car = fresh(id);
    drive(car, 4, { throttle: 1, steer: 1 });
    expect(car.donut).toBe(0);
  });

  it('holds a slide in perma drift, swings over, and straightens up again', () => {
    const car = fresh(id, true);
    car.vx = 16;
    drive(car, 1.5, { throttle: 1, steer: 0.8 });
    const right = drive(car, 5, { throttle: 1, steer: 0.8 });
    expect(right.least).toBeGreaterThan(0.3);
    expect(right.angle).toBeLessThan(1.1);
    expect(right.turned).toBeGreaterThan(1);
    expect(car.speed).toBeGreaterThan(8);
    drive(car, 1.5, { throttle: 1, steer: -0.8 });
    expect(car.driftAngle).toBeGreaterThan(0.3);
    drive(car, 2, { throttle: 0.7 });
    expect(Math.abs(car.driftAngle)).toBeLessThan(0.1);
  });

  it('needs no handbrake for donuts in perma drift', () => {
    const { turned } = drive(fresh(id, true), 6, { throttle: 1, steer: 1 });
    expect(turned).toBeGreaterThan(8);
  });

  it('reverses briskly, straight, and round a corner without swapping ends', () => {
    const car = fresh(id);
    drive(car, 6, { brake: 1 });
    expect(car.forward).toBeLessThan(-6);
    expect(car.forward).toBeGreaterThan(-13.5);
    expect(car.z).toBeCloseTo(0, 6);
    let sideways = 0;
    for (let i = 0; i < 4 / FIXED_DT; i++) {
      car.step({ ...coast, brake: 1, steer: 1 }, world);
      sideways = Math.max(sideways, Math.abs(car.lateral / car.forward));
    }
    // The tail goes to the side one steers to.
    expect(car.yawRate).toBeLessThan(-0.1);
    expect(car.forward).toBeLessThan(-4);
    expect(sideways).toBeLessThan(0.5);
  });

  it('brakes on the gas while it rolls backwards', () => {
    const car = fresh(id);
    drive(car, 4, { brake: 1 });
    const v = -car.forward;
    drive(car, 0.5, { throttle: 1 });
    expect(car.braking || car.forward > -1).toBe(true);
    expect(-car.forward).toBeLessThan(v - 2);
    drive(car, 3, { throttle: 1 });
    expect(car.forward).toBeGreaterThan(4);
  });
});
