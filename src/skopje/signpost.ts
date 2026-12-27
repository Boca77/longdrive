/** What stands by the kerb where somebody has seen it: traffic signs, posters in frames, and boxes full of wires. */
import { hash2 } from '../core/math';
import { frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import type { Lie } from './lie';
import { INKS, poster } from './plant';
import type { Yard } from './raise';
import { long, write } from './signs';
import { ThingKind, type Tile } from './tile';

const STEEL = rgb(0x9aa0a2);
const RED = rgb(0xc0282a);
const BLUE = rgb(0x1f5aa6);
const WHITE = rgb(0xf4f2ec);
const YELLOW = rgb(0xf0b51f);
const BLACK = rgb(0x26262a);
const BACK = rgb(0x83888a);

/** Corners of a flat shape, from the middle: to the right and up, for somebody who comes along x. */
type Shape = readonly (readonly [number, number])[];
const round = (r: number, n = 18): Shape =>
  Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r] as const;
  });
const up = (r: number): Shape => [
  [-r, -r * 0.62],
  [r, -r * 0.62],
  [0, r * 1.11],
];
const down = (r: number): Shape => up(r).map(([u, v]) => [-u, -v] as const);
const square = (r: number): Shape => [
  [-r, -r],
  [r, -r],
  [r, r],
  [-r, r],
];
const diamond = (r: number): Shape => [
  [0, -r],
  [r, 0],
  [0, r],
  [-r, 0],
];

/** Pastes a shape on, one after the other a hair closer to whoever looks. */
class Plate {
  private d = 0.03;

  constructor(
    private readonly g: GeoBuilder,
    private readonly y: number,
  ) {}

  put(s: Shape, c: Rgb, u = 0, v = 0): this {
    this.d += 0.004;
    const at = (k: number): P3 => [-this.d, this.y + v + s[k]![1], u + s[k]![0]];
    for (let k = 1; k + 1 < s.length; k++) this.g.tri(at(0), at(k), at(k + 1), c);
    return this;
  }

  bar(u0: number, v0: number, u1: number, v1: number, c: Rgb): this {
    return this.put(
      [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ],
      c,
    );
  }

  /** The bare metal one sees from behind. */
  back(s: Shape): this {
    const at = (k: number): P3 => [-0.028, this.y + s[k]![1], s[k]![0]];
    for (let k = 1; k + 1 < s.length; k++) this.g.tri(at(0), at(k + 1), at(k), BACK);
    return this;
  }

  say(text: string, dot: number, c: Rgb, v = 0): this {
    this.d += 0.004;
    write(this.g, text, -long(text, dot) / 2, this.y + v - dot * 3.5, dot, -this.d, c);
    return this;
  }
}

const limit =
  (text: string) =>
  (p: Plate): void => {
    p.back(round(0.3)).put(round(0.3), RED).put(round(0.23), WHITE).say(text, 0.036, BLACK);
  };
const warn =
  (what: (p: Plate) => void) =>
  (p: Plate): void => {
    p.back(up(0.42)).put(up(0.42), RED).put(up(0.31), WHITE);
    what(p);
  };

/** Signs of America: white plates with black words, and yellow ones that warn. */
const plate = (w: number, h: number): Shape => [
  [-w, -h],
  [w, -h],
  [w, h],
  [-w, h],
];
const speed =
  (text: string) =>
  (p: Plate): void => {
    p.back(plate(0.3, 0.38)).put(plate(0.3, 0.38), BLACK).put(plate(0.285, 0.365), WHITE);
    p.say('SPEED', 0.016, BLACK, 0.26).say('LIMIT', 0.016, BLACK, 0.11).say(text, 0.045, BLACK, -0.14);
  };
/** An arrow to the left or to the right. */
const arrow = (p: Plate, s: 1 | -1, r: number, c: Rgb): Plate => {
  const head: Shape = [
    [s * r * 0.35, -r * 0.4],
    [s * r, 0],
    [s * r * 0.35, r * 0.4],
  ];
  return p
    .bar(s > 0 ? -r : -r * 0.4, -r * 0.13, s > 0 ? r * 0.4 : r, r * 0.13, c)
    .put(s > 0 ? head : [...head].reverse(), c);
};
const oneWay =
  (s: 1 | -1) =>
  (p: Plate): void => {
    arrow(p.back(plate(0.45, 0.15)).put(plate(0.45, 0.15), BLACK), s, 0.4, WHITE).say(
      'ONE WAY',
      0.008,
      BLACK,
    );
  };
/** What is forbidden is struck out in red. */
const never =
  (what: (p: Plate) => void) =>
  (p: Plate): void => {
    p.back(square(0.3)).put(square(0.3), WHITE).put(round(0.27), RED).put(round(0.21), WHITE);
    what(p);
    p.put(
      [
        [-0.19, 0.14],
        [0.14, -0.19],
        [0.19, -0.14],
        [-0.14, 0.19],
      ],
      RED,
    );
  };
const LEMON = rgb(0xc8dc2a);
const caution =
  (c: Rgb, what: (p: Plate) => void) =>
  (p: Plate): void => {
    p.back(diamond(0.42)).put(diamond(0.42), BLACK).put(diamond(0.4), c);
    what(p);
  };
const walker = (p: Plate): Plate =>
  p
    .put(round(0.05, 8), BLACK, 0, 0.17)
    .bar(-0.045, -0.04, 0.045, 0.11, BLACK)
    .bar(-0.1, -0.2, -0.04, -0.04, BLACK)
    .bar(0.04, -0.2, 0.1, -0.04, BLACK);

/** By the numbers that `tools/skopje/mapped.py` gives them. */
export const SIGNS: Readonly<Record<number, (p: Plate) => void>> = {
  1: (p) => p.back(down(0.42)).put(down(0.42), RED).put(down(0.3), WHITE),
  2: (p) =>
    p.back(round(0.34, 8)).put(round(0.34, 8), WHITE).put(round(0.32, 8), RED).say('STOP', 0.021, WHITE),
  3: (p) => p.back(diamond(0.4)).put(diamond(0.4), WHITE).put(diamond(0.3), YELLOW),
  4: (p) =>
    p
      .back(square(0.3))
      .put(square(0.3), BLUE)
      .put(up(0.25), WHITE, 0, -0.02)
      .put(round(0.03, 8), BLACK, 0, 0.13)
      .bar(-0.03, -0.02, 0.03, 0.09, BLACK)
      .bar(-0.08, -0.14, -0.03, -0.02, BLACK)
      .bar(0.03, -0.14, 0.08, -0.02, BLACK),
  5: (p) =>
    p
      .back(round(0.3))
      .put(round(0.3), RED)
      .put(round(0.24), BLUE)
      .put(
        [
          [-0.2, 0.15],
          [-0.15, 0.2],
          [0.2, -0.15],
          [0.15, -0.2],
        ].reverse() as [number, number][],
        RED,
      ),
  6: (p) => p.back(square(0.3)).put(square(0.3), WHITE).put(square(0.28), BLUE).say('P', 0.055, WHITE),
  7: (p) => p.back(round(0.3)).put(round(0.3), RED).bar(-0.21, -0.05, 0.21, 0.05, WHITE),
  8: limit('30'),
  9: limit('40'),
  10: limit('50'),
  11: limit('20'),
  12: (p) =>
    p
      .back(round(0.3))
      .put(round(0.3), BLUE)
      .bar(-0.035, -0.2, 0.035, 0.06, WHITE)
      .put(
        [
          [-0.13, 0.04],
          [0.13, 0.04],
          [0, 0.22],
        ],
        WHITE,
      ),
  13: warn((p) => p.bar(-0.12, -0.14, 0.12, -0.08, BLACK).bar(-0.03, -0.08, 0.03, 0.08, BLACK)),
  14: warn((p) => p.bar(-0.17, -0.14, 0.17, -0.1, BLACK).put(round(0.07), BLACK, 0, -0.08)),
  15: (p) => p.back(round(0.3)).put(round(0.3), BLUE).put(round(0.17), WHITE).put(round(0.11), BLUE),
  16: warn((p) => p.bar(-0.025, -0.05, 0.025, 0.15, BLACK).bar(-0.025, -0.14, 0.025, -0.09, BLACK)),
  // From here on, those of America.
  20: oneWay(-1),
  21: oneWay(1),
  22: never((p) => arrow(p, -1, 0.16, BLACK)),
  23: never((p) => arrow(p, 1, 0.16, BLACK)),
  24: never((p) =>
    p
      .bar(-0.09, -0.12, -0.04, 0.1, BLACK)
      .bar(0.04, -0.12, 0.09, 0.1, BLACK)
      .bar(-0.09, 0.07, 0.09, 0.12, BLACK),
  ),
  25: (p) => {
    p.back(plate(0.3, 0.38)).put(plate(0.3, 0.38), WHITE);
    p.say('NO TURN', 0.013, BLACK, 0.2).say('ON', 0.013, BLACK, 0.02).say('RED', 0.018, RED, -0.18);
  },
  ...Object.fromEntries(['15', '20', '25', '30', '35', '40', '45', '50'].map((v, k) => [26 + k, speed(v)])),
  34: caution(LEMON, walker),
  35: caution(LEMON, walker),
  36: caution(YELLOW, (p) => p.bar(-0.03, -0.06, 0.03, 0.18, BLACK).bar(-0.03, -0.17, 0.03, -0.11, BLACK)),
};

/** A poster behind glass, on a foot, with another on its back. */
function panel(y: Yard, x: number, h: number, z: number, angle: number): void {
  const g = y.solid;
  const luck = (n: number): number => hash2(Math.round(x), Math.round(z), 70 + n);
  g.at = frame(x, h, z, angle);
  g.box(-0.1, -0.5, -0.35, 0.1, 0.5, 0.35, shade(BACK, 0.6));
  g.box(-0.11, 0.5, -0.68, 0.11, 2.5, 0.68, shade(BACK, 0.75), { bottom: true });
  for (const back of [0, 1]) {
    g.at = frame(x, h, z, angle + back * Math.PI);
    const [ground, ink, more] = INKS[Math.floor(luck(back) * INKS.length)]! as [Rgb, Rgb, Rgb];
    const at = (u: number, v: number, d: number): P3 => [-d, v, u];
    g.quad(at(-0.6, 0.6, 0.115), at(0.6, 0.6, 0.115), at(0.6, 2.4, 0.115), at(-0.6, 2.4, 0.115), ground);
    g.quad(at(-0.6, 0.6, 0.12), at(0.6, 0.6, 0.12), at(0.6, 1.05, 0.12), at(-0.6, 1.35, 0.12), more);
    poster((u, v) => at(u * 0.6, 0.6 + v * 1.8, 0.125), g, luck(2 + back), ink, more);
  }
  g.reset();
  y.block(x, z, 0.12, 0.66, angle, h - 1, h + 2.5, false);
}

/** Where the wires of a street come together. Most have been painted on, and some lean. */
function cabinet(y: Yard, x: number, h: number, z: number, angle: number): void {
  const g = y.solid;
  const luck = hash2(Math.round(x * 2), Math.round(z * 2), 75);
  const c = rgb(luck < 0.6 ? 0xb9bab3 : luck < 0.85 ? 0x8f9a90 : 0xcfc8b6);
  const tall = 1.05 + 0.5 * ((luck * 7) % 1);
  g.at = frame(x, h, z, angle + (luck - 0.5) * 0.12);
  g.box(-0.17, -0.4, -0.42, 0.17, 0.12, 0.42, rgb(0x9b968c));
  g.box(-0.16, 0.12, -0.4, 0.16, tall, 0.4, c, { base: shade(c, 0.82) });
  g.box(-0.19, tall, -0.43, 0.19, tall + 0.05, 0.43, shade(c, 0.9), { bottom: true });
  g.box(0.16, 0.18, -0.01, 0.168, tall - 0.04, 0.01, shade(c, 0.5));
  if ((luck * 13) % 1 < 0.5) g.box(0.16, 0.3, -0.32, 0.17, 0.7, -0.05, INKS[Math.floor(luck * 97) % 5]![0]!);
  g.reset();
  y.block(x, z, 0.17, 0.4, angle, h - 1, h + tall, false);
}

/** What only stands along the streets of America: hydrants, white here, meters, boxes for letters, and hoops for bicycles. */
const KERB: Partial<Record<number, (g: GeoBuilder, y: Yard, at: [number, number, number, number]) => void>> =
  {
    [ThingKind.Hydrant]: (g, y, [x, h, z]) => {
      const c = rgb(0xe4e2da);
      g.cylinder(0, -0.2, 0, 0.17, 0.08, 0.17, 10, c);
      g.cylinder(0, 0.08, 0, 0.12, 0.62, 0.12, 10, c, { cap: false });
      g.cylinder(
        0,
        0.62,
        0,
        0.15,
        0.82,
        0.05,
        10,
        rgb(hash2(Math.round(x), Math.round(z), 8) < 0.8 ? 0xe4e2da : 0x3f6fa5),
      );
      g.box(-0.21, 0.4, -0.06, 0.21, 0.53, 0.06, shade(c, 0.9), { bottom: true });
      g.box(-0.07, 0.36, 0, 0.07, 0.52, 0.2, shade(c, 0.9), { bottom: true });
      y.block(x, z, 0.16, 0.16, 0, h - 1, h + 0.8, false);
    },
    [ThingKind.Meter]: (g, y, [x, h, z]) => {
      g.cylinder(0, -0.2, 0, 0.035, 1.1, 0.035, 6, STEEL, { cap: false });
      g.box(-0.09, 1.1, -0.07, 0.09, 1.38, 0.07, rgb(0x4a4f53), { bottom: true });
      g.cylinder(0, 1.38, 0, 0.09, 1.46, 0.03, 8, rgb(0x4a4f53));
      g.box(-0.05, 1.22, 0.07, 0.05, 1.32, 0.08, rgb(0xb9c4b0));
      y.block(x, z, 0.05, 0.05, 0, h - 1, h + 1.4, false);
    },
    [ThingKind.Mailbox]: (g, y, [x, h, z, angle]) => {
      const c = rgb(0x27417c);
      for (const u of [-0.22, 0.22])
        for (const v of [-0.2, 0.2]) g.box(u - 0.03, -0.2, v - 0.03, u + 0.03, 0.16, v + 0.03, c);
      g.box(-0.27, 0.14, -0.26, 0.27, 1.05, 0.26, c, { bottom: true });
      g.box(-0.27, 1.05, -0.17, 0.27, 1.24, 0.17, c);
      g.box(-0.2, 0.86, 0.26, 0.2, 0.98, 0.3, shade(c, 1.4), { bottom: true });
      y.block(x, z, 0.27, 0.26, angle, h - 1, h + 1.2, false);
    },
    [ThingKind.Rack]: (g, y, [x, h, z, angle]) => {
      g.beam([-0.3, -0.2, 0], [-0.3, 0.8, 0], 0.025, STEEL);
      g.beam([0.3, -0.2, 0], [0.3, 0.8, 0], 0.025, STEEL);
      g.beam([-0.3, 0.8, 0], [0.3, 0.8, 0], 0.025, STEEL);
      y.block(x, z, 0.3, 0.04, angle, h - 1, h + 0.8, false);
    },
  };

export function putPosts(lie: Lie, tile: Tile, near: (x: number, z: number) => Yard): void {
  for (const { kind, x, z, angle, r } of tile.things) {
    const small = KERB[kind];
    if (small) {
      const y = near(x, z);
      const h = lie.height(x, z) + 0.1;
      y.solid.at = frame(x, h, z, angle);
      small(y.solid, y, [x, h, z, angle]);
      y.solid.reset();
      continue;
    }
    if (kind !== ThingKind.Sign && kind !== ThingKind.Panel && kind !== ThingKind.Cabinet) continue;
    const y = near(x, z);
    const h = lie.height(x, z) + 0.1;
    if (kind === ThingKind.Panel) panel(y, x, h, z, angle);
    else if (kind === ThingKind.Cabinet) cabinet(y, x, h, z, angle);
    else {
      const g = y.solid;
      const what = Math.round(r * 4);
      const at = 2.35 + (what === 1 || what === 3 ? 0.1 : 0);
      g.at = frame(x, h, z, angle);
      g.cylinder(0, -0.4, 0, 0.028, at + 0.3, 0.028, 6, STEEL);
      SIGNS[what]?.(new Plate(g, at));
      g.reset();
      y.block(x, z, 0.05, 0.05, 0, h - 1, h + 2.6, false);
    }
  }
}
