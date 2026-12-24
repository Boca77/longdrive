/** The best run over each course against the clock, written down closely enough to be driven again. */
import { angleDelta, clamp, lerp } from '../core/math';
import { CAR_IDS, type CarId } from '../vehicle/specs';
import type { CourseId } from './courses';

const KEY = 'cruisetta:ghost:v1:';
/** Notes taken a second. */
const RATE = 10;
/** Numbers in a note: how far it has come since the last in centimetres, and the three angles. */
const SIZE = 6;
const CM = 100;
const TURN = 10_000;
/** Farther than this between two notes, and the car was put there rather than driven. */
const LEAP = 14;
/** Nobody takes half an hour. */
const MOST = 1800 * RATE;

export interface Stance {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
}

export interface Ghost {
  car: CarId;
  time: number;
  /** When each gate was passed. */
  splits: number[];
  /** Length of the course it was driven on; a different one means that the road has changed. */
  distance: number;
  /** Where it began: x, y and z. */
  from: number[];
  run: Int16Array;
}

/** Takes down a run while it is being driven. */
export class Recorder {
  readonly splits: number[] = [];
  private readonly notes: number[] = [];
  /** Where the notes so far lead, so that rounding does not add up. */
  private readonly at = { x: 0, y: 0, z: 0 };
  private from: number[] = [];

  private readonly before: Stance = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
  private last = 0;

  /** `clock` is the time since the start. Between two frames, notes are taken for the exact moment. */
  update(clock: number, car: Stance): void {
    const { before: b, notes, last } = this;
    for (;;) {
      const t = notes.length / SIZE / RATE;
      if (t > clock || notes.length >= MOST * SIZE) break;
      const k = clock > last && notes.length ? (t - last) / (clock - last) : 1;
      // Not halfway along when it has just been put somewhere else.
      const part = Math.hypot(car.x - b.x, car.z - b.z) > LEAP ? 1 : clamp(k, 0, 1);
      this.note({
        x: lerp(b.x, car.x, part),
        y: lerp(b.y, car.y, part),
        z: lerp(b.z, car.z, part),
        yaw: b.yaw + angleDelta(b.yaw, car.yaw) * part,
        pitch: lerp(b.pitch, car.pitch, part),
        roll: lerp(b.roll, car.roll, part),
      });
    }
    const { x, y, z, yaw, pitch, roll } = car;
    Object.assign(b, { x, y, z, yaw, pitch, roll });
    this.last = clock;
  }

  private note(car: Stance): void {
    const { at, notes } = this;
    if (!notes.length) {
      this.from = [car.x, car.y, car.z];
      Object.assign(at, { x: car.x, y: car.y, z: car.z });
    }
    for (const k of ['x', 'y', 'z'] as const) {
      const d = clamp(Math.round((car[k] - at[k]) * CM), -32_000, 32_000);
      at[k] += d / CM;
      notes.push(d);
    }
    notes.push(turns(car.yaw), turns(car.pitch), turns(car.roll));
  }

  finish(car: CarId, time: number, distance: number): Ghost {
    return { car, time, distance, splits: this.splits, from: this.from, run: Int16Array.from(this.notes) };
  }
}

/** An angle from -π to π. */
const turns = (a: number): number => Math.round((angleDelta(0, a) / Math.PI) * TURN);

/** Drives a run again. */
export class Haunt {
  private readonly places: Float32Array;
  private readonly count: number;

  constructor(readonly ghost: Ghost) {
    const { run } = ghost;
    this.count = Math.floor(run.length / SIZE);
    this.places = new Float32Array(this.count * 3);
    const at = [...ghost.from];
    for (let i = 0; i < this.count; i++) {
      for (let k = 0; k < 3; k++) this.places[i * 3 + k] = at[k]! += run[i * SIZE + k]! / CM;
    }
  }

  /** Where it was so many seconds after the start. */
  pose(clock: number, out: Stance): Stance {
    const { places, count } = this;
    const { run } = this.ghost;
    const f = clamp(clock * RATE, 0, count - 1);
    const i = Math.min(Math.floor(f), Math.max(0, count - 2));
    const j = Math.min(i + 1, count - 1);
    const t = f - i;
    const p = (n: number, k: number): number => places[clamp(n, 0, count - 1) * 3 + k]!;
    const jump = (a: number, b: number): boolean => Math.hypot(p(b, 0) - p(a, 0), p(b, 2) - p(a, 2)) > LEAP;
    const put = jump(i, j);
    // Smoothly through four notes, unless the car was picked up between two of them.
    const [h, l] = [jump(i - 1, i) ? i : i - 1, jump(j, j + 1) ? j : j + 1];
    (['x', 'y', 'z'] as const).forEach((key, k) => {
      const [a, b, c, d] = [p(h, k), p(i, k), p(j, k), p(l, k)];
      out[key] = put
        ? t < 1
          ? b
          : c
        : b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    });
    (['yaw', 'pitch', 'roll'] as const).forEach((key, k) => {
      const [a, b] = [i, j].map((n) => (run[n * SIZE + 3 + k]! / TURN) * Math.PI) as [number, number];
      out[key] = put ? a : a + angleDelta(a, b) * t;
    });
    return out;
  }
}

/** Numbers as text that takes up little room. */
export function pack(run: Int16Array): string {
  const bytes = new Uint8Array(run.buffer, run.byteOffset, run.byteLength);
  let text = '';
  for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(text);
}

export function unpack(text: string): Int16Array {
  const raw = atob(text);
  const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  return new Int16Array(bytes.buffer, 0, bytes.length >> 1);
}

/** Accepts anything, and gives nothing back unless it is a whole run over a course of this length. */
export function sanitiseGhost(raw: unknown, distance: number): Ghost | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { car, time, splits, from, run, distance: over } = raw as Record<string, unknown>;
  if (!CAR_IDS.includes(car as CarId) || typeof run !== 'string') return null;
  if (typeof time !== 'number' || !(time > 0 && time < MOST / RATE)) return null;
  if (typeof over !== 'number' || !(Math.abs(over - distance) < 5)) return null;
  if (!Array.isArray(splits) || !splits.every((s) => typeof s === 'number' && s > 0)) return null;
  if (!Array.isArray(from) || from.length !== 3 || !from.every(Number.isFinite)) return null;
  try {
    const notes = unpack(run);
    if (notes.length % SIZE || notes.length / SIZE < time * RATE - RATE) return null;
    return {
      car: car as CarId,
      time,
      splits: splits as number[],
      distance: over,
      from: from as number[],
      run: notes,
    };
  } catch {
    return null;
  }
}

export function loadGhost(id: CourseId, distance: number): Ghost | null {
  try {
    return sanitiseGhost(JSON.parse(localStorage.getItem(KEY + id) ?? 'null'), distance);
  } catch {
    return null;
  }
}

export function saveGhost(id: CourseId, ghost: Ghost): void {
  try {
    localStorage.setItem(KEY + id, JSON.stringify({ ...ghost, run: pack(ghost.run) }));
  } catch {
    // Storage may be full or blocked; the ghost then lasts for this visit only.
  }
}
