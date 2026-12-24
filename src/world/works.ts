/** What the player has built: ramps, decks and so on, as surfaces to drive on and walls to run into. */
import { clamp, smoothstep, TAU } from '../core/math';
import { boxCollider, circleCollider, circleContact, type Collider, type ColliderGrid } from './colliders';

export const PIECE_KINDS = ['ramp', 'kicker', 'table', 'landing', 'deck', 'waves', 'bank', 'hoop'] as const;
export type PieceKind = (typeof PIECE_KINDS)[number];

/** Coats of paint, by number. */
export const COATS = 5;

export interface Piece {
  kind: PieceKind;
  /** The middle of the edge one drives on by, and the level it stands on there. */
  x: number;
  y: number;
  z: number;
  /** Which way one drives over it. */
  yaw: number;
  long: number;
  wide: number;
  high: number;
  /** How the ground it lies on slopes, along and across it. */
  rise: number;
  lean: number;
  coat: number;
}

type Range = readonly [least: number, most: number, usual: number];

export interface Kind {
  name: string;
  long: Range | null;
  wide: Range;
  high: Range;
  /** The most it may be high for each metre of length, or of width for a bank, for a car to get up it. */
  steep: number;
}

export const KINDS: Record<PieceKind, Kind> = {
  ramp: { name: 'Ramp', long: [4, 45, 14], wide: [3, 18, 6], high: [0.4, 18, 3.2], steep: 0.55 },
  kicker: { name: 'Kicker', long: [2.5, 14, 6], wide: [3, 18, 5], high: [0.3, 4.5, 1.5], steep: 0.33 },
  table: { name: 'Table top', long: [12, 70, 28], wide: [3, 18, 6], high: [0.4, 10, 2.8], steep: 0.15 },
  landing: { name: 'Landing', long: [4, 45, 16], wide: [3, 18, 7], high: [0.4, 18, 3.2], steep: 0.55 },
  deck: { name: 'Deck', long: [4, 70, 16], wide: [3, 18, 6], high: [0.4, 30, 3.2], steep: Infinity },
  waves: { name: 'Waves', long: [6, 70, 30], wide: [3, 18, 6], high: [0.15, 1.1, 0.5], steep: Infinity },
  bank: { name: 'Bank', long: [10, 90, 44], wide: [4, 16, 8], high: [0.4, 5, 2.4], steep: 0.32 },
  hoop: { name: 'Hoop', long: null, wide: [4, 18, 8], high: [0, 25, 2], steep: Infinity },
};

/** The most there can be, for the sake of slow phones. */
export const MOST_PIECES = 120;
/** How far above the wheels a surface can be for them still to get onto it. */
const REACH = 0.3;
/** The same for what is solid, where it could not have come from below. */
const PLUNGE = 1;
/** How thick a deck is, and how far the others go on under the level they stand on. */
export const SLAB = 0.45;
const CELL = 32;
/** Metres from one crest to the next. */
const WAVE = 6.5;

/** A straight slope with a gentle beginning. */
function climb(u: number, long: number, high: number): number {
  const ease = Math.min(long * 0.3, 4);
  const slope = high / (long - ease / 2);
  return u < ease ? (slope * u * u) / (2 * ease) : slope * (u - ease / 2);
}

export const wavesIn = (long: number): number => Math.max(1, Math.round(long / WAVE));

/** How high it is over the level it stands on, `u` metres along from its near edge and `v` to the right. */
export function shapeOf(p: Pick<Piece, 'kind' | 'long' | 'wide' | 'high'>, u: number, v: number): number {
  const { long, wide, high } = p;
  switch (p.kind) {
    case 'ramp':
      return climb(u, long, high);
    case 'kicker':
      return high * (u / long) ** 1.8;
    case 'landing':
      return climb(long - u, long, high);
    case 'table': {
      const side = long * 0.3;
      return u < side ? climb(u, side, high) : u > long - side ? climb(long - u, side, high) : high;
    }
    case 'deck':
      return high;
    case 'waves':
      return (high / 2) * (1 - Math.cos((u / long) * wavesIn(long) * TAU));
    case 'bank':
      // Runs in and out at both ends, for there to be no wall to run into.
      return high * (v / wide + 0.5) ** 2 * smoothstep(0, long * 0.35, u) * smoothstep(long, long * 0.65, u);
    case 'hoop':
      return 0;
  }
}

/** The length that matters: hoops have none to speak of. */
export const lengthOf = (p: Piece): number => (p.kind === 'hoop' ? 0 : p.long);

/** Whether there is nothing under it but its legs. */
export const hollow = (p: Piece): boolean => p.kind === 'deck';

/** The level it stands on, somewhere along it. */
export const footing = (p: Piece, u: number, v: number): number => p.y + p.rise * u + p.lean * v;

export function toWorldOf(p: Piece, u: number, v: number): { x: number; z: number } {
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  return { x: p.x + c * u - s * v, z: p.z + s * u + c * v };
}

export function toPiece(p: Piece, x: number, z: number): { u: number; v: number } {
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  const [dx, dz] = [x - p.x, z - p.z];
  return { u: dx * c + dz * s, v: dz * c - dx * s };
}

/** The most it can be high as long and wide as it is. */
export function highest(p: Pick<Piece, 'kind' | 'long' | 'wide'>): number {
  const k = KINDS[p.kind];
  const across = p.kind === 'bank' ? p.wide : p.long;
  return Math.max(k.high[0], Math.min(k.high[1], k.steep * across));
}

/** Keeps the measures within what its kind allows. */
export function trim(p: Piece): Piece {
  const k = KINDS[p.kind];
  p.long = k.long ? clamp(p.long, k.long[0], k.long[1]) : 0;
  p.wide = clamp(p.wide, k.wide[0], k.wide[1]);
  p.high = clamp(p.high, k.high[0], highest(p));
  return p;
}

export function newPiece(kind: PieceKind, coat = 0): Piece {
  const k = KINDS[kind];
  return {
    kind,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    long: k.long?.[2] ?? 0,
    wide: k.wide[2],
    high: k.high[2],
    rise: 0,
    lean: 0,
    coat,
  };
}

/** Accepts anything and keeps only what makes sense. */
export function sanitisePieces(raw: unknown): Piece[] {
  if (!Array.isArray(raw)) return [];
  const out: Piece[] = [];
  for (const r of raw.slice(0, MOST_PIECES) as unknown[]) {
    if (typeof r !== 'object' || r === null) continue;
    const q = r as Record<string, unknown>;
    if (!PIECE_KINDS.includes(q['kind'] as PieceKind)) continue;
    const p = newPiece(q['kind'] as PieceKind);
    let whole = true;
    for (const key of ['x', 'y', 'z', 'yaw', 'long', 'wide', 'high', 'rise', 'lean', 'coat'] as const) {
      const v = q[key];
      if (typeof v === 'number' && Math.abs(v) < 1e5) p[key] = v;
      else whole = false;
    }
    if (!whole) continue;
    p.rise = clamp(p.rise, -STEEP, STEEP);
    p.lean = clamp(p.lean, -STEEP, STEEP);
    p.coat = clamp(Math.floor(p.coat), 0, COATS - 1);
    out.push(trim(p));
  }
  return out;
}

/** As far as a piece tips over to lie flat on a slope. */
const STEEP = 0.4;

/** Lays a piece down on the ground where it is, given how high that is anywhere. */
export function lay(p: Piece, ground: (x: number, z: number) => number): Piece {
  const at = (u: number, v: number): number => {
    const w = toWorldOf(p, u, v);
    return ground(w.x, w.z);
  };
  const long = lengthOf(p);
  const side = p.wide * 0.42;
  p.y = at(0, 0);
  // A hoop stands upright on any slope.
  p.rise = long ? clamp((at(long, 0) - p.y) / long, -STEEP, STEEP) : 0;
  // Where the ground bulges on the way it goes over that, rather than through it.
  const most = p.rise + 0.12;
  for (let k = 0.2; long && k < 1; k += 0.2)
    p.rise = Math.max(p.rise, Math.min(most, STEEP, (at(long * k, 0) - p.y) / (long * k)));
  p.lean = long ? clamp((at(long / 2, side) - at(long / 2, -side)) / (2 * side), -STEEP, STEEP) : 0;
  return p;
}

/** Either end of a piece, and how high one drives there. */
const end = (p: Piece, far: boolean): { x: number; y: number; z: number } => {
  const u = far ? p.long : 0;
  return { ...toWorldOf(p, u, 0), y: footing(p, u, 0) + shapeOf(p, u, 0) };
};

const JOINS: readonly PieceKind[] = ['ramp', 'kicker', 'table', 'landing', 'deck', 'waves'];

/**
 * Puts a piece up against the end of one there is already, if it is held close to that, at the same
 * height and in line with it. Says whether it did.
 */
export function join(
  p: Piece,
  others: readonly Piece[],
  ground: (x: number, z: number) => number,
  within = 3.5,
  /** The one that is being pointed at, if any: that is then the one to go up against. */
  on: Piece | null = null,
): boolean {
  if (!JOINS.includes(p.kind)) return false;
  // On the flat there is room to build on top of it, away from its ends.
  const target = on && JOINS.includes(on.kind) && on.kind !== 'deck' && on.kind !== 'table' ? on : null;
  let best: { o: Piece; far: boolean; d: number } | null = null;
  if (target) {
    // What goes up goes on from its top; what is the same at both ends, from the nearer one.
    const { kind } = target;
    const far = kind === 'waves' ? toPiece(target, p.x, p.z).u > target.long / 2 : kind !== 'landing';
    best = { o: target, far, d: 0 };
  }
  const [near, off] = [toWorldOf(p, 0, 0), toWorldOf(p, p.long, 0)];
  for (const o of others) {
    if (o === p || !JOINS.includes(o.kind)) continue;
    for (const far of [true, false]) {
      const e = end(o, far);
      const mine = far ? near : off;
      // What the pointer is at counts, which is the near edge.
      const d = Math.min(
        Math.hypot(e.x - mine.x, e.z - mine.z),
        Math.hypot(e.x - near.x, e.z - near.z) + (far ? 0 : 0.5),
      );
      if (d < (best?.d ?? within)) best = { o, far, d };
    }
  }
  if (!best) return false;
  const { o, far } = best;
  const e = end(o, far);
  p.yaw = o.yaw;
  p.rise = p.lean = 0;
  p.x = e.x - (far ? 0 : Math.cos(p.yaw) * p.long);
  p.z = e.z - (far ? 0 : Math.sin(p.yaw) * p.long);
  // One that stands tall at that end reaches from there down to the ground, if it can.
  const tall = p.kind === 'deck' || (p.kind === 'landing' && far) || (p.kind === 'ramp' && !far);
  if (tall) {
    const foot = p.kind === 'landing' ? toWorldOf(p, p.long, 0) : toWorldOf(p, 0, 0);
    p.high = e.y - ground(foot.x, foot.z);
    trim(p);
  }
  p.y = e.y - shapeOf(p, far ? 0 : p.long, 0);
  return true;
}

export interface Leg {
  x: number;
  z: number;
  /** From the ground to the underside. */
  y0: number;
  y1: number;
}

/** How high the ground is somewhere, at or under a height. */
export type Footing = (x: number, z: number, y: number) => number;

/** What holds it up where it is clear of the ground. */
export function legsOf(p: Piece, ground: Footing): Leg[] {
  const out: Leg[] = [];
  const post = (u: number, v: number, y1: number): void => {
    const w = toWorldOf(p, u, v);
    const y0 = ground(w.x, w.z, y1 + 0.3);
    if (y1 - y0 > 0.25) out.push({ ...w, y0, y1 });
  };
  if (p.kind === 'hoop') {
    for (const side of [-1, 1]) post(0, side * (p.wide / 2 + 0.3), p.y + p.high + p.wide / 2);
    return out;
  }
  const n = Math.max(1, Math.round(p.long / 7));
  for (let i = 0; i <= n; i++) {
    const u = clamp((i / n) * p.long, 0.4, p.long - 0.4);
    for (const side of [-1, 1]) {
      const v = side * (p.wide / 2 - 0.3);
      post(u, v, footing(p, u, v) + (hollow(p) ? p.high : 0) - SLAB);
    }
  }
  return out;
}

interface Built {
  colliders: Collider[];
  legs: Leg[];
  cells: number[];
}

export class Works {
  readonly pieces: Piece[] = [];
  /** Put away during races. */
  private away = false;
  private readonly built = new Map<Piece, Built>();
  private readonly cells = new Map<number, Piece[]>();

  constructor(
    private readonly colliders: ColliderGrid,
    /** How high the land is, without anything built on it. */
    private readonly ground: Footing,
  ) {}

  get any(): boolean {
    return !this.away && this.pieces.length > 0;
  }

  get stored(): boolean {
    return this.away;
  }

  add(p: Piece): void {
    this.pieces.push(p);
    if (!this.away) this.raise(p);
  }

  remove(p: Piece): void {
    const i = this.pieces.indexOf(p);
    if (i < 0) return;
    this.pieces.splice(i, 1);
    this.raze(p);
  }

  /** After its measures have changed. */
  renew(p: Piece): void {
    if (!this.built.has(p)) return;
    this.raze(p);
    this.raise(p);
  }

  clear(): void {
    for (const p of [...this.pieces]) this.remove(p);
  }

  /** Clears the land of it all for a while, and puts it back. */
  store(away: boolean): void {
    if (away === this.away) return;
    this.away = away;
    for (const p of this.pieces)
      if (away) this.raze(p);
      else this.raise(p);
  }

  private raise(p: Piece): void {
    const colliders: Collider[] = [];
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    if (p.kind !== 'hoop') {
      let [low, top] = [Infinity, -Infinity];
      for (const u of [0, 0.3, 0.5, 0.7, 1])
        for (const v of [-0.5, 0.5]) {
          const base = footing(p, u * p.long, v * p.wide);
          const y = base + shapeOf(p, u * p.long, v * p.wide);
          low = Math.min(low, hollow(p) ? y - SLAB : base - SLAB);
          top = Math.max(top, y);
        }
      if (p.kind === 'waves') top = Math.max(p.y, p.y + p.rise * p.long) + p.high;
      const mid = toWorldOf(p, p.long / 2, 0);
      const box = boxCollider(mid.x, mid.z, p.long / 2, p.wide / 2, p.yaw, low, top);
      box.top = (x, z) => this.heightOn(p, x, z);
      box.reach = REACH;
      box.bears = (x, y, z) => this.under(p, x, y, z) !== null;
      colliders.push(box);
    }
    const legs = legsOf(p, this.ground);
    for (const l of legs)
      if (l.y1 - l.y0 > 0.9) colliders.push(circleCollider(l.x, l.z, 0.2, l.y0 - 0.5, l.y1));
    for (const k of colliders) this.colliders.add(k);

    const cells: number[] = [];
    if (p.kind !== 'hoop') {
      const [hx, hz] = [p.long / 2, p.wide / 2];
      const mid = toWorldOf(p, hx, 0);
      const ex = Math.abs(c) * hx + Math.abs(s) * hz;
      const ez = Math.abs(s) * hx + Math.abs(c) * hz;
      for (let i = Math.floor((mid.x - ex) / CELL); i <= Math.floor((mid.x + ex) / CELL); i++)
        for (let j = Math.floor((mid.z - ez) / CELL); j <= Math.floor((mid.z + ez) / CELL); j++) {
          const key = (i + 2048) * 8192 + j + 2048;
          cells.push(key);
          const list = this.cells.get(key);
          if (list) list.push(p);
          else this.cells.set(key, [p]);
        }
    }
    this.built.set(p, { colliders, legs, cells });
  }

  private raze(p: Piece): void {
    const b = this.built.get(p);
    if (!b) return;
    this.built.delete(p);
    for (const c of b.colliders) this.colliders.remove(c);
    for (const key of b.cells) {
      const list = this.cells.get(key)!;
      list.splice(list.indexOf(p), 1);
      if (!list.length) this.cells.delete(key);
    }
  }

  /** The surface of a piece, or of its nearest edge from beside it. */
  private heightOn(p: Piece, x: number, z: number): number {
    const { u, v } = toPiece(p, x, z);
    const a = clamp(u, 0, p.long);
    const b = clamp(v, -p.wide / 2, p.wide / 2);
    return footing(p, a, b) + shapeOf(p, a, b);
  }

  /** How high a piece is under something at height `y`, or `null` if that is beside or below it. */
  private under(p: Piece, x: number, y: number, z: number): number | null {
    const { u, v } = toPiece(p, x, z);
    if (u < 0 || u > p.long || Math.abs(v) > p.wide / 2) return null;
    const h = footing(p, u, v) + shapeOf(p, u, v);
    // At great speed a wheel can be well inside a slope before it is next looked at.
    return h <= y + (hollow(p) ? REACH : PLUNGE) ? h : null;
  }

  /** The piece that a wheel at height `y` stands on or drops onto, and how high it is there. */
  over(x: number, y: number, z: number): { piece: Piece; y: number } | null {
    if (!this.cells.size) return null;
    const list = this.cells.get((Math.floor(x / CELL) + 2048) * 8192 + Math.floor(z / CELL) + 2048);
    if (!list) return null;
    let best: { piece: Piece; y: number } | null = null;
    for (const p of list) {
      const h = this.under(p, x, y, z);
      if (h !== null && (!best || h > best.y)) best = { piece: p, y: h };
    }
    return best;
  }

  /** Whether something `tall` with its wheels at height `y` would run into a piece here. */
  blocks(x: number, y: number, z: number, r: number, tall: number): boolean {
    if (!this.any) return false;
    for (const { legs } of this.built.values())
      if (legs.some((l) => Math.hypot(l.x - x, l.z - z) < r + 0.2 && l.y1 > y && l.y0 < y + tall))
        return true;
    const list = this.cells.get((Math.floor(x / CELL) + 2048) * 8192 + Math.floor(z / CELL) + 2048);
    return !!list?.some((p) => {
      const { u, v } = toPiece(p, x, z);
      if (u < -r || u > p.long + r || Math.abs(v) > p.wide / 2 + r) return false;
      const h = this.heightOn(p, x, z);
      const under = hollow(p) ? h - SLAB : footing(p, u, v) - SLAB;
      return h > y + 0.12 && under < y + tall;
    });
  }

  /** Trees, lamps, benches and so on that stand where something has been built. */
  things(): Collider[] {
    const found = new Set<Collider>();
    for (const [p, { colliders }] of this.built) {
      const mid = toWorldOf(p, p.long / 2, 0);
      const around = Math.hypot(p.long, p.wide) / 2 + 1;
      this.colliders.query(mid.x, mid.z, around, (c) => {
        if (!c.thing || found.has(c)) return;
        for (const b of colliders)
          if (c.y0 < b.y1 + 1 && c.y1 > b.y0 && circleContact(b, c.x, c.z, 0.6)) {
            found.add(c);
            return;
          }
      });
    }
    return [...found];
  }

  /** The hoop that something has just gone through on its way from one place to another. */
  through(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): Piece | null {
    if (this.away) return null;
    for (const p of this.pieces) {
      if (p.kind !== 'hoop') continue;
      const [a, b] = [toPiece(p, from.x, from.z), toPiece(p, to.x, to.z)];
      if (a.u * b.u > 0 || a.u === b.u) continue;
      const t = a.u / (a.u - b.u);
      const v = a.v + (b.v - a.v) * t;
      const y = from.y + (to.y - from.y) * t;
      const r = p.wide / 2;
      if (Math.hypot(v, y + 0.5 - (p.y + p.high + r)) < r) return p;
    }
    return null;
  }
}
