/** The suburbs: houses with their porches and garages, and the gardens round them. */
import { type Group } from 'three';
import { hash2, lerp, Rng } from '../../core/math';
import type { Yard } from '../../world/city';
import { CURB } from '../../world/district';
import { cityHeight } from '../../world/nature';
import type { Building } from '../../world/town';
import type { Settled } from '../../world/world';
import { bar, cross3, ellipsoid, moulding, roundBox, sheet, type Spot, sub3, unit3 } from '../curves';
import { bake, type Baked } from '../bake';
import { ChunkedBuilder, frame, type GeoBuilder, type P3, type Part, type Rgb, rgb, shade } from '../geo';
import { DetailGroup } from '../lod';
import { BLOOMS, DOORS, EAVE, FRAME, GLASS, GLASS_LIT, IRON, LEAF, STONE } from '../town/palette';
import { walls } from '../town/shell';
import { clump } from './crowns';

const FLOOR = 3.05;
const DRIVE = rgb(0xc9b7a6);
const PATH = rgb(0xe0cba9);
const DECK = rgb(0xf0e2c8);
const WATER = rgb(0x4fb4bb);
const WATER_LIGHT = rgb(0x8fd6d2);
const CHIMNEY = rgb(0xb9715a);

/** Builds the homes in some squares of the map, or in all of them. */
export function laySuburbs(world: Settled, part?: Part): Baked[] {
  const mine = part && { ...part, size: 64 };
  const shell = new ChunkedBuilder(64, mine);
  const plain = new ChunkedBuilder(32, mine);
  const fine = new ChunkedBuilder(32, mine);
  for (const b of world.scatter.homes.houses) {
    if (shell.keeps(b.x, b.z)) house(b, shell.for(b.x, b.z), plain.for(b.x, b.z), fine.for(b.x, b.z));
  }
  for (const y of world.scatter.homes.yards) if (shell.keeps(y.x, y.z)) yard(y, shell.for(y.x, y.z));
  return [
    bake([
      { chunks: shell, range: 'full', casts: true, cell: 0.9 },
      { chunks: plain, range: 'beyond', casts: false, cell: 0.7 },
    ]),
    bake([{ chunks: fine, range: 'near', casts: false }]),
  ];
}

export class Suburbs {
  private readonly detail = new DetailGroup(90, 260, 420);
  readonly group: Group = this.detail.group;

  add(layers: readonly Baked[]): void {
    for (const l of layers) this.detail.add(l);
  }

  setDistances(detail: number, reach: number, simple: number, shadows: number): void {
    this.detail.set(detail, reach, simple, shadows);
  }

  update(x: number, z: number): void {
    this.detail.update(x, z);
  }
}

function house(b: Building, shell: GeoBuilder, plain: GeoBuilder, fine: GeoBuilder): void {
  const rng = new Rng(b.seed);
  const base = frame(b.x, b.base, b.z, b.angle);
  shell.at = plain.at = fine.at = base;
  const w = b.width / 2;
  const d = b.depth / 2;
  const h = b.height;
  const wall = rgb(b.wall);
  const tint = rgb(b.roofTint);
  const trim = rng.chance(0.7) ? FRAME : shade(wall, 1.12);
  const garage = b.width < 5;
  const hip = b.roof === 'hip' && !garage;
  // Only a roof that goes all the way round sits well on rounded walls.
  const r = hip ? rng.pick([0.7, 1.1, 1.6]) : 0;
  walls({ shell, plain, fine }, b, [r, r, r, r], wall, !garage);
  if (hip) hipped(shell, w, d, h, r, tint);
  else gabled(shell, w, d, h, tint, wall, trim);
  if (!garage) {
    const cx = w * 0.45;
    const top = h + d * 0.62 + 0.85;
    roundBox(shell, cx - 0.42, h - 0.3, -d * 0.35 - 0.36, cx + 0.42, top, -d * 0.35 + 0.36, 0.08, CHIMNEY);
    roundBox(
      shell,
      cx - 0.54,
      top - 0.08,
      -d * 0.35 - 0.48,
      cx + 0.54,
      top + 0.12,
      -d * 0.35 + 0.48,
      0.09,
      STONE,
    );
    for (const k of [-0.2, 0.2]) {
      shell.cylinder(cx + k, top + 0.1, -d * 0.35, 0.13, top + 0.5, 0.1, 7, shade(CHIMNEY, 0.85));
    }
  }

  const side = (angle: number, off: number): void => {
    const x = b.x - Math.sin(angle + b.angle) * off;
    const z = b.z + Math.cos(angle + b.angle) * off;
    plain.at = fine.at = frame(x, b.base, z, b.angle + angle);
  };
  if (garage) {
    side(0, d);
    // An up-and-over door in panels.
    plain.box(-1.55, 0, 0, 1.55, 2.35, 0.06, FRAME);
    roundBox(fine, -1.7, -0.2, -0.1, 1.7, 2.5, 0.1, 0.06, trim, 1, 'front');
    for (let i = 0; i < 5; i++) {
      const c = shade(FRAME, i % 2 ? 0.93 : 0.97);
      roundBox(fine, -1.5, 0.05 + i * 0.46, 0, 1.5, 0.5 + i * 0.46, 0.17, 0.05, c, 1, 'front');
    }
    return;
  }
  const shutter = rgb(b.shutter);
  const arched = rng.chance(0.45);
  const front = Math.max(2, Math.round((b.width - 1) / 3));
  const facade = (length: number, bays: number, door: boolean, chance: number, skip = -1): void => {
    const pitch = length / bays;
    for (let f = 0; f < b.floors; f++) {
      for (let i = 0; i < bays; i++) {
        const x = -length / 2 + (i + 0.5) * pitch;
        if (f === 0 && ((door && Math.abs(x) < 1.4) || i === skip)) continue;
        if (!rng.chance(chance)) continue;
        // A big pane for the living room, smaller ones elsewhere.
        const big = f === 0 && rng.chance(0.4);
        const y = f * FLOOR + (big ? 0.75 : 1.05);
        const look = { trim, shutter, arch: arched ? (big ? 0.35 : 0.8) : 0, lit: rng.chance(0.45) };
        pane(plain, fine, x, y, big ? 1.15 : 0.62, big ? 1.65 : 1.3, look);
        if (f > 0 && rng.chance(0.45)) box(fine, x, y - 0.12, big ? 1.1 : 0.62, rng);
      }
    }
  };
  side(0, d);
  // Many have a rounded bay for the living room.
  const pitch = (b.width - 2 * r) / front;
  const chosen = rng.chance(0.55) ? (rng.chance(0.5) ? 0 : front - 1) : -1;
  const bx = -b.width / 2 + r + (chosen + 0.5) * pitch;
  const bay = chosen >= 0 && Math.abs(bx) > 2.9 ? chosen : -1;
  facade(b.width - 2 * r, front, true, 1, bay);
  if (bay >= 0) {
    shell.at = plain.at;
    bow(shell, fine, bx, Math.min(1.45, pitch * 0.46), wall, trim, tint, rng);
  }
  // The front door under a porch.
  const paint = rng.pick(DOORS);
  plain.box(-0.52, 0, 0, 0.52, 2.2, 0.05, paint);
  casing(fine, 0, 0.04, 0.52, 2.26, 0.6, 0.15, trim);
  fan(fine, 0, 0.04, 0.52, 2.26, 0.6, 0.05, paint, paint);
  fine.glow = 0.6;
  fan(fine, 0, 1.35, 0.34, 0.78, 0.8, 0.075, GLASS, GLASS_LIT);
  fine.glow = 0;
  fine.box(0.36, 1.02, 0.05, 0.42, 1.14, 0.12, STONE);
  shell.at = plain.at;
  roundBox(shell, -1.5, -0.6, -0.2, 1.5, 0.12, 1.75, 0.1, STONE);
  roundBox(shell, -1.1, -0.6, 1.5, 1.1, -0.03, 2.15, 0.09, shade(STONE, 0.95));
  porch(shell, tint, trim);
  for (const x of [-1.35, 1.35]) {
    shell.cylinder(x, 0.1, 1.55, 0.13, 2.6, 0.1, 10, trim, { cap: false });
    roundBox(shell, x - 0.18, 0.05, 1.37, x + 0.18, 0.32, 1.73, 0.05, trim);
    roundBox(shell, x - 0.18, 2.42, 1.37, x + 0.18, 2.62, 1.73, 0.05, trim);
    if (rng.chance(0.6)) pot(fine, x * 0.82, 0.12, 1.15, rng);
  }
  fine.glow = 1;
  ellipsoid(fine, [0, 2.42, 0.85], [0.15, 0.17, 0.15], rgb(0xfff0cf), 8, 5);
  fine.glow = 0;
  if (rng.chance(0.5)) climber(shell, w, h, rng);
  shell.at = base;
  side(Math.PI, d);
  facade(b.width - 2 * r, front, false, 0.9);
  for (const s of [-1, 1]) {
    side((s * Math.PI) / 2, w);
    facade(b.depth - 2 * r, 2, false, 0.55);
    if (rng.chance(0.22)) {
      shell.at = plain.at;
      climber(shell, d, h, rng);
      shell.at = base;
    }
  }
}

interface Look {
  trim: Rgb;
  shutter: Rgb;
  /** How far the head of the window is arched, as a share of a half circle. */
  arch: number;
  lit: boolean;
}

/** Outline of an opening `2w` wide and `h` high over its middle, from the foot up, over and down. */
function opening(x: number, y: number, w: number, h: number, arch: number): Spot[] {
  const rise = w * arch * 0.6;
  const out: Spot[] = [{ p: [x - w, y, 0], n: [-1, 0, 0] }];
  const n = arch > 0 ? 8 : 1;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI * (1 - i / n);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    out.push({
      p: [x + c * w, y + h - rise + s * rise, 0],
      n: arch > 0 ? unit3([c * Math.max(rise, 0.1), s * w, 0]) : [c, 1, 0],
    });
  }
  out.push({ p: [x + w, y, 0], n: [1, 0, 0] });
  return out;
}

/** Fills an opening. */
function fan(
  g: GeoBuilder,
  x: number,
  y: number,
  w: number,
  h: number,
  arch: number,
  z: number,
  low: Rgb,
  high: Rgb,
): void {
  const path = opening(x, y, w, h, arch);
  for (let i = 1; i < path.length - 2; i++) {
    const [a, b] = [path[i]!.p, path[i + 1]!.p];
    g.quad([a[0], y, z], [b[0], y, z], [b[0], b[1], z], [a[0], a[1], z], low, high);
  }
}

/** The frame round an opening, standing `out` from the wall. */
function casing(
  g: GeoBuilder,
  x: number,
  y: number,
  w: number,
  h: number,
  arch: number,
  out: number,
  c: Rgb,
): void {
  const path = opening(x, y, w, h, arch);
  // Across the frame: inner edge, rounded face, outer edge.
  const section = [
    [0, 0.02],
    [0, out * 0.8],
    [0.03, out],
    [0.09, out],
    [0.13, out * 0.75],
    [0.13, 0],
  ] as const;
  const put = (s: Spot, k: number): P3 => {
    const [e, z] = section[k]!;
    return [s.p[0] + s.n[0] * e, s.p[1] + s.n[1] * e, z];
  };
  for (let i = 0; i < path.length - 1; i++) {
    for (let k = 0; k < section.length - 1; k++) {
      const [a, b] = [path[i]!, path[i + 1]!];
      g.quad(put(a, k + 1), put(a, k), put(b, k), put(b, k + 1), c);
    }
  }
}

function pane(
  plain: GeoBuilder,
  fine: GeoBuilder,
  x: number,
  y: number,
  w: number,
  h: number,
  { trim, shutter, arch, lit }: Look,
): void {
  // From afar: the pane on a pale ground, with one bar down the middle.
  const flat = (a: number, b: number, c: number, d: number, z: number, low: Rgb, high = low): void =>
    plain.quad([a, c, z], [b, c, z], [b, d, z], [a, d, z], low, high);
  flat(x - w - 0.11, x + w + 0.11, y - 0.09, y + h + 0.11, 0.02, trim);
  flat(x - 0.03, x + 0.03, y, y + h, 0.045, trim);
  plain.glow = fine.glow = lit ? 0.75 : 0;
  fan(plain, x, y, w, h, 0, 0.03, GLASS, GLASS_LIT);
  fan(fine, x, y, w, h, arch, 0.03, GLASS, GLASS_LIT);
  plain.glow = fine.glow = 0;
  casing(fine, x, y, w, h, arch, 0.12, trim);
  roundBox(fine, x - w - 0.2, y - 0.12, -0.1, x + w + 0.2, y + 0.01, 0.24, 0.05, STONE);
  // A glint across the glass, and curtains drawn to the sides.
  for (const s of [-1, 1]) {
    const a = x + s * w;
    const c = x + s * w * 0.66;
    const e = x + s * w * 0.8;
    const top = y + h * 0.93 - (arch ? w * 0.34 : 0);
    const cloth = shade(FRAME, 0.86);
    const [l, r] = s < 0 ? [a, c] : [c, a];
    const [ll, rr] = s < 0 ? [a, e] : [e, a];
    fine.quad([ll, y, 0.036], [rr, y, 0.036], [r, top, 0.036], [l, top, 0.036], shade(cloth, 0.8), cloth);
  }
  for (const k of w > 1 ? [-0.34, 0.34] : [0]) {
    fine.box(x + k * w - 0.025, y, 0, x + k * w + 0.025, y + h - 0.03, 0.07, trim);
  }
  fine.box(x - w, y + h * 0.6, 0, x + w, y + h * 0.6 + 0.05, 0.07, trim);
  if (w > 1) return;
  const tall = h - (arch ? w * arch * 0.6 * 0.55 : 0);
  for (const s of [-1, 1]) {
    const a = x + s * (w + 0.4);
    plain.quad(
      [a - 0.24, y, 0.03],
      [a + 0.24, y, 0.03],
      [a + 0.24, y + tall, 0.03],
      [a - 0.24, y + tall, 0.03],
      shutter,
    );
    // Cut to follow the arch when folded back.
    const [hi, lo] = arch ? [y + tall, y + tall - 0.2] : [y + h, y + h];
    const [tl, tr] = s < 0 ? [lo, hi] : [hi, lo];
    fine.quad([a - 0.25, y, 0.08], [a + 0.25, y, 0.08], [a + 0.25, tr, 0.08], [a - 0.25, tl, 0.08], shutter);
    fine.quad([a - 0.25, y, 0], [a - 0.25, y, 0.08], [a - 0.25, tl, 0.08], [a - 0.25, tl, 0], shutter);
    fine.quad([a + 0.25, y, 0.08], [a + 0.25, y, 0], [a + 0.25, tr, 0], [a + 0.25, tr, 0.08], shutter);
    fine.quad([a - 0.25, tl, 0.08], [a + 0.25, tr, 0.08], [a + 0.25, tr, 0], [a - 0.25, tl, 0], shutter);
    for (let i = 0; i < 6; i++) {
      const at = y + 0.1 + (i * (tall - 0.45)) / 6;
      fine.box(a - 0.19, at, 0.07, a + 0.19, at + 0.05, 0.11, shade(shutter, 1.15));
    }
  }
}

/** Flowers on a window sill. */
function box(g: GeoBuilder, x: number, y: number, w: number, rng: Rng): void {
  roundBox(g, x - w, y - 0.02, 0.1, x + w, y + 0.18, 0.36, 0.05, CHIMNEY);
  const bloom = rng.pick(BLOOMS);
  const n = Math.round(w * 6);
  for (let i = 0; i < n; i++) {
    const c = i % 3 === 1 ? shade(LEAF, rng.range(0.9, 1.15)) : bloom;
    const at = x - w + ((i + 0.5) / n) * 2 * w;
    clump(g, [at, y + 0.24 + rng.range(-0.05, 0.05), 0.25], rng.range(0.11, 0.16), c);
  }
}

function pot(g: GeoBuilder, x: number, y: number, z: number, rng: Rng): void {
  g.cylinder(x, y, z, 0.15, y + 0.34, 0.22, 9, CHIMNEY);
  const c = rng.chance(0.4) ? rng.pick(BLOOMS) : LEAF;
  clump(g, [x, y + 0.55, z], 0.28, c);
  if (rng.chance(0.4)) clump(g, [x, y + 0.92, z], 0.2, c);
}

/** Leaves and blossom that have grown up a wall beside a corner. */
function climber(g: GeoBuilder, w: number, h: number, rng: Rng): void {
  const s = rng.chance(0.5) ? 1 : -1;
  const x = s * (w - rng.range(0.9, 1.4));
  const bloom = rng.chance(0.65) ? rng.pick([BLOOMS[3]!, BLOOMS[1]!, rgb(0x9a78c8)]) : null;
  g.beam([x, -0.2, 0.08], [x - s * 0.2, h * 0.7, 0.08], 0.05, EAVE);
  const top = h * rng.range(0.75, 0.95);
  // Row upon row of tufts, close enough to run into one another.
  for (let y = 0.25; y < top; y += 0.36) {
    const t = y / top;
    const wide = 0.25 + 0.55 * Math.sin(t * 2.6) + (t > 0.7 ? 0.7 * (t - 0.7) * 3 : 0);
    const n = Math.max(2, Math.round((wide * 2) / 0.42));
    for (let k = 0; k <= n; k++) {
      const off = lerp(-wide, wide, k / n) + rng.range(-0.1, 0.1);
      const at: P3 = [x - s * 0.2 * t + off, y + rng.range(-0.12, 0.12), 0.05];
      const c = bloom && rng.chance(0.15 + 0.4 * t) ? bloom : shade(LEAF, rng.range(0.7, 1.12));
      ellipsoid(
        g,
        at,
        [rng.range(0.22, 0.32), rng.range(0.2, 0.28), 0.17],
        (p) => shade(c, 0.8 + 0.9 * (p[1] - at[1] + 0.05)),
        6,
        3,
      );
    }
  }
}

/** A round window bay with its own little roof. */
function bow(
  g: GeoBuilder,
  fine: GeoBuilder,
  x: number,
  w: number,
  wall: Rgb,
  trim: Rgb,
  tint: Rgb,
  rng: Rng,
): void {
  const n = 10;
  const deep = 0.95;
  const at = (k: number, y: number): Spot[] =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = Math.PI * (1 - i / n);
      const [c, s] = [Math.cos(a), Math.sin(a)];
      return { p: [x + c * w * k, y, s * deep * k], n: unit3([c * deep, 0, s * w]) };
    });
  const band = (y0: number, y1: number, k0: number, k1: number, c0: Rgb, c1: Rgb): void => {
    const [a, b] = [at(k0, y0), at(k1, y1)];
    for (let i = 0; i < n; i++) g.quad(a[i]!.p, a[i + 1]!.p, b[i + 1]!.p, b[i]!.p, c0, c1);
  };
  band(-1, 0.72, 1, 1, shade(STONE, 0.8), STONE);
  band(0.72, 0.95, 1, 1, wall, wall);
  g.glow = 0.5;
  band(0.95, 2.45, 0.95, 0.95, GLASS, GLASS_LIT);
  g.glow = 0;
  band(2.45, 2.75, 1, 1, wall, wall);
  const ledge = (y: number): void =>
    moulding(
      g,
      at(1, y),
      [
        [-0.08, -0.08],
        [0.06, -0.08],
        [0.1, 0],
        [0.06, 0.07],
        [-0.08, 0.07],
      ],
      trim,
    );
  ledge(0.95);
  ledge(2.45);
  for (let i = 0; i <= n; i += 2) {
    const s = at(0.98, 0)[i]!;
    g.beam([s.p[0], 0.95, s.p[2]], [s.p[0], 2.45, s.p[2]], 0.05, trim);
  }
  const roof = [
    [1.16, 2.72],
    [0.85, 3.02],
    [0.45, 3.28],
    [0.02, 3.4],
  ] as const;
  for (let i = 0; i < 3; i++) {
    band(roof[i]![1], roof[i + 1]![1], roof[i]![0], roof[i + 1]![0], shade(tint, 0.85), tint);
  }
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * ((i + 0.5) / 7);
    const c = rng.chance(0.4) ? rng.pick(BLOOMS) : shade(LEAF, rng.range(0.85, 1.15));
    clump(fine, [x + Math.cos(a) * (w + 0.35), 0.16, Math.sin(a) * (deep + 0.35)], rng.range(0.28, 0.44), c);
  }
}

/** A barrel roof over the front door. */
function porch(g: GeoBuilder, tint: Rgb, trim: Rgb): void {
  const n = 10;
  const at = (i: number, k: number, z: number): P3 => {
    const a = Math.PI * (1 - i / n);
    return [Math.cos(a) * 1.72 * k, 2.6 + Math.sin(a) * 0.85 * k, z];
  };
  for (let i = 0; i < n; i++) {
    const c = shade(tint, i % 2 ? 0.94 : 1.04);
    g.quad(at(i, 1, 1.98), at(i + 1, 1, 1.98), at(i + 1, 1, -0.1), at(i, 1, -0.1), c);
    g.quad(
      at(i + 1, 0.86, 1.98),
      at(i, 0.86, 1.98),
      at(i, 0.86, -0.1),
      at(i + 1, 0.86, -0.1),
      shade(trim, 0.7),
    );
    g.quad(at(i, 0.86, 1.99), at(i + 1, 0.86, 1.99), at(i + 1, 1, 1.99), at(i, 1, 1.99), trim);
  }
}

/** Height of a roof and distance in from the eaves: it flattens out towards them. */
const flare = (t: number): number => t - 0.2 * Math.sin(Math.PI * Math.min(1, t * 1.15)) * (1 - t);
const COURSES = 6;

/** Tiled courses, every one lapping over the one below, between outlines that shrink towards the top. */
function courses(
  g: GeoBuilder,
  at: (t: number) => readonly (readonly [number, number])[],
  y: (t: number) => number,
  tint: Rgb,
): void {
  const thick = 0.17;
  for (let i = 0; i < COURSES; i++) {
    const [t0, t1] = [i / COURSES, (i + 1) / COURSES];
    const [a, b] = [at(t0), at(t1)];
    const low = i ? thick - 0.06 : 0;
    for (let k = 0; k < a.length - 1; k++) {
      const p = (s: readonly (readonly [number, number])[], j: number, h: number): P3 => [
        s[j]![0],
        h,
        s[j]![1],
      ];
      // No two tiles come out of the kiln alike.
      const c = shade(tint, 0.9 + 0.2 * hash2(k * 3 + Math.round(a[k]![0] * 7), i, 5));
      g.quad(
        p(a, k, y(t0) + thick),
        p(a, k + 1, y(t0) + thick),
        p(b, k + 1, y(t1) + thick - 0.04),
        p(b, k, y(t1) + thick - 0.04),
        shade(c, 0.84),
        c,
      );
      g.quad(
        p(a, k, y(t0) + low),
        p(a, k + 1, y(t0) + low),
        p(a, k + 1, y(t0) + thick),
        p(a, k, y(t0) + thick),
        shade(c, 0.72),
      );
    }
  }
}

function hipped(g: GeoBuilder, w: number, d: number, h: number, r: number, tint: Rgb): void {
  const o = 0.6;
  const rise = d * 0.72;
  const ridge = Math.max(0.3, w - d * 0.85);
  const y = (t: number): number => h - 0.2 + (rise + 0.2) * flare(t);
  // Rounded corners, and extra points along the sides for the tiles.
  const ring: [number, number][] = [];
  const e = r + o;
  const corners = [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ] as const;
  corners.forEach(([sx, sz], i) => {
    for (let k = 0; k <= 4; k++) {
      const a = Math.PI - (i + k / 4) * (Math.PI / 2);
      ring.push([sx * (w + o - e) + Math.cos(a) * e, sz * (d + o - e) + Math.sin(a) * e]);
    }
    const last = ring[ring.length - 1]!;
    const next = corners[(i + 1) % 4]!;
    const a = Math.PI - (i + 1) * (Math.PI / 2);
    const to = [next[0] * (w + o - e) + Math.cos(a) * e, next[1] * (d + o - e) + Math.sin(a) * e] as const;
    const n = Math.round(Math.hypot(to[0] - last[0], to[1] - last[1]) / 1.7);
    for (let k = 1; k < n; k++) ring.push([lerp(last[0], to[0], k / n), lerp(last[1], to[1], k / n)]);
  });
  ring.push(ring[0]!);
  const at = (t: number): [number, number][] =>
    ring.map(([x, z]) => {
      const cx = Math.max(-ridge, Math.min(ridge, x * (ridge / (w + o - e * 0.4))));
      return [lerp(x, cx, t), z * (1 - t)];
    });
  courses(g, at, y, tint);
  bar3(g, [-ridge - 0.12, y(1) + 0.16, 0], [ridge + 0.12, y(1) + 0.16, 0], shade(tint, 1.08));
  // Soffit.
  for (let i = 1; i < ring.length - 2; i++) {
    const [a, b, c] = [ring[0]!, ring[i]!, ring[i + 1]!];
    g.tri([a[0], y(0), a[1]], [c[0], y(0), c[1]], [b[0], y(0), b[1]], shade(FRAME, 0.62));
  }
}

function gabled(g: GeoBuilder, w: number, d: number, h: number, tint: Rgb, wall: Rgb, trim: Rgb): void {
  const o = 0.5;
  const rise = d * 0.68;
  const x = w + o;
  const z = d + o;
  const y = (t: number): number => h - 0.24 + (rise + 0.3) * flare(t);
  const n = Math.max(3, Math.round((x * 2) / 1.7));
  for (const s of [1, -1]) {
    const at = (t: number): [number, number][] =>
      Array.from({ length: n + 1 }, (_, i) => [s * lerp(-x, x, i / n), s * z * (1 - t)]);
    courses(g, at, y, tint);
    for (let i = 0; i < COURSES; i++) {
      const [t0, t1] = [i / COURSES, (i + 1) / COURSES];
      const [z0, z1] = [z * (1 - t0), z * (1 - t1)];
      // Under the overhang.
      for (const e of [1, -1]) {
        g.quad(
          [e * x, y(t0) - 0.02, s * z0],
          [e * w, y(t0) - 0.02, s * z0],
          [e * w, y(t1) - 0.02, s * z1],
          [e * x, y(t1) - 0.02, s * z1],
          shade(FRAME, 0.62),
        );
        g.quad(
          [e * w, y(t0) - 0.02, s * z0],
          [e * x, y(t0) - 0.02, s * z0],
          [e * x, y(t1) - 0.02, s * z1],
          [e * w, y(t1) - 0.02, s * z1],
          shade(FRAME, 0.62),
        );
      }
      // Gable wall, and the board along its edge.
      const q = (k: number): P3 => [s * k, 0, 0];
      const face = (k: number, f: number, up0: number, c: Rgb): void => {
        const a = f * s;
        g.quad(
          [q(k)[0], Math.max(h - 0.3, y(t0) - up0), a * z0],
          [q(k)[0], Math.max(h - 0.3, y(t1) - up0), a * z1],
          [q(k)[0], y(t1) + 0.16, a * z1],
          [q(k)[0], y(t0) + 0.16, a * z0],
          c,
        );
      };
      face(x, 1, 0.14, trim);
      if (z0 <= d + 0.3) {
        const c0 = Math.min(d, z0);
        g.quad(
          [s * w, h - 0.4, s * c0],
          [s * w, h - 0.4, s * z1],
          [s * w, y(t1) + 0.05, s * z1],
          [s * w, y(t0) + 0.05, s * c0],
          wall,
        );
        g.quad(
          [s * w, h - 0.4, -s * z1],
          [s * w, h - 0.4, -s * c0],
          [s * w, y(t0) + 0.05, -s * c0],
          [s * w, y(t1) + 0.05, -s * z1],
          wall,
        );
      }
      g.quad(
        [s * x, y(t1) - 0.14, -s * z1],
        [s * x, y(t0) - 0.14, -s * z0],
        [s * x, y(t0) + 0.16, -s * z0],
        [s * x, y(t1) + 0.16, -s * z1],
        trim,
      );
    }
  }
  bar3(g, [-x - 0.06, y(1) + 0.16, 0], [x + 0.06, y(1) + 0.16, 0], shade(tint, 1.08));
  g.quad([-x, y(0), -z], [x, y(0), -z], [x, y(0), z], [-x, y(0), z], shade(FRAME, 0.62));
}

/** The round tiles along a ridge. */
const bar3 = (g: GeoBuilder, a: P3, b: P3, c: Rgb): void => bar(g, [a, b], 0.17, c, 7);

function yard(y: Yard, g: GeoBuilder): void {
  const cos = Math.cos(y.angle);
  const sin = Math.sin(y.angle);
  /** A point of the garden, lying on the ground. */
  const at = (x: number, z: number, up: number): P3 => {
    const wx = y.x + x * cos - z * sin;
    const wz = y.z + x * sin + z * cos;
    return [wx, cityHeight(wx, wz) + CURB + up, wz];
  };
  const flat = (hx: number, hz: number, up: number, c: Rgb, far = c): void => {
    const n = Math.max(1, Math.round(hz / 1.6));
    for (let i = 0; i < n; i++) {
      const a = -hz + (2 * hz * i) / n;
      const b = -hz + (2 * hz * (i + 1)) / n;
      g.quad(at(-hx, b, up), at(hx, b, up), at(hx, a, up), at(-hx, a, up), c, far);
    }
  };
  if (y.kind === 'drive') return flat(y.hx, y.hz, 0.03, shade(DRIVE, 0.92 + (y.seed % 10) / 60));
  if (y.kind === 'path') return flat(y.hx, y.hz, 0.035, PATH);
  if (y.kind === 'pool') {
    flat(y.hx + 0.9, y.hz + 0.9, 0.03, DECK);
    g.at = frame(y.x, y.y, y.z, y.angle);
    for (const s of [-1, 1]) {
      g.box(-y.hx - 0.25, -0.2, s * y.hz - 0.14, y.hx + 0.25, 0.17, s * y.hz + 0.14, FRAME);
      g.box(s * y.hx - 0.14, -0.2, -y.hz, s * y.hx + 0.14, 0.17, y.hz, FRAME);
      g.beam([y.hx - 0.5, 0.1, s * 0.25], [y.hx - 0.5, 0.75, s * 0.25], 0.025, IRON);
    }
    g.glow = 0.12;
    g.quad(
      [-y.hx, 0.1, y.hz],
      [y.hx, 0.1, y.hz],
      [y.hx, 0.1, -y.hz],
      [-y.hx, 0.1, -y.hz],
      WATER,
      WATER_LIGHT,
    );
    g.glow = 0;
    return;
  }
  // A clipped hedge, never quite as even as its owner would like.
  const along = y.hx > y.hz;
  const long = along ? y.hx : y.hz;
  const thin = along ? y.hz : y.hx;
  const tall = 1 + ((y.seed >> 4) % 16) / 100;
  const leaf = shade(LEAF, 0.86 + ((y.seed >> 9) % 20) / 80);
  const n = Math.max(2, Math.round((long * 2) / 1.3));
  const m = 7;
  const spot = (row: number, k: number): { p: P3; up: number } => {
    // The first and last rows close the ends.
    const i = Math.max(0, Math.min(n, row - 1));
    const shut = row === 0 || row === n + 2 ? 0 : 1;
    const e = (i / n) * 2 - 1;
    // Rounded at its ends as well.
    const end = Math.sqrt(Math.max(0, 1 - Math.max(0, (Math.abs(e) * long - long + 0.45) / 0.45) ** 2));
    const a = Math.PI * (1.12 - (k / m) * 1.24);
    const lump = 0.9 + 0.28 * hash2(i * 5 + (y.seed % 91), k, 3);
    const q = (v: number): number => Math.sign(v) * Math.abs(v) ** 0.6;
    const side = shut * q(Math.cos(a)) * (thin + 0.1) * lump * (0.35 + 0.65 * end);
    const over = Math.max(-0.3, q(Math.sin(a)) * tall * (0.9 + 0.1 * lump) * (0.6 + 0.4 * end));
    const up = shut ? over : Math.min(over, 0.35);
    return { p: along ? at(e * long, side, up) : at(-side, e * long, up), up };
  };
  const tone = (up: number): Rgb => shade(leaf, 0.7 + 0.5 * Math.max(0, up / tall) ** 1.5);
  sheet(
    g,
    n + 3,
    m + 1,
    (i, k) => {
      const [a, b] = [spot(Math.max(1, i - 1), k).p, spot(Math.min(n + 1, i + 1), k).p];
      const [c, e] = [spot(i, Math.max(0, k - 1)).p, spot(i, Math.min(m, k + 1)).p];
      if (i === 0 || i === n + 2) {
        const o = i ? 1 : -1;
        const tip = at(along ? o : 0, along ? 0 : o, 0);
        const mid = at(0, 0, 0);
        return { p: spot(i, k).p, n: unit3([tip[0] - mid[0], 0, tip[2] - mid[2]]) };
      }
      return {
        p: spot(i, k).p,
        n: unit3(cross3(sub3(e, c), sub3(b, a))),
      };
    },
    (p) => tone(p[1] - cityHeight(p[0], p[2]) - CURB),
  );
}
