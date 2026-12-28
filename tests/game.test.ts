import { afterEach, describe, expect, it, vi } from 'vitest';
import { isBusy, read } from '../src/game/gamepad';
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
        time: 'teatime',
        weather: 'snow',
        tiltResponse: 9,
      },
      base,
    );
    expect(s).toEqual({
      ...base,
      quality: 'high',
      volume: 1,
      paint: 'plum',
      tiltResponse: 2,
      weather: 'snow',
    });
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
    expect(guessTier('Adreno (TM) 740', true, 8)).toBe('low');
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
    // The best of them has to be asked for.
    expect(auto.tier).toBe('high');
    const best = new Governor('ultra', false);
    run(best, 16.6, 30);
    expect(best.tier).toBe('ultra');
    const fixed = new Governor('low', false);
    run(fixed, 16.6, 90);
    expect(fixed.tier).toBe('low');
  });

  it('settles on a card that is not quite up to it, instead of trying again and again', () => {
    for (const full of [18, 21, 24, 30]) {
      const g = new Governor('high', true);
      let [late, bursts, was] = [0, 0, false];
      for (let t = 0; t < 300;) {
        // What a frame costs goes with the number of dots, but for a fixed part, and it waits for the screen.
        const cost =
          full * { low: 0.45, medium: 0.7, high: 1, ultra: 1.4 }[g.tier] * (0.35 + 0.65 * g.scale ** 2);
        const ms = Math.ceil(cost / 16.7) * 16.7;
        t += ms / 1000;
        if (ms > 17) late += ms / 1000;
        if (ms > 17 && !was && t > 30) bursts++;
        was = ms > 17;
        g.sample(ms, ms / 1000);
      }
      expect(bursts, `${full} ms`).toBeLessThanOrEqual(3);
      expect(late, `${full} ms`).toBeLessThan(30);
      expect(g.scale).toBeGreaterThan(0.6);
    }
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

describe('controllers', () => {
  const pad = (mapping: string, axes: number[], down: Record<number, number> = {}) => ({
    mapping,
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: (down[i] ?? 0) > 0.1, value: down[i] ?? 0 })),
  });

  it('reads a standard pad', () => {
    const r = read(pad('standard', [0.6, 0, 0, -1], { 0: 1, 7: 1, 6: 0.5, 12: 1 }));
    expect(r.left.x).toBeGreaterThan(0.4);
    expect(r.right.y).toBeCloseTo(-1);
    expect(r.throttle).toBe(1);
    expect(r.brake).toBeCloseTo(0.5, 1);
    expect([...r.held].sort()).toEqual(['a', 'lt', 'rt', 'up']);
  });

  it('ignores drifting sticks and brushed triggers', () => {
    const r = read(pad('standard', [0.09, -0.07, 0.05, 0.1], { 7: 0.03 }));
    expect(r).toMatchObject({ left: { x: 0, y: 0 }, right: { x: 0, y: 0 }, throttle: 0, brake: 0 });
    expect(isBusy(r)).toBe(false);
    expect(isBusy(read(pad('standard', [0.9, 0, 0, 0])))).toBe(true);
  });

  it('reads an untranslated pad, whose triggers are axes', () => {
    const rest = read(pad('', [0, 0, -1, 0, 0, -1, 0, 0]));
    expect([rest.throttle, rest.brake]).toEqual([0, 0]);
    // Before a trigger is first touched its axis reads 0, which is not half throttle.
    expect(read(pad('', [0, 0, 0, 0, 0, 0, 0, 0])).throttle).toBe(0);
    const r = read(pad('', [-1, 0, -1, 0, 0, 1, 0, 1], { 7: 1 }));
    expect(r.throttle).toBe(1);
    expect(r.left.x).toBeCloseTo(-1);
    expect([...r.held].sort()).toEqual(['down', 'menu']);
  });

  it('survives a pad with next to nothing on it', () => {
    expect(() => read({ mapping: '', axes: [], buttons: [] })).not.toThrow();
  });
});

describe('the frame rate governor', () => {
  it('helps out where every frame takes more than a second, but not after a pause', () => {
    const slow = new Governor('low', true);
    for (let i = 0; i < 12; i++) slow.sample(1800, 0.1 * 10);
    expect(slow.scale).toBeLessThan(1);
    const paused = new Governor('low', true, 'low');
    for (let i = 0; i < 200; i++) paused.sample(i % 60 === 7 ? 4000 : 16.7, 1 / 60);
    expect(paused.scale).toBe(1);
  });

  const run = (g: Governor, seconds: number, cost: (g: Governor) => number): void => {
    for (let t = 0; t < seconds;) {
      const ms = cost(g);
      g.sample(ms, ms / 1000);
      t += ms / 1000;
    }
  };

  it('does not blur the picture for a screen that is held to 30 frames a second', () => {
    const g = new Governor('low', true);
    run(g, 60, () => 33.3);
    expect(g.scale).toBe(1);
    expect(g.tier).toBe('low');
  });

  it('stays within the best it is allowed', () => {
    const g = new Governor('low', true, 'low');
    run(g, 60, () => 1000 / 60);
    expect(g.tier).toBe('low');
    expect(g.scale).toBe(1);
  });

  it('still gives way on a phone that is merely slow', () => {
    const g = new Governor('low', true);
    run(g, 60, (now) => 20 + 30 * now.scale ** 2);
    expect(g.scale).toBeLessThan(0.75);
  });
});
