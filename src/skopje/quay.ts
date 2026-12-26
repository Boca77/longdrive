/**
 * The quay of the Vardar. Stones slope down into the water, and along them runs the lower walk. Between the bridges
 * of the centre a wall holds up the city over it, with stairs down through gaps in the balustrade; further out there
 * is grass instead of the wall. `tools/skopje/quay.py` writes down where the banks are, and all the rest is here.
 */
import { clamp, hash2, lerp } from '../core/math';
import { frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { type Bank, EDGE, FOOT, GREEN, LANDING, type Stair, TOP, WALL, WIDE } from './bank';
import { type Lie, TILE } from './lie';
import { GROWN } from './look';
import { balusters, candelabra } from './masonry';
import type { Yard } from './raise';
import { LampKind, ThingKind, type Tile } from './tile';

/** What `Tile.trees` says of trees that somebody has planted here on purpose. */
export const PLANTED = {
  Plane: 10,
  Palm: 11,
  Bush: 12,
  Blossom: 13,
  Column: 14,
  Fir: 15,
  Great: 16,
} as const;

const MASONRY = rgb(0x9a9284);
const RUBBLE = rgb(0x8d8474);
const COPING = rgb(0xd8d0c0);
const WHITE = rgb(0xf1ede3);
const SLAB = rgb(0xc3b9a6);
const GREY = rgb(0xb3ada3);
const BRICK = rgb(0xa5604a);
const PAVER = rgb(0xb79a86);
const MOSS = rgb(0x5d6244);
const GRASS: Rgb = [0, 1, 2].map((i) => {
  const [a, b] = GROWN[1]!.map((c) => rgb(c));
  return (a![i]! + b![i]!) / 2;
}) as unknown as Rgb;

/** A piece with its good side to where `out` points. */
function show(g: GeoBuilder, a: P3, b: P3, c: P3, d: P3, out: P3, low: Rgb, high = low): void {
  const [ux, uy, uz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const [vx, vy, vz] = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
  const n = (uy * vz - uz * vy) * out[0] + (uz * vx - ux * vz) * out[1] + (ux * vy - uy * vx) * out[2];
  if (n > 0) g.quad(a, b, c, d, low, high);
  else g.quad(b, a, d, c, low, high);
}

const UP: P3 = [0, 1, 0];
/** From and to where along the northern bank there are cafés. */
const CAFES = [1172, 1312] as const;
const FLOWERS = [rgb(0xc4342f), rgb(0xe9b23a), rgb(0xd8628a), rgb(0xf2ead9)] as const;

/** Stones, wall, stairs and balustrade of all that lies in a square. */
export function buildQuay(lie: Lie, tile: Tile, y: Yard): void {
  if (!lie.quay) return;
  const g = y.solid;
  const mine = (x: number, z: number): boolean =>
    x >= tile.x0 && x < tile.x0 + TILE && z >= tile.z0 && z < tile.z0 + TILE;
  lie.quay.banks.forEach((b, k) => {
    for (let i = 0; i < b.n - 1; i++) {
      if (!mine((b.x[i]! + b.x[i + 1]!) / 2, (b.z[i]! + b.z[i + 1]!) / 2)) continue;
      piece(lie, y, b, k, i);
    }
    for (const t of b.stairs) if (mine(...b.at(t.from, 0))) flight(g, y, b, t);
    if (!b.north) return;
    // Where the cafés are: white canopies on the lower walk between the park and the bridge of stone.
    for (let s = CAFES[0]; s < CAFES[1]; s += 7.4) {
      if (b.bridged(s, 5) || b.stair(s, 4) || Math.floor(s / 37) % 3 === 2) continue;
      const at = b.at(s, 6.9);
      if (mine(...at)) canopy(y, at, b.mix(b.low, s) + 0.19, Math.atan2(b.mix(b.nx, s), -b.mix(b.nz, s)), s);
    }
    // Lamps with globes like grapes, as all over the new centre.
    for (let s = 12; s < (b.n - 1) * b.step; s += 26) {
      const [x, z] = b.at(s, TOP + 1.3);
      if (b.mix(b.wall, s) < 1 || !mine(x, z) || b.bridged(s, 3) || b.stair(s, 1) || !b.toOpen(s)) continue;
      const h = b.mix(b.high, s) + 0.13;
      candelabra(g, x, h, z, WHITE);
      y.block(x, z, 0.5, 0.5, 0, h - 1, h + 4, false);
    }
  });
}

/** Four posts, a white roof coming to a point, and tables below it. */
function canopy(y: Yard, [x, z]: [number, number], h: number, angle: number, seed: number): void {
  const g = y.solid;
  g.at = frame(x, h, z, angle);
  const [u, v] = [2.9, 1.9];
  const cloth: Rgb = shade(WHITE, 1.02);
  for (const a of [-1, 1])
    for (const c of [-1, 1]) g.box(a * u - 0.06, 0, c * v - 0.06, a * u + 0.06, 2.5, c * v + 0.06, WHITE);
  const rim = (a: number, c: number, up: number): P3 => [a * (u + 0.2), up, c * (v + 0.2)];
  const ring = [rim(-1, 1, 2.5), rim(1, 1, 2.5), rim(1, -1, 2.5), rim(-1, -1, 2.5)];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % 4]!;
    g.tri(p, q, [0, 3.7, 0], shade(cloth, i % 2 ? 0.94 : 1));
    g.tri(q, p, [0, 3.68, 0], shade(cloth, 0.8));
    g.quad([p[0], 2.2, p[2]], [q[0], 2.2, q[2]], q, p, cloth);
  });
  for (const t of [-1.6, 0, 1.6]) {
    const c = shade(BRICK, 0.7 + hash2(Math.round(seed), t, 9) * 0.4);
    g.cylinder(t, 0, 0, 0.05, 0.7, 0.05, 5, GREY);
    g.cylinder(t, 0.7, 0, 0.42, 0.75, 0.42, 10, WHITE);
    for (const s of [-0.85, 0.85]) {
      g.box(t - 0.24, 0, s - 0.24, t + 0.24, 0.45, s + 0.24, c);
      g.box(t - 0.24, 0.45, s + Math.sign(s) * 0.2 - 0.04, t + 0.24, 0.95, s + Math.sign(s) * 0.2 + 0.04, c);
    }
  }
  // Flowers in boxes towards the river.
  for (const t of [-1.9, 0, 1.9]) {
    g.box(t - 0.7, 0, v + 0.1, t + 0.7, 0.42, v + 0.5, GREY);
    for (let i = 0; i < 6; i++)
      g.cylinder(
        t - 0.55 + i * 0.22,
        0.4,
        v + 0.3,
        0.13,
        0.62,
        0.05,
        5,
        FLOWERS[(i + Math.round(seed)) % 4]!,
      );
  }
  g.reset();
  y.block(x, z, 2.5, 1.2, angle, h - 1, h + 0.9, false);
}

function piece(lie: Lie, y: Yard, b: Bank, k: number, i: number): void {
  const g = y.solid;
  const [s0, s1] = [i * b.step, (i + 1) * b.step];
  const luck = (n: number): number => hash2(i, n, 40 + k);
  /** The land as it lies there, up a little. */
  const on = (s: number, d: number, up = 0): P3 => {
    const [x, z] = b.at(s, d);
    const raw = lie.land(x, z);
    return [x, lerp(raw, lie.quay!.profile(b, s, d, raw, false), b.mix(b.fade, s)) + up, z];
  };
  const flat = (s: number, e: number, d0: number, d1: number, up: number, c: Rgb): void =>
    show(g, on(s, d0, up), on(e, d0, up), on(e, d1, up), on(s, d1, up), UP, c);
  const m = (s0 + s1) / 2;
  const river: P3 = [-b.mix(b.nx, m), 0, -b.mix(b.nz, m)];
  const wall = b.mix(b.wall, m);
  // Rough stones down into the water, green where it reaches them.
  flat(s0, s1, -9.5, -4, -0.05, MOSS);
  const rows = [-4, -1.9, -0.7, 0.5, 1.5, FOOT];
  for (let r = 0; r < rows.length - 1; r++) {
    const many = r ? 6 : 1;
    for (let e = 0; e < many; e++) {
      const [p, q] = [lerp(s0, s1, e / many), lerp(s0, s1, (e + 1) / many)];
      const v = luck(r * 9 + e);
      const up = 0.03 + (r ? v * 0.03 : 0);
      const c = r < 2 ? MOSS : shade(RUBBLE, 0.95 + v * 0.42);
      show(
        g,
        on(p, rows[r]!, up),
        on(q, rows[r]!, up),
        on(q, rows[r + 1]!, up),
        on(p, rows[r + 1]!, up),
        UP,
        c,
      );
    }
  }
  flat(s0, s1, FOOT, FOOT + 0.35, 0.16, COPING);
  if (wall < 1) {
    // Grass from the lower walk up to the park.
    flat(s0, s1, FOOT + 0.3, GREEN, -0.02, SLAB);
    const d = lerp(EDGE, TOP, wall);
    const [from, to] = [lerp(GREEN, WALL, wall), Math.max(d, 13.5)];
    for (let r = 0; r < 3; r++)
      flat(
        s0,
        s1,
        lerp(from, to, r / 3),
        lerp(from, to, (r + 1) / 3),
        0.01,
        shade(GRASS, 0.92 + luck(r) * 0.16),
      );
    if (from > GREEN) flat(s0, s1, GREEN, from, 0, SLAB);
    return;
  }
  if (b.toOpen(m) === 0) {
    // Here the square itself comes down to the walk.
    flat(s0, s1, FOOT + 0.3, WALL + 0.3, -0.02, SLAB);
    return;
  }
  const high = (s: number): number => b.mix(b.high, s);
  const low = (s: number): number => b.mix(b.low, s);
  flat(s0, s1, FOOT + 0.3, WALL - WIDE - 0.01, -0.02, SLAB);
  flat(s0, s1, WALL - WIDE - 0.01, WALL, -0.02, SLAB);
  flat(s0, s1, TOP, EDGE + 0.2, -0.04, b.north ? GREY : PAVER);
  // The wall, course by course.
  const courses = Math.max(3, Math.round((high(m) - low(m)) / 0.52));
  const many = 6;
  const face = (s: number, r: number): P3 => {
    const [x, z] = b.at(s, WALL);
    const p = low(s) - 0.1;
    return [x, lerp(p, high(s) + 0.05, r / courses), z];
  };
  for (let r = 0; r < courses; r++)
    for (let e = 0; e <= many; e++) {
      const shift = r % 2 ? 0.5 : 0;
      const [p, q] = [clamp((e - shift) / many, 0, 1), clamp((e + 1 - shift) / many, 0, 1)];
      if (q - p < 0.01) continue;
      const [u, v] = [lerp(s0, s1, p), lerp(s0, s1, q)];
      const c = shade(MASONRY, (r ? 0.8 : 0.62) + luck(100 + r * 11 + e) * 0.34);
      show(g, face(u, r), face(v, r), face(v, r + 1), face(u, r + 1), river, c);
    }
  parapet(y, b, s0, s1);
  const [x, z] = b.at(m, (WALL + TOP) / 2);
  const angle = Math.atan2(b.z[i + 1]! - b.z[i]!, b.x[i + 1]! - b.x[i]!);
  y.block(
    x,
    z,
    (s1 - s0) / 2 + 0.05,
    (TOP - WALL) / 2,
    angle,
    low(m) - 1,
    Math.min(high(s0), high(s1)) - 0.25,
  );
}

/** The stretches between two places that have a balustrade: none where a bridge comes in or a stair goes down. */
export function railed(b: Bank, s0: number, s1: number): [number, number][] {
  let out: [number, number][] = [[s0, s1]];
  const cut = (a: number, e: number): void => {
    out = out.flatMap(([p, q]): [number, number][] =>
      e <= p || a >= q
        ? [[p, q]]
        : [
            [p, a],
            [e, q],
          ],
    );
    out = out.filter(([p, q]) => q - p > 0.15);
  };
  for (const [p, q] of b.bridges) cut(p, q);
  for (const t of b.stairs) cut(t.from - LANDING + 0.2, t.from);
  return out;
}

/** White balusters to the north, and brick between piers of stone before the shopping centre in the south. */
function parapet(y: Yard, b: Bank, s0: number, s1: number): void {
  const g = y.solid;
  const mid = (WALL + TOP) / 2;
  for (const [p, q] of railed(b, s0, s1)) {
    const [[ax, az], [bx, bz]] = [b.at(p, mid), b.at(q, mid)];
    const h = b.mix(b.high, (p + q) / 2);
    const tilt = Math.abs(b.mix(b.high, q) - b.mix(b.high, p)) / 2;
    const [long, angle] = [Math.hypot(bx - ax, bz - az) / 2, Math.atan2(bz - az, bx - ax)];
    const [x, z] = [(ax + bx) / 2, (az + bz) / 2];
    g.at = frame(x, h, z, angle);
    g.box(-long, -0.12 - tilt, -0.32, long, 0.2, 0.32, b.north ? COPING : shade(COPING, 0.86), {
      bottom: true,
    });
    if (b.north) {
      g.box(-long, 0.94, -0.19, long, 1.08, 0.19, WHITE, { bottom: true });
      for (const u of [-long + 0.2, 0]) g.box(u - 0.2, 0.2, -0.22, u + 0.2, 1.16, 0.22, WHITE);
    } else {
      g.box(-long, 0.2, -0.16, long, 0.86, 0.16, BRICK);
      g.box(-long, 0.86, -0.24, long, 0.98, 0.24, COPING, { bottom: true });
      for (const u of [-long + 0.28, 0.1])
        g.box(u - 0.28, 0.2, -0.26, u + 0.28, 1.1, 0.26, MASONRY, { top: COPING });
    }
    g.reset();
    y.block(x, z, long, 0.24, angle, h - 1.5, h + 1.08, false);
  }
}

/** Stairs along the foot of the wall, and what keeps people from falling off them. */
function flight(g: GeoBuilder, y: Yard, b: Bank, t: Stair): void {
  const [low, high] = [b.mix(b.low, t.to), b.mix(b.high, t.from)];
  const n = Math.round((high - low) / 0.16);
  const river: P3 = [-b.mix(b.nx, t.from), 0, -b.mix(b.nz, t.from)];
  const at = (s: number, d: number, h: number): P3 => {
    const [x, z] = b.at(s, d);
    return [x, h, z];
  };
  const [d0, d1] = [WALL - WIDE, WALL];
  const level = (p: number, q: number, h: number): void => {
    show(g, at(p, d0, h), at(q, d0, h), at(q, d1, h), at(p, d1, h), UP, COPING);
    for (const [e, c] of [[d0 - 0.02, MASONRY]] as const)
      show(g, at(p, e, low - 0.2), at(q, e, low - 0.2), at(q, e, h), at(p, e, h), river, shade(c, 0.86), c);
  };
  level(t.from - LANDING, t.from, high + 0.06);
  const back = b.at(t.from - LANDING, d0);
  const front = b.at(t.from, d0);
  const west: P3 = [back[0] - front[0], 0, back[1] - front[1]];
  const e = t.from - LANDING;
  show(
    g,
    at(e, d0, low - 0.2),
    at(e, d1, low - 0.2),
    at(e, d1, high + 0.06),
    at(e, d0, high + 0.06),
    west,
    MASONRY,
  );
  const east: P3 = [-west[0], 0, -west[2]];
  for (let i = 0; i < n; i++) {
    const [p, q] = [lerp(t.from, t.to, i / n), lerp(t.from, t.to, (i + 1) / n)];
    const h = lerp(high, low, (i + 0.5) / n) + 0.06;
    level(p, q, h);
    show(g, at(q, d0, h - 0.2), at(q, d1, h - 0.2), at(q, d1, h), at(q, d0, h), east, shade(COPING, 0.72));
  }
  // A low wall on the side of the river, stepping down with it.
  const parts = 5;
  for (let i = -1; i < parts; i++) {
    const [p, q] = i < 0 ? [t.from - LANDING, t.from] : [i, i + 1].map((v) => lerp(t.from, t.to, v / parts));
    const h = i < 0 ? high : lerp(high, low, i / parts);
    const [[ax, az], [bx, bz]] = [b.at(p!, d0), b.at(q!, d0)];
    const [x, z, long] = [(ax + bx) / 2, (az + bz) / 2, Math.hypot(bx - ax, bz - az) / 2];
    const angle = Math.atan2(bz - az, bx - ax);
    g.at = frame(x, h, z, angle);
    g.box(-long, -1.4, -0.16, long, 0.8, 0.16, MASONRY);
    g.box(-long, 0.8, -0.22, long, 0.92, 0.22, COPING, { bottom: true });
    g.reset();
    y.block(x, z, long, 0.18, angle, low - 1, h + 0.9, false);
  }
  const end = b.at(e, (d0 + d1) / 2);
  const angle = Math.atan2(front[1] - back[1], front[0] - back[0]);
  g.at = frame(end[0], high, end[1], angle);
  g.box(-0.16, -0.3, -WIDE / 2, 0.16, 0.8, WIDE / 2, MASONRY, { top: COPING });
  g.reset();
  y.block(end[0], end[1], 0.18, WIDE / 2, angle, low - 1, high + 0.9, false);
}

/** Slabs, and the balusters themselves, which only show from close by. */
export function trimQuay(lie: Lie, tile: Tile, near: (x: number, z: number) => Yard): void {
  if (!lie.quay) return;
  lie.quay.banks.forEach((b, k) => {
    for (let i = 0; i < b.n - 1; i++) {
      const [s0, s1] = [i * b.step, (i + 1) * b.step];
      const [mx, mz] = b.at((s0 + s1) / 2, 6);
      if (mx < tile.x0 || mx >= tile.x0 + TILE || mz < tile.z0 || mz >= tile.z0 + TILE) continue;
      if (b.fade[i]! < 1 || b.fade[i + 1]! < 1) continue;
      const g = near(mx, mz).solid;
      const wall = b.wall[i]! === 1 && b.wall[i + 1]! === 1 && b.toOpen((s0 + s1) / 2) > 0;
      const bands: [number, number, number, number, Rgb][] = [
        [FOOT + 0.4, b.wall[i]! === 1 ? WALL - 0.1 : GREEN - 0.05, 4, 0.208, SLAB],
      ];
      if (wall) bands.push([TOP + 0.35, EDGE - 0.05, b.north ? 4 : 8, 0.165, b.north ? GREY : PAVER]);
      for (const [d0, d1, across, up, c] of bands) {
        const along = c === PAVER ? 8 : 5;
        const list = c === SLAB ? b.low : b.high;
        for (let e = 0; e < along; e++)
          for (let r = 0; r < across; r++) {
            const [p, q] = [lerp(s0, s1, e / along) + 0.02, lerp(s0, s1, (e + 1) / along) - 0.02];
            const [u, v] = [lerp(d0, d1, r / across) + 0.02, lerp(d0, d1, (r + 1) / across) - 0.02];
            if (c === SLAB && v > WALL - WIDE - 0.2 && b.stair((p + q) / 2, 0.9)) continue;
            const at = (s: number, d: number): P3 => {
              const [x, z] = b.at(s, d);
              return [x, b.mix(list, s) + up, z];
            };
            const tone = shade(c, 0.88 + hash2(i * 8 + e, r + (c === SLAB ? 0 : 40), 70 + k) * 0.22);
            show(g, at(p, u), at(q, u), at(q, v), at(p, v), UP, tone);
          }
      }
      if (!wall || !b.north) continue;
      for (const [p, q] of railed(b, s0, s1)) {
        const [[ax, az], [bx, bz]] = [b.at(p, (WALL + TOP) / 2), b.at(q, (WALL + TOP) / 2)];
        const long = Math.hypot(bx - ax, bz - az) / 2;
        g.at = frame((ax + bx) / 2, b.mix(b.high, (p + q) / 2), (az + bz) / 2, Math.atan2(bz - az, bx - ax));
        balusters(g, -long + 0.4, long, 0, 0.1, WHITE, 0.95);
        g.reset();
      }
    }
  });
}

/** Puts out benches and lamps, and plants trees. Done before anything is made of the square. */
export function furnishQuay(lie: Lie, tile: Tile): void {
  if (!lie.quay) return;
  const mine = ([x, z]: readonly [number, number]): boolean =>
    x >= tile.x0 && x < tile.x0 + TILE && z >= tile.z0 && z < tile.z0 + TILE;
  for (const b of lie.quay.banks) {
    const long = (b.n - 1) * b.step;
    /** Every so many metres, but not under bridges or on stairs. */
    const row = (
      from: number,
      step: number,
      d: number,
      where: 'wall' | 'green' | 'all',
      put: (x: number, z: number, toRiver: number, s: number) => void,
    ): void => {
      for (let s = from; s < long; s += step) {
        if (b.mix(b.fade, s) < 1 || b.bridged(s, 2.5)) continue;
        const wall = b.mix(b.wall, s);
        if ((where === 'wall' && wall < 1) || (where === 'green' && wall > 0)) continue;
        if (where === 'wall' && b.toOpen(s) < 2) continue;
        if (wall === 1 && d > WALL - WIDE - 0.6 && d < TOP + 1.6 && b.stair(s, 1.5)) continue;
        const at = b.at(s, d);
        if (mine(at)) put(...at, Math.atan2(-b.mix(b.nz, s), -b.mix(b.nx, s)), s);
      }
    };
    const thing = (kind: number, turn: number) => (x: number, z: number, a: number) =>
      tile.things.push({ x, z, kind, angle: a + turn, r: 0.5 });
    row(9, 23, FOOT + 0.75, 'all', (x, z, a) =>
      tile.lamps.push({ x, z, angle: a + Math.PI, kind: LampKind.Bell }),
    );
    row(18, 23, WALL - 0.55, 'wall', thing(ThingKind.Bench, -Math.PI / 2));
    row(18, 46, GREEN - 0.6, 'green', thing(ThingKind.Bench, -Math.PI / 2));
    row(20.2, 46, WALL - 0.4, 'wall', thing(ThingKind.Bin, 0));
    if (b.north) {
      row(25, 13, EDGE - 1, 'wall', thing(ThingKind.Bench, -Math.PI / 2));
      row(25, 26, TOP + 1.3, 'wall', (x, z, _, s) =>
        tile.trees.push(
          s > CAFES[0] && s < CAFES[1]
            ? { x, z, kind: PLANTED.Palm, size: 0.42 }
            : { x, z, kind: PLANTED.Bush, size: 0.09 },
        ),
      );
    } else {
      // The planes before the shopping centre, in two rows with benches between them.
      row(4, 8.2, TOP + 1.7, 'wall', (x, z, _, s) =>
        tile.trees.push({ x, z, kind: PLANTED.Plane, size: 0.78 + 0.16 * hash2(Math.round(s), 1, 5) }),
      );
      row(8, 8.2, EDGE + 1.6, 'wall', (x, z, _, s) =>
        tile.trees.push({ x, z, kind: PLANTED.Plane, size: 0.74 + 0.16 * hash2(Math.round(s), 2, 5) }),
      );
      row(16, 16.4, TOP + 3.9, 'wall', thing(ThingKind.Bench, -Math.PI / 2));
      row(17, 26, TOP + 0.9, 'wall', (x, z, a) =>
        tile.lamps.push({ x, z, angle: a + Math.PI, kind: LampKind.Bell }),
      );
    }
    row(12, 17, 9.8, 'green', (x, z, _, s) => {
      const l = hash2(Math.round(s), 3, 5);
      if (l < 0.75) tile.trees.push({ x, z, kind: PLANTED.Plane, size: 0.5 + 0.6 * l });
    });
  }
}
