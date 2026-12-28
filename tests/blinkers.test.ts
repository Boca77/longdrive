import { describe, expect, it } from 'vitest';
import { Blinkers } from '../src/vehicle/blinkers';

const run = (b: Blinkers, seconds: number, angle: number, speed: number, sliding = false): number => {
  let lit = 0;
  for (let t = 0; t < seconds; t += 1 / 60) {
    b.update(1 / 60, angle, speed, sliding);
    if (b.lit) lit++;
  }
  return lit;
};

describe('Turn indicators', () => {
  it('blink on the side that is turned to, and stop once the wheel is straight', () => {
    const b = new Blinkers();
    const lit = run(b, 3, 0.4, 6);
    expect(b.way).toBe(1);
    expect(lit).toBeGreaterThan(60);
    expect(lit).toBeLessThan(120);
    run(b, 0.1, 0.02, 6);
    expect(b.way).toBe(0);
    run(b, 1, -0.4, 6);
    expect(b.way).toBe(-1);
  });

  it('stay dark in fast bends, in slides, for a twitch of the wheel and when parked', () => {
    for (const [s, angle, speed, sliding] of [
      [2, 0.4, 25, false],
      [2, 0.5, 6, true],
      [0.2, 0.5, 6, false],
      [2, 0.5, 0, false],
    ] as const) {
      const b = new Blinkers();
      expect(run(b, s, angle, speed, sliding)).toBe(0);
    }
  });
});
