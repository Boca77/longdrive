/**
 * The street of Saints Cyril and Methodius from Kočo Racin to the old station, after Street View of June 2025: the
 * garage "24 July" under its coat of concrete with the bar Ragusa on the roof, the two towers behind it, the mall of
 * dark planks, Diamond Mall and Ramstore. On a wall `u` runs to the right as one looks at it.
 */
import { ShapeUtils, Vector2 } from 'three';
import { hash2 } from '../core/math';
import { BLANK, PANELS } from '../render/city/facade';
import { frame, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';
import { onWalls, rect } from './masonry';
import { type Plot, walls, type Yard } from './raise';
import { curtain, sides, type Side, slab, write } from './shopping';
import type { Rings } from './tile';

type P2 = readonly [number, number];

const CONCRETE = rgb(0xc9c6bd);
const HOLLOW = rgb(0x5a5853);
const NIGHT = rgb(0x1d2124);
const WHITE = rgb(0xf2f1ec);
const ROOF = rgb(0xb9b8b3);
const STEEL = rgb(0x9aa1a5);
const DARK = rgb(0x2a2d31);
const FROST = rgb(0x86aaa5);
const LEAF = rgb(0x557f38);
const RED = rgb(0xc9302f);
const BLUE = rgb(0x2467c4);
const GREEN = rgb(0x18794a);
const BRONZE = rgb(0x5b4a3b);
const STONE = rgb(0xdedbd4);
const SHEET = rgb(0x8c8781);
const NAVY = rgb(0x1d2f55);
const WOOD = rgb(0xc79a62);
const COAL = rgb(0x3b3f45);
const ROSE = rgb(0xb83c78);
const AMBER = rgb(0xe2813a);

const count = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/** A flat piece with thick edges. */
class Plate {
  private readonly points: readonly P2[];
  private readonly faces: number[][];

  constructor(points: readonly P2[]) {
    const v = points.map(([a, b]) => new Vector2(a, b));
    this.points = ShapeUtils.isClockWise(v) ? [...points].reverse() : points;
    this.faces = ShapeUtils.triangulateShape(
      this.points.map(([a, b]) => new Vector2(a, b)),
      [],
    );
  }

  /** From `z0` to `z1` out of the wall; `under` is the colour of the shadow it throws on what is behind. */
  put(g: GeoBuilder, u: number, t: number, z0: number, z1: number, c: Rgb, under?: Rgb): void {
    const at = (k: number, z: number, du = 0, dt = 0): P3 => [
      u + this.points[k]![0] + du,
      t + this.points[k]![1] + dt,
      z,
    ];
    for (const [i, j, k] of this.faces as [number, number, number][]) {
      g.tri(at(i, z1), at(j, z1), at(k, z1), c);
      if (under)
        g.tri(
          at(i, z0 + 0.02, 0.15, -0.21),
          at(j, z0 + 0.02, 0.15, -0.21),
          at(k, z0 + 0.02, 0.15, -0.21),
          under,
        );
    }
    const n = this.points.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const lit = this.points[j]![0] < this.points[i]![0] - 0.05;
      g.quad(at(i, z0), at(j, z0), at(j, z1), at(i, z1), shade(c, lit ? 0.95 : 0.62));
    }
  }
}

const arc = (u: number, t: number, r: number, a0: number, a1: number, n: number): P2[] =>
  count(n + 1).map((i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [u + Math.cos(a) * r, t + Math.sin(a) * r];
  });

/** How wide one cast of the concrete is; there are six on each side, and all are the same. */
const CAST = 8.4;
const COAT = 17.6;

/** Traced from a picture of the front that was pulled straight: how deep it lies, how far it stands out, its outline. */
const RELIEF: readonly (readonly [number, number, Plate])[] = (
  [
    // The large face with the tall window, and what looks out from under it.
    [
      0,
      0.3,
      [
        [3.05, 14.2],
        [4.25, 14.2],
        [5.35, 11.2],
        [5.75, 10.95],
        [7.8, 10.5],
        [8.1, 8.7],
        [8.4, 8.5],
        [8.4, 8.25],
        [5.3, 8.3],
        [4.95, 8.9],
        [4.8, 10.95],
        [3.1, 11],
      ],
    ],
    [
      0,
      0.55,
      [
        [2.25, 17.6],
        [2.62, 14.4],
        [4.3, 14.35],
        [5.45, 11.4],
        [5.85, 11.1],
        [7.95, 10.65],
        [8.12, 15.2],
        [8.4, 16.4],
        [8.4, 17.6],
        [5.15, 17.6],
        [5.1, 14.7],
        [4.98, 14.7],
        [4.98, 17.6],
      ],
    ],
    [
      0.3,
      0.46,
      [
        [5.95, 10.55],
        [7.1, 10.45],
        [7.1, 9.5],
        [5.95, 9.6],
      ],
    ],
    // Feathers in the corner.
    [
      0,
      0.42,
      [
        [0.62, 17.6],
        [2.1, 17.6],
        [2.7, 13.05],
        [0.12, 13.3],
        [0.5, 13.95],
        [1.12, 14.1],
        [0.4, 16.2],
      ],
    ],
    // The slim window and its hood.
    [
      0,
      0.26,
      [
        [0, 13.2],
        [2, 13],
        [2.42, 11.15],
        [2.68, 10.6],
        [2.35, 10.35],
        [2.38, 9.5],
        [2.08, 9.2],
        [1.94, 6.75],
        [1.6, 6.5],
        [0, 6.4],
      ],
    ],
    [
      0.26,
      0.45,
      [
        [0.35, 12.8],
        [1.88, 12.7],
        [1.72, 11.72],
        [0.35, 11.9],
      ],
    ],
    // Bars like a comb.
    [
      0,
      0.5,
      [
        [2.45, 10.5],
        [4.3, 10.5],
        [4.05, 10.1],
        [2.45, 10.12],
      ],
    ],
    [
      0,
      0.5,
      [
        [2.1, 9.45],
        [3.95, 9.4],
        [3.9, 9.05],
        [2.1, 9.14],
      ],
    ],
    [
      0.3,
      0.55,
      [
        [3, 10.98],
        [4.72, 11.02],
        [4.78, 9.2],
        [4.62, 9.2],
        [4.58, 9.4],
        [4.2, 9.4],
        [4.2, 9.58],
        [4.58, 9.6],
        [4.58, 9.78],
        [4.22, 9.78],
        [4.22, 9.96],
        [4.56, 9.98],
        [4.56, 10.16],
        [4.26, 10.18],
        [4.3, 10.4],
        [4.5, 10.7],
        [3.2, 10.72],
      ],
    ],
    // The window in the middle.
    [
      0,
      0.32,
      [
        [2.05, 9],
        [3.8, 8.92],
        [4.14, 8.15],
        [4.1, 7.6],
        [3.8, 7.4],
        [3.72, 5.7],
        [2.2, 5.6],
        [2.1, 6.3],
      ],
    ],
    [
      0,
      0.42,
      [
        [4.32, 8.85],
        [4.62, 8.9],
        [4.95, 8.35],
        [5, 7.4],
        [4.72, 7.4],
        [4.62, 8.2],
        [4.3, 8.3],
      ],
    ],
    [
      0,
      0.55,
      [
        [1.5, 6.45],
        [1.92, 6.6],
        [2.32, 5.72],
        [4, 5.72],
        [4.22, 5.5],
        [4.48, 4.3],
        [3.92, 4.1],
        [3.7, 5.15],
        [2.4, 5.2],
        [2.08, 5],
        [1.9, 6.1],
        [1.55, 6.2],
      ],
    ],
    [
      0,
      0.45,
      [
        [3.96, 7.1],
        [4.2, 7.32],
        [5.28, 7.32],
        [5.3, 5.5],
        [4.55, 5.55],
        [4.5, 6.7],
        [4, 6.88],
      ],
    ],
    [
      0,
      0.3,
      [
        [4.74, 5.4],
        [5.3, 5.4],
        [5.3, 2.1],
        [4.7, 2.6],
      ],
    ],
    // The gate with a face on it.
    [
      0,
      0.24,
      [
        [5.35, 7.4],
        [7.75, 7.05],
        [8, 6.2],
        [8, 0.95],
        [5.4, 0.95],
      ],
    ],
    [
      0,
      0.6,
      [
        [5.15, 8.15],
        [7.85, 7.82],
        [8.14, 7.4],
        [8.4, 6.6],
        [8.4, 0.3],
        [8.12, 0.3],
        [8.12, 6.1],
        [7.78, 7.12],
        [5.42, 7.5],
        [5.12, 7.55],
      ],
    ],
    [
      0.24,
      0.42,
      [
        [5.52, 7.08],
        [7.08, 6.95],
        [7.08, 6.1],
        [6.9, 5.82],
        [6.3, 5.7],
        [5.75, 5.9],
        [5.52, 6.25],
      ],
    ],
    [
      0.24,
      0.5,
      [
        [5.42, 5.52],
        [7.2, 5.3],
        [7.2, 5.12],
        [5.42, 5.32],
      ],
    ],
    [
      0.24,
      0.45,
      [
        [5.58, 5.05],
        [5.8, 4.55],
        [6, 4.42],
        [6.9, 4.3],
        [7.15, 4.45],
        [7.2, 4.92],
      ],
    ],
    // The head with a collar, and the window under it.
    [
      0,
      0.22,
      [
        [0, 4.85],
        [1.55, 4.72],
        [1.55, 1.55],
        [0, 1.75],
      ],
    ],
    [
      0,
      0.45,
      [
        [0, 5.3],
        [0.16, 4.92],
        [1.12, 4.72],
        [1.62, 5.3],
        [1.5, 5.62],
        [0.14, 5.62],
      ],
    ],
    // The foot.
    [
      0,
      0.24,
      [
        [2.12, 5],
        [3.62, 5],
        [3.86, 4.1],
        [3.9, 2.4],
        [3.82, 0],
        [2.3, 0],
        [2.16, 4],
      ],
    ],
    [
      0,
      0.45,
      [
        [0, 1.62],
        [2.1, 1.25],
        [2.24, 0],
        [0, 0],
      ],
    ],
    [
      0,
      0.42,
      [
        [4.02, 2.55],
        [4.42, 2.25],
        [4.66, 1.65],
        [5.75, 0],
        [4.45, 0],
        [4.36, 1.4],
        [4.06, 1.95],
      ],
    ],
    [
      0,
      0.45,
      [
        [4.92, 1.62],
        [5.3, 1.5],
        [5.9, 0.85],
        [8.1, 0.6],
        [8.4, 0.25],
        [8.4, 0],
        [5.95, 0],
      ],
    ],
  ] as [number, number, P2[]][]
).map(([a, b, q]) => [a, b, new Plate(q)] as const);

/** The round head beside the gate, and the one that is cut off by the edge of the roof. */
const HEAD = new Plate(arc(0.95, 6.12, 0.66, 0, 345, 12));
const DISC = new Plate(arc(6.85, 17.6, 1.05, 180, 360, 10));
const CHIN = new Plate([
  [5.45, 17.4],
  [5.42, 16.3],
  [5.6, 15.95],
  [7.5, 15.55],
  [7.9, 16.2],
  [7.95, 17.4],
  ...arc(6.7, 17.4, 0.9, 0, -180, 6),
]);
const FEATHERS: readonly (readonly P2[])[] = [
  [
    [0.85, 16.45],
    [1.25, 16.9],
    [2.05, 17.15],
  ],
  [
    [0.95, 15.75],
    [1.25, 16.15],
    [2.15, 16.35],
  ],
  [
    [1.25, 14.9],
    [1.6, 15.35],
    [2.25, 15.5],
  ],
];
/** Windows of the garage: from where to where, and how far out the piece is that they are cut into. */
const HOLES: readonly (readonly [number, number, number, number, number])[] = [
  [5.82, 11.45, 6.85, 15.35, 0.55],
  [0.72, 8.8, 1.28, 11.7, 0.26],
  [2.36, 5.85, 2.95, 8.12, 0.32],
  [0.12, 1.75, 0.7, 4.5, 0.22],
  [2.6, 0.2, 3.2, 2.65, 0.24],
  [5.82, 1.05, 6.66, 4, 0.24],
];
/** A saint under an arch. There is one on each side, where a tall window would be. */
const NICHE = new Plate([[5.2, 11.3], [7.7, 11], [7.75, 15.4], ...arc(6.5, 15.4, 1.25, 0, 180, 8)]);
const SAINT = new Plate([
  [5.75, 11.6],
  [7.1, 11.5],
  [7.25, 13],
  [7, 14.2],
  [7.35, 14.7],
  [7.1, 15.6],
  [6.75, 16.05],
  [6.3, 16],
  [6.05, 15.4],
  [6.15, 14.7],
  [5.65, 14.1],
  [5.6, 12.8],
]);

const SCOWL: readonly (readonly P2[])[] = [
  [
    [5.7, 6.88],
    [6.18, 6.6],
    [6.2, 6.3],
    [6.42, 6.3],
    [6.42, 6.56],
    [6.92, 6.76],
  ],
  [
    [5.8, 6.55],
    [6, 6.5],
  ],
  [
    [6.6, 6.46],
    [6.8, 6.5],
  ],
  [
    [5.72, 5.98],
    [5.95, 6.14],
    [6.1, 5.98],
    [6.3, 6.14],
    [6.5, 5.96],
    [6.7, 6.1],
    [6.95, 5.94],
  ],
];

function cast(g: GeoBuilder, u: number, t: number, saint: boolean): void {
  const c = CONCRETE;
  for (const [z0, z1, plate] of RELIEF) plate.put(g, u, t, z0, z1, shade(c, 0.94 + z1 * 0.12), HOLLOW);
  HEAD.put(g, u, t, 0.26, 0.6, c, HOLLOW);
  for (const q of FEATHERS)
    for (let i = 1; i < q.length; i++)
      g.beam(
        [u + q[i - 1]![0], t + q[i - 1]![1], 0.42],
        [u + q[i]![0], t + q[i]![1], 0.42],
        0.06,
        shade(c, 0.7),
      );
  // It scowls: brows, a nose and bared teeth.
  for (const q of SCOWL)
    for (let k = 1; k < q.length; k++)
      g.beam([u + q[k - 1]![0], t + q[k - 1]![1], 0.4], [u + q[k]![0], t + q[k]![1], 0.4], 0.055, HOLLOW);
  if (saint) {
    NICHE.put(g, u, t, 0.55, 0.62, HOLLOW);
    SAINT.put(g, u, t, 0.62, 0.86, c);
    g.box(u + 6.35, t + 15, 0.86, u + 6.95, t + 15.7, 0.95, shade(c, 0.86));
    for (const i of count(8)) {
      const [p, q] = [
        arc(6.5, 15.4, 1.3, 180 - i * 22.5, 157.5 - i * 22.5, 1)[0]!,
        arc(6.5, 15.4, 1.3, 157.5 - i * 22.5, 0, 1)[0]!,
      ];
      g.beam([u + p[0], t + p[1], 0.7], [u + q[0], t + q[1], 0.7], 0.14, c);
    }
  } else {
    CHIN.put(g, u, t, 0.55, 0.68, c, HOLLOW);
    DISC.put(g, u, t, 0.68, 0.82, c, HOLLOW);
  }
  for (const [k, [a, b, d, e, z]] of HOLES.entries()) {
    if (saint && !k) continue;
    g.box(u + a, t + b, z - 0.1, u + d, t + e, z + 0.03, NIGHT);
    // A rail across, and light from the far side of the deck.
    g.box(u + a, t + b + 0.85, z, u + d, t + b + 0.93, z + 0.06, STEEL);
    g.box(u + d - 0.09, t + b, z, u + d, t + e, z + 0.05, shade(c, 0.55));
  }
}

/** A sign of parking. */
function parking(s: Side, u: number, t: number, size: number, out: number): void {
  slab(s.g, u - size / 2, u + size / 2, t, t + size, out - 0.08, out, BLUE);
  write(s, u, t + size * 0.08, 'P', size * 0.7, size * 1.1, WHITE, out + 0.03);
}

/** Letters one under the other. */
function down(
  s: Side,
  u: number,
  top: number,
  text: string,
  high: number,
  c: Rgb,
  out: number,
  step = 1.2,
): void {
  [...text].forEach((l, i) => {
    if (l !== ' ') write(s, u, top - (i + 1) * high * step, l, high * 0.8, high * 1.3, c, out);
  });
}

/** A frame to draw in that stands free: `u` to the right, and out towards whoever reads it. */
const free = (g: GeoBuilder, x: number, z: number, angle: number): Side => ({ g, long: 0, x, z, angle });

const spot = ({ x, z, angle }: Side, u: number, v: number): P2 => [
  x + Math.cos(angle) * u - Math.sin(angle) * v,
  z + Math.sin(angle) * u + Math.cos(angle) * v,
];

/** The garage "24 July": six floors behind a coat of cast concrete, Tinex below and Ragusa on the roof. */
export function ragusa(y: Yard, p: Plot): void {
  const foot = p.high + 0.1;
  const t0 = foot + 3.6;
  const top = t0 + COAT;
  y.stop(p, top);
  y.round(p.rings, p.low - 0.6, foot + 0.2, 0, 1, BLANK, 3, rgb(0x9b9a95));
  y.cap(p.rings, top - 0.5, ROOF);
  const g = y.solid;
  // What is under the overhang stands back from it.
  const back = rect(p, -p.long + 1.6, -p.wide + 1.6, p.long - 1.6, p.wide - 1.6);
  y.round(back, foot, t0, 0, 1, BLANK, 3, rgb(0xb9b8b2));
  g.at = frame(p.x, 0, p.z, p.angle);
  g.box(-p.long, foot - 0.3, -p.wide, p.long, foot + 0.1, p.wide, rgb(0xa7a59f));
  g.box(-p.long, t0 - 0.25, -p.wide, p.long, t0, p.wide, shade(CONCRETE, 0.8), { bottom: true });
  sides(y, p, 20, (s) => {
    const { long } = s;
    const e = long / 2;
    const wide = long / 6;
    g.box(-e, t0, -0.3, e, top, 0, shade(CONCRETE, 0.86), { bottom: true });
    const [nx, nz] = [-Math.sin(s.angle), Math.cos(s.angle)];
    // Stretched by a hair to fill the wall.
    for (const i of count(6)) cast(g, -e + i * wide + (wide - CAST) / 2, t0, i === 4);
    g.box(-e, top - 0.2, -0.4, e, top + 0.12, 0.12, shade(CONCRETE, 0.95));
    for (const u of [-e, e]) g.box(u - 0.3, foot, -1.9, u + 0.3, t0, -1.3, shade(CONCRETE, 0.95));
    if (nz < 0 && nx > 0) street(y, s, e, foot, t0, top);
    else if (nx > 0) shop(y, s, e, foot, t0);
    else
      for (const i of count(5))
        g.box(-e + 3 + i * 9.6, foot + 0.4, -1.6, -e + 9 + i * 9.6, t0 - 0.5, -1.5, NIGHT);
  });
  bar(y, p, top);
}

/** The side towards the street: stairs, frosted glass, the way in to the lifts and the signs. */
function street(y: Yard, s: Side, e: number, foot: number, t0: number, top: number): void {
  const { g } = s;
  // Machines behind wire, the first stairs, frosted glass, and a tube of glass where the drive goes up.
  slab(g, -e + 1.8, -e + 11, foot, t0 - 0.3, -1.6, -1.45, WHITE);
  for (const i of count(4)) {
    const u = -e + 3 + i * 2;
    g.box(u, foot + 0.4, -1.4, u + 1.5, foot + 1.9, -0.8, rgb(0xd5d5d0));
    const fan = new Plate(arc(u + 0.75, foot + 1.15, 0.55, 0, 330, 11));
    fan.put(g, 0, 0, -0.8, -0.76, shade(STEEL, 0.55));
  }
  for (let u = -e + 2; u < -e + 11; u += 0.5) g.box(u, foot, -0.4, u + 0.04, foot + 2.1, -0.36, STEEL);
  g.box(-e + 2, foot + 2.05, -0.42, -e + 11, foot + 2.12, -0.34, STEEL);
  slab(g, -e + 11.4, -e + 14.4, foot, t0 - 0.4, -1.6, -1.4, NIGHT);
  write(s, -e + 12.9, t0 - 0.95, 'TINEX', 2.4, 0.6, GREEN, -1.34);
  slab(g, -e + 14.8, -e + 33, foot, t0 - 0.2, -1.6, -1.2, FROST);
  for (let u = -e + 14.8; u <= -e + 33.01; u += 0.91)
    g.box(u - 0.03, foot, -1.2, u + 0.03, t0 - 0.2, -1.14, shade(FROST, 0.72));
  slab(g, -e + 33.2, -e + 44, foot, t0 - 0.2, -1.6, -1.5, NIGHT);
  for (const u of [-e + 35, -e + 40.6])
    for (const v of [-1.2, 0.2]) g.beam([u, foot, v], [u, foot + 2.7, v], 0.05, WHITE);
  for (const v of [-1.2, 0.2]) g.beam([-e + 35, foot + 2.7, v], [-e + 40.6, foot + 2.7, v], 0.05, WHITE);
  for (const i of count(9))
    g.beam(
      [-e + 35.6 + i * 0.5, foot + 1.3 + Math.sin(i * 1.4) * 0.8, -0.5],
      [-e + 36.1 + i * 0.5, foot + 1.3 + Math.sin((i + 1) * 1.4) * 0.8, -0.5],
      0.34,
      rgb(0xbfd2ce),
    );
  slab(g, -e + 44.4, e - 0.6, foot, t0 - 0.2, -1.6, -1.2, WHITE);
  g.box(e - 4, foot + 1.2, -1.2, e - 3.2, foot + 1.9, -0.95, RED);
  for (const u of [-e + 12.9, -e + 2.5]) stairs(g, u, foot, 1.7);
  // The rail along the edge.
  g.box(-e + 15.5, foot + 1, 0.04, e - 2, foot + 1.07, 0.1, WHITE);
  for (let u = -e + 15.5; u < e - 2; u += 2.5) g.box(u - 0.03, foot, 0.04, u + 0.03, foot + 1, 0.1, WHITE);
  // "Garage 24 July".
  slab(g, -e + 1.4, -e + 4.2, t0 - 0.4, t0 + 9.2, 0.6, 1.1, rgb(0xdfe6ec));
  parking(s, -e + 2.8, t0 + 8, 0.95, 1.18);
  parking(s, -e + 2.8, t0 - 0.2, 0.95, 1.18);
  write(s, -e + 3.25, t0 + 6.75, '24', 1.4, 1.35, BLUE, 1.14);
  down(s, -e + 3.4, t0 + 6.9, 'ЈУЛИ', 1.05, BLUE, 1.14, 1.35);
  down(s, -e + 1.95, t0 + 7.6, 'КАТНА ГАРАЖА', 0.46, BLUE, 1.14, 1.15);
  // The name on the edge of the roof, before the green of the terrace.
  write(s, -e + 13.2, top + 0.35, 'RAGUSA', 5.4, 1.5, rgb(0x1f3a2c), 0.16);
  for (const i of count(7))
    g.beam([-e + 10.7 + i * 0.83, top, 0.05], [-e + 10.7 + i * 0.83, top + 0.55, 0.05], 0.03, DARK);
  totem(y, s, e - 5.5, 5.6);
}

/** The side of the supermarket. */
function shop(y: Yard, s: Side, e: number, foot: number, t0: number): void {
  const { g } = s;
  for (const i of count(6)) {
    const u = -e + 3 + i * 8;
    slab(g, u, u + 6, foot, t0 - 0.5, -1.6, -1.45, i % 3 === 1 ? rgb(0x4e6a70) : rgb(0xc4c6c6));
    if (i % 3 !== 1)
      for (let h = foot + 0.3; h < t0 - 0.6; h += 0.3)
        g.box(u, h, -1.45, u + 6, h + 0.04, -1.42, rgb(0x9fa3a4));
  }
  write(s, e - 8, t0 - 1.1, 'TINEX', 4.5, 0.9, GREEN, -1.36);
  stairs(g, e - 5, foot, 2.4);
  // Its own sign stands on a mound with flowers.
  const [x, z] = spot(s, e + 2.2, 7.4);
  const h = y.lie.height(x, z);
  const t = free(g, x, z, s.angle);
  g.at = frame(x, h, z, 0);
  g.cylinder(0, -0.6, 0, 2.3, 0.6, 1.5, 14, LEAF);
  g.at = frame(x, 0, z, s.angle);
  for (const i of count(16)) {
    const a = i * 2.4;
    const r = 1.1 + (i % 3) * 0.35;
    const c = [LEAF, rgb(0xd9b23c), rgb(0x7f9f45), rgb(0x3f6b34)][i % 4]!;
    g.cylinder(Math.cos(a) * r, h + 0.1, Math.sin(a) * r, 0.5, h + 0.95, 0.2, 6, c);
  }
  slab(g, -1.1, 1.1, h, h + 7.4, -0.25, 0.25, rgb(0xd5d8d8));
  for (const q of [-1.16, 1.16]) slab(g, q - 0.07, q + 0.07, h, h + 7.45, -0.3, 0.3, RED);
  g.box(-1.2, h + 7.35, -0.3, 1.2, h + 7.5, 0.3, RED);
  write(t, 0, h + 6.6, 'TINEX', 1.8, 0.6, GREEN, 0.3);
  down(t, 0, h + 6.5, 'TINEX', 0.95, GREEN, 0.3);
  const other = free(g, x, z, s.angle + Math.PI);
  down(other, 0, h + 6.5, 'TINEX', 0.95, GREEN, 0.3);
  y.block(x, z, 1.2, 0.35, s.angle, h, h + 7.4);
}

/** Steps out of the overhang, with a white rail to both sides. */
function stairs(g: GeoBuilder, u: number, foot: number, half: number): void {
  for (const i of count(5))
    g.box(u - half, foot - 1.6, i * 0.34, u + half, foot - i * 0.16, (i + 1) * 0.34, rgb(0xb5b3ac));
  for (const q of [-half, half]) {
    g.beam([u + q, foot + 0.95, 0], [u + q, foot + 0.15, 1.9], 0.035, WHITE);
    for (const v of [0, 0.95, 1.9])
      g.beam([u + q, foot - 0.9, v], [u + q, foot + 0.95 - v * 0.42, v], 0.03, WHITE);
  }
}

/** The black sign on the lawn that leans to the street, with a red foot. */
function totem(y: Yard, s: Side, u: number, v: number): void {
  const [x, z] = spot(s, u, v);
  const h = y.lie.height(x, z);
  const { g } = s;
  const black = rgb(0x23262a);
  // It is read from the street, so across it.
  const angle = s.angle + 1.2;
  g.at = frame(x, h, z, angle);
  const lean = 0.17;
  const at = (a: number, b: number): P2 => [a + b * lean, b];
  new Plate([at(-0.85, 0), at(0.75, 0), at(0.75, 0.75), at(-0.1, 1.15), at(-0.75, 0.85)]).put(
    g,
    0,
    0,
    -0.2,
    0.2,
    RED,
  );
  const slabby = new Plate([
    at(-0.75, 0.85),
    at(-0.1, 1.15),
    at(0.75, 0.75),
    at(0.95, 1.5),
    at(0.7, 2),
    at(0.7, 6.1),
    at(-0.6, 6.1),
  ]);
  slabby.put(g, 0, 0, -0.18, 0.18, black);
  new Plate(arc(6.1 * lean + 0.5, 6.1, 0.82, 0, 345, 18)).put(g, 0, 0, -0.24, 0.24, black);
  new Plate(arc(6.1 * lean + 0.5, 6.1, 0.66, 0, 345, 18)).put(g, 0, 0, 0.24, 0.27, WHITE);
  const t = free(g, x, z, angle);
  write(t, 6.1 * lean + 0.5, h + 5.78, '360', 1, 0.65, black, 0.3);
  [...'RAGUSA'].forEach((l, i) => {
    const up = 5 - i * 0.62;
    write(t, up * lean + 0.02, h + up - 0.1, l, 0.5, 0.62, WHITE, 0.21);
  });
  write(t, 1.6 * lean + 0.05, h + 1.45, 'ROOFTOP', 1, 0.22, WHITE, 0.21);
  // The back of it is written on as well.
  const b = free(g, x, z, angle + Math.PI);
  [...'RAGUSA'].forEach((l, i) => {
    const up = 5 - i * 0.62;
    write(b, -up * lean - 0.02, h + up - 0.1, l, 0.5, 0.62, WHITE, 0.21);
  });
  y.block(x, z, 1, 0.3, angle, h, h + 6.5);
}

/** The terrace of Ragusa 360: planks, glass round it, beams with green on them, tables, and a bar under a roof. */
function bar(y: Yard, p: Plot, top: number): void {
  const g = y.solid;
  const h = top - 0.5;
  g.at = frame(p.x, h, p.z, p.angle);
  const [a, b] = [p.long - 1.4, p.wide - 1.4];
  g.box(-a, 0, -b, a, 0.12, b, rgb(0x8a6b4c));
  for (let v = -b; v < b; v += 1.2) g.box(-a, 0.12, v, a, 0.13, v + 0.05, rgb(0x6d5239));
  // Planters all round behind a sheet of glass.
  for (const q of [-1, 1]) {
    g.box(-a, 0.12, q * b - 0.4, a, 0.8, q * b + 0.4, rgb(0x4a443d), { top: LEAF });
    g.box(q * a - 0.4, 0.12, -b, q * a + 0.4, 0.8, b, rgb(0x4a443d), { top: LEAF });
    for (let u = -a; u < a; u += 1.5) {
      const tall = 1.2 + hash2(Math.round(u * 3), q + 5, 8) * 1.1;
      const c = shade(LEAF, 0.75 + hash2(Math.round(u * 5), q, 9) * 0.5);
      g.cylinder(u, 0.7, q * b, 0.6, tall, 0.25, 6, c);
      g.cylinder(q * a, 0.7, u, 0.6, tall, 0.25, 6, c);
    }
  }
  const post = rgb(0xe9e6de);
  const shed = (u0: number, v0: number, u1: number, v1: number): void => {
    for (const u of [u0, (u0 + u1) / 2, u1])
      for (const v of [v0, v1]) g.box(u - 0.09, 0.1, v - 0.09, u + 0.09, 3.1, v + 0.09, post);
    for (const v of [v0, v1]) g.box(u0, 3, v - 0.1, u1, 3.25, v + 0.1, post, { bottom: true });
    for (let u = u0; u <= u1 + 0.01; u += (u1 - u0) / Math.round((u1 - u0) / 0.9))
      g.box(u - 0.05, 3.2, v0 - 0.4, u + 0.05, 3.4, v1 + 0.4, post, { bottom: true });
    for (const i of count(7)) {
      const u = u0 + hash2(i, Math.round(v0), 3) * (u1 - u0);
      g.cylinder(u, 2.5, v0, 0.15, 3.45, 0.6, 6, shade(LEAF, 0.9));
    }
  };
  shed(-a + 3, -b + 3, -4, -b + 11);
  shed(4, -b + 3, a - 3, -b + 11);
  shed(-a + 3, b - 11, -8, b - 3);
  // The bar in the middle, the head of the lifts, and the black hat of a chimney.
  g.box(-8, 0.1, -6, 9, 3.6, 5, DARK, { top: ROOF });
  g.box(-9.5, 3.6, -7.5, 10.5, 3.95, 6.5, WHITE, { bottom: true });
  g.box(-8.1, 0.9, -6.1, 9.1, 3.2, 5.1, rgb(0x6d8a90));
  g.box(11, 0.1, b - 13, 19, 4.2, b - 5, WHITE);
  g.cylinder(14, 4.2, b - 9, 0.4, 5.4, 0.4, 8, STEEL);
  g.cylinder(14, 5.4, b - 9, 0.75, 5.8, 0.1, 8, DARK);
  for (let u = -a + 5; u < a - 4; u += 4.2)
    for (const v of [-b + 5, -b + 9, 9, b - 6]) {
      if (u > 9 && v > 0) continue;
      const c = hash2(Math.round(u), Math.round(v), 4) < 0.5 ? rgb(0xd9d2c2) : rgb(0x7d8f6d);
      g.cylinder(u, 0.1, v, 0.07, 0.85, 0.5, 8, rgb(0x8c6a48));
      for (const q of [-1, 1]) {
        g.box(u + q * 1 - 0.28, 0.12, v - 0.3, u + q * 1 + 0.28, 0.55, v + 0.3, c);
        g.box(u + q * 1.25 - 0.06, 0.5, v - 0.3, u + q * 1.25 + 0.06, 1, v + 0.3, c);
      }
    }
  // Strings of bulbs that are lit at night.
  g.glow = 0.9;
  for (const v of [-2 * 5, 0, 10])
    for (let u = -a + 2; u < a - 1; u += 1.6)
      g.box(u - 0.07, 3.9, v - 0.07, u + 0.07, 4.04, v + 0.07, rgb(0xffe2a8), { bottom: true });
  g.glow = 0;
  g.reset();
}

/** Two towers of twenty-five floors on four open floors of garage. */
export function towers(y: Yard, p: Plot): void {
  const foot = p.high + 0.1;
  const deck = p.top;
  y.stop(p);
  y.round(p.rings, p.low - 0.6, deck, 0, 1, BLANK, 3, rgb(0x33363a));
  y.cap(p.rings, deck, ROOF);
  const white = rgb(0xe9e8e3);
  onWalls(y, p.rings, 1, (g, long) => {
    const e = long / 2;
    const step = (deck - foot) / 4;
    for (const i of count(5)) {
      const h = foot + i * step;
      g.box(-e, h - (i ? 0.75 : 0), 0, e, h + (i === 4 ? 1 : 0.75), 0.3, white, { bottom: true });
    }
    const n = Math.max(1, Math.round(long / 6.4));
    for (let i = 0; i <= n; i++) {
      const u = -e + (i * long) / n;
      const w = i % 2 ? 0.5 : 1;
      g.box(Math.max(-e, u - w), foot, 0, Math.min(e, u + w), deck, 0.34, white);
    }
  });
  tower(y, -123, 893.5, deck);
  tower(y, -203, 842, deck);
}

function tower(y: Yard, x: number, z: number, y0: number): void {
  const angle = Math.atan2(107.8, 154.4);
  const [a, b, floors, storey] = [16.5, 10.2, 25, 3.05];
  const top = y0 + floors * storey;
  const o = { x, z, angle };
  const [white, brown, glass] = [rgb(0xe4e2dc), rgb(0x5f4a40), rgb(0x35608c)];
  // White in the middle, blue glass at two corners, and brown between them.
  y.round(rect(o, -a, -b, a, b), y0, top, 1, 1 + floors, 1, 116 + PANELS, white);
  y.round(rect(o, a - 6, -b - 0.7, a + 0.7, -b + 6), y0, top - 3, 1, floors, 0, 116, glass);
  y.round(rect(o, -a - 0.7, b - 6, -a + 6, b + 0.7), y0, top - 3, 1, floors, 0, 116, glass);
  const g = y.solid;
  g.at = frame(x, y0, z, angle);
  const high = top - y0;
  g.box(-a, high - 0.1, -b, a, high, b, ROOF);
  g.box(a - 6, high - 3.1, -b - 0.7, a + 0.7, high - 3, -b, ROOF);
  g.box(-a - 0.7, high - 3.1, b, -a + 6, high - 3, b + 0.7, ROOF);
  // Piers that run past the roof, and are tied together there.
  for (const [u, v, w, d] of [
    [-a + 7.4, -b, 1.1, 0.9],
    [a - 7.6, -b, 1.1, 0.9],
    [a - 7.6, b, 1.1, 0.9],
    [-a + 7.4, b, 1.1, 0.9],
    [a, b - 4, 0.9, 1.3],
    [-a, -b + 4, 0.9, 1.3],
    [a, b - 0.6, 0.9, 1],
    [-a, -b + 0.6, 0.9, 1],
  ] as const)
    g.box(u - w, 0, v - d, u + w, high + 4, v + d, brown);
  for (const v of [-b, b])
    g.box(-a + 6.3, high + 3.2, v - 0.9, a - 6.5, high + 4, v + 0.9, brown, { bottom: true });
  for (const q of [-1, 1])
    g.box(q * (a - 7.5) - 1, high + 3.2, -b, q * (a - 7.5) + 1, high + 4, b, brown, { bottom: true });
  g.box(-5, high, -5, 5, high + 3, 5, white, { top: ROOF });
  // Balconies: white slabs with glass before them.
  for (let k = 1; k < floors; k++) {
    const h = k * storey;
    for (const [u0, v0, u1, v1] of [
      [-a + 9, -b - 1.5, -a + 12.6, -b],
      [a - 12.8, -b - 1.5, a - 9.2, -b],
      [-a + 9, b, -a + 12.6, b + 1.5],
      [a - 12.8, b, a - 9.2, b + 1.5],
      [a, b - 9.4, a + 1.5, b - 5.6],
      [a, -b + 7, a + 1.5, -b + 10],
      [-a - 1.5, -b + 5.6, -a, -b + 9.4],
      [-a - 1.5, b - 10, -a, b - 7],
    ] as const) {
      g.box(u0, h - 0.12, v0, u1, h + 0.12, v1, white, { bottom: true });
      const c = rgb(0x8fa3ab);
      if (v1 - v0 < 2) {
        const v = v0 < 0 ? v0 : v1;
        g.box(u0, h + 0.12, v - 0.04, u1, h + 1.05, v + 0.04, c);
      } else {
        const u = u0 < 0 ? u0 : u1;
        g.box(u - 0.04, h + 0.12, v0, u + 0.04, h + 1.05, v1, c);
      }
    }
  }
  g.reset();
  y.block(x, z, a, b, angle, y0, top);
}

const TAUPE = [rgb(0x77706a), rgb(0x6a625b), rgb(0x584739), rgb(0x857e77), rgb(0x6f6861)] as const;

/** Long sheets that lie across each other like bricks, with a light strip here and there. */
function planks(g: GeoBuilder, u0: number, u1: number, h0: number, h1: number, seed: number): void {
  const rows = Math.max(1, Math.round((h1 - h0) / 0.95));
  const high = (h1 - h0) / rows;
  for (const r of count(rows)) {
    let u = u0;
    for (let i = 0; u < u1 - 0.05; i++) {
      const next = Math.min(u1, u + 2.4 + hash2(i, r, seed) * 4.5);
      const luck = hash2(i + 9, r, seed + 1);
      const [a, b] = [h0 + r * high, h0 + (r + 1) * high];
      g.box(u, a, 0, next, b, 0.22 + luck * 0.16, TAUPE[Math.floor(luck * TAUPE.length)]!, { bottom: true });
      if (luck > 0.78) g.box(u + 0.2, a - 0.09, 0, next, a + 0.09, 0.42, WHITE);
      u = next;
    }
  }
}

const GRAPHITE = rgb(0x3a3d41);

/** The mall of dark planks beside Diamond: glass, taupe, a row of windows, and a roof that comes forward. */
export function graphite(y: Yard, p: Plot): void {
  const foot = p.high + 0.1;
  const top = p.top;
  y.stop(p);
  y.round(p.rings, p.low - 0.6, foot, 0, 1, BLANK, 3, GRAPHITE);
  y.round(p.rings, foot, foot + 4.6, 1, 2, 0, 5, rgb(0x4b6068));
  y.round(p.rings, foot + 4.6, top, 1, 2, BLANK, 5, GRAPHITE);
  y.cap(p.rings, top + 0.3, ROOF);
  const mid = foot + (top - foot) * 0.52;
  const high = foot + (top - foot) * 0.78;
  sides(y, p, 6, (s) => {
    const { g, long } = s;
    const e = long / 2;
    slab(g, -e, e, foot + 4.3, foot + 4.9, 0, 0.7, DARK);
    planks(g, -e, e, foot + 4.9, mid, Math.round(s.x));
    // Windows with pieces of wall between them.
    curtain(g, -e, e, mid, high, 0.1);
    for (let u = -e; u < e - 1; u += 11.5) {
      planks(g, u, Math.min(e, u + 2.6), mid, high, Math.round(u + s.z));
      slab(g, Math.min(e - 1, u + 7), Math.min(e, u + 7.9), mid, high, 0, 0.34, GRAPHITE);
    }
    planks(g, -e, e, high - 0.6, high + 0.35, Math.round(s.z));
    // The storey under the roof stands back, and the roof does not.
    slab(g, -e, e, high + 0.35, top - 1.7, 0, 0.05, rgb(0x56666e));
    for (let u = -e; u <= e; u += 2.9) g.box(u - 0.06, high + 0.35, 0, u + 0.06, top - 1.7, 0.14, DARK);
    slab(g, -e - 1.4, e + 1.4, top - 1.7, top - 0.2, -0.5, 1.5, shade(GRAPHITE, 1.15));
    slab(g, -e - 1.4, e + 1.4, top - 0.2, top + 0.7, -0.5, 0.7, GRAPHITE);
    const [nx, nz] = [-Math.sin(s.angle), Math.cos(s.angle)];
    if (nx < 0.3 || nz > 0.3) {
      if (nx > 0 && nz > 0) {
        // A sheet with an advertisement at the corner towards the street.
        slab(g, e - 5, e - 2, foot + 5, high, 0.45, 0.6, WHITE);
        slab(g, e - 5, e - 2, foot + 5, foot + 6.6, 0.45, 0.63, RED);
        slab(g, e - 5, e - 2, high - 0.9, high, 0.45, 0.63, RED);
        write(s, e - 3.5, high - 2.3, 'MALL', 2.5, 0.9, DARK, 0.66);
      }
      return;
    }
    slab(g, -e + 0.6, -e + 3.4, foot + 5, high, 0.45, 0.6, WHITE);
    slab(g, -e + 0.6, -e + 3.4, foot + 5, foot + 6.6, 0.45, 0.63, RED);
    write(s, -e + 2, high - 2.3, 'MALL', 2.4, 0.9, DARK, 0.66);
    for (const u of [-6, 7]) slab(g, u - 2.4, u + 2.4, foot, foot + 3.2, 0, 0.3, rgb(0x20272b));
  });
  const g = y.solid;
  g.at = frame(p.x, top + 0.3, p.z, p.angle);
  // Pipes of silver on the roof.
  for (const [u, v, r] of [
    [-12, -10, 0.9],
    [-9, -10, 0.9],
    [6, 8, 1.1],
  ] as const) {
    g.box(u - 3, 0, v - 2, u + 3, 1.6, v + 2, STEEL);
    g.beam([u - 3, 1.9, v], [u + 9, 1.9, v], r, rgb(0xc9cdce));
  }
  g.reset();
}

/** The low house of Forza in front of it. */
export function forza(y: Yard, p: Plot): void {
  const foot = p.high + 0.1;
  const top = foot + 5.2;
  y.stop(p, top);
  y.round(p.rings, p.low - 0.6, foot + 0.4, 0, 1, BLANK, 3, GRAPHITE);
  y.round(p.rings, foot + 0.4, foot + 3.2, 1, 2, 0, 5, rgb(0x46555b));
  y.round(p.rings, foot + 3.2, top, 1, 2, BLANK, 5, DARK);
  y.cap(p.rings, top, ROOF);
  sides(y, p, 3, (s) => {
    const { g, long } = s;
    const e = long / 2;
    slab(g, -e - 0.5, e + 0.5, top - 1.3, top + 0.3, -0.4, 0.9, DARK);
    planks(g, -e, -e + long * 0.32, foot, top - 1.3, 3);
    planks(g, -e + long * 0.32, e, foot, foot + 0.9, 4);
    write(s, e - Math.min(5, long * 0.3), top - 1.15, 'FORZA', 4.4, 1.3, WHITE, 0.96);
  });
}

/** A ring drawn in by so much on all sides. */
function shrink(rings: Rings, d: number): Rings {
  const all = walls([rings[0]!]);
  // One after the other the way they join up.
  const next = new Map(all.map((w) => [`${w.a}`, w]));
  const out: number[] = [];
  let w = all[0]!;
  for (let i = 0; i < all.length; i++) {
    const o = next.get(`${w.b}`)!;
    const [c, s] = [w.n[0] * o.n[0] + w.n[1] * o.n[1], 1];
    const k = d / Math.max(0.3, s + c);
    out.push(w.b[0] - (w.n[0] + o.n[0]) * k, w.b[1] - (w.n[1] + o.n[1]) * k);
    w = o;
  }
  return [new Float32Array(out)];
}

/** The fan of Diamond Mall: seven rays out of one point. */
function fan(g: GeoBuilder, u: number, t: number, size: number, out: number, c: Rgb): void {
  for (const i of count(7)) {
    const a = ((i - 3) * 24 * Math.PI) / 180;
    const l = size * (1 - Math.abs(i - 3) * 0.13);
    const [x, y] = [Math.sin(a), Math.cos(a)];
    new Plate([
      [u + x * size * 0.18, t + y * size * 0.18],
      [u + x * l * 0.7 + y * size * 0.09, t + y * l * 0.7 - x * size * 0.09],
      [u + x * l, t + y * l],
      [u + x * l * 0.7 - y * size * 0.09, t + y * l * 0.7 + x * size * 0.09],
    ]).put(g, 0, 0, out - 0.1, out, c);
  }
}

/** Diamond Mall: white stone and sheets of bronze over a floor of glass, and a great frame with a screen in it. */
export function diamond(y: Yard, p: Plot): void {
  const foot = p.high + 0.1;
  const t0 = foot + 4.7;
  const top = foot + 17.4;
  const roof = p.top + 1;
  y.stop(p);
  y.round(p.rings, p.low - 0.6, foot, 0, 1, BLANK, 3, DARK);
  y.round(p.rings, foot, t0, 1, 2, 0, 5, rgb(0x3a4a50));
  y.round(p.rings, t0, top, 1, 2, BLANK, 5, SHEET);
  y.cap(p.rings, top, ROOF);
  // The storey on top stands back, of dark ribs.
  const upper = shrink(p.rings, 3);
  y.round(upper, top, roof, 1, 2, BLANK, 5, rgb(0x4a4642));
  y.cap(upper, roof, ROOF);
  onWalls(y, upper, 2, (g, long) => {
    const e = long / 2;
    for (let u = -e; u <= e; u += 0.9) g.box(u - 0.09, top, 0, u + 0.09, roof + 0.3, 0.22, rgb(0x5d5852));
  });
  sides(y, p, 4, (s) => {
    const { g, long, x, z } = s;
    const e = long / 2;
    /** A sheet hung before the wall, from so far to so far. */
    const hang = (u0: number, u1: number, c: Rgb, out = 1): void => {
      slab(g, u0, u1, t0, top + 0.5, 0, out, c);
      const line = shade(c, c === STONE ? 0.84 : 0.72);
      if (c === BRONZE) {
        for (let u = u0 + 0.3; u < u1; u += 0.45)
          g.box(u - 0.03, t0, out, u + 0.03, top + 0.5, out + 0.05, line);
        return;
      }
      if (c === STONE)
        for (const k of [1, 2, 3])
          g.box(
            u0,
            t0 + (k * (top - t0)) / 3.7,
            out,
            u1,
            t0 + (k * (top - t0)) / 3.7 + 0.05,
            out + 0.015,
            line,
          );
      for (let u = u0 + 1.2; u < u1 - 0.3; u += c === STONE ? 1.35 : 0.8)
        g.box(u - 0.02, t0, out, u + 0.02, top + 0.5, out + 0.015, line);
    };
    const near = (a: number, b: number): boolean => Math.hypot(x - a, z - b) < 4;
    slab(g, -e, e, t0 - 0.25, t0, 0, 1, DARK);
    for (let u = -e + 1.5; u < e; u += 3) g.box(u - 0.06, foot, 0, u + 0.06, t0, 0.12, DARK);
    if (near(-283, 696.4)) front(y, s, foot, t0, top, hang);
    else if (near(-267, 718.3)) {
      // Round the corner to the left: white, bronze, white with the name, a strip of green glass, white.
      hang(-e + 1, -e + 6, STONE);
      hang(-e + 6, -e + 9.4, BRONZE, 0.9);
      hang(-e + 9.4, -e + 14.6, STONE);
      slab(g, -e + 14.6, -e + 17, t0, top + 0.3, 0, 0.5, rgb(0x24504a));
      for (let h = t0 + 1.5; h < top; h += 1.5) g.box(-e + 14.6, h, 0.5, -e + 17, h + 0.06, 0.56, DARK);
      hang(-e + 17, e + 1, STONE);
      write(s, -e + 12, top - 4, 'DIAMOND', 4.4, 0.8, SHEET, 1.06);
      write(s, -e + 12, top - 5, 'MALL', 2.4, 0.8, SHEET, 1.06);
    } else if (near(-258.6, 735.5)) {
      // Names of shops on white, and sheets of grey and bronze beside them.
      hang(e - 13, e + 0, STONE);
      hang(e - 19, e - 13, BRONZE, 0.9);
      hang(e - 28, e - 19, SHEET);
      hang(-e, e - 28, BRONZE, 0.9);
      names(s, e - 8.6, top);
    } else if (z < 680 && x < -390) hang(-e, e, STONE);
    else {
      // The backs, in large sheets.
      let u = -e;
      for (let i = 0; u < e - 0.1; i++) {
        const next = Math.min(e, u + (i % 2 ? 3.6 : 17));
        hang(u, e - next < 2 ? e : next, i % 2 ? BRONZE : SHEET, i % 2 ? 0.7 : 0.8);
        if (e - next < 2) break;
        u = next;
      }
    }
  });
  square(y);
}

/** Who has a shop in there, by the way in for those who come from the garage. */
function names(s: Side, u: number, top: number): void {
  const { g } = s;
  write(s, u - 1.6, top - 2.1, 'H&M', 3.2, 1.9, RED, 1.08);
  write(s, u - 1.7, top - 3.7, 'NEXT', 2.8, 1.1, DARK, 1.08);
  for (const [a, h, text, c] of [
    [2.6, 1.9, 'LC WAIKIKI', RED],
    [2.7, 3.4, 'KIKO', AMBER],
    [-1.7, 5, 'VERO', DARK],
    [2.6, 5, 'TEDI', RED],
    [-1.7, 6.3, 'SEPHORA', DARK],
    [2.6, 6.3, 'CCC', AMBER],
    [-1.7, 7.6, 'KOTON', DARK],
    [2.6, 7.6, 'DEICHMANN', RED],
  ] as const) {
    slab(g, u + a - 1.5, u + a + 1.5, top - h - 0.15, top - h + 0.75, 1, 1.08, c);
    write(s, u + a, top - h - 0.12, text, 2.6, 0.85, WHITE, 1.12);
  }
}

/** The front of Diamond Mall. */
function front(
  y: Yard,
  s: Side,
  foot: number,
  t0: number,
  top: number,
  hang: (u0: number, u1: number, c: Rgb, out?: number) => void,
): void {
  const { g } = s;
  const e = s.long / 2;
  const [a, b, out, lid] = [-e + 7, -e + 30, 3.6, top + 2.2];
  hang(-e - 1, a, STONE);
  hang(b, b + 7.6, STONE);
  hang(b + 7.6, b + 11, BRONZE, 0.85);
  hang(b + 11, e - 1.6, STONE);
  hang(e - 1.6, e + 0.6, BRONZE, 0.85);
  // The frame, with ribs all over it.
  const rib = shade(BRONZE, 0.72);
  slab(g, a, a + 1.5, t0 - 0.2, lid, 0, out, BRONZE);
  slab(g, b - 1.5, b, t0 - 0.2, lid, 0, out, BRONZE);
  slab(g, a, b, lid - 1.7, lid, -3, out, BRONZE);
  for (let u = a + 0.2; u < b; u += 0.42)
    g.box(u - 0.04, lid - 1.7, out, u + 0.04, lid + 0.05, out + 0.05, rib);
  for (const q of [a + 0.35, a + 0.75, a + 1.15, b - 0.35, b - 0.75, b - 1.15])
    g.box(q - 0.04, t0 - 0.2, out, q + 0.04, lid - 1.7, out + 0.05, rib);
  // Glass that comes forward to the right.
  const pane = rgb(0x556d7c);
  const fold = b - 7.5;
  const at = (u: number, h: number): P3 => [
    u,
    h,
    u < fold ? 0.5 : 0.5 + ((u - fold) / (b - 1.5 - fold)) * 2.4,
  ];
  for (const [u0, u1] of [
    [a + 1.5, fold],
    [fold, b - 1.5],
  ] as const) {
    g.quad(at(u0, t0), at(u1, t0), at(u1, lid - 1.7), at(u0, lid - 1.7), shade(pane, 0.75), shade(pane, 1.1));
    const n = Math.round((u1 - u0) / 1.5);
    for (let i = 0; i <= n; i++) {
      const u = u0 + ((u1 - u0) * i) / n;
      g.beam(at(u, t0), at(u, lid - 1.7), 0.045, DARK);
    }
    for (let h = t0 + 1.9; h < lid - 1.7; h += 1.9) g.beam(at(u0, h), at(u1, h), 0.045, DARK);
  }
  // The screen.
  const [u0, u1] = [a + 3.4, a + 16];
  slab(g, u0 - 0.12, u1 + 0.12, t0 + 2.6, t0 + 9.7, 0.6, 1.1, RED);
  slab(g, u0, u1, t0 + 2.72, t0 + 9.58, 1, 1.16, rgb(0x0d0e10));
  g.glow = 0.7;
  slab(g, u0 + 4.6, u0 + 5.2, t0 + 6.4, t0 + 7.2, 1.16, 1.18, WHITE);
  g.glow = 0;
  slab(g, u0 + 5.9, u0 + 6.7, t0 + 6.1, t0 + 6.18, 1.16, 1.18, RED);
  // The name.
  fan(g, e - 5, top - 4.2, 2.4, 1.14, rgb(0xa9a59e));
  write(s, e - 5, top - 5.2, 'DIAMOND', 5, 1, rgb(0x8d8983), 1.08);
  write(s, e - 5, top - 6.4, 'MALL', 2.9, 1, rgb(0x8d8983), 1.08);
  slab(g, b + 7.9, b + 10.7, top - 4.5, top - 3.5, 0.85, 1.05, RED);
  write(s, b + 9.3, top - 4.5, 'VERO', 2.3, 1, WHITE, 1.09);
  // Round legs under it all, and doors behind them.
  for (const u of [-e + 0.4, a + 0.8, a + 8.1, a + 15.6, b - 0.8]) {
    g.cylinder(u, foot - 0.6, 1.9, 0.62, t0, 0.62, 14, rgb(0xcfcbc2));
    const [x, z] = spot(s, u, 1.9);
    y.block(x, z, 0.55, 0.55, 0, foot - 1, t0);
  }
  slab(g, a + 1.5, b - 1.5, t0 - 0.3, t0, 0, out, DARK);
  slab(g, a + 9.4, a + 14.6, foot, foot + 3.2, 0, 0.3, NIGHT);
  for (const u of [a + 10.6, a + 12, a + 13.4]) g.box(u - 0.05, foot, 0.3, u + 0.05, foot + 3.2, 0.36, STEEL);
  // A shop with what it sells written along the top, and bills in its window.
  slab(g, a + 16, e, t0 - 1.3, t0 - 0.35, 0, 0.3, rgb(0x15191c));
  ['TEFAL', 'HAIER', 'PHILIPS', 'MIDEA', 'TCL', 'ASUS', 'HP'].forEach((text, i) =>
    write(s, a + 18 + i * 3.6, t0 - 1.15, text, 2.4, 0.6, WHITE, 0.34),
  );
  for (const u of [a + 19.5, a + 22, b + 4.4]) {
    slab(g, u, u + 1.9, foot + 0.3, foot + 2.9, 0, 0.26, rgb(0x2a6f9b));
    slab(g, u + 0.15, u + 1.75, foot + 0.9, foot + 1.9, 0, 0.29, AMBER);
    write(s, u + 0.95, foot + 0.3, '48', 1.3, 0.7, WHITE, 0.3);
  }
}

/** The square before Diamond Mall: beds with a white kerb, slender lamps, a wall of slats and the sign of wood. */
function square(y: Yard): void {
  const g = y.solid;
  const angle = Math.atan2(-26.3, -42.8);
  const o = free(g, -283, 696.4, angle);
  const put = (u: number, v: number): readonly [number, number, number] => {
    const [x, z] = spot(o, u, v);
    return [x, y.lie.height(x, z), z];
  };
  for (const [u, v, l, w] of [
    [-24, 9.5, 6.5, 1.5],
    [-37, 2, 1.6, 5],
    [-46, -9, 6, 1.3],
    [16, 11, 5.4, 1.1],
  ] as const) {
    const [x, h, z] = put(u, v);
    g.at = frame(x, h, z, angle);
    g.box(-l, -0.5, -w, l, 0.42, w, WHITE);
    g.box(-l + 0.25, 0.3, -w + 0.25, l - 0.25, 0.46, w - 0.25, rgb(0x6b5a44));
    for (let i = 0; i < l * 5; i++) {
      const [a, b] = [(hash2(i, 3, 61) * 2 - 1) * (l - 0.6), (hash2(i, 5, 62) * 2 - 1) * (w - 0.5)];
      g.cylinder(
        a,
        0.42,
        b,
        0.42,
        0.8 + hash2(i, 7, 63) * 0.5,
        0.15,
        6,
        shade(i % 4 ? LEAF : rgb(0xa9a14b), 0.8 + hash2(i, 9, 64) * 0.4),
      );
    }
    y.block(x, z, l, w, angle, h - 0.5, h + 0.9, false);
  }
  // The dark box of slats before the names of the shops.
  {
    const [x, h, z] = put(-44, 1.5);
    g.at = frame(x, h, z, angle);
    g.box(-6, -0.3, -0.5, 6, 1.7, 0.5, rgb(0x3c2a20));
    for (let k = 0; k < 6; k++)
      g.box(-6.05, 0.1 + k * 0.28, -0.55, 6.05, 0.24 + k * 0.28, 0.55, rgb(0x5d3f2c), { bottom: true });
    y.block(x, z, 6, 0.5, angle, h, h + 1.7);
  }
  for (const [u, v] of [
    [28.5, 13],
    [-39.5, 12],
  ] as const) {
    const [x, h, z] = put(u, v);
    const turn = angle + (u < 0 ? -0.9 : 0.5);
    g.at = frame(x, h, z, turn);
    g.box(-1.5, -0.4, -1, 1.5, 0.75, 1, WHITE);
    new Plate([
      [-0.55, 0.75],
      [0.55, 0.75],
      [0.5, 7.6],
      [-0.35, 8.1],
    ]).put(g, 0, 0, -0.3, 0.3, WOOD);
    for (const t of [free(g, x, z, turn), free(g, x, z, turn + Math.PI)]) {
      g.at = frame(x, h, z, t.angle);
      new Plate([
        [-0.95, 5],
        [-0.7, 4.75],
        [0.75, 4.9],
        [0.95, 5.3],
        [0.9, 7.1],
        [0.55, 7.4],
        [-0.6, 7.2],
        [-0.95, 6.8],
      ]).put(g, 0, 0, 0.3, 0.46, NAVY);
      new Plate([
        [-0.95, 2.4],
        [-0.7, 2.1],
        [0.75, 2.2],
        [0.95, 2.6],
        [0.9, 4.3],
        [0.55, 4.6],
        [-0.6, 4.45],
        [-0.95, 4],
      ]).put(g, 0, 0, 0.3, 0.46, NAVY);
      fan(g, 0, 6.1, 0.75, 0.52, WHITE);
      write(t, 0, h + 5.55, 'DIAMOND', 1.4, 0.36, WHITE, 0.5);
      write(t, 0, h + 5.2, 'MALL', 0.8, 0.36, WHITE, 0.5);
      write(t, 0, h + 3.2, 'P', 0.7, 1.1, WHITE, 0.5);
      write(t, 0, h + 2.6, 'GARAGE', 1.3, 0.4, WHITE, 0.5);
    }
    y.block(x, z, 1.5, 1, turn, h, h + 8);
  }
  g.reset();
}

/** Two loops of a ribbon that lean against each other. */
function heart(g: GeoBuilder, u: number, t: number, size: number, out: number): void {
  for (const [q, near, far] of [
    [-1, rgb(0xe58a4c), rgb(0xd8568f)],
    [1, rgb(0x56b089), rgb(0xb9c77a)],
  ] as const) {
    const at = (k: number): P3 => {
      const a = (k / 24) * Math.PI * 2;
      const [m, h] = [Math.cos(a) * size * 0.27, Math.sin(a) * size * 0.5];
      const lean = q * 0.42;
      return [
        u + q * size * 0.19 + m * Math.cos(lean) + h * Math.sin(lean),
        t + h * Math.cos(lean) - m * Math.sin(lean),
        out + (q > 0 ? 0.06 : 0),
      ];
    };
    for (const k of count(24)) g.beam(at(k), at(k + 1), size * 0.045, (k + 5) % 24 < 12 ? near : far);
  }
}

/** Ramstore Mall: a hall of glass at the corner under a high flat roof, and dark planks along the street. */
export function ramstore(y: Yard, p: Plot): void {
  const foot = p.high + 0.1;
  const top = foot + 11.4;
  const g = y.solid;
  y.stop(p, top);
  y.round(p.rings, p.low - 0.6, foot + 0.3, 0, 1, BLANK, 3, rgb(0x55575a));
  y.round(p.rings, foot + 0.3, top, 1, 2, BLANK, 5, COAL);
  y.cap(p.rings, top, ROOF);
  sides(y, p, 1, (s) => {
    const { long, x, z } = s;
    const e = long / 2;
    // The hall of glass is at the corner by the crossing.
    if (x > -424.5 && z > 600 && z < 660 && !(x < -414 && z > 640)) return hall(s, foot, top);
    for (let h = foot + 0.95; h < top; h += 0.66)
      g.box(-e, h - 0.035, 0, e, h + 0.035, 0.06, shade(COAL, 0.62));
    // The thin brim on struts, with daylight below it.
    if (long > 9) {
      g.quad(
        [-e, top + 1, -1.5],
        [e, top + 1, -1.5],
        [e, top + 1.75, 2.7],
        [-e, top + 1.75, 2.7],
        rgb(0xb9aa94),
      );
      g.box(-e, top + 1.75, 2.55, e, top + 2.15, 2.75, shade(COAL, 1.2), { bottom: true });
      g.quad(
        [-e, top + 2.15, 2.75],
        [e, top + 2.15, 2.75],
        [e, top + 1.4, -1.5],
        [-e, top + 1.4, -1.5],
        ROOF,
      );
      for (let u = -e + 1; u < e; u += 2.6) {
        g.beam([u, top - 0.5, 0.05], [u, top + 1.35, 1.6], 0.06, rgb(0xd9cdb8));
        g.box(u - 0.05, top - 0.1, -0.5, u + 0.05, top + 1.2, -0.4, rgb(0xd9cdb8));
      }
    }
    if (long > 60 && Math.cos(s.angle) < 0) posters(y, s, e, foot);
  });
  // The roof over the way in, on two tall posts.
  const h = top + 3.2;
  const brim: readonly P2[] = [
    [-429, 603],
    [-422.5, 593.6],
    [-400.8, 610.8],
    [-407.4, 640.5],
    [-416, 638],
    [-423, 612],
  ];
  const under = rgb(0x74797c);
  for (const [a, c] of [
    [h, true],
    [h + 0.9, false],
  ] as const) {
    const q = brim.map(([x, z]) => new Vector2(x, z));
    for (const [i, j, k] of ShapeUtils.triangulateShape(q, []) as [number, number, number][]) {
      const t = [i, j, k].map((n): P3 => [brim[n]![0], a, brim[n]![1]]) as [P3, P3, P3];
      const up = (t[1][0] - t[0][0]) * (t[2][2] - t[0][2]) - (t[1][2] - t[0][2]) * (t[2][0] - t[0][0]) < 0;
      if (up === c) g.tri(t[0], t[2], t[1], c ? under : ROOF);
      else g.tri(t[0], t[1], t[2], c ? under : ROOF);
    }
  }
  brim.forEach((a, i) => {
    const b = brim[(i + 1) % brim.length]!;
    const o = [a, b].map(([x, z]): P3 => [x, h, z]) as [P3, P3];
    const v = [a, b].map(([x, z]): P3 => [x, h + 0.9, z]) as [P3, P3];
    g.quad(o[1], o[0], v[0], v[1], shade(COAL, 1.35));
  });
  g.reset();
  for (const [x, z] of [
    [-423.6, 598.8],
    [-413.6, 605.6],
    [-404.6, 615.8],
    [-409.5, 636],
  ] as const) {
    const low = y.lie.height(x, z);
    g.cylinder(x, low - 0.3, z, 0.38, h, 0.38, 14, STEEL);
    g.cylinder(x, low - 0.3, z, 0.6, low + 0.9, 0.6, 14, DARK);
    y.block(x, z, 0.4, 0.4, 0, low, h);
  }
}

/** One wall of the hall: shops below, green glass above, and the name over the doors. */
function hall(s: Side, foot: number, top: number): void {
  const { g, long } = s;
  const e = long / 2;
  const lid = top + 3.2;
  const pane = rgb(0x5f7f74);
  g.box(-e, foot + 0.2, 0, e, foot + 3.9, 0.1, rgb(0x8c8468));
  g.box(-e, foot + 3.9, 0, e, foot + 5.6, 0.16, rgb(0x2c3336));
  g.quad([-e, foot + 5.6, 0.1], [e, foot + 5.6, 0.1], [e, lid, 0.1], [-e, lid, 0.1], shade(pane, 0.6), pane);
  const n = Math.max(1, Math.round(long / 1.9));
  for (let i = 0; i <= n; i++)
    g.box(-e + (i * long) / n - 0.05, foot, 0, -e + (i * long) / n + 0.05, lid, 0.2, DARK);
  for (let h = foot + 7.2; h < lid; h += 1.7) g.box(-e, h - 0.04, 0, e, h + 0.04, 0.18, DARK);
  g.box(-e, foot + 2.6, 0, e, foot + 2.7, 0.18, STEEL);
  if (Math.cos(s.angle) > 0 || long < 8) return;
  // Steps along the whole of it, and light behind the doors.
  for (const i of count(5))
    g.box(
      -e - 1,
      foot - 1.4,
      i * 0.42,
      e + 1,
      foot + 0.1 - i * 0.15,
      1.6 + i * 0.42,
      shade(rgb(0x6f6f6e), 0.9 + (i % 2) * 0.14),
    );
  g.glow = 0.5;
  g.box(-2.6, foot + 0.2, 0.1, 2.6, foot + 2.6, 0.22, rgb(0xd9cba2));
  g.glow = 0;
  for (const u of [-2.6, -1.3, 0, 1.3, 2.6])
    g.box(u - 0.05, foot + 0.1, 0.2, u + 0.05, foot + 2.6, 0.3, DARK);
  if (s.x < -415) {
    heart(g, -e + 1.2, foot + 4.8, 1.5, 0.3);
    name(s, 1, foot + 4.1, long - 3.4, 1.3, 0.3);
  } else {
    write(s, 0, foot + 4.2, '52', 1.6, 1.1, WHITE, 0.22);
  }
}

/** Ramstore in rose, mall in orange. */
function name(s: Side, u: number, h: number, wide: number, high: number, out: number): void {
  write(s, u - wide * 0.17, h, 'Ramstore', wide * 0.63, high, ROSE, out);
  write(s, u + wide * 0.34, h, 'mall', wide * 0.31, high, AMBER, out);
}

/** What hangs on the dark planks, from the way in along the street: it was measured on a picture. */
function posters(y: Yard, s: Side, e: number, foot: number): void {
  const { g } = s;
  for (const [a, b, lo, hi] of [
    [3.6, 10.2, 2.5, 8.7],
    [22.8, 28.6, 2.4, 8.8],
  ] as const) {
    const [u0, u1] = [-e + a, -e + b];
    const [w, h] = [u1 - u0, hi - lo];
    slab(g, u0 - 0.22, u1 + 0.22, foot + lo - 0.22, foot + hi + 0.22, 0.05, 0.3, rgb(0x191b1e));
    slab(g, u0, u1, foot + lo, foot + hi, 0.3, 0.33, rgb(0x6f8fcf));
    slab(g, u0, u1, foot + hi - h * 0.2, foot + hi, 0.3, 0.35, rgb(0xe9ecf4));
    write(s, (u0 + u1) / 2, foot + hi - h * 0.11, 'НОВА ТАРИФА', w * 0.86, h * 0.1, ROSE, 0.37);
    write(s, (u0 + u1) / 2, foot + hi - h * 0.2, 'ЗА МЛАДИ', w * 0.62, h * 0.1, ROSE, 0.37);
    // A letter of pink fur, and two who hold it up.
    const mid = foot + lo + h * 0.55;
    const fur = [0, 1, 2, 3, 4].map((i): P3 => [
      u0 + w * (0.22 + i * 0.14),
      mid + (i % 2 ? -0.09 : 0.13) * h,
      0.4,
    ]);
    for (const i of count(4)) g.beam(fur[i]!, fur[i + 1]!, w * 0.075, rgb(0xe0508f));
    new Plate([
      [u0, foot + lo],
      [u1, foot + lo],
      [u1, foot + lo + h * 0.2],
      [u0 + w * 0.5, foot + lo + h * 0.3],
      [u0, foot + lo + h * 0.24],
    ]).put(g, 0, 0, 0.33, 0.35, rgb(0x8c2a3f));
    for (const [q, c] of [
      [0.33, rgb(0x2b2530)],
      [0.68, rgb(0xd2cad6)],
    ] as const) {
      const m = u0 + w * q;
      g.box(m - w * 0.06, foot + lo + h * 0.12, 0.35, m + w * 0.06, foot + lo + h * 0.34, 0.4, c);
      g.box(
        m - w * 0.04,
        foot + lo + h * 0.34,
        0.35,
        m + w * 0.04,
        foot + lo + h * 0.42,
        0.42,
        rgb(0x5d3a2c),
      );
      g.beam([m, foot + lo + h * 0.32, 0.4], [m + w * 0.12, mid - h * 0.06, 0.42], w * 0.02, rgb(0xc99574));
    }
    slab(g, u1 - w * 0.17, u1, foot + lo, foot + lo + w * 0.17, 0.33, 0.37, rgb(0xd9207a));
    write(s, u1 - w * 0.085, foot + lo, 'T', w * 0.12, w * 0.19, WHITE, 0.39);
  }
  // A town by the sea along the foot, and a red seal on it.
  slab(g, -e + 0.9, -e + 10.4, foot + 0.15, foot + 2.2, 0.05, 0.16, rgb(0x8cc4e4));
  slab(g, -e + 0.9, -e + 10.4, foot + 0.05, foot + 0.3, 0.05, 0.18, rgb(0xb06a9c));
  for (const [u, w] of [
    [1.6, 1.7],
    [8, 1.9],
    [3.4, 1.2],
  ] as const) {
    slab(g, -e + u, -e + u + w, foot + 1.6, foot + 1.85, 0.16, 0.18, WHITE);
    slab(g, -e + u + w * 0.25, -e + u + w * 0.7, foot + 1.8, foot + 2.03, 0.16, 0.18, WHITE);
  }
  for (const i of count(9)) {
    const h = 0.4 + hash2(i, 4, 12) * 0.6;
    slab(
      g,
      -e + 1.2 + i,
      -e + 1.85 + i,
      foot + 0.3,
      foot + 0.3 + h,
      0.16,
      0.18,
      [rgb(0xe9f3f8), rgb(0x5fa3cc), rgb(0xe58f6d)][i % 3]!,
    );
  }
  for (const [r, c, d] of [
    [0.82, WHITE, 0.2],
    [0.72, rgb(0xd9585a), 0.22],
    [0.5, rgb(0xf3d9d2), 0.24],
  ] as const)
    new Plate(arc(-e + 5.7, foot + 1.2, r, 0, 345, 16)).put(g, 0, 0, d - 0.03, d, c);
  heart(g, -e + 15, foot + 7, 4.4, 0.3);
  name(s, -e + 16.4, foot + 2.8, 11.2, 1.5, 0.22);
  // Everybody who has a shop in there, in white.
  const lists: readonly (readonly [number, number, string, number, number, boolean?])[] = [
    [32.3, 8.1, '52', 1.9, 1.5],
    [35.2, 8.1, 'LEVI STRAUSS', 3, 0.8],
    [38.7, 8, 'KOTON', 2.6, 0.95],
    [32.9, 6.9, 'LACOSTE', 2.5, 0.75, true],
    [36.1, 6.9, 'ANHOCH', 2.9, 0.8],
    [32.9, 5.9, 'REBECCA', 2.5, 0.7],
    [35.9, 5.9, 'BABY GIRL', 2.4, 0.7],
    [38.9, 5.9, 'DUKI DASO', 2.6, 0.7],
    [32.9, 4.9, 'WEEKEND', 2.6, 0.75, true],
    [36, 4.9, 'FASHION', 2.4, 0.7],
    [39, 4.9, 'MAXI', 2.7, 0.8],
    [36, 3.9, 'SINSAY', 2.5, 0.85],
    [39, 3.9, 'CINEPLEXX', 2.6, 0.75],
    [37.6, 2.5, 'АЦИКО', 4, 1.5],
    [37.6, 1.7, 'HOME CENTER', 4, 0.7],
  ];
  for (const [u, h, text, wide, high, board] of lists) {
    if (board)
      slab(
        g,
        -e + u - wide / 2 - 0.1,
        -e + u + wide / 2 + 0.1,
        foot + h - 0.05,
        foot + h + high + 0.05,
        0.06,
        0.2,
        rgb(0xd6d8d6),
      );
    write(s, -e + u, foot + h, text, wide, high, board ? DARK : WHITE, 0.24);
  }
  new Plate(arc(-e + 33, foot + 4.2, 0.45, 0, 330, 12)).put(g, 0, 0, 0.1, 0.2, RED);
  write(s, -e + 33, foot + 3.85, 'BK', 0.6, 0.7, rgb(0xf0c35a), 0.24);
  new Plate([
    [33, 1.7],
    [34, 1.7],
    [34.5, 3.7],
    [33.9, 3.9],
  ]).put(g, -e, foot, 0.08, 0.24, WHITE);
  // Hoops for bicycles, some with one in them.
  for (const i of count(12)) {
    const u = -e + 1.6 + i * 0.75;
    const [x, z] = spot(s, u, 1.3);
    const h = y.lie.height(x, z);
    g.beam([u, h, 0.9], [u, h + 0.75, 1.1], 0.025, STEEL);
    g.beam([u, h + 0.75, 1.1], [u, h, 1.7], 0.025, STEEL);
  }
  // The blue board of its garage.
  {
    const [x, z] = spot(s, -e + 20.5, 5.6);
    const h = y.lie.height(x, z);
    const t = free(g, x, z, s.angle + 0.9);
    g.at = frame(x, h, z, t.angle);
    g.cylinder(0, -0.3, 0, 0.08, 4.9, 0.08, 8, STEEL);
    slab(g, -1.3, 1.3, 3.2, 4.9, 0.08, 0.16, BLUE);
    slab(g, 0.05, 1.15, 3.35, 4.2, 0.16, 0.18, WHITE);
    write(t, 0, h + 4.25, 'RAMSTORE', 2.2, 0.55, WHITE, 0.2);
    write(t, -0.65, h + 3.2, 'P', 0.8, 1.1, WHITE, 0.2);
    write(t, 0.6, h + 3.55, 'FREE', 0.9, 0.4, GREEN, 0.21);
    y.block(x, z, 0.1, 0.1, 0, h, h + 4.9, false);
    g.reset();
  }
}
