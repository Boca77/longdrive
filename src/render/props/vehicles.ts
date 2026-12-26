/** Everyday traffic, all curves: small cars, vans, lorries, coaches and two-wheelers. */
import {
  BackSide,
  type BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { clamp, clamp01, lerp } from '../../core/math';
import type { Vehicle, VehicleKind } from '../../life/traffic';
import { VEHICLE_KINDS, VEHICLES, WRECKED } from '../../life/traffic';
import { Shell as Dents } from '../car/dents';
import { trafficCarGeometry } from '../carModel';
import { bar, curve, ellipsoid, lathe, lens, roundBox, sheet, steps, surfaceNormal, torus } from '../curves';
import { GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';
import { AIR } from '../light';
import { surfaceMaterial } from '../materials';
import { scooterGeometry } from './scooter';

const WHITE: Rgb = [1, 1, 1];
const CREAM = rgb(0xfbf0d8);
const DARK = rgb(0x37323d);
const GLASS = rgb(0x5b7488);
const CHROME = rgb(0xf3ece0);
const LAMP = rgb(0xfff2cf);
const WOOD = rgb(0xb98a5c);
const CANVAS = rgb(0xeadbb8);

interface Shell {
  /** Tinted with the vehicle's colour. */
  paint: GeoBuilder;
  trim: GeoBuilder;
  /** Brake lamps, lit through their instance colour. */
  lamps: GeoBuilder;
  /** Indicators on the left; mirrored for the right. */
  blink: GeoBuilder;
}

const pow = (v: number, e: number): number => Math.sign(v) * Math.abs(v) ** e;

/** Closed body with rounded ends and shoulders, `top` giving the height along its length. */
function hull(
  g: GeoBuilder,
  o: {
    x0: number;
    x1: number;
    w: number;
    y0: number;
    top: (x: number) => number;
    ends?: number;
    soft?: number;
  },
  n: number,
  color: Rgb,
): void {
  const { x0, x1, w, y0, top, ends = 0.5, soft = 0.42 } = o;
  const f = (u: number, v: number): P3 => {
    // All the way to nought at either end, or else the nose and the tail stay open.
    const a = clamp(u, 0, 1) * Math.PI;
    const b = clamp(v, 0, 1) * Math.PI;
    const x = lerp(x0, x1, 0.5 - 0.5 * pow(Math.cos(a), ends));
    const wide = w * Math.sin(a) ** ends;
    const y = y0 + (top(x) - y0) * Math.sin(b) ** soft;
    // Sides lean in a touch towards the sill.
    return [x, y, wide * pow(Math.cos(b), soft) * (1 - 0.05 * (1 - Math.min(1, (y - y0) * 3)))];
  };
  const m = Math.max(8, Math.round(n * 0.7));
  const mid = (x0 + x1) / 2;
  sheet(
    g,
    n + 1,
    m + 1,
    (i, j) => {
      const u = i / n;
      const v = j / m;
      return {
        p: f(u, v),
        n: surfaceNormal(f, clamp(u, 0.01, 0.99), clamp(v, 0.012, 0.988), (p) => [
          lerp(mid, p[0], 0.8),
          y0 + 0.2 * (p[1] - y0),
          0,
        ]),
      };
    },
    color,
  );
  // The floor, so that nobody looks up into it from low down.
  sheet(
    g,
    n + 1,
    2,
    (i, j) => {
      const [x, , z] = f(i / n, j);
      return { p: [x, y0, z], n: [0, -1, 0] };
    },
    shade(DARK, 0.5),
  );
}

interface Ring {
  x0: number;
  x1: number;
  w: number;
  y: number;
}

/** Glasshouse: a band of windows between two rounded rings, with pillars and a domed roof. */
function cabin(
  s: Shell,
  belt: Ring,
  roof: Ring,
  o: { pillars: readonly number[]; split?: boolean; crown: number; roof: GeoBuilder; tint: Rgb },
  n: number,
): void {
  const at = (a: number, t: number, grow = 0): P3 => {
    const c = pow(Math.cos(a), 0.42);
    const k = pow(Math.sin(a), 0.42);
    const x0 = lerp(belt.x0, roof.x0, t);
    const x1 = lerp(belt.x1, roof.x1, t);
    const w = lerp(belt.w, roof.w, t) + grow;
    return [(x0 + x1) / 2 + ((x1 - x0) / 2 + grow) * c, lerp(belt.y, roof.y, t), w * k];
  };
  const round = Math.max(12, n * 2);
  const TAU = Math.PI * 2;
  const normal = (a: number, t: number): P3 =>
    surfaceNormal(
      (u, v) => at(u, v),
      a + 0.004,
      t,
      (p) => [lerp(p[0], (belt.x0 + belt.x1) / 2, 0.5), p[1] - 0.1, 0],
    );
  sheet(
    s.trim,
    round + 1,
    3,
    (i, j) => ({ p: at((i / round) * TAU, j / 2), n: normal((i / round) * TAU, j / 2) }),
    (p) => shade(GLASS, 0.72 + 0.5 * clamp((p[1] - belt.y) / (roof.y - belt.y), 0, 1)),
  );
  const rows = Math.max(3, Math.round(n / 4));
  sheet(
    o.roof,
    rows + 1,
    round + 1,
    (i, j) => {
      const t = (i / rows) * (Math.PI / 2);
      const p = at((j / round) * TAU, 1, 0.03);
      const mid = (roof.x0 + roof.x1) / 2;
      const k = Math.cos(t);
      const lift = Math.sin(t);
      const q: P3 = [mid + (p[0] - mid) * k ** 0.7, roof.y + o.crown * lift, p[2] * k ** 0.7];
      const out = normal((j / round) * TAU, 1);
      return { p: q, n: [out[0] * k, lift + 0.25, out[2] * k] };
    },
    o.tint,
  );
  const loop = (t: number, grow: number): P3[] =>
    steps(0, TAU, round)
      .slice(0, -1)
      .map((a) => at(a, t, grow));
  bar(o.roof, loop(1, 0.012), 0.035, o.tint, 5, true);
  if (n > 12) bar(s.trim, loop(0, 0.012), 0.014, CHROME, 4, true);
  // Pillars, by position along each side.
  const side = (x: number, z: number, t: number): P3 => {
    const x0 = lerp(belt.x0, roof.x0, t);
    const x1 = lerp(belt.x1, roof.x1, t);
    const w = lerp(belt.w, roof.w, t) + 0.006;
    const px = lerp(x0, x1, x);
    return [px, lerp(belt.y, roof.y, t), z * w * (1 - Math.abs(2 * x - 1) ** 4.76) ** (1 / 4.76)];
  };
  for (const x of o.pillars) {
    for (const z of [-1, 1]) {
      bar(o.roof, [side(x, z, -0.03), side(x, z, 0.5), side(x, z, 1.02)], 0.034, o.tint, n > 12 ? 6 : 4);
    }
  }
  if (o.split) {
    bar(o.roof, [at(0, 0, 0.006), at(0, 1, 0.006)], 0.028, o.tint, 5);
    bar(o.roof, [at(Math.PI, 0, 0.006), at(Math.PI, 1, 0.006)], 0.028, o.tint, 5);
  }
}

/** Dark wheel openings with a painted lip, down to the sill at `y0`. */
function arches(s: Shell, axles: readonly number[], w: number, r: number, n: number, y0: number): void {
  const black = shade(DARK, 0.62);
  const wide = r * 1.17;
  const low = Math.asin(clamp((y0 - r) / wide, -1, 1));
  for (const x of axles) {
    for (const z of [-1, 1]) {
      sheet(
        s.trim,
        n + 1,
        2,
        (i, j) => {
          const a = lerp(low, Math.PI - low, i / n);
          const y = j ? r + Math.sin(a) * wide : y0;
          return { p: [x + Math.cos(a) * wide, y, z * (w + 0.003)], n: [0, 0, z] };
        },
        black,
      );
      const lip = steps(-0.12, Math.PI + 0.12, n).map((a): P3 => [
        x + Math.cos(a) * r * 1.2,
        r + Math.sin(a) * r * 1.2,
        z * (w + 0.004),
      ]);
      bar(s.paint, lip, 0.034, WHITE, n > 12 ? 6 : 4);
    }
  }
}

function face(
  s: Shell,
  o: { front: number; back: number; w: number; lampY: number; tailY: number; r: number; bumperY: number },
  n: number,
): void {
  for (const z of [-1, 1]) {
    s.trim.glow = 1;
    lens(s.trim, [o.front, o.lampY, z * o.w * 0.7], [1, 0, 0], o.r, 0.06, LAMP, n, 3);
    s.trim.glow = 0;
    if (n > 12) torus(s.trim, [o.front, o.lampY, z * o.w * 0.7], [1, 0, 0], o.r, 0.016, CHROME, n, 5);
    lens(s.lamps, [o.back, o.tailY, z * o.w * 0.76], [-1, 0, 0], o.r * 0.62, 0.035, WHITE, n, 2);
  }
  lens(s.blink, [o.front + 0.03, o.lampY - o.r * 1.5, -o.w * 0.72], [1, 0, 0], 0.055, 0.03, WHITE, 8, 2);
  lens(s.blink, [o.back - 0.02, o.tailY + o.r, -o.w * 0.76], [-1, 0, 0], 0.055, 0.03, WHITE, 8, 2);
  for (const [x, dir] of [
    [o.front, 1],
    [o.back, -1],
  ] as const) {
    bar(
      s.trim,
      steps(-1, 1, 8).map((q): P3 => [x + dir * (0.07 - 0.14 * q ** 4), o.bumperY, q * o.w * 1.02]),
      0.05,
      CHROME,
      n > 12 ? 7 : 5,
    );
    s.trim.box(
      x + dir * 0.02 - 0.02,
      o.bumperY + 0.1,
      -0.2,
      x + dir * 0.02 + 0.04,
      o.bumperY + 0.2,
      0.2,
      CREAM,
    );
  }
}

function mirrors(s: Shell, x: number, y: number, w: number): void {
  for (const z of [-1, 1]) {
    bar(
      s.trim,
      [
        [x, y, z * w],
        [x + 0.02, y + 0.06, z * (w + 0.12)],
      ],
      0.012,
      CHROME,
      4,
    );
    ellipsoid(s.trim, [x + 0.01, y + 0.1, z * (w + 0.15)], [0.03, 0.065, 0.075], CHROME, 8, 6);
  }
}

function hatch(s: Shell, n: number): void {
  const w = 0.73;
  hull(
    s.paint,
    {
      x0: -1.5,
      x1: 1.5,
      w,
      y0: 0.22,
      top: curve([
        [-1.5, 0.56],
        [-1.3, 0.79],
        [-0.8, 0.9],
        [0.5, 0.88],
        [1.0, 0.8],
        [1.35, 0.68],
        [1.5, 0.48],
      ]),
    },
    n,
    WHITE,
  );
  cabin(
    s,
    { x0: -1.2, x1: 0.72, w: 0.67, y: 0.84 },
    { x0: -0.82, x1: 0.28, w: 0.53, y: 1.24 },
    { pillars: [0.1, 0.44, 0.86], crown: 0.12, roof: s.paint, tint: WHITE },
    n,
  );
  // Rolled canvas sunroof.
  if (n > 12) roundBox(s.trim, -0.72, 1.325, -0.34, -0.52, 1.4, 0.34, 0.035, CANVAS, 2);
  arches(s, VEHICLES.hatch.axles, w, 0.27, n, 0.22);
  face(s, { front: 1.42, back: -1.45, w, lampY: 0.62, tailY: 0.58, r: 0.105, bumperY: 0.36 }, n);
  bar(
    s.trim,
    steps(0.28, 0.72, 6).map((t): P3 => [1.52 - 0.02 * (t - 0.5) ** 2, t + 0.02, 0]),
    0.012,
    CHROME,
    4,
  );
  mirrors(s, 0.52, 0.86, 0.68);
}

function van(s: Shell, n: number): void {
  const w = 0.87;
  hull(
    s.paint,
    {
      x0: -2.1,
      x1: 2.1,
      w,
      y0: 0.28,
      ends: 0.38,
      top: curve([
        [-2.1, 1.05],
        [-1.9, 1.18],
        [0, 1.2],
        [1.9, 1.16],
        [2.1, 0.98],
      ]),
    },
    n,
    WHITE,
  );
  cabin(
    s,
    { x0: -2.02, x1: 2.0, w: 0.85, y: 1.13 },
    { x0: -1.94, x1: 1.78, w: 0.77, y: 1.66 },
    { pillars: [0.03, 0.26, 0.5, 0.74, 0.95], split: true, crown: 0.24, roof: s.trim, tint: CREAM },
    n,
  );
  arches(s, VEHICLES.van.axles, w, 0.32, n, 0.28);
  face(s, { front: 2.05, back: -2.06, w, lampY: 0.78, tailY: 0.74, r: 0.13, bumperY: 0.4 }, n);
  // The sweeping V on the nose.
  for (const z of [-1, 1]) {
    bar(
      s.trim,
      steps(0, 1, 8).map((t): P3 => [2.135 - 0.05 * t ** 3, 0.52 + 0.58 * t ** 0.8, z * 0.7 * t ** 1.5]),
      0.022,
      CREAM,
      5,
    );
  }
  if (n > 12) lens(s.trim, [2.13, 0.86, 0], [1, 0, 0], 0.13, 0.02, CHROME, n, 2);
  mirrors(s, 1.6, 1.22, 0.85);
  // Surfboard on the roof bars.
  for (const x of [-0.8, 0.8]) {
    bar(
      s.trim,
      steps(-1, 1, 6).map((q): P3 => [x, 1.98 - 0.12 * q ** 4, q * 0.7]),
      0.018,
      CHROME,
      4,
    );
  }
  ellipsoid(s.paint, [0, 2.04, 0.15], [1.25, 0.05, 0.27], shade(WHITE, 0.95), n, 6);
}

function lorry(s: Shell, n: number): void {
  const w = 1.06;
  s.trim.box(-3.6, 0.62, -0.42, 3.0, 0.86, 0.42, DARK, { bottom: true });
  hull(
    s.paint,
    {
      x0: 1.4,
      x1: 3.62,
      w,
      y0: 0.5,
      ends: 0.4,
      top: curve([
        [1.4, 1.62],
        [1.8, 1.7],
        [2.6, 1.68],
        [3.2, 1.56],
        [3.62, 1.2],
      ]),
    },
    n,
    WHITE,
  );
  cabin(
    s,
    { x0: 1.44, x1: 3.22, w: 1.0, y: 1.6 },
    { x0: 1.5, x1: 2.84, w: 0.9, y: 2.3 },
    { pillars: [0.04, 0.4, 0.93], split: true, crown: 0.26, roof: s.paint, tint: WHITE },
    n,
  );
  arches(s, [2.5], w, 0.45, n, 0.5);
  face(s, { front: 3.52, back: -3.72, w, lampY: 0.98, tailY: 0.76, r: 0.14, bumperY: 0.62 }, n);
  for (let i = 0; i < 5; i++) {
    bar(
      s.trim,
      steps(-1, 1, 6).map((q): P3 => [3.63 - 0.05 * q * q, 1.0 + i * 0.075, q * 0.42]),
      0.016,
      CHROME,
      4,
    );
  }
  mirrors(s, 2.9, 1.78, 1.0);
  // Planked bed under a canvas tilt.
  roundBox(s.trim, -3.7, 0.86, -1.14, 1.2, 1.0, 1.14, 0.03, shade(WOOD, 0.8), 1);
  for (const z of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      s.trim.box(
        -3.68,
        1.02 + i * 0.2,
        z * 1.1 - 0.025,
        1.18,
        1.19 + i * 0.2,
        z * 1.1 + 0.025,
        shade(WOOD, 1 - 0.06 * (i % 2)),
      );
    }
  }
  const tilt = (x: number, a: number): P3 => {
    const sag = 0.035 * Math.sin(((x + 3.66) / 4.8) * Math.PI * 4) ** 2;
    return [x, 1.6 + (1.42 - sag) * Math.sin(a) ** 0.55, (1.13 - sag) * pow(Math.cos(a), 0.45)];
  };
  const m = Math.max(10, n);
  sheet(
    s.trim,
    m + 1,
    m + 1,
    (i, j) => {
      const x = lerp(-3.66, 1.16, i / m);
      const a = (j / m) * Math.PI;
      const c = Math.cos(a);
      return { p: tilt(x, a), n: [0.12 * Math.cos(x * 2.6), Math.sin(a) + 0.1, pow(c, 0.7)] };
    },
    CANVAS,
  );
  for (const [x, dir] of [
    [-3.66, -1],
    [1.16, 1],
  ] as const) {
    sheet(
      s.trim,
      m + 1,
      2,
      (i, j) => {
        const p = tilt(x, (i / m) * Math.PI);
        return { p: j ? p : [x, 1.6, p[2]], n: [dir, 0, 0] };
      },
      dir < 0 ? shade(CANVAS, 0.6) : shade(CANVAS, 0.9),
    );
  }
  for (const z of [-1, 1]) {
    const lip = steps(0.25, Math.PI - 0.25, 8).map((a): P3 => [
      -2.1 + Math.cos(a) * 0.62,
      0.4 + Math.sin(a) * 0.6,
      z * 0.98,
    ]);
    bar(s.trim, lip, 0.045, DARK, 4);
  }
}

function coach(s: Shell, n: number): void {
  const w = 1.17;
  hull(
    s.paint,
    {
      x0: -4.55,
      x1: 4.55,
      w,
      y0: 0.38,
      ends: 0.3,
      top: curve([
        [-4.55, 1.3],
        [-4.3, 1.52],
        [0, 1.54],
        [4.2, 1.5],
        [4.55, 1.2],
      ]),
    },
    n,
    WHITE,
  );
  cabin(
    s,
    { x0: -4.44, x1: 4.4, w: 1.14, y: 1.46 },
    { x0: -4.2, x1: 4.02, w: 1.0, y: 2.36 },
    {
      pillars: [0.02, 0.13, 0.26, 0.39, 0.52, 0.65, 0.78, 0.9, 0.975],
      split: true,
      crown: 0.34,
      roof: s.trim,
      tint: CREAM,
    },
    n,
  );
  arches(s, VEHICLES.coach.axles, w, 0.46, n, 0.38);
  face(s, { front: 4.48, back: -4.5, w, lampY: 0.92, tailY: 0.86, r: 0.15, bumperY: 0.52 }, n);
  for (const z of [-1, 1]) {
    bar(
      s.trim,
      steps(-1, 1, 14).map((t): P3 => [t * 4.2, 1.22 - 0.2 * Math.max(0, t) ** 4, z * (w + 0.012)]),
      0.026,
      CREAM,
      4,
    );
    ellipsoid(s.trim, [4.2, 1.86, z * 1.28], [0.05, 0.16, 0.1], DARK, 8, 6);
  }
  for (let i = 0; i < 4; i++) {
    bar(
      s.trim,
      steps(-1, 1, 6).map((q): P3 => [4.6 - 0.06 * q * q, 0.76 + i * 0.09, q * 0.5]),
      0.018,
      CHROME,
      4,
    );
  }
  // Luggage on the roof.
  for (const z of [-0.62, 0.62]) {
    bar(
      s.trim,
      [
        [-3.2, 2.86, z],
        [1.2, 2.86, z],
      ],
      0.02,
      CHROME,
      4,
    );
  }
  const cases: [number, number, number, number, Rgb][] = [
    [-2.7, -0.15, 0.42, 0.36, rgb(0x9a5f43)],
    [-1.7, 0.2, 0.36, 0.3, rgb(0x4f7f8a)],
    [-0.8, -0.2, 0.44, 0.26, rgb(0xd9a04a)],
    [0.3, 0.1, 0.5, 0.34, rgb(0xa9483a)],
  ];
  for (const [x, z, hx, h, c] of cases) {
    roundBox(s.trim, x - hx, 2.66, z - 0.3, x + hx, 2.7 + h, z + 0.3, 0.06, c, n > 12 ? 2 : 1);
  }
}

/** A double-decker as they were in the fifties, with everything of today underneath. */
function bus(s: Shell, n: number): void {
  const w = 1.24;
  const floor = (y0: number, y1: number, x0: number, x1: number, color: Rgb): void =>
    hull(
      s.paint,
      {
        x0,
        x1,
        w,
        y0,
        ends: 0.24,
        soft: 0.3,
        top: curve([
          [x0, y1 - 0.1],
          [x0 + 0.3, y1],
          [x1 - 0.3, y1],
          [x1, y1 - 0.1],
        ]),
      },
      n,
      color,
    );
  const pillars = [0.02, 0.12, 0.25, 0.38, 0.51, 0.64, 0.77, 0.89, 0.975];
  floor(0.36, 1.32, -5.15, 5.15, WHITE);
  cabin(
    s,
    { x0: -5.08, x1: 5.06, w: 1.21, y: 1.24 },
    { x0: -5.06, x1: 4.96, w: 1.2, y: 2.06 },
    { pillars, split: true, crown: 0.1, roof: s.paint, tint: WHITE },
    n,
  );
  floor(2.0, 2.78, -5.15, 5.1, WHITE);
  cabin(
    s,
    { x0: -5.08, x1: 5.0, w: 1.21, y: 2.7 },
    { x0: -4.96, x1: 4.78, w: 1.1, y: 3.6 },
    { pillars, split: true, crown: 0.42, roof: s.paint, tint: WHITE },
    n,
  );
  // Cream lines under the windows of either deck.
  for (const y of [1.2, 2.1, 2.62])
    for (const z of [-1, 1])
      bar(
        s.trim,
        [
          [-4.7, y, z * (w + 0.008)],
          [4.7, y, z * (w + 0.008)],
        ],
        0.03,
        CREAM,
        4,
      );
  // Where it goes, over the driver.
  s.trim.box(5.04, 2.24, -0.72, 5.14, 2.56, 0.72, DARK, { bottom: true });
  s.trim.glow = 0.8;
  for (let i = 0; i < 5; i++)
    s.trim.box(5.13, 2.32, -0.56 + i * 0.23, 5.15, 2.48, -0.42 + i * 0.23, rgb(0xffb347));
  s.trim.glow = 0;
  // Doors, on the side of the kerb.
  for (const x of [3.95, -0.35])
    s.trim.box(x - 0.55, 0.42, w - 0.03, x + 0.55, 2.02, w + 0.02, shade(GLASS, 0.8));
  arches(s, VEHICLES.bus.axles, w, 0.48, n, 0.36);
  face(s, { front: 5.1, back: -5.12, w, lampY: 0.84, tailY: 0.9, r: 0.15, bumperY: 0.5 }, n);
  // A tall grille.
  for (let i = 0; i < 6; i++) {
    const z = -0.3 + i * 0.12;
    bar(
      s.trim,
      [
        [5.17, 0.62, z],
        [5.15, 1.14, z],
      ],
      0.02,
      CHROME,
      4,
    );
  }
  mirrors(s, 4.8, 1.7, w);
}

function tractor(s: Shell, n: number): void {
  roundBox(s.paint, 0.05, 0.7, -0.33, 1.62, 1.4, 0.33, 0.2, WHITE, n > 12 ? 4 : 2);
  roundBox(s.trim, 1.54, 0.76, -0.28, 1.7, 1.34, 0.28, 0.08, CREAM, 2);
  roundBox(s.paint, -1.05, 0.6, -0.42, 0.12, 0.98, 0.42, 0.12, shade(WHITE, 0.85), 2);
  for (const z of [-1, 1]) {
    sheet(
      s.paint,
      10,
      2,
      (i, j) => {
        const a = 0.15 + (i / 9) * 2.5;
        return {
          p: [-0.75 + Math.cos(a) * 0.92, 0.78 + Math.sin(a) * 0.92, z * (0.5 + j * 0.44)],
          n: [Math.cos(a), Math.sin(a), 0],
        };
      },
      WHITE,
    );
    s.trim.glow = 1;
    lens(s.trim, [1.68, 1.18, z * 0.2], [1, 0, 0], 0.1, 0.04, LAMP, 12, 3);
    s.trim.glow = 0;
    lens(s.lamps, [-1.12, 0.9, z * 0.36], [-1, 0, 0], 0.07, 0.03, WHITE, 10, 2);
  }
  roundBox(s.trim, -0.98, 1.0, -0.24, -0.5, 1.12, 0.24, 0.05, DARK, 2);
  roundBox(s.trim, -1.06, 1.05, -0.24, -0.94, 1.4, 0.24, 0.05, DARK, 2);
  torus(s.trim, [-0.06, 1.42, 0], [-0.5, 0.86, 0], 0.2, 0.02, DARK, 16, 5);
  bar(
    s.trim,
    [
      [0.98, 1.36, 0.16],
      [0.98, 2.05, 0.16],
      [0.9, 2.16, 0.16],
    ],
    0.045,
    DARK,
    7,
  );
  lens(s.blink, [-1.12, 1.05, -0.38], [-1, 0, 0], 0.05, 0.03, WHITE, 8, 2);
}

function bicycle(s: Shell, n: number): void {
  const k = n > 12 ? 6 : 4;
  const hub = 0.33;
  const tube = (path: P3[], r = 0.018): void => bar(s.paint, path, r, WHITE, k);
  const crank: P3 = [-0.06, 0.29, 0];
  const seat: P3 = [-0.2, 0.86, 0];
  const head: P3 = [0.36, 0.84, 0];
  tube([crank, seat]);
  tube([crank, head]);
  tube([
    [-0.17, 0.77, 0],
    [0.35, 0.8, 0],
  ]);
  for (const z of [-0.05, 0.05]) {
    tube([[-0.5, hub, z], crank], 0.011);
    tube(
      [
        [-0.5, hub, z],
        [-0.17, 0.76, z * 0.4],
      ],
      0.011,
    );
    tube(
      [
        [0.52, hub, z],
        [0.42, 0.66, z * 0.7],
        [0.38, 0.74, 0],
      ],
      0.013,
    );
  }
  tube([
    [0.37, 0.76, 0],
    [0.33, 0.98, 0],
  ]);
  bar(
    s.trim,
    [
      [0.18, 0.98, -0.27],
      [0.3, 1.0, -0.22],
      [0.35, 0.99, 0],
      [0.3, 1.0, 0.22],
      [0.18, 0.98, 0.27],
    ],
    0.013,
    CHROME,
    k,
  );
  ellipsoid(s.trim, [-0.24, 0.9, 0], [0.13, 0.035, 0.075], rgb(0x7a4a35), 10, 6);
  // A wicker basket with bread in it.
  lathe(
    s.trim,
    [0.52, 0.76, 0],
    [0, 1, 0],
    [
      [0, 0],
      [0.1, 0],
      [0.13, 0.17],
      [0.115, 0.17],
      [0.09, 0.04],
    ],
    12,
    WOOD,
  );
  for (const z of [-0.04, 0.04]) ellipsoid(s.trim, [0.52, 0.95, z], [0.03, 0.14, 0.03], rgb(0xd9a054), 7, 6);
  lens(s.lamps, [-0.62, 0.66, 0], [-1, 0, 0], 0.03, 0.02, WHITE, 8, 2);
  s.trim.glow = 1;
  lens(s.trim, [0.47, 0.72, 0], [1, 0, 0], 0.04, 0.03, LAMP, 8, 2);
  s.trim.glow = 0;
}

/** Unit wheel: radius 1, tread 0.62 across. */
function roadWheel(n: number): BufferGeometry {
  const g = new GeoBuilder();
  for (const z of [1, -1]) {
    lathe(
      g,
      [0, 0, 0],
      [0, 0, z],
      [
        [1, 0],
        [1, 0.22],
        [0.95, 0.3],
        [0.7, 0.31],
        [0.7, 0.31],
        [0.64, 0.24],
        [0.4, 0.2],
        [0.4, 0.2],
        [0.34, 0.27],
        [0, 0.31],
      ],
      n,
      [DARK, DARK, DARK, DARK, CREAM, shade(CREAM, 0.85), shade(CREAM, 0.85), CHROME, CHROME, CHROME],
    );
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      lens(g, [Math.cos(a) * 0.53, Math.sin(a) * 0.53, z * 0.225], [0, 0, z], 0.065, 0.01, DARK, 7, 1);
    }
  }
  return g.build();
}

function wireWheel(): BufferGeometry {
  const g = new GeoBuilder();
  torus(g, [0, 0, 0], [0, 0, 1], 0.97, 0.05, DARK, 24, 5);
  torus(g, [0, 0, 0], [0, 0, 1], 0.9, 0.03, CHROME, 24, 4);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const z = i % 2 ? 0.05 : -0.05;
    bar(
      g,
      [
        [0, 0, z],
        [Math.cos(a) * 0.9, Math.sin(a) * 0.9, 0],
      ],
      0.009,
      CHROME,
      3,
    );
  }
  return g.build();
}

const BUILD: Record<Exclude<VehicleKind, 'coupe' | 'scooter'>, (s: Shell, n: number) => void> = {
  hatch,
  van,
  lorry,
  coach,
  bus,
  tractor,
  bicycle,
};

export interface VehicleGeometry {
  paint: BufferGeometry;
  trim: BufferGeometry;
  lamps: BufferGeometry;
  blink: BufferGeometry;
}

/** `fine` for close by. */
export function vehicleGeometry(kind: VehicleKind, fine: boolean): VehicleGeometry {
  const s: Shell = {
    paint: new GeoBuilder(),
    trim: new GeoBuilder(),
    lamps: new GeoBuilder(),
    blink: new GeoBuilder(),
  };
  if (kind === 'coupe') {
    for (const [x, d] of [
      [2.0, 1],
      [-2.0, -1],
    ] as const) {
      lens(s.blink, [x, 0.52, -0.62], [d, 0, 0], 0.055, 0.04, WHITE, 8, 2);
    }
    return { ...trafficCarGeometry(fine ? 0.42 : 0.16), blink: s.blink.build() };
  }
  if (kind === 'scooter') {
    lens(s.lamps, [-0.848, 0.56, 0], [-1, 0.1, 0], 0.05, 0.03, WHITE, 10, 2);
    lens(s.blink, [-0.8, 0.62, -0.14], [-1, 0, 0], 0.035, 0.03, WHITE, 8, 2);
    return { ...scooterGeometry(fine ? 0.6 : 0.3), lamps: s.lamps.build(), blink: s.blink.build() };
  }
  BUILD[kind](s, fine ? 22 : 10);
  if (s.blink.empty) lens(s.blink, [-0.62, 0.7, -0.05], [-1, 0, 0], 0.02, 0.01, WHITE, 6, 1);
  return { paint: s.paint.build(), trim: s.trim.build(), lamps: s.lamps.build(), blink: s.blink.build() };
}

/** Wheel radius and half track at the front and rear; `null` where the model has its own. */
const WHEELS: Record<VehicleKind, { r: readonly [number, number]; z: number; w: number } | null> = {
  hatch: { r: [0.27, 0.27], z: 0.66, w: 0.17 },
  coupe: { r: [0.315, 0.315], z: 0.71, w: 0.2 },
  van: { r: [0.32, 0.32], z: 0.79, w: 0.2 },
  lorry: { r: [0.45, 0.45], z: 0.95, w: 0.27 },
  coach: { r: [0.46, 0.46], z: 1.05, w: 0.27 },
  bus: { r: [0.48, 0.48], z: 1.1, w: 0.3 },
  tractor: { r: [0.42, 0.78], z: 0.72, w: 0.3 },
  bicycle: { r: [0.33, 0.33], z: 0, w: 0.5 },
  scooter: null,
};

const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(1, 0, 0);
const ACROSS = new Vector3(0, 0, 1);

/** World transform of a vehicle; also used to seat its rider. */
export function vehicleMatrix(v: Vehicle, out: Matrix4): Matrix4 {
  if (v.loose) {
    const { q, hull } = v.loose;
    v.loose.origin(hull.cg, place);
    return out.compose(place, turned.set(q.x, q.y, q.z, q.w), unit.setScalar(1));
  }
  const q = turned.setFromAxisAngle(UP, -v.yaw);
  q.multiply(part.setFromAxisAngle(ACROSS, v.pitch));
  if (v.roll) q.multiply(part.setFromAxisAngle(AHEAD, v.roll));
  return out.compose(place.set(v.x, v.y, v.z), q, unit.setScalar(Math.min(1, 0.2 + v.age * 2)));
}
const turned = new Quaternion();
const part = new Quaternion();
const place = new Vector3();
const unit = new Vector3();

class Pool {
  readonly mesh: InstancedMesh;
  constructor(geometry: BufferGeometry, material: Material, size: number, casts: boolean) {
    this.mesh = new InstancedMesh(geometry, material, size);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = casts;
    this.mesh.receiveShadow = casts;
    this.mesh.setColorAt(0, new Color(1, 1, 1));
    this.mesh.count = 0;
  }
  add(m: Matrix4, color?: Color): void {
    const i = this.mesh.count;
    if (i >= this.mesh.instanceMatrix.count) return;
    this.mesh.count = i + 1;
    this.mesh.setMatrixAt(i, m);
    if (color) this.mesh.setColorAt(i, color);
  }
  done(): void {
    this.mesh.visible = this.mesh.count > 0;
    if (!this.mesh.count) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}

/** Most battered vehicles that keep their dents. */
const BATTERED = 10;

/** One vehicle with bodywork of its own, since no other is bent quite like it. */
class Battered {
  readonly group = new Group();
  private readonly shells: Dents[];
  private readonly meshes: InstancedMesh[];

  constructor(
    private readonly v: Vehicle,
    parts: readonly [BufferGeometry, BufferGeometry],
    material: Material,
  ) {
    const own = parts.map((g) => g.clone());
    this.shells = own.map((g, i) => new Dents(g, i === 0));
    this.meshes = own.map((g, i) => {
      // Of one, so that it is painted and lit just as it was among the others.
      const mesh = new InstancedMesh(g, material, 1);
      mesh.setColorAt(0, new Color(i === 0 ? v.color : 0xffffff));
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    });
    this.group.add(...this.meshes);
  }

  /** Takes on whatever has hit it since. */
  show(m: Matrix4): void {
    const { spec, blows } = this.v;
    for (const { knock: k, strength } of blows) {
      const hard = clamp01((strength - 1.5) / 16);
      const size = spec.big ? 1.5 : 1;
      const blow = {
        x: clamp(k.f, -spec.length / 2, spec.length / 2),
        y: clamp(k.h, spec.height * 0.35, spec.height),
        z: clamp(k.r, -spec.width / 2, spec.width / 2),
        nx: k.nf,
        ny: k.nh,
        nz: k.nr,
        depth: 0.05 + 0.25 * hard,
        reach: (0.6 + 0.5 * hard) * size,
      };
      for (const s of this.shells) s.dent(blow);
    }
    blows.length = 0;
    for (const mesh of this.meshes) {
      mesh.setMatrixAt(0, m);
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.group.visible = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
  }
}

/** Mudguards and lips are but one sheet thick, and can be seen from behind. */
const BOTH = { side: DoubleSide, shadowSide: BackSide } as const;

/** Draws whatever the traffic is doing. */
export class VehicleModels {
  readonly group = new Group();
  /** How far fine models and shadows carry. */
  distance = 60;
  private readonly pools = new Map<string, Pool>();
  private readonly battered = new Map<Vehicle, Battered>();
  private readonly material: Material;
  private readonly m = new Matrix4();
  private readonly wheel = new Matrix4();
  private readonly mirror = new Matrix4().makeScale(1, 1, -1);
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly p = new Vector3();
  private readonly color = new Color();
  private readonly dim = new Color();
  private readonly lit = new Color(3.4, 0.4, 0.2);
  private readonly amber = new Color(3, 1.15, 0.1);
  private readonly steady = new Color(1, 1, 1);

  constructor(kinds: readonly VehicleKind[] = VEHICLE_KINDS, limit = 48) {
    const lacquer = (this.material = surfaceMaterial({ mottle: 0.03, gloss: 'paint', ...BOTH }));
    const material = surfaceMaterial({ mottle: 0.03, gloss: 'glass', ...BOTH });
    const glow = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
    const add = (key: string, geometry: BufferGeometry, m: Material, size: number, casts: boolean): void => {
      const pool = new Pool(geometry, m, size, casts);
      this.pools.set(key, pool);
      this.group.add(pool.mesh);
    };
    for (const kind of kinds) {
      for (const fine of [true, false]) {
        const g = vehicleGeometry(kind, fine);
        const tag = `${kind}${fine ? '+' : '-'}`;
        add(`${tag}paint`, g.paint, lacquer, limit, true);
        add(`${tag}trim`, g.trim, material, limit, true);
        if (!fine) continue;
        add(`${kind}lamps`, g.lamps, glow, limit, false);
        add(`${kind}blink`, g.blink, glow, limit * 2, false);
      }
    }
    add('wheel', roadWheel(18), material, limit * 4, true);
    add('wire', wireWheel(), material, limit * 2, true);
  }

  /** Its own bodywork, once it has been hit and as long as there are not too many like it. */
  private bodyOf(v: Vehicle): Battered | null {
    const had = this.battered.get(v);
    if (had || !v.blows.length || this.battered.size >= BATTERED) return had ?? null;
    const [paint, trim] = ['paint', 'trim'].map((k) => this.pools.get(`${v.kind}+${k}`)!.mesh.geometry);
    const made = new Battered(v, [paint!, trim!], this.material);
    this.battered.set(v, made);
    this.group.add(made.group);
    return made;
  }

  /** `all` are the vehicles there are, and `vehicles` those in view. */
  update(
    vehicles: readonly Vehicle[],
    x: number,
    z: number,
    time: number,
    all: readonly Vehicle[] = vehicles,
  ): void {
    for (const [v, b] of this.battered) {
      b.group.visible = false;
      if (all.includes(v)) continue;
      b.dispose();
      this.battered.delete(v);
    }
    for (const p of this.pools.values()) p.mesh.count = 0;
    // Tail lamps, brighter once it gets dark.
    this.dim.setRGB(0.36, 0.035, 0.025).multiplyScalar(1 + 3 * AIR.uLamps.value);
    const on = (time * 1.4) % 1 < 0.55;
    for (const v of vehicles) {
      const d = Math.hypot(v.x - x, v.z - z);
      const near = d < this.distance;
      const tag = `${v.kind}${near ? '+' : '-'}`;
      vehicleMatrix(v, this.m);
      const own = this.bodyOf(v);
      if (own) own.show(this.m);
      else {
        this.pools.get(`${tag}paint`)!.add(this.m, this.color.setHex(v.color));
        this.pools.get(`${tag}trim`)!.add(this.m, this.steady);
      }
      const dead = v.harm > WRECKED;
      if (!dead) this.pools.get(`${v.kind}lamps`)!.add(this.m, v.braking ? this.lit : this.dim);
      if ((v.signal || v.dazed > 0) && on && !dead) {
        const blink = this.pools.get(`${v.kind}blink`)!;
        if (v.signal < 0 || v.dazed > 0) blink.add(this.m, this.amber);
        if (v.signal > 0 || v.dazed > 0) blink.add(this.wheel.copy(this.m).multiply(this.mirror), this.amber);
      }
      const w = WHEELS[v.kind];
      if (!w || d > this.distance * 3) continue;
      const pool = this.pools.get(w.z ? 'wheel' : 'wire')!;
      for (const end of [0, 1] as const) {
        const r = w.r[end];
        for (const side of w.z ? [-1, 1] : [0]) {
          this.q.setFromAxisAngle(UP, end === 0 ? -v.steer : 0);
          this.q.multiply(part.setFromAxisAngle(ACROSS, -v.rolled / r));
          this.wheel.compose(
            this.p.set(v.spec.axles[end], r, side * w.z),
            this.q,
            this.s.set(r, r, w.w / 0.62),
          );
          pool.add(this.wheel.premultiply(this.m), this.steady);
        }
      }
    }
    for (const p of this.pools.values()) p.done();
  }
}
