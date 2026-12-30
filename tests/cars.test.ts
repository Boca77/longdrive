import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Box3, type BufferGeometry, Vector3 } from 'three';
import { buildBody, buildInterior, type CarParts } from '../src/render/car/body';
import { carve, PARTS } from '../src/render/car/scan';
import { DESIGNS } from '../src/render/car/design';
import { shaped } from '../src/render/car/shape';
import { GeoBuilder } from '../src/render/geo';
import { Car, FIXED_DT } from '../src/vehicle/car';
import { CAR_IDS, CARS, ratings } from '../src/vehicle/specs';
import { boxCollider } from '../src/world/colliders';
import { Surface } from '../src/world/surfaces';
import { coast, flat, measure } from '../src/vehicle/proving';

const run = (
  car: Car,
  world: ReturnType<typeof flat>,
  seconds: number,
  input: Partial<typeof coast>,
): void => {
  for (let t = 0; t < seconds; t += FIXED_DT) car.step({ ...coast, ...input }, world);
};

describe.each(CAR_IDS)('the %s', (id) => {
  const { spec, figures } = CARS[id];
  const fresh = (world = flat()): Car => {
    const car = new Car(spec);
    car.place({ x: 0, z: 0, yaw: 0 }, world);
    return car;
  };

  it('does what its card says', () => {
    const real = measure(spec);
    expect(Math.abs(real.top - figures.top)).toBeLessThanOrEqual(1);
    expect(Math.abs(real.sprint - figures.sprint)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(real.corner - figures.corner)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(real.stop - figures.stop)).toBeLessThanOrEqual(1);
    expect(Math.abs(real.field - figures.field)).toBeLessThanOrEqual(0.02);
  });

  it('settles, holds a straight line and reverses', () => {
    const world = flat();
    const car = fresh();
    run(car, world, 3, {});
    expect(Math.abs(car.y - spec.ride)).toBeLessThan(0.05);
    run(car, world, 12, { throttle: 1 });
    expect(Math.abs(car.z)).toBeLessThan(0.05);
    expect(Math.abs(car.yaw)).toBeLessThan(0.01);
    run(car, world, 12, { brake: 1 });
    expect(car.forward).toBeLessThan(-3);
  });

  it('stays in line however roughly it is driven, unless the handbrake is pulled', () => {
    const most = (kmh: number, plan: [number, Partial<typeof coast>][], traction = 1): number => {
      const world = flat();
      const car = fresh(world);
      car.vx = kmh / 3.6;
      car.traction = traction;
      let angle = 0;
      for (const [seconds, input] of plan) {
        for (let t = 0; t < seconds; t += 0.05) {
          run(car, world, 0.05, input);
          angle = Math.max(angle, Math.abs(car.driftAngle));
        }
      }
      return (angle * 180) / Math.PI;
    };
    const gas = { throttle: 1, steer: 1 };
    for (const kmh of [30, 60, 90, 130]) expect(most(kmh, [[2.5, gas]])).toBeLessThan(12);
    // Swerving, lifting off, braking in a bend, and in the rain.
    expect(
      most(90, [
        [0.7, gas],
        [0.7, { throttle: 1, steer: -1 }],
        [0.7, gas],
        [1, {}],
      ]),
    ).toBeLessThan(16);
    expect(
      most(90, [
        [1, gas],
        [1, { steer: 1 }],
      ]),
    ).toBeLessThan(12);
    expect(most(90, [[1.5, { brake: 1, steer: 1 }]])).toBeLessThan(12);
    expect(most(70, [[2.5, gas]], 0.75)).toBeLessThan(12);
    // A slide on purpose stays one, and does not become a spin.
    const pulled = most(70, [
      [0.9, { steer: 1, handbrake: true }],
      [1.5, { throttle: 0.5 }],
    ]);
    expect(pulled).toBeGreaterThan(20);
    expect(pulled).toBeLessThan(55);
  });

  it('can be thrown about without falling over or spinning like a top', () => {
    const world = flat();
    for (const surface of [Surface.Asphalt, Surface.Grass]) {
      const ground = flat(surface);
      const car = fresh(ground);
      run(car, ground, 6, { throttle: 1 });
      for (let i = 0; i < 16; i++) {
        run(car, ground, 0.5, { throttle: 1, steer: i % 2 ? 1 : -1, handbrake: i % 5 === 0 });
        expect(Math.abs(car.roll)).toBeLessThan(0.3);
        expect(Math.abs(car.pitch)).toBeLessThan(0.3);
        expect(Math.abs(car.yawRate)).toBeLessThan(4.5);
        expect(Number.isFinite(car.x + car.z + car.y)).toBe(true);
      }
      run(car, ground, 9, { brake: 0.6 });
    }
    // Lifting off and letting go brings it back in line.
    const car = fresh();
    run(car, world, 5, { throttle: 1 });
    run(car, world, 1, { throttle: 0.6, steer: 0.5 });
    run(car, world, 2.5, { throttle: 0.2 });
    expect(Math.abs(car.driftAngle)).toBeLessThan(0.06);
  });

  it('stops at a wall, however fast it arrives', () => {
    const world = flat();
    world.colliders.add(boxCollider(40, 0, 0.3, 30, 0, -1, 4));
    const car = fresh(world);
    car.vx = spec.topSpeed;
    run(car, world, 3, { throttle: 1 });
    expect(car.x).toBeLessThan(40);
    expect(Number.isFinite(car.yaw + car.y)).toBe(true);
  });

  it('has bodywork that is sound, stands on its wheels and fits what it bumps into', () => {
    const c: CarParts = {
      paint: new GeoBuilder(),
      trim: new GeoBuilder(),
      glass: new GeoBuilder(),
      headLamps: new GeoBuilder(),
      brakeLamps: new GeoBuilder(),
    };
    const cockpit = new GeoBuilder();
    shaped(DESIGNS[id], () => {
      buildBody(c, { livery: true, detail: 1 });
      buildInterior(cockpit);
    });
    const size = (g: BufferGeometry): Box3 => {
      const p = g.getAttribute('position');
      const n = g.getAttribute('normal');
      for (let i = 0; i < p.count; i++) {
        expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))).toBe(true);
        const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i));
        if (Math.abs(l - 1) > 0.05) expect(l).toBeCloseTo(1, 1);
      }
      return new Box3().setFromBufferAttribute(p as never);
    };
    const paint = size(c.paint.build());
    for (const g of [c.trim, c.glass, c.headLamps, c.brakeLamps]) size(g.build());
    expect(paint.min.y).toBeGreaterThan(0.08);
    // Both sides alike.
    expect(Math.abs(paint.max.z + paint.min.z)).toBeLessThan(0.02);
    // The circles it collides with cover it, give or take a bumper.
    const reach = spec.collisionRadius;
    expect(Math.abs(Math.max(...spec.collisionOffsets) + reach - DESIGNS[id].nose)).toBeLessThan(0.16);
    expect(Math.abs(Math.min(...spec.collisionOffsets) - reach - DESIGNS[id].tail)).toBeLessThan(0.16);
    // Nobody's head or dashboard sticks out through the roof or the screen.
    const { scale, at } = DESIGNS[id].cockpit;
    const inside = size(
      cockpit
        .build()
        .scale(...scale)
        .translate(...at),
    );
    expect(inside.max.y).toBeLessThan(DESIGNS[id].cabin.roof.y);
    expect(inside.max.x).toBeLessThan(DESIGNS[id].cabin.front[0] + 0.05);
    expect(paint.getSize(new Vector3()).x).toBeGreaterThan(2.8);
  });
});

describe.each(CAR_IDS.filter((id) => existsSync(`src/render/car/${id}.car`)))('the model of the %s', (id) => {
  const scan = carve(new Uint8Array(gunzipSync(readFileSync(`src/render/car/${id}.car`))));
  const parts = [
    ...PARTS.map((k) => [k, scan[k]] as const),
    ['wheelRear', scan.wheelRear ?? scan.wheel] as const,
  ];

  it('has every part, all of it sound', () => {
    for (const [name, g] of parts) {
      expect(g, name).toBeDefined();
      const corners = g.getAttribute('position').count;
      const index = Array.from(g.index!.array);
      expect(index.length, name).toBeGreaterThan(0);
      expect(index.length % 3, name).toBe(0);
      expect(
        index.reduce((a, b) => Math.max(a, b), 0),
        name,
      ).toBeLessThan(corners);
      for (const key of ['normal', 'color']) expect(g.getAttribute(key).count, name).toBe(corners);
    }
    const all = parts.reduce((sum, [, g]) => sum + g.index!.count / 3, 0);
    expect(all).toBeLessThan(110_000);
  });

  it('is of the size of what stands in for it, on wheels where the game has them', () => {
    const { spec } = CARS[id];
    const design = DESIGNS[id];
    const { min, max } = scan.paint.boundingBox!.clone().union(scan.trim.boundingBox!);
    expect(Math.abs(max.x - design.nose)).toBeLessThan(0.16);
    expect(Math.abs(min.x - design.tail)).toBeLessThan(0.16);
    // Mirrors and all, it is alike on both sides.
    expect(Math.abs(max.z + min.z)).toBeLessThan(0.02);
    expect(min.y).toBeGreaterThan(0.06);
    for (const wheel of [scan.wheel, scan.wheelRear ?? scan.wheel]) {
      expect(wheel.boundingBox!.max.y).toBeCloseTo(spec.wheelRadius, 2);
      expect(wheel.boundingBox!.min.y).toBeCloseTo(-spec.wheelRadius, 2);
    }
    // The plate is on the back of it, and the shadow is its own.
    expect(scan.plate[0]).toBeLessThan(min.x + 0.2);
    expect(Math.abs(scan.shadow.boundingBox!.min.x - min.x)).toBeLessThan(0.05);
  });
});

describe('the line-up', () => {
  it('gives every car something it does best or worst', () => {
    const all = CAR_IDS.map((id) => ({ id, r: ratings(CARS[id].figures) }));
    const best = (k: keyof (typeof all)[0]['r']): string =>
      all.reduce((a, b) => (b.r[k] > a.r[k] ? b : a)).id;
    expect(best('speed')).toBe('saetta');
    expect(best('handling')).toBe('saetta');
    expect(best('offroad')).toBe('colosso');
    for (const { r } of all)
      for (const v of Object.values(r)) {
        expect(v).toBeGreaterThan(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    // No two alike.
    const cards = all.map(({ r }) =>
      Object.values(r)
        .map((v) => Math.round(v * 10))
        .join(),
    );
    expect(new Set(cards).size).toBe(CAR_IDS.length);
  });

  it('gives the muscle car a livelier tail than the one with four driven wheels', () => {
    const slide = (id: 'rondine' | 'skyline'): number => {
      const world = flat();
      const car = new Car(CARS[id].spec);
      car.place({ x: 0, z: 0, yaw: 0 }, world);
      car.vx = 25;
      let most = 0;
      for (const steer of [1, -1, 1]) {
        for (let i = 0; i < 7; i++) {
          run(car, world, 0.1, { throttle: 1, steer });
          most = Math.max(most, Math.abs(car.driftAngle));
        }
      }
      return most;
    };
    expect(slide('rondine')).toBeGreaterThan(slide('skyline') + 0.03);
  });
});
