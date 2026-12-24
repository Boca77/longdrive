/** The piers and quays either side of the water between the runway and the island. */
import { hash2 } from '../../core/math';
import {
  MOORINGS,
  onPier,
  onQuay,
  type Pier,
  PIERS,
  pierHalf,
  pierHeight,
  type Quay,
  quayHeight,
  quayLength,
  QUAYS,
  RAIL_STEP,
} from '../../world/docks';
import { HEADING } from '../../world/plain';
import type { World } from '../../world/world';
import { bar, ellipsoid, lathe, torus } from '../curves';
import { blend, type ChunkedBuilder, frame, type P3, type Rgb, rgb, shade } from '../geo';

const UP: P3 = [0, 1, 0];
const PLANK = rgb(0xb98d62);
const PLANK_GREY = rgb(0xa39482);
const BEAM = rgb(0x8a654a);
const PILE = rgb(0x6f5547);
const WET = rgb(0x4d4a45);
const ROPE = rgb(0xe6cf9f);
const WHITE = rgb(0xfdf4e3);
const RED = rgb(0xd9593f);
const IRON = rgb(0x4b4752);
const RUBBER = rgb(0x3c3a42);
const STONE = rgb(0xd9c1a0);
const STONE_DARK = rgb(0xb79c84);
const WEED = rgb(0x6d7a58);
const COPING = rgb(0xeddcbe);
/** Pale enough for the road material to take it for flagstones. */
const FLAGS = rgb(0xdcc9ab);
const FLAGS_WARM = rgb(0xd2b492);

/** The stone tops of the quays, among the roads. */
export function quayPaving(deck: ChunkedBuilder): void {
  for (const q of QUAYS) {
    const long = quayLength(q);
    const [nu, nv] = [Math.round(long / 5), Math.round(q.half / 2.5)];
    const at = (i: number, j: number): P3 => {
      const u = (i / nu) * long;
      const p = onQuay(q, u, (j / nv - 0.5) * 2 * q.half);
      return [p.x, quayHeight(q, u), p.z];
    };
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const h = (k: number): number => hash2(i, j, 860 + k);
        const tone = shade(blend(FLAGS, FLAGS_WARM, h(0) * 0.5), 0.95 + 0.08 * h(1));
        const quad = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)] as const;
        const g = deck.for(quad[0][0], quad[0][2]);
        if (q.front > q.back) g.quad(...quad, tone);
        else g.quad(quad[3], quad[2], quad[1], quad[0], tone);
      }
    }
  }
}

export function harbour(world: World, solid: ChunkedBuilder, fine: ChunkedBuilder): void {
  const depth = (x: number, z: number): number => world.terrain.height(x, z);
  for (const p of PIERS) pier(p, solid, fine, depth);
  for (const q of QUAYS) quay(q, solid, fine, depth);
}

type Depth = (x: number, z: number) => number;

function pier(p: Pier, solid: ChunkedBuilder, fine: ChunkedBuilder, depth: Depth): void {
  const at = (u: number, v: number, dy: number): P3 => {
    const w = onPier(p, u, v);
    return [w.x, pierHeight(u) + dy, w.z];
  };
  /** Four corners that look the same way on either pier. */
  const face = (into: ChunkedBuilder, a: P3, b: P3, c: P3, d: P3, color: Rgb, foot = color): void => {
    const g = into.for(a[0], a[2]);
    if (p.dir > 0) g.quad(a, b, c, d, foot, color);
    else g.quad(b, a, d, c, foot, color);
  };
  // Planks, laid across, greyer where fewer wheels go; no two quite alike.
  const width = 0.42;
  const n = Math.round(p.long / width);
  for (let i = 0; i < n; i++) {
    const [u0, u1] = [(i / n) * p.long, ((i + 1) / n) * p.long];
    const w = pierHalf(p, u0) + 0.12;
    const h = (k: number): number => hash2(i, p.dir, 840 + k);
    const joint = (h(0) - 0.5) * w;
    for (const [v0, v1, k] of [
      [-w, joint, 1],
      [joint, w, 2],
    ] as const) {
      const tone = shade(blend(PLANK, PLANK_GREY, h(k) * 0.75), 0.88 + 0.2 * h(k + 2));
      const gap = 0.02;
      face(solid, at(u0, v1, 0), at(u1 - gap, v1, 0), at(u1 - gap, v0, 0), at(u0, v0, 0), tone);
    }
  }
  const bays = Math.round(p.long / RAIL_STEP);
  const bay = p.long / bays;
  for (let i = 0; i <= bays; i++) {
    const u = i * bay;
    const last = i === bays;
    const half = pierHalf(p, u);
    for (const side of [-1, 1] as const) {
      const v = side * half;
      const w = onPier(p, u, v);
      const floor = depth(w.x, w.z);
      const y = pierHeight(u);
      const g = solid.for(w.x, w.z);
      // Piles run on up through the deck as the posts of the railing.
      if (y - floor > 0.9) {
        const foot = Math.max(floor - 0.6, -13);
        g.cylinder(w.x, foot, w.z, 0.27, 0.5, 0.25, 9, WET, { cap: false, top: PILE });
        g.cylinder(w.x, 0.5, w.z, 0.25, y - 0.2, 0.23, 9, PILE, { cap: false });
      }
      const tall = last ? 1.75 : 1.08;
      g.cylinder(w.x, y - 0.3, w.z, 0.12, y + tall, 0.11, 8, last ? WHITE : BEAM);
      if (last) {
        g.cylinder(w.x, y + tall - 0.42, w.z, 0.135, y + tall - 0.12, 0.13, 8, RED);
        continue;
      }
      const next = pierHalf(p, u + bay) * side;
      // A beam under the edge of the deck, a kerb on top of it, a rail, and a rope that sags below that.
      g.beam(at(u, v, -0.3), at(u + bay, next, -0.3), 0.17, BEAM);
      g.beam(at(u, v, 0.09), at(u + bay, next, 0.09), 0.09, shade(BEAM, 1.12));
      g.beam(at(u, v, 1), at(u + bay, next, 1), 0.06, shade(PLANK, 1.05));
      const f = fine.for(w.x, w.z);
      bar(
        f,
        Array.from({ length: 7 }, (_, k): P3 => {
          const t = k / 6;
          return at(u + bay * t, v + (next - v) * t, 0.66 - 0.14 * Math.sin(Math.PI * t));
        }),
        0.028,
        ROPE,
        5,
      );
      // A lifebuoy here and there, on the inside.
      if (i % 6 === 3) {
        const m = at(u + bay / 2, (v + next) / 2 - side * 0.1, 0.72);
        const along: P3 = [-Math.sin(HEADING) * side, 0, Math.cos(HEADING) * side];
        torus(f, m, along, 0.27, 0.075, (q) => (Math.abs(q[1] - m[1]) < 0.12 ? RED : WHITE), 18, 7);
      }
    }
    if (last) {
      // Nothing across the end but the ends of the planks.
      face(solid, at(u, half, -0.5), at(u, -half, -0.5), at(u, -half, 0), at(u, half, 0), BEAM);
      continue;
    }
    const mid = onPier(p, u, 0);
    const drop = pierHeight(u) - depth(mid.x, mid.z);
    const [h0, h1] = [pierHalf(p, u), pierHalf(p, u + bay)];
    if (drop > 0.9) {
      const g = solid.for(mid.x, mid.z);
      g.beam(at(u, -half, -0.42), at(u, half, -0.42), 0.16, shade(BEAM, 0.9));
      if (drop > 5) {
        g.beam(at(u, -half, -0.7), at(u, half, -3.6), 0.09, PILE);
        g.beam(at(u, half, -0.7), at(u, -half, -3.6), 0.09, PILE);
      }
    }
    // Dark between the planks, instead of the glare of the sea.
    face(solid, at(u, h0, -0.05), at(u + bay, h1, -0.05), at(u + bay, -h1, -0.05), at(u, -h0, -0.05), WET);
    face(solid, at(u, -h0, -0.16), at(u + bay, -h1, -0.16), at(u + bay, h1, -0.16), at(u, h0, -0.16), PILE);
    // Close to the land it stands on a bank of stone.
    if (u > 46) continue;
    for (const side of [-1, 1] as const) {
      const wall = (k: number, v: number): P3 => {
        const w = onPier(p, k, v);
        return [w.x, Math.min(depth(w.x, w.z) - 0.6, pierHeight(k) - 0.4), w.z];
      };
      const [a, b] = [wall(u, side * h0), wall(u + bay, side * h1)];
      const [c, d] = [at(u + bay, side * h1, -0.18), at(u, side * h0, -0.18)];
      const tone = shade(STONE_DARK, 0.92 + 0.14 * hash2(i, side, 850));
      if (side > 0) face(solid, a, b, c, d, tone);
      else face(solid, b, a, d, c, tone);
    }
    if (u + bay > 46) {
      const [a, b] = [onPier(p, u + bay, -h1), onPier(p, u + bay, h1)];
      const low = (w: { x: number; z: number }): number => depth(w.x, w.z) - 0.6;
      const [c, d] = [at(u + bay, h1, -0.18), at(u + bay, -h1, -0.18)];
      face(solid, [b.x, low(b), b.z], [a.x, low(a), a.z], d, c, STONE_DARK);
    }
  }
}

function quay(q: Quay, solid: ChunkedBuilder, fine: ChunkedBuilder, depth: Depth): void {
  const long = quayLength(q);
  const out = Math.sign(q.front - q.back);
  /** A stretch of wall in courses of stone, looking away from the quay. */
  const wall = (u0: number, v0: number, u1: number, v1: number): void => {
    const metres = Math.hypot(u1 - u0, v1 - v0);
    const blocks = Math.max(1, Math.round(metres / 1.9));
    for (let i = 0; i < blocks; i++) {
      const spot = (t: number): { x: number; z: number; top: number } => {
        const u = u0 + ((u1 - u0) * t) / blocks;
        return { ...onQuay(q, u, v0 + ((v1 - v0) * t) / blocks), top: quayHeight(q, u) };
      };
      const [a, b] = [spot(i), spot(i + 1)];
      const low = Math.min(depth(a.x, a.z), depth(b.x, b.z)) - 1;
      const g = solid.for(a.x, a.z);
      for (let k = 0; k < 9; k++) {
        const [y1, y0] = [k * 0.85, (k + 1) * 0.85];
        // All the rest below the water in one.
        const deep = k === 8 || a.top - y0 < -1.6;
        const foot = (w: typeof a): number => (deep ? Math.min(low, w.top - y0) : w.top - y0);
        if (Math.max(a.top, b.top) - y1 < low) break;
        const h = hash2(i + k * 57, Math.round(u0 + v0), 852);
        const stone = blend(STONE, STONE_DARK, 0.25 + 0.6 * h);
        const damp = a.top - y0 < 0.7 ? blend(stone, WEED, 0.65) : stone;
        g.quad(
          [a.x, foot(a), a.z],
          [b.x, foot(b), b.z],
          [b.x, b.top - y1, b.z],
          [a.x, a.top - y1, a.z],
          k ? damp : COPING,
        );
        if (deep) break;
      }
    }
  };
  const w = q.half;
  // Round it so that every wall looks outwards, whichever way it points.
  if (out > 0) {
    wall(long, w, long, -w);
    wall(0, w, long, w);
    wall(long, -w, 0, -w);
  } else {
    wall(long, -w, long, w);
    wall(long, w, 0, w);
    wall(0, -w, long, -w);
  }
  for (const side of [-1, 1] as const) {
    // A low kerb along the sides; the front has none.
    for (let u = 2; u < long - 6; u += 8) {
      const p = (k: number): P3 => {
        const s = onQuay(q, k, side * (w - 0.22));
        return [s.x, quayHeight(q, k) + 0.08, s.z];
      };
      const a = p(u);
      solid.for(a[0], a[2]).beam(a, p(Math.min(u + 7.9, long - 6)), 0.2, COPING);
    }
    for (const u of MOORINGS) {
      const p = onQuay(q, u, side * (w - 0.8));
      const g = fine.for(p.x, p.z);
      g.at = frame(p.x, quayHeight(q, u), p.z, 0);
      lathe(g, [0, -0.05, 0], UP, [[0.3, 0], [0.24, 0.1], [0.17, 0.2], [0.16, 0.46], [0.27, 0.56], [0.28, 0.66], [0.16, 0.74], [0, 0.76]], 14, IRON); // prettier-ignore
      torus(g, [0, 0.2, 0], UP, 0.2, 0.04, ROPE, 14, 5);
      torus(g, [0.05, 0.28, 0], UP, 0.19, 0.04, ROPE, 14, 5);
      g.reset();
    }
  }
  // Old tyres along the front, for boats to lie against, and a lamp in the wall at either corner.
  for (let v = -w + 3; v <= w - 2; v += 6) {
    const p = onQuay(q, long + 0.16, v);
    const g = fine.for(p.x, p.z);
    const dir: P3 = [out * Math.cos(HEADING), 0, out * Math.sin(HEADING)];
    torus(g, [p.x, q.low - 1.25, p.z], dir, 0.42, 0.17, RUBBER, 16, 7);
    bar(g, [[p.x, q.low - 0.9, p.z], [p.x, q.low - 0.1, p.z]], 0.03, ROPE, 5); // prettier-ignore
  }
  for (const side of [-1, 1]) {
    const p = onQuay(q, long - 1.2, side * (w - 1));
    const g = solid.for(p.x, p.z);
    g.at = frame(p.x, q.low, p.z, 0);
    lathe(g, [0, -0.1, 0], UP, [[0.42, 0], [0.4, 0.3], [0.2, 0.5], [0.16, 2.1], [0.3, 2.2], [0.3, 2.3]], 14, side > 0 ? RED : WHITE); // prettier-ignore
    g.glow = 1;
    ellipsoid(g, [0, 2.4, 0], [0.2, 0.26, 0.2], side > 0 ? rgb(0xff8a5a) : rgb(0xffefc4), 10, 7);
    g.reset();
  }
}
