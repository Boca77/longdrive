/** Walls with rounded corners, cornices, and roofs of barrel tiles. Building frame, front at +z. */
import { clamp, hash2, lerp, type Rng } from '../../core/math';
import type { Building } from '../../world/town';
import { add3, bar, ellipsoid, lathe, moulding, sheet, type Spot, steps, unit3 } from '../curves';
import { blend, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';
import { EAVE, FRAME, IRON, type Layers, LEAF, occlude, STONE, TERRACOTTA } from './palette';

/** Corner radii: front left, front right, back right, back left. */
export type Corners = readonly [number, number, number, number];

/** Walls go front, right, back, left. */
const OUT: readonly P3[] = [
  [0, 0, 1],
  [1, 0, 0],
  [0, 0, -1],
  [-1, 0, 0],
];

/** Points along one corner, from the wall before it to the wall after it. `corner` 0 is front left. */
function corner(hw: number, hd: number, i: number, r: number, grow: number, n: number): Spot[] {
  const cx = (i === 1 || i === 2 ? 1 : -1) * hw;
  const cz = (i < 2 ? 1 : -1) * hd;
  const a = OUT[(i + 3) % 4]!;
  const b = OUT[i]!;
  if (r <= 0) {
    const p: P3 = [cx + (a[0] + b[0]) * grow, 0, cz + (a[2] + b[2]) * grow];
    return [
      { p, n: a },
      { p, n: b },
    ];
  }
  const m: P3 = [cx - (a[0] + b[0]) * r, 0, cz - (a[2] + b[2]) * r];
  return Array.from({ length: n + 1 }, (_, k) => {
    const t = (k / n) * (Math.PI / 2);
    const o = add3([a[0] * Math.cos(t), 0, a[2] * Math.cos(t)], b, Math.sin(t));
    return { p: add3(m, o, r + grow), n: o };
  });
}

/** Closed outline of a footprint, optionally pushed outwards. */
function outline(hw: number, hd: number, r: Corners, grow = 0, n = 5): Spot[] {
  const out: Spot[] = [];
  for (let i = 0; i < 4; i++) out.push(...corner(hw, hd, i, r[i]!, grow, n));
  out.push(out[0]!);
  return out;
}

/** Continuous stretches of outline along the walls that can be seen. */
export function runs(b: Building, r: Corners, grow = 0, n = 5): Spot[][] {
  const seen = [true, b.open.right, b.open.back, b.open.left];
  if (seen.every(Boolean)) return [outline(b.width / 2, b.depth / 2, r, grow, n)];
  const out: Spot[][] = [];
  for (let i = 0; i < 4; i++) {
    if (!seen[i] || seen[(i + 3) % 4]) continue;
    const first = corner(b.width / 2, b.depth / 2, i, 0, 0, 1)[1]!;
    const run: Spot[] = [{ p: add3(first.p, OUT[i]!, grow), n: OUT[i]! }];
    let k = i;
    while (seen[(k + 1) % 4]) {
      k = (k + 1) % 4;
      run.push(...corner(b.width / 2, b.depth / 2, k, r[k]!, grow, n));
    }
    const last = corner(b.width / 2, b.depth / 2, (k + 1) % 4, 0, 0, 1)[0]!;
    run.push({ p: add3(last.p, OUT[k]!, grow), n: OUT[k]! });
    out.push(run);
  }
  return out;
}

const raise = (path: readonly Spot[], y: number): Spot[] =>
  path.map((s) => ({ p: [s.p[0], y, s.p[2]], n: s.n }));

export function walls(layers: Layers, b: Building, r: Corners, color: Rgb, plinth: boolean): void {
  const g = layers.shell;
  const h = b.height;
  const path = outline(b.width / 2, b.depth / 2, r);
  const low = plinth ? STONE : color;
  const strip = (y0: number, y1: number, c0: Rgb, c1: Rgb): void =>
    sheet(
      g,
      2,
      path.length,
      (i, j) => ({ p: [path[j]!.p[0], i ? y1 : y0, path[j]!.p[2]], n: path[j]!.n }),
      (p) => (p[1] === y0 ? c0 : c1),
    );
  strip(-3, 0, occlude(low, 1), occlude(low, 1));
  strip(0, 0.7, occlude(low, 0.75), occlude(low, 0.4));
  strip(0.7, 2.2, occlude(color, 0.38), color);
  strip(2.2, h - 0.9, color, color);
  strip(h - 0.9, h, color, occlude(color, 0.55));

  const pale = blend(color, FRAME, 0.55);
  for (const run of runs(b, r)) {
    // Swept cornice under the eaves, and a rounded string course over the ground floor.
    moulding(
      g,
      raise(run, h - 0.34),
      [
        [0, -0.14],
        [0.05, -0.12],
        [0.07, -0.04],
        [0.13, 0.06],
        [0.24, 0.12],
        [0.26, 0.2],
        [0.0, 0.24],
      ],
      pale,
    );
    if (b.floors > 1 && b.width > 6) {
      moulding(
        layers.fine,
        raise(run, 3.05),
        [
          [0, -0.12],
          [0.05, -0.09],
          [0.095, -0.03],
          [0.095, 0.03],
          [0.05, 0.08],
          [0, 0.1],
        ],
        pale,
      );
    }
    if (plinth) {
      moulding(
        layers.fine,
        raise(run, 0.7),
        [
          [0.0, -0.75],
          [0.055, -0.72],
          [0.06, -0.06],
          [0.035, 0.0],
          [0, 0.03],
        ],
        occlude(STONE, 0.35),
      );
    }
  }
}

export function roof(layers: Layers, b: Building, r: Corners, hipped: boolean, rng: Rng): void {
  if (b.roof === 'terrace') terrace(layers, b, r, rng);
  else tiled(layers, b, r, hipped, rng);
}

function terrace(layers: Layers, b: Building, r: Corners, rng: Rng): void {
  const { shell: g, fine } = layers;
  const h = b.height;
  const w = b.width / 2;
  const d = b.depth / 2;
  const wallColor = rgb(b.wall);
  const path = outline(w, d, r);
  g.quad([-w, h - 0.02, d], [w, h - 0.02, d], [w, h - 0.02, -d], [-w, h - 0.02, -d], rgb(0xd9ae8b));
  // Parapet with a rolled coping.
  moulding(
    g,
    raise(path, h),
    [
      [0, -0.02],
      [0, 0.78],
    ],
    wallColor,
  );
  moulding(
    g,
    raise(path, h + 0.8),
    [
      [0, -0.03],
      [0.06, -0.015],
      [0.075, 0.03],
      [0.05, 0.075],
      [-0.1, 0.1],
      [-0.25, 0.075],
      [-0.28, 0.02],
      [-0.24, -0.03],
      [-0.24, -0.85],
    ],
    blend(wallColor, FRAME, 0.6),
  );
  if (rng.chance(0.55)) {
    // Water tank with a domed lid.
    const x = rng.range(-w * 0.4, w * 0.4);
    const z = rng.range(-d * 0.4, d * 0.1);
    const c = rgb(0xe9dcc4);
    lathe(
      g,
      [x, h, z],
      [0, 1, 0],
      [
        [0.6, 0],
        [0.62, 0.1],
        [0.62, 1.25],
        [0.64, 1.3],
        [0.55, 1.46],
        [0.3, 1.6],
        [0.07, 1.65],
        [0.06, 1.74],
        [0, 1.76],
      ],
      16,
      [c, c, c, c, rgb(0xb9785a), rgb(0xb9785a), rgb(0xb9785a), rgb(0xb9785a)],
    );
  }
  if (rng.chance(0.6)) {
    // Arched pergola, half swallowed by a vine.
    const x = rng.range(-w * 0.3, w * 0.3);
    const wood = rgb(0x9a6a48);
    for (let i = 0; i < 4; i++) {
      const z = -0.2 + i * 0.85;
      bar(
        g,
        [
          [x - 1.45, h, z],
          [x - 1.45, h + 1.7, z],
          ...steps(0.12, 0.88, 7).map((t): P3 => [
            x - 1.45 * Math.cos(t * Math.PI),
            h + 1.75 + 0.75 * Math.sin(t * Math.PI),
            z,
          ]),
          [x + 1.45, h + 1.7, z],
          [x + 1.45, h, z],
        ],
        0.055,
        wood,
        5,
      );
    }
    for (let i = 0; i < 9; i++) {
      const t = rng.range(0.15, 0.85) * Math.PI;
      const s = rng.range(0.35, 0.6);
      ellipsoid(
        g,
        [x - 1.45 * Math.cos(t), h + 1.85 + 0.75 * Math.sin(t), rng.range(-0.2, 2.4)],
        [s, s * 0.55, s],
        (p) => shade(LEAF, 0.55 + 0.6 * clamp((p[1] - h - 1.7) / 1.1, 0, 1)),
        8,
        5,
      );
    }
  }
  // Pots along the parapet.
  for (let i = 0; i < 4; i++) {
    if (!rng.chance(0.6)) continue;
    const x = lerp(-w + 1, w - 1, (i + 0.5) / 4);
    const s = rng.range(0.24, 0.36);
    ellipsoid(
      fine,
      [x, h + 0.95 + s * 0.4, d - 0.42],
      [s, s * 1.1, s],
      (p) => shade(LEAF, 0.6 + 0.7 * clamp((p[1] - h - 0.7) / 0.7, 0, 1)),
      8,
      6,
    );
  }
}

/** Half-round tile spacing along the eaves. */
const TILE = 0.4;

function tiled(layers: Layers, b: Building, r: Corners, hipped: boolean, rng: Rng): void {
  const { shell: g, fine } = layers;
  const w = b.width / 2;
  const d = b.depth / 2;
  const h = b.height;
  const tile = rgb(b.roofTint);
  const wallColor = rgb(b.wall);
  const over = 0.46;
  const rise = clamp(d * 0.44, 1.1, 2.4);
  const eaves = h - 0.06;
  const ridge = h + rise + 0.12;
  const hipL = hipped && b.open.left;
  const hipR = hipped && b.open.right;
  const hip = Math.min(d * 0.95, w * 0.8);
  // Gable ends overhang a little; party walls stay flush.
  const vl = hipL ? 0 : b.open.left ? 0.28 : 0.02;
  const vr = hipR ? 0 : b.open.right ? 0.28 : 0.02;
  const rl = hipL ? -w + hip : -w - vl;
  const rr = hipR ? w - hip : w + vr;

  /** Slope from eaves (0) to ridge (1): slack at the bottom, like a bell. */
  const slope = (e: P3, t: number, up = 0): P3 => {
    const x = clamp(e[0], rl, rr);
    return [lerp(e[0], x, t), lerp(eaves, ridge, 0.72 * t + 0.28 * t * t) + up, lerp(e[2], 0, t)];
  };
  const normal = (e: Spot, t: number): P3 => {
    const a = slope(e.p, Math.max(0, t - 0.05));
    const c = slope(e.p, Math.min(1, t + 0.05));
    const run = Math.hypot(c[0] - a[0], c[2] - a[2]) || 1;
    return unit3([e.n[0] * ((c[1] - a[1]) / run), 1, e.n[2] * ((c[1] - a[1]) / run)]);
  };

  /** Eave lines, each a run of evenly spread spots, in the direction of the outline. */
  const line = (x0: number, z0: number, x1: number, z1: number, n: P3): Spot[] => {
    const count = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / TILE));
    return steps(0, 1, count).map((t): Spot => ({ p: [lerp(x0, x1, t), 0, lerp(z0, z1, t)], n }));
  };
  const D = d + over;
  const rf = [r[0] + over * 0.8, r[1] + over * 0.8, r[2] + over * 0.8, r[3] + over * 0.8] as const;
  const arc = (i: number): Spot[] => {
    const n = Math.max(3, Math.round((rf[i as 0 | 1 | 2 | 3] * 1.57) / TILE));
    return corner(w + over, D, i, rf[i as 0 | 1 | 2 | 3], 0, n);
  };
  const front: Spot[] = [];
  if (hipL) front.push(...arc(0));
  front.push(...line(hipL ? -w - over + rf[0] : rl, D, hipR ? w + over - rf[1] : rr, D, OUT[0]!));
  if (hipR) front.push(...arc(1));
  const back: Spot[] = [];
  if (hipR) back.push(...arc(2));
  back.push(...line(hipR ? w + over - rf[2] : rr, -D, hipL ? -w - over + rf[3] : rl, -D, OUT[2]!));
  if (hipL) back.push(...arc(3));
  const eave: Spot[][] = [front, back];
  if (hipR) eave.push(line(w + over, D - rf[1], w + over, -D + rf[2], OUT[1]!));
  if (hipL) eave.push(line(-w - over, -D + rf[3], -w - over, D - rf[0], OUT[3]!));

  const under = shade(EAVE, 0.7);
  for (const [k, path] of eave.entries()) {
    // Smooth base, only as fine as its corners need.
    const base = path.filter(
      (s, i) => i === 0 || i === path.length - 1 || s.n !== path[i - 1]!.n || s.n !== path[i + 1]!.n,
    );
    sheet(
      g,
      4,
      base.length,
      (i, j) => ({ p: slope(base[j]!.p, i / 3), n: normal(base[j]!, i / 3) }),
      (p) => shade(tile, 0.94 + 0.14 * ((p[1] - eaves) / (ridge - eaves))),
    );
    // Rounded fascia rolling under to the wall.
    moulding(
      g,
      raise(base, eaves),
      [
        [-over - 0.05, -0.12],
        [-0.12, -0.12],
        [-0.02, -0.09],
        [0.0, -0.03],
        [0, 0.01],
      ],
      under,
    );
    // Barrel tiles: a crest between every two valleys, each slightly different.
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i]!;
      const c = path[i + 1]!;
      if (Math.hypot(a.p[0] - c.p[0], a.p[2] - c.p[2]) < 0.02) continue;
      const m: Spot = {
        p: [(a.p[0] + c.p[0]) / 2, 0, (a.p[2] + c.p[2]) / 2],
        n: unit3(add3(a.n, c.n)),
      };
      const side = unit3([c.p[0] - a.p[0], 0, c.p[2] - a.p[2]]);
      const tint = shade(tile, 0.9 + 0.22 * hash2(i + k * 97, b.seed % 1000, 4));
      const rows = 3;
      for (const [e, s] of [
        [a, -1],
        [c, 1],
      ] as const) {
        sheet(
          fine,
          rows,
          2,
          (q, j) => {
            const t = q / (rows - 1);
            const spot = j ? m : e;
            const n = normal(spot, t);
            // On hips the tiles taper towards the ridge.
            const p = slope(spot.p, t, j ? 0.1 * lerp(1, 0.75, t) : 0.012);
            return { p, n: j ? n : unit3(add3(n, side, s * 1.15)) };
          },
          tint,
        );
      }
      const mouth = shade(tile, 0.42);
      const lo = slope(a.p, 0, 0.0);
      const hi = slope(m.p, 0, 0.098);
      const ro = slope(c.p, 0, 0.0);
      const f = (p: P3): P3 => add3(p, m.n, 0.004);
      fine.tri(f(lo), f(ro), f(hi), mouth);
    }
    // Half-round gutter.
    moulding(
      fine,
      raise(base, eaves - 0.02),
      [
        [0.015, 0.03],
        [0.05, -0.07],
        [0.12, -0.07],
        [0.155, 0.02],
      ],
      rgb(0xa08e88),
    );
  }

  // Gable ends: plaster on both, as either may rise above the house next door. Then a rolled verge.
  for (const [hip, open, x, wx, s] of [
    [hipR, b.open.right, rr, w, 1],
    [hipL, b.open.left, rl, -w, -1],
  ] as const) {
    if (hip) continue;
    const n = 8;
    sheet(
      g,
      2,
      n + 1,
      (i, j) => {
        const z = lerp(-d, d, j / n);
        const t = 1 - Math.abs(z) / D;
        return { p: [wx, i ? slope([x, 0, z], t)[1] - 0.1 : h - 0.02, z], n: [s, 0, 0] };
      },
      wallColor,
    );
    if (!open) continue;
    const verge = [...steps(0, 1, 4).map((t) => [t, 1]), ...steps(0.75, 0, 3).map((t) => [t, -1])] as [
      number,
      number,
    ][];
    bar(
      g,
      verge.map(([t, z]) => slope([x, 0, z * D], t, 0.01)),
      0.085,
      shade(tile, 0.92),
      6,
    );
    for (const z of [1, -1]) {
      g.quad(
        ...(z * s > 0
          ? ([
              slope([x, 0, z * D], 0, -0.1),
              slope([x, 0, z * D], 1, -0.1),
              slope([wx, 0, z * D], 1, -0.1),
              slope([wx, 0, z * D], 0, -0.1),
            ] as const)
          : ([
              slope([wx, 0, z * D], 0, -0.1),
              slope([wx, 0, z * D], 1, -0.1),
              slope([x, 0, z * D], 1, -0.1),
              slope([x, 0, z * D], 0, -0.1),
            ] as const)),
        under,
      );
    }
    // Round attic window.
    if (rise > 1.4) {
      const c: P3 = [wx + s * 0.01, h + rise * 0.36, 0];
      lathe(
        fine,
        c,
        [s, 0, 0],
        [
          [0.36, 0],
          [0.35, 0.05],
          [0.29, 0.06],
          [0.27, 0.02],
        ],
        18,
        FRAME,
      );
      lathe(
        fine,
        c,
        [s, 0, 0],
        [
          [0.27, 0.015],
          [0, 0.015],
        ],
        18,
        rgb(0x4c5f78),
      );
    }
  }

  // Ridge: overlapping half-round caps.
  const caps = Math.max(2, Math.round((rr - rl) / 0.85));
  bar(
    g,
    [
      [rl, ridge + 0.02, 0],
      [rr, ridge + 0.02, 0],
    ],
    0.115,
    shade(tile, 0.88),
    8,
  );
  for (let i = 0; i < caps; i++) {
    const x0 = lerp(rl, rr, i / caps);
    lathe(
      fine,
      [x0, ridge + 0.015, 0],
      [1, 0, 0],
      [
        [0.15, 0],
        [0.125, (rr - rl) / caps + 0.02],
      ],
      6,
      shade(tile, 0.86 + 0.16 * hash2(i, b.seed % 997, 8)),
    );
  }

  const roofAt = (z: number): number => slope([0, 0, Math.sign(z || 1) * D], 1 - Math.abs(z) / D)[1];
  if (rng.chance(0.7)) {
    const x = rng.range(rl + 0.6, Math.max(rl + 0.7, rr - 0.6));
    const z = rng.range(-d * 0.45, d * 0.25);
    chimney(layers, x, roofAt(z), z, wallColor, tile, rng);
  }
  if (rng.chance(0.3)) {
    // Dish on a bent arm.
    const x = rng.range(rl + 0.5, Math.max(rl + 0.6, rr - 0.5));
    const y = ridge + 0.1;
    const pale = rgb(0xe9e2d6);
    bar(
      fine,
      [
        [x, y, 0],
        [x, y + 0.6, 0],
        [x, y + 0.72, 0.1],
      ],
      0.025,
      IRON,
      5,
    );
    lathe(
      fine,
      [x, y + 0.74, 0.12],
      [0.5, 0.45, 0.75],
      [
        [0, 0],
        [0.18, 0.02],
        [0.32, 0.09],
        [0.38, 0.16],
        [0.375, 0.165],
        [0.31, 0.105],
        [0.18, 0.035],
        [0, 0.015],
      ],
      14,
      pale,
    );
  } else if (rng.chance(0.35)) {
    const x = rng.range(-w * 0.6, w * 0.6);
    const y = ridge + 0.1;
    const metal = rgb(0x7c7480);
    bar(
      fine,
      [
        [x, y, 0],
        [x, y + 1.75, 0],
      ],
      0.02,
      metal,
      5,
    );
    for (let i = 0; i < 4; i++) {
      bar(
        fine,
        [
          [x - 0.45 + i * 0.09, y + 1.1 + i * 0.18, 0],
          [x + 0.45 - i * 0.09, y + 1.1 + i * 0.18, 0],
        ],
        0.012,
        metal,
        4,
      );
    }
  }
  // Downpipe with swan necks.
  const px = rng.chance(0.5) ? 1 : -1;
  const free = px > 0 ? b.open.right : b.open.left;
  const rc = px > 0 ? r[1] : r[0];
  const x = px * (w - (free ? rc + 0.12 : 0.12));
  bar(
    fine,
    [
      [x, eaves - 0.08, D + 0.08],
      [x, eaves - 0.24, D + 0.05],
      [x, eaves - 0.42, d + 0.2],
      [x, eaves - 0.62, d + 0.08],
      [x, 0.45, d + 0.08],
      [x, 0.2, d + 0.11],
      [x, 0.12, d + 0.24],
    ],
    0.05,
    rgb(0xa08e88),
    5,
  );
}

function chimney(layers: Layers, x: number, y: number, z: number, wall: Rgb, tile: Rgb, rng: Rng): void {
  const { shell: g, fine } = layers;
  const round = rng.chance(0.4);
  const top = y + rng.range(0.95, 1.35);
  const f = g.at;
  layers.chimneys?.push([f.x + x * f.cos - z * f.sin, f.y + top + 0.4, f.z + x * f.sin + z * f.cos]);
  if (round) {
    lathe(
      g,
      [x, 0, z],
      [0, 1, 0],
      [
        [0.36, y - 0.7],
        [0.34, top - 0.2],
        [0.42, top - 0.1],
        [0.43, top],
        [0.36, top + 0.05],
      ],
      14,
      wall,
    );
  } else {
    const s = { hw: 0.36, hd: 0.3 };
    const path = outline(s.hw, s.hd, [0.09, 0.09, 0.09, 0.09], 0, 2).map((q): Spot => ({
      p: add3(q.p, [x, 0, z]),
      n: q.n,
    }));
    moulding(
      g,
      path,
      [
        [0, y - 0.7],
        [0, top - 0.18],
        [0.08, top - 0.08],
        [0.09, top],
        [0.02, top + 0.05],
      ],
      wall,
    );
  }
  // Cap on stubby legs, or clay pots.
  if (rng.chance(0.5)) {
    lathe(
      fine,
      [x, top + 0.03, z],
      [0, 1, 0],
      [
        [0.3, 0],
        [0.24, 0.02],
        [0.22, 0.2],
        [0.48, 0.21],
        [0.48, 0.26],
        [0.3, 0.38],
        [0, 0.44],
      ],
      14,
      [shade(tile, 0.4), shade(tile, 0.4), shade(tile, 0.4), tile, tile, tile, tile],
    );
  } else {
    for (const o of [-0.17, 0.17]) {
      lathe(
        fine,
        [x + o, top + 0.03, z],
        [0, 1, 0],
        [
          [0.13, 0],
          [0.1, 0.28],
          [0.14, 0.36],
          [0.13, 0.42],
          [0.09, 0.34],
        ],
        8,
        TERRACOTTA,
      );
    }
  }
}

/** Keeps corner radii clear of openings. */
export function cornersOf(b: Building, rng: Rng, hipped: boolean): Corners {
  const soft = hipped || b.roof === 'terrace';
  const most = Math.min(b.width, b.depth) * 0.16;
  const r = (open: boolean): number => (open && soft ? Math.min(most, rng.range(0.75, 1.45)) : 0);
  const { left, right, back } = b.open;
  return [r(left), r(right), r(right && back), r(left && back)];
}

/** Stone blocks up a square corner. */
export function quoins(g: GeoBuilder, b: Building, r: Corners): void {
  for (const [i, open, s] of [
    [0, b.open.left, -1],
    [1, b.open.right, 1],
  ] as const) {
    if (!open || r[i] > 0) continue;
    const x = (s * b.width) / 2;
    const z = b.depth / 2;
    for (let y = 0.75, k = 0; y < b.height - 0.8; y += 0.42, k++) {
      const a = k % 2 ? 0.46 : 0.28;
      const c = k % 2 ? 0.28 : 0.46;
      g.box(
        Math.min(x + s * 0.03, x - s * a),
        y,
        z - c,
        Math.max(x + s * 0.03, x - s * a),
        y + 0.38,
        z + 0.03,
        STONE,
      );
    }
  }
}
