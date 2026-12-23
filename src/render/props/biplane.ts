/** A little red biplane, out for a spin over town and coast. */
import { Group, Mesh } from 'three';
import { TAU } from '../../core/math';
import { bar, ellipsoid, lathe, lens, roundBox, sheet, torus } from '../curves';
import { GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';
import { surfaceMaterial } from '../materials';

const RED = rgb(0xd8452f);
const CREAM = rgb(0xfdf0d6);
const DARK = rgb(0x3a343f);
const WOOD = rgb(0xb98a5c);

/** Thin wing from tip to tip, rounded at the ends; `chord` along x. */
function wing(
  g: GeoBuilder,
  x: number,
  y: number,
  span: number,
  chord: number,
  rise: number,
  color: Rgb,
): void {
  for (const k of [1, -1]) {
    sheet(
      g,
      17,
      5,
      (i, j) => {
        const z = -1 + i / 8;
        const c = chord * Math.sqrt(Math.max(0.001, 1 - Math.abs(z) ** 7));
        const u = j / 4 - 0.5;
        return {
          p: [x + u * c, y + rise * Math.abs(z) + k * 0.05 * Math.cos(u * Math.PI), z * span],
          n: [u * 0.4, k, 0],
        };
      },
      (p) =>
        Math.abs(p[2]) > span * 0.62 && Math.abs(p[2]) < span * 0.8
          ? CREAM
          : k > 0
            ? color
            : shade(color, 0.85),
    );
  }
}

function airframe(): GeoBuilder {
  const g = new GeoBuilder();
  lathe(
    g,
    [-3.4, 0.1, 0],
    [1, 0, 0],
    [
      [0.02, 0],
      [0.14, 0.15],
      [0.34, 1.4],
      [0.5, 2.8],
      [0.52, 3.9],
      [0.5, 4.3],
      [0.5, 4.3],
      [0.46, 4.6],
      [0.2, 4.7],
      [0, 4.7],
    ],
    16,
    [RED, RED, RED, RED, RED, RED, CREAM, CREAM, DARK, DARK],
  );
  wing(g, 0.55, -0.28, 3.7, 1.15, 0.22, RED);
  wing(g, 0.75, 1.18, 4.1, 1.2, 0.14, RED);
  wing(g, -3.0, 0.24, 1.35, 0.75, 0, RED);
  for (const k of [1, -1]) {
    sheet(
      g,
      6,
      4,
      (i, j) => {
        const v = i / 5;
        const c = 0.85 * Math.sqrt(1 - 0.85 * v ** 3);
        return { p: [-3.45 + (j / 3) * c * (1 - 0.35 * v), 0.15 + v * 1.0, k * 0.025], n: [0, 0, k] };
      },
      (p) => (p[1] > 0.85 ? CREAM : RED),
    );
  }
  for (const s of [-1, 1]) {
    for (const x of [0.2, 1.05]) {
      const strut = (a: P3, b: P3): void => bar(g, [a, b], 0.03, WOOD, 5);
      strut([x, -0.15, s * 2.6], [x + 0.12, 1.24, s * 2.6]);
      strut([x, 0.5, s * 0.42], [x + 0.12, 1.16, s * 0.62]);
    }
    bar(
      g,
      [
        [0.9, -0.3, s * 0.4],
        [1.05, -1.0, s * 0.62],
      ],
      0.035,
      DARK,
      5,
    );
    torus(g, [1.05, -1.05, s * 0.68], [0, 0, 1], 0.24, 0.075, DARK, 16, 6);
    lens(g, [1.05, -1.05, s * 0.7], [0, 0, s], 0.18, 0.05, CREAM, 12, 2);
  }
  // Pilot, scarf streaming.
  roundBox(g, -0.95, 0.5, -0.26, -0.3, 0.66, 0.26, 0.06, DARK, 1);
  ellipsoid(g, [-0.62, 0.86, 0], [0.15, 0.17, 0.14], rgb(0x7a4a35), 10, 8);
  ellipsoid(g, [-0.5, 0.87, 0], [0.06, 0.08, 0.1], rgb(0xe9b48f), 8, 6);
  bar(
    g,
    [
      [-0.68, 0.72, 0],
      [-1.1, 0.78, 0.05],
      [-1.5, 0.7, -0.04],
      [-1.9, 0.8, 0.05],
    ],
    (t) => 0.06 - 0.025 * t,
    CREAM,
    5,
  );
  return g;
}

export class Biplane {
  readonly group = new Group();
  private readonly prop: Mesh;
  private time = 0;

  constructor() {
    const material = surfaceMaterial({ mottle: 0.02 });
    const body = new Mesh(airframe().build(), material);
    const blades = new GeoBuilder();
    for (const s of [-1, 1]) {
      ellipsoid(blades, [0, s * 0.5, 0], [0.03, 0.52, 0.085], WOOD, 8, 8);
    }
    lathe(
      blades,
      [-0.05, 0, 0],
      [1, 0, 0],
      [
        [0.13, 0],
        [0.11, 0.12],
        [0, 0.24],
      ],
      12,
      CREAM,
    );
    this.prop = new Mesh(blades.build(), material);
    this.prop.position.set(1.36, 0.1, 0);
    this.group.add(body, this.prop);
    this.group.scale.setScalar(1.5);
    this.group.rotation.order = 'YZX';
    this.update(0);
  }

  get x(): number {
    return this.group.position.x;
  }
  get y(): number {
    return this.group.position.y;
  }
  get z(): number {
    return this.group.position.z;
  }

  update(dt: number): void {
    this.time += dt;
    const place = (t: number): P3 => {
      const a = (t / 95) * TAU;
      // A lazy figure of eight between the hills and the sea.
      return [Math.sin(a) * 520, 82 + 16 * Math.sin(a * 3 + 1), 90 + Math.sin(a * 2) * 330];
    };
    const [x, y, z] = place(this.time);
    const e = 0.4;
    const p = place(this.time + e);
    const q = place(this.time + 2 * e);
    const yaw = Math.atan2(p[2] - z, p[0] - x);
    const next = Math.atan2(q[2] - p[2], q[0] - p[0]);
    const turn = Math.atan2(Math.sin(next - yaw), Math.cos(next - yaw)) / e;
    this.group.position.set(x, y, z);
    this.group.rotation.set(
      Math.max(-0.95, Math.min(0.95, turn * 4)),
      -yaw,
      Math.atan2(p[1] - y, Math.hypot(p[0] - x, p[2] - z)),
    );
    this.prop.rotation.x = this.time * 41;
  }
}
