import { beforeAll, describe, expect, it } from 'vitest';
import { angleDelta, clamp, Rng } from '../src/core/math';
import { Car, FIXED_DT, SPEC } from '../src/vehicle/car';
import { circleContact } from '../src/world/colliders';
import type { Road } from '../src/world/roads';
import { Surface } from '../src/world/surfaces';
import { BLOCKS, classifyPlan, cornerAt, planToWorld, STREETS, TOWN, worldToPlan } from '../src/world/town';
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

describe('town plan', () => {
  it('maps to the world and back', () => {
    const rng = new Rng(1);
    for (let i = 0; i < 500; i++) {
      const u = rng.range(TOWN.u0 - 30, TOWN.u1 + 30);
      const v = rng.range(TOWN.v0 - 30, TOWN.v1 + 30);
      const p = planToWorld(u, v);
      const q = worldToPlan(p.x, p.z);
      expect(q.u).toBeCloseTo(u, 4);
      expect(q.v).toBeCloseTo(v, 4);
    }
  });

  it('keeps every street lane open', () => {
    const blocked: string[] = [];
    for (const s of STREETS) {
      const [lo, hi] = s.axis === 'u' ? [TOWN.v0, TOWN.v1] : [TOWN.u0, TOWN.u1];
      for (let a = lo + 4; a < hi - 4; a += 1.5) {
        // The clear lane is on the side without parked cars.
        const p = s.axis === 'u' ? planToWorld(s.at - 1.2, a) : planToWorld(a, s.at - 1.2);
        blocked.push(...blockers(p.x, p.z, world.ground(p.x, 100, p.z, sample).y, 1));
      }
    }
    expect(blocked).toEqual([]);
  });

  it('keeps every alley wide enough to drive', () => {
    const blocked: string[] = [];
    for (const b of BLOCKS) {
      for (const a of b.alleys) {
        const alongU = a.axis === 'v';
        const [lo, hi] = alongU ? [a.u0, a.u1] : [a.v0, a.v1];
        for (let q = lo; q < hi; q += 1) {
          const p = alongU ? planToWorld(q, (a.v0 + a.v1) / 2) : planToWorld((a.u0 + a.u1) / 2, q);
          blocked.push(...blockers(p.x, p.z, world.ground(p.x, 100, p.z, sample).y, 1.3));
        }
      }
    }
    expect(blocked).toEqual([]);
  });
});

describe('roads', () => {
  it('are free of obstacles across their full width', () => {
    const blocked: string[] = [];
    for (const road of world.roads.roads) {
      for (let i = 0; i < road.n; i++) {
        for (const lat of [-road.half + 0.6, 0, road.half - 0.6]) {
          const p = road.offset(i, lat);
          blocked.push(...blockers(p.x, p.z, p.y, 0.6).map((b) => `${road.id}@${i}: ${b}`));
        }
      }
    }
    expect(blocked).toEqual([]);
  });

  it('never let the terrain poke through the surface', () => {
    const bad: string[] = [];
    for (const road of world.roads.roads) {
      for (let i = 6; i < road.n - 6; i += 0.5) {
        for (const lat of [-road.half, 0, road.half]) {
          const p = road.offset(i, lat);
          const over = world.terrain.height(p.x, p.z) - p.y;
          if (over > 0) bad.push(`${road.id}@${i} lat ${lat}: ${over.toFixed(2)}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('have no steps in the driving surface, junctions included', () => {
    const bad: string[] = [];
    for (const road of world.roads.roads) {
      let last: number | null = null;
      for (let i = 0; i < road.n - 1; i += 0.125) {
        const p = road.offset(i, road.half * 0.4);
        const { y } = world.ground(p.x, p.y + 1, p.z, sample);
        if (last !== null && Math.abs(y - last) > 0.12) {
          bad.push(`${road.id}@${i}: ${(y - last).toFixed(2)}`);
        }
        last = y;
      }
    }
    expect(bad).toEqual([]);
  });

  it('can be driven under the bridges as well as over them', () => {
    const road = world.road('highway');
    let i = 0;
    while (!road.isBridge(i)) i++;
    const p = road.at(i + 6);
    const over = world.ground(p.x, p.y + 0.4, p.z, sample).y;
    const under = world.ground(p.x, world.terrain.height(p.x, p.z) + 0.4, p.z, sample).y;
    expect(over).toBeCloseTo(p.y, 1);
    expect(over - under).toBeGreaterThan(3);
  });
});

/** Pure-pursuit driver, used to prove the map is actually drivable. */
function autopilot(road: Road, direction: 1 | -1, cruise: number): { hits: number; worst: number } {
  const car = new Car();
  car.place(world.poseOn(road, direction > 0 ? 4 : road.n - 5, direction), world);
  const goal = direction > 0 ? road.n - 8 : 8;
  const lane = road.kind === 'highway' ? 3.4 : road.half * 0.48;
  let hits = 0;
  let worst = 0;
  let t = direction > 0 ? 4 : road.n - 5;
  for (let step = 0; step < 400 / FIXED_DT; step++) {
    const near = world.roads.nearest(car.x, car.z, (r) => r === road);
    if (!near) throw new Error(`left ${road.id} near sample ${t.toFixed(0)}`);
    t = near.t;
    if (direction > 0 ? t >= goal : t <= goal) return { hits, worst };
    worst = Math.max(worst, Math.abs(near.lat - direction * lane));
    const look = 6 + car.speed * 0.42;
    const target = road.offset(t + (direction * look) / road.step, direction * lane);
    const error = angleDelta(car.yaw, Math.atan2(target.z - car.z, target.x - car.x));
    let limit = cruise;
    for (let k = 0; k < 18; k++) {
      const i = clamp(Math.round(t + direction * k), 0, road.n - 1);
      limit = Math.min(limit, Math.sqrt(7 / Math.max(1e-4, Math.abs(road.curvature[i]!))));
    }
    const throttle = clamp((limit - car.speed) * 0.4, 0, 1);
    const brake = car.speed > limit + 2 ? clamp((car.speed - limit) * 0.2, 0, 1) : 0;
    car.step({ throttle, brake, steer: clamp(error * 3, -1, 1), handbrake: false }, world);
    if (car.takeImpact() > 0.5) hits++;
  }
  throw new Error(`never finished ${road.id}, stuck near sample ${t.toFixed(0)}`);
}

describe('driving the map', () => {
  it.each([
    ['highway', 1, 40],
    ['highway', -1, 40],
    ['hills', 1, 26],
    ['hills', -1, 26],
    ['cypress', 1, 18],
    ['cypress', -1, 18],
  ] as const)('%s, direction %i, at up to %i m/s', (id, direction, cruise) => {
    const { hits, worst } = autopilot(world.road(id), direction, cruise);
    expect(hits).toBe(0);
    expect(worst).toBeLessThan(2.4);
  });

  it.each(['town', 'coast', 'fields'] as const)('starts cleanly at %s', (id) => {
    const car = new Car();
    const pose = world.spawn(id);
    car.place(pose, world);
    expect(blockers(car.x, car.z, car.y, 2.3)).toEqual([]);
    for (let i = 0; i < 240; i++) {
      car.step({ throttle: 0, brake: 0, steer: 0, handbrake: false }, world);
    }
    expect(Math.hypot(car.x - pose.x, car.z - pose.z)).toBeLessThan(0.5);
    expect(car.wheels.every((w) => w.grounded)).toBe(true);
  });

  it('recovers from anywhere to a clear spot on a road', () => {
    const rng = new Rng(77);
    for (let i = 0; i < 300; i++) {
      const pose = world.recover(rng.range(-1000, 1000), rng.range(-1000, 1000), rng.range(-3, 3));
      const g = world.ground(pose.x, 1e4, pose.z, sample);
      expect(g.surface).toBe(Surface.Asphalt);
      expect(blockers(pose.x, pose.z, g.y, SPEC.collisionRadius + 0.2)).toEqual([]);
    }
  });
});

describe('dressing', () => {
  it('sweeps the kerb round each junction', () => {
    const c = cornerAt(43.7, 7.1)!;
    expect(c).not.toBeNull();
    // The sharp corner is road now, the inside of the curve still pavement.
    expect(classifyPlan(c.u + c.su * 0.1, c.v + c.sv * 0.1)).toBe(Surface.Asphalt);
    expect(classifyPlan(c.u + c.su * c.wu * 0.8, c.v + c.sv * c.wv * 0.8)).toBe(Surface.Pavement);
  });

  it('leaves the roads clear of anything solid', () => {
    const { scooters, planters, stalls, boulders } = world.dressing;
    const onRoad = [...scooters, ...planters, ...stalls, ...boulders].filter((o) => {
      const { surface } = world.ground(o.x, 1e4, o.z, sample);
      return surface === Surface.Asphalt || surface === Surface.Cobble;
    });
    expect(onRoad).toEqual([]);
  });

  it('spans arches from wall to wall, above the alley', () => {
    expect(world.dressing.arches.length).toBeGreaterThan(20);
    for (const a of world.dressing.arches) {
      expect(Math.hypot(a.bx - a.ax, a.bz - a.az)).toBeLessThan(9);
      const x = (a.ax + a.bx) / 2;
      const z = (a.az + a.bz) / 2;
      expect(world.ground(x, 1e4, z, sample).surface).toBe(Surface.Cobble);
      expect(Math.abs(a.y - sample.y)).toBeLessThan(0.5);
    }
  });
});
