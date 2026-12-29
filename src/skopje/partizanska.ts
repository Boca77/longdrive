/**
 * Two corners of Partizanski Odredi boulevard after photographs from the street. Where it meets 8th September: the
 * large Makpetrol station with its shop and car wash, the block with the red banner of the lottery across from it, and
 * the one that was never finished behind. And by Kostur Heroes street the round house with the Silbo bakery, the
 * painted wall beside it, and the red rails in the middle of the road.
 */
import { type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { clump, curb, disc, rod, soft, tube } from './kit';
import type { Lie } from './lie';
import { type Builder, from, mass, rect, shape, type Spot, stop, within } from './masonry';
import type { Monument } from './monuments';
import { shelf, type Yard } from './raise';
import { signOn } from './signs';

const deg = Math.PI / 180;

const YELLOW = rgb(0xf2c21c);
const NAVY = rgb(0x22366e);
const LIGHT = rgb(0xc9cccd);
const WHITE = rgb(0xf0efeb);
const SLATE = rgb(0x5b5e62);
const DARK = rgb(0x2c2f33);
const NIGHT = rgb(0x26353a);
const RED = rgb(0xc8322f);
const GREY = rgb(0xa7a8aa);
const STONE = rgb(0x8f887c);
const ALLOY = rgb(0xd5d7d6);

/** Which way a sign on a plot looks: along v or back along it, or the same along u. */
const TO = { south: 0, north: Math.PI, east: -Math.PI / 2, west: Math.PI / 2 } as const;
type Way = keyof typeof TO;

function label(
  g: GeoBuilder,
  p: Spot,
  [u, y, v]: P3,
  way: Way,
  text: string,
  wide: number,
  high: number,
  c: Rgb,
  most = 1,
): void {
  const was = g.at;
  const [x, z] = from(p, u, v);
  signOn(g, { x, y, z, angle: p.angle + TO[way], out: 0.02 }, text, wide, high, c, most);
  g.at = was;
}

// --- Makpetrol ------------------------------------------------------------------------------

/** Half the roof, where it is cut in two, how high one drives under it, and its top. */
const [ROOF_U, ROOF_V, CUT, CLEAR, TOP] = [13.65, 20.45, -3, 5, 6.25] as const;
const ISLANDS = [15.6, 8.6, -13].flatMap((v) => [-8.6, 0, 8.6].map((u) => [u, v] as const));

/** A roof over pumps: white slats below, a yellow and a blue line, and above them a fat round edge of sheet. */
function canopy(g: GeoBuilder, v0: number, v1: number, h: number): void {
  const [U, m, V] = [ROOF_U, (v0 + v1) / 2, (v1 - v0) / 2];
  // How far out, and how high, from below to the top.
  const edge: readonly (readonly [number, number, Rgb])[] = [
    [0, CLEAR, NAVY],
    [0, CLEAR + 0.07, NAVY],
    [0.02, CLEAR + 0.07, YELLOW],
    [0.02, CLEAR + 0.36, YELLOW],
    [0.06, CLEAR + 0.36, DARK],
    [0.06, CLEAR + 0.42, LIGHT],
    [0.34, CLEAR + 0.6, LIGHT],
    [0.44, CLEAR + 0.82, LIGHT],
    [0.36, CLEAR + 1.05, LIGHT],
    [0.1, TOP, LIGHT],
    [-0.6, TOP + 0.02, LIGHT],
  ];
  const corners = (o: number, y: number): P3[] => [
    [-U - o, h + y, m + V + o],
    [U + o, h + y, m + V + o],
    [U + o, h + y, m - V - o],
    [-U - o, h + y, m - V - o],
  ];
  for (let i = 1; i < edge.length; i++) {
    const [a, b] = [corners(edge[i - 1]![0], edge[i - 1]![1]), corners(edge[i]![0], edge[i]![1])];
    const c = shade(edge[i - 1]![2] === LIGHT || i < 7 ? edge[i - 1]![2] : LIGHT, i > 6 ? 0.9 + i * 0.02 : 1);
    for (let k = 0; k < 4; k++) g.quad(a[k]!, a[(k + 1) % 4]!, b[(k + 1) % 4]!, b[k]!, c);
  }
  const [p, q, r, s] = corners(-0.6, TOP) as [P3, P3, P3, P3];
  g.quad(p, q, r, s, rgb(0xcfc9bb));
  const [a, b, c, d] = corners(0, CLEAR) as [P3, P3, P3, P3];
  g.quad(d, c, b, a, rgb(0xdededa));
}

/** Yellow with a tail of blue: which fuel there is, and which number the pump has. */
function fuels(g: GeoBuilder, p: Spot, u: number, y: number, v: number, number: number): void {
  const [w, h] = [1.35, 1.65];
  g.box(u - w, y, v - 0.13, u + w, y + h, v + 0.13, YELLOW, { bottom: true });
  g.box(u - w - 0.03, y - 0.09, v - 0.15, u + w + 0.03, y, v + 0.15, DARK, { bottom: true });
  for (const s of [1, -1]) {
    const o = v + s * 0.14;
    const at = (a: number, b: number): P3 => [u + a * s, y + b, o];
    // The blue drop in the corner.
    for (let i = 0; i < 8; i++) {
      const edge = (k: number): P3 => {
        const a = (90 + (k / 8) * 90) * deg;
        return at(w + Math.cos(a) * 0.95, 0.02 + Math.sin(a) * 1.35);
      };
      g.tri(at(w - 0.01, 0.02), edge(i), edge(i + 1), NAVY);
    }
    g.quad(at(-1.05, 0.14), at(0.2, 0.14), at(0.2, 0.52), at(-1.05, 0.52), RED);
    const was = g.at;
    const [x, z] = from(p, u - s * 1.0, o + s * 0.02);
    g.at = { x, y: was.y + y, z, cos: Math.cos(p.angle) * s, sin: Math.sin(p.angle) * s };
    soft(g, 'ultra', 0.06, 0.2, 0, 0.25, 0.016, WHITE);
    g.at = was;
    ['ЕУРОСУПЕР БС 95', 'ЕУРОСУПЕР БС 100', 'ЕУРОДИЗЕЛ БС', 'БИОДИЗЕЛ Б6 БС'].forEach((t, i) =>
      label(
        g,
        p,
        [u - s * 0.42, was.y + y + 1.32 - i * 0.24, o],
        s > 0 ? 'south' : 'north',
        t,
        1.5,
        0.2,
        NAVY,
      ),
    );
    label(
      g,
      p,
      [u + s * 0.98, was.y + y + 0.2, o + s * 0.01],
      s > 0 ? 'south' : 'north',
      `${number}`,
      0.5,
      0.62,
      WHITE,
    );
  }
}

/** A grey pump with four hoses on each side. */
function pump(g: GeoBuilder, u: number, y: number, v: number): void {
  g.box(u - 0.82, y, v - 0.28, u + 0.82, y + 1.95, v + 0.28, rgb(0xaab0b4), { top: rgb(0xc4c8ca) });
  const TAGS = [0x4fa84a, 0x2f6fb5, 0xc8322f, 0xd9443c].map(rgb);
  const GRIPS = [DARK, DARK, RED, rgb(0x2f8a4c)];
  for (const s of [1, -1]) {
    const o = v + s * 0.29;
    const face = (a: number, b: number, lo: number, hi: number, c: Rgb, d = 0): void => {
      const at = (q: number, t: number): P3 => [u + q * s, y + t, o + s * d];
      g.quad(at(a, lo), at(b, lo), at(b, hi), at(a, hi), c);
    };
    face(-0.72, -0.05, 1.5, 1.85, DARK);
    face(0.05, 0.6, 1.5, 1.85, rgb(0x8c979b));
    face(-0.66, -0.35, 1.6, 1.78, rgb(0x9db8a2), 0.005);
    TAGS.forEach((c, i) => {
      const a = -0.7 + i * 0.29;
      face(a, a + 0.25, 1.05, 1.4, c);
      face(a + 0.04, a + 0.21, 1.17, 1.29, WHITE, 0.005);
      face(a + 0.02, a + 0.23, 0.42, 0.98, DARK);
      const m = u + s * (a + 0.125);
      g.box(
        m - 0.035,
        y + 0.55,
        Math.min(o, o + s * 0.13),
        m + 0.035,
        y + 0.92,
        Math.max(o, o + s * 0.13),
        GRIPS[i]!,
      );
      rod(g, [m, y + 0.58, o + s * 0.1], [m + 0.05, y + 0.12, o + s * 0.17], 0.018, DARK);
      rod(g, [m + 0.05, y + 0.12, o + s * 0.17], [u + s * 0.7, y + 1.9, o + s * 0.03], 0.016, DARK);
    });
    face(0.5, 0.78, 0.6, 1.0, WHITE);
    face(0.5, 0.78, 0.3, 0.42, RED);
  }
}

/** The ring with the letter, blue about yellow. */
function emblem(g: GeoBuilder, u: number, y: number, v: number, r: number): void {
  disc(g, u, y, v, r, NAVY, 18);
  disc(g, u, y, v + 0.015, r * 0.82, ALLOY, 18);
  const at = (a: number, b: number): P3 => [u + a * r, y + b * r, v + 0.03];
  tube(g, [at(-0.45, -0.4), at(-0.36, 0.4), at(0, -0.2), at(0.36, 0.4), at(0.45, -0.4)], r * 0.09, NAVY);
}

const STATION: Spot = { x: -2420.8, z: -589.7, angle: 10.15 * deg };

/** The shop in the middle: from its wall with the pumps in front to the one at the back, and how far it goes across. */
const [SHOP_S, SHOP_N, SHOP_W, SHOP_E] = [4.6, -6.2, -12.4, 13.9] as const;

function station(y: Yard, p: Spot, ground: number): void {
  const h = ground + 0.06;
  mass(y, rect(p, SHOP_W, SHOP_N, SHOP_E - 0.5, SHOP_S), h - 1, h + CLEAR, rgb(0xb9bcbd), { rim: 0 });
  within(y, p, h, (g) => {
    canopy(g, CUT, ROOF_V, 0);
    canopy(g, -ROOF_V, CUT, 0);
    for (const [u, v] of ISLANDS) {
      g.box(u - 2.6, -0.5, v - 0.62, u + 2.6, 0.17, v + 0.62, rgb(0xb9b4a9), { top: rgb(0xa8a59d) });
      for (const s of [-1, 1]) {
        const e = u + s * 1.62;
        g.box(e - 0.22, 0.17, v - 0.2, e + 0.22, CLEAR, v + 0.2, ALLOY);
        // An edge of blue down every column.
        for (const t of [-1, 1])
          g.box(e - 0.035, 0.17, v + t * 0.2 - 0.012, e + 0.035, CLEAR, v + t * 0.2 + 0.012, NAVY);
        g.box(e + s * 0.5 - 0.22, 0.17, v - 0.25, e + s * 0.5 + 0.22, 0.95, v + 0.25, RED);
      }
      stop(y, p, u - 2.6, v - 0.62, u + 2.6, v + 0.62, h - 1, h + 2.2);
    }
    // To the east a frame of dark sheet as high as the roof, with a band of yellow and glass from pillar to pillar.
    const [E, N, S] = [SHOP_E, SHOP_N, SHOP_S + 0.6];
    g.box(E - 1.4, -0.5, S - 0.95, E, TOP + 0.35, S, SLATE);
    g.box(E - 1.4, -0.5, N, E, TOP + 0.35, N + 0.95, SLATE);
    g.box(E - 1.4, CLEAR - 0.1, N, E, TOP + 0.35, S, SLATE, { bottom: true });
    g.box(E - 0.5, 3.35, N + 0.95, E - 0.28, CLEAR - 0.1, S - 0.95, YELLOW, { bottom: true });
    glass(g, E - 0.42, N + 0.95, S - 0.95, 0.15, 3.35, 5);
    g.box(E - 0.42, 0, (N + S) / 2 - 0.2, E - 0.2, 3.35, (N + S) / 2 + 0.2, GREY);
    g.box(E - 0.5, -0.5, N, E + 1.5, 0.14, S, rgb(0xb5b0a5));
    // Under the roof the same band goes on along the shop, over its doors.
    g.box(SHOP_W, 3.4, SHOP_S, E - 1.4, CLEAR - 0.15, SHOP_S + 0.14, YELLOW, { bottom: true });
    g.box(SHOP_W, CLEAR - 0.15, SHOP_S, E - 1.4, CLEAR, SHOP_S + 0.2, SLATE, { bottom: true });
    for (const [a, b] of [
      [-6, -2.2],
      [-1.8, 1.8],
      [2.2, 6],
      [6.4, 11.8],
    ] as const) {
      shelf(g, a, 0.1, b, 3.3, SHOP_S + 0.03, NIGHT);
      shelf(g, a, 0.7, b, 2.95, SHOP_S + 0.04, rgb(0x6f7f78));
      for (const t of [0.9, 1.5, 2.1])
        shelf(g, a + 0.2, t, b - 0.3, t + 0.34, SHOP_S + 0.05, rgb(t > 1 ? 0xb9a266 : 0x7f9a8c));
      for (let u = a; u <= b + 0.01; u += (b - a) / 3)
        g.box(u - 0.05, 0.05, SHOP_S, u + 0.05, 3.35, SHOP_S + 0.12, DARK);
    }
    // To the west a frame too, lower, and past it the wall is bare.
    g.box(SHOP_W - 0.5, -0.5, SHOP_N, SHOP_W + 0.3, CLEAR + 0.1, SHOP_N + 0.8, SLATE);
    g.box(SHOP_W - 0.5, -0.5, SHOP_S - 0.8, SHOP_W + 0.3, CLEAR + 0.1, SHOP_S + 0.2, SLATE);
    g.box(SHOP_W - 0.5, CLEAR - 0.7, SHOP_N, SHOP_W + 0.3, CLEAR + 0.1, SHOP_S + 0.2, SLATE, {
      bottom: true,
    });
    g.box(SHOP_W - 0.25, 3.1, SHOP_N + 0.8, SHOP_W, CLEAR - 0.7, SHOP_S - 0.8, YELLOW, { bottom: true });
    g.box(SHOP_W, 3.4, SHOP_N - 0.14, E - 1.4, CLEAR - 0.15, SHOP_N, YELLOW, { bottom: true });
    for (const v of [-4, -1.4, 1.2]) g.box(SHOP_W - 0.1, 1.1, v - 0.8, SHOP_W, 2.7, v + 0.8, NIGHT);
    // Machines on the roof, behind the frame.
    for (const [u, v] of [
      [-4, 1],
      [1.5, 0.6],
      [6, 1.2],
    ] as const)
      g.box(u - 0.9, TOP, v - 0.6, u + 0.9, TOP + 0.75, v + 0.6, ALLOY);
  });
  stop(y, p, SHOP_W - 0.4, SHOP_N, SHOP_E, SHOP_S + 0.2, h - 1, h + TOP);
  y.block(p.x, p.z, ROOF_U, ROOF_V, p.angle, h + CLEAR, h + TOP);
}

/** Large panes that look east: dark, with lamps and wood behind them. */
function glass(g: GeoBuilder, u: number, v0: number, v1: number, y0: number, y1: number, n: number): void {
  const pane = (a: number, b: number, lo: number, hi: number, d: number, c: Rgb): void =>
    g.quad([u + d, lo, b], [u + d, lo, a], [u + d, hi, a], [u + d, hi, b], c);
  pane(v0, v1, y0, y1, 0, NIGHT);
  for (let i = 0; i < n; i++) {
    const [a, b] = [v0 + ((v1 - v0) * i) / n, v0 + ((v1 - v0) * (i + 1)) / n];
    pane(a, b, y1 - 0.8, y1 - 0.45 + 0.1 * (i % 2), 0.01, rgb(0x8a6238));
    pane(a + 0.2, b - 0.5, y0 + 0.5, y0 + 1.6, 0.01, rgb(0x3f5a55));
    g.box(u, y0, a - 0.06, u + 0.12, y1, a + 0.06, DARK);
    g.box(u, y0 + 2.35, a, u + 0.1, y0 + 2.43, b, DARK, { bottom: true });
  }
}

function stationSigns(g: GeoBuilder, p: Spot, ground: number): void {
  const h = ground + 0.06;
  within2(g, p, h);
  ISLANDS.forEach(([u, v], i) => {
    fuels(g, p, u, CLEAR - 1.85, v, (i % 9) + 1);
    pump(g, u, 0.17, v);
  });
  for (let u = -11; u <= 11; u += 4.4)
    for (const v of [18.2, 12, 5.8, -9, -17]) {
      const at = (a: number, b: number): P3 => [u + a, CLEAR - 0.02, v + b];
      g.quad(at(-0.3, -0.3), at(0.3, -0.3), at(0.3, 0.3), at(-0.3, 0.3), rgb(0xfffbe8));
    }
  for (let v = -20; v < 20.4; v += 0.62)
    if (v < SHOP_N || v > SHOP_S)
      g.quad(
        [-13.5, CLEAR - 0.012, v],
        [13.5, CLEAR - 0.012, v],
        [13.5, CLEAR - 0.012, v + 0.05],
        [-13.5, CLEAR - 0.012, v + 0.05],
        rgb(0xb4b5b2),
      );
  // The name with its ring: at the near end of the roof to the east, at the far end to the west, and to the boulevard.
  const name = (u: number, v: number, way: Way): void => {
    label(g, p, [u, h + CLEAR + 0.42, v], way, 'МАКПЕТРОЛ', 5.2, 0.86, NAVY);
  };
  name(ROOF_U + 0.47, 14.6, 'east');
  name(-ROOF_U - 0.47, 1.9, 'west');
  name(-ROOF_U - 0.47, -16, 'west');
  name(-7.5, ROOF_V + 0.47, 'south');
  const ring = (u: number, v: number, way: Way): void => {
    const [x, z] = from(p, u, v);
    const a = p.angle + TO[way];
    g.at = { x, y: h + CLEAR + 0.82, z, cos: Math.cos(a), sin: Math.sin(a) };
    emblem(g, 0, 0, 0.02, 0.55);
  };
  ring(ROOF_U + 0.47, 18, 'east');
  ring(-ROOF_U - 0.47, -1.5, 'west');
  ring(-ROOF_U - 0.47, -19.3, 'west');
  ring(-11, ROOF_V + 0.47, 'south');
  within2(g, p, h);
  // Over the glass of the shop: the snack bar in blue and white, the coffee house on a brown sign, coffee in red.
  const [E, m] = [SHOP_E - 0.26, 0.2];
  g.box(E, 4.0, m + 1.1, E + 0.12, 4.75, m + 3, NAVY, { bottom: true });
  g.box(E, 3.5, m + 1.1, E + 0.12, 4.0, m + 3, WHITE, { bottom: true });
  for (let i = 0; i < 4; i++)
    g.box(E, 4.75, m + 1.4 + i * 0.2, E + 0.1, 4.92, m + 1.52 + i * 0.2, i % 2 ? RED : NAVY);
  label(g, p, [E + 0.13, h + 4.05, m + 2.05], 'east', 'ВЕРНА', 1.65, 0.68, WHITE);
  label(g, p, [E + 0.13, h + 3.55, m + 2.05], 'east', 'SNACK', 1.15, 0.38, DARK);
  g.box(E, 3.5, m - 3.6, E + 0.1, 4.3, m - 1.5, rgb(0x7a4424), { bottom: true });
  g.box(E, 4.3, m - 3.2, E + 0.1, 4.75, m - 1.9, rgb(0xa8652e), { bottom: true });
  label(g, p, [E + 0.12, h + 3.55, m - 2.55], 'east', 'ВЕГЕРА', 1.8, 0.6, rgb(0xe8c08a));
  for (const [v, s] of [
    [SHOP_S + 0.95, 0.5],
    [SHOP_S - 0.15, 0.3],
  ] as const) {
    g.box(SHOP_E, 3.1, v - s, SHOP_E + 0.08, 3.1 + s * 1.6, v + s, RED, { bottom: true });
    label(g, p, [SHOP_E + 0.09, h + 3.1 + s * 0.3, v], 'east', 'ILLY', s * 1.5, s, WHITE);
  }
  // Chests of ice cream and racks beside the doors.
  for (const [u, c] of [
    [-4.8, 0x2f7fc4],
    [-3.4, 0x2f7fc4],
    [3.2, 0x3b93d0],
    [7.4, 0xc8322f],
    [8.6, 0xe0a52e],
    [10.4, 0x2f7fc4],
  ] as const) {
    g.box(u - 0.6, 0, SHOP_S + 0.2, u + 0.6, 0.95, SHOP_S + 0.85, rgb(c), { top: ALLOY });
    g.box(u - 0.45, 0.35, SHOP_S + 0.85, u + 0.45, 0.7, SHOP_S + 0.87, WHITE);
  }
}

/** The frame of a plot, set on a builder that somebody else resets. */
const within2 = (g: GeoBuilder, p: Spot, h: number): void => {
  g.at = { x: p.x, y: h, z: p.z, cos: Math.cos(p.angle), sin: Math.sin(p.angle) };
};

/** The sign by the crossing: its letter in a rounded triangle, on a pole that leans over at the top. */
function totem(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    const path = Array.from({ length: 9 }, (_, i): P3 => {
      const t = i / 8;
      return [-1.5 * (1 - t) ** 3 + 0.2, t * 7.4, 0];
    });
    g.cylinder(-1.3, -0.5, 0, 0.7, 0.2, 0.6, 10, STONE);
    tube(g, path, 0.19, GREY);
    for (const s of [1, -1]) {
      const at = (k: number, r: number): P3 => {
        const a = (k / 24) * Math.PI * 2;
        // Round, but with three corners.
        const w = r * (1 + 0.13 * Math.cos(3 * (a - Math.PI / 2)));
        return [0.2 + Math.cos(a) * w * s, 8.4 + Math.sin(a) * w, s * 0.17];
      };
      for (let k = 0; k < 24; k++) {
        g.tri([0.2, 8.4, s * 0.17], at(k, 1.35), at(k + 1, 1.35), YELLOW);
        const [a, b] = [at(k, 1.35), at(k + 1, 1.35)];
        g.quad(a, [a[0], a[1], 0], [b[0], b[1], 0], b, NAVY);
      }
      const q = (a: number, b: number): P3 => [0.2 + a * s, 8.4 + b, s * 0.2];
      tube(g, [q(-0.55, -0.5), q(-0.42, 0.45), q(0, -0.25), q(0.42, 0.45), q(0.55, -0.5)], 0.1, NAVY);
    }
  });
  stop(y, p, -1.9, -0.6, -0.7, 0.6, h - 1, h + 3);
}

/** What may not be done here, on a yellow board between two blue posts. */
function warning(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    for (const u of [-0.55, 0.55]) g.box(u - 0.05, -0.3, -0.05, u + 0.05, 2.75, 0.05, NAVY);
    g.box(-0.5, 0.55, -0.03, 0.5, 2.65, 0.03, YELLOW, { bottom: true });
    for (const s of [1, -1]) {
      const v = s * 0.04;
      const bar = (a: number, b: number, lo: number, hi: number, c: Rgb): void =>
        g.quad([a * s, lo, v], [b * s, lo, v], [b * s, hi, v], [a * s, hi, v], c);
      bar(-0.38, 0.38, 2.42, 2.5, RED);
      bar(-0.3, 0.3, 2.3, 2.36, RED);
      for (const t of [2.02, 1.72, 1.66, 1.6, 1.5, 1.44]) bar(-0.36, 0.36, t, t + 0.03, SLATE);
      for (const u of [-0.2, 0.2])
        g.tri([(u - 0.12) * s, 2.08, v], [(u + 0.12) * s, 2.08, v], [u * s, 2.26, v], DARK);
    }
    for (const t of [1.2, 0.82]) {
      disc(g, 0, t, 0.045, 0.16, RED, 14);
      disc(g, 0, t, 0.05, 0.12, WHITE, 14);
    }
  });
}

/** The car wash: grey sheet in a dark frame, its mouth full of green brushes, and a ramp up to it between rails. */
const wash: Builder = (y, p) => {
  const h = p.high + 0.05;
  const o: Spot = { x: -2453.5, z: -608.6, angle: 10.15 * deg };
  const [U, V, top] = [4.4, 13.9, h + 5.3];
  mass(y, rect(o, -U, -V, U, V), p.low - 1, top, rgb(0x9a9ea1), { rim: 0.15, roof: rgb(0xc6c4bd) });
  within(y, o, h, (g) => {
    // Its cladding in long boards, on all sides.
    for (const t of [0.9, 1.8, 2.7, 3.6]) {
      g.box(-U - 0.02, t, -V - 0.02, U + 0.02, t + 0.04, V + 0.02, rgb(0x767a7e), { bottom: true });
    }
    g.box(-U - 0.05, 4.05, -V - 0.05, U + 0.05, 4.65, V + 0.05, YELLOW, { bottom: true });
    g.box(-U - 0.12, 4.65, -V - 0.12, U + 0.12, 5.55, V + 0.12, SLATE, { bottom: true });
    g.box(U - 0.75, -0.5, V, U + 0.12, 4.7, V + 0.12, SLATE);
    // The mouth, and what turns in it.
    g.box(-1, 0, V, 3.2, 3.55, V + 0.06, rgb(0x1f2224));
    for (let i = 0; i < 26; i++) {
      const u = -0.8 + i * 0.152;
      const sway = Math.sin(i * 2.3) * 0.35;
      const low = 0.5 + 0.9 * Math.abs(Math.sin(i * 1.7));
      g.beam([u, 3.1, V + 0.12], [u + sway, low, V + 0.18], 0.05, i % 3 ? rgb(0x4d7a3e) : rgb(0x2f5a34));
    }
    g.box(-1.1, 3.1, V, 3.3, 3.65, V + 0.2, rgb(0xb9b6ab), { bottom: true });
    g.box(-3.6, 1, V, -2.3, 2.6, V + 0.05, WHITE);
    g.box(-3.48, 1.12, V, -2.42, 2.48, V + 0.07, NIGHT);
    // A ramp of concrete with yellow rails on both sides.
    g.quad([-1.4, -0.35, V + 5.2], [3.6, -0.35, V + 5.2], [3.6, 0.06, V], [-1.4, 0.06, V], rgb(0x9d978b));
    for (const u of [-1.5, 3.7]) {
      for (const t of [0.5, 1]) g.beam([u, t, V + 0.1], [u, t - 0.3, V + 4.6], 0.035, YELLOW);
      for (const v of [0.1, 1.6, 3.1, 4.6])
        g.beam([u, -0.4, V + v], [u, 1 - v * 0.065, V + v], 0.035, YELLOW);
    }
    // To the yard side: windows, and a gate that is shut.
    for (const v of [-10, -6.5, 1, 4.5]) g.box(U, 1, v - 0.9, U + 0.05, 2.5, v + 0.9, NIGHT);
    g.box(U, 0, 8, U + 0.05, 3.4, 11.8, rgb(0x868b8e));
    for (let t = 0.4; t < 3.3; t += 0.42) g.box(U, t, 8, U + 0.08, t + 0.05, 11.8, rgb(0x6d7276));
    g.box(-U - 0.05, 1, 9, -U, 2.4, 11, NIGHT);
    // Flags of cloth like feathers on both sides of the mouth.
    for (const [u, s] of [
      [-1.9, 1],
      [-1.3, -1],
      [3.9, 1],
      [4.6, -1],
    ] as const) {
      const v = V + 1.4 + s * 0.5;
      g.cylinder(u, -0.3, v, 0.03, 3.9, 0.02, 5, DARK, { cap: false });
      for (const f of [1, -1]) {
        const q = (a: number, b: number): P3 => [u + a, b, v + f * 0.01];
        const [a, b] = f > 0 ? [0, 0.62] : [0.62, 0];
        g.quad(q(a, 1), q(b, 1.1), q(b, 3.2), q(a, 3.9), rgb(0xd8dbd6), rgb(0xe9ebe6));
      }
    }
    // Containers by the way in.
    for (const [u, c] of [
      [-8.45, 0x3f7a4a],
      [-10.25, 0x3f7a4a],
      [-12.05, 0x9da3a6],
    ] as const) {
      g.box(u - 0.8, 0.1, V + 3.4, u + 0.8, 1.15, V + 4.4, rgb(c), { bottom: true, top: shade(rgb(c), 0.7) });
      stop(y, o, u - 0.8, V + 3.4, u + 0.8, V + 4.4, h - 1, h + 1.2);
    }
  });
  const g = y.solid;
  label(g, o, [0.55, h + 4.72, V + 0.13], 'south', 'CAR', 1.35, 0.72, rgb(0x2f74b8));
  label(g, o, [2.15, h + 4.72, V + 0.13], 'south', 'WASH', 1.8, 0.72, rgb(0xe6c22c));
  label(g, o, [1.1, h + 3.18, V + 0.21], 'south', 'ГРАДСКА ПЕРАЛНА', 3.6, 0.42, DARK);
  label(g, o, [U + 0.13, h + 4.72, 6], 'east', 'CARWASH', 3.4, 0.72, rgb(0x2f74b8));
  label(g, o, [U + 0.13, h + 4.72, -7], 'east', 'ГРАДСКА ПЕРАЛНА', 6, 0.7, WHITE);
  stop(y, o, -U, -V, U, V, p.low - 2, top);
};

/** The one behind it that is not finished: slabs, walls of pale blocks with holes, and planks and rods on top. */
const unfinished: Builder = (y, p) => {
  const o: Spot = { x: p.x, z: p.z, angle: p.angle };
  const h = p.high;
  const [U, V, F, n] = [p.long, p.wide, 3.15, 7] as const;
  const [RAW, BLOCK, PLANK] = [rgb(0xb3a691), rgb(0xd9d5c8), rgb(0xc98a3f)];
  within(y, o, h, (g) => {
    for (let f = 0; f < n; f++) {
      const b = f * F;
      const e = f % 2 ? 1.5 : 1.15;
      g.box(-U + 1.2, b - (f ? 0 : 2), -V + 1.2, U - 1.2, b + F, V - 1.2, BLOCK);
      g.box(-U - e + 1.2, b + F - 0.26, -V - e + 1.2, U + e - 1.2, b + F, V + e - 1.2, RAW, { bottom: true });
      // Holes for windows and doors that nobody has put in yet.
      for (const [half, deep, side] of [
        [U - 1.2, V - 1.2, 0],
        [V - 1.2, U - 1.2, 1],
      ] as const)
        for (let u = -half + 1.6; u < half - 1.2; u += 3.4)
          for (const s of [1, -1]) {
            const door = (Math.round(u * 3) + f) % 3 === 0;
            const [lo, hi, w] = [b + (door ? 0.05 : 0.95), b + 2.4, door ? 0.75 : 0.6];
            if (side)
              g.box(s > 0 ? deep : -deep - 0.03, lo, u - w, s > 0 ? deep + 0.03 : -deep, hi, u + w, DARK);
            else g.box(u - w, lo, s > 0 ? deep : -deep - 0.03, u + w, hi, s > 0 ? deep + 0.03 : -deep, DARK);
          }
    }
    // The storey they are at: pillars, props and planks.
    const t = n * F;
    for (let u = -U + 1.5; u < U; u += 5.2)
      for (const v of [-V + 1.5, -V / 3, V / 3, V - 1.5]) {
        g.box(u - 0.25, t, v - 0.25, u + 0.25, t + 2.8, v + 0.25, RAW);
        for (const k of [-0.15, 0.15])
          rod(g, [u + k, t + 2.8, v], [u + k * 1.3, t + 4.1, v], 0.03, rgb(0x6f4a35));
      }
    g.box(-U - 0.3, t + 2.8, -V - 0.3, U + 0.3, t + 3, V + 0.3, PLANK, { bottom: true });
    for (let u = -U; u <= U; u += 2.6)
      for (const v of [-V - 0.3, V + 0.3]) rod(g, [u, t + 3, v], [u, t + 4.1, v], 0.04, PLANK);
    for (const v of [-V - 0.3, V + 0.3])
      g.box(-U, t + 3.6, v - 0.03, U, t + 3.8, v + 0.03, PLANK, { bottom: true });
    g.box(-3, t + 3, -3, 3.5, t + 5.6, 3, BLOCK);
  });
  stop(y, o, -U, -V, U, V, p.low - 3, h + n * F + 3);
};

// --- The block with the lottery on it -------------------------------------------------------

const lottery: Builder = (y, p) => {
  const h = p.high;
  const o: Spot = { x: -2310.7, z: -583.1, angle: 100.2 * deg };
  const [U, V, n, F] = [21.5, 7.9, 14, 2.92] as const;
  const top = h + 1.4 + n * F;
  mass(y, rect(o, -U, -V, U, V), p.low - 2, top, GREY, { rim: 0.8, roof: rgb(0x8d8a85) });
  within(y, o, h + 1.4, (g) => {
    const [STEEL, PANE] = [rgb(0x86a0b4), rgb(0x3c4a55)];
    // From the left as one stands before the long side that looks to the crossing: what is at which place on a floor.
    const HOLES = [-19.6, -16.4, -8.4, -5.6, -2.6, 3.9, 6.9] as const;
    const LOGGIAS = [
      [-14.6, -10.6],
      [-0.7, 2.3],
    ] as const;
    for (const s of [1, -1]) {
      const face = (u0: number, u1: number, lo: number, hi: number, out: number, c: Rgb): void => {
        const [a, b] = s > 0 ? [u0, u1] : [-u1, -u0];
        g.box(a, lo, s > 0 ? V - 0.05 : -V - out, b, hi, s > 0 ? V + out : -V + 0.05, c, { bottom: true });
      };
      for (let f = 0; f <= n; f++) face(-U, U, f * F - 0.03, f * F + 0.03, 0.02, shade(GREY, 0.8));
      for (let u = -U + 3.1; u < U; u += 3.1) face(u - 0.02, u + 0.02, 0, n * F, 0.015, shade(GREY, 0.84));
      for (let f = 0; f < n; f++) {
        const b = f * F;
        for (const u of [...HOLES, ...(s < 0 ? [10.4, 13.6, 17] : [])]) {
          face(u - 0.78, u + 0.78, b + 0.85, b + 2.2, 0.05, WHITE);
          const shut = (Math.round(u * 5) + f * 7) % 5 === 0;
          face(u - 0.68, u - 0.04, b + 0.95, b + 2.1, 0.07, shut ? rgb(0xd9d6cc) : PANE);
          face(u + 0.04, u + 0.68, b + 0.95, b + 2.1, 0.07, PANE);
          if ((Math.round(u * 3) + f * 5) % 7 === 0) face(u + 0.95, u + 1.65, b + 0.7, b + 1.25, 0.35, WHITE);
        }
        for (const [u0, u1] of LOGGIAS) {
          face(u0, u1, b + 0.05, b + F - 0.05, 0.03, rgb(0x33393e));
          face(u0 - 0.05, u1 + 0.05, b, b + 1.05, 0.55, f % 4 === 1 ? rgb(0xa9bac6) : STEEL);
          if ((f * 3 + (u0 < -5 ? 1 : 0)) % 5 < 2) {
            // Glazed in by whoever lives there.
            face(u0, u1, b + 1.05, b + 2.7, 0.5, WHITE);
            for (let u = u0 + 0.12; u < u1 - 0.5; u += 0.95)
              face(u, u + 0.82, b + 1.15, b + 2.55, 0.53, PANE);
          } else if (f % 3 === 1) face(u0 + 0.3, u0 + 1.1, b + 1.7, b + 2.25, 0.4, WHITE);
        }
      }
    }
    // At the short ends balconies one over the other, in the shade.
    for (const s of [1, -1])
      for (let f = 0; f < n; f++) {
        const b = f * F;
        const e = (o: number): [number, number] => (s > 0 ? [U - 0.05, U + o] : [-U - o, -U + 0.05]);
        for (const v of [-3.4, 3.4]) {
          const [a, c] = e(0.04);
          g.box(a, b + 0.05, v - 1.9, c, b + F - 0.1, v + 1.9, rgb(0x33393e));
          const [q, r] = e(1.05);
          g.box(q, b, v - 2, r, b + 0.14, v + 2, GREY, { bottom: true });
          const [k, l] = s > 0 ? [U + 0.98, U + 1.05] : [-U - 1.05, -U - 0.98];
          g.box(k, b + 0.14, v - 2, l, b + 1.05, v + 2, f % 3 ? STEEL : rgb(0xb9b2a4));
        }
      }
    // The rooms on the roof, and the board that stands on it over the banner.
    const t = n * F;
    g.box(-6, t, -4, 4, t + 3.4, 3, GREY, { top: rgb(0x8d8a85) });
    g.box(6.5, t + 1.8, V - 1.1, 21, t + 8, V - 0.8, WHITE, { bottom: true });
    g.box(14, t + 2.1, V - 0.8, 20.6, t + 7.7, V - 0.75, rgb(0x6d8fb0));
    g.box(14, t + 2.1, V - 0.75, 20.6, t + 3.8, V - 0.72, rgb(0x5f7a4c));
    g.box(15, t + 3.8, V - 0.75, 19.4, t + 6, V - 0.71, rgb(0xd9cdb2));
    for (let u = 7; u < 21; u += 3.4) {
      rod(g, [u, t, V - 1.2], [u, t + 8, V - 1.2], 0.1, SLATE);
      rod(g, [u, t, V - 4], [u, t + 6.5, V - 1.2], 0.08, SLATE);
    }
    // The banner itself: nine storeys of red.
    const [b0, b1, lo, hi] = [11.6, 19.2, 1.55 * F * 2, t + 0.2] as const;
    g.box(b0, lo, V, b1, hi, V + 0.18, RED, { bottom: true });
    const m = (b0 + b1) / 2;
    const v = V + 0.2;
    disc(g, m, hi - 3, v, 1.15, WHITE, 18);
    for (const k of [-0.4, 0, 0.4])
      g.tri([m + k - 0.22, hi - 2, v], [m + k + 0.22, hi - 2, v], [m + k * 1.5, hi - 1.1, v], WHITE);
    disc(g, m, hi - 3, v + 0.02, 0.5, RED, 14);
    // A shield of white with what they say of themselves, and a strip with their games.
    g.quad(
      [b0 + 0.3, hi - 10.2, v],
      [b1 - 0.3, hi - 10.2, v],
      [b1 - 0.3, hi - 6.7, v],
      [b0 + 0.3, hi - 6.7, v],
      WHITE,
    );
    for (let i = 0; i < 10; i++) {
      const a = (k: number): P3 => [
        m + Math.cos((k / 10) * Math.PI) * 3.5,
        hi - 10.2 - Math.sin((k / 10) * Math.PI) * 1.4,
        v,
      ];
      g.tri([m, hi - 10.2, v], a(i + 1), a(i), WHITE);
    }
    g.quad([m - 2, lo + 4.6, v], [m + 2, lo + 4.6, v], [m + 2, hi - 12.6, v], [m - 2, hi - 12.6, v], WHITE);
    const span = hi - 12.6 - lo - 4.6;
    for (let i = 0; i < 4; i++) {
      const c = lo + 4.6 + ((i + 0.5) * span) / 4;
      disc(g, m, c, v + 0.02, Math.min(1.25, span / 9), RED, 18);
      for (const k of [-0.35, 0, 0.35])
        g.tri(
          [m + k - 0.2, c + span / 10, v + 0.02],
          [m + k + 0.2, c + span / 10, v + 0.02],
          [m + k * 1.4, c + span / 7.2, v + 0.02],
          RED,
        );
      disc(g, m, c, v + 0.04, Math.min(0.55, span / 20), WHITE, i === 1 ? 5 : i === 2 ? 3 : 12);
    }
  });
  const base = h + 1.4;
  const [hi, lo, m, v] = [base + n * F + 0.2, base + 3.1 * F, 15.4, V + 0.21];
  const g = y.solid;
  const say = (text: string, at: number, wide: number, high: number, c: Rgb): void =>
    label(g, o, [m, at, v], 'south', text, wide, high, c);
  say('ДРЖАВНА', hi - 5.1, 5, 0.95, WHITE);
  say('ЛОТАРИЈА', hi - 6.2, 5, 0.95, WHITE);
  say('ОПШТЕСТВЕНО', hi - 8.1, 5.8, 1, RED);
  say('ОДГОВОРНА', hi - 9.2, 5.8, 1, RED);
  say('КОМПАНИЈА', hi - 10.3, 5.8, 1, RED);
  say('СРЕЌАТА Е', lo + 2.6, 6.4, 1.5, WHITE);
  say('НАСЕКАДЕ', lo + 1, 6.4, 1.5, WHITE);
  stop(y, o, -U, -V, U, V, p.low - 3, top);
};

// --- Silbo ----------------------------------------------------------------------------------

/** The middle of its round corner, how far that is from the glass, and between which directions it is round. */
const [CX, CZ, R, FROM, TILL, PANEL] = [-1307.2, -341.8, 6, 14.3, 138.3, 33.8] as const;
const round = (a: number, r: number): [number, number] => [
  CX + Math.cos(a * deg) * r,
  CZ + Math.sin(a * deg) * r,
];
const [EAST, NORTH, WEST] = [
  [-1300, -343],
  [-1309.2, -353.6],
  [-1318.4, -345.3],
] as const;

/** Its outline, so far out from the walls round the corner. */
function silboRing(out: number, n = 16): [number, number][] {
  const arc = Array.from({ length: n + 1 }, (_, i) => round(FROM + ((TILL - FROM) * i) / n, R + out));
  return [[EAST[0], EAST[1]], ...arc, [WEST[0], WEST[1]], [NORTH[0], NORTH[1]]];
}
const ringOf = (points: readonly (readonly [number, number])[]) => shape({ x: 0, z: 0, angle: 0 }, points);

const [CURTAIN, MULLION, PLASTER, ROOF_DARK, AWNING, TRIM] = [
  rgb(0x2f3a44),
  rgb(0xc9ccce),
  rgb(0xe9e6de),
  rgb(0x6c6f74),
  rgb(0x1d5a43),
  rgb(0x3a9a6c),
];

const silbo: Builder = (y, p) => {
  const h = p.high + 0.1;
  const [first, attic, band] = [h + 3.65, h + 12.3, h + 13.95];
  const g = y.solid;
  y.stop(p, h + 15);
  // The bakery sits back under the round front; its walls are dark tiles and glass.
  mass(y, ringOf(silboRing(-0.45)), p.low - 1, first, rgb(0x44484c), { rim: 0, roof: DARK });
  y.cap(ringOf(silboRing(0.1)), first, rgb(0x55585c), true);
  mass(y, ringOf(silboRing(0)), first, attic, PLASTER, { rim: 0 });
  mass(y, ringOf(silboRing(-1.5)), attic, h + 15.6, rgb(0xd9d2c2), { rim: 0, roof: rgb(0x77797c) });
  /** Something bent round the corner: from one direction to another, between two heights, so far from its middle. */
  const bent = (
    a0: number,
    a1: number,
    lo: number,
    hi: number,
    r: number,
    c: Rgb,
    r1 = r,
    under = false,
  ): void => {
    const n = Math.max(1, Math.round((a1 - a0) / 7));
    for (let i = 0; i < n; i++) {
      const at = (k: number, q: number, t: number): P3 => {
        const [x, z] = round(a0 + ((a1 - a0) * k) / n, q);
        return [x, t, z];
      };
      const [u, w] = [i, i + 1];
      g.quad(at(w, r, lo), at(u, r, lo), at(u, r1, hi), at(w, r1, hi), c);
      if (under) {
        g.quad(at(u, r, lo), at(w, r, lo), at(w, R - 0.6, lo), at(u, R - 0.6, lo), shade(c, 0.6));
        g.quad(at(w, r1, hi), at(u, r1, hi), at(u, R - 0.6, hi), at(w, R - 0.6, hi), shade(c, 1.05));
      }
    }
  };
  // Three storeys of dark glass, two rows of tall panes in each and a low one, between rails of alloy.
  const glassy = (f: number): number => first + 0.55 + f * 2.7;
  bent(PANEL, TILL - 1, first, attic, R + 0.12, CURTAIN);
  bent(FROM, PANEL, first, attic, R + 0.14, rgb(0x5a5f66));
  const step = (TILL - 1 - PANEL) / 12;
  for (let f = 0; f < 3; f++) {
    const b = glassy(f);
    for (let i = 0; i < 12; i++) {
      const a = PANEL + i * step;
      const sky = (i * 5 + f * 3) % 4;
      for (const [lo, hi] of [
        [b + 0.75, b + 1.62],
        [b + 1.7, b + 2.6],
      ] as const)
        bent(
          a + 0.7,
          a + step - 0.7,
          lo,
          hi,
          R + 0.135,
          [0x3f4f5e, 0x51677a, 0x47596a, 0x5d7488].map(rgb)[(sky + (lo > b + 1 ? 1 : 0)) % 4]!,
        );
    }
    for (const t of [0.72, 1.66])
      bent(PANEL, TILL - 1, b + t - 0.025, b + t + 0.025, R + 0.17, rgb(0x7f868c));
    bent(FROM, TILL - 1, b - 0.09, b + 0.09, R + 0.32, MULLION, R + 0.32, true);
    bent(FROM, TILL - 1, b - 0.22, b - 0.09, R + 0.18, rgb(0x85898d));
  }
  for (let i = 0; i <= 12; i++) {
    const a = PANEL + i * step;
    const [x, z] = round(a, R + 0.15);
    g.box(x - 0.03, first, z - 0.03, x + 0.03, attic, z + 0.03, rgb(0x7f868c));
  }
  // Round the top the white band of the balcony; behind it rooms, and over them an arbour of slats.
  bent(PANEL - 4, TILL - 1, attic - 0.1, band, R + 0.5, WHITE, R + 0.5, true);
  for (let i = 0; i < 6; i++) {
    const a = PANEL + 6 + i * 16;
    bent(a, a + 8, band - 0.5, h + 15.3, R - 1.42, i % 2 ? rgb(0x4c5b66) : rgb(0x8b8a84));
    bent(a - 0.6, a, band - 0.5, h + 15.35, R - 1.4, WHITE);
  }
  for (const r of [-1.2, -0.7, -0.2, 0.3, 0.8])
    bent(PANEL - 6, TILL - 1, h + 15.75, h + 15.83, R + r, rgb(0xb9b2a2), R + r + 0.12, true);
  for (let a = PANEL; a < TILL; a += 13) {
    const [[x0, z0], [x1, z1]] = [round(a, R - 1.5), round(a, R + 0.95)];
    g.beam([x0, h + 15.72, z0], [x1, h + 15.72, z1], 0.04, rgb(0x8f887a));
  }
  // The straight sides: plaster with windows in pairs, machines for cool air under them, and slate at the top.
  const side = (a: readonly [number, number], b: readonly [number, number], n: number): void => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    g.at = {
      x: (a[0] + b[0]) / 2,
      y: 0,
      z: (a[1] + b[1]) / 2,
      cos: (b[0] - a[0]) / l,
      sin: (b[1] - a[1]) / l,
    };
    g.quad(
      [-l / 2, attic, 0.05],
      [l / 2, attic, 0.05],
      [l / 2, h + 15.6, -0.55],
      [-l / 2, h + 15.6, -0.55],
      ROOF_DARK,
      shade(ROOF_DARK, 1.1),
    );
    g.quad(
      [-l / 2, h + 15.6, -0.55],
      [l / 2, h + 15.6, -0.55],
      [l / 2, h + 15.6, -1.8],
      [-l / 2, h + 15.6, -1.8],
      ROOF_DARK,
    );
    for (let f = 0; f < 4; f++)
      for (let i = 0; i < n; i++) {
        const u = -l / 2 + ((i + 0.5) * l) / n;
        const w = Math.min(0.62, l / n / 2 - 0.2);
        const s = first + 0.95 + f * 2.85;
        const v = f === 3 ? 0.02 : 0.05;
        g.box(u - w - 0.07, s, -0.4, u + w + 0.07, s + 1.65, v, WHITE);
        g.box(u - w, s + 0.08, -0.3, u - 0.04, s + 1.57, v + 0.02, rgb(0x5b7488));
        g.box(u + 0.04, s + 0.08, -0.3, u + w, s + 1.57, v + 0.02, rgb(0x4c6274));
        if ((f + i) % 2 === 0) {
          g.box(u - 0.42, s - 0.68, 0, u + 0.42, s - 0.1, 0.34, WHITE, { bottom: true });
          disc(g, u + 0.1, s - 0.39, 0.35, 0.22, SLATE, 10);
        }
      }
    g.reset();
  };
  const [e, w] = [round(FROM, R), round(TILL, R)];
  // Every wall runs from left to right as one looks at it from outside.
  side(e, EAST, 2);
  side(EAST, NORTH, 4);
  side(NORTH, WEST, 4);
  side(WEST, w, 3);
  // The windows and doors of the bakery.
  const shop = R - 0.4;
  for (let i = 0; i < 11; i++) {
    const a = FROM + 5 + i * 11;
    bent(
      a,
      a + 9.6,
      h + (i === 6 || i === 8 ? 0.05 : 0.55),
      h + 2.95,
      shop,
      i % 3 ? rgb(0x2a2523) : rgb(0x3b322b),
    );
    bent(a + 1, a + 8, h + 1.9, h + 2.2, shop + 0.01, rgb(0x8b5a34));
    const [x, z] = round(a - 0.7, shop + 0.05);
    g.box(x - 0.09, h - 0.3, z - 0.09, x + 0.09, first, z + 0.09, i % 3 ? GREY : rgb(0x6b6e72));
  }
  // The awning: dark green along the wall, and a lighter cloth that comes out over the tables.
  bent(FROM - 1, 116, first - 0.62, first + 0.02, R + 0.34, AWNING, R + 0.34, true);
  bent(FROM - 1, 116, first - 0.95, first - 0.55, R + 1.75, TRIM, R + 0.4);
  bent(FROM - 1, 116, first - 1.2, first - 0.95, R + 1.75, AWNING);
  {
    const n = 15;
    for (let i = 0; i < n; i++) {
      const at = (k: number, r: number, t: number): P3 => {
        const [x, z] = round(FROM - 1 + ((117 - FROM) * k) / n, r);
        return [x, t, z];
      };
      g.quad(
        at(i, R + 1.75, first - 0.95),
        at(i + 1, R + 1.75, first - 0.95),
        at(i + 1, R + 0.4, first - 0.56),
        at(i, R + 0.4, first - 0.56),
        shade(TRIM, 0.6),
      );
    }
  }
};

/** Straight on a wall that is round: where a board is, and which way it looks. */
const facing = (a: number, r: number): { x: number; z: number; angle: number } => {
  const [x, z] = round(a, r);
  return { x, z, angle: a * deg - Math.PI / 2 };
};

function silboSigns(g: GeoBuilder, _p: Spot, _h: number, lie: Lie): void {
  const h = Math.max(...silboRing(0).map(([x, z]) => lie.height(x, z))) + 0.1;
  const first = h + 3.65;
  const put = (a: number, r: number, y: number, text: string, wide: number, high: number, c: Rgb): void => {
    signOn(g, { ...facing(a, r), y, out: 0 }, text, wide, high, c);
  };
  for (const a of [24, 42, 60, 96]) put(a, R + 0.42, first - 0.52, 'BALANS', 1.15, 0.36, WHITE);
  for (const a of [20, 34, 48, 98, 110]) put(a, R + 1.8, first - 1.2, 'BALANS', 0.85, 0.24, WHITE);
  // The name: green letters with a rim of white, wheat and bread over it, and what it is under it.
  const s = facing(73, R + 1.95);
  for (const [o, c, d] of [
    [0, 0xf6f4ea, 0.055],
    [0.05, 0x1f9a55, 0],
  ] as const) {
    for (const [i, j] of d
      ? ([
          [d, 0],
          [-d, 0],
          [0, d],
          [0, -d],
        ] as const)
      : ([[0, 0]] as const)) {
      const [x, z] = [s.x + Math.cos(s.angle) * i, s.z + Math.sin(s.angle) * i];
      signOn(g, { x, z, angle: s.angle, y: first - 1.12 + j, out: o }, 'СИЛБО', 3.3, 1.12, rgb(c));
    }
  }
  signOn(g, { ...s, y: first - 1.52, out: 0.04 }, 'ФУРНА', 1.15, 0.36, rgb(0xf3f0e4));
  g.at = { x: s.x, y: first - 0.15, z: s.z, cos: Math.cos(s.angle), sin: Math.sin(s.angle) };
  const [CORN, CRUST] = [rgb(0xf2e6b4), rgb(0xe2c98a)];
  for (let i = 0; i < 9; i++) {
    const t = (20 + i * 17.5) * deg;
    const [cu, cy] = [Math.cos(t), Math.sin(t)];
    const l = 0.62 + 0.18 * Math.sin(i * 2);
    g.tri(
      [cu * 0.1 - cy * 0.2, cy * 0.1 + cu * 0.2, 0.06],
      [cu * 0.1 + cy * 0.2, cy * 0.1 - cu * 0.2, 0.06],
      [cu * l * 1.25, cy * l, 0.06],
      i % 2 ? CORN : CRUST,
    );
    disc(g, cu * l * 0.75, cy * l * 0.62 + 0.03, 0.08, 0.15, i % 2 ? CRUST : CORN, 8);
  }
  disc(g, 0, 0.16, 0.1, 0.26, CORN, 12);
  // To let, on a blue sheet over the glass of the second floor.
  const r = facing(70, R + 0.3);
  g.at = { x: r.x, y: 0, z: r.z, cos: Math.cos(r.angle), sin: Math.sin(r.angle) };
  g.box(-1.2, h + 7.35, -0.03, 1.2, h + 9.15, 0.04, rgb(0x27497c), { bottom: true });
  g.box(-1.2, h + 7.28, -0.03, 1.2, h + 7.35, 0.05, rgb(0xd97a3c), { bottom: true });
  signOn(g, { ...r, y: h + 7.8, out: 0.06 }, 'FOR RENT', 2, 0.62, WHITE);
  // High tables under the awning with stools of every colour.
  const STOOLS = [0xc23a2f, 0x3c74ad, 0xe0b23a, 0xe9e6dc, 0xd97a3c].map(rgb);
  for (let i = 0; i < 6; i++) {
    const a = 22 + i * 15.5;
    const [x, z] = round(a, R + 1.15);
    const y = lie.height(x, z) + 0.12;
    g.at = { x, y, z, cos: 1, sin: 0 };
    g.cylinder(0, 0, 0, 0.2, 0.05, 0.2, 8, DARK);
    g.cylinder(0, 0.05, 0, 0.035, 1.02, 0.035, 6, DARK);
    g.box(-0.34, 1.02, -0.34, 0.34, 1.07, 0.34, rgb(0x5d4433), { bottom: true });
    for (let k = 0; k < 3; k++) {
      const t = (a + 60 + k * 120) * deg;
      const [sx, sz] = [Math.cos(t) * 0.68, Math.sin(t) * 0.68];
      const c = STOOLS[(i * 2 + k) % 5]!;
      g.box(sx - 0.16, 0.7, sz - 0.16, sx + 0.16, 0.75, sz + 0.16, c, { bottom: true });
      g.box(
        sx - 0.16 + Math.sign(sx) * 0.13,
        0.75,
        sz - 0.14,
        sx - 0.13 + Math.sign(sx) * 0.13,
        1.02,
        sz + 0.14,
        c,
      );
      for (const [m, n] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const)
        rod(g, [sx + m * 0.19, 0, sz + n * 0.19], [sx + m * 0.13, 0.7, sz + n * 0.13], 0.016, c);
    }
  }
}

/** Chicken to take away, under a round sign, at the head of the painted wall. */
function petle(y: Yard, p: Spot, h: number): void {
  within(y, p, h, (g) => {
    g.box(-1.5, -0.3, -1.1, 1.5, 2.5, 1.1, DARK, { top: rgb(0x8d8f8f) });
    g.box(-1.3, 1, 1.1, 1.3, 2.1, 1.13, rgb(0x6d5a3e));
    g.box(-1.15, 1.15, 1.13, 0.2, 2, 1.15, rgb(0xd9b26a));
    g.box(-1.6, 0.92, 1.1, 1.6, 1, 1.5, rgb(0x9a6a43), { bottom: true });
    g.box(-1.55, 2.45, 1, 0.6, 3, 1.2, WHITE, { bottom: true });
    // An arch over it with a cock in the middle.
    const at = (k: number, r: number): P3 => [
      0.7 + Math.cos((k / 12) * Math.PI) * r,
      2.7 + Math.sin((k / 12) * Math.PI) * r,
      1.22,
    ];
    for (let k = 0; k < 12; k++) {
      g.tri([0.7, 2.7, 1.22], at(k, 1.15), at(k + 1, 1.15), k > 2 && k < 9 ? WHITE : rgb(0xf0ddc0));
      const [a, b] = [at(k, 1.15), at(k + 1, 1.15)];
      g.quad(a, [a[0], a[1], 1.05], [b[0], b[1], 1.05], b, WHITE);
    }
    disc(g, 0.7, 2.98, 1.24, 0.42, rgb(0xd9512c), 14);
    disc(g, 0.7, 2.94, 1.26, 0.3, WHITE, 12);
    g.tri([0.55, 3.2, 1.27], [0.85, 3.2, 1.27], [0.7, 3.42, 1.27], RED);
    g.tri([0.95, 2.95, 1.27], [0.95, 3.07, 1.27], [1.14, 3, 1.27], rgb(0xe0a52e));
  });
  const [x, z] = from(p, 0.7, 1.24);
  signOn(y.solid, { x, y: h + 3.42, z, angle: p.angle, out: 0.03 }, 'ПЕТЛЕ', 1.35, 0.34, rgb(0xd9512c));
  const [a, b] = from(p, -0.75, 1.21);
  signOn(
    y.solid,
    { x: a, y: h + 2.72, z: b, angle: p.angle, out: 0.03 },
    'КРЦКАВО',
    1.4,
    0.24,
    rgb(0xd9512c),
  );
  signOn(y.solid, { x: a, y: h + 2.47, z: b, angle: p.angle, out: 0.03 }, 'ПИЛЕ', 1.2, 0.24, rgb(0xd9512c));
  stop(y, p, -1.5, -1.1, 1.5, 1.1, h - 1, h + 2.6);
}

/** Old garages of which the wall is left: panels painted over and over, white letters with black edges, and bare brick. */
function painted(y: Yard, p: Spot, h: number): void {
  const [L, H] = [8.1, 3.05] as const;
  const [LIME, BLACK, CEMENT, BARE] = [rgb(0xe7e4dc), rgb(0x26272a), rgb(0xb7ab98), rgb(0xa8623f)];
  within(y, p, h, (g) => {
    g.box(-L, -0.5, -0.28, L, H, 0, CEMENT, { top: rgb(0x8a8378) });
    g.box(-L - 0.1, H, -0.45, L + 0.1, H + 0.14, 0.16, rgb(0x5d4a38), { bottom: true });
    for (let i = 0; i <= 4; i++) {
      const u = -L + (i * L) / 2;
      g.box(u - 0.09, -0.2, 0, u + 0.09, H, 0.1, i % 2 ? BLACK : rgb(0x7f7a70));
      g.box(u - 0.05, H - 0.1, 0.1, u + 0.05, H + 0.3, 0.16, rgb(0xb06a3c));
    }
    const patch = (points: readonly (readonly [number, number])[], c: Rgb, d: number): void => {
      const [[u0, y0]] = points as [readonly [number, number]];
      for (let i = 1; i + 1 < points.length; i++) {
        const [a, b] = [points[i]!, points[i + 1]!];
        g.tri([u0, y0, d], [a[0], a[1], d], [b[0], b[1], d], c);
      }
    };
    for (let i = 0; i < 4; i++) {
      const u = -L + (i * L) / 2 + 0.2;
      const w = L / 2 - 0.4;
      // Fat white letters nobody can read, with thin black edges, on what is left of the plaster.
      patch(
        [
          [u, 0.5],
          [u + w, 0.4],
          [u + w, 2.8],
          [u + 0.1, 2.9],
        ],
        shade(LIME, 0.93),
        0.012,
      );
      const stroke = (points: readonly (readonly [number, number])[], half: number): void => {
        for (let k = 1; k < points.length; k++)
          g.beam(
            [u + points[k - 1]![0] * w, points[k - 1]![1], 0.012],
            [u + points[k]![0] * w, points[k]![1], 0.012],
            half,
            BLACK,
          );
      };
      const lean = i % 2 ? 0.12 : -0.05;
      stroke(
        [
          [0.06, 0.9],
          [0.1 + lean / 2, 2.3],
          [0.3, 2.72],
          [0.46, 2.1],
          [0.4, 1.3],
          [0.2, 1.5],
        ],
        0.045,
      );
      stroke(
        [
          [0.4, 1.3],
          [0.5, 0.75],
          [0.62, 1.4 + lean],
          [0.58, 2.6],
        ],
        0.05,
      );
      stroke(
        [
          [0.72, 0.8],
          [0.7 + lean, 2.1],
          [0.86, 2.66],
          [0.97, 1.9],
          [0.8, 1.6],
          [0.94, 0.8],
        ],
        0.045,
      );
      patch(
        [
          [u + w * 0.62, 2.72],
          [u + w * 0.98, 2.72],
          [u + w * 0.9, 2.3],
        ],
        BLACK,
        0.026,
      );
      patch(
        [
          [u + w * 0.14, 1.75],
          [u + w * 0.3, 1.9],
          [u + w * 0.24, 2.35],
        ],
        BLACK,
        0.026,
      );
      patch(
        [
          [u + w * (0.05 + i * 0.1), 0.42],
          [u + w * (0.5 + i * 0.1), 0.4],
          [u + w * (0.42 + i * 0.1), 1.15],
          [u + w * (0.2 + i * 0.08), 0.95],
        ],
        CEMENT,
        0.027,
      );
      patch(
        [
          [u + 0.1, 0.1],
          [u + w * 0.7, 0.05],
          [u + w * 0.55, 0.62],
          [u + w * 0.2, 0.75],
        ],
        shade(CEMENT, 0.9),
        0.03,
      );
      if (i === 3 || i === 1) {
        patch(
          [
            [u + w * 0.25, 1.05],
            [u + w * 0.95, 1.5],
            [u + w, 2.3],
            [u + w * 0.5, 1.75],
          ],
          shade(CEMENT, 1.12),
          0.032,
        );
        patch(
          [
            [u + w * 0.4, 1.25],
            [u + w * 0.9, 1.65],
            [u + w * 0.95, 2.05],
            [u + w * 0.55, 1.65],
          ],
          BARE,
          0.036,
        );
        for (const k of [0.45, 0.6, 0.75])
          patch(
            [
              [u + w * k, 1.42 + k * 0.4],
              [u + w * (k + 0.2), 1.52 + k * 0.4],
              [u + w * (k + 0.2), 1.55 + k * 0.4],
              [u + w * k, 1.45 + k * 0.4],
            ],
            shade(CEMENT, 1.2),
            0.04,
          );
      }
    }
    g.box(L * 0.52, 0.25, 0, L * 0.86, 0.95, 0.03, BLACK);
    disc(g, L * 0.76, 0.6, 0.05, 0.3, SLATE, 12);
    // What is left of the garages behind it, under old sheet.
    g.box(-L + 1, -0.5, -6.5, L - 2.5, 2.7, -0.28, CEMENT);
    g.quad(
      [-L + 0.7, 2.7, -0.4],
      [L - 2.2, 2.7, -0.4],
      [L - 2.2, 3.5, -6.7],
      [-L + 0.7, 3.5, -6.7],
      rgb(0xa9adae),
    );
    g.quad([L - 2.2, 2.6, -0.4], [L - 2.2, 2.6, -6.7], [L - 2.2, 3.5, -6.7], [L - 2.2, 2.7, -0.4], CEMENT);
  });
  stop(y, p, -L, -6.5, L, 0.1, h - 1, h + H);
}

/** The place to wait in the middle of the boulevard: red rails on both sides, and round the grass walls of stone. */
function refuge(y: Yard): void {
  const g = y.solid;
  const PAINT = rgb(0xb23a30);
  const rails = (a: readonly [number, number], b: readonly [number, number]): void => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.round(l / 1.9);
    const at = (k: number, t: number): P3 => {
      const [x, z] = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      return [x, y.lie.height(x, z) + 0.12 + t, z];
    };
    for (let k = 0; k <= n; k++) {
      g.beam(at(k, -0.3), at(k, 1.05), 0.035, PAINT);
      if (k < n) for (const t of [0.35, 0.7, 1.05]) g.beam(at(k, t), at(k + 1, t), 0.03, PAINT);
    }
    y.block(
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      l / 2,
      0.06,
      Math.atan2(b[1] - a[1], b[0] - a[0]),
      y.lie.height(...a) - 1,
      y.lie.height(...a) + 1.1,
      false,
    );
  };
  rails([-1326.9, -310.3], [-1315.4, -307.2]);
  rails([-1326.6, -305.6], [-1314.8, -302.4]);
  rails([-1315.4, -307.2], [-1314.9, -305.6]);
  rails([-1326.9, -310.3], [-1327.4, -308.7]);
  for (const line of [
    [
      [-1329.4, -307.4],
      [-1443.6, -338.3],
      [-1500, -353.2],
    ],
    [
      [-1329.2, -311],
      [-1443.2, -342.2],
      [-1500, -357.6],
    ],
    [
      [-1329.4, -307.4],
      [-1329.2, -311],
    ],
    [
      [-1312, -306.4],
      [-1143.1, -260.9],
    ],
    [
      [-1312.8, -303],
      [-1144.3, -256.9],
    ],
    [
      [-1312, -306.4],
      [-1312.8, -303],
    ],
  ] as const)
    curb(g, y.lie, line, 0.5, 0.3, STONE);
  // A tree with purple leaves among the green ones.
  const [x, z] = [-1392, -326.4];
  const h = y.lie.height(x, z);
  g.cylinder(x, h - 0.3, z, 0.2, h + 2.2, 0.13, 7, rgb(0x5a4638));
  for (const [dx, dy, dz, r] of [
    [0, 3.6, 0, 2],
    [0.7, 4.9, 0.4, 1.6],
    [-0.7, 4.6, -0.5, 1.5],
    [0, 6, 0, 1.15],
  ] as const)
    clump(g, x + dx, h + dy, z + dz, r, rgb(0x6d3f42));
}

/** Two poles that lean on each other, with wires to the houses about. */
function poles(y: Yard, p: Spot, h: number): void {
  const WOOD = rgb(0x6b4a34);
  const g = y.solid;
  g.reset();
  g.beam([p.x, h - 0.5, p.z], [p.x + 0.25, h + 9.6, p.z + 0.1], 0.13, WOOD);
  g.beam([p.x + 1.3, h - 0.5, p.z + 0.4], [p.x + 0.35, h + 9, p.z + 0.12], 0.12, WOOD);
  g.beam([p.x - 0.7, h + 9, p.z - 0.3], [p.x + 1.1, h + 9, p.z + 0.4], 0.05, WOOD);
  for (const [x, t, z] of [
    [-1303, 13.5, -337.5],
    [-1300.6, 11, -342],
    [-1329, 12, -336.5],
    [-1277, 6.2, -315.5],
  ] as const) {
    const [x0, y0, z0] = [p.x + 0.25, h + 9.1, p.z + 0.1];
    const at = (k: number): P3 => [
      x0 + (x - x0) * k,
      y0 + (h + t - y0) * k - Math.sin(k * Math.PI) * 0.7,
      z0 + (z - z0) * k,
    ];
    for (let i = 0; i < 6; i++) rod(g, at(i / 6), at((i + 1) / 6), 0.018, DARK);
  }
  y.block(p.x + 0.4, p.z + 0.1, 0.8, 0.2, 0.3, h - 1, h + 9, false);
}

/** The medians by the petrol station have walls of stone too. */
function planters(y: Yard): void {
  for (const line of [
    [
      [-2559, -566.2],
      [-2440.4, -544.6],
      [-2440.6, -543.4],
      [-2500, -553.1],
      [-2559, -563.6],
    ],
    [
      [-2323.4, -536.6],
      [-2307.2, -533.8],
      [-2190, -512.3],
    ],
    [
      [-2323.4, -536.4],
      [-2316.6, -533.1],
      [-2205, -512.5],
    ],
    [
      [-2350.7, -581],
      [-2358, -540.6],
      [-2359.9, -540.2],
      [-2360, -546.1],
      [-2353.1, -588.4],
      [-2351, -588.4],
      [-2351.8, -581.4],
    ],
  ] as const)
    curb(y.solid, y.lie, line, 0.42, 0.3, STONE);
}

/** What stands by its number in the data, as a house. */
export const ODREDI: Partial<Record<number, Builder>> = {
  107: wash,
  108: unfinished,
  109: lottery,
  110: silbo,
};

export const PARTIZANSKA: readonly Monument[] = [
  { ...STATION, clear: [-15, -21.5, 16.5, 21.5], bare: true, build: station, detail: stationSigns },
  {
    x: -2453.5,
    z: -608.6,
    angle: 10.15 * deg,
    clear: [-5, -14.5, 5.4, 19.5],
    bare: true,
    build: (): void => {},
  },
  { x: -2397.4, z: -550.6, angle: 0.2, clear: [-2.4, -1.4, 2, 1.4], build: totem },
  { x: -2441.8, z: -556.4, angle: 100 * deg, clear: [-0.8, -0.8, 0.8, 0.8], build: warning },
  { x: -2400, z: -548, angle: 0, build: planters },
  {
    x: CX,
    z: CZ,
    angle: 0,
    clear: [-8.6, -9, 8.4, 9],
    bare: true,
    build: (): void => {},
    detail: silboSigns,
  },
  { x: -1294.6, z: -322.2, angle: 15 * deg, clear: [-2.2, -1.8, 2.2, 2.2], bare: true, build: petle },
  { x: -1284.4, z: -317.4, angle: 14.9 * deg, clear: [-8.6, -7, 8.6, 1.2], bare: true, build: painted },
  { x: -1298.4, z: -321.4, angle: 0, build: poles },
  { x: -1320.9, z: -306.4, angle: 15 * deg, clear: [-7.4, -2.9, 7.6, 2.9], build: refuge },
];
