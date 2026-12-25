/** Dogs, cats, hens, horses, deer and goats, each with a mind of its own. */
import { townDistance } from '../world/city';
import { angleDelta, clamp, damp, hash2, Rng, TAU } from '../core/math';
import { Land, landAt, type LandInfo } from '../world/land';
import { onStraight } from '../world/plain';
import { Surface } from '../world/surfaces';
import { BLOCKS, planToWorld } from '../world/town';
import type { GroundSample, World } from '../world/world';
import type { People, Person } from './people';
import type { Driver } from './traffic';

export const SPECIES = ['dog', 'cat', 'hen', 'horse', 'deer', 'goat'] as const;
export type Species = (typeof SPECIES)[number];

interface Nature {
  /** Metres at which a passing car alarms it, more with speed. */
  wary: number;
  run: number;
  walk: number;
  /** How far it strays from home at peace, and in flight. */
  roam: number;
  leash: number;
  colors: readonly number[];
}

export const NATURE: Record<Species, Nature> = {
  dog: { wary: 0, run: 9, walk: 1.2, roam: 5, leash: 60, colors: [0xb9824f, 0x5d4a42, 0xf0e2c8, 0xd9b27c] },
  cat: {
    wary: 3.5,
    run: 6,
    walk: 0.5,
    roam: 1.5,
    leash: 8,
    colors: [0xd98a4a, 0x4a4448, 0xf4ead8, 0x9a9094],
  },
  hen: { wary: 5, run: 3.6, walk: 0.4, roam: 5, leash: 9, colors: [0xfdf4e3, 0xb8683c, 0x8a4a34, 0xe0b27c] },
  horse: {
    wary: 26,
    run: 9.5,
    walk: 0.8,
    roam: 12,
    leash: 42,
    colors: [0x8a5236, 0x5a3b30, 0xd9c2a0, 0xa9673c],
  },
  deer: { wary: 24, run: 10.5, walk: 0.7, roam: 6, leash: 45, colors: [0xb87a4a, 0xa96c40, 0xc48a58] },
  goat: { wary: 9, run: 5, walk: 0.5, roam: 6, leash: 14, colors: [0xf4ead8, 0xb9a48c, 0x6d5a50] },
};

export interface Animal {
  species: Species;
  color: number;
  scale: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  phase: number;
  gait: number;
  stride: number;
  /** 0 head up .. 1 grazing. */
  graze: number;
  home: { x: number; z: number };
  /** Whoever is holding the lead. */
  owner: Person | null;
  /** Seconds of running left. */
  spook: number;
  heading: number;
  rest: number;
}

const REACH = 170;

export class Animals {
  readonly all: Animal[] = [];
  readonly near: Animal[] = [];
  readonly barks: { x: number; z: number; size: number }[] = [];
  private readonly rng = new Rng(9090);
  private readonly sample: GroundSample = { y: 0, surface: Surface.Asphalt };
  private barkTimer = 0;

  constructor(
    private readonly world: World,
    people: People,
    empty = false,
  ) {
    if (empty) return;
    const { rng } = this;
    // Town dogs go where their people go.
    for (const p of people.all) {
      if (p.path && rng.chance(0.13)) this.add('dog', p.x, p.z, rng.range(0.55, 1), p);
    }
    for (const b of BLOCKS) {
      for (const a of b.alleys) {
        if (!rng.chance(0.6)) continue;
        const u = a.axis === 'u' ? a.u0 + 0.4 : rng.range(a.u0 + 8, a.u1 - 8);
        const v = a.axis === 'v' ? a.v0 + 0.4 : rng.range(a.v0 + 8, a.v1 - 8);
        const w = planToWorld(u, v);
        if (this.open(w.x, w.z, 0.25)) this.add('cat', w.x, w.z);
      }
    }
    for (const f of world.scatter.farms) {
      if (f.floors < 2) continue;
      const at = (x: number, z: number): { x: number; z: number } => ({
        x: f.x + x * Math.cos(f.angle) - z * Math.sin(f.angle),
        z: f.z + x * Math.sin(f.angle) + z * Math.cos(f.angle),
      });
      const yard = at(rng.range(-3, 3), f.depth / 2 + 5);
      if (rng.chance(0.75)) {
        for (let i = 0; i < 6; i++) {
          const x = yard.x + rng.range(-3, 3);
          const z = yard.z + rng.range(-3, 3);
          if (this.open(x, z, 0.3)) this.add('hen', x, z, rng.range(0.85, 1.1));
        }
      }
      if (rng.chance(0.6)) {
        const d = at(rng.range(-6, 6), f.depth / 2 + 3);
        if (this.open(d.x, d.z, 0.4)) this.add('dog', d.x, d.z, rng.range(0.9, 1.1));
      }
    }
    this.settle('horse', [Land.Meadow, Land.Poppies, Land.Fallow], 6, 4, [16, 44], 8);
    this.settle('deer', [Land.Wood], 9, 3, [9, 26], 5);
    this.settle('goat', [Land.Mountain, Land.Scrub], 7, 5, [6, 18], 5);
    this.settle('deer', [Land.Forest], 8, 3, [7, 22], 5, true);
    // Horses run loose on the plain.
    for (const s of [330, 1130, 2060, 2840, 4230]) {
      for (let i = 0; i < 6; i++) {
        const p = onStraight(s + rng.range(-16, 16), -rng.range(48, 78));
        if (this.open(p.x, p.z, 0.9)) this.add('horse', p.x, p.z, i === 5 ? 0.7 : rng.range(0.92, 1.06));
      }
    }
  }

  private open(x: number, z: number, r: number): boolean {
    const { y, surface } = this.world.ground(x, 1e4, z, this.sample);
    return surface !== Surface.Water && y > 1 && !this.world.colliders.blocks(x, y + 0.4, z, r);
  }

  private add(species: Species, x: number, z: number, scale = 1, owner: Person | null = null): void {
    const { rng } = this;
    this.all.push({
      species,
      color: rng.pick(NATURE[species].colors),
      scale,
      x,
      y: this.world.ground(x, 1e4, z, this.sample).y,
      z,
      yaw: rng.range(0, TAU),
      phase: rng.range(0, 50),
      gait: 0,
      stride: 0,
      graze: 0,
      home: { x, z },
      owner,
      spook: 0,
      heading: rng.range(0, TAU),
      rest: rng.range(0, 6),
    });
  }

  /** Small groups beside country roads, on the kind of ground they like. */
  private settle(
    species: Species,
    lands: readonly Land[],
    groups: number,
    size: number,
    off: readonly [number, number],
    spread: number,
    trails = false,
  ): void {
    const { rng, world } = this;
    const info: LandInfo = { land: Land.Meadow, edge: 0, fu: 0, fv: 0, id: 0 };
    const taken: { x: number; z: number }[] = [];
    const roads = world.roads.roads.filter((r) =>
      trails ? r.kind === 'trail' : r.kind !== 'ramp' && !r.quiet,
    );
    const plan = { u: 0, v: 0 };
    for (let tries = 0; tries < 3000 && taken.length < groups; tries++) {
      const road = rng.pick(roads);
      const t = rng.range(12, road.n - 12);
      const side = rng.chance(0.5) ? 1 : -1;
      const p = road.offset(t, side * (road.half + rng.range(off[0], off[1])));
      if (road.isTunnel(t) || townDistance(p.x, p.z, plan) < 30) continue;
      if (!lands.includes(landAt(p.x, p.z, info).land) || info.edge < spread) continue;
      if (world.terrain.slope(p.x, p.z) > (species === 'goat' ? 0.6 : 0.3)) continue;
      if (Math.abs(world.terrain.height(p.x, p.z) - p.y) > 14 || world.terrain.height(p.x, p.z) < 4) continue;
      if (world.sites.taken(p.x, p.z, spread + 2)) continue;
      if (taken.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 170)) continue;
      const spots: { x: number; z: number }[] = [];
      for (let i = 0; i < size * 5 && spots.length < size; i++) {
        const x = p.x + rng.range(-spread, spread);
        const z = p.z + rng.range(-spread, spread);
        const near = world.roads.nearest(x, z);
        if (near && near.dist < near.road.half + 5) continue;
        if (this.open(x, z, 0.9) && spots.every((o) => Math.hypot(o.x - x, o.z - z) > 2.6))
          spots.push({ x, z });
      }
      if (spots.length < 2) continue;
      taken.push(p);
      spots.forEach((s, i) => this.add(species, s.x, s.z, i === size - 1 ? 0.7 : rng.range(0.92, 1.06)));
    }
  }

  update(dt: number, car: Driver): void {
    this.near.length = 0;
    this.barkTimer -= dt;
    for (const a of this.all) {
      const px = a.owner?.x ?? a.x;
      const pz = a.owner?.z ?? a.z;
      const d = Math.hypot(px - car.x, pz - car.z);
      if (d > REACH) continue;
      this.near.push(a);
      if (dt > 0) this.live(a, dt, car);
    }
  }

  private live(a: Animal, dt: number, car: Driver): void {
    const n = NATURE[a.species];
    const speed = Math.hypot(car.vx, car.vz);
    const dx = a.x - car.x;
    const dz = a.z - car.z;
    const d = Math.hypot(dx, dz);
    let want = 0;
    let to = a.heading;
    a.spook = Math.max(0, a.spook - dt);

    if (a.owner) {
      // Trotting along at heel, sniffing here and there.
      const o = a.owner;
      const c = Math.cos(o.yaw);
      const s = Math.sin(o.yaw);
      const weave = Math.sin(a.phase + o.stride * 0.21) * 0.25;
      const tx = o.x + c * (0.55 + weave) - s * 0.5;
      const tz = o.z + s * (0.55 + weave) + c * 0.5;
      const far = Math.hypot(tx - a.x, tz - a.z);
      if (far > 12) {
        a.x = tx;
        a.z = tz;
      }
      to = far > 0.25 ? Math.atan2(tz - a.z, tx - a.x) : o.yaw;
      want = far > 0.25 ? Math.min(6, far * 3) : 0;
    } else if (a.species === 'dog') {
      // Farm dogs see visitors off the premises.
      const home = Math.hypot(a.x - a.home.x, a.z - a.home.z);
      const visitor = Math.hypot(car.x - a.home.x, car.z - a.home.z);
      const keen = visitor < 48 && speed > 2 && Math.abs(a.y - car.y) < 5;
      if (keen) a.spook = 1.5;
      if (a.spook > 0 && home < n.leash) {
        // Run beside the car, never in front of it.
        const side = -dx * car.vz + dz * car.vx >= 0 ? 1 : -1;
        const k = 1 / Math.max(speed, 0.1);
        const gx = car.x - car.vz * k * side * 4.2;
        const gz = car.z + car.vx * k * side * 4.2;
        to = Math.atan2(gz - a.z, gx - a.x);
        want = clamp(Math.hypot(gx - a.x, gz - a.z) * 1.4, 0, n.run);
        if (d < 30 && this.barkTimer <= 0) {
          this.barkTimer = 0.35 + this.rng.next() * 0.9;
          this.barks.push({ x: a.x, z: a.z, size: a.scale });
        }
      } else if (home > n.roam) {
        to = Math.atan2(a.home.z - a.z, a.home.x - a.x);
        want = 3;
      }
    } else {
      const reach = n.wary + (n.wary > 10 ? speed * 0.5 : speed * 0.25);
      if (d < reach && speed > 1.5 && Math.abs(a.y - car.y) < 12) a.spook = 1.4 + (a.phase % 1);
      const home = Math.hypot(a.x - a.home.x, a.z - a.home.z);
      if (a.spook > 0) {
        const away = Math.atan2(dz, dx) + Math.sin(a.phase) * 0.5;
        const back = Math.atan2(a.home.z - a.z, a.home.x - a.x);
        // Horses run along with the car for the joy of it; the rest just want to be elsewhere.
        const along = Math.atan2(car.vz, car.vx);
        to = a.species === 'horse' && speed > 4 ? along + angleDelta(along, away) * 0.3 : away;
        if (home > n.leash) to = back;
        want = n.run * (0.85 + 0.15 * Math.sin(a.phase));
      } else if (home > n.roam) {
        to = Math.atan2(a.home.z - a.z, a.home.x - a.x);
        want = n.walk * 1.8;
      } else {
        a.rest -= dt;
        if (a.rest < -2.5) {
          a.rest = this.rng.range(3, 10);
          a.heading = this.rng.range(0, TAU);
        }
        to = a.heading;
        want = a.rest < 0 && a.species !== 'cat' ? n.walk : 0;
      }
    }

    // Look before leaping: turn aside from walls, water and roads with cars on.
    if (want > 0.1 && !a.owner) {
      const probe = Math.max(0.8, want * 0.22);
      for (const turn of [0, 0.7, -0.7, 1.5, -1.5, 2.6]) {
        const x = a.x + Math.cos(to + turn) * probe;
        const z = a.z + Math.sin(to + turn) * probe;
        const y = this.world.ground(x, a.y + 1, z, this.sample).y;
        const near = this.world.roads.nearest(x, z);
        const road = a.species !== 'dog' && near !== null && near.dist < near.road.half + 1.2;
        const ok = y > 0.2 && Math.abs(y - a.y) < probe * 1.1 + 0.3 && !road;
        if (ok && !this.world.colliders.blocks(x, y + 0.4, z, 0.3)) {
          to += turn;
          break;
        }
        if (turn === 2.6) want = 0;
      }
    }
    a.gait = damp(a.gait, want, 5, dt);
    if (want > 0.05) a.yaw += angleDelta(a.yaw, to) * Math.min(1, dt * (a.gait > 3 ? 7 : 3.5));
    a.x += Math.cos(a.yaw) * a.gait * dt;
    a.z += Math.sin(a.yaw) * a.gait * dt;

    // Never under the wheels.
    const c = Math.cos(car.yaw);
    const s = Math.sin(car.yaw);
    const f = (a.x - car.x) * c + (a.z - car.z) * s;
    const r = -(a.x - car.x) * s + (a.z - car.z) * c;
    if (Math.abs(f) < 2.6 && Math.abs(r) < 1.3 && Math.abs(a.y - car.y) < 2) {
      const push = (r >= 0 ? 1.32 : -1.32) - r;
      a.x -= s * push;
      a.z += c * push;
      a.spook = Math.max(a.spook, 1.2);
    }
    a.stride += (a.gait * dt * 2.6) / a.scale / (a.species === 'horse' || a.species === 'deer' ? 1.5 : 0.8);
    const calm = a.gait < 0.2 && a.spook <= 0;
    const peck = Math.sin(a.phase * 7 + a.stride + a.rest * (a.species === 'hen' ? 5 : 0.5));
    const eats = a.species !== 'cat' && a.species !== 'dog' && calm;
    a.graze = damp(a.graze, eats && peck > -0.35 + hash2(a.home.x | 0, a.home.z | 0) * 0.3 ? 1 : 0, 4, dt);
    a.y = damp(a.y, this.world.ground(a.x, a.y + 1, a.z, this.sample).y, 16, dt);
  }
}
