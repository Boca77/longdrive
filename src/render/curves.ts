/** Curved building blocks: smooth surfaces, swept tubes, turned parts and rounded boxes. */
import { lerp, TAU } from '../core/math';
import type { GeoBuilder, P3, Rgb } from './geo';

/** A point on a surface with its outward normal. */
export interface Spot {
  p: P3;
  n: P3;
}

export type Tint = Rgb | ((p: P3) => Rgb);

export const add3 = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub3 = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot3 = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit3 = (a: P3): P3 => {
  // Not `hypot`, which takes many times as long: this is asked for every point there is.
  const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix3 = (a: P3, b: P3, t: number): P3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

/** `n + 1` evenly spaced values from `a` to `b`. */
export const steps = (a: number, b: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

/** Moves a spot off its surface. */
export const lift = (s: Spot, out: number): Spot => ({ p: add3(s.p, s.n, out), n: s.n });

/** Adds a triangle wound to agree with the normals of its corners. */
function facing(g: GeoBuilder, i: number, j: number, k: number, a: Spot, b: Spot, c: Spot): void {
  const [p, q, r] = [a.p, b.p, c.p];
  const ux = q[0] - p[0];
  const uy = q[1] - p[1];
  const uz = q[2] - p[2];
  const vx = r[0] - p[0];
  const vy = r[1] - p[1];
  const vz = r[2] - p[2];
  const x = uy * vz - uz * vy;
  const y = uz * vx - ux * vz;
  const z = ux * vy - uy * vx;
  if (x * x + y * y + z * z < 1e-20) return;
  const [l, m, n] = [a.n, b.n, c.n];
  const side = x * (l[0] + m[0] + n[0]) + y * (l[1] + m[1] + n[1]) + z * (l[2] + m[2] + n[2]);
  if (side >= 0) g.face(i, j, k);
  else g.face(i, k, j);
}

/** Smooth grid of spots. Winding follows the normals, so callers never think about it. */
export function sheet(
  g: GeoBuilder,
  rows: number,
  cols: number,
  at: (i: number, j: number) => Spot,
  color: Tint,
): void {
  // Only ever two rows are needed at once. Points are numbered in the order they come.
  let before: Spot[] = [];
  let first = 0;
  for (let i = 0; i < rows; i++) {
    const row: Spot[] = [];
    for (let j = 0; j < cols; j++) {
      const s = at(i, j);
      row.push(s);
      const id = g.vertex(s.p, s.n, typeof color === 'function' ? color(s.p) : color);
      if (i === 0 && j === 0) first = id;
    }
    const low = first + (i - 1) * cols;
    const high = low + cols;
    for (let j = 0; i > 0 && j < cols - 1; j++) {
      const [a, b, c, d] = [before[j]!, before[j + 1]!, row[j + 1]!, row[j]!];
      facing(g, low + j, low + j + 1, high + j + 1, a, b, c);
      facing(g, low + j, high + j + 1, high + j, a, c, d);
    }
    before = row;
  }
}

const circles = new Map<number, { cos: Float64Array; sin: Float64Array }>();

/** Cosine and sine of every step round a circle, both ends included. */
function circle(sides: number): { cos: Float64Array; sin: Float64Array } {
  let c = circles.get(sides);
  if (!c) {
    const turn = Float64Array.from({ length: sides + 1 }, (_, k) => (k / sides) * TAU);
    circles.set(sides, (c = { cos: turn.map(Math.cos), sin: turn.map(Math.sin) }));
  }
  return c;
}

/** Outward normal of a parametric surface by central differences. */
export function surfaceNormal(
  f: (u: number, v: number) => P3,
  u: number,
  v: number,
  inside: (p: P3) => P3,
  e = 1e-3,
): P3 {
  const du = sub3(f(u + e, v), f(u - e, v));
  const dv = sub3(f(u, v + e), f(u, v - e));
  const n = unit3(cross3(du, dv));
  const p = f(u, v);
  return dot3(n, sub3(p, inside(p))) < 0 ? [-n[0], -n[1], -n[2]] : n;
}

/** Any two axes completing `dir` to a right-handed frame. */
function basis(dir: P3): [P3, P3] {
  const side = unit3(Math.abs(dir[1]) > 0.9 ? cross3(dir, [1, 0, 0]) : cross3([0, 1, 0], dir));
  return [side, cross3(dir, side)];
}

/**
 * Turned part: a profile of [radius, distance along `dir`] revolved about an axis.
 * Repeat a profile point to get a crisp edge there.
 */
export function lathe(
  g: GeoBuilder,
  origin: P3,
  dir: P3,
  profile: readonly (readonly [number, number])[],
  sides: number,
  color: Tint | readonly Rgb[],
): void {
  const axis = unit3(dir);
  const [a, b] = basis(axis);
  const { cos, sin } = circle(sides);
  const spot = (i: number, k: number, slope: readonly [number, number]): Spot => {
    const [r, h] = profile[i]!;
    const c = cos[k]!;
    const s = sin[k]!;
    const radial: P3 = [a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s];
    return {
      p: add3(add3(origin, axis, h), radial, r),
      n: unit3(add3([radial[0] * slope[0], radial[1] * slope[0], radial[2] * slope[0]], axis, slope[1])),
    };
  };
  const same = (i: number): boolean => {
    const p = profile[i];
    const q = profile[i + 1];
    return !p || !q || Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6;
  };
  /** Normal in the (radius, height) plane, from the neighbouring segments. */
  const slope = (i: number): [number, number] => {
    let r = 0;
    let h = 0;
    for (const k of [i - 1, i]) {
      if (same(k)) continue;
      const p = profile[k]!;
      const q = profile[k + 1]!;
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      r += (q[1] - p[1]) / l;
      h -= (q[0] - p[0]) / l;
    }
    return [r, h];
  };
  for (let i = 0; i < profile.length - 1; i++) {
    if (same(i)) continue;
    const pair = [slope(i), slope(i + 1)] as const;
    const spots: Spot[] = [];
    const ids: number[] = [];
    for (let e = 0; e < 2; e++) {
      for (let k = 0; k <= sides; k++) {
        const s = spot(i + e, k, pair[e]!);
        spots.push(s);
        const c =
          typeof color === 'function'
            ? color(s.p)
            : typeof color[0] === 'number'
              ? (color as Rgb)
              : (color as readonly Rgb[])[Math.min(i + e, color.length - 1)]!;
        ids.push(g.vertex(s.p, s.n, c));
      }
    }
    for (let k = 0; k < sides; k++) {
      const [b, c, d] = [k + 1, k + sides + 2, k + sides + 1];
      facing(g, ids[k]!, ids[b]!, ids[c]!, spots[k]!, spots[b]!, spots[c]!);
      facing(g, ids[k]!, ids[c]!, ids[d]!, spots[k]!, spots[c]!, spots[d]!);
    }
  }
}

/** Round bar through a list of points, with softly rounded ends. */
export function bar(
  g: GeoBuilder,
  path: readonly P3[],
  radius: number | ((t: number) => number),
  color: Tint,
  sides = 6,
  closed = false,
): void {
  const n = path.length;
  const count = closed ? n + 1 : n;
  const at = (i: number): P3 => path[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))]!;
  let side: P3 | null = null;
  const rings: { c: P3; t: P3; a: P3; b: P3; r: number }[] = [];
  for (let i = 0; i < count; i++) {
    const t = unit3(sub3(at(i + 1), at(i - 1)));
    // Carry the previous frame along so the section never twists.
    const from: P3 = side ?? basis(t)[0];
    const a = unit3(add3(from, t, -dot3(from, t)));
    side = a;
    const r = typeof radius === 'number' ? radius : radius(i / (count - 1));
    rings.push({ c: at(i), t, a, b: cross3(t, a), r });
  }
  const { cos, sin } = circle(sides);
  const spots = (k: number, i: number): Spot => {
    const ring = rings[i]!;
    const c = cos[k]!;
    const s = sin[k]!;
    const m: P3 = [
      ring.a[0] * c + ring.b[0] * s,
      ring.a[1] * c + ring.b[1] * s,
      ring.a[2] * c + ring.b[2] * s,
    ];
    return { p: add3(ring.c, m, ring.r), n: m };
  };
  sheet(g, sides + 1, count, spots, color);
  // Wire-thin bars need no rounded ends.
  if (closed || rings[0]!.r < 0.0125) return;
  for (const [i, d] of [
    [0, -1],
    [count - 1, 1],
  ] as const) {
    const ring = rings[i]!;
    if (ring.r < 1e-4) continue;
    const dir: P3 = [ring.t[0] * d, ring.t[1] * d, ring.t[2] * d];
    lens(g, ring.c, dir, ring.r, ring.r * 0.6, color, sides, 1);
  }
}

/** Shallow dome facing `dir`: lamp lenses, caps, buttons. */
export function lens(
  g: GeoBuilder,
  center: P3,
  dir: P3,
  r: number,
  bulge: number,
  color: Tint,
  sides = 16,
  rings = 3,
): void {
  const axis = unit3(dir);
  const [a, b] = basis(axis);
  sheet(
    g,
    rings + 1,
    sides + 1,
    (i, k) => {
      const w = (i / rings) * (Math.PI / 2);
      const t = (k / sides) * TAU;
      const q = Math.sin(w);
      const c = Math.cos(t) * q;
      const s = Math.sin(t) * q;
      const h = Math.cos(w);
      const radial: P3 = [a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s];
      return {
        p: add3(add3(center, radial, r), axis, h * bulge),
        n: unit3(add3(add3([0, 0, 0], radial, Math.max(bulge, 1e-3)), axis, Math.max(h, 0.02) * r)),
      };
    },
    color,
  );
}

export function ellipsoid(
  g: GeoBuilder,
  c: P3,
  r: P3,
  color: Tint,
  sides = 10,
  rings = 6,
  from = 0,
  to = Math.PI,
): void {
  const { cos, sin } = circle(sides);
  const out = Array.from({ length: rings + 1 }, (_, i) => Math.sin(lerp(from, to, i / rings)));
  const up = Array.from({ length: rings + 1 }, (_, i) => Math.cos(lerp(from, to, i / rings)));
  sheet(
    g,
    rings + 1,
    sides + 1,
    (i, k) => {
      const x = out[i]! * cos[k]!;
      const y = up[i]!;
      const z = out[i]! * sin[k]!;
      return {
        p: [c[0] + x * r[0], c[1] + y * r[1], c[2] + z * r[2]],
        n: unit3([x / r[0], y / r[1], z / r[2]]),
      };
    },
    color,
  );
}

/** Ring with a round section, for bezels and rims. */
export function torus(
  g: GeoBuilder,
  c: P3,
  dir: P3,
  r: number,
  tube: number,
  color: Tint,
  sides = 18,
  section = 6,
): void {
  const profile = Array.from({ length: section + 1 }, (_, i) => {
    const t = (i / section) * TAU;
    return [r + Math.cos(t) * tube, Math.sin(t) * tube] as const;
  });
  lathe(g, c, dir, profile, sides, color);
}

/**
 * Box with rolled edges and corners. `seg` is the number of steps per half edge.
 * `only: 'front'` keeps just the +z face, for panels fixed to a wall.
 */
export function roundBox(
  g: GeoBuilder,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  radius: number,
  color: Tint,
  seg = 1,
  only?: 'front',
): void {
  const half: P3 = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2];
  const mid: P3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  const r = Math.min(radius, ...half);
  // Direction samples across one face: an arc, the flat, and an arc.
  const line: { s: number; w: number }[] = [];
  for (let i = 0; i <= seg; i++) line.push({ s: -1, w: -Math.tan(((1 - i / seg) * Math.PI) / 4) });
  for (let i = 0; i <= seg; i++) line.push({ s: 1, w: Math.tan(((i / seg) * Math.PI) / 4) });
  for (let axis = 0; axis < 3; axis++) {
    for (const sign of [-1, 1]) {
      if (only && !(axis === 2 && sign === 1)) continue;
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      sheet(
        g,
        line.length,
        line.length,
        (i, j) => {
          const d: [number, number, number] = [0, 0, 0];
          d[axis] = sign;
          d[u] = line[i]!.w;
          d[v] = line[j]!.w;
          const n = unit3(d);
          const core: [number, number, number] = [0, 0, 0];
          core[axis] = sign * (half[axis]! - r);
          core[u] = line[i]!.s * (half[u]! - r);
          core[v] = line[j]!.s * (half[v]! - r);
          return { p: add3(add3(mid, core), n, r), n };
        },
        color,
      );
    }
  }
}

/** Flat ribbon lying on a surface along a list of spots: shut lines, pinstripes, seals. */
export function ribbon(
  g: GeoBuilder,
  path: readonly Spot[],
  width: number,
  color: Tint,
  out = 0.004,
  closed = false,
): void {
  const n = path.length;
  const count = closed ? n + 1 : n;
  const at = (i: number): Spot => path[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))]!;
  sheet(
    g,
    count,
    2,
    (i, j) => {
      const s = at(i);
      const t = unit3(sub3(at(i + 1).p, at(i - 1).p));
      const across = unit3(cross3(s.n, t));
      return { p: add3(add3(s.p, across, (j - 0.5) * width), s.n, out), n: s.n };
    },
    color,
  );
}

/**
 * Sweeps an [outward, up] section along spots, using their normals as "outward".
 * `scale` shrinks the section along the path, for tapered ends.
 */
export function moulding(
  g: GeoBuilder,
  path: readonly Spot[],
  section: readonly (readonly [number, number])[],
  color: Tint,
  scale: (t: number) => number = () => 1,
): void {
  const last = section.length - 1;
  sheet(
    g,
    path.length,
    section.length,
    (i, j) => {
      const s = path[i]!;
      const k = scale(i / (path.length - 1));
      const [o, h] = section[j]!;
      const [ao, ah] = section[Math.max(0, j - 1)]!;
      const [bo, bh] = section[Math.min(last, j + 1)]!;
      const l = Math.hypot(bo - ao, bh - ah) || 1;
      const no = (bh - ah) / l;
      const nh = -(bo - ao) / l;
      return {
        p: [s.p[0] + s.n[0] * o * k, s.p[1] + h * k, s.p[2] + s.n[2] * o * k],
        n: unit3([s.n[0] * no, nh, s.n[2] * no]),
      };
    },
    color,
  );
}

/** Smooth curve through [x, y] points (Catmull-Rom on uneven spacing). */
export function curve(points: readonly (readonly [number, number])[]): (x: number) => number {
  const n = points.length;
  const slope = points.map((_, i) => {
    const a = points[Math.max(0, i - 1)]!;
    const b = points[Math.min(n - 1, i + 1)]!;
    return (b[1] - a[1]) / (b[0] - a[0]);
  });
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > points[i + 1]![0]) i++;
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[i + 1]!;
    const h = x1 - x0;
    const t = (x - x0) / h;
    // Straight on beyond the ends.
    if (t < 0) return y0 + slope[0]! * (x - x0);
    if (t > 1) return y1 + slope[n - 1]! * (x - x1);
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * y0 +
      (t3 - 2 * t2 + t) * h * slope[i]! +
      (3 * t2 - 2 * t3) * y1 +
      (t3 - t2) * h * slope[i + 1]!
    );
  };
}
