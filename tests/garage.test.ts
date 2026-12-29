import { describe, expect, it } from 'vitest';
import {
  type Deeds,
  earned,
  has,
  HORNS,
  PAINTS,
  PLAIN,
  PRIZES,
  STICKERS,
  TUNING,
  wants,
} from '../src/game/garage';
import { hornTones } from '../src/game/horns';
import { defaults, sanitise } from '../src/game/settings';
import { COURSES } from '../src/race/courses';
import { findSights } from '../src/world/sights';
import { World } from '../src/world/world';

const nothing: Deeds = {
  places: 0,
  driven: 0,
  finished: 0,
  won: 0,
  points: 0,
  jump: 0,
  slide: 0,
  near: 0,
};
const everything = [...PAINTS, ...STICKERS, ...HORNS, ...TUNING.flatMap((t) => t.items)];

describe('the garage', () => {
  it('starts with five paints and hands out the rest one by one', () => {
    expect(PLAIN.map((p) => p.id)).toEqual(['poppy', 'lagoon', 'mustard', 'plum', 'midnight']);
    expect(earned(nothing).size).toBe(0);
    for (const item of everything) {
      if (!item.need) {
        expect(has(item, nothing)).toBe(true);
        continue;
      }
      const [what, n] = item.need;
      expect(has(item, { ...nothing, [what]: n - 0.5 }), item.name).toBe(false);
      expect(has(item, { ...nothing, [what]: n }), item.name).toBe(true);
      expect(wants(item.need, (m) => `${m} m`)).toMatch(/\w/);
    }
    expect(new Set(everything.map((i) => i.name)).size).toBe(everything.length);
  });

  it('asks for nothing that cannot be done', () => {
    const world = World.create();

    const most = { places: findSights(world).length, won: COURSES.length, finished: COURSES.length };
    for (const { name, need } of everything) {
      if (need && need[0] in most) expect(need[1], name).toBeLessThanOrEqual(most[need[0] as 'places']);
    }
    // The last places and the last race are worth something.
    expect(PAINTS.some((p) => p.need?.[0] === 'places' && p.need[1] === most.places)).toBe(true);
    expect(PAINTS.some((p) => p.need?.[0] === 'won' && p.need[1] === most.won)).toBe(true);
    expect(PRIZES).toBe(23);
  });

  it('keeps the choice between visits, and nothing that does not exist', () => {
    const base = defaults();
    expect(sanitise({ sticker: 'stars', horn: 'duck', paint: 'gold' }, base)).toMatchObject({
      sticker: 'stars',
      horn: 'duck',
      paint: 'gold',
    });
    expect(sanitise({ sticker: 'x', horn: 4, paint: null }, base)).toEqual(base);
    // Made-up numbers only for those who know the word.
    const custom = { rondine: { power: 900 } };
    expect(sanitise({ custom }, base).custom).toEqual({});
    expect(sanitise({ custom, boris: true }, base).custom.rondine).toEqual({ power: 900 });
    expect(
      sanitise({ tuning: { rondine: { engine: 'race' }, mulo: 3, gone: {} } }, base).tuning,
    ).toMatchObject({
      rondine: { engine: 'race', tyres: 'standard' },
      mulo: { engine: 'standard' },
    });
  });

  it('has horns that come to an end and can be heard', () => {
    for (const { id } of HORNS) {
      for (const size of [0, 0.5, 1]) {
        const tones = hornTones(id, size);
        expect(tones.length, id).toBeGreaterThan(0);
        for (const t of tones) {
          expect(t.at + t.long, id).toBeLessThan(2.2);
          expect(Math.min(...t.pitch), id).toBeGreaterThan(60);
          expect(Math.max(...t.pitch), id).toBeLessThan(6000);
        }
      }
    }
  });
});
