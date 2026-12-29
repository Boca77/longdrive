/** What statues stand on: stone cut into steps, mouldings and panels, with a board of bronze that says who it is. */
import { hash2 } from '../core/math';
import { type GeoBuilder, type P3, type Rgb, shade } from '../render/geo';
import { BRONZE, figure } from './figures';

const BOARD = shade(BRONZE, 0.62);
const LETTERS = shade(BRONZE, 1.75);
const JOINT = 0.012;

/** How far each course of a moulding stands out, and how high it is, from below. */
type Course = readonly [out: number, high: number];
const FOOT: readonly Course[] = [
  [0.16, 0.12],
  [0.12, 0.035],
  [0.135, 0.05],
  [0.07, 0.03],
  [0.035, 0.05],
];
const CROWN: readonly Course[] = [
  [0.03, 0.035],
  [0.055, 0.03],
  [0.1, 0.05],
  [0.17, 0.09],
  [0.15, 0.025],
];
const tall = (list: readonly Course[]): number => list.reduce((s, c) => s + c[1], 0);

/** Lines of writing that nobody can read from a car, on a board that looks along x. */
export function board(g: GeoBuilder, x: number, y: number, z: number, wide: number, high: number): void {
  g.box(x, y - high / 2, z - wide / 2, x + 0.022, y + high / 2, z + wide / 2, BOARD, { bottom: true });
  const lines = Math.max(2, Math.floor(high / 0.13));
  for (let i = 0; i < lines; i++) {
    const v = y + high / 2 - ((i + 0.5) / lines) * high * 0.86 - high * 0.07;
    const tallest = i ? 0.024 : 0.04;
    let u = -wide * (i ? 0.3 + 0.12 * hash2(i, lines, 3) : 0.4);
    const end = -u;
    for (let k = 0; u < end; k++) {
      const word = 0.05 + 0.13 * hash2(k, i, 7);
      g.quad(
        [x + 0.026, v - tallest, z - u],
        [x + 0.026, v - tallest, z - Math.min(end, u + word)],
        [x + 0.026, v + tallest, z - Math.min(end, u + word)],
        [x + 0.026, v + tallest, z - u],
        LETTERS,
      );
      u += word + 0.035;
    }
  }
  for (const e of [-1, 1])
    for (const o of [-1, 1])
      g.box(
        x + 0.02,
        y + o * (high / 2 - 0.035) - 0.012,
        z + e * (wide / 2 - 0.035) - 0.012,
        x + 0.036,
        y + o * (high / 2 - 0.035) + 0.012,
        z + e * (wide / 2 - 0.035) + 0.012,
        LETTERS,
      );
}

/** A square one: `a` and `b` are half its length and width, and `high` is where the feet stand. */
export function pedestal(
  g: GeoBuilder,
  a: number,
  b: number,
  high: number,
  c: Rgb,
  o: { steps?: number; board?: boolean } = {},
): void {
  // Small ones have small mouldings.
  const k = Math.min(1.6, Math.max(0.55, Math.min(a, b, high * 0.6)));
  const old = shade(c, 0.84);
  const steps = o.steps ?? 2;
  let y = 0;
  for (let i = 0; i < steps; i++) {
    const out = (0.2 + (steps - i) * 0.3) * k;
    const top = y + 0.15 * k;
    g.box(-a - out, i ? y : -1, -b - out, a + out, top, b + out, shade(c, 0.86 + i * 0.05), { base: old });
    y = top;
  }
  const courses = (list: readonly Course[]): void => {
    for (const [out, h] of list) {
      g.box(-a - out * k, y, -b - out * k, a + out * k, y + h * k, b + out * k, c, { bottom: true });
      y += h * k;
    }
  };
  courses(FOOT);
  const top = high - tall(CROWN) * k;
  g.box(-a, y, -b, a, top, b, c, { base: shade(c, 0.88) });
  // Panels, let in between a frame that stands out from the block.
  const [m, d] = [0.14 * k, 0.045 * k];
  const room = top - y;
  if (room > 0.45 * k) {
    const pale = shade(c, 1.04);
    for (const e of [-1, 1]) {
      const strip = (u0: number, v0: number, u1: number, v1: number): void => {
        g.box(u0, v0, Math.min(e * b, e * (b + d)), u1, v1, Math.max(e * b, e * (b + d)), pale, {
          bottom: true,
        });
      };
      strip(-a - d, y, a + d, y + m);
      strip(-a - d, top - m, a + d, top);
      strip(-a - d, y + m, -a + m, top - m);
      strip(a - m, y + m, a + d, top - m);
      const side = (u0: number, v0: number, u1: number, v1: number): void => {
        g.box(Math.min(e * a, e * (a + d)), v0, u0, Math.max(e * a, e * (a + d)), v1, u1, pale, {
          bottom: true,
        });
      };
      side(-b, y, b, y + m);
      side(-b, top - m, b, top);
      side(-b, y + m, -b + m, top - m);
      side(b - m, y + m, b, top - m);
    }
    if (o.board !== false)
      board(g, a, y + room * 0.52, 0, Math.min(b * 1.25, 2.2), Math.min(room - m * 2.6, b * 0.85, 1.2));
  }
  y = top;
  courses(CROWN);
}

/** A round one, `r` across from the middle. With `battle`, people stand out of a band of bronze about it. */
export function rotund(g: GeoBuilder, r: number, high: number, c: Rgb, battle = false): void {
  const k = Math.min(1.5, Math.max(0.6, r * 0.7));
  const sides = Math.round(20 + r * 8);
  const ring = (y0: number, y1: number, r0: number, r1 = r0, tint = c, cap = true): void =>
    g.cylinder(0, y0, 0, r0, y1, r1, sides, tint, { cap });
  let y = 0;
  for (let i = 0; i < 2; i++) {
    const out = r + (0.8 - i * 0.3) * k;
    ring(i ? y : -1, y + 0.15 * k, out, out, shade(c, 0.84 + i * 0.06));
    y += 0.15 * k;
  }
  // A swelling moulding, a hollow, and a thin fillet.
  const turned = (list: readonly (readonly [number, number])[]): void => {
    for (let i = 1; i < list.length; i++) {
      const [[o0, h0], [o1, h1]] = [list[i - 1]!, list[i]!];
      ring(y + h0 * k, y + h1 * k + 1e-3, r + o0 * k, r + o1 * k, c, i === list.length - 1 || o1 > 0.02);
    }
    y += list.at(-1)![1] * k;
  };
  turned([
    [0.14, 0],
    [0.18, 0.035],
    [0.18, 0.08],
    [0.13, 0.12],
    [0.08, 0.125],
    [0.045, 0.17],
    [0.03, 0.23],
    [0.001, 0.24],
  ]);
  const top = high - 0.25 * k;
  const room = top - y;
  if (battle) {
    const [a, b] = [y + room * 0.12, y + room * 0.7];
    ring(y, a, r, r, c, false);
    ring(a, b, r - 0.02, r - 0.02, shade(BRONZE, 0.42), false);
    ring(a - 0.05 * k, a, r + 0.04 * k);
    ring(b, b + 0.06 * k, r + 0.05 * k);
    ring(b, top, r, r, c, false);
    relief(g, r - 0.05, a, (b - a) * 0.97, Math.round((r * 6.3) / ((b - a) * 0.42)), shade(BRONZE, 0.8));
  } else {
    ring(y, top, r, r, c, false);
    // Joints between the blocks that it is laid of.
    const rows = Math.max(2, Math.round(room / 0.55));
    for (let i = 1; i < rows; i++) {
      const v = y + (room * i) / rows;
      ring(v - JOINT, v + JOINT, r + 0.003, r + 0.003, shade(c, 0.6), false);
    }
    for (const turn of [0, Math.PI]) {
      const was = g.at;
      const [s, q] = [Math.sin(turn), Math.cos(turn)];
      g.at = { ...was, cos: was.cos * q - was.sin * s, sin: was.sin * q + was.cos * s };
      const w = Math.min(1.5, r * 0.85);
      board(g, r - 0.012, y + room * 0.5, 0, w, Math.min(room * 0.42, w * 0.7));
      g.at = was;
    }
  }
  y = top;
  turned([
    [0.001, 0],
    [0.03, 0.02],
    [0.045, 0.06],
    [0.12, 0.11],
    [0.17, 0.12],
    [0.17, 0.2],
    [0.15, 0.225],
  ]);
  ring(y, high, r + 0.15 * k);
}

/** People in a row round a drum, sunk into it to the shoulders: `r` is where its skin is. */
export function relief(g: GeoBuilder, r: number, y: number, high: number, many: number, c: Rgb): void {
  const poses = ['up', 'down', 'fist', 'point'] as const;
  for (let i = 0; i < many; i++) {
    const a = ((i + 0.5) / many) * Math.PI * 2;
    const luck = hash2(i, many, 11);
    const at: P3 = [Math.cos(a) * r, y, Math.sin(a) * r];
    figure(g, at[0], at[1], at[2], high * (0.8 + 0.12 * luck), a + (luck - 0.5) * 1.2, c, {
      arm: poses[Math.floor(luck * 97) % 4]!,
      robe: i % 5 === 3,
      shield: i % 3 === 0,
    });
  }
}
