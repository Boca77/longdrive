import { describe, expect, it } from 'vitest';
import { BIT_MAKES, BITS, CLOUDS, kickedUp, type Stuff } from '../src/game/tyres';
import { type Flight, landing, ROOM } from '../src/render/bits';
import { Surface } from '../src/world/surfaces';

const cruising = { speed: 20, slip: 0, wet: 0, snow: 0 };
const most = (rates: Partial<Record<Stuff, number>>, of: readonly Stuff[]): Stuff | undefined =>
  [...of].filter((k) => rates[k]).sort((a, b) => rates[b]! - rates[a]!)[0];

describe('what tyres throw up', () => {
  it('suits the ground', () => {
    const on = (s: Surface): Stuff | undefined => most(kickedUp(s, cruising), BITS);
    expect(on(Surface.Grass)).toBe('blades');
    expect(on(Surface.Field)).toBe('straw');
    expect(on(Surface.Dirt)).toBe('pebbles');
    expect(on(Surface.Sand)).toBe('sand');
    expect(on(Surface.Water)).toBe('drops');
    expect(on(Surface.Snow)).toBe('snow');
    expect(on(Surface.Ice)).toBe('snow');
    expect(on(Surface.Cobble)).toBe('grit');
  });

  it('is nothing on a dry road until a tyre slides, and then smoke', () => {
    expect(kickedUp(Surface.Asphalt, cruising)).toEqual({});
    const slide = kickedUp(Surface.Asphalt, { ...cruising, slip: 1 });
    expect(most(slide, CLOUDS)).toBe('smoke');
    expect(slide.rubber).toBeGreaterThan(0);
  });

  it('is spray and mud in the rain, without dust or smoke', () => {
    const rain = { ...cruising, slip: 0.8, wet: 1 };
    for (const surface of Object.values(Surface)) {
      // Where it is too cold for rain.
      if (surface === Surface.Snow || surface === Surface.Ice) continue;
      const { dust, haze, smoke, soil, drops } = kickedUp(surface, rain);
      expect([dust, haze, smoke, soil]).toEqual([undefined, undefined, undefined, undefined]);
      expect(drops).toBeGreaterThan(0);
    }
    expect(kickedUp(Surface.Field, rain).mud).toBeGreaterThan(0);
    expect(kickedUp(Surface.Asphalt, rain).mud).toBeUndefined();
  });

  it('is mostly snow when that lies', () => {
    for (const surface of [Surface.Asphalt, Surface.Grass, Surface.Sand, Surface.Dirt]) {
      const rates = kickedUp(surface, { ...cruising, snow: 1 });
      expect(most(rates, BITS)).toBe('snow');
      expect(most(rates, CLOUDS)).toBe('powder');
    }
  });

  it('stops with the car, and never runs out of room', () => {
    for (const surface of Object.values(Surface)) {
      for (const [wet, snow] of [
        [0, 0],
        [1, 0],
        [0, 1],
      ] as const) {
        expect(kickedUp(surface, { speed: 0, slip: 0, wet, snow })).toEqual({});
        const rates = kickedUp(surface, { speed: 80, slip: 1, wet, snow });
        let about = 0;
        for (const kind of BITS) about += (rates[kind] ?? 0) * (1 + BIT_MAKES[kind].linger);
        // The front wheels throw up less.
        expect(about * 2.8).toBeLessThan(ROOM);
      }
    }
  });
});

describe('the flight of a clod', () => {
  const clod: Flight = { x: 0, y: 0.1, z: 0, vx: 6, vy: 3, vz: 0, drag: 0.8, fall: 9.8 };
  const height = (f: Flight, t: number): number => {
    const e = (1 - Math.exp(-f.drag * t)) / f.drag;
    return f.y + f.vy * e - (f.fall / f.drag) * (t - e);
  };

  it('ends on the ground, sooner uphill than down', () => {
    const level = landing(clod, 0, 0, 0);
    expect(Math.abs(height(clod, level))).toBeLessThan(0.03);
    expect(landing(clod, 0, 0.2, 0)).toBeLessThan(level);
    expect(landing(clod, 0, -0.2, 0)).toBeGreaterThan(level);
  });
});
