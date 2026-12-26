/**
 * The entrance to the city park, after photographs: the fountain called Lotos, which Mirjana Milanović-Volinjec drew and
 * which first ran on 3 May 1971, on its square a flight of steps above the street. Fourteen petals of white concrete
 * carry troughs that water runs down, out of a basin ten metres wide; four dishes stand among them, one high and three
 * low, each with a globe of spray. About it are benches and planters of the same concrete, and two girls of bronze.
 */
import { hash2 } from '../core/math';
import { bar, ellipsoid } from '../render/curves';
import { frame, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';
import { figure } from './figures';
import { clump, curb } from './kit';
import { type Spot, stop, within } from './masonry';
import type { Monument } from './monuments';
import { FLIGHT, ofPlateau, TURN } from './plateau';
import type { Yard } from './raise';
import { TILE } from './lie';
import { LampKind, LAND_ROW, Land, PLANTED, type Tile } from './tile';

const TAU = Math.PI * 2;
/** Concrete with marble in its plaster, the terrazzo of the basin and the slabs on its rim. */
const WHITE = rgb(0xeeebe2);
const TERRAZZO = rgb(0x74757a);
const COPING = rgb(0x5d5f64);
const WATER = rgb(0x86a39c);
const DEEP = rgb(0x6f8c84);
const SPRAY = rgb(0xf1f8fa);
const NOZZLE = rgb(0xa6a298);
const SLATS = rgb(0x6d5847);
const GRANITE = rgb(0xaaa8a2);
const EARTH = rgb(0x4a3d30);
const LEAVES = [0x55753a, 0x64843f, 0x4a6a35].map(rgb) as [Rgb, Rgb, Rgb];
const BLOOMS = [0xc93b3f, 0xe6b23f, 0xe58aa6, 0xf0ece4].map(rgb) as [Rgb, Rgb, Rgb, Rgb];
const GILT = rgb(0x8a6d3c);

const count = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
/** A place on the square: into the park, to the right, and turned from the way in. */
const spot = (u: number, w: number, turn = 0): Spot => {
  const [x, z] = ofPlateau(u, w);
  return { x, z, angle: TURN + turn };
};

// ------------------------------------------------------------------------------------------------ the fountain

const PETALS = 14;
/** The middles of the low dishes, and where the water of the flower stands. */
const LOW = count(3).map((i): readonly [number, number] => {
  const a = Math.PI + (i / 3) * TAU;
  return [Math.cos(a) * 0.86, Math.sin(a) * 0.86];
});
const BOWL = 0.74;

/** A flat shape in the upright plane that looks out at `a`, as thick as `s0` to `s1` across it. Goes round to the left. */
function slab(
  g: GeoBuilder,
  a: number,
  shape: readonly (readonly [number, number])[],
  s0: number,
  s1: number,
  c: Rgb,
): void {
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  const n = shape.length;
  // Narrower where it comes out of the bowl than at its tip.
  const at = (i: number, s: number): P3 => {
    const [r, y] = shape[i % n]!;
    const q = s * (0.72 + 0.28 * Math.min(1, Math.max(0, (r - 1.2) / 1.9)));
    return [cos * r - sin * q, y, sin * r + cos * q];
  };
  for (let i = 0; i < n; i++) {
    const [p, q] = [shape[i]!, shape[(i + 1) % n]!];
    // What looks down is in the shade of what is above it.
    const low = q[0] - p[0] > 0.2 ? 0.86 : 1;
    g.quad(at(i, s1), at(i, s0), at(i + 1, s0), at(i + 1, s1), shade(c, low));
  }
  // Both faces, as strips between the way up on the outside and the way up on the inside: the shapes are drawn for that.
  for (let i = 0; i < n / 2 - 1; i++) {
    const [l0, l1, h0, h1] = [i, i + 1, n - 1 - i, n - 2 - i];
    g.quad(at(l0, s1), at(l1, s1), at(h1, s1), at(h0, s1), shade(c, 0.95));
    g.quad(at(l1, s0), at(l0, s0), at(h0, s0), at(h1, s0), shade(c, 0.95));
  }
}

/** One petal: a beam that leans out, with a trough down its back and a block at its tip. */
function petal(g: GeoBuilder, a: number, side: number): void {
  const beam = (d: number, tip: number): readonly (readonly [number, number])[] => [
    [1.22, 0.3],
    [2.5, 1.2],
    [2.84, 1.44],
    [3.2, 1.72],
    [3.22, 2.14],
    [2.9, tip],
    [2.4, 1.6 - d],
    [1.2, 0.84 - d],
  ];
  slab(g, a, beam(0, 1.94), -0.27, -0.13, WHITE);
  slab(g, a, beam(0, 1.94), 0.13, 0.27, WHITE);
  slab(g, a, beam(0.17, 1.8), -0.13, 0.13, shade(WHITE, 0.9));
  // The block over the whole of the tip.
  slab(
    g,
    a,
    [
      [2.92, 1.7],
      [3.21, 1.72],
      [3.23, 2.16],
      [2.92, 2.16],
    ],
    -0.275,
    0.275,
    shade(WHITE, 1.04),
  );
  // Shoulders beside the trough, half way up, on the side where it stands close to its neighbour.
  slab(
    g,
    a,
    [
      [1.62, 0.6],
      [2.2, 1],
      [2.24, 1.42],
      [1.66, 1.16],
    ],
    side > 0 ? 0.27 : -0.42,
    side > 0 ? 0.42 : -0.27,
    WHITE,
  );
}

/** A dish on its stem: a drum that is a little wider below, hollow, with water to the brim. */
function dish(
  g: GeoBuilder,
  x: number,
  z: number,
  foot: number,
  top: number,
  r: number,
  deep: number,
  stem: number,
): void {
  const rim = r * 0.8;
  g.cylinder(x, foot, z, stem * 1.18, top - deep - 0.12, stem, 8, shade(WHITE, 0.9), { cap: false });
  g.cylinder(x, top - deep - 0.17, z, stem, top - deep, r, 24, shade(WHITE, 0.74), { cap: false });
  g.cylinder(x, top - deep, z, r, top, rim + 0.09, 24, WHITE, { capColor: shade(WHITE, 1.05) });
  g.cylinder(x, top, z, rim - 0.02, top + 0.012, rim - 0.02, 24, WATER, { capColor: WATER });
  g.cylinder(x, top, z, 0.055, top + 0.2, 0.05, 7, NOZZLE);
}

/** Where the four dishes end, and how wide they are. */
const HIGH = { top: 3.3, r: 0.75 };
const DISHES = [[0, 0, HIGH.top, 0.62] as const, ...LOW.map(([x, z]) => [x, z, 1.78, 0.58] as const)];

function lotos(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    // The basin, with slabs round its rim that stand out a little.
    g.cylinder(0, -0.5, 0, 5, 0.52, 5, 48, TERRAZZO, { cap: false });
    for (const i of count(48)) {
      const at = (r: number, k: number, t: number): P3 => [
        Math.cos((k / 48) * TAU) * r,
        t,
        Math.sin((k / 48) * TAU) * r,
      ];
      const c = i % 3 ? COPING : shade(COPING, 1.08);
      g.quad(
        at(5.05, i, 0.52),
        at(4.68, i, 0.52),
        at(4.68, i + 1, 0.52),
        at(5.05, i + 1, 0.52),
        shade(c, 0.7),
      );
      g.quad(at(5.05, i + 1, 0.51), at(5.05, i, 0.51), at(5.05, i, 0.6), at(5.05, i + 1, 0.6), c);
      g.quad(at(5.05, i + 1, 0.6), at(5.05, i, 0.6), at(4.68, i, 0.6), at(4.68, i + 1, 0.6), shade(c, 1.12));
      g.quad(
        at(4.68, i, 0.2),
        at(4.68, i + 1, 0.2),
        at(4.68, i + 1, 0.6),
        at(4.68, i, 0.6),
        shade(TERRAZZO, 0.85),
      );
    }
    g.cylinder(0, 0.2, 0, 4.7, 0.42, 4.7, 48, DEEP, { capColor: WATER });
    // The bowl that carries the flower, and the water in it.
    g.cylinder(0, 0.2, 0, 1.2, 0.72, 1.72, PETALS * 2, shade(WHITE, 0.8), { capColor: WHITE });
    g.cylinder(0, 0.7, 0, 1.6, BOWL, 1.6, PETALS * 2, DEEP, { capColor: DEEP });
    for (const i of count(PETALS)) petal(g, ((i + 0.5) / PETALS) * TAU, i % 2 ? -1 : 1);
    // Between every other two of them the water leaves over a sill.
    for (const i of count(PETALS / 2)) {
      const a = ((i * 2 + 1) / PETALS) * TAU;
      slab(
        g,
        a,
        [
          [1.25, 0.46],
          [2.02, 0.7],
          [2.04, 0.96],
          [1.25, 0.92],
        ],
        -0.2,
        0.2,
        shade(WHITE, 0.94),
      );
    }
    dish(g, 0, 0, 0.5, HIGH.top, HIGH.r, 0.32, 0.17);
    for (const [x, z] of LOW) dish(g, x, z, 0.5, 1.78, 0.66, 0.36, 0.15);
  });
  // Round, so in two parts.
  for (const a of [0, Math.PI / 4]) y.block(p.x, p.z, 4.6, 4.6 * 0.42, p.angle + a, h - 1, h + 0.6, false);
  for (const a of [Math.PI / 2, -Math.PI / 4])
    y.block(p.x, p.z, 4.6, 4.6 * 0.42, p.angle + a, h - 1, h + 0.6, false);
  y.block(p.x, p.z, 2.2, 2.2, p.angle, h, h + 2.1, false);
}

/** The water: four globes of spray, threads from the rim of the high dish, and what falls into the basin. */
function play(g: GeoBuilder, p: Spot, h: number): void {
  g.at = frame(p.x, h, p.z, p.angle);
  const thread = (a: P3, b: P3, r: number): void => g.beam(a, b, r, SPRAY);
  for (const [k, [x, z, top, r]] of DISHES.entries()) {
    const o: P3 = [x, top + 0.2 + r * 0.72, z];
    g.beam([x, top, z], o, 0.03, NOZZLE);
    const n = 120;
    for (const i of count(n)) {
      const up = 1 - (2 * (i + 0.5)) / n;
      if (up < -0.72) continue;
      const [a, q] = [i * 2.39996 + k, Math.sqrt(1 - up * up)];
      const d: P3 = [Math.cos(a) * q, up, Math.sin(a) * q];
      const end: P3 = [o[0] + d[0] * r, o[1] + d[1] * r, o[2] + d[2] * r];
      thread(o, end, 0.006);
      // At the end of each spoke the water opens into a little disc.
      ellipsoid(g, end, [0.042, 0.042, 0.042], SPRAY, 4, 2);
    }
  }
  for (const i of count(26)) {
    const [a, luck] = [(i / 26) * TAU, hash2(i, 3, 41)];
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const r = HIGH.r * 0.92;
    thread(
      [c * r, HIGH.top - 0.02, s * r],
      [c * (r + 0.05), 1.1 + luck, s * (r + 0.05)],
      0.008 + 0.008 * luck,
    );
  }
  for (const i of count(PETALS / 2)) {
    const a = ((i * 2 + 1) / PETALS) * TAU;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    for (const e of [-0.09, 0, 0.09])
      thread([c * 2.05 - s * e, 0.94, s * 2.05 + c * e], [c * 2.2 - s * e, 0.42, s * 2.2 + c * e], 0.022);
    for (const q of [0.34, 0.22])
      g.cylinder(
        c * 2.2,
        0.42,
        s * 2.2,
        q,
        0.428 + (0.34 - q) * 0.2,
        q * 0.9,
        10,
        q > 0.3 ? shade(WATER, 1.12) : SPRAY,
      );
  }
  g.reset();
}

// ------------------------------------------------------------------------------------------------ the square

/** The steps from the street, with a strip of the same stone beside them. */
function flight(y: Yard, p: Spot): void {
  const { half, steps, tread } = FLIGHT;
  const [low, high] = [
    y.lie.height(...ofPlateau(-steps * tread - 0.3, FLIGHT.w)),
    y.lie.height(...ofPlateau(0.4, FLIGHT.w)),
  ];
  within(y, p, low, (g) => {
    const rise = high + 0.13 - low;
    for (const k of count(steps)) {
      const top = rise * (1 - k / steps) + 0.005;
      const [a, b] = [-(k + 1) * tread, -k * tread];
      // The nosing stands out and is lighter, for it is walked on.
      g.box(a, -0.5, -half, b + 0.02, top - 0.05, half, shade(GRANITE, 0.78));
      g.box(a - 0.03, top - 0.05, -half, b + 0.02, top, half, k % 2 ? GRANITE : shade(GRANITE, 1.05), {
        bottom: true,
      });
    }
    g.box(-0.02, -0.4, -half, 0.45, rise + 0.004, half, GRANITE);
    for (const s of [-1, 1])
      for (const k of count(4)) {
        const [a, b] = [-((k + 1) * steps * tread) / 4, -(k * steps * tread) / 4];
        g.box(
          a,
          -0.5,
          s * (half + 0.12) - 0.12,
          b,
          rise * (1 - k / 4) + 0.06,
          s * (half + 0.12) + 0.12,
          shade(WHITE, 0.92),
        );
      }
  });
}

/** A bench as they stand on the square: a low wall of white concrete with a seat of slats before it. */
const straight =
  (long: number, wing: 0 | 1 | -1 = 0): Monument['build'] =>
  (y, p, h) => {
    const l = long / 2;
    within(y, p, h, (g) => {
      g.box(-l, -0.4, -0.95, l, 0.92, -0.62, WHITE);
      for (const u of [-l + 0.15, 0, l - 0.15])
        g.box(u - 0.15, -0.4, -0.62, u + 0.15, 0.4, 0, shade(WHITE, 0.93));
      for (const i of count(4))
        g.box(-l + 0.05, 0.42, -0.6 + i * 0.155, l - 0.05, 0.47, -0.47 + i * 0.155, SLATS, { bottom: true });
      for (const t of [0.62, 0.77])
        g.box(-l + 0.1, t, -0.63, l - 0.1, t + 0.09, -0.57, SLATS, { bottom: true });
      if (!wing) return;
      const e = wing * (l + 0.16);
      g.box(e - 0.16, -0.4, -0.95, e + 0.16, 0.92, 1.3, WHITE);
    });
    stop(y, p, -l, -0.95, l, -0.05, h - 1, h + 0.92);
    if (wing) stop(y, p, wing * l, -0.95, wing * (l + 0.32), 1.3, h - 1, h + 0.92);
  };

/** Benches in a bow, one beside the other, open to the square. */
const bows =
  (n: number): Monument['build'] =>
  (y, p, h) => {
    const [r, half] = [3.9, 0.66];
    const wide = 2 * r * Math.sin(half);
    within(y, p, h, (g) => {
      for (const b of count(n)) {
        const u = (b - (n - 1) / 2) * (wide + 0.36);
        const m = 8;
        const at = (i: number, q: number, t: number): P3 => {
          const a = (i / m) * 2 * half - half;
          return [u + Math.sin(a) * q, t, r * Math.cos(half) - Math.cos(a) * q];
        };
        /** A piece of a ring between two radii and two heights. */
        const ring = (i: number, q0: number, q1: number, t0: number, t1: number, c: Rgb): void => {
          g.quad(at(i, q0, t0), at(i + 1, q0, t0), at(i + 1, q0, t1), at(i, q0, t1), shade(c, 0.95));
          g.quad(at(i + 1, q1, t0), at(i, q1, t0), at(i, q1, t1), at(i + 1, q1, t1), shade(c, 0.95));
          g.quad(at(i, q0, t1), at(i + 1, q0, t1), at(i + 1, q1, t1), at(i, q1, t1), shade(c, 1.05));
        };
        for (const i of count(m)) {
          ring(i, r, r + 0.36, -0.4, 0.92, WHITE);
          ring(i, r - 0.42, r - 0.2, -0.4, 0.4, shade(WHITE, 0.9));
          for (const k of count(4)) ring(i, r - 0.6 + k * 0.15, r - 0.48 + k * 0.15, 0.42, 0.47, SLATS);
          for (const t of [0.6, 0.76]) ring(i, r - 0.05, r - 0.01, t, t + 0.1, SLATS);
        }
      }
      // A pier where two of them meet, and at both ends.
      for (const b of count(n + 1)) {
        const u = (b - n / 2) * (wide + 0.36);
        g.box(u - 0.24, -0.4, -0.38, u + 0.24, 0.98, 0.5, shade(WHITE, 1.03));
      }
    });
    const l = (n * (wide + 0.36)) / 2;
    stop(y, p, -l, -0.95, l, 0.2, h - 1, h + 0.95);
  };

/** A planter with walls that lean out, of as many corners as it has, in its own frame. */
const planter =
  (
    ring: readonly (readonly [number, number])[],
    high: number,
    what: 'flowers' | 'shrubs',
  ): Monument['build'] =>
  (y, p, h) => {
    const [cu, cv] = [0, 1].map((k) => ring.reduce((s, q) => s + q[k]!, 0) / ring.length) as [number, number];
    const reach = Math.min(...ring.map(([u, v]) => Math.hypot(u - cu, v - cv)));
    within(y, p, h, (g) => {
      const at = (i: number, q: number, t: number): P3 => {
        const [u, v] = ring[i % ring.length]!;
        return [cu + (u - cu) * q, t, cv + (v - cv) * q];
      };
      for (const i of count(ring.length)) {
        const j = i + 1;
        g.quad(at(j, 0.9, -0.4), at(i, 0.9, -0.4), at(i, 1, high), at(j, 1, high), shade(WHITE, 0.95));
        g.quad(at(j, 1, high), at(i, 1, high), at(i, 0.86, high), at(j, 0.86, high), shade(WHITE, 1.05));
        g.quad(at(i, 0.86, high - 0.2), at(j, 0.86, high - 0.2), at(j, 0.86, high), at(i, 0.86, high), WHITE);
        g.tri([cu, high - 0.1, cv], at(j, 0.86, high - 0.1), at(i, 0.86, high - 0.1), EARTH);
      }
      const n = what === 'flowers' ? 26 : 9;
      for (const i of count(n)) {
        const [a, q] = [i * 2.39996, Math.sqrt((i + 0.4) / n) * reach * 0.74];
        const [u, v] = [cu + Math.cos(a) * q, cv + Math.sin(a) * q];
        if (what === 'flowers') clump(g, u, high + 0.04, v, 0.2, i % 3 ? BLOOMS[i % 4]! : LEAVES[1], 0.8);
        else {
          const r = 0.42 + 0.3 * hash2(i, Math.round(p.x), 6);
          clump(g, u, high + r * 0.5, v, r, LEAVES[i % 3]!, 0.9);
        }
      }
    });
    const [us, vs] = [ring.map((q) => q[0]), ring.map((q) => q[1])];
    stop(
      y,
      p,
      Math.min(...us) + 0.2,
      Math.min(...vs) + 0.2,
      Math.max(...us) - 0.2,
      Math.max(...vs) - 0.2,
      h - 1,
      h + high,
    );
  };

/** Two girls of bronze out for a walk with a small dog; the skirt of one has been painted blue. */
function girls(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    for (const [u, v, turn, arm] of [
      [0, 0, 0.2, 'down'],
      [0.35, 2.1, -0.3, 'up'],
    ] as const) {
      g.box(u - 0.4, -0.2, v - 0.4, u + 0.4, 0.05 + 0.13, v + 0.4, shade(GRANITE, 0.8));
      figure(g, u, 0.18, v, 1.78, turn, GILT, { arm });
      g.cylinder(u, 0.86, v, 0.29, 1.22, 0.17, 10, v ? GILT : rgb(0x4e8f9b), { cap: false });
      ellipsoid(g, [u - 0.05, 1.86, v], [0.15, 0.14, 0.15], shade(GILT, 0.7), 8, 5);
    }
    const [du, dv] = [0.6, -1.2];
    ellipsoid(g, [du, 0.46, dv], [0.26, 0.11, 0.1], shade(GILT, 0.8), 8, 5);
    ellipsoid(g, [du + 0.3, 0.62, dv], [0.12, 0.09, 0.08], shade(GILT, 0.8), 7, 4);
    for (const [a, b] of [
      [-0.17, -0.06],
      [-0.17, 0.06],
      [0.17, -0.06],
      [0.17, 0.06],
    ] as const)
      g.beam([du + a, 0.1, dv + b], [du + a, 0.42, dv + b], 0.022, GILT);
    bar(
      g,
      [
        [du - 0.24, 0.5, dv],
        [du - 0.38, 0.66, dv],
      ],
      0.02,
      GILT,
      5,
    );
  });
  for (const [u, v] of [
    [0, 0],
    [0.35, 2.1],
  ] as const)
    stop(y, p, u - 0.35, v - 0.35, u + 0.35, v + 0.35, h - 1, h + 1.9);
}

const about = (r: number): Monument['clear'] => [-r, -r, r, r];
const EMPTY = (): void => {};
const PATCH = [
  [-2.2, -1.4],
  [2, -1.7],
  [2.4, 1.2],
  [-1.4, 1.7],
] as const;

export const LOTOS: readonly Monument[] = [
  // What had been taken for benches of wood and bins on the square goes, before anything is put there.
  { ...spot(24, -14), clear: [-24, -14, 28, 13], build: EMPTY },
  { ...spot(68, -17.5), clear: [-16, -10, 16, 9], build: EMPTY },
  { ...spot(20.7, -11.5), build: lotos, detail: play },
  { ...spot(0, FLIGHT.w), clear: [-4, -4, 1, 4], build: flight },
  // To the right of the steps: a planter with a clump of maples, and then one bench behind the other.
  { ...spot(2.8, 1.3), clear: about(3), build: planter(PATCH, 0.85, 'shrubs') },
  ...[9.6, 14.8, 20.3, 25.6].map((u) => ({
    ...spot(u, 0.6, Math.PI),
    clear: about(2),
    build: straight(3, 1),
  })),
  // To the left of them the larger planter, askew, and benches with their backs to the street.
  {
    ...spot(3.2, -21.6, 0.35),
    clear: about(4),
    build: planter(
      [
        [-3.4, -1.6],
        [2.6, -2.4],
        [3.4, 0.6],
        [0.4, 2.6],
        [-3, 2.1],
      ],
      0.95,
      'shrubs',
    ),
  },
  // Along the lane of the taxis: benches in pairs, and planters with flowers between them.
  ...[12, 28.3, 32.5, 56.8, 63.2, 68.5, 75.5, 81.6].map((u, i) => ({
    ...spot(u, -25.6),
    clear: about(2),
    build: straight(3.4, i % 2 ? 1 : -1),
  })),
  ...[20.4, 38.6, 50.2].map((u, i) => ({
    ...spot(u, -25.2, i * 0.2),
    clear: about(2.5),
    build: planter(PATCH, 0.7, 'flowers'),
  })),
  // Where the way to Goce Delčev begins, three in bows that look back at the fountain, with flowers beside them.
  { ...spot(49.8, -2, Math.PI / 2), clear: [-9, -2, 9, 4], build: bows(3) },
  { ...spot(49.4, -11.6, 0.1), clear: about(2.5), build: planter(PATCH, 0.8, 'flowers') },
  // And further in, on the side of the lawn.
  ...[56, 62.8, 71.1, 79.6].map((u) => ({
    ...spot(u, -9.6, Math.PI),
    clear: about(2),
    build: straight(3.4, 1),
  })),
  { ...spot(38.8, -4.6, Math.PI + 0.3), clear: about(2), build: girls },
];

/** The green panel in the paving before Goce Delčev, within a kerb. */
export const PANEL: Monument = {
  x: -822.9,
  z: -680.4,
  angle: 0,
  clear: about(1),
  build: ({ solid: g, lie }, p) => {
    const [c, s] = [0.527, -0.85];
    const at = (u: number, v: number): [number, number] => [p.x + u * c - v * s, p.z + u * s + v * c];
    const [l, w] = [6.5, 1.8];
    const ring = [at(-l, 0.2), at(l, 0.2), at(l, 0.2 + 2 * w), at(-l, 0.2 + 2 * w), at(-l, 0.2)];
    curb(g, lie, ring, 0.32, 0.14, shade(GRANITE, 1.1));
    const n = 6;
    const top = (i: number, v: number): P3 => {
      const [x, z] = at(-l + (2 * l * i) / n, v);
      return [x, lie.height(x, z) + 0.28, z];
    };
    for (const i of count(n))
      g.quad(top(i, 0.2), top(i, 0.2 + 2 * w), top(i + 1, 0.2 + 2 * w), top(i + 1, 0.2), rgb(0x5f8f38));
  },
};

/** Lamps, maples, clipped bushes and conifers about the entrance, which the data has not. */
export function furnishLotos(tile: Tile): void {
  const put = (u: number, w: number, on: (x: number, z: number) => void): void => {
    const [x, z] = ofPlateau(u, w);
    if (x >= tile.x0 && x < tile.x0 + TILE && z >= tile.z0 && z < tile.z0 + TILE) on(x, z);
  };
  // Lawn on the bank by the street and beside the square, where from above it was taken for bare ground.
  for (let u = -9; u <= 46; u += 2)
    for (let w = -32; w <= 24; w += 2)
      if (u < 0 || w > 0)
        put(u, w, (x, z) => {
          const at = Math.floor((z - tile.z0) / 4) * LAND_ROW + Math.floor((x - tile.x0) / 4);
          if (tile.land[at] !== undefined) tile.land[at] = Land.Park;
        });
  const tree = (u: number, w: number, kind: number, tall: number): void =>
    put(u, w, (x, z) => tile.trees.push({ x, z, kind, size: (tall * 9) / 128 }));
  for (const [u, w] of [
    [-6, -9.5],
    [-6.5, 5.5],
    [6, -26.6],
    [16.4, 2.4],
    [24, -26.6],
    [35, 1.6],
    [44.6, -25.8],
    [54, -9],
    [72, -25.4],
  ] as const)
    put(u, w, (x, z) => tile.lamps.push({ x, z, angle: TURN, kind: LampKind.Bell }));
  // On both sides of the steps, and along the foot of the bank.
  for (const s of [-1, 1])
    for (const i of count(5)) tree(-0.5 - i * 0.75, FLIGHT.w + s * (FLIGHT.half + 0.95), PLANTED.Bush, 0.75);
  for (const w of [-18, -15.6, -12.4, 0.8, 2.6]) tree(-3.6, w, PLANTED.Bush, 0.9);
  tree(-3.2, 5, PLANTED.Column, 3.2);
  tree(12.4, 2.2, PLANTED.Column, 2.2);
  tree(27.8, 2.2, PLANTED.Column, 2.4);
  tree(4.4, -21.4, PLANTED.Bush, 2.6);
  for (const [u, w, tall] of [
    [2.4, 0.7, 5.6],
    [3.4, 1.9, 5],
    [8, 5.5, 6.5],
  ] as const)
    tree(u, w, PLANTED.Plane, tall);
  // The cedars beyond the lane, and pines behind the benches.
  for (const [u, w, tall] of [
    [90, -33.5, 15],
    [98, -34, 13],
    [66, -4.5, 12],
    [74, -3, 14],
    [58, 5, 11],
  ] as const)
    tree(u, w, PLANTED.Fir, tall);
}
