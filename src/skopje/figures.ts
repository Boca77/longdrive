/** Statues, of which Skopje has more than anyone has counted. */
import { bar, ellipsoid } from '../render/curves';
import { type GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';

export const BRONZE = rgb(0x6b5a3e);
export const MARBLE = rgb(0xf0ebe0);

/** Where a point of a model comes to lie. */
type Set = (p: P3) => P3;

const placed =
  (x: number, y: number, z: number, size: number, turn = 0, tip = 0): Set =>
  ([a, b, c]) => {
    const u = a * Math.cos(tip) - b * Math.sin(tip);
    const v = a * Math.sin(tip) + b * Math.cos(tip);
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    return [x + (u * cos - c * sin) * size, y + v * size, z + (u * sin + c * cos) * size];
  };

/** A tube along some points, by its radius at each of them. */
function limb(
  g: GeoBuilder,
  at: Set,
  size: number,
  c: Rgb,
  points: readonly [P3, number][],
  sides = 6,
): void {
  const n = points.length - 1;
  bar(
    g,
    points.map(([p]) => at(p)),
    (t) => points[Math.round(t * n)]![1] * size,
    c,
    sides,
  );
}

export interface Pose {
  /** What the right arm does. */
  arm?: 'down' | 'up' | 'fist' | 'point';
  sword?: boolean;
  robe?: boolean;
  shield?: boolean;
}

/** Someone standing, `tall` metres from sole to crown, who looks along x once turned by `turn`. */
export function figure(
  g: GeoBuilder,
  x: number,
  y: number,
  z: number,
  tall: number,
  turn: number,
  c: Rgb,
  pose: Pose = {},
): void {
  const s = tall / 1.8;
  const at = placed(x, y, z, s, turn);
  const { arm = 'down', robe, sword, shield } = pose;
  if (robe) {
    limb(g, at, s, c, [
      [[0, 0, 0], 0.3],
      [[0, 0.5, 0], 0.24],
      [[0, 1, 0], 0.2],
    ]);
  } else
    for (const e of [-1, 1])
      limb(
        g,
        at,
        s,
        c,
        [
          [[0.06 * e, 0, 0.12 * e], 0.07],
          [[0.03 * e, 0.45, 0.11 * e], 0.08],
          [[0, 0.95, 0.08 * e], 0.11],
        ],
        5,
      );
  limb(
    g,
    at,
    s,
    c,
    [
      [[0, 0.85, 0], 0.18],
      [[0, 1.12, 0], 0.17],
      [[0.01, 1.36, 0], 0.21],
      [[0, 1.5, 0], 0.09],
    ],
    7,
  );
  const [hx, hy, hz] = at([0.02, 1.66, 0]);
  ellipsoid(g, [hx, hy, hz], [0.115 * s, 0.145 * s, 0.115 * s], c, 7, 5);
  // The left arm, and then the one that says something.
  limb(
    g,
    at,
    s,
    c,
    [
      [[0, 1.4, -0.2], 0.075],
      [[-0.03, 1.12, -0.3], 0.06],
      [[0.12, 0.92, -0.27], 0.045],
    ],
    5,
  );
  const hand: Record<'down' | 'up' | 'fist' | 'point', [P3, P3]> = {
    down: [
      [-0.03, 1.12, 0.3],
      [0.14, 0.92, 0.27],
    ],
    up: [
      [0.1, 1.58, 0.36],
      [0.12, 1.92, 0.34],
    ],
    fist: [
      [0.16, 1.5, 0.34],
      [0.12, 1.84, 0.28],
    ],
    point: [
      [0.24, 1.36, 0.26],
      [0.55, 1.44, 0.26],
    ],
  };
  const [elbow, palm] = hand[arm];
  limb(
    g,
    at,
    s,
    c,
    [
      [[0, 1.4, 0.2], 0.075],
      [elbow, 0.06],
      [palm, 0.055],
    ],
    5,
  );
  if (sword) {
    const up = arm !== 'down';
    const end: P3 = up ? [palm[0] + 0.12, palm[1] + 0.85, palm[2]] : [palm[0] + 0.1, 0.05, palm[2]];
    g.beam(at(palm), at(end), 0.02 * s, shade(c, 1.2));
  }
  if (shield) ellipsoid(g, at([0.16, 1.05, -0.32]), [0.3 * s, 0.3 * s, 0.3 * s], c, 8, 4, 0, Math.PI / 2);
}

/**
 * Somebody on horseback, looking along x. `size` is how high the back of the horse is, and `tip` how
 * far it rears up.
 */
export function rider(
  g: GeoBuilder,
  x: number,
  y: number,
  z: number,
  size: number,
  tip: number,
  turn: number,
  c: Rgb,
  /** Whether a sword is held up, or both hands the reins. */
  sword = true,
): void {
  const s = size / 1.6;
  // It turns about its hind hooves.
  const at = ([a, b, d]: P3): P3 => placed(x, y, z, s, turn)([...sway(a + 0.75, b, tip), d]);
  const parts: [readonly [P3, number][], number][] = [
    [
      [
        [[-0.95, 1.28, 0], 0.16],
        [[-0.7, 1.3, 0], 0.32],
        [[-0.2, 1.25, 0], 0.33],
        [[0.4, 1.28, 0], 0.32],
        [[0.75, 1.42, 0], 0.22],
      ],
      9,
    ],
    [
      [
        [[0.55, 1.4, 0], 0.26],
        [[0.88, 1.82, 0], 0.17],
        [[1.02, 2.15, 0], 0.13],
      ],
      7,
    ],
    [
      [
        [[0.93, 2.2, 0], 0.09],
        [[1.12, 2.16, 0], 0.13],
        [[1.32, 1.93, 0], 0.09],
        [[1.45, 1.78, 0], 0.07],
      ],
      6,
    ],
    [
      [
        [[-0.95, 1.4, 0], 0.06],
        [[-1.25, 1.2, 0.05], 0.12],
        [[-1.38, 0.7, 0.08], 0.05],
      ],
      5,
    ],
  ];
  for (const e of [-1, 1]) {
    parts.push([
      [
        [[-0.7, 1.15, 0.2 * e], 0.2],
        [[-0.62, 0.72, 0.22 * e], 0.11],
        [[-0.85, 0.45, 0.22 * e], 0.07],
        [[-0.75, 0, 0.22 * e], 0.08],
      ],
      6,
    ]);
    // In the air the forelegs are drawn up.
    const lift = tip > 0.2 ? 1 : 0;
    const knee: P3 = lift ? [0.98, 0.98 + 0.12 * e, 0.2 * e] : [0.62, 0.62, 0.2 * e];
    const hoof: P3 = lift ? [0.86, 0.55 + 0.12 * e, 0.2 * e] : [0.58, 0, 0.2 * e];
    parts.push([
      [
        [[0.55, 1.12, 0.18 * e], 0.15],
        [knee, 0.085],
        [hoof, 0.07],
      ],
      6,
    ]);
    // The rider's own legs.
    parts.push([
      [
        [[-0.05, 1.66, 0.12 * e], 0.13],
        [[0.22, 1.36, 0.38 * e], 0.1],
        [[0.12, 0.95, 0.4 * e], 0.07],
      ],
      5,
    ]);
  }
  parts.push(
    [
      [
        [[-0.05, 1.55, 0], 0.2],
        [[-0.02, 1.95, 0], 0.18],
        [[0.03, 2.22, 0], 0.22],
        [[0.05, 2.36, 0], 0.09],
      ],
      7,
    ],
    [
      [
        [[0.03, 2.24, -0.2], 0.08],
        [[0.25, 2, -0.26], 0.065],
        [[0.5, 1.92, -0.12], 0.05],
      ],
      5,
    ],
    [
      sword
        ? [
            [[0.03, 2.24, 0.2], 0.08],
            [[0.12, 2.42, 0.42], 0.065],
            [[0.22, 2.74, 0.46], 0.05],
          ]
        : [
            [[0.03, 2.24, 0.2], 0.08],
            [[0.22, 1.98, 0.27], 0.065],
            [[0.48, 1.9, 0.12], 0.05],
          ],
      5,
    ],
    // His cloak in the wind.
    [
      [
        [[-0.08, 2.25, 0], 0.18],
        [[-0.4, 2.05, 0], 0.22],
        [[-0.8, 1.85, 0.05], 0.12],
      ],
      6,
    ],
  );
  for (const [points, sides] of parts) limb(g, at, s, c, points, sides);
  ellipsoid(g, at([0.08, 2.52, 0]), [0.13 * s, 0.16 * s, 0.13 * s], c, 7, 5);
  if (sword) g.beam(at([0.22, 2.74, 0.46]), at([0.5, 3.45, 0.46]), 0.022 * s, shade(c, 1.25));
}

const sway = (a: number, b: number, tip: number): [number, number] => [
  a * Math.cos(tip) - b * Math.sin(tip) - 0.75,
  a * Math.sin(tip) + b * Math.cos(tip),
];

/** Somebody of rank, sitting on a throne in a long robe and looking along x; `tall` is from the feet to the crown. */
export function throned(
  g: GeoBuilder,
  x: number,
  y: number,
  z: number,
  tall: number,
  turn: number,
  c: Rgb,
): void {
  const s = tall / 1.75;
  const at = placed(x, y, z, s, turn);
  // The throne: a seat, arms, and a back with a round top.
  const block = (a: P3, b: P3): void => {
    const p = (i: number): P3 => at([i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]]);
    const tone = shade(c, 0.93);
    g.quad(p(4), p(5), p(7), p(6), tone);
    g.quad(p(1), p(0), p(2), p(3), tone);
    g.quad(p(5), p(1), p(3), p(7), tone);
    g.quad(p(0), p(4), p(6), p(2), tone);
    g.quad(p(6), p(7), p(3), p(2), c);
  };
  block([-0.5, 0, -0.45], [0.2, 0.55, 0.45]);
  block([-0.52, 0.55, -0.42], [-0.34, 1.45, 0.42]);
  for (const e of [-1, 1]) block([-0.45, 0.55, e > 0 ? 0.33 : -0.47], [0.2, 0.85, e > 0 ? 0.47 : -0.33]);
  ellipsoid(g, at([-0.43, 1.45, 0]), [0.09 * s, 0.18 * s, 0.4 * s], c, 8, 5, turn);
  const parts: [readonly [P3, number][], number][] = [
    [
      [
        [[-0.12, 0.55, 0], 0.27],
        [[-0.12, 0.95, 0], 0.23],
        [[-0.1, 1.22, 0], 0.25],
        [[-0.08, 1.38, 0], 0.09],
      ],
      8,
    ],
  ];
  for (const e of [-1, 1])
    parts.push(
      [
        [
          [[-0.1, 0.66, 0.14 * e], 0.17],
          [[0.3, 0.66, 0.18 * e], 0.16],
          [[0.34, 0.3, 0.18 * e], 0.17],
          [[0.4, 0.02, 0.18 * e], 0.19],
        ],
        7,
      ],
      [
        [
          [[-0.1, 1.24, 0.24 * e], 0.09],
          [[-0.02, 0.98, 0.36 * e], 0.08],
          [[0.24, 0.9, 0.36 * e], 0.06],
        ],
        6,
      ],
    );
  for (const [points, sides] of parts) limb(g, at, s, c, points, sides);
  ellipsoid(g, at([-0.05, 1.53, 0]), [0.12 * s, 0.15 * s, 0.12 * s], c, 8, 6);
  const [a, b, d] = at([-0.05, 1.62, 0]);
  g.cylinder(a, b, d, 0.13 * s, b + 0.12 * s, 0.16 * s, 9, shade(c, 1.03));
}

/** A lion on all fours, or sitting up, that looks along x. */
export function lion(
  g: GeoBuilder,
  x: number,
  y: number,
  z: number,
  size: number,
  turn: number,
  c: Rgb,
  sits = false,
): void {
  const s = size;
  const at = placed(x, y, z, s, turn);
  const back = sits ? 0.35 : 0.72;
  const parts: [readonly [P3, number][], number][] = [
    [
      [
        [[-0.62, back, 0], 0.17],
        [[-0.3, back + (sits ? 0.1 : 0), 0], 0.23],
        [[0.2, 0.78, 0], 0.25],
        [[0.42, 0.86, 0], 0.2],
      ],
      7,
    ],
    [
      [
        [[0.28, 0.92, 0], 0.24],
        [[0.45, 1.04, 0], 0.3],
        [[0.6, 1.08, 0], 0.2],
        [[0.78, 1.02, 0], 0.11],
      ],
      8,
    ],
    [
      [
        [[-0.66, back, 0], 0.05],
        [[-0.95, back - 0.1, 0.1], 0.04],
        [[-1.08, back + 0.15, 0.16], 0.07],
      ],
      5,
    ],
  ];
  for (const e of [-1, 1]) {
    parts.push([
      [
        [[0.28, 0.7, 0.16 * e], 0.13],
        [[0.3, 0.35, 0.17 * e], 0.08],
        [[0.38, 0.04, 0.17 * e], 0.09],
      ],
      5,
    ]);
    parts.push([
      [
        [[-0.48, back - 0.05, 0.17 * e], 0.16],
        [[sits ? -0.15 : -0.42, 0.25, 0.2 * e], 0.09],
        [[sits ? -0.02 : -0.4, 0.04, 0.2 * e], 0.09],
      ],
      5,
    ]);
  }
  for (const [points, sides] of parts) limb(g, at, s, c, points, sides);
}
