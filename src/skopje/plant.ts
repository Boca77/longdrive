/** What stands about in one square of the city: trees, lamps, parked cars, benches, fences. */
import { Color, Matrix4, Quaternion, Vector3 } from 'three';
import { hash2, noise2 } from '../core/math';
import { frame, type GeoBuilder, type P3, rgb, shade } from '../render/geo';
import { SPECIES } from '../render/foliage';
import type { TreeKind } from '../world/scatter';
import { Lay, LIFT, type Lie, TILE } from './lie';
import { CONCRETE, STEEL } from './look';
import { STONE, type Yard } from './raise';
import { fill, Land, LAID, LAND_ROW, ThingKind, type Tile } from './tile';

/** What there are models of. */
export const MODELS = ['lamp', 'mast', 'car', 'bench', 'stop', 'tap', 'bollard', 'bin', 'rose'] as const;
export type ModelKind = (typeof MODELS)[number] | TreeKind;

/** Copies of one model, sorted by the small squares of the map they stand in. */
export interface Batch {
  kind: ModelKind;
  /** Sixteen numbers for each. */
  matrices: Float32Array;
  colors: Float32Array | null;
  /** Six numbers for each small square: its middle, its reach, where it starts, and how many. */
  cells: Float32Array;
}

const CELL = 32;

/** Nothing grows on these, or next to them. */
export const TAKEN = 255;

/** What lies where, and where houses stand as well. */
export function crowded(tile: Tile, laid: Uint8Array): Uint8Array {
  const out = laid.slice();
  for (const h of tile.houses)
    fill(h.rings, tile.x0, tile.z0, 2, LAID, (from, to) => out.fill(TAKEN, from, to));
  return out;
}

interface Copy {
  matrix: Matrix4;
  color?: Color;
}

const UP = new Vector3(0, 1, 0);

/** Sorts of car by how often one sees their colour. */
const PAINTS = [
  0xe9e8e4, 0xe9e8e4, 0xb9bdc0, 0xa3a8ac, 0x3b3f45, 0x2c2e33, 0x7d1f1d, 0xb23a2c, 0x2f4d74, 0x55708c,
  0x8b8f86, 0xd9d2c2,
] as const;

export function plant(lie: Lie, tile: Tile, laid: Uint8Array): Batch[] {
  const { x0, z0 } = tile;
  const busy = crowded(tile, laid);
  const kinds = new Map<ModelKind, Copy[]>();
  const q = new Quaternion();
  const add = (kind: ModelKind, copy: Copy): void => {
    const list = kinds.get(kind);
    if (list) list.push(copy);
    else kinds.set(kind, [copy]);
  };
  const on = (x: number, z: number): number =>
    busy[
      Math.min(LAID - 1, Math.max(0, Math.floor((z - z0) * 2))) * LAID +
        Math.min(LAID - 1, Math.max(0, Math.floor((x - x0) * 2)))
    ]!;
  const other = new Color();
  const tree = (kind: TreeKind, x: number, z: number, scale: number, luck: number): void => {
    const [lo, hi] = SPECIES[kind].tints;
    q.setFromAxisAngle(UP, luck * 40);
    const tall = scale * (0.92 + ((luck * 7.3) % 1) * 0.2);
    const color = new Color(lo).lerp(other.setHex(hi), luck).multiplyScalar(0.9 + ((luck * 13.7) % 1) * 0.22);
    const y = lie.height(x, z) + (on(x, z) === Lay.Verge ? 0.15 : 0);
    add(kind, {
      matrix: new Matrix4().compose(new Vector3(x, y, z), q, new Vector3(scale, tall, scale)),
      color,
    });
  };
  for (const t of tile.trees) {
    if (t.kind === 2) {
      const [turn, y] = [
        hash2(Math.round(t.x * 4), Math.round(t.z * 4), 5) * 6.3,
        lie.height(t.x, t.z) + 0.15,
      ];
      q.setFromAxisAngle(UP, turn);
      const at = new Matrix4().compose(
        new Vector3(t.x, y, t.z),
        q,
        new Vector3(1, 1, 1).multiplyScalar(t.size),
      );
      add('rose', { matrix: at });
      continue;
    }
    const luck = hash2(Math.round(t.x * 4), Math.round(t.z * 4), 3);
    // Planes and limes line the streets, with poplars and firs here and there.
    const kind: TreeKind = t.kind
      ? luck < 0.62
        ? 'round'
        : luck < 0.9
          ? 'oak'
          : 'poplar'
      : luck < 0.5
        ? 'round'
        : luck < 0.72
          ? 'fir'
          : luck < 0.86
            ? 'poplar'
            : 'almond';
    tree(kind, t.x, t.z, t.size * (kind === 'oak' ? 0.8 : 1.05), (luck * 31) % 1);
  }
  grow(tile, on, tree);

  const place = (x: number, y: number, z: number, yaw: number, pitch = 0, k = 1): Matrix4 => {
    const turn = new Quaternion().setFromAxisAngle(UP, -yaw);
    if (pitch) turn.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), pitch));
    return new Matrix4().compose(new Vector3(x, y, z), turn, new Vector3(k, k, k));
  };
  const level = (x: number, z: number): number => {
    const v = on(x, z);
    return lie.height(x, z) + (v < LIFT.length ? LIFT[v]! : 0);
  };
  for (const l of tile.lamps)
    add(l.tall ? 'mast' : 'lamp', { matrix: place(l.x, level(l.x, l.z), l.z, l.angle) });
  for (const c of tile.cars) {
    const [cos, sin] = [Math.cos(c.yaw), Math.sin(c.yaw)];
    const [a, b] = [level(c.x + cos * 1.3, c.z + sin * 1.3), level(c.x - cos * 1.3, c.z - sin * 1.3)];
    const luck = hash2(Math.round(c.x * 8), Math.round(c.z * 8), 9);
    add('car', {
      matrix: place(c.x, (a + b) / 2, c.z, c.yaw, Math.atan2(a - b, 2.6)),
      color: new Color(PAINTS[Math.floor(luck * PAINTS.length)]!),
    });
  }
  const NAMES: Partial<Record<number, ModelKind>> = {
    [ThingKind.Bench]: 'bench',
    [ThingKind.BusStop]: 'stop',
    [ThingKind.Tap]: 'tap',
    [ThingKind.Bollard]: 'bollard',
    [ThingKind.Bin]: 'bin',
  };
  for (const t of tile.things) {
    const kind = NAMES[t.kind];
    if (kind) add(kind, { matrix: place(t.x, level(t.x, t.z), t.z, t.angle) });
  }
  return [...kinds].map(([kind, copies]) => batch(kind, copies));
}

function batch(kind: ModelKind, copies: Copy[]): Batch {
  const squares = new Map<number, Copy[]>();
  for (const c of copies) {
    const e = c.matrix.elements;
    const key = Math.floor(e[12] / CELL) * 4096 + Math.floor(e[14] / CELL);
    const list = squares.get(key);
    if (list) list.push(c);
    else squares.set(key, [c]);
  }
  const matrices = new Float32Array(copies.length * 16);
  const colors = copies[0]!.color ? new Float32Array(copies.length * 3) : null;
  const cells = new Float32Array(squares.size * 6);
  let [i, k] = [0, 0];
  for (const list of squares.values()) {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    const start = i;
    for (const { matrix, color } of list) {
      matrix.toArray(matrices, i * 16);
      color?.toArray(colors!, i * 3);
      for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a]!, matrix.elements[12 + a]!);
        hi[a] = Math.max(hi[a]!, matrix.elements[12 + a]!);
      }
      i++;
    }
    const mid = lo.map((v, a) => (v + hi[a]!) / 2);
    cells.set(
      [...mid, Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) / 2 + 7, start, list.length],
      k++ * 6,
    );
  }
  return { kind, matrices, colors, cells };
}

/** Whatever grows without anybody having written it down, by what the land is like. */
function grow(
  tile: Tile,
  on: (x: number, z: number) => number,
  tree: (kind: TreeKind, x: number, z: number, scale: number, luck: number) => void,
): void {
  const { x0, z0, land } = tile;
  const free = (x: number, z: number, r: number): boolean =>
    !on(x, z) && !on(x - r, z) && !on(x + r, z) && !on(x, z - r) && !on(x, z + r);
  const STEP = 8;
  for (let i = 0; i < TILE / STEP; i++) {
    for (let j = 0; j < TILE / STEP; j++) {
      const [gx, gz] = [x0 / STEP + i, z0 / STEP + j];
      const luck = (n: number): number => hash2(gx, gz, 100 + n);
      const x = (gx + 0.1 + 0.8 * luck(0)) * STEP;
      const z = (gz + 0.1 + 0.8 * luck(1)) * STEP;
      const kind = land[Math.floor((z - z0) / 4) * LAND_ROW + Math.floor((x - x0) / 4)]!;
      const l = luck(2);
      const size = 0.75 + 0.5 * luck(3);
      const tint = luck(4);
      const thick = 0.5 + 0.5 * noise2(x * 0.012, z * 0.012, 21);
      if (kind === Land.Wood) {
        // Pines planted on the slopes of Vodno, and oaks between them.
        if (l > 0.42 + 0.35 * thick || !free(x, z, 1.8)) continue;
        const pines = noise2(x * 0.004, z * 0.004, 8) > -0.15;
        tree(
          pines ? (luck(5) < 0.8 ? 'fir' : 'oak') : luck(5) < 0.6 ? 'oak' : 'round',
          x,
          z,
          size * 1.05,
          tint,
        );
      } else if (kind === Land.Park) {
        if (l > 0.12 + 0.3 * thick || !free(x, z, 2)) continue;
        const p = luck(5);
        tree(p < 0.45 ? 'round' : p < 0.7 ? 'oak' : p < 0.86 ? 'fir' : 'poplar', x, z, size * 1.1, tint);
      } else if (kind === Land.Yard) {
        if (l > 0.24 || !free(x, z, 1.7)) continue;
        const p = luck(5);
        tree(
          p < 0.4 ? 'round' : p < 0.55 ? 'almond' : p < 0.68 ? 'fir' : p < 0.76 ? 'cypress' : 'bush',
          x,
          z,
          size * 0.78,
          tint,
        );
      } else if (kind === Land.Scrub) {
        if (l > 0.3 * thick + 0.05 || !free(x, z, 1.2)) continue;
        tree(luck(5) < 0.75 ? 'bush' : 'oak', x, z, size * (luck(5) < 0.75 ? 1.1 : 0.6), tint);
      } else if (kind === Land.Orchard) {
        if (l < 0.85 && free(x, z, 1)) tree('almond', (gx + 0.5) * STEP, (gz + 0.5) * STEP, 0.85, tint);
      } else if (kind === Land.Graves) {
        if (l < 0.16 && free(x, z, 1)) tree('cypress', x, z, size * 0.85, tint);
      } else if (kind === Land.Vines) {
        for (let k = 0; k < 3; k++) {
          const [u, v] = [gx * STEP + 1.3 + k * 2.6, z];
          if (free(u, v, 0.8)) tree('vine', u, v, 1, tint);
        }
      } else if ((kind === Land.Meadow || kind === Land.Field) && l < 0.012 && free(x, z, 1)) {
        tree(luck(5) < 0.5 ? 'poplar' : 'round', x, z, size, tint);
      }
    }
  }
}

/** A rail of steel on short posts, as along every motorway. */
function guard(g: GeoBuilder, p: P3, q: P3, angle: number, posts: number): void {
  const m = (t: number, up: number, s: number): P3 => [
    p[0] + (q[0] - p[0]) * t - Math.sin(angle) * s,
    p[1] + (q[1] - p[1]) * t + up,
    p[2] + (q[2] - p[2]) * t + Math.cos(angle) * s,
  ];
  const c = rgb(0xb9bdbc);
  for (const s of [1, -1]) {
    const [a, b] = s > 0 ? [0, 1] : [1, 0];
    g.quad(
      m(a, 0.42, 0.05 * s),
      m(b, 0.42, 0.05 * s),
      m(b, 0.58, 0.1 * s),
      m(a, 0.58, 0.1 * s),
      shade(c, 0.8),
    );
    g.quad(m(a, 0.58, 0.1 * s), m(b, 0.58, 0.1 * s), m(b, 0.75, 0.05 * s), m(a, 0.75, 0.05 * s), c);
  }
  for (let k = 0; k < posts; k++) {
    const t = (k + 0.5) / posts;
    g.beam(m(t, -0.3, 0), m(t, 0.62, 0), 0.05, shade(c, 0.7));
  }
}

/** Fences and walls. Those of the fortress show from afar and go with the houses. */
export function fence(lie: Lie, tile: Tile, y: Yard, old: boolean): void {
  const g = y.solid;
  for (const { kind, line } of tile.fences) {
    if ((kind === 2) !== old) continue;
    for (let i = 0; i + 3 < line.length; i += 2) {
      const [ax, az, bx, bz] = [line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!];
      const long = Math.hypot(bx - ax, bz - az);
      if (long < 0.1) continue;
      const parts = Math.ceil(long / (old ? 6 : 8));
      const angle = Math.atan2(bz - az, bx - ax);
      for (let k = 0; k < parts; k++) {
        const at = (t: number): P3 => {
          const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
          return [x, lie.height(x, z), z];
        };
        const [p, q] = [at(k / parts), at((k + 1) / parts)];
        const [x, z] = [(p[0] + q[0]) / 2, (p[2] + q[2]) / 2];
        const half = long / parts / 2;
        const low = Math.min(p[1], q[1]);
        if (old) {
          // Battlements on top.
          const high = Math.max(p[1], q[1]) + 6.5;
          g.at = frame(x, 0, z, angle);
          g.box(-half - 0.05, low - 1.5, -0.95, half + 0.05, high, 0.95, STONE, { base: shade(STONE, 0.82) });
          for (let s = -half + 0.5; s < half - 0.5; s += 3)
            g.box(s, high, 0.45, s + 1.5, high + 1, 0.95, STONE);
          g.reset();
          y.block(x, z, half, 0.95, angle, low - 3, high + 1);
          continue;
        }
        if (kind === 4) {
          guard(g, p, q, angle, Math.max(1, Math.round((half * 2) / 4)));
          y.block(x, z, half, 0.12, angle, low - 1, Math.max(p[1], q[1]) + 0.8, false);
          continue;
        }
        const [tall, wide, c] =
          kind === 0 ? [1.35, 0.03, STEEL] : kind === 1 ? [1.9, 0.14, CONCRETE] : [1.3, 0.4, rgb(0x5d7a35)];
        const lay = (d0: number, d1: number, w: number, u0 = 0, u1 = 1): void => {
          const m = (t: number, d: number, s: number): P3 => [
            p[0] + (q[0] - p[0]) * t - Math.sin(angle) * s,
            p[1] + (q[1] - p[1]) * t + d,
            p[2] + (q[2] - p[2]) * t + Math.cos(angle) * s,
          ];
          g.quad(m(u0, d0, w), m(u1, d0, w), m(u1, d1, w), m(u0, d1, w), c);
          g.quad(m(u1, d0, -w), m(u0, d0, -w), m(u0, d1, -w), m(u1, d1, -w), c);
          g.quad(m(u0, d1, w), m(u1, d1, w), m(u1, d1, -w), m(u0, d1, -w), shade(c, 1.1));
        };
        if (kind === 0) {
          lay(1.28, tall, wide);
          lay(0.12, 0.18, wide);
          lay(0.7, 0.74, wide);
          const n = Math.max(1, Math.round((half * 2) / 2.4));
          for (let b = 0; b < n; b++) lay(-0.2, 1.28, 0.03, b / n, b / n + 0.03 / half);
        } else lay(-0.4, tall, wide);
        y.block(x, z, half, Math.max(0.1, wide), angle, low - 1, Math.max(p[1], q[1]) + tall, kind === 1);
      }
    }
  }
}

/** Large single things. */
export function erect(lie: Lie, tile: Tile, y: Yard): void {
  const g = y.solid;
  for (const t of tile.things) {
    const h = lie.height(t.x, t.z);
    const r = Math.max(t.r, 0.5);
    switch (t.kind) {
      case ThingKind.Fountain: {
        const w = Math.min(Math.max(r, 1.6), 9);
        const stone = rgb(0xd8ccb8);
        g.cylinder(t.x, h - 0.3, t.z, w, h + 0.55, w, 20, stone, { capColor: rgb(0x6fa3a6) });
        g.cylinder(t.x, h + 0.5, t.z, w * 0.14, h + 1.7, w * 0.1, 10, stone);
        g.cylinder(t.x, h + 1.7, t.z, w * 0.1, h + 1.95, w * 0.38, 14, stone, { capColor: rgb(0x8fbcbd) });
        y.block(t.x, t.z, w * 0.9, w * 0.9, 0, h - 1, h + 0.6, false);
        break;
      }
      case ThingKind.Artwork: {
        // A figure of bronze on a plinth. Skopje has a few hundred of them.
        const tall = 1.9 + 1.2 * hash2(Math.round(t.x), Math.round(t.z), 4);
        const bronze = rgb(0x5c5140);
        g.at = frame(t.x, h, t.z, t.angle);
        g.box(-0.75, -0.3, -0.75, 0.75, 1.35, 0.75, rgb(0xd9d0c2), { base: rgb(0xbdb3a4) });
        g.cylinder(-0.12, 1.35, 0.13, 0.16, 1.35 + tall * 0.5, 0.2, 7, bronze);
        g.cylinder(0.12, 1.35, -0.13, 0.16, 1.35 + tall * 0.5, 0.2, 7, bronze);
        g.cylinder(0, 1.35 + tall * 0.42, 0, 0.36, 1.35 + tall * 0.82, 0.27, 8, bronze);
        g.cylinder(0, 1.35 + tall * 0.84, 0, 0.15, 1.35 + tall, 0.13, 8, bronze);
        g.beam([0, 1.35 + tall * 0.8, 0.3], [0.45, 1.35 + tall * 0.62, 0.42], 0.08, bronze);
        g.beam([0, 1.35 + tall * 0.8, -0.3], [0.1, 1.35 + tall * 0.45, -0.42], 0.08, bronze);
        g.reset();
        y.block(t.x, t.z, 0.75, 0.75, t.angle, h - 1, h + 1.4, false);
        break;
      }
      case ThingKind.Pylon:
        pylon(g, t.x, h, t.z, t.angle);
        y.block(t.x, t.z, 1.7, 1.7, t.angle, h - 1, h + 8, false);
        break;
      case ThingKind.Silo:
      case ThingKind.Tank: {
        const [w, tall] = t.kind === ThingKind.Silo ? [Math.min(r, 8), 17] : [Math.min(r, 20), 9];
        g.cylinder(t.x, h - 1, t.z, w, h + tall, w, 20, rgb(0xc7c9c6), { cap: false });
        g.cylinder(t.x, h + tall, t.z, w * 1.02, h + tall + w * 0.25, 0.1, 20, rgb(0xb4b7b5), { cap: false });
        y.block(t.x, t.z, w * 0.88, w * 0.88, 0, h - 1, h + tall);
        break;
      }
      case ThingKind.Bastion: {
        const w = Math.min(Math.max(r, 4), 9);
        const tall = 11;
        g.at = frame(t.x, h, t.z, t.angle);
        g.box(-w, -3, -w, w, tall, w, STONE, { base: shade(STONE, 0.8) });
        for (let s = -w; s < w - 0.5; s += 2.1)
          for (const e of [-1, 1]) {
            g.box(s, tall, e * w - 0.35, s + 1.1, tall + 1.1, e * w + 0.35, STONE);
            g.box(e * w - 0.35, tall, s, e * w + 0.35, tall + 1.1, s + 1.1, STONE);
          }
        g.reset();
        y.block(t.x, t.z, w, w, t.angle, h - 4, h + tall);
        break;
      }
      case ThingKind.Mast:
        mast(g, t.x, h, t.z);
        y.block(t.x, t.z, 1.4, 1.4, 0, h - 1, h + 40, false);
        break;
    }
  }
}

function pylon(g: GeoBuilder, x: number, y: number, z: number, angle: number): void {
  const tall = 30;
  const c = rgb(0x9a9d9c);
  g.at = frame(x, y, z, angle);
  const w = (h: number): number => (h > 18 ? 0.55 : 1.7 - (1.15 * h) / 18);
  const legs = [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ] as const;
  const levels = [0, 6, 11, 15, 18, 22, 26, tall];
  for (let k = 0; k + 1 < levels.length; k++) {
    const [a, b] = [levels[k]!, levels[k + 1]!];
    legs.forEach(([u, v], i) => {
      const [m, n] = legs[(i + 1) % 4]!;
      g.beam([u * w(a), a, v * w(a)], [u * w(b), b, v * w(b)], 0.07, c);
      g.beam([u * w(a), a, v * w(a)], [m * w(b), b, n * w(b)], 0.04, c);
    });
  }
  for (const [h, reach] of [
    [19, 5.5],
    [23, 4.6],
    [27, 3.7],
  ] as const) {
    for (const s of [-1, 1]) {
      g.beam([0, h, 0], [0, h, s * reach], 0.07, c);
      g.beam([0, h + 1.6, 0], [0, h, s * reach], 0.05, c);
      g.cylinder(0, h - 1.3, s * reach, 0.09, h, 0.09, 6, rgb(0x6f8f8a));
    }
  }
  g.reset();
}

function mast(g: GeoBuilder, x: number, y: number, z: number): void {
  const tall = 42;
  g.at = frame(x, y, z);
  for (let k = 0; k < 7; k++) {
    const [a, b] = [(k * tall) / 7, ((k + 1) * tall) / 7];
    const c = k % 2 ? rgb(0xe8e4dc) : rgb(0xc0392b);
    const w = (h: number): number => 1.3 - h / tall;
    for (let i = 0; i < 3; i++) {
      const at = (n: number, h: number): P3 => [
        Math.cos((n * Math.PI * 2) / 3) * w(h),
        h,
        Math.sin((n * Math.PI * 2) / 3) * w(h),
      ];
      g.beam(at(i, a), at(i, b), 0.08, c);
      g.beam(at(i, a), at(i + 1, b), 0.04, c);
    }
  }
  for (const h of [30, 36])
    for (let i = 0; i < 3; i++)
      g.box(
        Math.cos(i * 2.1) * 0.9 - 0.2,
        h,
        Math.sin(i * 2.1) * 0.9 - 0.2,
        Math.cos(i * 2.1) * 0.9 + 0.2,
        h + 2,
        Math.sin(i * 2.1) * 0.9 + 0.2,
        rgb(0xe9e6df),
      );
  g.reset();
}
