/**
 * The animals of the zoo, each as long and as high as it is in life. All are drawn at the middle of the frame that is
 * set, look along x and stand on nought.
 */
import { hash2 } from '../core/math';
import { bar, ellipsoid, type Tint } from '../render/curves';
import { type GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';

const EYE = rgb(0x17140f);
const BONE = rgb(0xd9cdb2);
const HORN = rgb(0x4a4036);

type Horns = 'bull' | 'curl' | 'spear' | 'antler' | 'goat' | 'stub';

interface Beast {
  /** From chest to rump, and from the ground to the shoulder. */
  long: number;
  high: number;
  /** Half as thick as the body is, at the rump, the belly and the chest. */
  girth: readonly [number, number, number];
  neck: number;
  /** How steep the neck goes up, in degrees. */
  rise: number;
  /** Half as thick as the neck at both ends. */
  throat: readonly [number, number];
  /** How long the head is, and half as thick at the ears and the nose. */
  head: readonly [number, number, number];
  leg: number;
  tail?: readonly [number, number];
  ears?: number;
  horns?: Horns;
  coat: Tint;
  legs?: Tint;
  face?: Tint;
  mane?: Rgb;
  /** One after the other from the shoulder back: how high, and how long. */
  humps?: readonly (readonly [number, number, number])[];
  trunk?: boolean;
  /** Points along the back, more where the coat has stripes. */
  fine?: number;
}

const plain = (c: number, belly = 1.18): Tint => {
  const top = rgb(c);
  const low = shade(top, belly);
  return ([, y]) => (y < 0.62 ? low : top);
};
const two = (top: number, low: number, at: number): Tint => {
  const [a, b] = [rgb(top), rgb(low)];
  return ([, y]) => (y > at ? a : b);
};
const spots = (ground: number, spot: number, size: number): Tint => {
  const [a, b] = [rgb(ground), rgb(spot)];
  return ([x, y, z]) => (hash2(Math.round(x / size), Math.round((y + z * 0.7) / size) + 40, 5) > 0.5 ? b : a);
};
/** Spots no larger than a hand: another one at every point there is. */
const speckled = (ground: number, spot: number, share = 0.5): Tint => {
  const [a, b] = [rgb(ground), rgb(spot)];
  return ([x, y, z]) => (hash2(Math.round(x * 97), Math.round(y * 89 + z * 53), 5) < share ? b : a);
};
const bars = (ground: number, bar: number, every: number, slant = 0.25): Tint => {
  const [a, b] = [rgb(ground), rgb(bar)];
  return ([x, y]) => (Math.sin(((x + y * slant) / every) * Math.PI * 2) > 0.05 ? b : a);
};

const BEASTS = {
  elephant: {
    long: 3,
    high: 2.75,
    girth: [0.78, 0.98, 0.85],
    neck: 0.6,
    rise: 12,
    throat: [0.6, 0.52],
    head: [0.75, 0.52, 0.3],
    leg: 0.27,
    tail: [1, 0.05],
    trunk: true,
    coat: rgb(0x9b948a),
  },
  hippo: {
    long: 2.7,
    high: 1.45,
    girth: [0.62, 0.74, 0.62],
    neck: 0.5,
    rise: 0,
    throat: [0.5, 0.42],
    head: [0.95, 0.36, 0.36],
    leg: 0.2,
    tail: [0.3, 0.04],
    ears: 0.12,
    coat: two(0x6b625f, 0x9d7f79, 0.55),
  },
  giraffe: {
    long: 1.9,
    high: 3,
    girth: [0.4, 0.55, 0.5],
    neck: 2.3,
    rise: 62,
    throat: [0.34, 0.16],
    head: [0.68, 0.17, 0.1],
    leg: 0.1,
    tail: [0.9, 0.03],
    ears: 0.2,
    horns: 'stub',
    coat: spots(0xe9cf9c, 0x9a5a2a, 0.24),
    legs: rgb(0xe3cba0),
    face: rgb(0xcda06a),
    mane: rgb(0x8b5a30),
    fine: 20,
  },
  zebra: {
    long: 1.6,
    high: 1.3,
    girth: [0.32, 0.36, 0.32],
    neck: 0.65,
    rise: 42,
    throat: [0.23, 0.15],
    head: [0.5, 0.15, 0.09],
    leg: 0.06,
    tail: [0.55, 0.04],
    ears: 0.15,
    coat: bars(0xf0ede6, 0x201d1c, 0.17),
    mane: rgb(0x2a2624),
    fine: 28,
  },
  horse: {
    long: 1.6,
    high: 1.35,
    girth: [0.33, 0.38, 0.33],
    neck: 0.7,
    rise: 38,
    throat: [0.25, 0.16],
    head: [0.52, 0.16, 0.09],
    leg: 0.065,
    tail: [0.8, 0.06],
    ears: 0.12,
    coat: two(0xb58a58, 0xe0cda6, 0.72),
    legs: rgb(0x4a3727),
    mane: rgb(0x2e2420),
  },
  pony: {
    long: 1.15,
    high: 0.95,
    girth: [0.28, 0.33, 0.28],
    neck: 0.45,
    rise: 36,
    throat: [0.21, 0.14],
    head: [0.38, 0.14, 0.08],
    leg: 0.055,
    tail: [0.6, 0.07],
    ears: 0.09,
    coat: spots(0xefe9df, 0x7a4a2c, 0.55),
    mane: rgb(0xe8dcc4),
    fine: 7,
  },
  donkey: {
    long: 1.2,
    high: 1.05,
    girth: [0.27, 0.32, 0.27],
    neck: 0.5,
    rise: 40,
    throat: [0.19, 0.13],
    head: [0.44, 0.14, 0.08],
    leg: 0.05,
    tail: [0.6, 0.03],
    ears: 0.25,
    coat: two(0xa79a8b, 0xdcd4c6, 0.62),
    mane: rgb(0x4b4038),
  },
  camel: {
    long: 1.9,
    high: 1.85,
    girth: [0.42, 0.52, 0.46],
    neck: 1.05,
    rise: 30,
    throat: [0.33, 0.17],
    head: [0.5, 0.17, 0.11],
    leg: 0.095,
    tail: [0.5, 0.03],
    ears: 0.09,
    humps: [
      [0.42, 0.42, 0.34],
      [-0.42, 0.42, 0.34],
    ],
    coat: plain(0x9a6a3e, 0.8),
    mane: rgb(0x5c3a20),
  },
  llama: {
    long: 1.1,
    high: 1.05,
    girth: [0.3, 0.33, 0.3],
    neck: 0.75,
    rise: 68,
    throat: [0.19, 0.14],
    head: [0.3, 0.14, 0.08],
    leg: 0.085,
    tail: [0.2, 0.09],
    ears: 0.15,
    coat: rgb(0xd2b283),
  },
  bison: {
    long: 2.2,
    high: 1.75,
    girth: [0.42, 0.55, 0.62],
    neck: 0.4,
    rise: -14,
    throat: [0.5, 0.36],
    head: [0.6, 0.3, 0.17],
    leg: 0.1,
    tail: [0.7, 0.04],
    ears: 0.12,
    horns: 'bull',
    humps: [[0.55, 0.3, 0.5]],
    coat: ([x]: P3) => (x > 0.35 ? rgb(0x40291b) : rgb(0x69482f)),
    face: rgb(0x38241a),
  },
  highland: {
    long: 1.9,
    high: 1.3,
    girth: [0.42, 0.5, 0.46],
    neck: 0.4,
    rise: 8,
    throat: [0.36, 0.26],
    head: [0.45, 0.22, 0.14],
    leg: 0.1,
    tail: [0.8, 0.05],
    ears: 0.14,
    horns: 'bull',
    coat: rgb(0xb3763f),
    mane: rgb(0xc48a50),
  },
  gnu: {
    long: 1.6,
    high: 1.35,
    girth: [0.3, 0.38, 0.38],
    neck: 0.5,
    rise: 10,
    throat: [0.29, 0.2],
    head: [0.55, 0.17, 0.1],
    leg: 0.055,
    tail: [0.8, 0.05],
    ears: 0.14,
    horns: 'bull',
    coat: bars(0x6d625a, 0x4d443f, 0.3),
    face: rgb(0x2a2523),
    mane: rgb(0x241f1d),
    fine: 16,
  },
  eland: {
    long: 1.9,
    high: 1.55,
    girth: [0.36, 0.46, 0.42],
    neck: 0.65,
    rise: 26,
    throat: [0.31, 0.2],
    head: [0.45, 0.17, 0.09],
    leg: 0.07,
    tail: [0.7, 0.03],
    ears: 0.17,
    horns: 'spear',
    coat: rgb(0xb98a57),
    mane: rgb(0x5b3f28),
  },
  deer: {
    long: 1.05,
    high: 0.88,
    girth: [0.2, 0.24, 0.21],
    neck: 0.45,
    rise: 48,
    throat: [0.14, 0.09],
    head: [0.3, 0.1, 0.05],
    leg: 0.034,
    tail: [0.18, 0.03],
    ears: 0.12,
    coat: speckled(0xa06c40, 0xdcc09a, 0.24),
    legs: rgb(0xc9a479),
    face: rgb(0x9a6f49),
    fine: 12,
  },
  sheep: {
    long: 0.95,
    high: 0.8,
    girth: [0.28, 0.33, 0.29],
    neck: 0.25,
    rise: 34,
    throat: [0.2, 0.13],
    head: [0.28, 0.11, 0.07],
    leg: 0.04,
    tail: [0.4, 0.05],
    ears: 0.1,
    coat: rgb(0xd8ceb8),
    legs: rgb(0xb3a58d),
    face: rgb(0x2c2724),
    horns: 'curl',
  },
  goat: {
    long: 0.85,
    high: 0.72,
    girth: [0.2, 0.25, 0.21],
    neck: 0.3,
    rise: 48,
    throat: [0.14, 0.09],
    head: [0.25, 0.09, 0.05],
    leg: 0.035,
    tail: [0.12, 0.03],
    ears: 0.11,
    horns: 'goat',
    coat: ([x]: P3) => (x > 0.12 ? rgb(0x7c4a28) : rgb(0xe4ddd0)),
    legs: rgb(0xcfc2ac),
    face: rgb(0x5a3520),
  },
  tahr: {
    long: 1.15,
    high: 0.95,
    girth: [0.24, 0.3, 0.29],
    neck: 0.35,
    rise: 42,
    throat: [0.23, 0.13],
    head: [0.28, 0.11, 0.06],
    leg: 0.045,
    tail: [0.15, 0.03],
    ears: 0.1,
    horns: 'goat',
    coat: rgb(0x8d6643),
    mane: rgb(0xb08a5e),
  },
  pig: {
    long: 0.8,
    high: 0.5,
    girth: [0.2, 0.25, 0.21],
    neck: 0.12,
    rise: 0,
    throat: [0.2, 0.17],
    head: [0.28, 0.16, 0.07],
    leg: 0.04,
    tail: [0.18, 0.015],
    ears: 0.12,
    coat: ([x, y]: P3) => (x > 0.22 && x < 0.42 ? rgb(0xe8d8cf) : y < 0.22 ? rgb(0xc9a096) : rgb(0x37322f)),
    legs: rgb(0xd3aa9d),
    face: rgb(0x3a3431),
    fine: 8,
  },
  lion: {
    long: 1.6,
    high: 1.05,
    girth: [0.24, 0.27, 0.29],
    neck: 0.4,
    rise: 24,
    throat: [0.26, 0.2],
    head: [0.36, 0.18, 0.11],
    leg: 0.085,
    tail: [0.9, 0.03],
    ears: 0.08,
    coat: rgb(0xc9995c),
    mane: rgb(0x6d3f1f),
  },
  lioness: {
    long: 1.45,
    high: 0.95,
    girth: [0.22, 0.24, 0.24],
    neck: 0.35,
    rise: 24,
    throat: [0.2, 0.17],
    head: [0.34, 0.16, 0.1],
    leg: 0.075,
    tail: [0.85, 0.03],
    ears: 0.08,
    coat: rgb(0xcfa56c),
  },
  tiger: {
    long: 1.7,
    high: 1,
    girth: [0.25, 0.28, 0.27],
    neck: 0.35,
    rise: 16,
    throat: [0.24, 0.2],
    head: [0.36, 0.19, 0.12],
    leg: 0.09,
    tail: [0.9, 0.05],
    ears: 0.08,
    coat: bars(0xd9812f, 0x241a14, 0.21, 0.1),
    fine: 26,
  },
  leopard: {
    long: 1.15,
    high: 0.68,
    girth: [0.17, 0.19, 0.18],
    neck: 0.25,
    rise: 18,
    throat: [0.16, 0.13],
    head: [0.26, 0.13, 0.08],
    leg: 0.055,
    tail: [0.8, 0.035],
    ears: 0.06,
    coat: speckled(0xd9a654, 0x3a2715, 0.42),
    fine: 16,
  },
  lynx: {
    long: 0.9,
    high: 0.65,
    girth: [0.17, 0.18, 0.16],
    neck: 0.2,
    rise: 34,
    throat: [0.13, 0.12],
    head: [0.2, 0.12, 0.07],
    leg: 0.055,
    tail: [0.15, 0.05],
    ears: 0.13,
    coat: speckled(0xbd9a72, 0x7d6246, 0.4),
    fine: 14,
  },
  wolf: {
    long: 1.05,
    high: 0.78,
    girth: [0.17, 0.19, 0.2],
    neck: 0.32,
    rise: 26,
    throat: [0.19, 0.14],
    head: [0.36, 0.13, 0.05],
    leg: 0.045,
    tail: [0.5, 0.07],
    ears: 0.1,
    coat: two(0x77705f, 0xc2b69c, 0.6),
  },
  bear: {
    long: 1.5,
    high: 1.05,
    girth: [0.4, 0.42, 0.37],
    neck: 0.3,
    rise: 8,
    throat: [0.33, 0.25],
    head: [0.42, 0.22, 0.1],
    leg: 0.12,
    ears: 0.09,
    coat: ([x]: P3) => (x > 0.85 ? rgb(0xa98254) : rgb(0x5e4027)),
    face: rgb(0xa98254),
    legs: rgb(0x40291a),
  },
  coati: {
    long: 0.5,
    high: 0.28,
    girth: [0.09, 0.1, 0.08],
    neck: 0.1,
    rise: 10,
    throat: [0.07, 0.06],
    head: [0.2, 0.055, 0.02],
    leg: 0.028,
    tail: [0.5, 0.03],
    ears: 0.03,
    coat: rgb(0x5b4031),
  },
} satisfies Record<string, Beast>;

export type BeastKind = keyof typeof BEASTS;

/** Along some values, evenly, as if they were joined by lines. */
const along = (v: readonly number[], t: number): number => {
  const k = Math.min(v.length - 2, Math.floor(t * (v.length - 1)));
  const f = t * (v.length - 1) - k;
  return v[k]! * (1 - f) + v[k + 1]! * f;
};

function horn(g: GeoBuilder, sort: Horns, [x, y]: readonly [number, number], r: number): void {
  for (const s of [1, -1]) {
    const at = (a: number, b: number, c: number): P3 => [x + a * r, y + b * r, s * c * r];
    if (sort === 'stub') bar(g, [at(0, 0.6, 0.5), at(-0.2, 1.9, 0.6)], r * 0.18, HORN, 5);
    else if (sort === 'bull')
      bar(
        g,
        [at(0, 0.6, 0.8), at(0, 0.7, 1.7), at(0.2, 1.3, 2.3), at(0.1, 2.1, 2.1)],
        (t) => r * (0.24 - 0.2 * t),
        BONE,
        5,
      );
    else if (sort === 'spear')
      bar(g, [at(0, 0.7, 0.5), at(-1.2, 2.2, 0.9), at(-2.4, 3.6, 1.2)], (t) => r * (0.2 - 0.17 * t), HORN, 5);
    else if (sort === 'goat')
      bar(
        g,
        [at(0, 0.7, 0.4), at(-0.7, 2.2, 0.7), at(-2, 2.9, 1.1), at(-3.1, 2.5, 1.5)],
        (t) => r * (0.3 - 0.24 * t),
        HORN,
        5,
      );
    else if (sort === 'curl')
      bar(
        g,
        [at(-0.2, 0.7, 0.5), at(-1.3, 0.9, 1.1), at(-1.6, -0.3, 1.5), at(-0.6, -1, 1.7), at(0.2, -0.4, 1.8)],
        (t) => r * (0.34 - 0.26 * t),
        BONE,
        6,
      );
    else {
      bar(g, [at(0, 0.8, 0.5), at(-1.2, 2.6, 1.6), at(-0.9, 5, 2.4)], (t) => r * (0.2 - 0.1 * t), HORN, 5);
      for (const [a, b, c] of [
        [1, 1.8, 1.1],
        [-2.6, 4.6, 2.7],
        [0.6, 5.6, 2.6],
      ] as const)
        bar(g, [at(-0.8, Math.max(1.4, b - 1.3), c - 0.3), at(a, b, c)], r * 0.12, HORN, 4);
    }
  }
}

export interface Way {
  /** Lies with its legs under it, or has its nose to the ground. */
  lie?: boolean;
  graze?: boolean;
  size?: number;
  antlers?: boolean;
  coat?: Rgb;
}

/** Something on four legs. */
export function beast(g: GeoBuilder, kind: BeastKind, way: Way = {}): void {
  const b: Beast = BEASTS[kind];
  const s = way.size ?? 1;
  const [l, r] = [b.long * s, b.girth.map((v) => v * s)];
  const coat = way.coat ?? b.coat;
  const down = way.lie ? b.high - b.girth[1]! * 1.92 : 0;
  const back = (b.high - down) * s;
  const n = b.fine ?? 5;
  const mid = (t: number): number => back - along(r, t) - (kind === 'giraffe' ? (1 - t) * 0.42 * s : 0);
  // Stripes and spots are laid out on the animal as it is, not on how large it is drawn.
  const skin: Tint =
    typeof coat === 'function' ? ([x, y, z]: P3) => coat([x / s, y / s + down, z / s]) : (coat as Rgb);
  const spine = Array.from({ length: n + 1 }, (_, i): P3 => [-l / 2 + (l * i) / n, mid(i / n), 0]);
  bar(g, spine, (t) => along(r, t) * (t === 0 || t === 1 ? 0.8 : 1), skin, 10);
  for (const [x, h, w] of b.humps ?? [])
    ellipsoid(g, [x * s, back - 0.08 * s, 0], [w * s, h * s, r[2]! * 0.6], skin, 8, 5);
  const rise = ((way.graze ? -48 : way.lie ? Math.max(b.rise, 20) : b.rise) * Math.PI) / 180;
  const root: P3 = [l / 2 - r[2]! * 0.25, mid(1) + (way.graze ? 0 : r[2]! * 0.3), 0];
  const neck = b.neck * s * (way.graze ? 1.15 : 1);
  const nape: P3 = [root[0] + Math.cos(rise) * neck, root[1] + Math.sin(rise) * neck, 0];
  const steps = Math.max(2, Math.round((n * b.neck) / b.long));
  const throat = Array.from({ length: steps + 1 }, (_, i): P3 => {
    const t = i / steps;
    return [root[0] + (nape[0] - root[0]) * t, root[1] + (nape[1] - root[1]) * t, 0];
  });
  bar(g, throat, (t) => (b.throat[0] + (b.throat[1] - b.throat[0]) * t) * s, skin, 9);
  const [long, h0, h1] = b.head.map((v) => v * s) as [number, number, number];
  const nod = way.graze ? -0.95 : kind === 'giraffe' || kind === 'llama' || kind === 'camel' ? -0.12 : -0.5;
  const nose: P3 = [nape[0] + Math.cos(nod) * long, nape[1] + Math.sin(nod) * long, 0];
  const mix = (t: number): P3 => [nape[0] + (nose[0] - nape[0]) * t, nape[1] + (nose[1] - nape[1]) * t, 0];
  const face = b.face ?? (typeof coat === 'function' && !b.fine ? skin : (b.face ?? skin));
  bar(g, [mix(0), mix(0.4), mix(1)], (t) => (t < 0.7 ? h0 * (1 - t * 0.25) : h1), face, 8);
  for (const e of [1, -1]) {
    const eye = mix(0.36);
    ellipsoid(g, [eye[0], eye[1] + h0 * 0.42, e * h0 * 0.72], [h0 * 0.13, h0 * 0.13, h0 * 0.1], EYE, 5, 3);
    if (b.ears) {
      const c = typeof face === 'function' ? face(nape) : (face as Rgb);
      bar(
        g,
        [
          [nape[0], nape[1] + h0 * 0.6, e * h0 * 0.6],
          [nape[0] - 0.03 * s, nape[1] + h0 * 0.6 + b.ears * s * 0.8, e * (h0 * 0.7 + b.ears * s * 0.5)],
        ],
        (t) => b.ears! * s * (0.26 - 0.18 * t),
        c,
        5,
      );
    }
  }
  if (b.horns) horn(g, b.horns, [nape[0], nape[1] + h0 * 0.2], h0);
  if (way.antlers) horn(g, 'antler', [nape[0], nape[1] + h0 * 0.2], h0);
  if (b.mane) {
    if (kind === 'lion')
      bar(
        g,
        [
          [root[0] - 0.1 * s, root[1] - 0.05 * s, 0],
          [root[0] + (nape[0] - root[0]) * 0.6, root[1] + (nape[1] - root[1]) * 0.6, 0],
          [nape[0] + 0.05 * s, nape[1], 0],
        ],
        (t) => (0.3 + 0.12 * Math.sin(t * Math.PI)) * s * (t > 0.9 ? 0.8 : 1),
        b.mane,
        10,
      );
    else {
      // Hair along the neck, or hanging under it.
      const low = kind === 'camel' || kind === 'gnu' || kind === 'tahr' || kind === 'eland' ? -1 : 1;
      bar(
        g,
        throat.map(([x, y], i): P3 => {
          const w = (b.throat[0] + ((b.throat[1] - b.throat[0]) * i) / steps) * s * 0.92;
          return [x - Math.sin(rise) * w * low, y + Math.cos(rise) * w * low, 0];
        }),
        0.055 * s * (kind === 'highland' ? 2 : 1),
        b.mane,
        5,
      );
    }
  }
  if (b.trunk) {
    bar(
      g,
      [
        nose,
        [nose[0] + 0.28 * s, nose[1] - 0.45 * s, 0],
        [nose[0] + 0.3 * s, nose[1] - 1.05 * s, 0],
        [nose[0] + 0.42 * s, nose[1] - 1.35 * s, 0],
      ],
      (t) => (0.25 - 0.17 * t) * s,
      skin,
      8,
    );
    for (const e of [1, -1]) {
      ellipsoid(
        g,
        [nape[0] - 0.12 * s, nape[1] - 0.12 * s, e * 0.62 * s],
        [0.42 * s, 0.6 * s, 0.07 * s],
        shade(coat as Rgb, 0.93),
        9,
        5,
      );
      bar(
        g,
        [
          [nose[0] - 0.05 * s, nose[1] - 0.05 * s, e * 0.2 * s],
          [nose[0] + 0.35 * s, nose[1] - 0.3 * s, e * 0.26 * s],
        ],
        0.045 * s,
        BONE,
        5,
      );
    }
  }
  if (b.tail) {
    const [t, w] = [b.tail[0] * s, b.tail[1] * s];
    const x = -l / 2 - r[0]! * 0.45;
    const y = mid(0) + r[0]! * 0.45;
    const c =
      b.mane && kind !== 'lion' ? b.mane : typeof skin === 'function' ? skin([x, y, 0]) : (skin as Rgb);
    bar(
      g,
      [
        [x, y, 0],
        [x - t * 0.25, y - t * 0.35, 0.03 * s],
        [x - t * 0.3, Math.max(0.04, y - t), 0.08 * s],
      ],
      w,
      c,
      5,
    );
  }
  const stand = b.legs ?? skin;
  const w = b.leg * s;
  for (const e of [1, -1])
    for (const f of [1, -1]) {
      const x = f * l * 0.36 + e * f * 0.05 * s;
      const z = e * r[f > 0 ? 2 : 0]! * 0.56;
      const top = mid(f > 0 ? 0.86 : 0.14);
      if (way.lie)
        bar(
          g,
          [
            [x, top * 0.7, z * 1.5],
            [x + 0.3 * f * s * b.high * 0.5, w, z * 1.7],
            [x + 0.55 * s * b.high * 0.7, w * 0.9, z * 1.6],
          ],
          (t) => w * (1.5 - 0.6 * t),
          stand,
          6,
        );
      else
        bar(
          g,
          [
            [x, top, z],
            [x + (f > 0 ? 0.02 : -0.07) * s * b.high, top * 0.48, z],
            [x + e * 0.04 * s, w * 0.5, z],
          ],
          (t) => w * (t < 0.3 ? 1.75 : t < 0.8 ? 1.05 : 1),
          stand,
          7,
        );
    }
}

interface Fowl {
  body: readonly [number, number, number];
  legs: number;
  neck: number;
  /** How far forward the neck leans. */
  lean: number;
  thin: number;
  head: number;
  beak: readonly [number, number];
  coat: Rgb;
  throat: Rgb;
  crown: Rgb;
  bill: Rgb;
  tail: number;
  train?: Rgb;
}

const f = (v: Fowl): Fowl => v;
const FOWLS = {
  ostrich: f({
    body: [0.55, 0.38, 0.36],
    legs: 1.1,
    neck: 0.95,
    lean: 0.2,
    thin: 0.055,
    head: 0.09,
    beak: [0.12, 0.05],
    coat: rgb(0x2c2826),
    throat: rgb(0xb9a08c),
    crown: rgb(0xa58d78),
    bill: rgb(0xb59a80),
    tail: 0.28,
    train: rgb(0xe9e4da),
  }),
  emu: f({
    body: [0.5, 0.33, 0.32],
    legs: 0.8,
    neck: 0.6,
    lean: 0.24,
    thin: 0.06,
    head: 0.08,
    beak: [0.1, 0.04],
    coat: rgb(0x5d4c3d),
    throat: rgb(0x4d5a66),
    crown: rgb(0x2f2a27),
    bill: rgb(0x2f2a27),
    tail: 0.2,
  }),
  crane: f({
    body: [0.3, 0.16, 0.15],
    legs: 0.55,
    neck: 0.5,
    lean: 0.15,
    thin: 0.035,
    head: 0.05,
    beak: [0.1, 0.02],
    coat: rgb(0x9da3a8),
    throat: rgb(0xb7bcc0),
    crown: rgb(0xd8b04a),
    bill: rgb(0x4d4d4d),
    tail: 0.2,
    train: rgb(0x7a3f22),
  }),
  goose: f({
    body: [0.3, 0.16, 0.15],
    legs: 0.12,
    neck: 0.3,
    lean: 0.1,
    thin: 0.04,
    head: 0.055,
    beak: [0.08, 0.03],
    coat: rgb(0xeeebe2),
    throat: rgb(0xf2f0ea),
    crown: rgb(0xf2f0ea),
    bill: rgb(0xe27a24),
    tail: 0.12,
  }),
  greylag: f({
    body: [0.3, 0.16, 0.15],
    legs: 0.12,
    neck: 0.28,
    lean: 0.1,
    thin: 0.04,
    head: 0.055,
    beak: [0.07, 0.03],
    coat: rgb(0x7b7265),
    throat: rgb(0x8d8475),
    crown: rgb(0x7b7265),
    bill: rgb(0xe08a50),
    tail: 0.12,
    train: rgb(0xe9e5db),
  }),
  duck: f({
    body: [0.2, 0.1, 0.1],
    legs: 0,
    neck: 0.1,
    lean: 0.05,
    thin: 0.035,
    head: 0.05,
    beak: [0.06, 0.02],
    coat: rgb(0x8d8578),
    throat: rgb(0x6a4028),
    crown: rgb(0x1f6a45),
    bill: rgb(0xd9b13a),
    tail: 0.08,
  }),
  swan: f({
    body: [0.5, 0.22, 0.24],
    legs: 0,
    neck: 0.62,
    lean: 0.12,
    thin: 0.045,
    head: 0.06,
    beak: [0.1, 0.03],
    coat: rgb(0x2a2829),
    throat: rgb(0x2a2829),
    crown: rgb(0x2a2829),
    bill: rgb(0xc62f27),
    tail: 0.14,
  }),
  peacock: f({
    body: [0.3, 0.17, 0.15],
    legs: 0.28,
    neck: 0.38,
    lean: 0.12,
    thin: 0.05,
    head: 0.05,
    beak: [0.05, 0.015],
    coat: rgb(0x2c6f73),
    throat: rgb(0x1c3fae),
    crown: rgb(0x1c3fae),
    bill: rgb(0xa9a08f),
    tail: 1.15,
    train: rgb(0x2f7a4a),
  }),
  pheasant: f({
    body: [0.19, 0.11, 0.1],
    legs: 0.14,
    neck: 0.13,
    lean: 0.08,
    thin: 0.05,
    head: 0.05,
    beak: [0.04, 0.015],
    coat: rgb(0xb3261c),
    throat: rgb(0xe08a1f),
    crown: rgb(0xe9b62a),
    bill: rgb(0xcfb060),
    tail: 0.6,
    train: rgb(0x8d6a3c),
  }),
};
export type FowlKind = keyof typeof FOWLS;

/** Something on two legs, or on the water when it has none to speak of. */
export function fowl(g: GeoBuilder, kind: FowlKind, size = 1): void {
  const b = FOWLS[kind];
  const s = size;
  const [l, h, w] = b.body.map((v) => v * s) as [number, number, number];
  const y = b.legs * s + h * (b.legs ? 0.9 : 0.55);
  ellipsoid(g, [0, y, 0], [l, h, w], b.coat, 10, 7);
  const tail = b.tail * s;
  const c = b.train ?? shade(b.coat, 0.85);
  bar(
    g,
    [
      [-l * 0.7, y + h * 0.2, 0],
      [-l * 0.8 - tail * 0.6, y + (kind === 'peacock' ? -h * 0.4 : h * 0.4), 0],
      [
        -l * 0.8 - tail,
        Math.max(0.05, y + (kind === 'peacock' || kind === 'pheasant' ? -h * 1.8 : h * 0.3)),
        0,
      ],
    ],
    (t) => w * (0.7 - 0.35 * t) * (b.tail > 0.5 ? 0.6 : 1),
    c,
    6,
  );
  const root: P3 = [l * 0.72, y + h * 0.3, 0];
  const top: P3 = [l * 0.72 + b.lean * s, y + h * 0.3 + b.neck * s, 0];
  bar(
    g,
    [root, [root[0] + 0.09 * s, root[1] + b.neck * s * 0.4, 0], top],
    (t) => b.thin * s * (t < 0.2 ? 1.7 : 1),
    b.throat,
    7,
  );
  const q = b.head * s;
  ellipsoid(g, [top[0] + q * 0.3, top[1] + q * 0.4, 0], [q * 1.25, q, q * 0.85], b.crown, 7, 5);
  bar(
    g,
    [
      [top[0] + q * 1.2, top[1] + q * 0.4, 0],
      [top[0] + q * 1.2 + b.beak[0] * s, top[1] + q * 0.1, 0],
    ],
    (t) => b.beak[1] * s * (1 - 0.6 * t),
    b.bill,
    5,
  );
  for (const e of [1, -1]) {
    ellipsoid(
      g,
      [top[0] + q * 0.8, top[1] + q * 0.6, e * q * 0.7],
      [q * 0.18, q * 0.18, q * 0.12],
      EYE,
      5,
      3,
    );
    if (b.legs)
      bar(
        g,
        [
          [0, y - h * 0.6, e * w * 0.5],
          [-0.06 * s, y * 0.5, e * w * 0.5],
          [0.02 * s, 0.02, e * w * 0.5],
          [0.13 * s * (0.4 + b.legs), 0.02, e * w * 0.5],
        ],
        (t) => (b.legs > 0.5 ? 0.05 : 0.018) * s * (1.2 - 0.6 * t),
        kind === 'goose' || kind === 'greylag' ? b.bill : shade(b.throat, 0.85),
        5,
      );
  }
}

const PERCHED = {
  eagle: [0x4a3524, 0x8d6a35, 0xd8b84a, 0.42],
  vulture: [0x7d6650, 0xe9e4d8, 0x8d8a80, 0.55],
  owl: [0x8a6b45, 0x9a7a50, 0x2f2a25, 0.36],
  buzzard: [0x50392a, 0x5e4531, 0xcfae4a, 0.3],
  macaw: [0xc3201d, 0xc3201d, 0xe9e2d2, 0.3],
  parrot: [0x3f9a3d, 0xd3432c, 0xe9e2d2, 0.14],
} as const;

/** A bird that sits upright on something, `size` being from its feet to its crown over 0.7. */
export function perched(g: GeoBuilder, kind: keyof typeof PERCHED): void {
  const [body, head, bill, s] = PERCHED[kind];
  const [coat, crown] = [rgb(body), rgb(head)];
  bar(
    g,
    [
      [-0.32 * s, -0.5 * s, 0],
      [-0.1 * s, 0.2 * s, 0],
      [0.06 * s, 0.9 * s, 0],
      [0.14 * s, 1.35 * s, 0],
    ],
    (t) => s * (t < 0.1 ? 0.16 : t < 0.4 ? 0.36 : t < 0.8 ? 0.42 : 0.26),
    kind === 'macaw' ? ([, y]) => (y > 0.1 && y < 0.55 * s ? rgb(0x2b63b5) : coat) : coat,
    8,
  );
  for (const e of [1, -1])
    ellipsoid(
      g,
      [-0.12 * s, 0.55 * s, e * 0.32 * s],
      [0.24 * s, 0.68 * s, 0.13 * s],
      kind === 'macaw' ? rgb(0x2b63b5) : shade(coat, 0.8),
      7,
      5,
    );
  if (kind === 'vulture') ellipsoid(g, [0.13 * s, 1.36 * s, 0], [0.26 * s, 0.13 * s, 0.26 * s], crown, 8, 4);
  const y = (kind === 'vulture' ? 1.75 : 1.6) * s;
  if (kind === 'vulture')
    bar(
      g,
      [
        [0.14 * s, 1.35 * s, 0],
        [0.24 * s, y, 0],
      ],
      0.1 * s,
      crown,
      6,
    );
  ellipsoid(g, [0.24 * s, y, 0], [0.25 * s, 0.22 * s, 0.2 * s], crown, 7, 5);
  bar(
    g,
    [
      [0.42 * s, y, 0],
      [0.62 * s, y - 0.12 * s, 0],
    ],
    (t) => s * (0.09 - 0.06 * t),
    rgb(bill),
    5,
  );
  if (kind === 'owl')
    for (const e of [1, -1]) {
      bar(
        g,
        [
          [0.2 * s, y + 0.15 * s, e * 0.13 * s],
          [0.12 * s, y + 0.42 * s, e * 0.2 * s],
        ],
        0.045 * s,
        coat,
        4,
      );
      ellipsoid(
        g,
        [0.42 * s, y + 0.04 * s, e * 0.1 * s],
        [0.05 * s, 0.07 * s, 0.07 * s],
        rgb(0xe58a1e),
        6,
        4,
      );
    }
}

/** A penguin, half a metre high, upright. */
export function penguin(g: GeoBuilder, size = 1): void {
  const s = size;
  const [black, white] = [rgb(0x23262b), rgb(0xf1efe8)];
  bar(
    g,
    [
      [-0.02 * s, 0.05 * s, 0],
      [0, 0.24 * s, 0],
      [0.02 * s, 0.42 * s, 0],
      [0.02 * s, 0.52 * s, 0],
    ],
    (t) => s * (t < 0.1 ? 0.09 : t < 0.5 ? 0.14 : t < 0.8 ? 0.11 : 0.07),
    ([x]) => (x > 0.06 * s ? white : black),
    10,
  );
  ellipsoid(g, [0.04 * s, 0.6 * s, 0], [0.08 * s, 0.07 * s, 0.065 * s], black, 7, 5);
  bar(
    g,
    [
      [0.1 * s, 0.6 * s, 0],
      [0.19 * s, 0.58 * s, 0],
    ],
    0.014 * s,
    rgb(0x3a3a3a),
    4,
  );
  for (const e of [1, -1]) {
    bar(
      g,
      [
        [0, 0.42 * s, e * 0.1 * s],
        [-0.02 * s, 0.16 * s, e * 0.18 * s],
      ],
      0.025 * s,
      black,
      5,
    );
    g.box(0, 0, e * 0.06 * s - 0.03 * s, 0.13 * s, 0.03 * s, e * 0.06 * s + 0.03 * s, rgb(0x4a4440));
  }
}

const APES = {
  chimp: [0x26211f, 0x8a6a55, 0.95, 1],
  siamang: [0x1b1918, 0x3a302b, 0.8, 1.25],
  gibbon: [0x5c4530, 0x26211f, 0.55, 1.3],
  macaque: [0x8a7454, 0xc79a82, 0.55, 0.9],
  baboon: [0x8d8676, 0xc78a7c, 0.7, 0.9],
  patas: [0xb06a3a, 0x3a302b, 0.6, 0.95],
  lemur: [0x8e8a86, 0xefece4, 0.42, 0.9],
} as const;
export type ApeKind = keyof typeof APES;

/** A monkey: it sits, or hangs from where its hands hold on, at nought. */
export function ape(g: GeoBuilder, kind: ApeKind, hangs = false): void {
  const [fur, skin, tall, arm] = APES[kind];
  const [c, face] = [rgb(fur), rgb(skin)];
  const s = tall;
  const y = hangs ? -1.35 * s * arm : 0;
  const p = (a: number, b: number, d: number): P3 => [a * s, y + b * s, d * s];
  bar(g, [p(-0.05, 0.12, 0), p(-0.06, 0.4, 0), p(0, 0.68, 0)], (t) => s * (t < 0.7 ? 0.19 : 0.16), c, 9);
  ellipsoid(g, p(0.07, 0.88, 0), [0.14 * s, 0.15 * s, 0.13 * s], c, 8, 6);
  ellipsoid(g, p(0.16, 0.85, 0), [0.08 * s, 0.1 * s, 0.09 * s], face, 7, 5);
  for (const e of [1, -1]) {
    ellipsoid(g, p(0.235, 0.89, e * 0.035), [0.012 * s, 0.016 * s, 0.016 * s], EYE, 4, 3);
    if (hangs)
      bar(
        g,
        [p(0, 0.66, e * 0.16), p(0.06, 0.66 + 0.35 * arm, e * 0.24), [0, 0, e * 0.16 * s]],
        0.05 * s,
        c,
        6,
      );
    else
      bar(g, [p(0, 0.62, e * 0.17), p(0.16, 0.36, e * 0.25), p(0.36, 0.2 * arm, e * 0.16)], 0.052 * s, c, 6);
    bar(
      g,
      hangs
        ? [p(-0.03, 0.12, e * 0.1), p(0.12, -0.1, e * 0.13), p(0.02, -0.34, e * 0.12)]
        : [p(0, 0.1, e * 0.12), p(0.3, 0.3, e * 0.19), p(0.33, 0.03, e * 0.17), p(0.43, 0.02, e * 0.17)],
      0.06 * s,
      c,
      6,
    );
  }
  if (kind === 'lemur')
    bar(
      g,
      Array.from({ length: 13 }, (_, i) => p(-0.15 - i * 0.07, 0.12 + Math.sin(i * 0.35) * 0.55, 0)),
      0.06 * s,
      ([x]) => (Math.sin(x * 45) > 0 ? rgb(0x2a2726) : rgb(0xe9e5dc)),
      7,
    );
  else if (kind === 'patas' || kind === 'baboon')
    bar(g, [p(-0.18, 0.12, 0), p(-0.5, 0.2, 0), p(-0.8, 0.04, 0)], 0.03 * s, c, 5);
}

/** A wallaby that sits up on its hind legs. */
export function wallaby(g: GeoBuilder, size = 1): void {
  const s = size;
  const [c, low] = [rgb(0x8c7a68), rgb(0xc4b7a4)];
  const p = (a: number, b: number, d: number): P3 => [a * s, b * s, d * s];
  bar(
    g,
    [p(-0.12, 0.2, 0), p(-0.04, 0.42, 0), p(0.1, 0.64, 0)],
    (t) => s * (t < 0.2 ? 0.2 : t < 0.7 ? 0.17 : 0.1),
    ([x, y]) => (x > 0.02 * s + (0.5 * s - y) * -0.2 ? low : c),
    9,
  );
  bar(g, [p(0.1, 0.62, 0), p(0.2, 0.8, 0), p(0.38, 0.76, 0)], (t) => s * (t < 0.8 ? 0.075 : 0.035), c, 7);
  bar(g, [p(-0.2, 0.14, 0), p(-0.5, 0.05, 0), p(-0.9, 0.03, 0)], (t) => s * (0.09 - 0.06 * t), c, 6);
  for (const e of [1, -1]) {
    bar(g, [p(0.17, 0.84, e * 0.04), p(0.12, 1, e * 0.08)], (t) => s * (0.035 - 0.015 * t), c, 5);
    bar(
      g,
      [p(-0.1, 0.2, e * 0.14), p(0.12, 0.2, e * 0.17), p(-0.08, 0.04, e * 0.14), p(0.24, 0.03, e * 0.14)],
      0.055 * s,
      c,
      6,
    );
    bar(g, [p(0.08, 0.55, e * 0.08), p(0.2, 0.42, e * 0.07)], 0.025 * s, c, 5);
  }
}

/** Three metres of crocodile. */
export function crocodile(g: GeoBuilder, size = 1): void {
  const s = size;
  const hide: Tint = ([, y]) => (y > 0.14 * s ? rgb(0x4d5236) : rgb(0x8d8a60));
  const p = (a: number, b: number, d: number): P3 => [a * s, b * s, d * s];
  bar(
    g,
    [
      p(-1.7, 0.05, 0.35),
      p(-1.1, 0.09, 0.12),
      p(-0.6, 0.14, 0),
      p(0, 0.17, 0),
      p(0.5, 0.16, 0),
      p(0.8, 0.15, 0),
    ],
    (t) => s * along([0.02, 0.09, 0.17, 0.2, 0.16, 0.12], t),
    hide,
    8,
  );
  bar(g, [p(0.8, 0.16, 0), p(1.05, 0.15, 0), p(1.5, 0.1, 0)], (t) => s * (0.13 - 0.08 * t), hide, 8);
  for (let i = 0; i < 14; i++)
    g.box(
      (-1.3 + i * 0.15) * s,
      0.2 * s,
      -0.02 * s,
      (-1.22 + i * 0.15) * s,
      (0.33 - Math.abs(i - 9) * 0.01) * s,
      0.02 * s,
      rgb(0x3d4129),
    );
  for (const e of [1, -1]) {
    ellipsoid(g, p(0.95, 0.28, e * 0.07), [0.04 * s, 0.04 * s, 0.03 * s], rgb(0xb9a23a), 5, 4);
    for (const x of [0.45, -0.45])
      bar(
        g,
        [p(x, 0.14, e * 0.14), p(x - 0.08, 0.1, e * 0.36), p(x + 0.08, 0.03, e * 0.42)],
        0.045 * s,
        hide,
        5,
      );
  }
}

/** A tortoise under its shell. */
export function tortoise(g: GeoBuilder, size = 1): void {
  const s = size;
  const [shell, skin] = [rgb(0xa98a55), rgb(0x9a8560)];
  ellipsoid(
    g,
    [0, 0.1 * s, 0],
    [0.38 * s, 0.26 * s, 0.29 * s],
    ([x, , z]) => (hash2(Math.round(x * 9), Math.round(z * 9), 3) > 0.5 ? shell : shade(shell, 0.7)),
    12,
    7,
    0,
    Math.PI * 0.6,
  );
  bar(
    g,
    [
      [0.3 * s, 0.12 * s, 0],
      [0.48 * s, 0.2 * s, 0],
    ],
    0.055 * s,
    skin,
    6,
  );
  for (const e of [1, -1])
    for (const x of [0.22, -0.22]) g.cylinder(x * s, 0, e * 0.2 * s, 0.06 * s, 0.14 * s, 0.06 * s, 6, skin);
}

/** A sea lion with its head up. */
export function seaLion(g: GeoBuilder, size = 1): void {
  const s = size;
  const c = rgb(0x4a3a30);
  bar(
    g,
    [
      [-1 * s, 0.12 * s, 0],
      [-0.5 * s, 0.24 * s, 0],
      [0.1 * s, 0.34 * s, 0],
      [0.45 * s, 0.75 * s, 0],
      [0.6 * s, 1.1 * s, 0],
    ],
    (t) => s * along([0.08, 0.24, 0.32, 0.22, 0.13], t),
    c,
    10,
  );
  bar(
    g,
    [
      [0.6 * s, 1.12 * s, 0],
      [0.86 * s, 1.2 * s, 0],
    ],
    (t) => s * (0.13 - 0.07 * t),
    c,
    8,
  );
  for (const e of [1, -1]) {
    bar(
      g,
      [
        [0.2 * s, 0.3 * s, e * 0.24 * s],
        [0.25 * s, 0.05 * s, e * 0.6 * s],
      ],
      (t) => s * (0.1 - 0.06 * t),
      shade(c, 0.8),
      5,
    );
    bar(
      g,
      [
        [-1 * s, 0.1 * s, 0],
        [-1.25 * s, 0.05 * s, e * 0.2 * s],
      ],
      0.05 * s,
      shade(c, 0.8),
      5,
    );
  }
}
