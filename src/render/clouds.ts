/**
 * Fair-weather clouds, painted once on a strip that wraps round the horizon.
 *
 * They are heaps of round puffs on flat bases. The strip keeps which way each spot faces rather than
 * its colour, so the same clouds are lit by the sun of any hour.
 */
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  ClampToEdgeWrapping,
  RGBAFormat,
  UnsignedByteType,
} from 'three';
import { lerp, noise2, Rng } from '../core/math';

const WIDE = 3072;
const HIGH = 512;
/** Elevation at the top of the strip, radians. */
export const CLOUD_TOP = 0.95;
/** Pixels to a radian, across and upwards. */
const ACROSS = WIDE / (Math.PI * 2);
const UP = HIGH / CLOUD_TOP;

export function paint(): Uint8Array {
  const rng = new Rng(4711);
  const data = new Uint8Array(WIDE * HIGH * 4);

  /** One round puff over whatever is there. Red and green: its slope. Blue: how high in the cloud. */
  const puff = (cx: number, cy: number, r: number, base: number, top: number, seed: number): void => {
    const x0 = Math.floor(cx - r * 1.2);
    const x1 = Math.ceil(cx + r * 1.2);
    const y0 = Math.max(0, Math.floor(cy - r * 1.2));
    const y1 = Math.min(HIGH - 1, Math.ceil(cy + r * 1.2));
    for (let y = y0; y <= y1; y++) {
      // The base is flat, and a little ragged.
      const foot = Math.min(1, Math.max(0, (y - base) / (3 + r * 0.16)));
      if (!foot) continue;
      for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) / r;
        const dy = (y - cy) / r;
        const ragged = noise2(x * 0.11, y * 0.11, seed) * 0.11 + noise2(x * 0.29, y * 0.29, seed + 1) * 0.06;
        const d = Math.hypot(dx, dy) * (1 + ragged);
        if (d >= 1) continue;
        const cover = Math.min(1, (1 - d) * 4.2) * foot;
        const i = (y * WIDE + (((x % WIDE) + WIDE) % WIDE)) * 4;
        const was = data[i + 3]! / 255;
        const now = cover + was * (1 - cover);
        const mix = cover / now;
        const nx = dx * 0.5 + 0.5;
        const ny = dy * 0.5 + 0.5;
        const h = Math.min(1, Math.max(0, (y - base) / (top - base)));
        data[i] = lerp(data[i]!, nx * 255, mix);
        data[i + 1] = lerp(data[i + 1]!, ny * 255, mix);
        data[i + 2] = lerp(data[i + 2]!, h * 255, mix);
        data[i + 3] = now * 255;
      }
    }
  };

  const heap = (azimuth: number, elevation: number, width: number, height: number): void => {
    const cx = azimuth * ACROSS;
    const base = elevation * UP;
    const w = width * ACROSS;
    const h = height * UP;
    const seed = Math.floor(rng.range(0, 900));
    // A few towers of different heights make up the outline.
    const towers = Array.from({ length: 4 }, () => ({
      at: rng.range(-0.62, 0.62),
      high: rng.range(0.45, 1),
      wide: rng.range(0.2, 0.42),
    }));
    const outline = (u: number): number =>
      Math.max(
        0.16 * (1 - u * u),
        ...towers.map((t) => t.high * Math.max(0, 1 - ((u - t.at) / t.wide) ** 2)),
      );
    const puffs: [number, number, number][] = [];
    const count = Math.round(46 + w * 0.3);
    for (let i = 0; i < count; i++) {
      const u = rng.range(-1, 1);
      const full = outline(u);
      const v = rng.next() ** 0.8;
      const r = h * rng.range(0.13, 0.3) * (1.15 - 0.55 * v) * (1 - 0.45 * Math.abs(u));
      puffs.push([cx + u * w * 0.5, base + Math.max(r * 0.35, full * h * v - r * 0.5), r]);
    }
    // Big ones behind, small ones in front and lower down.
    puffs.sort((a, b) => b[1] + b[2] * 1.6 - (a[1] + a[2] * 1.6));
    for (const [x, y, r] of puffs) puff(x, y, r, base, base + h, seed);
  };

  // From far to near: low and small along the horizon, large overhead.
  for (let i = 0; i < 30; i++) {
    heap(
      (i + rng.range(-0.4, 0.4)) * 0.21,
      rng.range(0.035, 0.075),
      rng.range(0.1, 0.26),
      rng.range(0.025, 0.06),
    );
  }
  for (let i = 0; i < 13; i++) {
    heap(
      (i + rng.range(-0.35, 0.35)) * 0.483,
      rng.range(0.1, 0.19),
      rng.range(0.24, 0.5),
      rng.range(0.08, 0.17),
    );
  }
  for (let i = 0; i < 6; i++) {
    heap(
      (i + rng.range(-0.3, 0.3)) * 1.047,
      rng.range(0.32, 0.5),
      rng.range(0.45, 0.8),
      rng.range(0.13, 0.24),
    );
  }

  return data;
}

function texture(data: Uint8Array): DataTexture {
  const t = new DataTexture(data, WIDE, HIGH, RGBAFormat, UnsignedByteType);
  t.wrapS = RepeatWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

let made: DataTexture | null = null;

/** Brings in the picture from wherever `paint` was called; without it, it is painted when first needed. */
export const supply = (data: Uint8Array): void => {
  made ??= texture(data);
};

/** For `uHeaps`. */
export const uHeaps: { readonly value: DataTexture } = {
  get value() {
    return (made ??= texture(paint()));
  },
};
