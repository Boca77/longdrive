/** What people have sprayed on walls: loops and corners in one stroke, never a word. */
import { hash2 } from '../core/math';
import { type GeoBuilder, type P3, rgb, type Rgb } from '../render/geo';

const PAINTS: readonly Rgb[] = [
  0x33353a, 0x33353a, 0x3b3d42, 0x46506b, 0x7a4644, 0x4c6156, 0xb9b6ae, 0x5d4c66, 0x55707a,
].map(rgb);

/**
 * A tag on a wall, in the frame that is set: along x, with z out of it. `u` is where it begins, `y` how high its
 * line is. Returns how long it has become.
 */
export function tag(g: GeoBuilder, u: number, y: number, seed: number, d = 0.03): number {
  const luck = (n: number): number => hash2(seed, n, 91);
  const c = PAINTS[Math.floor(luck(0) * PAINTS.length)]!;
  const tall = 0.24 + luck(1) * 0.3;
  const thick = 0.012 + luck(2) * 0.014;
  const lean = 0.1 + luck(3) * 0.35;
  const signs = 3 + Math.floor(luck(4) * 4);
  const points: [number, number][] = [];
  for (let k = 0; k < signs; k++) {
    const x = k * tall * 0.72;
    const kind = Math.floor(luck(10 + k) * 4);
    // A loop, a bow, a hook or a stroke down and up again, each joined to the next.
    if (kind === 0)
      for (let i = 0; i <= 7; i++) {
        const a = (i / 7) * Math.PI * 2 - 2.4;
        points.push([x + (0.34 + Math.cos(a) * 0.32) * tall, (0.5 + Math.sin(a) * 0.5) * tall]);
      }
    else if (kind === 1)
      points.push(
        [x, 0],
        [x + 0.06 * tall, tall],
        [x + 0.5 * tall, 0.85 * tall],
        [x + 0.12 * tall, 0.5 * tall],
        [x + 0.6 * tall, 0.1 * tall],
      );
    else if (kind === 2)
      points.push(
        [x, 0.8 * tall],
        [x + 0.3 * tall, 0],
        [x + 0.42 * tall, 1.1 * tall],
        [x + 0.62 * tall, 0.1 * tall],
      );
    else
      points.push(
        [x, tall],
        [x + 0.55 * tall, 0.95 * tall],
        [x + 0.05 * tall, 0.05 * tall],
        [x + 0.66 * tall, 0],
      );
  }
  if (luck(5) < 0.5) points.push([signs * tall * 0.75, -0.12 * tall], [-0.1 * tall, -0.2 * tall]);
  const at = ([x, h]: [number, number]): [number, number] => [u + x + h * lean, y + h];
  // A hand draws no corners: the points are only what the stroke goes through.
  const stroke: [number, number][] = [];
  const point = (i: number): [number, number] => points[Math.min(points.length - 1, Math.max(0, i))]!;
  for (let i = 0; i + 1 < points.length; i++) {
    const [o, p, q, r] = [point(i - 1), point(i), point(i + 1), point(i + 2)];
    for (let k = 0; k < 3; k++) {
      const t = k / 3;
      const go = (n: 0 | 1): number =>
        0.5 *
        (2 * p[n] +
          (q[n] - o[n]) * t +
          (2 * o[n] - 5 * p[n] + 4 * q[n] - r[n]) * t * t +
          (3 * p[n] - o[n] - 3 * q[n] + r[n]) * t * t * t);
      stroke.push([go(0), go(1)]);
    }
  }
  stroke.push(point(points.length - 1));
  for (let i = 0; i + 1 < stroke.length; i++) {
    const [p, q] = [at(stroke[i]!), at(stroke[i + 1]!)];
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const l = Math.hypot(dx, dy);
    if (l < 0.01) continue;
    const [nx, ny] = [(-dy / l) * thick, (dx / l) * thick];
    const [ex, ey] = [(dx / l) * thick * 0.6, (dy / l) * thick * 0.6];
    const v = (x: number, h: number): P3 => [x, h, d];
    g.quad(
      v(p[0] - nx - ex, p[1] - ny - ey),
      v(q[0] - nx + ex, q[1] - ny + ey),
      v(q[0] + nx + ex, q[1] + ny + ey),
      v(p[0] + nx - ex, p[1] + ny - ey),
      c,
    );
  }
  return signs * tall * 0.75 + tall * lean;
}
