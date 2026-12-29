/**
 * The stadiums of the city, after photographs from the street: the national arena, all covered, with its fans of white
 * concrete, and the stands of Čair, Boris Trajkovski, Gjorče Petrov and Volkovo. Outlines are from the map. What is inside
 * the walls nobody could see from there: how many rows there are, and the colours of the seats in the arena, are guesses.
 */
import { hash2 } from '../core/math';
import { BLANK } from '../render/city/facade';
import { type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { TILE } from './lie';
import { type Builder, from, onWalls, rect, type Spot, stop, within } from './masonry';
import type { Plot, Yard } from './raise';
import { signOn } from './signs';
import { Sport, type Tile } from './tile';

const CONCRETE = rgb(0xb9b5ab);
const PLASTER = rgb(0xe6e2d6);
const RIM = rgb(0x4a4d50);
const SHEET = rgb(0xc9ccca);
const PANE = rgb(0x3f5663);
const SKYPANE = rgb(0x5d7d90);
const METAL = rgb(0x9f9a90);
const RAIL = rgb(0xd6d8d6);
const RED = rgb(0xb3282a);
const GOLD = rgb(0xe2b53a);
const NAVY = rgb(0x2b3350);
const BLUE = rgb(0x2747a8);
const STEEL = rgb(0x6d7378);
const TRACK = rgb(0x68718c);
const BRICK = rgb(0xb0603f);
const WALL = rgb(0xcdcac3);
const YELLOW = rgb(0xe8d68c);

/** Four corners in order round, turned so that one sees them from where `to` points. */
function face(g: GeoBuilder, a: P3, b: P3, c: P3, d: P3, to: P3, low: Rgb, high = low): void {
  const [p, q] = [
    [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
    [d[0] - b[0], d[1] - b[1], d[2] - b[2]],
  ] as const;
  const n = [p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!];
  if (n[0]! * to[0] + n[1]! * to[1] + n[2]! * to[2] > 0) g.quad(a, b, c, d, low, high);
  else g.quad(b, a, d, c, low, high);
}

/** How far a ring is from a place, along one way. */
function reach(r: Float32Array, x: number, z: number, dx: number, dz: number): number {
  let far = 0;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const [ax, az] = [r[j]! - x, r[j + 1]! - z];
    const [ex, ez] = [r[i]! - r[j]!, r[i + 1]! - r[j + 1]!];
    const det = dz * ex - dx * ez;
    if (Math.abs(det) < 1e-9) continue;
    const t = (az * ex - ax * ez) / det;
    const s = (dx * az - dz * ax) / det;
    if (s >= -1e-6 && s <= 1 + 1e-6 && t > far) far = t;
  }
  return far;
}

/** Heights in the arena, as measured in photographs from the east. */
const FRONT = 17.5;
const BROW = 22.4;
const EAVES = 25.1;
const RIDGE = 27.6;
/** The stands at both ends, with offices behind glass, take up this much to either side of the long axis. */
const ENDS = 0.735;
const AXIS = Math.atan2(124, 142);
const SEGMENTS = 128;

/** The national arena: two tiers of seats all round, and a roof over them that white beams hold up from outside. */
const national: Builder = (y, p) => {
  const g = y.solid;
  const [outer, inner] = p.rings as [Float32Array, Float32Array];
  const [cx, cz] = [-634, -960];
  const y0 = y.lie.height(cx, cz) + 0.1;
  const rays = Array.from({ length: SEGMENTS + 1 }, (_, k) => {
    const a = AXIS + ((k % SEGMENTS) / SEGMENTS) * Math.PI * 2;
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const off = Math.abs(Math.atan2(Math.sin(2 * (a - AXIS)), Math.cos(2 * (a - AXIS)))) / 2;
    return {
      dx,
      dz,
      in: reach(inner, cx, cz, dx, dz) + 0.5,
      out: reach(outer, cx, cz, dx, dz),
      end: off < ENDS,
    };
  });
  type Ray = (typeof rays)[number];
  const grass = new Float32Array([-649, -1024, -694, -973, -614, -903, -569, -953]);
  const field = (r: Ray): number => reach(grass, cx, cz, r.dx, r.dz) + 0.4;
  const at = (r: Ray, far: number, up: number): P3 => [cx + r.dx * far, y0 + up, cz + r.dz * far];
  /** A strip round the arena between two lines of the section; `to` is outwards, and up. */
  const strip = (
    k: number,
    a: (r: Ray) => readonly [number, number],
    b: (r: Ray) => readonly [number, number],
    to: readonly [number, number],
    c: Rgb,
    c1 = c,
  ): void => {
    const [r, s] = [rays[k]!, rays[k + 1]!];
    face(
      g,
      at(r, ...a(r)),
      at(s, ...a(s)),
      at(s, ...b(s)),
      at(r, ...b(r)),
      [(r.dx + s.dx) * to[0], to[1] * 2, (r.dz + s.dz) * to[0]],
      c,
      c1,
    );
  };
  // Where the lower tier ends, and where the upper one begins and ends, as parts of the depth of a stand.
  const [MID, UP] = [0.42, 0.45];
  const deep = (r: Ray): number => r.out - r.in;
  /** The last row ends inside the wall, which stands five metres in from the rim of the roof. */
  const last = (r: Ray): number => 1 - 6.4 / deep(r);
  const first = (r: Ray): number => 1.5 + deep(r) * MID * 0.5;
  const second = (r: Ray): number => Math.max(first(r) + 2.6, BROW - 1.4 - deep(r) * (last(r) - UP) * 0.72);
  const [LOWER, UPPER] = [11, 13];
  for (let k = 0; k < SEGMENTS; k++) {
    const r = rays[k]!;
    const end = r.end && rays[k + 1]!.end;
    const stair = k % 8 === 7;
    const tier = (
      from: number,
      to: (r: Ray) => number,
      h0: (r: Ray) => number,
      h1: (r: Ray) => number,
      n: number,
    ) => {
      for (let i = 0; i < n; i++) {
        const far = (j: number) => (q: Ray) => q.in + deep(q) * (from + ((to(q) - from) * j) / n);
        const high = (j: number) => (q: Ray) => h0(q) + ((h1(q) - h0(q)) * j) / n;
        const gold = (Math.floor(k / 8) + (n === UPPER ? 1 : 0)) % 4 === 0;
        const seat = stair ? CONCRETE : shade(gold ? GOLD : RED, 0.9 + 0.16 * hash2(k, i, n));
        strip(
          k,
          (q) => [far(i)(q), high(i)(q)],
          (q) => [far(i + 1)(q), high(i)(q)],
          [0, 1],
          stair ? CONCRETE : shade(CONCRETE, 0.86),
          seat,
        );
        strip(
          k,
          (q) => [far(i + 1)(q), high(i)(q)],
          (q) => [far(i + 1)(q), high(i + 1)(q)],
          [-1, 0],
          seat,
          shade(seat, 1.08),
        );
      }
    };
    strip(
      k,
      (q) => [q.in, -1.5],
      (q) => [q.in, 1.5],
      [-1, 0],
      WALL,
    );
    tier(
      0,
      () => MID,
      () => 1.5,
      first,
      LOWER,
    );
    // The way round between the tiers, and what is behind it: boxes at the ends, doors elsewhere.
    strip(
      k,
      (q) => [q.in + deep(q) * MID, first(q)],
      (q) => [q.in + deep(q) * UP + 1.2, first(q)],
      [0, 1],
      CONCRETE,
    );
    strip(
      k,
      (q) => [q.in + deep(q) * UP + 1.2, first(q)],
      (q) => [q.in + deep(q) * UP + 1.2, second(q) - 0.9],
      [-1, 0],
      end ? SKYPANE : k % 4 ? shade(CONCRETE, 0.8) : RIM,
    );
    strip(
      k,
      (q) => [q.in + deep(q) * UP - 0.1, second(q) - 0.9],
      (q) => [q.in + deep(q) * UP - 0.1, second(q) + 0.5],
      [-1, 0],
      PLASTER,
    );
    tier(UP, last, second, () => BROW - 1.4, UPPER);
    strip(
      k,
      (q) => [q.in + deep(q) * last(q), BROW - 1.4],
      (q) => [q.in + deep(q) * last(q), BROW],
      [-1, 0],
      PLASTER,
    );
    // The running track between the grass and the seats, blue and grey as satellites see it, with its lanes.
    {
      const edge = (q: Ray): number => Math.min(q.in, field(q));
      const flat = (q: Ray, far: number, up: number): P3 => {
        const [x, z] = [cx + q.dx * far, cz + q.dz * far];
        return [x, y.lie.height(x, z) + up, z];
      };
      const s = rays[k + 1]!;
      const piece = (a: (q: Ray) => number, b: (q: Ray) => number, up: number, c: Rgb): void =>
        face(g, flat(r, a(r), up), flat(s, a(s), up), flat(s, b(s), up), flat(r, b(r), up), [0, 1, 0], c);
      for (let i = 0; i < 3; i++)
        piece(
          (q) => edge(q) + ((q.in - edge(q)) * i) / 3,
          (q) => edge(q) + ((q.in - edge(q)) * (i + 1)) / 3,
          0.16,
          TRACK,
        );
      for (let i = 0; i < 7; i++) {
        const lane = (q: Ray): number => q.in - 1.2 - i * 1.22;
        if (Math.min(lane(r) - edge(r), lane(s) - edge(s)) > 0.3)
          piece(
            (q) => lane(q) - 0.04,
            (q) => lane(q) + 0.04,
            0.19,
            RAIL,
          );
      }
    }
    // Outside, from the ground up.
    const skin = (q: Ray): number => q.out - 5;
    if (end) {
      const floors = [0, 3.9, 7.3, 10.7, 14.1, FRONT];
      for (let i = 0; i < 5; i++) {
        const [a, b] = [floors[i]! + 0.18, floors[i + 1]! - 0.18];
        // Runs of bulging metal before the glass, in every storey others.
        const shut = hash2(Math.floor((k + i * 3) / 6), i, 77) < 0.45;
        if (shut) {
          const curve = [
            [0, 0],
            [0.5, 0.22],
            [0.62, 0.5],
            [0.5, 0.78],
            [0, 1],
          ] as const;
          for (let j = 0; j < 4; j++)
            strip(
              k,
              (q) => [skin(q) + curve[j]![0], a + (b - a) * curve[j]![1]],
              (q) => [skin(q) + curve[j + 1]![0], a + (b - a) * curve[j + 1]![1]],
              [1, j < 2 ? -0.3 : 0.5],
              shade(METAL, 0.8 + 0.13 * j),
              shade(METAL, 0.93 + 0.13 * j),
            );
        } else {
          strip(
            k,
            (q) => [skin(q), a],
            (q) => [skin(q), b],
            [1, 0],
            shade(PANE, 0.92 + 0.2 * hash2(k, i, 5)),
            shade(SKYPANE, 0.9),
          );
          for (const t of [0, 0.5]) {
            const s = rays[k + 1]!;
            const m = (h: number): P3 => {
              const [u, v] = [at(r, skin(r) + 0.05, h), at(s, skin(s) + 0.05, h)];
              return [u[0] + (v[0] - u[0]) * t, u[1], u[2] + (v[2] - u[2]) * t];
            };
            g.beam(m(a), m(b), 0.05, RIM);
          }
        }
        // The edge of the floor above.
        strip(
          k,
          (q) => [skin(q) + 0.75, b],
          (q) => [skin(q) + 0.75, b + 0.36],
          [1, 0],
          SHEET,
        );
        strip(
          k,
          (q) => [skin(q), b + 0.36],
          (q) => [skin(q) + 0.75, b + 0.36],
          [0, 1],
          SHEET,
        );
        strip(
          k,
          (q) => [skin(q), b],
          (q) => [skin(q) + 0.75, b],
          [0, -1],
          shade(SHEET, 0.6),
        );
      }
    } else {
      // Halls and stairs behind the columns, below the upper tier.
      const back = (q: Ray): number => q.in + deep(q) * 0.62;
      const glass = Math.floor(k / 3) % 3 !== 0;
      strip(
        k,
        (q) => [back(q), 0],
        (q) => [back(q), 5.6],
        [1, 0],
        shade(PLASTER, 0.72),
      );
      strip(
        k,
        (q) => [back(q), 6],
        (q) => [back(q), 15],
        [1, 0],
        glass ? PANE : shade(PLASTER, 0.86),
        glass ? SKYPANE : shade(PLASTER, 0.78),
      );
      // From below one sees the steps that the seats stand on.
      strip(
        k,
        (q) => [back(q), 13],
        (q) => [skin(q) + 0.4, FRONT],
        [0.2, -1],
        shade(PLASTER, 0.68),
        shade(PLASTER, 0.8),
      );
      // The way round on the first floor.
      const [u, v] = [5.5, 6];
      strip(
        k,
        (q) => [back(q), v],
        (q) => [q.out - 0.6, v],
        [0, 1],
        CONCRETE,
      );
      strip(
        k,
        (q) => [back(q), u],
        (q) => [q.out - 0.6, u],
        [0, -1],
        shade(CONCRETE, 0.66),
      );
      strip(
        k,
        (q) => [q.out - 0.6, u - 0.3],
        (q) => [q.out - 0.6, v + 0.25],
        [1, 0],
        PLASTER,
      );
      strip(
        k,
        (q) => [q.out - 0.75, v],
        (q) => [q.out - 0.75, v + 0.25],
        [-1, 0],
        PLASTER,
      );
      const s = rays[k + 1]!;
      g.beam(at(r, r.out - 0.65, v + 1.15), at(s, s.out - 0.65, v + 1.15), 0.035, RAIL);
      g.beam(at(r, r.out - 0.65, v + 0.7), at(s, s.out - 0.65, v + 0.7), 0.02, RAIL);
      g.beam(at(r, r.out - 0.65, v + 0.2), at(r, r.out - 0.65, v + 1.15), 0.03, RAIL);
    }
    // The light band that leans out, below the gap that one sees the sky through.
    strip(
      k,
      (q) => [skin(q) + 0.2, FRONT],
      (q) => [skin(q) + 1.9, BROW],
      [1, -0.3],
      PLASTER,
      shade(PLASTER, 1.06),
    );
    strip(
      k,
      (q) => [q.in + deep(q) * last(q), BROW],
      (q) => [Math.max(skin(q) + 1.9, q.in + deep(q) * last(q) + 0.1), BROW],
      [0, 1],
      PLASTER,
    );
    // The roof, thick at its rim and thin over the pitch.
    const lip = (q: Ray): number => q.in + deep(q) * 0.06;
    strip(
      k,
      (q) => [q.out, EAVES],
      (q) => [q.out + 0.25, RIDGE],
      [1, 0],
      RIM,
      shade(RIM, 1.15),
    );
    strip(
      k,
      (q) => [q.out + 0.25, RIDGE],
      (q) => [lip(q), RIDGE + 0.9],
      [0, 1],
      SHEET,
      shade(SHEET, 1.06),
    );
    strip(
      k,
      (q) => [q.out, EAVES],
      (q) => [lip(q), RIDGE + 0.1],
      [0, -1],
      shade(SHEET, 0.66),
      shade(SHEET, 0.8),
    );
    strip(
      k,
      (q) => [lip(q), RIDGE + 0.1],
      (q) => [lip(q), RIDGE + 0.9],
      [-1, 0],
      PLASTER,
    );
    if (k % 2 === 0) {
      // White beams that lean out from the wall and carry the roof.
      const side = 0.36;
      const [tx, tz] = [-r.dz * side, r.dx * side];
      const m = (far: number, up: number, s: number): P3 => {
        const q = at(r, far, up);
        return [q[0] + tx * s, q[1], q[2] + tz * s];
      };
      const foot = r.out - 5;
      const blade = [
        [foot, FRONT - 2.2],
        [foot + 1.1, FRONT - 2.2],
        [r.out - 0.4, EAVES],
        [r.out - 3.1, EAVES],
        [foot, FRONT + 0.6],
      ] as const;
      for (const s of [-1, 1]) {
        const to: P3 = [tx * s, 0, tz * s];
        const q = (i: number): P3 => m(blade[i]![0], blade[i]![1], s);
        face(g, q(0), q(1), q(2), q(3), to, PLASTER);
        face(g, q(0), q(3), q(4), q(4), to, PLASTER);
      }
      face(
        g,
        m(...blade[1], -1),
        m(...blade[1], 1),
        m(...blade[2], 1),
        m(...blade[2], -1),
        [r.dx, -0.4, r.dz],
        PLASTER,
      );
      face(
        g,
        m(...blade[4], -1),
        m(...blade[4], 1),
        m(...blade[3], 1),
        m(...blade[3], -1),
        [-r.dx, 0.4, -r.dz],
        shade(PLASTER, 0.8),
      );
      // Below the roof they go on as girders to its inner edge.
      g.beam(at(r, r.out - 1.5, EAVES + 0.1), at(r, lip(r), RIDGE + 0.05), 0.2, RAIL);
      if (!end || !rays[(k || SEGMENTS) - 1]!.end) {
        for (const s of [-1, 1]) {
          const to: P3 = [tx * s, 0, tz * s];
          face(
            g,
            m(foot - 0.6, -0.5, s * 1.3),
            m(foot + 0.7, -0.5, s * 1.3),
            m(foot + 0.7, FRONT, s * 1.3),
            m(foot - 0.6, FRONT, s * 1.3),
            to,
            PLASTER,
          );
        }
        for (const [far, to] of [
          [foot + 0.7, 1],
          [foot - 0.6, -1],
        ] as const)
          face(
            g,
            m(far, -0.5, -1.3),
            m(far, -0.5, 1.3),
            m(far, FRONT, 1.3),
            m(far, FRONT, -1.3),
            [r.dx * to, 0, r.dz * to],
            PLASTER,
          );
        const [px, , pz] = at(r, foot, 0);
        y.block(px, pz, 0.7, 0.5, Math.atan2(r.dz, r.dx), y0 - 2, y0 + 24);
      }
    }
    // What a car runs into: the wall outside, and the one before the seats.
    if (k % 2 === 0) {
      const s = rays[(k + 2) % SEGMENTS]!;
      for (const far of [(q: Ray) => q.in + 0.4, (q: Ray) => (end ? skin(q) : q.in + deep(q) * 0.62) - 0.4]) {
        const [a, b] = [at(r, far(r), 0), at(s, far(s), 0)];
        const [ex, ez] = [b[0] - a[0], b[2] - a[2]];
        y.block(
          (a[0] + b[0]) / 2,
          (a[2] + b[2]) / 2,
          Math.hypot(ex, ez) / 2 + 0.1,
          0.4,
          Math.atan2(ez, ex),
          y0 - 2,
          y0 + 24,
        );
      }
    }
  }
};

/** A plot seen from behind its stand: u along it, v from the wall at the back to the front, where `to` lies. */
function turned(p: Plot, to: readonly [number, number]): Spot & { long: number; wide: number } {
  const looks = -Math.sin(p.angle) * (to[0] - p.x) + Math.cos(p.angle) * (to[1] - p.z) > 0;
  return { x: p.x, z: p.z, long: p.long, wide: p.wide, angle: looks ? p.angle : p.angle + Math.PI };
}

/** Rows of seats from the back wall down to the front. */
function rows(
  g: GeoBuilder,
  u0: number,
  u1: number,
  back: number,
  front: number,
  high: number,
  low: number,
  n: number,
  seats: (i: number, k: number) => Rgb,
): void {
  const step = (front - back) / n;
  const rise = (high - low) / Math.max(1, n - 1);
  const parts = Math.max(1, Math.round((u1 - u0) / 9));
  for (let i = 0; i < n; i++) {
    const [v, h] = [back + i * step, high - i * rise];
    g.box(u0, -0.6, v, u1, h, v + step, CONCRETE);
    for (let k = 0; k < parts; k++) {
      const [a, b] = [u0 + ((u1 - u0) * k) / parts + 0.6, u0 + ((u1 - u0) * (k + 1)) / parts - 0.6];
      const c = seats(i, k);
      g.box(a, h + 0.3, v + 0.12, b, h + 0.38, v + 0.5, c, { bottom: true });
      g.box(a, h + 0.34, v + 0.06, b, h + 0.72, v + 0.13, c);
    }
  }
}

function railing(g: GeoBuilder, u0: number, u1: number, v: number, h: number, c: Rgb, bars = 3): void {
  const n = Math.max(1, Math.round((u1 - u0) / 2));
  for (let i = 0; i <= n; i++) {
    const u = u0 + ((u1 - u0) * i) / n;
    g.beam([u, h, v], [u, h + 1.05, v], 0.03, c);
  }
  for (let i = 1; i <= bars; i++) {
    const up = h + (1.05 * i) / bars;
    g.beam([u0, up, v], [u1, up, v], 0.025, c);
  }
}

/** Čair: a long grey wall with shops in it, props of blue steel that lean out, and trusses over the roof. */
const cair: Builder = (y, p) => {
  const o = turned(p, [942, -2054]);
  const h = p.low;
  const [L, W] = [o.long, o.wide];
  const [u0, u1] = [-L, L];
  stop(y, o, u0, -W, u1, W, h - 2, h + 9.8);
  within(y, o, h, (g) => {
    g.box(u0, -0.6, -W + 0.6, u1, 9.7, -W + 1, WALL);
    g.box(u0, 3.05, -W + 0.5, u1, 3.5, -W + 0.62, RED, { bottom: true });
    // Dark sheets under the eaves, as only parts of the wall were painted.
    g.box(u0, 9.1, -W + 0.4, u1, 9.75, -W + 0.62, shade(WALL, 0.6), { bottom: true });
    const n = Math.round((u1 - u0) / 4.6);
    const step = (u1 - u0) / n;
    for (let i = 0; i <= n; i++) {
      const u = u0 + i * step;
      // From its foot by the wall each prop leans out to the rim of the roof.
      g.beam([u, -0.3, -W + 0.3], [u, 9.9, -W - 1.5], 0.13, NAVY);
      g.beam([u, 6.4, -W - 0.8], [u, 9.7, -W + 0.6], 0.07, NAVY);
      if (i < n) {
        for (const s of [-0.62, 0.62]) {
          const m = u + step / 2 + s;
          g.box(m - 0.42, 3.95, -W + 0.52, m + 0.42, 5.6, -W + 0.64, shade(PANE, 0.75), { bottom: true });
          g.box(m - 0.48, 3.85, -W + 0.5, m + 0.48, 3.95, -W + 0.68, SHEET);
        }
        const kind = hash2(i, 3, 19);
        g.box(u + 0.7, 0, -W + 0.5, u + step - 0.7, 2.7, -W + 0.62, kind < 0.6 ? PANE : shade(SHEET, 0.8), {
          top: SHEET,
        });
        if (kind < 0.35) g.box(u + 0.5, 2.7, -W + 0.1, u + step - 0.5, 3.05, -W + 0.6, RED, { bottom: true });
      }
    }
    rows(g, u0, u1, -W + 2.2, W, 5.6, 1.2, 11, (i, k) => (k % 3 === 1 && i > 2 ? WALL : BLUE));
    g.box(u0, -0.6, -W + 1, u1, 5.6, -W + 2.2, CONCRETE);
    for (const u of [u0, u1 - 0.3]) g.box(u, -0.6, -W + 0.6, u + 0.3, 9.7, -W + 5, WALL);
    // The roof hangs from trusses that stand on it.
    const [a, b] = [-W - 1.6, W - 0.6];
    g.quad([u0, 9.95, b], [u1, 9.95, b], [u1, 9.95, a], [u0, 9.95, a], rgb(0x5563b0));
    g.quad([u0, 9.8, a], [u1, 9.8, a], [u1, 9.8, b], [u0, 9.8, b], shade(SHEET, 0.55));
    for (const v of [a, b]) g.box(u0, 9.62, v - 0.08, u1, 10.02, v + 0.08, NAVY, { bottom: true });
    const top = 11.9;
    for (const v of [-W + 0.6]) {
      g.beam([u0, top, v], [u1, top, v], 0.09, NAVY);
      for (let i = 0; i < n; i++) {
        const u = u0 + i * step;
        g.beam([u, 10, v], [u + step / 2, top, v], 0.05, NAVY);
        g.beam([u + step / 2, top, v], [u + step, 10, v], 0.05, NAVY);
      }
    }
    for (let i = 0; i <= n; i++) {
      const u = u0 + i * step;
      g.beam([u, top, -W + 0.6], [u, 10, a], 0.08, NAVY);
      g.beam([u, top, -W + 0.6], [u, 10, b], 0.08, NAVY);
      g.beam([u, 10, -W + 0.6], [u, top, -W + 0.6], 0.09, NAVY);
    }
  });
  const [sx, sz] = from(o, (u0 + u1) / 2, -W - 0.2);
  signOn(
    y.solid,
    { x: sx, y: h + 11.7, z: sz, angle: o.angle + Math.PI, out: 0.1 },
    'FC SHKUPI',
    15,
    2.2,
    NAVY,
  );
};

/** The house south of that stand: four storeys, a band of windows below a flat roof that stands out. */
const lodge: Builder = (y, p) => {
  const o = turned(p, [942, -2054]);
  const h = p.low;
  const [L, W] = [o.long, o.wide];
  y.round(rect(o, -L, -W, L, W), h - 1, h + 13.6, 0, 4, BLANK, 12, shade(WALL, 1.04));
  stop(y, o, -L, -W, L, W, h - 2, h + 14);
  onWalls(y, rect(o, -L, -W, L, W), 4, (g, long, k) => {
    for (let i = 0; i < 3; i++) {
      const n = Math.floor(long / 3.2);
      for (let j = 0; j < n; j++) {
        if (hash2(j, i, k) < 0.15) continue;
        const u = -long / 2 + ((j + 0.5) * long) / n;
        const [a, b] = [h + 1 + i * 3.4, h + 2.5 + i * 3.4];
        g.box(u - 0.72, a - 0.08, -0.1, u + 0.72, b + 0.08, 0.05, SHEET, { bottom: true });
        g.box(u - 0.62, a, -0.1, u + 0.62, b, 0.08, shade(PANE, 0.75));
      }
    }
    g.box(-long / 2 + 0.5, h + 10.9, -0.1, long / 2 - 0.5, h + 12.7, 0.06, shade(PANE, 0.8), {
      bottom: true,
    });
    for (let u = -long / 2 + 0.5; u <= long / 2 - 0.4; u += 1.5)
      g.box(u - 0.05, h + 10.9, 0, u + 0.05, h + 12.7, 0.12, SHEET);
  });
  const eaves = rect(o, -L - 1, -W - 1, L + 1, W + 1);
  y.cap(eaves, h + 14, SHEET);
  y.cap(eaves, h + 13.6, shade(PLASTER, 0.7), true);
  y.round(eaves, h + 13.6, h + 14, 0, 1, BLANK, 1, PLASTER);
};

/** Across the pitch: steps of light concrete, seen only from space, so how high they are is a guess. */
const terrace: Builder = (y, p) => {
  const o = turned(p, [942, -2054]);
  const h = p.low;
  const [L, W] = [o.long, o.wide];
  stop(y, o, -L, -W, L, W, h - 2, h + 2.8);
  within(y, o, h, (g) => {
    rows(g, -L, L, -W + 0.3, W, 2.8, 0.6, 6, () => WALL);
    g.box(-L, -0.6, -W, L, 3.6, -W + 0.3, WALL);
    railing(g, -L, L, W - 0.05, 0.55, STEEL);
  });
};

/** Saraj: a long low shed beside the field, open to it behind a wall of concrete. */
const shed: Builder = (y, p) => {
  const o = turned(p, [-10244, 1920]);
  const h = p.low;
  const [L, W] = [o.long, o.wide];
  stop(y, o, -L, -W, L, W, h - 2, h + 4);
  within(y, o, h, (g) => {
    g.box(-L, -0.8, -W, L, 3.2, -W + 0.25, WALL);
    for (const u of [-L, L - 0.25]) g.box(u, -0.8, -W, u + 0.25, 3.2, W, WALL);
    g.box(-L, -0.8, W - 0.2, L, 1.9, W, CONCRETE);
    g.box(-L, -0.8, -W, L, 0.1, W, CONCRETE);
    const n = Math.round((2 * L) / 5);
    for (let i = 0; i <= n; i++) {
      const u = -L + 0.1 + ((2 * L - 0.2) * i) / n;
      g.box(u - 0.1, 0, W - 0.25, u + 0.1, 3.8, W - 0.05, STEEL);
      g.beam([u, 3.2, -W], [u, 3.8, W], 0.08, STEEL);
    }
    const [a, b] = [-W - 0.6, W + 0.9];
    const red = rgb(0x9c4a3c);
    g.quad([-L - 0.4, 4, b], [L + 0.4, 4, b], [L + 0.4, 3.3, a], [-L - 0.4, 3.3, a], red);
    g.quad(
      [-L - 0.4, 3.15, a],
      [L + 0.4, 3.15, a],
      [L + 0.4, 3.85, b],
      [-L - 0.4, 3.85, b],
      shade(SHEET, 0.6),
    );
    g.box(-L - 0.4, 3.82, b - 0.05, L + 0.4, 4.03, b + 0.05, SHEET, { bottom: true });
  });
};

/** The long stand of Boris Trajkovski, on columns, with a light roof on slanting struts. */
const boris: Builder = (y, p) => {
  const o = turned(p, [5766, -355]);
  const h = p.low;
  const [L, W] = [o.long, o.wide];
  stop(y, o, -L, -W, L, W, h - 2, h + 6);
  within(y, o, h, (g) => {
    rows(g, -L, L, -W + 0.3, W, 5, 1, 9, (i, k) => ((i + k) % 5 ? BLUE : WALL));
    g.box(-L, -0.6, -W, L, 5.9, -W + 0.3, shade(CONCRETE, 1.05));
    railing(g, -L, L, W - 0.05, 0.95, STEEL);
    const n = Math.round((L * 2) / 6);
    for (let i = 0; i <= n; i++) {
      const u = -L + (2 * L * i) / n;
      g.box(u - 0.2, -0.6, -W - 0.2, u + 0.2, 8.4, -W + 0.2, CONCRETE);
      g.beam([u, 8.3, -W], [u, 9.7, W - 0.4], 0.1, STEEL);
      g.beam([u, 6, -W + 0.1], [u, 9, 0.6], 0.08, STEEL);
      if (i < n) {
        const w = u + (2 * L) / n;
        g.beam([u, 5.9, -W], [w, 8.4, -W], 0.04, STEEL);
      }
    }
    const [e, f] = [-W - 0.8, W];
    g.quad([-L, 9.9, f], [L, 9.9, f], [L, 8.4, e], [-L, 8.4, e], shade(BLUE, 0.9));
    g.quad([-L, 8.3, e], [L, 8.3, e], [L, 9.8, f], [-L, 9.8, f], shade(SHEET, 0.7));
    g.box(-L, 9.6, f - 0.05, L, 10, f + 0.08, SHEET, { bottom: true });
  });
};

/** Behind the goal: a frame of raw concrete, with bricks between, that nobody has plastered yet. */
const frameOf: Builder = (y, p) => {
  const o = turned(p, [5766, -355]);
  const h = p.low;
  const [L, W] = [o.long, o.wide];
  stop(y, o, -L, -W, L, W, h - 2, h + 7);
  within(y, o, h, (g) => {
    const n = Math.max(2, Math.round((L * 2) / 5.2));
    const step = (L * 2) / n;
    g.box(-L, -0.6, -W + 0.9, L, 2.7, -W + 1.15, BRICK);
    // A strip of green sheet above the bricks.
    g.box(-L, 2.7, -W + 0.95, L, 3.9, -W + 1.1, rgb(0x5f7568));
    // The first floor stands out over the pavement.
    g.box(-L, 3.9, -W, L, 4.3, W - 5, CONCRETE, { bottom: true });
    g.box(-L, 4.3, -W, L, 5.3, -W + 0.22, BRICK);
    g.box(-L, 5.3, -W - 0.06, L, 5.45, -W + 0.28, SHEET, { bottom: true });
    for (let i = 0; i <= n; i++) {
      const u = -L + i * step;
      g.box(u - 0.2, -0.6, -W + 0.8, u + 0.2, 3.9, -W + 1.25, CONCRETE);
      g.beam([u, 3.1, -W + 0.9], [u, 3.95, -W + 0.1], 0.16, CONCRETE);
      g.box(u - 0.16, 4.3, -W - 0.03, u + 0.16, 5.3, -W + 0.25, CONCRETE);
      g.beam([u, 4.3, -W + 3.4], [u, 7.4, -W + 0.3], 0.2, CONCRETE);
      g.box(u - 0.2, 4.3, -W + 3.2, u + 0.2, 6.2, -W + 3.6, CONCRETE);
      if (i < n && i % 2 === 0) {
        const m = u + step / 2;
        g.box(m - 0.75, 0, -W + 0.82, m + 0.75, 2.3, -W + 0.95, SHEET);
        for (const s of [-0.36, 0.36])
          g.box(m + s - 0.3, 0.12, -W + 0.78, m + s + 0.3, 2.2, -W + 0.9, shade(SKYPANE, 1.1));
      }
    }
    // The slab with the seats lies over all of it.
    const [v0, v1] = [-W - 0.3, W];
    const [high, low] = [7.6, 1.2];
    g.quad(
      [-L, high - 0.4, v0],
      [L, high - 0.4, v0],
      [L, low - 0.4, v1],
      [-L, low - 0.4, v1],
      shade(CONCRETE, 0.6),
    );
    g.box(-L, high - 0.5, v0 - 0.1, L, high + 0.1, v0 + 0.1, CONCRETE, { bottom: true });
    const k = 12;
    for (let i = 0; i < k; i++) {
      const [v, w] = [v0 + ((v1 - v0) * i) / k, v0 + ((v1 - v0) * (i + 1)) / k];
      const [a, b] = [high - ((high - low) * i) / k, high - ((high - low) * (i + 1)) / k];
      g.quad([-L, a, w], [L, a, w], [L, a, v], [-L, a, v], shade(CONCRETE, i % 2 ? 1.02 : 0.95));
      g.quad([-L, b, w], [L, b, w], [L, a, w], [-L, a, w], shade(CONCRETE, 0.8));
      for (const s of [-1, 1]) {
        const c = shade(CONCRETE, 0.9);
        face(g, [s * L, b - 0.4, w], [s * L, a - 0.4, v], [s * L, a, v], [s * L, a, w], [s, 0, 0], c);
      }
    }
    railing(g, -L, L, v0, high + 0.1, STEEL);
  });
};

/** Gjorče Petrov: changing rooms and offices in two storeys, and the seats on their roof. */
const petrov: Builder = (y, p) => {
  const o = turned(p, [-6053, -598]);
  const h = p.low;
  const [L, W] = [o.long, o.wide];
  const large = L > 20;
  const top = large ? 5.8 : 3.4;
  stop(y, o, -L, -W, L, W, h - 2, h + top);
  within(y, o, h, (g) => {
    const c = large ? rgb(0xd9d8d4) : CONCRETE;
    rows(g, -L, L, -W + (large ? 2.4 : 1), W, top - 0.4, 0.9, large ? 10 : 7, (i, k) =>
      (i + k) % 4 ? RED : YELLOW,
    );
    g.box(-L, -0.6, -W, L, top, -W + (large ? 2.4 : 1), c, { top: CONCRETE });
    railing(g, -L, L, -W + 0.1, top, large ? rgb(0xb06058) : STEEL, 2);
    railing(g, -L, L, W - 0.05, 0.85, STEEL);
    if (!large) return;
    const n = Math.round((L * 2) / 3.4);
    const step = (L * 2) / n;
    for (let i = 0; i < n; i++) {
      const u = -L + (i + 0.5) * step;
      g.box(u - 1.35, 3.6, -W - 0.05, u + 1.35, 4.9, -W + 0.02, shade(PANE, 0.9), { bottom: true });
      for (const s of [-1.35, -0.45, 0.45, 1.35])
        g.box(u + s - 0.04, 3.6, -W - 0.1, u + s + 0.04, 4.9, -W, RAIL, { bottom: true });
      if (hash2(i, 1, 23) < 0.7)
        g.box(u - 0.9, 0.9, -W - 0.05, u + 0.9, 2.2, -W + 0.02, shade(PANE, 0.8), { bottom: true });
      else g.box(u - 0.5, 0, -W - 0.05, u + 0.5, 2.1, -W + 0.02, shade(RED, 0.8));
    }
    g.box(-L, 2.95, -W - 0.06, L, 3.15, -W, shade(c, 0.85), { bottom: true });
  });
};

/** Volkovo: a frame of steel by the road with five rows of blue seats. */
const volkovo: Builder = (y, p) => {
  const o = turned(p, [-5560, -5907]);
  const h = p.low;
  const [L, W] = [o.long, o.wide];
  stop(y, o, -L, -W, L, W, h - 2, h + 2.6);
  within(y, o, h, (g) => {
    const DARK = rgb(0x3b3a38);
    const n = Math.round((L * 2) / 2.4);
    const ROWS = 5;
    const [back, step] = [-W + 0.2, (W * 2 - 0.4) / ROWS];
    const up = (i: number): number => 2.4 - i * 0.42;
    for (let k = 0; k <= n; k++) {
      const u = -L + (2 * L * k) / n;
      g.beam([u, -0.3, back], [u, 3.5, back], 0.05, DARK);
      g.beam([u, -0.3, W - 0.2], [u, up(4), W - 0.2], 0.04, DARK);
      g.beam([u, up(0) - 0.05, back], [u, up(4) - 0.05, W - 0.2], 0.05, DARK);
      if (k < n) {
        const w = u + (2 * L) / n;
        g.beam([u, 0, back], [w, 2.2, back], 0.025, DARK);
        g.beam([u, 2.2, back], [w, 0, back], 0.025, DARK);
      }
    }
    for (const e of [2.95, 3.5]) g.beam([-L, e, back], [L, e, back], 0.03, DARK);
    for (let i = 0; i < ROWS; i++) {
      const v = back + i * step;
      g.box(-L, up(i) - 0.06, v, L, up(i), v + step, STEEL, { bottom: true });
      g.box(-L, up(i) + 0.3, v + 0.1, L, up(i) + 0.36, v + 0.48, BLUE, { bottom: true });
      g.box(-L, up(i) + 0.32, v + 0.05, L, up(i) + 0.66, v + 0.11, shade(BLUE, 1.08));
    }
  });
};

export const STADIUMS: Partial<Record<number, Builder>> = {
  120: national,
  121: cair,
  122: boris,
  123: frameOf,
  124: petrov,
  125: volkovo,
  126: lodge,
  127: terrace,
  128: shed,
};

/** Two fields that the map draws no pitch in. Their places are read off satellite pictures of 10 m, so give or take 5 m. */
const FIELDS: readonly Tile['courts'][number][] = [
  { x: 5764, z: -352, angle: 1.614, long: 52.5, wide: 30.5, sport: Sport.Football, ground: 1 },
  { x: -10244, z: 1919, angle: 1.42, long: 48, wide: 27, sport: Sport.Football, ground: 1 },
];

export function furnishStadiums(tile: Tile): void {
  for (const f of FIELDS)
    if (f.x >= tile.x0 && f.z >= tile.z0 && f.x < tile.x0 + TILE && f.z < tile.z0 + TILE)
      tile.courts.push({ ...f });
}

/** High fences of net round pitches by the street: from where to where, how high, and what they stand on. */
const NETS: readonly {
  a: readonly [number, number];
  b: readonly [number, number];
  high: number;
  foot: number;
  c: Rgb;
}[] = [
  { a: [-2928, -1170.5], b: [-2819, -1163], high: 5, foot: 0, c: rgb(0xdfe3e4) },
  { a: [3268, 2061], b: [3264, 2124], high: 4.6, foot: 0, c: rgb(0x5b544c) },
  { a: [1546, 3166], b: [1592, 3152], high: 6, foot: 2.4, c: rgb(0x6b6f70) },
];

export function putNets(tile: Tile, y: Yard): void {
  for (const { a, b, high, foot, c } of NETS) {
    const [mx, mz] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (mx < tile.x0 || mz < tile.z0 || mx >= tile.x0 + TILE || mz >= tile.z0 + TILE) continue;
    const g = y.solid;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.round(l / 2.6);
    const at = (k: number, up: number): P3 => {
      const [x, z] = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      return [x, y.lie.height(x, z) + up, z];
    };
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let k = 0; k <= n; k++) {
      g.beam(at(k, foot - 0.3), at(k, high), 0.045, c);
      if (k === n) break;
      for (let i = 0; i <= 5; i++) {
        const up = foot + 0.1 + ((high - foot - 0.1) * i) / 5;
        g.beam(at(k, up), at(k + 1, up), i % 5 ? 0.012 : 0.035, c);
      }
      for (const t of [0.25, 0.5, 0.75]) g.beam(at(k + t, foot + 0.1), at(k + t, high), 0.01, c);
      const [x, h, z] = at(k + 0.5, 0);
      if (foot) {
        const [nx, nz] = [-Math.sin(angle) * 0.14, Math.cos(angle) * 0.14];
        for (const s of [-1, 1]) {
          const q = (e: number, up: number): P3 => {
            const v = at(e, up);
            return [v[0] + nx * s, v[1], v[2] + nz * s];
          };
          face(g, q(k, -0.5), q(k + 1, -0.5), q(k + 1, foot), q(k, foot), [nx * s, 0, nz * s], CONCRETE);
        }
        const q = (e: number, s: number): P3 => {
          const v = at(e, foot);
          return [v[0] + nx * s, v[1], v[2] + nz * s];
        };
        face(g, q(k, -1), q(k + 1, -1), q(k + 1, 1), q(k, 1), [0, 1, 0], CONCRETE);
      }
      y.block(x, z, l / n / 2, 0.12, angle, h - 1, h + high, false);
    }
  }
}
