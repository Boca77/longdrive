/**
 * The plain shopping centre, of which there are a dozen. At the foot there are columns with a walk behind them, along
 * which the shops lie; above that come bands of clad metal, or whatever else covers the walls; and the doors are in a
 * frame as high as the house, under its name. Outlines, colours and names are what is known of them, the rest is made up.
 */
import { BLANK, SHOPS } from '../render/city/facade';
import { frame, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';
import { lengthOf, letters } from './lettering';
import { type Lie, Way } from './lie';
import { type Plot, shelf, type Yard } from './raise';
import { equip } from './rooftop';
import { block, face, ledge, pane, type Side, sidesOf, under } from './walling';

/** What covers the walls above the ground floor. */
export type Cover = 'fins' | 'panels' | 'bands' | 'facets' | 'zebra' | 'plain';

export interface Mall {
  skin: Rgb;
  more: Rgb;
  cover: Cover;
  sign: string;
  ink: Rgb;
  /** What the sign is written on. */
  board: Rgb;
  /** Places in front of the doors. */
  doors: readonly (readonly [number, number])[];
  /** The windows upstairs, if there are any, see `TowerStyle`. */
  style?: number;
  floors?: number;
  /** How wide the front with the doors is. */
  wide?: number;
}

/** Ground, ink and second colour of the adverts. None is a plain green, see `paint` in `balcony.ts`. */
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

/** How far the bands stand out. */
const BAND = 0.75;
/** From column to column, about. */
const BAY = 8.4;

interface Heights {
  foot: number;
  /** The first band, which is the ceiling of the walk before the shops. */
  ceiling: number;
  base: number;
  top: number;
  /** How far the shops stand back behind the columns. */
  back: number;
}

/** `cover` puts on the walls what is not in bands, `roof` what stands on one that is not a plain rectangle. */
export function buildMall(
  y: Yard,
  p: Plot,
  m: Mall,
  cover: (lo: number, hi: number) => void,
  roof: () => void,
): void {
  const g = y.solid;
  const foot = p.high + 0.1;
  const all = p.top - foot;
  const base = foot + Math.min(5, Math.max(3.9, all * 0.45));
  const sides = sidesOf(p.rings);
  // Where there are many short walls there is no room for a walk behind the columns.
  const back = p.rings.length === 1 && sides.every(({ w }) => w.long > 8) ? 1.5 : 0.35;
  const h: Heights = { foot, base, ceiling: base - 0.45, top: p.top, back };
  const storeys = Math.max(1, m.floors ?? 1);
  y.stop(p);
  // The walk round it, a step above the street, and its ceiling.
  ledge(g, sides, p.low - 0.6, foot, -back, 0.3, STONE, { top: PAVING });
  ledge(g, sides, h.ceiling, h.ceiling + 0.1, -back, 0, m.skin, { base: WHITE });
  const style = m.style ?? BLANK;
  y.round(p.rings, base, p.top, 1, 1 + storeys, style, 5, style ? m.skin : GLASS);
  if (m.cover === 'bands') bands(g, sides, h, m, storeys);
  else {
    ledge(g, sides, h.ceiling + 0.1, base + 0.25, 0, 0.4, shade(m.skin, 0.8));
    cover(base, p.top);
    ledge(g, sides, p.top, p.top + 1, -0.1, 0.04, shade(m.skin, 0.97), { back: true });
    ledge(g, sides, p.top + 1, p.top + 1.1, -0.16, 0.12, METAL, { back: true });
  }
  const gates = m.doors.map((at) => gateAt(sides, at, m.wide ?? 16));
  sides.forEach((s, k) => {
    const mine = gates.filter(
      (o, i) => o?.side === s && gates.findIndex((q) => q && meet(q, o)) === i,
    ) as Gate[];
    if (style === 0) fins(g, s, h, m);
    ground(y, s, k, h, m, mine);
    for (const gate of mine) {
      if (all > 8.5) banners(g, s, h, gate, k, mine);
      entrance(y, s, h, gate, m);
    }
  });
  g.reset();
  y.cap(p.rings, p.top + 0.35, LEVEL);
  if (p.square && p.wide > 20 && p.long < 60) onRoof(g, p);
  else roof();
}

// --- Walls ------------------------------------------------------------------------------------

/** Bands of clad metal round every floor, with a drip below and a sheet over each, and a crown on the last. */
function bands(
  g: GeoBuilder,
  sides: readonly Side[],
  { base, top }: Heights,
  m: Mall,
  storeys: number,
): void {
  for (let j = 0; j < storeys; j++) {
    const at = base + ((top - base) * j) / storeys;
    ledge(g, sides, at - 0.55, at - 0.45, 0, BAND - 0.12, DRIP, { base: DRIP });
    ledge(g, sides, at - 0.45, at + 0.5, 0, BAND, m.skin);
    ledge(g, sides, at + 0.5, at + 0.56, 0, BAND + 0.05, METAL);
    joints(g, sides, at - 0.45, at + 0.5, shade(m.skin, 0.5));
  }
  // A line of light runs under the crown.
  ledge(g, sides, top - 0.62, top - 0.5, 0, BAND - 0.12, DRIP, { base: DRIP });
  g.glow = 0.55;
  ledge(g, sides, top - 0.5, top - 0.42, 0.4, BAND - 0.03, LAMP);
  g.glow = 0;
  ledge(g, sides, top - 0.42, top + 0.98, 0, BAND, m.more, { back: true });
  ledge(g, sides, top + 0.24, top + 0.3, BAND - 0.05, BAND + 0.04, shade(m.more, 0.7));
  ledge(g, sides, top + 0.98, top + 1.1, -0.12, BAND + 0.1, METAL, { back: true });
  joints(g, sides, top - 0.42, top + 0.98, shade(m.more, 0.55));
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
function fins(g: GeoBuilder, { w }: Side, { base, top }: Heights, m: Mall): void {
  face(g, w, 0);
  const n = Math.max(1, Math.round(w.long / 1.9));
  for (let i = 1; i < n; i++) {
    const u = ((i / n) * 2 - 1) * (w.long / 2);
    const wide = i % 4 === 0;
    const half = wide ? 0.09 : 0.03;
    shelf(g, u - half, base + 0.5, u + half, top - 0.5, wide ? 0.56 : 0.24, wide ? m.more : METAL);
  }
}

/** Large adverts on cloth, over the shops to either side of the doors. */
function banners(
  g: GeoBuilder,
  { w }: Side,
  { base, top }: Heights,
  gate: Gate,
  k: number,
  others: readonly Gate[],
): void {
  face(g, w, 0);
  const [half, y0, y1, d] = [2.5, base + 0.72, Math.min(top - 0.78, base + 6), BAND + 0.12];
  [-1, 1].forEach((s, i) => {
    const u = gate.u + s * (gate.half + 4);
    if (Math.abs(u) + half + 0.5 > w.long / 2) return;
    if (others.some((o) => o !== gate && Math.abs(o.u - u) < o.half + half + 0.5)) return;
    const [ground, ink, more] = ADVERTS[(k + i) % ADVERTS.length]!;
    shelf(g, u - half - 0.07, y0 - 0.07, u + half + 0.07, y1 + 0.07, d, IRON);
    pane(g, u - half, y0, u + half, y1, d + 0.01, ground);
    // A disc that the lower edge cuts off, with a smaller one before it.
    const k1 = Math.min(1, (y1 - y0) / 4.2);
    for (const [x, r, out, c] of [
      [-0.7, 1.75 * k1, 0.018, more],
      [1.1, 1.05 * k1, 0.026, ink],
    ] as const) {
      const n = 16;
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
    const high = Math.min(0.85 * k1, (half * 2 - 0.8) / lengthOf(name));
    letters(g, name, u, y1 - 0.5 - high, high, d, d + 0.03, ink);
    pane(g, u - 1.3, y1 - 0.9 - high, u + 1.3, y1 - 0.82 - high, d + 0.02, ink);
  });
}

// --- The shops --------------------------------------------------------------------------------

/** Where the doors are: always over whole bays, from one column to another. */
interface Gate {
  side: Side;
  u: number;
  half: number;
}
const meet = (a: Gate, b: Gate): boolean => a.side === b.side && Math.abs(a.u - b.u) < a.half + b.half - 0.1;
/** How many metres there are from the wall before the doors to the nearest lane. */
function roomFor(lie: Lie, { side: { w }, u, half }: Gate): number {
  const [dx, dz] = [(w.b[0] - w.a[0]) / w.long, (w.b[1] - w.a[1]) / w.long];
  const [x, z] = [(w.a[0] + w.b[0]) / 2 + dx * u, (w.a[1] + w.b[1]) / 2 + dz * u];
  let room = 20;
  for (const { way, line, width } of lie.edges) {
    if (way > Way.Service || Math.hypot(line[0]! - x, line[1]! - z) > 1500) continue;
    for (let i = 0; i + 3 < line.length; i += 2) {
      const [ax, az, bx, bz] = [line[i]! - x, line[i + 1]! - z, line[i + 2]! - x, line[i + 3]! - z];
      const long = Math.hypot(bx - ax, bz - az);
      for (let d = 0; d <= long; d += 1) {
        const [px, pz] = [ax + ((bx - ax) * d) / long, az + ((bz - az) * d) / long];
        const out = px * w.n[0] + pz * w.n[1];
        if (Math.abs(px * dx + pz * dz) < half + 1 + width / 2 && out > -1)
          room = Math.min(room, out - width / 2);
      }
    }
  }
  return room;
}
const baysOf = (long: number): number => Math.max(1, Math.floor(long / BAY));

/** On the nearest wall that is long enough, as close to a place as its columns allow. */
function gateAt(sides: readonly Side[], [x, z]: readonly [number, number], wide: number): Gate | null {
  let best: { far: number; side: Side; s: number } | null = null;
  for (const side of sides) {
    const { a, b, long } = side.w;
    if (baysOf(long) < 2) continue;
    const s = ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / long;
    const t = Math.min(long, Math.max(0, s)) / long;
    const far = Math.hypot(a[0] + (b[0] - a[0]) * t - x, a[1] + (b[1] - a[1]) * t - z);
    if (!best || far < best.far) best = { far, side, s };
  }
  if (!best) return null;
  const { long } = best.side.w;
  const n = baysOf(long);
  const bay = long / n;
  const reach = Math.min(Math.floor(n / 2), Math.max(1, Math.round(wide / 2 / bay)));
  const i = Math.min(n - reach, Math.max(reach, Math.round(best.s / bay)));
  return { side: best.side, u: i * bay - long / 2, half: reach * bay };
}

/** Columns along the street, and behind them one shop to each bay. */
function ground(y: Yard, side: Side, k: number, h: Heights, m: Mall, gates: readonly Gate[]): void {
  const { w } = side;
  const g = y.solid;
  const e = w.long / 2;
  const n = baysOf(w.long);
  const bay = w.long / n;
  const { foot, ceiling, back } = h;
  const deep = Math.min(0.7, back);
  face(g, w, 0);
  const here = g.at;
  // Where the glass behind begins and ends: at a corner it is shorter than the wall, or longer where the house turns in.
  const along = ([x, z]: readonly [number, number]): number =>
    (x - here.x) * here.cos + (z - here.z) * here.sin;
  const [first, last] = [along(side.a(-back)), along(side.b(-back))];
  if (w.long < 3) {
    pane(g, first, foot, last, ceiling, -back, shade(m.skin, 0.9));
    return;
  }
  const behind = (u: number, slack: number): boolean => gates.some((o) => Math.abs(u - o.u) < o.half - slack);
  for (let i = 0; i < n; i++) {
    const u = -e + i * bay;
    if (!behind(u, -0.1) && (i || first >= -e)) {
      // The one at the corner belongs to both walls, and this draws the one on the left.
      const [a, b] = i ? [u - 0.35, u + 0.35] : [u, u + 0.7];
      g.box(a, foot, -deep, b, ceiling, 0, m.skin);
      g.box(a - 0.05, foot, -deep - 0.05, b + 0.05, foot + 0.45, 0.05, IRON);
      g.box(a - 0.04, ceiling - 0.25, -deep - 0.04, b + 0.04, ceiling, 0.04, METAL, { bottom: true });
    }
    const mid = u + bay / 2;
    if (behind(mid, 0.1)) continue;
    const [a, b] = [i ? u : first, i < n - 1 ? u + bay : last];
    if (back > 1)
      for (const s of [-1, 1]) {
        g.glow = 1;
        under(g, mid + (s * bay) / 4, ceiling - 0.01, -back / 2, 0.16, 0.16, LAMP);
        g.glow = 0;
      }
    if (i) g.box(u - 0.2, foot, -back, u + 0.2, ceiling, -back + 0.24, STONE);
    // On the sides without doors the goods come in through the middle.
    if (!gates.length && n > 2 && i === Math.floor(n / 2)) {
      delivery(g, a, b, h, m);
      continue;
    }
    const shop = TENANTS[(k * 4 + i * 3) % TENANTS.length]!;
    const at = (x: number, up: number): { p: P3; n: P3 } => ({ p: [x, up, -back], n: [0, 0, 1] });
    y.panes.band(
      here,
      [at(a, foot), at(b, foot)],
      [at(a, ceiling), at(b, ceiling)],
      ...([0, 1, SHOPS, shop.number, IRON, IRON, b - a > 5 ? 2 : 1] as const),
    );
    const from = Math.min(foot + 3.45, ceiling - 0.85);
    fascia(g, a + (i ? 0.2 : 0), b - (i < n - 1 ? 0.2 : 0), from, ceiling, back, shop);
  }
}

/** The board over a shop, with its name in letters that stand out and are lit at night. */
function fascia(
  g: GeoBuilder,
  a: number,
  b: number,
  y0: number,
  y1: number,
  back: number,
  { name, board }: (typeof TENANTS)[number],
): void {
  const z = -back + 0.3;
  g.box(a, y0, -back, b, y1, z, board, { bottom: true });
  g.box(a, y0 - 0.05, -back, b, y0, z + 0.03, METAL, { bottom: true });
  const high = Math.min(0.56, (y1 - y0) * 0.6, (b - a - 1) / lengthOf(name));
  if (high < 0.2) return;
  g.glow = 0.7;
  letters(g, name, (a + b) / 2, (y0 + y1 - high) / 2, high, z, z + 0.04, WHITE);
  g.glow = 0;
}

/** A wall of ribbed metal with a gate that rolls up, a door beside it, and a lamp over both. */
function delivery(g: GeoBuilder, a: number, b: number, { foot, ceiling, back }: Heights, m: Mall): void {
  const z = -back;
  pane(g, a, foot, b, ceiling, z, shade(METAL, 0.8));
  const [l, r, top] = [a + 0.8, b - 2.4, Math.min(foot + 3.3, ceiling - 0.45)];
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
  block(g, b - 1.7, foot, b - 0.6, foot + 2.2, z, z + 0.08, shade(m.more, 0.6));
  block(g, b - 0.85, foot + 1, b - 0.75, foot + 1.2, z + 0.08, z + 0.14, METAL);
  g.glow = 1;
  block(g, b - 1.4, foot + 2.6, b - 0.9, foot + 2.75, z, z + 0.16, LAMP);
  g.glow = 0;
}

// --- The entrance -----------------------------------------------------------------------------

/** A frame as high as the house with the name on it, glass below that, and in its middle the way in. */
function entrance(y: Yard, { w }: Side, h: Heights, gate: Gate, m: Mall): void {
  const g = y.solid;
  const { u, half } = gate;
  const { back } = h;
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
  // How far out its glass and its frame are, how wide the way in is and how high. Cars have to get past.
  const room = roomFor(y.lie, gate);
  const out = Math.min(2.5, Math.max(0.5, room - 0.7));
  const [glass, door, lintel] = [Math.max(0.12, out - 0.9), 3, 3.2];
  const inner = half - 0.55;
  y.block(
    here.x + (w.n[0] * out) / 2,
    here.z + (w.n[1] * out) / 2,
    half,
    out / 2,
    Math.atan2(dz, dx),
    h.foot - 3,
    h.foot + top,
  );
  for (const s of [-1, 1]) {
    const [a, b] = [Math.min(s * half, s * inner), Math.max(s * half, s * inner)];
    g.box(a, -2, -back, b, top, out, m.more);
    for (let v = 2.4; v < top - 1; v += 2.4)
      block(g, a - 0.01, v, b + 0.01, v + 0.03, 0, out + 0.01, shade(m.more, 0.5));
    // Light runs up the inside of the frame.
    g.glow = 0.8;
    block(
      g,
      s > 0 ? inner - 0.04 : -inner,
      0.1,
      s > 0 ? inner : 0.04 - inner,
      sign,
      out - 0.35,
      out - 0.25,
      LAMP,
    );
    g.glow = 0;
  }
  g.box(-half, top, -back, half, top + 0.5, out, m.more, { bottom: true });
  g.box(-half - 0.08, top + 0.5, -back - 0.08, half + 0.08, top + 0.62, out + 0.08, METAL, { bottom: true });
  // The board, its back, and what holds it up from the roof.
  g.box(-inner, sign, glass - 0.3, inner, top, out - 0.25, m.board, { bottom: true });
  pane(g, inner, sign, -inner, top, glass - 0.31, shade(METAL, 0.7));
  for (const e of [-0.75, -0.25, 0.25, 0.75])
    g.beam([e * inner, top - 0.4, glass - 0.3], [e * inner, up + 0.35, -2.6], 0.06, METAL);
  const high = Math.min(1.75, (inner * 2 - 1.6) / lengthOf(m.sign));
  // Dark letters stand before a light board and are not lit themselves.
  g.glow = Math.max(...m.ink) > 0.3 ? 0.75 : 0;
  letters(g, m.sign, 0, (sign + top - high) / 2, high, out - 0.25, out - 0.09, m.ink);
  g.glow = 0;

  // Glass from the doors up to the board, in real frames.
  const at = (x: number, v: number, z: number): { p: P3; n: P3 } => ({ p: [x, v, z], n: [0, 0, 1] });
  const sheet = (
    [x0, x1, v0, v1, z]: readonly [number, number, number, number, number],
    ...more: [f0: number, f1: number, style: number, seed: number, c: Rgb, lit: Rgb, wanted: number]
  ): void => y.panes.band(here, [at(x0, v0, z), at(x1, v0, z)], [at(x0, v1, z), at(x1, v1, z)], ...more);
  const over = lintel + 0.5;
  const panes = Math.max(4, Math.round(inner));
  const rows = Math.max(1, Math.round((sign - over) / 3));
  sheet([-inner, inner, over, sign, glass], 2, 2 + rows, 0, 5, GLASS, GLASS, panes);
  for (let i = 1; i < panes; i++) {
    const x = ((i / panes) * 2 - 1) * inner;
    g.box(x - 0.04, over, glass, x + 0.04, sign, glass + 0.18, METAL);
  }
  for (let i = 1; i <= rows; i++) {
    const v = over + ((sign - over) * i) / rows - (i === rows ? 0.1 : 0);
    g.box(-inner, v, glass, inner, v + 0.1, glass + 0.22, METAL, { bottom: true });
  }
  // A window full of clothes to either side of the way in.
  for (const [x0, x1] of [
    [-inner, -door - 0.15],
    [door + 0.15, inner],
  ] as const) {
    if (x1 - x0 < 0.6) continue;
    sheet([x0, x1, 0, over, glass], 0, 1, SHOPS, 4, IRON, IRON, Math.max(1, Math.round((x1 - x0) / 2.4)));
    g.box(x0, lintel - 0.3, glass, x1, lintel, glass + 0.06, IRON, { bottom: true });
  }
  g.box(-inner, lintel, glass - 0.1, inner, over, glass + 0.3, m.skin, { bottom: true });

  // The way in: a room with a lit ceiling, and sliding doors at its end.
  const end = -back + 0.1;
  for (const s of [-1, 1]) {
    const [a, b] = [Math.min(s * door, s * (door + 0.15)), Math.max(s * door, s * (door + 0.15))];
    g.box(a, 0, end, b, lintel, glass + 0.1, m.skin);
  }
  g.box(-door, lintel - 0.15, end, door, lintel, glass, WHITE, { bottom: true, base: WHITE });
  g.glow = 1;
  for (const x of [-2, 0, 2]) under(g, x, lintel - 0.16, glass / 2, 0.7, 0.12, LAMP);
  g.glow = 0;
  sheet([-door, door, 0, lintel + 0.5, end], 0, 1, SHOPS, 6, IRON, IRON, 2);
  g.box(-door, lintel - 0.65, end, door, lintel - 0.15, end + 0.14, m.more, { bottom: true });
  for (const x of [-door, -door / 2, 0, door / 2, door])
    g.box(x - 0.05, 0, end, x + 0.05, lintel - 0.6, end + 0.12, METAL);
  for (const x of [-door / 2, 0, door / 2])
    for (const s of [-1, 1])
      g.box(x + s * 0.16 - 0.02, 0.8, end + 0.1, x + s * 0.16 + 0.02, 1.5, end + 0.16, METAL);

  // The floor before it, with a mat to wipe one's feet on.
  g.box(-half, -2, -back, half, 0.03, out + (room > 4 ? 0.6 : 0.05), PAVING);
  g.box(-door + 0.3, 0.03, 0.2, door - 0.3, 0.045, out, IRON);
  canopy(y, half, out, room, m);
  g.reset();
}

/** A thin roof over the pavement, with lamps in it. Where there is room it stands on two columns, with greenery by them. */
function canopy(y: Yard, half: number, out: number, room: number, m: Mall): void {
  const g = y.solid;
  const { at } = g;
  const wide = room > out + 4.6;
  const deep = wide ? 3.6 : Math.min(1.6, Math.max(0.4, room - out - 0.3));
  const [y0, y1, z0, z1, e] = [3.85, 4.1, Math.max(0.1, out - 0.9), out + deep, half + 0.9];
  g.box(-e, y0, z0, e, y1, z1, WHITE, { bottom: true, base: WHITE, top: shade(LEVEL, 0.8) });
  g.box(-e - 0.05, y0 - 0.06, z1, e + 0.05, y1 + 0.14, z1 + 0.08, m.more, { bottom: true });
  for (const s of [-1, 1])
    g.box(s * e - 0.04, y0 - 0.06, z0, s * e + 0.04, y1 + 0.14, z1, m.more, { bottom: true });
  g.glow = 1;
  for (let i = 0; i < 6; i++)
    for (const z of wide ? [out + 0.8, out + 2.5] : [out + deep / 2])
      under(g, (((i + 0.5) / 6) * 2 - 1) * half * 0.92, y0 - 0.01, z, 0.17, 0.17, LAMP);
  g.glow = 0;
  if (!wide) return;
  for (const s of [-1, 1]) {
    const x = s * half * 0.72;
    // Down to wherever the ground is.
    g.cylinder(x, -2, z1 - 0.9, 0.13, y0, 0.13, 12, METAL, { cap: false });
    g.cylinder(x, -2, z1 - 0.9, 0.26, 0.06, 0.26, 12, IRON);
    g.cylinder(x, y0 - 0.14, z1 - 0.9, 0.13, y0, 0.3, 12, METAL, { cap: false });
    // Box in a tub of concrete.
    const [a, b] = [x - s * 0.7 - 1, x - s * 0.7 + 1];
    const z = out + 1.2;
    g.box(a, -2, z - 0.4, b, 0.55, z + 0.4, STONE, { top: rgb(0x4a4038) });
    for (const [i, r] of [0.42, 0.5, 0.4].entries())
      y.dome(a + 0.4 + i * 0.6, 0.5, z, r, shade(LEAVES, 0.9 + 0.1 * i), 1.1, 9);
    const angle = Math.atan2(at.sin, at.cos);
    for (const [u, v, hu, hv, high] of [
      [x, z1 - 0.9, 0.2, 0.2, y0],
      [(a + b) / 2, z, 1, 0.4, 0.9],
    ] as const)
      y.block(
        at.x + u * at.cos - v * at.sin,
        at.z + u * at.sin + v * at.cos,
        hu,
        hv,
        angle,
        at.y - 3,
        at.y + high,
        false,
      );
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
    equip(g, p.long / 2, p.wide, seed + p.house.mark, (u, v, room) => {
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
