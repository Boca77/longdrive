/** What stands between the streets and the houses: garden walls, gates and hedges, and the wires over the lanes. */
import { hash2 } from '../core/math';
import { frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { hedge } from './kit';
import type { Lie } from './lie';
import { WIRES } from './models';
import type { Yard } from './raise';
import { Fence, type Tile } from './tile';

const PLASTERS = [0xe4ddcf, 0xcfc5b4, 0xd8cdb8, 0xb9b1a4, 0xe9e4da, 0xc9a98c].map(rgb);
const FOOTS = [0xb5ada1, 0xc7bfb1, 0xa79c8e, 0xd6cfc2, 0xa8765c].map(rgb);
const IRONS = [0x2e3134, 0x2e3134, 0x3d4a42, 0x5b4636, 0xd8d6d0].map(rgb);
const GREENS = [0x4c6b34, 0x587539, 0x435f33].map(rgb);
const BLOCKWORK = [0xaaa49a, 0xb7b0a4, 0x9f998f, 0xc4b9a6, 0xa9745a].map(rgb);
const SHEETS = [0x5a4a3e, 0x3c4347, 0x6b2f2a, 0x7f8587, 0x3f5a4c].map(rgb);
/** Posts and panels of the walls along the motorway, and how much of their foot is concrete. */
const SCREENS: readonly (readonly [Rgb, readonly Rgb[]])[] = [
  [rgb(0x31404f), [0x2b62a8, 0x2f6bb4].map(rgb)],
  [rgb(0x565a5c), [0xc9d2d2, 0xd1d9d8].map(rgb)],
  [rgb(0x5e655c), [0x7d8f78, 0xa9b08c, 0x6b7d6c, 0xc3c39f].map(rgb)],
  [rgb(0x4b4f52), [0xe4e5e1, 0xdadcd8].map(rgb)],
];
const CONCRETE = rgb(0xb9b6ae);
const MESH = rgb(0x7d8a80);
const BLACK = rgb(0x2b2d30);

/** A stretch between two places on the ground: quads on both of its faces and on top. */
class Stretch {
  private readonly s: number;
  private readonly c: number;

  constructor(
    private readonly g: GeoBuilder,
    private readonly p: P3,
    private readonly q: P3,
    angle: number,
  ) {
    this.s = Math.sin(angle);
    this.c = Math.cos(angle);
  }

  at(t: number, up: number, side: number): P3 {
    const { p, q } = this;
    return [
      p[0] + (q[0] - p[0]) * t - this.s * side,
      p[1] + (q[1] - p[1]) * t + up,
      p[2] + (q[2] - p[2]) * t + this.c * side,
    ];
  }

  lay(y0: number, y1: number, half: number, c: Rgb, u0 = 0, u1 = 1, top = shade(c, 1.12)): void {
    const { g } = this;
    this.face(y0, y1, half, c, u0, u1);
    g.quad(this.at(u0, y1, half), this.at(u1, y1, half), this.at(u1, y1, -half), this.at(u0, y1, -half), top);
  }

  /** Both faces, without a top. */
  face(y0: number, y1: number, half: number, c: Rgb, u0 = 0, u1 = 1): void {
    const { g } = this;
    const low = shade(c, 0.86);
    g.quad(
      this.at(u0, y0, half),
      this.at(u1, y0, half),
      this.at(u1, y1, half),
      this.at(u0, y1, half),
      low,
      c,
    );
    g.quad(
      this.at(u1, y0, -half),
      this.at(u0, y0, -half),
      this.at(u0, y1, -half),
      this.at(u1, y1, -half),
      low,
      c,
    );
  }

  /** The ends of a wall. */
  end(u: number, y0: number, y1: number, half: number, c: Rgb): void {
    const s = u ? 1 : -1;
    this.g.quad(
      this.at(u, y0, half * s),
      this.at(u, y0, -half * s),
      this.at(u, y1, -half * s),
      this.at(u, y1, half * s),
      c,
    );
  }
}

const pick = <T>(list: readonly T[], luck: number): T => list[Math.floor(luck * list.length) % list.length]!;

function pier(g: GeoBuilder, at: P3, angle: number, tall: number, c: Rgb): void {
  g.at = frame(at[0], at[1], at[2], angle);
  g.box(-0.17, -0.4, -0.17, 0.17, tall, 0.17, c, { base: shade(c, 0.86) });
  g.box(-0.21, tall, -0.21, 0.21, tall + 0.07, 0.21, shade(c, 1.08));
  g.reset();
}

/** Puts it all up, each part in the yard that is given for its place. */
export function enclose(lie: Lie, tile: Tile, yard: (x: number, z: number) => Yard): void {
  for (const { kind, line } of tile.fences) {
    if (kind < Fence.Rail) continue;
    if (kind >= Fence.Screen) {
      screen(lie, yard, line, SCREENS[kind - Fence.Screen]!);
      continue;
    }
    if (kind >= Fence.Line) {
      wire(lie, yard, line, kind === Fence.Drop);
      continue;
    }
    for (let i = 0; i + 3 < line.length; i += 2) {
      const [ax, az, bx, bz] = [line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!];
      const long = Math.hypot(bx - ax, bz - az);
      if (long < 0.15) continue;
      const y = yard((ax + bx) / 2, (az + bz) / 2);
      const g = y.solid;
      const angle = Math.atan2(bz - az, bx - ax);
      const luck = (n: number): number => hash2(Math.floor((ax + 3) / 17), Math.floor((az + 5) / 17), 60 + n);
      const every = kind === Fence.Green ? 2.6 : kind === Fence.Rail ? 5.4 : kind === Fence.Gate ? 99 : 8;
      const parts = Math.ceil(long / every);
      const spot = (t: number): P3 => {
        const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
        return [x, lie.height(x, z), z];
      };
      for (let k = 0; k < parts; k++) {
        const [p, q] = [spot(k / parts), spot((k + 1) / parts)];
        const half = long / parts / 2;
        const s = new Stretch(g, p, q, angle);
        let [tall, wide] = [1.4, 0.1];
        if (kind === Fence.Rail) {
          const c = pick(FOOTS, luck(1));
          const iron = pick(IRONS, luck(2));
          s.lay(-0.4, 0.5, 0.1, c);
          for (const h of [0.6, 1.26]) s.face(h, h + 0.045, 0.012, iron);
          const n = Math.max(2, Math.round((half * 2) / 0.42));
          for (let b = 0; b < n; b++) {
            const u = (b + 0.5) / n;
            s.face(0.5, 1.36, 0.01, iron, u - 0.012 / half, u + 0.012 / half);
          }
          pier(g, p, angle, 1.4, c);
          if (k === parts - 1 && i + 5 > line.length) pier(g, q, angle, 1.4, c);
        } else if (kind === Fence.Plaster) {
          const c = pick(PLASTERS, luck(3));
          tall = 1.5 + 0.45 * luck(4);
          s.lay(-0.4, tall, 0.1, c);
          s.lay(tall, tall + 0.07, 0.16, shade(c, 0.95));
          s.end(0, -0.4, tall, 0.1, c);
          s.end(1, -0.4, tall, 0.1, c);
        } else if (kind === Fence.Green) {
          const c = pick(GREENS, hash2(Math.round(p[0] * 2), Math.round(p[2] * 2), 4));
          tall = 1.35 + 0.3 * hash2(Math.round(p[0] * 2), Math.round(p[2] * 2), 6);
          wide = 0.32;
          s.lay(-0.4, 0.4, 0.1, pick(FOOTS, luck(1)));
          s.lay(0.36, tall, wide, c);
          s.end(0, 0.36, tall, wide, c);
          s.end(1, 0.36, tall, wide, c);
        } else if (kind === Fence.Gate) {
          tall = 1.7;
          wide = 0.05;
          const c = pick(PLASTERS, luck(3));
          pier(g, p, angle, 1.85, c);
          pier(g, q, angle, 1.85, c);
          const [a, b] = [0.2 / (half * 2), 1 - 0.2 / (half * 2)];
          if (luck(5) < 0.5) {
            const sheet = pick(SHEETS, luck(6));
            s.lay(0.08, tall, 0.025, sheet, a, b);
            for (const h of [0.5, 0.95, 1.4]) s.face(h, h + 0.05, 0.035, shade(sheet, 1.25), a, b);
          } else {
            const iron = pick(IRONS, luck(2));
            for (const h of [0.12, 0.8, 1.52]) s.face(h, h + 0.055, 0.015, iron, a, b);
            for (let n = 0; n < 11; n++) {
              const u = a + ((b - a) * (n + 0.5)) / 11;
              s.face(0.12, 1.66, 0.012, iron, u - 0.013 / half, u + 0.013 / half);
            }
          }
        } else if (luck(7) < 0.55) {
          s.lay(-0.4, tall, 0.09, pick(BLOCKWORK, luck(8)));
        } else {
          // Wire on thin posts.
          wide = 0.03;
          for (const h of [0.3, 0.75, 1.25]) s.face(h, h + 0.025, 0.006, MESH);
          const n = Math.max(1, Math.round((half * 2) / 2.6));
          for (let b = 0; b <= n; b++)
            s.face(
              -0.2,
              1.35,
              0.025,
              MESH,
              Math.max(0, b / n - 0.02 / half),
              Math.min(1, b / n + 0.02 / half),
            );
        }
        // Many a garden is hidden behind what grows through its fence.
        if ((kind === Fence.Rail || kind === Fence.Side) && luck(9) < 0.4) {
          const ends = [
            [p[0], p[2]],
            [q[0], q[2]],
          ] as const;
          hedge(g, lie, ends, tall + 0.1 + 0.5 * luck(10), 0.42, 0.13);
        }
        const [x, z] = [(p[0] + q[0]) / 2, (p[2] + q[2]) / 2];
        y.block(
          x,
          z,
          half,
          Math.max(0.1, wide),
          angle,
          Math.min(p[1], q[1]) - 1,
          Math.max(p[1], q[1]) + tall,
          false,
        );
      }
    }
  }
}

/** A wall against noise: panels between posts, three and a half metres high, on a foot of concrete. */
function screen(
  lie: Lie,
  yard: (x: number, z: number) => Yard,
  line: Float32Array,
  [post, panels]: readonly [Rgb, readonly Rgb[]],
): void {
  for (let i = 0; i + 3 < line.length; i += 2) {
    const [ax, az, bx, bz] = [line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!];
    const long = Math.hypot(bx - ax, bz - az);
    if (long < 0.5) continue;
    const angle = Math.atan2(bz - az, bx - ax);
    const parts = Math.max(1, Math.round(long / 4));
    const spot = (t: number): P3 => {
      const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
      return [x, lie.height(x, z), z];
    };
    for (let k = 0; k < parts; k++) {
      const [p, q] = [spot(k / parts), spot((k + 1) / parts)];
      const y = yard((p[0] + q[0]) / 2, (p[2] + q[2]) / 2);
      const s = new Stretch(y.solid, p, q, angle);
      const luck = (n: number): number => hash2(Math.round(p[0]), Math.round(p[2]), n);
      s.lay(-0.6, 0.85, 0.12, CONCRETE);
      for (let n = 0; n < 3; n++) s.face(0.85 + n * 0.9, 1.75 + n * 0.9, 0.05, pick(panels, luck(n)));
      s.lay(3.55, 3.63, 0.07, post);
      const thin = 0.08 / (long / parts);
      s.face(0.6, 3.75, 0.1, post, 0, thin);
      const half = long / parts / 2;
      const [x, z] = [(p[0] + q[0]) / 2, (p[2] + q[2]) / 2];
      y.block(x, z, half, 0.12, angle, Math.min(p[1], q[1]) - 1, Math.max(p[1], q[1]) + 3.6, false);
    }
  }
}

/** Wires that sag from pole to pole, or a single one to the eaves of a house. */
function wire(lie: Lie, yard: (x: number, z: number) => Yard, line: Float32Array, single: boolean): void {
  const n = line.length / 2;
  const side = (i: number): [number, number] => {
    const [a, b] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
    const [dx, dz] = [line[b * 2]! - line[a * 2]!, line[b * 2 + 1]! - line[a * 2 + 1]!];
    const l = Math.hypot(dx, dz) || 1;
    return [-dz / l, dx / l];
  };
  const STEPS = single ? 3 : 5;
  for (let i = 0; i + 1 < n; i++) {
    const [ax, az, bx, bz] = [line[i * 2]!, line[i * 2 + 1]!, line[i * 2 + 2]!, line[i * 2 + 3]!];
    const long = Math.hypot(bx - ax, bz - az);
    // Where a pole is missing the wire is as well.
    if (long > 75 || long < 1) continue;
    const g = yard((ax + bx) / 2, (az + bz) / 2).solid;
    const [s, t] = [side(i), side(i + 1)];
    const ya = lie.height(ax, az) + WIRES.up - 0.22;
    const yb = lie.height(bx, bz) + (single ? 4.6 : WIRES.up - 0.22);
    const sag = 0.35 + long * 0.016;
    for (const o of single ? [0] : WIRES.apart) {
      const at = (k: number): P3 => {
        const u = k / STEPS;
        return [
          ax + s[0] * o + (bx + t[0] * o - ax - s[0] * o) * u,
          ya + (yb - ya) * u - sag * 4 * u * (1 - u),
          az + s[1] * o + (bz + t[1] * o - az - s[1] * o) * u,
        ];
      };
      for (let k = 0; k < STEPS; k++) {
        const [p, q] = [at(k), at(k + 1)];
        const [p1, q1]: P3[] = [
          [p[0], p[1] + 0.03, p[2]],
          [q[0], q[1] + 0.03, q[2]],
        ];
        g.quad(p, q, q1!, p1!, BLACK);
        g.quad(q, p, p1!, q1!, BLACK);
      }
    }
  }
}
