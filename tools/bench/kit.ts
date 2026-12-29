/** What the buildings of the bench are put together from: walls stood up, ledges that run round corners, and letters. */
import { frame, type GeoBuilder, type P3, type Rgb, shade } from '../../src/render/geo';
import { walls } from '../../src/skopje/raise';
import type { Rings } from '../../src/skopje/tile';

export type Wall = ReturnType<typeof walls>[number];
type P2 = readonly [number, number];

/** Stands a wall up: along x, with z out of it, from the height of its foot. */
export function face(g: GeoBuilder, w: Wall, y: number): void {
  const angle = Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]);
  g.at = frame((w.a[0] + w.b[0]) / 2, y, (w.a[1] + w.b[1]) / 2, angle);
}

/** Something flat on a wall, `d` out from it. */
export function pane(g: GeoBuilder, u0: number, y0: number, u1: number, y1: number, d: number, c: Rgb): void {
  g.quad([u0, y0, d], [u1, y0, d], [u1, y1, d], [u0, y1, d], c);
}

/** Something flat overhead, seen from below, such as a lamp in a ceiling. */
export function under(g: GeoBuilder, u: number, y: number, z: number, hu: number, hz: number, c: Rgb): void {
  g.quad([u - hu, y, z - hz], [u + hu, y, z - hz], [u + hu, y, z + hz], [u - hu, y, z + hz], c);
}

/** A box on a wall that itself lies `z0` out, or in. */
export function block(
  g: GeoBuilder,
  u0: number,
  y0: number,
  u1: number,
  y1: number,
  z0: number,
  z1: number,
  c: Rgb,
): void {
  g.box(u0, y0, z0, u1, y1, z1, c, { bottom: true });
}

/** How a corner moves for each metre that both of its walls are moved out. */
const mitre = (m: P2, n: P2): P2 => {
  const k = 1 + m[0] * n[0] + m[1] * n[1];
  return [(m[0] + n[0]) / k, (m[1] + n[1]) / k];
};

/** A wall that knows how it meets its neighbours, so that what runs along it can go round the corner. */
export interface Side {
  w: Wall;
  /** Its left and its right end, so many metres out. */
  a: (out: number) => P2;
  b: (out: number) => P2;
}

export function sidesOf(rings: Rings): Side[] {
  const all = walls(rings);
  const same = (p: P2, q: P2): boolean => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.06;
  return all.map((w) => {
    const left = mitre((all.find((o) => same(o.b, w.a)) ?? w).n, w.n);
    const right = mitre((all.find((o) => same(o.a, w.b)) ?? w).n, w.n);
    return {
      w,
      a: (d) => [w.a[0] + left[0] * d, w.a[1] + left[1] * d],
      b: (d) => [w.b[0] + right[0] * d, w.b[1] + right[1] * d],
    };
  });
}

/** A ledge round the whole house, from `d0` to `d1` metres out. `back` closes its inner side as well. */
export function ledge(
  g: GeoBuilder,
  sides: readonly Side[],
  y0: number,
  y1: number,
  d0: number,
  d1: number,
  c: Rgb,
  { top = c, base = shade(c, 0.8), back = false }: { top?: Rgb; base?: Rgb; back?: boolean } = {},
): void {
  g.reset();
  for (const s of sides) {
    const at = (end: 'a' | 'b', d: number, y: number): P3 => {
      const [x, z] = s[end](d);
      return [x, y, z];
    };
    g.quad(at('a', d1, y0), at('b', d1, y0), at('b', d1, y1), at('a', d1, y1), c);
    g.quad(at('a', d1, y1), at('b', d1, y1), at('b', d0, y1), at('a', d0, y1), top);
    g.quad(at('a', d0, y0), at('b', d0, y0), at('b', d1, y0), at('a', d1, y0), base);
    if (back) g.quad(at('b', d0, y0), at('a', d0, y0), at('a', d0, y1), at('b', d0, y1), c);
  }
}

// --- Letters ----------------------------------------------------------------------------------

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
  З: [
    0.58,
    [...arc(0.28, 0.76, 0.26, 0.24, 145, -90, 9), ...arc(0.28, 0.27, 0.3, 0.27, 90, -145, 9).slice(1)],
  ],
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
  ...{ А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T' },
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
