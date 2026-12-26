/** What is laid out on Macedonia Square in dark granite on white cobbles: avenues, a carpet of scrolls, a ring of vines. */
import { rgb, type Rgb } from '../render/geo';
import type { Drape } from './pave';
import { FIRST, inSquare, ofSquare, SQUARE } from './terrace';

/** The stones of the square, and the dark ones between them. */
export const COBBLES = rgb(0xc6c2b9);
const GRANITE = rgb(0x55565b);
const JOINT = rgb(0xaeaaa2);
const CARPET = rgb(0xa19f99);

/** From the middle of the field to the warrior. */
export const HERO = [47.1, -0.6] as const;

/** Draws in the lengths of the square. */
class Inlay {
  constructor(
    private readonly drape: Drape,
    private readonly lift: number,
  ) {}

  line(points: readonly (readonly [number, number])[], wide: number, c = GRANITE): void {
    this.drape.stripe(new Float32Array(points.flatMap(([a, v]) => ofSquare(a, v))), wide, this.lift, c);
  }

  ring(a: number, v: number, r: number, wide: number, c = GRANITE, n = 72): void {
    const points = Array.from({ length: n + 1 }, (_, i) => {
      const t = (i / n) * Math.PI * 2;
      return [a + Math.cos(t) * r, v + Math.sin(t) * r] as const;
    });
    this.line(points, wide, c);
  }

  fill(points: readonly (readonly [number, number])[], c: Rgb, up = -0.012): void {
    this.drape.shape([new Float32Array(points.flatMap(([a, v]) => ofSquare(a, v)))], this.lift + up, c);
  }

  /** A band that bends without gaps, as wide as it is said for each point. */
  vine(points: readonly (readonly [number, number])[], wide: (t: number) => number, closed = false): void {
    const n = points.length - 1;
    const rims = points.map(([a, v], i) => {
      const [p, q] = [points[i ? i - 1 : closed ? n - 1 : 0]!, points[i < n ? i + 1 : closed ? 1 : n]!];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const w = wide(i / n) / 2;
      const [da, dv] = [(-(q[1] - p[1]) / l) * w, ((q[0] - p[0]) / l) * w];
      return [
        [a + da, v + dv],
        [a - da, v - dv],
      ] as const;
    });
    for (let i = 0; i < n; i++) {
      const [[p, q], [r, s]] = [rims[i]!, rims[i + 1]!];
      this.leaf(p, q, s);
      this.leaf(p, s, r);
    }
  }

  /** A tendril that rolls up, from `out` metres away inwards, with leaves on its back that bend with it. */
  curl(a: number, v: number, out: number, from: number, way: 1 | -1, wide = 0.42): void {
    const n = 26;
    const at = (t: number, k = 1): readonly [number, number] => {
      const r = (out * (1 - t) ** 0.85 + 0.2) * k;
      const w = from + way * t * Math.PI * 3.1;
      return [a + Math.cos(w) * r, v + Math.sin(w) * r];
    };
    this.vine(
      Array.from({ length: n + 1 }, (_, i) => at(i / n)),
      (t) => wide * (1.15 - 0.6 * t),
    );
    this.dot(...at(1), wide * 1.05);
    for (const t of [0.06, 0.2, 0.34])
      this.vine(
        [at(t), at(t + 0.05, 1.12), at(t + 0.11, 1.2), at(t + 0.17, 1.3)],
        (u) => wide * 1.1 * (1 - u) + 0.04,
      );
  }

  dot(a: number, v: number, r: number): void {
    for (let i = 0; i < 8; i++) {
      const [p, q] = [(i / 8) * Math.PI * 2, ((i + 1) / 8) * Math.PI * 2];
      this.leaf(
        [a, v],
        [a + Math.cos(p) * r, v + Math.sin(p) * r],
        [a + Math.cos(q) * r, v + Math.sin(q) * r],
      );
    }
  }

  leaf(...p: readonly (readonly [number, number])[]): void {
    const [a, b, c] = p.map(([s, t]) => ofSquare(s, t)) as [
      [number, number],
      [number, number],
      [number, number],
    ];
    this.drape.wedge(a, b, c, this.lift, GRANITE);
  }
}

const rectangle = (a: number, v: number): [number, number][] => [
  [-a, -v],
  [a, -v],
  [a, v],
  [-a, v],
  [-a, -v],
];

/** All that is laid out in dark stones on the white ones. */
export function inlay(drape: Drape, lift: number): void {
  const d = new Inlay(drape, lift);
  // Joints across the square, every eight metres.
  for (let a = -28; a < 76; a += 8)
    for (const s of [-1, 1])
      d.line(
        [
          [a, s * (Math.abs(a - HERO[0]) < 30 ? 30.5 : 13.6)],
          [a, s * 27],
        ],
        0.14,
        JOINT,
      );
  // Avenues between the trees, joined before the bridge, where the riders stand.
  for (const s of [-1, 1] as const) {
    d.fill(
      [
        [-43.3, s * 31.6],
        [-43.3, s * 6.6],
        [-35, s * 6.6],
        [-35, s * 27.8],
        [62, s * 27.8],
        [66, s * 31.6],
      ],
      GRANITE,
    );
    d.line(
      [
        [-33.8, s * 5.5],
        [-33.8, s * 23.4],
        [66, s * 23.4],
      ],
      0.3,
    );
    d.line(
      [
        [-44.2, s * 6.4],
        [-44.2, s * 35.3],
        [66, s * 35.3],
      ],
      0.3,
    );
  }
  d.line(
    [
      [-33.4, -5.5],
      [-33.4, 5.5],
    ],
    1.5,
  );
  field(d);
  medallion(d);
}

/** The carpet before the warrior, with room for the jets in its middle. */
function field(d: Inlay): void {
  d.fill(rectangle(15.4, 12.8).slice(0, 4), CARPET, -0.02);
  d.line(rectangle(15.1, 12.5), 1.15);
  d.line(rectangle(13.9, 11.3), 0.16);
  d.line(rectangle(9.4, 4.6), 0.3);
  for (const s of [-1, 1] as const)
    for (const e of [-1, 1] as const) {
      // Along the sides scrolls run from the middle to the corners, each the other way round than the one before.
      d.curl(e * 2.5, s * 7.7, 2.2, Math.PI / 2 - (e * Math.PI) / 2, (e * s) as 1 | -1, 0.5);
      d.curl(e * 7.5, s * 8.4, 2.1, Math.PI / 2 + (e * Math.PI) / 2, (-e * s) as 1 | -1, 0.5);
      d.curl(e * 11.7, s * 8.9, 1.5, -(s * Math.PI) / 2, (e * s) as 1 | -1, 0.4);
      d.curl(e * 11.6, s * 2.4, 1.6, (s * Math.PI) / 2, (e * s) as 1 | -1, 0.42);
      const bend = Array.from({ length: 25 }, (_, i) => {
        const t = i / 24;
        return [e * (0.4 + t * 12.8), s * (7.9 + 2.5 * Math.cos(t * Math.PI * 2.6 + 2.4))] as const;
      });
      d.vine(bend, () => 0.38);
    }
  // Between the jets, from close by.
  for (const a of [-6.3, -2.1, 2.1, 6.3]) for (const v of [-2.2, 2.2]) d.ring(a, v, 1.5, 0.18, GRANITE, 14);
}

/** The ring of vines round the basin. */
function medallion(d: Inlay): void {
  const [a, v] = HERO;
  d.ring(a, v, 19.4, 0.55);
  d.ring(a, v, 28.4, 0.95);
  d.ring(a, v, 29.6, 0.3);
  const n = 22;
  const mid = 23.7;
  const vine = Array.from({ length: n * 8 + 1 }, (_, i) => {
    const t = (i / (n * 8)) * Math.PI * 2;
    const r = mid + 2.9 * Math.sin((t * n) / 2);
    return [a + Math.cos(t) * r, v + Math.sin(t) * r] as const;
  });
  d.vine(vine, () => 0.62, true);
  for (let i = 0; i < n; i++) {
    const out = i % 2 ? 1 : -1;
    // In every bend a tendril rolls up, that left the vine where the bend began.
    const t = ((i + 0.5) / n) * Math.PI * 2;
    const r = mid + out * 1.05;
    d.curl(a + Math.cos(t) * r, v + Math.sin(t) * r, 2.35, t - Math.PI / 2 - out * 0.5, -out as 1 | -1, 0.5);
    const [p, q] = [t + 0.095, t - 0.095];
    const far = mid + out * 4;
    d.leaf(
      [a + Math.cos(p) * (mid + out * 3), v + Math.sin(p) * (mid + out * 3)],
      [a + Math.cos(t) * far, v + Math.sin(t) * far],
      [a + Math.cos(q) * (mid + out * 3), v + Math.sin(q) * (mid + out * 3)],
    );
  }
}

/** Whether paving lies on the square itself, where it is white; told by any place in its middle. */
export function onSquare(x: number, z: number): boolean {
  const [a, v] = inSquare(x, z);
  if (a < FIRST || a > 80) return false;
  return Math.abs(v) < (a > 30 ? 62 : 47.2);
}

/** Whether a square of the city has any of the dark stones on it. */
export const inlaid = (x0: number, z0: number, size: number): boolean =>
  SQUARE.x + 80 > x0 && SQUARE.x - 80 < x0 + size && SQUARE.z + 80 > z0 && SQUARE.z - 80 < z0 + size;
