/** An airship on its rounds above the city. */
import { Group, Mesh } from 'three';
import { TAU } from '../../core/math';
import { CENTRE } from '../../world/city';
import { lightUp, Neon } from '../city/neon';
import { bar, ellipsoid, lathe, roundBox, sheet, unit3 } from '../curves';
import { frame, GeoBuilder, type P3, rgb, shade } from '../geo';
import { surfaceMaterial } from '../materials';

const CREAM = rgb(0xfdf0d6);
const RED = rgb(0xd9523a);
const TEAL = rgb(0x3f8a8a);
const DARK = rgb(0x4a3f48);
const LAMP = rgb(0xffe2a0);
const LONG = 25;
const FAT = 5.6;

function hull(): GeoBuilder {
  const g = new GeoBuilder();
  const ribs = 24;
  const rings = 26;
  // Fuller towards the nose than the tail.
  const at = (i: number): [number, number] => {
    const t = (i / rings) * Math.PI;
    return [-Math.cos(t) * LONG, FAT * Math.sin(t) ** 0.8 * (1 + 0.12 * -Math.cos(t))];
  };
  sheet(
    g,
    rings + 1,
    ribs + 1,
    (i, j) => {
      const [x, r] = at(i);
      const [x0, r0] = at(Math.max(0, i - 1));
      const [x1, r1] = at(Math.min(rings, i + 1));
      const a = (j / ribs) * TAU;
      const slope = (r1 - r0) / (x1 - x0);
      return {
        p: [x, Math.cos(a) * r, Math.sin(a) * r],
        n: unit3([-slope, Math.cos(a), Math.sin(a)]),
      };
    },
    (p) => {
      const nose = Math.abs(p[0]) > LONG * 0.86;
      return nose ? RED : p[1] < -FAT * 0.45 ? TEAL : p[1] > FAT * 0.72 ? shade(CREAM, 1.04) : CREAM;
    },
  );
  // Tail fins, with the edge of each swept back.
  for (const [y, z] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    const p = (x: number, r: number, o: number): P3 => [x, y * r + z * o, z * r + y * o];
    for (const o of [0.12, -0.12]) {
      g.quad(p(-15, 3.4, o), p(-23.2, 1.2, o), p(-24.6, 6.6, o), p(-20.5, 6.9, o), RED);
      g.quad(p(-20.5, 6.9, o), p(-24.6, 6.6, o), p(-23.2, 1.2, o), p(-15, 3.4, o), RED);
    }
  }
  roundBox(g, -4.6, -FAT - 2.2, -1.25, 5.2, -FAT + 0.4, 1.25, 1, CREAM, 3);
  g.glow = 0.9;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      roundBox(g, -3.8 + i * 1.2, -FAT - 1.2, s * 1.16, -3 + i * 1.2, -FAT - 0.4, s * 1.3, 0.06, LAMP);
    }
  }
  g.glow = 1;
  ellipsoid(g, [-LONG - 0.1, 0, 0], [0.35, 0.35, 0.35], rgb(0xff6a4a), 8, 6);
  ellipsoid(g, [LONG + 0.1, 0, 0], [0.35, 0.35, 0.35], LAMP, 8, 6);
  g.glow = 0;
  for (const s of [-1, 1]) {
    bar(
      g,
      [
        [-1, -FAT - 0.4, s * 1],
        [-1.4, -FAT + 0.4, s * 4.4],
      ],
      0.14,
      DARK,
      6,
    );
    lathe(
      g,
      [-2.9, -FAT + 0.4, s * 4.4],
      [1, 0, 0],
      [
        [0.1, 0],
        [0.62, 0.5],
        [0.7, 2],
        [0.42, 2.8],
        [0, 3],
      ],
      12,
      RED,
    );
  }
  return g;
}

export class Airship {
  readonly group = new Group();
  private readonly screws: Mesh[] = [];
  private time = 21;

  constructor() {
    const material = surfaceMaterial({ mottle: 0.05, snow: 0.6, grain: null });
    this.group.add(new Mesh(hull().build(), material));
    const name = new Neon();
    for (const angle of [0, Math.PI]) name.roof(frame(0, 0, 0, angle), -6.6, 6.6, -1.5, 2.6, FAT + 0.34, 0);
    this.group.add(lightUp(name.build()));
    const blades = new GeoBuilder();
    for (const s of [-1, 1]) ellipsoid(blades, [0, s * 0.85, 0], [0.05, 0.9, 0.16], DARK, 6, 6);
    const screw = blades.build();
    for (const s of [-1, 1]) {
      const mesh = new Mesh(screw, material);
      mesh.position.set(-3.1, -FAT + 0.4, s * 4.4);
      this.screws.push(mesh);
      this.group.add(mesh);
    }
    this.group.rotation.order = 'YXZ';
    this.update(0);
  }

  update(dt: number): void {
    this.time += dt;
    const place = (t: number): readonly [number, number] => {
      const a = (t / 260) * TAU;
      return [CENTRE.x + Math.cos(a) * 330, CENTRE.z + Math.sin(a) * 215 + 40];
    };
    const [x, z] = place(this.time);
    const [x1, z1] = place(this.time + 1);
    this.group.position.set(x, CENTRE.height(CENTRE.x, CENTRE.z) + 150 + 5 * Math.sin(this.time * 0.11), z);
    this.group.rotation.set(
      0.05 * Math.sin(this.time * 0.17),
      -Math.atan2(z1 - z, x1 - x),
      0.03 * Math.sin(this.time * 0.13),
    );
    for (const s of this.screws) s.rotation.x = this.time * 17;
  }
}
