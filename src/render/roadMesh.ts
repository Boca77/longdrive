import { type BufferGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { clamp, hash2, lerp, TAU } from '../core/math';
import type { Road } from '../world/roads';
import { FOUNTAIN } from '../world/scatter';
import { Surface } from '../world/surfaces';
import {
  AVENUE,
  type Block,
  BLOCKS,
  classifyPlan,
  type Corner,
  cornerAt,
  CURB,
  pavingTint,
  planToWorld,
  STREETS,
  surfaceLift,
  TOWN,
  townHeight,
} from '../world/town';
import type { World } from '../world/world';
import { lathe, roundBox } from './curves';
import { blend, ChunkedBuilder, type GeoBuilder, type P3, type Rgb, rgb, shade } from './geo';
import { surfaceMaterial } from './materials';
import { motorwayWorks, underLamps } from './motorway';

const ASPHALT = rgb(0x5d5568);
const ASPHALT_WORN = rgb(0x746a78);
const COUNTRY = rgb(0x7a6d74);
const LINE = rgb(0xf7ecd8);
const COBBLE = rgb(0xb08f7f);
const COBBLE_DARK = rgb(0x94786f);
const PAVEMENT = rgb(0xd9c3a3);
const KERB = rgb(0xeee0c6);
const PLAZA = rgb(0xe9cfa6);
const PLAZA_DARK = rgb(0xc98f6b);
const PARK = rgb(0xa4b04c);
const CONCRETE = rgb(0xd8c4a8);
const CONCRETE_DARK = rgb(0xb39f92);
const STEEL = rgb(0xd5d3cf);
const STEEL_DARK = rgb(0x8c8790);

const LINE_LIFT = 0.025;

/** Where surfaces overlap, the more important road is laid a touch higher and wins. */
const LIFT: Record<Road['kind'], number> = {
  motorway: 0.04,
  highway: 0.028,
  country: 0.014,
  pass: 0.007,
  ramp: 0,
};

function asMeshes(geometries: BufferGeometry[], casts: boolean, group: Group, mottle = 0.07): void {
  const material = surfaceMaterial({ mottle });
  for (const g of geometries) {
    const mesh = new Mesh(g, material);
    mesh.receiveShadow = true;
    mesh.castShadow = casts;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
}

export function createRoads(world: World): Group {
  const group = new Group();
  const deck = new ChunkedBuilder(180);
  const lines = new ChunkedBuilder(180);
  const solid = new ChunkedBuilder(180);
  // Road and markings underground take the light of the lamps instead of the sun.
  const lamplit = new ChunkedBuilder(180);
  for (const road of world.roads.roads) roadSurface(road, world, deck, solid, lamplit);
  for (const road of world.roads.roads) roadLines(road, world, lines, lamplit);
  railings(world, solid);
  motorwayWorks(world, solid, lamplit);
  piers(world, solid);
  townGround(deck);
  for (const b of BLOCKS) if (b.kind === 'plaza') plazaPaving(deck, b);
  townLines(lines);
  asMeshes(deck.build(), false, group, 0.09);
  asMeshes(lines.build(), false, group, 0.1);
  asMeshes(solid.build(), true, group);
  const glow = new MeshBasicMaterial({ vertexColors: true });
  for (const g of lamplit.build()) {
    const mesh = new Mesh(g, glow);
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  return group;
}

function roadSurface(
  road: Road,
  world: World,
  deck: ChunkedBuilder,
  solid: ChunkedBuilder,
  lamplit: ChunkedBuilder,
): void {
  const light = underLamps(road);
  const lift = LIFT[road.kind];
  const base = road.kind === 'country' || road.kind === 'pass' ? COUNTRY : ASPHALT;
  // Cross-section from left to right, with subtly polished wheel tracks.
  const h = road.half;
  const lanes = {
    motorway: [-6.65, -2.93, 2.93, 6.65],
    highway: [-5.1, -1.75, 1.75, 5.1],
    country: [-h * 0.5, h * 0.5],
    pass: [-h * 0.5, h * 0.5],
    ramp: [0],
  }[road.kind];
  const cuts = new Set<number>([-h, h, 0]);
  for (const l of lanes) for (const o of [-1.25, -0.8, -0.4, 0.4, 0.8, 1.25]) cuts.add(l + o);
  const lats = [...cuts].filter((l) => l >= -h && l <= h).sort((a, b) => a - b);
  const worn = (lat: number): number => {
    let w = 0;
    for (const l of lanes) {
      const d = Math.abs(Math.abs(lat - l) - 0.8);
      w = Math.max(w, 1 - d / 0.42);
    }
    return clamp(w, 0, 1) * 0.55;
  };
  const colors = lats.map((l) => blend(base, ASPHALT_WORN, worn(l)));
  const edge = shade(base, 1.12);

  for (let i = 0; i < road.n - 1; i++) {
    const glow = light(i + 0.5);
    const g = (glow ? lamplit : deck).for(road.x[i]!, road.z[i]!);
    const plain = (c: Rgb): Rgb => c;
    const near = glow ? (light(i) ?? glow) : plain;
    const next = glow ? (light(i + 1) ?? glow) : plain;
    const at = (s: number, lat: number, dy = 0): P3 => {
      const p = road.offset(Math.min(s, road.n - 1), lat);
      return [p.x, p.y + dy + lift, p.z];
    };
    for (let k = 0; k < lats.length - 1; k++) {
      const a = lats[k]!;
      const b = lats[k + 1]!;
      const n = upAt(road, i);
      const c0 = k === 0 ? edge : colors[k]!;
      const c1 = k === lats.length - 2 ? edge : colors[k + 1]!;
      const v0 = g.vertex(at(i, a), n, near(c0));
      g.vertex(at(i, b), n, near(c1));
      g.vertex(at(i + 1, b), n, next(c1));
      g.vertex(at(i + 1, a), n, next(c0));
      g.face(v0, v0 + 1, v0 + 2);
      g.face(v0, v0 + 2, v0 + 3);
    }
    /** Whether another carriageway carries on from this one on a side. */
    const joined = (side: number): boolean => {
      const p = road.offset(i + 0.5, side * (h + 0.7));
      const other = world.roads.beside(road, p.x, p.y, p.z);
      return other !== null && other.dist < other.road.half + 0.3 && Math.abs(other.y - p.y) < 0.6;
    };
    if (road.isBridge(i) || road.isBridge(i + 1)) {
      // Concrete deck with a parapet kerb on each side.
      const s = solid.for(road.x[i]!, road.z[i]!);
      const o = h + 0.95;
      for (const side of [-1, 1]) {
        if (joined(side)) continue;
        const A = (t: number, l: number, dy: number): P3 => at(t, side * l, dy);
        const q = (a: P3, b: P3, c: P3, d: P3, col: Rgb): void =>
          side > 0 ? s.quad(a, b, c, d, col) : s.quad(b, a, d, c, col);
        q(A(i, o, -1.1), A(i + 1, o, -1.1), A(i + 1, o, 0.26), A(i, o, 0.26), CONCRETE);
        q(A(i, h, 0.26), A(i, o, 0.26), A(i + 1, o, 0.26), A(i + 1, h, 0.26), KERB);
        q(A(i, h, -0.02), A(i, h, 0.26), A(i + 1, h, 0.26), A(i + 1, h, -0.02), CONCRETE_DARK);
      }
      s.quad(at(i, o, -1.1), at(i, -o, -1.1), at(i + 1, -o, -1.1), at(i + 1, o, -1.1), CONCRETE_DARK);
    } else if (!road.isTunnel(i)) {
      // Skirts tuck the road edge into the verge.
      const dirt = rgb(0xcdb083);
      for (const side of [-1, 1]) {
        if (joined(side)) continue;
        const a = at(i, side * h);
        const b = at(i + 1, side * h);
        const c = at(i + 1, side * (h + 1.5), -0.42);
        const d = at(i, side * (h + 1.5), -0.42);
        if (side > 0) g.quad(d, c, b, a, dirt);
        else g.quad(a, b, c, d, dirt);
      }
    }
  }
}

function upAt(road: Road, i: number): P3 {
  const grade = (road.y[Math.min(i + 1, road.n - 1)]! - road.y[Math.max(i - 1, 0)]!) / (2 * road.step);
  const cross = road.cross[i]!;
  const nx = -grade * road.tx[i]! + cross * road.tz[i]!;
  const nz = -grade * road.tz[i]! - cross * road.tx[i]!;
  const l = Math.hypot(nx, 1, nz);
  return [nx / l, 1 / l, nz / l];
}

function roadLines(road: Road, world: World, lines: ChunkedBuilder, lamplit: ChunkedBuilder): void {
  const light = underLamps(road);
  const stripe = (from: number, to: number, lat: number, half: number): void => {
    // Follow the road's own segments so paint never sinks into the surface.
    let t = from;
    while (t < to - 1e-6) {
      const next = Math.min(to, Math.floor(t + 1 + 1e-6));
      const a = road.offset(t, lat - half);
      const b = road.offset(t, lat + half);
      const c = road.offset(next, lat + half);
      const d = road.offset(next, lat - half);
      const other = world.roads.beside(road, a.x, a.y, a.z);
      const main = LIFT[road.kind];
      const gives = other !== null && LIFT[other.road.kind] > main;
      const crossing =
        other !== null &&
        other.dist < other.road.half + (gives ? 0.6 : -0.6) &&
        // Slip roads do not interrupt the main carriageway, only break its edge line.
        !(other.road.kind === 'ramp' && road.kind !== 'ramp' && Math.floor(t) % 2 === 0);
      if (!crossing) {
        const y = LINE_LIFT + main * 0.7 + 0.004;
        const glow = light((t + next) / 2);
        (glow ? lamplit : lines)
          .for(a.x, a.z)
          .quad(
            [a.x, a.y + y, a.z],
            [b.x, b.y + y, b.z],
            [c.x, c.y + y, c.z],
            [d.x, d.y + y, d.z],
            glow ? glow(LINE) : LINE,
          );
      }
      t = next;
    }
  };
  const end = road.n - 1;
  if (road.kind === 'motorway') {
    for (const s of [-1, 1]) {
      stripe(0, end, s * 8.55, 0.1);
      stripe(10, end - 10, s * 1.05, 0.09);
    }
    for (let i = 1; i < end - 2; i += 3) for (const s of [-4.8, 4.8]) stripe(i, i + 1, s, 0.07);
  } else if (road.kind === 'ramp') {
    for (const side of [-1, 1]) stripe(0, end, side * (road.half - 0.3), 0.07);
  } else if (road.kind === 'highway') {
    for (const side of [-1, 1]) stripe(0, end, side * (road.half - 0.35), 0.075);
    for (const side of [-0.16, 0.16]) stripe(0, end, side, 0.06);
    for (let i = 1; i < end - 2; i += 3) for (const s of [-3.42, 3.42]) stripe(i, i + 1, s, 0.07);
  } else {
    for (const side of [-1, 1]) stripe(0, end, side * (road.half - 0.28), 0.05);
    for (let i = 2; i < end - 2; i += 2.5) stripe(i, i + 0.9, 0, 0.055);
  }
}

function railings(world: World, solid: ChunkedBuilder): void {
  for (const r of world.rails) {
    const lat = r.side * (r.road.half + 0.72);
    for (let i = r.from; i < r.to; i++) {
      const a = r.road.offset(i, lat);
      const b = r.road.offset(i + 1, lat);
      const g = solid.for(a.x, a.z);
      if (r.bridge) {
        // Low stone parapet, crenellated by posts.
        for (const [y0, y1, w, c] of [
          [0.2, 0.86, 0.11, CONCRETE],
          [0.86, 1, 0.19, KERB],
        ] as const) {
          const nx = -a.tz;
          const nz = a.tx;
          const p = (q: { x: number; y: number; z: number }, s: number, y: number): P3 => [
            q.x + nx * w * s,
            q.y + y,
            q.z + nz * w * s,
          ];
          g.quad(p(a, 1, y0), p(b, 1, y0), p(b, 1, y1), p(a, 1, y1), c);
          g.quad(p(b, -1, y0), p(a, -1, y0), p(a, -1, y1), p(b, -1, y1), c);
          g.quad(p(a, 1, y1), p(b, 1, y1), p(b, -1, y1), p(a, -1, y1), c);
        }
        if ((i - r.from) % 2 === 0) {
          g.at = { x: a.x, y: a.y, z: a.z, cos: a.tx, sin: a.tz };
          g.box(-0.2, 0.2, -0.2, 0.2, 1.12, 0.2, KERB);
        }
        continue;
      }
      const inward = -r.side;
      const nx = -a.tz * inward;
      const nz = a.tx * inward;
      // W-beam: two bright ribs with a dark fold between.
      const rib = (y0: number, y1: number, out0: number, out1: number, c: Rgb): void => {
        const p = (q: { x: number; y: number; z: number }, y: number, o: number): P3 => [
          q.x + nx * o,
          q.y + y,
          q.z + nz * o,
        ];
        const A = p(a, y0, out0);
        const B = p(b, y0, out0);
        const C = p(b, y1, out1);
        const D = p(a, y1, out1);
        g.quad(A, B, C, D, c);
        g.quad(B, A, D, C, shade(c, 0.7));
      };
      rib(0.42, 0.5, 0.03, 0.09, STEEL_DARK);
      rib(0.5, 0.57, 0.09, 0.05, STEEL);
      rib(0.57, 0.64, 0.05, 0.09, STEEL_DARK);
      rib(0.64, 0.74, 0.09, 0.03, STEEL);
      g.at = { x: a.x, y: a.y, z: a.z, cos: a.tx, sin: a.tz };
      g.box(-0.05, -0.7, -0.06, 0.05, 0.68, 0.06, STEEL_DARK);
    }
  }
}

function piers(world: World, solid: ChunkedBuilder): void {
  for (const p of world.bridgePiers()) {
    const g = solid.for(p.x, p.z);
    g.at = { x: p.x, y: 0, z: p.z, cos: Math.cos(p.angle), sin: Math.sin(p.angle) };
    const w = p.half * 0.62;
    const top = p.top - 0.9;
    // Two round columns flaring into the crosshead.
    for (const z of p.half < 4 ? [0] : [-w, w]) {
      lathe(
        g,
        [0, 0, z],
        [0, 1, 0],
        [
          [1.35, p.bottom],
          [1.3, p.bottom + 0.8],
          [0.85, p.bottom + 1.5],
          [0.78, top - 1.6],
          [0.95, top - 0.7],
          [1.25, top + 0.05],
        ],
        18,
        [CONCRETE_DARK, CONCRETE_DARK, CONCRETE_DARK, CONCRETE, CONCRETE, KERB],
      );
    }
    roundBox(g, -1.3, top, -p.half - 0.5, 1.3, p.top + 0.1, p.half + 0.5, 0.35, KERB, 3);
  }
}

/** Sorted plan coordinates covering every edge, subdivided to follow the curved plan. */
function planCuts(axis: 'u' | 'v'): number[] {
  const [lo, hi] = axis === 'u' ? [TOWN.u0, TOWN.u1] : [TOWN.v0, TOWN.v1];
  const cuts = new Set<number>([lo, hi]);
  const add = (c: number): void => {
    if (c > lo && c < hi) cuts.add(Math.round(c * 1000) / 1000);
  };
  for (const s of STREETS) {
    if (s.axis !== axis) continue;
    for (const d of [s.half, s.half + s.walk]) {
      add(s.at - d);
      add(s.at + d);
    }
  }
  for (const b of BLOCKS) {
    for (const a of b.alleys) {
      add(axis === 'u' ? a.u0 : a.v0);
      add(axis === 'u' ? a.u1 : a.v1);
    }
  }
  const sorted = [...cuts].sort((a, b) => a - b).filter((c, i, all) => i === 0 || c - all[i - 1]! > 0.02);
  const out: number[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    const n = Math.max(1, Math.ceil((b - a) / 3.5));
    for (let k = 0; k < n; k++) out.push(lerp(a, b, k / n));
  }
  out.push(sorted[sorted.length - 1]!);
  return out;
}

function townGround(out: ChunkedBuilder): void {
  const us = planCuts('u');
  const vs = planCuts('v');
  const surface = (i: number, j: number): Surface | null =>
    i < 0 || j < 0 || i >= us.length - 1 || j >= vs.length - 1
      ? null
      : cornerAt((us[i]! + us[i + 1]!) / 2, (vs[j]! + vs[j + 1]!) / 2)
        ? Surface.Pavement
        : classifyPlan((us[i]! + us[i + 1]!) / 2, (vs[j]! + vs[j + 1]!) / 2);
  const at = (u: number, v: number, dy: number): P3 => {
    const p = planToWorld(u, v);
    return [p.x, townHeight(p.x, p.z) + dy, p.z];
  };
  const colorOf = (s: Surface, u: number, v: number): Rgb => {
    const t = pavingTint(u, v);
    switch (s) {
      case Surface.Asphalt:
        return shade(ASPHALT, 1.06 + t * 0.05);
      case Surface.Cobble:
        return blend(COBBLE, COBBLE_DARK, clamp(0.4 + t * 0.7, 0, 1));
      case Surface.Grass:
        return shade(PARK, 1 + t * 0.1);
      default:
        return shade(PAVEMENT, 1 + t * 0.09);
    }
  };
  for (let i = 0; i < us.length - 1; i++) {
    for (let j = 0; j < vs.length - 1; j++) {
      const s = surface(i, j);
      if (s === null) continue;
      const u0 = us[i]!;
      const u1 = us[i + 1]!;
      const v0 = vs[j]!;
      const v1 = vs[j + 1]!;
      const lift = surfaceLift(s);
      const c = planToWorld((u0 + u1) / 2, (v0 + v1) / 2);
      const g = out.for(c.x, c.z);
      const color = colorOf(s, (u0 + u1) / 2, (v0 + v1) / 2);
      const corner = cornerAt((u0 + u1) / 2, (v0 + v1) / 2);
      if (corner) {
        kerbCorner(g, corner, at, color, colorOf(Surface.Asphalt, corner.u, corner.v));
        continue;
      }
      if (s !== Surface.Plaza) {
        g.quad(at(u0, v1, lift), at(u1, v1, lift), at(u1, v0, lift), at(u0, v0, lift), color);
      }
      // Kerb faces wherever a neighbour is lower.
      const face = (n: Surface | null, a: [number, number], b: [number, number]): void => {
        const low = n === null ? -1.2 : surfaceLift(n);
        if (lift - low < 0.03) return;
        g.quad(at(...a, low), at(...b, low), at(...b, lift), at(...a, lift), n === null ? PAVEMENT : KERB);
      };
      face(surface(i, j + 1), [u0, v1], [u1, v1]);
      face(surface(i, j - 1), [u1, v0], [u0, v0]);
      face(surface(i + 1, j), [u1, v1], [u1, v0]);
      face(surface(i - 1, j), [u0, v0], [u0, v1]);
      // Pale kerb stones along the pavement edge.
      if (s === Surface.Pavement) {
        const w = 0.22;
        const rim = (n: Surface | null, a0: number, b0: number, a1: number, b1: number): void => {
          if (n !== Surface.Asphalt && n !== Surface.Cobble) return;
          const y = CURB + 0.006;
          g.quad(at(a0, b1, y), at(a1, b1, y), at(a1, b0, y), at(a0, b0, y), KERB);
        };
        rim(surface(i, j + 1), u0, v1 - w, u1, v1);
        rim(surface(i, j - 1), u0, v0, u1, v0 + w);
        rim(surface(i + 1, j), u1 - w, v0, u1, v1);
        rim(surface(i - 1, j), u0, v0, u0 + w, v1);
      }
    }
  }
}

type PlanMap = (u: number, v: number, dy: number) => P3;

/** Pavement corner with a swept kerb. */
function kerbCorner(g: GeoBuilder, c: Corner, at: PlanMap, pavement: Rgb, asphalt: Rgb): void {
  const n = 9;
  // The arc runs around the far corner of the cell; `k` moves it inwards.
  const arc = (i: number, dy: number, k = 1): P3 => {
    const a = (i / n) * (Math.PI / 2);
    return at(c.u + c.su * c.wu * (1 - k * Math.cos(a)), c.v + c.sv * c.wv * (1 - k * Math.sin(a)), dy);
  };
  const inner = at(c.u + c.su * c.wu, c.v + c.sv * c.wv, CURB);
  const outer = at(c.u, c.v, 0);
  const quad = (a: P3, b: P3, d: P3, e: P3, color: Rgb): void =>
    c.su * c.sv > 0 ? g.quad(a, b, d, e, color) : g.quad(e, d, b, a, color);
  for (let i = 0; i < n; i++) {
    quad(inner, arc(i + 1, CURB, 0.93), arc(i, CURB, 0.93), inner, pavement);
    quad(arc(i, CURB, 0.93), arc(i + 1, CURB, 0.93), arc(i + 1, CURB), arc(i, CURB), KERB);
    quad(arc(i, CURB), arc(i + 1, CURB), arc(i + 1, 0), arc(i, 0), KERB);
    quad(arc(i, 0), arc(i + 1, 0), outer, outer, asphalt);
  }
}

/** Plaza paving: scalloped rings spreading from the fountain, cut off at the edges of the square. */
function plazaPaving(out: ChunkedBuilder, b: Block): void {
  const { u, v } = FOUNTAIN;
  const corners = [
    [b.u0, b.v0],
    [b.u1, b.v0],
    [b.u1, b.v1],
    [b.u0, b.v1],
  ].map(([x, y]) => Math.atan2(y! - v, x! - u));
  const angles = [...Array.from({ length: 192 }, (_, i) => -Math.PI + (i / 192) * TAU), ...corners].sort(
    (p, q) => p - q,
  );
  /** Distance to the edge of the square. */
  const edge = (a: number): number => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return Math.min(
      c > 1e-9 ? (b.u1 - u) / c : c < -1e-9 ? (b.u0 - u) / c : Infinity,
      s > 1e-9 ? (b.v1 - v) / s : s < -1e-9 ? (b.v0 - v) / s : Infinity,
    );
  };
  const step = 1.25;
  const rings = Math.ceil(Math.max(...corners.map(edge)) / step) + 2;
  const ring = (k: number, a: number): number => {
    // More scallops further out, so they stay about the same size.
    const petals = 12 * 2 ** Math.max(0, Math.min(2, Math.floor(k / 9)));
    const wave = k % 9 === 4 || k % 9 === 7 ? 0.62 * Math.abs(Math.sin((a * petals) / 2)) : 0;
    return k * step + wave;
  };
  const lift = surfaceLift(Surface.Plaza);
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i]!;
    const next = i + 1 < angles.length ? angles[i + 1]! : angles[0]! + TAU;
    if (next - a < 1e-6) continue;
    const ea = edge(a);
    const eb = edge(next);
    const mid = (a + next) / 2;
    for (let k = 0; k < rings; k++) {
      const p0 = Math.min(ea, ring(k, a));
      const p1 = Math.min(ea, ring(k + 1, a));
      const q0 = Math.min(eb, ring(k, next));
      const q1 = Math.min(eb, ring(k + 1, next));
      if (p1 - p0 < 1e-4 && q1 - q0 < 1e-4) break;
      const at = (r: number, t: number): P3 => {
        const w = planToWorld(u + Math.cos(t) * r, v + Math.sin(t) * r);
        return [w.x, townHeight(w.x, w.z) + lift, w.z];
      };
      const t = 0.05 * pavingTint(u + Math.cos(mid) * p1, v + Math.sin(mid) * p1);
      const band = k % 9;
      const color =
        band >= 4 && band < 7
          ? blend(PLAZA, PLAZA_DARK, band === 5 ? 0.62 : 0.42)
          : shade(PLAZA, (band === 1 ? 0.93 : 1) + t);
      const c = planToWorld(u + Math.cos(mid) * p1, v + Math.sin(mid) * p1);
      out.for(c.x, c.z).quad(at(q0, next), at(q1, next), at(p1, a), at(p0, a), color);
    }
  }
}

function townLines(lines: ChunkedBuilder): void {
  const paint = (u0: number, v0: number, u1: number, v1: number): void => {
    const nu = Math.max(1, Math.ceil((u1 - u0) / 2.5));
    const nv = Math.max(1, Math.ceil((v1 - v0) / 2.5));
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const at = (u: number, v: number): P3 => {
          const p = planToWorld(u, v);
          return [p.x, townHeight(p.x, p.z) + LINE_LIFT, p.z];
        };
        const a0 = lerp(u0, u1, i / nu);
        const a1 = lerp(u0, u1, (i + 1) / nu);
        const b0 = lerp(v0, v1, j / nv);
        const b1 = lerp(v0, v1, (j + 1) / nv);
        const p = planToWorld(a0, b0);
        lines.for(p.x, p.z).quad(at(a0, b1), at(a1, b1), at(a1, b0), at(a0, b0), LINE);
      }
    }
  };
  const crossings = STREETS.filter((s) => s.axis === 'u').map((s) => s.at);
  const clear = (u: number, pad: number): boolean => crossings.every((c) => Math.abs(u - c) > pad);

  // Avenue: double centre line and dashed lane dividers.
  for (let u = TOWN.u0; u < TOWN.u1 - 1; u += 2) {
    if (!clear(u + 1, 9.5)) continue;
    for (const v of [-0.16, 0.16]) paint(u, v - 0.06, u + 2, v + 0.06);
  }
  for (let u = TOWN.u0 + 2; u < TOWN.u1 - 4; u += 8) {
    if (!clear(u + 1.5, 10)) continue;
    for (const v of [-3.42, 3.42]) paint(u, v - 0.06, u + 3, v + 0.06);
  }
  // Zebra crossings where the avenue meets each street.
  for (const c of crossings) {
    if (Math.abs(c) > 190) continue;
    for (const side of [-1, 1]) {
      const at = c + side * 7.4;
      for (let v = -AVENUE.half + 0.7; v < AVENUE.half - 0.5; v += 1.05) {
        paint(at - 1.25, v, at + 1.25, v + 0.52);
      }
      for (let u = c - 3; u < c + 3; u += 1.05) {
        const v = side * (AVENUE.half + 1.7);
        paint(u, v - 1.1, u + 0.52, v + 1.1);
      }
    }
  }
  // Minor streets: short centre dashes.
  for (const s of STREETS) {
    if (s === AVENUE) continue;
    const [lo, hi] = s.axis === 'u' ? [TOWN.v0, TOWN.v1] : [TOWN.u0, TOWN.u1];
    const cross = STREETS.filter((o) => o.axis !== s.axis);
    for (let a = lo + 4; a < hi - 4; a += 6) {
      if (!cross.every((o) => Math.abs(a + 0.9 - o.at) > o.half + o.walk + 1.5)) continue;
      if (hash2(Math.round(a), Math.round(s.at), 5) < 0.12) continue;
      if (s.axis === 'u') paint(s.at - 0.05, a, s.at + 0.05, a + 1.8);
      else paint(a, s.at - 0.05, a + 1.8, s.at + 0.05);
    }
  }
}
