/**
 * Shops at the foot of a house, as they look from close by: set back between piers, with a low wall under the pane, a
 * door, a board with a name, and here and there an awning, crates on the pavement or a grating that is down for good.
 * Each has as much of the wall as the shader gives one of its shops, see `trade` in `facade.ts`, and sells what one sees
 * through the window. Who they are is made up; where the name of a real one hangs, no other is written.
 */
import { hash2 } from '../core/math';
import { BAYS, OPEN, SHOPS, STEADY } from '../render/city/facade';
import { blend, type Frame, frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { awning, slats, tuft } from './block';
import { houseLuck, luckOf, ownOf } from './fittings';
import { lengthOf, letters } from './lettering';
import { type Built, pick, type Yard } from './raise';
import type { House, Tile } from './tile';
import { block, pane, sheet, under, type Wall } from './walling';

const hues = (...list: number[]): Rgb[] => list.map(rgb);
const IRON = rgb(0x37393b);
const GREY = rgb(0x9a9c9c);
const METAL = rgb(0xb9bcbb);
const WHITE = rgb(0xecebe5);
const CREAM = rgb(0xe9dfcd);
const STONE = rgb(0xb9b2a5);
const PAVING = rgb(0xa9a49b);
const CLAY = rgb(0x9c6248);
const LAMP = rgb(0xffe9c4);
const CLOTH = hues(0xb5452f, 0xd19a3e, 0x3f7f86, 0x9c3530, 0x4a6f94, 0x6d4a35);
const FRUIT = hues(0xc8372f, 0xe08a2c, 0xe6c23c, 0x7a3f56, 0xd9a05a);
const LEAVES = hues(0x5a7a38, 0x4d6b2f);

/** What they are called, by what is on their shelves: groceries, clothes, a bar, and anything else. */
const NAMES: readonly (readonly string[])[] = [
  ['МАРКЕТ', 'ПЕКАРА', 'ОВОШЈЕ', 'МЕСАРА', 'БУРЕК', 'СЛАТКИ', 'МИНИ МАРКЕТ', 'ПИЛЕ'],
  ['МОДА', 'ТЕКСТИЛ', 'ЧЕВЛИ', 'БУТИК', 'КОНФЕКЦИЈА', 'ЗАВЕСИ'],
  ['КАФЕ', 'БАР', 'ПИЦА', 'СКАРА', 'ЕСПРЕСО', 'ГРИЛ'],
  ['ФРИЗЕР', 'ОПТИКА', 'КНИГИ', 'АПТЕКА', 'ФОТО', 'ИГРАЧКИ', 'ТУТУН', 'КЛУЧЕВИ', 'СЕРВИС', 'ПАПИР', 'ЗЛАТАР'],
];
/** Boards in the colours that the shader paints them in; its green would be drawn as leaves here. */
const boardOf = (shop: number): Rgb =>
  shop < 0.3
    ? [0.42, 0.06, 0.045]
    : shop < 0.5
      ? [0.05, 0.13, 0.3]
      : shop < 0.65
        ? [0.04, 0.19, 0.16]
        : shop < 0.82
          ? [0.07, 0.07, 0.075]
          : [0.62, 0.6, 0.55];

type Span = readonly [number, number];
const BACK = 0.35;
/** Half as wide as what stands between two of them. */
const PIER = 0.16;

/** Where along a wall real names hang, see `boards.ts`. */
export function trades(tile: Tile, w: Wall): Span[] {
  const [mx, mz] = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
  const [e, f] = [(w.b[0] - w.a[0]) / w.long, (w.b[1] - w.a[1]) / w.long];
  return tile.boards.flatMap(({ x, z, wide }): Span[] => {
    const [u, out] = [(x - mx) * e + (z - mz) * f, (x - mx) * w.n[0] + (z - mz) * w.n[1]];
    return Math.abs(out) < 1.2 && Math.abs(u) < w.long / 2 + 1 ? [[u - wide / 2, u + wide / 2]] : [];
  });
}

/** All the shops along one wall, with the ways into the house left out. */
export function shops(
  y: Yard,
  here: Frame,
  b: Built,
  h: House,
  w: Wall,
  gates: readonly Span[],
  named: readonly Span[],
): void {
  const n = Math.max(1, Math.round(w.long / BAYS[SHOPS]));
  const [bay, half] = [w.long / n, w.long / 2];
  const fronts: { at: Span; j: number; main: boolean }[] = [];
  for (let j = 0; j * 2 < n; j++) {
    const [first, last] = [j * 2, Math.min(n, j * 2 + 2)];
    const [a, e] = [first * bay - half + (first ? PIER : 0.34), last * bay - half - (last < n ? PIER : 0.34)];
    // What the ways in leave of it.
    let parts: Span[] = [[a, e]];
    for (const [g0, g1] of gates)
      parts = parts.flatMap(([p, q]): Span[] =>
        g1 <= p || g0 >= q
          ? [[p, q]]
          : [
              [p, Math.min(q, g0 - 0.1)],
              [Math.max(p, g1 + 0.1), q],
            ],
      );
    parts = parts.filter(([p, q]) => q - p > 1.1);
    const most = Math.max(...parts.map(([p, q]) => q - p));
    parts.forEach((at) => fronts.push({ at, j, main: at[1] - at[0] === most }));
  }
  // Wall from top to bottom wherever there is neither a window nor a way in.
  let from = -half;
  for (const [p, q] of [...fronts.map((o) => o.at), ...gates, [half, half] as const].sort(
    (s, t) => s[0] - t[0],
  )) {
    sheet(y, here, from, 0, p, b.shop, b.seed, b.wall);
    from = Math.max(from, q);
  }
  for (const o of fronts) front(y, here, b, h, w, n, o, named);
}

function front(
  y: Yard,
  here: Frame,
  b: Built,
  h: House,
  w: Wall,
  n: number,
  { at: [a, e], j, main }: { at: Span; j: number; main: boolean },
  named: readonly Span[],
): void {
  const g = y.solid;
  const [bay, half, z] = [w.long / n, w.long / 2, -BACK];
  const [lo, hi] = [0.1 * b.shop, 0.8 * b.shop];
  const own = ownOf(b.seed);
  const luck = (k: number): number =>
    hash2(b.seed * 13 + j * 7 + k, Math.round(w.long * 10) + Math.round(w.n[0] * 9), 47);
  // As the shader has it.
  const shop = luckOf(j, own * 4);
  const kind = Math.floor(((shop * 13) % 1) * 5);
  const shut = kind > 3 && (shop * 29) % 1 >= 0.45;
  const dark = houseLuck(b.seed) < 0.5;
  const metal = dark ? IRON : GREY;
  const painted = houseLuck(b.seed) >= 0.25;
  const board = painted ? boardOf(shop) : shade(b.wall, 0.9);

  // The sides, the floor before it, and the board above with its underside.
  const side = shade(b.wall, 0.85);
  g.quad([a, 0, 0], [a, 0, z], [a, hi, z], [a, hi, 0], side);
  g.quad([e, 0, z], [e, 0, 0], [e, hi, 0], [e, hi, z], side);
  g.quad([a, 0.03, 0], [e, 0.03, 0], [e, 0.03, z], [a, 0.03, z], PAVING);
  sheet(y, here, a, hi, e, b.shop, b.seed, b.wall);
  g.quad([a, hi, z], [e, hi, z], [e, hi, 0], [a, hi, 0], shade(b.wall, 0.5));

  const span = [a, e] as const;
  const glass = (u0: number, u1: number, v0: number): void => {
    if (u1 - u0 < 0.03) return;
    const at = (u: number): { p: P3; n: P3 } => ({ p: [u, v0, z], n: [0, 0, 1] });
    const bays = [u0 / bay + n / 2, u1 / bay + n / 2] as const;
    y.panes.piece(
      here,
      [at(u0), at(u1)],
      hi,
      bays,
      [v0 / b.shop, 0.8],
      [bay, b.shop, 1],
      SHOPS,
      h.seed + STEADY_OPEN,
      metal,
    );
  };
  if (shut) {
    pane(g, a, 0.03, e, hi, z, IRON);
    slats(g, a + 0.06, e - 0.06, 0.08, hi, z + 0.1, 0.17, METAL);
    for (const u of [a, e - 0.07]) g.box(u, 0.03, z, u + 0.07, hi, z + 0.15, IRON);
  } else {
    // The door is where the shader has it: in the right half of every other bay, or else at the end.
    const right = Math.min(e - 0.04, (Math.min(n, j * 2 + 2) - 0.04) * bay - half);
    const [d1, d0] = [right, Math.max(a + 0.04, right - Math.min(1.9, 0.46 * bay))];
    const till = main ? d0 : e;
    glass(a, till, lo);
    if (main) {
      glass(d0, d1, 0.05);
      glass(d1, e, lo);
    }
    // A low wall under the panes, with a ledge on it.
    const foot = shade(blend(b.wall, STONE, 0.5), 0.72);
    if (till - a > 0.1) {
      block(g, a, 0.03, till, lo, z, z + 0.08, foot);
      block(g, a, lo, till, lo + 0.04, z, z + 0.12, STONE);
    }
    const bars = [a + 0.03, e - 0.03];
    for (let i = j * 2; i < Math.min(n, j * 2 + 2); i++)
      for (const t of [0, 0.25, 0.75]) {
        const u = (i + t) * bay - half;
        if (u > a + 0.2 && u < till - 0.2) bars.push(u);
      }
    if (main) bars.push(d0, (d0 + d1) / 2);
    for (const u of bars) {
      const low = main && u > d0 - 0.1 ? 0.03 : lo;
      pane(g, u - 0.03, low, u + 0.03, hi, z + 0.05, metal);
    }
    pane(g, a, hi - 0.06, e, hi, z + 0.05, metal);
    if (hi > 2.6) pane(g, a, 2.2, e, 2.25, z + 0.052, metal);
    if (main) {
      pane(g, d0, 0.03, d1, 0.2, z + 0.052, metal);
      const u = (d0 + d1) / 2 + 0.1;
      g.beam([u, 0.85, z + 0.1], [u, 1.35, z + 0.1], 0.016, METAL);
    }
  }

  const real = named.some(([p, q]) => p < e && q > a);
  const [y0, y1] = [hi + 0.05, b.shop - 0.06];
  if (painted) {
    // Boards that shine themselves do so but a little, or at night they would be as bright as their letters.
    g.glow = !shut && luck(1) < 0.4 ? 0.1 : 0;
    block(g, a - 0.05, y0, e + 0.05, y1, 0, 0.07, shut ? shade(board, 0.8) : board);
    g.glow = 0;
  }
  if (!main || real) return;
  const list = NAMES[Math.min(3, kind)]!;
  // None is called the same as the one beside it.
  const name = pick(list, j + Math.floor(hash2(b.seed, Math.round(w.long * 10), 48) * 997));
  // Those that have no board have only letters on the wall.
  const tall = Math.min(0.36, y1 - y0 - 0.12, (e - a - 0.5) / lengthOf(name));
  const lit = !shut && luck(3) < 0.75;
  if (tall > 0.14) {
    const out = painted ? 0.075 : 0.01;
    g.glow = lit ? 0.75 : 0;
    const ink = board[0] + board[1] + board[2] > 0.95 ? IRON : WHITE;
    letters(g, name, (a + e) / 2, (y0 + y1 - tall) / 2, tall, out, out + 0.02, ink, 0.18);
    g.glow = 0;
  }
  if (!lit && !shut) {
    // Two lamps on arms shine down on it.
    for (const s of [-1, 1]) {
      const u = (a + e) / 2 + (s * (e - a)) / 4;
      g.beam([u, y1 - 0.02, 0.05], [u, y1 + 0.02, 0.42], 0.012, IRON);
      g.box(u - 0.09, y1 - 0.05, 0.36, u + 0.09, y1 + 0.03, 0.48, IRON);
      g.glow = 1;
      under(g, u, y1 - 0.055, 0.42, 0.07, 0.045, LAMP);
      g.glow = 0;
    }
  }
  if (shut) return;
  const extra = luck(4);
  if (extra < 0.24) {
    const c = pick(CLOTH, Math.floor(extra * 997));
    const stripes = luck(5) < 0.55 ? Math.round((e - a) / 0.5) | 1 : 1;
    awning(y, here, a + 0.05, e - 0.05, hi + 0.04, hi - 0.46, 1, c, stripes, 0.03);
  } else if (extra < 0.5) blade(g, here, name[0]!, painted ? board : pick(CLOTH, j), span[0] - 0.02);
  if (kind === 0 && luck(6) < 0.45) crates(g, a + 0.2, main ? e - Math.min(1.9, 0.46 * bay) - 0.3 : e, j);
  if (kind === 2 && luck(6) < 0.5)
    for (const u of [a + 0.35, e - Math.min(1.9, 0.46 * bay) - 0.4]) {
      if (u < a + 0.3) continue;
      g.cylinder(u, 0.02, 0.4, 0.2, 0.46, 0.27, 8, CLAY, { top: rgb(0x3b2f26) });
      for (const [r, v, up] of [
        [0.32, 0.42, 0.42],
        [0.24, 0.72, 0.36],
      ] as const)
        tuft(g, u, v, 0.4, r, up, pick(LEAVES, j));
    }
}
const STEADY_OPEN = STEADY + OPEN;

/** Fruit and greens on the pavement. */
function crates(g: GeoBuilder, from: number, to: number, seed: number): void {
  for (let i = 0; from + (i + 1) * 0.62 < to && i < 5; i++) {
    const [u, c] = [from + i * 0.62, pick(FRUIT, i + seed)];
    g.box(u, 0, 0.08, u + 0.55, 0.52, 0.58, rgb(0x8f6d48));
    for (let q = 0; q < 6; q++)
      tuft(g, u + 0.12 + (q % 3) * 0.155, 0.51, 0.22 + (q >> 1) * 0.13, 0.1, 0.12, shade(c, 0.85 + q * 0.05));
  }
}

/** A small sign that stands out from the wall, for those who come along the pavement. */
function blade(g: GeoBuilder, here: Frame, letter: string, c: Rgb, u: number): void {
  const [y0, y1, z0, z1, t] = [2.35, 2.95, 0.12, 0.72, 0.06];
  g.glow = 0.1;
  g.box(u - t, y0, z0, u + t, y1, z1, c, { bottom: true });
  g.glow = 0;
  for (const v of [y0 + 0.1, y1 - 0.1]) g.beam([u, v, 0], [u, v, z0], 0.015, IRON);
  const angle = Math.atan2(here.sin, here.cos);
  const mid = (z0 + z1) / 2;
  const ink = c[0] + c[1] + c[2] > 0.95 ? IRON : CREAM;
  for (const s of [-1, 1]) {
    const x = u + s * t;
    const at = [here.x + x * here.cos - mid * here.sin, here.z + x * here.sin + mid * here.cos] as const;
    g.at = frame(at[0], here.y, at[1], angle - (s * Math.PI) / 2);
    g.glow = 0.75;
    letters(g, letter, 0, y0 + 0.13, 0.34, 0, 0.012, ink, 0.2);
    g.glow = 0;
  }
  g.at = here;
}
