import { describe, expect, it } from 'vitest';
import { buildLanes } from '../src/life/lanes';
import { Router, trace } from '../src/life/routes';
import { COURSES, courseOf } from '../src/race/courses';
import { clockText, fieldFor, Race } from '../src/race/race';
import { improve, sanitiseRecords } from '../src/race/records';
import { Rival } from '../src/race/rival';
import { LINE, Track } from '../src/race/track';
import { Car } from '../src/vehicle/car';
import { CAR_IDS, CARS } from '../src/vehicle/specs';
import { Surface } from '../src/world/surfaces';
import { World } from '../src/world/world';

const world = World.create();
const lanes = buildLanes(world);
const router = new Router(lanes);
const tracks = COURSES.map((c) => new Track(c, router));
const track = (id: (typeof COURSES)[number]['id']): Track => tracks.find((t) => t.course === courseOf(id))!;

describe('finding the way', () => {
  it('leads to every start from all over the map', () => {
    for (let i = 0; i < lanes.length; i += 23) {
      const from = lanes[i]!.pose(lanes[i]!.length / 2, 0, { x: 0, y: 0, z: 0, yaw: 0 });
      for (const t of tracks) {
        const start = t.at(12);
        const way = router.route([{ ...from }, start]);
        expect(way, `${t.course.id} from lane ${i}`).not.toBeNull();
        const line = trace(way!, 8);
        const end = line.at(-1)!;
        expect(Math.hypot(end.x - start.x, end.z - start.z), t.course.id).toBeLessThan(15);
        // One line, without jumps.
        for (let k = 1; k < line.length; k++) {
          const [a, b] = [line[k - 1]!, line[k]!];
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(16);
        }
      }
    }
  });
});

describe.each(tracks.map((t) => [t.course.id, t] as const))('race track %s', (_, t) => {
  it('keeps to the road, with gates in order', () => {
    const out = { y: 0, surface: Surface.Asphalt };
    let clipped = 0;
    for (let s = 0; s <= t.finish; s += 6) {
      const p = t.at(s);
      const g = world.ground(p.x, p.y + 0.5, p.z, out);
      if (g.surface !== Surface.Asphalt && g.surface !== Surface.Cobble) clipped++;
      expect(Math.abs(g.y - p.y), `height at ${s}`).toBeLessThan(0.8);
    }
    // A tight corner may be cut by a metre.
    expect(clipped).toBeLessThan(4);
    let last = LINE;
    for (const g of t.gates) {
      expect(g.s).toBeGreaterThan(last + 20);
      last = g.s;
    }
    expect(last).toBeCloseTo(t.finish, 3);
    expect(t.length).toBeGreaterThan(t.finish);
  });
});

/** A race with the player's car driven by a rival's driver of its own. */
function simulate(t: Track, seconds: number, drive = true, crash = false) {
  const car = new Car(CARS.rondine.spec);
  const race = new Race(t, car, 'rondine', world);
  car.place(race.grid, world);
  const me = new Rival('rondine', t, { skill: 0.95, side: 0 }, car.spec);
  Object.assign(me, { car });
  for (const c of [car, ...race.rivals.map((r) => r.car)]) c.crash = crash;
  me.s = race.s;
  const around = {
    ground: world.ground.bind(world),
    colliders: world.colliders,
    movers: race.movers,
  };
  let widest = 0;
  let thrown = 0;
  for (let f = 0; f < 60 * seconds; f++) {
    for (let k = 0; k < 2; k++) {
      if (drive && race.phase !== 'count') me.step(around, race.rivals, 0, 0);
      race.step(1);
    }
    race.update(1 / 60);
    // Now and then somebody is hit from the side, hard.
    if (crash && f % 1500 === 1400) {
      const { car: c } = race.rivals[(f / 1500) & 1]!;
      if (Math.hypot(c.x - car.x, c.z - car.z) < 200) {
        const j = c.spec.mass * 11;
        c.push(-Math.sin(c.yaw) * j, Math.cos(c.yaw) * j, c.x, c.z);
        if (c.tumbling) thrown++;
      }
    }
    for (const r of race.rivals) widest = Math.max(widest, Math.abs(r.lat));
    if (race.rivals.every((r) => r.time !== null) && (!drive || race.phase === 'over')) break;
  }
  return { race, car, widest, thrown };
}

describe('racing', () => {
  it.each(['climb', 'town', 'coast'] as const)('everybody gets round %s', (id) => {
    const { race, widest } = simulate(track(id), 240);
    expect(race.phase).toBe('over');
    expect(race.rivals.every((r) => r.time !== null)).toBe(true);
    expect(race.next).toBe(race.track.gates.length);
    expect(widest).toBeLessThan(16);
    // Close enough to be a race.
    const times = race.rivals.map((r) => r.time!);
    expect(Math.max(...times) - Math.min(...times)).toBeLessThan(40);
    expect(Math.abs(Math.min(...times) - race.result!.time)).toBeLessThan(40);
  });

  it('goes on after a crash', () => {
    const { race, thrown } = simulate(track('climb'), 300, true, true);
    expect(thrown).toBeGreaterThan(0);
    expect(race.phase).toBe('over');
    expect(race.rivals.every((r) => r.time !== null)).toBe(true);
  });

  it('waits for the count, then starts the clock', () => {
    const { race } = simulate(track('climb'), 0);
    const start = race.rivals.map((r) => r.s);
    const said: string[] = [];
    for (let i = 0; i < 190; i++) {
      if (race.phase === 'count') race.step(1);
      race.update(1 / 60);
      said.push(...race.take());
    }
    expect(said).toEqual(['count', 'count', 'go']);
    expect(race.rivals.map((r) => r.s)).toEqual(start);
    expect(race.phase).toBe('run');
    expect(race.place).toBe(4);
  });

  it('gives nothing for a short cut', () => {
    const t = track('climb');
    const { race, car } = simulate(t, 0);
    race.update(3);
    race.update(0.1);
    const end = t.gates.at(-1)!;
    car.place(end, world);
    for (let i = 0; i < 30; i++) race.update(1 / 60);
    expect(race.phase).toBe('run');
    expect(race.next).toBe(0);
    expect(race.place).toBe(4);
    // Put back on the road, it is no further than before.
    const back = race.recover();
    const s = t.locate(back.x, back.z, 0, t.length).s;
    expect(s).toBeLessThan(t.gates[0]!.s);
  });

  it('goes through its gates one by one to the finish', () => {
    const t = track('town');
    const { race, car } = simulate(t, 0);
    race.update(3);
    for (const g of t.gates) {
      expect(race.gate).toBe(g);
      car.place(g, world);
      race.update(1 / 60);
    }
    expect(race.phase).toBe('over');
    expect(race.result!.place).toBe(1);
    expect(race.take().filter((e) => e === 'gate')).toHaveLength(t.gates.length);
  });

  it('never lines up two cars of a kind', () => {
    for (const id of CAR_IDS) {
      const field = fieldFor(id, 3);
      expect(new Set([id, ...field]).size).toBe(4);
    }
  });
});

describe('records', () => {
  it('keeps the best time and the best place', () => {
    const one = improve({}, 'city', { time: 100, place: 3 });
    expect(one.best).toBe(true);
    const two = improve(one.records, 'city', { time: 110, place: 1 });
    expect(two.best).toBe(false);
    expect(two.records.city).toEqual({ time: 100, place: 1 });
  });

  it('drops what makes no sense', () => {
    for (const raw of [null, 4, 'x', [], { city: 1 }, { city: { time: -1, place: 1 } }, { nowhere: {} }])
      expect(sanitiseRecords(raw)).toEqual({});
    const good = { city: { time: 71.2, place: 2 } };
    expect(sanitiseRecords({ ...good, town: { time: 5, place: 9 } })).toEqual(good);
  });

  it('tells the time', () => {
    expect(clockText(0)).toBe('0:00.0');
    expect(clockText(59.96)).toBe('0:59.9');
    expect(clockText(102.3)).toBe('1:42.3');
  });
});
