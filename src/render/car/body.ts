/** Panels, glasshouse, brightwork and markings, wherever the design in use puts them. */
import { lerp, smoothstep } from '../../core/math';
import {
  add3,
  bar,
  ellipsoid,
  lathe,
  lens,
  lift,
  mix3,
  moulding,
  ribbon,
  roundBox,
  sheet,
  type Spot,
  steps,
  torus,
  unit3,
} from '../curves';
import { type GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';
import { BLACK, type Bumper, CHROME, CREAM } from './design';
import { fit } from './fittings';
import {
  across,
  cabin,
  cabinAcross,
  cabinAlong,
  D,
  deck,
  edgeY,
  flank,
  lowerEdge,
  outlineX,
  roof,
  skin,
  uAt,
} from './shape';

export const RUBBER = rgb(0x1b1c1d);
export const AMBER = rgb(0xd2731c);
const GLASS = rgb(0x121a20);
const WHITE: Rgb = [1, 1, 1];
export const SIDES = [1, -1] as const;

export interface CarParts {
  /** White vertex colours, tinted by the paint colour. */
  paint: GeoBuilder;
  trim: GeoBuilder;
  glass: GeoBuilder;
  headLamps: GeoBuilder;
  brakeLamps: GeoBuilder;
  /** Lenses of the turn indicators, for `SIDES` in turn. Part of the trim if left out. */
  blinkers?: readonly [GeoBuilder, GeoBuilder];
  /** What is painted on the flanks and makes way for stickers. Part of the trim if left out. */
  art?: GeoBuilder;
}

const blinker = (c: CarParts, s: 1 | -1): GeoBuilder => c.blinkers?.[s > 0 ? 0 : 1] ?? c.trim;

export interface CarStyle {
  /** Rally stripes, number, sun strip, spot lamps and the other fittings of the player's car. */
  livery: boolean;
  /** 1 for the car on screen all the time, less for those standing at the kerb. */
  detail: number;
}

export function buildBody(c: CarParts, style: CarStyle): void {
  // Seen from far down the street, only the shape, the glass and the lamps matter.
  const distant = style.detail < 0.25;
  const n = (count: number, least = 2): number =>
    Math.max(distant ? Math.ceil(least * 0.6) : least, Math.round(count * style.detail));
  shell(c, n);
  glasshouse(c, style, n);
  if (!distant) for (const s of SIDES) sideTrim(c, style, s, n);
  nose(c, style, n);
  tail(c, style, n);
  if (!distant) deckTrim(c, style, n);
  if (!distant) fit(c, n);
  // Shell innards: nothing should be see-through under the arches.
  const [x0, x1, top] = D.core;
  c.trim.box(x0, D.sill[0] - 0.032, -0.5, x1, top, 0.5, shade(BLACK, 0.6), { bottom: true });
  const wide = D.waist - 0.096;
  c.trim.box(
    D.axleR + D.archR + 0.04,
    D.sill[0] - 0.017,
    -wide,
    D.axleF - D.archR - 0.04,
    D.sill[0] + 0.068,
    wide,
    shade(BLACK, 0.7),
    { bottom: true },
  );
}

export type Count = (count: number, least?: number) => number;

/** Rounds the corners of an open or closed 2D path. */
export function fillet(
  points: readonly (readonly [number, number])[],
  r: number,
  closed = false,
  seg = 5,
  span = 0.08,
): [number, number][] {
  const n = points.length;
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const p = points[i]!;
    if (!closed && (i === 0 || i === n - 1)) {
      out.push([p[0], p[1]]);
      continue;
    }
    const a = points[(i + n - 1) % n]!;
    const b = points[(i + 1) % n]!;
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]);
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const k = Math.min(r, la * 0.5, lb * 0.5);
    const s = [p[0] + ((a[0] - p[0]) / la) * k, p[1] + ((a[1] - p[1]) / la) * k] as const;
    const e = [p[0] + ((b[0] - p[0]) / lb) * k, p[1] + ((b[1] - p[1]) / lb) * k] as const;
    for (let j = 0; j <= seg; j++) {
      const t = j / seg;
      const u = 1 - t;
      out.push([
        u * u * s[0] + 2 * u * t * p[0] + t * t * e[0],
        u * u * s[1] + 2 * u * t * p[1] + t * t * e[1],
      ]);
    }
  }
  // Subdivide long runs so the path can follow a curved surface.
  const fine: [number, number][] = [];
  const count = closed ? out.length : out.length - 1;
  for (let i = 0; i < count; i++) {
    const a = out[i]!;
    const b = out[(i + 1) % out.length]!;
    const m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / span));
    for (let j = 0; j < m; j++) fine.push([lerp(a[0], b[0], j / m), lerp(a[1], b[1], j / m)]);
  }
  if (!closed) fine.push(out[out.length - 1]!);
  return fine;
}

/** Fills a rounded rectangle in surface coordinates. Rows run along the second coordinate. */
export function pane(
  g: GeoBuilder,
  at: (a: number, b: number) => Spot,
  edge: (b: number) => [number, number],
  b0: number,
  b1: number,
  r: number,
  color: Rgb | ((p: P3) => Rgb),
  cols: number,
  rows: number,
): void {
  const bs: number[] = [];
  const arc = Math.max(2, Math.round(rows / 2));
  for (let i = 0; i <= arc; i++) bs.push(b0 + r * (1 - Math.cos((i / arc) * (Math.PI / 2))));
  for (let i = 1; i < rows; i++) bs.push(lerp(b0 + r, b1 - r, i / rows));
  for (let i = 0; i <= arc; i++) bs.push(b1 - r * (1 - Math.sin((i / arc) * (Math.PI / 2))));
  sheet(
    g,
    bs.length,
    cols + 1,
    (i, j) => {
      const b = bs[i]!;
      const d = Math.min(b - b0, b1 - b);
      const cut = d < r ? r - Math.sqrt(Math.max(0, r * r - (r - d) ** 2)) : 0;
      const [lo, hi] = edge(b);
      return at(lerp(lo + cut, hi - cut, j / cols), b);
    },
    color,
  );
}

function shell({ paint, trim }: CarParts, n: Count): void {
  const xs = new Set<number>();
  const arc = n(13, 6);
  for (const a of [D.axleF, D.axleR]) {
    for (let i = 0; i <= arc; i++) xs.add(a + Math.cos((i / arc) * Math.PI) * D.archR);
    for (const s of SIDES) {
      xs.add(a + s * (D.archR + 0.001));
      xs.add(a + s * (D.archR + 0.13));
      if (n(2, 1) > 1) xs.add(a + s * (D.archR + 0.06));
    }
  }
  for (const x of steps(D.axleR + D.archR + 0.158, D.axleF - D.archR - 0.158, n(18, 2))) xs.add(x);
  const us = [...xs].filter((x) => x > D.tail + 0.05 && x < D.nose - 0.05).map(uAt);
  const reach = Math.max(...us);
  const back = Math.min(...us);
  const caps = n(12, 5);
  for (let i = 1; i <= caps; i++) {
    us.push(lerp(reach, 2, i / caps), lerp(back, -1, i / caps));
  }
  us.sort((a, b) => a - b);
  const rise = n(15, 4);
  const roll = n(6, 3);
  for (const s of SIDES) {
    const low = us.map((u) => lowerEdge(outlineX(u)) - edgeY(u));
    sheet(
      paint,
      rise + roll + 1,
      us.length,
      (i, j) => skin(us[j]!, i <= rise ? low[j]! * (1 - i / rise) : (i - rise) / roll, s),
      WHITE,
    );
    // The lower edge folds inwards, which gives the arches a rolled lip.
    sheet(
      paint,
      2,
      us.length,
      (i, j) => {
        const e = skin(us[j]!, low[j]!, s);
        const inward = i * 0.045;
        const x = outlineX(us[j]!);
        const a = Math.abs(x - D.axleF) < Math.abs(x - D.axleR) ? D.axleF : D.axleR;
        const inArch = Math.abs(x - a) < D.archR;
        const n1: P3 = inArch ? unit3([a - x, D.archY - e.p[1], 0]) : [0, -1, 0];
        return { p: [e.p[0] - e.n[0] * inward, e.p[1], e.p[2] - e.n[2] * inward], n: n1 };
      },
      shade(WHITE, 0.8),
    );
    for (const a of [D.axleF, D.axleR]) {
      const m = n(14, 8);
      sheet(
        trim,
        2,
        m + 1,
        (i, j) => {
          const t = lerp(-0.25, Math.PI + 0.25, j / m);
          const x = a + Math.cos(t) * (D.archR + 0.004);
          const y = D.archY + Math.sin(t) * (D.archR + 0.004);
          const e = flank(x, Math.max(D.sill[0] + 0.008, y), s);
          return { p: [x, y, i ? s * 0.5 : e.p[2] - s * 0.03], n: [-Math.cos(t), -Math.sin(t), 0] };
        },
        shade(BLACK, 0.6),
      );
    }
  }
  // Bonnet and boot lid, running into the rolled shoulders.
  const wide = n(20, 8);
  const lid = (from: number, to: number, count: number): void => {
    const u = steps(from, to, count);
    sheet(
      paint,
      count + 1,
      wide + 1,
      (i, j) => {
        const e = skin(u[i]!, 1, 1);
        // Tucked a little under the shoulder, so no light shows between them.
        return deck(e.p[0], lerp(-1, 1, j / wide) * (e.p[2] + 0.006));
      },
      WHITE,
    );
  };
  // From just under the screens, which may reach past the straight part of the flanks.
  const front = uAt(D.cabin.front[0] - 0.28);
  const rear = uAt(D.cabin.rear[0] + 0.35);
  if (front < 1) lid(front, 1, n(4));
  lid(Math.max(front, 1), 2, n(20, 8));
  if (rear > 0) lid(rear, 0, n(2));
  lid(Math.min(rear, 0), -1, n(16, 7));
}

// --- Cabin and glass ---------------------------------------------------------------------------

/** Windows as [rear edge, front edge] along the car (sides) or across it (screens). */
const SIDE_T = [0.1, 0.885] as const;
const SCREEN_T = [0.075, 0.915] as const;

const gradient = (p: P3): Rgb => {
  const [low, high] = D.cabin.y;
  return shade(GLASS, 0.85 + 0.6 * smoothstep(lerp(low, high, 0.35), high + 0.018, p[1]));
};

function glasshouse({ paint, trim, glass }: CarParts, { livery }: CarStyle, n: Count): void {
  const rally = livery && D.id === 'rondine';
  const { windows, divided, screens } = D.cabin;
  const [glassF, glassR] = screens;
  const upper = D.upper ? trim : paint;
  const tone = D.upper ?? WHITE;
  const rows = n(10, 4);
  for (const s of SIDES) {
    /** Strip of bodywork between two edges given as cabin parameters. */
    const fill = (
      lo: (t: number) => number,
      hi: (t: number) => number,
      t0: number,
      t1: number,
      cols: number,
      count = rows,
    ): void =>
      sheet(
        upper,
        count + 1,
        cols + 1,
        (i, j) => {
          const t = lerp(t0, t1, i / count);
          return cabin(lerp(lo(t), hi(t), j / cols), t, s);
        },
        tone,
      );
    const [s0, s1] = SIDE_T;
    const [c0, c1] = SCREEN_T;
    const tail1 = (): number => cabinAcross(glassR, false);
    const nose0 = (): number => cabinAcross(glassF, true);
    const edges = windows.map(([r0, r1, f0, f1]) => (t: number): [number, number] => [
      lerp(r0, r1, t),
      lerp(f0, f1, t),
    ]);
    // Pillars, from the back to the front. Then the bands above and below the glass.
    let behind: (t: number) => number = tail1;
    edges.forEach((edge, i) => {
      fill(behind, (t) => cabinAlong(edge(t)[0], t), s0, s1, i ? 1 : n(8, 4));
      behind = (t) => cabinAlong(edge(t)[1], t);
    });
    fill(behind, nose0, s0, s1, n(4, 2));
    const all = n(34, 14);
    fill(tail1, nose0, -0.02, s0, all, 1);
    fill(tail1, nose0, s1, 1, all, 1);
    fill(() => -1, tail1, -0.02, c0, n(10, 4), 1);
    fill(() => -1, tail1, c1, 1, n(10, 4), 1);
    fill(nose0, () => 2, -0.02, c0, n(10, 4), 1);
    fill(nose0, () => 2, c1, 1, n(10, 4), 1);

    // Side windows with rubber seals and a bright bead.
    const side = (a: number, t: number): Spot => cabin(cabinAlong(a, t), t, s);
    for (const edge of edges) {
      pane(glass, side, edge, s0, s1, 0.1, gradient, n(8, 4), n(6, 3));
      const loop = fillet(
        [
          [edge(s0)[0], s0],
          [edge(s0)[1], s0],
          [edge(s1)[1], s1],
          [edge(s1)[0], s1],
        ],
        0.055,
        true,
        n(5, 2),
        n(100) > 25 ? 0.09 : 0.8,
      ).map(([a, t]) => side(a, t));
      ribbon(trim, loop, 0.034, shade(BLACK, 1.1), 0.003, true);
      if (n(4, 1) > 2) {
        bar(trim, outside(loop, 0.02), 0.0055, D.bright, 5, true);
      }
    }
    if (n(100) <= 25) continue;
    // Quarter-light divider.
    if (divided)
      ribbon(
        trim,
        steps(s0, s1 - 0.08, 6).map((t) => side(lerp(0.36, 0.1, t), t)),
        0.018,
        shade(BLACK, 1.2),
        0.004,
      );
    if (!D.gutter) continue;
    // Rain gutter.
    const gutter = steps(-0.36, 1.3, n(26, 10)).map((u) => cabin(u, 1, s));
    bar(
      trim,
      gutter.map((e) => add3(e.p, e.n, 0.004)),
      0.0075,
      D.bright,
      n(5, 3),
    );
  }

  // Windscreen and rear window, wrapping round towards the pillars.
  const [c0, c1] = SCREEN_T;
  for (const front of [true, false]) {
    const q = front ? glassF : glassR;
    const at = (a: number, t: number, out = 0): Spot =>
      cabin(cabinAcross(Math.abs(a), front), t, a < 0 ? -1 : 1, out);
    pane(glass, at, () => [-q, q], c0, c1, 0.09, gradient, n(20, 8), n(6, 3));
    const loop = fillet(
      [
        [-q, c0],
        [q, c0],
        [q, c1],
        [-q, c1],
      ],
      0.11,
      true,
      n(6, 2),
      n(100) > 25 ? 0.1 : 0.45,
    ).map(([a, t]) => at(a, t));
    ribbon(trim, loop, 0.045, shade(BLACK, 1.1), 0.003, true);
    if (n(4, 1) > 2) bar(trim, outside(loop, 0.026), 0.006, D.bright, 5, true);
    if (front && rally) {
      const m = 20;
      sheet(trim, 3, m + 1, (i, j) => at(lerp(-0.845, 0.845, j / m), lerp(0.73, 0.885, i / 2), 0.004), CREAM);
    }
    if (!front && livery) {
      // Heater wires.
      for (const t of steps(0.26, 0.74, 5)) {
        ribbon(
          trim,
          steps(-0.7, 0.7, 14).map((a) => at(a, t)),
          0.005,
          rgb(0xb98a55),
          0.003,
        );
      }
    }
  }

  // Roof skin, rolling over from the gutters.
  const us = steps(-1, 2, n(48, 20));
  const roll = n(5, 3);
  for (const s of SIDES) {
    sheet(upper, roll + 1, us.length, (i, j) => cabin(us[j]!, 1 + i / roll, s), tone);
  }
  const wide = n(14, 6);
  sheet(
    upper,
    us.length,
    wide + 1,
    (i, j) => {
      const e = cabin(us[i]!, 2, 1);
      return roof(e.p[0], lerp(-1, 1, j / wide) * (e.p[2] + 0.004));
    },
    tone,
  );
  if (!rally) return;
  for (const s of SIDES) {
    for (const [a, b] of [
      [0.055, 0.225],
      [0.25, 0.27],
    ] as const) {
      stripe(trim, (x, z) => roof(x, z, 0.004), -0.86, 0.125, s * a, s * b, 16);
    }
  }
  // Roof vent, aerial.
  sheet(
    trim,
    5,
    9,
    (i, j) => {
      const a = lerp(-1, 1, j / 8);
      const k = i / 4;
      const base = roof(lerp(0.02, -0.16, k), a * 0.13);
      const h = 0.045 * (1 - a ** 4) * Math.sin(k * Math.PI * 0.62);
      return { p: add3(base.p, base.n, h - 0.003), n: unit3([1 - 1.7 * k, 1, a * 0.7]) };
    },
    shade(BLACK, 1.5),
  );
  const mast = roof(-0.66, 0.36);
  lens(trim, mast.p, mast.n, 0.02, 0.018, BLACK, 10, 2);
  bar(trim, [mast.p, [-0.8, 1.6, 0.365], [-1.02, 1.86, 0.37]], (t) => 0.0055 - 0.003 * t, BLACK, 5);
}

/** Shifts a loop of spots outwards in the surface, away from its middle. */
function outside(loop: readonly Spot[], d: number): P3[] {
  const mid = loop.reduce<P3>((a, s) => add3(a, s.p), [0, 0, 0]).map((v) => v / loop.length) as unknown as P3;
  return loop.map((s, i) => {
    const a = loop[(i + loop.length - 1) % loop.length]!.p;
    const b = loop[(i + 1) % loop.length]!.p;
    const t = unit3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const o: P3 = [
      t[1] * s.n[2] - t[2] * s.n[1],
      t[2] * s.n[0] - t[0] * s.n[2],
      t[0] * s.n[1] - t[1] * s.n[0],
    ];
    const away = (s.p[0] - mid[0]) * o[0] + (s.p[1] - mid[1]) * o[1] + (s.p[2] - mid[2]) * o[2];
    return add3(add3(s.p, o, away < 0 ? -d : d), s.n, 0.004);
  });
}

/** Painted band on a horizontal surface. */
export function stripe(
  g: GeoBuilder,
  at: (x: number, z: number) => Spot,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  n: number,
  color = CREAM,
): void {
  sheet(g, n + 1, 4, (i, j) => at(lerp(x0, x1, i / n), lerp(z0, z1, j / 3)), color);
}

// --- Flanks ------------------------------------------------------------------------------------

function sideTrim(c: CarParts, { livery }: CarStyle, s: 1 | -1, n: Count): void {
  const { paint, trim } = c;
  const rally = livery && D.id === 'rondine';
  const seam = shade(BLACK, 0.9);
  const line = (points: readonly (readonly [number, number])[], r: number): Spot[] =>
    fillet(points, r, false, n(5, 2), 0.1).map(([x, y]) => flank(x, y, s));
  const over = (x: number): Spot[] => steps(0, 0.9, n(4, 2)).map((g) => skin(uAt(x), g, s));
  const top = (x: number): number => edgeY(uAt(x));
  const band = (x0: number, x1: number, y0: number, y1: number, c: Rgb): void => {
    const cols = n(30, 3);
    sheet(
      trim,
      4,
      cols + 1,
      (i, j) => {
        // Half-round ends.
        const v = i / 3;
        const cap = Math.min((y1 - y0) / 2, 0.05) * (1 - Math.sqrt(1 - (2 * v - 1) ** 2));
        return flank(lerp(x0 + cap, x1 - cap, j / cols), lerp(y0, y1, v), s, 0.0045);
      },
      c,
    );
  };

  // Doors: rounded panel gaps down from the glass and back up.
  const { front, rear, low, handle, second } = D.door;
  const gap = (from: number, to: number, bottom: number, swept: number): void =>
    ribbon(
      trim,
      [
        ...over(from).reverse(),
        ...line(
          [
            [from, top(from)],
            [from + swept / 3, bottom],
            [to + 0.05, bottom],
            [to - swept, bottom + 0.26],
            [to, top(to)],
          ],
          0.12,
        ),
        ...over(to),
      ],
      0.011,
      seam,
      0.0025,
    );
  gap(front, rear, low, 0.03);
  if (second) gap(second[0], second[1], D.sill[0] + 0.12, 0);
  // Front wing joint.
  const joint = front + 0.12;
  if (joint < D.axleF - D.archR - 0.1)
    ribbon(
      trim,
      line(
        [
          [joint, D.sill[0] + 0.038],
          [joint + 0.03, 0.6],
          [joint, top(joint)],
        ],
        0.1,
      ),
      0.008,
      seam,
      0.0025,
    );
  const x0 = D.axleR + D.archR + 0.09;
  const x1 = D.axleF - D.archR - 0.09;
  if (rally) {
    band(x0, x1, 0.4, 0.5, CREAM);
    band(x0, x1, 0.355, 0.376, CREAM);
    band(x0, x1, 0.524, 0.534, CREAM);
  }
  // Sill moulding with rolled ends.
  if (D.moulding)
    moulding(
      trim,
      steps(x0 + 0.02, x1 - 0.02, n(14, 4)).map((x) => flank(x, D.moulding!, s)),
      [
        [0, -0.016],
        [0.012, -0.011],
        [0.016, 0],
        [0.012, 0.011],
        [0, 0.016],
      ],
      D.bright,
      (t) => Math.min(1, Math.sqrt(Math.max(0, Math.min(t, 1 - t) * 24))),
    );
  // Waist chrome along the base of the glass.
  bar(
    trim,
    steps(-0.34, 1.24, n(22, 8)).map((u) => {
      const e = cabin(u, 0.045, s);
      return add3(e.p, e.n, 0.004);
    }),
    0.008,
    D.bright,
    n(5, 3),
  );

  // Handle: a little bridge over a dished recess.
  const [hx, hy] = handle;
  const lock = flank(hx, hy, s);
  ellipsoid(trim, add3(lock.p, lock.n, -0.004), [0.085, 0.024, 0.009], shade(BLACK, 0.8), n(12, 6), n(4, 2));
  bar(
    trim,
    [
      [-0.085, 0.002],
      [-0.07, 0.02],
      [0, 0.026],
      [0.07, 0.02],
      [0.085, 0.002],
    ].map(([x, o]) => flank(hx + x!, hy + 0.008, s, o).p),
    0.0095,
    D.bright,
    n(6, 4),
  );
  const key = flank(hx - 0.11, hy - 0.005, s, 0.002);
  lens(trim, key.p, key.n, 0.012, 0.006, D.bright, 8, 2);
  // Round side repeater.
  if (D.repeater) {
    const rep = flank(...D.repeater, s);
    torus(trim, rep.p, rep.n, 0.026, 0.006, D.bright, n(14, 6), n(5, 3));
    lens(blinker(c, s), rep.p, rep.n, 0.025, 0.014, AMBER, n(12, 6), 2);
  }

  // Bullet mirror on a curved stalk.
  const [mx, my, mz] = D.mirror;
  const foot = skin(uAt(mx - 0.04), 0.72, s);
  const head: P3 = [mx, my, s * mz];
  bar(
    trim,
    [foot.p, add3(mix3(foot.p, head, 0.45), [0, 0.02, 0]), [mx, my - 0.03, s * (mz - 0.02)]],
    0.0105,
    D.bright,
    n(6, 4),
  );
  lathe(
    paint,
    [mx - 0.055, my, s * mz],
    [1, 0.05, s * 0.04],
    [
      [0.066, 0],
      [0.071, 0.02],
      [0.068, 0.055],
      [0.052, 0.095],
      [0.028, 0.122],
      [0, 0.13],
    ],
    n(18, 8),
    WHITE,
  );
  torus(trim, [mx - 0.055, my, s * mz], [1, 0.05, s * 0.04], 0.064, 0.006, D.bright, n(18, 8), n(5, 3));
  lens(trim, [mx - 0.052, my, s * mz], [-1, 0, 0], 0.062, 0.008, rgb(0xb9c4cf), n(16, 8), 2);

  // Wing vents: three slots behind the front wheel.
  if (D.vents && n(3, 0) > 2) {
    for (let i = 0; i < 3; i++) {
      ribbon(
        trim,
        steps(0.67, 0.72, 5).map((y) => flank(0.86 + 0.012 * i + (y - 0.67) * -0.4 + i * 0.024, y - 0.12, s)),
        0.013,
        seam,
        0.003,
      );
    }
  }
  if (rally) {
    roundel(trim, s);
    // Fuel filler, off-side only.
    if (s > 0) {
      const cap = flank(-1.3, 0.775, s);
      torus(trim, cap.p, cap.n, 0.048, 0.009, CHROME, 20, 6);
      lens(trim, cap.p, cap.n, 0.047, 0.018, shade(CHROME, 0.86), 18, 3);
      ellipsoid(trim, add3(cap.p, cap.n, 0.018), [0.034, 0.009, 0.006], CHROME, 8, 4);
    }
    // C-pillar louvres.
    for (let i = 0; i < 4; i++) {
      const t = 0.3 + i * 0.12;
      const mid = lerp(-1.2, -0.92, t);
      ribbon(
        trim,
        steps(-0.055, 0.055, 5).map((d) => cabin(cabinAlong(mid + d, t), t + d * 0.25, s)),
        0.014,
        seam,
        0.003,
      );
    }
  }
  if (!D.flaps) return;
  // Mud flap, softly curved.
  sheet(
    trim,
    4,
    5,
    (i, j) => {
      const y = lerp(D.archY + 0.042, D.sill[0] - 0.102, i / 3);
      return {
        p: [
          D.axleR - D.archR - 0.035 - 0.03 * (i / 3) ** 2,
          y,
          s * lerp(D.waist - 0.206, D.waist + 0.014, j / 4),
        ],
        n: [-1, 0.1, 0],
      };
    },
    shade(BLACK, 1.1),
  );
}

/** Race number disc on the door. */
function roundel(trim: GeoBuilder, s: number): void {
  const n = 30;
  sheet(
    trim,
    5,
    n + 1,
    (i, j) => {
      const r = (i / 4) * 0.168;
      const a = (j / n) * Math.PI * 2;
      return flank(0.05 + Math.cos(a) * r, 0.585 + Math.sin(a) * r, s, 0.006);
    },
    CREAM,
  );
}

// --- Nose --------------------------------------------------------------------------------------

/** Direction a lamp looks: mostly along the car, a little along the bodywork. */
const aim = (s: Spot, dir: 1 | -1, follow: number): P3 => unit3(mix3([dir, 0, 0], s.n, follow));

/** Lamp glass: a bright bowl with a shaded rim and the hint of a bulb. */
const fluted =
  (c: P3, r: number) =>
  (p: P3): Rgb => {
    const d = Math.hypot(p[1] - c[1], p[2] - c[2]) / r;
    const k =
      1 - 0.55 * smoothstep(0.55, 0.98, d) - 0.3 * smoothstep(0.42, 0.3, d) * smoothstep(0.12, 0.24, d);
    return [k, k * 0.985, k * 0.94];
  };

function nose(c: CarParts, { livery }: CarStyle, n: Count): void {
  const rally = livery && D.id === 'rondine';
  const { paint, trim, headLamps } = c;
  const face = (z: number, y: number): Spot => across(z, y, true);
  const distant = n(100) <= 25;
  // Grille: a dark, round-ended mouth between the outer lamps, with a bright rim.
  if (D.grille) {
    const { half: w, low: y0, high: y1, bars, upright } = D.grille;
    const round = Math.min(0.085, (y1 - y0) * 0.5);
    pane(
      trim,
      (z, y) => lift(face(z, y), 0.003),
      () => [-w, w],
      y0,
      y1,
      round - 0.001,
      shade(BLACK, 0.75),
      n(28, 12),
      n(4, 2),
    );
    const rim = fillet(
      [
        [-w, y0],
        [w, y0],
        [w, y1],
        [-w, y1],
      ],
      round,
      true,
      n(8, 4),
      distant ? 0.4 : 0.07,
    ).map(([z, y]) => face(z, y));
    bar(
      trim,
      rim.map((s) => add3(s.p, s.n, 0.006)),
      0.0105,
      D.bright,
      n(6, 4),
      true,
    );
    const slat = (path: Spot[], r: number, color: Rgb): void =>
      bar(
        trim,
        path.map((s) => add3(s.p, s.n, 0.008)),
        r,
        color,
        n(5, 3),
      );
    if (!distant && bars && upright) {
      for (const z of steps(0.06 - w, w - 0.06, n(bars, 3)))
        slat(
          steps(y0 + 0.02, y1 - 0.02, 3).map((y) => face(z, y)),
          0.011,
          CREAM,
        );
    } else if (!distant && bars) {
      for (const y of steps(y0 + 0.03, y1 - 0.03, n(bars, 2)))
        slat(
          steps(0.06 - w, w - 0.06, n(22, 8)).map((z) => face(z, y)),
          0.0052,
          shade(BLACK, 2.4),
        );
    }
  }
  // Lamps sunk into the wings under clear covers.
  if (D.faired) {
    const { x, z } = D.faired;
    for (const s of SIDES) {
      const at = (a: number, b: number, out: number): Spot => deck(b - 0.35 * (a - z[0]), s * a, out);
      const mid = at((z[0] + z[1]) / 2, (x[0] + x[1]) / 2, 0);
      pane(
        headLamps,
        (a, b) => at(a, b, 0.006),
        () => [z[0], z[1]],
        x[0],
        x[1],
        0.09,
        (p) => {
          const d = Math.hypot((p[0] - mid.p[0]) / 0.75, p[2] - mid.p[2]) / 0.1;
          const k = 1 - 0.45 * smoothstep(0.75, 1.15, d);
          return [k, k * 0.98, k * 0.94];
        },
        n(10, 4),
        n(8, 3),
      );
      bar(
        trim,
        fillet(
          [
            [z[0], x[0]],
            [z[1], x[0]],
            [z[1], x[1]],
            [z[0], x[1]],
          ],
          0.09,
          true,
          n(7, 3),
        ).map(([a, b]) => at(a, b, 0.006).p),
        0.008,
        D.bright,
        n(5, 3),
        true,
      );
    }
  }

  for (const s of SIDES) {
    for (const [z, y, r] of rally ? D.headLamps.slice(0, 1) : D.headLamps) {
      const e = face(s * z, y);
      const dir = aim(e, 1, 0.3);
      const base = add3(e.p, dir, -0.042);
      // The wing swells into a cowl around the lamp.
      lathe(
        paint,
        base,
        dir,
        [
          // Deeper where the nose is round and falls away from the lamp.
          ...(D.squareF < 3 ? ([[r + 0.1, -0.2]] as const) : []),
          [r + 0.085, -0.075],
          [r + 0.05, -0.035],
          [r + 0.028, 0.01],
          [r + 0.018, 0.04],
          [r + 0.006, 0.048],
        ],
        n(26, 10),
        WHITE,
      );
      // Chromed bucket, then the lens.
      lathe(
        trim,
        base,
        dir,
        [
          [r + 0.012, 0],
          [r + 0.014, 0.045],
          [r + 0.006, 0.058],
          [r - 0.006, 0.055],
          [r - 0.008, 0.04],
        ],
        n(26, 10),
        CHROME,
      );
      lens(
        headLamps,
        add3(base, dir, 0.04),
        dir,
        r - 0.004,
        r * 0.24,
        fluted(add3(base, dir, 0.04), r),
        n(24, 10),
        n(6, 2),
      );
    }
    if (distant) continue;
    // Indicator, wrapped round the corner under the bumper line.
    const mark = steps(...D.indicator.z, n(6, 3)).map((z) => face(s * z, D.indicator.y));
    moulding(
      blinker(c, s),
      mark,
      [
        [0, -0.026],
        [0.014, -0.02],
        [0.018, 0],
        [0.014, 0.02],
        [0, 0.026],
      ],
      AMBER,
      (t) => Math.min(1, Math.sqrt(Math.max(0, Math.min(t, 1 - t) * 10))),
    );
    // Brake cooling ducts in the valance.
    if (!D.ducts) continue;
    const duct = face(s * D.ducts[0], D.ducts[1]);
    torus(trim, add3(duct.p, duct.n, 0.002), [1, 0, 0], 0.044, 0.008, shade(BLACK, 1.4), n(16, 8), n(5, 3));
    lens(trim, add3(duct.p, duct.n, 0.003), [1, 0, 0], 0.044, 0.002, shade(BLACK, 0.5), n(14, 8), 1);
  }

  if (D.bumpers.front) bumper(trim, D.bumpers.front, n);
  // Chin spoiler: a soft lip under the valance.
  if (D.chin) {
    const [y, w] = D.chin;
    moulding(
      livery ? trim : paint,
      steps(-0.94, 0.94, n(26, 10)).map((q) => {
        const s = face(q * w, y);
        return { p: s.p, n: unit3([s.n[0], 0, s.n[2]]) };
      }),
      [
        [-0.02, 0.03],
        [0.018, 0.012],
        [0.052, -0.035],
        [0.055, -0.052],
        [0.045, -0.062],
        [-0.03, -0.05],
      ],
      livery ? shade(BLACK, 1.2) : WHITE,
      (t) => 0.35 + 0.65 * Math.min(1, Math.sqrt(Math.min(t, 1 - t) * 6)),
    );
  }

  if (!rally) return;
  // Four round spot lamps on a curved bar.
  const spots = [0.118, 0.315] as const;
  const at = (z: number): P3 => [D.nose + 0.115 - 0.16 * z * z, 0.565, z];
  bar(
    trim,
    steps(-0.5, 0.5, 18).map((z) => {
      const p = at(z);
      return [p[0] - 0.045, 0.478, p[2]];
    }),
    0.013,
    CHROME,
    8,
  );
  for (const s of SIDES) {
    for (const z of spots) {
      const r = 0.09;
      const p = at(s * z);
      const dir = unit3([1, 0, s * z * 0.32]);
      lathe(
        trim,
        add3(p, dir, -0.07),
        dir,
        [
          [0, -0.012],
          [0.05, -0.006],
          [r * 0.8, 0.02],
          [r, 0.07],
          [r + 0.004, 0.105],
        ],
        26,
        shade(BLACK, 1.35),
      );
      torus(trim, add3(p, dir, 0.035), dir, r, 0.009, CHROME, 28, 7);
      lens(headLamps, add3(p, dir, 0.03), dir, r - 0.004, 0.028, fluted(add3(p, dir, 0.03), r), 26, 6);
      bar(trim, [add3(p, [-0.03, -0.085, 0]), add3(p, [-0.03, -r * 0.8, 0])], 0.016, BLACK, 8);
    }
    // Towing eye.
    torus(trim, [D.nose - 0.0, 0.3, s * 0.2], [0, 0, 1], 0.028, 0.008, rgb(0xd9543f), 14, 6);
  }
}

/** Slim round bumper that wraps the corners, with a rubber strip and overriders. */
function bumper(trim: GeoBuilder, { y, reach, size, posts }: Bumper, n: Count): void {
  const front = reach > 0;
  const end = uAt(reach);
  const mid = front ? 2 : -1;
  const m = n(22, 9);
  const half = steps(end, mid, m).map((u) => {
    const s = skin(u, y - edgeY(u), 1);
    return { p: s.p, n: unit3([s.n[0], 0, s.n[2]]) } satisfies Spot;
  });
  const path: Spot[] = [
    ...half,
    ...half
      .slice(0, -1)
      .reverse()
      .map((s): Spot => ({ p: [s.p[0], s.p[1], -s.p[2]], n: [s.n[0], 0, -s.n[2]] })),
  ];
  const taper = (t: number): number => {
    const d = Math.min(t, 1 - t) * 34;
    return d < 1 ? Math.sqrt(1 - (1 - d) ** 2) : 1;
  };
  const ring = n(10, 6);
  moulding(
    trim,
    path,
    Array.from({ length: ring + 1 }, (_, i) => {
      const a = lerp(-2.5, 2.5, i / ring);
      return [0.045 + 0.034 * size * Math.cos(a), 0.05 * size * Math.sin(a)] as const;
    }),
    D.bright,
    taper,
  );
  moulding(
    trim,
    path.slice(2, -2),
    [
      [0.074, -0.017],
      [0.084, -0.011],
      [0.086, 0],
      [0.084, 0.011],
      [0.074, 0.017],
    ].map(([out, up]) => [out! + 0.034 * (size - 1), up! * size] as const),
    shade(BLACK, 1.2),
    taper,
  );
  if (posts === null) return;
  for (const s of SIDES) {
    const e = across(s * posts, y, front);
    const p = add3(e.p, [front ? 1 : -1, 0, 0], 0.062);
    ellipsoid(trim, p, [0.042, 0.075, 0.03], shade(BLACK, 1.35), n(12, 6), n(8, 4));
  }
}

// --- Tail --------------------------------------------------------------------------------------

function tail(c: CarParts, { livery }: CarStyle, n: Count): void {
  const rally = livery && D.id === 'rondine';
  const { paint, trim, brakeLamps } = c;
  const face = (z: number, y: number): Spot => across(z, y, false);
  if (D.panel) {
    const { half: w, low, high } = D.panel;
    const round = Math.min(0.088, (high - low) * 0.49);
    pane(
      trim,
      (z, y) => lift(face(z, y), 0.003),
      () => [-w, w],
      low,
      high,
      round,
      shade(BLACK, 0.95),
      n(24, 10),
      n(4, 2),
    );
    bar(
      trim,
      fillet(
        [
          [-w, low],
          [w, low],
          [w, high],
          [-w, high],
        ],
        round,
        true,
        n(8, 4),
        n(100) > 25 ? 0.07 : 0.4,
      ).map(([z, y]) => lift(face(z, y), 0.005).p),
      0.0075,
      D.bright,
      n(6, 4),
      true,
    );
  }
  for (const s of SIDES) {
    for (const { z, y } of D.tailBlocks) {
      pane(
        brakeLamps,
        (a, b) => lift(face(s * a, b), 0.012),
        () => [z[0], z[1]],
        y[0],
        y[1],
        0.02,
        WHITE,
        n(5, 2),
        n(4, 2),
      );
      bar(
        trim,
        fillet(
          [
            [z[0], y[0]],
            [z[1], y[0]],
            [z[1], y[1]],
            [z[0], y[1]],
          ],
          0.02,
          true,
          n(4, 2),
        ).map(([a, b]) => lift(face(s * a, b), 0.01).p),
        0.007,
        D.bright,
        n(5, 3),
        true,
      );
    }
    // Two round red lamps a side, amber in the ring of the outer one.
    for (const [i, [z, y, r]] of D.tailLamps.entries()) {
      const e = face(s * z, y);
      const dir = aim(e, -1, 0.22);
      const base = add3(e.p, dir, -0.02);
      lathe(
        trim,
        base,
        dir,
        [
          [r + 0.01, 0],
          [r + 0.012, 0.034],
          [r + 0.004, 0.046],
          [r - 0.006, 0.042],
        ],
        n(24, 10),
        CHROME,
      );
      const inner = i === 0 ? 0.68 : 1;
      lens(brakeLamps, add3(base, dir, 0.034), dir, (r - 0.003) * inner, r * 0.3, WHITE, n(22, 10), n(4, 2));
      if (i === 0) {
        lathe(
          blinker(c, s),
          add3(base, dir, 0.034),
          dir,
          [
            [r - 0.003, 0],
            [r * 0.86, 0.012],
            [(r - 0.003) * inner, 0.014],
          ],
          n(22, 10),
          AMBER,
        );
      }
    }
    if (n(100) <= 25) continue;
    if (D.reverse) {
      const back = face(s * D.reverse[0], D.reverse[1]);
      lens(trim, add3(back.p, back.n, 0.004), aim(back, -1, 0.4), 0.038, 0.016, rgb(0xf3ece0), n(16, 8), 3);
      torus(trim, add3(back.p, back.n, 0.005), aim(back, -1, 0.4), 0.039, 0.006, CHROME, n(16, 8), n(5, 3));
    }
  }
  // Tailpipes, rolled at the tips.
  if (n(100) > 25) {
    for (const [y, z] of D.pipes) {
      lathe(
        trim,
        [D.tail + 0.14, y, z],
        [-1, 0.03, 0],
        [
          [0.03, 0],
          [0.034, 0.19],
          [0.038, 0.225],
          [0.034, 0.232],
          [0.028, 0.225],
          [0.027, 0.12],
        ],
        n(16, 8),
        CHROME,
      );
      lens(trim, [D.tail, y + 0.003, z], [-1, 0, 0], 0.03, 0.001, shade(BLACK, 0.4), 10, 1);
    }
  }
  if (D.bumpers.rear) bumper(trim, D.bumpers.rear, n);
  const under = D.sill[0] + 0.038;
  trim.box(D.tail + 0.16, under, -0.5, D.tail + 0.3, under + 0.15, 0.5, shade(BLACK, 0.8), { bottom: true });

  if (!D.lip) return;
  // Ducktail: the boot sweeps up into a lip that fades out at the corners.
  const rows = [
    [-0.26, -0.03],
    [-0.19, 0.007],
    [-0.1, 0.024],
    [-0.04, 0.042],
    [0.012, 0.072],
    [0.034, 0.086],
    [0.042, 0.082],
    [0.036, 0.068],
    [0.012, 0.035],
    [-0.01, -0.012],
  ] as const;
  const m = n(24, 10);
  const point = (i: number, j: number): P3 => {
    const q = lerp(-1, 1, j / m);
    const u = lerp(-0.42, -1, Math.sqrt(1 - Math.min(1, Math.abs(q)) ** 2) * 0.35 + (1 - Math.abs(q)) * 0.65);
    const e = skin(u, 0.62, q < 0 ? -1 : 1);
    const out = unit3([e.n[0], 0, e.n[2]]);
    const fade = Math.sqrt(Math.max(0, 1 - Math.abs(q) ** 5));
    const [b, h] = rows[i]!;
    const x = e.p[0] + out[0] * b;
    const z = e.p[2] + out[2] * b;
    const floor = b < 0 ? deck(x, z).p[1] + 0.001 : e.p[1];
    return [x, lerp(floor, floor + h * D.lip, fade), z];
  };
  gridded(paint, rows.length, m + 1, point, WHITE);
  if (rally) {
    bar(
      trim,
      Array.from({ length: m + 1 }, (_, j) => point(5, j)),
      0.008,
      shade(BLACK, 1.1),
      6,
    );
  }
}

/** Smooth sheet through given points, with normals taken from their neighbours. */
export function gridded(
  g: GeoBuilder,
  rows: number,
  cols: number,
  at: (i: number, j: number) => P3,
  color: Rgb,
): void {
  const p = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => at(i, j)));
  sheet(
    g,
    rows,
    cols,
    (i, j) => {
      const a = p[i]![Math.max(0, j - 1)]!;
      const b = p[i]![Math.min(cols - 1, j + 1)]!;
      const c = p[Math.max(0, i - 1)]![j]!;
      const d = p[Math.min(rows - 1, i + 1)]![j]!;
      const u: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v: P3 = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
      const n = unit3([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
      // Rows run from the deck over the lip, so this keeps the normal on the outer face.
      const at0 = p[i]![j]!;
      if (i < 2) return { p: at0, n: deck(at0[0], at0[2]).n };
      return { p: at0, n: n[1] < 0 && i < 4 ? [-n[0], -n[1], -n[2]] : n };
    },
    color,
  );
}

// --- Bonnet, scuttle and boot ------------------------------------------------------------------

function deckTrim({ trim }: CarParts, { livery }: CarStyle, n: Count): void {
  const rally = livery && D.id === 'rondine';
  const { nose, tail, waist } = D;
  const [screen] = D.cabin.front;
  const [back] = D.cabin.rear;
  const seam = shade(BLACK, 0.9);
  const top = (points: readonly (readonly [number, number])[], r: number): Spot[] =>
    fillet(points, r, false, n(6, 2), 0.08).map(([x, z]) => deck(x, z));
  // Bonnet and boot lid, where there is room for them.
  if (nose - screen > 0.6)
    ribbon(
      trim,
      top(
        [
          [screen + 0.03, 0.186 - waist],
          [lerp(screen + 0.03, nose - 0.21, 0.49), 0.196 - waist],
          [nose - 0.27, 0.316 - waist],
          [nose - 0.21, 0],
          [nose - 0.27, waist - 0.316],
          [lerp(screen + 0.03, nose - 0.21, 0.49), waist - 0.196],
          [screen + 0.03, waist - 0.186],
        ],
        0.16,
      ),
      0.01,
      seam,
      0.002,
    );
  if (back - tail > 0.6)
    ribbon(
      trim,
      top(
        [
          [back - 0.02, 0.206 - waist],
          [tail + 0.27, 0.246 - waist],
          [tail + 0.23, 0],
          [tail + 0.27, waist - 0.246],
          [back - 0.02, waist - 0.206],
        ],
        0.14,
      ),
      0.01,
      seam,
      0.002,
    );
  // Scuttle grille under the windscreen.
  if (nose - screen > 0.6)
    pane(
      trim,
      (z, x) => deck(x - 0.1 * z * z, z, 0.003),
      () => [-0.52, 0.52],
      screen + 0.025,
      screen + 0.075,
      0.024,
      shade(BLACK, 0.8),
      n(16, 6),
      2,
    );
  // Wipers with curved arms.
  for (const z of [-0.4, 0.1]) {
    const pivot =
      nose - screen > 0.6
        ? deck(screen + 0.07, z, 0.01).p
        : cabin(cabinAcross(Math.abs(z) / 0.8, true), 0.01, z < 0 ? -1 : 1, 0.02).p;
    const tip = (k: number, t: number): P3 =>
      cabin(cabinAcross(Math.abs(k), true), t, k < 0 ? -1 : 1, 0.014).p;
    const a = z / 0.7 + 0.42;
    lens(trim, pivot, [0, 1, 0], 0.017, 0.016, BLACK, 8, 2);
    bar(trim, [pivot, mix3(pivot, tip(a, 0.16), 0.5), tip(a, 0.16)], 0.006, BLACK, 5);
    bar(
      trim,
      steps(-0.4, 0.4, 8).map((d) => tip(a + d, 0.16 + 0.05 * (d + 0.2))),
      0.0055,
      BLACK,
      5,
    );
  }
  // Marque badges, round at the front, a bar at the back.
  const crest = across(0, D.crestY, true, 0.001);
  lens(trim, crest.p, crest.n, 0.026, 0.006, CHROME, n(16, 8), 2);
  if (!rally) return;
  lens(trim, add3(crest.p, crest.n, 0.003), crest.n, 0.019, 0.006, rgb(0xd9543f), 14, 2);
  for (const s of SIDES) {
    for (const [a, b] of [
      [0.055, 0.225],
      [0.25, 0.27],
    ] as const) {
      stripe(trim, (x, z) => deck(x, z, 0.0035), 0.94, 1.87, s * a, s * b, 26);
      stripe(trim, (x, z) => deck(x, z, 0.0035), -1.8, -1.36, s * a, s * b, 12);
    }
    // Louvres either side of the stripes.
    for (let i = 0; i < 6; i++) {
      const x = 1.2 + i * 0.062;
      ribbon(
        trim,
        steps(0.335, 0.475, 6).map((z) => deck(x - 0.02 * ((z - 0.405) / 0.07) ** 2, s * z)),
        0.02,
        shade(BLACK, 0.8),
        0.003,
      );
    }
    // Bonnet pins and washer jets.
    const pin = deck(1.7, s * 0.4);
    lens(trim, pin.p, pin.n, 0.021, 0.008, CHROME, 12, 2);
    bar(trim, [add3(pin.p, [0.0, 0.01, -0.026]), add3(pin.p, [0, 0.014, 0.026])], 0.0042, BLACK, 5);
    const jet = deck(1.02, s * 0.32);
    ellipsoid(trim, jet.p, [0.016, 0.01, 0.012], BLACK, 8, 4);
    // Leather straps would hide the stripes; twin boot catches instead.
    const latch = deck(-1.74, s * 0.42);
    lens(trim, latch.p, latch.n, 0.018, 0.008, CHROME, 12, 2);
  }
}

/** Seats, wheel, dash, cage and someone to drive, seen through the glass. */
export function buildInterior(g: GeoBuilder): void {
  const rally = D.id === 'rondine';
  const dark = shade(BLACK, 1.1);
  const seat = rgb(0x8c3a32);
  const pipe = shade(CREAM, 0.9);
  g.box(-1.25, 0.5, -0.66, 0.82, 0.62, 0.66, shade(BLACK, 0.8));
  // Door cards, rear shelf and dash.
  for (const s of SIDES)
    roundBox(g, -1.1, 0.55, s * 0.665 - 0.025, 0.7, 0.875, s * 0.665 + 0.025, 0.02, dark);
  roundBox(g, -1.32, 0.6, -0.62, -0.84, 0.86, 0.62, 0.05, shade(BLACK, 1.4));
  roundBox(g, 0.42, 0.6, -0.66, 0.86, 0.9, 0.66, 0.06, dark, 2);
  roundBox(g, 0.36, 0.86, -0.56, 0.6, 0.95, -0.14, 0.04, dark, 2);
  for (const z of [-0.43, -0.27]) {
    torus(g, [0.358, 0.905, z], [-1, 0.1, 0], 0.036, 0.005, CHROME, 14, 5);
    lens(g, [0.36, 0.905, z], [-1, 0.1, 0], 0.035, 0.004, shade(CREAM, 0.8), 12, 1);
  }
  for (const z of [-0.35, 0.35]) {
    roundBox(g, -0.42, 0.6, z - 0.23, 0.08, 0.72, z + 0.23, 0.055, seat, 2);
    // Bucket backrest, leaning, with bolsters and a headrest.
    sheet(
      g,
      7,
      13,
      (i, j) => {
        const t = i / 6;
        const a = lerp(-1, 1, j / 12);
        const w = 0.23 - 0.05 * t * t;
        const x = lerp(-0.36, -0.52, t) + 0.07 * a * a;
        return { p: [x, lerp(0.68, 1.13, t), z + a * w], n: unit3([1, 0.3, -a * 0.6]) };
      },
      seat,
    );
    sheet(
      g,
      7,
      13,
      (i, j) => {
        const t = i / 6;
        const a = lerp(-1, 1, j / 12);
        const w = 0.23 - 0.05 * t * t;
        const x = lerp(-0.42, -0.58, t) + 0.09 * a * a;
        return { p: [x, lerp(0.68, 1.13, t), z + a * w], n: unit3([-1, 0.1, a * 0.6]) };
      },
      shade(seat, 0.6),
    );
    bar(
      g,
      steps(-1, 1, 12).map((a) => [-0.55 + 0.08 * a * a, 1.13 - 0.02 * a * a, z + a * 0.18]),
      0.016,
      pipe,
      6,
    );
    ellipsoid(g, [-0.555, 1.17, z], [0.04, 0.05, 0.1], shade(seat, 0.8), 12, 8);
  }
  // Steering wheel.
  const hub: P3 = [0.27, 0.9, -0.35];
  const tilt: P3 = unit3([-1, 0.42, 0]);
  torus(g, hub, tilt, 0.158, 0.012, shade(BLACK, 0.9), 26, 7);
  lens(g, hub, tilt, 0.036, 0.02, CHROME, 14, 3);
  for (const a of [0.5, 2.64, 4.71]) {
    bar(
      g,
      [hub, [hub[0] + 0.06 * Math.sin(a), hub[1] + 0.148 * Math.sin(a), hub[2] + 0.156 * Math.cos(a)]],
      0.007,
      CHROME,
      5,
    );
  }
  bar(g, [hub, [0.5, 0.8, -0.35]], 0.02, BLACK, 7);
  // Roll cage.
  const tube = shade(CREAM, 0.92);
  if (rally) {
    const x = -0.62;
    bar(
      g,
      [
        [x, 0.6, -0.6],
        [x, 0.95, -0.585],
        [x, 1.17, -0.52],
        [x, 1.262, -0.4],
        [x, 1.285, 0],
        [x, 1.262, 0.4],
        [x, 1.17, 0.52],
        [x, 0.95, 0.585],
        [x, 0.6, 0.6],
      ],
      0.017,
      tube,
      8,
    );
    for (const s of SIDES)
      bar(
        g,
        [
          [-0.62, 1.2, s * 0.48],
          [-1.15, 0.88, s * 0.45],
        ],
        0.014,
        tube,
        7,
      );
  }
  buildDriver(g);
}

/** Driver: a round helmet or a hat, shoulders, arms on the wheel. */
export function buildDriver(g: GeoBuilder): void {
  const racing = D.id === 'rondine' || D.id === 'saetta' || D.id === 'colosso' || D.id === 'skyline';
  const suit = rgb(
    {
      rondine: 0xe9e0cf,
      saetta: 0xe9e0cf,
      cicala: 0xe6b34a,
      toro: 0x4d6a8f,
      mulo: 0x7f8f5a,
      colosso: 0x4b5a78,
      nonna: 0xd98a6a,
      skyline: 0x3f5f9a,
    }[D.id],
  );
  ellipsoid(g, [-0.34, 0.86, -0.35], [0.12, 0.2, 0.19], suit, 14, 9);
  if (racing) {
    ellipsoid(g, [-0.335, 1.12, -0.35], [0.108, 0.115, 0.098], CREAM, 18, 12);
    ellipsoid(g, [-0.32, 1.123, -0.35], [0.102, 0.045, 0.094], shade(BLACK, 1.2), 16, 6);
    bar(
      g,
      steps(-1.25, 1.25, 10).map((a) => [-0.335 + 0.11 * Math.sin(a), 1.12 + 0.117 * Math.cos(a), -0.35]),
      0.007,
      rgb(0xd9543f),
      5,
    );
  } else {
    ellipsoid(g, [-0.33, 1.1, -0.35], [0.085, 0.105, 0.08], rgb(0xd9a07a), 16, 10);
    ellipsoid(g, [-0.35, 1.115, -0.35], [0.092, 0.1, 0.09], shade(BLACK, 1.5), 14, 5, 0, Math.PI * 0.55);
    // A straw hat for the slow lane, sunglasses for everyone.
    ellipsoid(g, [-0.255, 1.115, -0.35], [0.016, 0.018, 0.07], shade(BLACK, 0.8), 10, 5);
    if (D.id === 'nonna' || D.id === 'mulo') {
      const straw = rgb(0xe6c98a);
      ellipsoid(g, [-0.34, 1.16, -0.35], [0.17, 0.014, 0.16], straw, 18, 4);
      ellipsoid(g, [-0.34, 1.165, -0.35], [0.095, 0.07, 0.09], straw, 14, 6);
    }
  }
  for (const s of SIDES) {
    bar(
      g,
      [
        [-0.32, 0.98, -0.35 + s * 0.17],
        [-0.12, 0.86, -0.35 + s * 0.2],
        [0.12, 0.9, -0.35 + s * 0.16],
        [0.245, 0.94, -0.35 + s * 0.145],
      ],
      (t) => 0.05 - 0.018 * t,
      suit,
      8,
    );
    ellipsoid(g, [0.255, 0.945, -0.35 + s * 0.147], [0.03, 0.036, 0.024], shade(BLACK, 1.6), 8, 6);
  }
}
