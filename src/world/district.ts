/**
 * A built-up area with its own street plan, as pure data.
 *
 * Everything is laid out on a flat rectangular plan in (u, v) and then bent into the world by a
 * conformal map. Conformal maps preserve angles, so streets curve gently while every junction and
 * building corner stays square.
 */
import { clamp } from '../core/math';
import { Surface } from './surfaces';

export interface Vec2 {
  x: number;
  z: number;
}

export interface PlanPoint {
  u: number;
  v: number;
}

export interface Rect {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

export interface Street {
  /** 'u' streets run along constant u (north-south), 'v' streets along constant v. */
  axis: 'u' | 'v';
  at: number;
  half: number;
  walk: number;
  /** The one direction traffic may take, or 0 for both. */
  way: 1 | -1 | 0;
  /** A main street: two lanes each way, shops, trees, and where lost cars are put back. */
  main?: boolean;
  /** Whether cars park along it. */
  parking?: boolean;
}

export type BlockKind = 'built' | 'plaza' | 'park' | 'homes';

export interface Alley extends Rect {
  axis: 'u' | 'v';
}

export interface Block extends Rect {
  col: number;
  row: number;
  kind: BlockKind;
  alleys: Alley[];
}

/** Where the pavements of two streets meet: the kerb sweeps round it in a quarter ellipse. */
export interface Corner {
  /** Point where the two kerb lines would cross. */
  u: number;
  v: number;
  /** Direction from there towards the building, as signs, and the pavement widths that way. */
  su: 1 | -1;
  sv: 1 | -1;
  wu: number;
  wv: number;
}

export const CURB = 0.13;

/** Height above the lie of the land for a paved surface. */
export const surfaceLift = (s: Surface): number =>
  s === Surface.Asphalt || s === Surface.Cobble ? 0 : s === Surface.Plaza ? 0.07 : CURB;

export interface DistrictSpec {
  id: string;
  /** World position of the plan's origin, and how far its axes are turned (x towards z). */
  x: number;
  z: number;
  angle?: number;
  /** Bend of the streets: waves per metre and their depth. */
  warp?: { k: number; a: number };
  bounds: Rect;
  streets: readonly Street[];
  blocks: readonly Block[];
  /** The lie of the land, before kerbs. */
  height: (x: number, z: number) => number;
  /** Largest square of ground drawn in one piece, metres. */
  cell?: number;
}

export class District {
  readonly id: string;
  readonly bounds: Rect;
  readonly streets: readonly Street[];
  readonly blocks: readonly Block[];
  readonly height: (x: number, z: number) => number;
  readonly cell: number;
  /** A circle round all of it. */
  readonly reach: number;
  readonly x: number;
  readonly z: number;
  readonly uStreets: readonly Street[];
  readonly vStreets: readonly Street[];
  private readonly k: number;
  private readonly a: number;
  private readonly angle: number;
  private readonly cos: number;
  private readonly sin: number;

  constructor(spec: DistrictSpec) {
    this.id = spec.id;
    this.x = spec.x;
    this.z = spec.z;
    this.angle = spec.angle ?? 0;
    this.cos = Math.cos(this.angle);
    this.sin = Math.sin(this.angle);
    this.k = spec.warp?.k ?? 0;
    this.a = spec.warp?.a ?? 0;
    this.bounds = spec.bounds;
    this.streets = spec.streets;
    this.blocks = spec.blocks;
    this.height = spec.height;
    this.cell = spec.cell ?? 3.5;
    this.uStreets = spec.streets.filter((s) => s.axis === 'u').sort((a, b) => a.at - b.at);
    this.vStreets = spec.streets.filter((s) => s.axis === 'v').sort((a, b) => a.at - b.at);
    const { u0, u1, v0, v1 } = spec.bounds;
    let reach = 0;
    for (const u of [u0, 0, u1]) {
      for (const v of [v0, 0, v1]) {
        const p = this.toWorld(u, v);
        reach = Math.max(reach, Math.hypot(p.x - this.x, p.z - this.z));
      }
    }
    this.reach = reach + 6;
  }

  /** World position of a plan point. Computes w + i * A * sin(k * w) for w = u + iv. */
  toWorld(u: number, v: number): Vec2 {
    const ku = this.k * u;
    const kv = this.k * v;
    const lx = u - this.a * Math.cos(ku) * Math.sinh(kv);
    const lz = v + this.a * Math.sin(ku) * Math.cosh(kv);
    return {
      x: this.x + lx * this.cos - lz * this.sin,
      z: this.z + lx * this.sin + lz * this.cos,
    };
  }

  /** Local rotation (radians, x towards z) and scale of the plan at a point. */
  frame(u: number, v: number): { angle: number; scale: number } {
    const ku = this.k * u;
    const kv = this.k * v;
    const re = 1 + this.a * this.k * Math.sin(ku) * Math.sinh(kv);
    const im = this.a * this.k * Math.cos(ku) * Math.cosh(kv);
    return { angle: this.angle + Math.atan2(im, re), scale: Math.hypot(re, im) };
  }

  /** Inverse of {@link toWorld} by complex Newton iteration. Valid in and around the district. */
  toPlan(x: number, z: number, out: PlanPoint = { u: 0, v: 0 }): PlanPoint {
    const dx = x - this.x;
    const dz = z - this.z;
    const px = dx * this.cos + dz * this.sin;
    const pz = -dx * this.sin + dz * this.cos;
    let u = px;
    let v = pz;
    if (this.a) {
      const ak = this.a * this.k;
      for (let i = 0; i < 6; i++) {
        const ku = this.k * u;
        const kv = clamp(this.k * v, -3, 3);
        const s = Math.sin(ku);
        const c = Math.cos(ku);
        const sh = Math.sinh(kv);
        const ch = Math.cosh(kv);
        const ex = u - this.a * c * sh - px;
        const ez = v + this.a * s * ch - pz;
        const re = 1 + ak * s * sh;
        const im = ak * c * ch;
        const d = Math.max(re * re + im * im, 0.05);
        u -= (ex * re + ez * im) / d;
        v -= (ez * re - ex * im) / d;
      }
    }
    out.u = u;
    out.v = v;
    return out;
  }

  /** Whether a point could be inside at all, without the cost of finding out. */
  around(x: number, z: number, pad = 0): boolean {
    const [dx, dz, r] = [x - this.x, z - this.z, this.reach + pad];
    return dx * dx + dz * dz < r * r;
  }

  /** Signed distance (metres, approximately) outside the paved rectangle; negative inside. */
  distance(x: number, z: number, scratch: PlanPoint): number {
    this.toPlan(x, z, scratch);
    const { u0, u1, v0, v1 } = this.bounds;
    const du = Math.max(u0 - scratch.u, scratch.u - u1);
    const dv = Math.max(v0 - scratch.v, scratch.v - v1);
    return du > 0 && dv > 0 ? Math.hypot(du, dv) : Math.max(du, dv);
  }

  cornerAt(u: number, v: number): Corner | null {
    for (const a of this.uStreets) {
      const du = Math.abs(u - a.at) - a.half;
      if (du < 0 || du >= a.walk) continue;
      for (const b of this.vStreets) {
        const dv = Math.abs(v - b.at) - b.half;
        if (dv < 0 || dv >= b.walk) continue;
        const su = u > a.at ? 1 : -1;
        const sv = v > b.at ? 1 : -1;
        return { u: a.at + su * a.half, v: b.at + sv * b.half, su, sv, wu: a.walk, wv: b.walk };
      }
    }
    return null;
  }

  /** Surface at a plan point, or `null` outside the paved area. */
  classify(u: number, v: number): Surface | null {
    const { u0, u1, v0, v1 } = this.bounds;
    if (u < u0 || u > u1 || v < v0 || v > v1) return null;
    let walk = false;
    for (const s of this.streets) {
      const d = Math.abs((s.axis === 'u' ? u : v) - s.at);
      if (d < s.half) return Surface.Asphalt;
      if (d < s.half + s.walk) walk = true;
    }
    if (walk) {
      const c = this.cornerAt(u, v);
      if (c) {
        const p = 1 - Math.abs(u - c.u) / c.wu;
        const q = 1 - Math.abs(v - c.v) / c.wv;
        return p * p + q * q > 1 ? Surface.Asphalt : Surface.Pavement;
      }
    }
    let inside: Block | null = null;
    for (const b of this.blocks) {
      for (const a of b.alleys) {
        if (u > a.u0 && u < a.u1 && v > a.v0 && v < a.v1) return Surface.Cobble;
      }
      if (u >= b.u0 && u <= b.u1 && v >= b.v0 && v <= b.v1) inside = b;
    }
    if (walk || !inside) return Surface.Pavement;
    if (inside.kind === 'plaza') return Surface.Plaza;
    if (inside.kind === 'park' || inside.kind === 'homes') return Surface.Grass;
    return Surface.Pavement;
  }

  /** Distance along a street to the closest junction with a crossing street. */
  junctionGap(street: Street, along: number): number {
    let gap = Infinity;
    for (const o of street.axis === 'u' ? this.vStreets : this.uStreets) {
      gap = Math.min(gap, Math.abs(along - o.at) - o.half - o.walk);
    }
    return gap;
  }

  /** Plan point a way along a street and to the side of its middle. */
  on(street: Street, along: number, across: number): PlanPoint {
    return street.axis === 'u' ? { u: street.at + across, v: along } : { u: along, v: street.at + across };
  }

  /** Position on the paved ground, with the turn of the plan there. */
  spot(u: number, v: number): Vec2 & { y: number; angle: number } {
    const p = this.toWorld(u, v);
    return { ...p, y: this.height(p.x, p.z), angle: this.frame(u, v).angle };
  }
}

/** The blocks between the streets of a plan. */
export function blocksOf(
  streets: readonly Street[],
  describe: (
    block: Rect & { col: number; row: number },
    edges: { u: Street; n: Street; s: Street },
  ) => {
    kind: BlockKind;
    alleys?: Alley[];
  },
): Block[] {
  const us = streets.filter((s) => s.axis === 'u').sort((a, b) => a.at - b.at);
  const vs = streets.filter((s) => s.axis === 'v').sort((a, b) => a.at - b.at);
  const out: Block[] = [];
  for (let col = 0; col < us.length - 1; col++) {
    for (let row = 0; row < vs.length - 1; row++) {
      const [w, e, n, s] = [us[col]!, us[col + 1]!, vs[row]!, vs[row + 1]!];
      const rect = {
        u0: w.at + w.half + w.walk,
        u1: e.at - e.half - e.walk,
        v0: n.at + n.half + n.walk,
        v1: s.at - s.half - s.walk,
        col,
        row,
      };
      const { kind, alleys = [] } = describe(rect, { u: w, n, s });
      out.push({ ...rect, kind, alleys });
    }
  }
  return out;
}
