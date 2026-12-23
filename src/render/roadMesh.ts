import { type BufferGeometry, Group, Mesh } from 'three';
import { clamp, hash2, lerp } from '../core/math';
import type { Road } from '../world/roads';
import { Surface } from '../world/surfaces';
import {
  AVENUE,
  BLOCKS,
  classifyPlan,
  CURB,
  pavingTint,
  planToWorld,
  STREETS,
  surfaceLift,
  TOWN,
  townHeight,
} from '../world/town';
import type { World } from '../world/world';
import { blend, ChunkedBuilder, type P3, type Rgb, rgb, shade } from './geo';
import { surfaceMaterial } from './materials';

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
  // Main road last, so its surface wins where side roads overlap it.
  const roads = [...world.roads.roads].reverse();
  roads.forEach((road, order) => roadSurface(road, world, deck, solid, order * 0.012));
  for (const road of roads) roadLines(road, world, lines);
  railings(world, solid);
  piers(world, solid);
  townGround(deck);
  townLines(lines);
  asMeshes(deck.build(), false, group, 0.09);
  asMeshes(lines.build(), false, group, 0.1);
  asMeshes(solid.build(), true, group);
  return group;
}

function roadSurface(
  road: Road,
  world: World,
  deck: ChunkedBuilder,
  solid: ChunkedBuilder,
  lift: number,
): void {
  const highway = road.kind === 'highway';
  const base = highway ? ASPHALT : COUNTRY;
  // Cross-section from left to right, with subtly polished wheel tracks.
  const h = road.half;
  const lanes = highway ? [-5.1, -1.75, 1.75, 5.1] : [-h * 0.5, h * 0.5];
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
    const g = deck.for(road.x[i]!, road.z[i]!);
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
      const v0 = g.vertex(at(i, a), n, c0);
      g.vertex(at(i, b), n, c1);
      g.vertex(at(i + 1, b), n, c1);
      g.vertex(at(i + 1, a), n, c0);
      g.face(v0, v0 + 1, v0 + 2);
      g.face(v0, v0 + 2, v0 + 3);
    }
    if (road.isBridge(i) || road.isBridge(i + 1)) {
      // Concrete deck with a parapet kerb on each side.
      const s = solid.for(road.x[i]!, road.z[i]!);
      const o = h + 0.95;
      for (const side of [-1, 1]) {
        const A = (t: number, l: number, dy: number): P3 => at(t, side * l, dy);
        const q = (a: P3, b: P3, c: P3, d: P3, col: Rgb): void =>
          side > 0 ? s.quad(a, b, c, d, col) : s.quad(b, a, d, c, col);
        q(A(i, o, -1.1), A(i + 1, o, -1.1), A(i + 1, o, 0.26), A(i, o, 0.26), CONCRETE);
        q(A(i, h, 0.26), A(i, o, 0.26), A(i + 1, o, 0.26), A(i + 1, h, 0.26), KERB);
        q(A(i, h, -0.02), A(i, h, 0.26), A(i + 1, h, 0.26), A(i + 1, h, -0.02), CONCRETE_DARK);
      }
      s.quad(at(i, o, -1.1), at(i, -o, -1.1), at(i + 1, -o, -1.1), at(i + 1, o, -1.1), CONCRETE_DARK);
    } else {
      // Skirts tuck the road edge into the verge.
      const hit = world.roads.nearest(road.x[i]!, road.z[i]!, (r) => r !== road);
      if (hit && hit.dist < hit.road.half + 1) continue;
      const dirt = rgb(0xcdb083);
      for (const side of [-1, 1]) {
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

function roadLines(road: Road, world: World, lines: ChunkedBuilder): void {
  const stripe = (from: number, to: number, lat: number, half: number): void => {
    // Follow the road's own segments so paint never sinks into the surface.
    let t = from;
    while (t < to - 1e-6) {
      const next = Math.min(to, Math.floor(t + 1 + 1e-6));
      const a = road.offset(t, lat - half);
      const b = road.offset(t, lat + half);
      const c = road.offset(next, lat + half);
      const d = road.offset(next, lat - half);
      const other = world.roads.nearest(a.x, a.z, (r) => r !== road);
      const crossing = other && other.dist < other.road.half + (road.kind === 'highway' ? -0.6 : 0.6);
      if (!crossing) {
        const y = LINE_LIFT + 0.024;
        lines
          .for(a.x, a.z)
          .quad([a.x, a.y + y, a.z], [b.x, b.y + y, b.z], [c.x, c.y + y, c.z], [d.x, d.y + y, d.z], LINE);
      }
      t = next;
    }
  };
  const end = road.n - 1;
  if (road.kind === 'highway') {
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
    const w = p.half * 0.72;
    g.box(-0.9, p.bottom, -w, 0.9, p.top - 0.9, w, CONCRETE, { base: CONCRETE_DARK });
    g.box(-1.2, p.top - 0.9, -p.half - 0.5, 1.2, p.top + 0.1, p.half + 0.5, KERB, { bottom: true });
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
    const n = Math.max(1, Math.ceil((b - a) / 3.2));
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
      : classifyPlan((us[i]! + us[i + 1]!) / 2, (vs[j]! + vs[j + 1]!) / 2);
  const colorOf = (s: Surface, u: number, v: number): Rgb => {
    const t = pavingTint(u, v);
    switch (s) {
      case Surface.Asphalt:
        return shade(ASPHALT, 1.06 + t * 0.05);
      case Surface.Cobble:
        return blend(COBBLE, COBBLE_DARK, clamp(0.4 + t * 0.7, 0, 1));
      case Surface.Plaza: {
        // Radiating bands around the fountain.
        const r = Math.hypot(u + 1, v - 38);
        return Math.floor(r / 3.2) % 3 === 0 ? blend(PLAZA, PLAZA_DARK, 0.5) : shade(PLAZA, 1 + t * 0.05);
      }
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
      const at = (u: number, v: number, dy: number): P3 => {
        const p = planToWorld(u, v);
        return [p.x, townHeight(p.x, p.z) + dy, p.z];
      };
      const c = planToWorld((u0 + u1) / 2, (v0 + v1) / 2);
      const g = out.for(c.x, c.z);
      const color = colorOf(s, (u0 + u1) / 2, (v0 + v1) / 2);
      g.quad(at(u0, v1, lift), at(u1, v1, lift), at(u1, v0, lift), at(u0, v0, lift), color);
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
