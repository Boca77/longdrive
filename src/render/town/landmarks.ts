/** The church and the fountain on the plaza. */
import { Springs, type Water } from '../springs';
import { lerp } from '../../core/math';
import { CHURCH, FOUNTAIN } from '../../world/scatter';
import { planFrame, planToWorld, townHeight } from '../../world/town';
import {
  bar,
  ellipsoid,
  lathe,
  lens,
  moulding,
  roundBox,
  sheet,
  type Spot,
  steps,
  torus,
  unit3,
} from '../curves';
import { type GeoBuilder, frame, type P3, type Rgb, rgb, shade } from '../geo';
import { IRON, occlude, STONE } from './palette';

const WALL = rgb(0xf5e6c8);
const TRIM = rgb(0xe0b98d);
const TILE = rgb(0xc85f38);
const COPPER = rgb(0x6fa08c);
const Z: P3 = [0, 0, 1];

function plain(g: GeoBuilder, x0: number, z0: number, x1: number, z1: number, h: number): void {
  const strip = (y0: number, y1: number, c0: Rgb, c1: Rgb): void =>
    g.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], c0, c1);
  strip(-3, 0.7, occlude(STONE, 0.75), occlude(STONE, 0.4));
  strip(0.7, 2.2, occlude(WALL, 0.38), WALL);
  strip(2.2, h, WALL, WALL);
}

/** Half-round-topped panel on a wall facing +z. */
function archPanel(
  g: GeoBuilder,
  x: number,
  w: number,
  y0: number,
  spring: number,
  z: number,
  low: Rgb,
  high: Rgb,
): void {
  sheet(
    g,
    2,
    13,
    (i, j) => {
      const t = (j / 12) * Math.PI;
      return { p: [x - Math.cos(t) * w, i ? spring + Math.sin(t) * w : y0, z], n: Z };
    },
    (p) => (p[1] === y0 ? low : high),
  );
}

/** Rounded stone band around such a panel. */
function archBand(
  g: GeoBuilder,
  x: number,
  w: number,
  y0: number,
  spring: number,
  z: number,
  r: number,
  c: Rgb,
): void {
  bar(
    g,
    [
      [x - w, y0, z],
      ...steps(0, Math.PI, 12).map((t): P3 => [x - Math.cos(t) * w, spring + Math.sin(t) * w, z]),
      [x + w, y0, z],
    ],
    r,
    c,
    7,
  );
}

export function addChurch(g: GeoBuilder, x: number, z: number): void {
  const { angle } = planFrame(CHURCH.u, CHURCH.v);
  // The facade looks north, onto the plaza.
  const y = townHeight(x, z) + 0.05;
  const turn = angle + Math.PI;
  const at = (dx: number, dy: number, dz: number, a = 0): void => {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    g.at = frame(x + dx * c - dz * s, y + dy, z + dx * s + dz * c, turn + a);
  };
  const w = CHURCH.width / 2 - 3.2;
  const d = CHURCH.depth / 2;
  const h = 9.5;
  const nave = 2.6;
  at(nave, 0, 0);
  plain(g, -w, d, w, d, h);
  plain(g, w, -d, -w, -d, h);
  plain(g, w, d, w, -d, h);
  plain(g, -w, -d, -w, d, h);

  // Curved baroque gable: S-shaped shoulders up to a round crown.
  const crown = h + 4.1;
  const profile = (q: number): number => {
    const a = Math.abs(q);
    if (a < 0.3) return crown - 0.55 + 0.55 * Math.sqrt(1 - (a / 0.3) ** 2);
    if (a < 0.42) return crown - 0.55 - ((a - 0.3) / 0.12) * 0.5;
    const t = Math.min(1, (a - 0.42) / 0.58);
    return h + 0.35 + (crown - 1.05 - h - 0.35) * (1 - t) ** 2.4;
  };
  const cols = 44;
  for (const face of [1, -1]) {
    sheet(
      g,
      2,
      cols + 1,
      (i, j) => {
        const q = lerp(-1, 1, j / cols);
        return { p: [q * w, i ? profile(q) : h - 0.05, d + (face > 0 ? 0.02 : -0.45)], n: [0, 0, face] };
      },
      WALL,
    );
  }
  bar(
    g,
    steps(-1, 1, cols).map((q): P3 => [q * (w + 0.05), profile(q) + 0.06, d - 0.2]),
    0.2,
    TRIM,
    8,
  );
  for (const s of [-1, 1]) {
    // Volutes and urns.
    torus(g, [s * (w - 0.55), h + 1.0, d + 0.05], Z, 0.42, 0.12, TRIM, 20, 7);
    lens(g, [s * (w - 0.55), h + 1.0, d + 0.02], Z, 0.2, 0.12, TRIM, 14, 3);
    lathe(
      g,
      [s * (w - 0.1), h + 0.4, d - 0.2],
      [0, 1, 0],
      [
        [0.28, 0],
        [0.18, 0.15],
        [0.14, 0.3],
        [0.34, 0.7],
        [0.36, 0.9],
        [0.2, 1.15],
        [0.1, 1.25],
        [0.14, 1.4],
        [0, 1.55],
      ],
      14,
      TRIM,
    );
  }
  // Barrel roof over the nave.
  const barrel = (q: number): P3 => [q * (w + 0.45), h - 0.15 + 2.9 * (1 - Math.abs(q) ** 2.1), 0];
  const ribs = 36;
  sheet(
    g,
    2,
    ribs + 1,
    (i, j) => {
      const q = lerp(-1, 1, j / ribs);
      const p = barrel(q);
      return {
        p: [p[0], p[1] + (j % 2 ? 0.07 : 0), i ? -d - 0.3 : d - 0.3],
        n: unit3([q * 1.1 + (j % 2 ? 0 : 0), 1, 0]),
      };
    },
    (p) => shade(TILE, 0.86 + 0.09 * (p[1] - h)),
  );
  sheet(
    g,
    2,
    13,
    (i, j) => {
      const q = lerp(-1, 1, j / 12);
      return { p: [q * w, i ? barrel(q)[1] : h, -d], n: [0, 0, -1] };
    },
    WALL,
  );
  // Apse at the far end.
  lathe(
    g,
    [0, 0, -d],
    [0, 1, 0],
    [
      [3.3, -3],
      [3.3, 6.6],
      [3.6, 6.8],
      [3.65, 7.05],
      [3.65, 7.05],
      [3.0, 8.0],
      [1.9, 8.8],
      [0, 9.2],
    ],
    28,
    [WALL, WALL, TRIM, TRIM, TILE, TILE, TILE, TILE],
  );
  // Entablature, then round half-columns either side of the portal.
  const front: Spot[] = [
    { p: [-w - 0.02, h - 0.15, d], n: Z },
    { p: [w + 0.02, h - 0.15, d], n: Z },
  ];
  moulding(
    g,
    front,
    [
      [0, -0.45],
      [0.12, -0.4],
      [0.16, -0.15],
      [0.3, 0.05],
      [0.42, 0.12],
      [0.42, 0.26],
      [0, 0.36],
    ],
    TRIM,
  );
  for (const px of [-w + 0.5, -2.5, 2.5, w - 0.5]) {
    lathe(
      g,
      [px, 0, d + 0.02],
      [0, 1, 0],
      [
        [0.5, -0.3],
        [0.5, 0.35],
        [0.42, 0.45],
        [0.44, 0.55],
        [0.35, 0.7],
        [0.36, 3.5],
        [0.3, h - 1.4],
        [0.34, h - 1.3],
        [0.32, h - 1.2],
        [0.48, h - 0.85],
        [0.5, h - 0.6],
      ],
      16,
      TRIM,
    );
  }
  archPanel(g, 0, 1.25, 0, 3, d + 0.05, rgb(0x6a3a2b), rgb(0x96583d));
  for (const [r, o] of [
    [0.16, 1.4],
    [0.13, 1.68],
    [0.2, 1.98],
  ] as const) {
    archBand(g, 0, o, 0, 3, d + 0.04 + (o - 1.4) * 0.3, r, TRIM);
  }
  g.box(-0.03, 0, d + 0.05, 0.03, 4.2, d + 0.09, rgb(0x5c3226));
  for (const s of [-1, 1]) {
    for (const py of [0.3, 1.6]) {
      roundBox(g, s * 0.62 - 0.42, py, d, s * 0.62 + 0.42, py + 1.1, d + 0.11, 0.05, rgb(0xa9664a));
    }
  }
  // Rose window: rings, petals and a boss.
  const rose: P3 = [0, 7.0, d + 0.04];
  lens(g, rose, Z, 1.2, 0.02, rgb(0x56708c), 28, 1);
  torus(g, rose, Z, 1.28, 0.16, TRIM, 32, 8);
  torus(g, rose, Z, 0.36, 0.06, TRIM, 18, 6);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    torus(g, [c * 0.82, 7 + s * 0.82, d + 0.05], Z, 0.27, 0.04, TRIM, 14, 5);
    lens(
      g,
      [c * 0.82, 7 + s * 0.82, d + 0.045],
      Z,
      0.24,
      0.02,
      [rgb(0xd9804a), rgb(0x7f9fc0), rgb(0xe3b95a), rgb(0x9a5f7a)][i % 4]!,
      12,
      1,
    );
  }
  // Half-round steps.
  for (let i = 0; i < 4; i++) {
    lathe(
      g,
      [0, -0.3, d],
      [0, 1, 0],
      [
        [3.6 - i * 0.42, 0],
        [3.6 - i * 0.42, 0.24 + i * 0.1],
        [3.56 - i * 0.42, 0.28 + i * 0.1],
        [0, 0.28 + i * 0.1],
      ],
      40,
      shade(STONE, 0.96 + i * 0.05),
    );
  }
  // Arched windows down the sides.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      at(nave, 0, 0, (-s * Math.PI) / 2);
      const px = -s * lerp(-d + 3, d - 3, i / 3);
      archPanel(g, px, 0.62, 3.6, 6.2, w + 0.03, rgb(0x4c5f78), rgb(0x8fa9bd));
      archBand(g, px, 0.72, 3.5, 6.2, w + 0.02, 0.1, TRIM);
    }
  }

  // Campanile.
  const lz = -d + 2.6;
  const tx = -5.6;
  const t = 2.1;
  const top = 18;
  at(tx, 0, lz);
  const r = 0.55;
  const n = 5;
  const tower: Spot[] = [];
  for (let i = 0; i < 4; i++) {
    for (let k = 0; k <= n; k++) {
      const a = -((i + k / n) * Math.PI) / 2;
      const cx = [1, 1, -1, -1][i]! * (t - r);
      const cz = [1, -1, -1, 1][i]! * (t - r);
      const o: P3 = [-Math.sin(a), 0, Math.cos(a)];
      tower.push({ p: [cx + o[0] * r, 0, cz + o[2] * r], n: o });
    }
  }
  tower.push(tower[0]!);
  const lift = (yy: number): Spot[] => tower.map((s) => ({ p: [s.p[0], yy, s.p[2]], n: s.n }));
  moulding(
    g,
    lift(0),
    [
      [0.06, -3],
      [0.06, 0.9],
      [0, 1],
      [0, top],
    ],
    WALL,
  );
  for (const by of [6.3, 12.4, top]) {
    moulding(
      g,
      lift(by),
      [
        [0, -0.35],
        [0.12, -0.28],
        [0.16, -0.1],
        [0.3, 0.04],
        [0.32, 0.18],
        [0, 0.28],
      ],
      TRIM,
    );
  }
  // Belfry: arched openings between round piers.
  const bell = top + 0.2;
  const bt = bell + 4.1;
  for (let k = 0; k < 4; k++) {
    at(tx, 0, lz, (k * Math.PI) / 2);
    const z0 = t - 0.05;
    const m = 14;
    for (const [zz, face] of [
      [z0, 1],
      [z0 - 0.5, -1],
    ] as const) {
      // Wall above the arch.
      sheet(
        g,
        2,
        m + 1,
        (i, j) => {
          const a = (j / m) * Math.PI;
          const px = -Math.cos(a) * 1.05;
          return { p: [px, i ? bt : bell + 2.3 + Math.sin(a) * 1.05, zz], n: [0, 0, face] };
        },
        WALL,
      );
    }
    // Its curved underside.
    sheet(
      g,
      2,
      m + 1,
      (i, j) => {
        const a = (j / m) * Math.PI;
        return {
          p: [-Math.cos(a) * 1.05, bell + 2.3 + Math.sin(a) * 1.05, z0 - i * 0.5],
          n: [Math.cos(a), -Math.sin(a), 0],
        };
      },
      shade(WALL, 0.8),
    );
    archBand(g, 0, 1.08, bell, bell + 2.3, z0 + 0.02, 0.09, TRIM);
    lathe(
      g,
      [t - 0.55, bell, t - 0.55],
      [0, 1, 0],
      [
        [0.56, 0],
        [0.52, 4.1],
      ],
      14,
      WALL,
    );
    // Balustrade.
    bar(
      g,
      [
        [-1.05, bell + 0.85, z0 - 0.2],
        [1.05, bell + 0.85, z0 - 0.2],
      ],
      0.08,
      TRIM,
      6,
    );
    for (const px of steps(-0.8, 0.8, 4)) {
      lathe(
        g,
        [px, bell, z0 - 0.2],
        [0, 1, 0],
        [
          [0.05, 0],
          [0.1, 0.25],
          [0.05, 0.55],
          [0.07, 0.82],
        ],
        8,
        TRIM,
      );
    }
    // Clock.
    lens(g, [0, 15.4, t], Z, 0.98, 0.05, rgb(0xfbf3e2), 30, 2);
    torus(g, [0, 15.4, t + 0.02], Z, 1.0, 0.1, TRIM, 32, 7);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      lens(
        g,
        [Math.cos(a) * 0.8, 15.4 + Math.sin(a) * 0.8, t + 0.05],
        Z,
        i % 3 ? 0.035 : 0.06,
        0.02,
        IRON,
        8,
        1,
      );
    }
    bar(
      g,
      [
        [0, 15.4, t + 0.09],
        [0.02, 16.05, t + 0.09],
      ],
      (q) => 0.045 - 0.025 * q,
      IRON,
      5,
    );
    bar(
      g,
      [
        [0, 15.4, t + 0.1],
        [0.44, 15.2, t + 0.1],
      ],
      (q) => 0.055 - 0.025 * q,
      IRON,
      5,
    );
    lens(g, [0, 15.4, t + 0.09], Z, 0.07, 0.05, IRON, 10, 2);
    for (const wy of [3.2, 9]) {
      archPanel(g, 0, 0.42, wy, wy + 1.4, t + 0.02, rgb(0x46566c), rgb(0x7f98ad));
      archBand(g, 0, 0.5, wy, wy + 1.4, t + 0.02, 0.085, TRIM);
    }
  }
  at(tx, 0, lz);
  moulding(
    g,
    lift(bt),
    [
      [0, -0.3],
      [0.12, -0.22],
      [0.2, 0],
      [0.42, 0.14],
      [0.44, 0.34],
      [0.2, 0.44],
      [-2, 0.46],
    ],
    TRIM,
  );
  // Bell.
  lathe(
    g,
    [0, bell + 1.55, 0],
    [0, 1, 0],
    [
      [0.78, 0],
      [0.72, 0.08],
      [0.56, 0.5],
      [0.45, 0.95],
      [0.3, 1.2],
      [0, 1.28],
    ],
    20,
    rgb(0xb98a45),
  );
  // Drum, copper dome with ribs, and a lantern on top.
  const dome = bt + 0.44;
  lathe(
    g,
    [0, dome, 0],
    [0, 1, 0],
    [
      [1.95, 0],
      [1.9, 0.75],
      [2.08, 0.85],
      [2.08, 1.0],
      [2.08, 1.0],
      [2.02, 1.35],
      [1.78, 2.0],
      [1.35, 2.62],
      [0.75, 3.05],
      [0.42, 3.15],
      [0.42, 3.15],
      [0.38, 3.75],
      [0.55, 3.82],
      [0.5, 3.92],
      [0.28, 4.25],
      [0.08, 4.45],
      [0.07, 4.7],
      [0, 4.72],
    ],
    28,
    [
      WALL,
      WALL,
      TRIM,
      TRIM,
      COPPER,
      COPPER,
      COPPER,
      COPPER,
      COPPER,
      WALL,
      WALL,
      WALL,
      TRIM,
      COPPER,
      COPPER,
      COPPER,
      COPPER,
    ],
  );
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    bar(
      g,
      (
        [
          [2.08, 1.0],
          [2.02, 1.35],
          [1.78, 2.0],
          [1.35, 2.62],
          [0.75, 3.05],
          [0.42, 3.15],
        ] as const
      ).map(([q, hh]): P3 => [Math.cos(a) * q, dome + hh, Math.sin(a) * q]),
      0.055,
      shade(COPPER, 0.85),
      5,
    );
  }
  ellipsoid(g, [0, dome + 4.85, 0], [0.18, 0.18, 0.18], rgb(0xd9b25f), 14, 10);
  bar(
    g,
    [
      [0, dome + 4.9, 0],
      [0, dome + 6.2, 0],
    ],
    0.04,
    IRON,
    6,
  );
  bar(
    g,
    [
      [-0.36, dome + 5.75, 0],
      [0.36, dome + 5.75, 0],
    ],
    0.04,
    IRON,
    6,
  );
}

/** Its basins: how high the water stands in each, and how far across. */
const BASINS = [
  [0.62, 3.1],
  [2.27, 1.45],
  [3.08, 0.58],
] as const;

/** Tiered basins turned like pottery. */
export function addFountain(g: GeoBuilder): void {
  const p = planToWorld(FOUNTAIN.u, FOUNTAIN.v);
  g.at = frame(p.x, townHeight(p.x, p.z) + 0.05, p.z);
  const stone = rgb(0xe8d3b0);
  const water = rgb(0x69b7bd);
  const up: P3 = [0, 1, 0];
  const O: P3 = [0, 0, 0];
  const pool = (y: number, r: number): void =>
    lathe(
      g,
      [0, y, 0],
      up,
      [
        [r, 0],
        [r * 0.6, 0.02],
        [0, 0.03],
      ],
      30,
      [water, shade(water, 1.12), shade(water, 1.2)],
    );
  lathe(
    g,
    O,
    up,
    [
      [3.95, -0.4],
      [3.95, 0.06],
      [3.88, 0.13],
      [3.45, 0.13],
      [3.45, 0.13],
      [3.35, 0.2],
      [3.28, 0.36],
      [3.34, 0.55],
      [3.48, 0.66],
      [3.5, 0.76],
      [3.4, 0.82],
      [3.18, 0.8],
      [3.1, 0.7],
      [3.08, 0.4],
    ],
    44,
    [
      shade(stone, 0.85),
      shade(stone, 0.88),
      shade(stone, 0.9),
      stone,
      stone,
      stone,
      stone,
      stone,
      stone,
      stone,
      stone,
      stone,
      shade(stone, 0.7),
    ],
  );
  for (const [y, r] of BASINS) pool(y, r);
  lathe(
    g,
    O,
    up,
    [
      [0.75, 0.5],
      [0.62, 0.8],
      [0.38, 1.0],
      [0.32, 1.35],
      [0.44, 1.55],
      [0.36, 1.7],
      [0.7, 1.86],
      [1.25, 2.02],
      [1.55, 2.24],
      [1.6, 2.34],
      [1.52, 2.38],
      [1.42, 2.3],
    ],
    30,
    stone,
  );
  lathe(
    g,
    O,
    up,
    [
      [0.3, 2.2],
      [0.18, 2.4],
      [0.15, 2.7],
      [0.22, 2.82],
      [0.55, 2.98],
      [0.68, 3.12],
      [0.62, 3.16],
      [0.55, 3.1],
    ],
    22,
    stone,
  );
  lathe(
    g,
    O,
    up,
    [
      [0.14, 3.05],
      [0.1, 3.25],
      [0.2, 3.4],
      [0.19, 3.55],
      [0.05, 3.72],
      [0, 3.76],
    ],
    14,
    stone,
  );
}

/** The water in it: three basins, and what springs from one into the next. */
export function fountainSprings(): Water {
  const p = planToWorld(FOUNTAIN.u, FOUNTAIN.v);
  const h = townHeight(p.x, p.z) + 0.05;
  const springs = new Springs();
  for (const [y, r] of BASINS) springs.pool(p.x, h + y + 0.04, p.z, r);
  const jet = (
    a: number,
    r0: number,
    y0: number,
    r1: number,
    y1: number,
    hop: number,
    thick: number,
  ): void => {
    const at = (r: number, y: number): number[] => [p.x + Math.cos(a) * r, h + y, p.z + Math.sin(a) * r];
    springs.jet(at(r0, y0), at(r1, y1), hop, thick);
  };
  for (let i = 0; i < 6; i++) jet((i / 6) * Math.PI * 2, 0.1, 3.75, 1.05, 2.3, 0.45, 0.03);
  for (let i = 0; i < 12; i++) jet(((i + 0.5) / 12) * Math.PI * 2, 1.55, 2.38, 2.3, 0.66, 0.2, 0.03);
  for (let i = 0; i < 16; i++) jet((i / 16) * Math.PI * 2, 3, 0.68, 1.7, 0.66, 0.9, 0.03);
  return springs.all;
}
