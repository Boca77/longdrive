import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Racing } from '../src/game/racing';
import { buildLanes } from '../src/life/lanes';
import { Router } from '../src/life/routes';
import { advise, bearingOf, SOON } from '../src/life/turns';
import { COURSES, SKOPJE_COURSES } from '../src/race/courses';
import { Lie } from '../src/skopje/lie';
import { CityStreets } from '../src/skopje/streets';
import { SkopjeWorld } from '../src/skopje/world';
import { Car } from '../src/vehicle/car';
import { World } from '../src/world/world';

const skopje = new SkopjeWorld(new Lie(new Uint8Array(gunzipSync(readFileSync('public/skopje/city.sk')))));
const streets = new CityStreets(skopje);

const carAt = (p: { x: number; z: number; y: number; yaw: number }): Car => {
  const car = new Car();
  Object.assign(car, { x: p.x, y: p.y, z: p.z, yaw: p.yaw });
  return car;
};

describe('what a driver is told about the way', () => {
  it('tells left from right, and a bend from a turn', () => {
    expect(bearingOf(-1.5)).toBe('left');
    expect(bearingOf(1.5)).toBe('right');
    expect(bearingOf(0.7)).toBe('soft-right');
    expect(bearingOf(0.2)).toBe('on');
    expect(bearingOf(-3)).toBe('back');
  });

  it('counts down to a turn, forgets it once it is behind, and ends with where one is going', () => {
    const corners = [
      { bearing: 'left' as const, name: 'Илинденска', left: 1500 },
      { bearing: 'right' as const, name: '', left: 300 },
    ];
    expect(advise(corners, 1500 + SOON + 50, 'x')).toMatchObject({ bearing: 'on', away: SOON + 50 });
    expect(advise(corners, 1700, 'x')).toEqual({
      bearing: 'left',
      name: 'Илинденска',
      away: 200,
      left: 1700,
    });
    expect(advise(corners, 1400, 'x')).toMatchObject({ bearing: 'on', away: 1100 });
    expect(advise(corners, 200, 'x')).toEqual({ bearing: 'there', name: 'x', away: 200, left: 200 });
  });
});

/** Follows a way to its end, and notes all that is said along it. */
function heard(racing: Racing, car: Car): { said: string[]; left: number[]; end: string | null } {
  const said: string[] = [];
  const left: number[] = [];
  const way = [...racing.everything().way];
  let end: string | null = null;
  for (const p of way) {
    [car.x, car.z] = [p.x, p.z];
    end = racing.update(0.1, car);
    if (end) break;
    const a = racing.advice(car)!;
    left.push(a.left);
    const what = `${a.bearing} ${a.name}`.trim();
    if (said.at(-1) !== what) said.push(what);
  }
  return { said, left, end };
}

describe('a waypoint in Skopje', () => {
  const racing = new Racing(streets, SKOPJE_COURSES);

  it('looks away from the end of a blind alley, wherever one comes from', () => {
    const arms = new Map<number, number>();
    for (const e of skopje.lie.edges)
      if (e.way < 9) for (const n of [e.a, e.b]) arms.set(n, (arms.get(n) ?? 0) + 1);
    const blind = skopje.lie.edges
      .filter((e) => e.way === 6 && !e.oneway && arms.get(e.b) === 1)
      .slice(0, 40);
    expect(blind.length).toBe(40);
    for (const { line: l } of blind) {
      const [x, z] = [l.at(-2)!, l.at(-1)!];
      const back = Math.atan2(l.at(-3)! - z, l.at(-4)! - x);
      for (const yaw of [back, back + Math.PI]) {
        // Not where the map ends, nor where another street happens to be as close.
        const pose = skopje.onRoad(x, z, yaw)?.pose;
        if (!pose || Math.hypot(pose.x - x, pose.z - z) > 4) continue;
        expect(Math.cos(pose.yaw - back)).toBeGreaterThan(0);
      }
    }
  });

  it('goes onto the road that is pointed at, in the lane that leads away', () => {
    const road = skopje.lie.edges.find((e) => e.oneway && /Партизански/.test(e.name) && e.line.length > 6)!;
    const [x, z] = [road.line[2]!, road.line[3]!];
    // A finger is not that steady.
    const { pose, name } = skopje.onRoad(x + 9, z + 9, 0, 20)!;
    expect(name).toMatch(/^Bulevar Partizanski/);
    expect(Math.hypot(pose.x - x, pose.z - z)).toBeLessThan(45);
    // Nobody can be put outside the map.
    expect(skopje.onRoad(-20000, 0, 0)).toBeNull();
  });

  it('leads there by turns, street by street, and says when one has arrived', () => {
    const from = skopje.spawn('square' as never);
    const { pose, name } = skopje.onRoad(-2900, -600, 0, 40)!;
    const car = carAt({ ...from, y: from.y! - 1 });
    racing.mark({ x: pose.x, z: pose.z, y: pose.y! - 1, r: 14, name, pose }, car);
    expect(racing.togo!).toBeGreaterThan(2500);
    const { said, left, end } = heard(racing, car);
    expect(end).toBe('marked');
    expect(racing.waypoint).toBeNull();
    expect(said.length).toBeGreaterThan(2);
    // Most streets in the city have a name, and nobody is told to turn at every bend.
    expect(said.some((s) => /^(soft-)?(left|right) \S/.test(s))).toBe(true);
    expect(said.length).toBeLessThan(30);
    expect(said.at(-1)).toBe(`there ${name}`.trim());
    for (let i = 1; i < left.length; i++) expect(left[i]!).toBeLessThanOrEqual(left[i - 1]! + 9);
  });

  it('can be set on any street, so that one can be put there', () => {
    let missed = 0;
    let n = 0;
    for (const e of skopje.lie.edges) {
      if (e.way > 8 || e.id % 23) continue;
      const k = (e.line.length >> 2) * 2;
      const [x, z] = [e.line[k]!, e.line[k + 1]!];
      if (!skopje.lie.inside(x, z, 60)) continue;
      n++;
      const at = skopje.onRoad(x, z, 0)!;
      if (Math.hypot(at.pose.x - x, at.pose.z - z) > e.width + 6) missed++;
      expect(Number.isFinite(at.pose.y)).toBe(true);
    }
    expect(n).toBeGreaterThan(500);
    expect(missed / n).toBeLessThan(0.02);
  });
});

describe('a waypoint on the Riviera', () => {
  const world = World.create();
  const racing = new Racing(new Router(buildLanes(world)), COURSES);

  it('leads from the city to the mountains', () => {
    const from = world.spawn('city');
    const { pose, name } = world.onRoad(-90, -1112, 0)!;
    const car = carAt({ ...from, y: world.ground(from.x, 500, from.z, { y: 0, surface: 0 }).y });
    racing.mark(
      { x: pose.x, z: pose.z, y: pose.y === undefined ? undefined : pose.y - 1, r: 14, name, pose },
      car,
    );
    expect(racing.everything().flag).toMatchObject({ x: pose.x, z: pose.z });
    const { said, end } = heard(racing, car);
    expect(end).toBe('marked');
    expect(said.some((s) => /left|right/.test(s))).toBe(true);
    // The hairpins of the pass are bends, not turns.
    expect(said.length).toBeLessThan(24);
  });

  it('says how far the island is, though no road leads there', () => {
    const from = world.spawn('city');
    const y = world.ground(from.x, 500, from.z, { y: 0, surface: 0 }).y;
    const { pose } = world.onRoad(2120, 800, 0)!;
    racing.mark({ x: pose.x, z: pose.z, r: 14, name: 'Island', pose }, carAt({ ...from, y }));
    expect(racing.byRoad).toBe(false);
    const a = racing.advice(carAt({ ...from, y }))!;
    expect(a).toMatchObject({ bearing: 'there', name: 'Island' });
    expect(a.left).toBeCloseTo(Math.hypot(pose.x - from.x, pose.z - from.z), -1);
  });

  it('is not put in the middle of the sea', () => {
    expect(world.onRoad(-1200, 3000, 0)).toBeNull();
  });
});
