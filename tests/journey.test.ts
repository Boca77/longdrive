import { beforeEach, describe, expect, it } from 'vitest';
import { Journey, sanitiseLog } from '../src/game/journey';
import { buildLanes } from '../src/life/lanes';
import { Router } from '../src/life/routes';
import { findSights, type Sight } from '../src/world/sights';
import { World } from '../src/world/world';

const sight = (id: string, x: number, r = 20): Sight => ({ id, name: id, line: '', clue: '', x, z: 0, r });
const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  globalThis.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  } as unknown as Storage;
});

/** Stays somewhere for a second and says what came of it. */
const stay = (j: Journey, x: number, seconds = 1) => {
  let news = null;
  for (let t = 0; t < seconds; t += 0.1) news = j.update(0.1, { x, z: 0 }) ?? news;
  return news;
};

describe('the journey', () => {
  const all = [sight('a', 0), sight('b', 100), sight('inner', 100, 5)];

  it('finds a place once, and the last one is the last', () => {
    const j = new Journey(all);
    expect(stay(j, 0)).toMatchObject({ first: true, all: false, sight: { id: 'a' } });
    expect(stay(j, 0)).toBeNull();
    expect(stay(j, 60)).toBeNull();
    // Of two that overlap, the smaller comes first.
    expect(stay(j, 100)?.sight.id).toBe('inner');
    expect(stay(j, 112)).toMatchObject({ first: true, all: true, sight: { id: 'b' } });
  });

  it('is quiet about a place left only just now, but not for ever', () => {
    const j = new Journey(all);
    stay(j, 0);
    stay(j, 300);
    expect(stay(j, 0)).toBeNull();
    stay(j, 300, 120);
    expect(stay(j, 0)).toMatchObject({ first: false });
  });

  it('takes no notice of a car that only clips the edge', () => {
    const j = new Journey(all);
    expect(stay(j, 0, 0.2)).toBeNull();
    expect(j.log.found).toEqual([]);
  });

  it('is there again on the next visit', () => {
    const j = new Journey(all);
    stay(j, 0);
    j.drive(1234);
    j.save();
    const next = new Journey(all);
    expect(next.log).toEqual({ found: ['a'], driven: 1234 });
    expect(next.has(all[0]!)).toBe(true);
  });

  it('makes sense of whatever is stored', () => {
    const none = { found: [], driven: 0 };
    for (const raw of [null, 3, 'x', [], { found: 'a', driven: 'far' }, { driven: -4 }, { driven: Infinity }])
      expect(sanitiseLog(raw, ['a'])).toEqual(none);
    expect(sanitiseLog({ found: ['zz', 'a', 'a'], driven: 5 }, ['a', 'b'])).toEqual({
      found: ['a'],
      driven: 5,
    });
  });
});

describe('the places', () => {
  const world = World.create();
  const sights = findSights(world);

  it('are all there, and each is itself', () => {
    expect(sights).toHaveLength(26);
    for (const key of ['id', 'name', 'clue', 'line'] as const) {
      expect(new Set(sights.map((s) => s[key])).size, key).toBe(sights.length);
    }
  });

  it('are on land, and near enough to a road or a track to be come by', () => {
    const lanes = new Router(buildLanes(world));
    for (const s of sights) {
      const road = world.roads.nearest(s.x, s.z)?.dist ?? Infinity;
      const near = Math.min(road, world.sites.trackDistance(s.x, s.z, 80));
      const lane = lanes.near({ x: s.x, z: s.z }).length;
      expect(near < s.r || lane > 0, s.id).toBe(true);
      expect(world.terrain.height(s.x, s.z) > -3, s.id).toBe(true);
    }
  });
}, 60_000);
