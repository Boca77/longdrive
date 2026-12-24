import type { Thing } from './things';

export interface Collider {
  x: number;
  z: number;
  /** Half extents for boxes; a circle has `hz === 0` and radius `hx`. */
  hx: number;
  hz: number;
  cos: number;
  sin: number;
  y0: number;
  y1: number;
  /** Blocks the chase camera as well as the car. */
  solid: boolean;
  /** What stands here, if it is something that can be knocked over. */
  thing?: Thing;
  /** Knocked over: no longer in anybody's way. */
  gone?: boolean;
  /** For slopes: how high it is at some place, or at its nearest edge. Else it is `y1` everywhere. */
  top?: (x: number, z: number) => number;
  /** Whether something there is standing on it, and so cannot run into it. */
  bears?: (x: number, y: number, z: number) => boolean;
  /** How much higher than the car it may be there for the car to get onto it. */
  reach?: number;
}

/** How high something would have to be to clear it. */
export const clearOf = (c: Collider, x: number, z: number): number =>
  c.top ? c.top(x, z) - (c.reach ?? 0) : c.y1;

/** Something solid that gets about, such as other traffic. */
export interface Mover extends Collider {
  vx: number;
  vz: number;
  mass: number;
  /** Takes an impulse (kg m/s) at a point in the world. */
  struck(jx: number, jz: number, x: number, z: number): void;
}

export interface Contact {
  /** Unit normal pointing from the collider towards the circle. */
  nx: number;
  nz: number;
  depth: number;
}

const CELL = 16;

export const boxCollider = (
  x: number,
  z: number,
  hx: number,
  hz: number,
  angle: number,
  y0: number,
  y1: number,
  solid = true,
): Collider => ({ x, z, hx, hz, cos: Math.cos(angle), sin: Math.sin(angle), y0, y1, solid });

export const circleCollider = (x: number, z: number, r: number, y0: number, y1: number): Collider => ({
  x,
  z,
  hx: r,
  hz: 0,
  cos: 1,
  sin: 0,
  y0,
  y1,
  solid: false,
});

/** Penetration of a circle into a collider, or `null` when apart. */
export function circleContact(c: Collider, x: number, z: number, r: number): Contact | null {
  const dx = x - c.x;
  const dz = z - c.z;
  if (c.hz === 0) {
    const d = Math.hypot(dx, dz);
    const depth = r + c.hx - d;
    if (depth <= 0) return null;
    return d > 1e-6 ? { nx: dx / d, nz: dz / d, depth } : { nx: 1, nz: 0, depth };
  }
  const lx = dx * c.cos + dz * c.sin;
  const lz = -dx * c.sin + dz * c.cos;
  const qx = Math.max(-c.hx, Math.min(c.hx, lx));
  const qz = Math.max(-c.hz, Math.min(c.hz, lz));
  let nx = lx - qx;
  let nz = lz - qz;
  let depth: number;
  const d = Math.hypot(nx, nz);
  if (d > 1e-6) {
    if (d >= r) return null;
    depth = r - d;
    nx /= d;
    nz /= d;
  } else {
    // Centre is inside: leave through the closest face.
    const px = c.hx - Math.abs(lx);
    const pz = c.hz - Math.abs(lz);
    if (px < pz) {
      nx = lx < 0 ? -1 : 1;
      nz = 0;
      depth = px + r;
    } else {
      nx = 0;
      nz = lz < 0 ? -1 : 1;
      depth = pz + r;
    }
  }
  return { nx: nx * c.cos - nz * c.sin, nz: nx * c.sin + nz * c.cos, depth };
}

/** Uniform-grid broad phase for static colliders. */
export class ColliderGrid {
  private readonly cells = new Map<number, Collider[]>();
  private readonly found = new Set<Collider>();
  count = 0;

  add(c: Collider): void {
    this.count++;
    const ex = c.hz === 0 ? c.hx : Math.abs(c.cos) * c.hx + Math.abs(c.sin) * c.hz;
    const ez = c.hz === 0 ? c.hx : Math.abs(c.sin) * c.hx + Math.abs(c.cos) * c.hz;
    for (let gx = Math.floor((c.x - ex) / CELL); gx <= Math.floor((c.x + ex) / CELL); gx++) {
      for (let gz = Math.floor((c.z - ez) / CELL); gz <= Math.floor((c.z + ez) / CELL); gz++) {
        const key = (gx + 2048) * 8192 + gz + 2048;
        const list = this.cells.get(key);
        if (list) list.push(c);
        else this.cells.set(key, [c]);
      }
    }
  }

  remove(c: Collider): void {
    for (const [key, list] of this.cells) {
      const i = list.indexOf(c);
      if (i < 0) continue;
      list.splice(i, 1);
      if (!list.length) this.cells.delete(key);
    }
    this.count--;
  }

  /** Visits each collider whose cells touch the circle, once. */
  query(x: number, z: number, r: number, visit: (c: Collider) => void): void {
    this.found.clear();
    for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++) {
      for (let gz = Math.floor((z - r) / CELL); gz <= Math.floor((z + r) / CELL); gz++) {
        const list = this.cells.get((gx + 2048) * 8192 + gz + 2048);
        if (!list) continue;
        for (const c of list) this.found.add(c);
      }
    }
    for (const c of this.found) if (!c.gone) visit(c);
  }

  /** Whether a point, padded by `r`, lies inside a camera-blocking collider. */
  blocks(x: number, y: number, z: number, r: number): boolean {
    let hit = false;
    this.query(x, z, r, (c) => {
      if (!hit && c.solid && y > c.y0 - r && y < (c.top?.(x, z) ?? c.y1) + r && circleContact(c, x, z, r))
        hit = true;
    });
    return hit;
  }
}
