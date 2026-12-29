/** Which way the turn indicators show. Nobody has a hand free for them, so they follow the wheel. */

/** How far the wheels have to be turned to set them off and to end them, in radians, and for how long. */
const ON = 0.24;
const OFF = 0.08;
const AFTER = 0.3;
/** Faster than this, in m/s, one is in a bend rather than turning off. */
const FAST = 14;
/** Seconds that they are lit and dark, together. */
const BEAT = 0.72;

export class Blinkers {
  /** 1 or -1, as the wheels are turned, or 0. */
  way: -1 | 0 | 1 = 0;
  private held = 0;
  private clock = 0;

  /** `angle` is that of the front wheels, `sliding` whether the car is thrown about rather than steered. */
  update(dt: number, angle: number, speed: number, sliding: boolean): void {
    this.clock += dt;
    const side = Math.sign(angle) as -1 | 0 | 1;
    if (sliding || speed > FAST * 1.3 || (this.way && (side !== this.way || Math.abs(angle) < OFF))) {
      this.way = 0;
      this.held = 0;
      return;
    }
    // Standing about with the wheels turned is no reason.
    const turning = Math.abs(angle) > ON && speed > 0.6 && speed < FAST;
    this.held = turning ? this.held + dt : 0;
    if (this.way || this.held < AFTER) return;
    this.way = side;
    this.clock = 0;
  }

  /** Whether the lamps are lit just now. */
  get lit(): boolean {
    return this.way !== 0 && this.clock % BEAT < BEAT * 0.55;
  }
}
