import { describe, expect, it } from 'vitest';
import { Car, FIXED_DT } from '../src/vehicle/car';
import { coast, flat, measure } from '../src/vehicle/proving';
import { CAR_IDS, CARS, type CarSpec } from '../src/vehicle/specs';
import {
  custom,
  KNOB_IDS,
  KNOBS,
  readKnobs,
  sanitiseCustom,
  sanitiseTune,
  STOCK,
  type Tune,
  tuned,
} from '../src/vehicle/tuning';

const RACE: Tune = { engine: 'race', gearing: 'standard', brakes: 'race', tyres: 'slick', ride: 'low' };

/** Most degrees sideways over several rough turns at speed. */
function slide(spec: CarSpec, traction = 1): number {
  const world = flat();
  let angle = 0;
  for (const kmh of [40, 80, 120]) {
    const car = new Car(spec);
    car.place({ x: 0, z: 0, yaw: 0 }, world);
    car.vx = kmh / 3.6;
    car.traction = traction;
    for (const steer of [1, -1, 1]) {
      for (let t = 0; t < 0.8; t += FIXED_DT) {
        car.step({ ...coast, throttle: 1, steer }, world);
        angle = Math.max(angle, Math.abs(car.driftAngle));
      }
    }
  }
  return (angle * 180) / Math.PI;
}

describe.each(CAR_IDS)('tuning the %s', (id) => {
  const { spec } = CARS[id];

  it('changes nothing when nothing is changed', () => {
    expect(tuned(id, STOCK)).toEqual(spec);
    expect(custom(spec, {})).toEqual(spec);
  });

  it('makes it quicker, and keeps it on the straight and narrow', () => {
    const now = measure(spec);
    const race = measure(tuned(id, RACE));
    expect(race.top).toBeGreaterThan(now.top * 1.06);
    expect(race.sprint).toBeLessThan(now.sprint * 0.9);
    expect(race.corner).toBeGreaterThan(now.corner * 1.06);
    expect(race.stop).toBeLessThan(now.stop * 0.93);
    const long = measure(tuned(id, { ...STOCK, engine: 'race', gearing: 'long' }));
    // The air holds these two back, not their gears.
    const slow = id === 'pulce' || id === 'lumaca';
    expect(long.top).toBeGreaterThan(race.top * (slow ? 0.97 : 1));
    const { sprint } = measure(tuned(id, { ...STOCK, gearing: 'short' }));
    // These two are no quicker for it, having to change up once more.
    expect(sprint).toBeLessThan(now.sprint * (id === 'rondine' || id === 'cicala' ? 1.04 : 1));
    // A better engine is one on any tyres.
    let last = now.sprint;
    for (const engine of ['street', 'sport', 'race'] as const) {
      const next = measure(tuned(id, { ...STOCK, engine })).sprint;
      expect(next, engine).toBeLessThanOrEqual(last);
      last = next;
    }
    const wild = tuned(id, { ...STOCK, tyres: 'offroad', ride: 'high' });
    expect(measure(wild).field).toBeGreaterThan(id === 'colosso' ? 0.94 : now.field + 0.03);
    // No more of a handful than it was, in the dry and in the rain, with a race engine on standard tyres.
    for (const t of [
      RACE,
      { ...STOCK, engine: 'race', gearing: 'short' } as Tune,
      { ...RACE, ride: 'high' } as Tune,
    ])
      for (const wet of [1, 0.75])
        expect(slide(tuned(id, t), wet)).toBeLessThan(Math.max(14, slide(spec, wet) * 1.25));
  });

  it('takes any number there is without falling to pieces', () => {
    const extremes = [
      Object.fromEntries(KNOB_IDS.map((k) => [k, 1e9])),
      Object.fromEntries(KNOB_IDS.map((k) => [k, -1e9])),
      ...KNOB_IDS.flatMap((k) => [{ [k]: KNOBS[k].low }, { [k]: KNOBS[k].high }]),
      { power: 5000, mass: 150, launch: 6 },
      { mass: 20_000, top: 900 },
    ].map(sanitiseCustom);
    for (const c of extremes) {
      const world = flat();
      const car = new Car(custom(spec, c));
      car.place({ x: 0, z: 0, yaw: 0 }, world);
      const name = JSON.stringify(c);
      for (let t = 0; t < 16; t += FIXED_DT) {
        const steer = t > 8 ? Math.sin(t * 2) : 0;
        car.step({ ...coast, throttle: t < 11 ? 1 : 0, brake: t < 11 ? 0 : 1, steer }, world);
        if (!Number.isFinite(car.x + car.y + car.z + car.yaw + car.roll + car.pitch)) throw new Error(name);
        expect(Math.abs(car.y), name).toBeLessThan(3);
      }
      expect(car.speed, name).toBeLessThan(260);
    }
  });

  it('does what it is told', () => {
    const c = custom(spec, { power: 900, top: 400, launch: 1.5, grip: 2.5, mass: 1000, brakes: 2 });
    expect(readKnobs(c)).toMatchObject({
      power: 900,
      top: 400,
      mass: 1000,
      launch: 1.5,
      brakes: 2,
      grip: 2.5,
    });
    const real = measure(c);
    expect(real.top).toBeGreaterThan(370);
    expect(real.top).toBeLessThan(405);
    expect(real.sprint).toBeLessThan(4);
  });
});

describe('saved tunes', () => {
  it('keep what makes sense', () => {
    expect(sanitiseTune(null)).toEqual(STOCK);
    expect(sanitiseTune({ engine: 'race', tyres: 'butter', ride: 4 })).toEqual({ ...STOCK, engine: 'race' });
    expect(sanitiseCustom({ power: 1e9, mass: 'heavy', top: NaN, grip: 2 })).toEqual({
      power: 5000,
      grip: 2,
    });
  });
});
