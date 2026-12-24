import { PerspectiveCamera } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math';
import { Studio } from '../src/game/studio';
import { Traffic } from '../src/life/traffic';
import { Car, FIXED_DT } from '../src/vehicle/car';
import { coast, flat } from '../src/vehicle/proving';
import { CAR_IDS, CARS } from '../src/vehicle/specs';
import { inMap } from '../src/world/land';
import { MAP } from '../src/world/nature';
import {
  footing,
  highest,
  join,
  KINDS,
  lay,
  newPiece,
  type Piece,
  PIECE_KINDS,
  sanitisePieces,
  shapeOf,
  toPiece,
  toWorldOf,
  trim,
  Works,
} from '../src/world/works';
import { type DrivingWorld, World } from '../src/world/world';

/** A plain with something built on it. */
function plain(...pieces: Piece[]): DrivingWorld {
  const bare = flat();
  const works = new Works(bare.colliders, () => 0);
  for (const p of pieces) works.add(p);
  return {
    ...bare,
    ground(x, y, z, out) {
      bare.ground(x, y, z, out);
      const on = works.over(x, y, z);
      out.built = !!on && on.y > out.y;
      if (on && on.y > out.y) out.y = on.y;
      return out;
    },
  };
}

const piece = (kind: Piece['kind'], more: Partial<Piece> = {}): Piece =>
  trim({ ...newPiece(kind), x: 60, ...more });

/** Drives straight on from in front of it, and says how that went. */
function run(id: (typeof CAR_IDS)[number], world: DrivingWorld, v: number, x: number, z = 0, yaw = 0) {
  const car = new Car(CARS[id].spec);
  car.place({ x, y: 1, z, yaw }, world);
  car.vx = Math.cos(yaw) * v;
  car.vz = Math.sin(yaw) * v;
  let [top, hit, tipped] = [0, 0, 0];
  for (let t = 0; t < 9; t += FIXED_DT) {
    car.step({ ...coast, throttle: car.speed < v ? 1 : 0 }, world);
    top = Math.max(top, car.y);
    hit = Math.max(hit, car.takeImpact());
    tipped = Math.max(tipped, Math.abs(car.pitch));
    if (Math.abs(car.x) > 400) break;
  }
  return { car, top, hit, tipped };
}

describe('pieces', () => {
  for (const kind of PIECE_KINDS.filter((k) => !['hoop', 'deck', 'landing'].includes(k)))
    it(`lets every car over a ${KINDS[kind].name.toLowerCase()}, however steep and fast`, () => {
      const usual = piece(kind);
      const steep = piece(kind);
      steep.high = highest(steep);
      for (const p of [usual, steep])
        for (const id of CAR_IDS)
          for (const v of [9, 25, 95]) {
            const { car, top, hit } = run(
              id,
              plain(p),
              v,
              60 - Math.max(6, v * 0.3),
              kind === 'bank' ? 1.5 : 0,
            );
            const what = `${id} at ${v} over ${p.high}`;
            expect(car.x, what).toBeGreaterThan(60 + p.long);
            expect(hit, what).toBeLessThan(1);
            const highest = shapeOf(p, kind === 'waves' ? p.long / 10 : p.long * 0.5, 0);
            expect(top, what).toBeGreaterThan(highest * 0.8);
            expect(Number.isFinite(car.y)).toBe(true);
          }
    });

  it('stand in the way from behind and from the side', () => {
    const p = piece('ramp', { high: 4, long: 16 });
    for (const id of CAR_IDS) {
      const behind = run(id, plain(p), 14, 100, 0, Math.PI);
      expect(behind.car.x, id).toBeGreaterThan(60 + p.long);
      expect(behind.top, id).toBeLessThan(1.6);
      const beside = run(id, plain(p), 10, 60 + p.long * 0.75, -20, Math.PI / 2);
      expect(beside.car.z, id).toBeLessThan(-p.wide / 2);
      expect(beside.top, id).toBeLessThan(1.6);
    }
  });

  it('can be driven under when they are up on legs', () => {
    const p = piece('deck', { high: 5, wide: 12 });
    for (const id of CAR_IDS) {
      const { car, top } = run(id, plain(p), 20, 20);
      expect(car.x, id).toBeGreaterThan(60 + p.long);
      expect(top, id).toBeLessThan(1.6);
    }
  });

  it('lie on slopes with their foot on the ground', () => {
    const hill = (x: number, z: number): number => x * 0.12 - z * 0.05 + 0.4 * Math.sin(x * 0.2);
    for (let yaw = 0; yaw < 6; yaw += 0.7) {
      const p = lay(piece('ramp', { yaw }), hill);
      const foot = toWorldOf(p, 0, 0);
      expect(footing(p, 0, 0)).toBeCloseTo(hill(foot.x, foot.z), 5);
      for (const u of [4, 9, 14]) {
        const at = toWorldOf(p, u, 0);
        expect(footing(p, u, 0) + shapeOf(p, u, 0)).toBeGreaterThan(hill(at.x, at.z) - 0.1);
      }
    }
  });

  it('join up at the same height and in line', () => {
    const ramp = piece('ramp', { yaw: 0.4 });
    const lip = toWorldOf(ramp, ramp.long, 0);
    const deck = piece('deck', { x: lip.x + 1, z: lip.z - 1, yaw: 0 });
    expect(join(deck, [ramp], () => 0)).toBe(true);
    expect(deck.yaw).toBeCloseTo(0.4);
    expect(footing(deck, 0, 0) + shapeOf(deck, 0, 0)).toBeCloseTo(ramp.high);
    const landing = piece('landing', { ...toWorldOf(deck, deck.long + 1, 0), yaw: 0.2 });
    expect(join(landing, [ramp, deck], () => 0)).toBe(true);
    expect(footing(landing, 0, 0) + shapeOf(landing, 0, 0)).toBeCloseTo(ramp.high);
    expect(footing(landing, landing.long, 0)).toBeCloseTo(0);
    // Pointing anywhere at a ramp means its top.
    const next = piece('deck', { ...toWorldOf(ramp, 2, 0) });
    expect(join(next, [ramp], () => 0, 3.5, ramp)).toBe(true);
    expect(Math.hypot(next.x - lip.x, next.z - lip.z)).toBeLessThan(0.01);
    // Not to something far off.
    expect(join(piece('ramp', { x: 0, z: 40 }), [ramp, deck], () => 0)).toBe(false);
  });

  it('keep only what makes sense of what was saved', () => {
    const good = { ...piece('kicker'), y: 3 };
    expect(sanitisePieces([good])).toEqual([good]);
    for (const bad of [
      null,
      'x',
      {},
      [{ kind: 'moon' }],
      [null, 3],
      [{ ...good, x: 'a' }],
      [{ ...good, y: NaN }],
    ])
      expect(sanitisePieces(bad)).toEqual([]);
    const [p] = sanitisePieces([{ ...good, long: 9000, high: 9000, coat: 77 }]);
    expect(p!.long).toBe(KINDS.kicker.long![1]);
    expect(p!.high).toBe(highest(p!));
    expect(p!.coat).toBeLessThan(5);
    expect(sanitisePieces(Array(500).fill(good)).length).toBe(120);
  });
});

describe('the studio', () => {
  let world: World;
  let studio: Studio;
  const camera = new PerspectiveCamera(58, 1.8, 0.1, 5000);
  beforeAll(() => {
    world = World.create();
    studio = new Studio(world);
  }, 60_000);

  /** Looks down at a place from above it, and builds there. */
  const build = (x: number, z: number, kind: Piece['kind'], over = 30): Piece | undefined => {
    const before = world.works.pieces.length;
    studio.pick(kind);
    // The camera keeps its distance from the ground, and looks a little ahead.
    Object.assign(studio.flight, { x: x - 6, z, y: world.footAt(x, z) + over, yaw: 0, pitch: -1.3 });
    studio.update(0.016, camera, null);
    studio.place();
    return world.works.pieces.length > before ? world.works.pieces[before] : undefined;
  };

  it('builds anywhere on the map', () => {
    const rng = new Rng(5);
    for (let i = 0; i < 400; i++) {
      const [x, z] = [rng.range(MAP.x0 + 40, MAP.x1 - 40), rng.range(MAP.z0 + 40, MAP.z1 - 40)];
      // Beyond one corner there are only painted mountains.
      if (!inMap(x, z) || !inMap(x + 12, z)) continue;
      const p = build(x, z, PIECE_KINDS[i % PIECE_KINDS.length]!);
      expect(p, `${x | 0}, ${z | 0}`).toBeDefined();
      expect(Math.hypot(p!.x - x, p!.z - z), `${x | 0}, ${z | 0}`).toBeLessThan(60);
      expect(p!.y, `${x | 0}, ${z | 0}`).toBeGreaterThanOrEqual(world.footAt(p!.x, p!.z, p!.y + 0.5) - 0.2);
      studio.undo();
    }
    expect(world.works.pieces.length).toBe(0);
  });

  it('builds on roofs and in front of garages', () => {
    const house = world.buildings.find((b) => b.height > 9)!;
    const p = build(house.x, house.z, 'hoop', 60)!;
    expect(p.y).toBeGreaterThan(world.footAt(house.x, house.z) + 4);
    studio.undo();
    const { place } = world.sites.workshops[0]!;
    expect(build(place.x, place.z + 8, 'ramp')).toBeDefined();
    studio.undo();
  });

  it('takes back, moves, copies and changes what was built', () => {
    const p = build(-200, 780, 'ramp')!;
    const was = JSON.stringify(p);
    studio.choose(p);
    for (const high of [2, 3, 4]) studio.measure('high', high);
    expect(p.high).toBe(4);
    // One pull at a slider is one step.
    studio.undo();
    expect(JSON.stringify(world.works.pieces[0])).toBe(was);
    studio.choose(world.works.pieces[0]!);
    studio.move();
    expect(world.works.pieces.length).toBe(0);
    studio.end();
    expect(JSON.stringify(world.works.pieces[0])).toBe(was);
    studio.choose(world.works.pieces[0]!);
    studio.remove();
    expect(world.works.any).toBe(false);
  });

  it('knows where a car will come down', () => {
    const p = piece('ramp', { x: 40, long: 20, high: 3.5 });
    const stub = { ...plain(p), footAt: () => 0 } as unknown as World;
    const s = new Studio(stub);
    s.chosen = p;
    for (const v of [15, 25]) {
      s.speed = v;
      const end = s.leap().at(-1)!;
      const car = new Car(CARS.rondine.spec);
      const world = plain(p);
      car.place({ x: 20, z: 0, yaw: 0 }, world);
      car.vx = v;
      let flown = false;
      for (let t = 0; t < 9; t += FIXED_DT) {
        car.step({ ...coast, throttle: car.speed < v ? 1 : 0 }, world);
        if (car.x > 60 + 2 && !car.grounded) flown = true;
        if (flown && car.grounded) break;
      }
      expect(Math.abs(car.x - end.x), `at ${v}`).toBeLessThan(0.2 * (end.x - 60) + 3);
    }
  });

  it('keeps traffic out of what is in the road, and clears the way for races', () => {
    const { works } = world;
    const traffic = new Traffic(world, 3);
    // Across several streets of the centre.
    const road = traffic.lanes.filter((l) => l.kind === 'avenue' || l.kind === 'street').slice(0, 40);
    let n = 0;
    for (const lane of road) {
      if (lane.length < 60 || n >= 8) continue;
      const at = lane.pose(lane.length / 2, 0, { x: 0, y: 0, z: 0, yaw: 0 });
      works.add(piece('ramp', { x: at.x, y: at.y, z: at.z, yaw: at.yaw }));
      n++;
    }
    expect(n).toBeGreaterThan(3);
    const first = works.pieces[0]!;
    traffic.survey();
    const player = { x: first.x, y: first.y, z: first.z, yaw: 0, vx: 0, vz: 0 };
    traffic.populate(player);
    let met = 0;
    for (let t = 0; t < 60; t += 1 / 30) {
      traffic.update(1 / 30, player);
      for (const v of traffic.vehicles) if (works.blocks(v.x, v.y, v.z, 0, 3)) met++;
    }
    expect(traffic.vehicles.length).toBeGreaterThan(4);
    expect(met).toBe(0);
    const mid = toWorldOf(first, first.long * 0.8, 0);
    const sample = { y: 0, surface: 0 as const };
    const high = world.ground(mid.x, first.y + 9, mid.z, { ...sample }).y;
    works.store(true);
    expect(world.ground(mid.x, first.y + 9, mid.z, { ...sample }).y).toBeLessThan(high - 1);
    works.store(false);
    expect(world.ground(mid.x, first.y + 9, mid.z, { ...sample }).y).toBeCloseTo(high);
    expect(toPiece(first, mid.x, mid.z).u).toBeCloseTo(first.long * 0.8);
    works.clear();
    world.movers = [];
  });

  it('finds the trees that have to make room', () => {
    const tree = world.scatter.trees.find((t) => t.x > 0 && world.footAt(t.x, t.z) > 4)!;
    world.works.add(piece('ramp', { x: tree.x - 8, z: tree.z, y: tree.y, long: 20, high: 4 }));
    expect(world.works.things().some((c) => Math.hypot(c.x - tree.x, c.z - tree.z) < 0.5)).toBe(true);
    world.works.clear();
    expect(world.works.things()).toEqual([]);
  });
});
