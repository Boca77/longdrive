import { clamp } from '../core/math';
import type { CarInput } from './car';
import { CARS } from './specs';

/** Seconds a button is held before the speed starts running up or down, and between its steps. */
const HOLD = 0.45;
const STEP = 0.16;

/**
 * Cruise control. It works the gas and nothing else, so it can hold a speed but not brake to it.
 * Any touch of the brake, the handbrake or the gas hands the car back to the driver.
 */
export class Cruise {
  /** Speed to hold in m/s, or null when off. */
  target: number | null = null;
  /** What the car can do at most, in m/s. */
  most = CARS.rondine.spec.topSpeed;
  /** The gas was already down when it was set, and only counts once it is pressed anew. */
  private ignoreGas = false;
  private sum = 0;
  private direction = 0;
  private heldFor = 0;

  /** `unit` is one km/h or mph in m/s. Speeds are whole numbers of it, and at least five. */
  toggle(speed: number, unit: number): void {
    if (this.target !== null) {
      this.off();
      return;
    }
    this.target = this.whole(speed / unit, unit);
    this.ignoreGas = true;
    this.sum = 0.1;
  }

  off(): void {
    this.target = null;
    this.direction = 0;
  }

  private whole(n: number, unit: number): number {
    return clamp(Math.round(n), 5, Math.floor(this.most / unit)) * unit;
  }

  /** `direction` of the faster and slower buttons: a tap is one, holding goes by fives. */
  adjust(direction: number, unit: number, dt: number): void {
    if (this.target === null) return;
    const n = this.target / unit;
    if (direction !== this.direction) {
      this.direction = direction;
      this.heldFor = 0;
      if (direction) this.target = this.whole(n + direction, unit);
      return;
    }
    if (!direction) return;
    this.heldFor += dt;
    if (this.heldFor < HOLD) return;
    this.heldFor -= STEP;
    const five = direction > 0 ? Math.floor(n / 5 + 1 + 1e-6) : Math.ceil(n / 5 - 1 - 1e-6);
    this.target = this.whole(five * 5, unit);
  }

  /** Takes over the gas in `input` while on. Returns true when the driver has just taken it back. */
  drive(input: CarInput, forward: number, dt: number): boolean {
    if (this.target === null) return false;
    const gas = input.throttle > 0.08;
    if (!gas) this.ignoreGas = false;
    if (input.brake > 0.05 || input.handbrake || (gas && !this.ignoreGas)) {
      this.off();
      return true;
    }
    const short = this.target - forward;
    const wanted = 0.28 * short + this.sum;
    // Learn what the hill and the wind ask for, but only near the speed, where it matters.
    if (Math.abs(short) < 2.5) this.sum = clamp(this.sum + short * 0.16 * dt, 0, 1);
    input.throttle = clamp(wanted, 0, 1);
    return false;
  }
}
