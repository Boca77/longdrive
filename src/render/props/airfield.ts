/** The airfield at the end of the straight: its hangars, tower and terminal, and all that is parked there. */
import { clamp01, lerp, TAU } from '../../core/math';
import { AIRFIELD, airfieldToWorld, fieldLamps } from '../../world/airfield';
import { HEADING } from '../../world/plain';
import type { World } from '../../world/world';
import { bar, ellipsoid, lathe, lens, roundBox, sheet, steps, torus, unit3 } from '../curves';
import { blend, type ChunkedBuilder, frame, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';
import { freighter, jet, propliner } from './aircraft';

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
const BLUE = rgb(0x3f7f9e);
const PALE = rgb(0xffefc4);
const LAMPS = { edge: PALE, end: rgb(0xff7a56), taxiway: rgb(0x7fb4ff) } as const;
/** What the light aircraft are painted. */
const TINTS = [YELLOW, RED, rgb(0x4d94b5), WHITE, TEAL, rgb(0xe8863c)] as const;

export function airfield(world: World, solid: ChunkedBuilder, fine: ChunkedBuilder): void {
  const { paving } = world.terrain;
  /** Builders for something at a place on the airfield, set down on the paving or on the grass. */
  const at = (x: number, z: number, angle = 0): [GeoBuilder, GeoBuilder] => {
    const w = airfieldToWorld(x, z);
    const [g, f] = [solid.for(w.x, w.z), fine.for(w.x, w.z)];
    const y = paving.distance(w.x, w.z) < 0.1 ? paving.level(w.x, w.z) : world.terrain.height(w.x, w.z);
    g.at = f.at = frame(w.x, y, w.z, HEADING + angle);
    return [g, f];
  };
  const a = AIRFIELD;
  for (const h of a.hangars) hangar(...at(h.x, h.z), h, h.tint ? RED : TEAL);
  hut(...at(a.hut.x, a.hut.z));
  tower(...at(a.tower.x, a.tower.z));
  terminal(...at(a.terminal.x, a.terminal.z));
  fireStation(...at(a.station.x, a.station.z));
  for (const t of a.tanks) tank(...at(t.x, t.z), t.r);
  jet(...at(a.liner.x, a.liner.z, a.liner.angle));
  propliner(...at(a.propliner.x, a.propliner.z, a.propliner.angle), 'parked');
  propliner(...at(a.repair.x, a.repair.z, a.repair.angle), 'parked');
  freighter(...at(a.freighter.x, a.freighter.z, a.freighter.angle));
  const [wg, wf] = at(a.wreck.x, a.wreck.z, a.wreck.angle);
  wg.at = wf.at = { ...wg.at, y: wg.at.y - 2.15 };
  propliner(wg, wf, 'wreck');
  for (const p of [...a.light, a.biplane]) plane(...at(p.x, p.z, p.angle), TINTS[p.tint % TINTS.length]!);
  for (const s of a.stairs) stairs(...at(s.x, s.z, s.angle));
  for (const t of a.tankers) lorry(...at(t.x, t.z, t.angle), 'fuel');
  for (const t of a.engines) lorry(...at(t.x, t.z, t.angle), 'fire');
  luggage(...at(a.tug.x, a.tug.z, a.tug.angle));
  for (const s of a.socks) windsock(at(s.x, s.z)[0]);
  a.flags.forEach((p, i) => flag(at(p.x, p.z)[0], [RED, YELLOW, TEAL][i]!));
  radar(...at(a.radar.x, a.radar.z));
  a.barrels.forEach(([x, z], i) => barrel(at(x, z)[0], [RED, TEAL, YELLOW][i % 3]!));
  for (const l of fieldLamps()) groundLamp(at(l.x, l.z)[0], LAMPS[l.marks]);
  for (let x = -196; x < 190; x += 7.6) fence(at(x + 3.8, -95.2)[0], 7.6);
}

/** One of the little lamps in the ground. */
function groundLamp(g: GeoBuilder, color: Rgb): void {
  lathe(g, [0, -0.2, 0], UP, [[0.13, 0], [0.13, 0.24], [0.07, 0.3], [0.07, 0.34]], 8, YELLOW); // prettier-ignore
  g.glow = 1;
  ellipsoid(g, [0, 0.2, 0], [0.11, 0.12, 0.11], color, 8, 5);
  g.glow = 0;
}

function barrel(g: GeoBuilder, color: Rgb): void {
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
    color,
  );
}

/** Wire on posts along the back of the grounds, open where nothing would be stopped by it. */
function fence(g: GeoBuilder, long: number): void {
  bar(g, [[-long / 2, -0.4, 0], [-long / 2, 1.35, 0]], 0.055, WHITE, 6); // prettier-ignore
  for (const y of [0.45, 0.85, 1.25]) bar(g, [[-long / 2, y, 0], [long / 2, y, 0]], 0.018, STEEL, 4); // prettier-ignore
}

function flag(g: GeoBuilder, color: Rgb): void {
  bar(g, [[0, -0.3, 0], [0, 9, 0]], (t) => 0.075 - 0.035 * t, WHITE, 8); // prettier-ignore
  ellipsoid(g, [0, 9.06, 0], [0.1, 0.1, 0.1], YELLOW, 8, 5);
  for (const out of [1, -1]) {
    sheet(
      g,
      4,
      13,
      (i, j) => {
        const u = j / 12;
        return {
          p: [0.05 + u * 2.5, 8.8 - (i / 3) * 1.5 - 0.22 * u * u, 0.2 * u * Math.sin(u * 7) + out * 0.01],
          n: unit3([-Math.cos(u * 7) * 0.5 * u, 0, out]),
        };
      },
      (p) => (p[1] > 8.25 || p[1] < 7.6 ? color : WHITE),
    );
  }
}

/** The control tower: a white shaft, a gallery, and a room that is all windows. */
function tower(g: GeoBuilder, f: GeoBuilder): void {
  const { radius: r, height: h } = AIRFIELD.tower;
  lathe(
    g,
    [0, -0.5, 0],
    UP,
    [
      [r + 0.5, 0],
      [r + 0.5, 1.1],
      [r + 0.35, 1.2],
      [r + 0.1, 1.2],
      [r - 0.2, 5],
      [r - 0.35, 9],
      [r - 0.2, 13],
      [r + 0.5, 15.2],
      [r + 1.6, 16.1],
      [r + 1.6, 16.1],
      [r + 1.6, 16.5],
      [r + 1.6, 16.5],
      [r + 0.4, 16.5],
    ],
    28,
    [TEAL, TEAL, TEAL, CREAM, CREAM, CREAM, CREAM, CREAM, CREAM, RED, RED, WHITE, WHITE],
  );
  // Narrow windows up the shaft, above the door.
  for (const y of [4.2, 7, 9.8, 12.4])
    roundBox(g, -0.35, y, r - 0.75, 0.35, y + 1.3, r - 0.12, 0.12, GLASS, 2);
  roundBox(g, -0.75, 0, r - 0.3, 0.75, 2.4, r + 0.62, 0.08, WHITE, 2);
  roundBox(g, -0.62, 0, r - 0.3, 0.62, 2.26, r + 0.68, 0.05, RED, 2);
  // The room: a sill, sloping panes between white posts, and a flat roof with a lip.
  const sides = 8;
  const ring = (radius: number, k: number, y: number): P3 => {
    const w = ((k + 0.5) / sides) * TAU;
    return [Math.cos(w) * radius, y, Math.sin(w) * radius];
  };
  const [low, high] = [r + 0.25, r + 0.95];
  const [y0, y1, y2] = [16, 17.1, 19.5];
  for (let k = 0; k < sides; k++) {
    const w = ((k + 1) / sides) * TAU;
    const n: P3 = [Math.cos(w), 0, Math.sin(w)];
    const wall = (ra: number, ya: number, rb: number, yb: number, c: Rgb): void =>
      sheet(g, 2, 2, (i, j) => ({ p: ring(i ? rb : ra, k + j, i ? yb : ya), n }), c);
    wall(low, y0, low, y1, CREAM);
    g.glow = 0.55;
    wall(low, y1, high, y2, blend(GLASS, PALE, 0.16));
    g.glow = 0;
    bar(g, [ring(low + 0.03, k, y1), ring(high + 0.03, k, y2)], 0.075, WHITE, 6);
    bar(g, [ring(low + 0.04, k, y1), ring(low + 0.04, k + 1, y1)], 0.07, WHITE, 6);
    // Railing of the gallery.
    bar(f, [ring(r + 1.5, k, 16), ring(r + 1.5, k, 17.1)], 0.035, STEEL, 5);
    for (const y of [16.55, 17.1]) bar(g, [ring(r + 1.5, k, y), ring(r + 1.5, k + 1, y)], 0.035, STEEL, 5);
  }
  lathe(g, [0, y2, 0], UP, [[high - 0.2, 0], [high + 0.6, 0], [high + 0.65, 0.3], [high + 0.2, 0.5], [0, 0.75]], 28, RED); // prettier-ignore
  bar(g, [[0.6, y2 + 0.5, 0], [0.6, h + 3.4, 0]], (t) => 0.07 - 0.04 * t, STEEL, 6); // prettier-ignore
  for (const y of [h + 1.6, h + 2.3]) bar(f, [[0, y, 0], [1.2, y, 0]], 0.025, STEEL, 5); // prettier-ignore
  lens(g, [-1, y2 + 1.7, 0.2], unit3([-0.3, 0.35, 1]), 0.62, -0.18, WHITE, 18, 3);
  bar(g, [[-1, y2 + 0.5, 0], [-1, y2 + 1.7, 0.1]], 0.05, STEEL, 6); // prettier-ignore
  g.glow = 1;
  ellipsoid(g, [0.6, h + 3.5, 0], [0.16, 0.16, 0.16], rgb(0xff6a4a), 10, 6);
  g.glow = 0;
}

/** A long low building with rounded ends, glazed along the front under a deep canopy. */
function terminal(g: GeoBuilder, f: GeoBuilder): void {
  const { width, depth, height: h } = AIRFIELD.terminal;
  const w = width / 2;
  const d = depth / 2;
  roundBox(g, -w, -0.6, -d, w, h, d, 2.2, (p) => (p[1] < 0.75 ? TEAL : CREAM), 6);
  // The middle stands taller, with a clock.
  roundBox(g, -7, 0, -d + 0.6, 7, h + 3, d + 0.35, 0.5, CREAM, 3);
  roundBox(g, -7.4, h + 2.7, -d + 0.2, 7.4, h + 3.15, d + 0.8, 0.18, RED, 2);
  lens(g, [0, h + 1.45, d + 0.35], [0, 0, 1], 0.95, 0.07, WHITE, 30, 2);
  torus(g, [0, h + 1.45, d + 0.38], [0, 0, 1], 0.95, 0.07, TEAL, 30, 6);
  bar(f, [[0, h + 1.45, d + 0.46], [0.02, h + 2.1, d + 0.44]], 0.035, DARK, 5); // prettier-ignore
  bar(f, [[0, h + 1.45, d + 0.46], [-0.46, h + 1.66, d + 0.45]], 0.045, DARK, 5); // prettier-ignore
  for (const s of [-1, 1]) {
    for (const k of [0, 1, 2]) {
      const y = h + 0.85 + k * 0.62;
      roundBox(
        g,
        s * 3.9 - 1.9 + 0.3 * k,
        y,
        d + 0.3,
        s * 3.9 + 1.9 - 0.3 * k,
        y + 0.2,
        d + 0.44,
        0.05,
        TEAL,
      );
    }
  }
  roundBox(g, -w - 0.3, h - 0.12, -d - 0.3, w + 0.3, h + 0.24, d + 0.3, 0.18, WHITE, 2);
  // Glass from the sill to the canopy, lit from inside at night.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 7; k++) {
      const x = s * (8.6 + k * 2.75 + 0.6);
      g.glow = 0.5;
      roundBox(g, x - 1.18, 0.95, d - 0.2, x + 1.18, 3.3, d + 0.05, 0.1, blend(GLASS, PALE, 0.12), 2);
      g.glow = 0;
      roundBox(g, x - 1.38, 0.8, d - 0.2, x - 1.2, 3.45, d + 0.1, 0.04, WHITE);
    }
  }
  g.glow = 0.5;
  roundBox(g, -4.4, 0.1, d, 4.4, 3.2, d + 0.42, 0.1, blend(GLASS, PALE, 0.2), 2);
  g.glow = 0;
  for (const x of [-4.4, -2.2, 0, 2.2, 4.4]) roundBox(g, x - 0.09, 0, d, x + 0.09, 3.3, d + 0.5, 0.04, WHITE);
  const canopy = d + 2.6;
  roundBox(g, -w + 2.4, 3.55, d - 0.2, w - 2.4, 3.8, canopy, 0.12, RED, 2);
  for (let x = -w + 4; x <= w - 3.9; x += (width - 8) / 8) {
    bar(g, [[x, -0.2, canopy - 0.3], [x, 3.6, canopy - 0.3]], 0.08, WHITE, 8); // prettier-ignore
  }
  // On the roof: vents and an aerial. Windows at the back.
  for (const x of [-20, -13, 14, 21]) roundBox(g, x - 1.1, h, -2.4, x + 1.1, h + 0.95, -0.6, 0.12, TIN, 2);
  for (let k = 0; k < 14; k++) {
    const x = -w + 4.6 + (k * (width - 9.2)) / 13;
    roundBox(g, x - 0.75, 1.5, -d - 0.05, x + 0.75, 3, -d + 0.2, 0.08, GLASS, 2);
  }
}

function fireStation(g: GeoBuilder, f: GeoBuilder): void {
  const { width, depth, height: h } = AIRFIELD.station;
  const w = width / 2;
  const d = depth / 2 - 1;
  roundBox(g, -w, -0.6, -d - 1, w, h, d - 1, 0.3, (p) => (p[1] < 0.7 ? RED : CREAM), 3);
  roundBox(g, -w - 0.3, h - 0.1, -d - 1.3, w + 0.3, h + 0.35, d - 0.4, 0.15, RED, 2);
  for (const x of [-8.4, 0, 8.4]) {
    roundBox(g, x - 3.2, 0, d - 1.1, x + 3.2, 4.4, d - 0.86, 0.1, WHITE, 2);
    roundBox(g, x - 2.95, 0, d - 1.1, x + 2.95, 4.15, d - 0.8, 0.06, RED, 2);
    for (const y of [1.1, 2.1])
      roundBox(f, x - 2.85, y, d - 0.84, x + 2.85, y + 0.08, d - 0.76, 0.02, shade(RED, 0.75));
    for (const q of [-1.9, 0, 1.9])
      roundBox(g, x + q - 0.75, 2.85, d - 0.9, x + q + 0.75, 3.75, d - 0.76, 0.06, GLASS, 2);
  }
  // A tower to hang the hoses in.
  roundBox(g, w - 4.4, h, -d - 0.6, w - 1, h + 5.4, -d + 2.8, 0.2, CREAM, 2);
  roundBox(g, w - 4.7, h + 5.3, -d - 0.9, w - 0.7, h + 5.7, -d + 3.1, 0.15, RED, 2);
  for (const y of [h + 1.4, h + 3.4])
    roundBox(g, w - 3.1, y, -d + 2.7, w - 2.3, y + 1.1, -d + 2.88, 0.06, GLASS, 2);
}

/** A fuel tank with a banded top and a ladder up its side. */
function tank(g: GeoBuilder, f: GeoBuilder, r: number): void {
  lathe(
    g,
    [0, -0.5, 0],
    UP,
    [
      [r, 0],
      [r, 4.6],
      [r, 4.6],
      [r, 5.5],
      [r, 5.5],
      [r + 0.08, 5.55],
      [r - 0.1, 5.7],
      [r * 0.5, 6.2],
      [0, 6.4],
    ],
    30,
    [WHITE, WHITE, RED, RED, WHITE, WHITE, WHITE, WHITE, WHITE],
  );
  for (const s of [-0.24, 0.24]) bar(f, [[s, 0, r + 0.16], [s, 5.9, r + 0.16], [s, 5.9, r - 0.4]], 0.03, STEEL, 5); // prettier-ignore
  for (let y = 0.4; y < 5.6; y += 0.42) bar(f, [[-0.24, y, r + 0.16], [0.24, y, r + 0.16]], 0.02, STEEL, 4); // prettier-ignore
  bar(g, [[-1.4, 0.45, r - 0.2], [-1.4, 0.45, r + 1.1], [-1.4, -0.2, r + 1.2]], 0.14, YELLOW, 8); // prettier-ignore
}

function wheel(g: GeoBuilder, f: GeoBuilder, x: number, z: number, r: number, wide: number): void {
  torus(g, [x, r, z], [0, 0, 1], r - wide * 0.6, wide * 0.62, DARK, 18, 8);
  for (const s of [-1, 1]) lens(f, [x, r, z + s * wide * 0.42], [0, 0, s], r * 0.58, 0.05, WHITE, 14, 2);
}

/** A round-nosed lorry: a tanker for the aircraft, or the fire engine. */
function lorry(g: GeoBuilder, f: GeoBuilder, kind: 'fuel' | 'fire'): void {
  const paint = kind === 'fuel' ? YELLOW : RED;
  roundBox(g, -4, 0.62, -1.05, 4, 0.92, 1.05, 0.08, DARK, 1);
  roundBox(g, 1.9, 0.7, -1.18, 4.15, 2.75, 1.18, 0.38, paint, 4);
  roundBox(g, 2.5, 1.68, -1.2, 4.2, 2.45, 1.2, 0.3, GLASS, 3);
  for (const z of [-1.19, 0, 1.19]) roundBox(g, 3.2, 1.62, z - 0.05, 4.2, 2.5, z + 0.05, 0.04, paint);
  roundBox(g, 4.05, 0.62, -1.1, 4.32, 0.92, 1.1, 0.1, WHITE, 2);
  g.glow = 0.4;
  for (const s of [-1, 1]) lens(g, [4.13, 1.2, s * 0.78], [1, 0, 0], 0.18, 0.08, PALE, 14, 2);
  g.glow = 0;
  for (const s of [-1, 1]) {
    wheel(g, f, 2.9, s * 0.98, 0.5, 0.34);
    for (const x of [-1.6, -2.75]) wheel(g, f, x, s * 0.98, 0.5, 0.34);
  }
  if (kind === 'fuel') {
    lathe(g, [-4.1, 1.95, 0], [1, 0, 0], [[0, 0], [0.7, 0.1], [1.02, 0.32], [1.06, 0.6], [1.06, 2.2], [1.06, 2.2], [1.06, 3.4], [1.06, 3.4], [1.06, 5.2], [1.02, 5.45], [0.7, 5.68], [0, 5.76]], 24, [WHITE, WHITE, WHITE, WHITE, WHITE, RED, RED, WHITE, WHITE, WHITE, WHITE, WHITE]); // prettier-ignore
    for (const x of [-2.9, -1.2, 0.5]) lathe(g, [x, 2.95, 0], UP, [[0.34, 0], [0.34, 0.14], [0.28, 0.2], [0, 0.22]], 12, STEEL); // prettier-ignore
    return;
  }
  roundBox(g, -4.1, 0.8, -1.15, 1.8, 2.5, 1.15, 0.16, RED, 2);
  roundBox(g, -4.13, 1.32, -1.18, 1.82, 1.5, 1.18, 0.04, WHITE);
  for (const x of [-3.2, -1.7, -0.2, 1.2]) {
    for (const s of [-1, 1])
      roundBox(f, x - 0.6, 1.62, s * 1.16 - 0.02, x + 0.6, 2.35, s * 1.16 + 0.02, 0.02, TIN);
  }
  for (const s of [-0.3, 0.3]) bar(g, [[-4.2, 2.78, s], [3.2, 2.98, s]], 0.05, WHITE, 6); // prettier-ignore
  for (let x = -4; x < 3.1; x += 0.5) bar(f, [[x, 2.79 + (x + 4.2) * 0.027, -0.3], [x, 2.79 + (x + 4.2) * 0.027, 0.3]], 0.03, WHITE, 5); // prettier-ignore
  g.glow = 0.8;
  for (const s of [-0.75, 0.75]) ellipsoid(g, [2.6, 2.82, s], [0.2, 0.16, 0.16], BLUE, 10, 6);
  g.glow = 0;
}

/** Steps on wheels, their top against a door 4.2 m up at the +x end. */
function stairs(g: GeoBuilder, f: GeoBuilder): void {
  const [x0, x1, top] = [-2.6, 1.5, 2.95];
  const n = 12;
  for (let k = 0; k < n; k++) {
    const x = lerp(x0, x1, k / n);
    const y = (top * (k + 1)) / n;
    g.box(x, y - 0.12, -0.6, x + (x1 - x0) / n + 0.04, y, 0.6, k % 2 ? TIN : WHITE);
  }
  g.box(x1, top - 0.14, -0.7, x1 + 1.15, top, 0.7, WHITE);
  for (const s of [-1, 1]) {
    const z = s * 0.66;
    sheet(
      g,
      2,
      2,
      (i, j) => ({ p: [i ? x1 : x0, (i ? top : 0.1) + (j ? 0.12 : -0.3), z], n: [0, 0, s] }),
      RED,
    );
    bar(g, [[x0, 1, z], [x1, top + 0.95, z], [x1 + 1.1, top + 0.95, z]], 0.04, WHITE, 6); // prettier-ignore
    for (const t of [0, 0.33, 0.66, 1]) {
      const x = lerp(x0, x1, t);
      bar(f, [[x, top * t, z], [x, 1 + (top - 0.05) * t, z]], 0.03, WHITE, 5); // prettier-ignore
    }
    bar(g, [[x1 + 1, 0.45, z], [x1 + 1, top, z]], 0.06, STEEL, 6); // prettier-ignore
    bar(g, [[-0.6, 0.45, z], [x1 + 1, top - 0.2, z]], 0.05, STEEL, 6); // prettier-ignore
    for (const x of [-0.6, x1 + 0.9]) wheel(g, f, x, s * 0.72, 0.3, 0.2);
  }
  roundBox(g, -1, 0.35, -0.6, x1 + 1.1, 0.55, 0.6, 0.05, RED);
}

/** A little tug, and a train of open carts piled with luggage. */
function luggage(g: GeoBuilder, f: GeoBuilder): void {
  roundBox(g, -1.15, 0.3, -0.66, 1.15, 0.85, 0.66, 0.14, YELLOW, 2);
  roundBox(g, 0.1, 0.8, -0.56, 1.1, 1.1, 0.56, 0.12, YELLOW, 2);
  roundBox(g, -0.95, 0.8, -0.45, -0.72, 1.35, 0.45, 0.08, DARK, 2);
  torus(g, [-0.06, 1.24, 0.1], unit3([-0.5, 0.8, 0]), 0.19, 0.03, DARK, 14, 5);
  for (const x of [-0.75, 0.75]) for (const s of [-1, 1]) wheel(g, f, x, s * 0.6, 0.3, 0.2);
  for (let k = 0; k < AIRFIELD.tug.carts; k++) {
    const x = -2.95 - k * 2.9;
    bar(g, [[x + 1.05, 0.42, 0], [x + 1.95, 0.42, 0]], 0.04, DARK, 5); // prettier-ignore
    roundBox(g, x - 1.1, 0.42, -0.68, x + 1.1, 0.58, 0.68, 0.05, TEAL);
    for (const q of [-0.75, 0.75]) for (const s of [-1, 1]) wheel(g, f, x + q, s * 0.6, 0.22, 0.16);
    for (const q of [-1.02, 1.02]) for (const s of [-0.6, 0.6]) bar(g, [[x + q, 0.5, s], [x + q, 1.75, s]], 0.03, WHITE, 5); // prettier-ignore
    roundBox(g, x - 1.16, 1.72, -0.72, x + 1.16, 1.84, 0.72, 0.05, WHITE);
    for (let b = 0; b < 5; b++) {
      const [bx, bz] = [x - 0.78 + (b % 3) * 0.62, b < 3 ? -0.3 : 0.32];
      const tall = 0.42 + ((b * 7 + k * 3) % 4) * 0.12;
      const c = [RUST, BLUE, RED, YELLOW, DARK, rgb(0x8a6248)][(b * 5 + k * 2) % 6]!;
      roundBox(f, bx - 0.26, 0.58, bz - 0.26, bx + 0.26, 0.58 + tall, bz + 0.26, 0.07, c, 2);
    }
  }
}

/** A dish on a lattice mast out behind the buildings. */
function radar(g: GeoBuilder, f: GeoBuilder): void {
  const top = 9;
  const leg = (k: number, y: number): P3 => {
    const w = lerp(1.35, 0.5, y / top);
    return [(k === 0 || k === 3 ? 1 : -1) * w, y, (k < 2 ? 1 : -1) * w];
  };
  for (let k = 0; k < 4; k++) {
    bar(g, [leg(k, -0.5), leg(k, top)], 0.09, RED, 6);
    for (let i = 0; i < 4; i++) {
      const [a, b] = [(i * top) / 4, ((i + 1) * top) / 4];
      bar(f, [leg(k, a), leg((k + 1) % 4, b)], 0.04, WHITE, 5);
      bar(f, [leg((k + 1) % 4, a), leg(k, b)], 0.04, WHITE, 5);
      bar(g, [leg(k, b), leg((k + 1) % 4, b)], 0.05, WHITE, 5);
    }
  }
  roundBox(g, -0.7, top, -0.7, 0.7, top + 0.4, 0.7, 0.08, WHITE, 2);
  bar(g, [[0, top + 0.3, 0], [0, top + 1.5, 0]], 0.13, STEEL, 8); // prettier-ignore
  for (const out of [1, -1]) {
    sheet(
      g,
      9,
      17,
      (i, j) => {
        const [u, v] = [(i / 8) * 2 - 1, (j / 16) * 2 - 1];
        const z = v * 2.5;
        const y = u * 0.8 * Math.sqrt(1 - 0.75 * v * v);
        return {
          p: [0.3 - 0.16 * z * z - 0.25 * y * y + out * 0.02, top + 1.6 + y, z],
          n: unit3([-out, -0.5 * y * out, -0.32 * z * out]),
        };
      },
      out > 0 ? CREAM : RED,
    );
  }
}

/** A round-roofed hangar of tin, its doors slid back. `trim` is the colour of the doors. */
function hangar(
  g: GeoBuilder,
  f: GeoBuilder,
  { width, depth, height }: { width: number; depth: number; height: number },
  trim: Rgb,
): void {
  /** How much bigger than the old one it is. */
  const big = width / 21;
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
      if (out > 0) roundBox(g, x - 0.05, -0.6, -d, x + 0.05, 0.9, d, 0.03, trim);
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
    0.17 * big ** 0.6,
    RED,
    8,
  );
  roundBox(g, -w, head - 0.12, d - 0.24, w, head + 0.2, d + 0.12, 0.06, shade(trim, 0.95), 2);
  lens(g, [0, head + 1.35 * big, d + 0.01], [0, 0, 1], 0.86 * big, 0.06, WHITE, 28, 2);
  lens(g, [0, head + 1.35 * big, d + 0.06], [0, 0, 1], 0.6 * big, 0.05, RED, 28, 2);
  lens(g, [0, head + 1.35 * big, d + 0.1], [0, 0, 1], 0.32 * big, 0.04, WHITE, 24, 2);
  // Doors slid back to either side.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 2; k++) {
      const x = s * (w - (1.5 + k * 1.2) * big);
      const half = 1.45 * big;
      roundBox(g, x - half, 0.05, d + 0.06 - k * 0.13, x + half, head - 0.1, d + 0.17 - k * 0.13, 0.04, trim);
      for (let y = 0.5; y < head - 0.4; y += 1.8) {
        f.box(
          x - half + 0.05,
          y,
          d + 0.15 - k * 0.13,
          x + half - 0.05,
          y + 0.12,
          d + 0.2 - k * 0.13,
          shade(trim, 0.8),
        );
      }
    }
  }
  // Floor, a workbench and a ladder in the half dark.
  g.box(-w + 0.1, -0.5, -d + 0.1, w - 0.1, 0.03, d + 0.5, rgb(0xb8aa99));
  // Lamps under the roof, and ribs to carry it.
  const ribs = Math.round(3 * big);
  for (let q = 0; q <= ribs; q++) {
    const z = lerp(-d + 0.4, d - 0.4, q / ribs);
    bar(
      g,
      steps(-1, 1, 16).map((t): P3 => [t * (w - 0.3), top(t * (w - 0.3)) - 0.16, z]),
      0.09 * big ** 0.5,
      shade(TIN, 0.8),
      5,
    );
  }
  g.glow = 0.9;
  for (const x of big > 1.5 ? [-0.5, 0, 0.5] : [0]) {
    for (const z of [-0.45, 0.35])
      lens(g, [x * w, top(x * w) - 0.5, z * d], [0, -1, 0], 0.4, 0.1, PALE, 14, 2);
  }
  g.glow = 0;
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
function plane(g: GeoBuilder, f: GeoBuilder, paint: Rgb): void {
  /** What sets off the colour it is painted in. */
  const trim = paint === RED ? CREAM : RED;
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
    paint,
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
    [trim, trim, DARK, trim, trim, trim, trim],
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
        (p) => (Math.abs(p[2]) > half * 0.86 ? trim : tint),
      );
    }
  };
  wing(0.35, 2.03, 1.55, 4.9, 0.12, paint);
  wing(-3.35, 1.44, 0.85, 1.5, 0.05, paint);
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
      (p) => (p[1] > 1.55 ? trim : paint),
    );
  }
  // Struts, legs and wheels.
  for (const s of [-1, 1]) {
    bar(g, [at(0.75, 0.78, s * 0.42), at(0.6, 2, s * 2.7)], 0.035, WHITE, 6);
    bar(g, [at(0.1, 0.78, s * 0.42), at(0, 2, s * 2.7)], 0.035, WHITE, 6);
    bar(g, [at(1.0, 0.7, s * 0.35), [1.15, 0.33, s * 0.95]], 0.045, paint, 6);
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
