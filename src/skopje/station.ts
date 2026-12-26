/**
 * The railway station of Skopje, as Kenzo Tange thought of it after the earthquake: a viaduct through the city on heavy
 * pillars, five long platforms on top of it under vaults of concrete, and all the buses down below.
 */
import { frame, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';
import { Lay, type Lie, TILE } from './lie';
import type { Builder } from './masonry';
import { railing } from './railings';
import type { Yard } from './raise';
import { type Face, signOn } from './signs';
import type { Tile } from './tile';
import { along, type Band, type Viaduct } from './viaduct';

const CONCRETE = rgb(0xb9b2a5);
const PALE = rgb(0xcac3b5);
const DARK = rgb(0x6f6a62);
const BED = rgb(0x968b80);
const FLAGS = rgb(0xc4beb2);
const GLASS = rgb(0x5f7f8c);
const FRAME = rgb(0x3b4147);
const YELLOW = rgb(0xe9c044);
const WHITE = rgb(0xf2f0ea);
const BLUE = rgb(0x1f4f8f);
const RED = rgb(0xc22c2a);
const STEEL = rgb(0x9aa0a4);
const RUBBER = rgb(0x24262a);

/** How thick the viaduct is. */
const DEEP = 1.5;
/** Metres from one row of pillars to the next. */
const ROW = 16;
/** Bays of the platforms, ten metres each, that have no roof at either end. */
const BARE = 6;
/** The hall across the tracks: where its middle is, which way it looks, and half of what it measures. */
const HALL = { x: 1048, z: 679, angle: Math.atan2(58, 70), long: 46, wide: 19 };

const point = (b: Band, i: number, lat: number, up = 0): P3 => [
  b.x[i]! + b.ax[i]! * lat,
  b.y[i]! + up,
  b.z[i]! + b.az[i]! * lat,
];

/** Somewhere along a band, with the direction it runs in. */
function spot(b: Band, s: number, lat: number): { x: number; y: number; z: number; angle: number } {
  let i = 0;
  while (i < b.n - 2 && b.s[i + 1]! < s) i++;
  const t = (s - b.s[i]!) / (b.s[i + 1]! - b.s[i]! || 1);
  const mix = (l: Float32Array): number => l[i]! + (l[i + 1]! - l[i]!) * t;
  const [ax, az] = [mix(b.ax), mix(b.az)];
  return { x: mix(b.x) + ax * lat, y: mix(b.y), z: mix(b.z) + az * lat, angle: Math.atan2(-ax, az) };
}

/** Writes on a board that looks the way of the angle. */
const letters = (g: GeoBuilder, at: Face, text: string, wide: number, high: number, c: Rgb): number =>
  signOn(g, { ...at, angle: at.angle - Math.PI / 2 }, text, wide, high, c);

type On = (x: number, z: number) => number;
type Inside = (x: number, z: number) => boolean;

const within =
  (tile: Tile): Inside =>
  (x, z) =>
    x >= tile.x0 && x < tile.x0 + TILE && z >= tile.z0 && z < tile.z0 + TILE;

/** All that is seen of it from far away. */
export function putStation(lie: Lie, tile: Tile, y: Yard, on: On): void {
  const v = lie.viaduct;
  if (!v?.meets(tile.x0, tile.z0, TILE)) return;
  const mine = within(tile);
  slab(v, y, mine, lie);
  pillars(v, y, mine, lie, on);
  v.platforms.forEach((b) => platform(b, y, mine));
  if (mine(HALL.x, HALL.z)) roof(v, y);
  for (const t of TRAINS) train(v, y, t, mine);
  buses(v, y, mine, lie, on);
}

/** What only shows close by. */
export function trimStation(
  lie: Lie,
  tile: Tile,
  near: (x: number, z: number) => Pick<Yard, 'solid' | 'hard'>,
): void {
  const v = lie.viaduct;
  if (!v?.meets(tile.x0, tile.z0, TILE)) return;
  const mine = within(tile);
  v.platforms.forEach((b, k) => furnish(b, k, (x, z) => near(x, z).solid, mine));
  // Masts and the wires' beams over the tracks, where there is no roof.
  const { top } = v;
  for (let s = 20; s < top.s[top.n - 1]! - 10; s += 48) {
    const p = spot(top, s, 0);
    const half = along(top, p.x, p.z, 1)?.half ?? 5;
    if (!mine(p.x, p.z) || half > 24) continue;
    const g = near(p.x, p.z).solid;
    g.at = frame(p.x, p.y, p.z, p.angle);
    for (const e of [-1, 1])
      g.box(-0.14, 0, e * (half - 0.5) - 0.14, 0.14, 7.6, e * (half - 0.5) + 0.14, STEEL);
    for (const h of [6.5, 7.3]) g.beam([0, h, -half + 0.5], [0, h, half - 0.5], 0.07, STEEL);
    g.reset();
  }
}

/** The bed of the tracks, its edges, and the wall along them. */
function slab(v: Viaduct, y: Yard, mine: Inside, lie: Lie): void {
  const { top } = v;
  const g = y.solid;
  for (let i = 0; i < top.n - 1; i++) {
    const j = i + 1;
    if (!mine((top.x[i]! + top.x[j]!) / 2, (top.z[i]! + top.z[j]!) / 2)) continue;
    const [h, k] = [top.half[i]!, top.half[j]!];
    g.quad(point(top, i, -h), point(top, i, h), point(top, j, k), point(top, j, -k), BED);
    g.quad(
      point(top, i, h, -DEEP),
      point(top, i, -h, -DEEP),
      point(top, j, -k, -DEEP),
      point(top, j, k, -DEEP),
      DARK,
    );
    for (const e of [-1, 1]) {
      const [a, b, ha, hb] = e > 0 ? [j, i, k, h] : [i, j, h, k];
      const face = (out: number, d0: number, d1: number, c: Rgb, low = c): void =>
        g.quad(
          point(top, b, e * (hb + out), d0),
          point(top, a, e * (ha + out), d0),
          point(top, a, e * (ha + out), d1),
          point(top, b, e * (hb + out), d1),
          low,
          c,
        );
      const lid = (from: number, to: number, d: number, c: Rgb): void => {
        const [p, q] = e > 0 ? [from, to] : [to, from];
        const [l, r, hl, hr] = [i, j, h, k];
        g.quad(
          point(top, l, e * (hl + p), d),
          point(top, l, e * (hl + q), d),
          point(top, r, e * (hr + q), d),
          point(top, r, e * (hr + p), d),
          c,
        );
      };
      // Where it is low there is a wall down to the ground, as at both of its ends.
      const deep = (n: number, m: number): number => {
        const [x, yy, z] = point(top, n, e * m);
        const low = lie.height(x, z);
        return yy - low < 2.6 ? low - yy - 0.5 : -DEEP;
      };
      g.quad(
        point(top, b, e * hb, deep(b, hb)),
        point(top, a, e * ha, deep(a, ha)),
        point(top, a, e * ha, -0.35),
        point(top, b, e * hb, -0.35),
        shade(CONCRETE, 0.8),
        shade(CONCRETE, 0.92),
      );
      // A thick lip that stands out, with the wall for whoever walks along the tracks on it.
      face(0.55, -0.5, 0.95, PALE, CONCRETE);
      g.quad(
        point(top, a, e * (ha + 0.55), -0.5),
        point(top, b, e * (hb + 0.55), -0.5),
        point(top, b, e * hb, -0.5),
        point(top, a, e * ha, -0.5),
        DARK,
      );
      lid(0.25, 0.55, 0.95, shade(PALE, 1.06));
      g.quad(
        point(top, a, e * (ha + 0.25), 0),
        point(top, b, e * (hb + 0.25), 0),
        point(top, b, e * (hb + 0.25), 0.95),
        point(top, a, e * (ha + 0.25), 0.95),
        CONCRETE,
      );
      lid(0, 0.25, 0.01, BED);
      const [p, q] = [point(top, i, e * (h + 0.4), 0.95), point(top, j, e * (k + 0.4), 0.95)];
      railing('steel', [p[0], p[1] - 0.55, p[2]], [q[0], q[1] - 0.55, q[2]], g, null);
      y.block(
        (p[0] + q[0]) / 2,
        (p[2] + q[2]) / 2,
        Math.hypot(q[0] - p[0], q[2] - p[2]) / 2 + 0.05,
        0.2,
        Math.atan2(q[2] - p[2], q[0] - p[0]),
        p[1] - 2.4,
        p[1] + 0.4,
        false,
      );
    }
  }
}

/** Beams right across it, and pillars under them wherever no street is in the way. */
function pillars(v: Viaduct, y: Yard, mine: Inside, lie: Lie, on: On): void {
  const { top } = v;
  const g = y.solid;
  for (let s = ROW / 2; s < top.s[top.n - 1]!; s += ROW) {
    const m = spot(top, s, 0);
    const half = (along(top, m.x, m.z, 1)?.half ?? 5) - 0.4;
    if (m.y - DEEP - lie.height(m.x, m.z) < 1.2) continue;
    if (mine(m.x, m.z)) {
      g.at = frame(m.x, m.y - DEEP, m.z, m.angle);
      g.box(-0.7, -1, -half, 0.7, 0, half, shade(CONCRETE, 0.86), { bottom: true });
      g.reset();
    }
    const n = Math.max(1, Math.round((half * 2) / 10));
    for (let k = 0; k <= n; k++) {
      const p = spot(top, s, (half - 0.9) * ((k / n) * 2 - 1));
      if (!mine(p.x, p.z)) continue;
      const [cos, sin] = [Math.cos(p.angle), Math.sin(p.angle)];
      const clear = [-1.4, 0, 1.4].every((a) =>
        [-1.4, 0, 1.4].every((b) => {
          const lay = on(p.x + cos * a - sin * b, p.z + sin * a + cos * b);
          return lay !== Lay.Road && lay !== Lay.Water;
        }),
      );
      if (!clear) continue;
      const low = lie.height(p.x, p.z);
      const high = p.y - DEEP - 1 - low;
      g.at = frame(p.x, low, p.z, p.angle);
      g.box(-0.55, -1, -0.75, 0.55, high, 0.75, CONCRETE, { base: shade(CONCRETE, 0.78) });
      // It spreads towards the beam it carries.
      for (const e of [-1, 1]) {
        g.quad(
          [e * 0.56, high - 1.3, e * 0.75],
          [e * 0.56, high - 1.3, -e * 0.75],
          [e * 0.56, high, -e * 1.6],
          [e * 0.56, high, e * 1.6],
          shade(CONCRETE, 0.94),
        );
        g.quad(
          [-e * 0.56, high - 1.3, e * 0.75],
          [e * 0.56, high - 1.3, e * 0.75],
          [e * 0.56, high, e * 1.6],
          [-e * 0.56, high, e * 1.6],
          shade(CONCRETE, 0.8),
        );
        g.quad(
          [-0.56, high, Math.max(e * 0.75, e * 1.6)],
          [0.56, high, Math.max(e * 0.75, e * 1.6)],
          [0.56, high, Math.min(e * 0.75, e * 1.6)],
          [-0.56, high, Math.min(e * 0.75, e * 1.6)],
          CONCRETE,
        );
      }
      g.reset();
      y.block(p.x, p.z, 0.6, 0.8, p.angle, low - 2, low + high);
    }
  }
}

/** Half the width of the roof over a platform. */
const spread = (b: Band, i: number): number => b.half[i]! + 1;
const covered = (b: Band, i: number): boolean => i >= BARE && i < b.n - 1 - BARE;

function platform(b: Band, y: Yard, mine: Inside): void {
  const g = y.solid;
  for (let i = 0; i < b.n - 1; i++) {
    const j = i + 1;
    if (!mine((b.x[i]! + b.x[j]!) / 2, (b.z[i]! + b.z[j]!) / 2)) continue;
    const [h, k] = [b.half[i]!, b.half[j]!];
    g.quad(point(b, i, -h), point(b, i, h), point(b, j, k), point(b, j, -k), FLAGS);
    for (const e of [-1, 1]) {
      const [p, q, hp, hq] = e > 0 ? [j, i, k, h] : [i, j, h, k];
      g.quad(
        point(b, q, e * hq, -0.7),
        point(b, p, e * hp, -0.7),
        point(b, p, e * hp),
        point(b, q, e * hq),
        CONCRETE,
      );
      const [l, m] = e > 0 ? [0.95, 0.75] : [0.75, 0.95];
      g.quad(
        point(b, i, e * h - l, 0.012),
        point(b, i, e * h - m, 0.012),
        point(b, j, e * k - m, 0.012),
        point(b, j, e * k - l, 0.012),
        YELLOW,
      );
    }
    if (covered(b, i)) vault(g, b, i);
  }
  for (const [i, e] of [
    [0, -1],
    [b.n - 1, 1],
  ] as const) {
    if (!mine(b.x[i]!, b.z[i]!)) continue;
    const h = b.half[i]! * e;
    g.quad(point(b, i, -h, -0.7), point(b, i, h, -0.7), point(b, i, h), point(b, i, -h), CONCRETE);
  }
}

/** One bay of the roof: a vault of concrete on two arms, and a strip of glass up to the next. */
function vault(g: GeoBuilder, b: Band, i: number): void {
  const j = i + 1;
  const n = 8;
  const long = b.s[j]! - b.s[i]!;
  /** On the vault: so far through the bay, and from one side of it to the other. */
  const at = (t: number, u: number, r: number): P3 => {
    const a = Math.PI * (1 - u);
    const [p, q] = [point(b, i, spread(b, i) * Math.cos(a) * r), point(b, j, spread(b, j) * Math.cos(a) * r)];
    const up = 4.5 + Math.sin(a) * 2.9 * r;
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + up, p[2] + (q[2] - p[2]) * t];
  };
  const piece = (t0: number, t1: number, r: number, c: Rgb, below: Rgb): void => {
    for (let k = 0; k < n; k++) {
      const [u, w] = [k / n, (k + 1) / n];
      g.quad(at(t0, u, r), at(t0, w, r), at(t1, w, r), at(t1, u, r), c);
      g.quad(at(t0, w, r - 0.05), at(t0, u, r - 0.05), at(t1, u, r - 0.05), at(t1, w, r - 0.05), below);
    }
  };
  piece(0, 0.86, 1, shade(PALE, 1.02), shade(PALE, 0.8));
  piece(0.86, 1, 0.94, GLASS, shade(GLASS, 0.9));
  // The rims, thick enough to be seen from the street.
  for (const e of [-1, 1]) {
    const [p, q] = e > 0 ? [j, i] : [i, j];
    const rim = (m: number, up: number): P3 => point(b, m, e * (spread(b, m) + 0.02), up);
    g.quad(rim(q, 4.05), rim(p, 4.05), rim(p, 4.7), rim(q, 4.7), CONCRETE, PALE);
  }
  // Seen from the end of the platform it is a wall of glass under the arch.
  if (!covered(b, i - 1) || !covered(b, j)) {
    const [t, e] = covered(b, i - 1) ? [1, 1] : [0, -1];
    const foot = (u: number): P3 => {
      const p = at(t, u, 1);
      return [p[0], point(b, t ? j : i, 0)[1] + 4.5, p[2]];
    };
    for (let k = 0; k < n; k++) {
      const [u, w] = e > 0 ? [(k + 1) / n, k / n] : [k / n, (k + 1) / n];
      for (const [a, c] of [
        [u, w],
        [w, u],
      ] as const)
        g.quad(foot(a), foot(c), at(t, c, 0.99), at(t, a, 0.99), shade(GLASS, 0.85), GLASS);
    }
  }
  const p = spot(b, b.s[i]! + long * 0.43, 0);
  const half = spread(b, i);
  g.at = frame(p.x, p.y, p.z, p.angle);
  g.box(-0.6, 0, -0.32, 0.6, 5.2, 0.32, CONCRETE);
  for (const e of [-1, 1]) {
    g.beam([0, 3.4, e * 0.2], [0, 4.4, e * (half - 0.25)], 0.2, CONCRETE);
    g.beam([0, 5, e * 0.2], [0, 6.7, e * half * 0.5], 0.16, CONCRETE);
  }
  g.reset();
}

/** Benches, boards with the name of the city, lamps, and the stairs down to the hall. */
function furnish(b: Band, k: number, near: (x: number, z: number) => GeoBuilder, mine: Inside): void {
  for (let i = 1; i < b.n - 1; i++) {
    const p = spot(b, (b.s[i]! + b.s[i + 1]!) / 2 + 2.2, 0);
    if (!mine(p.x, p.z)) continue;
    const g = near(p.x, p.z);
    const face = (angle: number, out: number): Face => ({ ...p, angle, out });
    g.at = frame(p.x, p.y, p.z, p.angle);
    if (!covered(b, i)) {
      // Beyond the roof there are lamps on posts.
      if (i % 2) {
        g.cylinder(0, 0, 0, 0.09, 5.2, 0.06, 7, STEEL, { cap: false });
        for (const e of [-1, 1])
          g.box(-0.15, 5.15, Math.min(0, e * 1.5), 0.15, 5.27, Math.max(0, e * 1.5), STEEL, { bottom: true });
      }
      g.reset();
      continue;
    }
    if (i % 4 === 1 && Math.hypot(p.x - HALL.x, p.z - HALL.z) < 110) {
      // Stairs: a well with glass about it, and dark inside.
      g.box(-3.2, 0.01, -1.5, 3.2, 0.03, 1.5, rgb(0x1f2225));
      for (const e of [-1, 1])
        g.box(-3.3, 0, e * 1.5 - 0.06, 3.3, 1.15, e * 1.5 + 0.06, GLASS, { top: STEEL });
      g.box(3.2, 0, -1.5, 3.32, 1.15, 1.5, GLASS, { top: STEEL });
      g.box(-3.4, 2.7, -0.7, -3.2, 3.2, 0.7, BLUE, { bottom: true });
      g.beam([-3.3, 1.1, 0], [-3.3, 2.7, 0], 0.05, STEEL);
      g.reset();
      continue;
    }
    for (const e of [-1, 1]) {
      const v = e * 1.15;
      g.box(-1.1, 0.42, v - 0.24, 1.1, 0.5, v + 0.24, rgb(0x9a6a3f), { bottom: true });
      g.box(-1.1, 0.5, v - e * 0.26 - 0.03, 1.1, 0.95, v - e * 0.26 + 0.03, rgb(0x9a6a3f), { bottom: true });
      for (const u of [-0.9, 0.9]) g.box(u - 0.04, 0, v - 0.2, u + 0.04, 0.42, v + 0.2, FRAME);
    }
    g.glow = 0.9;
    for (const e of [-1, 1]) g.box(-1.6, 4.28, e * 3 - 0.1, 1.6, 4.36, e * 3 + 0.1, WHITE, { bottom: true });
    g.glow = 0;
    if (i % 3 === 0) {
      g.box(-1.9, 2.75, -0.07, 1.9, 3.5, 0.07, BLUE, { bottom: true });
      for (const u of [-1.6, 1.6]) g.beam([u, 3.5, 0], [u, 4.6, 0], 0.03, STEEL);
      g.reset();
      for (const e of [-1, 1])
        letters(g, { ...face(p.angle + (e * Math.PI) / 2, 0.09), y: p.y + 2.8 }, 'СКОПЈЕ', 3.2, 0.62, WHITE);
    } else if (i % 3 === 1) {
      g.box(-0.05, 2.9, -1.1, 0.05, 3.5, 1.1, FRAME, { bottom: true });
      g.beam([0, 3.5, 0], [0, 4.8, 0], 0.04, STEEL);
      g.reset();
      for (const e of [0, Math.PI])
        letters(g, { ...face(p.angle + e, 0.07), y: p.y + 2.94 }, `ПЕРОН ${k + 1}`, 1.9, 0.5, YELLOW);
    }
    g.reset();
  }
}

/** The roof across all the tracks, on pillars of its own, and what is written on it. */
function roof(v: Viaduct, y: Yard): void {
  const g = y.solid;
  const { x, z, angle, long, wide } = HALL;
  const deck = v.find(x, z)?.y ?? 0;
  const [lo, hi] = [9.4, 13.2];
  g.at = frame(x, deck, z, angle);
  // Its two ends are round, like all that Tange drew here.
  const [r, n] = [(hi - lo) / 2, 8];
  const ring: [number, number][] = [];
  for (let k = 0; k <= n; k++) {
    const a = -Math.PI / 2 + (Math.PI * k) / n;
    ring.push([long - r + Math.cos(a) * r * 1.6, lo + r + Math.sin(a) * r]);
  }
  const outline = [...ring, ...ring.map(([u, h]) => [-u, h] as [number, number]).reverse()];
  outline.forEach(([u0, h0], k) => {
    const [u1, h1] = outline[(k + 1) % outline.length]!;
    g.quad(
      [u0, h0, wide],
      [u0, h0, -wide],
      [u1, h1, -wide],
      [u1, h1, wide],
      h0 + h1 < 2 * (lo + 0.3) ? shade(CONCRETE, 0.8) : PALE,
    );
    for (const e of [-1, 1]) {
      const a: P3 = [u0, h0, e * wide];
      const b: P3 = [u1, h1, e * wide];
      g.tri(e > 0 ? a : b, e > 0 ? b : a, [0, lo + r, e * wide], CONCRETE);
    }
  });
  // A row of windows along each side, with a rib between every two.
  for (const e of [-1, 1]) {
    const w = e * wide;
    const m = 26;
    for (let k = 0; k < m; k++) {
      const [a, b] = [
        -long + 3 + ((2 * long - 6) * k) / m,
        -long + 3 + ((2 * long - 6) * (k + 1)) / m - 0.55,
      ];
      g.box(a, lo + 1.1, Math.min(w, w + e * 0.1), b, hi - 1, Math.max(w, w + e * 0.1), GLASS, {
        base: shade(GLASS, 0.7),
      });
      g.box(b, lo + 0.4, Math.min(w, w + e * 0.45), b + 0.55, hi - 0.4, Math.max(w, w + e * 0.45), PALE, {
        bottom: true,
      });
    }
  }
  for (let u = -long + 6; u <= long - 5; u += (2 * long - 12) / 5)
    for (const e of [-1, 1]) {
      g.box(u - 0.6, 0, e * (wide - 3) - 1, u + 0.6, lo, e * (wide - 3) + 1, CONCRETE);
    }
  // Daylight from above.
  for (let u = -long + 9; u < long - 8; u += 9)
    g.box(u, hi, -wide + 4, u + 5, hi + 1, wide - 4, GLASS, { top: shade(GLASS, 1.15) });
  g.reset();
  for (const e of [-1, 1]) {
    // On both ends, towards the streets.
    const a = angle + (e < 0 ? Math.PI : 0);
    const at = { x: x + Math.cos(a) * (long + 1.3), z: z + Math.sin(a) * (long + 1.3), angle: a };
    g.at = frame(at.x, deck, at.z, a - Math.PI / 2);
    g.box(-9.5, lo + 0.75, -0.25, 9.5, hi - 0.75, 0.25, BLUE, { bottom: true });
    g.reset();
    letters(g, { ...at, y: deck + lo + 0.95, out: 0.3 }, 'СКОПЈЕ', 17, 1.9, WHITE);
  }
}

interface Train {
  /** The platform it stands at, the side of that, and the bay its front is in. */
  at: number;
  side: 1 | -1;
  from: number;
  cars: number;
  coat: Rgb;
  stripe: Rgb;
  engine: boolean;
}
const TRAINS: readonly Train[] = [
  { at: 1, side: 1, from: 12, cars: 3, coat: RED, stripe: YELLOW, engine: false },
  { at: 3, side: -1, from: 8, cars: 5, coat: rgb(0x3f5f86), stripe: WHITE, engine: true },
  { at: 0, side: -1, from: 22, cars: 3, coat: RED, stripe: YELLOW, engine: false },
];
const CAR = 23.6;

/** A train at its platform, car after car. */
function train(v: Viaduct, y: Yard, t: Train, mine: Inside): void {
  const b = v.platforms[t.at];
  if (!b) return;
  const g = y.solid;
  for (let c = 0; c < t.cars; c++) {
    const s = b.s[t.from]! + c * (CAR + 0.7);
    if (s + CAR > b.s[b.n - 1]!) return;
    const side = (at: number): number => {
      const p = spot(b, at, 0);
      return t.side * ((along(b, p.x, p.z, 1)?.half ?? 6) + 1.85);
    };
    const [p, q] = [spot(b, s, side(s)), spot(b, s + CAR, side(s + CAR))];
    const [x, z] = [(p.x + q.x) / 2, (p.z + q.z) / 2];
    if (!mine(x, z)) continue;
    const angle = Math.atan2(q.z - p.z, q.x - p.x);
    const floor = (p.y + q.y) / 2 - 0.45;
    const engine = t.engine && c === 0;
    const l = CAR / 2 - (engine ? 3.4 : 0);
    const coat = engine ? RED : t.coat;
    g.at = frame(x, floor, z, angle);
    g.box(-l + 0.4, 0.45, -1.2, l - 0.4, 1, 1.2, FRAME, { bottom: true });
    for (const u of [-l + 3, l - 3])
      for (const w of [-1.1, 1.1]) g.box(u + w - 0.42, 0.05, -1, u + w + 0.42, 0.9, 1, RUBBER);
    // Rounded at the shoulders.
    const nose = !t.engine && (c === 0 || c === t.cars - 1) ? (c === 0 ? -1 : 1) : 0;
    const ends = (e: number, h: number): number => e * l - (nose === e ? e * Math.max(0, h - 1.4) * 0.62 : 0);
    const ring: [number, number, Rgb][] = [
      [1.42, 0.95, coat],
      [1.45, 1.95, coat],
      [1.45, 2.1, t.stripe],
      [1.42, 3.4, coat],
      [1.05, 3.85, shade(STEEL, 0.9)],
      [0, 4, shade(STEEL, 0.9)],
    ];
    for (const e of [-1, 1])
      for (let k = 0; k + 1 < ring.length; k++) {
        const [w0, h0] = ring[k]!;
        const [w1, h1, c1] = ring[k + 1]!;
        const at = (end: number, w: number, h: number): P3 => [ends(end, h), h, e * w];
        g.quad(at(-e, w0, h0), at(e, w0, h0), at(e, w1, h1), at(-e, w1, h1), c1);
        // The front and the back.
        const f = (w: number, h: number, u: number): P3 => [ends(e, h), h, u * w];
        g.quad(f(w0, h0, e), f(w0, h0, -e), f(w1, h1, -e), f(w1, h1, e), nose === e && k === 2 ? RUBBER : c1);
      }
    for (const e of [-1, 1]) {
      const m = engine ? 4 : 9;
      for (let k = 0; k < m; k++) {
        const door = !engine && (k === 2 || k === 6);
        const u = -l + 1.6 + ((2 * l - 3.2) * (k + 0.5)) / m;
        const w = door ? 0.65 : ((2 * l - 3.2) / m) * 0.42;
        const [y0, y1] = door ? [1, 3.1] : [2.2, 3.1];
        g.box(
          u - w,
          y0,
          Math.min(0, e * 1.47),
          u + w,
          y1,
          Math.max(0, e * 1.47),
          door ? shade(t.stripe, 0.95) : RUBBER,
        );
        if (door)
          g.box(u - w + 0.15, 1.9, Math.min(0, e * 1.49), u + w - 0.15, 2.95, Math.max(0, e * 1.49), RUBBER);
      }
    }
    if (engine || nose === -1) {
      // What it takes its current with.
      g.beam([0, 4, 0], [1.1, 4.7, 0], 0.05, FRAME);
      g.beam([1.1, 4.7, 0], [0, 5.35, 0], 0.05, FRAME);
      g.beam([0, 5.35, -0.8], [0, 5.35, 0.8], 0.05, FRAME);
    }
    g.reset();
    y.block(x, z, l, 1.45, angle, floor, floor + 4);
  }
}

/** Stands for the long-distance buses on one side of the hall, and for those of the city on the other. */
function buses(v: Viaduct, y: Yard, mine: Inside, lie: Lie, on: On): void {
  const { top } = v;
  const hall = v.find(HALL.x, HALL.z);
  if (!hall) return;
  const coats = [WHITE, rgb(0xd8d3c6), rgb(0x2f6f9f), WHITE, rgb(0xb93a32), rgb(0xe0b23c)];
  let k = 0;
  for (const [from, to, city] of [
    [-150, -34, false],
    [34, 120, true],
  ] as const)
    for (let row = Math.ceil((hall.s + from) / ROW); row * ROW < hall.s + to; row++)
      for (const lat of [-30, -10, 12, 32]) {
        const p = spot(top, row * ROW, lat);
        const half = along(top, p.x, p.z, 1)?.half ?? 0;
        if (!mine(p.x, p.z) || Math.abs(lat) + 9 > half) continue;
        const [cos, sin] = [Math.cos(p.angle), Math.sin(p.angle)];
        const free = [-3, 0, 3].every((a) =>
          [-7, -3, 0, 3, 7].every((c) => {
            const lay = on(p.x + cos * a - sin * c, p.z + sin * a + cos * c);
            return lay === Lay.Lot || lay === Lay.None || lay === Lay.Plaza;
          }),
        );
        if (!free || inHall(p.x, p.z, 9)) continue;
        k++;
        const low = lie.height(p.x, p.z) + 0.05;
        // A strip of pavement between the stands, with a number on a post.
        const g = y.solid;
        g.at = frame(p.x, low, p.z, p.angle);
        g.box(-3.6, -0.3, -6, -1.9, 0.14, 6, FLAGS);
        g.beam([-2.7, 0.1, 5.4], [-2.7, 2.9, 5.4], 0.05, STEEL);
        g.box(-3.1, 2.3, 5.34, -2.3, 2.95, 5.46, BLUE, { bottom: true });
        g.reset();
        const sign = { x: p.x + cos * -2.7 - sin * 5.4, z: p.z + sin * -2.7 + cos * 5.4 };
        letters(
          g,
          { ...sign, y: low + 2.38, angle: p.angle + Math.PI / 2, out: 0.08 },
          `${k}`,
          0.6,
          0.5,
          WHITE,
        );
        if (k % 5 === 4) continue;
        coach(
          g,
          p.x + cos * 0.2,
          low,
          p.z + sin * 0.2,
          p.angle + Math.PI / 2,
          city ? RED : coats[k % coats.length]!,
          city,
        );
        y.block(p.x + cos * 0.2, p.z + sin * 0.2, 1.28, 5.9, p.angle, low, low + (city ? 4.3 : 3.4));
      }
}

const inHall = (x: number, z: number, pad: number): boolean => {
  const [dx, dz] = [x - HALL.x, z - HALL.z];
  const [cos, sin] = [Math.cos(HALL.angle), Math.sin(HALL.angle)];
  return Math.abs(dx * cos + dz * sin) < HALL.long + pad && Math.abs(dz * cos - dx * sin) < HALL.wide + pad;
};

/** A bus that looks along the angle. Those of the city have an upper deck, and are red. */
export function coach(
  g: GeoBuilder,
  x: number,
  y: number,
  z: number,
  angle: number,
  c: Rgb,
  upper: boolean,
): void {
  g.at = frame(x, y, z, angle);
  const high = upper ? 4.3 : 3.4;
  const pane = rgb(0x2c363d);
  g.box(-5.8, 0.35, -1.26, 5.8, high, 1.26, c, {
    bottom: true,
    top: shade(c, upper ? 0.9 : 1.02),
    base: shade(c, 0.85),
  });
  const bands = upper
    ? [
        [1.25, 2.05],
        [2.75, 3.75],
      ]
    : [[1.5, 2.75]];
  for (const [y0, y1] of bands) {
    g.box(-5.5, y0!, -1.275, 5.45, y1!, 1.275, pane);
    g.box(5.5, y0! - 0.2, -1.12, 5.83, y1! + 0.05, 1.12, pane);
    for (let u = -4; u < 5; u += 1.6) g.box(u - 0.05, y0!, -1.285, u + 0.05, y1!, 1.285, shade(c, 0.8));
  }
  for (const u of [-3.5, 3.7])
    for (const e of [-1, 1]) {
      const w = [Math.min(e * 1.02, e * 1.3), Math.max(e * 1.02, e * 1.3)] as const;
      g.box(u - 0.5, 0, w[0], u + 0.5, 0.95, w[1], RUBBER);
      g.box(u - 0.2, 0.28, Math.min(e, e * 1.31), u + 0.2, 0.68, Math.max(e, e * 1.31), STEEL);
    }
  for (const e of [-1, 1]) {
    g.box(5.8, 0.65, e * 0.95 - 0.18, 5.85, 0.88, e * 0.95 + 0.18, WHITE);
    g.box(-5.85, 0.7, e * 1.05 - 0.12, -5.8, 1.1, e * 1.05 + 0.12, RED);
  }
  g.reset();
}

/** The hall below: glass between the pillars, right up to the underside of the viaduct. */
export const transit: Builder = (y, p) => {
  const v = y.lie.viaduct;
  const y0 = p.low - 0.5;
  const y1 = v ? (v.find(p.x, p.z, 4)?.y ?? p.top) - DEEP - 0.05 : p.top;
  y.stop(p, y1);
  y.round(p.rings, y0, y0 + 0.9, 0, 1, 0, 4, CONCRETE);
  const g = y.solid;
  const [ring] = p.rings;
  const n = ring!.length / 2;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += ring![i * 2]! * ring![j * 2 + 1]! - ring![j * 2]! * ring![i * 2 + 1]!;
  }
  for (let i = 0; i < n; i++) {
    const j = area > 0 ? (i + 1) % n : (i + n - 1) % n;
    const [ax, az, bx, bz] = [ring![i * 2]!, ring![i * 2 + 1]!, ring![j * 2]!, ring![j * 2 + 1]!];
    const long = Math.hypot(bx - ax, bz - az);
    if (long < 0.3) continue;
    // Along the wall, with what is outside at z less than nought.
    g.at = frame(ax, 0, az, Math.atan2(bz - az, bx - ax));
    const m = Math.max(1, Math.round(long / 3));
    const high = Math.max(y0 + 3, y1 - 1.5);
    g.box(0, y0 + 0.9, -0.05, long, high, 0.05, GLASS, { base: shade(GLASS, 0.72) });
    g.box(-0.2, high, -0.6, long + 0.2, y1, 0.1, PALE, { bottom: true, base: CONCRETE });
    for (let k = 0; k <= m; k++) {
      const u = (long * k) / m;
      g.box(u - 0.09, y0 + 0.5, -0.16, u + 0.09, high, 0.1, FRAME);
    }
    g.box(0, high - 1.3, -0.12, long, high - 1.16, 0.08, FRAME, { bottom: true });
    g.reset();
    if (long > 14) {
      const a = Math.atan2(bz - az, bx - ax) - Math.PI / 2;
      const text =
        long > 40 ? 'ТРАНСПОРТЕН ЦЕНТАР СКОПЈЕ' : long > 24 ? 'ЖЕЛЕЗНИЧКА СТАНИЦА' : 'АВТОБУСКА СТАНИЦА';
      const mid = { x: (ax + bx) / 2, z: (az + bz) / 2 };
      letters(g, { ...mid, y: high + 0.15, angle: a, out: 0.66 }, text, long * 0.8, y1 - high - 0.3, BLUE);
    }
  }
};
