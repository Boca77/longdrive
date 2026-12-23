/** Turns the reports of a faraway car, which come a few times a second and never evenly, into smooth motion. */
import { angleDelta, clamp, clamp01, lerp } from '../core/math';
import type { Report } from './protocol';

export interface Moment {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  vx: number;
  vz: number;
  steer: number;
  doing: number;
}

/** How far behind the quickest report a car is shown, so that there is mostly a next one to go to. */
const DELAY = 120;
/** For how long a car is trusted to go on as it was when nothing more is heard. */
const TRUST = 250;
/** Beyond this it was put somewhere else rather than driven there. */
const JUMP = 25;
/** How much the best delivery so far is doubted with every report, as clocks and routes change. */
const DOUBT = 0.3;

const read = (r: Report): Moment => ({
  x: r[1]!,
  y: r[2]!,
  z: r[3]!,
  yaw: r[4]!,
  pitch: r[5]!,
  roll: r[6]!,
  vx: r[7]!,
  vz: r[8]!,
  steer: r[9]!,
  doing: r[10]!,
});

/** How much faster or slower than life a car may be shown to make up for a wrong guess at the clocks. */
const HURRY = 0.05;

/** One coordinate on the way from `a` to `b`, leaving and arriving at the right speeds. */
const glide = (a: number, va: number, b: number, vb: number, k: number, seconds: number): number => {
  const k2 = k * k;
  const k3 = k2 * k;
  return (
    (2 * k3 - 3 * k2 + 1) * a +
    (k3 - 2 * k2 + k) * va * seconds +
    (3 * k2 - 2 * k3) * b +
    (k3 - k2) * vb * seconds
  );
};

export class Echo {
  private heard: { t: number; m: Moment }[] = [];
  /** Our clock against theirs, by the quickest delivery. */
  private lag = Infinity;
  private last = -Infinity;
  /** The lag as shown, which follows the real one without a jolt, and when that was. */
  private shown = Infinity;
  private seen = 0;

  /** `now` is our own clock, in ms. */
  hear(report: Report, now: number): void {
    const t = report[0]!;
    const lag = now - t;
    const end = this.heard.at(-1);
    // Their computer has slept, or has been started again.
    if (end && (t < end.t - 2000 || Math.abs(lag - this.lag) > 3000)) {
      this.heard = [];
      this.lag = this.shown = Infinity;
    } else if (end && t <= end.t) return;
    this.lag = Math.min(lag, this.lag + DOUBT);
    this.last = now;
    this.heard.push({ t, m: read(report) });
    if (this.heard.length > 30) this.heard.shift();
  }

  /** Whether it has been heard of lately. */
  fresh(now: number): boolean {
    return now - this.last < 1000;
  }

  at(now: number): Moment | null {
    const { heard } = this;
    if (!heard.length) return null;
    const off = this.lag - this.shown;
    const most = Math.max(0, now - this.seen) * HURRY;
    this.shown = Math.abs(off) < 400 ? this.shown + clamp(off, -most, most) : this.lag;
    this.seen = now;
    const t = now - this.shown - DELAY;
    while (heard.length > 1 && heard[1]!.t <= t) heard.shift();
    const { t: ta, m: a } = heard[0]!;
    const next = heard[1];
    if (t <= ta) return a;
    if (!next) {
      const on = Math.min(t - ta, TRUST) / 1000;
      const lost = t - ta > TRUST;
      return { ...a, x: a.x + a.vx * on, z: a.z + a.vz * on, ...(lost ? { vx: 0, vz: 0 } : {}) };
    }
    const { t: tb, m: b } = next;
    const seconds = (tb - ta) / 1000;
    const far = Math.hypot(b.x - a.x, b.z - a.z);
    if (far > JUMP + Math.max(Math.hypot(a.vx, a.vz), Math.hypot(b.vx, b.vz)) * seconds * 1.5) return a;
    const k = clamp01((t - ta) / (tb - ta));
    // Over a long silence the speeds at its ends say little about what went on in between.
    const smooth = seconds < 0.5;
    return {
      x: smooth ? glide(a.x, a.vx, b.x, b.vx, k, seconds) : lerp(a.x, b.x, k),
      y: lerp(a.y, b.y, k),
      z: smooth ? glide(a.z, a.vz, b.z, b.vz, k, seconds) : lerp(a.z, b.z, k),
      yaw: a.yaw + angleDelta(a.yaw, b.yaw) * k,
      pitch: lerp(a.pitch, b.pitch, k),
      roll: lerp(a.roll, b.roll, k),
      vx: lerp(a.vx, b.vx, k),
      vz: lerp(a.vz, b.vz, k),
      steer: lerp(a.steer, b.steer, k),
      doing: a.doing,
    };
  }
}
