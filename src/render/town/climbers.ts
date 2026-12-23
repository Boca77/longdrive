import { clamp, lerp, noise2, type Rng } from '../../core/math';
import { bar, ellipsoid, unit3 } from '../curves';
import { type P3, type Rgb, rgb, shade } from '../geo';
import { type Layers, LEAF } from './palette';

const FLOWERS = [0xd9478a, 0xe4694a, 0xc24fa0, 0xf6e6c8].map(rgb);

/**
 * Bougainvillea or ivy, growing from the foot of a wall and spreading out above.
 * Local frame: +x along the wall, +z out of it.
 */
export function climber(layers: Layers, x: number, height: number, spread: number, rng: Rng): void {
  const { shell, fine } = layers;
  const lean = rng.range(-1, 1) * spread * 0.5;
  const bloom = rng.chance(0.65) ? rng.pick(FLOWERS) : null;
  const stem = (t: number): P3 => [x + lean * t * t + 0.12 * Math.sin(t * 7), t * height * 0.9, 0.09];
  bar(fine, [0, 0.2, 0.4, 0.6, 0.8].map(stem), (t) => 0.055 - 0.035 * t, rgb(0x7d5844), 5);
  const tint = (p: P3): Rgb => {
    const light = 0.5 + 0.65 * clamp(p[1] / height, 0, 1);
    // Blossom comes in drifts rather than whole clumps.
    const drift = noise2(p[0] * 2.1 + x, p[1] * 2.1 - p[2] * 3, 61);
    return bloom && drift > 0.05 ? shade(bloom, light) : shade(LEAF, light);
  };
  const n = Math.round(9 + spread * 5);
  for (let i = 0; i < n; i++) {
    const t = lerp(0.32, 1, (i + 0.5) / n);
    const s = stem(t);
    const wide = spread * lerp(0.3, 1, t);
    const c: P3 = [s[0] + rng.range(-wide, wide) * 0.85, s[1] + rng.range(-0.35, 0.35), 0.04];
    const r: P3 = [rng.range(0.3, 0.62), rng.range(0.24, 0.44), rng.range(0.12, 0.24)];
    ellipsoid(shell, c, r, tint, 7, 4);
    // Loose leaves and petals break up the outline.
    for (let k = 0; k < 13; k++) {
      const a = rng.range(0, Math.PI * 2);
      const e = rng.range(-0.75, 1);
      const q = Math.sqrt(1 - e * e);
      const out = Math.abs(Math.sin(a)) * q;
      const p: P3 = [
        c[0] + Math.cos(a) * q * r[0] * 1.08,
        c[1] + e * r[1] * 1.08,
        c[2] + out * r[2] * 1.15 + 0.01,
      ];
      const l = rng.range(0.09, 0.15);
      const u = unit3([rng.range(-1, 1), rng.range(-1, 0.4), rng.range(0.1, 0.9)]);
      const v = unit3([-u[1], u[0], rng.range(-0.3, 0.3)]);
      const face: P3 = unit3([Math.cos(a) * q * 0.7, e * 0.6 + 0.35, out + 0.4]);
      const color = shade(tint(p), rng.range(0.85, 1.35));
      const at = (du: number, dv: number): number =>
        fine.vertex(
          [p[0] + u[0] * du + v[0] * dv, p[1] + u[1] * du + v[1] * dv, p[2] + u[2] * du + v[2] * dv],
          face,
          color,
        );
      const i0 = at(-l, 0);
      const i1 = at(0, l * 0.5);
      const i2 = at(l, 0);
      const i3 = at(0, -l * 0.5);

      fine.face(i0, i2, i1);
      fine.face(i0, i3, i2);
    }
  }
}
