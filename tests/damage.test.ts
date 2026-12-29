import { type BufferAttribute, type BufferGeometry, Group, InstancedMesh, Mesh } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaults, sanitise } from '../src/game/settings';
import { type Breakages, Wreckage } from '../src/game/wreckage';
import { type Blow, MOST, Shell } from '../src/render/car/dents';
import { parkedCarGeometry } from '../src/render/carModel';
import { parkedCar } from '../src/skopje/parked';
import { Countryside, layCountryside } from '../src/render/props/countryside';
import { layStreets, StreetFurniture } from '../src/render/props/street';
import { Car, FIXED_DT } from '../src/vehicle/car';
import { CARS } from '../src/vehicle/specs';
import type { Collider } from '../src/world/colliders';
import { THING_KINDS, type ThingKind } from '../src/world/things';
import { World } from '../src/world/world';

let world: World;
const things = new Map<ThingKind, Collider[]>();
beforeAll(() => {
  world = World.create();
  for (const kind of THING_KINDS) things.set(kind, []);
  const seen = new Set<Collider>();
  for (const at of [
    ...world.scatter.trees,
    ...world.scatter.lamps,
    ...world.scatter.poles,
    ...world.scatter.signs,
    ...world.scatter.parasols,
    ...world.scatter.bales,
    ...world.scatter.benches,
    ...world.dressing.fences.flat(),
    ...world.dressing.planters,
    ...world.dressing.stalls,
    ...world.dressing.scooters,
  ]) {
    world.colliders.query(at.x, at.z, 0.5, (c) => {
      if (!c.thing || seen.has(c)) return;
      seen.add(c);
      things.get(c.thing.kind)!.push(c);
    });
  }
}, 90_000);

/** Runs into something at a speed from as many sides as it takes to have a clear way to it. */
function ram(c: Collider, speed: number): { car: Car; hits: number } {
  let car = new Car(CARS.rondine.spec);
  let hits = 0;
  for (let k = 0; k < 8; k++) {
    const a = 0.3 + (k * Math.PI) / 4;
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const [x, z] = [c.x - dx * 6, c.z - dz * 6];
    let clear = true;
    for (let d = 0; d < 10; d++) {
      world.colliders.query(x + dx * d, z + dz * d, 1.4, (o) => {
        if (o !== c && Math.hypot(o.x - x - dx * d, o.z - z - dz * d) < 1.4 + Math.hypot(o.hx, o.hz))
          clear = false;
      });
    }
    if (!clear) continue;
    car = new Car(CARS.rondine.spec);
    car.place({ x, z, y: c.y0 + 2, yaw: a }, world);
    car.vx = dx * speed;
    car.vz = dz * speed;
    for (let t = 0; t < 0.6; t += FIXED_DT) {
      car.step({ throttle: 0.2, brake: 0, steer: 0, handbrake: false }, world);
      if (car.takeImpact() > 0) hits++;
    }
    if (hits) break;
  }
  return { car, hits };
}

/** Some of a kind that a car can get at. */
const some = (kind: ThingKind, n: number): Collider[] => {
  const all = things.get(kind)!;
  return Array.from({ length: n }, (_, i) => all[Math.floor((i * all.length) / n)]!);
};

describe('the settings', () => {
  it('leave everything whole unless asked', () => {
    const base = defaults();
    expect(base).toMatchObject({ carDamage: false, sceneryDamage: false });
    expect(sanitise({ carDamage: true, sceneryDamage: 'yes' }, base)).toMatchObject({
      carDamage: true,
      sceneryDamage: false,
    });
  });
});

describe('scenery', () => {
  it('has things of every kind to knock over', () => {
    for (const kind of THING_KINDS) expect(things.get(kind)!.length, kind).toBeGreaterThan(0);
  });

  it('stands up to anything as long as it is switched off', () => {
    world.smash = null;
    let met = 0;
    for (const kind of ['lamp', 'tree', 'pole'] as const) {
      for (const c of some(kind, 12)) {
        const { car, hits } = ram(c, 25);
        if (!hits) continue;
        met++;
        expect(c.gone).toBeUndefined();
        expect(car.speed).toBeLessThan(20);
      }
    }
    expect(met).toBeGreaterThan(8);
  });

  it('gives way to a fast car, which keeps going straight, and not to a slow one', () => {
    let met = 0;
    for (const kind of ['lamp', 'sign', 'pole', 'tree'] as const) {
      for (const c of some(kind, 14)) {
        const broke: Collider[] = [];
        world.smash = (o) => broke.push(o);
        const slow = ram(c, c.thing!.needs * 0.6);
        expect(broke).toEqual([]);
        if (!slow.hits) continue;
        const speed = c.thing!.needs + 12;
        const { car, hits } = ram(c, speed);
        for (const o of broke) o.gone = false;
        // Only clean hits, without anything else on the way.
        if (hits !== 1 || broke.length !== 1 || broke[0] !== c) continue;
        met++;
        expect(car.speed).toBeGreaterThan(speed * 0.6);
        expect(Math.abs(car.yawRate)).toBeLessThan(0.3);
      }
    }
    world.smash = null;
    expect(met).toBeGreaterThan(12);
  });

  it('comes down, lies still, and is put back exactly as it was', () => {
    const paint = parkedCar('hatch', false);
    const street = new StreetFurniture(world, paint, paint);
    street.add(layStreets(world));
    const country = new Countryside(world);
    country.add(layCountryside(world));
    const signs = new Group();
    for (let i = 0; i < world.scatter.signs.length; i++) signs.add(new Mesh());
    const out: number[] = [];
    const none = { take: () => new Group(), restore: () => undefined };
    const lamplight = { douse: (i: number) => out.push(i), restore: () => (out.length = 0) };
    const wreckage = new Wreckage(world, {
      street,
      country,
      signs,
      foliage: none,
      lamplight,
    } as unknown as Breakages);
    /** Corners drawn, and room taken by copies. */
    const drawn = (): number[] => {
      const sum = [0, 0];
      for (const g of [street.group, country.group]) {
        g.traverse((o) => {
          if (o instanceof InstancedMesh || !(o instanceof Mesh)) return;
          const { index, userData } = o.geometry as BufferGeometry;
          if (!userData['pieces']) return;
          for (const i of index!.array) {
            sum[0]! += i;
            sum[1]! += i > 0 ? 1 : 0;
          }
        });
      }
      return sum;
    };
    const whole = drawn();
    for (const kind of THING_KINDS) {
      const before = drawn();
      const c = things.get(kind)![0]!;
      c.gone = true;
      wreckage.smash(c, 14, 6);
      const fallen = wreckage.group.children.at(-1)!;
      let meshes = 0;
      fallen.traverse((o) => (meshes += o instanceof Mesh ? 1 : 0));
      if (kind !== 'tree') expect(meshes, kind).toBeGreaterThan(0);
      if (!['tree', 'scooter', 'planter'].includes(kind)) expect(drawn()[1], kind).toBeLessThan(before[1]!);
      // Out of the way and lying on the ground after a few seconds.
      for (let t = 0; t < 8; t += 1 / 60) wreckage.update(1 / 60, c.x, c.z);
      const { x, y, z } = fallen.position;
      expect(y - world.ground(x, y + 1, z, { y: 0, surface: 0 }).y, kind).toBeLessThan(1.5);
      expect(Math.hypot(x - c.x, z - c.z), kind).toBeLessThan(45);
      fallen.updateMatrix();
      const later = fallen.matrix.clone();
      wreckage.update(0.5, c.x, c.z);
      fallen.updateMatrix();
      expect(fallen.matrix.equals(later), `${kind} still moves`).toBe(true);
    }
    expect(wreckage.broken).toBe(THING_KINDS.length);
    expect(out).toHaveLength(1);
    wreckage.restore();
    expect(wreckage.group.children).toHaveLength(0);
    expect(drawn()).toEqual(whole);
    expect(signs.children.every((s) => s.visible)).toBe(true);
    for (const list of things.values()) expect(list.some((c) => c.gone)).toBe(false);
  }, 60_000);
});

describe('the car', () => {
  const blow: Blow = { x: 2, y: 0.5, z: 0, nx: -1, nz: 0, depth: 0.3, reach: 1 };

  it('is dented where it is hit, never out of shape, and mended without a trace', () => {
    const { paint } = parkedCarGeometry(0.6);
    const copy = (name: string): number[] => [...(paint.getAttribute(name) as BufferAttribute).array];
    const fresh = { position: copy('position'), normal: copy('normal'), color: copy('color') };
    const shell = new Shell(paint, true);
    for (let i = 0; i < 12; i++) shell.dent(blow);
    const now = copy('position');
    let most = 0;
    for (let i = 0; i < now.length; i += 3) {
      const moved = Math.hypot(...[0, 1, 2].map((k) => now[i + k]! - fresh.position[i + k]!));
      most = Math.max(most, moved);
      // The tail knows nothing of it.
      if (fresh.position[i]! < 0.8) expect(moved).toBe(0);
    }
    expect(most).toBeGreaterThan(0.2);
    expect(most).toBeLessThan(MOST + 1e-3);
    expect(now.every(Number.isFinite)).toBe(true);
    shell.mend();
    expect(copy('position')).toEqual(fresh.position);
    expect(copy('color')).toEqual(fresh.color);
    const normals = copy('normal');
    expect(normals.every((n, i) => Math.abs(n - fresh.normal[i]!) <= 1)).toBe(true);
  });

  it('remembers where it was hit', () => {
    const car = new Car(CARS.rondine.spec);
    car.place({ x: 0, z: 1060, yaw: 0.4 }, world);
    const [c, s] = [Math.cos(0.4), Math.sin(0.4)];
    // From the right, by the front wheel.
    car.push(4000 * s, -4000 * c, car.x + c * 1.2 - s * 0.8, car.z + s * 1.2 + c * 0.8);
    expect(car.knock.f).toBeCloseTo(1.2);
    expect(car.knock.r).toBeCloseTo(0.8);
    expect(car.knock.nr).toBeCloseTo(-1);
  });

  it('loses power as it wears, but still drives', () => {
    const run = (wear: number): number => {
      const car = new Car(CARS.rondine.spec);
      const p = world.spawn('straight');
      car.place(p, world);
      car.wear = wear;
      for (let t = 0; t < 8; t += FIXED_DT) {
        car.step({ throttle: 1, brake: 0, steer: 0, handbrake: false }, world);
      }
      return car.speed;
    };
    const [fresh, bad] = [run(0), run(1)];
    expect(bad).toBeLessThan(fresh * 0.85);
    expect(bad).toBeGreaterThan(fresh * 0.4);
  });
});
