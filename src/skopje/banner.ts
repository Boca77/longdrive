/** Adverts as high as houses: canvas on the end walls of blocks along the streets of the middle. None names anybody. */
import { SKOPJE } from './where';
import { hash2 } from '../core/math';
import { frame, type GeoBuilder, type P3, rgb } from '../render/geo';
import { INKS, poster } from './plant';
import { type Plot, walls } from './raise';
import { type House, Kind } from './tile';

const FAR = 2700;
const STEEL = rgb(0x6d7275);

function within(r: Float32Array, x: number, z: number): boolean {
  let odd = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const [ax, az, bx, bz] = [r[j]!, r[j + 1]!, r[i]!, r[i + 1]!];
    if (az > z !== bz > z && x < ax + ((bx - ax) * (z - az)) / (bz - az)) odd = !odd;
  }
  return odd;
}

/** Which wall of a house has one, if any: a short one, high enough, with nothing before it. */
export function bannerOn(h: House, p: Plot, houses: readonly House[]): number {
  if (!SKOPJE) return -1;
  if (h.kind !== Kind.Flats && h.kind !== Kind.Wall && h.kind !== Kind.Tower) return -1;
  const order = h.look?.order;
  if (order === 'classical' || order === 'bands' || order === 'school') return -1;
  const far = Math.hypot(p.x, p.z);
  if (far > FAR || p.top - p.high < 14) return -1;
  // The closer to the middle, the more of them.
  if (hash2(Math.round(p.x), Math.round(p.z), 61) > 0.34 - 0.24 * (far / FAR)) return -1;
  const sides = walls(p.rings);
  const most = Math.max(...sides.map((w) => w.long));
  return sides.findIndex((w) => {
    if (w.long < 8 || w.long > 17 || w.long > most * 0.75) return false;
    return [3, 9, 16].every((d) => {
      const [x, z] = [(w.a[0] + w.b[0]) / 2 + w.n[0] * d, (w.a[1] + w.b[1]) / 2 + w.n[1] * d];
      return !houses.some((o) => o !== h && within(o.rings[0]!, x, z));
    });
  });
}

/** Hangs it up, on the upper part of the wall. */
export function hang(g: GeoBuilder, h: House, p: Plot, houses: readonly House[]): void {
  if (!SKOPJE) return;
  const w = walls(p.rings)[bannerOn(h, p, houses)];
  if (!w) return;
  const luck = (n: number): number => hash2(Math.round(p.x), Math.round(p.z), 62 + n);
  const half = (w.long / 2) * (0.62 + 0.2 * luck(1));
  const high = Math.min(p.top - p.high - 7, half * (1.9 + 0.9 * luck(2)));
  const y = p.top - 0.9 - high;
  const [ground, ink, more] = INKS[Math.floor(luck(3) * INKS.length)]!;
  g.at = frame((w.a[0] + w.b[0]) / 2, y, (w.a[1] + w.b[1]) / 2, Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]));
  g.box(-half, 0, 0, half, high, 0.3, STEEL, { bottom: true });
  const at = (u: number, v: number, d: number): P3 => [u, v, d];
  const [a, b] = [half - 0.12, high - 0.12];
  g.quad(at(-a, 0.12, 0.32), at(a, 0.12, 0.32), at(a, b, 0.32), at(-a, b, 0.32), ground!);
  // A picture in the middle, and lines of writing too small to read.
  const [lo, tall] = [high * 0.3, high * 0.5];
  poster((u, v) => at(u * a, lo + v * tall, 0.35), g, luck(4), ink!, more!);
  for (const [v, long] of [
    [0.88, 0.8],
    [0.2, 0.66],
    [0.12, 0.42],
  ] as const)
    g.quad(
      at(-a * long, high * v, 0.35),
      at(a * long, high * v, 0.35),
      at(a * long, high * (v + 0.045), 0.35),
      at(-a * long, high * (v + 0.045), 0.35),
      ink!,
    );
  g.reset();
}
