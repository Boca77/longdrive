/**
 * What stands on the large level roofs of offices, shops and halls: machines that move the air with the ducts that
 * lead away from them, domes that let in light, and the hatch that one climbs out of. None of it has been seen: it
 * is made up, as nobody photographs roofs.
 */
import { hash2 } from '../core/math';
import { type GeoBuilder, rgb, type Rgb, shade } from '../render/geo';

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
