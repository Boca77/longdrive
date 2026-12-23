import { describe, expect, it } from 'vitest';
import { Governor, guessTier } from '../src/game/quality';
import { defaults, sanitise } from '../src/game/settings';

const run = (g: Governor, ms: number, seconds: number): void => {
  for (let t = 0; t < seconds; t += ms / 1000) g.sample(ms, ms / 1000);
};

describe('settings', () => {
  const base = defaults();

  it('keeps valid fields and drops the rest', () => {
    const s = sanitise(
      { quality: 'high', volume: 4, units: 'knots', paint: 'plum', map: 'yes', traffic: 'jammed' },
      base,
    );
    expect(s).toEqual({ ...base, quality: 'high', volume: 1, paint: 'plum' });
  });

  it('accepts any junk', () => {
    for (const junk of [null, 7, 'x', [], { volume: NaN }, { volume: Infinity }]) {
      expect(sanitise(junk, base)).toEqual(base);
    }
  });

  it('starts calm when the system asks for less motion', () => {
    expect(defaults(true).calm).toBe(true);
  });
});

describe('quality', () => {
  it('guesses sensibly', () => {
    expect(guessTier('Google SwiftShader', false, 32)).toBe('low');
    expect(guessTier('ANGLE (NVIDIA GeForce RTX 4070)', false, 16)).toBe('high');
    expect(guessTier('ANGLE (Intel UHD Graphics 620)', false, 8)).toBe('medium');
    expect(guessTier('Adreno (TM) 740', true, 8)).toBe('medium');
    expect(guessTier('Mali-G52', true, 8)).toBe('low');
  });

  it('gives up resolution before quality, and stops at a floor', () => {
    const g = new Governor('high', true);
    run(g, 40, 5);
    expect(g.scale).toBeLessThan(1);
    expect(g.tier).toBe('high');
    run(g, 40, 60);
    expect(g.tier).toBe('low');
    expect(g.scale).toBeGreaterThanOrEqual(0.5);
  });

  it('never returns to a tier it had to leave', () => {
    const g = new Governor('high', true);
    run(g, 40, 20);
    expect(g.tier).not.toBe('high');
    run(g, 16.6, 120);
    expect(g.tier).not.toBe('high');
    expect(g.scale).toBe(1);
  });

  it('climbs when there is headroom, but not past a fixed choice', () => {
    const auto = new Governor('low', true);
    run(auto, 16.6, 90);
    expect(auto.tier).toBe('high');
    const fixed = new Governor('low', false);
    run(fixed, 16.6, 90);
    expect(fixed.tier).toBe('low');
  });

  it('ignores one-off stalls', () => {
    const g = new Governor('high', true);
    run(g, 16.6, 5);
    for (let i = 0; i < 10; i++) g.sample(300, 0.1);
    expect(g.scale).toBe(1);
  });
});
