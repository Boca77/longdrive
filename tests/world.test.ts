import { beforeAll, describe, expect, it } from 'vitest';
import { angleDelta, clamp, Rng } from '../src/core/math';
import { Car, FIXED_DT } from '../src/vehicle/car';
import { ChunkedBuilder } from '../src/render/geo';
import { beach } from '../src/render/props/beach';
import { farmyard } from '../src/render/props/farm';
import { landmarks } from '../src/render/props/landmarks';
import { woodlandFloor } from '../src/render/props/wild';
import { DISTRICTS, districtAt, SUBURBS } from '../src/world/city';
import { CARS } from '../src/vehicle/specs';
import { circleContact } from '../src/world/colliders';
import { MAP, STREAM } from '../src/world/nature';
import type { Road } from '../src/world/roads';
import { aspectOf, JUNCTIONS, ROUND } from '../src/world/signals';
import { Surface } from '../src/world/surfaces';
import { GRID_W, GRID_STEP } from '../src/world/terrain';
import { BLOCKS, classifyPlan, cornerAt, planToWorld, STREETS, TOWN, worldToPlan } from '../src/world/town';
import { type GroundSample, laneOf, World } from '../src/world/world';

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

describe('the city', () => {
  it('has a centre with towers and three suburbs of houses', () => {
    expect(world.towers.length).toBeGreaterThan(100);
    expect(Math.max(...world.towers.map((t) => t.top))).toBeGreaterThan(80);
    expect(SUBURBS.length).toBe(3);
    expect(world.scatter.homes.houses.length).toBeGreaterThan(250);
  });

  it('maps every district to the world and back', () => {
    const rng = new Rng(2);
    for (const d of DISTRICTS) {
      for (let i = 0; i < 200; i++) {
        const u = rng.range(d.bounds.u0 - 20, d.bounds.u1 + 20);
        const v = rng.range(d.bounds.v0 - 20, d.bounds.v1 + 20);
        const p = d.toWorld(u, v);
        const q = d.toPlan(p.x, p.z);
        expect(q.u).toBeCloseTo(u, 4);
        expect(q.v).toBeCloseTo(v, 4);
      }
    }
  });

  it('keeps both lanes of every street open', () => {
    const blocked: string[] = [];
    for (const d of DISTRICTS) {
      if (d.id === 'town') continue;
      for (const s of d.streets) {
        const [lo, hi] = s.axis === 'u' ? [d.bounds.v0, d.bounds.v1] : [d.bounds.u0, d.bounds.u1];
        for (let a = lo + 4; a < hi - 4; a += 1.5) {
          for (const lat of [-1.7, 0, 1.7]) {
            const q = d.on(s, a, lat);
            const p = d.toWorld(q.u, q.v);
            blocked.push(...blockers(p.x, p.z, world.ground(p.x, 100, p.z, sample).y, 1.1));
          }
        }
      }
    }
    expect(blocked).toEqual([]);
  });

  it('builds nothing on the streets, and nobody into anyone else', () => {
    const wrong: string[] = [];
    const plan = { u: 0, v: 0 };
    for (const h of world.scatter.homes.houses) {
      const near = world.scatter.homes.houses.filter(
        (o) => o !== h && Math.hypot(o.x - h.x, o.z - h.z) < Math.min(o.width, h.width) / 2 + 1,
      );
      if (near.length || districtAt(h.x, h.z, plan) === null) wrong.push(`${h.x},${h.z}`);
    }
    for (const t of world.towers) {
      for (const x of [t.tiers[0]!.x0 + 0.1, t.tiers[0]!.x1 - 0.1]) {
        for (const z of [t.tiers[0]!.z0 + 0.1, t.tiers[0]!.z1 - 0.1]) {
          const wx = t.x + x * Math.cos(t.angle) - z * Math.sin(t.angle);
          const wz = t.z + x * Math.sin(t.angle) + z * Math.cos(t.angle);
          if (world.ground(wx, 1e4, wz, sample).surface !== Surface.Pavement) wrong.push(`tower ${wx},${wz}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('gives every direction its turn at the lights, and never two at once', () => {
    expect(JUNCTIONS.length).toBe(35);
    for (const { offset } of JUNCTIONS) {
      let u = 0;
      let v = 0;
      for (let t = 0; t < ROUND; t += 0.1) {
        const a = aspectOf('u', offset, t);
        const b = aspectOf('v', offset, t);
        if (a !== 'red') expect(b).toBe('red');
        u += a === 'green' ? 0.1 : 0;
        v += b === 'green' ? 0.1 : 0;
      }
      expect(u).toBeGreaterThan(8);
      expect(v).toBeGreaterThan(8);
    }
  });
});

describe('roads', () => {
  it('are free of obstacles across their full width', () => {
    const blocked: string[] = [];
    for (const road of world.roads.roads) {
      for (let i = 0; i < road.n; i++) {
        // The motorway has a barrier down the middle.
        for (const lat of [-road.half + 0.6, road.kind === 'motorway' ? 1.8 : 0, road.half - 0.6]) {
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
        if (road.isTunnel(Math.floor(i)) || road.isTunnel(Math.ceil(i))) continue;
        const open = (x: number, z: number): boolean => {
          const cell = (v: number, from: number): number => Math.floor((v - from) / GRID_STEP);
          return world.terrain.holes.has(cell(z, MAP.z0) * GRID_W + cell(x, MAP.x0));
        };
        for (const lat of [-road.half, 0, road.half]) {
          const p = road.offset(i, lat);
          if (open(p.x, p.z)) continue;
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

  it('carry a wheel right up to the parapet, also where a loop passes over itself', () => {
    const holes: string[] = [];
    for (const { road, side, from, to, bridge } of world.rails) {
      if (!bridge) continue;
      for (let i = from; i <= to; i += 0.5) {
        if (!road.isBridge(Math.floor(i)) || !road.isBridge(Math.ceil(i))) continue;
        const p = road.offset(i, side * (road.half + 0.6));
        const { y } = world.ground(p.x, p.y + 0.3, p.z, sample);
        if (Math.abs(y - p.y) > 0.6) holes.push(`${road.id}@${i} side ${side}: ${(y - p.y).toFixed(1)}`);
      }
    }
    expect(holes).toEqual([]);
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

describe('roads at several levels', () => {
  it('keep every crossing apart, with room to drive under', () => {
    const tight: string[] = [];
    for (const road of world.roads.roads) {
      for (let i = 0; i < road.n; i++) {
        const p = road.at(i);
        for (const h of world.roads.around(p.x, p.z)) {
          if (h.road === road || h.dist > h.road.half) continue;
          const gap = Math.abs(h.y - p.y);
          // Either the same surface, at a junction, or well clear.
          if (gap > 0.35 && gap < 5) tight.push(`${road.id}@${i} ${h.road.id} ${gap.toFixed(2)}`);
        }
      }
    }
    expect(tight).toEqual([]);
  });

  it('stay within a gradient a small car can climb', () => {
    for (const road of world.roads.roads) {
      for (let i = 1; i < road.n; i++) {
        const grade = Math.abs(road.y[i]! - road.y[i - 1]!) / road.step;
        expect(grade, `${road.id}@${i}`).toBeLessThan(0.135);
      }
    }
  });

  it('put the car on the road inside a tunnel, and on the hill above it', () => {
    const road = world.road('motorway');
    let i = 0;
    while (!road.isTunnel(i)) i++;
    const p = road.offset(i + 20, 4);
    expect(world.ground(p.x, p.y + 0.4, p.z, sample).y).toBeCloseTo(p.y, 1);
    expect(world.ground(p.x, 1e4, p.z, sample).y).toBeGreaterThan(p.y + 8);
    expect(world.ceiling(p.x, p.y + 2, p.z)).toBeGreaterThan(p.y + 5);
    expect(world.ceiling(p.x, p.y + 60, p.z)).toBe(Infinity);
  });
});

/** Closest point on a road, looking only near sample `t`. */
function follow(road: Road, t: number, x: number, z: number): { t: number; lat: number } {
  let best = { t, lat: Infinity };
  for (let i = Math.max(0, Math.floor(t) - 6); i < Math.min(road.n - 1, t + 7); i++) {
    const dx = road.x[i + 1]! - road.x[i]!;
    const dz = road.z[i + 1]! - road.z[i]!;
    const px = x - road.x[i]!;
    const pz = z - road.z[i]!;
    const f = clamp((px * dx + pz * dz) / (dx * dx + dz * dz), 0, 1);
    const d = Math.hypot(px - dx * f, pz - dz * f);
    if (d < Math.abs(best.lat)) best = { t: i + f, lat: px * -dz + pz * dx > 0 ? d : -d };
  }
  return best;
}

/** Pure-pursuit driver, used to prove the map is actually drivable. */
function autopilot(road: Road, direction: 1 | -1, cruise: number): { hits: number; worst: number } {
  const car = new Car();
  car.place(world.poseOn(road, direction > 0 ? 4 : road.n - 5, direction), world);
  const goal = direction > 0 ? road.n - 8 : 8;
  const lane = laneOf(road);
  let hits = 0;
  let worst = 0;
  let t = direction > 0 ? 4 : road.n - 5;
  for (let step = 0; step < 400 / FIXED_DT; step++) {
    // Follow on from the last sample: a loop passes under its own beginning.
    const near = follow(road, t, car.x, car.z);
    if (Math.abs(near.lat) > 30) throw new Error(`left ${road.id} near sample ${t.toFixed(0)}`);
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

describe('landmarks and animals', () => {
  it('are all on the map, on dry land and off the road', () => {
    const kinds = new Set(world.sites.places.map((p) => p.kind));
    expect(kinds.size).toBe(13);
    const wrong = world.sites.places.filter((p) => {
      // The aqueduct strides over a road on purpose.
      const near = p.kind === 'aqueduct' ? null : world.roads.nearest(p.x, p.z);
      return p.y < 2 || (near && Math.abs(near.lat) < near.road.half + 2);
    });
    expect(wrong.map((p) => p.kind)).toEqual([]);
  });

  it('leave every road clear', () => {
    const blocked: string[] = [];
    for (const road of world.roads.roads) {
      for (let i = 4; i < road.n - 4; i++) {
        const p = road.offset(i, laneOf(road));
        if (blockers(p.x, p.z, p.y + 0.2, 0.9).length) blocked.push(`${road.id}@${i}`);
      }
    }
    expect(blocked).toEqual([]);
  });

  it('have models that contain only finite numbers', () => {
    const solid = new ChunkedBuilder(128);
    const fine = new ChunkedBuilder(128);
    for (const add of [landmarks, farmyard, beach, woodlandFloor]) add(world, solid, fine);
    for (const g of [...solid.build(), ...fine.build()]) {
      for (const name of ['position', 'normal', 'color']) {
        expect(g.getAttribute(name).array.every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('sit beside a stream that only ever runs downhill', () => {
    for (let z: number = STREAM.from; z < STREAM.to - 1; z++) {
      expect(world.river.level(z + 1)).toBeLessThanOrEqual(world.river.level(z) + 1e-6);
    }
  });
});

describe('driving the map', () => {
  it.each([
    ['highway', 1, 40],
    ['highway', -1, 40],
    ['hills', 1, 26],
    ['hills', -1, 26],
    ['cypress', 1, 18],
    ['cypress', -1, 18],
    ['motorway', 1, 44],
    ['motorway', -1, 44],
    ['pass', 1, 20],
    ['pass', -1, 20],
    ['riviera', 1, 36],
    ['riviera', -1, 36],
    ['levante', 1, 36],
    ['levante', -1, 36],
    ['ring', 1, 40],
    ['ring', -1, 40],
    ['corso', 1, 24],
    ['ponente', -1, 24],
  ] as const)('%s, direction %i, at up to %i m/s', (id, direction, cruise) => {
    const { hits, worst } = autopilot(world.road(id), direction, cruise);
    expect(hits).toBe(0);
    expect(worst).toBeLessThan(2.4);
  });

  it('every slip road, at up to 18 m/s', () => {
    const slips = world.roads.roads.filter((r) => r.kind === 'ramp');
    expect(slips.length).toBe(48);
    for (const road of slips) {
      const { hits, worst } = autopilot(road, 1, 18);
      expect([road.id, hits]).toEqual([road.id, 0]);
      expect(worst).toBeLessThan(2.4);
    }
  });

  it.each(['city', 'town', 'coast', 'fields', 'motorway', 'mountain'] as const)(
    'starts cleanly at %s',
    (id) => {
      const car = new Car();
      const pose = world.spawn(id);
      car.place(pose, world);
      expect(blockers(car.x, car.z, car.y, 2.3)).toEqual([]);
      for (let i = 0; i < 240; i++) {
        car.step({ throttle: 0, brake: 0, steer: 0, handbrake: false }, world);
      }
      expect(Math.hypot(car.x - pose.x, car.z - pose.z)).toBeLessThan(0.5);
      expect(car.wheels.every((w) => w.grounded)).toBe(true);
    },
  );

  it('along every parapet, leaning on it, without tipping over', () => {
    const tipped: string[] = [];
    for (const { road, side, from, to, bridge } of world.rails) {
      if (!bridge || to - from < 8) continue;
      const car = new Car();
      const p = road.offset(from + 2, side * (road.half - 1.6));
      car.place({ x: p.x, y: p.y + 1, z: p.z, yaw: Math.atan2(p.tz, p.tx) }, world);
      car.vx = p.tx * 9;
      car.vz = p.tz * 9;
      // As far as the parapet goes.
      const far = (to - from - 5) * road.step;
      for (let i = 0; i < 480 && car.odometer < far; i++) {
        car.step({ throttle: car.speed < 9 ? 0.5 : 0, brake: 0, steer: side * 0.5, handbrake: false }, world);
        if (Math.abs(car.roll) < 0.3 && Math.abs(car.pitch) < 0.3) continue;
        tipped.push(`${road.id} ${from}-${to} side ${side}`);
        break;
      }
    }
    expect(tipped).toEqual([]);
  });

  it('recovers from anywhere to a clear spot on a road', () => {
    const rng = new Rng(77);
    for (let i = 0; i < 700; i++) {
      const pose = world.recover(
        rng.range(MAP.x0 + 28, MAP.x1 - 28),
        rng.range(MAP.z0 + 28, MAP.z1 - 28),
        rng.range(-3, 3),
      );
      const g = world.ground(pose.x, pose.y ?? 1e4, pose.z, sample);
      expect(g.surface).toBe(Surface.Asphalt);
      expect(blockers(pose.x, pose.z, g.y, CARS.rondine.spec.collisionRadius + 0.2)).toEqual([]);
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
