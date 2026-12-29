import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { shares, SPEEDS } from '../src/game/samples';

describe('recordings', () => {
  it('has every one of them at hand', () => {
    const names = ['squeal', 'fiesta', 'truck', 'klaxon', 'bell', 'bulb', 'ship'];
    for (const name of [...names, ...SPEEDS.map((_, i) => `engine${i}`)])
      expect(existsSync(new URL(`../src/game/sounds/${name}.mp3`, import.meta.url)), name).toBe(true);
  });

  it('knows the speeds of the engine, slowest first', () => {
    expect(SPEEDS.length).toBeGreaterThan(2);
    expect([...SPEEDS].sort((a, b) => a - b)).toEqual(SPEEDS);
  });

  it('passes from one speed to the next at an even loudness', () => {
    for (let rpm = 600; rpm < 9000; rpm += 50) {
      const parts = shares(rpm);
      expect(parts.filter((p) => p > 1e-6).length).toBeLessThanOrEqual(2);
      expect(parts.reduce((sum, p) => sum + p * p, 0)).toBeCloseTo(1, 5);
    }
    SPEEDS.forEach((rpm, i) => expect(shares(rpm)[i]).toBeCloseTo(1, 5));
  });

  it('is silent with the engine off', () => {
    expect(shares(0).every((p) => p === 0)).toBe(true);
  });
});
