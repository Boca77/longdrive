/** The old airfield at the end of the straight: a round-roofed hangar, a watch hut and one little plane. */
import { clamp01, lerp, TAU } from '../../core/math';
import { AIRFIELD } from '../../world/landmarks';
import { bar, ellipsoid, lathe, lens, roundBox, sheet, steps, torus, unit3 } from '../curves';
import { type GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';

const UP: P3 = [0, 1, 0];
const CREAM = rgb(0xfbeed2);
const WHITE = rgb(0xfdf3e0);
const TIN = rgb(0xb9b3ab);
const RUST = rgb(0xb87453);
const TEAL = rgb(0x3b8a86);
const RED = rgb(0xdb5238);
const YELLOW = rgb(0xf0b23a);
const GLASS = rgb(0x4c5f78);
const DARK = rgb(0x4a434d);
const STEEL = rgb(0x8c8790);

export function airfield(g: GeoBuilder, f: GeoBuilder, ground: (x: number, z: number) => number): void {
  const keep = g.at;
  const place = (x: number, z: number, angle = 0): void => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    g.at = f.at = {
      x: keep.x + x * keep.cos - z * keep.sin,
      y: keep.y + ground(x, z),
      z: keep.z + x * keep.sin + z * keep.cos,
      cos: keep.cos * c - keep.sin * s,
      sin: keep.sin * c + keep.cos * s,
    };
  };
  place(AIRFIELD.hangar.x, AIRFIELD.hangar.z);
  hangar(g, f);
  place(AIRFIELD.hut.x, AIRFIELD.hut.z);
  hut(g, f);
  place(AIRFIELD.plane.x, AIRFIELD.plane.z, AIRFIELD.plane.angle);
  plane(g, f);
  place(AIRFIELD.sock.x, AIRFIELD.sock.z);
  windsock(g);
  AIRFIELD.barrels.forEach(([x, z], i) => {
    place(x, z);
    lathe(
      g,
      [0, -0.1, 0],
      UP,
      [
        [0.3, 0],
        [0.31, 0.32],
        [0.33, 0.35],
        [0.31, 0.38],
        [0.31, 0.68],
        [0.33, 0.71],
        [0.31, 0.74],
        [0.31, 1.05],
        [0.27, 1.06],
        [0, 1.04],
      ],
      16,
      [RED, TEAL, YELLOW][i]!,
    );
  });
  g.at = f.at = keep;
}

function hangar(g: GeoBuilder, f: GeoBuilder): void {
  const { width, depth, height } = AIRFIELD.hangar;
  const w = width / 2;
  const d = depth / 2;
  const eaves = height * 0.6;
  const rise = height - eaves;
  // The roof is part of a circle through both eaves and the ridge.
  const r = (w * w + rise * rise) / (2 * rise);
  const top = (x: number): number => eaves + rise - r + Math.sqrt(r * r - x * x);
  /** Sheets of tin, some of them newer than others. */
  const tin = (k: number, dim = 1): Rgb =>
    shade((k * 7) % 11 === 3 ? RUST : TIN, dim * (0.94 + 0.09 * ((k * 5) % 3)));

  for (const out of [1, -1]) {
    // Roof, outside and in, in strips from front to back.
    for (let k = 0; k < 10; k++) {
      const z0 = lerp(-d - 0.3, d + 0.7, k / 10);
      const z1 = lerp(-d - 0.3, d + 0.7, (k + 1) / 10);
      sheet(
        g,
        2,
        25,
        (i, j) => {
          const x = lerp(-w - 0.35, w + 0.35, j / 24);
          const n = unit3([x / r, 1, 0]);
          const y = top(Math.max(-w, Math.min(w, x))) - Math.max(0, Math.abs(x) - w) * 0.6;
          return {
            p: [x, y + (out > 0 ? 0.12 : 0) + (k % 2 ? 0.02 : 0), i ? z1 : z0],
            n: [n[0] * out, n[1] * out, 0],
          };
        },
        out > 0 ? tin(k) : shade(TIN, 0.62),
      );
    }
    for (const s of [-1, 1]) {
      const x = s * (w - (out > 0 ? 0 : 0.25));
      sheet(
        g,
        2,
        2,
        (i, j) => ({ p: [x, j ? eaves + 0.05 : -0.6, i ? d : -d], n: [s * out, 0, 0] }),
        out > 0 ? CREAM : shade(CREAM, 0.7),
      );
      if (out > 0) roundBox(g, x - 0.05, -0.6, -d, x + 0.05, 0.9, d, 0.03, TEAL);
    }
    // Back wall, up to the curve of the roof.
    sheet(
      g,
      25,
      2,
      (i, j) => {
        const x = lerp(-w, w, i / 24);
        return { p: [x, j ? top(x) : -0.6, -d + (out > 0 ? 0 : 0.25)], n: [0, 0, -out] };
      },
      out > 0 ? CREAM : shade(CREAM, 0.72),
    );
  }
  // The front: the end of the arch above the doorway, with a red band along its edge.
  const head = eaves + 0.15;
  for (const out of [1, -1]) {
    sheet(
      g,
      25,
      2,
      (i, j) => {
        const x = lerp(-w, w, i / 24);
        return { p: [x, j ? top(x) : Math.min(top(x), head), d - (out > 0 ? 0 : 0.2)], n: [0, 0, out] };
      },
      out > 0 ? CREAM : shade(CREAM, 0.7),
    );
  }
  bar(
    g,
    steps(-1, 1, 24).map((t): P3 => [t * (w + 0.2), top(t * w) + 0.02, d + 0.62]),
    0.17,
    RED,
    8,
  );
  roundBox(g, -w, head - 0.12, d - 0.24, w, head + 0.2, d + 0.12, 0.06, shade(TEAL, 0.95), 2);
  lens(g, [0, head + 1.35, d + 0.01], [0, 0, 1], 0.86, 0.06, WHITE, 28, 2);
  lens(g, [0, head + 1.35, d + 0.06], [0, 0, 1], 0.6, 0.05, RED, 28, 2);
  lens(g, [0, head + 1.35, d + 0.1], [0, 0, 1], 0.32, 0.04, WHITE, 24, 2);
  // Doors slid back to either side.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 2; k++) {
      const x = s * (w - 1.5 - k * 1.2);
      roundBox(g, x - 1.45, 0.05, d + 0.06 - k * 0.13, x + 1.45, head - 0.1, d + 0.17 - k * 0.13, 0.04, TEAL);
      for (const y of [0.5, 2.3, 4.1]) {
        f.box(x - 1.4, y, d + 0.15 - k * 0.13, x + 1.4, y + 0.12, d + 0.2 - k * 0.13, shade(TEAL, 0.8));
      }
    }
  }
  // Floor, a workbench and a ladder in the half dark.
  g.box(-w + 0.1, -0.5, -d + 0.1, w - 0.1, 0.07, d + 0.5, rgb(0xb8aa99));
  roundBox(g, -w + 1, 0.1, -d + 0.6, -w + 6, 1, -d + 1.6, 0.06, rgb(0x8a6248));
  roundBox(g, w - 4.4, 0.1, -d + 0.8, w - 1.4, 1.5, -d + 2.4, 0.12, rgb(0x5f7f94), 2);
  for (let k = 0; k < 5; k++) {
    roundBox(
      f,
      -w + 1.4 + k * 0.9,
      1,
      -d + 0.8,
      -w + 1.8 + k * 0.9,
      1.35,
      -d + 1.2,
      0.04,
      [RED, YELLOW, TEAL][k % 3]!,
    );
  }
}

function hut(g: GeoBuilder, f: GeoBuilder): void {
  const w = AIRFIELD.hut.width / 2;
  const d = AIRFIELD.hut.depth / 2;
  roundBox(g, -w, -0.8, -d, w, 3.1, d, 0.35, (v) => (v[1] < 0.6 ? TEAL : CREAM), 3);
  roundBox(g, -w - 0.3, 3, -d - 0.3, w + 0.3, 3.35, d + 0.3, 0.14, RED, 2);
  // The glazed watch room on the roof.
  roundBox(g, -2.2, 3.3, -1.9, 2.2, 5.5, 1.9, 0.25, (v) => (v[1] > 3.9 ? GLASS : CREAM), 3);
  for (const x of [-2.18, -0.75, 0.75, 2.18]) {
    for (const z of [-1.9, 1.9]) roundBox(g, x - 0.07, 3.8, z - 0.07, x + 0.07, 5.5, z + 0.07, 0.03, WHITE);
  }
  for (const x of [-2.2, 2.2]) roundBox(g, x - 0.07, 3.8, -0.07, x + 0.07, 5.5, 0.07, 0.03, WHITE);
  roundBox(g, -2.6, 5.45, -2.3, 2.6, 5.75, 2.3, 0.13, RED, 2);
  bar(
    f,
    [
      [1.6, 5.7, -1.4],
      [1.6, 8.6, -1.4],
    ],
    (t) => 0.05 - 0.03 * t,
    STEEL,
    6,
  );
  for (const y of [7.4, 7.9]) bar(f, [[1, y, -1.4], [2.2, y, -1.4]], 0.02, STEEL, 5); // prettier-ignore
  // A door, two windows and a bench in the sun.
  roundBox(g, 1.3, 0, d - 0.1, 2.5, 2.3, d + 0.06, 0.08, WHITE, 2);
  roundBox(g, 1.42, 0.05, d - 0.1, 2.38, 2.18, d + 0.1, 0.05, TEAL, 2);
  for (const x of [-2.6, -0.5]) {
    roundBox(g, x - 0.75, 0.95, d - 0.1, x + 0.75, 2.35, d + 0.06, 0.08, WHITE, 2);
    roundBox(g, x - 0.62, 1.07, d - 0.1, x + 0.62, 2.23, d + 0.1, 0.05, GLASS, 2);
  }
  roundBox(g, -2.9, 0.42, d + 0.3, -0.2, 0.52, d + 0.75, 0.04, rgb(0xa9764e));
  for (const x of [-2.6, -0.5]) roundBox(g, x - 0.05, -0.3, d + 0.35, x + 0.05, 0.44, d + 0.7, 0.02, DARK);
}

/** A high-winged two-seater sitting back on its tail wheel, nose along +x. */
function plane(g: GeoBuilder, f: GeoBuilder): void {
  // Everything but the wheels leans back a little.
  const TILT = 0.15;
  const [ct, st] = [Math.cos(TILT), Math.sin(TILT)];
  const at = (x: number, y: number, z: number): P3 => [
    x * ct - (y - 1.2) * st,
    1.2 + x * st + (y - 1.2) * ct,
    z,
  ];
  const turn = (n: P3): P3 => [n[0] * ct - n[1] * st, n[0] * st + n[1] * ct, n[2]];
  /** Half width, belly and back of the body from tail to nose. */
  const body = (u: number): { x: number; w: number; lo: number; hi: number } => {
    const nose = clamp01((u - 0.82) / 0.18);
    const tail = clamp01(1 - u / 0.6);
    return {
      x: lerp(-3.7, 2.5, u),
      w: lerp(0.47, 0.06, tail ** 1.3) * (1 - 0.35 * nose ** 2),
      lo: lerp(0.62, 1.22, tail) + 0.1 * nose,
      hi: lerp(1.98, 1.5, clamp01(1 - u / 0.42)) - 0.52 * clamp01((u - 0.7) / 0.1),
    };
  };
  const cols = 20;
  sheet(
    g,
    29,
    cols + 1,
    (i, j) => {
      const p = body(i / 28);
      const a = (j / cols) * TAU;
      // A squarish section, soft at the corners.
      const q = (v: number): number => Math.sign(v) * Math.abs(v) ** 0.62;
      const y = lerp(p.lo, p.hi, 0.5 + 0.5 * q(Math.sin(a)));
      return { p: at(p.x, y, p.w * q(Math.cos(a))), n: turn(unit3([0, Math.sin(a), Math.cos(a)])) };
    },
    YELLOW,
  );
  // Cowling, spinner and propeller.
  lathe(
    g,
    at(2.42, 1.08, 0),
    turn([1, 0, 0]),
    [
      [0.4, 0],
      [0.38, 0.14],
      [0.27, 0.24],
      [0.12, 0.27],
      [0.11, 0.42],
      [0.06, 0.52],
      [0, 0.55],
    ],
    18,
    [RED, RED, DARK, RED, RED, RED, RED],
  );
  for (const s of [-1, 1]) {
    const tip = at(2.78, 1.08 + s * 0.92, s * 0.32);
    bar(g, [at(2.78, 1.08, 0), tip], (t) => 0.075 - 0.03 * t, rgb(0x8a5a3c), 6);
  }
  // Glass round the cabin.
  for (const s of [-1, 1]) {
    for (const [x0, x1] of [
      [-0.75, 0.05],
      [0.13, 0.95],
    ] as const) {
      const corner = (x: number, y: number): P3 => at(x, y, s * 0.485);
      const quad: [P3, P3, P3, P3] = [corner(x0, 1.45), corner(x1, 1.45), corner(x1, 1.86), corner(x0, 1.86)];
      if (s > 0) g.quad(...quad, GLASS);
      else g.quad(quad[1], quad[0], quad[3], quad[2], GLASS);
    }
  }
  g.quad(at(1.12, 1.5, 0.4), at(1.12, 1.5, -0.4), at(0.72, 1.93, -0.4), at(0.72, 1.93, 0.4), GLASS);
  /** A flat surface with rounded edges, `half` out to each side of the middle. */
  const wing = (x: number, y: number, chord: number, half: number, thick: number, tint: Rgb): void => {
    for (const out of [1, -1]) {
      sheet(
        g,
        25,
        9,
        (i, j) => {
          const v = lerp(-1, 1, i / 24);
          const c = chord * (1 - Math.max(0, (Math.abs(v) - 0.9) / 0.1) ** 2 * 0.55);
          const u = j / 8;
          const h = thick * Math.sin(Math.PI * u ** 0.7) * out * (out > 0 ? 1 : 0.35);
          return { p: at(x + c * (0.5 - u), y + h, v * half), n: turn(unit3([0.2 * (0.5 - u), out, 0])) };
        },
        (p) => (Math.abs(p[2]) > half * 0.86 ? RED : tint),
      );
    }
  };
  wing(0.35, 2.03, 1.55, 4.9, 0.12, YELLOW);
  wing(-3.35, 1.44, 0.85, 1.5, 0.05, YELLOW);
  // Fin.
  for (const s of [1, -1]) {
    sheet(
      g,
      9,
      7,
      (i, j) => {
        const v = i / 8;
        const chord = lerp(1.05, 0.5, v ** 1.6);
        const u = j / 6;
        return {
          p: at(-3.05 - chord * u - 0.18 * v, 1.42 + 1.15 * v, s * 0.045 * Math.sin(Math.PI * u ** 0.7)),
          n: [0, 0, s],
        };
      },
      (p) => (p[1] > 1.55 ? RED : YELLOW),
    );
  }
  // Struts, legs and wheels.
  for (const s of [-1, 1]) {
    bar(g, [at(0.75, 0.78, s * 0.42), at(0.6, 2, s * 2.7)], 0.035, WHITE, 6);
    bar(g, [at(0.1, 0.78, s * 0.42), at(0, 2, s * 2.7)], 0.035, WHITE, 6);
    bar(g, [at(1.0, 0.7, s * 0.35), [1.15, 0.33, s * 0.95]], 0.045, YELLOW, 6);
    torus(g, [1.15, 0.33, s * 1.02], [0, 0, 1], 0.23, 0.1, DARK, 18, 8);
    lens(g, [1.15, 0.33, s * 1.09], [0, 0, s], 0.17, 0.04, WHITE, 14, 2);
  }
  ellipsoid(f, [at(-3.6, 1.1, 0)[0], 0.13, 0], [0.13, 0.13, 0.05], DARK, 10, 6);
}

/** A striped sock on a white mast, filled by the breeze off the sea. */
function windsock(g: GeoBuilder): void {
  bar(
    g,
    [
      [0, -0.5, 0],
      [0, 6.4, 0],
    ],
    (t) => 0.1 - 0.045 * t,
    WHITE,
    9,
  );
  ellipsoid(g, [0, 6.45, 0], [0.09, 0.09, 0.09], RED, 8, 5);
  torus(g, [0.42, 6.05, -0.1], unit3([1, 0, -0.35]), 0.4, 0.03, STEEL, 18, 5);
  const dir = unit3([1, 0, -0.35]);
  const side: P3 = [-dir[2], 0, dir[0]];
  const bands = 5;
  for (let k = 0; k < bands; k++) {
    for (const out of [1, -1]) {
      sheet(
        g,
        5,
        15,
        (i, j) => {
          const t = (k + i / 4) / bands;
          const a = (j / 14) * TAU;
          const r = lerp(0.4, 0.17, t) * (out > 0 ? 1 : 0.96);
          const [c, s] = [Math.cos(a), Math.sin(a)];
          const along = 0.42 + t * 3;
          const n: P3 = [side[0] * c, s, side[2] * c];
          return {
            p: [dir[0] * along + n[0] * r, 6.05 - 0.75 * t * t + s * r, dir[2] * along + n[2] * r],
            n: [n[0] * out, n[1] * out, n[2] * out],
          };
        },
        shade(k % 2 ? WHITE : rgb(0xf07a35), out > 0 ? 1 : 0.7),
      );
    }
  }
}
