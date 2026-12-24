/**
 * The paint everything is finished with: one small tiling texture, worked out at the start, that
 * every surface reads at its own scale.
 *
 * Red holds broad overlapping brush strokes, green the grain of stone and tar, blue a web of cracks
 * and alpha big soft blotches. All but the cracks average one half.
 */
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
} from 'three';
import { Rng } from '../core/math';

const SIZE = 512;
const MASK = SIZE - 1;

/** Evens a layer out so that it averages one half and spreads as far as asked. */
function level(layer: Float32Array, spread: number): void {
  let sum = 0;
  for (const v of layer) sum += v;
  const mean = sum / layer.length;
  let square = 0;
  for (const v of layer) square += (v - mean) ** 2;
  const k = spread / Math.sqrt(square / layer.length);
  for (let i = 0; i < layer.length; i++) layer[i] = Math.min(1, Math.max(0, 0.5 + (layer[i]! - mean) * k));
}

/** Dabs of a flat brush, most of them lying roughly the same way, each with its own bristles. */
function strokes(rng: Rng): Float32Array {
  const out = new Float32Array(SIZE * SIZE).fill(0.5);
  for (let n = 0; n < 2300; n++) {
    const cx = rng.range(0, SIZE);
    const cy = rng.range(0, SIZE);
    const angle = rng.range(-0.5, 0.5) + (rng.chance(0.2) ? 1.3 : 0);
    const long = rng.range(20, 52);
    const wide = rng.range(4, 10);
    const tone = rng.next();
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const bow = rng.range(-0.006, 0.006);
    const hair = Array.from({ length: 24 }, () => rng.range(-0.16, 0.16));
    const reach = Math.ceil(long + wide);
    for (let y = -reach; y <= reach; y++) {
      for (let x = -reach; x <= reach; x++) {
        const a = x * c + y * s;
        const b = -x * s + y * c + bow * a * a;
        const u = Math.abs(a) / long;
        const v = Math.abs(b) / wide;
        if (u >= 1 || v >= 1) continue;
        const i = ((cy + y) & MASK) * SIZE + ((cx + x) & MASK);
        const cover = Math.min(1, (1 - v * v) * 2.2) * Math.min(1, (1 - u) * 3.4) * 0.72;
        out[i]! += (tone + hair[Math.floor((b / wide + 1) * 11.9)]! - out[i]!) * cover;
      }
    }
  }
  level(out, 0.17);
  return out;
}

/** Tiling value noise with a number of cells to the side. */
function lattice(rng: Rng, cells: number): (x: number, y: number) => number {
  const at = Float32Array.from({ length: cells * cells }, () => rng.next());
  const smooth = (t: number): number => t * t * (3 - 2 * t);
  return (x, y) => {
    const u = (x / SIZE) * cells;
    const v = (y / SIZE) * cells;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fu = smooth(u - i);
    const fv = smooth(v - j);
    const i1 = (i + 1) % cells;
    const j0 = (j % cells) * cells;
    const j1 = ((j + 1) % cells) * cells;
    const top = at[j0 + (i % cells)]! * (1 - fu) + at[j0 + i1]! * fu;
    const low = at[j1 + (i % cells)]! * (1 - fu) + at[j1 + i1]! * fu;
    return top * (1 - fv) + low * fv;
  };
}

/** The lines between scattered points, wandering a little and broken up here and there. */
function cracks(rng: Rng): Float32Array {
  const cells = 9;
  const px = Float32Array.from({ length: cells * cells }, () => rng.next());
  const py = Float32Array.from({ length: cells * cells }, () => rng.next());
  const bendX = lattice(rng, 24);
  const bendY = lattice(rng, 24);
  const whole = lattice(rng, 7);
  const out = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = (x / SIZE) * cells + (bendX(x, y) - 0.5) * 0.5;
      const v = (y / SIZE) * cells + (bendY(x, y) - 0.5) * 0.5;
      const i = Math.floor(u);
      const j = Math.floor(v);
      let first = 9;
      let second = 9;
      for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++) {
          const k = ((j + b + cells) % cells) * cells + ((i + a + cells) % cells);
          const d = Math.hypot(i + a + px[k]! - u, j + b + py[k]! - v);
          if (d < first) {
            second = first;
            first = d;
          } else if (d < second) second = d;
        }
      }
      const line = Math.max(0, 1 - (second - first) / 0.05);
      out[y * SIZE + x] = line * Math.min(1, Math.max(0, (whole(x, y) - 0.42) * 6));
    }
  }
  return out;
}

export function paint(): Uint8Array {
  const rng = new Rng(1874);
  const red = strokes(rng);
  const green = Float32Array.from({ length: SIZE * SIZE }, () => rng.next());
  // Pebbles in the tar: some of the grains are bigger than the rest.
  for (let n = 0; n < 9000; n++) {
    const x = Math.floor(rng.range(0, SIZE));
    const y = Math.floor(rng.range(0, SIZE));
    const v = rng.next();
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
      [2, 1],
      [1, 2],
    ] as const) {
      green[((y + b) & MASK) * SIZE + ((x + a) & MASK)] = v;
    }
  }
  level(green, 0.24);
  const blue = cracks(rng);
  const octaves = [4, 9, 19, 41, 83].map((c) => lattice(rng, c));
  const alpha = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      let v = 0;
      let k = 1;
      for (const o of octaves) v += o(x, y) * (k *= 0.62);
      alpha[y * SIZE + x] = v;
    }
  }
  level(alpha, 0.2);

  const data = new Uint8Array(SIZE * SIZE * 4);
  [red, green, blue, alpha].forEach((layer, k) => {
    for (let i = 0; i < layer.length; i++) data[i * 4 + k] = Math.round(layer[i]! * 255);
  });
  return data;
}

function texture(data: Uint8Array): DataTexture {
  const t = new DataTexture(data, SIZE, SIZE, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

let made: DataTexture | null = null;

/** Brings in the picture from wherever `paint` was called; without it, it is painted when first needed. */
export const supply = (data: Uint8Array): void => {
  made ??= texture(data);
};

/** For `uBrush`. */
export const uBrush: { readonly value: DataTexture } = {
  get value() {
    return (made ??= texture(paint()));
  },
};
