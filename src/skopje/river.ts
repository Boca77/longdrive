/** What stands and lies in the Vardar between its bridges: willows in boxes, old posts, and banks of pebbles. */
import { hash2 } from '../core/math';
import { frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { type Lie, TILE } from './lie';
import type { Yard } from './raise';
import type { Tile } from './tile';

const BARK = rgb(0x5d4a38);
const LEAF = rgb(0x7f9a4a);
const BOX = rgb(0x6d5a45);
const POST = rgb(0x4a3d33);
const PEBBLE = rgb(0xa79e8c);

/** Before the museum: three of them, each in its own box in the middle of the water. */
const WILLOWS = [
  [122, 99],
  [136, 105],
  [150, 111],
] as const;
/** What is left of an older bridge, a little below the one of stone. */
const POSTS = { x: 31, z: 24, angle: 0.8 } as const;
/** Where the river is shallow: x, z, how long, how wide, and which way. */
const BARS = [
  [30, 62, 13, 3.4, 0.85],
  [-42, -8, 15, 3, 0.86],
  [8, 14, 8, 2.2, 0.8],
  [214, 137, 16, 3.2, 0.38],
  [430, 236, 20, 3.6, 0.08],
  [-196, -205, 17, 3.4, 1.12],
  [548, 214, 14, 2.8, 0],
] as const;

export function fillRiver(lie: Lie, tile: Tile, y: Yard): void {
  if (!lie.quay) return;
  const mine = (x: number, z: number): boolean =>
    x >= tile.x0 && x < tile.x0 + TILE && z >= tile.z0 && z < tile.z0 + TILE;
  const g = y.solid;
  for (const [x, z] of WILLOWS) if (mine(x, z)) willow(y, x, lie.level(x, z), z);
  if (mine(POSTS.x, POSTS.z)) {
    const water = lie.level(POSTS.x, POSTS.z);
    const [c, s] = [Math.cos(POSTS.angle), Math.sin(POSTS.angle)];
    for (let i = 0; i < 26; i++) {
      const luck = (k: number): number => hash2(i, k, 61);
      const [u, v] = [(i % 9) * 1.15 + luck(1) * 0.5 - 4.6, Math.floor(i / 9) * 2.1 + luck(2) * 0.6 - 2];
      const [px, pz] = [POSTS.x + u * c - v * s, POSTS.z + u * s + v * c];
      const r = 0.13 + luck(3) * 0.07;
      g.cylinder(
        px,
        water - 1.6,
        pz,
        r,
        water + 0.3 + luck(4) * 1.1,
        r * 0.85,
        7,
        shade(POST, 0.8 + luck(5) * 0.5),
      );
    }
  }
  BARS.forEach(([x, z, long, wide, angle], k) => {
    if (mine(x, z)) bar(g, x, lie.level(x, z), z, long, wide, angle, k);
  });
}

function willow(y: Yard, x: number, water: number, z: number): void {
  const g = y.solid;
  g.at = frame(x, water, z, 0.4);
  g.box(-1.5, -2, -1.5, 1.5, 0.75, 1.5, BOX, { base: shade(BOX, 0.6), top: rgb(0x6b5a3c) });
  for (const s of [-1.5, 1.5]) {
    g.box(-1.6, 0.6, s - 0.1, 1.6, 0.85, s + 0.1, shade(BOX, 1.2), { bottom: true });
    g.box(s - 0.1, 0.6, -1.6, s + 0.1, 0.85, 1.6, shade(BOX, 1.2), { bottom: true });
  }
  g.cylinder(0, 0.7, 0, 0.24, 4, 0.15, 7, BARK, { cap: false });
  const luck = (i: number, k: number): number => hash2(i + Math.round(x), k, 62);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.beam([0, 3.4, 0], [Math.cos(a) * 1.5, 5, Math.sin(a) * 1.5], 0.07, BARK);
  }
  // Branches that hang down to the water all round, in three rings.
  for (const [n, r, top, down] of [
    [9, 0.7, 5.9, 3.1],
    [14, 1.6, 5.3, 1.9],
    [20, 2.4, 4.3, 0.9],
  ] as const)
    for (let i = 0; i < n; i++) {
      const a = ((i + luck(i, 1) * 0.7) / n) * Math.PI * 2;
      const [u, v] = [Math.cos(a) * r, Math.sin(a) * r];
      const foot = down + luck(i, 2) * 0.9;
      const c: Rgb = shade(LEAF, 0.74 + luck(i, 3 + n) * 0.5);
      g.cylinder(u * 1.12, foot, v * 1.12, 0.1, top - 0.5, 0.44, 6, shade(c, 0.8), { cap: false, top: c });
      g.cylinder(u, top - 0.5, v, 0.46, top + 0.25, 0.12, 6, c, { top: shade(c, 1.15) });
    }
  g.reset();
  y.block(x, z, 1.6, 1.6, 0.4, water - 2, water + 0.9, false);
}

/** A low hump of stones the river has left there, with some grass along the middle. */
function bar(
  g: GeoBuilder,
  x: number,
  water: number,
  z: number,
  long: number,
  wide: number,
  angle: number,
  seed: number,
): void {
  g.at = frame(x, water, z, angle);
  const n = 18;
  const rim = (k: number, r: number): P3 => {
    const a = ((k % n) / n) * Math.PI * 2;
    const wob = 0.82 + hash2(k % n, seed, 63) * 0.36;
    return [Math.cos(a) * long * 0.5 * r * wob, (1 - r) * 0.42 - 0.12, -Math.sin(a) * wide * r * wob];
  };
  const rings = [1.1, 0.7, 0.35];
  for (let j = 0; j < rings.length - 1; j++)
    for (let k = 0; k < n; k++) {
      const c = shade(PEBBLE, (j ? 0.95 : 0.7) + hash2(k + j * 20, seed, 64) * 0.24);
      g.quad(rim(k, rings[j]!), rim(k + 1, rings[j]!), rim(k + 1, rings[j + 1]!), rim(k, rings[j + 1]!), c);
    }
  for (let k = 0; k < n; k++)
    g.tri(rim(k, rings[2]!), rim(k + 1, rings[2]!), [0, 0.2, 0], shade(LEAF, 0.8 + hash2(k, seed, 65) * 0.2));
  for (let k = 0; k < 14; k++) {
    const [a, r] = [hash2(k, seed, 66) * 6.28, 0.35 + hash2(k, seed, 67) * 0.7];
    const size = 0.12 + hash2(k, seed, 68) * 0.3;
    const [u, v] = [Math.cos(a) * long * 0.5 * r, Math.sin(a) * wide * r];
    g.cylinder(
      u,
      -0.3,
      v,
      size,
      0.1 + size * 0.5,
      size * 0.55,
      6,
      shade(PEBBLE, 0.7 + hash2(k, seed, 69) * 0.5),
    );
  }
  g.reset();
}
