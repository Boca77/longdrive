/**
 * The benches of white concrete on the square before the city park, as Street View shows them in May 2025: heavy blocks
 * in rows, hollow towards the square with a ledge to sit on between two piers, and notched at the back, where they hang
 * a hand above the grass. The slats of wood they once had are gone, and they are painted all over. With them, what
 * stands beside the lane of the taxis: hoops for bicycles, and two roofs of bent bars over more of them.
 */
import { hash2 } from '../core/math';
import { type GeoBuilder, type P3, rgb, shade } from '../render/geo';
import { clump } from './kit';
import { type Spot, stop, within } from './masonry';
import type { Monument } from './monuments';

const WHITE = rgb(0xeeebe2);
const FOOTING = rgb(0x5d4c3c);
const EARTH = rgb(0x4a3d30);
const STEEL = rgb(0xaab0b2);
const RED = rgb(0xc4262b);
const BLACK = rgb(0x26282b);
const SPRAYS = [0x202226, 0xb52336, 0x2f6fb5, 0x23804a, 0x202226, 0x6a4fb0].map(rgb);

const count = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
type P2 = readonly [number, number];
/** How something is made; whoever puts it somewhere says where. */
type Made = Pick<Monument, 'build' | 'detail'>;

// ----------------------------------------------------------------------------------------------- what is painted

/** Letters as they are sprayed, in a square that is one high: strokes of `x, y` in turn. */
const LETTERS: Record<string, readonly (readonly number[])[]> = {
  P: [[0.05, 0, 0.05, 1, 0.5, 0.95, 0.62, 0.72, 0.45, 0.5, 0.05, 0.45]],
  A: [
    [0, 0, 0.34, 1, 0.66, 0],
    [0.12, 0.34, 0.55, 0.36],
  ],
  C: [[0.6, 0.86, 0.36, 1, 0.08, 0.72, 0.05, 0.3, 0.3, 0, 0.6, 0.14]],
  K: [
    [0.05, 0, 0.05, 1],
    [0.6, 1, 0.08, 0.46, 0.62, 0],
  ],
  S: [[0.56, 0.88, 0.3, 1, 0.08, 0.76, 0.3, 0.52, 0.56, 0.26, 0.3, 0, 0.04, 0.12]],
  Y: [
    [0, 1, 0.3, 0.5, 0.6, 1],
    [0.3, 0.5, 0.2, 0],
  ],
  R: [[0.05, 0, 0.05, 1, 0.5, 0.95, 0.56, 0.7, 0.08, 0.48, 0.62, 0]],
  E: [
    [0.56, 1, 0.08, 0.96, 0.05, 0, 0.58, 0.04],
    [0.06, 0.5, 0.46, 0.53],
  ],
  З: [[0.06, 0.88, 0.34, 1, 0.54, 0.76, 0.24, 0.54, 0.56, 0.3, 0.32, 0, 0.02, 0.12]],
  И: [[0.05, 1, 0.05, 0.02, 0.58, 0.98, 0.58, 0]],
  П: [[0.05, 0, 0.05, 1, 0.58, 1, 0.58, 0]],
  Е: [
    [0.56, 1, 0.08, 0.96, 0.05, 0, 0.58, 0.04],
    [0.06, 0.5, 0.46, 0.53],
  ],
  Р: [[0.05, 0, 0.05, 1, 0.5, 0.95, 0.62, 0.72, 0.45, 0.5, 0.05, 0.45]],
};
const WORDS = ['PACK', 'ЗИПЕР', 'SYRE', '', 'РЕKA', '', 'KRAK', ''];

/** What is sprayed on a face: `at` gives a place on it, so many metres along and up. No two of them are the same. */
function sprayed(g: GeoBuilder, at: (s: number, t: number) => P3, wide: number, high: number, seed: number) {
  const luck = (k: number): number => hash2(seed, k, 77);
  const c = SPRAYS[Math.floor(luck(1) * SPRAYS.length)]!;
  const word = WORDS[Math.floor(luck(2) * WORDS.length)]!;
  const thick = 0.012 + 0.012 * luck(3);
  const stroke = (q: readonly number[], x: number, y: number, w: number, h: number, lean: number): void => {
    for (let i = 2; i < q.length; i += 2) {
      const [a, b] = [i - 2, i].map((k) => at(x + q[k]! * w + q[k + 1]! * lean, y + q[k + 1]! * h));
      g.beam(a!, b!, thick, c);
    }
  };
  if (word && wide > 1.1) {
    const h = high * (0.5 + 0.2 * luck(4));
    const w = Math.min(h * 1.1, (wide - 0.3) / (word.length * 0.76));
    const from = (wide - word.length * w * 0.76) / 2;
    [...word].forEach((l, i) => {
      for (const q of LETTERS[l] ?? [])
        stroke(q, from + i * w * 0.76, high * 0.2 + 0.06 * h * Math.sin(i * 2 + seed), w, h, 0.05);
    });
    return;
  }
  // A name nobody but its owner can read: loops that run on.
  const n = wide < 1.1 ? 13 : 44;
  const [w, h] = [Math.min(wide - 0.25, 2), high * 0.46];
  const from = (wide - w) * luck(5) + 0.1;
  const line = count(n).flatMap((i) => {
    const [a, k] = [i * 0.85 + luck(6) * 6, i / n];
    const tall = 0.55 + 0.45 * hash2(seed, Math.floor(a / Math.PI / 2), 12);
    return [k * 0.86 + (wide < 1.1 ? 0.2 : 0.09) * (1 + Math.cos(a)), 0.1 + (0.5 + 0.5 * Math.sin(a)) * tall];
  });
  stroke(line, from, high * 0.26, w, h, 0.08);
  stroke([0, 0, 0.5, 0.16, 1, 0.05], from, high * 0.14, w, h, 0);
}

// ----------------------------------------------------------------------------------------------- the benches

export const BENCH = { high: 0.95, seat: 0.42 } as const;
/** How much further out a wall is at its foot. */
const BATTER = 0.09;
const PIER = 0.55;
/** What hangs over the ground at the back, and how far down the footing goes. */
const [HANG, DEEP] = [-0.12, -1.3];

/** Where the back and the front of one bench are, across it, from its left end to its right. */
function stations(half: number): { u: number; rear: number; front: number }[] {
  const inner = half - PIER;
  const bay = [-1, -0.45, 0.45, 1].map((k) => ({
    u: k * inner,
    rear: Math.abs(k) === 1 ? -0.62 : -0.98,
    front: Math.abs(k) === 1 ? -0.06 : -0.4,
  }));
  // The notch between two of them is a wedge, cut in from the end.
  return [
    { u: -half, rear: -0.5, front: 0.3 },
    { u: -inner, rear: -0.98, front: 0.3 },
    { ...bay[0]!, rear: -0.98 },
    bay[1]!,
    bay[2]!,
    { ...bay[3]!, rear: -0.98 },
    { u: inner, rear: -0.98, front: 0.3 },
    { u: half, rear: -0.5, front: 0.3 },
  ];
}

/** One bench. It looks to where its `v` goes, and its middle is where its piers stand on the paving. */
function bench(g: GeoBuilder, half: number, high: number): void {
  const list = stations(half);
  const c = shade(WHITE, 0.97);
  const lo = (u: number, v: number, t: number, out: number): P3 => [u, t, v + out * BATTER];
  for (let i = 1; i < list.length; i++) {
    const [a, b] = [list[i - 1]!, list[i]!];
    if (b.u - a.u > 1e-3) {
      g.quad(
        lo(b.u, b.rear, HANG, -1),
        lo(a.u, a.rear, HANG, -1),
        [a.u, high, a.rear],
        [b.u, high, b.rear],
        shade(c, 0.93),
        c,
      );
      // The footing, of raw concrete the colour of the earth, stands further in.
      g.quad(
        [b.u, DEEP, b.rear + 0.16],
        [a.u, DEEP, a.rear + 0.16],
        [a.u, HANG, a.rear + 0.16],
        [b.u, HANG, b.rear + 0.16],
        FOOTING,
      );
      g.quad(
        [b.u, HANG, b.rear + 0.16],
        [a.u, HANG, a.rear + 0.16],
        lo(a.u, a.rear, HANG, -1),
        lo(b.u, b.rear, HANG, -1),
        shade(FOOTING, 0.8),
      );
      g.quad(
        [b.u, high, b.rear],
        [a.u, high, a.rear],
        [a.u, high, a.front],
        [b.u, high, b.front],
        shade(WHITE, 1.05),
      );
    }
    g.quad(
      lo(a.u, a.front, -0.3, 1),
      lo(b.u, b.front, -0.3, 1),
      [b.u, high, b.front],
      [a.u, high, a.front],
      shade(c, 0.93),
      c,
    );
  }
  for (const s of [0, list.length - 1]) {
    const q = list[s]!;
    const [near, far] = s ? [q.front, q.rear] : [q.rear, q.front];
    const [m, n] = s ? [1, -1] : [-1, 1];
    g.quad(
      lo(q.u, near, DEEP, m),
      lo(q.u, near, high, 0),
      lo(q.u, far, high, 0),
      lo(q.u, far, DEEP, n),
      shade(c, 0.9),
    );
    g.quad(
      lo(q.u, near, high, 0),
      lo(q.u, near, DEEP, m),
      lo(q.u, far, DEEP, n),
      lo(q.u, far, high, 0),
      shade(c, 0.9),
    );
  }
  // The ledge to sit on follows the hollow, and at one end of it is a step that stands out.
  const inner = half - PIER;
  const t = BENCH.seat;
  const ledge = [
    [-inner, 0.24],
    [-inner * 0.45, 0.05],
    [inner * 0.45, 0.05],
    [inner, 0.24],
  ] as const;
  for (let i = 1; i < ledge.length; i++) {
    const [[a, p], [b, q]] = [ledge[i - 1]!, ledge[i]!];
    g.quad([a, -0.3, p - 0.05], [b, -0.3, q - 0.05], [b, t, q], [a, t, p], shade(c, 0.86));
    g.quad([a, t, p], [b, t, q], [b, t, q - 0.6], [a, t, p - 0.6], shade(WHITE, 1.02));
  }
  g.box(inner - 0.62, -0.3, -0.1, inner, t + 0.015, 0.46, c, { top: shade(WHITE, 1.05) });
}

/** So many of them in a row, one a little before the other. */
export const row = (long: number, n: number, seed: number, stagger = 0.4): Made => ({
  build: (y, p, h) => {
    for (const i of count(n)) {
      const q = place(p, long, n, i, stagger);
      within(y, q, h, (g) => bench(g, long / 2, BENCH.high - (i % 2) * 0.07));
      stop(y, q, -long / 2, -1, long / 2, 0.2, h - 1.3, h + 0.9);
    }
  },
  detail: (g, p, h) => {
    for (const i of count(n)) {
      const q = place(p, long, n, i, stagger);
      const high = BENCH.high - (i % 2) * 0.07;
      const [cos, sin] = [Math.cos(q.angle), Math.sin(q.angle)];
      const put = (u: number, t: number, v: number): P3 => [
        q.x + u * cos - v * sin,
        h + t,
        q.z + u * sin + v * cos,
      ];
      const flat = (long / 2 - PIER) * 2;
      // On the back, from its right to its left as one stands before it, and on the wall over the ledge.
      const lean = (t: number): number => BATTER * (1 - t / high);
      sprayed(g, (s, t) => put(flat / 2 - s, t, -0.985 - lean(t)), flat, high, seed + i * 5);
      const mid = flat * 0.45;
      sprayed(g, (s, t) => put(-mid / 2 + s, 0.4 + t, -0.39 + lean(t + 0.4)), mid, 0.52, seed + i * 5 + 1);
      for (const e of [-1, 1])
        if (hash2(seed, i, e + 9) > 0.45)
          sprayed(
            g,
            (s, t) => put(e * (long / 2 - PIER / 2) - PIER / 2 + s, t, 0.31 + lean(t)),
            PIER,
            high,
            seed + i * 5 + 3 + e,
          );
    }
  },
});

/** Where one of a row stands. */
function place(p: Spot, long: number, n: number, i: number, stagger: number): Spot {
  const [u, v] = [(i - (n - 1) / 2) * (long + 0.02), (i % 2) * stagger];
  const [cos, sin] = [Math.cos(p.angle), Math.sin(p.angle)];
  return { x: p.x + u * cos - v * sin, z: p.z + u * sin + v * cos, angle: p.angle };
}

/** A tub of the same concrete with walls that lean in, and what grows in it. */
export const tub = (
  ring: readonly P2[],
  high: number,
  grow: (g: GeoBuilder, high: number) => void,
  seed: number,
): Made => {
  const [cu, cv] = [0, 1].map((k) => ring.reduce((s, q) => s + q[k]!, 0) / ring.length) as [number, number];
  const wide = (t: number): number => 1.05 - (0.07 * t) / high;
  const at = (i: number, q: number, t: number): P3 => {
    const [u, v] = ring[i % ring.length]!;
    return [cu + (u - cu) * q, t, cv + (v - cv) * q];
  };
  return {
    build: (y, p, h) => {
      within(y, p, h, (g) => {
        for (const i of count(ring.length)) {
          const j = i + 1;
          g.quad(
            at(j, wide(HANG), HANG),
            at(i, wide(HANG), HANG),
            at(i, wide(high), high),
            at(j, wide(high), high),
            shade(WHITE, 0.88),
            shade(WHITE, 0.96),
          );
          g.quad(at(j, 0.92, DEEP), at(i, 0.92, DEEP), at(i, 0.92, HANG), at(j, 0.92, HANG), FOOTING);
          g.quad(
            at(j, wide(high), high),
            at(i, wide(high), high),
            at(i, 0.88, high),
            at(j, 0.88, high),
            shade(WHITE, 1.05),
          );
          g.quad(
            at(i, 0.88, high - 0.2),
            at(j, 0.88, high - 0.2),
            at(j, 0.88, high),
            at(i, 0.88, high),
            WHITE,
          );
          g.tri([cu, high - 0.1, cv], at(j, 0.88, high - 0.1), at(i, 0.88, high - 0.1), EARTH);
        }
        grow(g, high);
      });
      const [us, vs] = [ring.map((q) => q[0]), ring.map((q) => q[1])];
      stop(
        y,
        p,
        Math.min(...us) + 0.2,
        Math.min(...vs) + 0.2,
        Math.max(...us) - 0.2,
        Math.max(...vs) - 0.2,
        h - 1.3,
        h + high,
      );
    },
    detail: (g, p, h) => {
      const [cos, sin] = [Math.cos(p.angle), Math.sin(p.angle)];
      for (const i of count(ring.length)) {
        if (hash2(seed, i, 5) < 0.3) continue;
        const [a, b] = [ring[(i + 1) % ring.length]!, ring[i]!];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        sprayed(
          g,
          (s, t) => {
            const q = wide(t) + 0.005;
            const u = cu + (a[0] + ((b[0] - a[0]) * s) / l - cu) * q;
            const v = cv + (a[1] + ((b[1] - a[1]) * s) / l - cv) * q;
            return [p.x + u * cos - v * sin, h + t, p.z + u * sin + v * cos];
          },
          l,
          high,
          seed + i * 3,
        );
      }
    },
  };
};

/** Junipers that spread like a table on a bent stem, with a golden thuja and a round bush beside them. */
export function junipers(g: GeoBuilder, high: number): void {
  const [dark, light] = [rgb(0x4f6f2c), rgb(0x7f9438)];
  for (const [u, v, s] of [
    [-0.7, 0.1, 1],
    [1, -0.2, 0.86],
  ] as const) {
    g.beam([u, high - 0.1, v], [u + 0.25, high + 0.55 * s, v], 0.07, rgb(0x5a4634));
    for (const i of count(9)) {
      const a = i * 2.4;
      const r = i ? 0.75 : 0;
      clump(
        g,
        u + 0.2 + Math.cos(a) * r,
        high + (0.72 + 0.05 * (i % 3)) * s,
        v + Math.sin(a) * r * 0.7,
        0.5 * s,
        i % 3 ? dark : light,
        0.42,
      );
    }
  }
  clump(g, -2.1, high + 0.75, 0.1, 0.48, rgb(0xa39c38), 2);
}
/** Round bushes, one against the other. */
export const bushes =
  (n: number, reach: number): ((g: GeoBuilder, high: number) => void) =>
  (g, high) => {
    for (const i of count(n)) {
      const [a, q] = [i * 2.39996, Math.sqrt((i + 0.4) / n) * reach];
      const r = 0.42 + 0.26 * hash2(i, n, 6);
      clump(
        g,
        Math.cos(a) * q * 1.3,
        high + r * 0.55,
        Math.sin(a) * q,
        r,
        [0x55753a, 0x64843f, 0x4a6a35].map(rgb)[i % 3]!,
        0.95,
      );
    }
  };

// ----------------------------------------------------------------------------------------------- for bicycles

/** Hoops of steel on a rail, `n` of them beside one another. */
function hoops(g: GeoBuilder, n: number, step: number): void {
  const m = 7;
  for (const i of count(n)) {
    const u = (i - (n - 1) / 2) * step;
    const at = (k: number): P3 => {
      const a = (k / m) * Math.PI;
      return [u + 0.1 * Math.cos(a), 0.12 + 0.62 * Math.sin(a), -0.36 * Math.cos(a)];
    };
    for (const k of count(m)) g.beam(at(k), at(k + 1), 0.022, STEEL);
  }
  const l = ((n - 1) * step) / 2 + 0.25;
  for (const v of [-0.36, 0.36]) g.beam([-l, 0.1, v], [l, 0.1, v], 0.025, shade(STEEL, 0.85));
  for (const u of [-l, l]) g.beam([u, -0.2, 0.36], [u, 0.72, 0.36], 0.04, STEEL);
}
export const racks =
  (n: number): Monument['build'] =>
  (y, p, h) => {
    within(y, p, h, (g) => hoops(g, n, 0.42));
    stop(y, p, -n * 0.21, -0.3, n * 0.21, 0.3, h - 1, h + 0.7);
  };

/** A roof of bent bars on four thin posts, with a disc at both ends, and hoops below it. */
export const arbour =
  (red: boolean): Monument['build'] =>
  (y, p, h) => {
    const c = red ? RED : BLACK;
    const [l, r, top] = [1.75, 0.62, 2.25];
    within(y, p, h, (g) => {
      for (const s of [-1, 1]) {
        for (const v of [-0.5, 0.5]) g.beam([s * (l - 0.12), -0.3, v], [s * (l - 0.12), top, v], 0.045, c);
        g.beam([s * (l - 0.12), top, -r], [s * (l - 0.12), top, r], 0.04, c);
        // The disc hangs in the arch, upright.
        const n = 18;
        const at = (k: number, q: number, u: number): P3 => {
          const a = (k / n) * Math.PI * 2;
          return [s * u, top + 0.12 + Math.sin(a) * q, Math.cos(a) * q];
        };
        for (const k of count(n)) {
          g.tri(at(0, 0, l + 0.04), at(k, 0.46, l + 0.04), at(k + 1, 0.46, l + 0.04), c);
          g.tri(at(0, 0, l + 0.04), at(k + 1, 0.46, l + 0.04), at(k, 0.46, l + 0.04), c);
          g.beam(at(k, 0.47, l + 0.02), at(k + 1, 0.47, l + 0.02), 0.03, shade(c, 1.25));
        }
      }
      for (const v of [-r, r]) g.beam([-l, top, v], [l, top, v], 0.045, c);
      for (const i of count(13)) {
        const u = -l + (i * 2 * l) / 12;
        const m = 7;
        const at = (k: number): P3 => {
          const a = (k / m) * Math.PI;
          return [u, top + Math.sin(a) * 0.5, -Math.cos(a) * r];
        };
        for (const k of count(m)) g.beam(at(k), at(k + 1), 0.03, c);
      }
      hoops(g, 7, 0.45);
    });
    stop(y, p, -l, -0.5, l, 0.5, h - 1, h + 0.8);
    for (const s of [-1, 1])
      stop(y, p, s * (l - 0.12) - 0.06, -0.55, s * (l - 0.12) + 0.06, 0.55, h - 1, h + 2.7);
  };
