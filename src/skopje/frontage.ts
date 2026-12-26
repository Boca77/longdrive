/** The big houses round Macedonia Square: the officers' house, the telephone company, the bank, and the City Gallery. */
import { BLANK, SHOPS } from '../render/city/facade';
import { frame, type GeoBuilder, type P3, rgb, shade } from '../render/geo';
import { foreign } from './classical';
import {
  balusters,
  type Builder,
  columns,
  cornice,
  mass,
  onWalls,
  round,
  type Spot,
  within,
} from './masonry';
import type { Plot, Yard } from './raise';
import { signOn } from './signs';
import { inSquare, ofSquare, SQUARE } from './terrace';
import type { Rings } from './tile';

const PLASTER = rgb(0xe6dbc6);
const TRIM = rgb(0xf3ecdd);
const PANE = rgb(0x4f6272);
const SLATE = rgb(0x6f7682);
const GRANITE = rgb(0x4a4a4d);
const ALLOY = rgb(0xb7bcc0);
const MAGENTA = rgb(0xd6177a);
const BANK = rgb(0x1f4fa3);

/** A window in the frame of its wall, with what may stand over it. */
function pane(
  g: GeoBuilder,
  u: number,
  y: number,
  w: number,
  h: number,
  top: 'flat' | 'arch' | 'gable' = 'flat',
): void {
  const half = w / 2;
  g.box(u - half - 0.14, y - 0.16, 0, u + half + 0.14, y + h + 0.12, 0.07, TRIM, { bottom: true });
  g.quad([u - half, y, 0.09], [u + half, y, 0.09], [u + half, y + h, 0.09], [u - half, y + h, 0.09], PANE);
  const n = Math.max(2, Math.round(w / 0.7));
  for (let i = 1; i < n; i++) {
    const m = u - half + (w * i) / n;
    g.quad([m - 0.04, y, 0.11], [m + 0.04, y, 0.11], [m + 0.04, y + h, 0.11], [m - 0.04, y + h, 0.11], TRIM);
  }
  g.box(u - half - 0.24, y - 0.26, 0, u + half + 0.24, y - 0.12, 0.24, TRIM, { bottom: true });
  if (top === 'gable') {
    g.box(u - half - 0.35, y + h + 0.2, 0, u + half + 0.35, y + h + 0.36, 0.36, TRIM, { bottom: true });
    const [a, b, c]: P3[] = [
      [u - half - 0.35, y + h + 0.36, 0.34],
      [u + half + 0.35, y + h + 0.36, 0.34],
      [u, y + h + 0.36 + w * 0.32, 0.34],
    ] as [P3, P3, P3];
    g.tri(a!, b!, c!, shade(TRIM, 0.95));
    g.quad(b!, [b![0], b![1], 0], [u, c![1], 0], c!, TRIM);
    g.quad([a![0], a![1], 0], a!, c!, [u, c![1], 0], TRIM);
  }
  if (top !== 'arch') return;
  const k = 8;
  for (let i = 0; i < k; i++) {
    const [s, t] = [(i / k) * Math.PI, ((i + 1) / k) * Math.PI];
    const at = (q: number, r: number, d: number): P3 => [u + Math.cos(q) * r, y + h + Math.sin(q) * r, d];
    g.tri([u, y + h, 0.09], at(s, half, 0.09), at(t, half, 0.09), PANE);
    g.quad(at(s, half, 0.1), at(s, half + 0.2, 0.1), at(t, half + 0.2, 0.1), at(t, half, 0.1), TRIM);
  }
}

/** Arches that rest on columns before a wall, from one end of it to the other. */
function giants(g: GeoBuilder, l: number, n: number, y0: number, spring: number, out: number): void {
  const w = l / n;
  for (let i = 0; i <= n; i++) columns(g, -l / 2 + i * w, -l / 2 + i * w, out, 1, y0, spring, 0.42, TRIM);
  const r = w / 2 - 0.35;
  for (let i = 0; i < n; i++) {
    const m = -l / 2 + (i + 0.5) * w;
    for (let k = 0; k < 10; k++) {
      const [s, t] = [(k / 10) * Math.PI, ((k + 1) / 10) * Math.PI];
      const at = (q: number, e: number, d: number): P3 => [m + Math.cos(q) * e, spring + Math.sin(q) * e, d];
      g.quad(
        at(s, r, out + 0.3),
        at(s, r + 0.4, out + 0.3),
        at(t, r + 0.4, out + 0.3),
        at(t, r, out + 0.3),
        TRIM,
      );
      g.quad(at(t, r, out + 0.3), at(t, r, 0), at(s, r, 0), at(s, r, out + 0.3), shade(TRIM, 0.85));
      g.quad(
        at(s, r + 0.4, out + 0.3),
        at(s, r + 0.4, 0),
        at(t, r + 0.4, 0),
        at(t, r + 0.4, out + 0.3),
        TRIM,
      );
    }
  }
}

/** Where the officers' house bends towards the bridge it is round. */
const DRUM = { a: -36.7, v: 63.3, r: 12.2 };
const BASE = 5.2;
const STOREY = 3.35;
const TOP = 22.6;

/**
 * The officers' house, which fell in the earthquake of 1963 and is up again: cream plaster, a floor of round windows
 * below a balcony, and giant columns that carry arches. At its corner stand a drum, a round temple, and a tower.
 */
export const officers: Builder = (y, p) => {
  const y0 = p.high;
  y.stop(p, y0 + TOP);
  mass(y, p.rings, p.low - 0.6, y0 + TOP - (p.house.mark === 90 ? 1.2 : 0), PLASTER, {
    rim: 0.9,
    ledge: TRIM,
    roof: rgb(0xa39b8f),
  });
  cornice(y, p.rings, y0 + BASE - 0.3, 0.35, 0.45, TRIM);
  cornice(y, p.rings, y0 + TOP - 1.4, 0.5, 0.75, TRIM);
  const [cx, cz] = ofSquare(DRUM.a, DRUM.v);
  onWalls(y, p.rings, 3.2, (g, l) => {
    // Behind the drum there is no wall to be seen.
    if (p.house.mark === 90 && Math.hypot(g.at.x - cx, g.at.z - cz) < DRUM.r + 1.5) return;
    const grand = l > 26;
    const n = Math.max(1, Math.round(l / (grand ? 5.6 : 4)));
    const w = l / n;
    for (let i = 0; i < n; i++) {
      const u = -l / 2 + (i + 0.5) * w;
      pane(g, u, y0 + 0.9, 1.5, 1.9, 'arch');
      for (let f = 0; f < 4; f++) {
        const h = y0 + BASE + 0.75 + f * STOREY;
        if (grand && f === 3) pane(g, u, h, 2.4, 1.1, 'arch');
        else
          for (const e of w > 3.4 ? [-0.75, 0.75] : [0])
            pane(g, u + e, h, 1, 1.75, f === 1 ? 'gable' : 'flat');
      }
    }
    if (grand) giants(g, l, n, y0 + BASE, y0 + BASE + 3 * STOREY + 0.5, 1);
    // Courses of the ground floor.
    for (let k = 1; k < 6; k++)
      g.box(-l / 2, y0 + k * 0.8, 0, l / 2, y0 + k * 0.8 + 0.06, 0.02, shade(PLASTER, 0.82), {
        bottom: true,
      });
  });
  if (p.house.mark === 90) corner(y, y0);
};

function corner(y: Yard, y0: number): void {
  const [x, z] = ofSquare(DRUM.a, DRUM.v);
  const s: Spot = { x, z, angle: SQUARE.angle };
  const { r } = DRUM;
  const g = y.solid;
  const foot = y0 - 0.8;
  mass(y, round(s, 0, 0, r + 0.8, 48), foot, y0 + BASE, PLASTER, { rim: 0, roof: TRIM });
  mass(y, round(s, 0, 0, r, 48), y0 + BASE, y0 + TOP, PLASTER, { rim: 0.2, ledge: TRIM, roof: TRIM });
  g.cylinder(x, y0 + TOP - 0.9, z, r + 0.1, y0 + TOP - 0.3, r + 0.75, 48, TRIM, { cap: false });
  g.cylinder(x, y0 + TOP - 0.3, z, r + 0.75, y0 + TOP + 0.15, r + 0.75, 48, TRIM);
  g.cylinder(x, y0 + BASE - 0.4, z, r + 0.85, y0 + BASE, r + 1.15, 48, TRIM);
  const n = 14;
  const on = (i: number, out: number): void => {
    const t = SQUARE.angle + (i / n) * Math.PI * 2;
    g.at = frame(x + Math.cos(t) * out, 0, z + Math.sin(t) * out, t - Math.PI / 2);
  };
  for (let i = 0; i < n; i++) {
    on(i, r + 0.82);
    pane(g, 0, y0 + 0.9, 1.7, 2, 'arch');
    balusters(g, -2.85, 2.85, 0.1, y0 + BASE, TRIM);
    on(i, r + 0.01);
    pane(g, 0, y0 + BASE + 0.5, 2.3, 1.9);
    pane(g, 0, y0 + BASE + 3.6, 2.3, 2, 'gable');
    for (const f of [2, 3]) for (const e of [-0.8, 0.8]) pane(g, e, y0 + BASE + 0.9 + f * STOREY, 0.85, 1.6);
    pane(g, 0, y0 + BASE + 13.8, 2.6, 0.7, 'arch');
    on(i + 0.5, r + 0.25);
    columns(g, 0, 0, 0, 1, y0 + BASE, y0 + BASE + 13.6, 0.42, TRIM);
    // The arches over the columns.
    on(i, r + 0.02);
    const w = r * Math.sin(Math.PI / n) - 0.2;
    for (let k = 0; k < 8; k++) {
      const [a, b] = [(k / 8) * Math.PI, ((k + 1) / 8) * Math.PI];
      const at = (q: number, e: number): P3 => [Math.cos(q) * e, y0 + BASE + 13.6 + Math.sin(q) * e, 0.3];
      g.quad(at(a, w - 0.4), at(a, w), at(b, w), at(b, w - 0.4), TRIM);
    }
  }
  g.reset();
  // The round temple on top.
  const h = y0 + TOP;
  mass(y, round(s, 0, 0, 7.6, 32), h, h + 6, PLASTER, { rim: 0, roof: TRIM });
  for (let i = 0; i < 14; i++) {
    on(i, 7.61);
    pane(g, 0, h + 1.2, 1.3, 2.4, 'arch');
    on(i + 0.5, 8.7);
    columns(g, 0, 0, 0, 1, h, h + 5.3, 0.33, TRIM);
  }
  g.reset();
  g.cylinder(x, h + 5.3, z, 9.1, h + 6.1, 9.4, 40, TRIM);
  for (let i = 0; i < 18; i++) {
    const t = (i / 18) * Math.PI * 2;
    g.at = frame(x + Math.cos(t) * 9, 0, z + Math.sin(t) * 9, t - Math.PI / 2);
    balusters(g, -1.5, 1.5, 0, h + 6.1, TRIM);
  }
  g.reset();
  // And the tower on that, with a pair of windows to each side.
  const t = h + 6;
  within(y, s, t, (g) => {
    g.box(-5.2, 0, -5.2, 5.2, 10.6, 5.2, PLASTER);
    g.box(-5.5, 10.6, -5.5, 5.5, 11.1, 5.5, TRIM, { bottom: true });
    g.box(-6, 11.1, -6, 6, 11.6, 6, TRIM, { bottom: true, top: rgb(0xa39b8f) });
    for (const k of [-1, 1]) {
      balusters(g, -5.8, 5.8, k * 5.7, 11.6, TRIM);
      g.box(k * 5.7 - 0.15, 11.6, -5.8, k * 5.7 + 0.15, 12.5, 5.8, TRIM);
    }
    g.cylinder(0, 11.6, 0, 0.09, 17, 0.03, 6, ALLOY, { cap: false });
  });
  for (let i = 0; i < 4; i++) {
    const a = SQUARE.angle + (i * Math.PI) / 2;
    g.at = frame(x + Math.cos(a) * 5.21, 0, z + Math.sin(a) * 5.21, a - Math.PI / 2);
    for (const e of [-0.75, 0.75]) pane(g, e, t + 2.6, 1.05, 2.6, 'arch');
    pane(g, 0, t + 6.4, 0.6, 0.1, 'arch');
  }
  g.reset();
  y.block(x, z, 8.6, 8.6, SQUARE.angle, h - 1, h + 6);
  y.block(x, z, 5.2, 5.2, SQUARE.angle, h, t + 11.6);
}

/** The telephone company by the river: a drum of dark glass, fins of granite to the square, and a crown of alloy. */
export const telephones: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const g0 = p.high;
  const top = p.top + 3;
  const waist = g0 + (top - g0) * 0.68;
  y.stop(p, top);
  y.round(p.rings, y0, g0 + 7.5, 0, 2, 3, 5, shade(SLATE, 0.7));
  y.round(p.rings, g0 + 7.5, waist, 0, 5, 0, 5, rgb(0x3c464f));
  y.round(p.rings, waist, waist + 2.6, 0, 1, BLANK, 5, SLATE);
  y.round(p.rings, waist + 2.6, top, 0, 2, 3, 5, ALLOY);
  y.round(p.rings, top, top + 0.7, 0, 1, BLANK, 5, shade(ALLOY, 1.1));
  y.cap(p.rings, top + 0.5, rgb(0xd5d9dc));
  for (const [h, c] of [
    [g0 + 3.6, SLATE],
    [g0 + 7.2, SLATE],
    [waist - 0.3, shade(SLATE, 0.8)],
    [waist + 2.4, ALLOY],
    [top - 0.2, shade(ALLOY, 1.1)],
  ] as const)
    cornice(y, p.rings, h, 0.45, 0.55, c);
  const [vx, vz] = [-Math.sin(SQUARE.angle), Math.cos(SQUARE.angle)];
  onWalls(y, p.rings, 1.5, (g, l) => {
    // Which way the wall looks: out along v of its own frame.
    const out = -g.at.sin * vx + g.at.cos * vz;
    if (out > 0.45) {
      const n = Math.max(1, Math.round(l / 2.3));
      for (let i = 0; i <= n; i++) {
        const u = -l / 2 + (l * i) / n;
        g.box(u - 0.28, g0 + 7.6, 0, u + 0.28, waist - 0.6, 1.25, GRANITE);
      }
      g.box(-l / 2, waist - 0.7, 0, l / 2, waist - 0.3, 1.3, GRANITE, { bottom: true });
    }
    if (l > 5)
      for (let u = -l / 2 + 1; u < l / 2 - 3; u += 6.5)
        g.box(u, g0 + 0.4, 0, u + 2.6, g0 + 3, 0.12, shade(MAGENTA, 0.9), { bottom: true });
  });
  const [x, z] = ofSquare(-33.6, -47.2);
  const face = { x, y: g0 + 8.2, z, angle: SQUARE.angle + 0.5, out: 1.6 };
  signOn(y.solid, face, 'T', 4, 4, MAGENTA);
};

/** The part of an outline on one side of a line across the square. */
function cut(rings: Rings, at: number, side: 1 | -1): Rings {
  const r = rings[0]!;
  const out: number[] = [];
  const n = r.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [p, q] = [inSquare(r[i * 2]!, r[i * 2 + 1]!), inSquare(r[j * 2]!, r[j * 2 + 1]!)];
    const [d, e] = [(p[0] - at) * side, (q[0] - at) * side];
    if (d >= 0) out.push(r[i * 2]!, r[i * 2 + 1]!);
    if (d >= 0 !== e >= 0) out.push(...ofSquare(at, p[1] + ((q[1] - p[1]) * d) / (d - e)));
  }
  return [new Float32Array(out)];
}

/**
 * Two houses that stand wall to wall along the square: a bank with long rows of windows and a blue board over its
 * round corner, and the City Gallery, a shop of many floors behind arches and pillars the colour of skin.
 */
export const bankAndGallery: Builder = (y, p) => {
  const [bank, shops] = [cut(p.rings, 9, -1), cut(p.rings, 9, 1)];
  foreign(rgb(0xe6cdbd), 1, 4, false)(y, { ...p, rings: shops } satisfies Plot);
  const y0 = p.low - 0.5;
  const g0 = p.high;
  const top = p.top - 1.5;
  const wall = rgb(0xc9c7c2);
  y.round(bank, y0, g0 + 4.4, 0, 1, SHOPS, 7, shade(wall, 0.85));
  y.round(bank, g0 + 4.4, g0 + 9.6, 0, 2, 0, 7, shade(wall, 0.92));
  y.round(bank, g0 + 9.6, top, 0, 3, 3, 7, wall);
  y.round(bank, top, top + 0.7, 0, 1, BLANK, 7, wall);
  y.cap(bank, top + 0.5, rgb(0x9b9994));
  for (const h of [g0 + 4.2, g0 + 9.4, top]) cornice(y, bank, h, 0.4, 0.6, shade(wall, 1.05));
  let best: [number, () => void] = [0, () => undefined];
  onWalls(y, bank, 1, (g, l) => {
    const [a, v] = inSquare(g.at.x, g.at.z);
    if (a > 8.5 || v < -76) return;
    const { x, z, cos, sin } = g.at;
    // Wide boards of blue on the edge of the roof, all round the corner.
    g.box(-l / 2 - 0.1, top + 0.8, -0.35, l / 2 + 0.1, top + 3.9, 0.25, BANK, { bottom: true });
    if (l > best[0]) best = [l, () => letters(y, x, top + 1.1, z, Math.atan2(sin, cos), l)];
  });
  best[1]();
  const [x, z] = ofSquare(22, -41);
  for (const [a, text, c, h] of [
    [28, 'COCA-COLA', rgb(0xd8232a), 3],
    [15, 'HUAWEI', rgb(0xd8232a), 2.4],
  ] as const) {
    const [sx, sz] = ofSquare(a, -42.2);
    signOn(y.solid, { x: sx, y: p.top + 1.6, z: sz, angle: SQUARE.angle, out: 0.2 }, text, 11, h, c);
  }
  signOn(
    y.solid,
    { x, y: g0 + 5.2, z, angle: SQUARE.angle, out: 0.9 },
    'CITY GALLERY',
    14,
    2.2,
    rgb(0x6b4a2c),
  );
};

function letters(y: Yard, x: number, h: number, z: number, angle: number, l: number): void {
  signOn(y.solid, { x, y: h, z, angle, out: 0.32 }, 'HALKBANK', Math.min(l * 0.8, 20), 2.8, TRIM);
}
