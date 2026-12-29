/**
 * What makes a front more than a sheet with windows on it: slabs that show at every floor, piers between the flats,
 * panels under the windows, and a cornice. All of it stands out far enough to throw a shadow. Which of these a house
 * has is made up; those that were built after photographs do without.
 */
import { hash2 } from '../core/math';
import { BAYS } from '../render/city/facade';
import { houseLuck } from './fittings';
import { blend, type GeoBuilder, rgb, type Rgb, shade } from '../render/geo';

/** A wall as the frame of the builder has it: along x, with z out of it, and 0 where its lowest windows stand. */
export interface Front {
  long: number;
  floors: number;
  step: number;
  /** Where the wall ends, with the rim of the roof. */
  top: number;
  style: number;
  /** Whether a roof slopes down over it, so that there is nothing to crown. */
  eaves: boolean;
}

export type Manner = 'slabs' | 'panels' | 'framed' | 'grid' | 'bones';

const PALE = rgb(0xe6e0d4);
/** Colours that panels of concrete were painted in. */
const PAINTS = [0xa4573f, 0xc08a45, 0x6d7f6a, 0x5f7486, 0x8c4a40, 0xb39a72, 0x7a7d80].map(rgb);

/** Which way a house was given its shape, by its number. */
export function mannerOf(seed: number): Manner {
  const n = hash2(seed, 61, 19);
  return n < 0.3 ? 'slabs' : n < 0.58 ? 'panels' : n < 0.8 ? 'framed' : 'grid';
}

/** Lighter than the wall, and a colour that goes with it. */
export function coloursOf(wall: Rgb, seed: number): { light: Rgb; deep: Rgb } {
  const paint = PAINTS[Math.floor(hash2(seed, 62, 19) * PAINTS.length)]!;
  const light = blend(wall, PALE, 0.72);
  return { light, deep: hash2(seed, 63, 19) < 0.3 ? shade(wall, 0.62) : blend(wall, paint, 0.62) };
}

/** A box on the wall with `d` from the wall to its front. Its ends are left out where nobody sees them. */
function bar(g: GeoBuilder, u0: number, y0: number, u1: number, y1: number, d: number, c: Rgb): void {
  g.quad([u0, y0, d], [u1, y0, d], [u1, y1, d], [u0, y1, d], c);
  g.quad([u0, y1, d], [u1, y1, d], [u1, y1, 0], [u0, y1, 0], shade(c, 1.04));
  g.quad([u0, y0, 0], [u1, y0, 0], [u1, y0, d], [u0, y0, d], shade(c, 0.55));
  g.quad([u1, y0, d], [u1, y0, 0], [u1, y1, 0], [u1, y1, d], c);
  g.quad([u0, y0, 0], [u0, y0, d], [u0, y1, d], [u0, y1, 0], c);
}

/** An upright one, of which neither end shows. */
function pier(g: GeoBuilder, u: number, half: number, y0: number, y1: number, d: number, c: Rgb): void {
  g.quad([u - half, y0, d], [u + half, y0, d], [u + half, y1, d], [u - half, y1, d], c);
  g.quad([u + half, y0, d], [u + half, y0, 0], [u + half, y1, 0], [u + half, y1, d], c);
  g.quad([u - half, y0, 0], [u - half, y0, d], [u - half, y1, d], [u - half, y1, 0], c);
}

/** Half of a window by the width of its bay, by the luck of the house; the same as in `facade.ts`. */
export const halfOf = (luck: number): number => 0.2 + 0.09 * luck;

/** Puts all that on one wall. */
export function shaped(g: GeoBuilder, w: Front, manner: Manner, wall: Rgb, seed: number): void {
  const { long, floors, step, top } = w;
  if (long < 2.4) return;
  const half = long / 2;
  const { light, deep } = coloursOf(wall, seed);
  const bays = Math.max(1, Math.round(long / BAYS[w.style as 1 | 2 | 3]));
  const bay = long / bays;
  const windowed = long >= 5 && w.style > 0 && w.style < 4;
  const high = floors * step;

  if (!w.eaves) {
    // A cornice in two steps, that the corners of the house share.
    bar(g, -half - 0.22, high - 0.1, half + 0.22, high + 0.14, 0.22, light);
    bar(g, -half - 0.48, high + 0.14, half + 0.48, top + 0.03, 0.48, light);
  }
  // Where the ground floor ends. Walls of glass go straight up.
  if (floors > 1 && w.style > 0) bar(g, -half - 0.14, step - 0.13, half + 0.14, step + 0.1, 0.14, light);
  if (!windowed) return;

  if (manner === 'slabs' || manner === 'grid') {
    const d = manner === 'grid' ? 0.42 : 0.24;
    for (let f = 2; f < floors; f++)
      bar(g, -half - 0.02, f * step - 0.14, half + 0.02, f * step + 0.1, d, light);
  }
  if (manner === 'slabs') {
    // Every other pair of windows stands in a stripe of colour, from the first floor to the roof.
    for (let i = 0; i + 1 < bays; i += 4) {
      const [a, b] = [(i + 0.04) * bay - half, (Math.min(i + 2, bays) - 0.04) * bay - half];
      for (let f = 1; f < floors; f++) {
        const y = f * step;
        bar(g, a, y + 0.1, b, y + 0.27 * step, 0.12, deep);
        if (w.style < 3) bar(g, a, y + 0.86 * step, b, y + step - 0.14, 0.12, deep);
      }
    }
  }
  if (manner === 'framed') {
    // Broad piers at the corners and between the stairs, and a frieze under the cornice.
    const n = Math.max(1, Math.round(bays / 4));
    for (let i = 0; i <= n; i++) {
      const u = Math.min(half - 0.3, Math.max(-half + 0.3, Math.round((i * bays) / n) * bay - half));
      pier(g, u, 0.3, 0, high, 0.2, light);
    }
    if (floors > 2) bar(g, -half - 0.1, high - step - 0.1, half + 0.1, high - step + 0.08, 0.16, light);
  }
  if (manner === 'bones') {
    // Bones of concrete with bricks between them, and plaster below the windows.
    for (let f = 2; f < floors; f++)
      bar(g, -half - 0.02, f * step - 0.14, half + 0.02, f * step + 0.05, 0.06, light);
    for (let i = 0; i <= bays; i += 2) {
      const u = Math.min(half - 0.17, Math.max(-half + 0.17, i * bay - half));
      pier(g, u, 0.17, 0, high, 0.13, light);
    }
    if (w.style < 3) {
      const c = shade(blend(wall, PALE, 0.35), 0.94);
      const wide = halfOf(houseLuck(seed)) * bay;
      for (let f = 1; f < floors; f++)
        for (let i = 0; i < bays; i++) {
          const [u, y] = [(i + 0.5) * bay - half, f * step];
          const [a, b] = [u - wide, u + wide];
          g.quad(
            [a, y + 0.05, 0.035],
            [b, y + 0.05, 0.035],
            [b, y + 0.3 * step, 0.035],
            [a, y + 0.3 * step, 0.035],
            c,
          );
        }
    }
  }
  if (manner === 'grid') {
    for (let i = 0; i <= bays; i++) {
      const u = Math.min(half - 0.11, Math.max(-half + 0.11, i * bay - half));
      pier(g, u, 0.11, step, high, 0.42, light);
    }
  }
  if (manner === 'panels') {
    // Painted ones between one window and the next above it, and pale piers that run up past them.
    for (let f = 1; f < floors; f++) {
      const y = f * step;
      bar(g, -half + 0.02, y - 0.12 * step, half - 0.02, y + 0.27 * step, 0.1, deep);
    }
    for (let i = 0; i <= bays; i += 2) {
      const u = Math.min(half - 0.19, Math.max(-half + 0.19, i * bay - half));
      pier(g, u, 0.19, step, high, 0.26, light);
    }
  }
}

/** What sets off the ground floor of a small house: a plinth, and a ledge over it. */
export function homelyRelief(g: GeoBuilder, long: number, step: number, wall: Rgb, seed: number): void {
  if (long < 2.4) return;
  const { light } = coloursOf(wall, seed);
  const half = long / 2;
  bar(g, -half - 0.06, 0, half + 0.06, 0.55, 0.06, shade(wall, 0.55));
  bar(g, -half - 0.1, step - 0.1, half + 0.1, step + 0.08, 0.1, light);
}

/** The frame of plaster or concrete round a window, `u0` to `u1` along the wall. */
export function surround(g: GeoBuilder, u0: number, y0: number, u1: number, y1: number, c: Rgb): void {
  const [t, d] = [0.17, 0.09];
  pier(g, u0 - t / 2, t / 2, y0, y1, d, c);
  pier(g, u1 + t / 2, t / 2, y0, y1, d, c);
  bar(g, u0 - t - 0.05, y1, u1 + t + 0.05, y1 + 0.17, d + 0.05, c);
}
