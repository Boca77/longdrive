/** Somebody else's car, as pieced together from the notes that come in about it. */
import { angleDelta, clamp, lerp } from '../core/math';
import { CARS, type CarId } from '../vehicle/specs';
import type { Mover } from '../world/colliders';
import { AWAY, BRAKING, type Look, type Note, REVERSING } from './protocol';

/** Milliseconds it is shown behind, so that there is mostly a note on either side of what is drawn. */
const BEHIND = 190;
/** For how long it is taken to go on as it was when no more is heard. */
const GUESS = 300;
/** In a race it is shown where it must be by now, which is this much later than its last note says, */
const DELAY = 60;
/** guessed for no longer than this, in milliseconds. */
const REACH = 450;
/** How quickly a wrong guess is made good, per second. */
const MEND = 7;
/** After such a silence its clock is read anew. */
const SILENCE = 5000;
/** Metres between two notes beyond what its speed accounts for, and it was put there rather than driven. */
const LEAP = 14;
/** Metres there have to be between two cars before they can bump into each other. */
const CLEAR = 6.5;

interface Kept extends Note {
  /** When it was so, by their clock, which here does not start over. */
  time: number;
}

export class Remote implements Mover {
  // Where it is drawn, and what it is like to run into.
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  roll = 0;
  vx = 0;
  vz = 0;
  steer = 0;
  hx = 0;
  hz = 0;
  cos = 1;
  sin = 0;
  y0 = 0;
  y1 = 0;
  solid = false;
  mass = 1;
  braking = false;
  reversing = false;
  /** In a menu, so its car only stands there. */
  away = false;
  /** Whether anything has been heard of where it is. */
  placed = false;
  /** How far the wheels have turned. */
  rolled = 0;
  /** Whether it can be run into: not before the two have been apart, or everybody would start in a crash. */
  firm = false;
  /** In the same race: shown where it is now, not where it was. */
  racing = false;
  /** What it was guessed from last, and how far what is drawn is still off the present guess. */
  private guess: { a: Kept; b: Kept } | null = null;
  private readonly off = { x: 0, y: 0, z: 0, yaw: 0 };
  private readonly notes: Kept[] = [];
  /** By how much our clock is ahead of theirs, with the shortest delay there has been. */
  private ahead = 0;
  private sent = 0;
  private heard = -Infinity;

  constructor(
    readonly id: number,
    public look: Look,
  ) {
    this.dress(look);
  }

  dress(look: Look): void {
    this.look = look;
    const { spec } = CARS[look.car];
    this.hx = Math.max(...spec.collisionOffsets) + spec.collisionRadius * 0.85;
    this.hz = spec.collisionRadius;
    this.mass = spec.mass;
  }

  get car(): CarId {
    return this.look.car;
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  /** It is their game that works out what the knock does to them. */
  struck(): void {}

  hear(note: Note, now: number): void {
    const { notes } = this;
    const last = notes.at(-1);
    if (!last || now - this.heard > SILENCE) {
      notes.length = 0;
      this.sent = note.at;
      this.ahead = now - note.at;
    } else {
      // The clock starts over every minute or so. What seems to come from the past is old news.
      const on = (note.at - last.at) & 0xffff;
      if (on === 0 || on > 0x7fff) return;
      this.sent += on;
      this.ahead = Math.min(this.ahead + on * 0.002, now - this.sent);
    }
    this.heard = now;
    const kept: Kept = { ...note, time: this.sent };
    const before = notes.at(-1);
    if (before) {
      const could = (Math.hypot(before.vx, before.vz) * (kept.time - before.time)) / 1000;
      if (Math.hypot(note.x - before.x, note.z - before.z) > LEAP + could * 1.5) {
        notes.length = 0;
        this.firm = false;
      }
    }
    notes.push(kept);
    if (notes.length > 12) notes.shift();
    if (!this.placed) this.pose(kept, kept, 0, 0);
    this.placed = true;
  }

  /** Moves it to where it was a moment ago, or as far as can be guessed. */
  update(now: number, dt: number): void {
    const { notes } = this;
    if (!notes.length) return;
    if (this.racing) return this.foresee(now, dt);
    this.guess = null;
    const at = now - this.ahead - BEHIND;
    while (notes.length > 2 && notes[1]!.time <= at) notes.shift();
    const [a, b = a] = notes as [Kept, Kept?];
    if (a === b || at <= a.time) this.pose(a, a, 0, clamp(at - a.time, 0, GUESS));
    else if (at < b.time) this.pose(a, b, (at - a.time) / (b.time - a.time), 0);
    else this.pose(b, b, 0, Math.min(at - b.time, GUESS));
    this.turnWheels(dt);
  }

  private turnWheels(dt: number): void {
    const forward = this.vx * this.cos + this.vz * this.sin;
    this.rolled = (this.rolled + (forward * dt) / CARS[this.car].spec.wheelRadius) % (Math.PI * 2);
  }

  /** Where a car is that has gone on turning and gaining speed as it did between two notes. */
  private onward(a: Kept, b: Kept, now: number): { x: number; y: number; z: number; yaw: number } {
    const on = clamp(now - this.ahead - b.time + DELAY, 0, REACH) / 1000;
    const gap = (b.time - a.time) / 1000;
    const rate = (from: number, to: number, most: number): number =>
      gap > 0.02 ? clamp((to - from) / gap, -most, most) : 0;
    return {
      x: b.x + (b.vx + (rate(a.vx, b.vx, 14) * on) / 2) * on,
      y: b.y + rate(a.y, b.y, 15) * on,
      z: b.z + (b.vz + (rate(a.vz, b.vz, 14) * on) / 2) * on,
      yaw: b.yaw + rate(0, angleDelta(a.yaw, b.yaw), 2.6) * on,
    };
  }

  /** Two who race side by side have to agree on who is in front, so it is drawn where it has got to by now. */
  private foresee(now: number, dt: number): void {
    const { notes, off } = this;
    const b = notes.at(-1)!;
    const a = notes.at(-2) ?? b;
    const is = this.onward(a, b, now);
    if (this.guess?.b !== b) {
      const was =
        this.guess && notes.includes(this.guess.b) ? this.onward(this.guess.a, this.guess.b, now) : is;
      off.x += was.x - is.x;
      off.y += was.y - is.y;
      off.z += was.z - is.z;
      off.yaw += angleDelta(is.yaw, was.yaw);
      this.guess = { a, b };
      if (was === is) Object.assign(off, { x: 0, y: 0, z: 0, yaw: 0 });
    }
    const left = Math.exp(-MEND * dt);
    off.x *= left;
    off.y *= left;
    off.z *= left;
    off.yaw *= left;
    this.pose(b, b, 0, 0);
    this.x = is.x + off.x;
    this.y = is.y + off.y;
    this.z = is.z + off.z;
    this.yaw = is.yaw + off.yaw;
    this.settle();
    this.turnWheels(dt);
  }

  private settle(): void {
    this.cos = Math.cos(this.yaw);
    this.sin = Math.sin(this.yaw);
    this.y0 = this.y - CARS[this.car].spec.ride;
    this.y1 = this.y0 + 1.4;
  }

  /** `t` of the way from one note to the next, and so many milliseconds on from there. */
  private pose(a: Kept, b: Kept, t: number, on: number): void {
    this.away = (b.flags & AWAY) !== 0;
    this.vx = this.away ? 0 : lerp(a.vx, b.vx, t);
    this.vz = this.away ? 0 : lerp(a.vz, b.vz, t);
    this.x = lerp(a.x, b.x, t) + (this.vx * on) / 1000;
    this.y = lerp(a.y, b.y, t);
    this.z = lerp(a.z, b.z, t) + (this.vz * on) / 1000;
    this.yaw = a.yaw + angleDelta(a.yaw, b.yaw) * t;
    this.pitch = a.pitch + angleDelta(a.pitch, b.pitch) * t;
    this.roll = a.roll + angleDelta(a.roll, b.roll) * t;
    this.steer = lerp(a.steer, b.steer, t);
    this.braking = (b.flags & BRAKING) !== 0;
    this.reversing = (b.flags & REVERSING) !== 0;
    this.settle();
  }

  /** Becomes something to run into once there is room between it and the car, for as long as somebody drives it. */
  meet(car: { x: number; y: number; z: number }): void {
    if (this.away) this.firm = false;
    else if (!this.firm)
      this.firm = Math.hypot(this.x - car.x, this.z - car.z) > CLEAR || Math.abs(this.y - car.y) > 3;
  }
}
