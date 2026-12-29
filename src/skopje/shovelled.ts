/**
 * Where snow lies in a city, and how deep. Wheels keep the streets open and the plough throws what it takes
 * from them on the kerb; pavements are shovelled and trodden; on grass and between the blocks it stays.
 */
import { clamp, noise2, smoothstep } from '../core/math';
import { Lay, LIFT } from './lie';
import { Land } from './tile';

/** Metres to the side of a piece that is worked out at one go, and of the dots in it. */
export const PIECE = 32;
export const DOT = 0.5;
export const DOTS = PIECE / DOT;
/** Metres from one height to the next, as finely as the ground close by is ever drawn. */
export const RISE = 4;
export const RISES = PIECE / RISE;
/** As far as it is told how far off the edge of a street is: out on the street, and beside it. */
const DEEP = 11;
const WIDE = 4;
const PAD = 12 / DOT;
const N = DOTS + 2 * PAD;

/** How much of the snow stays where nothing is paved, by what the land is. */
const STAYS: Partial<Record<number, number>> = {
  [Land.Yard]: 0.7,
  [Land.Park]: 0.95,
  [Land.Wood]: 0.75,
  [Land.Bare]: 0.6,
  [Land.Concrete]: 0.3,
  [Land.Pitch]: 0.55,
  [Land.Court]: 0.3,
  [Land.Sand]: 0.6,
  [Land.Block]: 0.75,
};
/** And on what is paved, or was meant to be. */
const PAVED: Partial<Record<number, number>> = { [Lay.Verge]: 0.8, [Lay.Dirt]: 0.12, [Lay.Ballast]: 0.45 };

/** What it has to know of the city. */
export interface Streets {
  /** Fills `out` with what lies on `n` by `n` dots from there on; false if some of it is not known yet. */
  laidOver(x0: number, z0: number, n: number, out: Uint8Array): boolean;
  landAt(x: number, z: number): number;
  height(x: number, z: number): number;
  /** The highest deck there that is not much above the ground, and how high that is, if there is any. */
  deck(x: number, z: number): { y: number; h: number } | null;
}

export interface Piece {
  /** Four to a dot: metres to the edge of the street, less than nothing on it; how much was thrown there; how much lies; how high above the land. */
  map: Float32Array;
  /** Four to a place: height, and how it rises along x and z. */
  lie: Float32Array;
  /** Whether all of the ground was there already. */
  whole: boolean;
}

const row = new Float32Array(N);
const hull = new Int32Array(N);
const cut = new Float32Array(N + 1);

/** One line of squared distances, in place: the lower envelope of parabolas. */
function line(d: Float32Array, from: number, step: number): void {
  for (let i = 0; i < N; i++) row[i] = d[from + i * step]!;
  let k = 0;
  hull[0] = 0;
  cut[0] = -Infinity;
  cut[1] = Infinity;
  for (let q = 1; q < N; q++) {
    let s: number;
    for (;;) {
      const v = hull[k]!;
      s = (row[q]! + q * q - row[v]! - v * v) / (2 * (q - v));
      if (s > cut[k]! || !k) break;
      k--;
    }
    if (s <= cut[k]!) s = cut[k]!;
    hull[++k] = q;
    cut[k] = s;
    cut[k + 1] = Infinity;
  }
  for (let q = 0, j = 0; q < N; q++) {
    while (cut[j + 1]! < q) j++;
    d[from + q * step] = (q - hull[j]!) ** 2 + row[hull[j]!]!;
  }
}

/** Squared distance of every dot to the nearest that is `what`. */
function* away(on: Uint8Array, what: number, d: Float32Array): Generator<void> {
  // Further than anything counts, and still a number that can be added to.
  for (let i = 0; i < d.length; i++) d[i] = on[i] === what ? 0 : 1e6;
  for (let i = 0; i < N; i++) {
    line(d, i, N);
    if (i % 40 === 39) yield;
  }
  for (let j = 0; j < N; j++) {
    line(d, j * N, 1);
    if (j % 40 === 39) yield;
  }
}

const laid = new Uint8Array(N * N);
const driven = new Uint8Array(N * N);
const lines = (): Float32Array => new Float32Array(N * N);
const [out, within, edge, lift, lifts, across] = [lines(), lines(), lines(), lines(), lines(), lines()];

/** The mean of what is round a dot: they are square, and the kerbs do not run along them. */
function soft(all: Float32Array, at: number, r: number): number {
  let sum = 0;
  for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) sum += all[at + b * N + a]!;
  return sum / (2 * r + 1) ** 2;
}

/** Works out a piece, and pauses now and then so that no frame has to wait for all of it. One at a time. */
export function* shovelling(city: Streets, x0: number, z0: number): Generator<void, Piece> {
  const map = new Float32Array(DOTS * DOTS * 4);
  const lie = new Float32Array(RISES * RISES * 4);
  const whole = city.laidOver(x0 - PAD * DOT, z0 - PAD * DOT, N, laid);
  for (let i = 0; i < laid.length; i++) driven[i] = laid[i] === Lay.Road || laid[i] === Lay.Lot ? 1 : 0;

  // Under a bridge there is none, and where one comes down to the ground the street goes on over it.
  const covered = new Uint8Array((N / 4) ** 2);
  yield;
  for (let j = 0; j < N / 4; j++) {
    if (j % 6 === 5) yield;
    for (let i = 0; i < N / 4; i++) {
      const [x, z] = [x0 + (i * 4 + 2 - PAD) * DOT, z0 + (j * 4 + 2 - PAD) * DOT];
      const deck = city.deck(x, z);
      if (!deck || deck.y < deck.h - 0.2) continue;
      covered[(j * N) / 4 + i] = 1;
      if (deck.y > deck.h + 1.4) continue;
      for (let b = 0; b < 4; b++) driven.fill(1, (j * 4 + b) * N + i * 4, (j * 4 + b) * N + i * 4 + 4);
    }
  }

  yield* away(driven, 1, out);
  yield* away(driven, 0, within);
  for (let i = 0; i < edge.length; i++)
    edge[i] = clamp((Math.sqrt(out[i]!) - Math.sqrt(within[i]!)) * DOT, -DEEP, WIDE);

  // As high as the kerbstone beside it, or that would stand out of the snow.
  for (let i = 0; i < laid.length; i++) lifts[i] = LIFT[laid[i]!]!;
  for (let j = PAD - 4; j < N - PAD + 4; j++)
    for (let i = PAD - 2; i < N - PAD + 2; i++) {
      const at = j * N + i;
      across[at] = Math.max(lifts[at - 2]!, lifts[at - 1]!, lifts[at]!, lifts[at + 1]!, lifts[at + 2]!);
    }
  yield;
  for (let j = PAD - 2; j < N - PAD + 2; j++)
    for (let i = PAD - 2; i < N - PAD + 2; i++) {
      const at = j * N + i;
      lift[at] = Math.max(
        across[at - 2 * N]!,
        across[at - N]!,
        across[at]!,
        across[at + N]!,
        across[at + 2 * N]!,
      );
    }
  yield;

  const slopes = new Float32Array((RISES + 1) ** 2);
  for (let j = 0; j <= RISES; j++) {
    if (j % 3 === 2) yield;
    for (let i = 0; i <= RISES; i++) {
      const [x, z] = [x0 + i * RISE, z0 + j * RISE];
      const h = city.height(x, z);
      const [sx, sz] = [city.height(x + 1, z) - h, city.height(x, z + 1) - h];
      const s = Math.max(
        Math.hypot(sx, sz),
        Math.abs(city.height(x + RISE / 2, z + RISE / 2) - h) / RISE,
        Math.abs(city.height(x - RISE / 2, z - RISE / 2) - h) / RISE,
      );
      slopes[j * (RISES + 1) + i] = Number.isFinite(s) ? s : 9;
      if (i < RISES && j < RISES)
        lie.set(
          Number.isFinite(s) ? [h, sx, sz, 0] : [Number.isFinite(h) ? h : -1e3, 0, 0, 0],
          (j * RISES + i) * 4,
        );
    }
  }

  for (let j = 0; j < DOTS; j++) {
    if (j % 8 === 7) yield;
    for (let i = 0; i < DOTS; i++) {
      const at = (j + PAD) * N + i + PAD;
      const [x, z] = [x0 + (i + 0.5) * DOT, z0 + (j + 0.5) * DOT];
      const on = laid[at]!;
      const o = (j * DOTS + i) * 4;
      map[o] = soft(edge, at, 2);
      map[o + 3] = soft(lift, at, 1);
      if (on === Lay.Water || covered[((j + PAD) >> 2) * (N / 4) + ((i + PAD) >> 2)]) continue;
      // No drift clings to a wall, such as those of the quay.
      const [ci, cj] = [Math.floor((i * DOT) / RISE), Math.floor((j * DOT) / RISE)];
      const c = cj * (RISES + 1) + ci;
      const steep = Math.max(slopes[c]!, slopes[c + 1]!, slopes[c + RISES + 1]!, slopes[c + RISES + 2]!);
      const holds = 1 - smoothstep(0.55, 0.85, steep);
      // People have dug their way through it here and there.
      const gap = smoothstep(-0.34, -0.12, noise2(x * 0.085, z * 0.085, 71));
      map[o + 1] = holds * gap * (0.75 + 0.35 * noise2(x * 0.031, z * 0.031, 73));
      const stays = on === Lay.None ? (STAYS[city.landAt(x, z)] ?? 0.85) : (PAVED[on] ?? 0);
      map[o + 2] = holds * stays;
    }
  }
  return { map, lie, whole };
}

/** The same at one go. */
export function shovel(city: Streets, x0: number, z0: number): Piece {
  const work = shovelling(city, x0, z0);
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}
