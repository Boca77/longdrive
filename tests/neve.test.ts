import { describe, expect, it } from 'vitest';
import { buildLanes } from '../src/life/lanes';
import { Router } from '../src/life/routes';
import { COURSES } from '../src/race/courses';
import { Track } from '../src/race/track';
import { Car, type CarInput, FIXED_DT } from '../src/vehicle/car';
import { CAR_IDS, CARS } from '../src/vehicle/specs';
import { Land, landAt, type LandInfo } from '../src/world/land';
import { coldAt, ICE, LAKE, NEVE, NEVE_BOX, shoreOf } from '../src/world/neve';
import { Surface } from '../src/world/surfaces';
import { clearSnow, FAR, laySnow, SNOWFIELD } from '../src/world/snowfield';
import { World } from '../src/world/world';

const world = World.create();
const info: LandInfo = { land: Land.Meadow, edge: 0, fu: 0, fv: 0, id: 0 };
const ground = (x: number, z: number): { y: number; surface: Surface } => {
  const s = { y: 0, surface: Surface.Asphalt as Surface };
  world.ground(x, 1e3, z, s);
  return s;
};
const road = (id: string) => world.roads.roads.find((r) => r.id === id)!;

describe('the village in the snow', () => {
  it('is all white, and nowhere else is', () => {
    expect(landAt(NEVE.x + 30, NEVE.z + 90, info).land).toBe(Land.Snow);
    for (let x = -3000; x < 2400; x += 40) {
      for (let z = -1400; z < 1300; z += 40) {
        const inside = x > NEVE_BOX.x0 && x < NEVE_BOX.x1 && z > NEVE_BOX.z0 && z < NEVE_BOX.z1;
        if (landAt(x, z, info).land === Land.Snow) expect(inside, `${x},${z}`).toBe(true);
      }
    }
    // Winter at the lake, none of it down at the junction in the valley.
    expect(coldAt(LAKE.x, LAKE.z, ICE)).toBe(1);
    const neve = road('neve');
    expect(coldAt(neve.x[neve.n - 1]!, neve.z[neve.n - 1]!, neve.y[neve.n - 1]!)).toBe(0);
  });

  it('has a frozen lake, level from shore to shore', () => {
    let n = 0;
    for (let x = LAKE.x - 100; x < LAKE.x + 100; x += 3) {
      for (let z = LAKE.z - 70; z < LAKE.z + 70; z += 3) {
        const shore = shoreOf(x, z);
        const { y, surface } = ground(x, z);
        if (shore < -2) {
          n++;
          expect(surface, `${x},${z}`).toBe(Surface.Ice);
          expect(y).toBeCloseTo(ICE, 6);
        } else if (shore > 8) expect(surface, `${x},${z}`).not.toBe(Surface.Ice);
      }
    }
    expect(n).toBeGreaterThan(800);
    expect(ground(LAKE.x, LAKE.z + 62).surface).toBe(Surface.Snow);
  });

  it('has its houses about the square, the church across the ice, and a workshop', () => {
    expect(world.sites.of('chalet').length).toBeGreaterThan(22);
    const [square] = world.sites.of('square');
    const [kirk] = world.sites.of('kirk');
    expect(square!.z).toBeGreaterThan(LAKE.z + 50);
    expect(kirk!.z).toBeLessThan(LAKE.z - 50);
    expect(world.sites.workshops.some((w) => w.name === 'Officina Neve')).toBe(true);
    for (const t of world.scatter.trees) expect(shoreOf(t.x, t.z), `${t.x},${t.z}`).toBeGreaterThan(0);
  });

  it('is reached through a tunnel from the pass, and by the loops from the west', () => {
    const neve = road('neve');
    const runs = Array.from(neve.y, (_, i) => neve.isTunnel(i) && !neve.isTunnel(i - 1)).filter(Boolean);
    expect(runs).toHaveLength(1);
    const router = new Router(buildLanes(world));
    const way = { x: -912, z: -1044 };
    for (const from of [
      { x: -190, z: -1271 },
      { x: -1886, z: 67 },
    ]) {
      expect(router.route([from, way]), `${from.x}`).not.toBeNull();
      expect(router.route([way, from]), `${from.x}`).not.toBeNull();
    }
    const track = new Track(
      COURSES.find((c) => c.id === 'snow')!,
      router,
    );
    expect(track.length).toBeGreaterThan(1500);
    expect(track.length).toBeLessThan(6000);
  });

  it.each(CAR_IDS)('lets the %s cross the ice in a straight line, turn on it, and stop', (id) => {
    const car = new Car(CARS[id].spec);
    car.place({ x: LAKE.x - 62, z: LAKE.z + 4, yaw: 0 }, world);
    const drive = (seconds: number, input: Partial<CarInput>): void => {
      for (let t = 0; t < seconds; t += FIXED_DT)
        car.step({ throttle: 0, brake: 0, steer: 0, handbrake: false, ...input }, world);
    };
    /** Radians between where the car points and where it goes. */
    const slide = (): number => {
      const along = car.vx * Math.cos(car.yaw) + car.vz * Math.sin(car.yaw);
      const across = -car.vx * Math.sin(car.yaw) + car.vz * Math.cos(car.yaw);
      return Math.abs(Math.atan2(across, Math.abs(along)));
    };
    drive(4, { throttle: 0.6 });
    expect(car.x).toBeGreaterThan(LAKE.x - 56);
    expect(slide()).toBeLessThan(0.06);
    const before = car.yaw;
    drive(1.2, { throttle: 0.2, steer: 0.5 });
    expect(Math.abs(car.yaw - before)).toBeGreaterThan(0.1);
    // Loose, but not away.
    expect(slide()).toBeLessThan(0.5);
    const speed = Math.hypot(car.vx, car.vz);
    drive(3, { brake: 1 });
    expect(Math.hypot(car.vx, car.vz)).toBeLessThan(Math.max(0.5, speed - 4.5));
  });
});

describe('the deep snow', () => {
  const field = laySnow(world);
  const at = (x: number, z: number): { edge: number; deep: number } => {
    const k = (Math.floor(z - SNOWFIELD.z0) * SNOWFIELD.w + Math.floor(x - SNOWFIELD.x0)) * 2;
    return { edge: field.map[k]!, deep: field.map[k + 1]! };
  };

  it('is told how far it is to the road, on it and beside it', () => {
    const neve = road('neve');
    const t = Math.round(world.roads.nearest(LAKE.x, -1045, (r) => r === neve)!.t);
    const [on, by] = [neve.offset(t, 0), neve.offset(t, neve.half + 3)];
    expect(at(on.x, on.z).edge).toBeLessThan(-neve.half + 1);
    expect(at(by.x, by.z).edge).toBeGreaterThan(1.8);
    expect(at(by.x, by.z).edge).toBeLessThan(4.2);
  });

  it('lies on neither the ice, nor the houses, nor the valley', () => {
    expect(at(LAKE.x, LAKE.z).deep).toBe(0);
    for (const c of world.sites.of('chalet')) expect(at(c.x, c.z).deep, `${c.x},${c.z}`).toBe(0);
    for (const b of world.scatter.benches) {
      if (coldAt(b.x, b.z, b.y) === 1) expect(at(b.x, b.z).deep).toBeLessThan(0.05);
    }
    expect(at(-1490, -700)).toEqual({ edge: expect.any(Number) as number, deep: 0 });
    let deep = 0;
    for (let k = 1; k < field.map.length; k += 2) if (field.map[k]! > 0.9) deep++;
    expect(deep).toBeGreaterThan(50_000);
    expect(field.map.every((v) => Number.isFinite(v) && v <= FAR)).toBe(true);
  });

  it('keeps the furrow of a car, and says which rows have changed', () => {
    const map = new Float32Array(SNOWFIELD.w * SNOWFIELD.h * 2).fill(1);
    const [x, z] = [SNOWFIELD.x0 + 100.5, SNOWFIELD.z0 + 50.5];
    expect(clearSnow({ map }, x, z, 1.9, 0.16)).toEqual([49, 51]);
    expect(map[(50 * SNOWFIELD.w + 100) * 2 + 1]).toBeCloseTo(0.16);
    expect(map[(50 * SNOWFIELD.w + 104) * 2 + 1]).toBe(1);
    // The second time there is nothing left to clear, and past the edge of the map nothing at all.
    expect(clearSnow({ map }, x, z, 1.9, 0.16)).toBeNull();
    expect(clearSnow({ map }, SNOWFIELD.x0 - 50, z, 1.9, 0)).toBeNull();
  });
});
