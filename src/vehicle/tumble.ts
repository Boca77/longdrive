/**
 * A car thrown off its wheels: a rigid body that spins, rolls, slides on its roof and comes to rest.
 *
 * Its frame is that of the car: x ahead, y up, z to the right, about the centre of mass. It touches the
 * ground with the corners of its hull, and walls and other cars with a row of upright cylinders, as a
 * car on its wheels does.
 */
import { clamp } from '../core/math';
import { circleContact, clearOf, type Collider, type Mover } from '../world/colliders';
import { Surface } from '../world/surfaces';
import type { DrivingWorld, GroundSample } from '../world/world';

const G = 9.81;
/** Rubber holds on to the road better than paint does. */
const TYRE = 0.72;
const METAL = 0.52;
/** Radians a second; anything faster is a blur. */
const MAX_SPIN = 8.5;
const PASSES = 6;

export interface V3 {
  x: number;
  y: number;
  z: number;
}
const vec = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
const cross = (a: V3, b: V3): V3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;

/** What a car measures, as far as falling over is concerned. */
export interface Hull {
  mass: number;
  /** Moments of inertia about the axes ahead, up and to the right. */
  inertia: readonly [number, number, number];
  /** Height of the centre of mass above the road. */
  cg: number;
  axles: readonly [number, number];
  /** Half the distance between left and right wheels, half the length, half the width. */
  track: number;
  long: number;
  wide: number;
  /** The roof: its rear and front edge, half its width, and its height above the road. */
  top: readonly [number, number, number, number];
  /** Upright cylinders along the car that meet walls and other cars. */
  offsets: readonly number[];
  radius: number;
}

/** A knock on the bodywork, in the frame of the car but measured up from the road it stood on. */
export interface Knock {
  f: number;
  r: number;
  h: number;
  /** Which way it was pushed. */
  nf: number;
  nr: number;
  nh: number;
}

interface Touch {
  r: V3;
  n: V3;
  depth: number;
  grip: number;
  bounce: number;
  /** Impulses so far this step. */
  jn: number;
  jt: V3;
  corner: V3;
}

export class Tumbling {
  /** Centre of mass, its velocity, and the spin, all in the world. */
  readonly at = vec();
  readonly v = vec();
  readonly w = vec();
  /** Attitude, as a quaternion. */
  readonly q = { x: 0, y: 0, z: 0, w: 1 };
  /** Wheels on the ground, and corners of the bodywork. */
  wheels = 0;
  corners = 0;
  /** How level it stands with the ground under its wheels, 1 when flat on it. */
  private footing = 0;
  /** Seconds it has lain still. */
  still = 0;
  private readonly points: { at: V3; tyre: boolean }[];
  /** World axes of the car. */
  readonly ahead = vec(1);
  readonly up = vec(0, 1);
  readonly right = vec(0, 0, 1);
  private readonly sample: GroundSample = { y: 0, surface: Surface.Asphalt };

  constructor(
    readonly hull: Hull,
    /** Told of every knock, and how hard it was in metres a second. */
    private readonly feel: (strength: number, knock: Knock) => void,
  ) {
    const { cg, axles, track, long, wide, top } = hull;
    const [rear, front, half, height] = top;
    this.points = [];
    const add = (x: number, y: number, z: number, tyre = false): void => {
      for (const side of [-1, 1]) this.points.push({ at: vec(x, y - cg, z * side), tyre });
    };
    for (const x of axles) add(x, 0, track, true);
    for (const s of [-1, 1]) {
      add(s * long, Math.min(0.3, cg * 0.6), wide * 0.85);
      add(s * long * 0.95, height * 0.52, wide * 0.92);
    }
    add(rear, height, half);
    add(front, height, half);
  }

  /** Takes over a car: turned by yaw, pitch and roll, with `origin` this far below its centre of mass. */
  start(origin: V3, below: number, yaw: number, pitch: number, roll: number): this {
    const [cy, sy] = [Math.cos(-yaw / 2), Math.sin(-yaw / 2)];
    const [cz, sz] = [Math.cos(pitch / 2), Math.sin(pitch / 2)];
    const [cx, sx] = [Math.cos(-roll / 2), Math.sin(-roll / 2)];
    // Yaw, then pitch, then roll.
    const [ax, ay, az, aw] = [sy * sz, sy * cz, cy * sz, cy * cz];
    this.q.x = ax * cx + aw * sx;
    this.q.y = ay * cx + az * sx;
    this.q.z = az * cx - ay * sx;
    this.q.w = aw * cx - ax * sx;
    this.axes();
    this.put(origin, below);
    return this;
  }

  /** Moves it so that its origin, `below` the centre of mass, is somewhere. */
  put(origin: V3, below: number): void {
    this.at.x = origin.x + this.up.x * below;
    this.at.y = origin.y + this.up.y * below;
    this.at.z = origin.z + this.up.z * below;
  }

  origin(below: number, out: V3): void {
    out.x = this.at.x - this.up.x * below;
    out.y = this.at.y - this.up.y * below;
    out.z = this.at.z - this.up.z * below;
  }

  get yaw(): number {
    return Math.atan2(this.ahead.z, this.ahead.x);
  }

  get pitch(): number {
    return Math.asin(clamp(this.ahead.y, -1, 1));
  }

  get roll(): number {
    return Math.atan2(this.right.y, this.up.y);
  }

  get speed(): number {
    return Math.hypot(this.v.x, this.v.y, this.v.z);
  }

  get spin(): number {
    return Math.hypot(this.w.x, this.w.y, this.w.z);
  }

  /** Back on its wheels, and not about to leave them. */
  get upright(): boolean {
    return this.wheels > 2 && this.footing > 0.93 && Math.hypot(this.w.x, this.w.z) < 0.9;
  }

  private axes(): void {
    const { x, y, z, w } = this.q;
    const { ahead, up, right } = this;
    ahead.x = 1 - 2 * (y * y + z * z);
    ahead.y = 2 * (x * y + z * w);
    ahead.z = 2 * (x * z - y * w);
    up.x = 2 * (x * y - z * w);
    up.y = 1 - 2 * (x * x + z * z);
    up.z = 2 * (y * z + x * w);
    right.x = 2 * (x * z + y * w);
    right.y = 2 * (y * z - x * w);
    right.z = 1 - 2 * (x * x + y * y);
  }

  /** From the frame of the car to that of the world. */
  private out(p: V3): V3 {
    const { ahead: a, up: u, right: r } = this;
    return vec(
      a.x * p.x + u.x * p.y + r.x * p.z,
      a.y * p.x + u.y * p.y + r.y * p.z,
      a.z * p.x + u.z * p.y + r.z * p.z,
    );
  }

  private in(p: V3): V3 {
    return vec(dot(this.ahead, p), dot(this.up, p), dot(this.right, p));
  }

  /** How the spin changes with a twist. */
  private yields(twist: V3): V3 {
    const [ix, iy, iz] = this.hull.inertia;
    const t = this.in(twist);
    return this.out(vec(t.x / ix, t.y / iy, t.z / iz));
  }

  /** One over the mass that a push along `n` at `r` finds there. */
  private ease(r: V3, n: V3): number {
    return 1 / this.hull.mass + dot(cross(this.yields(cross(r, n)), r), n);
  }

  private moving(r: V3): V3 {
    const t = cross(this.w, r);
    return vec(this.v.x + t.x, this.v.y + t.y, this.v.z + t.z);
  }

  private push(r: V3, j: V3): void {
    const { mass } = this.hull;
    this.v.x += j.x / mass;
    this.v.y += j.y / mass;
    this.v.z += j.z / mass;
    const s = this.yields(cross(r, j));
    this.w.x += s.x;
    this.w.y += s.y;
    this.w.z += s.z;
    const fast = this.spin / MAX_SPIN;
    if (fast > 1) {
      this.w.x /= fast;
      this.w.y /= fast;
      this.w.z /= fast;
    }
  }

  /** Whether a knock is worth getting up for, once it has come to rest. */
  private stirs(change: number): boolean {
    if (change < 0.25 && this.still > 0) return false;
    this.still = 0;
    return true;
  }

  private tell(strength: number, r: V3, n: V3): void {
    if (strength < 1.2) return;
    const p = this.in(r);
    const d = this.in(n);
    this.feel(strength, { f: p.x, r: p.z, h: p.y + this.hull.cg, nf: d.x, nr: d.z, nh: d.y });
  }

  /** Height in the world at which something of a certain height meets the bodywork. */
  private level(top: number, nx = 0, nz = 0): number {
    // Lower from the side, by the sills and wheels: that is what trips it.
    const side = Math.abs(this.right.x * nx + this.right.z * nz);
    const low = this.at.y - this.hull.cg * (0.5 + 0.42 * side);
    return Math.min(low, Math.max(top, this.at.y - this.hull.cg));
  }

  /** Takes an impulse from the side at a place in the world. */
  knock(jx: number, jz: number, x: number, z: number): void {
    const j = Math.hypot(jx, jz) || 1;
    if (!this.stirs(j / this.hull.mass)) return;
    const r = vec(x - this.at.x, this.level(Infinity, jx / j, jz / j) - this.at.y, z - this.at.z);
    this.push(r, vec(jx, 0, jz));
    this.tell(j / this.hull.mass, r, vec(jx / j, 0, jz / j));
  }

  /**
   * Runs into something at `x`, `z`, that pushes it along `nx`, `nz`. Metal folds rather than springs
   * back, and cars that meet climb each other a little.
   */
  strike(nx: number, nz: number, x: number, z: number, top: number, other?: Mover): void {
    const r = vec(x - this.at.x, this.level(top, nx, nz) - this.at.y, z - this.at.z);
    const climb = other ? 0.16 : 0;
    const l = Math.hypot(1, climb);
    const n = vec(nx / l, climb / l, nz / l);
    const c = this.moving(r);
    c.x -= other?.vx ?? 0;
    c.z -= other?.vz ?? 0;
    const vn = c.x * nx + c.z * nz;
    if (vn >= 0 || !this.stirs(-vn)) return;
    const jn = (-1.06 * vn) / (this.ease(r, n) + (other ? 1 / other.mass : 0));
    // Whatever slides along it is held back.
    const tx = c.x - vn * nx;
    const tz = c.z - vn * nz;
    const slide = Math.hypot(tx, tz) || 1;
    const jt = Math.min(0.3 * jn, slide * this.hull.mass * 0.4) / slide;
    const j = vec(jn * n.x - tx * jt, jn * n.y, jn * n.z - tz * jt);
    this.push(r, j);
    this.tell(-vn, r, vec(nx, 0, nz));
    other?.struck(-j.x, -j.z, x, z);
  }

  /** Meets walls, trees and whoever is about, `except` for itself. */
  collide(world: DrivingWorld, except?: Mover): void {
    const { offsets, radius } = this.hull;
    for (const o of offsets) {
      const c = this.out(vec(o, 0, 0));
      const [x, y, z] = [this.at.x + c.x, this.at.y + c.y, this.at.z + c.z];
      const meets = (m: Collider, other?: Mover): void => {
        if (m.bears?.(this.at.x, this.at.y - 0.35, this.at.z)) return;
        if (y - 0.35 > clearOf(m, x, z) || y + 0.6 < m.y0) return;
        const hit = circleContact(m, x, z, radius);
        if (!hit) return;
        const { nx, nz, depth } = hit;
        const vn = -(this.v.x * nx + this.v.z * nz);
        if (m.thing && world.smash && vn >= m.thing.needs) {
          m.gone = true;
          world.smash(m, this.v.x, this.v.z);
          const lost = (vn * m.thing.mass) / (m.thing.mass + this.hull.mass);
          this.v.x += nx * lost;
          this.v.z += nz * lost;
          return;
        }
        this.at.x += nx * depth;
        this.at.z += nz * depth;
        this.strike(nx, nz, x - nx * radius, z - nz * radius, m.y1, other);
      };
      world.colliders.query(x, z, radius, (m) => meets(m));
      for (const m of world.movers) {
        if (m !== except && Math.abs(m.x - x) < 9 && Math.abs(m.z - z) < 9) meets(m, m);
      }
    }
  }

  private touches(world: DrivingWorld): Touch[] {
    const found: Touch[] = [];
    this.wheels = this.corners = 0;
    this.footing = 1;
    for (const p of this.points) {
      const r = this.out(p.at);
      const [x, y, z] = [this.at.x + r.x, this.at.y + r.y, this.at.z + r.z];
      const from = Math.max(y, this.at.y);
      const level = (dx: number, dz: number): number => world.ground(x + dx, from, z + dz, this.sample).y;
      const here = level(0, 0);
      const depth = here - y;
      // Too deep to be the ground: the edge of something above.
      if (depth < -0.03 || depth > 1.1) continue;
      const slope = (d: number): number => (Math.abs(d) > 0.5 ? 0 : d / 0.4);
      const n = vec(-slope(level(0.4, 0) - here), 1, -slope(level(0, 0.4) - here));
      const l = Math.hypot(n.x, n.y, n.z);
      n.x /= l;
      n.y /= l;
      n.z /= l;
      if (p.tyre) {
        this.wheels++;
        this.footing = Math.min(this.footing, dot(this.up, n));
      } else this.corners++;
      if (depth < 0) continue;
      const vn = dot(this.moving(r), n);
      found.push({
        r,
        n,
        depth,
        grip: p.tyre ? TYRE : METAL,
        bounce: vn < -1.5 ? -vn * (p.tyre ? 0.12 : 0.2) : 0,
        jn: 0,
        jt: vec(),
        corner: p.at,
      });
      if (!p.tyre) this.tell(-vn * 0.6, r, n);
    }
    return found;
  }

  private solve(t: Touch): void {
    const c = this.moving(t.r);
    const vn = dot(c, t.n);
    const was = t.jn;
    t.jn = Math.max(0, was + (t.bounce - vn) / this.ease(t.r, t.n));
    const dn = t.jn - was;
    this.push(t.r, vec(t.n.x * dn, t.n.y * dn, t.n.z * dn));
    const s = this.moving(t.r);
    const sn = dot(s, t.n);
    const slide = vec(s.x - sn * t.n.x, s.y - sn * t.n.y, s.z - sn * t.n.z);
    const fast = Math.hypot(slide.x, slide.y, slide.z);
    if (fast < 1e-4) return;
    const way = vec(slide.x / fast, slide.y / fast, slide.z / fast);
    const want = fast / this.ease(t.r, way);
    const next = vec(t.jt.x - way.x * want, t.jt.y - way.y * want, t.jt.z - way.z * want);
    const most = t.grip * t.jn;
    const k = Math.min(1, most / (Math.hypot(next.x, next.y, next.z) || 1));
    const now = vec(next.x * k, next.y * k, next.z * k);
    this.push(t.r, vec(now.x - t.jt.x, now.y - t.jt.y, now.z - t.jt.z));
    t.jt = now;
  }

  /** One fixed step on its own; {@link collide} is up to the caller. */
  step(world: DrivingWorld, dt: number): void {
    const { at, v, w, q } = this;
    if (this.still > 1) return;
    v.y -= G * dt;
    const found = this.touches(world);
    for (let k = 0; k < PASSES; k++) for (const t of found) this.solve(t);
    // Sinking in is put right by moving it, so that it adds no speed.
    let deep: Touch | null = null;
    for (const t of found) if (!deep || t.depth > deep.depth) deep = t;
    if (deep && deep.depth > 0.012) {
      const out = Math.min(0.12, (deep.depth - 0.012) * 0.35);
      at.x += deep.n.x * out;
      at.y += deep.n.y * out;
      at.z += deep.n.z * out;
    }
    // Crumpling takes the life out of it.
    const lose = Math.exp(-(found.length ? 1.1 : 0.12) * dt);
    w.x *= lose;
    w.y *= lose;
    w.z *= lose;
    at.x += v.x * dt;
    at.y += v.y * dt;
    at.z += v.z * dt;
    const half = dt / 2;
    const [x, y, z, s] = [q.x, q.y, q.z, q.w];
    q.x += (w.x * s + w.y * z - w.z * y) * half;
    q.y += (w.y * s + w.z * x - w.x * z) * half;
    q.z += (w.z * s + w.x * y - w.y * x) * half;
    q.w -= (w.x * x + w.y * y + w.z * z) * half;
    const l = Math.hypot(q.x, q.y, q.z, q.w);
    q.x /= l;
    q.y /= l;
    q.z /= l;
    q.w /= l;
    this.axes();
    const quiet = this.wheels + this.corners > 2 && this.speed < 0.3 && this.spin < 0.3;
    this.still = quiet ? this.still + dt : 0;
    if (this.still > 0.6) {
      v.x = v.y = v.z = w.x = w.y = w.z = 0;
      this.still = 9;
    }
  }

  /** The room it takes up on the ground, for others to run into. */
  footprint(out: Mover): void {
    // On its nose or tail, the roof and floor face ahead and back.
    const along = Math.abs(this.ahead.y) < 0.85 ? this.ahead : this.up;
    const l = Math.hypot(along.x, along.z) || 1;
    const [cos, sin] = [along.x / l, along.z / l];
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const p of this.points) {
      const r = this.out(p.at);
      const at = [r.x * cos + r.z * sin, r.z * cos - r.x * sin, r.y];
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k]!, at[k]!);
        hi[k] = Math.max(hi[k]!, at[k]!);
      }
    }
    const [f, s] = [(lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2];
    out.x = this.at.x + cos * f - sin * s;
    out.z = this.at.z + sin * f + cos * s;
    out.hx = (hi[0]! - lo[0]!) / 2;
    out.hz = (hi[1]! - lo[1]!) / 2;
    out.cos = cos;
    out.sin = sin;
    out.y0 = this.at.y + lo[2]!;
    out.y1 = this.at.y + hi[2]!;
    out.vx = this.v.x;
    out.vz = this.v.z;
  }
}
