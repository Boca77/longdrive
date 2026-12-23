/**
 * The coupe's bodywork as smooth functions. Panels, trim, decals and lamps all sample these, so
 * everything follows the same curves.
 *
 * Model space: +x forward, +y up, +z right, origin on the ground between the axles.
 */
import { clamp, lerp, smoothstep } from '../../core/math';
import { SPEC } from '../../vehicle/car';
import { curve, lift, type Spot, surfaceNormal, unit3 } from '../curves';
import type { P3 } from '../geo';

export const NOSE = 2.07;
export const TAIL = -2.05;
export const AXLE_F: number = SPEC.front;
export const AXLE_R: number = -SPEC.rear;
export const ARCH_R = 0.362;
export const ARCH_Y = 0.318;

/** Where the straight flanks end and the rounded nose and tail begin. */
const FRONT = 1.22;
const REAR = -1.2;
const LF = NOSE - FRONT;
const LR = REAR - TAIL;
const NF = 3.3;
const NR = 3.1;

const HALF_PI = Math.PI / 2;
const bump = (d: number, w: number): number => Math.exp(-((d / w) ** 2));

/** Top of the wings, seen from the side: falls to the nose, kicks up over the rear wheels. */
export const beltLine = curve([
  [TAIL, 0.822],
  [-1.72, 0.862],
  [-1.25, 0.888],
  [-0.65, 0.872],
  [0.05, 0.858],
  [0.7, 0.868],
  [1.2, 0.852],
  [1.65, 0.8],
  [NOSE, 0.72],
]);

/** Swelling around each wheel. */
function flare(x: number, y: number): number {
  let f = 0;
  for (const a of [AXLE_F, AXLE_R]) {
    const r = Math.hypot(x - a, (y - ARCH_Y) * 0.92);
    f = Math.max(f, smoothstep(ARCH_R + 0.27, ARCH_R - 0.02, r));
  }
  return f * 0.052;
}

/** Half width of the flanks before the ends curve in. */
export function halfWidth(x: number, y: number): number {
  const waist = 0.786 + 0.024 * bump(x - AXLE_F, 0.62) + 0.034 * bump(x - AXLE_R - 0.05, 0.6);
  const below = Math.max(0, 0.6 - y);
  const above = Math.max(0, y - 0.6);
  return waist - 0.52 * below * below - 0.55 * above * above + flare(x, y);
}

export const sill = (x: number): number =>
  0.232 + 0.05 * smoothstep(1.62, NOSE, x) + 0.1 * smoothstep(-1.62, TAIL, x);

export function lowerEdge(x: number): number {
  for (const a of [AXLE_F, AXLE_R]) {
    const d = Math.abs(x - a);
    if (d < ARCH_R) return Math.max(sill(x), ARCH_Y + Math.sqrt(ARCH_R * ARCH_R - d * d));
  }
  return sill(x);
}

/** How far the nose or tail leans in at height `y`, relative to its foremost point. */
function lean(front: boolean, y: number): number {
  const d = y - (front ? 0.55 : 0.6);
  return front ? (d > 0 ? -0.5 : -0.95) * d * d : (d > 0 ? 0.35 : 1.1) * d * d;
}

/**
 * Half the outline of the car seen from above, as one parameter: -1 is the middle of the tail,
 * 0 and 1 are the ends of the straight flank, 2 is the middle of the nose.
 */
function outline(u: number): { x: number; side: number; k: number } {
  if (u < 0) {
    const t = Math.min(1, -u) * HALF_PI;
    const k = Math.sin(t) ** (2 / NR);
    return { x: REAR - LR * k, side: Math.max(0, Math.cos(t)) ** (2 / NR), k };
  }
  if (u > 1) {
    const t = Math.min(1, u - 1) * HALF_PI;
    const k = Math.sin(t) ** (2 / NF);
    return { x: FRONT + LF * k, side: Math.max(0, Math.cos(t)) ** (2 / NF), k };
  }
  return { x: lerp(REAR, FRONT, u), side: 1, k: 0 };
}

/** Outline parameter for a distance along the car. */
export function uAt(x: number): number {
  if (x > FRONT) return 1 + Math.asin(Math.min(1, (x - FRONT) / LF) ** (NF / 2)) / HALF_PI;
  if (x < REAR) return -Math.asin(Math.min(1, (REAR - x) / LR) ** (NR / 2)) / HALF_PI;
  return (x - REAR) / (FRONT - REAR);
}

/** Outline parameter on the nose or tail for a distance from the centre line. */
export function uAcross(z: number, y: number, front: boolean): number {
  let u = front ? 1.6 : -0.6;
  const n = front ? NF : NR;
  for (let i = 0; i < 3; i++) {
    const q = clamp(Math.abs(z) / halfWidth(outline(u).x, y), 0, 1);
    const t = Math.acos(q ** (n / 2)) / HALF_PI;
    u = front ? 1 + t : -t;
  }
  return u;
}

/** Shoulder radii: tight along the flanks, generous over the nose and tail. */
const shoulder = (k: number): { inset: number; rise: number } => ({
  inset: lerp(0.105, 0.2, k * k),
  rise: lerp(0.105, 0.135, k * k),
});

/** Height of bonnet, scuttle and boot at a point, including wing crests and a power bulge. */
export function deckY(x: number, z: number): number {
  const a = Math.abs(z);
  const crown = 0.03 * (1 - (z / 0.7) ** 2);
  const bonnet = smoothstep(0.75, 1.0, x) * smoothstep(2.02, 1.55, x);
  const crest =
    0.016 * bump(a - 0.6, 0.1) * smoothstep(0.7, 1.1, Math.abs(x)) * smoothstep(2.0, 1.6, Math.abs(x));
  const bulge = 0.026 * smoothstep(0.36, 0.2, a) * bonnet;
  return beltLine(clamp(x, TAIL, NOSE)) + crown + crest + bulge;
}

/**
 * The skin. `g` below 0 is metres under the start of the shoulder; 0 to 1 rolls over the shoulder
 * onto the deck.
 */
function skinPoint(u: number, g: number): P3 {
  const o = outline(u);
  const s = shoulder(o.k);
  const front = u > 0.5;
  const edge = beltLine(o.x) - s.rise;
  const y = g < 0 ? edge + g : edge;
  const x = o.x + lean(front, y) * o.k ** 4;
  const z = halfWidth(o.x, y) * o.side;
  if (g <= 0) return [x, y, z];
  // Inward along the outline's own normal.
  const n = front ? NF : NR;
  const nx = o.k > 0 ? (o.k ** (n - 1) / (front ? LF : LR)) * (front ? 1 : -1) : 0;
  const nz = o.side ** (n - 1) / 0.8;
  const l = Math.hypot(nx, nz) || 1;
  const w = Math.min(g, 1.2) * HALF_PI;
  const d = s.inset * (1 - Math.cos(w));
  const px = x - (nx / l) * d;
  const pz = Math.max(0, z - (nz / l) * d);
  const top = deckY(px, pz);
  return [px, lerp(edge, top, Math.sin(w)), pz];
}

const core = (p: P3): P3 => [clamp(p[0], -1.25, 1.25), 0.5, 0];
const mirror = (s: Spot, side: number): Spot =>
  side > 0 ? s : { p: [s.p[0], s.p[1], -s.p[2]], n: [s.n[0], s.n[1], -s.n[2]] };

/** Top of the vertical part of the skin at an outline parameter. */
export const edgeY = (u: number): number => {
  const o = outline(u);
  return beltLine(o.x) - shoulder(o.k).rise;
};

export const outlineX = (u: number): number => outline(u).x;

export function skin(u: number, g: number, side: number, out = 0): Spot {
  // Stay a hair off the centre line, where the two halves meet and the slope is undefined.
  const v = clamp(u, -0.9985, 1.9985);
  const n = surfaceNormal(skinPoint, v, Math.min(g, 0.995), core);
  const flat: P3 = u <= -1 || u >= 2 ? unit3([n[0], n[1], 0]) : n;
  const p = skinPoint(clamp(u, -1, 2), g);
  return mirror(lift({ p, n: flat }, out), side);
}

/** Spot on a flank at a distance along the car and a height. */
export const flank = (x: number, y: number, side: number, out = 0): Spot => {
  const u = uAt(x);
  return skin(u, y - edgeY(u), side, out);
};

/** Spot on the nose or tail at a signed distance from the centre line and a height. */
export const across = (z: number, y: number, front: boolean, out = 0): Spot => {
  const u = uAcross(z, y, front);
  return skin(u, y - edgeY(u), z < 0 ? -1 : 1, out);
};

/** Spot on the bonnet or boot. */
export function deck(x: number, z: number, out = 0): Spot {
  const e = 2e-3;
  const n = unit3([
    -(deckY(x + e, z) - deckY(x - e, z)) / (2 * e),
    1,
    -(deckY(x, z + e) - deckY(x, z - e)) / (2 * e),
  ]);
  return lift({ p: [x, deckY(x, z), z], n }, out);
}

// --- Cabin -------------------------------------------------------------------------------------

const CF = 0.42;
const CR = 0.4;
const NC = 2.7;

const cabinAt = (t: number): { xf: number; xr: number; z: number; y: number } => {
  const b = Math.sin(Math.PI * clamp(t, 0, 1));
  return {
    xf: lerp(0.83, 0.17, t) + 0.035 * b,
    xr: lerp(-1.4, -0.8, t) - 0.045 * b,
    z: lerp(0.728, 0.572, t) + 0.03 * b,
    y: lerp(0.86, 1.262, t),
  };
};

export const roofY = (x: number, z: number): number =>
  1.338 - 0.075 * ((x + 0.3) / 0.62) ** 2 * 0.62 - 0.04 * (z / 0.52) ** 2;

/** Cabin outline: same convention as the body, -1 at the back to 2 at the front. */
function cabinPoint(u: number, t: number): P3 {
  const c = cabinAt(Math.min(t, 1));
  const rear = c.xr + CR;
  const front = c.xf - CF;
  let x: number;
  let z = c.z;
  let nx = 0;
  let nz = 1;
  if (u >= 0 && u <= 1) x = lerp(rear, front, u);
  else {
    const f = u > 1;
    const w = Math.min(1, f ? u - 1 : -u) * HALF_PI;
    const k = Math.sin(w) ** (2 / NC);
    const s = Math.max(0, Math.cos(w)) ** (2 / NC);
    x = f ? front + CF * k : rear - CR * k;
    z = c.z * s;
    nx = ((f ? 1 : -1) * k ** (NC - 1)) / (f ? CF : CR);
    nz = s ** (NC - 1) / c.z;
  }
  if (t <= 1) return [x, c.y, z];
  const l = Math.hypot(nx, nz) || 1;
  const w = Math.min(t - 1, 1.2) * HALF_PI;
  const d = 0.11 * (1 - Math.cos(w));
  const px = x - (nx / l) * d;
  const pz = Math.max(0, z - (nz / l) * d);
  return [px, lerp(c.y, roofY(px, pz), Math.sin(w)), pz];
}

const cabinCore = (p: P3): P3 => [clamp(p[0], -0.8, 0.2), 0.9, 0];

/** Cabin side: `t` from belt (0) to roof edge (1), then rolling onto the roof (2). */
export function cabin(u: number, t: number, side: number, out = 0): Spot {
  const v = clamp(u, -0.9985, 1.9985);
  const n = surfaceNormal(cabinPoint, v, Math.min(t, 1.995), cabinCore);
  const flat: P3 = u <= -1 || u >= 2 ? unit3([n[0], n[1], 0]) : n;
  return mirror(lift({ p: cabinPoint(clamp(u, -1, 2), t), n: flat }, out), side);
}

/** Cabin parameter for a distance along the car at height `t`. */
export function cabinAlong(x: number, t: number): number {
  const c = cabinAt(t);
  const rear = c.xr + CR;
  const front = c.xf - CF;
  if (x > front) return 1 + Math.asin(Math.min(1, (x - front) / CF) ** (NC / 2)) / HALF_PI;
  if (x < rear) return -Math.asin(Math.min(1, (rear - x) / CR) ** (NC / 2)) / HALF_PI;
  return (x - rear) / (front - rear);
}

/** Cabin parameter on a screen for `q`, the fraction of the half width from the centre line. */
export const cabinAcross = (q: number, front: boolean): number => {
  const w = Math.acos(clamp(q, 0, 1) ** (NC / 2)) / HALF_PI;
  return front ? 1 + w : -w;
};

export function roof(x: number, z: number, out = 0): Spot {
  const e = 2e-3;
  const n = unit3([
    -(roofY(x + e, z) - roofY(x - e, z)) / (2 * e),
    1,
    -(roofY(x, z + e) - roofY(x, z - e)) / (2 * e),
  ]);
  return lift({ p: [x, roofY(x, z), z], n }, out);
}
