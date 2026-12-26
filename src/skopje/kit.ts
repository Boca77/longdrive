/** Small things that several places have: rods of steel, hedges, letters of tube, barrels that lie down. */
import { hash2 } from '../core/math';
import { frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import type { Lie } from './lie';

/** A thin rod with three sides, for lattices of which there are hundreds. */
export function rod(g: GeoBuilder, a: P3, b: P3, r: number, c: Rgb): void {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(dx, dy, dz) || 1;
  const flat = Math.hypot(dx, dz);
  const s: P3 = flat > 1e-4 ? [-dz / flat, 0, dx / flat] : [1, 0, 0];
  const t: P3 = [(dy * s[2] - dz * s[1]) / l, (dz * s[0] - dx * s[2]) / l, (dx * s[1] - dy * s[0]) / l];
  const at = (p: P3, k: number): P3 => {
    const [u, v] = [Math.cos((k * Math.PI * 2) / 3) * r, Math.sin((k * Math.PI * 2) / 3) * r];
    return [p[0] + s[0] * u + t[0] * v, p[1] + s[1] * u + t[1] * v, p[2] + s[2] * u + t[2] * v];
  };
  for (let k = 0; k < 3; k++) g.quad(at(a, k), at(a, k + 1), at(b, k + 1), at(b, k), k ? c : shade(c, 0.86));
}

/** A path of beams. */
export function tube(g: GeoBuilder, path: readonly P3[], half: number, c: Rgb): void {
  for (let i = 1; i < path.length; i++) g.beam(path[i - 1]!, path[i]!, half, c);
}

/** Something round that lies along u, from `u0` to `u1`, with both its ends shut. */
export function barrel(
  g: GeoBuilder,
  u0: number,
  u1: number,
  y: number,
  v: number,
  r: number,
  c: Rgb,
  n = 14,
  end = shade(c, 0.85),
): void {
  const at = (u: number, k: number): P3 => {
    const a = (k / n) * Math.PI * 2;
    return [u, y + Math.cos(a) * r, v + Math.sin(a) * r];
  };
  for (let k = 0; k < n; k++) {
    const lit = shade(c, 0.86 + 0.2 * Math.cos(((k + 0.5) / n) * Math.PI * 2));
    g.quad(at(u0, k + 1), at(u1, k + 1), at(u1, k), at(u0, k), lit);
    g.tri([u1, y, v], at(u1, k), at(u1, k + 1), end);
    g.tri([u0, y, v], at(u0, k + 1), at(u0, k), end);
  }
}

/** A disc that looks along v: a wheel, an emblem. */
export function disc(g: GeoBuilder, u: number, y: number, v: number, r: number, c: Rgb, n = 14): void {
  const at = (k: number): P3 => {
    const a = (k / n) * Math.PI * 2;
    return [u + Math.cos(a) * r, y + Math.sin(a) * r, v];
  };
  for (let k = 0; k < n; k++) g.tri([u, y, v], at(k), at(k + 1), c);
}

const LEAF = [rgb(0x5f7d38), rgb(0x6c8a3f), rgb(0x587434)] as const;

/** A clipped hedge along a line of places in the world, on whatever ground there is. */
export function hedge(
  g: GeoBuilder,
  lie: Lie,
  line: readonly (readonly [number, number])[],
  high: number,
  wide: number,
  loose = 0.12,
): void {
  g.reset();
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(l / 0.9));
    const [nx, nz] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    // Round at the shoulders, and nowhere quite as high or as wide as beside it.
    const ring = (k: number): P3[] => {
      const [x, z] = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      const h = lie.height(x, z);
      const luck = (q: number): number =>
        1 + (hash2(Math.round(x * 4) + q, Math.round(z * 4), 77) - 0.5) * loose * 2;
      return (
        [
          [-0.46, -0.1],
          [-0.52, 0.55],
          [-0.34, 0.94],
          [0, 1],
          [0.34, 0.94],
          [0.52, 0.55],
          [0.46, -0.1],
        ] as const
      ).map(([o, y], q) => {
        const w = o * wide * luck(q);
        return [x + nx * w, h + y * high * (y > 0 ? luck(q + 9) : 1), z + nz * w];
      });
    };
    let last = ring(0);
    for (let k = 1; k <= n; k++) {
      const next = ring(k);
      for (let q = 0; q < 6; q++) {
        const c = LEAF[Math.floor(hash2(k + i * 50, q, 5) * 3)]!;
        const low = shade(c, q === 0 || q === 5 ? 0.62 : 0.9);
        g.quad(next[q]!, last[q]!, last[q + 1]!, next[q + 1]!, q < 3 ? low : c, q < 3 ? c : low);
      }
      if (k === 1 || k === n) {
        const e = k === 1 ? last : next;
        for (let q = 1; q < 6; q++)
          if (k === 1) g.tri(e[0]!, e[q]!, e[q + 1]!, LEAF[2]);
          else g.tri(e[0]!, e[q + 1]!, e[q]!, LEAF[2]);
      }
      last = next;
    }
  }
}

/** A low wall or a high kerb along a line, level across. */
export function curb(
  g: GeoBuilder,
  lie: Lie,
  line: readonly (readonly [number, number])[],
  high: number,
  wide: number,
  c: Rgb,
): void {
  g.reset();
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(l / 4));
    const [nx, nz] = [(-(b[1] - a[1]) / l) * (wide / 2), ((b[0] - a[0]) / l) * (wide / 2)];
    for (let k = 0; k < n; k++) {
      const at = (q: number, s: number, up: number): P3 => {
        const [x, z] = [a[0] + ((b[0] - a[0]) * q) / n, a[1] + ((b[1] - a[1]) * q) / n];
        return [x + nx * s, lie.height(x, z) + up, z + nz * s];
      };
      const side = shade(c, 0.82);
      const [p, q] = [k, k + 1];
      g.quad(at(p, 1, -0.2), at(q, 1, -0.2), at(q, 1, high), at(p, 1, high), side, c);
      g.quad(at(q, -1, -0.2), at(p, -1, -0.2), at(p, -1, high), at(q, -1, high), side, c);
      g.quad(at(p, 1, high), at(q, 1, high), at(q, -1, high), at(p, -1, high), shade(c, 1.06));
      if (!k) g.quad(at(0, -1, -0.2), at(0, 1, -0.2), at(0, 1, high), at(0, -1, high), side);
      if (q === n) g.quad(at(n, 1, -0.2), at(n, -1, -0.2), at(n, -1, high), at(n, 1, high), side);
    }
  }
}

/** A round crown or a cloud of leaves with few faces, a little uneven. */
export function clump(g: GeoBuilder, x: number, y: number, z: number, r: number, c: Rgb, flat = 0.85): void {
  const [n, m] = [8, 5];
  const at = (i: number, j: number): P3 => {
    const [a, b] = [((i % n) / n) * Math.PI * 2 + j * 0.4, (j / m - 0.5) * Math.PI];
    const w = r * (j % m ? 0.88 + 0.24 * hash2((i % n) + j * 9, Math.round(x * 7 + z * 3), 12) : 1);
    return [x + Math.cos(a) * Math.cos(b) * w, y + Math.sin(b) * w * flat, z + Math.sin(a) * Math.cos(b) * w];
  };
  for (let j = 0; j < m; j++)
    for (let i = 0; i < n; i++) {
      const [p, q, s, t] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      const lit = shade(c, 0.62 + 0.13 * j);
      g.tri(q, p, t, lit, shade(lit, 1.1));
      g.tri(q, t, s, lit, shade(lit, 1.1));
    }
}

/** What a fence is made of: its posts, and what runs from one to the next. */
export interface Rails {
  /** How far apart the posts are, how high, and half as thick. */
  every: number;
  high: number;
  half: number;
  post: Rgb;
  /** How high up something runs, and half as thick as that is. */
  rails: readonly (readonly [number, number])[];
  rail: Rgb;
  /** Hangs down between the posts, as rope does. */
  slack?: number;
  /** Boards that stand side by side: how high, and how wide with the gap to the next. */
  boards?: readonly [number, number, number];
  board?: Rgb;
}

/** A fence along a line of places in the world, on whatever ground there is. */
export function fenced(
  g: GeoBuilder,
  lie: Lie,
  line: readonly (readonly [number, number])[],
  f: Rails,
): void {
  g.reset();
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.05) continue;
    const n = Math.max(1, Math.round(l / f.every));
    const at = (t: number, up: number): P3 => {
      const [x, z] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      return [x, lie.height(x, z) + up, z];
    };
    for (let k = 0; k <= n; k++) {
      if (k < n || i === line.length - 1) g.beam(at(k / n, -0.4), at(k / n, f.high), f.half, f.post);
      if (k === n) break;
      for (const [up, half] of f.rails) {
        if (f.slack) {
          const m = at((k + 0.5) / n, up - f.slack);
          rod(g, at(k / n, up), m, half, f.rail);
          rod(g, m, at((k + 1) / n, up), half, f.rail);
        } else if (half < 0.03) rod(g, at(k / n, up), at((k + 1) / n, up), half, f.rail);
        else g.beam(at(k / n, up), at((k + 1) / n, up), half, f.rail);
      }
    }
    if (!f.boards) continue;
    const [high, wide, gap] = f.boards;
    const m = Math.max(1, Math.round(l / (wide + gap)));
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let k = 0; k < m; k++) {
      const [x, y, z] = at((k + 0.5) / m, 0);
      const luck = hash2(Math.round(x * 8), Math.round(z * 8), 31);
      g.at = frame(x, y, z, angle);
      const c = shade(f.board ?? f.rail, 0.88 + 0.24 * luck);
      g.box(-wide / 2, 0.05, -0.025, wide / 2, high * (0.97 + 0.06 * luck), 0.025, c);
    }
    g.reset();
  }
}

/** Something smooth and pale to lie about: a rock, wider than it is high. */
export function rock(g: GeoBuilder, x: number, y: number, z: number, r: number, c: Rgb): void {
  clump(g, x, y, z, r, shade(c, 1.18), 0.62);
}

/** Letters of tube, for names whose letters are not capitals: strokes across and up, as high as an `l` is 1. */
const arc = (u: number, y: number, r: number, from: number, to: number, n = 12): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [u + Math.cos(a) * r, y + Math.sin(a) * r];
  });
const [BOWL, STEM] = [arc(0.34, 0.34, 0.34, 0, 360, 18), 0.68] as const;
const SOFT: Record<string, { wide: number; strokes: [number, number][][] }> = {
  P: {
    wide: 0.6,
    strokes: [
      [
        [0, 0],
        [0, 1],
      ],
      [[0, 1], [0.31, 1], ...arc(0.31, 0.71, 0.29, 90, -90), [0, 0.42]],
    ],
  },
  a: {
    wide: STEM,
    strokes: [
      BOWL,
      [
        [STEM, 0],
        [STEM, 0.68],
      ],
    ],
  },
  b: {
    wide: STEM,
    strokes: [
      BOWL,
      [
        [0, 0],
        [0, 1.02],
      ],
    ],
  },
  l: {
    wide: 0,
    strokes: [
      [
        [0, 0],
        [0, 1.02],
      ],
    ],
  },
  r: {
    wide: 0.34,
    strokes: [
      [
        [0, 0],
        [0, 0.68],
      ],
      arc(0.3, 0.38, 0.3, 180, 80, 6),
    ],
  },
  t: {
    wide: 0.36,
    strokes: [
      [
        [0.16, 0.95],
        [0.16, 0],
      ],
      [
        [0, 0.68],
        [0.36, 0.68],
      ],
    ],
  },
  u: {
    wide: 0.6,
    strokes: [
      [[0, 0.68], ...arc(0.3, 0.3, 0.3, 180, 360), [0.6, 0.68]],
      [
        [0.6, 0],
        [0.6, 0.68],
      ],
    ],
  },
};

/** Writes such a name from `u` on in the frame that is set, as high as `high`. Returns where it ends. */
export function soft(
  g: GeoBuilder,
  text: string,
  u: number,
  y: number,
  v: number,
  high: number,
  thick: number,
  c: Rgb,
): number {
  for (const l of text) {
    const { wide, strokes } = SOFT[l]!;
    for (const s of strokes)
      tube(
        g,
        s.map(([a, b]): P3 => [u + a * high, y + b * high, v]),
        thick,
        c,
      );
    u += (wide + 0.27) * high;
  }
  return u;
}

/** Turns what is drawn next to a place of its own. */
export const set = (g: GeoBuilder, x: number, y: number, z: number, angle: number): void => {
  g.at = frame(x, y, z, angle);
};
