/**
 * The zoo behind its gate: yards with the animals that live there, the houses they sleep in, cages for birds, the garden
 * with two ponds and the canal between walls of stone. Which animal is where comes from pictures of the signs on the
 * fences, that know where they were taken; what the yards look like, from photographs. How large each yard is, is
 * guessed from the paths round it.
 */
import { hash2 } from '../core/math';
import { type GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';
import {
  ape,
  type ApeKind,
  beast,
  type BeastKind,
  crocodile,
  fowl,
  type FowlKind,
  penguin,
  perched,
  tortoise,
  wallaby,
  type Way,
} from './animals';
import { clump, curb, fenced, rock, rod, type Rails, set, tube } from './kit';
import { Lay, type Lie, TILE } from './lie';
import { type Builder, from, onWalls, round, type Spot, stop, within } from './masonry';
import type { Monument } from './monuments';
import { shelf, type Yard } from './raise';
import { long, signOn } from './signs';
import type { Rings, Tile } from './tile';
import outlines from './yards.json';
import { BLANK } from '../render/city/facade';

type P2 = readonly [number, number];
type Line = readonly P2[];

/** Where each yard is. `parks.py` reads it as well, for the sand in them. */
const yards = outlines as unknown as Record<keyof typeof outlines, Line>;

const NAVY = rgb(0x27375c);
const PINE = rgb(0x2f5f49);
const RED_BROWN = rgb(0x5c352c);
const WOOD = rgb(0x84603d);
const LOG = rgb(0x6e5a46);
const BARK = rgb(0x5a4634);
const BOARDS = rgb(0x6f3a28);
const TIMBER = rgb(0xc58a4c);
const GREEN = rgb(0x2f6b45);
const PLASTER = rgb(0xd9ab8e);
const PLINTH = rgb(0x9b8f82);
const DARK = rgb(0x3a3d40);
const WIRE = rgb(0x8b938f);
const RUBBLE = rgb(0xa89c88);
const PALE_ROCK = rgb(0xc4bba9);
const WATER = rgb(0x4d8590);
const POND = rgb(0x5d7350);
const BLUE_POOL = rgb(0x4aa9c4);
const YELLOW = rgb(0xc9973a);
const STEEL = rgb(0xa9b0b4);
const ROPE = rgb(0xd8d0bf);
const STRAW = rgb(0xc9ae6c);
const BRICK = rgb(0x8e4a3a);
const CLIPPED = rgb(0x4f7a3a);

/** What people lean on, a step away from the fence itself. */
const barrier = (c: Rgb): Rails => ({
  every: 2.4,
  high: 0.95,
  half: 0.045,
  post: c,
  rails: [
    [0.98, 0.06],
    [0.6, 0.03],
    [0.28, 0.03],
  ],
  rail: c,
});
const mesh = (high: number, post = GREEN): Rails => ({
  every: 2.6,
  high,
  half: 0.045,
  post,
  rails: Array.from({ length: Math.round(high / 0.28) }, (_, i) => [0.2 + i * 0.28, 0.012] as const),
  rail: WIRE,
});
const FENCES: Record<string, Rails> = {
  mesh: mesh(2.1),
  low: mesh(1.3),
  tall: mesh(3.6),
  paling: {
    every: 2.4,
    high: 3.2,
    half: 0.05,
    post: GREEN,
    rails: [
      [1.8, 0.03],
      [2.4, 0.014],
      [2.8, 0.014],
      [3.15, 0.03],
    ],
    rail: GREEN,
    boards: [1.7, 0.16, 0.02],
    board: LOG,
  },
  ropes: {
    every: 2.7,
    high: 3.1,
    half: 0.08,
    post: YELLOW,
    rails: [
      [0.5, 0.022],
      [1.1, 0.022],
      [1.7, 0.022],
      [2.3, 0.022],
      [2.95, 0.03],
    ],
    rail: ROPE,
    slack: 0.1,
  },
  steel: {
    every: 3,
    high: 2.6,
    half: 0.11,
    post: STEEL,
    rails: [
      [0.7, 0.03],
      [1.5, 0.03],
      [2.3, 0.03],
    ],
    rail: DARK,
  },
  logs: {
    every: 2.5,
    high: 1.35,
    half: 0.08,
    post: LOG,
    rails: [
      [0.55, 0.06],
      [1.15, 0.07],
    ],
    rail: LOG,
  },
  palisade: {
    every: 30,
    high: 1.2,
    half: 0.05,
    post: BARK,
    rails: [],
    rail: BARK,
    boards: [1.45, 0.22, 0.01],
    board: LOG,
  },
  boards: {
    every: 2.4,
    high: 1.9,
    half: 0.06,
    post: RED_BROWN,
    rails: [[1.85, 0.05]],
    rail: RED_BROWN,
    boards: [1.8, 0.16, 0.015],
    board: rgb(0x70452f),
  },
};
type FenceKind = keyof typeof FENCES;

/** Where something is, and which way it looks in degrees. */
type At = readonly [number, number, number];
type Draw = (g: GeoBuilder) => void;

const kind =
  (k: BeastKind, way: Way = {}): Draw =>
  (g) =>
    beast(g, k, way);
const bird =
  (k: FowlKind, size = 1): Draw =>
  (g) =>
    fowl(g, k, size);

interface Pen {
  ring: Line;
  fence: FenceKind;
  /** Some sides are a wall of plaster instead: from which corner to which. */
  wall?: readonly (readonly [number, number])[];
  tone?: Rgb;
  /** Where people stand to look: along these sides there is a barrier in this colour. */
  look?: readonly (readonly [number, number])[];
  rail?: Rgb;
  who: readonly (readonly [At, Draw])[];
  /** Rocks, trunks and whatever else lies about, and pools with how wide they are. */
  rocks?: readonly (readonly [number, number, number])[];
  trunks?: readonly At[];
  pool?: { ring: Line; c?: Rgb; rim?: Rgb; high?: number };
  hay?: readonly P2[];
  more?: (g: GeoBuilder, lie: Lie) => void;
}

const middle = (ring: Line): P2 => {
  const s = ring.reduce(([a, b], [x, z]) => [a + x, b + z], [0, 0] as P2);
  return [s[0] / ring.length, s[1] / ring.length];
};
const side = (ring: Line, a: number, b: number): Line => {
  const out: P2[] = [];
  for (let i = a; ; i = (i + 1) % ring.length) {
    out.push(ring[i]!);
    if (i === b) return out;
  }
};
/** Moves a line sideways, away from a place. */
const away = (line: Line, [mx, mz]: P2, d: number): Line =>
  line.map(([x, z]) => {
    const l = Math.hypot(x - mx, z - mz) || 1;
    return [x + ((x - mx) / l) * d, z + ((z - mz) / l) * d];
  });
const ringOf = (line: Line): Rings => [new Float32Array(line.flat())];
/** The corners of an oval. */
const oval = (x: number, z: number, a: number, b: number, turn = 0, n = 18): Line =>
  Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2;
    const w = 0.9 + 0.2 * hash2(i, Math.round(x), 6);
    const [u, v] = [Math.cos(t) * a * w, Math.sin(t) * b * w];
    return [x + u * Math.cos(turn) - v * Math.sin(turn), z + u * Math.sin(turn) + v * Math.cos(turn)];
  });

/** Level water in a rim of stone, a little above the ground. */
function pool(y: Yard, ring: Line, c: Rgb, rim: Rgb, high = 0.28): void {
  const m = middle(ring);
  const top = Math.max(...ring.map(([x, z]) => y.lie.height(x, z))) + high;
  y.round(ringOf(away(ring, m, 0.45)), top - 1.6, top, 0, 1, BLANK, 3, rim);
  y.cap(ringOf(away(ring, m, 0.45)), top, rim);
  y.cap(ringOf(ring), top + 0.02, c);
}

/** Stops whoever drives into a line. */
function bar(y: Yard, line: Line, high: number): void {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const [x, z] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const h = y.lie.height(x, z);
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    y.block(x, z, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, 0.15, angle, h - 1.5, h + high, false);
  }
}

function trunk(g: GeoBuilder, lie: Lie, [x, z, turn]: At): void {
  set(g, x, lie.height(x, z), z, (turn * Math.PI) / 180);
  tube(
    g,
    [
      [-1.8, 0.22, 0],
      [0.2, 0.3, 0.1],
      [1.7, 0.2, -0.1],
    ],
    0.24,
    BARK,
  );
  g.beam([0.3, 0.3, 0.1], [0.9, 1.1, 0.5], 0.09, BARK);
  g.reset();
}

/** One yard with all that is in it. */
function pen(p: Pen): Monument {
  const m = middle(p.ring);
  const n = p.ring.length;
  const walled = new Set(
    (p.wall ?? []).flatMap(([a, b]) =>
      side(p.ring, a, b)
        .slice(1)
        .map((_, i) => (a + i) % n),
    ),
  );
  return {
    x: m[0],
    z: m[1],
    angle: 0,
    build: (y) => {
      const g = y.solid;
      const closed = [...p.ring, p.ring[0]!];
      for (let i = 0; i < n; i++) {
        const part = [closed[i]!, closed[i + 1]!];
        if (walled.has(i)) {
          curb(g, y.lie, part, 2.1, 0.35, p.tone ?? PLASTER);
          curb(g, y.lie, part, 2.24, 0.5, shade(p.tone ?? PLASTER, 0.8));
        }
        bar(y, part, walled.has(i) ? 2.2 : 1.6);
      }
      g.reset();
      if (p.pool) pool(y, p.pool.ring, p.pool.c ?? WATER, p.pool.rim ?? RUBBLE, p.pool.high);
    },
    detail: (g, _p, _h, lie) => {
      const closed = [...p.ring, p.ring[0]!];
      for (let i = 0; i < n; i++)
        if (!walled.has(i)) {
          const part = [closed[i]!, closed[i + 1]!];
          fenced(g, lie, part, FENCES[p.fence]!);
          if (p.fence === 'mesh' || p.fence === 'low') curb(g, lie, part, 0.22, 0.3, RUBBLE);
        }
      for (const [a, b] of p.look ?? [])
        fenced(g, lie, away(side(p.ring, a, b), m, 1.1), barrier(p.rail ?? PINE));
      for (const [[x, z, turn], draw] of p.who) {
        set(g, x, lie.height(x, z) + 0.02, z, (turn * Math.PI) / 180);
        draw(g);
      }
      g.reset();
      for (const [x, z, r] of p.rocks ?? []) rock(g, x, lie.height(x, z) + r * 0.3, z, r, PALE_ROCK);
      for (const t of p.trunks ?? []) trunk(g, lie, t);
      for (const [x, z] of p.hay ?? []) rack(g, lie, x, z);
      p.more?.(g, lie);
      g.reset();
    },
  };
}

/** Hay behind bars of green iron, on four legs. */
function rack(g: GeoBuilder, lie: Lie, x: number, z: number): void {
  set(g, x, lie.height(x, z), z, (x * 3) % 3);
  g.box(-0.8, 0.45, -0.35, 0.8, 1, 0.35, STRAW, { bottom: true });
  for (let i = 0; i <= 8; i++)
    for (const v of [-0.45, 0.45])
      rod(g, [-0.9 + i * 0.225, 0.3, v * 0.6], [-0.9 + i * 0.225, 1.3, v], 0.018, GREEN);
  for (const v of [-0.45, 0.45]) {
    g.beam([-0.95, 1.3, v], [0.95, 1.3, v], 0.03, GREEN);
    for (const u of [-0.9, 0.9]) g.beam([u, 0, v * 0.7], [u, 1.3, v], 0.03, GREEN);
  }
  g.reset();
}

/** A cage of steel with wire on all sides and a roof of it, boards at the back and branches inside. */
function cage(
  x: number,
  z: number,
  turn: number,
  long: number,
  wide: number,
  high: number,
  who: readonly (readonly [readonly [number, number, number, number], Draw])[],
  c = GREEN,
  roof = BOARDS,
): Monument {
  const [l, w] = [long / 2, wide / 2];
  return {
    x,
    z,
    angle: (turn * Math.PI) / 180,
    clear: [-l - 0.5, -w - 0.5, l + 0.5, w + 0.5],
    build: (y, p, h) => {
      within(y, p, h, (g) => {
        g.box(-l, -0.6, -w, l, 0.3, w, RUBBLE);
        g.box(-l, 0.3, -w, l, high * 0.92, -w + 0.12, BOARDS);
        // Under a roof of its own at the back.
        g.quad(
          [-l - 0.2, high, -w + 1.7],
          [l + 0.2, high, -w + 1.7],
          [l + 0.2, high + 0.5, -w - 0.3],
          [-l - 0.2, high + 0.5, -w - 0.3],
          roof,
        );
        g.quad(
          [-l - 0.2, high + 0.4, -w - 0.3],
          [l + 0.2, high + 0.4, -w - 0.3],
          [l + 0.2, high - 0.1, -w + 1.7],
          [-l - 0.2, high - 0.1, -w + 1.7],
          shade(roof, 0.7),
        );
        const n = Math.max(2, Math.round(long / 2.4));
        for (let i = 0; i <= n; i++) {
          const u = -l + (long * i) / n;
          for (const v of [-w, w]) g.beam([u, 0, v], [u, high, v], 0.05, c);
          g.beam([u, high, -w], [u, high, w], 0.04, c);
        }
        for (const v of [-w, w]) for (const t of [0.32, 1.2, high]) g.beam([-l, t, v], [l, t, v], 0.04, c);
        for (const u of [-l, l]) for (const t of [0.32, 1.2, high]) g.beam([u, t, -w], [u, t, w], 0.04, c);
      });
      stop(y, p, -l, -w, l, w, h - 1, h + high);
    },
    detail: (g, p, h) => {
      set(g, p.x, h, p.z, p.angle);
      for (let t = 0.5; t < high; t += 0.3) {
        rod(g, [-l, t, w], [l, t, w], 0.008, WIRE);
        for (const u of [-l, l]) rod(g, [u, t, -w], [u, t, w], 0.008, WIRE);
      }
      for (let u = -l + 0.3; u < l; u += 0.3) rod(g, [u, 0.3, w], [u, high, w], 0.008, WIRE);
      // A dead tree to sit on.
      g.beam([-l * 0.3, 0.2, -w * 0.2], [-l * 0.2, high * 0.75, 0], 0.09, BARK);
      g.beam([-l * 0.85, high * 0.42, 0], [l * 0.85, high * 0.5, 0.1], 0.06, BARK);
      g.beam([-l * 0.24, high * 0.5, 0], [l * 0.35, high * 0.8, -w * 0.3], 0.05, BARK);
      fencedAt(g, [-l, 0, w + 1.2], [l, 0, w + 1.2], PINE);
      for (const [[u, up, v, look], draw] of who) {
        const [a, b] = from(p, u, v);
        set(g, a, h + up, b, p.angle + (look * Math.PI) / 180);
        draw(g);
      }
      g.reset();
    },
  };
}

/** The barrier people lean on, in the frame that is set. */
function fencedAt(g: GeoBuilder, a: P3, b: P3, c: Rgb): void {
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 2.2));
  const at = (t: number, up: number): P3 => [a[0] + (b[0] - a[0]) * t, up, a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i <= n; i++) g.beam(at(i / n, -0.3), at(i / n, 0.95), 0.045, c);
  for (const [t, r] of [
    [0.98, 0.06],
    [0.6, 0.03],
    [0.28, 0.03],
  ] as const)
    g.beam(at(0, t), at(1, t), r, c);
}

/** Beams, platforms and ropes for those that climb, five metres high. */
function climb(g: GeoBuilder, lie: Lie, x: number, z: number, turn: number, wide = 5, high = 4.6): void {
  set(g, x, lie.height(x, z), z, (turn * Math.PI) / 180);
  for (const u of [-wide, 0, wide])
    for (const v of [-1.6, 1.6]) g.cylinder(u, -0.5, v, 0.15, high - Math.abs(u) * 0.12, 0.12, 7, LOG);
  g.box(-1.3, high * 0.62, -1.9, 1.3, high * 0.62 + 0.12, 1.9, WOOD, { bottom: true });
  g.box(-wide - 0.8, high * 0.42, -1.8, -wide + 0.9, high * 0.42 + 0.12, 1.8, WOOD, { bottom: true });
  g.beam([-wide, high * 0.8, -1.6], [wide, high * 0.72, -1.6], 0.09, LOG);
  g.beam([-wide, high * 0.72, 1.6], [0, high * 0.9, 1.6], 0.09, LOG);
  for (const [a, b, v] of [
    [-wide, 0, -1.6],
    [0, wide, 1.6],
    [0, wide, -1.6],
  ] as const) {
    const m = (a + b) / 2;
    for (const [s, t] of [
      [a, m],
      [m, b],
    ] as const)
      rod(
        g,
        [s, s === m ? high * 0.4 : high * 0.7, v],
        [t, t === m ? high * 0.4 : high * 0.7, v],
        0.035,
        ROPE,
      );
  }
  rod(g, [wide * 0.5, high * 0.74, -1.6], [wide * 0.5, 1.1, -1.6], 0.03, ROPE);
  g.cylinder(wide * 0.5, 0.75, -1.6, 0.42, 0.95, 0.42, 10, DARK);
  g.reset();
}

const at = (x: number, z: number, turn = 0): At => [x, z, turn];

export const PENS: readonly Pen[] = [
  // Lions, in front of a pink house with a wall on either side.
  {
    ring: yards.lion,
    fence: 'tall',
    wall: [[0, 2]],
    look: [[3, 5]],
    rail: NAVY,
    who: [
      [at(-1172, -960, 60), kind('lion')],
      [at(-1160, -960, 200), kind('lioness')],
      [at(-1155, -968, 120), kind('lioness', { lie: true })],
      [at(-1178, -966, 15), kind('lion', { lie: true, size: 0.95 })],
    ],
    rocks: [
      [-1167, -957, 0.9],
      [-1165.5, -958.4, 0.6],
      [-1150, -970, 0.8],
    ],
    trunks: [at(-1181, -958, 30)],
  },
  {
    ring: yards.wolf,
    fence: 'tall',
    look: [[0, 3]],
    rail: RED_BROWN,
    who: [
      [at(-1206, -960, 20), kind('wolf')],
      [at(-1200, -956, 150), kind('wolf')],
      [at(-1212, -966, 70), kind('wolf', { lie: true })],
    ],
    rocks: [
      [-1203, -964, 1.1],
      [-1201, -965, 0.7],
      [-1215, -961, 0.6],
    ],
    trunks: [at(-1195, -953, 100)],
  },
  // Tigers on clover, behind a paling with wire above it.
  {
    ring: yards.tiger,
    fence: 'paling',
    look: [[5, 0]],
    rail: PINE,
    who: [
      [at(-1207, -990, 160), kind('tiger', { lie: true })],
      [at(-1195, -983, 40), kind('tiger')],
      [at(-1210, -1002, 230), kind('tiger', { lie: true, coat: rgb(0xe9e2d4) })],
    ],
    rocks: [
      [-1190, -996, 1.3],
      [-1188, -994, 0.8],
      [-1200, -1003, 0.9],
    ],
    trunks: [at(-1214, -985, 20), at(-1185, -985, 110)],
    pool: { ring: oval(-1200, -994, 3.4, 2.2) },
  },
  // Lynxes.
  {
    ring: yards.lynx,
    fence: 'tall',
    look: [[0, 2]],
    rail: NAVY,
    who: [
      [at(-1231, -958, 30), kind('lynx')],
      [at(-1240, -956, 150), kind('lynx', { lie: true })],
    ],
    rocks: [
      [-1236, -960, 1],
      [-1244, -960, 0.8],
    ],
    trunks: [at(-1229, -952, 70), at(-1238, -963, 0)],
  },
  // The crocodile, whom one looks at over a palisade.
  {
    ring: yards.crocodile,
    fence: 'palisade',
    who: [
      [at(-1236, -986.6, 185), (g) => crocodile(g)],
      [at(-1233.4, -993.8, 100), (g) => crocodile(g, 0.8)],
    ],
    rocks: [
      [-1240, -994.6, 0.7],
      [-1231, -986, 0.6],
    ],
    pool: { ring: oval(-1235.6, -990.4, 3.6, 2.6), c: POND },
  },
  // Leopards.
  {
    ring: yards.leopard,
    fence: 'tall',
    look: [[5, 1]],
    rail: RED_BROWN,
    who: [
      [at(-1259, -1016, 20), kind('leopard')],
      [at(-1254, -1024.5, 170), kind('leopard', { lie: true })],
    ],
    trunks: [at(-1262, -1021, 80)],
    rocks: [[-1256, -1028, 0.9]],
    more: (g, lie) => climb(g, lie, -1260, -1025, 60, 3, 3.2),
  },
  // Penguins on white stones about a blue pool.
  {
    ring: yards.penguin,
    fence: 'low',
    look: [[3, 0]],
    rail: PINE,
    who: [
      [at(-1268, -1063, 90), (g) => penguin(g)],
      [at(-1267, -1064.4, 60), (g) => penguin(g, 0.95)],
      [at(-1269.4, -1064.6, 140), (g) => penguin(g, 1.05)],
      [at(-1271, -1063.8, 30), (g) => penguin(g)],
      [at(-1265, -1070.4, 300), (g) => penguin(g)],
      [at(-1264, -1071.4, 280), (g) => penguin(g, 0.9)],
      [at(-1273.4, -1062.6, 100), (g) => penguin(g, 1.05)],
      [at(-1262, -1071.2, 250), (g) => penguin(g)],
    ],
    rocks: [
      [-1272, -1065.4, 0.6],
      [-1262.4, -1073, 0.7],
      [-1260.6, -1072, 0.45],
    ],
    pool: { ring: oval(-1267, -1067.6, 4.2, 2.2, -0.6), c: BLUE_POOL, rim: rgb(0xe6e3da) },
  },
  // Giraffes, between posts painted yellow with five ropes on them.
  {
    ring: yards.giraffe,
    fence: 'ropes',
    look: [[1, 3]],
    rail: LOG,
    who: [
      [at(-1137, -1092, 30), kind('giraffe')],
      [at(-1130, -1083, 200), kind('giraffe', { size: 0.92 })],
      [at(-1147, -1080, 100), kind('giraffe', { size: 0.72 })],
    ],
    rocks: [[-1128, -1093, 0.7]],
    hay: [[-1142, -1087]],
  },
  // Hippos: concrete, white stones along the edge, and their pool.
  {
    ring: yards.hippo,
    fence: 'low',
    look: [[4, 1]],
    rail: RED_BROWN,
    who: [
      [at(-1168, -1036, 330), kind('hippo')],
      [at(-1172.4, -1029, 30), kind('hippo', { size: 0.5 })],
    ],
    rocks: Array.from({ length: 14 }, (_, i) => [-1177 + i * 0.93, -1028.8 - i * 1.28, 0.42] as const),
    pool: { ring: oval(-1165, -1026.6, 4.6, 2.8, -1), c: POND },
  },
  // Camels, with boards in red and white behind them.
  {
    ring: yards.camel,
    fence: 'mesh',
    look: [[0, 2]],
    who: [
      [at(-1106, -1004, 220), kind('camel')],
      [at(-1098, -1015, 160), kind('camel', { size: 0.95 })],
      [at(-1101, -1023, 200), kind('camel', { lie: true })],
      [at(-1112, -988, 100), kind('donkey')],
    ],
    trunks: [at(-1094, -1003, 40)],
    hay: [[-1090, -1030]],
    more: (g, lie) => {
      // Boards in bands of red and white.
      const line: Line = [
        [-1062.6, -1031],
        [-1089.6, -993.6],
        [-1113, -964.4],
      ];
      for (let k = 0; k < 6; k++)
        for (const half of [0]) {
          const c = k % 2 ? rgb(0xe3ddd2) : rgb(0xa8443a);
          for (let i = 1; i < line.length; i++) {
            const [a, b] = [line[i - 1]!, line[i]!];
            const h = [a, b].map(([x, z]) => lie.height(x, z) + 0.35 + k * 0.28 + half) as [number, number];
            g.beam([a[0], h[0], a[1]], [b[0], h[1], b[1]], 0.12, c);
          }
        }
    },
  },
  // Wild horses.
  {
    ring: yards.horse,
    fence: 'mesh',
    look: [[0, 2]],
    rail: NAVY,
    who: [
      [at(-1080, -1078, 50), kind('horse')],
      [at(-1074, -1072, 200), kind('horse', { graze: true })],
      [at(-1088, -1090, 30), kind('horse', { graze: true, size: 0.95 })],
      [at(-1068, -1070, 130), kind('horse', { size: 0.75 })],
    ],
    hay: [[-1086, -1084]],
  },
  // Wallabies, and the emus beside them.
  {
    ring: yards.wallaby,
    fence: 'mesh',
    look: [[0, 1]],
    who: [
      [at(-1112, -1104, 100), (g) => wallaby(g)],
      [at(-1106, -1101, 190), (g) => wallaby(g, 0.9)],
      [at(-1104, -1112, 60), (g) => wallaby(g)],
      [at(-1116, -1110, 330), (g) => wallaby(g, 0.8)],
      [at(-1096, -1113, 160), (g) => wallaby(g, 1.05)],
    ],
    trunks: [at(-1101, -1106, 20)],
  },
  {
    ring: yards.emu,
    fence: 'mesh',
    who: [
      [at(-1131, -1122, 60), bird('emu')],
      [at(-1120, -1127, 210), bird('emu', 0.95)],
      [at(-1118, -1137, 140), bird('emu', 1.05)],
      [at(-1128, -1134, 20), bird('crane', 1.6)],
      [at(-1130, -1135.4, 80), bird('crane', 1.5)],
    ],
  },
  // Fallow deer by the outer wall.
  {
    ring: yards.fallow,
    fence: 'mesh',
    look: [[0, 4]],
    rail: RED_BROWN,
    who: [
      [at(-1195, -1146, 40), kind('deer', { antlers: true })],
      [at(-1190, -1141, 200), kind('deer', { graze: true })],
      [at(-1186, -1147, 100), kind('deer')],
      [at(-1178, -1136, 80), kind('deer', { graze: true })],
      [at(-1171, -1141, 170), kind('deer', { antlers: true })],
      [at(-1163, -1143, 20), kind('deer')],
      [at(-1199, -1158, 300), kind('deer', { lie: true })],
      [at(-1183, -1159, 340), kind('deer', { coat: rgb(0xeae5da) })],
      [at(-1152, -1146, 140), kind('deer', { graze: true })],
    ],
    hay: [
      [-1181, -1150],
      [-1160, -1150],
    ],
  },
  // Chimpanzees, up on beams and ropes.
  {
    ring: yards.chimp,
    fence: 'tall',
    look: [[4, 0]],
    who: [
      [at(-1274, -1158, 80), (g) => ape(g, 'chimp')],
      [at(-1297, -1156, 40), (g) => ape(g, 'chimp')],
      [at(-1295.4, -1154.8, 200), (g) => ape(g, 'chimp')],
    ],
    trunks: [at(-1298, -1160, 70)],
    more: (g, lie) => {
      climb(g, lie, -1283, -1163, 8, 6, 5.4);
      set(g, -1283, lie.height(-1283, -1163) + 3.48, -1163.5, 1.5);
      ape(g, 'chimp');
    },
  },
  // Lemurs with rings on their tails, and a slide for them.
  {
    ring: yards.lemur,
    fence: 'mesh',
    look: [[2, 4]],
    rail: NAVY,
    who: [
      [at(-1259, -1141, 250), (g) => ape(g, 'lemur')],
      [at(-1257.6, -1143, 200), (g) => ape(g, 'lemur')],
      [at(-1260, -1144, 280), (g) => ape(g, 'lemur')],
      [at(-1287, -1142, 90), (g) => ape(g, 'lemur')],
    ],
    trunks: [at(-1257, -1136, 80)],
    more: (g, lie) => {
      set(g, -1258.5, lie.height(-1258.5, -1132), -1132, 1.7);
      g.box(-0.7, 1.7, -0.7, 0.7, 1.82, 0.7, WOOD, { bottom: true });
      for (const u of [-0.65, 0.65])
        for (const v of [-0.65, 0.65]) g.beam([u, -0.3, v], [u, 2.6, v], 0.06, LOG);
      g.quad([0.7, 1.8, 0.35], [2.9, 0.15, 0.35], [2.9, 0.15, -0.35], [0.7, 1.8, -0.35], rgb(0x2f7fc4));
      g.quad([0.7, 1.75, -0.35], [2.9, 0.1, -0.35], [2.9, 0.1, 0.35], [0.7, 1.75, 0.35], rgb(0x2668a4));
    },
  },
  // The two elephants, one from India and one from Africa.
  {
    ring: yards.elephant,
    fence: 'steel',
    look: [
      [2, 5],
      [6, 11],
    ],
    rail: PINE,
    who: [
      [at(-1337, -1156, 60), kind('elephant')],
      [at(-1331, -1161, 90), kind('elephant', { size: 0.94, coat: rgb(0xa59b8f) })],
    ],
    rocks: [
      [-1325, -1140, 1.2],
      [-1323.4, -1142, 0.8],
      [-1345, -1172, 1.1],
    ],
    trunks: [at(-1332, -1143, 30), at(-1352, -1176, 100)],
    hay: [[-1340, -1168]],
    pool: { ring: oval(-1336, -1141, 6, 3.6, 0.3), c: POND },
  },
  // The great field in the west: zebras and ostriches.
  {
    ring: yards.zebra,
    fence: 'mesh',
    look: [
      [0, 5],
      [7, 9],
    ],
    rail: NAVY,
    who: [
      [at(-1440, -1240, 20), kind('zebra')],
      [at(-1446, -1235, 200), kind('zebra', { graze: true })],
      [at(-1452, -1226, 120), kind('zebra')],
      [at(-1434, -1246, 80), kind('zebra', { size: 0.75 })],
      [at(-1420, -1246, 190), bird('ostrich')],
      [at(-1415, -1243, 40), bird('ostrich', 0.95)],
      [at(-1456, -1218, 330), bird('ostrich', 1.05)],
    ],
    hay: [[-1443, -1229]],
  },
  {
    ring: yards.gnu,
    fence: 'mesh',
    look: [[1, 3]],
    who: [
      [at(-1376, -1219, 20), kind('gnu', { lie: true })],
      [at(-1370, -1216, 190), kind('gnu')],
      [at(-1386, -1226, 60), kind('gnu', { graze: true })],
    ],
    trunks: [at(-1366, -1221, 40)],
  },
  {
    ring: yards.eland,
    fence: 'mesh',
    look: [[1, 4]],
    wall: [[4, 5]],
    who: [
      [at(-1340, -1220, 30), kind('eland')],
      [at(-1333, -1216, 170), kind('eland', { graze: true })],
      [at(-1322, -1213, 100), kind('eland', { size: 0.8 })],
    ],
    hay: [[-1345, -1224]],
  },
  // Bison and cattle with long horns, before walls of plaster.
  {
    ring: yards.bison,
    fence: 'steel',
    look: [[1, 4]],
    rail: RED_BROWN,
    wall: [[4, 5]],
    who: [
      [at(-1462, -1262, 40), kind('bison')],
      [at(-1470, -1254, 170), kind('bison', { graze: true })],
      [at(-1476, -1268, 90), kind('bison', { lie: true })],
      [at(-1454, -1268, 300), kind('bison', { size: 0.7 })],
    ],
    hay: [[-1474, -1246]],
  },
  {
    ring: yards.highland,
    fence: 'steel',
    wall: [[4, 6]],
    look: [[0, 3]],
    rail: RED_BROWN,
    who: [
      [at(-1482, -1222, 30), kind('highland')],
      [at(-1489, -1229, 200), kind('highland', { graze: true })],
      [at(-1492, -1217, 100), kind('highland', { lie: true, coat: rgb(0x9d968c) })],
    ],
    hay: [[-1479, -1231]],
  },
  {
    ring: yards.llama,
    fence: 'mesh',
    look: [[2, 3]],
    who: [
      [at(-1406, -1177, 80), kind('llama')],
      [at(-1403, -1183, 190), kind('llama', { coat: rgb(0x8a4a26) })],
      [at(-1420, -1174, 20), kind('llama', { graze: true })],
      [at(-1418, -1172, 330), kind('llama', { coat: rgb(0xe6dcc7), size: 0.8 })],
    ],
  },
  // Tahrs and wild sheep on their rocks.
  {
    ring: yards.tahr,
    fence: 'mesh',
    look: [[0, 5]],
    rail: RED_BROWN,
    who: [
      [at(-1424, -1152, 60), kind('tahr')],
      [at(-1396, -1153, 200), kind('tahr')],
      [at(-1391, -1163, 120), kind('tahr', { lie: true })],
      [at(-1418, -1158, 330), kind('tahr', { graze: true })],
    ],
    rocks: Array.from({ length: 22 }, (_, i) => {
      const a = i * 2.4;
      const d = Math.sqrt(i) * 1.7;
      return [-1409 + Math.cos(a) * d * 1.4, -1154 + Math.sin(a) * d, 2.4 - i * 0.075] as const;
    }),
    more: (g, lie) => {
      const h = lie.height(-1409, -1154);
      for (let i = 0; i < 7; i++)
        rock(
          g,
          -1409 + Math.cos(i) * 1.8,
          h + 1.7 + i * 0.12,
          -1154 + Math.sin(i * 1.9) * 1.6,
          1.6,
          PALE_ROCK,
        );
      set(g, -1409, h + 3.2, -1154, 0.6);
      beast(g, 'tahr');
    },
  },
  {
    ring: yards.donkey,
    fence: 'steel',
    wall: [[0, 2]],
    look: [[3, 0]],
    who: [
      [at(-1512, -1133, 100), kind('donkey')],
      [at(-1500, -1130, 200), kind('donkey', { size: 0.9 })],
      [at(-1497, -1140, 20), kind('donkey', { graze: true })],
    ],
    hay: [[-1505, -1131]],
  },
  // Where children feed goats and sheep, behind boards with animals painted on them.
  {
    ring: yards.farm,
    fence: 'boards',
    who: [
      [at(-1472, -1137, 60), kind('goat')],
      [at(-1469, -1139.6, 200), kind('goat', { size: 0.7 })],
      [at(-1463, -1133, 130), kind('goat', { graze: true })],
      [at(-1458, -1146, 20), kind('sheep')],
      [at(-1456.6, -1142, 100), kind('sheep')],
      [at(-1477, -1140, 340), kind('pig')],
      [at(-1475.6, -1149, 80), kind('pig', { size: 0.8 })],
      [at(-1461, -1130.6, 10), kind('sheep', { size: 0.6 })],
      [at(-1453.6, -1147, 60), bird('goose')],
    ],
    trunks: [at(-1470, -1134, 20)],
    hay: [[-1460, -1138]],
    more: (g, lie) => {
      // What is painted on it, cut out of board: a duck, a snail, a hen, a fish.
      const line: [P2, P2][] = [
        [
          [-1484.7, -1132.9],
          [-1456, -1126.8],
        ],
        [
          [-1455.8, -1127],
          [-1449.8, -1151.5],
        ],
      ];
      const tones = [0x3fb0a4, 0xe08a2c, 0xd9c23a, 0x4f86c6, 0xc8503a, 0x6aa545].map(rgb);
      for (const [a, b] of line) {
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
        for (let k = 0; k * 4.2 + 2 < l; k++) {
          const t = (k * 4.2 + 2.4) / l;
          const [x, z] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          const s = b[1] - a[1] < 0 ? -1 : 1;
          set(g, x, lie.height(x, z) + 1.05, z, turn);
          const [c, e] = [tones[k % 6]!, tones[(k + 2) % 6]!];
          for (const q of [1, -1]) {
            const face = (u: number, y0: number, r: number, tone: Rgb): void => {
              for (let i = 0; i < 10; i++) {
                const f = (j: number): P3 => [
                  u + Math.cos((j / 10) * Math.PI * 2) * r * 1.3,
                  y0 + Math.sin((j / 10) * Math.PI * 2) * r,
                  q * 0.1,
                ];
                if (q > 0) g.tri([u, y0, 0.1], f(i), f(i + 1), tone);
                else g.tri([u, y0, -0.1], f(i + 1), f(i), tone);
              }
            };
            face(0, 0, 0.42, c);
            face(0.6 * s, 0.32, 0.22, c);
            face(-0.1, 0.02, 0.2, e);
          }
        }
      }
      g.reset();
    },
  },
  {
    ring: yards.pony,
    fence: 'logs',
    look: [[0, 4]],
    rail: LOG,
    who: [
      [at(-1476, -1106, 80), kind('pony')],
      [at(-1470, -1102, 200), kind('pony', { graze: true, coat: rgb(0x7a4a2c) })],
      [at(-1461, -1105, 40), kind('pony', { graze: true })],
      [at(-1457, -1094, 300), kind('sheep')],
      [at(-1454.6, -1095.4, 20), kind('sheep', { graze: true })],
      [at(-1459, -1091, 120), kind('sheep', { graze: true })],
    ],
    hay: [[-1467, -1108]],
  },
  {
    ring: yards.deer,
    fence: 'mesh',
    look: [[1, 6]],
    who: [
      [at(-1380, -1138, 30), kind('deer', { antlers: true })],
      [at(-1374, -1133, 180), kind('deer', { graze: true })],
      [at(-1370, -1141, 100), kind('deer')],
      [at(-1390, -1127, 60), kind('deer', { lie: true })],
      [at(-1399, -1124, 210), kind('deer', { graze: true })],
      [at(-1386, -1130, 330), bird('peacock')],
    ],
    hay: [[-1382, -1128]],
  },
  // Monkeys from the savannah, on grass under high wire.
  {
    ring: yards.monkeys,
    fence: 'tall',
    look: [[1, 3]],
    rail: NAVY,
    who: [
      [at(-1377, -1105, 20), (g) => ape(g, 'patas')],
      [at(-1379, -1097, 100), (g) => ape(g, 'patas')],
      [at(-1391, -1102, 200), (g) => ape(g, 'baboon')],
      [at(-1389.4, -1100.6, 60), (g) => ape(g, 'baboon')],
      [at(-1384, -1110, 300), (g) => ape(g, 'macaque')],
    ],
    trunks: [at(-1396, -1104, 60)],
    more: (g, lie) => climb(g, lie, -1385, -1104, 30, 4.4, 4),
  },
  // Tortoises and rabbits.
  {
    ring: yards.tortoise,
    fence: 'low',
    who: [
      [at(-1370, -1040, 40), (g) => tortoise(g)],
      [at(-1373, -1037.6, 190), (g) => tortoise(g, 0.9)],
      [at(-1367, -1037, 100), (g) => tortoise(g, 0.7)],
    ],
    rocks: [[-1376, -1041, 0.6]],
  },
];

const sit =
  (k: Parameters<typeof perched>[1]): Draw =>
  (g) =>
    perched(g, k);
const monkey =
  (k: ApeKind, hangs = false): Draw =>
  (g) =>
    ape(g, k, hangs);

const CAGES: readonly Monument[] = [
  cage(-1238, -978.4, 90, 8, 5, 3.4, [
    [[-1.6, 0.32, 1, 60], kind('coati')],
    [[1.2, 0.32, 0.4, 200], kind('coati')],
  ]),
  cage(
    -1243.6,
    -1006.2,
    -42,
    8,
    6,
    5,
    [
      [[1.6, 4.6, 1.2, 60], monkey('siamang', true)],
      [[-2, 2.3, 0.1, 100], monkey('siamang')],
    ],
    DARK,
  ),
  // Birds of prey in a row.
  cage(-1189, -1095.4, -12, 9, 6, 4.6, [
    [[-1.9, 2.4, 0.05, 90], sit('buzzard')],
    [[1.4, 2.65, 0.05, 80], sit('buzzard')],
  ]),
  cage(-1174.6, -1101.6, -32, 9, 6, 4.6, [
    [[-1.9, 2.4, 0.05, 90], sit('owl')],
    [[1.8, 2.65, 0.05, 100], sit('owl')],
  ]),
  cage(-1161, -1108.6, -28, 9, 6, 5.4, [
    [[1.6, 3.15, 0.05, 90], sit('vulture')],
    [[-1.4, 2.95, 0.05, 60], sit('vulture')],
  ]),
  // Pheasants, ducks and parrots.
  cage(-1287.6, -1086.4, -101, 13, 4, 2.7, [
    [[-5, 0.32, 0.6, 60], bird('pheasant')],
    [[-3.2, 0.32, 0.2, 200], bird('pheasant', 0.9)],
    [[1, 0.32, 0.8, 100], bird('duck')],
    [[2, 0.32, 0.2, 40], bird('duck')],
    [[5, 0.32, 0.4, 150], bird('pheasant')],
  ]),
  cage(-1213.6, -1060.4, 46, 8, 3.6, 2.8, [
    [[-1.6, 1.6, 0.05, 90], sit('macaw')],
    [[1.4, 1.7, 0.05, 80], sit('macaw')],
    [[2.4, 1.75, 0.05, 110], sit('parrot')],
    [[2.7, 1.75, 0.05, 90], sit('parrot')],
  ]),
  cage(-1412, -1089.6, 33, 8, 4, 2.7, [
    [[-2, 0.32, 0.4, 60], bird('pheasant')],
    [[1.6, 0.32, 0.6, 160], bird('pheasant')],
  ]),
  cage(-1402, -1083, 33, 8, 4, 2.7, [
    [[-1, 0.32, 0.6, 30], bird('peacock', 0.8)],
    [[2.2, 0.32, 0.3, 160], bird('pheasant')],
  ]),
  cage(-1376.6, -1066.4, 33, 9, 4, 2.7, [
    [[-2.4, 1.15, 0.05, 90], monkey('macaque')],
    [[1.6, 0.32, 0.6, 60], monkey('macaque')],
  ]),
];

const roofed = (
  y: Yard,
  p: Spot & { long: number; wide: number },
  top: number,
  c: Rgb,
  slope: number,
): void => {
  within(y, p, top, (g) => {
    const [l, w] = [p.long + 0.7, p.wide + 0.7];
    const k = Math.min(l, w) * slope;
    const r = Math.max(0, l - w);
    const s = Math.max(0, w - l);
    const e = 0.32;
    g.box(-l, -e, -w, l, 0, w, GREEN, { bottom: true });
    g.quad([-l, 0, w], [l, 0, w], [r, k, s], [-r, k, s], c);
    g.quad([l, 0, -w], [-l, 0, -w], [-r, k, -s], [r, k, -s], c);
    g.quad([l, 0, w], [l, 0, -w], [r, k, -s], [r, k, s], c);
    g.quad([-l, 0, -w], [-l, 0, w], [-r, k, s], [-r, k, -s], c);
  });
};

/** Boards painted dark red under a low roof with green edges. */
const cabin: Builder = (y, p) => {
  const [low, top] = [p.high + 0.35, p.high + 3.1];
  y.stop(p, top);
  y.round(p.rings, p.low - 1, low, 0, 1, BLANK, 3, PLINTH);
  y.round(p.rings, low, top, 0, 1, BLANK, 3, BOARDS);
  roofed(y, p, top, rgb(0x6f6a60), 0.24);
  onWalls(y, p.rings, 2.5, (g, l, k) => {
    for (let u = -l / 2 + 0.25; u < l / 2; u += 0.5)
      shelf(g, u, low, u + 0.03, top, 0.02, shade(BOARDS, 0.7));
    for (const u of [-l / 2, l / 2 - 0.16]) g.box(u, low, 0, u + 0.16, top, 0.06, GREEN);
    if (!k) {
      shelf(g, -0.55, p.low, 0.55, low + 2.05, 0.07, rgb(0xb9622d));
      if (l < 6) return;
    }
    const n = Math.max(1, Math.floor(l / 3.2));
    for (let i = 0; i < n; i++) {
      const u = -l / 2 + ((i + 0.5) * l) / n;
      if (!k && Math.abs(u) < 1.4) continue;
      shelf(g, u - 0.85, low + 0.75, u + 0.85, low + 2.1, 0.05, rgb(0xd8d2c3));
      shelf(g, u - 0.75, low + 0.85, u + 0.75, low + 2, 0.07, DARK);
    }
  });
};

/** Pink plaster, a door as large as whoever lives there needs, and a brown roof. */
const stable: Builder = (y, p) => {
  const high = Math.min(5.2, Math.max(3.4, p.wide * 0.55));
  const [ground, top] = [p.high, p.high + high];
  y.stop(p, top);
  y.round(p.rings, p.low - 1, ground + 0.5, 0, 1, BLANK, 3, PLINTH);
  y.round(p.rings, ground + 0.5, top, 0, 1, BLANK, 3, PLASTER);
  roofed(y, p, top, rgb(0x5e6b58), 0.3);
  onWalls(y, p.rings, 3, (g, l) => {
    const w = Math.min(1.5, l * 0.18);
    shelf(g, -w - 0.12, p.low, w + 0.12, ground + high * 0.68 + 0.12, 0.05, shade(PLASTER, 0.75));
    shelf(g, -w, p.low, w, ground + high * 0.68, 0.08, rgb(0x2c2723));
    for (const u of [-l * 0.34, l * 0.34]) {
      if (l < 7) break;
      shelf(g, u - 0.7, ground + high * 0.6, u + 0.7, ground + high * 0.82, 0.06, DARK);
      for (const e of [-0.72, 0.68])
        shelf(g, u + e, ground + high * 0.58, u + e + 0.05, ground + high * 0.84, 0.08, GREEN);
    }
    // Trunks of trees lean on it.
    for (const e of [-1, 1])
      for (let i = 0; i < 3; i++) {
        const u = e * (l / 2 - 0.3 - i * 0.34);
        g.beam([u, p.low - 0.5, 0.35], [u - e * 0.1, ground + high * (0.7 + 0.08 * i), 0.18], 0.15, LOG);
      }
  });
};

/** The house of the giraffes: eight sides of upright boards, a grey one beside it, and a porch with a tall door. */
const tower: Builder = (y, p) => {
  const h = p.high;
  const top = h + 7.4;
  const o: Spot = { x: p.x, z: p.z, angle: p.angle };
  const body = round(o, 1.6, 0, 7.4, 8, Math.PI / 8);
  const small = round(o, -6.6, -3.4, 4.2, 12);
  y.round(small, p.low - 1, h + 4.6, 0, 1, BLANK, 3, rgb(0x9fb0b8));
  y.cap(small, h + 4.6, rgb(0x77807f));
  y.round(body, p.low - 1, top, 0, 1, BLANK, 3, TIMBER);
  within(y, o, 0, (g) => {
    const at = (i: number, r: number, t: number): P3 => {
      const a = Math.PI / 8 + (i / 8) * Math.PI * 2;
      return [1.6 + Math.cos(a) * r, t, Math.sin(a) * r];
    };
    for (let i = 0; i < 8; i++) {
      g.quad(at(i + 1, 7.9, top), at(i, 7.9, top), at(i, 7.9, top + 0.3), at(i + 1, 7.9, top + 0.3), GREEN);
      g.quad(at(i, 7.9, top), at(i + 1, 7.9, top), at(i + 1, 7.2, top), at(i, 7.2, top), shade(GREEN, 0.7));
      g.tri(at(i + 1, 7.9, top + 0.3), at(i, 7.9, top + 0.3), [1.6, top + 1.5, 0], rgb(0x515a4e));
      g.beam(at(i, 7.45, p.low - 1), at(i, 7.45, top), 0.09, GREEN);
    }
    // The porch looks to the yard.
    g.box(-2.6, p.low - 1, 5.4, 4.4, h + 5, 8.6, rgb(0x4c4240));
    g.box(-1, h + 0.02, 8.5, 2.4, h + 4.5, 8.66, rgb(0x2a2523));
    g.box(-1.1, h, 8.5, -0.9, h + 4.6, 8.75, rgb(0xd8d4ca));
    g.box(2.3, h, 8.5, 2.5, h + 4.6, 8.75, rgb(0xd8d4ca));
  });
  onWalls(y, body, 3, (g, l) => {
    // Boards by turns further out and further in, and in two rows.
    for (const [y0, y1] of [
      [p.low - 0.5, h + 3.7],
      [h + 3.78, top - 0.1],
    ] as const)
      for (let i = 0; i < 14; i++) {
        const u = -l / 2 + (i * l) / 14;
        const c = shade(TIMBER, 0.78 + 0.34 * hash2(i, Math.round(y0 * 3 + l), 4));
        g.box(u + 0.02, y0, 0, u + l / 14 - 0.02, y1, i % 2 ? 0.1 : 0.045, c);
      }
    for (const u of [-0.9, 0.9]) shelf(g, u - 0.28, h + 1.3, u + 0.28, h + 3.3, 0.14, DARK);
  });
  y.block(p.x + 1.6 * Math.cos(p.angle), p.z + 1.6 * Math.sin(p.angle), 6.6, 6.6, p.angle, p.low - 3, top);
  const [sx, sz] = from(o, -6.6, -3.4);
  y.block(sx, sz, 3.6, 3.6, p.angle, p.low - 3, h + 4.6);
};

export const HOUSES: Partial<Record<number, Builder>> = { 111: cabin, 112: stable, 113: tower };

/** Willows hang down to the water. */
function willow(g: GeoBuilder, x: number, h: number, z: number, high: number): void {
  const leaf = rgb(0x8aa24a);
  g.cylinder(x, h - 0.5, z, 0.42, h + high * 0.5, 0.26, 8, BARK, { cap: false });
  clump(g, x, h + high * 0.78, z, high * 0.3, leaf, 0.7);
  for (let i = 0; i < 110; i++) {
    const a = i * 2.4;
    const r = high * (0.1 + 0.26 * Math.sqrt((i + 1) / 110));
    const t = high * (0.95 - 0.3 * ((i + 1) / 110));
    const end = high * (0.1 + 0.3 * hash2(i, Math.round(x), 8));
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const w = high * (0.014 + 0.014 * hash2(i, 5, 9));
    const p = (d: number, y: number, e: number): P3 => [x + c * d - s * e * w, h + y, z + s * d + c * e * w];
    const lit = shade(leaf, 0.7 + 0.5 * hash2(i, 3, 9));
    for (const e of [1, -1]) {
      g.quad(
        p(r, t, -e),
        p(r, t, e),
        p(r * 1.2, (t + end) / 2, e),
        p(r * 1.2, (t + end) / 2, -e),
        shade(lit, 1.12),
        lit,
      );
      g.quad(
        p(r * 1.2, (t + end) / 2, -e),
        p(r * 1.2, (t + end) / 2, e),
        p(r * 1.24, end, 0),
        p(r * 1.24, end, 0),
        lit,
      );
    }
  }
}

/** The birds on the lake, and the island of the gibbons with their house and ropes. */
function lake(g: GeoBuilder, _p: Spot, _h: number, lie: Lie): void {
  const level = lie.height(-1340, -1078);
  const birds: readonly (readonly [number, number, FowlKind, number])[] = [
    [-1345, -1085, 'swan', 40],
    [-1343, -1083.4, 'swan', 70],
    [-1312, -1080, 'duck', 100],
    [-1310, -1078.6, 'duck', 140],
    [-1309, -1081, 'duck', 80],
    [-1337, -1066, 'duck', 200],
    [-1335.6, -1064.8, 'duck', 230],
    [-1320, -1090, 'goose', 20],
    [-1322, -1091, 'greylag', 330],
    [-1307, -1068, 'duck', 10],
  ];
  for (const [x, z, k, turn] of birds) {
    set(g, x, Math.max(level, lie.height(x, z)) + 0.02, z, (turn * Math.PI) / 180);
    fowl(g, k);
  }
  const [x, z] = [-1325.4, -1070.4];
  const h = lie.height(x, z);
  set(g, x, h, z, 0.5);
  // The house on legs.
  g.box(-1.6, 0.9, -1.3, 1.6, 1.05, 1.3, WOOD, { bottom: true });
  g.box(-1.3, 1.05, -1, 1.3, 2.7, 1, rgb(0xb27a45));
  g.box(-0.4, 1.1, 1, 0.4, 2.2, 1.03, DARK);
  for (const s of [1, -1])
    g.quad(
      [-1.7, 2.6, s * 1.45],
      [1.7, 2.6, s * 1.45],
      [1.7, 3.6, 0],
      [-1.7, 3.6, 0],
      s > 0 ? BOARDS : BOARDS,
    );
  g.quad([1.7, 2.6, -1.45], [-1.7, 2.6, -1.45], [-1.7, 3.6, 0], [1.7, 3.6, 0], BOARDS);
  for (const u of [-1.4, 1.4]) for (const v of [-1.1, 1.1]) g.beam([u, -0.4, v], [u, 1, v], 0.08, LOG);
  // Poles with ropes between them.
  const poles: P3[] = [
    [4.4, 6.2, 1],
    [3, 6.6, -4],
    [-4.2, 6, 3],
    [-4.6, 6.4, -2.4],
  ];
  for (const [u, t, v] of poles) g.beam([u, -0.5, v], [u, t, v], 0.11, LOG);
  for (const [a, b] of [
    [0, 1],
    [1, 3],
    [2, 0],
    [3, 2],
  ] as const) {
    const [p, q] = [poles[a]!, poles[b]!];
    const m: P3 = [(p[0] + q[0]) / 2, Math.min(p[1], q[1]) - 1.4, (p[2] + q[2]) / 2];
    rod(g, [p[0], p[1] - 0.3, p[2]], m, 0.035, ROPE);
    rod(g, m, [q[0], q[1] - 0.3, q[2]], 0.035, ROPE);
  }
  g.reset();
  set(g, x + 3, h + 4.7, z - 1.4, 1.2);
  ape(g, 'gibbon', true);
  set(g, x - 0.4, h + 1.05, z + 1.6, 1.5);
  ape(g, 'gibbon');
  g.reset();
}

/** The canal: from the west end to the clubs, between walls of rubble. */
const CANAL: Line = [
  [-1470.8, -1189.2],
  [-1435.2, -1194],
  [-1400.7, -1200.4],
  [-1384.5, -1202.8],
  [-1373.5, -1203.9],
  [-1359.5, -1204.6],
  [-1349.3, -1203.6],
  [-1338, -1201.1],
  [-1320.4, -1197.2],
  [-1284.5, -1189.3],
  [-1270.1, -1183.9],
  [-1247.6, -1174.2],
  [-1229.6, -1163],
];
/** Where the paths go over it. */
const CROSSED = [-1385.6, -1353, -1301.4];

const beside = (line: Line, d: number): Line =>
  line.map(([x, z], i) => {
    const [a, b] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [x - ((b[1] - a[1]) / l) * d, z + ((b[0] - a[0]) / l) * d];
  });

function canal(y: Yard): void {
  const g = y.solid;
  const [l, r] = [beside(CANAL, 2), beside(CANAL, -2)];
  for (let i = 1; i < CANAL.length; i++) {
    const [a, b, c, d] = [l[i - 1]!, l[i]!, r[i]!, r[i - 1]!];
    const h = [a, b, c, d].map(([x, z]) => y.lie.height(x, z) + 0.06) as [number, number, number, number];
    g.quad([a[0], h[0], a[1]], [b[0], h[1], b[1]], [c[0], h[2], c[1]], [d[0], h[3], d[1]], POND);
  }
  for (const s of [l, r]) curb(g, y.lie, s, 0.42, 0.55, RUBBLE);
  for (const s of [l, r]) bar(y, s, 0.6);
}

/** A bridge of boards between rails of dark brown posts, from one place to another. */
export function boardwalk(
  g: GeoBuilder,
  lie: Lie,
  a: P2,
  b: P2,
  wide: number,
  post: Rgb,
  deck: Rgb,
  up = 0.5,
): void {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const h = Math.max(lie.height(...a), lie.height(...b));
  set(g, (a[0] + b[0]) / 2, h, (a[1] + b[1]) / 2, angle);
  const n = Math.round(l / 0.3);
  // Low at both ends.
  const rise = (u: number): number => up * Math.min(1, (l / 2 - Math.abs(u)) / 1.4 + 0.12);
  for (let i = 0; i < n; i++) {
    const u = -l / 2 + ((i + 0.5) * l) / n;
    const t = rise(u);
    g.box(u - 0.14, t - 0.08, -wide / 2, u + 0.14, t, wide / 2, shade(deck, 0.86 + 0.28 * hash2(i, 5, 7)));
  }
  for (const s of [1, -1]) {
    const v = (s * wide) / 2;
    const m = Math.round(l / 1.8);
    for (let i = 0; i <= m; i++) {
      const u = -l / 2 + (i * l) / m;
      g.beam([u, rise(u) - 0.5, v], [u, rise(u) + 1.05, v], 0.06, post);
      if (i < m) {
        const w = u + l / m;
        g.beam([u, rise(u) + 1, v], [w, rise(w) + 1, v], 0.045, post);
        for (let k = 1; k < 6; k++) {
          const q = u + ((w - u) * k) / 6;
          g.beam([q, rise(q) + 0.1, v], [q, rise(q) + 0.98, v], 0.028, post);
        }
      }
    }
  }
  g.reset();
}

function overCanal(g: GeoBuilder, _p: Spot, _h: number, lie: Lie): void {
  for (const x of CROSSED)
    boardwalk(
      g,
      lie,
      [x, -1206.6 + (x + 1385) * 0.05],
      [x + 0.6, -1197.4 + (x + 1385) * 0.05 + (x > -1310 ? 4 : 0)],
      3,
      RED_BROWN,
      WOOD,
    );
}

/** Bins one throws things into by the mouth: a bear, a whale and a frog. */
function mouths(g: GeoBuilder, p: Spot, h: number): void {
  set(g, p.x, h, p.z, p.angle);
  const [bear, whale, frog] = [rgb(0x74412f), rgb(0x2f5f86), rgb(0x2f9a48)];
  const mouth = (u: number, y: number, v: number, r: number): void => {
    g.box(u - r, y - r * 0.4, v, u + r, y + r * 0.4, v + 0.03, rgb(0x15120f), { bottom: true });
  };
  clump(g, -1.5, 0.4, 0, 0.5, shade(bear, 1.3), 0.9);
  clump(g, -1.5, 0.95, 0, 0.38, shade(bear, 1.3), 0.9);
  for (const s of [-1, 1]) clump(g, -1.5 + s * 0.27, 1.28, 0, 0.12, shade(bear, 1.3), 1);
  clump(g, -1.5, 0.98, 0.3, 0.16, rgb(0xc9a27a), 0.8);
  mouth(-1.5, 0.76, 0.37, 0.2);
  g.cylinder(0, 0, 0, 0.42, 0.9, 0.4, 12, whale);
  clump(g, 0, 1.05, 0, 0.44, shade(whale, 1.35), 1);
  g.box(-0.2, 0.1, 0.36, 0.2, 0.95, 0.43, rgb(0xe7dcb9));
  mouth(0, 1.08, 0.4, 0.22);
  for (const s of [-1, 1]) g.box(s * 0.35 - 0.2, 0, 0.1, s * 0.35 + 0.2, 0.1, 0.6, whale);
  clump(g, 1.5, 0.42, 0, 0.5, shade(frog, 1.3), 0.85);
  clump(g, 1.5, 0.85, 0.05, 0.36, shade(frog, 1.3), 0.7);
  for (const s of [-1, 1]) {
    clump(g, 1.5 + s * 0.18, 1.1, 0.15, 0.13, rgb(0xf2f2ee), 1);
    g.box(1.5 + s * 0.18 - 0.03, 1.08, 0.27, 1.5 + s * 0.18 + 0.03, 1.16, 0.3, rgb(0x15120f));
    clump(g, 1.5 + s * 0.42, 0.22, 0.25, 0.2, shade(frog, 1.2), 0.8);
  }
  mouth(1.5, 0.82, 0.38, 0.24);
  g.reset();
}

/** The garden one comes into: a boardwalk between two ponds, boulders, grasses and shrubs cut round. */
const GATE: Spot = { x: -1336.6, z: -1009, angle: -0.77 };
const PONDS: readonly Line[] = [oval(-1344, -1011.6, 4.8, 3, -0.8), oval(-1328, -1003, 6.4, 3.4, -0.4)];
const BEDS: readonly Line[] = [
  [
    [-1341.6, -1004],
    [-1349.4, -1007],
    [-1347, -1018.6],
    [-1336.6, -1018.4],
    [-1333, -1014],
  ],
  [
    [-1337.4, -1000.6],
    [-1328, -1010],
    [-1318, -1006.6],
    [-1317.4, -999.4],
    [-1330.6, -995.4],
  ],
];

function garden(y: Yard): void {
  for (const ring of BEDS) {
    y.cap(ringOf(ring), Math.max(...ring.map(([x, z]) => y.lie.height(x, z))) + 0.12, rgb(0x6d7f45));
    curb(y.solid, y.lie, [...ring, ring[0]!], 0.2, 0.2, rgb(0xb5aea2));
  }
  for (const ring of PONDS) {
    pool(y, ring, BLUE_POOL, rgb(0xcfc8ba), 0.2);
    const [x, z] = middle(ring);
    y.block(x, z, 3.4, 2.6, -0.6, y.lie.height(x, z) - 1, y.lie.height(x, z) + 0.9, false);
  }
}

function plants(g: GeoBuilder, _p: Spot, _h: number, lie: Lie): void {
  boardwalk(g, lie, [-1341, -1001.6], [-1328.6, -1013.6], 3, RED_BROWN, rgb(0x9a7550), 0.35);
  BEDS.forEach((ring, b) => {
    const m = middle(ring);
    ring.forEach((c, i) => {
      const d = ring[(i + 1) % ring.length]!;
      for (let k = 0; k < 4; k++) {
        const t = (k + 0.5) / 4;
        const x = (c[0] + (d[0] - c[0]) * t) * 0.9 + m[0] * 0.1;
        const z = (c[1] + (d[1] - c[1]) * t) * 0.9 + m[1] * 0.1;
        const luck = hash2(i * 7 + k, b, 21);
        const h = lie.height(x, z) + 0.1;
        if (luck < 0.35) clump(g, x, h + 0.42, z, 0.5, rgb(0x6f9a42), 0.95);
        else if (luck < 0.5) g.cylinder(x, h, z, 0.42, h + 1.7, 0.03, 8, CLIPPED);
        else if (luck < 0.62) clump(g, x, h + 0.3, z, 0.42, rgb(0xa83a3a), 0.8);
        else if (luck < 0.8) rock(g, x, h + 0.12, z, 0.3 + luck * 0.4, PALE_ROCK);
        else
          for (let q = 0; q < 9; q++) {
            const a = q * 0.7;
            rod(
              g,
              [x, h, z],
              [x + Math.cos(a) * 0.6, h + 0.95 + 0.3 * Math.sin(q * 5), z + Math.sin(a) * 0.6],
              0.02,
              rgb(0xa9ad62),
            );
          }
      }
    });
    // Short brown posts with a rope from one to the next.
    fenced(g, lie, away([...ring, ring[0]!], m, 0.3), {
      every: 2,
      high: 0.55,
      half: 0.055,
      post: rgb(0x7a3f2c),
      rails: [[0.48, 0.015]],
      rail: ROPE,
      slack: 0.14,
    });
  });
  const p = { x: -1324.6, z: -1015, angle: 0.75 };
  mouths(g, p, lie.height(p.x, p.z));
}

/**
 * Ways in for cars, in the wall: from the car park beside the boulevard, and from the end of the lane in the west. They
 * stand open. Out of the zoo is where their `v` goes.
 */
export const GATES = [
  { x: -1240, z: -911.15, angle: 0.5937, half: 4 },
  { x: -1492.3, z: -1098.95, angle: 0.5085, half: 3.4 },
] as const;
type Gate = (typeof GATES)[number];
/** The wall up to a gate, and on from it. */
const besideGate = (a: P2, gate: Gate, b: P2): Line[] => {
  // Worked out here, as this runs while the modules are still being loaded, `masonry.ts` among them.
  const post = gate.half + 0.35;
  const [u, v] = [Math.cos(gate.angle) * post, Math.sin(gate.angle) * post];
  return [
    [a, [gate.x - u, gate.z - v]],
    [[gate.x + u, gate.z + v], b],
  ];
};

/** The brick wall about it all, with a post every so often. */
export const WALLS: readonly Line[] = [
  // Behind the gardens in the west and the car park, as far as the house at the gate.
  ...besideGate([-1548, -1130], GATES[1], [-1486.5, -1095.7]),
  [
    [-1486.5, -1095.7],
    [-1455, -1069.5],
    [-1408, -1030],
  ],
  [
    [-1408, -1030],
    [-1391, -1019],
    [-1361, -996.2],
  ],
  // From that house along the car park to the corner of the city park, round the yard of the last house.
  ...besideGate([-1279.4, -937.7], GATES[0], [-1200.8, -884.6]),
  [
    [-1200.8, -884.6],
    [-1185.3, -902.4],
    [-1167, -888.2],
    [-1167, -881],
  ],
  [
    [-1078, -1132],
    [-1057.5, -1122.6],
  ],
  [
    [-1548, -1130],
    [-1516.7, -1218.7],
    [-1486.5, -1295.9],
  ],
  [
    [-1486.5, -1295.9],
    [-1400, -1263.5],
  ],
  [
    [-1400, -1263.5],
    [-1315.7, -1231.9],
  ],
  [
    [-1315.7, -1231.9],
    [-1216.3, -1191.6],
  ],
  [
    [-1216.3, -1191.6],
    [-1093.2, -1138.5],
    [-1078, -1132],
  ],
  [
    [-1034, -1064.6],
    [-1090, -988.6],
  ],
  [
    [-1090, -988.6],
    [-1132, -929.6],
    [-1167, -881],
  ],
];
const brick = (line: Line): Monument => {
  const [x, z] = middle(line);
  return {
    x,
    z,
    angle: 0,
    build: (y) => {
      const g = y.solid;
      curb(g, y.lie, line, 2.1, 0.26, BRICK);
      curb(g, y.lie, line, 0.35, 0.36, PLINTH);
      curb(g, y.lie, line, 2.2, 0.4, shade(BRICK, 1.25));
      bar(y, line, 2.2);
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1]!, line[i]!];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const n = Math.round(l / 5);
        for (let k = 0; k < n; k++) {
          const [u, v] = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
          set(g, u, y.lie.height(u, v), v, Math.atan2(b[1] - a[1], b[0] - a[0]));
          g.box(-0.22, -0.4, -0.24, 0.22, 2.3, 0.24, shade(BRICK, 0.88), { top: rgb(0xb9aea0) });
        }
      }
      g.reset();
    },
  };
};

/** Two piers of brick with the name between them, and leaves of green bars that stand open to the inside. */
function gateway(y: Yard, p: Spot & { half: number }, h: number): void {
  const { half } = p;
  within(y, p, h, (g) => {
    for (const s of [-1, 1]) {
      const u = s * (half + 0.35);
      g.box(u - 0.35, -0.6, -0.35, u + 0.35, 3.1, 0.35, shade(BRICK, 0.95));
      g.box(u - 0.42, 3.1, -0.42, u + 0.42, 3.28, 0.42, rgb(0xb9aea0), { bottom: true });
      for (const e of [-0.2, 0.2]) g.beam([u, 3.2, e], [u, 5.1, e], 0.045, PINE);
      const leaf = s * (half - 0.02);
      for (const t of [0.15, 1.1, 2]) g.beam([leaf, t, -0.4], [leaf, t, -0.4 - half + 0.1], 0.035, GREEN);
      for (let v = 0; v <= half - 0.1; v += 0.16)
        g.beam([leaf, 0.12, -0.4 - v], [leaf, 2.1, -0.4 - v], v ? 0.014 : 0.04, GREEN);
    }
    for (const t of [4.3, 5.1]) g.beam([-half - 0.4, t, 0], [half + 0.4, t, 0], 0.06, PINE);
    g.box(-half + 0.5, 4.36, -0.05, half - 0.5, 5.04, 0.05, rgb(0xe7dcb9), { bottom: true });
  });
  for (const s of [-1, 1]) {
    const u = s * (half + 0.35);
    stop(y, p, u - 0.35, -0.35, u + 0.35, 0.35, h - 1, h + 3.2);
  }
  const word = 'ЗОО СКОПЈЕ';
  signOn(
    y.solid,
    { x: p.x, y: h + 4.42, z: p.z, angle: p.angle, out: 0.08 },
    word,
    2 * half - 1.6,
    0.56,
    GREEN,
  );
}

/** Gravel from the gate at the car park to the path about the yards, for whoever drives in. */
export function furnishZoo(tile: Tile): void {
  const [p, wide] = [GATES[0], 3.2];
  if (p.x < tile.x0 || p.x >= tile.x0 + TILE || p.z < tile.z0 || p.z >= tile.z0 + TILE) return;
  const ring = [
    [-wide, 4],
    [wide, 4],
    [wide, -30],
    [-wide, -30],
  ] as const;
  tile.surfaces.push({ lay: Lay.Path, rings: [new Float32Array(ring.flatMap(([u, v]) => from(p, u, v)))] });
}

/** The sign on the house where children learn about animals. */
function lessons(y: Yard, p: Spot, h: number): void {
  const word = 'ЕДУКАТИВЕН ЦЕНТАР';
  const wide = long(word, 0.075);
  within(y, p, h, (g) => {
    g.box(-2, 2.5, -0.05, 2, 3.25, 0.05, rgb(0xb7bcb6), { bottom: true });
  });
  signOn(
    y.solid,
    { x: p.x, y: h + 2.7, z: p.z, angle: p.angle, out: 0.06 },
    word,
    Math.min(3.6, wide),
    0.36,
    rgb(0xe2b92e),
  );
}

export const ZOO: readonly Monument[] = [
  ...PENS.map(pen),
  ...CAGES,
  ...WALLS.map(brick),
  // Nothing stands before a gate or behind it.
  { ...GATES[0], clear: [-4.6, -31, 4.6, 12], build: (y, _, h) => gateway(y, GATES[0], h) },
  { ...GATES[1], clear: [-3.8, -4, 3.8, 7], build: (y, _, h) => gateway(y, GATES[1], h) },
  { ...GATE, build: garden, detail: plants },
  { x: -1338, z: -1201, angle: 0, build: canal, detail: overCanal },
  {
    x: -1325,
    z: -1072,
    angle: 0,
    build: (y) => {
      const shore = yards.lake;
      curb(y.solid, y.lie, [...shore, shore[0]!], 0.5, 0.45, RUBBLE);
      for (const [x, z, t] of [
        [-1346, -1112, 9],
        [-1301, -1090, 10],
        [-1346, -1056, 9],
        [-1306, -1058, 8],
      ] as const)
        willow(y.solid, x, y.lie.height(x, z), z, t);
    },
    detail: lake,
  },
  { x: -1516.2, z: -1175.9, angle: -1.176, build: lessons },
];
