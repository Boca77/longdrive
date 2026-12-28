/**
 * What stands in the open at the edges of the city: the market of Shuto Orizari with the square beside it, in Dracevo
 * the large flag in the park and the cross on the hill, and in Gjorche Petrov the rider, the little engine, the stone
 * in the park and the footbridge under glass. Made after photographs, but for the engine; where each thing stands on
 * the square of Shuto Orizari is a guess, as no map has it.
 */
import { type GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';
import { flag } from './classical';
import { rider } from './figures';
import { arcade, from, type Spot, stop, within } from './masonry';
import type { Yard } from './raise';
import { signOn } from './signs';

const BLACK = rgb(0x26282b);
const PANE = rgb(0x3d474e);
const ZINC = rgb(0xe6e8e6);
const HALL = rgb(0x9db0bd);
const MARBLE = rgb(0xb9b9b5);
const WHITE = rgb(0xf6f5f1);
const PALE = rgb(0xe9e9e6);
const STEEL = rgb(0x9ba0a3);
const RED = rgb(0xc8281f);
const GOLD = rgb(0xf0c132);
const BLUE = rgb(0x2a63b0);
const GREEN = rgb(0x1f9a56);
const BUSH = rgb(0x3f5a34);
const WOOD = rgb(0x8a6a48);
const STONE = rgb(0xe3d3ac);
/** Shirts, dresses and trousers. */
const CLOTHES = [
  0xd9d9d6, 0x2f3440, 0xb63b3f, 0x3e6aa8, 0xe0a2b4, 0x46795a, 0xe2c25a, 0x6d4f82, 0x1f2124,
].map(rgb);
/** The tents and sunshades over the stalls. */
const TENTS = [0x343a63, 0x3b63b5, 0x4f9466, 0x6a4a8c, 0xc63a36, 0xe4e2dc].map(rgb);

/** Clothes on hangers along `u`, with their fronts to `side`. */
function rail(g: GeoBuilder, u0: number, u1: number, v: number, side: 1 | -1, seed: number): void {
  const n = Math.floor((u1 - u0) / 0.42);
  for (let i = 0; i < n; i++) {
    const k = (seed * 7 + i * 5 + ((i * i) % 7)) % CLOTHES.length;
    const [u, low] = [u0 + i * 0.42, 1.05 - ((k * 3 + i) % 4) * 0.12];
    g.box(u, low, Math.min(v, v + side * 0.1), u + 0.34, 1.95, Math.max(v, v + side * 0.1), CLOTHES[k]!, {
      bottom: true,
    });
  }
  g.box(u0, 1.97, v - 0.02, u1, 2.01, v + 0.02, STEEL, { bottom: true });
}

/** The halls of the market, from one end to the other, and how wide: white roofs over dark glass. */
const SHEDS: readonly (readonly [number, number, number, number, number, Rgb])[] = [
  [-764.2, -4815.5, -795.3, -4799.7, 7.6, ZINC],
  [-756.5, -4787.3, -774.2, -4778.2, 7.6, ZINC],
  [-752.5, -4776.4, -791.5, -4756.5, 7.6, ZINC],
  [-748.7, -4764.8, -783.6, -4746.7, 7.6, ZINC],
  [-744.9, -4753.3, -777.5, -4736.6, 7.6, ZINC],
  [-742.6, -4741, -767.5, -4728.1, 6.6, HALL],
  [-790, -4756.6, -778.9, -4733.6, 4.4, ZINC],
];

function shed(y: Yard, i: number): void {
  const [ax, az, bx, bz, wide, roof] = SHEDS[i]!;
  const [long, angle] = [Math.hypot(bx - ax, bz - az), Math.atan2(bz - az, bx - ax)];
  const n = Math.round(long / 4);
  const [w, step] = [wide / 2, long / n];
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n;
    const at: Spot = { x: ax + (bx - ax) * t, z: az + (bz - az) * t, angle };
    const h = y.lie.height(at.x, at.z);
    within(y, at, h, (g) => {
      const s = step / 2;
      g.box(-s, -1.2, -w, s, 0.25, w, MARBLE);
      g.box(-s, 0.25, -w + 0.12, s, 2.9, w - 0.12, PANE);
      // The rim is black, and the roof falls a little to both sides.
      g.box(-s, 2.75, -w - 0.5, s, 3.3, w + 0.5, BLACK, { bottom: true });
      g.quad([-s, 3.3, w + 0.5], [s, 3.3, w + 0.5], [s, 3.85, 0], [-s, 3.85, 0], roof);
      g.quad([s, 3.3, -w - 0.5], [-s, 3.3, -w - 0.5], [-s, 3.85, 0], [s, 3.85, 0], roof);
      for (const u of [-s, s]) {
        g.tri([u, 3.3, -w - 0.5], [u, 3.3, w + 0.5], [u, 3.85, 0], BLACK);
        g.tri([u, 3.3, w + 0.5], [u, 3.3, -w - 0.5], [u, 3.85, 0], BLACK);
      }
      for (const side of [-1, 1] as const) {
        for (const u of [-s, 0])
          g.box(u - 0.07, 0, side * w - 0.1, u + 0.07, 2.8, side * w + 0.1, BLACK, { bottom: true });
        if ((k + i + side) % 3) rail(g, -s + 0.3, s - 0.3, side * (w + 0.3), side, k * 3 + i + side + 2);
      }
    });
    stop(y, at, -step / 2, -w, step / 2, w, h - 1, h + 3.8);
  }
}

/** Two metres and more of cloth that hangs in folds: `face` gives the colour of each part, along and down. */
function cloth(
  g: GeoBuilder,
  top: number,
  long: number,
  high: number,
  cols: number,
  rows: number,
  face: (u: number, v: number) => Rgb,
): void {
  const at = (i: number, j: number): P3 => {
    const t = i / cols;
    return [
      t * long * 0.94,
      top - (j / rows) * high - t * t * high * 0.32,
      Math.sin(t * 6) * 0.07 * long * t,
    ];
  };
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const c = face((i + 0.5) / cols, (j + 0.5) / rows);
      g.quad(at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j), c);
      g.quad(at(i + 1, j + 1), at(i, j + 1), at(i, j), at(i + 1, j), c);
    }
}

/** Eight rays that grow wider, round a sun. */
const sun = (u: number, v: number): Rgb => {
  const [x, y] = [(u - 0.5) * 2, v - 0.5];
  const r = Math.hypot(x, y);
  if (r < 0.15) return GOLD;
  if (r < 0.2) return RED;
  return Math.cos(Math.atan2(y, x) * 8) > 0.25 ? GOLD : RED;
};
/** Sky over grass, and a wheel between them. */
const wheel = (u: number, v: number): Rgb => {
  const r = Math.hypot((u - 0.5) * 1.6, v - 0.5);
  if (r < 0.06 || (r > 0.2 && r < 0.29)) return RED;
  return v < 0.5 ? BLUE : GREEN;
};

function mast(g: GeoBuilder, u: number, v: number, high: number): void {
  g.cylinder(u, -0.5, v, 0.14 + high * 0.004, high, 0.07, 8, STEEL);
  g.cylinder(u, high, v, 0.12, high + 0.2, 0.04, 8, GOLD);
}

/** A black post with a clock of eight sides on it, to be read from both ways. */
function clock(g: GeoBuilder, u: number, v: number): void {
  g.cylinder(u, -0.5, v, 0.26, 0.5, 0.2, 10, BLACK);
  g.cylinder(u, 0.5, v, 0.1, 4.6, 0.08, 8, BLACK, { cap: false });
  const y = 5.25;
  const ring = (r: number, w: number, c: Rgb, side: 1 | -1): void => {
    const at = (i: number): P3 => {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      return [u + w * side, y + Math.sin(a) * r, v + Math.cos(a) * r];
    };
    for (let i = 0; i < 8; i++) {
      const [a, b] = side > 0 ? [at(i + 1), at(i)] : [at(i), at(i + 1)];
      g.tri([u + w * side, y, v], a, b, c);
    }
  };
  for (const side of [1, -1] as const) {
    ring(0.68, 0.16, BLACK, side);
    ring(0.52, 0.17, PALE, side);
    const o = u + 0.18 * side;
    g.beam([o, y, v], [o, y + 0.4, v + 0.05 * side], 0.02, BLACK);
    g.beam([o, y, v], [o, y + 0.12, v - 0.27 * side], 0.025, BLACK);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const p = (r: number): P3 => [o, y + Math.cos(a) * r, v + Math.sin(a) * r];
      g.beam(p(0.42), p(0.48), 0.014, BLACK);
    }
  }
  for (let i = 0; i < 8; i++) {
    const p = (k: number, w: number): P3 => {
      const a = ((k + 0.5) / 8) * Math.PI * 2;
      return [u + w, y + Math.sin(a) * 0.68, v + Math.cos(a) * 0.68];
    };
    g.quad(p(i, -0.16), p(i, 0.16), p(i + 1, 0.16), p(i + 1, -0.16), BLACK);
    g.quad(p(i, 0.16), p(i, -0.16), p(i + 1, -0.16), p(i + 1, 0.16), BLACK);
  }
}

/** The frame of the tree of the new year, which stays up all the year. */
function cone(g: GeoBuilder, u: number, v: number): void {
  const [r, high, n] = [1.9, 9.5, 22];
  const at = (i: number, t: number): P3 => {
    const a = (i / n) * Math.PI * 2;
    return [u + Math.cos(a) * r * (1 - t), high * t, v + Math.sin(a) * r * (1 - t)];
  };
  for (let i = 0; i < n; i++) {
    g.beam(at(i, 0), at(i, i % 2 ? 0.8 : 0.99), 0.022, BLACK);
    for (const t of [0.01, 0.26, 0.55, 0.8]) g.beam(at(i, t), at(i + 1, t), 0.035, BLACK);
  }
}

function planter(g: GeoBuilder, u: number, v: number): void {
  for (let i = 0; i < 4; i++) {
    const r = 0.5 + (i % 2) * 0.05 + i * 0.015;
    g.box(u - r, i ? i * 0.2 : -0.4, v - r, u + r, i * 0.2 + 0.2, v + r, PALE, { bottom: true });
  }
  g.cylinder(u, 0.75, v, 0.36, 1.2, 0.42, 8, BUSH, { cap: false });
  g.cylinder(u, 1.2, v, 0.42, 2.1, 0.05, 8, shade(BUSH, 1.15));
}

/** A tent over a table and hangers, or a sunshade over boxes. */
function stall(g: GeoBuilder, u: number, v: number, i: number): void {
  const c = TENTS[(i * 5 + (i >> 1)) % TENTS.length]!;
  if (i % 4 === 3) {
    g.cylinder(u, -0.2, v, 0.04, 2.3, 0.04, 6, STEEL, { cap: false });
    g.cylinder(u, 2.05, v, 1.5, 2.6, 0.04, 10, c, { cap: false });
    for (let k = 0; k < 4; k++)
      g.box(u - 1.1 + k * 0.6, -0.1, v - 0.4, u - 0.6 + k * 0.6, 0.55, v + 0.4, CLOTHES[(i + k) % 9]!);
    return;
  }
  const r = 1.55;
  for (const [a, b] of [
    [-r, -r],
    [r, -r],
    [r, r],
    [-r, r],
  ] as const)
    g.box(u + a - 0.03, -0.3, v + b - 0.03, u + a + 0.03, 2.3, v + b + 0.03, STEEL);
  g.box(u - r - 0.06, 2.1, v - r - 0.06, u + r + 0.06, 2.35, v + r + 0.06, c, { bottom: true });
  const top: P3 = [u, 3.35, v];
  const p: readonly P3[] = [
    [u - r, 2.35, v - r],
    [u + r, 2.35, v - r],
    [u + r, 2.35, v + r],
    [u - r, 2.35, v + r],
  ];
  p.forEach((a, k) => g.tri(p[(k + 1) % 4]!, a, top, c, shade(c, 1.12)));
  g.box(u - 1.2, -0.2, v - 0.3, u + 1.2, 0.8, v + 0.5, shade(c, 0.7), { top: CLOTHES[(i * 2) % 9]! });
  rail(g, u - r + 0.1, u + r - 0.1, v - r + 0.1, -1, i);
  rail(g, u - r + 0.1, u + r - 0.1, v + r - 0.1, 1, i + 4);
}

/** The square is long and narrow, between the street and the ends of the halls. South is along it. */
function shuto(y: Yard, p: Spot): void {
  SHEDS.forEach((_, i) => shed(y, i));
  const put = (u: number, v: number, draw: (g: GeoBuilder, at: Spot, h: number) => void, turn = 0): void => {
    const [x, z] = from(p, u, v);
    const at = { x, z, angle: p.angle + turn };
    const h = y.lie.height(x, z);
    within(y, at, h, (g) => draw(g, at, h));
  };
  const hard = (u: number, v: number, a: number, b: number, high: number): void => {
    const [x, z] = from(p, u, v);
    const h = y.lie.height(x, z);
    stop(y, { x, z, angle: p.angle }, -a, -b, a, b, h - 1, h + high);
  };
  // The name of the place, with a heart in the middle, on a foot of grey marble.
  put(31.5, 7.6, (g) => {
    g.box(-5.2, -0.6, -0.45, 5.2, 0.5, 0.45, MARBLE);
    g.box(-5, 0.5, 0.1, 5, 0.58, 0.16, BLACK);
  });
  hard(31.5, 7.6, 5.2, 0.45, 2);
  const [x, z] = from(p, 31.5, 7.6);
  const h = y.lie.height(x, z) + 0.55;
  // Read from the street, so from the south end of the square to the north.
  const say = (u: number, text: string, wide: number): void => {
    for (const [off, c] of [
      [0.12, PALE],
      [0.06, shade(PALE, 0.6)],
    ] as const) {
      const [a, b] = from(p, 31.5 + u, 7.6);
      signOn(y.solid, { x: a, y: h, z: b, angle: p.angle + Math.PI, out: off }, text, wide, 1.45, c);
    }
  };
  say(3.05, 'SHUTO', 3.7);
  say(-2.35, 'ORIZARI', 5);
  put(
    31.5 + 0.72,
    7.6,
    (g) => {
      const o = 0.12;
      for (const u of [-0.24, 0.24]) {
        for (let i = 0; i < 10; i++) {
          const q = (k: number): P3 => {
            const a = (k / 10) * Math.PI * 2;
            return [u + Math.cos(a) * 0.29, 1.5 + Math.sin(a) * 0.29, o];
          };
          g.tri([u, 1.5, o], q(i), q(i + 1), RED);
        }
      }
      g.tri([0, 0.72, o], [0.49, 1.36, o], [-0.49, 1.36, o], RED);
      g.box(-0.3, 1.2, 0, 0.3, 1.5, o, RED);
    },
    Math.PI,
  );
  put(40.5, 5.6, (g) => cone(g, 0, 0));
  hard(40.5, 5.6, 1.6, 1.6, 6);
  put(22, 5, (g) => clock(g, 0, 0));
  put(18, 7.5, (g) => {
    mast(g, 0, 0, 11);
    cloth(g, 10.8, 2.6, 1.6, 8, 6, wheel);
  });
  put(46, 7.6, (g) => {
    mast(g, 0, 0, 14);
    cloth(g, 13.8, 3.6, 1.9, 12, 8, sun);
  });
  for (const [u, v] of [
    [25, 7.6],
    [38, 8.6],
    [44, 3.4],
    [27.5, 3.2],
    [35.5, 3.2],
  ] as const) {
    put(u, v, (g) => planter(g, 0, 0));
    hard(u, v, 0.55, 0.55, 1);
  }
  // Benches of marble round beds of flowers.
  for (const u of [14, 50]) {
    put(u, 4.4, (g) => {
      g.box(-2.6, -0.5, -0.9, 2.6, 0.55, 0.9, MARBLE, { top: BUSH });
      for (const v of [-1.2, 0.9]) g.box(-2.6, 0.3, v, 2.6, 0.45, v + 0.3, WOOD, { bottom: true });
    });
    hard(u, 4.4, 2.6, 1.2, 0.6);
  }
  const rows = [-3, 0.6, 4.2, 7.8, 54.6, 58.2, 61.8, 65.4, 69];
  rows.forEach((u, i) => {
    put(u, 4.6, (g) => stall(g, 0, 0, i));
    hard(u, 4.6, 1.4, 1.4, 2);
  });
}

/** Thirty metres of pole in the park of Dracevo, with the flag that can be seen from the train. */
function parkFlag(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    g.cylinder(0, -0.5, 0, 1.3, 0.35, 1.3, 16, MARBLE);
    mast(g, 0, 0, 24);
    g.cylinder(0, 11.6, 0, 0.34, 11.75, 0.34, 10, STEEL);
    cloth(g, 23.7, 7.2, 3.7, 20, 14, sun);
  });
  stop(y, p, -0.9, -0.9, 0.9, 0.9, h - 1, h + 3);
}

const raised = (y: Yard, p: Spot, u: number, v: number): [number, number, number] => {
  const [x, z] = from(p, u, v);
  return [x, y.lie.height(x, z), z];
};

/** The cross at the Three Pears: pale stone, and each arm ends in three leaves. */
function pears(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    g.box(-1.4, -1, -1.1, 1.4, 0.7, 1.1, STONE);
    const [high, arm, w] = [10, 6.9, 0.42];
    g.box(-w, 0.7, -0.32, w, high - 0.5, 0.32, STONE);
    g.box(-3.2, arm - w, -0.31, 3.2, arm + w, 0.31, STONE, { bottom: true });
    const leaf = (u: number, v: number, r: number): void => {
      for (let i = 0; i < 12; i++) {
        const q = (k: number, s: number): P3 => {
          const a = (k / 12) * Math.PI * 2;
          return [u + Math.cos(a) * r, v + Math.sin(a) * r, s * 0.33];
        };
        g.tri([u, v, 0.33], q(i, 1), q(i + 1, 1), STONE);
        g.tri([u, v, -0.33], q(i + 1, -1), q(i, -1), STONE);
        g.quad(q(i, -1), q(i + 1, -1), q(i + 1, 1), q(i, 1), shade(STONE, 0.9));
      }
    };
    leaf(0, arm, 0.78);
    for (const [u, v, a, b] of [
      [3.2, arm, 1, 0],
      [-3.2, arm, -1, 0],
      [0, high - 0.6, 0, 1],
    ] as const) {
      leaf(u + a * 0.42, v + b * 0.42, 0.46);
      leaf(u + b * 0.42, v + a * 0.42, 0.44);
      leaf(u - b * 0.42, v - a * 0.42, 0.44);
    }
  });
  for (const u of [-3, 3]) flag(y, ...raised(y, p, u, 2.4), 5);
  stop(y, p, -1.4, -1.1, 1.4, 1.1, h - 1, h + 4);
}

const GRANITE = rgb(0x8b8b88);
const BRICK = rgb(0x9a4b38);
const OLD_BRICK = rgb(0x93624a);
const TRUSS = rgb(0xd99a6a);
const GLASS = rgb(0xb4c4c8);
const IRON = rgb(0x2b2c2f);
const BRONZE = rgb(0x4a4238);

/** The rider on the first roundabout of Gjorche Petrov, on a long plinth with pictures of bronze round it. */
function vanguard(y: Yard, p: Spot, h: number): void {
  const [l, w, top] = [4.6, 2.4, 3.7];
  const stone = rgb(0xe4dccb);
  const ring = (d: number, a: number, b: number, c: Rgb): void => {
    // Its ends are bevelled, so it has eight sides.
    const k = 1.3;
    const o: P3[] = [
      [-l - d, 0, -w + k],
      [-l + k, 0, -w - d],
      [l - k, 0, -w - d],
      [l + d, 0, -w + k],
      [l + d, 0, w - k],
      [l - k, 0, w + d],
      [-l + k, 0, w + d],
      [-l - d, 0, w - k],
    ];
    const g = y.solid;
    o.forEach((e, i) => {
      const f = o[(i + 1) % 8]!;
      g.quad([f[0], a, f[2]], [e[0], a, e[2]], [e[0], b, e[2]], [f[0], b, f[2]], c);
      g.tri([0, b, 0], [f[0], b, f[2]], [e[0], b, e[2]], c);
    });
  };
  within(y, p, h, (g) => {
    ring(0.5, -1, 0.45, shade(stone, 0.9));
    ring(0.2, 0.45, 0.8, stone);
    ring(0, 0.8, top - 0.45, stone);
    ring(0.35, top - 0.45, top, stone);
    for (const s of [-1, 1])
      for (const u of [-2.1, 0, 2.1])
        g.box(u - 0.8, 1.15, s * w - 0.05, u + 0.8, top - 0.8, s * w + 0.05, IRON, { bottom: true });
    rider(g, -0.4, top, 0, 4.3, 0, 0, BRONZE, false);
  });
  stop(y, p, -l, -w, l, w, h - 2, h + top);
}

/** The little engine of the narrow railway to Ohrid, on a length of its own rails. */
function pampurche(y: Yard, p: Spot, h: number): void {
  const red = rgb(0xa8302a);
  within(y, p, h, (g) => {
    for (let u = -9; u < 9.1; u += 0.9) g.box(u - 0.1, -0.3, -0.7, u + 0.1, 0.06, 0.7, WOOD);
    for (const v of [-0.33, 0.33]) g.box(-9.4, 0.06, v - 0.03, 9.4, 0.16, v + 0.03, STEEL);
    const wheel = (u: number, r: number): void => {
      for (const s of [-1, 1])
        for (let i = 0; i < 12; i++) {
          const q = (k: number): P3 => {
            const a = (k / 12) * Math.PI * 2;
            return [u + Math.cos(a) * r, 0.16 + r + Math.sin(a) * r, s * 0.46];
          };
          const m: P3 = [u, 0.16 + r, s * 0.46];
          if (s > 0) g.tri(m, q(i), q(i + 1), red);
          else g.tri(m, q(i + 1), q(i), red);
        }
    };
    for (const u of [0.4, 1.3, 2.2, 3.1]) wheel(u, 0.36);
    for (const u of [-4, -3.2, -2.4]) wheel(u, 0.3);
    g.box(-1.1, 0.62, -0.42, 3.9, 0.85, 0.42, IRON, { bottom: true });
    g.box(-0.2, 0.85, -0.85, 3.4, 0.95, 0.85, IRON, { bottom: true });
    g.box(3.9, 0.5, -0.75, 4.05, 0.95, 0.75, red, { bottom: true });
    // The boiler lies along it.
    for (let i = 0; i < 14; i++) {
      const q = (k: number, u: number): P3 => {
        const a = (k / 14) * Math.PI * 2;
        return [u, 1.55 + Math.sin(a) * 0.52, Math.cos(a) * 0.52];
      };
      g.quad(q(i + 1, 0), q(i, 0), q(i, 3.7), q(i + 1, 3.7), IRON);
      g.tri([3.7, 1.55, 0], q(i + 1, 3.7), q(i, 3.7), shade(IRON, 1.5));
    }
    g.cylinder(3.2, 2, 0, 0.17, 2.85, 0.2, 10, IRON);
    g.cylinder(2.1, 2, 0, 0.24, 2.4, 0.16, 10, IRON);
    g.cylinder(1.1, 2, 0, 0.24, 2.45, 0.16, 10, rgb(0xb08a3c));
    g.box(-1.3, 0.85, -0.85, 0, 1.8, 0.85, IRON);
    for (const [u, v] of [
      [-1.25, -0.8],
      [-1.25, 0.8],
      [-0.05, -0.8],
      [-0.05, 0.8],
    ] as const)
      g.box(u - 0.05, 1.8, v - 0.05, u + 0.05, 2.7, v + 0.05, IRON);
    g.box(-1.5, 2.7, -1, 0.15, 2.8, 1, IRON, { bottom: true });
    g.box(-4.4, 0.6, -0.75, -1.7, 1.75, 0.75, IRON, { bottom: true });
    g.box(-3.9, 1.75, -0.6, -1.9, 2, 0.6, rgb(0x171719));
  });
  stop(y, p, -4.4, -0.85, 4.05, 0.85, h - 1, h + 2.7);
}

/** The stone with the names of those who fell in the war, in the park of Gjorche Petrov. */
function fallen(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    for (const s of [-1, 1]) {
      g.box(s > 0 ? 3.7 : -4, -0.5, -2.6, s > 0 ? 4 : -3.7, 0.55, 2.6, BRICK);
      g.box(s > 0 ? 1 : -4, -0.5, 2.6, s > 0 ? 4 : -1, 0.55, 2.9, BRICK);
      g.box(s * 1.35 - 0.35, -0.5, 2.3, s * 1.35 + 0.35, 0.85, 3, BRICK);
    }
    g.box(-4, -0.5, -2.9, 4, 0.55, -2.6, BRICK);
    g.box(-1.1, -0.5, -0.6, 1.1, 0.95, 0.6, GRANITE);
    g.box(-0.7, 0.95, -0.5, 0.7, 3.3, 0.1, GRANITE);
    g.box(-0.85, 3.3, -0.55, 0.85, 3.4, 0.15, GRANITE, { bottom: true });
    g.box(-0.38, 1.3, 0.1, 0.38, 3.1, 0.13, IRON, { bottom: true });
    g.box(-0.9, 0.95, 0.15, 0.9, 1.2, 0.55, RED);
  });
  stop(y, p, -1.1, -0.6, 1.1, 0.6, h - 1, h + 3.4);
}

/** An opening with a round head on a wall that looks along `z`. */
function arched(g: GeoBuilder, u: number, w: number, y0: number, y1: number, z: number, c: Rgb): void {
  const s = y1 - w;
  g.quad([u - w, y0, z], [u + w, y0, z], [u + w, s, z], [u - w, s, z], shade(c, 0.85), c);
  for (let i = 0; i < 6; i++) {
    const [a, b] = [(Math.PI * i) / 6, (Math.PI * (i + 1)) / 6];
    g.tri(
      [u, s, z],
      [u + Math.cos(a) * w, s + Math.sin(a) * w, z],
      [u + Math.cos(b) * w, s + Math.sin(b) * w, z],
      c,
    );
  }
}

/** One of the four towers of Vlajko: a foot of yellow stone with arches in it, brick over that, and a roof like a hat. */
function turret(y: Yard, p: Spot, floor: number, roof: Rgb): void {
  const e = y.lie.height(p.x, p.z);
  const sand = shade(STONE, 0.78);
  const cornice = shade(STONE, 0.95);
  const h = floor - 0.2;
  within(y, p, 0, (g) => {
    g.box(-2.1, e - 1, -2.1, 2.1, e + 0.5, 2.1, shade(sand, 0.8));
    g.box(-2, e + 0.5, -2, 2, h, 2, sand, { base: shade(sand, 0.85) });
    g.box(-2.3, h, -2.3, 2.3, h + 0.3, 2.3, cornice, { bottom: true });
    g.box(-1.7, h + 0.3, -1.7, 1.7, h + 4, 1.7, OLD_BRICK, { base: shade(OLD_BRICK, 0.9) });
    g.box(-1.95, h + 3, -1.95, 1.95, h + 3.35, 1.95, cornice, { bottom: true });
    g.box(-2.45, h + 4, -2.45, 2.45, h + 4.15, 2.45, shade(roof, 0.8), { bottom: true });
    for (const [i, [u0, v0, u1, v1]] of (
      [
        [-1, 1, 1, 1],
        [1, 1, 1, -1],
        [1, -1, -1, -1],
        [-1, -1, -1, 1],
      ] as const
    ).entries()) {
      const c = shade(roof, i % 2 ? 0.94 : 1);
      g.quad(
        [u0 * 2.55, h + 4.15, v0 * 2.55],
        [u1 * 2.55, h + 4.15, v1 * 2.55],
        [u1 * 0.25, h + 6, v1 * 0.25],
        [u0 * 0.25, h + 6, v0 * 0.25],
        c,
      );
      for (const k of [-1, -0.5, 0, 0.5]) {
        const at = (r: number, y0: number): P3 => {
          const m = (k + 1) / 2;
          return [(u0 + (u1 - u0) * m) * r, y0, (v0 + (v1 - v0) * m) * r];
        };
        g.beam(at(2.55, h + 4.2), at(0.25, h + 6.03), 0.04, shade(roof, 0.82));
      }
    }
    g.cylinder(0, h + 5.9, 0, 0.34, h + 6.3, 0.1, 6, shade(roof, 0.8));
    g.cylinder(0, h + 6.2, 0, 0.04, h + 7, 0.02, 5, IRON);
  });
  for (let q = 0; q < 4; q++)
    within(y, { x: p.x, z: p.z, angle: p.angle + (q * Math.PI) / 2 }, 0, (g) => {
      // Below, a blind arch between two of brick, and slots under the edge.
      arched(g, 0, 0.72, e + 0.5, h - 1.7, 2.02, shade(sand, 1.12));
      arched(g, 0, 0.5, e + 0.5, h - 1.95, 2.05, q % 2 ? shade(OLD_BRICK, 0.8) : rgb(0x4a3a34));
      for (let i = -2; i <= 2; i++)
        g.box(i * 0.68 - 0.16, h - 1.25, 1.9, i * 0.68 + 0.16, h - 0.3, 2.03, OLD_BRICK);
      // Above, corners that stand out, and a small window with a round head.
      for (const s of [-1, 1])
        g.box(s * 1.5 - 0.25, h + 0.3, 1.6, s * 1.5 + 0.25, h + 3, 1.78, shade(OLD_BRICK, 1.12));
      for (const u of [-0.75, 0, 0.75]) arched(g, u, 0.24, h + 0.8, h + 2.5, 1.72, shade(OLD_BRICK, 0.72));
      arched(g, 0, 0.17, h + 1.1, h + 2.3, 1.74, PANE);
    });
  stop(y, p, -2.1, -2.1, 2.1, 2.1, e - 2, h + 4);
}

/**
 * The footbridge they call Vlajko, level from one side of the boulevard to the other: white beams in triangles with
 * boards behind them, rusty ones below, a long gable of cloudy glass over it, and two towers where it lands.
 */
function vlajko(y: Yard, p: Spot): void {
  const over = y.lie.edges.find((e) => e.deck && e.name === 'Влајко');
  const h = over?.deck?.[2];
  if (!h) return;
  // Its towers stand behind the pavement on either side.
  const [a, b] = [-21.4, 11.4];
  const w = 2.2;
  const rust = shade(TRUSS, 0.62);
  within(y, p, 0, (g) => {
    const [u0, u1] = [a + 1.9, b - 1.9];
    const n = 10;
    const at = (i: number): number => u0 + ((u1 - u0) * i) / n;
    for (const s of [-1, 1]) {
      const v = s * w;
      const flat = (l: number, r: number, lo: number, hi: number, d: number, c: Rgb): void =>
        g.box(l, h + lo, Math.min(d, d + 0.05), r, h + hi, Math.max(d, d + 0.05), c, { bottom: true });
      // Boards as high as one's chest, and panes over them.
      flat(at(0) + 0.9, at(n) - 0.9, -0.1, 1.5, v - s * 0.2, PALE);
      flat(at(0) + 0.9, at(n) - 0.9, 1.5, 2.6, v - s * 0.2, shade(GLASS, 0.62));
      g.beam([u0, h - 0.25, v], [u1, h - 0.25, v], 0.17, PALE);
      g.beam([at(1) - 0.9, h + 2.65, v], [at(n - 1) + 0.9, h + 2.65, v], 0.14, PALE);
      // The first and the last lean inwards.
      g.beam([u0, h - 0.25, v], [at(1) - 0.9, h + 2.65, v], 0.16, PALE);
      g.beam([u1, h - 0.25, v], [at(n - 1) + 0.9, h + 2.65, v], 0.16, PALE);
      for (let i = 1; i < n; i++) {
        g.beam([at(i), h - 0.25, v], [at(i), h + 2.65, v], 0.1, PALE);
        if (i + 1 === n) continue;
        const up = i % 2 ? [2.65, -0.25] : [-0.25, 2.65];
        g.beam([at(i), h + up[0]!, v], [at(i + 1), h + up[1]!, v], 0.09, PALE);
      }
      // Cloth with a picture, for whoever pays for it.
      for (const [l, r, c] of [
        [5.1, 7.6, WHITE],
        [7.8, 9.6, rgb(0xe9ecef)],
      ] as const) {
        const [p0, p1] = s > 0 ? [at(l), at(r)] : [at(n - r), at(n - l)];
        g.box(p0, h - 0.05, Math.min(v, v + s * 0.2), p1, h + 2.1, Math.max(v, v + s * 0.2), c, {
          bottom: true,
        });
      }
    }
    // What carries the floor, long rusty beams with crosses between them.
    for (const v of [-w, -w * 0.4, w * 0.4, w]) g.beam([u0, h - 0.6, v], [u1, h - 0.6, v], 0.1, rust);
    for (let i = 0; i < n; i++) {
      g.beam([at(i), h - 0.6, -w - 0.5], [at(i), h - 0.6, w + 0.5], 0.1, rust);
      g.beam([at(i), h - 0.62, -w], [at(i + 1), h - 0.62, w], 0.07, rust);
      g.beam([at(i), h - 0.62, w], [at(i + 1), h - 0.62, -w], 0.07, rust);
    }
    // The roof, with ribs, from behind the one pair of towers to behind the other.
    const [r0, r1, low, high, out] = [a - 2.2, b + 2.2, h + 2.8, h + 4.7, w + 0.25];
    const cloud = rgb(0xaeb09f);
    const ribs = Math.round((r1 - r0) / 1.05);
    for (let i = 0; i < ribs; i++) {
      const [l, r] = [r0 + ((r1 - r0) * i) / ribs, r0 + ((r1 - r0) * (i + 1)) / ribs];
      const c = shade(cloud, [1, 0.93, 1.05, 0.97][i % 4]!);
      for (const s of [-1, 1]) {
        const q: [P3, P3, P3, P3] = [
          [l, low, s * out],
          [r, low, s * out],
          [r, high, 0],
          [l, high, 0],
        ];
        g.quad(q[0], q[1], q[2], q[3], shade(c, 0.94), c);
        g.quad(q[3], q[2], q[1], q[0], shade(c, 0.8));
        g.beam([l, low, s * (out + 0.03)], [l, high + 0.04, 0], 0.035, PALE);
      }
    }
    g.beam([r0, high + 0.02, 0], [r1, high + 0.02, 0], 0.08, PALE);
    for (const s of [-1, 1]) g.beam([r0, low, s * out], [r1, low, s * out], 0.09, rust);
    for (const u of [r0, r1]) {
      g.tri([u, low, -out], [u, low, out], [u, high, 0], PALE);
      g.tri([u, low, out], [u, low, -out], [u, high, 0], PALE);
    }
    // Posts under it where there is no truss.
    for (const u of [r0 + 0.1, a - 0.6, a + 1.6, b - 1.6, b + 0.6, r1 - 0.1])
      for (const s of [-1, 1]) g.beam([u, h, s * (w - 0.1)], [u, low, s * (w - 0.1)], 0.07, rust);
  });
  const g = y.solid;
  for (const s of [-1, 1]) {
    const m = s > 0 ? 6.35 : -16.35;
    const [x, z] = from(p, m, 0);
    const angle = s > 0 ? p.angle : p.angle + Math.PI;
    signOn(g, { x, y: h + 0.95, z, angle, out: w + 0.24 }, 'TINEX', 3.4, 1.1, rgb(0x1d2b52));
    signOn(g, { x, y: h + 0.1, z, angle, out: w + 0.24 }, 'ПОЛНА ТОРБА', 5, 0.8, BLACK);
  }
  for (const u of [a, b]) {
    for (const s of [-1, 1]) {
      const [x, z] = from(p, u, s * 4.6);
      turret(y, { x, z, angle: p.angle }, h, u < 0 ? rgb(0x5d3f38) : rgb(0x5c625f));
    }
    // An arch of brick from the one tower to the other, under the way.
    const [x, z] = from(p, u, 0);
    const e = y.lie.height(x, z);
    within(y, { x, z, angle: p.angle + Math.PI / 2 }, 0, (q) =>
      arcade(q, -2.65, 2.65, -0.7, 0.7, e - 0.5, h - 0.45, 1, OLD_BRICK, { pier: 0.12, spring: e + 2 }),
    );
  }
}

export const OUTSKIRTS = [
  { x: -752.7, z: -4808.8, angle: 1.256, clear: [-6, 1.5, 74, 10], build: shuto },
  { x: 7101.9, z: 6588.7, angle: 0.44, clear: [-2, -2, 2, 2], build: parkFlag },
  { x: 7412.8, z: 7542.8, angle: 0.4, clear: [-4, -3, 4, 3], build: pears },
  { x: -5602, z: -1127, angle: -2, clear: [-6, -4, 6, 4], build: vanguard },
  { x: -5806.5, z: -1220.8, angle: 2.724, clear: [-10, -2, 10, 2], build: pampurche },
  { x: -5781, z: -1186.5, angle: Math.PI, clear: [-5, -4, 5, 4], build: fallen },
  { x: -4757.7, z: -1062.4, angle: 1.894, clear: [-24, -7, 14, 7], build: vlajko },
] as const;
