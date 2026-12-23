import type { BufferGeometry } from 'three';
import { Rng } from '../../core/math';
import type { PropKind } from '../../world/scatter';
import { bar, ellipsoid, lathe, lens, roundBox, steps, torus } from '../curves';
import { GeoBuilder, type P3, rgb, shade } from '../geo';
import { pot } from '../town/openings';

const IRON = rgb(0x5b5460);
const UP: P3 = [0, 1, 0];
const O: P3 = [0, 0, 0];

/** Light objects the car can send flying. Origin at the base centre. */
export function propGeometry(kind: PropKind): BufferGeometry {
  const g = new GeoBuilder();
  switch (kind) {
    case 'crate': {
      const c = rgb(0xd0935a);
      roundBox(g, -0.36, 0, -0.29, 0.36, 0.5, 0.29, 0.02, shade(c, 0.55));
      for (const y of [0.02, 0.21, 0.4]) {
        for (const z of [-0.3, 0.3]) g.box(-0.38, y, z - 0.014, 0.38, y + 0.15, z + 0.014, shade(c, 1.12));
        for (const x of [-0.37, 0.37]) g.box(x - 0.014, y, -0.3, x + 0.014, y + 0.15, 0.3, shade(c, 1.05));
      }
      const rng = new Rng(5);
      for (const [k, x] of [-0.23, 0, 0.23].entries()) {
        const f = rgb([0xe2583a, 0xf0a83c, 0xb8c04e][k]!);
        for (let i = 0; i < 6; i++) {
          const r = rng.range(0.062, 0.078);
          ellipsoid(
            g,
            [x + (i % 2 ? 0.05 : -0.05), 0.55 + (i > 3 ? 0.07 : 0), -0.18 + Math.floor(i / 2) * 0.16],
            [r, r, r],
            shade(f, rng.range(0.9, 1.1)),
            7,
            4,
          );
        }
      }
      break;
    }
    case 'bin': {
      const c = rgb(0x4e7c6c);
      lathe(
        g,
        O,
        UP,
        [
          [0, 0.01],
          [0.24, 0.01],
          [0.27, 0.04],
          [0.29, 0.4],
          [0.32, 0.82],
          [0.355, 0.84],
          [0.355, 0.89],
          [0.3, 0.96],
          [0.16, 1.02],
          [0, 1.04],
        ],
        18,
        [c, c, c, c, c, shade(c, 0.75), shade(c, 0.75), shade(c, 0.85), shade(c, 0.85), shade(c, 0.85)],
      );
      for (const y of [0.25, 0.6]) torus(g, [0, y, 0], UP, 0.288 + y * 0.02, 0.012, shade(c, 0.8), 18, 5);
      bar(
        g,
        [
          [-0.09, 1.01, 0],
          [-0.07, 1.07, 0],
          [0.07, 1.07, 0],
          [0.09, 1.01, 0],
        ],
        0.014,
        IRON,
        6,
      );
      break;
    }
    case 'cone': {
      const c = rgb(0xf0703a);
      const w = rgb(0xfff3df);
      roundBox(g, -0.22, 0, -0.22, 0.22, 0.045, 0.22, 0.02, shade(c, 0.75), 2);
      lathe(
        g,
        O,
        UP,
        [
          [0.185, 0.04],
          [0.15, 0.08],
          [0.115, 0.27],
          [0.115, 0.27],
          [0.076, 0.45],
          [0.076, 0.45],
          [0.036, 0.66],
          [0.028, 0.69],
          [0, 0.695],
        ],
        18,
        [c, c, c, w, w, c, c, c, c],
      );
      break;
    }
    case 'table': {
      const c = rgb(0xfaf0dc);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const q = (r: number, y: number): P3 => [Math.cos(a) * r, y, Math.sin(a) * r];
        bar(g, [q(0.24, 0.015), q(0.17, 0.05), q(0.05, 0.1), q(0.02, 0.18)], 0.018, IRON, 6);
      }
      bar(
        g,
        [
          [0, 0.1, 0],
          [0, 0.72, 0],
        ],
        0.026,
        IRON,
        8,
      );
      lathe(
        g,
        O,
        UP,
        [
          [0, 0.7],
          [0.39, 0.7],
          [0.425, 0.715],
          [0.43, 0.735],
          [0.41, 0.752],
          [0, 0.754],
        ],
        26,
        c,
      );
      // Two coffees and a little vase.
      for (const [x, z] of [
        [0.2, 0.08],
        [-0.16, -0.17],
      ] as const) {
        lathe(
          g,
          [x, 0.754, z],
          UP,
          [
            [0.075, 0.004],
            [0.08, 0.012],
            [0, 0.008],
          ],
          12,
          rgb(0xffffff),
        );
        lathe(
          g,
          [x, 0.762, z],
          UP,
          [
            [0.022, 0],
            [0.04, 0.03],
            [0.043, 0.055],
            [0.038, 0.05],
            [0, 0.046],
          ],
          10,
          [rgb(0xfdf6ea), rgb(0xfdf6ea), rgb(0xfdf6ea), rgb(0x6a432f), rgb(0x6a432f)],
        );
      }
      lathe(
        g,
        [-0.02, 0.754, 0.12],
        UP,
        [
          [0.03, 0],
          [0.038, 0.05],
          [0.016, 0.1],
          [0.022, 0.12],
        ],
        10,
        rgb(0x5f8f94),
      );
      ellipsoid(g, [-0.02, 0.93, 0.12], [0.05, 0.05, 0.05], rgb(0xe85a5a), 8, 6);
      break;
    }
    case 'chair': {
      // Bentwood café chair.
      const c = rgb(0x4f8b87);
      lathe(
        g,
        [0, 0.43, 0],
        UP,
        [
          [0, 0],
          [0.19, 0],
          [0.21, 0.02],
          [0.19, 0.045],
          [0, 0.05],
        ],
        18,
        c,
      );
      for (const x of [-0.14, 0.14]) {
        for (const z of [-0.14, 0.14])
          bar(
            g,
            [
              [x, 0.43, z],
              [x * 1.1, 0.2, z * 1.1],
              [x * 1.45, 0, z * 1.45],
            ],
            0.015,
            c,
            6,
          );
      }
      torus(g, [0, 0.2, 0], UP, 0.185, 0.009, c, 18, 5);
      bar(
        g,
        [
          [0.13, 0.44, -0.15],
          [0.2, 0.7, -0.185],
          ...steps(0, Math.PI, 8).map((t): P3 => [0.225, 0.8 + 0.13 * Math.sin(t), -Math.cos(t) * 0.185]),
          [0.2, 0.7, 0.185],
          [0.13, 0.44, 0.15],
        ],
        0.016,
        c,
        6,
      );
      bar(
        g,
        [
          [0.15, 0.46, -0.08],
          [0.205, 0.68, -0.1],
          ...steps(0, Math.PI, 6).map((t): P3 => [0.22, 0.74 + 0.08 * Math.sin(t), -Math.cos(t) * 0.1]),
          [0.205, 0.68, 0.1],
          [0.15, 0.46, 0.08],
        ],
        0.011,
        c,
        5,
      );
      break;
    }
    case 'pot':
      pot(g, 0, 0, 0, 1.05, new Rng(6));
      break;
    case 'barrel': {
      const c = rgb(0xa8704a);
      lathe(
        g,
        O,
        UP,
        [
          [0, 0.01],
          [0.26, 0.01],
          [0.3, 0.14],
          [0.335, 0.32],
          [0.345, 0.44],
          [0.335, 0.56],
          [0.3, 0.74],
          [0.27, 0.86],
          [0.27, 0.86],
          [0.245, 0.86],
          [0.24, 0.83],
          [0, 0.83],
        ],
        20,
        [
          c,
          c,
          c,
          shade(c, 1.1),
          shade(c, 1.12),
          shade(c, 1.1),
          c,
          c,
          c,
          shade(c, 0.8),
          shade(c, 0.7),
          shade(c, 0.75),
        ],
      );
      for (const [y, r] of [
        [0.1, 0.292],
        [0.26, 0.326],
        [0.62, 0.324],
        [0.78, 0.29],
      ] as const) {
        lathe(
          g,
          [0, y, 0],
          UP,
          [
            [r, -0.025],
            [r + 0.012, -0.018],
            [r + 0.012, 0.018],
            [r, 0.025],
          ],
          20,
          IRON,
        );
      }
      lens(g, [0, 0.44, 0.342], [0, 0, 1], 0.03, 0.02, shade(c, 0.6), 8, 2);
      break;
    }
    case 'bollard': {
      // Round-topped roadside marker: pale base, warm painted cap.
      const base = rgb(0xf3e7d2);
      const cap = rgb(0xd4633d);
      lathe(
        g,
        O,
        UP,
        [
          [0.15, -0.35],
          [0.14, 0.05],
          [0.125, 0.12],
          [0.118, 0.52],
          [0.118, 0.52],
          [0.13, 0.54],
          [0.128, 0.72],
          [0.105, 0.8],
          [0.06, 0.85],
          [0, 0.865],
        ],
        8,
        [
          shade(base, 0.72),
          shade(base, 0.85),
          base,
          base,
          cap,
          cap,
          cap,
          shade(cap, 1.1),
          shade(cap, 1.15),
          shade(cap, 1.15),
        ],
      );
      break;
    }
  }
  return g.build();
}
