/**
 * The plain mall. It began as number 86 of `malls.ts`, which draws a dozen of them; press G in the bench for how that
 * looks. Its outline, name and colours are still the same.
 */
import { SHOPS } from '../../src/render/city/facade';
import { frame, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../../src/render/geo';
import { measure, type Plot, shelf, type Yard } from '../../src/skopje/raise';
import { equip } from '../../src/skopje/rooftop';
import { type House, Kind, Roof, Tint } from '../../src/skopje/tile';
import { block, face, ledge, lengthOf, letters, pane, type Side, sidesOf, under } from './kit';

/** 81 by 48 m, where it really stands. Half of the plain malls have bands as it does. */
export const MALL: House = {
  kind: Kind.Shop,
  roof: Roof.Flat,
  tint: Tint.Pale,
  top: 11,
  seed: 55,
  mark: 86,
  name: '',
  shops: true,
  wall: null,
  rings: [new Float32Array([-1366.25, 341.25, -1382.5, 420.4375, -1429.625, 410.8125, -1413.375, 331.5625])],
};

const SKIN = rgb(0xd9d2c4);
const TRIM = rgb(0x6f8f9c);
const BOARD = rgb(0x3b4a55);
const NAME = 'BEVERLY HILLS';
/** Places in front of the doors. */
const DOORS = [
  [-1370, 385],
  [-1425, 370],
] as const;
const STOREYS = 2;

/**
 * Ground, ink and second colour of the adverts. None is a plain green: the material of the walls takes that for leaves,
 * see `ROOFS` in `materials.ts`.
 */
const ADVERTS = [
  [0xb5322c, 0xf6efe2, 0xe0a52e],
  [0x1f6f78, 0xf6efe2, 0xe3a92f],
  [0xe3a92f, 0x3a2f2a, 0xb5322c],
  [0x25568f, 0xf6efe2, 0x7fb4cf],
].map((l) => l.map(rgb) as [Rgb, Rgb, Rgb]);

/** The shops: the number picks what is seen behind the glass, see `trade` in `facade.ts`. */
const TENANTS = [
  { name: 'МОДА', number: 4, board: rgb(0x26282b) },
  { name: 'КАФЕ', number: 19, board: rgb(0x5a3a28) },
  { name: 'АПТЕКА', number: 28, board: rgb(0x1f7f72) },
  { name: 'СПОРТ', number: 12, board: rgb(0xa8322c) },
  { name: 'КНИГИ', number: 43, board: rgb(0x7d5a2e) },
  { name: 'МАРКЕТ', number: 10, board: rgb(0xb5402c) },
  { name: 'ОПТИКА', number: 42, board: rgb(0x3a5f86) },
  { name: 'ОБУВКИ', number: 15, board: rgb(0x3b3531) },
  { name: 'ИГРАЧКИ', number: 47, board: rgb(0xc98a2c) },
  { name: 'ЗЛАТАР', number: 65, board: rgb(0x4a2a3a) },
  { name: 'ПАРФЕМ', number: 66, board: rgb(0x6d4a63) },
] as const;

const GLASS = rgb(0x6c8188);
/** Dark and blue enough to mirror the sky, see `GLOSS` in `openAir.ts`. */
const MIRROR = rgb(0x1c3240);
const LEVEL = rgb(0xc9c8c3);
const METAL = rgb(0xb9bcbb);
const WHITE = rgb(0xf2f1ec);
const IRON = rgb(0x34373a);
const DRIP = rgb(0x6a6d6e);
const STONE = rgb(0x8e8a83);
const PAVING = rgb(0xb3aea5);
const LAMP = rgb(0xfff1d6);
const LEAVES = rgb(0x5a7a38);

/** How far the shops stand back behind the columns, and how far the bands stand out. */
const BACK = 1.5;
const BAND = 0.75;
/** From column to column, about. */
const BAY = 8.4;

interface Heights {
  foot: number;
  /** The first band, which is the ceiling of the walk before the shops. */
  ceiling: number;
  base: number;
  top: number;
}

export function mall(y: Yard): void {
  const p = measure(y.lie, MALL);
  const g = y.solid;
  const foot = p.high + 0.1;
  const base = foot + Math.min(5, (p.top - foot) * 0.45);
  const h: Heights = { foot, base, ceiling: base - 0.45, top: p.top };
  const sides = sidesOf(p.rings);
  y.stop(p);
  // The walk round it, a step above the street, and its ceiling.
  ledge(g, sides, p.low - 0.6, foot, -BACK, 0.3, STONE, { top: PAVING });
  ledge(g, sides, h.ceiling, h.ceiling + 0.1, -BACK, 0, SKIN, { base: WHITE });
  y.round(p.rings, base, p.top, 1, 1 + STOREYS, 0, 5, GLASS);
  bands(g, sides, h);
  const gates = DOORS.map((at) => gateAt(sides, at));
  sides.forEach((s, k) => {
    const gate = gates.find((o) => o.side === s);
    fins(g, s, h);
    ground(y, s, k, h, gate);
    if (gate) {
      banners(g, s, h, gate, k);
      entrance(y, s, h, gate);
    }
  });
  g.reset();
  y.cap(p.rings, p.top + 0.35, LEVEL);
  onRoof(g, p);
}

// --- Walls ------------------------------------------------------------------------------------

/** Bands of clad metal round every floor, with a drip below and a sheet over each, and a crown on the last. */
function bands(g: GeoBuilder, sides: readonly Side[], { base, top }: Heights): void {
  for (let j = 0; j < STOREYS; j++) {
    const at = base + ((top - base) * j) / STOREYS;
    ledge(g, sides, at - 0.55, at - 0.45, 0, BAND - 0.12, DRIP, { base: DRIP });
    ledge(g, sides, at - 0.45, at + 0.5, 0, BAND, SKIN);
    ledge(g, sides, at + 0.5, at + 0.56, 0, BAND + 0.05, METAL);
    joints(g, sides, at - 0.45, at + 0.5, shade(SKIN, 0.5));
  }
  // A line of light runs under the crown.
  ledge(g, sides, top - 0.62, top - 0.5, 0, BAND - 0.12, DRIP, { base: DRIP });
  g.glow = 0.55;
  ledge(g, sides, top - 0.5, top - 0.42, 0.4, BAND - 0.03, LAMP);
  g.glow = 0;
  ledge(g, sides, top - 0.42, top + 0.98, 0, BAND, TRIM, { back: true });
  ledge(g, sides, top + 0.24, top + 0.3, BAND - 0.05, BAND + 0.04, shade(TRIM, 0.7));
  ledge(g, sides, top + 0.98, top + 1.1, -0.12, BAND + 0.1, METAL, { back: true });
  joints(g, sides, top - 0.42, top + 0.98, shade(TRIM, 0.55));
}

/** Where one sheet of a band meets the next. */
function joints(g: GeoBuilder, sides: readonly Side[], y0: number, y1: number, c: Rgb): void {
  for (const { w } of sides) {
    face(g, w, 0);
    const n = Math.round(w.long / 2.4);
    for (let i = 1; i < n; i++) {
      const u = ((i / n) * 2 - 1) * (w.long / 2);
      pane(g, u - 0.014, y0, u + 0.014, y1, BAND + 0.004, c);
    }
  }
  g.reset();
}

/** Upright blades before the glass, one to each of its panes, and every fourth of them wide. */
function fins(g: GeoBuilder, { w }: Side, { base, top }: Heights): void {
  face(g, w, 0);
  const n = Math.max(1, Math.round(w.long / 1.9));
  for (let i = 1; i < n; i++) {
    const u = ((i / n) * 2 - 1) * (w.long / 2);
    const wide = i % 4 === 0;
    const half = wide ? 0.09 : 0.03;
    shelf(g, u - half, base + 0.5, u + half, top - 0.5, wide ? 0.56 : 0.24, wide ? TRIM : METAL);
  }
}

/** Large adverts on cloth, over the shops to either side of the doors. */
function banners(g: GeoBuilder, { w }: Side, { base, top }: Heights, gate: Gate, k: number): void {
  face(g, w, 0);
  const [half, y0, y1, d] = [2.5, base + 0.72, top - 0.78, BAND + 0.12];
  [-1, 1].forEach((s, i) => {
    const u = gate.u + s * gate.half * 1.5;
    if (Math.abs(u) + half + 0.5 > w.long / 2) return;
    const [ground, ink, more] = ADVERTS[(k + i) % ADVERTS.length]!;
    shelf(g, u - half - 0.07, y0 - 0.07, u + half + 0.07, y1 + 0.07, d, IRON);
    pane(g, u - half, y0, u + half, y1, d + 0.01, ground);
    // A disc that the lower edge cuts off, with a smaller one before it.
    for (const [x, r, out, c] of [
      [-0.7, 1.75, 0.018, more],
      [1.1, 1.05, 0.026, ink],
    ] as const) {
      const n = 24;
      for (let q = 0; q < n; q++) {
        const [a, b] = [(q / n) * Math.PI, ((q + 1) / n) * Math.PI];
        g.tri(
          [u + x, y0, d + out],
          [u + x + Math.cos(a) * r, y0 + Math.sin(a) * r, d + out],
          [u + x + Math.cos(b) * r, y0 + Math.sin(b) * r, d + out],
          c,
        );
      }
    }
    const { name } = TENANTS[(k + i * 3) % TENANTS.length]!;
    letters(g, name, u, y1 - 1.35, Math.min(0.85, (half * 2 - 0.8) / lengthOf(name)), d, d + 0.03, ink);
    pane(g, u - 1.3, y1 - 1.75, u + 1.3, y1 - 1.67, d + 0.02, ink);
  });
}

// --- The shops --------------------------------------------------------------------------------

/** Where the doors are: always over two whole bays, in whose middle there is no column. */
interface Gate {
  side: Side;
  u: number;
  half: number;
}

function gateAt(sides: readonly Side[], [x, z]: readonly [number, number]): Gate {
  let best = { far: Infinity, side: sides[0]!, s: 0 };
  for (const side of sides) {
    const { a, b, long } = side.w;
    const s = ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / long;
    const t = Math.min(long, Math.max(0, s)) / long;
    const far = Math.hypot(a[0] + (b[0] - a[0]) * t - x, a[1] + (b[1] - a[1]) * t - z);
    if (far < best.far) best = { far, side, s };
  }
  const { long } = best.side.w;
  const n = Math.max(3, Math.floor(long / BAY));
  const bay = long / n;
  const i = Math.min(n - 1, Math.max(1, Math.round(best.s / bay)));
  return { side: best.side, u: i * bay - long / 2, half: bay };
}

/** Columns along the street, and behind them one shop to each bay. */
function ground(y: Yard, { w }: Side, k: number, h: Heights, gate?: Gate): void {
  const g = y.solid;
  const e = w.long / 2;
  const n = Math.max(3, Math.floor(w.long / BAY));
  const bay = w.long / n;
  const { foot, ceiling } = h;
  face(g, w, 0);
  const here = g.at;
  const behind = (u: number, slack: number): boolean => !!gate && Math.abs(u - gate.u) < gate.half - slack;
  for (let i = 0; i < n; i++) {
    const u = -e + i * bay;
    if (!behind(u, -0.1)) {
      // The one at the corner belongs to both walls, and this draws the one on the left.
      const [a, b] = i ? [u - 0.35, u + 0.35] : [u, u + 0.7];
      g.box(a, foot, -0.7, b, ceiling, 0, SKIN);
      g.box(a - 0.05, foot, -0.75, b + 0.05, foot + 0.45, 0.05, IRON);
      g.box(a - 0.04, ceiling - 0.25, -0.74, b + 0.04, ceiling, 0.04, METAL, { bottom: true });
    }
    const mid = u + bay / 2;
    if (behind(mid, 0.1)) continue;
    const [a, b] = [Math.max(u, -e + BACK), Math.min(u + bay, e - BACK)];
    for (const s of [-1, 1]) {
      g.glow = 1;
      under(g, mid + (s * bay) / 4, ceiling - 0.01, -BACK / 2, 0.16, 0.16, LAMP);
      g.glow = 0;
    }
    if (i) g.box(u - 0.2, foot, -BACK, u + 0.2, ceiling, -BACK + 0.24, STONE);
    // On the sides without doors the goods come in through the middle.
    if (!gate && i === Math.floor(n / 2)) {
      delivery(g, a, b, foot, ceiling);
      continue;
    }
    const shop = TENANTS[(k * 4 + i * 3) % TENANTS.length]!;
    const at = (x: number, up: number): { p: P3; n: P3 } => ({ p: [x, up, -BACK], n: [0, 0, 1] });
    y.panes.band(
      here,
      [at(a, foot), at(b, foot)],
      [at(a, ceiling), at(b, ceiling)],
      ...([0, 1, SHOPS, shop.number, IRON, IRON, 2] as const),
    );
    fascia(g, a + (i ? 0.2 : 0), b - (i < n - 1 ? 0.2 : 0), foot + 3.45, ceiling, shop);
  }
}

/** The board over a shop, with its name in letters that stand out and are lit at night. */
function fascia(
  g: GeoBuilder,
  a: number,
  b: number,
  y0: number,
  y1: number,
  { name, board }: (typeof TENANTS)[number],
): void {
  const z = -BACK + 0.3;
  g.box(a, y0, -BACK, b, y1, z, board, { bottom: true });
  g.box(a, y0 - 0.05, -BACK, b, y0, z + 0.03, METAL, { bottom: true });
  const high = Math.min(0.56, (y1 - y0) * 0.6, (b - a - 1) / lengthOf(name));
  g.glow = 0.7;
  letters(g, name, (a + b) / 2, (y0 + y1 - high) / 2, high, z, z + 0.07, WHITE);
  g.glow = 0;
}

/** A wall of ribbed metal with a gate that rolls up, a door beside it, and a lamp over both. */
function delivery(g: GeoBuilder, a: number, b: number, foot: number, ceiling: number): void {
  const z = -BACK;
  pane(g, a, foot, b, ceiling, z, shade(METAL, 0.8));
  const [l, r, top] = [a + 0.8, b - 2.4, foot + 3.3];
  block(g, l - 0.12, foot, r + 0.12, top + 0.4, z, z + 0.12, IRON);
  const n = 16;
  for (let i = 0; i < n; i++) {
    const [y0, y1] = [foot + ((top - foot) * i) / n, foot + ((top - foot) * (i + 1)) / n];
    g.quad(
      [l, y0, z + 0.19],
      [r, y0, z + 0.19],
      [r, y1, z + 0.14],
      [l, y1, z + 0.14],
      shade(METAL, 0.95),
      shade(METAL, 0.5),
    );
  }
  block(g, b - 1.7, foot, b - 0.6, foot + 2.2, z, z + 0.08, shade(TRIM, 0.6));
  block(g, b - 0.85, foot + 1, b - 0.75, foot + 1.2, z + 0.08, z + 0.14, METAL);
  g.glow = 1;
  block(g, b - 1.4, foot + 2.6, b - 0.9, foot + 2.75, z, z + 0.16, LAMP);
  g.glow = 0;
}

// --- The entrance -----------------------------------------------------------------------------

/** A frame as high as the house with the name on it, glass below that, and in its middle the way in. */
function entrance(y: Yard, { w }: Side, h: Heights, gate: Gate): void {
  const g = y.solid;
  const { u, half } = gate;
  const [dx, dz] = [(w.b[0] - w.a[0]) / w.long, (w.b[1] - w.a[1]) / w.long];
  const here = frame(
    (w.a[0] + w.b[0]) / 2 + dx * u,
    h.foot,
    (w.a[1] + w.b[1]) / 2 + dz * u,
    Math.atan2(dz, dx),
  );
  g.at = here;
  const up = h.top - h.foot;
  const top = up + 3.2;
  const sign = top - 3.3;
  // How far out its glass and its frame are, how wide the way in is and how high.
  const [glass, out, door, lintel] = [1.6, 2.5, 3, 3.2];
  const inner = half - 0.55;
  for (const s of [-1, 1]) {
    const [a, b] = [Math.min(s * half, s * inner), Math.max(s * half, s * inner)];
    g.box(a, -0.7, -BACK, b, top, out, TRIM);
    for (let v = 2.4; v < top - 1; v += 2.4)
      block(g, a - 0.01, v, b + 0.01, v + 0.03, 0, out + 0.01, shade(TRIM, 0.5));
    // Light runs up the inside of the frame.
    g.glow = 0.8;
    block(
      g,
      s > 0 ? inner - 0.04 : -inner,
      0.1,
      s > 0 ? inner : -inner + 0.04,
      sign,
      out - 0.35,
      out - 0.25,
      LAMP,
    );
    g.glow = 0;
  }
  g.box(-half, top, -BACK, half, top + 0.5, out, TRIM, { bottom: true });
  g.box(-half - 0.08, top + 0.5, -BACK - 0.08, half + 0.08, top + 0.62, out + 0.08, METAL, { bottom: true });
  // The board, its back, and what holds it up from the roof.
  g.box(-inner, sign, glass - 0.3, inner, top, out - 0.25, BOARD, { bottom: true });
  pane(g, inner, sign, -inner, top, glass - 0.31, shade(METAL, 0.7));
  for (const e of [-0.75, -0.25, 0.25, 0.75])
    g.beam([e * inner, top - 0.4, glass - 0.3], [e * inner, up + 0.35, -2.6], 0.06, METAL);
  const high = Math.min(1.75, (inner * 2 - 1.6) / lengthOf(NAME));
  g.glow = 0.75;
  letters(g, NAME, 0, (sign + top - high) / 2, high, out - 0.25, out - 0.09, WHITE);
  g.glow = 0;

  // Glass from the doors up to the board, in real frames.
  const at = (x: number, v: number, z: number): { p: P3; n: P3 } => ({ p: [x, v, z], n: [0, 0, 1] });
  const sheet = (
    [x0, x1, v0, v1, z]: readonly [number, number, number, number, number],
    ...more: [f0: number, f1: number, style: number, seed: number, c: Rgb, lit: Rgb, wanted: number]
  ): void => y.panes.band(here, [at(x0, v0, z), at(x1, v0, z)], [at(x0, v1, z), at(x1, v1, z)], ...more);
  const over = lintel + 0.5;
  const panes = Math.max(4, Math.round(inner));
  sheet([-inner, inner, over, sign, glass], 2, 4, 0, 5, GLASS, GLASS, panes);
  for (let i = 1; i < panes; i++) {
    const x = ((i / panes) * 2 - 1) * inner;
    g.box(x - 0.04, over, glass, x + 0.04, sign, glass + 0.18, METAL);
  }
  for (const v of [over + (sign - over) / 2, sign - 0.1])
    g.box(-inner, v, glass, inner, v + 0.1, glass + 0.22, METAL, { bottom: true });
  // A window full of clothes to either side of the way in.
  for (const [x0, x1] of [
    [-inner, -door - 0.15],
    [door + 0.15, inner],
  ] as const) {
    sheet([x0, x1, 0, over, glass], 0, 1, SHOPS, 4, IRON, IRON, 2);
    g.box(x0, lintel - 0.3, glass, x1, lintel, glass + 0.06, IRON, { bottom: true });
  }
  g.box(-inner, lintel, glass - 0.1, inner, over, glass + 0.3, SKIN, { bottom: true });

  // The way in: a room with a lit ceiling, and sliding doors at its end.
  const end = -BACK + 0.1;
  for (const s of [-1, 1]) {
    const [a, b] = [Math.min(s * door, s * (door + 0.15)), Math.max(s * door, s * (door + 0.15))];
    g.box(a, 0, end, b, lintel, glass + 0.1, SKIN);
  }
  g.box(-door, lintel - 0.15, end, door, lintel, glass, WHITE, { bottom: true, base: WHITE });
  g.glow = 1;
  for (const x of [-2, 0, 2]) under(g, x, lintel - 0.16, 0.1, 0.7, 0.12, LAMP);
  g.glow = 0;
  sheet([-door, door, 0, lintel + 0.5, end], 0, 1, SHOPS, 6, IRON, IRON, 2);
  g.box(-door, lintel - 0.65, end, door, lintel - 0.15, end + 0.14, TRIM, { bottom: true });
  for (const x of [-door, -door / 2, 0, door / 2, door])
    g.box(x - 0.05, 0, end, x + 0.05, lintel - 0.6, end + 0.12, METAL);
  for (const x of [-door / 2, 0, door / 2])
    for (const s of [-1, 1])
      g.box(x + s * 0.16 - 0.02, 0.8, end + 0.1, x + s * 0.16 + 0.02, 1.5, end + 0.16, METAL);

  // The floor before it, with a mat to wipe one's feet on.
  g.box(-half, -0.7, -BACK, half, 0.03, out + 0.6, PAVING);
  g.box(-door + 0.3, 0.03, 0.2, door - 0.3, 0.045, out + 0.2, IRON);
  canopy(y, half, out);
  g.reset();
}

/** A thin roof over the pavement on two columns, with lamps in it and greenery below. */
function canopy(y: Yard, half: number, out: number): void {
  const g = y.solid;
  const [y0, y1, z0, z1, e] = [3.85, 4.1, 1.6, out + 3.6, half + 0.9];
  g.box(-e, y0, z0, e, y1, z1, WHITE, { bottom: true, base: WHITE, top: shade(LEVEL, 0.8) });
  g.box(-e - 0.05, y0 - 0.06, z1, e + 0.05, y1 + 0.14, z1 + 0.08, TRIM, { bottom: true });
  for (const s of [-1, 1])
    g.box(s * e - 0.04, y0 - 0.06, z0, s * e + 0.04, y1 + 0.14, z1, TRIM, { bottom: true });
  g.glow = 1;
  for (let i = 0; i < 6; i++)
    for (const z of [out + 0.8, out + 2.5])
      under(g, (((i + 0.5) / 6) * 2 - 1) * half * 0.92, y0 - 0.01, z, 0.17, 0.17, LAMP);
  g.glow = 0;
  for (const s of [-1, 1]) {
    const x = s * half * 0.72;
    g.cylinder(x, -0.6, z1 - 0.9, 0.13, y0, 0.13, 12, METAL, { cap: false });
    g.cylinder(x, -0.1, z1 - 0.9, 0.26, 0.06, 0.26, 12, IRON);
    g.cylinder(x, y0 - 0.14, z1 - 0.9, 0.13, y0, 0.3, 12, METAL, { cap: false });
    // Box in a tub of concrete.
    const [a, b] = [x - s * 0.7 - 1, x - s * 0.7 + 1];
    const z = out + 1.2;
    g.box(a, -0.3, z - 0.4, b, 0.55, z + 0.4, STONE, { top: rgb(0x4a4038) });
    for (const [i, r] of [0.42, 0.5, 0.4].entries())
      y.dome(a + 0.4 + i * 0.6, 0.5, z, r, shade(LEAVES, 0.9 + 0.1 * i), 1.1, 9);
  }
}

// --- The roof ---------------------------------------------------------------------------------

/** Machines, and glass over the hall in the middle. */
function onRoof(g: GeoBuilder, p: Plot): void {
  const [l, w] = [p.long * 0.42, 3.6];
  // Each half is fitted out by itself, so that neither is left empty.
  for (const [e, seed] of [
    [-1, 12],
    [1, 5],
  ] as const) {
    const off = (e * p.long) / 2;
    g.at = frame(p.x + Math.cos(p.angle) * off, p.top + 0.36, p.z + Math.sin(p.angle) * off, p.angle);
    equip(g, p.long / 2, p.wide, seed, (u, v, room) => {
      if (Math.abs(u + off) < l + room + 0.8 && Math.abs(v) < w + room + 0.8) return false;
      return Math.abs(u) < p.long / 2 - room - 1 && Math.abs(v) < p.wide - room - 4;
    });
  }
  g.at = frame(p.x, p.top + 0.36, p.z, p.angle);
  g.box(-l - 0.2, -0.1, -w - 0.2, l + 0.2, 0.55, w + 0.2, WHITE);
  // Steep sides and a level top, all of glass between white bars. Were they less steep, they would be drawn as roofs.
  const [y0, y1, k] = [0.55, 2.3, 2.5];
  const ridge = l - (w - k);
  g.glow = 0.3;
  for (const s of [1, -1]) {
    g.quad([-s * l, y0, s * w], [s * l, y0, s * w], [s * ridge, y1, s * k], [-s * ridge, y1, s * k], MIRROR);
    g.quad([s * l, y0, s * w], [s * l, y0, -s * w], [s * ridge, y1, -s * k], [s * ridge, y1, s * k], MIRROR);
  }
  g.quad([-ridge, y1, k], [ridge, y1, k], [ridge, y1, -k], [-ridge, y1, -k], MIRROR);
  g.glow = 0;
  for (const v of [-k, 0, k]) g.beam([-ridge, y1, v], [ridge, y1, v], 0.06, WHITE);
  const n = Math.round(ridge);
  for (let i = 0; i <= n; i++) {
    const u = ((i / n) * 2 - 1) * ridge;
    g.beam([u, y1, -k], [u, y1, k], 0.045, WHITE);
  }
  for (const s of [1, -1]) {
    for (let i = 0; i <= n; i++) {
      const u = ((i / n) * 2 - 1) * ridge;
      g.beam([u, y0, s * w], [u, y1, s * k], 0.045, WHITE);
    }
    for (const e of [1, -1]) g.beam([e * l, y0, s * w], [e * ridge, y1, s * k], 0.06, WHITE);
  }
  g.reset();
}
