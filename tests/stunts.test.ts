import { beforeEach, describe, expect, it } from 'vitest';
import { gapTo, sanitiseStunts, type StuntNews, Stunts } from '../src/game/stunts';
import { Car, type CarInput, FIXED_DT } from '../src/vehicle/car';
import { CAR_IDS, CARS } from '../src/vehicle/specs';
import { boxCollider, type Mover } from '../src/world/colliders';
import type { DrivingWorld } from '../src/world/world';
import { coast, flat } from '../src/vehicle/proving';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  globalThis.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  } as unknown as Storage;
});

const setOff = (world: DrivingWorld, speed: number, id: (typeof CAR_IDS)[number] = 'rondine'): Car => {
  const car = new Car(CARS[id].spec);
  car.place({ x: 0, z: 0, yaw: 0 }, world);
  car.vx = car.forward = speed;
  return car;
};

/** Drives for a while, sixty frames a second, and collects what is said about it. */
const watch = (
  stunts: Stunts,
  car: Car,
  world: DrivingWorld,
  seconds: number,
  input: Partial<CarInput> | ((t: number) => Partial<CarInput>) = {},
  movers: Mover[] = [],
): StuntNews[] => {
  const all: StuntNews[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    const now = { ...coast, ...(typeof input === 'function' ? input(t) : input) };
    for (let i = 0; i < 1 / 60 / FIXED_DT; i++) car.step(now, world);
    for (const m of movers) {
      m.x += m.vx / 60;
      m.z += m.vz / 60;
    }
    all.push(...stunts.update(1 / 60, car, now.handbrake, movers, car.takeImpact()));
  }
  return all;
};

const other = (x: number, z: number, vx: number): Mover => ({
  ...boxCollider(x, z, 2, 0.85, 0, 0, 1.4),
  vx,
  vz: 0,
  mass: 1000,
  struck: () => undefined,
});

describe('stunts', () => {
  it('has nothing to say about ordinary driving', () => {
    const world = flat();
    const car = setOff(world, 28);
    const input = (t: number) => ({ throttle: 0.4, steer: 0.5 * Math.sin(t) });
    // Somebody comes the other way in the other lane, and somebody is followed closely.
    const movers = [other(150, -3.6, -25), other(6, 0, 28)];
    movers[1]!.z = 40;
    expect(watch(new Stunts(), car, world, 12, input, movers)).toEqual([]);
  });

  it('measures a jump off a ledge, and pays out after a while', () => {
    const world = flat(undefined, (x) => (x < 30 ? 4 + x * 0.12 : 0));
    const stunts = new Stunts();
    const news = watch(stunts, setOff(world, 26), world, 9);
    expect(news.map((n) => n.type)).toEqual(['done', 'banked']);
    const [jump] = news;
    expect(jump).toMatchObject({ kind: 'jump', chain: 1 });
    expect(stunts.log.jump).toBeGreaterThan(20);
    expect(stunts.log.jump).toBeLessThan(60);
    expect(stunts.log.points).toBe(stunts.log.best);
    expect(new Stunts().log).toEqual(stunts.log);
  });

  it('pays for a hoop that is flown through, not for one that is driven through', () => {
    for (const [ledge, hoops] of [
      [4, 1],
      [0, 0],
    ] as const) {
      store.clear();
      const world = flat(undefined, (x) => (x < 30 && ledge ? ledge + x * 0.12 : 0));
      const stunts = new Stunts();
      const car = setOff(world, 26);
      watch(stunts, car, world, 1.6);
      expect(car.x).toBeGreaterThan(32);
      stunts.hoop();
      const news = watch(stunts, car, world, 7);
      expect(news.filter((n) => n.type === 'done' && n.kind === 'hoop').length).toBe(hoops);
      expect(stunts.log.hoop).toBe(hoops);
    }
  });

  it('knows a slide on the handbrake in every car', () => {
    for (const id of CAR_IDS) {
      const world = flat();
      const stunts = new Stunts();
      const car = setOff(world, 24, id);
      const news = watch(stunts, car, world, 8, (t) =>
        t < 0.9 ? { steer: 0.8, handbrake: true } : { steer: 0, throttle: 0.4 },
      );
      expect(news[0], id).toMatchObject({ type: 'done', kind: 'slide' });
    }
  });

  it('counts a gap that was only just enough, but not a scrape', () => {
    const world = flat();
    const pass = (z: number): StuntNews[] =>
      watch(new Stunts(), setOff(world, 22), world, 3, { throttle: 0.3 }, [other(60, z, -15)]);
    expect(pass(2.1)).toMatchObject([{ type: 'done', kind: 'near', chain: 1 }]);
    expect(pass(3.2)).toEqual([]);
    expect(pass(1.55)).toEqual([]);
    const car = setOff(world, 0);
    expect(gapTo(car, other(0, 0.85 + car.spec.collisionRadius + 1, 0))).toBeCloseTo(1, 5);
  });

  it('multiplies what comes in quick succession, and loses it in a crash', () => {
    const world = flat();
    const movers = [other(60, 2.1, -15), other(90, -2.1, -15)];
    const stunts = new Stunts();
    const car = setOff(world, 22);
    const news = watch(stunts, car, world, 3.5, { throttle: 0.3 }, movers);
    expect(news.map((n) => n.type === 'done' && n.chain)).toEqual([1, 2]);
    expect(stunts.update(1 / 60, car, false, movers, 9)).toEqual([{ type: 'lost' }]);
    expect(stunts.log.points).toBe(0);
    expect(stunts.log.near).toBe(2);
  });

  it('starts afresh from a damaged save', () => {
    const none = { points: 0, best: 0, jump: 0, slide: 0, near: 0, hoop: 0 };
    for (const raw of [null, 3, 'x', [], { points: 'lots', best: NaN, jump: -4, near: Infinity }]) {
      expect(sanitiseStunts(raw)).toEqual(none);
    }
    expect(sanitiseStunts({ points: 120.5 }).points).toBe(120);
  });
});
