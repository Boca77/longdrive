/**
 * What everybody knows in the west of San Francisco and out in the bay, put up by hand. Outlines are those of the map
 * and heights those that are published; the rest is after how they are known to look, and simplified. What cannot be
 * seen from the street is a guess.
 */
import { BLANK } from '../render/city/facade';
import { blend, frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { rod } from './kit';
import type { Lie } from './lie';
import { columns, cornice, mass, onWalls } from './masonry';
import { type Plot, type Yard } from './raise';

const OCHRE = rgb(0xcda27c);
const TERRACOTTA = rgb(0xc77f55);
const TRAVERTINE = rgb(0xece7dc);
const COPPER = rgb(0x6f5546);
const WHITE = rgb(0xf0eee6);
const PANE = rgb(0x46545c);
const RED = rgb(0xb5432c);
const LIMESTONE = rgb(0xd8cfba);

const lay = (g: GeoBuilder, u0: number, y0: number, u1: number, y1: number, v: number, c: Rgb): void =>
  g.quad([u0, y0, v], [u1, y0, v], [u1, y1, v], [u0, y1, v], c);

/** A dome in rings, `high` over `y`. */
function dome(
  g: GeoBuilder,
  x: number,
  y: number,
  z: number,
  r: number,
  high: number,
  c: Rgb,
  sides = 24,
): void {
  const n = 7;
  for (let k = 0; k < n; k++) {
    const [a, b] = [((k / n) * Math.PI) / 2, (((k + 1) / n) * Math.PI) / 2];
    g.cylinder(
      x,
      y + Math.sin(a) * high,
      z,
      Math.cos(a) * r,
      y + Math.sin(b) * high,
      Math.max(0.05, Math.cos(b) * r),
      sides,
      c,
      {
        cap: k === n - 1,
      },
    );
  }
}

/** The rotunda of the Palace of Fine Arts: eight arches, under a dome 49 metres high. */
export function rotunda(y: Yard, p: Plot): void {
  const g = y.solid;
  const base = p.high;
  const r = 20.5;
  const turn = Math.PI / 8;
  const half = Math.tan(turn) * r;
  g.cylinder(p.x, p.low - 2, p.z, 27, base + 0.5, 27, 32, shade(OCHRE, 0.85));
  for (let k = 0; k < 8; k++) {
    g.at = frame(p.x, base, p.z, p.angle + k * 2 * turn);
    // One side of eight, seen from the middle: v points out.
    const [gap, spring, top] = [5, 14, 24.5];
    const [front, back] = [r, r - 4.5];
    const n = 10;
    const at = (i: number): [number, number] => [
      -Math.cos((i / n) * Math.PI) * gap,
      spring + Math.sin((i / n) * Math.PI) * gap,
    ];
    for (const [v, s] of [
      [front, 1],
      [back, -1],
    ] as const) {
      const face = (a: number, ya: number, b: number, yb: number): void => {
        const [l, m]: P3[] = [
          [a, ya, v],
          [b, yb, v],
        ];
        const [lt, mt]: P3[] = [
          [a, top, v],
          [b, top, v],
        ];
        if (s > 0) g.quad(l!, m!, mt!, lt!, OCHRE);
        else g.quad(m!, l!, lt!, mt!, shade(OCHRE, 0.85));
      };
      face(-half, 0, -gap, 0);
      face(gap, 0, half, 0);
      for (let i = 0; i < n; i++) face(...at(i), ...at(i + 1));
    }
    // Under the arch.
    for (let i = 0; i < n; i++) {
      const [[a, ya], [b, yb]] = [at(i), at(i + 1)];
      g.quad([a, ya, back], [b, yb, back], [b, yb, front], [a, ya, front], shade(OCHRE, 0.8));
    }
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [front, back] : [back, front];
      g.quad(
        [s * gap, 0, a],
        [s * gap, 0, b],
        [s * gap, spring, b],
        [s * gap, spring, a],
        shade(OCHRE, 0.82),
      );
    }
    // Two columns before each corner, and what they bear.
    for (const s of [-1, 1])
      columns(g, s * (gap + 1.1), s * (gap + 1.1), r + 1.7, 1, 0, 21.5, 0.95, TERRACOTTA);
    g.box(-half - 1.2, 21.5, back, half + 1.2, 24.5, r + 2.9, OCHRE, { bottom: true });
    g.box(-half - 0.2, 24.5, back + 1, half + 0.2, 32, r - 0.4, shade(OCHRE, 1.03));
    for (const u of [-5.6, 0, 5.6]) lay(g, u - 2.2, 25.8, u + 2.2, 30.6, r - 0.34, shade(OCHRE, 0.78));
    g.box(-half - 0.6, 32, back + 1, half + 0.6, 33.2, r + 0.5, OCHRE, { bottom: true });
  }
  g.reset();
  g.cylinder(p.x, base + 32, p.z, 18.6, base + 35, 18, 32, OCHRE);
  dome(g, p.x, base + 35, p.z, 17.6, 14, TERRACOTTA, 32);
  for (let k = 0; k < 8; k++) {
    const a = p.angle + (k + 0.5) * 2 * turn;
    const [x, z] = [p.x + Math.cos(a) * 21, p.z + Math.sin(a) * 21];
    y.block(x, z, 3.4, 3.4, a, p.low - 3, base + 24);
  }
}

/** Its colonnade, that bends round the lagoon: columns with a heavy beam over them, and nothing between. */
export function peristyle(y: Yard, p: Plot): void {
  const g = y.solid;
  const base = p.high;
  const ring = p.rings[0]!;
  y.round(p.rings, base + 13, base + 17.5, 0, 1, BLANK, 2, OCHRE);
  y.cap(p.rings, base + 17.5, shade(OCHRE, 0.9));
  y.cap(p.rings, base + 13, shade(OCHRE, 0.75), true);
  cornice(y, p.rings, base + 16.6, 0.9, 0.7, OCHRE);
  let due = 1;
  for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length;
    const [ax, az, bx, bz] = [ring[i]!, ring[i + 1]!, ring[j]!, ring[j + 1]!];
    const l = Math.hypot(bx - ax, bz - az);
    for (; due < l; due += 4.6) {
      const t = due / l;
      const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
      const y0 = Math.min(base, y.lie.height(x, z)) - 0.3;
      g.cylinder(x, y0, z, 0.85, base + 12.2, 0.72, 10, TERRACOTTA, { cap: false });
      g.cylinder(x, base + 12.2, z, 0.72, base + 13, 1.15, 10, OCHRE, { cap: false });
      y.block(x, z, 0.8, 0.8, 0, y0 - 2, base + 13);
    }
    due -= l;
  }
}

/** The colours of the seven on Steiner Street, from the corner of Hayes Street down to Grove Street. */
const LADIES: readonly (readonly [number, number, number])[] = [
  [0xd8c9a0, 0xf1ead8, 0x8a4a35],
  [0xb9c7b0, 0xf0ebdc, 0x5d6f58],
  [0xe3cf9a, 0xf5efdf, 0x9a6a3c],
  [0x9fb4c4, 0xf2efe6, 0x4c6377],
  [0xcbb8a0, 0xf4eee2, 0x7d4a3f],
  [0xb7c3a2, 0xf0ecd9, 0x6b5a3a],
  [0xe6d6c0, 0xf6f1e6, 0x7a5b6b],
];

/** One of the Painted Ladies of 1892 to 1896: three storeys, a bay, and a gable towards the park in the west. */
export function lady(y: Yard, p: Plot): void {
  const g = y.solid;
  const k = Math.min(6, Math.max(0, Math.round((p.z - 1281) / 6.95)));
  const [wall, trim, dark] = LADIES[k]!.map(rgb) as [Rgb, Rgb, Rgb];
  const eaves = p.high + 9.4;
  mass(y, p.rings, p.low - 1.5, eaves, wall, { rim: 0, roof: shade(dark, 0.8) });
  // The front looks west: u runs along it, v out over the steps.
  const west = Math.cos(p.angle) < 0 ? 0 : Math.PI;
  const turn = p.angle + west;
  const long = p.long;
  const [w, foot] = [p.wide, p.high];
  g.at = frame(p.x + Math.cos(turn) * long, 0, p.z + Math.sin(turn) * long, turn - Math.PI / 2);
  const ridge = eaves + w * 1.25;
  g.quad(
    [w + 0.35, eaves - 0.3, 0.7],
    [w + 0.35, eaves - 0.3, -long * 2],
    [0, ridge, -long * 2],
    [0, ridge, 0.7],
    shade(dark, 0.7),
  );
  g.quad(
    [-w - 0.35, eaves - 0.3, -long * 2],
    [-w - 0.35, eaves - 0.3, 0.7],
    [0, ridge, 0.7],
    [0, ridge, -long * 2],
    shade(dark, 0.7),
  );
  g.tri([-w, eaves, 0.3], [w, eaves, 0.3], [0, ridge - 0.2, 0.3], blend(wall, dark, 0.25));
  g.tri([w, eaves, -long * 2], [-w, eaves, -long * 2], [0, ridge - 0.2, -long * 2], wall);
  g.beam([-w - 0.3, eaves - 0.1, 0.65], [0, ridge + 0.1, 0.65], 0.16, trim);
  g.beam([w + 0.3, eaves - 0.1, 0.65], [0, ridge + 0.1, 0.65], 0.16, trim);
  g.box(-w - 0.15, eaves - 0.35, 0, w + 0.15, eaves, 0.65, trim, { bottom: true });
  // A sunburst and a window in the gable.
  lay(g, -0.75, eaves + 0.6, 0.75, eaves + 2.3, 0.34, trim);
  lay(g, -0.55, eaves + 0.75, 0.55, eaves + 2.15, 0.37, PANE);
  const sash = (u: number, a: number, b: number, v: number, half = 0.5): void => {
    lay(g, u - half - 0.13, a - 0.12, u + half + 0.13, b + 0.16, v + 0.02, trim);
    lay(g, u - half, a, u + half, b, v + 0.05, PANE);
    lay(g, u - half, (a + b) / 2 - 0.04, u + half, (a + b) / 2 + 0.04, v + 0.07, trim);
  };
  // The bay with its three sides, on the left as one looks at it, and the porch on the right.
  const [m, o, i, deep] = [-w * 0.36, w * 0.56, w * 0.32, 1];
  for (const [a, b] of [
    [foot + 1.6, foot + 5],
    [foot + 5.3, foot + 9],
  ] as const) {
    const plan: [number, number][] = [
      [m - o, 0],
      [m - i, deep],
      [m + i, deep],
      [m + o, 0],
    ];
    for (let q = 0; q < 3; q++) {
      const [[u0, v0], [u1, v1]] = [plan[q]!, plan[q + 1]!];
      g.quad([u0, a, v0], [u1, a, v1], [u1, b, v1], [u0, b, v0], wall);
      if (q === 1) continue;
      const at = (t: number, h: number): P3 => [u0 + (u1 - u0) * t, h, v0 + (v1 - v0) * t + 0.05];
      g.quad(at(0.25, a + 0.8), at(0.75, a + 0.8), at(0.75, b - 0.5), at(0.25, b - 0.5), PANE);
    }
    sash(m, a + 0.8, b - 0.5, deep, i * 0.72);
    g.box(m - o, b, 0, m + o, b + 0.25, deep + 0.2, trim, { bottom: true });
    g.box(m - o, a - 0.25, 0, m + o, a, deep + 0.08, trim, { bottom: true });
  }
  g.box(m - i, p.low - 1, 0, m + i, foot + 1.4, deep, shade(wall, 0.92));
  const d = w * 0.62;
  sash(d, foot + 6, foot + 8.6, 0, 0.55);
  lay(g, d - 0.75, foot + 1.6, d + 0.75, foot + 4.4, 0.05, dark);
  for (const u of [d - 1, d + 1]) g.beam([u, foot + 1.6, 1.3], [u, foot + 4.6, 1.3], 0.11, trim);
  g.box(d - 1.25, foot + 4.6, 0, d + 1.25, foot + 5, 1.5, trim, { bottom: true });
  // Steps up to the door.
  for (let q = 0; q < 8; q++)
    g.box(d - 1, p.low - 1, 1.3, d + 1, foot + 1.6 - q * 0.2, 1.6 + q * 0.3, LIMESTONE);
  g.box(d - 1.1, p.low - 1, 0, d + 1.1, foot + 1.6, 1.4, LIMESTONE);
  g.reset();
  y.stop(p);
}

/** St. Mary's Cathedral of 1971: eight saddles of concrete that rise from a square into a cross, 58 metres up. */
export function saddles(y: Yard, p: Plot): void {
  const g = y.solid;
  const [low, h] = [p.high + 5, 31];
  mass(y, p.rings, p.low - 1, p.high + 4.6, shade(TRAVERTINE, 0.92), { rim: 0.4 });
  const [spring, top, arm] = [low + 6, p.high + 58, 13];
  for (let k = 0; k < 4; k++) {
    g.at = frame(p.x, 0, p.z, p.angle + (k * Math.PI) / 2);
    // Glass all round under the roof, between the four corners that bear it all.
    lay(g, -h + 6, low, h - 6, spring + 0.5, h - 2.5, PANE);
    for (let u = -h + 9; u < h - 6; u += 4)
      g.box(u - 0.12, low, h - 2.6, u + 0.12, spring, h - 2.3, TRAVERTINE);
    g.box(-h, low - 0.6, h - 7, -h + 7, spring, h, TRAVERTINE);
    for (const s of [-1, 1]) {
      // From a corner to the middle of a side below, and from the middle to the end of an arm above.
      const n = 8;
      const [corner, side]: P3[] = [
        [s * h, spring, h],
        [0, spring, h],
      ];
      const [centre, end]: P3[] = [
        [0, top, 0],
        [0, top, arm],
      ];
      const at = (a: number, b: number): P3 =>
        [0, 1, 2].map((i) => {
          const lo = corner![i]! + (side![i]! - corner![i]!) * a;
          const hi = centre![i]! + (end![i]! - centre![i]!) * a;
          return lo + (hi - lo) * b;
        }) as unknown as P3;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const q = [
            at(i / n, j / n),
            at((i + 1) / n, j / n),
            at((i + 1) / n, (j + 1) / n),
            at(i / n, (j + 1) / n),
          ];
          const c = shade(TRAVERTINE, 0.97 + 0.03 * (j % 2));
          if (s < 0) g.quad(q[0]!, q[1]!, q[2]!, q[3]!, c);
          else g.quad(q[1]!, q[0]!, q[3]!, q[2]!, c);
        }
    }
    // A ribbon of coloured glass runs up the middle of each side.
    g.quad(
      [-0.7, spring, h + 0.1],
      [0.7, spring, h + 0.1],
      [0.7, top, arm + 0.1],
      [-0.7, top, arm + 0.1],
      rgb(0x8a6f58),
    );
  }
  g.reset();
  g.beam([p.x, top, p.z], [p.x, top + 15, p.z], 0.2, rgb(0xcaa64a));
  g.at = frame(p.x, 0, p.z, p.angle);
  g.beam([-2.6, top + 10.5, 0], [2.6, top + 10.5, 0], 0.18, rgb(0xcaa64a));
  g.reset();
  y.stop(p, p.high + 5);
}

/** The de Young: long and low, all of it in copper that has gone brown, and a tower that turns as it rises. */
export function deYoung(y: Yard, p: Plot): void {
  const g = y.solid;
  const top = p.high + 11;
  mass(y, p.rings, p.low - 1, top, COPPER, { rim: 0.8 });
  onWalls(y, p.rings, 5, (h, l, k) => {
    // Dents and holes in the sheets, as light under trees.
    for (let u = -l / 2 + 1; u < l / 2 - 1; u += 2)
      lay(h, u - 0.03, p.low, u + 0.03, top, 0.03, shade(COPPER, 0.75));
    if (k % 3 === 0 && l > 14) lay(h, -l * 0.32, p.high + 0.3, l * 0.32, p.high + 4.2, 0.06, PANE);
  });
  // In the corner towards the north-east.
  const [x, z] = [p.x + 58, p.z - 16];
  const n = 9;
  const ring = (t: number): P3[] => {
    const a = p.angle + t * 0.62;
    const [l, w] = [15 + 3 * t, 7.5 + 1.5 * t];
    return (
      [
        [-l, -w],
        [l, -w],
        [l, w],
        [-l, w],
      ] as const
    ).map(([u, v]) => [
      x + u * Math.cos(a) - v * Math.sin(a),
      p.low + 44 * t,
      z + u * Math.sin(a) + v * Math.cos(a),
    ]);
  };
  for (let k = 0; k < n; k++) {
    const [a, b] = [ring(k / n), ring((k + 1) / n)];
    const c = k === n - 1 ? PANE : shade(COPPER, 0.92 + 0.06 * (k % 2));
    for (let i = 0; i < 4; i++) g.quad(a[(i + 1) % 4]!, a[i]!, b[i]!, b[(i + 1) % 4]!, c);
  }
  const t = ring(1);
  g.quad(t[3]!, t[2]!, t[1]!, t[0]!, shade(COPPER, 0.8));
  y.block(x, z, 15, 7.5, p.angle + 0.2, p.low - 3, p.low + 44);
  y.stop(p, top);
}

/** The Conservatory of Flowers of 1879: white wood and glass, two long wings and a dome between them. */
export function conservatory(y: Yard, p: Plot): void {
  const g = y.solid;
  const base = p.high;
  const pale = rgb(0xdfe7e4);
  g.at = frame(p.x, base, p.z, p.angle);
  const vault = (u0: number, u1: number, v0: number, half: number, spring: number, high: number): void => {
    const n = 8;
    const at = (k: number): [number, number] => [
      v0 + Math.cos((k / n) * Math.PI) * half,
      spring + Math.sin((k / n) * Math.PI) * high,
    ];
    for (const s of [1, -1]) {
      const v = v0 + s * half;
      if (s > 0) g.quad([u0, -1, v], [u1, -1, v], [u1, spring, v], [u0, spring, v], pale);
      else g.quad([u1, -1, v], [u0, -1, v], [u0, spring, v], [u1, spring, v], pale);
    }
    for (let k = 0; k < n; k++) {
      const [[a, ya], [b, yb]] = [at(k), at(k + 1)];
      g.quad([u0, ya, a], [u1, ya, a], [u1, yb, b], [u0, yb, b], pale);
      for (let u = u0; u <= u1; u += 2.2) g.beam([u, ya, a], [u, yb, b], 0.09, WHITE);
      for (const [u, s] of [
        [u0, -1],
        [u1, 1],
      ] as const) {
        const [l, m]: P3[] = [
          [u, ya, a],
          [u, yb, b],
        ];
        if (s > 0) g.tri([u, spring, v0], l!, m!, pale);
        else g.tri([u, spring, v0], m!, l!, pale);
      }
    }
    for (const [u, s] of [
      [u0, -1],
      [u1, 1],
    ] as const)
      g.quad(
        [u, -1, v0 + s * half],
        [u, -1, v0 - s * half],
        [u, spring, v0 - s * half],
        [u, spring, v0 + s * half],
        pale,
      );
    g.beam([u0, spring + high, v0], [u1, spring + high, v0], 0.16, WHITE);
  };
  const e = p.long;
  vault(-e, e, 0, 4.8, 3.2, 3.6);
  for (const s of [-1, 1]) {
    const u = s * (e - 4.6);
    g.at = frame(p.x, base, p.z, p.angle + Math.PI / 2);
    vault(-9, 9, -u, 4.6, 3.2, 3.4);
    g.at = frame(p.x, base, p.z, p.angle);
  }
  g.cylinder(0, -1, 0, 10, 6.5, 10, 16, pale, { cap: false });
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    g.beam(
      [Math.cos(a) * 10.05, -1, Math.sin(a) * 10.05],
      [Math.cos(a) * 10.05, 6.5, Math.sin(a) * 10.05],
      0.14,
      WHITE,
    );
  }
  g.cylinder(0, 6.4, 0, 10.4, 7, 10.4, 16, WHITE);
  dome(g, 0, 7, 0, 9.6, 8.4, pale, 16);
  g.cylinder(0, 15.2, 0, 1.6, 17, 1.4, 10, WHITE);
  g.cylinder(0, 17, 0, 1.4, 18.6, 0.05, 10, WHITE, { cap: false });
  g.reset();
  y.stop(p, base + 6);
}

/** The two windmills at the end of Golden Gate Park, that once drew its water. */
export function windmill(y: Yard, p: Plot): void {
  const g = y.solid;
  const base = p.high;
  // The southern one is the larger.
  const k = p.z > 2300 ? 1.12 : 1;
  const brown = rgb(0x6b5846);
  g.cylinder(p.x, p.low - 1, p.z, 6.2 * k, base + 5 * k, 6 * k, 8, rgb(0xb9b0a0));
  g.cylinder(p.x, base + 5 * k, p.z, 7.6 * k, base + 5.4 * k, 7.6 * k, 16, brown);
  g.cylinder(p.x, base + 5.4 * k, p.z, 5.4 * k, base + 18 * k, 3.3 * k, 8, brown);
  dome(g, p.x, base + 18 * k, p.z, 3.7 * k, 4 * k, rgb(0x4d5a52), 12);
  // Its sails look west, where the wind comes from.
  const [hub, out, r] = [base + 19 * k, p.x - 5.2 * k, 15.5 * k];
  g.beam([p.x, hub, p.z], [out - 0.6, hub, p.z], 0.4, brown);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.5;
    const at = (d: number, off: number): P3 => [
      out,
      hub + Math.cos(a) * d - Math.sin(a) * off,
      p.z + Math.sin(a) * d + Math.cos(a) * off,
    ];
    g.beam(at(0, 0), at(r, 0), 0.2, WHITE);
    for (let d = 3; d <= r; d += 1.2) rod(g, at(d, 0), at(d, 2.2 * k), 0.07, WHITE);
    for (const off of [1.1, 2.2]) rod(g, at(3, off * k), at(r, off * k), 0.07, WHITE);
  }
  y.stop(p, base + 18);
}

/** The Legion of Honor: a palace of pale stone round a court, with columns before its long walls. */
export function legion(y: Yard, p: Plot): void {
  const top = p.high + 11.5;
  mass(y, p.rings, p.low - 1, top, LIMESTONE, { rim: 1.1 });
  cornice(y, p.rings, top - 0.6, 0.7, 0.8, LIMESTONE);
  cornice(y, p.rings, p.high + 0.2, 0.5, 0.4, shade(LIMESTONE, 0.94));
  onWalls(y, p.rings, 9, (g, l) => {
    const n = Math.max(2, Math.round(l / 4.4));
    columns(g, -l / 2 + 1.4, l / 2 - 1.4, 1.1, n, p.high, top - 0.6, 0.55, LIMESTONE);
    lay(g, -l / 2 + 1, p.high + 0.8, l / 2 - 1, top - 1.4, 0.05, shade(LIMESTONE, 0.8));
  });
  y.stop(p);
}

/** The lighthouse of Alcatraz, of 1909: eight sides of concrete, 26 metres high. */
export function lighthouse(y: Yard, p: Plot): void {
  const g = y.solid;
  const [b, c] = [p.high, rgb(0xd5d0c2)];
  g.cylinder(p.x, p.low - 1, p.z, 2.5, b + 20.5, 1.9, 8, c);
  g.cylinder(p.x, b + 20.5, p.z, 2.9, b + 21.1, 2.9, 8, shade(c, 0.9));
  g.cylinder(p.x, b + 21.1, p.z, 1.4, b + 23.6, 1.4, 8, PANE);
  g.cylinder(p.x, b + 23.6, p.z, 1.8, b + 25.6, 0.1, 8, rgb(0x3b3f41));
  y.stop(p, b + 21);
}

/** Its prison: long, pale and worn, with rows of tall windows. */
export function prison(y: Yard, p: Plot): void {
  const c = rgb(0xcfc5ae);
  const top = p.high + 13;
  mass(y, p.rings, p.low - 1, top, c, { rim: 0.6, roof: rgb(0xa9a497) });
  cornice(y, p.rings, top - 0.3, 0.6, 0.35, shade(c, 0.95));
  onWalls(y, p.rings, 6, (g, l) => {
    const n = Math.max(1, Math.round(l / 4.2));
    for (let k = 0; k < n; k++) {
      const u = -l / 2 + ((k + 0.5) * l) / n;
      lay(g, u - 0.95, p.high + 3, u + 0.95, top - 2.2, 0.05, PANE);
      for (const e of [-0.45, 0, 0.45])
        lay(g, u + e - 0.04, p.high + 3, u + e + 0.04, top - 2.2, 0.07, shade(c, 0.6));
    }
  });
  y.stop(p);
}

/** The tank on Alcatraz, on six legs. */
export function tank(y: Yard, p: Plot): void {
  const g = y.solid;
  const [b, c] = [p.high, rgb(0xd9d6cc)];
  for (let k = 0; k < 6; k++) {
    const at = (h: number, r: number, i = k): P3 => [
      p.x + Math.cos((i * Math.PI) / 3) * r,
      b + h,
      p.z + Math.sin((i * Math.PI) / 3) * r,
    ];
    g.beam(at(-2, 6.3), at(19, 4.6), 0.28, c);
    for (const [lo, hi] of [
      [0, 9.5],
      [9.5, 19],
    ] as const) {
      rod(g, at(lo, 6.2 - lo * 0.085), at(hi, 6.2 - hi * 0.085, k + 1), 0.07, c);
      g.beam(at(hi, 6.2 - hi * 0.085), at(hi, 6.2 - hi * 0.085, k + 1), 0.14, c);
    }
  }
  g.cylinder(p.x, b + 19, p.z, 5, b + 26, 5, 20, c);
  g.cylinder(p.x, b + 26, p.z, 5.2, b + 28.6, 0.2, 20, shade(c, 0.9));
  y.stop(p, b + 3);
}

/** Where Sutro Tower stands, and how high it is over its foot. */
const SUTRO = { x: -3988.1, z: 3637.2, high: 297.8 } as const;

/** Three legs that come close to each other, part again and end in masts: it is seen from everywhere. */
export function sutro(g: GeoBuilder, lie: Lie): void {
  const foot = lie.height(SUTRO.x, SUTRO.z);
  /** How far its legs are from the middle, by height. */
  const wide = (h: number): number => (h < 185 ? 26 - (h / 185) * 15.5 : 10.5 + ((h - 185) / 47) * 7.2);
  const at = (k: number, h: number): P3 => {
    const a = (k * Math.PI * 2) / 3 + 0.4;
    return [SUTRO.x + Math.cos(a) * wide(h), foot + h, SUTRO.z + Math.sin(a) * wide(h)];
  };
  const levels = [-3, 28, 57, 87, 116, 144, 171, 200, 232];
  for (let k = 0; k < 3; k++) {
    for (let i = 1; i < levels.length; i++) {
      const [a, b] = [levels[i - 1]!, levels[i]!];
      // Red and white by turns, for those who fly.
      const c = i % 2 ? RED : WHITE;
      g.beam(at(k, a), at(k, b), 1.7 - i * 0.08, c);
      if (i % 2 === 0) {
        g.beam(at(k, b), at(k + 1, b), 1.2, c);
        g.beam(at(k, b - 4), at(k + 1, b - 4), 0.5, c);
      }
      if (i > 1) {
        rod(g, at(k, a), at(k + 1, b), 0.16, c);
        rod(g, at(k + 1, a), at(k, b), 0.16, c);
      }
    }
    // The masts on top.
    const [x, y, z] = at(k, 232);
    const high = SUTRO.high - 232;
    for (let i = 0; i < 4; i++)
      g.beam(
        [x, y + (high * i) / 4, z],
        [x, y + (high * (i + 1)) / 4, z],
        1.1 - i * 0.24,
        i % 2 ? WHITE : RED,
      );
  }
}

/** Its feet and the house between them, where one may stand. */
export function sutroFoot(y: Yard, p: Plot): void {
  const c = rgb(0xb8b2a6);
  y.solid.at = frame(p.x, 0, p.z, p.angle);
  y.solid.box(-11, p.low - 1, -8, 11, p.high + 7, 8, c);
  y.solid.reset();
  y.block(p.x, p.z, 11, 8, p.angle, p.low - 3, p.high + 7);
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3 + 0.4;
    y.block(p.x + Math.cos(a) * 26, p.z + Math.sin(a) * 26, 2, 2, a, p.low - 5, p.high + 40);
  }
}
