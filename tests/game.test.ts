import { afterEach, describe, expect, it, vi } from 'vitest';
import { Governor, guessTier } from '../src/game/quality';
import { defaults, sanitise } from '../src/game/settings';
import { askHost, readTilt, tiltToSteer } from '../src/game/tilt';
import { pickTurn } from '../src/ui/turn';

const run = (g: Governor, ms: number, seconds: number): void => {
  for (let t = 0; t < seconds; t += ms / 1000) g.sample(ms, ms / 1000);
};

describe('settings', () => {
  const base = defaults();

  it('keeps valid fields and drops the rest', () => {
    const s = sanitise(
      {
        quality: 'high',
        volume: 4,
        units: 'knots',
        paint: 'plum',
        map: 'yes',
        traffic: 'jammed',
        steering: 'feet',
        tiltResponse: 9,
      },
      base,
    );
    expect(s).toEqual({ ...base, quality: 'high', volume: 1, paint: 'plum', tiltResponse: 2 });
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

describe('tilt steering', () => {
  const deg = (r: number): number => (r * 180) / Math.PI;

  it('reads a turn to the right whichever way the phone is held', () => {
    // Held sideways with its top to the left, upright and level.
    expect(deg(readTilt(0, -90, 90).lean)).toBeCloseTo(0);
    expect(readTilt(0, -90, 90).up).toBeCloseTo(1);
    // The same, turned 20 degrees clockwise, then leaning back as on a sofa.
    expect(deg(readTilt(20, -90, 90).lean)).toBeCloseTo(20);
    expect(deg(readTilt(20, -40, 90).lean)).toBeCloseTo(20);
    // Top to the right: everything is the other way round.
    expect(deg(readTilt(-20, 80, 270).lean)).toBeCloseTo(20);
    expect(readTilt(0, 80, 270).up).toBeGreaterThan(0.9);
    // A tablet whose natural way up is sideways.
    expect(deg(readTilt(60, 0, 0).lean)).toBeCloseTo(0);
    expect(deg(readTilt(0, 25, 0).lean)).toBeCloseTo(25);
    // The wrong way up.
    expect(readTilt(0, 80, 90).up).toBeLessThan(-0.9);
  });

  it('is steady when nearly flat, where compass angles jump about', () => {
    for (const gamma of [-3, -1, 0, 1, 3]) expect(deg(readTilt(15, gamma, 90).lean)).toBeCloseTo(15);
  });

  it('forgives a shaky hand and reaches full lock', () => {
    const at = (d: number, response = 1): number => tiltToSteer((d * Math.PI) / 180, response);
    expect(at(0.8)).toBe(0);
    expect(at(6)).toBeGreaterThan(0.05);
    expect(at(6)).toBeLessThan(0.2);
    expect(at(-15)).toBeCloseTo(-at(15));
    expect(at(50)).toBe(1);
    expect(at(12, 2)).toBeGreaterThan(at(12));
  });
});

describe('asking claude.ai for the sensors', () => {
  afterEach(() => vi.unstubAllGlobals());
  const host = (state: string): string[][] => {
    const asked: string[][] = [];
    const permissions = {
      state: () => state,
      request: (names: string[]) => Promise.resolve(void asked.push(names)),
    };
    vi.stubGlobal('window', { claude: { use: () => Promise.resolve(permissions) } });
    return asked;
  };

  it('asks early, never mid-drive, and not where there is nothing to ask', async () => {
    const asked = host('prompt');
    await askHost(() => true);
    expect(asked).toEqual([['motion']]);
    await askHost(() => false);
    expect(asked).toHaveLength(1);
    const none = host('unavailable');
    await askHost(() => true);
    expect(none).toEqual([]);
    vi.stubGlobal('window', {});
    await askHost(() => true);
    vi.stubGlobal('window', { claude: { use: () => Promise.resolve(null) } });
    await askHost(() => true);
  });
});

describe('landscape on upright screens', () => {
  it('turns the page to where the driver already looks', () => {
    expect(pickTurn(0, 90)).toBe(90);
    // The screen flips upright mid-corner on a phone held top to the right.
    expect(pickTurn(0, 270)).toBe(-90);
    // Tablets count from sideways.
    expect(pickTurn(90, 0)).toBe(-90);
    expect(pickTurn(270, 0)).toBe(90);
  });
});
