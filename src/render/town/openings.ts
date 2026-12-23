/** Windows, doors, shopfronts and balconies. Local frame: +x along the facade, +y up, +z out. */
import { hash2, lerp, type Rng } from '../../core/math';
import {
  bar,
  ellipsoid,
  lathe,
  lens,
  moulding,
  roundBox,
  sheet,
  type Spot,
  steps,
  torus,
  unit3,
} from '../curves';
import { blend, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';
import {
  BLOOMS,
  FRAME,
  GLASS,
  GLASS_LIT,
  IRON,
  type Layers,
  LEAF,
  occlude,
  STONE,
  TERRACOTTA,
} from './palette';

const Z: P3 = [0, 0, 1];

/** Rounded-top opening: half width, sill, height where the curve starts, and rise of the curve. */
export interface Arch {
  x: number;
  w: number;
  y0: number;
  spring: number;
  rise: number;
}

const archTop = (a: Arch, x: number): number => {
  const q = Math.min(1, Math.abs(x - a.x) / a.w);
  return a.spring + a.rise * Math.sqrt(1 - q * q);
};

/** Fills an arched opening with a vertical gradient. */
function archFill(g: GeoBuilder, a: Arch, z: number, low: Rgb, high: Rgb, n = 6): void {
  sheet(
    g,
    2,
    n + 1,
    (i, j) => {
      const x = a.x - a.w * Math.cos((j / n) * Math.PI);
      return { p: [x, i ? archTop(a, x) : a.y0, z], n: Z };
    },
    (p) => (p[1] <= a.y0 + 1e-3 ? low : high),
  );
}

/** Outline of an arch from the left foot, over the top, to the right foot. */
function archPath(a: Arch, n = 8): { x: number; y: number; nx: number; ny: number }[] {
  const out = [{ x: a.x - a.w, y: a.y0, nx: -1, ny: 0 }];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI;
    const nx = -Math.cos(t) / a.w;
    const ny = Math.sin(t) / Math.max(a.rise, 0.02);
    const l = Math.hypot(nx, ny);
    out.push({
      x: a.x - Math.cos(t) * a.w,
      y: a.spring + Math.sin(t) * a.rise,
      nx: nx / l,
      ny: ny / l,
    });
  }
  out.push({ x: a.x + a.w, y: a.y0, nx: 1, ny: 0 });
  return out;
}

/** Moulded surround: the section is [away from the opening, out of the wall]. */
function casing(
  g: GeoBuilder,
  a: Arch,
  section: readonly (readonly [number, number])[],
  color: Rgb,
  n = 8,
): void {
  const path = archPath(a, n);
  const last = section.length - 1;
  sheet(
    g,
    path.length,
    section.length,
    (i, j) => {
      const s = path[i]!;
      const [o, h] = section[j]!;
      const [ao, ah] = section[Math.max(0, j - 1)]!;
      const [bo, bh] = section[Math.min(last, j + 1)]!;
      const dz = Math.max(0.05, Math.abs(bo - ao));
      const dn = (bh - ah) * (bo > ao ? -1 : 1);
      return { p: [s.x + s.nx * o, s.y + s.ny * o, h], n: unit3([s.nx * dn, s.ny * dn, dz]) };
    },
    color,
  );
}

export interface WindowStyle {
  /** Height of the curve over the window, 0.03 (nearly straight) to 0.46 (half round). */
  rise: number;
  shutter: Rgb;
  trim: Rgb;
}

/** How brightly a window is lit at night. Not everybody is in, and some only read by the bed. */
function litUp(g: GeoBuilder, x: number, y: number): number {
  const spot = Math.round(g.at.x * 10 + x * 37 + y * 101);
  const luck = hash2(spot, Math.round(g.at.z * 10), 77);
  return luck < 0.55 ? 0 : 0.35 + 0.6 * hash2(spot, Math.round(g.at.z * 10), 78);
}

export function window(layers: Layers, x: number, y: number, h: number, style: WindowStyle, rng: Rng): void {
  const g = layers.fine;
  const w = 0.46;
  const { rise, shutter } = style;
  const a: Arch = { x, w, y0: y, spring: y + h - rise, rise };
  const top = y + h;
  const closed = rng.chance(0.16);
  const lit = litUp(g, x, y);
  const ajar = !closed && rng.chance(0.25);

  // Far version: three flat panels.
  const flat = (x0: number, x1: number, low: number, high: number, at: number, c: Rgb, t = c): void =>
    layers.plain.quad([x0, low, at], [x1, low, at], [x1, high, at], [x0, high, at], c, t);
  flat(x - w - 0.12, x + w + 0.12, y - 0.13, top + 0.09, 0.05, style.trim);
  if (closed) flat(x - w, x + w, y, top, 0.1, shutter);
  else {
    // Glazing bars are too thin to draw from afar, so lift the glass colour a little instead.
    layers.plain.glow = lit;
    archFill(layers.plain, a, 0.1, blend(GLASS, FRAME, 0.14), blend(GLASS_LIT, FRAME, 0.1), 4);
    layers.plain.glow = 0;
    flat(x - w - 0.53, x - w - 0.07, y, top - rise * 0.5, 0.1, shade(shutter, 0.92));
    flat(x + w + 0.07, x + w + 0.53, y, top - rise * 0.5, 0.1, shade(shutter, 0.92));
  }

  casing(
    g,
    a,
    [
      [-0.012, 0.012],
      [0.012, 0.055],
      [0.1, 0.0],
    ],
    style.trim,
  );
  if (rise > 0.2) g.box(x - 0.055, top - 0.03, 0, x + 0.055, top + 0.17, 0.08, STONE);

  if (closed) {
    archFill(g, a, 0.03, shade(shutter, 0.9), shutter);
    g.box(x - 0.012, y, 0.03, x + 0.012, top - 0.01, 0.045, shade(shutter, 0.6));
    louvres(g, x - w + 0.05, x - 0.04, y, a.spring, 0.036, shutter);
    louvres(g, x + 0.04, x + w - 0.05, y, a.spring, 0.036, shutter);
  } else {
    g.glow = lit;
    archFill(g, a, 0.012, GLASS, GLASS_LIT);
    g.glow = 0;
    // Curtain, drawn back in a curve on each side.
    if (rng.chance(0.55)) {
      const cloth = rgb(rng.pick([0xf7eedd, 0xf3dcc6, 0xe6e3da]));
      for (const s of [-1, 1]) {
        sheet(
          g,
          5,
          2,
          (i, j) => {
            const t = i / 4;
            const open = lerp(0.62, 0.24, Math.sin(t * Math.PI * 0.5));
            const cx = x + s * w * (j ? 1 - open * 0.9 : 0.99);
            const cy = lerp(top - 0.06, y + 0.04, t);
            return { p: [cx, Math.min(cy, archTop(a, cx)), 0.016], n: Z };
          },
          (p) => shade(cloth, 0.72 + 0.2 * ((p[1] - y) / h)),
        );
      }
    }
    // Glazing bars.
    const my = lerp(y, a.spring, 0.6);
    const stick = (x0: number, y0: number, x1: number, y1: number): void =>
      g.quad([x0, y0, 0.03], [x1, y0, 0.03], [x1, y1, 0.03], [x0, y1, 0.03], FRAME);
    stick(x - 0.024, y, x + 0.024, top);
    stick(x - w, my, x + w, my + 0.042);
    if (rise > 0.2) stick(x - w, a.spring - 0.02, x + w, a.spring + 0.025);
    for (const s of [-1, 1]) leaf(g, a, s, shutter, ajar ? rng.range(0.25, 0.7) : 0.06);
  }

  // Sill with a rolled nose.
  moulding(
    g,
    [
      { p: [x - w - 0.15, y - 0.095, 0], n: Z },
      { p: [x + w + 0.15, y - 0.095, 0], n: Z },
    ],
    [
      [0, -0.065],
      [0.14, -0.045],
      [0.15, 0.03],
      [0, 0.055],
    ],
    style.trim,
  );
  if (!closed && rng.chance(0.3)) flowerBox(g, x, y - 0.04, w, 0.17, rng);
}

function louvres(g: GeoBuilder, x0: number, x1: number, y0: number, y1: number, z: number, c: Rgb): void {
  const n = 4;
  for (let k = 0; k < n; k++) {
    const y = lerp(y0, y1, (k + 0.35) / n);
    g.quad([x0, y, z], [x1, y, z], [x1, y + 0.05, z], [x0, y + 0.05, z], shade(c, 0.66), shade(c, 0.8));
  }
}

/** Open shutter leaf, its top following half of the window's curve. `swing` stands it off the wall. */
function leaf(g: GeoBuilder, a: Arch, s: number, color: Rgb, swing: number): void {
  const wide = 0.45;
  const c = Math.cos(swing);
  const d = Math.sin(swing);
  const hinge = a.x + s * (a.w + 0.075);
  const at = (t: number, y: number, z: number): P3 => [hinge + s * t * wide * c, y, 0.04 + t * wide * d + z];
  // The leaf was cut from the arch, so it is tallest at its free edge.
  const top = (t: number): number => a.spring + a.rise * Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)) + 0.02;
  const n = a.rise > 0.1 ? 4 : 1;
  const face: P3 = [-s * d, 0, c];
  const low = shade(color, 0.86);
  sheet(
    g,
    2,
    n + 1,
    (i, j) => ({ p: at(j / n, i ? top(j / n) : a.y0 - 0.03, 0.035), n: face }),
    (p) => (p[1] < a.y0 ? low : color),
  );
  // Edges.
  const edge = (t: number, n1: P3): void =>
    sheet(
      g,
      2,
      2,
      (i, j) => ({ p: at(t, i ? top(t) : a.y0 - 0.03, j ? 0.035 : 0), n: n1 }),
      shade(color, 0.75),
    );
  edge(1, [s, 0, 0]);
  edge(0, [-s, 0, 0]);
  sheet(
    g,
    2,
    n + 1,
    (i, j) => ({ p: at(j / n, top(j / n), i ? 0.035 : 0), n: [0, 1, 0] }),
    shade(color, 1.1),
  );
  for (let k = 0; k < 5; k++) {
    const y = lerp(a.y0, a.spring, (k + 0.4) / 5);
    const line = (t: number, dy: number): P3 => at(t, y + dy, 0.039);
    const p = [line(0.12, 0), line(0.88, 0), line(0.88, 0.05), line(0.12, 0.05)] as const;
    if (s > 0) g.quad(p[0], p[1], p[2], p[3], shade(color, 0.66), shade(color, 0.8));
    else g.quad(p[1], p[0], p[3], p[2], shade(color, 0.66), shade(color, 0.8));
  }
}

/** Terracotta trough, overflowing. */
export function flowerBox(g: GeoBuilder, x: number, y: number, w: number, z: number, rng: Rng): void {
  roundBox(g, x - w, y, z - 0.12, x + w, y + 0.17, z + 0.08, 0.04, TERRACOTTA, 1, 'front');
  g.box(x - w + 0.01, y + 0.02, z - 0.12, x + w - 0.01, y + 0.15, z + 0.04, TERRACOTTA);
  const bloom = rng.pick(BLOOMS);
  const mounds = Math.max(4, Math.round(w * 9));
  for (let i = 0; i < mounds; i++) {
    const r = rng.range(0.085, 0.12);
    const c = shade(LEAF, rng.range(0.8, 1.1));
    const trail = i % 3 === 1;
    ellipsoid(
      g,
      [x - w * 0.92 + ((i + 0.5) / mounds) * 1.84 * w, y + (trail ? 0.12 : 0.2), z + (trail ? 0.08 : -0.02)],
      [r * 1.15, r, r * 0.9],
      (p) => shade(c, 0.75 + 1.7 * Math.max(0, p[1] - y - 0.08)),
      7,
      4,
    );
  }
  // Blossom scattered over the leaves.
  const flowers = Math.round(w * 20);
  for (let i = 0; i < flowers; i++) {
    const r = rng.range(0.03, 0.046);
    const up = rng.range(0, 1);
    ellipsoid(
      g,
      [x + rng.range(-0.95, 0.95) * w, y + 0.16 + up * 0.16, z + 0.13 - up * 0.13],
      [r, r * 0.85, r],
      shade(bloom, rng.range(0.85, 1.25)),
      5,
      3,
    );
  }
}

/** Panelled door under a stone arch, with a lantern and worn round steps. */
export function door(layers: Layers, x: number, color: Rgb, rise: number): void {
  const w = 0.62;
  const h = 2.42;
  const a: Arch = { x, w, y0: 0, spring: h - rise, rise };
  const { fine: g, plain } = layers;
  plain.box(x - w - 0.16, 0, 0, x + w + 0.16, h + 0.16, 0.05, STONE, { base: occlude(STONE, 0.5) });
  archFill(plain, a, 0.07, shade(color, 0.8), color, 4);

  casing(
    g,
    a,
    [
      [-0.03, 0.0],
      [0.0, 0.09],
      [0.14, 0.09],
      [0.18, 0],
    ],
    STONE,
    10,
  );
  roundBox(g, x - 0.085, h - 0.04, 0.02, x + 0.085, h + 0.24, 0.15, 0.03, shade(STONE, 1.08), 1, 'front');
  archFill(g, a, 0.02, shade(color, 0.72), color, 8);
  g.box(x - 0.014, 0.02, 0.02, x + 0.014, h - rise * 0.05, 0.034, shade(color, 0.55));
  for (const s of [-1, 1]) {
    for (const [y0, y1] of [
      [0.22, 0.98],
      [1.14, a.spring - 0.06],
    ] as const) {
      const c = x + s * w * 0.5;
      roundBox(g, c - 0.19, y0, -0.02, c + 0.19, y1, 0.05, 0.028, shade(color, 1.22), 1, 'front');
    }
    lens(g, [x + s * 0.09, 1.06, 0.034], Z, 0.032, 0.035, rgb(0xd9b25f), 8, 2);
  }
  if (rise > 0.3) {
    // Fan light.
    const light: Arch = {
      ...a,
      w: w * 0.84,
      y0: a.spring + 0.05,
      spring: a.spring + 0.05,
      rise: rise * 0.76,
    };
    g.glow = 0.8;
    archFill(g, light, 0.036, GLASS_LIT, GLASS, 8);
    g.glow = 0;
    for (const t of [0.25, 0.5, 0.75]) {
      const c = Math.cos(t * Math.PI);
      const s = Math.sin(t * Math.PI);
      bar(
        g,
        [
          [x, light.y0, 0.04],
          [x + c * light.w, light.y0 + s * light.rise, 0.04],
        ],
        0.014,
        FRAME,
        4,
      );
    }
  }
  // Two rounded steps.
  for (const [r, y] of [
    [0.62, -0.02],
    [0.36, 0.09],
  ] as const) {
    const n = 8;
    const edge = (j: number, d: number): P3 => {
      const t = (j / n) * Math.PI;
      return [x - Math.cos(t) * (w + r * 0.55 + d), 0, Math.sin(t) ** 0.6 * (r + d)];
    };
    const layer = layers.shell;
    sheet(
      layer,
      3,
      n + 1,
      (i, j) => {
        const p = edge(j, i === 2 ? -0.03 : 0);
        const o = unit3([p[0] - x, 0, p[2] + 0.05]);
        return {
          p: [p[0], i === 0 ? -0.5 : i === 1 ? y - 0.02 : y, p[2]],
          n: i === 2 ? unit3([o[0], 1.4, o[2]]) : o,
        };
      },
      STONE,
    );
    sheet(
      layer,
      2,
      n + 1,
      (i, j) => {
        const p = edge(j, -0.03);
        return { p: [p[0], y, i ? p[2] : 0], n: [0, 1, 0] };
      },
      shade(STONE, 1.08),
    );
  }
  lantern(g, x + w + 0.42, 2.05, 0);
}

/** Wall lantern hanging from a scrolled iron bracket. */
export function lantern(g: GeoBuilder, x: number, y: number, z: number, size = 1): void {
  const k = size;
  lens(g, [x, y + 0.3 * k, z + 0.005], Z, 0.05 * k, 0.02, IRON, 8, 1);
  bar(
    g,
    steps(0, 1, 7).map((t): P3 => {
      const a = Math.PI * (1.02 - 1.12 * t);
      return [x, y + (0.3 + 0.13 * Math.sin(a) * 1.1) * k, z + (0.16 + 0.16 * Math.cos(a)) * k];
    }),
    0.013 * k,
    IRON,
    5,
  );
  const c: P3 = [x, y - 0.02 * k, z + 0.315 * k];
  const s = (r: number, h: number): [number, number] => [r * k, h * k];
  lathe(
    g,
    c,
    [0, 1, 0],
    [s(0.0, 0.29), s(0.03, 0.27), s(0.035, 0.24), s(0.12, 0.17), s(0.125, 0.155)].reverse(),
    8,
    IRON,
  );
  lathe(g, c, [0, 1, 0], [s(0.05, -0.08), s(0.075, -0.04), s(0.1, 0.06), s(0.1, 0.155)], 8, rgb(0xffe8b8));
  lathe(g, c, [0, 1, 0], [s(0, -0.13), s(0.03, -0.11), s(0.058, -0.08), s(0.05, -0.07)], 8, IRON);
}

/** Shop window with rounded top corners under a bullnose awning. */
export function shopFront(layers: Layers, x: number, w: number, awning: readonly [Rgb, Rgb], rng: Rng): void {
  const { shell, fine: g, plain } = layers;
  const h = 2.42;
  const [cloth, pale] = awning;
  const a: Arch = { x, w, y0: 0.5, spring: h - 0.32, rise: 0.32 };
  plain.quad(
    [x - w - 0.1, 0, 0.02],
    [x + w + 0.1, 0, 0.02],
    [x + w + 0.1, 2.5, 0.02],
    [x - w - 0.1, 2.5, 0.02],
    occlude(cloth, 0.5),
    cloth,
  );
  plain.glow = 0.75;
  archFill(plain, a, 0.05, shade(GLASS, 0.8), GLASS_LIT, 4);
  plain.glow = 0;

  casing(
    g,
    { ...a, y0: 0 },
    [
      [-0.05, 0.02],
      [-0.02, 0.07],
      [0.05, 0.085],
      [0.1, 0.06],
      [0.11, 0],
    ],
    cloth,
    10,
  );
  g.glow = 0.75;
  archFill(g, a, 0.022, shade(GLASS, 0.75), GLASS_LIT, 10);
  g.glow = 0;
  // Panelled stall riser and slim mullions.
  g.quad(
    [x - w, 0, 0.03],
    [x + w, 0, 0.03],
    [x + w, 0.5, 0.03],
    [x - w, 0.5, 0.03],
    occlude(cloth, 0.6),
    cloth,
  );
  const panels = Math.max(2, Math.round(w * 2));
  for (let i = 0; i < panels; i++) {
    const c = x - w + ((i + 0.5) / panels) * 2 * w;
    roundBox(
      g,
      c - w / panels + 0.05,
      0.1,
      0.01,
      c + w / panels - 0.05,
      0.42,
      0.055,
      0.02,
      shade(cloth, 1.12),
      1,
      'front',
    );
  }
  for (const t of [-0.34, 0.34]) {
    const c = x + t * w;
    bar(
      g,
      [
        [c, 0.5, 0.035],
        [c, archTop(a, c), 0.035],
      ],
      0.018,
      FRAME,
      5,
    );
  }
  bar(
    g,
    [
      [x - w, a.spring - 0.1, 0.034],
      [x + w, a.spring - 0.1, 0.034],
    ],
    0.015,
    FRAME,
    5,
  );
  // Goods on display.
  const goods = [0xe2583a, 0xf0a83c, 0xb8c04e, 0xf3dcc6, 0x8c5a3c, 0xd9476a];
  for (let i = 0; i < Math.round(w * 5); i++) {
    const r = rng.range(0.05, 0.095);
    const c = shade(rgb(rng.pick(goods)), 0.72);
    lens(g, [x + rng.range(-w + 0.12, w - 0.12), 0.56 + r + (i % 2) * 0.17, 0.024], Z, r, 0.02, c, 7, 1);
  }

  // Awning: quarter-round striped cloth, scalloped along the front.
  const n = Math.max(5, Math.round(w * 6.5) | 1);
  const W = w + 0.17;
  const out = 1.12;
  const profile = (t: number): Spot => {
    const k = t * (Math.PI / 2);
    return {
      p: [0, 2.3 + 0.52 * Math.cos(k) ** 0.9, out * Math.sin(k)],
      n: unit3([0, Math.cos(k) * 1.1 + 0.25, Math.sin(k)]),
    };
  };
  for (let i = 0; i < n; i++) {
    const c = i % 2 ? pale : cloth;
    const x0 = x - W + (i / n) * 2 * W;
    const x1 = x - W + ((i + 1) / n) * 2 * W;
    const under = shade(c, 0.6);
    sheet(
      shell,
      5,
      2,
      (r, j) => {
        const s = profile(r / 4);
        return { p: [j ? x1 : x0, s.p[1], s.p[2]], n: s.n };
      },
      c,
    );
    sheet(
      shell,
      3,
      2,
      (r, j) => {
        const s = profile(r / 2);
        return { p: [j ? x1 : x0, s.p[1] - 0.012, s.p[2] - 0.012], n: [0, -s.n[1], -s.n[2]] };
      },
      under,
    );
    for (const [layer, m] of [
      [g, 6],
      [plain, 1],
    ] as const) {
      for (const f of [1, -1]) {
        sheet(
          layer,
          2,
          m + 1,
          (r, j) => {
            const t = j / m;
            const drop = m === 1 ? 0.18 : 0.09 + 0.13 * Math.sin(t * Math.PI);
            return { p: [lerp(x0, x1, t), r ? 2.3 - drop : 2.302, out - (f < 0 ? 0.004 : 0)], n: [0, 0, f] };
          },
          f > 0 ? c : under,
        );
      }
    }
  }
  // Curved cheeks of the awning frame.
  for (const s of [-1, 1]) {
    bar(
      g,
      steps(0, 1, 6).map((t) => {
        const q = profile(t).p;
        return [x + s * W, q[1], q[2]];
      }),
      0.016,
      IRON,
      5,
    );
    bar(
      g,
      [
        [x + s * W, 2.3, 0.02],
        [x + s * W, 2.3, out],
      ],
      0.012,
      IRON,
      4,
    );
  }
}

/** Bowed stone balcony on scrolled brackets, with bellied ironwork. */
export function balcony(layers: Layers, x: number, y: number, w: number, rng: Rng): void {
  const { shell, fine: g, plain } = layers;
  const n = 10;
  const deep = 0.82;
  /** Plan of the front edge: straight sides melting into a bow. */
  const edge = (t: number, grow = 0): { p: P3; n: P3 } => {
    const a = Math.PI * t;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const e = 0.55;
    return {
      p: [x - Math.sign(c) * Math.abs(c) ** e * (w + grow), 0, s ** e * (deep + grow)],
      n: unit3([-Math.sign(c) * Math.abs(c) ** (2 - e) * 0.8, 0, s ** (2 - e)]),
    };
  };
  const rim = Array.from({ length: n + 1 }, (_, i) => edge(i / n));
  moulding(
    shell,
    rim.map((s) => ({ p: [s.p[0], y - 0.08, s.p[2]], n: s.n })),
    [
      [-0.12, -0.075],
      [-0.03, -0.06],
      [0, -0.02],
      [0.02, 0.03],
      [0.015, 0.065],
      [-0.01, 0.08],
    ],
    STONE,
  );
  for (const up of [1, -1]) {
    sheet(
      shell,
      2,
      n + 1,
      (i, j) => {
        const p = rim[j]!.p;
        return { p: [p[0], y + (up > 0 ? 0 : -0.15), i ? p[2] : 0], n: [0, up, 0] };
      },
      up > 0 ? STONE : shade(STONE, 0.72),
    );
  }
  for (const s of [-1, 1]) {
    // Scrolled bracket: an S-shaped fin.
    const bx = x + s * w * 0.68;
    for (const f of [-1, 1]) {
      sheet(
        shell,
        6,
        2,
        (i, j) => {
          const t = i / 5;
          return {
            p: [bx + f * 0.065, j ? y - 0.15 : y - 0.15 - 0.42 * (1 - t) ** 1.6 - 0.02, t * deep * 0.72],
            n: [f, 0, 0],
          };
        },
        shade(STONE, 0.95),
      );
    }
    sheet(
      shell,
      6,
      2,
      (i, j) => {
        const t = i / 5;
        return {
          p: [bx + (j ? 0.065 : -0.065), y - 0.17 - 0.42 * (1 - t) ** 1.6, t * deep * 0.72],
          n: unit3([0, -0.6, 0.8]),
        };
      },
      shade(STONE, 0.82),
    );
  }
  // Rails.
  const ring = (h: number, grow = -0.05): P3[] =>
    Array.from({ length: 15 }, (_, i) => {
      const p = edge(i / 14, grow).p;
      return [p[0], y + h, p[2]];
    });
  bar(shell, ring(0.9), 0.024, IRON, 5);
  bar(g, ring(0.1), 0.012, IRON, 4);
  const posts = Math.round(w * 12);
  for (let i = 0; i <= posts; i++) {
    const s = edge(lerp(0.03, 0.97, i / posts), -0.05);
    // Bellied pickets.
    bar(
      g,
      [0, 0.28, 0.56, 0.9].map((h): P3 => {
        const b = 0.075 * Math.sin(Math.PI * Math.min(1, h / 0.72)) * (h < 0.72 ? 1 : 0);
        return [s.p[0] + s.n[0] * b, y + h, s.p[2] + s.n[2] * b];
      }),
      0.0085,
      IRON,
      3,
    );
  }
  for (let i = 0; i <= 8; i++) {
    const p = edge(lerp(0.04, 0.96, i / 8), -0.05).p;
    plain.box(p[0] - 0.02, y, p[2] - 0.02, p[0] + 0.02, y + 0.88, p[2] + 0.02, IRON);
  }
  if (rng.chance(0.75)) flowerBox(g, x, y + 0.02, w * 0.55, deep * 0.72, rng);
  if (rng.chance(0.5)) {
    const px = x + (rng.chance(0.5) ? 1 : -1) * w * 0.72;
    pot(g, px, y, 0.3, 0.7, rng);
  }
}

/** Terracotta pot with a round bush or a spray of leaves. */
export function pot(g: GeoBuilder, x: number, y: number, z: number, k: number, rng: Rng): void {
  const c = rgb(0xc7683f);
  lathe(
    g,
    [x, y, z],
    [0, 1, 0],
    (
      [
        [0.15, 0],
        [0.24, 0.22],
        [0.235, 0.41],
        [0.235, 0.41],
        [0.28, 0.43],
        [0.27, 0.49],
        [0.22, 0.45],
      ] as const
    ).map(([r, h]) => [r * k, h * k] as const),
    12,
    c,
  );
  const leaf = shade(LEAF, rng.range(0.85, 1.15));
  const bloom = rng.pick(BLOOMS);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    const r = i ? 0.15 * k : 0;
    const q = rng.range(0.13, 0.18) * k;
    ellipsoid(
      g,
      [x + Math.cos(a) * r, y + (0.62 + (i ? rng.range(-0.08, 0.1) : 0.12)) * k, z + Math.sin(a) * r],
      [q, q, q],
      i % 3 === 2 ? bloom : (p) => shade(leaf, 0.75 + 0.6 * Math.min(1, Math.max(0, (p[1] - y) / k - 0.45))),
      6,
      4,
    );
  }
}

/** Painted disc hanging from a curled bracket. Returns nothing; the picture is a decal. */
export function hangingSign(g: GeoBuilder, x: number, y: number, c: Rgb): void {
  bar(
    g,
    steps(0, 1, 9).map((t): P3 => {
      const curl = t > 0.75 ? (t - 0.75) * 4 : 0;
      return [x, y + 0.42 + 0.05 * Math.sin(t * Math.PI) - 0.09 * curl * curl * 0.4, 0.92 * t - 0.03 * curl];
    }),
    0.017,
    IRON,
    5,
  );
  bar(
    g,
    steps(0, 1, 6).map((t): P3 => [x, y + 0.05 + 0.36 * t ** 0.6, 0.02 + 0.5 * t ** 1.7]),
    0.012,
    IRON,
    5,
  );
  for (const dz of [-0.16, 0.16]) {
    bar(
      g,
      [
        [x, y + 0.44, 0.56 + dz],
        [x, y + 0.27, 0.56 + dz],
      ],
      0.006,
      IRON,
      4,
    );
  }
  torus(g, [x, y, 0.56], [1, 0, 0], 0.32, 0.024, shade(c, 0.7), 18, 4);
  for (const f of [1, -1]) lens(g, [x + f * 0.01, y, 0.56], [f, 0, 0], 0.31, 0.008, c, 20, 1);
}
