/**
 * Everyone who is out and about.
 *
 * People live at fixed places: some stroll the pavements, some potter within an area, others sit,
 * swim or work. They are flesh and blood to the extent that they get out of the way; the car can
 * never touch them.
 */
import { angleDelta, clamp, damp, hash2, lerp, Rng, TAU } from '../core/math';
import { CENTRE, OBELISK, SUBURBS } from '../world/city';
import type { District } from '../world/district';
import { BELVEDERE, CAMP, CASTLE, GARAGE, SQUARE, STATION, toWorld } from '../world/landmarks';
import { Surface } from '../world/surfaces';
import { BLOCKS, OLD_TOWN, planFrame, planToWorld } from '../world/town';
import type { GroundSample, World } from '../world/world';
import type { Driver } from './traffic';

export interface Outfit {
  skin: number;
  hair: number;
  /** 0 short, 1 long, 2 bun, 3 straw hat, 4 cap. */
  style: 0 | 1 | 2 | 3 | 4;
  top: number;
  bottom: number;
  shoes: number;
  skirt: boolean;
  shorts: boolean;
  sleeves: boolean;
  barefoot: boolean;
  scale: number;
}

export type Act = 'stand' | 'sit' | 'lie' | 'swim' | 'work' | 'fish' | 'play' | 'dance';

const SKINS = [0xf0c4a0, 0xe3ab82, 0xd09468, 0xb0744c, 0x855337, 0x5f3a28] as const;
const HAIR = [0x2b1c18, 0x3b261d, 0x5c3a26, 0x8a5a34, 0xc79a56, 0xb9b0ab, 0x1c1618] as const;
const TOPS = [
  0xfdf4e3, 0xd9593f, 0x4f93a0, 0xf0b843, 0x7ea36a, 0xe9a7a0, 0x54749a, 0xf6dcc4, 0x9a5f8a, 0xc8d6cf,
] as const;
const BOTTOMS = [0x4a5a78, 0x8a7a68, 0x3f4552, 0xd9c6a0, 0x6d7a58, 0x9a5b48, 0xf2e8d5] as const;
const SKIRTS = [0xd9476a, 0xf0b843, 0x4f8b87, 0xfdf4e3, 0xe07a4a, 0x7f9fc0, 0xb9483c, 0x8fa85a] as const;
const SWIM = [0xd9476a, 0x2f7f8f, 0xf0b843, 0xe4694a, 0x3f4f88] as const;
const CAPS = [0x54606c, 0xb9483c, 0x8a7a68, 0x3f6f7a] as const;
const STRAW = 0xe9c983;

export function dressUp(rng: Rng, where: 'town' | 'field' | 'beach' | 'rider' = 'town'): Outfit {
  const skin = rng.pick(SKINS);
  const skirted = where === 'town' && rng.chance(0.42);
  const long = skirted || rng.chance(0.3);
  let style: Outfit['style'] = long ? rng.pick([1, 1, 2] as const) : 0;
  let hair: number = rng.pick(HAIR);
  if (where === 'field' || (where !== 'rider' && rng.chance(0.14))) {
    style = 3;
    hair = STRAW;
  } else if (where === 'rider' || (!long && rng.chance(0.2))) {
    style = 4;
    hair = rng.pick(where === 'rider' ? TOPS : CAPS);
  }
  const beach = where === 'beach';
  const suit = rng.pick(SWIM);
  const bare = beach && !long;
  return {
    skin,
    hair,
    style,
    top: bare ? skin : beach ? suit : rng.pick(TOPS),
    bottom: beach ? suit : skirted ? rng.pick(SKIRTS) : rng.pick(BOTTOMS),
    shoes: rng.pick([0x5c4a48, 0xb98a5c, 0xf2e8d5, 0x9a4a3c] as const),
    skirt: skirted,
    shorts: beach || (where === 'town' && !skirted && rng.chance(0.25)),
    sleeves: !beach,
    barefoot: beach,
    scale: rng.range(0.94, 1.06),
  };
}

/** A line to stroll along, sampled every {@link STRIDE} metres. */
export interface Path {
  points: { x: number; y: number; z: number }[];
  closed: boolean;
}
export const STRIDE = 1.5;

export interface Person {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Head turned to the right of the body. */
  glance: number;
  outfit: Outfit;
  act: Act;
  /** Height of the hips when seated or lying. */
  seat: number;
  phase: number;
  /** Walking speed as shown, and progress through the stride. */
  gait: number;
  stride: number;
  /** Jump out of the way. */
  hop: number;
  wave: number;
  cheer: number;
  carry: 'bag' | 'rod' | 'rake' | 'guitar' | null;
  // --- Behind the scenes ---
  home: { x: number; y: number; z: number; yaw: number };
  path: Path | null;
  s: number;
  dir: 1 | -1;
  pace: number;
  /** How far to potter from home; 0 stays put. */
  roam: number;
  target: { x: number; z: number } | null;
  rest: number;
  /** Shift off the usual spot while keeping clear of the car. */
  ox: number;
  oz: number;
  fear: number;
  /** On their feet although they came to sit. */
  up: boolean;
  fan: boolean;
  /** A chair that may have been knocked over. */
  onChair: boolean;
}

/** Whoever has gone further from the player than this is left frozen and undrawn. */
export const FOLK_REACH = 150;

export class People {
  readonly all: Person[] = [];
  /** Those near enough to matter, refreshed every update. */
  readonly near: Person[] = [];
  /** Shouts since last read. */
  readonly shouts: { x: number; z: number; glad: boolean }[] = [];
  /** Whether the chair at a spot has been knocked over. */
  toppled: (x: number, z: number) => boolean = () => false;
  /** Where street musicians play. */
  readonly music: { x: number; z: number; tune: number }[] = [];
  protected readonly sample: GroundSample = { y: 0, surface: Surface.Asphalt };
  protected readonly cells = new Map<number, Person[]>();
  protected readonly rng = new Rng(5150);

  constructor(
    protected readonly world: World,
    /** Leaves it to others to say who is where. */
    empty = false,
  ) {
    if (empty) return;
    for (const d of [OLD_TOWN, CENTRE, ...SUBURBS]) this.fillPavements(d);
    this.fillPlaza();
    this.fillCity();
    this.fillPark();
    this.fillMusic();
    this.fillBeach();
    this.fillCountry();
    this.fillStands();
    for (const p of this.all) {
      const key = this.key(p.home.x, p.home.z);
      const list = this.cells.get(key);
      if (list) list.push(p);
      else this.cells.set(key, [p]);
    }
  }

  protected key(x: number, z: number): number {
    return Math.floor(x / 64 + 512) * 1024 + Math.floor(z / 64 + 512);
  }

  // --- Placement -----------------------------------------------------------------------------

  protected add(
    x: number,
    z: number,
    yaw: number,
    act: Act,
    outfit: Outfit,
    more: Partial<Person> = {},
  ): Person {
    const y = more.y ?? this.world.ground(x, 1e4, z, this.sample).y;
    const p: Person = {
      x,
      y,
      z,
      yaw,
      glance: 0,
      outfit,
      act,
      seat: 0.5,
      phase: this.rng.range(0, 60),
      gait: 0,
      stride: this.rng.range(0, 6),
      hop: 0,
      wave: 0,
      cheer: 0,
      carry: null,
      path: null,
      s: 0,
      dir: 1,
      pace: this.rng.range(1, 1.5),
      roam: 0,
      target: null,
      rest: this.rng.range(0, 5),
      ox: 0,
      oz: 0,
      fear: 0,
      up: false,
      fan: false,
      onChair: false,
      ...more,
      home: { x, y, z, yaw },
    };
    this.all.push(p);
    return p;
  }

  protected free(x: number, z: number, y: number, r = 0.32): boolean {
    return !this.world.colliders.blocks(x, y + 0.5, z, r) && !this.propAt(x, z);
  }

  private props: Set<number> | null = null;
  private propAt(x: number, z: number): boolean {
    this.props ??= new Set(this.world.scatter.props.map((p) => Math.round(p.x) * 4096 + Math.round(p.z)));
    return this.props.has(Math.round(x) * 4096 + Math.round(z));
  }

  /** A walk round each block, keeping to the pavement and dodging lamps and planters. */
  private fillPavements(d: District): void {
    const { rng } = this;
    const walkOf = (axis: 'u' | 'v', edge: number): number =>
      d.streets
        .filter((s) => s.axis === axis)
        .reduce((best, s) => (Math.abs(Math.abs(edge - s.at) - s.half - s.walk) < 0.1 ? s.walk : best), 1.9);
    // Metres of pavement to each walker.
    const apart = (row: number): number =>
      d === CENTRE ? 16 : d !== OLD_TOWN ? 52 : row === 1 || row === 2 ? 17 : 28;
    for (const b of d.blocks) {
      const at = {
        u0: walkOf('u', b.u0),
        u1: walkOf('u', b.u1),
        v0: walkOf('v', b.v0),
        v1: walkOf('v', b.v1),
      };
      const out = (walk: number, k: number): number => walk * k;
      const ring = (k: number): [number, number][] => {
        const u0 = b.u0 - out(at.u0, k);
        const u1 = b.u1 + out(at.u1, k);
        const v0 = b.v0 - out(at.v0, k);
        const v1 = b.v1 + out(at.v1, k);
        const list: [number, number][] = [];
        const side = (a: [number, number], c: [number, number]): void => {
          const n = Math.round(Math.hypot(c[0] - a[0], c[1] - a[1]) / STRIDE);
          for (let i = 0; i < n; i++) list.push([lerp(a[0], c[0], i / n), lerp(a[1], c[1], i / n)]);
        };
        side([u0, v0], [u1, v0]);
        side([u1, v0], [u1, v1]);
        side([u1, v1], [u0, v1]);
        side([u0, v1], [u0, v0]);
        return list;
      };
      // The same ring at several distances from the wall; step across to whichever is clear.
      const middle = ring(0.45);
      const total = middle.length;
      const choice: number[] = [];
      let last = 0.45;
      const spot = (i: number, k: number): { x: number; y: number; z: number } | null => {
        const [u, v] = middle[i]!;
        const inU = clamp(u, b.u0, b.u1);
        const inV = clamp(v, b.v0, b.v1);
        const q = d.toWorld(inU + ((u - inU) / 0.45) * k, inV + ((v - inV) / 0.45) * k);
        const y = this.world.ground(q.x, 1e4, q.z, this.sample).y;
        return this.free(q.x, q.z, y, 0.3) ? { x: q.x, y, z: q.z } : null;
      };
      const points: Path['points'] = [];
      let run: Path['points'] = [];
      const runs: Path['points'][] = [];
      for (let i = 0; i < total; i++) {
        const tries = [last, 0.45, 0.3, 0.6, 0.72, 0.2].sort(
          (p, q) => Math.abs(p - last) - Math.abs(q - last),
        );
        let found: { x: number; y: number; z: number } | null = null;
        for (const k of tries) {
          found = spot(i, k);
          if (found) {
            last = k;
            break;
          }
        }
        choice.push(last);
        if (found) {
          points.push(found);
          run.push(found);
        } else if (run.length) {
          runs.push(run);
          run = [];
        }
      }
      if (run.length) runs.push(run);
      const whole = runs.length === 1 && points.length === total;
      const paths: Path[] = whole
        ? [{ points, closed: true }]
        : runs.filter((r) => r.length > 12).map((r) => ({ points: r, closed: false }));
      for (const path of paths) {
        const length = path.points.length * STRIDE;
        const count = Math.max(1, Math.round(length / apart(b.row)));
        for (let i = 0; i < count; i++) {
          const s = ((i + rng.next()) / count) * (path.points.length - 2);
          const p = path.points[Math.floor(s)]!;
          const walker = this.add(p.x, p.z, 0, 'stand', dressUp(rng), {
            path,
            s,
            dir: rng.chance(0.5) ? 1 : -1,
            carry: rng.chance(0.22) ? 'bag' : null,
          });
          // Now and then a couple, side by side.
          if (rng.chance(0.25)) {
            this.add(p.x, p.z, 0, 'stand', dressUp(rng), {
              path,
              s: s + 0.45,
              dir: walker.dir,
              pace: walker.pace,
            });
          }
        }
      }
      // Somebody passing the time in each alley.
      for (const a of b.alleys) {
        const alongU = a.axis === 'v';
        for (let t = 0.2; t < 0.9; t += 0.3) {
          if (!rng.chance(0.55)) continue;
          const side = rng.chance(0.5) ? 1 : -1;
          const u = alongU ? lerp(a.u0, a.u1, t) : side > 0 ? a.u1 - 0.42 : a.u0 + 0.42;
          const v = alongU ? (side > 0 ? a.v1 - 0.42 : a.v0 + 0.42) : lerp(a.v0, a.v1, t);
          if (d.classify(u, v) !== Surface.Cobble) continue;
          const w = d.toWorld(u, v);
          const y = this.world.ground(w.x, 1e4, w.z, this.sample).y;
          if (!this.free(w.x, w.z, y, 0.28)) continue;
          const into = d.frame(u, v).angle + (alongU ? 0 : Math.PI / 2) + (side > 0 ? -1 : 1) * (Math.PI / 2);
          this.add(w.x, w.z, into + rng.range(-0.5, 0.5), 'stand', dressUp(rng), { y });
        }
      }
    }
  }

  private onPlan(u: number, v: number): { x: number; z: number; angle: number } {
    return { ...planToWorld(u, v), angle: planFrame(u, v).angle };
  }

  private fillPlaza(): void {
    const { rng, world } = this;
    // Café tables.
    const tables = world.scatter.props.filter((p) => p.kind === 'table');
    for (const c of world.scatter.props) {
      if (c.kind !== 'chair' || !rng.chance(0.62)) continue;
      const t = tables.reduce((a, b) =>
        Math.hypot(a.x - c.x, a.z - c.z) < Math.hypot(b.x - c.x, b.z - c.z) ? a : b,
      );
      this.add(c.x, c.z, Math.atan2(t.z - c.z, t.x - c.x), 'sit', dressUp(rng), {
        y: c.y,
        seat: 0.55,
        onChair: true,
      });
    }
    this.fillBenches(0.65);
    // Stallholders and their customers.
    for (const s of world.dressing.stalls) {
      const q = (x: number, z: number): { x: number; z: number } => ({
        x: s.x + x * Math.cos(s.angle) - z * Math.sin(s.angle),
        z: s.z + x * Math.sin(s.angle) + z * Math.cos(s.angle),
      });
      const back = q(0.2, -1.05);
      this.add(back.x, back.z, s.angle + Math.PI / 2, 'stand', dressUp(rng), { y: s.y });
      for (const x of [-0.7, 0.6]) {
        if (!rng.chance(0.75)) continue;
        const f = q(x, 1.25);
        this.add(f.x, f.z, s.angle - Math.PI / 2 + rng.range(-0.3, 0.3), 'stand', dressUp(rng), {
          y: s.y,
          carry: rng.chance(0.7) ? 'bag' : null,
        });
      }
    }
    for (let i = 0; i < 12; i++) {
      const w = this.onPlan(rng.range(-24, 22), rng.range(12, 56));
      if (this.free(w.x, w.z, world.ground(w.x, 1e4, w.z, this.sample).y, 0.4)) {
        this.add(w.x, w.z, rng.range(0, TAU), 'stand', dressUp(rng), { roam: 13 });
      }
    }
    // Children tearing round the fountain.
    for (let i = 0; i < 5; i++) {
      const w = this.onPlan(-1 + Math.cos(i * 1.3) * 7, 38 + Math.sin(i * 1.3) * 7);
      this.child(w.x, w.z, 8);
    }
  }

  /** The parks of the city, and the square round the obelisk. */
  private fillCity(): void {
    const { rng, world } = this;
    for (const d of [CENTRE, ...SUBURBS]) {
      for (const b of d.blocks) {
        if (b.kind !== 'park' && b.kind !== 'plaza') continue;
        for (let i = 0; i < 18; i++) {
          const w = d.toWorld(rng.range(b.u0 + 4, b.u1 - 4), rng.range(b.v0 + 4, b.v1 - 4));
          if (!this.free(w.x, w.z, world.ground(w.x, 1e4, w.z, this.sample).y, 0.5)) continue;
          if (i < 4) this.child(w.x, w.z, 9);
          else if (i < 8 && b.kind === 'park') {
            for (const k of [0, 1]) {
              this.add(w.x + k * 0.9, w.z + k * 0.4, rng.range(0, TAU), 'sit', dressUp(rng), { seat: 0.1 });
            }
          } else this.add(w.x, w.z, rng.range(0, TAU), 'stand', dressUp(rng), { roam: 12 });
        }
      }
    }
    // Sightseers round the obelisk.
    for (let i = 0; i < 6; i++) {
      const a = i * 1.1;
      const w = CENTRE.spot(OBELISK.u + Math.cos(a) * 6.5, OBELISK.v + Math.sin(a) * 6.5);
      this.add(w.x, w.z, w.angle + a + Math.PI, 'stand', dressUp(rng));
    }
  }

  /** Guitarists with a half circle of listeners, and a couple who cannot keep still. */
  private fillMusic(): void {
    const { rng, world } = this;
    const [town, centre] = [OLD_TOWN, CENTRE];
    const spots: { x: number; z: number; face: number }[] = [];
    const at = (d: District, u: number, v: number, turn: number): void => {
      const w = d.spot(u, v);
      spots.push({ x: w.x, z: w.z, face: w.angle + turn });
    };
    at(town, -14, 24, Math.PI / 2);
    at(centre, OBELISK.u - 9, OBELISK.v + 13, -Math.PI / 2);
    at(centre, OBELISK.u + 12, OBELISK.v - 12, Math.PI / 2);
    for (const d of [CENTRE, ...SUBURBS]) {
      for (const b of d.blocks) {
        if (b.kind === 'park') at(d, (b.u0 + b.u1) / 2 - 5, (b.v0 + b.v1) / 2 + 4, 0.6);
      }
    }
    for (const s of spots) {
      const clear = (x: number, z: number): boolean =>
        this.free(x, z, world.ground(x, 1e4, z, this.sample).y, 0.4);
      if (!clear(s.x, s.z)) continue;
      this.music.push({ x: s.x, z: s.z, tune: this.music.length });
      const out = (a: number, r: number): { x: number; z: number } => ({
        x: s.x + Math.cos(s.face + a) * r,
        z: s.z + Math.sin(s.face + a) * r,
      });
      this.add(s.x, s.z, s.face, 'play', dressUp(rng), { carry: 'guitar' });
      for (let i = 0; i < 7; i++) {
        const a = -1.1 + (i / 6) * 2.2 + rng.range(-0.08, 0.08);
        const p = out(a, rng.range(3.3, 4.3));
        if (rng.chance(0.2) || !clear(p.x, p.z)) continue;
        if (i === 2) this.child(p.x, p.z, 1.6);
        else {
          this.add(p.x, p.z, s.face + a + Math.PI, 'stand', dressUp(rng), {
            carry: rng.chance(0.2) ? 'bag' : null,
          });
        }
      }
      const m = out(0.95, 2.3);
      if (!clear(m.x, m.z)) continue;
      const turn = rng.range(0, TAU);
      for (const k of [0, Math.PI]) {
        this.add(
          m.x + Math.cos(turn + k) * 0.36,
          m.z + Math.sin(turn + k) * 0.36,
          turn + k + Math.PI,
          'dance',
          dressUp(rng),
          {
            phase: 10,
          },
        );
      }
    }
  }

  protected child(x: number, z: number, roam: number, where: 'town' | 'beach' = 'town'): void {
    const outfit = { ...dressUp(this.rng, where), scale: this.rng.range(0.6, 0.72) };
    this.add(x, z, 0, 'stand', outfit, { roam, pace: 3, rest: 0 });
  }

  private fillBenches(chance: number): void {
    for (const b of this.world.scatter.benches) {
      for (const x of [-0.45, 0.4]) {
        if (!this.rng.chance(chance)) continue;
        this.add(
          b.x + Math.cos(b.angle) * x - Math.sin(b.angle) * 0.02,
          b.z + Math.sin(b.angle) * x + Math.cos(b.angle) * 0.02,
          b.angle + Math.PI / 2,
          'sit',
          dressUp(this.rng),
          { y: b.y, seat: 0.54, onChair: true },
        );
      }
    }
  }

  private fillPark(): void {
    const { rng } = this;
    const park = BLOCKS.find((b) => b.kind === 'park')!;
    for (let i = 0; i < 12; i++) {
      const w = this.onPlan(rng.range(park.u0 + 5, park.u1 - 5), rng.range(park.v0 + 5, park.v1 - 5));
      if (!this.free(w.x, w.z, this.world.ground(w.x, 1e4, w.z, this.sample).y, 0.5)) continue;
      if (i < 4) this.child(w.x, w.z, 10);
      else if (i < 7) {
        // Picnickers on the grass.
        for (const k of [0, 1]) {
          const a = rng.range(0, TAU);
          this.add(
            w.x + Math.cos(a) * 0.7,
            w.z + Math.sin(a) * 0.7 + k * 0.8,
            a + Math.PI,
            'sit',
            dressUp(rng),
            {
              seat: 0.1,
            },
          );
        }
      } else this.add(w.x, w.z, rng.range(0, TAU), 'stand', dressUp(rng), { roam: 14 });
    }
  }

  private fillBeach(): void {
    const { rng, world } = this;
    const { terrain } = world;
    for (const b of world.dressing.beach) {
      if (b.kind === 'lounger') {
        if (!rng.chance(0.62)) continue;
        const o = { ...dressUp(rng, 'beach'), style: rng.pick([0, 1, 3] as const) };
        if (o.style === 3) o.hair = STRAW;
        this.add(b.x, b.z, b.angle + Math.PI / 2, 'lie', o, { y: b.y, seat: 0.42 });
      } else if (b.kind === 'parasol') {
        const k = rng.next();
        const x = b.x + rng.range(-4, 4);
        const z = b.z + rng.range(3, 7);
        if (terrain.height(x, z) < 0.25) continue;
        if (k < 0.24) this.child(x, z, 7, 'beach');
        else if (k < 0.5) this.add(x, z, Math.PI / 2, 'stand', dressUp(rng, 'beach'), { roam: 9 });
      } else if (b.kind === 'jetty') {
        // Anglers at the end, feet over the edge.
        for (const s of [-1, 1]) {
          this.add(b.x + s * 1.02, b.z + 23.5 - s, s > 0 ? 0 : Math.PI, 'fish', dressUp(rng, 'field'), {
            y: b.y,
            seat: 0.72,
            carry: 'rod',
          });
        }
      }
    }
    for (let i = 0; i < 26; i++) {
      const x = rng.range(100, 350);
      let z = 440;
      while (z < 620 && terrain.height(x, z) > -1.1) z += 1;
      this.add(x, z + rng.range(0, 9), rng.range(0, TAU), 'swim', dressUp(rng, 'beach'), { y: 0 });
    }
  }

  private fillCountry(): void {
    const { rng, world } = this;
    const put = (
      p: Parameters<typeof toWorld>[0],
      x: number,
      z: number,
      face: number,
      act: Act,
      outfit = dressUp(rng),
      more: Partial<Person> = {},
    ): void => {
      const w = toWorld(p, x, z);
      const y = world.terrain.height(w.x, w.z);
      if (act !== 'sit' && !this.free(w.x, w.z, y, 0.3)) return;
      this.add(w.x, w.z, p.angle + face, act, outfit, { y, ...more });
    };
    const out = Math.PI / 2;
    for (const p of world.sites.places) {
      switch (p.kind) {
        case 'station': {
          const [a, b] = STATION.pumps;
          put(p, a! + 1, STATION.canopy.z + 1.4, 0.4, 'stand', { ...dressUp(rng), style: 4, hair: 0xb9483c });
          put(p, b! - 1, STATION.canopy.z - 1.2, out, 'stand');
          put(p, 3.6, -3.4, out, 'stand', dressUp(rng), { roam: 5 });
          break;
        }
        case 'garage': {
          // One at the workbench, and one who comes out to have a look.
          const overalls = { ...dressUp(rng), style: 4 as const, hair: 0x5a4636 };
          put(p, GARAGE.left + 1.5, GARAGE.back + 1.5, -out, 'stand', overalls);
          put(p, GARAGE.right - 1.2, GARAGE.front + 1.4, out, 'stand', dressUp(rng), { roam: 2 });
          break;
        }
        case 'square': {
          // Round the stalls, and one behind each counter.
          const warm = (): Outfit => ({
            ...dressUp(rng),
            style: 4,
            hair: rng.pick(CAPS),
            skirt: false,
            shorts: false,
            sleeves: true,
          });
          for (const s of SQUARE.stalls) {
            const [c, k] = [Math.cos(s.angle), Math.sin(s.angle)];
            put(p, s.x + 2.3 * -k, s.z + 2.3 * c, s.angle - out, 'stand', warm());
          }
          for (let i = 0; i < 9; i++) {
            const a = (i / 9) * TAU;
            put(p, Math.cos(a) * 4.6, Math.sin(a) * 4.6 - 0.6, a + (i % 2 ? Math.PI : 0), 'stand', warm(), {
              roam: i % 3 ? 3 : 0,
            });
          }
          break;
        }
        case 'camp':
          for (const [i, a] of [0.4, 1.5, 2.9, 4.4].entries()) {
            const x = CAMP.fire.x + Math.cos(a) * 1.9;
            const z = CAMP.fire.z + Math.sin(a) * 1.9;
            put(p, x, z, a + Math.PI, i % 2 ? 'stand' : 'sit', dressUp(rng), { seat: 0.12 });
          }
          put(p, CAMP.van.x + 1.5, CAMP.van.z + 2.6, out, 'stand', dressUp(rng), { roam: 4 });
          break;
        case 'castle':
          for (const [x, z] of [
            [CASTLE.gate.x + 2.6, 17],
            [CASTLE.gate.x + 3.6, 17.4],
            [6, 2],
            [3, 7],
          ] as const) {
            put(p, x, z, rng.range(0, TAU), 'stand', dressUp(rng), { roam: x > 5 ? 6 : 0 });
          }
          break;
        case 'chapel':
          put(p, 1.8, 7.4, 2.4, 'stand');
          put(p, 0.9, 8.1, -0.7, 'stand');
          put(p, -3, 7, out, 'stand', dressUp(rng), { roam: 5 });
          break;
        case 'windmill':
          put(p, 1.4, 6.2, out, 'stand', dressUp(rng, 'field'), { roam: 3 });
          break;
        case 'watchtower':
          put(p, 4.4, 2.6, out, 'stand');
          break;
        case 'belvedere':
          // Leaning on the railing, at the telescope, and coming out of the hut.
          for (const [x, z] of [
            [-6.2, 20.4],
            [-5.4, 20.6],
            [7.2, 20.1],
          ] as const)
            put(p, x, z, out, 'stand');
          put(p, BELVEDERE.scope.x, BELVEDERE.scope.z - 0.8, out, 'stand');
          put(p, -12, -4.6, out, 'stand', dressUp(rng), { roam: 3 });
          break;
        case 'flock':
          put(p, p.r * 0.7, p.r * 0.5, 2.6, 'stand', dressUp(rng, 'field'), { roam: 5 });
          break;
        case 'hives':
          put(p, 0.6, 1.5, -out, 'work', { ...dressUp(rng, 'field'), top: 0xfdf4e3, bottom: 0xfdf4e3 });
          break;
        case 'haystacks':
          for (let i = 0; i < 3; i++) {
            const a = rng.range(0, TAU);
            put(p, Math.cos(a) * 1.8, Math.sin(a) * 1.8, a, 'work', dressUp(rng, 'field'), { carry: 'rake' });
          }
          break;
        case 'scarecrow':
          for (let i = 0; i < 3; i++) {
            const x = 5 + i * 3.4;
            put(p, x, rng.range(-2, 2), rng.range(0, TAU), 'work', dressUp(rng, 'field'), { carry: 'rake' });
          }
          break;
        default:
      }
    }
    // Someone in most farmyards.
    for (const f of world.scatter.farms) {
      if (f.floors < 2) continue;
      for (const k of [0, 1]) {
        if (!rng.chance(0.7)) continue;
        const x = rng.range(-5, 5);
        const z = f.depth / 2 + rng.range(2, 5);
        const w = {
          x: f.x + x * Math.cos(f.angle) - z * Math.sin(f.angle),
          z: f.z + x * Math.sin(f.angle) + z * Math.cos(f.angle),
        };
        const y = world.terrain.height(w.x, w.z);
        if (!this.free(w.x, w.z, y, 0.5)) continue;
        const outfit = dressUp(rng, k ? 'field' : 'town');
        this.add(w.x, w.z, f.angle + Math.PI / 2, k ? 'work' : 'stand', outfit, {
          y,
          roam: k ? 0 : 6,
          carry: k ? 'rake' : null,
        });
      }
    }
  }

  /** Rally fans on the outside of the best bends, and above the beach. */
  private fillStands(): void {
    const { rng, world } = this;
    const crowd = (id: string, bend: number, gap: number, most: number): void => {
      const road = world.road(id);
      let last = -1e3;
      let left = most;
      for (let i = 14; i < road.n - 14 && left > 0; i++) {
        const k = road.curvature[i]!;
        if (Math.abs(k) < bend || Math.abs(k) < Math.abs(road.curvature[i + 1]!) || i - last < gap) continue;
        if (road.isTunnel(i) || road.isBridge(i)) continue;
        // Inside of the bend sees the most, outside is braver.
        for (const side of [Math.sign(k), -Math.sign(k)]) {
          let stood = 0;
          for (let j = 0; j < 8; j++) {
            const q = road.offset(i - 2.6 + j * 0.72, side * (road.half + rng.range(1.9, 3.2)));
            const y = world.terrain.height(q.x, q.z);
            if (Math.abs(y - road.y[i]!) > 1.7 || !this.free(q.x, q.z, y, 0.4)) continue;
            const near = world.roads.beside(road, q.x, q.y, q.z);
            if (near && near.dist < near.road.half + 1.6) continue;
            const c = road.at(i);
            this.add(
              q.x,
              q.z,
              Math.atan2(c.z - q.z, c.x - q.x) + rng.range(-0.3, 0.3),
              'stand',
              dressUp(rng),
              {
                y,
                fan: true,
              },
            );
            stood++;
          }
          if (stood < 3) continue;
          last = i;
          left--;
          break;
        }
      }
    };
    crowd('pass', 0.038, 45, 12);
    crowd('hills', 0.008, 90, 7);
    crowd('cypress', 0.006, 40, 2);
    crowd('highway', 0.004, 130, 4);
  }

  // --- Behaviour -----------------------------------------------------------------------------

  /** `drift` is how sideways the car is, 0..1: fans like that. */
  update(dt: number, car: Driver, drift = 0, wrecks: readonly Driver[] = []): void {
    this.near.length = 0;
    const r = Math.ceil(FOLK_REACH / 64);
    const cx = Math.floor(car.x / 64);
    const cz = Math.floor(car.z / 64);
    for (let i = cx - r; i <= cx + r; i++) {
      for (let j = cz - r; j <= cz + r; j++) {
        for (const p of this.cells.get((i + 512) * 1024 + j + 512) ?? []) {
          const d = Math.hypot(p.x - car.x, p.z - car.z);
          if (d > FOLK_REACH) continue;
          this.near.push(p);
          if (dt <= 0) continue;
          const from = this.menace(p, car, d, wrecks);
          if (from === car) this.live(p, dt, car, d, drift);
          else this.live(p, dt, from, Math.hypot(p.x - from.x, p.z - from.z), 0);
        }
      }
    }
  }

  /** Whom to watch out for: the car, unless something out of control is closer. */
  private menace(p: Person, car: Driver, d: number, wrecks: readonly Driver[]): Driver {
    let who = car;
    let near = d;
    for (const w of wrecks) {
      const away = Math.hypot(p.x - w.x, p.z - w.z);
      if (away >= near || away > (Math.hypot(w.vx, w.vz) > 1.5 ? 32 : 6)) continue;
      who = w;
      near = away;
    }
    return who;
  }

  private live(p: Person, dt: number, car: Driver, d: number, drift: number): void {
    const speed = Math.hypot(car.vx, car.vz);
    const level = Math.abs(p.y - car.y) < 3;
    const wasX = p.x;
    const wasZ = p.z;
    p.fear = Math.max(0, p.fear - dt);
    p.wave = Math.max(0, p.wave - dt);
    p.cheer = Math.max(0, p.cheer - dt);

    let bx = p.home.x;
    let bz = p.home.z;
    let by = p.home.y;
    let face = p.home.yaw;
    let strolling = false;
    if (p.path) {
      const { points, closed } = p.path;
      const n = points.length;
      if (p.fear <= 0 && Math.hypot(p.ox, p.oz) < 0.6) {
        p.rest -= dt;
        // Stop to look in a window every so often.
        if (p.rest < -14) p.rest = p.phase % 1 < 0.3 ? 3 + (p.phase % 3) : 0;
        if (p.rest <= 0) {
          p.s += (p.dir * p.pace * dt) / STRIDE;
          strolling = true;
        }
      }
      if (closed) p.s = ((p.s % n) + n) % n;
      else if (p.s < 0.5 || p.s > n - 1.5) {
        p.s = clamp(p.s, 0.5, n - 1.5);
        p.dir = p.s < 1 ? 1 : -1;
      }
      const i = Math.floor(p.s);
      const a = points[i]!;
      const b = points[(i + 1) % n]!;
      const f = p.s - i;
      bx = lerp(a.x, b.x, f);
      by = lerp(a.y, b.y, f);
      bz = lerp(a.z, b.z, f);
      face = Math.atan2((b.z - a.z) * p.dir, (b.x - a.x) * p.dir);
    } else if (p.roam > 0) {
      const spot = this.potter(p, dt);
      bx = spot.x;
      bz = spot.z;
      face = p.yaw;
    }

    // --- Keeping out of the way ---
    const rx = p.x - car.x;
    const rz = p.z - car.z;
    if (level && d < 45 && p.act !== 'swim') {
      const t = speed > 0.5 ? clamp((rx * car.vx + rz * car.vz) / (speed * speed), 0, 1.7) : 0;
      const miss = Math.hypot(rx - car.vx * t, rz - car.vz * t);
      const coming = speed > 1.5 && miss < 2 && (t > 0 || d < 4);
      if (coming || d < 2.4) {
        if (p.fear <= 0 && speed > 4) this.shouts.push({ x: p.x, z: p.z, glad: false });
        p.fear = 1.3;
      }
    }
    if (p.fear > 0 && level) {
      const vx = speed > 1 ? car.vx / speed : Math.cos(car.yaw);
      const vz = speed > 1 ? car.vz / speed : Math.sin(car.yaw);
      const side = -rx * vz + rz * vx >= 0 ? 1 : -1;
      const dash = clamp(speed * 0.35, 1.6, 5.2) * dt;
      const across = Math.abs(-rx * vz + rz * vx);
      if (across < 2.9) this.shift(p, bx, bz, -vz * side * dash, vx * side * dash);
    } else if (p.ox || p.oz) {
      const back = Math.hypot(p.ox, p.oz);
      if (d > 5 || speed < 0.3) {
        const k = Math.max(0, 1 - (1.4 * dt) / back);
        p.ox = back < 0.03 ? 0 : p.ox * k;
        p.oz = back < 0.03 ? 0 : p.oz * k;
      }
    }
    p.x = bx + p.ox;
    p.z = bz + p.oz;
    p.hop = Math.max(0, p.hop - dt * 1.6);
    if (level && d < 6) this.clearOf(p, car, bx, bz);
    const moved = p.ox !== 0 || p.oz !== 0;
    p.y = damp(p.y, moved || p.roam > 0 ? this.footing(p) : by, 18, dt);

    p.up = Math.hypot(p.ox, p.oz) > 0.3 || (p.onChair && this.toppled(p.home.x, p.home.z));

    // --- How it looks ---
    const step = Math.hypot(p.x - wasX, p.z - wasZ) / dt;
    p.gait = damp(p.gait, Math.min(step, 5.5), 12, dt);
    p.stride += p.gait * dt * lerp(4.6, 3, clamp((p.gait - 1.5) / 3, 0, 1)) * (1 / p.outfit.scale);
    // Seated people get to their feet to move, and settle again afterwards.
    if (p.gait > 0.3) face = Math.atan2(p.z - wasZ, p.x - wasX);
    else if (p.path && !strolling) face += 1.3 * p.dir * (p.phase % 2 > 1 ? 1 : -1);
    p.yaw += angleDelta(p.yaw, face) * Math.min(1, dt * (p.gait > 2 ? 12 : 6));

    // Heads turn to follow the car; some give it a wave.
    const to = angleDelta(p.yaw, Math.atan2(car.z - p.z, car.x - p.x));
    const heed = level && d < (p.fan ? 60 : 20) && Math.abs(to) < 1.9 && p.act !== 'lie';
    p.glance = damp(p.glance, heed ? clamp(to, -1.1, 1.1) : 0, 5, dt);
    if (heed && !p.fear && p.wave <= 0 && d < 19 && speed < 14 && p.phase % 1 < 0.55 && p.gait < 1.8) {
      if (hash2(Math.floor(p.phase * 100), Math.floor(car.x / 25), Math.floor(car.z / 25)) < 0.02)
        p.wave = 2.4;
    }
    if (p.fan && level && d < 42 && speed > 5 && !p.fear) {
      if (p.cheer <= 0 && d < 34) this.shouts.push({ x: p.x, z: p.z, glad: true });
      p.cheer = Math.max(p.cheer, drift > 0.25 ? 2.6 : 1.1);
    }
  }

  private footing(p: Person): number {
    return p.act === 'swim' ? 0 : this.world.ground(p.x, p.y + 0.9, p.z, this.sample).y;
  }

  /** Moves someone off their usual spot unless there is a wall there. */
  private shift(p: Person, bx: number, bz: number, dx: number, dz: number): boolean {
    const x = bx + p.ox + dx;
    const z = bz + p.oz + dz;
    if (this.world.colliders.blocks(x, p.y + 0.6, z, 0.22)) return false;
    p.ox += dx;
    p.oz += dz;
    return true;
  }

  /** The last word: nobody is ever inside the car. */
  private clearOf(p: Person, car: Driver, bx: number, bz: number): void {
    const c = Math.cos(car.yaw);
    const s = Math.sin(car.yaw);
    const dx = p.x - car.x;
    const dz = p.z - car.z;
    const f = dx * c + dz * s;
    const r = -dx * s + dz * c;
    const wide = 1.2;
    const long = 2.45;
    if (Math.abs(r) >= wide || Math.abs(f) >= long) return;
    const sides = r >= 0 ? [1, -1] : [-1, 1];
    for (const side of sides) {
      const push = side * (wide + 0.02) - r;
      if (this.shift(p, bx, bz, -s * push, c * push)) break;
      if (side === sides[1]) {
        // Walls both sides: over the bonnet and away behind.
        const back = (f >= 0 && Math.hypot(car.vx, car.vz) < 1 ? 1 : -1) * (long + 0.05) - f;
        p.ox += c * back;
        p.oz += s * back;
      }
    }
    if (Math.hypot(car.vx, car.vz) > 2) p.hop = 0.34;
    p.fear = Math.max(p.fear, 1.2);
    p.x = bx + p.ox;
    p.z = bz + p.oz;
  }

  /** Wanders between nearby spots with a pause at each. Returns where they should be. */
  private potter(p: Person, dt: number): { x: number; z: number } {
    const x = p.x - p.ox;
    const z = p.z - p.oz;
    if (p.fear > 0) return { x, z };
    if (!p.target) {
      p.rest -= dt;
      if (p.rest > 0) return { x, z };
      const a = this.rng.range(0, TAU);
      const r = Math.sqrt(this.rng.next()) * p.roam;
      const tx = p.home.x + Math.cos(a) * r;
      const tz = p.home.z + Math.sin(a) * r;
      const far = Math.hypot(tx - x, tz - z);
      if (far < 1.5) return { x, z };
      for (let t = 0; t <= far; t += 0.6) {
        const qx = lerp(x, tx, t / far);
        const qz = lerp(z, tz, t / far);
        const wet = this.world.terrain.height(qx, qz) < 0.15;
        if (wet || !this.free(qx, qz, p.y, 0.34)) {
          p.rest = 0.3;
          return { x, z };
        }
      }
      p.target = { x: tx, z: tz };
    }
    const dx = p.target.x - x;
    const dz = p.target.z - z;
    const d = Math.hypot(dx, dz);
    const step = p.pace * dt;
    if (d <= step + 0.05) {
      p.target = null;
      p.rest = p.pace > 2 ? this.rng.range(0, 1.2) : this.rng.range(1.5, 7);
      return { x, z };
    }
    return { x: x + (dx / d) * step, z: z + (dz / d) * step };
  }
}
