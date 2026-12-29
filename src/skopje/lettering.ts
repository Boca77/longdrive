/** Names in solid letters, for boards over shops and on roofs. Those made of dots, with every letter there is, are in `signs.ts`. */
import { type GeoBuilder, type Rgb, shade } from '../render/geo';
import { mitre, type P2 } from './walling';

/** Part of an oval, from one angle to another in degrees: 0 is to the right, 90 up. */
const arc = (x: number, y: number, rx: number, ry: number, from: number, to: number, n = 7): P2[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [x + Math.cos(a) * rx, y + Math.sin(a) * ry];
  });

/** Letters as strokes, a unit high, with the width of each. Those that look the same in both alphabets are here once. */
const GLYPHS: Record<string, readonly [wide: number, ...strokes: P2[][]]> = {
  A: [
    0.76,
    [
      [0, 0],
      [0.38, 1],
    ],
    [
      [0.76, 0],
      [0.38, 1],
    ],
    [
      [0.14, 0.32],
      [0.62, 0.32],
    ],
  ],
  B: [
    0.6,
    [[0, 0.5], [0, 1], ...arc(0.32, 0.76, 0.24, 0.24, 90, -90), [0, 0.52]],
    [[0, 0.52], ...arc(0.34, 0.26, 0.26, 0.26, 90, -90), [0, 0], [0, 0.52]],
  ],
  C: [0.72, arc(0.4, 0.5, 0.4, 0.5, 48, 312, 14)],
  E: [
    0.54,
    [
      [0.54, 1],
      [0, 1],
      [0, 0],
      [0.54, 0],
    ],
    [
      [0, 0.52],
      [0.46, 0.52],
    ],
  ],
  H: [
    0.66,
    [
      [0, 0],
      [0, 1],
    ],
    [
      [0.66, 0],
      [0.66, 1],
    ],
    [
      [0, 0.52],
      [0.66, 0.52],
    ],
  ],
  I: [
    0,
    [
      [0, 0],
      [0, 1],
    ],
  ],
  K: [
    0.62,
    [
      [0, 0],
      [0, 1],
    ],
    [
      [0.6, 1],
      [0.04, 0.44],
    ],
    [
      [0.2, 0.6],
      [0.62, 0],
    ],
  ],
  L: [
    0.52,
    [
      [0, 1],
      [0, 0],
      [0.52, 0],
    ],
  ],
  M: [
    0.84,
    [
      [0, 0],
      [0, 1],
    ],
    [
      [0.84, 0],
      [0.84, 1],
    ],
    [
      [0.02, 1],
      [0.42, 0.3],
    ],
    [
      [0.82, 1],
      [0.42, 0.3],
    ],
  ],
  O: [0.82, arc(0.41, 0.5, 0.41, 0.5, 0, 360, 20)],
  P: [0.58, [[0, 0], [0, 1], ...arc(0.32, 0.73, 0.26, 0.27, 90, -90), [0, 0.46]]],
  R: [
    0.62,
    [[0, 0], [0, 1], ...arc(0.32, 0.74, 0.26, 0.26, 90, -90), [0, 0.48]],
    [
      [0.3, 0.48],
      [0.62, 0],
    ],
  ],
  S: [0.6, [...arc(0.3, 0.75, 0.28, 0.25, 35, 270, 9), ...arc(0.3, 0.25, 0.3, 0.25, 90, -145, 9).slice(1)]],
  T: [
    0.66,
    [
      [0, 1],
      [0.66, 1],
    ],
    [
      [0.33, 1],
      [0.33, 0],
    ],
  ],
  V: [
    0.74,
    [
      [0, 1],
      [0.37, 0],
    ],
    [
      [0.74, 1],
      [0.37, 0],
    ],
  ],
  Y: [
    0.72,
    [
      [0, 1],
      [0.36, 0.46],
    ],
    [
      [0.72, 1],
      [0.36, 0.46],
    ],
    [
      [0.36, 0.48],
      [0.36, 0],
    ],
  ],
  G: [0.76, [...arc(0.4, 0.5, 0.4, 0.5, 48, 335, 14), [0.76, 0.48], [0.46, 0.48]]],
  Z: [
    0.62,
    [
      [0, 1],
      [0.62, 1],
      [0, 0],
      [0.62, 0],
    ],
  ],
  J: [0.44, [[0.44, 1], ...arc(0.22, 0.24, 0.22, 0.24, 0, -160, 7)]],
  Ц: [
    0.76,
    [
      [0, 1],
      [0, 0],
      [0.76, 0],
      [0.76, -0.18],
    ],
    [
      [0.62, 1],
      [0.62, 0],
    ],
  ],
  Ш: [
    0.92,
    [
      [0, 1],
      [0, 0],
      [0.92, 0],
      [0.92, 1],
    ],
    [
      [0.46, 1],
      [0.46, 0],
    ],
  ],
  Њ: [
    0.98,
    [
      [0, 0],
      [0, 1],
    ],
    [
      [0, 0.52],
      [0.5, 0.52],
    ],
    [[0.5, 1], [0.5, 0], ...arc(0.72, 0.26, 0.26, 0.26, -90, 90), [0.5, 0.52]],
  ],
  Б: [0.58, [[0.52, 1], [0, 1], [0, 0], ...arc(0.32, 0.29, 0.26, 0.29, -90, 90), [0, 0.58]]],
  Г: [
    0.52,
    [
      [0, 0],
      [0, 1],
      [0.52, 1],
    ],
  ],
  Д: [
    0.8,
    [
      [0, -0.18],
      [0, 0],
      [0.8, 0],
      [0.8, -0.18],
    ],
    [
      [0.12, 0],
      [0.24, 1],
      [0.66, 1],
      [0.66, 0],
    ],
  ],
  З: [0.58, arc(0.28, 0.76, 0.26, 0.24, 145, -90, 9), arc(0.28, 0.27, 0.3, 0.27, 90, -145, 9)],
  И: [
    0.68,
    [
      [0, 1],
      [0, 0],
    ],
    [
      [0.68, 1],
      [0.68, 0],
    ],
    [
      [0, 0.04],
      [0.68, 0.96],
    ],
  ],
  Л: [
    0.7,
    [
      [0, 0],
      [0.16, 0.1],
      [0.24, 1],
      [0.7, 1],
      [0.7, 0],
    ],
  ],
  П: [
    0.66,
    [
      [0, 0],
      [0, 1],
      [0.66, 1],
      [0.66, 0],
    ],
  ],
  У: [
    0.68,
    [
      [0, 1],
      [0.37, 0.38],
    ],
    [
      [0.68, 1],
      [0.2, 0],
      [0.04, 0],
    ],
  ],
  Ф: [
    0.84,
    arc(0.42, 0.52, 0.42, 0.3, 0, 360, 18),
    [
      [0.42, 0],
      [0.42, 1.04],
    ],
  ],
  Ч: [
    0.6,
    [[0, 1], ...arc(0.24, 0.66, 0.24, 0.22, 180, 270, 4), [0.6, 0.44]],
    [
      [0.6, 1],
      [0.6, 0],
    ],
  ],
};
const SAME: Record<string, string> = {
  ...{ А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', Ј: 'J' },
};
const GAP = 0.36;
/** Pairs that would seem further apart than the rest, as both lean or are hollow on that side. */
const CLOSER: Record<string, number> = {
  LY: 0.26,
  LT: 0.26,
  LV: 0.2,
  EV: 0.08,
  VE: 0.08,
  AT: 0.12,
  ГА: 0.16,
  ТА: 0.12,
  АТ: 0.12,
  АФ: 0.06,
  ЕТ: 0.12,
};
const gap = (text: string, i: number): number =>
  i < text.length - 1 ? GAP - (CLOSER[text.slice(i, i + 2)] ?? 0) : 0;
const glyph = (l: string) => GLYPHS[SAME[l] ?? l];

/** How wide a name is for each metre of its height. */
export const lengthOf = (text: string): number =>
  [...text].reduce((n, l, i) => n + (glyph(l)?.[0] ?? 0.2) + gap(text, i), 0);

/** One stroke of a letter, cut out of a sheet: its face, and its edges back to `z0` if it is thick enough to have any. */
function stroke(g: GeoBuilder, line: readonly P2[], half: number, z0: number, z1: number, c: Rgb): void {
  const n = line.length;
  const round = Math.hypot(line[0]![0] - line[n - 1]![0], line[0]![1] - line[n - 1]![1]) < 1e-6;
  const turn = (i: number): P2 => {
    const [p, q] = [line[i]!, line[i + 1]!];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
  };
  const at = line.map((p, i): [P2, P2] => {
    const before = i ? turn(i - 1) : round ? turn(n - 2) : turn(0);
    const after = i < n - 1 ? turn(i) : round ? turn(0) : turn(n - 2);
    const [x, y] = mitre(before, after);
    return [
      [p[0] + x * half, p[1] + y * half],
      [p[0] - x * half, p[1] - y * half],
    ];
  });
  const side = shade(c, 0.62);
  const edge = (p: P2, q: P2): void =>
    g.quad([p[0], p[1], z1], [p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], side);
  for (let i = 0; i < n - 1; i++) {
    const [[a, b], [d, e]] = [at[i]!, at[i + 1]!];
    g.quad([b[0], b[1], z1], [e[0], e[1], z1], [d[0], d[1], z1], [a[0], a[1], z1], c);
    if (z1 - z0 < 0.05) continue;
    edge(e, b);
    edge(a, d);
  }
  if (z1 - z0 < 0.05 || round) return;
  edge(at[0]![1], at[0]![0]);
  edge(at[n - 1]![0], at[n - 1]![1]);
}

/** Writes a name on a wall, its middle at `u` and its foot at `y`, standing out from `z0` to `z1`. */
export function letters(
  g: GeoBuilder,
  text: string,
  u: number,
  y: number,
  high: number,
  z0: number,
  z1: number,
  c: Rgb,
  thick = 0.17,
): void {
  // Strokes are drawn along their middle, so they are half as thick as that further in.
  const [half, k] = [(thick * high) / 2, high * (1 - thick)];
  let x = u - (lengthOf(text) * k) / 2;
  for (const [i, l] of [...text].entries()) {
    const [wide, ...strokes] = glyph(l) ?? [0.2];
    for (const s of strokes)
      stroke(
        g,
        s.map(([p, q]): P2 => [x + p * k, y + half + q * k]),
        half,
        z0,
        z1,
        c,
      );
    x += (wide + gap(text, i)) * k;
  }
}
