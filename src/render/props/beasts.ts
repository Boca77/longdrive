/** Models for the animals: a body, a head on its neck, and legs that swing. */
import { type BufferGeometry, Color, Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { type Animal, SPECIES, type Species } from '../../life/animals';
import { bar, ellipsoid, sheet } from '../curves';
import { GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';
import { surfaceMaterial } from '../materials';

const WHITE: Rgb = [1, 1, 1];
const EYE: Rgb = [0.04, 0.03, 0.03];

interface Build {
  /** Leg pivots: height, half spread, and distance ahead of and behind the middle. */
  hip: number;
  track: number;
  front: number;
  rear: number;
  /** Where the neck joins the body. */
  neck: P3;
  /** How far the neck swings down to feed. */
  dip: number;
  legs: 2 | 4;
  body(g: GeoBuilder): void;
  head(g: GeoBuilder): void;
  leg(g: GeoBuilder): void;
}

const eyes = (g: GeoBuilder, x: number, y: number, z: number, r: number): void => {
  for (const s of [-1, 1]) ellipsoid(g, [x, y, s * z], [r, r, r * 0.7], EYE, 6, 4);
};
const ears = (g: GeoBuilder, x: number, y: number, z: number, h: number, w: number, color = WHITE): void => {
  for (const s of [-1, 1]) {
    bar(
      g,
      [
        [x, y, s * z],
        [x - h * 0.25, y + h * 0.95, s * (z + h * 0.35)],
      ],
      (t) => w * (1 - 0.8 * t),
      color,
      5,
    );
  }
};
const limb = (g: GeoBuilder, h: number, r0: number, r1: number, hoof: Rgb, foot: number): void => {
  bar(
    g,
    [
      [0, 0.02, 0],
      [0.02 * h, -h * 0.48, 0],
      [-0.01 * h, -h + foot, 0],
    ],
    (t) => r0 + (r1 - r0) * Math.min(1, t * 1.5),
    WHITE,
    7,
  );
  ellipsoid(g, [r1 * 0.5, -h + foot * 0.6, 0], [r1 * 1.5, foot * 0.62, r1 * 1.15], hoof, 7, 5);
};

/** One smooth body from tail to chest through [x, y, radius], a little narrower than deep. */
const trunk = (g: GeoBuilder, spine: readonly (readonly [number, number, number])[], width: number): void => {
  const n = spine.length - 1;
  sheet(
    g,
    n * 3 + 1,
    15,
    (i, j) => {
      const t = i / 3;
      const k = Math.min(n - 1, Math.floor(t));
      const at = (o: number): readonly [number, number, number] => spine[Math.max(0, Math.min(n, k + o))]!;
      const f = t - k;
      const spline = (c: 0 | 1 | 2): number => {
        const [a, b, d, e] = [at(-1)[c], at(0)[c], at(1)[c], at(2)[c]];
        return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)));
      };
      const r = spline(2);
      const a = (j / 14) * Math.PI * 2;
      const lean = i < 3 ? -0.8 : i > n * 3 - 4 ? 0.8 : 0;
      return {
        p: [spline(0), spline(1) + r * Math.cos(a), r * width * Math.sin(a)],
        n: [lean, Math.cos(a), Math.sin(a)],
      };
    },
    WHITE,
  );
};

export const BUILDS: Record<Species, Build> = {
  dog: {
    hip: 0.34,
    track: 0.085,
    front: 0.2,
    rear: -0.22,
    neck: [0.27, 0.47, 0],
    dip: 0.7,
    legs: 4,
    body(g) {
      trunk(
        g,
        [
          [-0.35, 0.44, 0.03],
          [-0.29, 0.44, 0.095],
          [-0.12, 0.44, 0.105],
          [0.1, 0.42, 0.13],
          [0.24, 0.42, 0.125],
          [0.33, 0.44, 0.05],
        ],
        0.86,
      );
      ellipsoid(g, [0.24, 0.37, 0], [0.09, 0.1, 0.075], [1.5, 1.45, 1.35], 8, 6);
      bar(
        g,
        [
          [-0.32, 0.48, 0],
          [-0.42, 0.6, 0],
          [-0.4, 0.72, 0],
        ],
        (t) => 0.03 - 0.018 * t,
        WHITE,
        6,
      );
      bar(
        g,
        [
          [0.27, 0.54, -0.07],
          [0.31, 0.46, 0],
          [0.27, 0.54, 0.07],
        ],
        0.016,
        rgb(0xc8402f),
        5,
      );
    },
    head(g) {
      bar(
        g,
        [
          [-0.04, -0.04, 0],
          [0.07, 0.14, 0],
        ],
        0.07,
        WHITE,
        8,
      );
      ellipsoid(g, [0.1, 0.19, 0], [0.1, 0.09, 0.085], WHITE, 10, 7);
      ellipsoid(g, [0.2, 0.16, 0], [0.075, 0.045, 0.045], [1.35, 1.3, 1.25], 8, 6);
      ellipsoid(g, [0.27, 0.18, 0], [0.018, 0.016, 0.02], EYE, 6, 4);
      eyes(g, 0.17, 0.22, 0.05, 0.013);
      for (const s of [-1, 1])
        ellipsoid(g, [0.06, 0.2, s * 0.09], [0.035, 0.075, 0.018], shade(WHITE, 0.62), 7, 6);
    },
    leg: (g) => limb(g, 0.34, 0.05, 0.026, shade(WHITE, 1.2), 0.05),
  },
  cat: {
    hip: 0.2,
    track: 0.05,
    front: 0.11,
    rear: -0.12,
    neck: [0.15, 0.27, 0],
    dip: 0.5,
    legs: 4,
    body(g) {
      ellipsoid(g, [0, 0.24, 0], [0.19, 0.075, 0.065], WHITE, 12, 7);
      bar(
        g,
        [
          [-0.17, 0.26, 0],
          [-0.29, 0.3, 0.02],
          [-0.33, 0.42, 0.04],
          [-0.28, 0.5, 0.05],
        ],
        0.017,
        WHITE,
        6,
      );
    },
    head(g) {
      ellipsoid(g, [0.04, 0.05, 0], [0.066, 0.06, 0.063], WHITE, 10, 7);
      ellipsoid(g, [0.095, 0.035, 0], [0.024, 0.02, 0.03], [1.3, 1.3, 1.25], 7, 5);
      eyes(g, 0.09, 0.065, 0.028, 0.01);
      ears(g, 0.03, 0.09, 0.035, 0.06, 0.022);
    },
    leg: (g) => limb(g, 0.2, 0.028, 0.018, [1.2, 1.2, 1.15], 0.03),
  },
  hen: {
    hip: 0.15,
    track: 0.045,
    front: 0.01,
    rear: 0.01,
    neck: [0.11, 0.27, 0],
    dip: 1.5,
    legs: 2,
    body(g) {
      ellipsoid(g, [0, 0.23, 0], [0.155, 0.11, 0.095], WHITE, 12, 8);
      for (const s of [-1, 1])
        ellipsoid(g, [-0.03, 0.245, s * 0.08], [0.11, 0.065, 0.028], shade(WHITE, 0.86), 9, 6);
      for (let i = -2; i <= 2; i++) {
        bar(
          g,
          [
            [-0.1, 0.27, i * 0.012],
            [-0.2, 0.36, i * 0.022],
            [-0.23, 0.42 - Math.abs(i) * 0.02, i * 0.032],
          ],
          (t) => 0.026 - 0.012 * t,
          shade(WHITE, 0.7),
          5,
        );
      }
    },
    head(g) {
      bar(
        g,
        [
          [-0.03, -0.04, 0],
          [0.03, 0.1, 0],
        ],
        (t) => 0.058 - 0.022 * t,
        WHITE,
        8,
      );
      ellipsoid(g, [0.038, 0.12, 0], [0.04, 0.036, 0.032], WHITE, 8, 6);
      bar(
        g,
        [
          [0.07, 0.115, 0],
          [0.108, 0.105, 0],
        ],
        (t) => 0.012 - 0.009 * t,
        rgb(0xe8a838),
        5,
      );
      for (const x of [0.02, 0.04, 0.06])
        ellipsoid(g, [x, 0.158, 0], [0.012, 0.02, 0.006], rgb(0xd0342a), 6, 4);
      ellipsoid(g, [0.07, 0.085, 0], [0.01, 0.018, 0.012], rgb(0xd0342a), 6, 4);
      eyes(g, 0.055, 0.128, 0.026, 0.007);
    },
    leg(g) {
      bar(
        g,
        [
          [0, 0, 0],
          [-0.01, -0.145, 0],
        ],
        0.009,
        rgb(0xe8a838),
        4,
      );
      for (const z of [-0.025, 0, 0.025]) {
        bar(
          g,
          [
            [-0.01, -0.142, 0],
            [0.045, -0.145, z],
          ],
          0.006,
          rgb(0xe8a838),
          3,
        );
      }
    },
  },
  horse: {
    hip: 0.86,
    track: 0.2,
    front: 0.52,
    rear: -0.55,
    neck: [0.68, 1.2, 0],
    dip: 1.45,
    legs: 4,
    body(g) {
      trunk(
        g,
        [
          [-0.84, 1.1, 0.06],
          [-0.74, 1.12, 0.25],
          [-0.5, 1.1, 0.31],
          [-0.2, 1.05, 0.285],
          [0.1, 1.02, 0.29],
          [0.4, 1.06, 0.31],
          [0.64, 1.1, 0.26],
          [0.8, 1.12, 0.12],
        ],
        0.86,
      );
      const tail: P3[] = [
        [-0.78, 1.22, 0],
        [-0.94, 1.08, 0],
        [-0.96, 0.7, 0],
        [-0.92, 0.45, 0],
      ];
      bar(g, tail, (t) => 0.05 + 0.05 * Math.sin(t * Math.PI) - 0.02 * t, [0.16, 0.11, 0.09], 8);
    },
    head(g) {
      bar(
        g,
        [
          [-0.2, -0.12, 0],
          [0.06, 0.14, 0],
          [0.3, 0.42, 0],
          [0.42, 0.5, 0],
        ],
        (t) => 0.25 - 0.13 * t,
        WHITE,
        12,
      );
      bar(
        g,
        [
          [0.36, 0.5, 0],
          [0.52, 0.42, 0],
          [0.7, 0.24, 0],
          [0.8, 0.13, 0],
        ],
        (t) => 0.135 - 0.055 * t,
        WHITE,
        10,
      );
      ellipsoid(g, [0.8, 0.13, 0], [0.09, 0.08, 0.075], [0.5, 0.44, 0.44], 10, 7);
      eyes(g, 0.5, 0.47, 0.1, 0.022);
      ears(g, 0.38, 0.6, 0.05, 0.1, 0.03);
      // Mane.
      for (const s of [1, -1]) {
        sheet(
          g,
          9,
          4,
          (i, j) => {
            const t = i / 8;
            const drop = (j / 3) * (0.2 + 0.03 * Math.sin(i * 2.4));
            return {
              p: [-0.3 + 0.62 * t, 0.12 + 0.48 * t - drop * 0.8, 0.03 + drop * (1.05 - 0.5 * t) + s * 0.006],
              n: [0, 0.3, s],
            };
          },
          [0.16, 0.11, 0.09],
        );
      }
    },
    leg: (g) => limb(g, 0.86, 0.11, 0.05, [0.2, 0.16, 0.15], 0.09),
  },
  deer: {
    hip: 0.64,
    track: 0.11,
    front: 0.3,
    rear: -0.33,
    neck: [0.42, 0.84, 0],
    dip: 1.7,
    legs: 4,
    body(g) {
      trunk(
        g,
        [
          [-0.54, 0.8, 0.04],
          [-0.46, 0.8, 0.14],
          [-0.28, 0.79, 0.18],
          [0, 0.76, 0.165],
          [0.26, 0.77, 0.185],
          [0.42, 0.81, 0.14],
          [0.5, 0.84, 0.05],
        ],
        0.85,
      );
      ellipsoid(g, [-0.5, 0.83, 0], [0.06, 0.09, 0.06], [2.2, 2.6, 3.2], 8, 6);
      for (let i = 0; i < 14; i++) {
        const s = i % 2 ? 1 : -1;
        const x = -0.4 + (i / 13) * 0.6;
        ellipsoid(
          g,
          [x, 0.87 + 0.03 * Math.sin(i * 2.3), s * 0.115],
          [0.022, 0.014, 0.012],
          [2, 2.3, 2.8],
          5,
          4,
        );
      }
    },
    head(g) {
      bar(
        g,
        [
          [-0.08, -0.08, 0],
          [0.05, 0.14, 0],
          [0.12, 0.38, 0],
        ],
        (t) => 0.11 - 0.05 * t,
        WHITE,
        9,
      );
      ellipsoid(g, [0.15, 0.42, 0], [0.1, 0.08, 0.068], WHITE, 10, 7);
      bar(
        g,
        [
          [0.18, 0.41, 0],
          [0.33, 0.33, 0],
        ],
        (t) => 0.058 - 0.022 * t,
        WHITE,
        8,
      );
      ellipsoid(g, [0.34, 0.33, 0], [0.024, 0.022, 0.026], EYE, 6, 4);
      eyes(g, 0.19, 0.44, 0.06, 0.016);
      ears(g, 0.09, 0.47, 0.06, 0.14, 0.034);
      for (const s of [-1, 1]) {
        const horn = (path: P3[]): void => bar(g, path, (t) => 0.016 - 0.009 * t, [1.5, 1.6, 1.7], 5);
        horn([
          [0.11, 0.49, s * 0.035],
          [0.04, 0.66, s * 0.13],
          [0.1, 0.86, s * 0.17],
        ]);
        horn([
          [0.045, 0.65, s * 0.125],
          [0.16, 0.74, s * 0.15],
        ]);
      }
    },
    leg: (g) => limb(g, 0.64, 0.062, 0.024, [0.25, 0.2, 0.2], 0.05),
  },
  goat: {
    hip: 0.42,
    track: 0.1,
    front: 0.23,
    rear: -0.25,
    neck: [0.34, 0.62, 0],
    dip: 1.5,
    legs: 4,
    body(g) {
      ellipsoid(g, [0.03, 0.56, 0], [0.4, 0.19, 0.165], WHITE, 14, 9);
      ellipsoid(g, [0.02, 0.45, 0], [0.33, 0.12, 0.15], shade(WHITE, 0.9), 12, 6);
      bar(
        g,
        [
          [-0.36, 0.65, 0],
          [-0.44, 0.75, 0],
        ],
        0.03,
        WHITE,
        6,
      );
    },
    head(g) {
      bar(
        g,
        [
          [-0.06, -0.06, 0],
          [0.08, 0.17, 0],
        ],
        0.085,
        WHITE,
        8,
      );
      ellipsoid(g, [0.11, 0.22, 0], [0.095, 0.075, 0.065], WHITE, 10, 7);
      bar(
        g,
        [
          [0.14, 0.21, 0],
          [0.26, 0.12, 0],
        ],
        (t) => 0.055 - 0.018 * t,
        WHITE,
        8,
      );
      bar(
        g,
        [
          [0.2, 0.12, 0],
          [0.19, 0.01, 0],
        ],
        (t) => 0.022 - 0.018 * t,
        shade(WHITE, 0.8),
        5,
      );
      eyes(g, 0.15, 0.25, 0.055, 0.013);
      for (const s of [-1, 1]) {
        bar(
          g,
          [
            [0.08, 0.28, s * 0.03],
            [0.02, 0.4, s * 0.05],
            [-0.09, 0.44, s * 0.08],
          ],
          (t) => 0.02 - 0.014 * t,
          [0.4, 0.34, 0.3],
          6,
        );
        ellipsoid(g, [0.05, 0.22, s * 0.1], [0.03, 0.02, 0.06], WHITE, 7, 5);
      }
    },
    leg: (g) => limb(g, 0.42, 0.05, 0.024, [0.25, 0.2, 0.2], 0.05),
  },
};

export function beastGeometry(species: Species, part: 'body' | 'head' | 'leg'): BufferGeometry {
  const g = new GeoBuilder();
  BUILDS[species][part](g);
  return g.build();
}

const UP = new Vector3(0, 1, 0);
const ACROSS = new Vector3(0, 0, 1);

export class BeastModels {
  readonly group = new Group();
  private readonly meshes = new Map<string, InstancedMesh>();
  private readonly m = new Matrix4();
  private readonly j = new Matrix4();
  private readonly q = new Quaternion();
  private readonly r = new Quaternion();
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly one = new Vector3(1, 1, 1);
  private readonly color = new Color();

  constructor(animals: readonly Animal[]) {
    const material = surfaceMaterial({ mottle: 0.04 });
    for (const species of SPECIES) {
      const count = Math.max(1, animals.filter((a) => a.species === species).length);
      for (const part of ['body', 'head', 'leg'] as const) {
        const size = part === 'leg' ? count * BUILDS[species].legs : count;
        const mesh = new InstancedMesh(beastGeometry(species, part), material, size);
        mesh.setColorAt(0, new Color(1, 1, 1));
        mesh.frustumCulled = false;
        mesh.castShadow = mesh.receiveShadow = true;
        this.meshes.set(`${species}-${part}`, mesh);
        this.group.add(mesh);
      }
    }
  }

  update(near: readonly Animal[], time: number): void {
    for (const m of this.meshes.values()) m.count = 0;
    for (const a of near) {
      const b = BUILDS[a.species];
      const run = Math.min(1, Math.max(0, (a.gait - 1.5) / 3));
      // Bounding, or a flap of the wings for hens.
      const bounce = Math.abs(Math.sin(a.stride)) * run * b.hip * 0.35;
      this.q.setFromAxisAngle(UP, -a.yaw);
      this.q.multiply(this.r.setFromAxisAngle(ACROSS, Math.sin(a.stride + 0.6) * 0.12 * run));
      this.m.compose(this.p.set(a.x, a.y + bounce * a.scale, a.z), this.q, this.s.setScalar(a.scale));
      this.color.setHex(a.color);
      this.put(`${a.species}-body`, this.m);
      const idle = Math.sin(time * 0.6 + a.phase);
      const nod = -b.dip * a.graze * (0.8 + 0.12 * Math.sin(time * 2.3 + a.phase)) - 0.25 * run;
      this.r.setFromAxisAngle(UP, a.graze > 0.3 ? 0 : idle * 0.5 * (1 - run));
      this.r.multiply(this.q.setFromAxisAngle(ACROSS, nod + 0.06 * idle));
      this.j.compose(this.p.set(...b.neck), this.r, this.one).premultiply(this.m);
      this.put(`${a.species}-head`, this.j);
      const swing = Math.min(0.75, a.gait * 0.32) * (a.gait > 0.05 ? 1 : 0);
      for (let i = 0; i < b.legs; i++) {
        const front = i < 2;
        const side = i % 2 ? 1 : -1;
        // Diagonal pairs at a walk, front and back pairs at a run.
        const walk = (front ? 0 : Math.PI) + (i % 2 ? Math.PI : 0);
        const gallop = front ? side * 0.35 : Math.PI + side * 0.35;
        const beat = walk + (gallop - walk) * run;
        this.r.setFromAxisAngle(ACROSS, Math.sin(a.stride + beat) * swing);
        this.j
          .compose(this.p.set(front ? b.front : b.rear, b.hip, side * b.track), this.r, this.one)
          .premultiply(this.m);
        this.put(`${a.species}-leg`, this.j);
      }
    }
    for (const m of this.meshes.values()) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = m.visible;
    }
  }

  private put(key: string, m: Matrix4): void {
    const mesh = this.meshes.get(key)!;
    mesh.setMatrixAt(mesh.count, m);
    mesh.setColorAt(mesh.count++, this.color);
  }
}
