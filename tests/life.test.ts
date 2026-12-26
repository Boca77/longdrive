import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math';
import { Animals, SPECIES } from '../src/life/animals';
import { buildLanes, type Lane } from '../src/life/lanes';
import { dressUp, People } from '../src/life/people';
import { type Driver, Traffic, VEHICLE_KINDS, VEHICLES } from '../src/life/traffic';
import { beastGeometry } from '../src/render/props/beasts';
import { festoonLines } from '../src/render/props/festoons';
import { FOLK_PARTS, folkGeometry } from '../src/render/props/folk';
import { vehicleGeometry } from '../src/render/props/vehicles';
import { Car, type CarInput, FIXED_DT } from '../src/vehicle/car';
import { aspectOf } from '../src/world/signals';
import { World } from '../src/world/world';

let world: World;
let lanes: readonly Lane[];
const coast: CarInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const STEP = 1 / 30;

const driver = (x: number, z: number, yaw = 0, v = 0): Driver => ({
  x,
  z,
  y: world.ground(x, 1e4, z, { y: 0, surface: 0 }).y,
  yaw,
  vx: Math.cos(yaw) * v,
  vz: Math.sin(yaw) * v,
});
const on = (kind: Lane['kind'], at = 0.5): Driver => {
  const lane = lanes.filter((l) => l.kind === kind).sort((a, b) => b.length - a.length)[0]!;
  const p = lane.pose(lane.length * at, 0, { x: 0, y: 0, z: 0, yaw: 0 });
  return { x: p.x, y: p.y, z: p.z, yaw: p.yaw, vx: 0, vz: 0 };
};
/** Whether two rectangles on the ground overlap by more than a scrape. */
const overlap = (
  a: { x: number; z: number; yaw: number },
  al: number,
  aw: number,
  b: typeof a,
  bl: number,
  bw: number,
) => {
  for (const yaw of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const reach = (o: typeof a, l: number, w: number): number =>
      Math.abs(Math.cos(o.yaw) * c + Math.sin(o.yaw) * s) * (l / 2) +
      Math.abs(-Math.sin(o.yaw) * c + Math.cos(o.yaw) * s) * (w / 2);
    if (Math.abs((a.x - b.x) * c + (a.z - b.z) * s) > reach(a, al, aw) + reach(b, bl, bw) - 0.35)
      return false;
  }
  return true;
};

beforeAll(() => {
  world = World.create();
  lanes = buildLanes(world);
}, 60_000);

describe('Lanes', () => {
  it('always lead somewhere, without a jump', () => {
    expect(lanes.length).toBeGreaterThan(150);
    const a = { x: 0, y: 0, z: 0, yaw: 0 };
    const b = { ...a };
    for (const lane of lanes) {
      expect(lane.exits.some((e) => e.at >= lane.length - 0.5)).toBe(true);
      for (const e of lane.exits) {
        lane.pose(e.at, 0, a);
        e.lane.pose(e.s, 0, b);
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1.5);
        expect(Math.abs(a.y - b.y)).toBeLessThan(0.6);
      }
    }
  });
});

describe('Traffic', () => {
  it.each(['avenue', 'block', 'highway', 'motorway', 'pass'] as const)(
    'keeps moving without crashing: %s',
    (kind) => {
      const traffic = new Traffic(world, 11);
      const me = on(kind);
      // Watch from beside the road.
      me.x -= Math.sin(me.yaw) * 60;
      me.z += Math.cos(me.yaw) * 60;
      traffic.populate(me);
      expect(traffic.vehicles.length).toBeGreaterThan(5);
      let crashes = 0;
      let moved = 0;
      let frames = 0;
      for (let i = 0; i < 60 / STEP; i++) {
        traffic.update(STEP, me);
        if (i % 6) continue;
        const all = traffic.vehicles;
        for (const [j, v] of all.entries()) {
          frames++;
          moved += v.v;
          for (const o of all.slice(j + 1)) {
            if (Math.hypot(v.x - o.x, v.z - o.z) > 12 || Math.abs(v.y - o.y) > 2.5) continue;
            if (overlap(v, v.spec.length, v.spec.width, o, o.spec.length, o.spec.width)) crashes++;
          }
        }
      }
      expect(moved / frames).toBeGreaterThan(5);
      expect(crashes / frames).toBeLessThan(0.004);
      expect(traffic.vehicles.length).toBeLessThanOrEqual(traffic.limit);
    },
  );

  it.each([1, 3, 4])('stops at red lights, and goes on green (%i)', (seed) => {
    const traffic = new Traffic(world, seed);
    const me = on('block');
    traffic.populate(me);
    let through = 0;
    let jumped = 0;
    const last = new Map<number, Lane>();
    for (let i = 0; i < 120 / STEP; i++) {
      traffic.update(STEP, me);
      for (const v of traffic.vehicles) {
        const was = last.get(v.id);
        last.set(v.id, v.lane);
        const { signal } = v.lane;
        if (!signal || !was || was === v.lane) continue;
        through++;
        // Whoever could no longer stop may still clear the line, but never into the others' green.
        const across = signal.axis === 'u' ? 'v' : 'u';
        if (aspectOf(across, signal.offset, traffic.clock) === 'green') jumped++;
      }
    }
    expect(through).toBeGreaterThan(20);
    expect(jumped).toBe(0);
  });

  it('stops for a parked player, and hoots', () => {
    const traffic = new Traffic(world, 5);
    const me = on('block');
    traffic.populate(me);
    let hoots = 0;
    for (let i = 0; i < 90 / STEP; i++) {
      traffic.update(STEP, me);
      hoots += traffic.honks.length;
      traffic.honks.length = 0;
      for (const v of traffic.vehicles) {
        if (Math.abs(v.y - me.y) > 2 || Math.hypot(v.x - me.x, v.z - me.z) > 14) continue;
        expect(overlap(v, v.spec.length, v.spec.width, me, 4.1, 1.7)).toBe(false);
      }
    }
    expect(hoots).toBeGreaterThan(0);
  });

  it('can be switched off', () => {
    const traffic = new Traffic(world, 5);
    traffic.limit = 0;
    const me = on('avenue');
    traffic.populate(me);
    for (let i = 0; i < 100; i++) traffic.update(STEP, me);
    expect(traffic.vehicles).toHaveLength(0);
  });

  it('gives way when the player runs into it, and weighs what it should', () => {
    const shove = (kind: 'hatch' | 'lorry'): { lost: number; pushed: number } => {
      const traffic = new Traffic(world, 5);
      const me = on('highway', 0.4);
      traffic.populate(me);
      const v = traffic.vehicles.find((o) => o.kind === kind)!;
      expect(v).toBeDefined();
      traffic.vehicles.length = 0;
      traffic.vehicles.push(v);
      v.v = v.vx = v.vz = 0;
      const car = new Car();
      const back = 9;
      car.place({ x: v.x - Math.cos(v.yaw) * back, z: v.z - Math.sin(v.yaw) * back, yaw: v.yaw }, world);
      car.vx = Math.cos(v.yaw) * 16;
      car.vz = Math.sin(v.yaw) * 16;
      const from = { x: v.x, z: v.z };
      v.dazed = 9;
      for (let i = 0; i < 1.2 / FIXED_DT; i++) {
        car.step(coast, world);
        if (i % 4 === 0) traffic.update(FIXED_DT * 4, car);
      }
      return { lost: 16 - car.speed, pushed: Math.hypot(v.x - from.x, v.z - from.z) };
    };
    const small = shove('hatch');
    const large = shove('lorry');
    expect(small.pushed).toBeGreaterThan(0.4);
    expect(large.pushed).toBeLessThan(small.pushed);
    expect(large.lost).toBeGreaterThan(small.lost);
  });
});

describe('People', () => {
  it('stand on open ground', () => {
    const people = new People(world);
    expect(people.all.length).toBeGreaterThan(300);
    const inside = people.all.filter(
      (p) => p.act !== 'sit' && p.act !== 'lie' && world.colliders.blocks(p.x, p.y + 0.9, p.z, 0.1),
    );
    expect(inside.length / people.all.length).toBeLessThan(0.02);
  });

  it('are never run over', () => {
    const people = new People(world);
    // Straight at a crowd, wherever the crowd is thickest.
    const targets = people.all.filter((p) => p.path).filter((_, i) => i % 9 === 0);
    let dodged = 0;
    for (const target of targets) {
      const yaw = target.phase;
      const v = 14;
      const me = driver(target.x - Math.cos(yaw) * 28, target.z - Math.sin(yaw) * 28, yaw, v);
      for (let i = 0; i < 3.5 / STEP; i++) {
        me.x += me.vx * STEP;
        me.z += me.vz * STEP;
        me.y = target.y;
        people.update(STEP, me, 0);
        for (const p of people.near) {
          if (Math.abs(p.y - me.y) > 1.5) continue;
          const f = (p.x - me.x) * Math.cos(yaw) + (p.z - me.z) * Math.sin(yaw);
          const r = -(p.x - me.x) * Math.sin(yaw) + (p.z - me.z) * Math.cos(yaw);
          expect(Math.abs(f) < 1.9 && Math.abs(r) < 0.75).toBe(false);
        }
      }
      dodged += people.shouts.length;
      people.shouts.length = 0;
    }
    expect(dodged).toBeGreaterThan(0);
  });
});

describe('Animals', () => {
  it('of every kind live out there, on their feet', () => {
    const { all } = new Animals(world, new People(world));
    for (const s of SPECIES) expect(all.filter((a) => a.species === s).length).toBeGreaterThan(8);
    for (const a of all) {
      if (a.owner) continue;
      expect(world.colliders.blocks(a.x, a.y + 0.4, a.z, 0.1)).toBe(false);
      expect(a.y).toBeGreaterThan(0);
    }
  });

  it('bolt from a car, and come home afterwards', () => {
    const animals = new Animals(world, new People(world));
    const deer = animals.all.find((a) => a.species === 'deer')!;
    const from = { x: deer.x, z: deer.z };
    const me = driver(deer.x - 20, deer.z, 0, 10);
    for (let i = 0; i < 3 / STEP; i++) animals.update(STEP, me);
    expect(Math.hypot(deer.x - from.x, deer.z - from.z)).toBeGreaterThan(5);
    const quiet = driver(from.x - 90, from.z);
    for (let i = 0; i < 60 / STEP; i++) animals.update(STEP, quiet);
    expect(Math.hypot(deer.x - from.x, deer.z - from.z)).toBeLessThan(14);
  });
});

describe('Models of the living', () => {
  const size = (g: ReturnType<typeof folkGeometry>): { x: number; y: number; z: number } => {
    const p = g.getAttribute('position');
    expect(p.count).toBeGreaterThan(0);
    for (const n of p.array) if (!Number.isFinite(n)) throw new Error('not a number');
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    return { x: max.x - min.x, y: max.y - min.y, z: max.z - min.z };
  };

  it('are whole, and the size they claim to be', () => {
    for (const part of FOLK_PARTS) expect(size(folkGeometry(part)).y).toBeLessThan(4);
    for (const s of SPECIES) {
      for (const part of ['body', 'head', 'leg'] as const)
        expect(size(beastGeometry(s, part)).x).toBeLessThan(2.4);
    }
    for (const kind of VEHICLE_KINDS) {
      for (const fine of [true, false]) {
        const g = vehicleGeometry(kind, fine);
        const long = Math.max(size(g.paint).x, size(g.trim).x);
        expect(long).toBeLessThan(VEHICLES[kind].length + 0.8);
        expect(long).toBeGreaterThan(VEHICLES[kind].length * 0.55);
      }
    }
  });

  it('are closed at the front and at the back', () => {
    const both = new MeshBasicMaterial({ side: DoubleSide });
    const ray = new Raycaster();
    for (const [kind, top, half] of [
      ['hatch', 1, 0.5],
      ['van', 1.6, 0.6],
      ['lorry', 1.6, 0.8],
      ['coach', 2.4, 0.7],
      ['bus', 2.6, 0.9],
    ] as const) {
      const g = vehicleGeometry(kind, true);
      const parts = [g.paint, g.trim, g.lamps].map((p) => new Mesh(p, both));
      for (const d of [-1, 1])
        for (let y = 0.6; y <= top; y += 0.2)
          for (let z = -half; z <= half + 0.01; z += half / 4) {
            ray.set(new Vector3(-d * 20, y + 0.013, z + 0.011), new Vector3(d, 0, 0));
            const hit = ray.intersectObjects(parts)[0];
            // What is seen first is an outside, not the far wall from within.
            expect(hit && hit.face!.normal.x * d, `${kind} ${d} ${y} ${z}`).toBeLessThan(0.05);
          }
    }
  });

  it('dress differently', () => {
    const rng = new Rng(3);
    const looks = new Set(Array.from({ length: 40 }, () => JSON.stringify(dressUp(rng))));
    expect(looks.size).toBeGreaterThan(35);
  });
});

describe('street life', () => {
  it('hangs garlands from wall to wall, clear of the traffic', () => {
    const lines = festoonLines(world);
    expect(lines.length).toBeGreaterThan(20);
    for (const { from, to, sag } of lines) {
      const span = Math.hypot(to[0] - from[0], to[2] - from[2]);
      expect(span).toBeLessThan(45);
      for (let t = 0; t <= 1; t += 0.1) {
        const x = from[0] + (to[0] - from[0]) * t;
        const z = from[2] + (to[2] - from[2]) * t;
        const y = from[1] + (to[1] - from[1]) * t - 4 * sag * t * (1 - t);
        const ground = world.ground(x, y, z, { y: 0, surface: 0 }).y;
        expect(y - ground, `garland at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBeGreaterThan(3);
      }
    }
  });

  it('has musicians with room to play, and dancers beside them', () => {
    const people = new People(world);
    expect(people.music.length).toBeGreaterThan(3);
    for (const { x, z } of people.music) {
      const { y } = world.ground(x, 1e4, z, { y: 0, surface: 0 });
      expect(world.colliders.blocks(x, y + 1, z, 0.3), `music at ${x}, ${z}`).toBe(false);
    }
  });
});
