import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { Password } from '../src/game/cheat';
import { Flight } from '../src/game/flight';
import type { Reading } from '../src/game/gamepad';

const pad = (more: Partial<Reading>): Reading => ({
  left: { x: 0, y: 0 },
  right: { x: 0, y: 0 },
  throttle: 0,
  brake: 0,
  held: new Set(),
  ...more,
});

describe('the password', () => {
  const type = (p: Password, word: string, codes = word): boolean[] =>
    [...word].map((key, i) => p.press({ key, code: `Key${codes[i]!.toUpperCase()}` }));

  it('opens to the right word only, however it comes about', () => {
    const p = new Password('boris', ['борис']);
    expect(type(p, 'boris').at(-1)).toBe(true);
    // Only once each time.
    expect(type(p, 's')).toEqual([false]);
    expect(type(p, 'xxbbboris').filter(Boolean)).toHaveLength(1);
    expect(type(p, 'BORIS').at(-1)).toBe(true);
    expect(type(p, 'bor').concat(type(p, 'xis'))).not.toContain(true);
    // In Cyrillic, and by the same keys on a keyboard set to it.
    expect(type(p, 'борис', 'qwert').at(-1)).toBe(true);
    expect(type(p, 'абвгд', 'boris').at(-1)).toBe(true);
  });
});

describe('flying as a ghost', () => {
  const hill = (x: number): number => Math.max(0, 40 - Math.abs(x - 100));
  const from = (x: number, y: number, look: readonly [number, number, number]): Flight => {
    const camera = new PerspectiveCamera();
    camera.position.set(x, y, 0);
    camera.lookAt(x + look[0], y + look[1], look[2]);
    camera.updateMatrixWorld();
    const f = new Flight(hill);
    f.begin(camera);
    return f;
  };

  it('sets off from where the camera is, looking the same way', () => {
    const f = from(5, 20, [1, -0.5, 1]);
    expect(f.yaw).toBeCloseTo(Math.PI / 4, 4);
    expect(f.pitch).toBeCloseTo(-Math.atan(0.5 / Math.SQRT2), 4);
    const camera = new PerspectiveCamera();
    f.look(camera);
    camera.updateMatrixWorld();
    expect(camera.position.toArray()).toEqual([5, 20, 0]);
    expect(-camera.matrixWorld.elements[9]!).toBeCloseTo(Math.sin(f.pitch), 4);
  });

  it('goes over hills and never under them, and stops when let go', () => {
    const f = from(0, 10, [1, 0, 0]);
    for (let t = 0; t < 8; t += 1 / 60) {
      f.update(1 / 60, pad({ left: { x: 0, y: -1 }, brake: 0.3 }));
      expect(f.y).toBeGreaterThan(hill(f.x) + 1);
    }
    expect(f.x).toBeGreaterThan(150);
    for (let t = 0; t < 2; t += 1 / 60) f.update(1 / 60, null);
    const { x } = f;
    f.update(1 / 60, null);
    expect(f.x - x).toBeLessThan(0.01);
    // Nor out of the world.
    for (let t = 0; t < 90; t += 1 / 30)
      f.update(1 / 30, pad({ left: { x: 0, y: -1 }, throttle: 1, held: new Set(['a']) }));
    expect(f.x).toBeLessThan(4000);
    expect(f.y).toBeLessThanOrEqual(900);
  });
});
