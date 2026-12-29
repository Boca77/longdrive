/**
 * What stands on the large level roofs of offices, shops and halls: machines that move the air with the ducts that
 * lead away from them, domes that let in light, and the hatch that one climbs out of. None of it has been seen: it
 * is made up, as nobody photographs roofs.
 */
import { hash2 } from '../core/math';
import { frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { aerial, dish } from './fittings';
import type { Plot } from './raise';

const TIN = rgb(0xb4b7b6);
const PAINTED = rgb(0xc9cac4);
const SLATS = rgb(0x4d5152);
const FAN = rgb(0x2b2e30);
const PLASTIC = rgb(0xc4ccce);
const CURB = rgb(0x8f8d88);

/** Whether a thing with so much room round it can stand at a place on the roof. */
export type Free = (u: number, v: number, room: number) => boolean;

/** A machine on its rails: slats along the sides, and fans on top. Its length is along `u`. */
function machine(
  g: GeoBuilder,
  u: number,
  v: number,
  long: number,
  wide: number,
  high: number,
  c: Rgb,
): void {
  const [a, b, e, f] = [u - long / 2, u + long / 2, v - wide / 2, v + wide / 2];
  for (const w of [e + 0.15, f - 0.35]) g.box(a + 0.1, -0.1, w, b - 0.1, 0.22, w + 0.2, SLATS);
  g.box(a, 0.22, e, b, high, f, c, { bottom: true, base: shade(c, 0.88), top: shade(c, 1.05) });
  const n = Math.max(1, Math.round(long / 1.3));
  for (let i = 0; i < n; i++) {
    const [p, q] = [a + ((i + 0.12) * long) / n, a + ((i + 0.88) * long) / n];
    const [y0, y1] = [0.42, high - 0.2];
    for (let k = 0; k < 4; k++) {
      const [s, t] = [y0 + ((y1 - y0) * k) / 4, y0 + ((y1 - y0) * (k + 0.72)) / 4];
      g.quad(
        [p, s, f + 0.01],
        [q, s, f + 0.01],
        [q, t, f + 0.01],
        [p, t, f + 0.01],
        SLATS,
        shade(SLATS, 1.5),
      );
      g.quad(
        [q, s, e - 0.01],
        [p, s, e - 0.01],
        [p, t, e - 0.01],
        [q, t, e - 0.01],
        SLATS,
        shade(SLATS, 1.5),
      );
    }
    const [x, r] = [(p + q) / 2, Math.min(0.46, wide * 0.36)];
    g.cylinder(x, high, v, r + 0.06, high + 0.16, r, 10, shade(c, 0.9), { capColor: FAN });
    g.box(x - r, high + 0.165, v - 0.03, x + r, high + 0.19, v + 0.03, TIN);
    g.box(x - 0.03, high + 0.165, v - r, x + 0.03, high + 0.19, v + r, TIN);
  }
}

/** A square duct along the roof, that dives into it at its end. */
function duct(g: GeoBuilder, u: number, v: number, to: number, half: number): void {
  const [a, b] = [Math.min(u, to), Math.max(u, to)];
  g.box(a, 0.3, v - half, b, 0.3 + half * 2, v + half, TIN, { bottom: true });
  // Where one length of it is joined to the next.
  for (let x = a + 1.2; x < b - 0.3; x += 1.2)
    g.box(x - 0.03, 0.27, v - half - 0.03, x + 0.03, 0.33 + half * 2, v + half + 0.03, shade(TIN, 0.85));
  g.box(to - half, -0.1, v - half, to + half, 0.5, v + half, shade(TIN, 0.9));
}

/** A dome of milky plastic on its curb. */
function skylight(g: GeoBuilder, u: number, v: number, half: number): void {
  g.box(u - half, -0.1, v - half, u + half, 0.3, v + half, CURB);
  const [y0, y1, k] = [0.3, 0.52, half * 0.55];
  const at = [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ] as const;
  at.forEach(([i, j], n) => {
    const [p, q] = at[(n + 1) % 4]!;
    g.quad(
      [u + i * half, y0, v + j * half],
      [u + p * half, y0, v + q * half],
      [u + p * k, y1, v + q * k],
      [u + i * k, y1, v + j * k],
      shade(PLASTIC, 0.85),
      PLASTIC,
    );
  });
  g.quad([u - k, y1, v + k], [u + k, y1, v + k], [u + k, y1, v - k], [u - k, y1, v - k], PLASTIC);
}

function mushroom(g: GeoBuilder, u: number, v: number): void {
  g.cylinder(u, -0.1, v, 0.16, 0.55, 0.16, 8, TIN, { cap: false });
  g.cylinder(u, 0.5, v, 0.34, 0.72, 0.1, 8, shade(TIN, 0.92));
}

/** Fits out a roof of so many metres from its middle to its ends and its sides. The frame is that of the roof. */
export function equip(g: GeoBuilder, long: number, wide: number, seed: number, free: Free): void {
  const some = (a: number, b: number): number => hash2(seed * 5 + a, b, 91);
  // Machines keep together, in a row or two along the building.
  const rows = Math.min(3, Math.max(1, Math.round(wide / 14)));
  for (let k = 0; k < rows; k++) {
    // The middle is where the stairs come up, so a single row stands to one side of it.
    const side = rows === 1 ? (some(k, 11) < 0.5 ? -0.75 : 0.75) : ((k + 0.5) / rows) * 2 - 1;
    const v = side * wide * 0.66 + (some(k, 1) - 0.5) * Math.min(2, wide * 0.1);
    const c = some(k, 2) < 0.6 ? PAINTED : TIN;
    let u = -long * 0.8 + some(k, 3) * long * 0.7;
    const n = 1 + Math.floor(some(k, 4) * Math.min(5, long / 8));
    for (let i = 0; i < n && u < long - 3; i++) {
      const l = 1.6 + Math.floor(some(k * 9 + i, 5) * 3) * 0.9;
      if (free(u, v, l / 2 + 1)) {
        machine(g, u, v, l, 1.25 + 0.5 * some(k, 6), 1.2 + 0.7 * some(k * 9 + i, 7), c);
        const far = u + l / 2 + 2 + 4 * some(k * 9 + i, 8);
        if (some(k * 9 + i, 9) < 0.4 && [0.35, 0.7, 1].every((t) => free(u + (far - u) * t, v, 0.9))) {
          duct(g, u + l / 2 - 0.1, v, far, 0.24);
          u = far;
        }
      }
      u += l + 0.9 + some(k * 9 + i, 10) * 1.5;
    }
  }
  // Domes in a grid over whoever has no window, or none at all.
  if (some(1, 20) < 0.55 && wide > 8) {
    const each = 7 + 3 * some(2, 20);
    const v = wide * (some(3, 20) - 0.5) * 0.35;
    for (let u = -long + 5; u < long - 4; u += each) if (free(u, v, 1.6)) skylight(g, u, v, 0.75);
  }
  const n = Math.min(10, Math.floor((long * wide) / 60) + 2);
  for (let i = 0; i < n; i++) {
    const [u, v] = [(some(i, 30) * 2 - 1) * long * 0.9, (some(i, 31) * 2 - 1) * wide * 0.88];
    if (free(u, v, 0.8)) mushroom(g, u, v);
  }
}

const BRICK = rgb(0xa3684e);
const POT = rgb(0x9c6248);
const TAR = rgb(0x868482);
const SLAB = rgb(0xc9c1b2);
const DOOR = rgb(0x6f7d84);
const LAMP = rgb(0xffe9c4);
/** So dark a blue is drawn as glass that mirrors the sky, see `materials.ts`. */
const MIRROR = rgb(0x1c3240);

/**
 * The roof of a block of flats: over every staircase the hut one climbs out of, and round it flues, pipes for the air
 * of the bathrooms, aerials, and here and there water that the sun heats. `stairs` are places on the wall in front of
 * them, with the way out of it.
 */
export function roofed(
  g: GeoBuilder,
  p: Plot,
  stairs: readonly { x: number; z: number; n: readonly [number, number] }[],
  holds: (u: number, v: number) => boolean,
  wall: Rgb,
  seed: number,
): void {
  const y = p.top + 0.46;
  const [c, s] = [Math.cos(p.angle), Math.sin(p.angle)];
  const some = (a: number, b: number): number => hash2(seed * 7 + a, b, 93);
  for (const [i, { x, z, n }] of stairs.entries()) {
    // Along x runs the front, and z points out of it.
    const [e, f] = [n[1], -n[0]];
    const free = (u: number, v: number): boolean => {
      const [dx, dz] = [x + e * u + n[0] * v - p.x, z + f * u + n[1] * v - p.z];
      return holds(dx * c + dz * s, -dx * s + dz * c);
    };
    const room = (u0: number, v0: number, u1: number, v1: number): boolean =>
      [u0, (u0 + u1) / 2, u1].every((u) => free(u, v0) && free(u, v1));
    g.at = frame(x, y, z, Math.atan2(f, e));
    if (room(-1.9, -4.9, 1.9, -0.7)) {
      hut(g, wall, i % 2 ? 1 : -1);
      if (some(i, 1) < 0.6) aerial(g, 0.9, -2.4, 4.6 + 1.6 * some(i, 2), some(i, 3) * 3);
      if (some(i, 1) > 0.75) dish(g, -1, 3, -1.6, 0.45);
    }
    for (const u of [-4.1, 4.1]) {
      if (some(i, u) < 0.25 || !room(u - 1, -4.3, u + 1, -3.1)) continue;
      flue(g, u, -3.7, some(i, 5) < 0.6 ? BRICK : SLAB);
    }
    for (const [u, v] of [
      [2.8, -1.6],
      [-2.7, -5.2],
      [5.6, -2.2],
    ] as const)
      if (free(u, v) && free(u, v + 0.8)) vent(g, u, v);
    if (some(i, 7) < 0.3 && room(5.4, -5.8, 8.2, -3.4)) heater(g, x, y, z, e, f, n);
  }
  g.reset();
}

function hut(g: GeoBuilder, wall: Rgb, side: number): void {
  g.box(-1.5, -0.05, -4.5, 1.5, 2.3, -1.1, shade(wall, 0.97), { base: shade(wall, 0.85) });
  g.box(-1.7, 2.3, -4.7, 1.7, 2.45, -0.9, SLAB, { bottom: true, top: TAR });
  const [a, b] = [Math.min(side * 1.5, side * 1.55), Math.max(side * 1.5, side * 1.55)];
  g.box(a, 0.08, -3.9, b, 2.02, -3, DOOR);
  g.glow = 1;
  g.box(Math.min(side * 1.5, side * 1.6), 2.1, -3.55, Math.max(side * 1.5, side * 1.6), 2.18, -3.35, LAMP);
  g.glow = 0;
}

/** Those of one staircase, with a slab over them and a pot on each. */
function flue(g: GeoBuilder, u: number, v: number, c: Rgb): void {
  g.box(u - 0.65, -0.05, v - 0.32, u + 0.65, 1.2, v + 0.32, c, { base: shade(c, 0.85) });
  g.box(u - 0.75, 1.2, v - 0.42, u + 0.75, 1.3, v + 0.42, SLAB, { bottom: true });
  for (const e of [-0.4, 0, 0.4]) g.cylinder(u + e, 1.3, v, 0.1, 1.58, 0.09, 6, POT);
}

function vent(g: GeoBuilder, u: number, v: number): void {
  g.cylinder(u, -0.05, v, 0.055, 0.7, 0.055, 6, TIN, { cap: false });
  g.cylinder(u, 0.68, v, 0.12, 0.8, 0.02, 6, TIN);
}

/** Two black panes that lean towards the south, with a tank over them. */
function heater(
  g: GeoBuilder,
  x: number,
  y: number,
  z: number,
  e: number,
  f: number,
  n: readonly [number, number],
): void {
  const [u, v] = [6.8, -4.6];
  g.at = frame(x + e * u + n[0] * v, y, z + f * u + n[1] * v, 0);
  // Any less steep, and they would be drawn as tiles.
  const [lo, hi] = [[0.15, 0.5] as const, [1.35, -0.3] as const];
  for (const a of [-1, 0.02]) {
    const b = a + 0.98;
    g.quad([a, lo[0], lo[1]], [b, lo[0], lo[1]], [b, hi[0], hi[1]], [a, hi[0], hi[1]], MIRROR);
    g.quad(
      [b, lo[0], lo[1] - 0.07],
      [a, lo[0], lo[1] - 0.07],
      [a, hi[0], hi[1] - 0.07],
      [b, hi[0], hi[1] - 0.07],
      SLATS,
    );
    for (const q of [a, b]) g.beam([q, lo[0], lo[1]], [q, hi[0], hi[1]], 0.03, TIN);
  }
  for (const q of [-0.9, 0.9]) g.beam([q, -0.05, -0.55], [q, 1.35, -0.4], 0.025, TIN);
  const [half, r, sides] = [0.95, 0.25, 8];
  const at = (i: number, w: number): P3 => {
    const t = (i / sides) * Math.PI * 2;
    return [w, 1.55 + Math.sin(t) * r, -0.45 + Math.cos(t) * r];
  };
  for (let i = 0; i < sides; i++) {
    g.quad(at(i, -half), at(i, half), at(i + 1, half), at(i + 1, -half), PAINTED);
    g.tri(at(i, half), [half, 1.55, -0.45], at(i + 1, half), shade(PAINTED, 0.85));
    g.tri(at(i, -half), at(i + 1, -half), [-half, 1.55, -0.45], shade(PAINTED, 0.85));
  }
}
