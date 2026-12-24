/** The big aircraft: a four-engined airliner, a jet and a freighter, all built from the same few shapes. */
import { clamp01, lerp, TAU } from '../../core/math';
import { type Aerofoil, type Airframe, FREIGHTER, HOLD, JET, PROPLINER } from '../../world/aircraft';
import { bar, ellipsoid, lathe, lens, roundBox, sheet, steps, torus, unit3 } from '../curves';
import { type GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';

const WHITE = rgb(0xfdf5e6);
const SILVER = rgb(0xd3d3d2);
const STEEL = rgb(0x8c8790);
const DARK = rgb(0x3f3a45);
const GLASS = rgb(0x41536d);
const RED = rgb(0xdb4b34);
const TEAL = rgb(0x2f8784);
const YELLOW = rgb(0xf2b53c);
const RUST = rgb(0xa9684a);
const PALE = rgb(0xffefc4);

/** What an aircraft is painted in. */
interface Livery {
  top: Rgb;
  /** The line along the windows. */
  line: Rgb;
  belly: Rgb;
  wing: Rgb;
  tip: Rgb;
  fin: Rgb;
  badge: Rgb;
}

const LIVERIES = {
  liner: { top: WHITE, line: TEAL, belly: SILVER, wing: SILVER, tip: TEAL, fin: TEAL, badge: YELLOW },
  propliner: { top: WHITE, line: RED, belly: SILVER, wing: SILVER, tip: RED, fin: RED, badge: WHITE },
  freighter: {
    top: rgb(0x93a07b),
    line: rgb(0x8a9874),
    belly: rgb(0xc9c7ae),
    wing: rgb(0x93a07b),
    tip: YELLOW,
    fin: rgb(0x93a07b),
    badge: YELLOW,
  },
  wreck: {
    top: rgb(0xb9b0a2),
    line: RUST,
    belly: rgb(0xa79c90),
    wing: rgb(0xaea598),
    tip: RUST,
    fin: rgb(0x9b7f6b),
    badge: rgb(0xc9b9a0),
  },
} satisfies Record<string, Livery>;

/** Body of an aircraft: a tube drawn in at both ends, with its tail lifted. */
class Hull {
  constructor(private readonly plane: Airframe) {}

  radius(x: number): number {
    const { nose, tail, front, back, radius } = this.plane;
    if (x > front) return radius * Math.sqrt(Math.max(0, 1 - ((x - front) / (nose - front)) ** 2.1));
    if (x < back) return radius * (1 - 0.9 * ((back - x) / (back - tail)) ** 1.7);
    return radius;
  }

  /** Height of the middle of the section: the back stays level where the belly sweeps up to the tail. */
  middle(x: number): number {
    const { front, middle, radius } = this.plane;
    return middle + (radius - this.radius(x)) * (x > front ? -0.28 : 0.86);
  }

  /** A point `a` round from the right-hand side by way of the top, `out` proud of the skin. */
  at(x: number, a: number, out = 0): P3 {
    const r = this.radius(x) + out;
    return [x, this.middle(x) + r * Math.sin(a), r * Math.cos(a)];
  }

  normal(x: number, a: number): P3 {
    const e = 0.05;
    const slope = (this.radius(x - e) - this.radius(x + e)) / (2 * e);
    const lift = (this.middle(x + e) - this.middle(x - e)) / (2 * e);
    return unit3([Math.min(4, slope) - lift * Math.sin(a), Math.sin(a), Math.cos(a)]);
  }

  /** Stations along the body, closer together where it curves. */
  stations(from: number, to: number): number[] {
    const { nose, front, back, tail } = this.plane;
    const all = [
      ...steps(0, 1, 9).map((t) => lerp(tail, back, t)),
      ...steps(0, 1, 10).map((t) => lerp(front, nose, Math.sin((t * Math.PI) / 2))),
      from,
      to,
    ];
    return [...new Set(all.filter((x) => x >= from && x <= to))].sort((a, b) => a - b);
  }

  /** Part of the skin, between two stations and two angles. */
  skin(g: GeoBuilder, x0: number, x1: number, a0: number, a1: number, n: number, c: Rgb, out = 0): void {
    const xs = this.stations(x0, x1);
    sheet(
      g,
      xs.length,
      n + 1,
      (i, j) => {
        const a = lerp(a0, a1, j / n);
        return { p: this.at(xs[i]!, a, out), n: this.normal(xs[i]!, a) };
      },
      c,
    );
  }

  /** The same on both sides. */
  sides(g: GeoBuilder, x0: number, x1: number, a0: number, a1: number, n: number, c: Rgb, out = 0): void {
    this.skin(g, x0, x1, a0, a1, n, c, out);
    this.skin(g, x0, x1, Math.PI - a0, Math.PI - a1, n, c, out);
  }
}

/** Both halves of a wing or a tailplane. */
function aerofoil(g: GeoBuilder, w: Aerofoil, color: Rgb, tip: Rgb): void {
  const chord = (v: number): number =>
    lerp(w.root, w.tip, v) * (v > 0.96 ? 1 - ((v - 0.96) / 0.04) ** 2 * 0.5 : 1);
  const spans = [...steps(0, 0.86, 9), 0.861, 0.93, 0.96, 0.985, 1];
  for (const side of [1, -1]) {
    for (const up of [1, -1]) {
      sheet(
        g,
        spans.length,
        9,
        (i, j) => {
          const v = spans[i]!;
          const u = j / 8;
          const c = chord(v);
          const middle = 0.5 * (lerp(w.root, w.tip, v) - c);
          const h =
            w.thick * lerp(1, 0.4, v) * Math.sin(Math.PI * u ** 0.62) ** 0.8 * (up > 0 ? 0.62 : -0.38);
          return {
            p: [w.x - w.sweep * v - middle - u * c, w.y + w.rise * v + h, side * (w.z + w.reach * v)],
            n: unit3([(0.4 - u) * 0.35, up, (-side * w.rise) / w.reach]),
          };
        },
        (p) => (Math.abs(p[2]) > w.z + w.reach * 0.8605 ? tip : up > 0 ? color : shade(color, 0.86)),
      );
    }
  }
}

/** An upright fin with its foot on the back of the body, at `z` to the side. */
function fin(
  g: GeoBuilder,
  at: { x: number; y: number; z: number; tall: number; root: number; tip: number; sweep: number },
  color: Rgb,
  badge: Rgb | null,
): void {
  for (const side of [1, -1]) {
    sheet(
      g,
      9,
      8,
      (i, j) => {
        const v = i / 8;
        const u = j / 7;
        const c = lerp(at.root, at.tip, v ** 0.9) * (1 - 0.25 * clamp01((v - 0.88) / 0.12) ** 2);
        const h = lerp(0.17, 0.07, v) * Math.sin(Math.PI * u ** 0.65) ** 0.8;
        return {
          p: [at.x - at.sweep * v - u * c, at.y + at.tall * v, at.z + side * h],
          n: unit3([(0.4 - u) * 0.3, 0, side]),
        };
      },
      color,
    );
    if (!badge) continue;
    const v = 0.56;
    const r = at.tall * 0.15;
    const x = at.x - at.sweep * v - lerp(at.root, at.tip, v) * 0.45;
    lens(g, [x, at.y + at.tall * v, at.z + side * 0.13], [0, 0, side], r, 0.04, badge, 26, 2);
    lens(g, [x, at.y + at.tall * v, at.z + side * 0.165], [0, 0, side], r * 0.55, 0.03, color, 22, 2);
  }
}

/** Blades and spinner of a propeller, turning about the x axis through the origin. */
export function propeller(g: GeoBuilder, at: P3, turn: number, reach = 1.85): void {
  for (let k = 0; k < 4; k++) {
    const a = turn + (k * TAU) / 4;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    for (const face of [1, -1]) {
      sheet(
        g,
        8,
        3,
        (i, j) => {
          const v = lerp(0.12, 1, i / 7);
          const w = 0.17 * Math.sin(Math.PI * clamp01(0.12 + 0.8 * v)) ** 0.6 * (j - 1);
          const twist = lerp(0.8, 0.2, v);
          const q = w * Math.cos(twist);
          return {
            p: [
              at[0] + w * Math.sin(twist) + face * 0.02,
              at[1] + reach * v * c - q * s,
              at[2] + reach * v * s + q * c,
            ],
            n: [face, 0, 0],
          };
        },
        (p) => (Math.hypot(p[1] - at[1], p[2] - at[2]) > reach * 0.86 ? YELLOW : DARK),
      );
    }
  }
  lathe(g, [at[0] - 0.12, at[1], at[2]], [1, 0, 0], [[0.3, 0], [0.29, 0.2], [0.2, 0.5], [0.08, 0.68], [0, 0.72]], 16, SILVER); // prettier-ignore
}

function wheels(g: GeoBuilder, f: GeoBuilder, plane: Airframe): void {
  const { gear } = plane;
  const r = gear.wheel;
  const tyre = (x: number, z: number, wide: number, size: number): void => {
    torus(g, [x, size, z], [0, 0, 1], size - wide, wide, DARK, 20, 8);
    for (const s of [-1, 1])
      lens(f, [x, size, z + s * wide * 0.55], [0, 0, s], size - wide * 1.2, 0.06, SILVER, 14, 2);
  };
  for (const side of [-1, 1]) {
    const z = side * gear.z;
    for (let k = 0; k < gear.pairs; k++) {
      const x = gear.x + (gear.pairs > 1 ? (k - 0.5) * 1.5 : 0);
      for (const o of [-0.34, 0.34]) tyre(x, z + o, 0.21, r);
      bar(g, [[x, r, z - 0.3], [x, r, z + 0.3]], 0.08, STEEL, 7); // prettier-ignore
    }
    if (plane === FREIGHTER) continue;
    if (gear.pairs > 1) bar(g, [[gear.x - 0.8, r, z], [gear.x + 0.8, r, z]], 0.1, STEEL, 7); // prettier-ignore
    bar(g, [[gear.x, r, z], [gear.x + 0.1, plane.wing.y + 0.25, z]], 0.12, STEEL, 8); // prettier-ignore
    bar(f, [[gear.x, r + 0.5, z], [gear.x + 1.3, plane.wing.y + 0.15, z]], 0.06, STEEL, 6); // prettier-ignore
    g.box(
      gear.x - 0.7,
      plane.wing.y - 1,
      z + side * 0.62,
      gear.x + 0.9,
      plane.wing.y + 0.1,
      z + side * 0.66,
      WHITE,
    );
  }
  for (const o of [-0.24, 0.24]) tyre(gear.nose, o, 0.15, r * 0.8);
  const belly = plane.middle - plane.radius + 0.3;
  bar(g, [[gear.nose, r * 0.8, 0], [gear.nose + 0.1, belly, 0]], 0.1, STEEL, 8); // prettier-ignore
  bar(g, [[gear.nose, r * 0.8, -0.24], [gear.nose, r * 0.8, 0.24]], 0.06, STEEL, 6); // prettier-ignore
}

/** Windscreen of the cockpit, in three panes from each side round to the middle; `low` is its sill. */
function windscreen(g: GeoBuilder, hull: Hull, x0: number, x1: number, low: number): void {
  const panes = 3;
  const middle = Math.PI / 2;
  for (let k = 0; k < panes; k++) {
    const from = lerp(low, middle, k / panes) + 0.04;
    const to = lerp(low, middle, (k + 1) / panes) - 0.03;
    const back = lerp(x0, x1 - 0.7, k / panes);
    for (const mirror of [false, true]) {
      sheet(
        g,
        5,
        4,
        (i, j) => {
          const a = lerp(from, to, j / 3);
          const x = lerp(back, x1 - 0.1 * k, i / 4);
          const w = mirror ? Math.PI - a : a;
          return { p: hull.at(x, w, 0.025), n: hull.normal(x, w) };
        },
        GLASS,
      );
    }
  }
}

/** Round-cornered windows in a row along both sides. */
function windows(
  g: GeoBuilder,
  hull: Hull,
  xs: readonly number[],
  a: number,
  wide: number,
  tall: number,
): void {
  for (const x of xs) {
    for (const side of [0, 1]) {
      sheet(
        g,
        3,
        13,
        (i, j) => {
          const t = (j / 12) * TAU;
          const q = (v: number): number => Math.sign(v) * Math.abs(v) ** 0.55;
          const px = x + (i / 2) * wide * q(Math.cos(t));
          const pa = a + (i / 2) * tall * q(Math.sin(t));
          const w = side ? Math.PI - pa : pa;
          return { p: hull.at(px, w, 0.022), n: hull.normal(px, w) };
        },
        GLASS,
      );
    }
  }
}

/** A door in the left side, or its outline when shut. */
function door(g: GeoBuilder, hull: Hull, x: number, open: boolean, color: Rgb): void {
  const [a0, a1] = [Math.PI - 0.72, Math.PI + 0.3];
  hull.skin(g, x - 0.52, x + 0.52, a0 - 0.04, a1 + 0.04, 6, shade(color, 0.72), 0.024);
  hull.skin(g, x - 0.45, x + 0.45, a0, a1, 6, open ? DARK : color, 0.034);
}

/** `turn` is how its propeller stands; null leaves that out. */
function pistonEngine(
  g: GeoBuilder,
  f: GeoBuilder,
  at: P3,
  long: number,
  color: Rgb,
  turn: number | null,
): void {
  lathe(
    g,
    [at[0] - long, at[1], at[2]],
    [1, 0, 0],
    [
      [0.1, 0],
      [0.45, long * 0.25],
      [0.68, long * 0.55],
      [0.74, long * 0.8],
      [0.78, long * 0.8],
      [0.8, long + 0.6],
      [0.74, long + 1.2],
      [0.62, long + 1.42],
      [0.56, long + 1.36],
      [0.5, long + 1],
      [0.5, long + 1],
      [0, long + 0.98],
    ],
    22,
    [color, color, color, color, SILVER, SILVER, SILVER, SILVER, DARK, DARK, DARK, DARK],
  );
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * TAU;
    const [c, s] = [Math.cos(a) * 0.36, Math.sin(a) * 0.36];
    bar(f, [[at[0] + 1, at[1] + s, at[2] + c], [at[0] + 1.2, at[1] + s, at[2] + c]], 0.1, STEEL, 7); // prettier-ignore
  }
  if (turn !== null) propeller(g, [at[0] + 1.75, at[1], at[2]], turn);
}

function jetEngine(g: GeoBuilder, plane: Airframe, at: P3, color: Rgb): void {
  lathe(
    g,
    [at[0] - 2.3, at[1], at[2]],
    [1, 0, 0],
    [
      [0, 0],
      [0.3, 0.5],
      [0.34, 0.9],
      [0.5, 0.9],
      [0.66, 1.4],
      [0.8, 2.6],
      [0.84, 3.6],
      [0.78, 4.2],
      [0.78, 4.2],
      [0.72, 4.34],
      [0.62, 4.26],
      [0.6, 3.7],
      [0.6, 3.7],
      [0, 3.7],
    ],
    24,
    [DARK, DARK, DARK, DARK, color, color, color, color, SILVER, SILVER, SILVER, DARK, DARK, DARK],
  );
  lathe(
    g,
    [at[0] + 1.4, at[1], at[2]],
    [1, 0, 0],
    [
      [0.24, 0],
      [0.15, 0.3],
      [0, 0.42],
    ],
    12,
    SILVER,
  );
  // The pylon it hangs from.
  const side = Math.abs(at[2]);
  const v = (side - plane.wing.z) / plane.wing.reach;
  const under = plane.wing.y + plane.wing.rise * v;
  const back = plane.wing.x - plane.wing.sweep * v;
  for (const s of [1, -1]) {
    const z = at[2] + s * 0.13;
    const q: [P3, P3, P3, P3] = [
      [at[0] + 0.9, at[1] + 0.76, z],
      [at[0] - 1.6, at[1] + 0.5, z],
      [back - 2.6, under - 0.05, z],
      [back - 0.2, under + 0.02, z],
    ];
    if (s < 0) g.quad(...q, SILVER);
    else g.quad(q[1], q[0], q[3], q[2], SILVER);
  }
}

/** Lights on the tips of the wings, and on the tail. */
function lights(g: GeoBuilder, plane: Airframe): void {
  const { wing, tail } = plane;
  const x = wing.x - wing.sweep - wing.tip * 0.35;
  g.glow = 1;
  for (const side of [-1, 1]) {
    ellipsoid(
      g,
      [x, wing.y + wing.rise + 0.06, side * (wing.z + wing.reach)],
      [0.16, 0.08, 0.08],
      side < 0 ? rgb(0xff6a4a) : rgb(0x7fe0a0),
      8,
      5,
    );
  }
  ellipsoid(g, [tail - 0.02, new Hull(plane).middle(tail), 0], [0.12, 0.12, 0.12], PALE, 8, 5);
  g.glow = 0;
}

/** A long jet with swept wings; the door by its stairs stands open. */
export function jet(g: GeoBuilder, f: GeoBuilder): void {
  const plane = JET;
  const l = LIVERIES.liner;
  const hull = new Hull(plane);
  const { nose, tail } = plane;
  hull.skin(g, tail, nose, 0.42, Math.PI - 0.42, 16, l.top);
  hull.sides(g, tail, nose, -0.02, 0.42, 3, l.line);
  hull.sides(g, tail, nose, -0.12, -0.02, 1, YELLOW);
  hull.skin(g, tail, nose, Math.PI + 0.12, TAU - 0.12, 16, l.belly);
  windows(f, hull, Array.from({ length: 30 }, (_, i) => -9.6 + i * 0.78), 0.2, 0.17, 0.1); // prettier-ignore
  windscreen(g, hull, 18.6, 20.4, 0.46);
  door(g, hull, 15, true, l.top);
  door(f, hull, -11.4, false, l.top);
  aerofoil(g, plane.wing, l.wing, l.tip);
  aerofoil(g, plane.tailplane, l.wing, l.tip);
  fin(
    g,
    {
      x: tail + 7.4,
      y: hull.middle(tail + 6) + hull.radius(tail + 6) - 0.7,
      z: 0,
      tall: plane.fin,
      root: 6.2,
      tip: 2.6,
      sweep: 4.9,
    },
    l.fin,
    l.badge,
  );
  for (const e of plane.engines) for (const s of [-1, 1]) jetEngine(g, plane, [e.x, e.y, s * e.z], l.top);
  wheels(g, f, plane);
  lights(g, plane);
}

/** The airliner of a generation before. Without `gear` it is flying, and its propellers come separately. */
export function propliner(g: GeoBuilder, f: GeoBuilder, state: 'parked' | 'flying' | 'wreck'): void {
  const plane = PROPLINER;
  const wreck = state === 'wreck';
  const l = wreck ? LIVERIES.wreck : LIVERIES.propliner;
  const hull = new Hull(plane);
  const { nose, tail } = plane;
  hull.skin(g, tail, nose, 0.5, Math.PI - 0.5, 14, l.top);
  hull.sides(g, tail, nose, 0.02, 0.5, 3, l.line);
  hull.skin(g, tail, nose, Math.PI - 0.02, TAU + 0.02, 16, l.belly);
  windows(f, hull, Array.from({ length: 13 }, (_, i) => -6.4 + i * 1.22), 0.27, 0.26, 0.17); // prettier-ignore
  windscreen(g, hull, 13.1, 15.1, 0.52);
  door(g, hull, 11, state === 'parked', l.top);
  aerofoil(g, plane.wing, l.wing, l.tip);
  aerofoil(g, plane.tailplane, l.wing, l.tip);
  // Three fins: one on the back, and one towards each end of the tailplane.
  const t = plane.tailplane;
  const back = hull.middle(tail + 3.4) + hull.radius(tail + 3.4) - 0.25;
  fin(g, { x: tail + 4.4, y: back, z: 0, tall: 2.5, root: 3, tip: 1.6, sweep: 1.1 }, l.fin, null);
  for (const s of [-1, 1]) {
    if (wreck && s > 0) continue;
    const v = 0.82;
    const at = { x: t.x + 0.5, z: s * (t.z + t.reach * v), root: 3, tip: 1.5, sweep: 1.1 };
    fin(g, { ...at, y: t.y + t.rise * v - 0.4, tall: plane.fin }, l.fin, l.badge);
  }
  plane.engines.forEach((e, i) => {
    for (const s of [-1, 1]) {
      if (wreck && s > 0 && i === 1) continue;
      const turn = state === 'parked' ? 0.5 + i * 0.9 + s * 0.3 : wreck && i === 0 ? 0.6 : null;
      pistonEngine(g, f, [e.x, e.y, s * e.z], 5.4 - i * 0.7, l.wing, turn);
    }
  });
  if (state === 'parked') wheels(g, f, plane);
  if (!wreck) lights(g, plane);
}

/** Pose of the propellers of a flying one, for whoever makes them turn. */
export const propSpots = (): P3[] =>
  PROPLINER.engines.flatMap((e) => [-1, 1].map((s): P3 => [e.x + 1.75, e.y, s * e.z]));

/** Open at the back, with the ramp down and light in its hold. */
export function freighter(g: GeoBuilder, f: GeoBuilder): void {
  const plane = FREIGHTER;
  const l = LIVERIES.freighter;
  const hull = new Hull(plane);
  const { nose, tail, back, middle, radius } = plane;
  const inside = rgb(0x8f9a8c);
  // The body, and only the upper part of it behind the ramp.
  hull.skin(g, back, nose, -0.35, Math.PI + 0.35, 24, l.top);
  hull.skin(g, back, nose, Math.PI + 0.35, TAU - 0.35, 14, l.belly);
  const lip = 0.16;
  hull.skin(g, tail, back, lip, Math.PI - lip, 18, l.top);
  // Underside of the tail.
  const xs = hull.stations(tail, back);
  sheet(
    g,
    xs.length,
    7,
    (i, j) => {
      const a = hull.at(xs[i]!, lip);
      return { p: [a[0], a[1] - 0.02, lerp(-a[2], a[2], j / 6)], n: unit3([-0.35, -1, 0]) };
    },
    shade(inside, 0.8),
  );
  // Rim of the opening.
  bar(
    g,
    steps(lip, -(Math.PI + lip), 26).map((a) => hull.at(back, a, 0.01)),
    0.09,
    shade(l.top, 0.75),
    7,
  );
  // The hold, seen from within: curved sides, a flat floor and frames at every couple of metres.
  const cut = Math.asin((HOLD.floor - middle) / radius);
  const deep = radius - 0.16;
  sheet(
    g,
    2,
    21,
    (i, j) => {
      const a = lerp(cut, Math.PI - cut, j / 20);
      return {
        p: [i ? HOLD.to : back, middle + deep * Math.sin(a), deep * Math.cos(a)],
        n: [0, -Math.sin(a), -Math.cos(a)],
      };
    },
    inside,
  );
  for (let x = back + 0.4; x < HOLD.to; x += 1.8) {
    bar(
      f,
      steps(cut, Math.PI - cut, 16).map((a): P3 => [x, middle + deep * Math.sin(a), deep * Math.cos(a)]),
      0.06,
      shade(inside, 1.15),
      5,
    );
  }
  const wall = Array.from({ length: 19 }, (_, j) => lerp(cut, Math.PI - cut, j / 18));
  sheet(
    g,
    2,
    wall.length,
    (i, j) => ({
      p: [HOLD.to, i ? middle + deep * Math.sin(wall[j]!) : HOLD.floor, deep * Math.cos(wall[j]!)],
      n: [-1, 0, 0],
    }),
    shade(inside, 0.9),
  );
  const half = Math.sqrt(deep ** 2 - (HOLD.floor - middle) ** 2);
  const plank = rgb(0xb3a58d);
  for (let k = 0; k < 8; k++) {
    const [x0, x1] = [lerp(back, HOLD.to, k / 8), lerp(back, HOLD.to, (k + 1) / 8)];
    const p = (x: number, z: number): P3 => [x, HOLD.floor, z];
    g.quad(p(x0, half), p(x1, half), p(x1, -half), p(x0, -half), shade(plank, k % 2 ? 1 : 0.94));
  }
  // Rails along both sides, for lashing down what it carries.
  for (const s of [-1, 1]) {
    const z = s * (half - 0.02);
    roundBox(
      g,
      back,
      HOLD.floor - 0.1,
      z - 0.2,
      HOLD.to,
      HOLD.floor + 0.14,
      z + 0.2,
      0.05,
      shade(inside, 0.62),
    );
  }
  g.box(back - 0.05, 0.3, -half, back + 0.1, HOLD.floor, half, shade(plank, 0.7));
  // The ramp, with chequered edges.
  const w = HOLD.half + 0.08;
  const slope = (x: number): number => (HOLD.floor * (x - HOLD.foot)) / (back - HOLD.foot);
  const up = unit3([-HOLD.floor, back - HOLD.foot, 0]);
  const strip = (x0: number, x1: number, z0: number, z1: number, c: Rgb, over = 0): void =>
    sheet(
      g,
      2,
      2,
      (i, j) => {
        const x = i ? x1 : x0;
        return { p: [x, slope(x) + over, j ? z1 : z0], n: up };
      },
      c,
    );
  strip(HOLD.foot, back, -w, w, plank);
  for (let k = 0; k < 10; k++) {
    const [x0, x1] = [lerp(HOLD.foot, back, k / 10), lerp(HOLD.foot, back, (k + 1) / 10)];
    for (const s of [-1, 1]) strip(x0, x1, s * (w - 0.24), s * w, k % 2 ? YELLOW : DARK, 0.006);
  }
  for (const s of [-1, 1]) {
    // Sides of the ramp, and the struts that let it down.
    sheet(
      g,
      2,
      2,
      (i, j) => {
        const x = i ? back : HOLD.foot;
        return { p: [x, j ? slope(x) : Math.max(-0.1, slope(x) - 0.26), s * w], n: [0, 0, s] };
      },
      shade(plank, 0.75),
    );
    bar(g, [[back - 3.4, slope(back - 3.4), s * w], [back - 0.6, middle + 0.5, s * (radius - 0.25)]], 0.06, STEEL, 7); // prettier-ignore
  }
  g.glow = 0.9;
  for (let x = back + 1.6; x < HOLD.to - 1; x += 3.2) {
    roundBox(g, x - 0.5, middle + deep - 0.16, -0.14, x + 0.5, middle + deep - 0.06, 0.14, 0.03, PALE);
  }
  g.glow = 0;
  // Freight lashed down at the far end.
  roundBox(g, HOLD.to - 1.5, HOLD.floor, -1.5, HOLD.to - 0.2, HOLD.floor + 1.3, 0.1, 0.05, rgb(0xb98a5c));
  roundBox(g, HOLD.to - 1.3, HOLD.floor, 0.3, HOLD.to - 0.2, HOLD.floor + 0.9, 1.4, 0.05, rgb(0xa9764e));

  windscreen(g, hull, 12.2, 14.2, 0.42);
  windows(f, hull, [9.4, 11], 0.42, 0.24, 0.1);
  // Wheels in bulges along the belly.
  for (const s of [-1, 1]) {
    ellipsoid(g, [-0.4, 1.1, s * 2.74], [3.6, 0.78, 0.72], l.top, 20, 12);
  }
  aerofoil(g, plane.wing, l.wing, l.tip);
  aerofoil(g, plane.tailplane, l.wing, l.tip);
  // Where the wing sits on the back.
  ellipsoid(g, [2, plane.wing.y - 0.4, 0], [4.4, 0.95, 1.9], l.top, 24, 7, 0, Math.PI / 2);
  fin(
    g,
    {
      x: tail + 7,
      y: hull.middle(tail + 4) + hull.radius(tail + 4) - 0.4,
      z: 0,
      tall: plane.fin,
      root: 6,
      tip: 3,
      sweep: 3.1,
    },
    l.fin,
    l.badge,
  );
  plane.engines.forEach((e, i) => {
    for (const s of [-1, 1]) pistonEngine(g, f, [e.x, e.y, s * e.z], 4.2, l.wing, 0.3 + i + s * 0.4);
  });
  // A broad band round the body, and a star of a badge on either side.
  hull.skin(g, 6.6, 7.4, -0.35, Math.PI + 0.35, 24, YELLOW, 0.012);
  wheels(g, f, plane);
  lights(g, plane);
}
