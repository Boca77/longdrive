/** Washing lines over the alleys, and the painted faces of road signs. */
import { CanvasTexture, Group, Mesh, MeshLambertMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { lerp, Rng } from '../../core/math';
import type { RoadSign } from '../../world/scatter';
import type { World } from '../../world/world';
import { bar, sheet, steps, unit3 } from '../curves';
import { openAir } from '../openAir';
import { ChunkedBuilder, frame, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';

const CLOTH = [0xfdf5e6, 0xe4694a, 0x6fa3a8, 0xf0c063, 0x7f94bd, 0xf3b6a0, 0xfdf5e6, 0xb7c27a] as const;

type Garment = 'sheet' | 'shirt' | 'trousers' | 'socks';

/** Outline of a garment as [left, right] at heights from the line (0) to the hem (1). */
const CUT: Record<Garment, (t: number) => [number, number]> = {
  sheet: () => [-1, 1],
  shirt: (t) => {
    const w = t < 0.34 ? 1 : lerp(0.62, 0.68, t);
    return [-w, w];
  },
  trousers: () => [-1, 1],
  socks: () => [-1, 1],
};

/** Cloth hanging from the line: gathered at the pegs, billowing at the hem. */
function cloth(
  g: GeoBuilder,
  at: (d: number) => number,
  d0: number,
  w: number,
  h: number,
  kind: Garment,
  c: Rgb,
  wind: number,
  phase: number,
): void {
  const cols = 6;
  const rows = 4;
  const point = (i: number, j: number): P3 => {
    const t = i / rows;
    const [l, r] = CUT[kind](t);
    const q = lerp(l, r, j / cols);
    const d = d0 + (q * 0.5 + 0.5) * w;
    // Dips between the pegs, waves towards the hem.
    const dip = 0.05 * (1 - (2 * Math.abs(q) - 1) ** 2) * (1 - t);
    const wave = 0.05 * Math.sin(q * 3.4 + phase + t * 1.5) * (0.35 + t) + wind * t * t;
    const hem = i === rows ? 0.03 * Math.cos(q * 3 + phase) : 0;
    return [d, at(d) - dip - t * h - hem, wave];
  };
  for (const k of [1, -1]) {
    sheet(
      g,
      rows + 1,
      cols + 1,
      (i, j) => {
        const a = point(Math.max(0, i - 1), j);
        const b = point(Math.min(rows, i + 1), j);
        const e = point(i, Math.max(0, j - 1));
        const f = point(i, Math.min(cols, j + 1));
        const sx = (f[2] - e[2]) / (f[0] - e[0] || 1);
        const sy = (b[2] - a[2]) / (b[1] - a[1] || 1);
        const p = point(i, j);
        return { p: [p[0], p[1], p[2] + k * 0.004], n: unit3([-sx * k, -sy * k, k]) };
      },
      k > 0 ? c : shade(c, 0.8),
    );
  }
}

/** Washing lines, by map square. */
export function createLaundry(world: World): ChunkedBuilder {
  const out = new ChunkedBuilder(64);
  for (const l of world.scatter.laundry) {
    const rng = new Rng(l.seed);
    const g = out.for((l.ax + l.bx) / 2, (l.az + l.bz) / 2);
    const len = Math.hypot(l.bx - l.ax, l.bz - l.az);
    g.at = frame(l.ax, l.y, l.az, Math.atan2(l.bz - l.az, l.bx - l.ax));
    const sag = 0.22;
    const at = (d: number): number => -4 * sag * (d / len) * (1 - d / len);
    bar(
      g,
      steps(0, len, 12).map((d): P3 => [d, at(d), 0]),
      0.011,
      rgb(0xf4ead8),
      4,
    );
    const wind = rng.range(-0.16, 0.16);
    let d = 0.35;
    while (d < len - 0.6) {
      const kind = rng.pick(['sheet', 'sheet', 'shirt', 'shirt', 'trousers', 'socks'] as const);
      const w =
        kind === 'sheet' ? rng.range(0.6, 0.95) : kind === 'shirt' ? 0.66 : kind === 'socks' ? 0.12 : 0.17;
      const h =
        kind === 'sheet' ? rng.range(0.7, 1.1) : kind === 'shirt' ? 0.72 : kind === 'socks' ? 0.3 : 0.85;
      const pair = kind === 'trousers' || kind === 'socks';
      const total = pair ? w * 2 + (kind === 'socks' ? 0.05 : 0.02) : w;
      if (d + total > len - 0.2) break;
      const c = rgb(rng.pick(CLOTH));
      const phase = rng.range(0, 6);
      for (let i = 0; i < (pair ? 2 : 1); i++) {
        const x = d + i * (total - w);
        cloth(g, at, x, w, h, kind, c, wind, phase + i);
      }
      for (const p of [d + 0.03, d + total - 0.03]) {
        bar(
          g,
          [
            [p, at(p) + 0.035, 0.008],
            [p, at(p) - 0.05, 0.012],
          ],
          0.01,
          rgb(0xc98f58),
          4,
        );
      }
      d += total + rng.range(0.08, 0.22);
    }
  }
  return out;
}

const SIGN_COLORS = {
  blue: ['#2d6197', '#fff7e8'],
  green: ['#3d7a55', '#fff7e8'],
  white: ['#fdf5e4', '#3a3344'],
} as const;

/** The painted faces, each in the place that its post has in the list. */
export function createSigns(signs: readonly RoadSign[]): Group {
  const group = new Group();
  const cache = new Map<string, MeshLambertMaterial>();
  const plane = new PlaneGeometry(2.16, 0.84);
  for (const s of signs) {
    const key = `${s.text}|${s.arrow}|${s.color}`;
    let material = cache.get(key);
    if (!material) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 200;
      const c = canvas.getContext('2d')!;
      const [back, ink] = SIGN_COLORS[s.color];
      c.fillStyle = back;
      c.beginPath();
      c.roundRect(0, 0, 512, 200, 26);
      c.fill();
      c.strokeStyle = ink;
      c.lineWidth = 9;
      c.beginPath();
      c.roundRect(12, 12, 488, 176, 18);
      c.stroke();
      c.fillStyle = ink;
      c.textBaseline = 'middle';
      c.textAlign = 'center';
      c.font = '600 118px "Barlow Condensed", "Arial Narrow", sans-serif';
      const left = s.arrow === 'left';
      c.fillText(s.text, left ? 304 : 208, 106, 350);
      c.save();
      c.translate(left ? 82 : 430, 100);
      c.rotate(s.arrow === 'up' ? 0 : left ? -Math.PI / 2 : Math.PI / 2);
      c.beginPath();
      for (const [x, y] of [
        [0, -56],
        [42, -8],
        [14, -8],
        [14, 54],
        [-14, 54],
        [-14, -8],
        [-42, -8],
      ] as const) {
        c.lineTo(x, y);
      }
      c.fill();
      c.restore();
      const map = new CanvasTexture(canvas);
      map.colorSpace = SRGBColorSpace;
      map.anisotropy = 8;
      material = openAir(new MeshLambertMaterial({ map, alphaTest: 0.5 }));
      cache.set(key, material);
    }
    const mesh = new Mesh(plane, material);
    mesh.position.set(s.x + Math.cos(s.angle) * 0.03, s.y + 2.16, s.z + Math.sin(s.angle) * 0.03);
    mesh.rotation.y = Math.PI / 2 - s.angle;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
