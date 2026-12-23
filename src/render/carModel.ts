/**
 * The player's car: an original boxy late-70s rally coupe, built entirely from code.
 * Model space: +x forward, +y up, +z right, origin on the ground between the axles.
 */
import {
  DoubleSide,
  type Material,
  type BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  Mesh,
  MeshLambertMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import { clamp01, lerp, smoothstep } from '../core/math';
import { SPEC } from '../vehicle/car';
import { GeoBuilder, type P3, type Rgb, rgb, shade } from './geo';

const NOSE = 2.08;
const TAIL = -2.05;
const AXLE_F = SPEC.front;
const AXLE_R = -SPEC.rear;
const ARCH_R = 0.375;
const ARCH_Y = 0.32;
const COWL = 0.74;
const DECK = -1.2;

const BLACK = rgb(0x262330);
const RUBBER = rgb(0x2d2935);
const CHROME = rgb(0xe9e4dc);
const GLASS = rgb(0x1e2838);
const CREAM = rgb(0xfaf0dc);
const WHITE: Rgb = [1, 1, 1];

const belt = (x: number): number =>
  lerp(0.735, 0.865, smoothstep(NOSE + 0.1, COWL - 0.1, x)) - 0.02 * smoothstep(DECK, TAIL, x);

/** Plan-view half width: slight barrel, tucked in at both ends. */
function halfWidth(x: number, y: number): number {
  const front = smoothstep(1.35, NOSE, x);
  const rear = smoothstep(-1.45, TAIL, x);
  const plan = 0.822 - 0.065 * front * front - 0.05 * rear * rear;
  // Section: widest at the crease just below the belt, tumbling in above and below.
  const crease = 0.66;
  const v = y > crease ? -0.16 * (y - crease) : -0.1 * (crease - y) ** 1.35;
  return plan + v;
}

const sill = (x: number): number =>
  0.235 + 0.07 * smoothstep(1.7, NOSE, x) + 0.09 * smoothstep(-1.65, TAIL, x);

function lowerEdge(x: number): number {
  for (const a of [AXLE_F, AXLE_R]) {
    const d = Math.abs(x - a);
    if (d < ARCH_R) return Math.max(sill(x), ARCH_Y + Math.sqrt(ARCH_R * ARCH_R - d * d));
  }
  return sill(x);
}

/** Smooth-shaded grid of points. `flip` reverses the winding. */
function panel(
  g: GeoBuilder,
  rows: readonly (readonly P3[])[],
  color: Rgb | ((p: P3) => Rgb),
  flip = false,
): void {
  const h = rows.length;
  const w = rows[0]!.length;
  const at = (i: number, j: number): P3 =>
    rows[Math.max(0, Math.min(h - 1, i))]![Math.max(0, Math.min(w - 1, j))]!;
  const ids: number[] = [];
  for (let i = 0; i < h; i++) {
    for (let j = 0; j < w; j++) {
      const a = at(i, j - 1);
      const b = at(i, j + 1);
      const c = at(i - 1, j);
      const d = at(i + 1, j);
      const ux = b[0] - a[0];
      const uy = b[1] - a[1];
      const uz = b[2] - a[2];
      const vx = d[0] - c[0];
      const vy = d[1] - c[1];
      const vz = d[2] - c[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const l = (Math.hypot(nx, ny, nz) || 1) * (flip ? -1 : 1);
      nx /= l;
      ny /= l;
      nz /= l;
      const p = at(i, j);
      ids.push(g.vertex(p, [nx, ny, nz], typeof color === 'function' ? color(p) : color));
    }
  }
  for (let i = 0; i < h - 1; i++) {
    for (let j = 0; j < w - 1; j++) {
      const a = ids[i * w + j]!;
      const b = ids[i * w + j + 1]!;
      const c = ids[(i + 1) * w + j + 1]!;
      const d = ids[(i + 1) * w + j]!;
      if (flip) {
        g.face(a, c, b);
        g.face(a, d, c);
      } else {
        g.face(a, b, c);
        g.face(a, c, d);
      }
    }
  }
}

function sideStations(): number[] {
  const xs = new Set<number>([
    NOSE,
    NOSE - 0.02,
    1.9,
    1.75,
    0.8,
    0.6,
    0.3,
    0,
    -0.3,
    -0.6,
    -0.8,
    -1.75,
    -1.9,
    TAIL + 0.02,
    TAIL,
  ]);
  for (const a of [AXLE_F, AXLE_R]) {
    for (let i = 0; i <= 14; i++) xs.add(a + Math.cos((i / 14) * Math.PI) * ARCH_R);
    xs.add(a - ARCH_R - 0.001);
    xs.add(a + ARCH_R + 0.001);
  }
  return [...xs].sort((a, b) => a - b);
}

/** Point on a body side, lifted off the surface by `out`. */
const onSide = (x: number, y: number, s: number, out = 0): P3 => [x, y, s * (halfWidth(x, y) + out)];

/** `livery` adds the rally stripes, number, sun strip and lamps of the player's car. */
function body(paint: GeoBuilder, trim: GeoBuilder, livery: boolean): void {
  const xs = sideStations();
  for (const s of [1, -1]) {
    const rows: P3[][] = [];
    const steps = [0, 0.3, 0.62, 0.8, 1];
    for (const t of steps) {
      rows.push(
        xs.map((x) => {
          const y = lerp(lowerEdge(x), belt(x), t);
          return onSide(x, y, s);
        }),
      );
    }
    // Soft shoulder rolling over onto the bonnet line.
    rows.push(xs.map((x) => [x, belt(x) + 0.022, s * (halfWidth(x, belt(x)) - 0.035)] as const));
    panel(paint, rows, WHITE, s < 0);

    for (const a of [AXLE_F, AXLE_R]) arch(paint, trim, a, s);
    details(paint, trim, s, livery);
  }

  // Bonnet, scuttle and boot lid, slightly crowned.
  const lid = (x0: number, x1: number, n: number, crown: number, bulge: number): void => {
    const rows: P3[][] = [];
    for (let i = 0; i <= n; i++) {
      const x = lerp(x0, x1, i / n);
      const w = halfWidth(x, belt(x)) - 0.035;
      const row: P3[] = [];
      for (let j = 0; j <= 14; j++) {
        const q = (j / 14) * 2 - 1;
        const power =
          bulge *
          smoothstep(0.62, 0.42, Math.abs(q)) *
          smoothstep(x1, lerp(x1, x0, 0.25), x) *
          smoothstep(x0, lerp(x0, x1, 0.2), x);
        row.push([x, belt(x) + 0.022 + crown * (1 - q * q) + power, q * w]);
      }
      rows.push(row);
    }
    panel(paint, rows, WHITE);
  };
  lid(TAIL, DECK + 0.02, 6, 0.018, 0);
  lid(COWL - 0.1, NOSE, 10, 0.026, 0.02);

  greenhouse(paint, trim, livery);
  nose(paint, trim, livery);
  tail(paint, trim);

  // Shell innards: nothing should be see-through under the arches.
  trim.box(TAIL + 0.1, 0.2, -0.56, NOSE - 0.1, 0.72, 0.56, shade(BLACK, 0.6), { bottom: true });
  trim.box(AXLE_R + ARCH_R + 0.04, 0.2, -0.76, AXLE_F - ARCH_R - 0.04, 0.3, 0.76, shade(BLACK, 0.7), {
    bottom: true,
  });
}

function arch(paint: GeoBuilder, trim: GeoBuilder, a: number, s: number): void {
  const n = 18;
  const outer: P3[] = [];
  const lip: P3[] = [];
  const inner: P3[] = [];
  const deep: P3[] = [];
  const from = -0.12;
  for (let i = 0; i <= n; i++) {
    const t = lerp(from, Math.PI - from, i / n);
    const c = Math.cos(t);
    const q = Math.sin(t);
    const point = (r: number, out: number): P3 => {
      const x = a + c * r;
      const y = ARCH_Y + q * r;
      return onSide(x, Math.max(0.2, y), s, out);
    };
    outer.push(point(ARCH_R + 0.085, 0.002));
    lip.push(point(ARCH_R + 0.05, 0.052));
    inner.push(point(ARCH_R - 0.012, 0.05));
    const p = point(ARCH_R - 0.012, 0);
    deep.push([p[0], p[1], s * 0.54]);
  }
  // Bolt-on flares, body colour, with a dark well behind.
  panel(paint, [outer, lip, inner], WHITE, s > 0);
  panel(trim, [inner, deep], shade(BLACK, 0.7), s > 0);
}

/** Thin decal quad following the body side between two x positions. */
function strip(
  g: GeoBuilder,
  s: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  c: Rgb,
  out = 0.004,
  n = 8,
): void {
  const lo: P3[] = [];
  const hi: P3[] = [];
  for (let i = 0; i <= n; i++) {
    const x = lerp(x0, x1, i / n);
    lo.push(onSide(x, y0, s, out));
    hi.push(onSide(x, y1, s, out));
  }
  panel(g, [lo, hi], c, s < 0);
}

/** Race number disc on the door. */
function roundel(trim: GeoBuilder, s: number): void {
  const cx = 0.05;
  const cy = 0.63;
  const n = 26;
  const r = 0.165;
  const center = trim.vertex(onSide(cx, cy, s, 0.0075), [0, 0, s], CREAM);
  const rim: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    rim.push(trim.vertex(onSide(cx + Math.cos(t) * r, cy + Math.sin(t) * r, s, 0.0075), [0, 0, s], CREAM));
  }
  for (let i = 0; i < n; i++) {
    if (s > 0) trim.face(center, rim[i]!, rim[i + 1]!);
    else trim.face(center, rim[i + 1]!, rim[i]!);
  }
}

function details(paint: GeoBuilder, trim: GeoBuilder, s: number, livery: boolean): void {
  const mid0 = AXLE_R + ARCH_R + 0.1;
  const mid1 = AXLE_F - ARCH_R - 0.1;
  // Cream racing stripe with a thin partner, running the length of the car.
  for (const [x0, x1] of [
    [TAIL + 0.05, AXLE_R - ARCH_R - 0.1],
    [mid0, mid1],
    [AXLE_F + ARCH_R + 0.1, NOSE - 0.05],
  ] as const) {
    if (livery) {
      strip(trim, s, x0, x1, 0.4, 0.5, CREAM);
      strip(trim, s, x0, x1, 0.355, 0.378, CREAM);
    }
    strip(trim, s, x0, x1, 0.235 + 0.085, 0.235 + 0.095, shade(BLACK, 1.4));
  }
  // Panel gaps.
  const seam = shade(BLACK, 0.9);
  const gap = (x: number, y0: number, y1: number): void =>
    strip(trim, s, x - 0.005, x + 0.005, y0, y1, seam, 0.0055, 1);
  gap(0.6, 0.27, 0.855);
  gap(-0.5, 0.27, 0.86);
  strip(trim, s, -0.5, 0.6, 0.27, 0.278, seam, 0.0055, 6);
  gap(AXLE_F + 0.62, 0.42, 0.72);
  // Door handle.
  strip(trim, s, -0.4, -0.22, 0.715, 0.745, CHROME, 0.016, 2);
  strip(trim, s, -0.41, -0.21, 0.7, 0.716, shade(BLACK, 0.8), 0.006, 2);
  // Side repeater.
  strip(trim, s, 1.76, 1.86, 0.6, 0.64, rgb(0xf39a35), 0.012, 1);
  // Belt-line chrome.
  strip(trim, s, DECK - 0.1, COWL + 0.02, 0.848, 0.862, CHROME, 0.007, 10);
  if (livery) roundel(trim, s);
  // Mirror.
  const z = halfWidth(0.62, 0.86);
  const m0 = s * (z + 0.03);
  const m1 = s * (z + 0.17);
  paint.box(0.5, 0.9, Math.min(m0, m1), 0.6, 1.01, Math.max(m0, m1), WHITE, { bottom: true });
  trim.box(0.492, 0.912, Math.min(m0, m1) + 0.012, 0.5, 0.998, Math.max(m0, m1) - 0.012, shade(CHROME, 0.7));
  trim.beam([0.56, 0.87, s * (z - 0.04)], [0.56, 0.93, s * (z + 0.07)], 0.014, BLACK);
}

/** Cabin corner points: belt and roof, front and rear. */
const CABIN = {
  base: { fx: COWL + 0.02, rx: DECK - 0.12, y: 0.875, z: 0.742 },
  roof: { fx: 0.13, rx: -0.72, y: 1.305, z: 0.575 },
} as const;

function greenhouse(paint: GeoBuilder, trim: GeoBuilder, livery: boolean): void {
  const { base, roof } = CABIN;
  const bow = (q: number, amount: number): number => amount * (1 - q * q);
  /** Side glass plane: `a` runs rear to front, `t` from belt to roof. */
  const sidePoint = (a: number, t: number, s: number, out: number): P3 => {
    const x = lerp(lerp(base.rx, base.fx, a), lerp(roof.rx, roof.fx, a), t);
    const y = lerp(base.y, roof.y, t);
    const bulge = 0.018 * Math.sin(Math.PI * clamp01(t)) + 0.012 * Math.sin(Math.PI * clamp01(a));
    return [x, y, s * (lerp(base.z, roof.z, t) + bulge + out)];
  };
  const patch = (
    g: GeoBuilder,
    corners: readonly (readonly [number, number])[],
    s: number,
    out: number,
    c: Rgb | ((p: P3) => Rgb),
  ): void => {
    // corners: rear-bottom, front-bottom, front-top, rear-top in (a, t).
    const [rb, fb, ft, rt] = corners as [
      [number, number],
      [number, number],
      [number, number],
      [number, number],
    ];
    const rows: P3[][] = [];
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const row: P3[] = [];
      for (let j = 0; j <= 6; j++) {
        const u = j / 6;
        const a = lerp(lerp(rb[0], fb[0], u), lerp(rt[0], ft[0], u), t);
        const v = lerp(lerp(rb[1], fb[1], u), lerp(rt[1], ft[1], u), t);
        row.push(sidePoint(a, v, s, out));
      }
      rows.push(row);
    }
    panel(g, rows, c, s < 0);
  };
  const glass = (p: P3): Rgb => shade(GLASS, 0.8 + 1.5 * smoothstep(1.0, 1.3, p[1]));

  for (const s of [1, -1]) {
    patch(
      paint,
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      s,
      0,
      WHITE,
    );
    const windows: [number, number][][] = [
      [
        [0.44, 0.07],
        [0.93, 0.07],
        [0.94, 0.9],
        [0.4, 0.9],
      ],
      [
        [0.14, 0.07],
        [0.405, 0.07],
        [0.355, 0.9],
        [0.1, 0.9],
      ],
    ];
    for (const w of windows) {
      const grow = w.map(
        ([a, t], i) =>
          [a + (i === 0 || i === 3 ? -0.012 : 0.012), t + (i < 2 ? -0.04 : 0.035)] as [number, number],
      );
      patch(trim, grow, s, 0.004, shade(BLACK, 1.1));
      patch(trim, w, s, 0.008, glass);
    }
  }

  // Windscreen and rear window, gently curved across the car.
  const screen = (
    g: GeoBuilder,
    front: boolean,
    inset: number,
    out: number,
    c: Rgb | ((p: P3) => Rgb),
  ): void => {
    const rows: P3[][] = [];
    for (let i = 0; i <= 5; i++) {
      const t = lerp(inset, 1 - inset * 0.85, i / 5);
      const row: P3[] = [];
      for (let j = 0; j <= 10; j++) {
        const q = lerp(-1, 1, j / 10) * (1 - inset * 0.72);
        const x = front ? lerp(base.fx, roof.fx, t) : lerp(base.rx, roof.rx, t);
        const curve = bow(q, 0.055) * (front ? 1 : -1);
        row.push([
          x + curve + (front ? out : -out),
          lerp(base.y, roof.y, t) + out * 0.6,
          q * lerp(base.z, roof.z, t),
        ]);
      }
      rows.push(row);
    }
    panel(g, rows, c, front);
  };
  for (const front of [true, false]) {
    screen(paint, front, 0, 0, WHITE);
    screen(trim, front, 0.075, 0.003, shade(BLACK, 1.1));
    screen(trim, front, 0.11, 0.007, glass);
  }
  // Sun strip across the top of the windscreen.
  const strip2: P3[][] = [];
  for (const t of [0.76, 0.895]) {
    const row: P3[] = [];
    for (let j = 0; j <= 10; j++) {
      const q = lerp(-1, 1, j / 10) * 0.915;
      row.push([
        lerp(base.fx, roof.fx, t) + bow(q, 0.055) + 0.011,
        lerp(base.y, roof.y, t) + 0.008,
        q * lerp(base.z, roof.z, t),
      ]);
    }
    strip2.push(row);
  }
  if (livery) panel(trim, strip2, CREAM, true);

  // Roof with softened edges.
  const rows: P3[][] = [];
  for (let i = 0; i <= 8; i++) {
    const u = i / 8;
    const row: P3[] = [];
    for (let j = 0; j <= 12; j++) {
      const q = (j / 12) * 2 - 1;
      const edge = Math.max(Math.abs(q), Math.abs(u * 2 - 1));
      const y = roof.y + 0.052 * (1 - edge ** 4) * (1 - 0.35 * q * q);
      const x = lerp(roof.rx, roof.fx, u) + bow(q, 0.055) * (u * 2 - 1);
      row.push([x, y, q * (roof.z + 0.012 * Math.sin(Math.PI * u))]);
    }
    rows.push(row);
  }
  panel(paint, rows, WHITE);
  // Twin roof stripes echo the sides.
  const twin = livery
    ? ([
        [-0.24, -0.06],
        [0.06, 0.24],
      ] as const)
    : [];
  for (const [z0, z1] of twin) {
    const st: P3[][] = [];
    for (let i = 0; i <= 8; i++) {
      const row: P3[] = [];
      for (let j = 0; j <= 2; j++) {
        const z = lerp(z0, z1, j / 2);
        const q = z / roof.z;
        const u = lerp(0.03, 0.97, i / 8);
        const edge = Math.max(Math.abs(q), Math.abs(u * 2 - 1));
        row.push([
          lerp(roof.rx, roof.fx, u) + bow(q, 0.055) * (u * 2 - 1),
          roof.y + 0.052 * (1 - edge ** 4) * (1 - 0.35 * q * q) + 0.007,
          z,
        ]);
      }
      st.push(row);
    }
    panel(trim, st, CREAM);
    for (const [x0, x1, crown, bulge] of [
      [COWL + 0.06, NOSE - 0.03, 0.026, 0.02],
      [TAIL + 0.03, DECK - 0.13, 0.018, 0],
    ] as const) {
      const hood: P3[][] = [];
      for (let i = 0; i <= 10; i++) {
        const x = lerp(x0, x1, i / 10);
        const w = halfWidth(x, belt(x)) - 0.035;
        const row: P3[] = [];
        for (let j = 0; j <= 2; j++) {
          const z = lerp(z0, z1, j / 2);
          const q = z / w;
          const lift = bulge
            ? bulge *
              smoothstep(NOSE, lerp(NOSE, COWL - 0.1, 0.25), x) *
              smoothstep(COWL - 0.1, lerp(COWL - 0.1, NOSE, 0.2), x)
            : 0;
          row.push([x, belt(x) + 0.022 + crown * (1 - q * q) + lift + 0.007, z]);
        }
        hood.push(row);
      }
      panel(trim, hood, CREAM);
    }
  }

  // Wipers, aerial.
  const wx = COWL + 0.07;
  for (const z of [-0.42, 0.08]) trim.beam([wx + 0.03, 0.9, z], [wx - 0.05, 0.97, z + 0.44], 0.008, BLACK);
  trim.beam([-0.62, roof.y + 0.03, 0.3], [-0.95, roof.y + 0.5, 0.3], 0.006, BLACK);
}

function disc(
  g: GeoBuilder,
  x: number,
  y: number,
  z: number,
  r: number,
  dir: 1 | -1,
  c: Rgb,
  edge = c,
  n = 18,
): void {
  const m = g.vertex([x + dir * r * 0.12, y, z], [dir, 0, 0], c);
  const rim: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const cy = Math.sin(a);
    const cz = Math.cos(a);
    rim.push(g.vertex([x, y + cy * r, z + cz * r], [dir * 0.8, cy * 0.6, cz * 0.6], edge));
  }
  for (let i = 0; i < n; i++) {
    if (dir > 0) g.face(m, rim[i + 1]!, rim[i]!);
    else g.face(m, rim[i]!, rim[i + 1]!);
  }
}

/** Short tube along x, for lamp pods and exhausts. */
function tube(g: GeoBuilder, x0: number, x1: number, y: number, z: number, r: number, c: Rgb, n = 16): void {
  const ring = (x: number): P3[] =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return [x, y + Math.sin(a) * r, z + Math.cos(a) * r] as const;
    });
  panel(g, [ring(x0), ring(x1)], c, false);
}

function nose(paint: GeoBuilder, trim: GeoBuilder, livery: boolean): void {
  // Forward-leaning front panel.
  const top = belt(NOSE) + 0.022;
  const face = (y: number): number => NOSE + 0.035 * smoothstep(0.3, 0.74, y);
  const rows: P3[][] = [];
  for (const y of [0.3, 0.42, 0.55, 0.68, top]) {
    const row: P3[] = [];
    for (let j = 0; j <= 10; j++) {
      const q = (j / 10) * 2 - 1;
      const w = halfWidth(NOSE, Math.min(y, belt(NOSE))) - (y === top ? 0.035 : 0);
      row.push(
        y === top ? [NOSE, y + 0.027 * (1 - q * q), q * w] : [face(y) + 0.03 * (1 - q * q) - 0.03, y, q * w],
      );
    }
    rows.push(row);
  }
  panel(paint, rows, WHITE, true);
  // Full-width black grille with slats and four round lamps.
  const gx = NOSE + 0.034;
  const w = 0.69;
  trim.box(gx - 0.03, 0.525, -w, gx + 0.006, 0.705, w, shade(BLACK, 0.8), { bottom: true });
  for (let i = 0; i < 4; i++) {
    const y = 0.55 + i * 0.04;
    trim.box(gx, y, -0.3, gx + 0.018, y + 0.012, 0.3, shade(BLACK, 2.1), { bottom: true });
  }
  for (const [y0, y1] of [
    [0.51, 0.527],
    [0.703, 0.72],
  ] as const)
    trim.box(gx - 0.03, y0, -w - 0.015, gx + 0.022, y1, w + 0.015, CHROME, { bottom: true });
  for (const s of [-1, 1]) {
    trim.box(gx - 0.03, 0.51, s * (w + 0.008) - 0.009, gx + 0.022, 0.72, s * (w + 0.008) + 0.009, CHROME);
    for (const z of [0.405, 0.59]) {
      tube(trim, gx - 0.01, gx + 0.03, 0.615, s * z, 0.088, CHROME);
      disc(trim, gx + 0.022, 0.615, s * z, 0.084, 1, shade(CHROME, 0.55));
    }
    if (livery) {
      // Rally lamps on the bumper.
      tube(trim, NOSE + 0.1, NOSE + 0.21, 0.55, s * 0.2, 0.108, shade(BLACK, 1.3), 20);
      disc(trim, NOSE + 0.1, 0.55, s * 0.2, 0.108, -1, shade(BLACK, 1.1), undefined, 20);
      trim.box(NOSE + 0.13, 0.42, s * 0.2 - 0.02, NOSE + 0.17, 0.46, s * 0.2 + 0.02, BLACK);
    }
    // Indicators below the bumper line.
    trim.box(NOSE + 0.0, 0.315, s * 0.52 - 0.09, NOSE + 0.022, 0.355, s * 0.52 + 0.09, rgb(0xf39a35), {
      bottom: true,
    });
  }
  // Air dam.
  paint.box(NOSE - 0.12, 0.2, -0.7, NOSE + 0.02, 0.31, 0.7, WHITE, { bottom: true });
  trim.box(NOSE - 0.0, 0.215, -0.34, NOSE + 0.025, 0.285, 0.34, shade(BLACK, 0.8));
  bumper(trim, 1);
}

function bumper(trim: GeoBuilder, dir: 1 | -1): void {
  const end = dir > 0 ? NOSE : TAIL;
  const x0 = end + dir * 0.02;
  const y = dir > 0 ? 0.37 : 0.42;
  const profile = [
    [0, 0.0],
    [0.09, 0.012],
    [0.1, 0.05],
    [0.09, 0.088],
    [0, 0.1],
  ] as const;
  const path: [number, number, number, number][] = [];
  const w = 0.705;
  const back = dir > 0 ? NOSE - 0.32 : TAIL + 0.32;
  // Wraps from one flank to the other: [x, z, outward x, outward z].
  path.push(
    [back, -w - 0.045, 0, -0.35],
    [end - dir * 0.05, -w - 0.03, 0, -0.45],
    [x0, -w + 0.05, dir * 0.8, -0.6],
  );
  path.push([x0 + dir * 0.02, 0, dir, 0]);
  path.push(
    [x0, w - 0.05, dir * 0.8, 0.6],
    [end - dir * 0.05, w + 0.03, 0, 0.45],
    [back, w + 0.045, 0, 0.35],
  );
  const rows = profile.map(([o, h]) =>
    path.map(([x, z, ox, oz]) => [x + ox * o, y + h, z + oz * o] as const),
  );
  panel(trim, rows, shade(BLACK, 1.35), dir > 0);
  const bright = rows[2]!.map(
    (p, i) => [p[0] + path[i]![2] * 0.004, p[1] - 0.012, p[2] + path[i]![3] * 0.004] as const,
  );
  const bright2 = bright.map((p) => [p[0], p[1] + 0.024, p[2]] as const);
  panel(trim, [bright, bright2], CHROME, dir > 0);
}

function tail(paint: GeoBuilder, trim: GeoBuilder): void {
  const top = belt(TAIL) + 0.022;
  const rows: P3[][] = [];
  for (const y of [0.39, 0.48, 0.62, 0.76, top]) {
    const row: P3[] = [];
    for (let j = 0; j <= 10; j++) {
      const q = (j / 10) * 2 - 1;
      const w = halfWidth(TAIL, Math.min(y, belt(TAIL))) - (y === top ? 0.035 : 0);
      row.push(y === top ? [TAIL, y + 0.019 * (1 - q * q), q * w] : [TAIL - 0.022 * (1 - q * q), y, q * w]);
    }
    rows.push(row);
  }
  panel(paint, rows, WHITE, false);
  const x = TAIL - 0.026;
  trim.box(x - 0.004, 0.565, -0.72, x + 0.04, 0.765, 0.72, shade(BLACK, 1.0), { bottom: true });
  for (const s of [-1, 1]) {
    // Amber and reverse sections; the red lamps are separate so they can light up.
    trim.box(x - 0.014, 0.585, s * 0.62 - 0.06, x, 0.745, s * 0.62 + 0.06, rgb(0xf09a3c), { bottom: true });
    trim.box(x - 0.014, 0.585, s * 0.3 - 0.045, x, 0.745, s * 0.3 + 0.045, rgb(0xf3ece0), { bottom: true });
    tube(trim, TAIL - 0.1, TAIL + 0.1, 0.33, s > 0 ? 0.34 : 0.43, 0.032, CHROME, 12);
  }
  // Ducktail.
  const lip: P3[][] = [];
  for (const [dx, dy] of [
    [0.24, 0.02],
    [0.1, 0.05],
    [-0.015, 0.105],
    [-0.03, 0.095],
    [0.0, 0.0],
  ] as const) {
    lip.push(
      Array.from({ length: 9 }, (_, j) => {
        const q = (j / 8) * 2 - 1;
        return [TAIL + dx + 0.03 * q * q, belt(TAIL) + dy + 0.012, q * 0.71] as const;
      }),
    );
  }
  panel(trim, lip, shade(BLACK, 1.2), true);
  trim.box(TAIL + 0.04, 0.27, -0.56, TAIL + 0.14, 0.42, 0.56, shade(BLACK, 0.9), { bottom: true });
  bumper(trim, -1);
  // Mud flaps.
  for (const s of [-1, 1])
    trim.box(
      AXLE_R - ARCH_R - 0.07,
      0.2,
      s * 0.7 - 0.09,
      AXLE_R - ARCH_R - 0.05,
      0.36,
      s * 0.7 + 0.09,
      shade(BLACK, 1.1),
    );
}

function wheel(): BufferGeometry {
  const g = new GeoBuilder();
  const R = SPEC.wheelRadius;
  const n = 28;
  // Axle along z; outer face at +z.
  const lathe = (profile: readonly (readonly [number, number])[], c: Rgb): void => {
    const rows = profile.map(([r, z]) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return [Math.cos(a) * r, Math.sin(a) * r, z] as const;
      }),
    );
    panel(g, rows, c, true);
  };
  lathe(
    [
      [0.205, -0.09],
      [0.27, -0.1],
      [R - 0.015, -0.085],
      [R, -0.05],
      [R, 0.05],
      [R - 0.015, 0.085],
      [0.27, 0.1],
      [0.212, 0.09],
    ],
    RUBBER,
  );
  // White tyre lettering, abstracted to dashes.
  for (let i = 0; i < 4; i++) {
    const a0 = (i / 4) * Math.PI * 2 + 0.2;
    for (let k = 0; k < 3; k++) {
      const a = a0 + k * 0.14;
      const b = a + 0.1;
      const p = (r: number, t: number): P3 => [Math.cos(t) * r, Math.sin(t) * r, 0.1015];
      g.quad(p(0.243, a), p(0.27, a), p(0.27, b), p(0.243, b), shade(CREAM, 0.85));
    }
  }
  const gold = rgb(0xf3e6cc);
  lathe(
    [
      [0.215, 0.088],
      [0.208, 0.098],
      [0.19, 0.092],
      [0.18, 0.03],
    ],
    gold,
  );
  // Dark barrel behind the spokes.
  const back = g.vertex([0, 0, 0.01], [0, 0, 1], shade(BLACK, 0.7));
  const ring: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    ring.push(g.vertex([Math.cos(a) * 0.19, Math.sin(a) * 0.19, 0.01], [0, 0, 1], shade(BLACK, 0.7)));
  }
  for (let i = 0; i < n; i++) g.face(back, ring[i]!, ring[i + 1]!);
  // Eight fat spokes.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const p = (r: number, w: number, z: number): P3 => [c * r - s * w, s * r + c * w, z];
    const A = p(0.05, -0.022, 0.078);
    const B = p(0.192, -0.034, 0.066);
    const C = p(0.192, 0.034, 0.066);
    const D = p(0.05, 0.022, 0.078);
    g.quad(A, B, C, D, gold);
    const low = (q: P3): P3 => [q[0], q[1], 0.015];
    g.quad(low(A), low(B), B, A, shade(gold, 0.6));
    g.quad(D, C, low(C), low(D), shade(gold, 0.6));
  }
  lathe(
    [
      [0.062, 0.06],
      [0.058, 0.088],
      [0.035, 0.098],
      [0.0, 0.1],
    ],
    gold,
  );
  // Brake disc and inner face.
  for (const [r, z, c] of [[0.2, -0.08, shade(BLACK, 0.7)]] as const) {
    const m = g.vertex([0, 0, z], [0, 0, -1], c);
    const rr: number[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      rr.push(g.vertex([Math.cos(a) * r, Math.sin(a) * r, z], [0, 0, -1], c));
    }
    for (let i = 0; i < n; i++) g.face(m, rr[i + 1]!, rr[i]!);
  }
  return g.build();
}

function plateTexture(text: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#fbf3e2';
  c.fillRect(0, 0, 256, 64);
  c.strokeStyle = '#2f2838';
  c.lineWidth = 4;
  c.strokeRect(4, 4, 248, 56);
  c.fillStyle = '#2f2838';
  c.font = '600 50px "Barlow Condensed", "Arial Narrow", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 128, 35);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function numberTexture(text: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#2f2838';
  c.font = '600 112px "Barlow Condensed", "Arial Narrow", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 64, 70);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export interface CarGeometry {
  /** White vertex colours, tinted by the paint colour. */
  paint: BufferGeometry;
  trim: BufferGeometry;
}

/** One-piece body plus wheels, for parked cars. */
export function parkedCarGeometry(): CarGeometry {
  const paint = new GeoBuilder();
  const trim = new GeoBuilder();
  body(paint, trim, false);
  for (const s of [-1, 1]) {
    for (const z of [0.405, 0.59]) disc(trim, NOSE + 0.057, 0.615, s * z, 0.074, 1, CREAM);
    trim.box(TAIL - 0.042, 0.585, s * 0.455 - 0.1, TAIL - 0.026, 0.745, s * 0.455 + 0.1, rgb(0xa8201c), {
      bottom: true,
    });
  }
  const R = SPEC.wheelRadius;
  for (const x of [AXLE_F, AXLE_R]) {
    for (const s of [-1, 1]) {
      const z = s * SPEC.halfTrack;
      const n = 14;
      const outer = z + s * 0.09;
      const circle = (r: number, zz: number): P3[] =>
        Array.from({ length: n + 1 }, (_, i) => {
          const a = (i / n) * Math.PI * 2;
          return [x + Math.cos(a) * r, R + Math.sin(a) * r, zz] as const;
        });
      panel(trim, [circle(R, z - s * 0.09), circle(R, outer)], RUBBER, s > 0);
      panel(trim, [circle(R, outer), circle(0.2, outer)], RUBBER, s > 0);
      panel(trim, [circle(0.2, outer - s * 0.01), circle(0.001, outer - s * 0.01)], shade(CREAM, 0.7), s > 0);
    }
  }
  return { paint: paint.build(), trim: trim.build() };
}

export class CarModel {
  /** Origin at ride height, matching the simulated body. */
  readonly root = new Group();
  private readonly body = new Group();
  private readonly wheels: { steer: Group; spin: Group }[] = [];
  private readonly paint: MeshPhysicalMaterial;
  private readonly brakeLamps: MeshStandardMaterial;
  private readonly headLamps: MeshStandardMaterial;

  constructor() {
    const paintGeo = new GeoBuilder();
    const trimGeo = new GeoBuilder();
    body(paintGeo, trimGeo, true);
    this.paint = new MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.52,
      metalness: 0,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.62,
    });
    const trim = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.34,
      metalness: 0.05,
      envMapIntensity: 0.75,
    });
    const shell = new Mesh(paintGeo.build(), this.paint);
    const fittings = new Mesh(trimGeo.build(), trim);
    this.body.add(shell, fittings);

    this.brakeLamps = new MeshStandardMaterial({
      color: 0xa8201c,
      emissive: 0xff2a12,
      emissiveIntensity: 0.12,
      roughness: 0.4,
    });
    this.headLamps = new MeshStandardMaterial({
      color: 0xfff3d6,
      emissive: 0xffe3ae,
      emissiveIntensity: 0.55,
      roughness: 0.25,
    });
    const red = new GeoBuilder();
    for (const s of [-1, 1]) {
      red.box(TAIL - 0.042, 0.585, s * 0.455 - 0.1, TAIL - 0.026, 0.745, s * 0.455 + 0.1, WHITE, {
        bottom: true,
      });
    }
    const lamps = new GeoBuilder();
    for (const s of [-1, 1]) {
      for (const z of [0.405, 0.59]) disc(lamps, NOSE + 0.057, 0.615, s * z, 0.074, 1, WHITE);
      disc(lamps, NOSE + 0.205, 0.55, s * 0.2, 0.097, 1, WHITE, undefined, 20);
    }
    this.body.add(new Mesh(red.build(), this.brakeLamps), new Mesh(lamps.build(), this.headLamps));

    const plate = new MeshLambertMaterial({ map: plateTexture('LD·077') });
    const plateGeo = new PlaneGeometry(0.44, 0.11);
    for (const dir of [1, -1]) {
      const mesh = new Mesh(plateGeo, plate);
      mesh.position.set(dir > 0 ? NOSE + 0.145 : TAIL - 0.034, dir > 0 ? 0.415 : 0.665, 0);
      mesh.rotation.y = (dir * Math.PI) / 2;
      if (dir < 0) mesh.scale.setScalar(0.96);
      this.body.add(mesh);
    }
    const digits = new MeshLambertMaterial({
      map: numberTexture('77'),
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    for (const s of [1, -1]) {
      const mesh = new Mesh(new PlaneGeometry(0.27, 0.27), digits);
      mesh.position.set(0.05, 0.628, s * (halfWidth(0.05, 0.63) + 0.0135));
      mesh.rotation.y = s > 0 ? 0 : Math.PI;
      this.body.add(mesh);
    }

    const wheelGeo = wheel();
    const rubber = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, envMapIntensity: 0.5 });
    for (let i = 0; i < 4; i++) {
      const steer = new Group();
      const mesh = new Mesh(wheelGeo, rubber);
      steer.position.set(i < 2 ? AXLE_F : AXLE_R, 0, i % 2 ? SPEC.halfTrack : -SPEC.halfTrack);
      const spin = new Group();
      if (i % 2 === 0) mesh.rotation.y = Math.PI;
      spin.add(mesh);
      steer.add(spin);
      this.wheels.push({ steer, spin });
      this.root.add(steer);
    }
    this.body.position.y = -SPEC.ride;
    this.root.add(this.body);
    this.root.rotation.order = 'YZX';
    this.root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      // The shell is open underneath, so its outer faces have to cast too.
      (o.material as Material).shadowSide = DoubleSide;
    });
  }

  setPose(x: number, y: number, z: number, yaw: number, pitch: number, roll: number): void {
    this.root.position.set(x, y, z);
    this.root.rotation.set(-roll, -yaw, pitch);
  }

  setWheel(i: number, compression: number, spin: number, steer: number): void {
    const w = this.wheels[i]!;
    w.steer.position.y = compression;
    w.steer.rotation.y = -steer;
    w.spin.rotation.z = -spin;
  }

  setPaint(hex: number): void {
    this.paint.color = new Color(hex);
  }

  setLights(braking: boolean, reversing: boolean): void {
    this.brakeLamps.emissiveIntensity = braking && !reversing ? 3.2 : 0.12;
  }
}
