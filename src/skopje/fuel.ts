/** Petrol stations: a roof in the colours of its owner, pumps on their islands, flags, and a tall sign by the street. */
import { frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import type { Lie } from './lie';
import type { Yard } from './raise';
import { long, signOn, write } from './signs';
import type { Tile } from './tile';

/** The rim of the roof, the stripe along it, the letters, and the head of the tall sign with what is on that. */
interface Livery {
  rim: Rgb;
  stripe: Rgb;
  ink: Rgb;
  head: Rgb;
  mark: Rgb;
  flags: readonly Rgb[];
}
const livery = (
  rim: number,
  stripe: number,
  ink: number,
  head: number,
  mark: number,
  ...flags: number[]
) => ({
  ...{ rim: rgb(rim), stripe: rgb(stripe), ink: rgb(ink), head: rgb(head), mark: rgb(mark) },
  flags: flags.map(rgb),
});
const LIVERIES: readonly (readonly [RegExp, Livery])[] = [
  [/МАКПЕТРОЛ|MAKPETROL/, livery(0xd9dcdc, 0xf2cf24, 0x23262c, 0xf2cf24, 0x23262c, 0xf2cf24)],
  [/ОКТА|OKTA/, livery(0xc8202f, 0xf6f4ee, 0xf6f4ee, 0xc8202f, 0xf6f4ee, 0xc8202f, 0xf0eee8)],
  [/ЛУК|LUK/, livery(0xf0eeea, 0xd3202c, 0xd3202c, 0xf0eeea, 0xd3202c, 0x6d3f8e, 0x8cc0d6, 0xd3202c)],
  [/ГУЛФ|GULF/, livery(0x232a5c, 0xe8752a, 0xf6f4ee, 0x232a5c, 0xe8752a, 0x232a5c, 0xe8752a)],
  [/ШЕЛ|SHELL/, livery(0xf4c81f, 0xd2291f, 0xd2291f, 0xf4c81f, 0xd2291f, 0xf4c81f, 0xd2291f)],
  [/ДЕТОИЛ|DETOIL/, livery(0xcf2a25, 0xf2c81e, 0xf6f4ee, 0xcf2a25, 0xf2c81e, 0xcf2a25)],
];
const OTHER = livery(0xeceae4, 0x2b6ca3, 0x2b6ca3, 0x2b6ca3, 0xf6f4ee, 0x2b6ca3, 0xeceae4);

const PALE = rgb(0xe8e8e4);
const STEEL = rgb(0xb4b9bb);
const DARK = rgb(0x2a2d31);
const LAMP = rgb(0xfffbe8);
/** How high the roof over the pumps is, and how thick. */
const [CLEAR, DEEP] = [4.75, 0.95];

export const liveryOf = (brand: string): Livery => LIVERIES.find(([n]) => n.test(brand))?.[1] ?? OTHER;

export function putPumps(lie: Lie, tile: Tile, y: Yard): void {
  const g = y.solid;
  for (const p of tile.pumps) {
    const { rim, stripe, ink, flags } = liveryOf(p.brand);
    const { long: l, wide: w } = p;
    const [cos, sin] = [Math.cos(p.angle), Math.sin(p.angle)];
    const spot = (u: number, v: number): [number, number] => [
      p.x + u * cos - v * sin,
      p.z + u * sin + v * cos,
    ];
    const ground = (u: number, v: number): number => lie.height(...spot(u, v)) + 0.04;
    const corners = [ground(-l, -w), ground(l, -w), ground(l, w), ground(-l, w)];
    const base = Math.max(...corners);
    const roof = base + CLEAR;
    g.at = frame(p.x, 0, p.z, p.angle);
    g.box(-l, roof, -w, l, roof + DEEP, w, rim, { bottom: true, top: rgb(0xc9cbc8), base: shade(rim, 0.95) });
    // The underside, white, with lamps in rows.
    g.quad(
      [-l + 0.1, roof - 0.01, -w + 0.1],
      [l - 0.1, roof - 0.01, -w + 0.1],
      [l - 0.1, roof - 0.01, w - 0.1],
      [-l + 0.1, roof - 0.01, w - 0.1],
      PALE,
    );
    for (let u = -l + 2; u < l - 1; u += 3.4)
      for (const v of w > 4 ? [-w * 0.5, w * 0.5] : [0])
        g.quad(
          [u - 0.35, roof - 0.03, v - 0.35],
          [u + 0.35, roof - 0.03, v - 0.35],
          [u + 0.35, roof - 0.03, v + 0.35],
          [u - 0.35, roof - 0.03, v + 0.35],
          LAMP,
        );
    for (const [lo, hi] of [
      [0.08, 0.26],
      [DEEP - 0.1, DEEP],
    ] as const)
      g.box(-l - 0.05, roof + lo, -w - 0.05, l + 0.05, roof + hi, w + 0.05, stripe, { bottom: true });
    // Two rows of islands under a wide roof, else one.
    const rows = w > 6.5 ? [-w * 0.45, w * 0.45] : [0];
    const n = Math.max(1, Math.floor((l * 2 - 2) / 6.2));
    for (const v of rows)
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5) / n - 0.5) * (l * 2 - 2.4);
        const h = ground(u, v);
        g.at = frame(p.x, 0, p.z, p.angle);
        g.box(u - 2.1, h - 0.4, v - 0.55, u + 2.1, h + 0.16, v + 0.55, rgb(0xc9c5ba), { base: stripe });
        g.box(u - 0.24, h, v - 0.24, u + 0.24, roof, v + 0.24, STEEL);
        for (const s of [-1.25, 1.25]) dispenser(g, u + s, h + 0.16, v, rim, stripe);
        const [x, z] = spot(u, v);
        y.block(x, z, 2.1, 0.55, p.angle, h - 1, h + 1.9);
      }
    g.reset();
    const name = p.brand || 'БЕНЗИН';
    const most = Math.min(l * 1.2, 7);
    for (const s of [0, 1]) {
      const [x, z] = spot(0, s ? -w : w);
      const face = { x, y: roof + 0.2, z, angle: p.angle + s * Math.PI, out: 0.07 };
      signOn(g, face, name, most, 0.72, ink);
    }
    tall(lie, y, p);
    // Flags beside the way in.
    const { x, z, angle } = p.sign;
    if (Math.hypot(x - p.x, z - p.z) < 1) continue;
    for (let i = 0; i < 3; i++) {
      const d = 2.6 + i * 1.5;
      const back = Math.atan2(p.z - z, p.x - x);
      const [fx, fz] = [x + Math.cos(back) * d, z + Math.sin(back) * d];
      const h = lie.height(fx, fz);
      const c = flags[i % flags.length]!;
      g.cylinder(fx, h - 0.4, fz, 0.05, h + 6.6, 0.035, 6, PALE);
      g.at = frame(fx, h, fz, angle);
      const q = (u: number, v: number, o: number): P3 => [u, v, o];
      for (const o of [1, -1]) {
        const [a, b] = o > 0 ? [0.05, 0.85] : [0.85, 0.05];
        g.quad(
          q(a, 3.9, 0.01 * o),
          q(b, 3.9, 0.01 * o),
          q(b, 6.5, 0.01 * o),
          q(a, 6.5, 0.01 * o),
          shade(c, 0.9),
          c,
        );
      }
      g.reset();
      y.block(fx, fz, 0.07, 0.07, 0, h - 1, h + 6, false);
    }
  }
}

/** One pump: its screen, and a hose with its handle on either side. */
function dispenser(g: GeoBuilder, u: number, y: number, v: number, c: Rgb, more: Rgb): void {
  g.box(u - 0.45, y, v - 0.27, u + 0.45, y + 1.75, v + 0.27, PALE, { base: c, top: c });
  g.box(u - 0.47, y + 1.75, v - 0.29, u + 0.47, y + 2.02, v + 0.29, more);
  for (const s of [1, -1]) {
    const f = v + s * 0.275;
    const at = (a: number, h: number): P3 => [u + a * s, y + h, f];
    g.quad(at(-0.33, 1.15), at(0.33, 1.15), at(0.33, 1.6), at(-0.33, 1.6), DARK);
    g.quad(at(-0.25, 1.32), at(0.25, 1.32), at(0.25, 1.52), at(-0.25, 1.52), rgb(0x9fb8a4));
    for (const a of [-0.3, 0, 0.3]) {
      g.box(
        u + a - 0.05,
        y + 0.75,
        Math.min(f, f + s * 0.1),
        u + a + 0.05,
        y + 1.05,
        Math.max(f, f + s * 0.1),
        a ? DARK : rgb(0x2f7d4f),
      );
      g.beam([u + a, y + 0.8, f + s * 0.06], [u + a, y + 0.3, f + s * 0.16], 0.018, DARK);
      g.beam([u + a, y + 0.3, f + s * 0.16], [u + a * 0.8, y + 1.7, f + s * 0.02], 0.018, DARK);
    }
  }
}

/** The tall sign: whose it is at the top, and a row for each sort of fuel. */
function tall(lie: Lie, y: Yard, p: Tile['pumps'][number]): void {
  const { x, z, angle } = p.sign;
  if (Math.hypot(x - p.x, z - p.z) < 1) return;
  const g = y.solid;
  const { head, mark, rim, stripe } = liveryOf(p.brand);
  const h = lie.height(x, z);
  // It is read from both ways along the street.
  g.at = frame(x, h, z, angle + Math.PI / 2);
  const [w, top] = [0.85, 7.4];
  g.box(-w, -0.5, -0.2, w, top, 0.2, PALE, { base: shade(rim, 0.8) });
  g.box(-w - 0.03, top - 1.9, -0.23, w + 0.03, top + 0.05, 0.23, head, { bottom: true });
  const name = p.brand || 'БЕНЗИН';
  const kinds = ['95', '98', 'D', 'LPG'];
  for (const s of [0, 1]) {
    g.at = frame(x, h, z, angle + Math.PI / 2 + s * Math.PI);
    const q = (u: number, v: number, d = 0.215): P3 => [u, v, d];
    // A drop, as they all have in one way or another.
    const n = 12;
    const drop = (k: number): P3 => {
      const a = (k / n) * Math.PI * 2;
      return q(Math.sin(a) * 0.42, top - 0.95 - Math.cos(a) * 0.42, 0.24);
    };
    for (let k = 0; k < n; k++) g.tri(q(0, top - 0.95, 0.24), drop(k), drop(k + 1), mark);
    g.tri(q(-0.36, top - 0.75, 0.24), q(0.36, top - 0.75, 0.24), q(0, top - 0.12, 0.24), mark);
    kinds.forEach((_, i) => {
      const lo = top - 3.4 - i * 0.82;
      g.quad(q(-w + 0.1, lo), q(w - 0.1, lo), q(w - 0.1, lo + 0.62), q(-w + 0.1, lo + 0.62), DARK);
      g.quad(
        q(-w + 0.1, lo, 0.22),
        q(-0.12, lo, 0.22),
        q(-0.12, lo + 0.62, 0.22),
        q(-w + 0.1, lo + 0.62, 0.22),
        stripe,
      );
    });
    g.at = frame(x, h, z, angle + s * Math.PI);
    const dot = Math.min(0.05, (w * 2 - 0.2) / long(name, 1));
    write(g, name, -long(name, dot) / 2, top - 2.42, dot, -0.23, DARK);
    kinds.forEach((kind, i) => {
      const lo = top - 3.4 - i * 0.82;
      write(g, kind, -w + 0.16, lo + 0.16, 0.042, -0.23, DARK);
    });
  }
  g.reset();
  y.block(x, z, 0.25, 0.9, angle, h - 1, h + top, false);
}
