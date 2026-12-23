/**
 * The bodywork as smooth functions. Panels, trim, decals and lamps all sample these, so
 * everything follows the same curves.
 *
 * Model space: +x forward, +y up, +z right, origin on the ground between the axles.
 */
import { clamp, lerp, smoothstep } from '../../core/math';
import { lift, type Spot, surfaceNormal, unit3 } from '../curves';
import type { P3 } from '../geo';
import { type Design, DESIGNS } from './design';

/** The car being built. Everything below, and the parts in body.ts, follow it. */
export let D: Design = DESIGNS.rondine;

/** Builds something of another design. */
export function shaped<T>(design: Design, build: () => T): T {
  const before = D;
  D = design;
  try {
    return build();
  } finally {
    D = before;
  }
}

const lengthF = (): number => D.nose - D.front;
const lengthR = (): number => D.rear - D.tail;

const HALF_PI = Math.PI / 2;
const bump = (d: number, w: number): number => Math.exp(-((d / w) ** 2));

export const beltLine = (x: number): number => D.belt(x);

/** Swelling around each wheel. */
function flare(x: number, y: number): number {
  let f = 0;
  for (const a of [D.axleF, D.axleR]) {
    const r = Math.hypot(x - a, (y - D.archY) * 0.92);
    f = Math.max(f, smoothstep(D.archR + D.flare[1], D.archR - 0.02, r));
  }
  return f * D.flare[0];
}

/** Half width of the flanks before the ends curve in. */
export function halfWidth(x: number, y: number): number {
  const waist = D.waist + D.haunch[0] * bump(x - D.axleF, 0.62) + D.haunch[1] * bump(x - D.axleR - 0.05, 0.6);
  const below = Math.max(0, D.waistY - y);
  const above = Math.max(0, y - D.waistY);
  return waist - D.under * below * below - D.tumble * above * above + flare(x, y);
}

export const sill = (x: number): number =>
  D.sill[0] +
  D.sill[1] * smoothstep(D.nose - 0.45, D.nose, x) +
  D.sill[2] * smoothstep(D.tail + 0.43, D.tail, x);

export function lowerEdge(x: number): number {
  for (const a of [D.axleF, D.axleR]) {
    const d = Math.abs(x - a);
    if (d < D.archR) return Math.max(sill(x), D.archY + Math.sqrt(D.archR * D.archR - d * d));
  }
  return sill(x);
}

/** How far the nose or tail leans in at height `y`, relative to its foremost point. */
function lean(front: boolean, y: number): number {
  const [at, over, under] = front ? D.leanF : D.leanR;
  const d = y - at;
  return (d > 0 ? over : under) * d * d;
}

/**
 * Half the outline of the car seen from above, as one parameter: -1 is the middle of the tail,
 * 0 and 1 are the ends of the straight flank, 2 is the middle of the nose.
 */
function outline(u: number): { x: number; side: number; k: number } {
  if (u < 0) {
    const t = Math.min(1, -u) * HALF_PI;
    const k = Math.sin(t) ** (2 / D.squareR);
    return { x: D.rear - lengthR() * k, side: Math.max(0, Math.cos(t)) ** (2 / D.squareR), k };
  }
  if (u > 1) {
    const t = Math.min(1, u - 1) * HALF_PI;
    const k = Math.sin(t) ** (2 / D.squareF);
    return { x: D.front + lengthF() * k, side: Math.max(0, Math.cos(t)) ** (2 / D.squareF), k };
  }
  return { x: lerp(D.rear, D.front, u), side: 1, k: 0 };
}

/** Outline parameter for a distance along the car. */
export function uAt(x: number): number {
  if (x > D.front) return 1 + Math.asin(Math.min(1, (x - D.front) / lengthF()) ** (D.squareF / 2)) / HALF_PI;
  if (x < D.rear) return -Math.asin(Math.min(1, (D.rear - x) / lengthR()) ** (D.squareR / 2)) / HALF_PI;
  return (x - D.rear) / (D.front - D.rear);
}

/** Outline parameter on the nose or tail for a distance from the centre line. */
export function uAcross(z: number, y: number, front: boolean): number {
  let u = front ? 1.6 : -0.6;
  const n = front ? D.squareF : D.squareR;
  for (let i = 0; i < 3; i++) {
    const q = clamp(Math.abs(z) / halfWidth(outline(u).x, y), 0, 1);
    const t = Math.acos(q ** (n / 2)) / HALF_PI;
    u = front ? 1 + t : -t;
  }
  return u;
}

/** Shoulder radii: tight along the flanks, generous over the nose and tail. */
const shoulder = (k: number): { inset: number; rise: number } => ({
  inset: lerp(D.shoulderIn[0], D.shoulderIn[1], k * k),
  rise: lerp(D.shoulderUp[0], D.shoulderUp[1], k * k),
});

/** Height of bonnet, scuttle and boot at a point, including wing crests and a power bulge. */
export function deckY(x: number, z: number): number {
  const a = Math.abs(z);
  const crown = D.crown * (1 - (z / 0.7) ** 2);
  const base = D.cabin.front[0];
  const bonnet = smoothstep(base - 0.08, base + 0.17, x) * smoothstep(D.nose - 0.05, D.nose - 0.52, x);
  const ends = smoothstep(0.7, 1.1, Math.abs(x)) * smoothstep(D.nose - 0.07, D.nose - 0.47, Math.abs(x));
  const crest = D.crest && D.crest * bump(a - D.waist + 0.186, 0.1) * ends;
  const bulge = D.bulge * smoothstep(0.36, 0.2, a) * bonnet;
  const hollow = D.hollow && D.hollow * smoothstep(0.56, 0.3, a) * smoothstep(0.5, 0.95, x);
  return beltLine(clamp(x, D.tail, D.nose)) + crown + crest + bulge - hollow * smoothstep(D.nose, 1.6, x);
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
  const n = front ? D.squareF : D.squareR;
  const nx = o.k > 0 ? (o.k ** (n - 1) / (front ? lengthF() : lengthR())) * (front ? 1 : -1) : 0;
  const nz = o.side ** (n - 1) / 0.8;
  const l = Math.hypot(nx, nz) || 1;
  const w = Math.min(g, 1.2) * HALF_PI;
  const d = s.inset * (1 - Math.cos(w));
  const px = x - (nx / l) * d;
  const pz = Math.max(0, z - (nz / l) * d);
  const top = deckY(px, pz);
  return [px, lerp(edge, top, Math.sin(w)), pz];
}

const core = (p: P3): P3 => [clamp(p[0], D.tail + 0.8, D.nose - 0.82), 0.5, 0];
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

const cabinAt = (t: number): { xf: number; xr: number; z: number; y: number } => {
  const { front, rear, z, y, bow } = D.cabin;
  const b = Math.sin(Math.PI * clamp(t, 0, 1));
  return {
    xf: lerp(front[0], front[1], t) + bow[0] * b,
    xr: lerp(rear[0], rear[1], t) - bow[1] * b,
    z: lerp(z[0], z[1], t) + bow[2] * b,
    y: lerp(y[0], y[1], t),
  };
};

export const roofY = (x: number, z: number): number => {
  const { y, mid, half, drop, side } = D.cabin.roof;
  return y - drop * ((x - mid) / half) ** 2 - 0.04 * (z / side) ** 2;
};

/** Cabin outline: same convention as the body, -1 at the back to 2 at the front. */
function cabinPoint(u: number, t: number): P3 {
  const c = cabinAt(Math.min(t, 1));
  const { cornerF, cornerR, square, rake } = D.cabin;
  const rear = c.xr + cornerR;
  const front = c.xf - cornerF;
  let x: number;
  let z = c.z;
  let nx = 0;
  let nz = 1;
  if (u >= 0 && u <= 1) x = lerp(rear, front, u);
  else {
    const f = u > 1;
    const w = Math.min(1, f ? u - 1 : -u) * HALF_PI;
    const k = Math.sin(w) ** (2 / square);
    const s = Math.max(0, Math.cos(w)) ** (2 / square);
    x = f ? front + cornerF * k : rear - cornerR * k;
    z = c.z * s;
    nx = ((f ? 1 : -1) * k ** (square - 1)) / (f ? cornerF : cornerR);
    nz = s ** (square - 1) / c.z;
  }
  if (t <= 1) return [x, c.y + rake * x * (1 - t), z];
  const l = Math.hypot(nx, nz) || 1;
  const w = Math.min(t - 1, 1.2) * HALF_PI;
  const d = 0.11 * (1 - Math.cos(w));
  const px = x - (nx / l) * d;
  const pz = Math.max(0, z - (nz / l) * d);
  return [px, lerp(c.y, roofY(px, pz), Math.sin(w)), pz];
}

const cabinCore = (p: P3): P3 => [clamp(p[0], D.cabin.rear[1], D.cabin.front[1]), D.cabin.y[0] + 0.04, 0];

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
  const { cornerF, cornerR, square } = D.cabin;
  const rear = c.xr + cornerR;
  const front = c.xf - cornerF;
  if (x > front) return 1 + Math.asin(Math.min(1, (x - front) / cornerF) ** (square / 2)) / HALF_PI;
  if (x < rear) return -Math.asin(Math.min(1, (rear - x) / cornerR) ** (square / 2)) / HALF_PI;
  return (x - rear) / (front - rear);
}

/** Cabin parameter on a screen for `q`, the fraction of the half width from the centre line. */
export const cabinAcross = (q: number, front: boolean): number => {
  const w = Math.acos(clamp(q, 0, 1) ** (D.cabin.square / 2)) / HALF_PI;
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
