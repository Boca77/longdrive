/** The concrete of the airfield: slabs with joints between them, and the paint that leads aircraft over it. */
import { hash2 } from '../core/math';
import {
  AIRFIELD,
  airfieldToWorld,
  APRON,
  BACK_TRACK,
  CAR_PARK,
  TAXI_HALF,
  TAXIWAYS,
} from '../world/airfield';
import type { World } from '../world/world';
import { blend, type ChunkedBuilder, type P3, type Rgb, rgb, shade } from './geo';

/** The concrete has a breath of green in it, by which the road material knows it from flagstones. */
const PAVED = {
  apron: rgb(0xb8b9ad),
  taxiway: rgb(0x989186),
  yard: rgb(0x85807f),
} as const;
const STAIN = rgb(0x8e9088);
const EDGE = rgb(0x9c9088);
const YELLOW = rgb(0xf3bd48);
const WHITE = rgb(0xf8ecd6);
/** Side of a slab as it was poured. */
const POUR = 7.5;

export function airfieldPaving(world: World, deck: ChunkedBuilder, lines: ChunkedBuilder): void {
  const { paving } = world.terrain;
  /** A point on the airfield, `up` above its paving. */
  const at = (x: number, z: number, up = 0): P3 => {
    const w = airfieldToWorld(x, z);
    return [w.x, paving.level(w.x, w.z) + up, w.z];
  };
  const patch = (into: ChunkedBuilder, corners: readonly P3[], color: Rgb): void => {
    const x = corners.reduce((a, c) => a + c[0], 0) / corners.length;
    const z = corners.reduce((a, c) => a + c[2], 0) / corners.length;
    const g = into.for(x, z);
    const v = corners.map((c) => g.vertex(c, [0, 1, 0], color));
    // Whichever way round looks up.
    const [a, b, c] = corners as [P3, P3, P3];
    const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0;
    for (let i = 1; i < v.length - 1; i++) {
      if (up) g.face(v[0]!, v[i]!, v[i + 1]!);
      else g.face(v[0]!, v[i + 1]!, v[i]!);
    }
  };
  /** A painted line, or a joint, in pieces short enough to follow the ground. */
  const line = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    half: number,
    color: Rgb,
    up = 0.02,
  ): void => {
    const long = Math.hypot(x1 - x0, z1 - z0);
    const [nx, nz] = [(-(z1 - z0) / long) * half, ((x1 - x0) / long) * half];
    const n = Math.max(1, Math.ceil(long / 24));
    for (let i = 0; i < n; i++) {
      const [ax, az] = [x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n];
      const [bx, bz] = [x0 + ((x1 - x0) * (i + 1)) / n, z0 + ((z1 - z0) * (i + 1)) / n];
      const quad = [at(ax - nx, az - nz, up), at(bx - nx, bz - nz, up), at(bx + nx, bz + nz, up), at(ax + nx, az + nz, up)]; // prettier-ignore
      patch(lines, quad, color);
    }
  };

  for (const { kind, corners } of paving.slabs) {
    const base = PAVED[kind];
    const n = corners.length;
    if (n === 4) {
      const [a, b, c, d] = corners as [P2, P2, P2, P2];
      const nu = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / POUR));
      const nv = Math.max(1, Math.round(Math.hypot(d[0] - a[0], d[1] - a[1]) / POUR));
      const spot = (i: number, j: number): P2 => {
        const [u, v] = [i / nu, j / nv];
        const mix = (k: 0 | 1): number =>
          (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v;
        return [mix(0), mix(1)];
      };
      for (let i = 0; i < nu; i++) {
        for (let j = 0; j < nv; j++) {
          const quad = [spot(i, j), spot(i + 1, j), spot(i + 1, j + 1), spot(i, j + 1)];
          const [x, z] = quad[0]!;
          const h = (k: number): number => hash2(Math.round(x), Math.round(z), 820 + k);
          // Some were poured again later, and some have had oil on them.
          const tone = blend(shade(base, 0.965 + 0.07 * h(0)), STAIN, h(1) > 0.93 ? 0.3 : h(1) * 0.08);
          patch(deck, quad.map(([px, pz]) => at(px, pz)), tone); // prettier-ignore
        }
      }
      const joint = shade(base, 0.8);
      for (let i = 1; i < nu; i++) line(...spot(i, 0), ...spot(i, nv), 0.035, joint, 0.008);
      for (let j = 1; j < nv; j++) line(...spot(0, j), ...spot(nu, j), 0.035, joint, 0.008);
    } else {
      patch(deck, corners.map(([x, z]) => at(x, z)), base); // prettier-ignore
    }
    // The edge of the concrete, down into the ground.
    for (let i = 0; i < n; i++) {
      const [a, b] = [corners[i]!, corners[(i + 1) % n]!];
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 24));
      for (let k = 0; k < steps; k++) {
        const p = (t: number, up: number): P3 =>
          at(a[0] + ((b[0] - a[0]) * t) / steps, a[1] + ((b[1] - a[1]) * t) / steps, up);
        const [q0, q1] = [p(k, 0), p(k + 1, 0)];
        const g = deck.for(q0[0], q0[2]);
        g.quad(q0, q1, p(k + 1, -0.5), p(k, -0.5), EDGE);
        g.quad(q1, q0, p(k, -0.5), p(k + 1, -0.5), EDGE);
      }
    }
  }

  // Yellow lines to follow: in from the runway, along the front of the apron, and to every stand.
  const lane = 33;
  const guide = (points: readonly P2[]): void => {
    for (let i = 1; i < points.length; i++) line(...points[i - 1]!, ...points[i]!, 0.13, YELLOW);
  };
  const { x0, x1, z0, z1 } = APRON;
  for (const x of TAXIWAYS) guide([[x, 84], [x, lane]]); // prettier-ignore
  guide([[TAXIWAYS[0] - 26, lane], [TAXIWAYS[2] + 18, lane]]); // prettier-ignore
  guide([[BACK_TRACK.from, 84], [BACK_TRACK.from, BACK_TRACK.z], [x0 - 4, BACK_TRACK.z], [x0 + 12, lane]]); // prettier-ignore
  for (const t of TAXIWAYS) {
    // Where to hold short of the runway.
    for (const k of [0, 0.7]) line(t - TAXI_HALF + 0.4, 69 + k, t + TAXI_HALF - 0.4, 69 + k, 0.14, YELLOW);
    for (let q = -TAXI_HALF + 0.8; q < TAXI_HALF - 1; q += 2)
      line(t + q, 70.7, t + q + 1.1, 70.7, 0.14, YELLOW);
    for (const s of [-1, 1]) line(t + s * (TAXI_HALF - 0.5), 62, t + s * (TAXI_HALF - 0.5), 58, 0.08, YELLOW);
  }
  const { liner, propliner, freighter, hangars, light } = AIRFIELD;
  for (const { x, z, angle } of [liner, propliner, freighter]) {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const nose = 17;
    const out: P2 = [x + ((lane - z) * c) / Math.max(s, 0.35), lane];
    const tip: P2 = [x + nose * c, z + nose * s];
    if (s > 0.35) guide([[x - 14 * c, z - 14 * s], tip, out]); // prettier-ignore
    else guide([[x - 22 * c, z - 22 * s], tip, [tip[0] + 9, tip[1] + 9], [tip[0] + 21, lane]]); // prettier-ignore
    line(tip[0] - 2.4 * s, tip[1] + 2.4 * c, tip[0] + 2.4 * s, tip[1] - 2.4 * c, 0.16, YELLOW);
  }
  for (const h of hangars) guide([[h.x, h.z + h.depth / 2 + 0.6], [h.x, -36]]); // prettier-ignore
  guide([[-146, -36], [-46, -36]]); // prettier-ignore
  for (const p of light) {
    const [c, s] = [Math.cos(p.angle), Math.sin(p.angle)];
    guide([[p.x - 4 * c, p.z - 4 * s], [p.x + 9 * c, p.z + 9 * s]]); // prettier-ignore
  }
  // A red line keeps the public off the apron, and a white one runs round its edge.
  line(14, -46.6, 74, -46.6, 0.16, rgb(0xd9573f));
  line(x0 + 1, z0 + 2, x0 + 1, z1 - 27.5, 0.1, WHITE);
  line(x1 - 1, z0 + 28, x1 - 1, z1 - 1, 0.1, WHITE);
  // Bays of the car park.
  const p = CAR_PARK;
  for (let x = p.x0 + 1.4; x < p.x1; x += 3.2) {
    line(x, p.z0 + 1, x, p.z0 + 6.2, 0.06, WHITE);
    line(x, p.z0 + 13, x, p.z0 + 18, 0.06, WHITE);
  }
}

type P2 = readonly [number, number];
