/**
 * Other people on the road.
 *
 * Vehicles follow lanes, keep their distance, slow for bends, take turns at crossings and pull out
 * round anything that has stopped. They exist only near the player: they appear out of sight and
 * are forgotten once far behind.
 */
import { angleDelta, clamp, clamp01, damp, Rng } from '../core/math';
import type { Mover } from '../world/colliders';
import { PARKED_COLORS } from '../world/scatter';
import { aspectOf } from '../world/signals';
import { Surface } from '../world/surfaces';
import { type Hull, type Knock, Tumbling } from '../vehicle/tumble';
import type { DrivingWorld, GroundSample, World } from '../world/world';
import { buildLanes, type Exit, type Lane, type LaneKind, type LanePose } from './lanes';

export const VEHICLE_KINDS = [
  'hatch',
  'coupe',
  'van',
  'lorry',
  'coach',
  'scooter',
  'tractor',
  'bicycle',
  'bus',
] as const;
export type VehicleKind = (typeof VEHICLE_KINDS)[number];

export interface VehicleSpec {
  length: number;
  width: number;
  height: number;
  mass: number;
  /** Share of the usual speed it cares to do, and the most it can. */
  pace: number;
  top: number;
  /** Needs a wide road. */
  big: boolean;
  /** Axles, ahead of and behind the middle. */
  axles: readonly [number, number];
  colors: readonly number[];
  /**
   * How it falls: height of its centre of mass, and the roof it lands on, from its rear to its front
   * edge and half its width. Not for those with somebody sitting on them, who are only ever pushed aside.
   */
  falls?: { cg: number; roof: readonly [number, number, number] };
}

export const VEHICLES: Record<VehicleKind, VehicleSpec> = {
  hatch: {
    length: 3.4,
    width: 1.56,
    height: 1.43,
    mass: 620,
    pace: 0.94,
    top: 27,
    big: false,
    axles: [1.08, -1.1],
    colors: PARKED_COLORS,
    falls: { cg: 0.5, roof: [-0.95, 0.35, 0.52] },
  },
  coupe: {
    length: 4.25,
    width: 1.74,
    height: 1.42,
    mass: 1000,
    pace: 1.06,
    top: 40,
    big: false,
    axles: [1.32, -1.3],
    colors: PARKED_COLORS,
    falls: { cg: 0.5, roof: [-0.92, 0.32, 0.52] },
  },
  van: {
    length: 4.3,
    width: 1.8,
    height: 2,
    mass: 1400,
    pace: 0.92,
    top: 27,
    big: false,
    axles: [1.25, -1.2],
    colors: [0xdfe0de, 0xdfe0de, 0xb4b8bb, 0x33383d, 0x24406b, 0x8a1a16],
    falls: { cg: 0.72, roof: [-1.95, 1.1, 0.72] },
  },
  lorry: {
    length: 7.4,
    width: 2.3,
    height: 3,
    mass: 6200,
    pace: 0.8,
    top: 21,
    big: true,
    axles: [2.5, -2.1],
    colors: [0xd4d6d4, 0x9c2a18, 0x2d5c7c, 0xc28a1e, 0x3a4147],
    falls: { cg: 1.1, roof: [-3.5, 2.9, 1.05] },
  },
  coach: {
    length: 9.2,
    width: 2.4,
    height: 2.95,
    mass: 7600,
    pace: 0.84,
    top: 23,
    big: true,
    axles: [2.9, -2.5],
    colors: [0xdcdedd, 0x9e2c1a, 0x2f6072, 0xb9bdc0],
    falls: { cg: 1.05, roof: [-4.4, 4.2, 1.05] },
  },
  scooter: {
    length: 1.8,
    width: 0.7,
    height: 1.7,
    mass: 230,
    pace: 0.86,
    top: 17,
    big: false,
    axles: [0.6, -0.52],
    colors: [0x6f9c92, 0xdedacf, 0x99261a, 0x2a2c30, 0x4e6c8c],
  },
  tractor: {
    length: 3.2,
    width: 1.75,
    height: 2.2,
    mass: 2400,
    pace: 0.55,
    top: 8.5,
    big: false,
    axles: [1.05, -0.75],
    colors: [0xc8483a, 0x4f8f5a, 0x4a78a8],
  },
  bicycle: {
    length: 1.7,
    width: 0.55,
    height: 1.7,
    mass: 90,
    pace: 0.45,
    top: 7.5,
    big: false,
    axles: [0.52, -0.5],
    colors: [0xd9593f, 0x4f93a0, 0xf0b843, 0x5c9a6e],
  },
  // The red double-deckers of Skopje.
  bus: {
    length: 10.4,
    width: 2.5,
    height: 4.1,
    mass: 11500,
    pace: 0.84,
    top: 16,
    big: true,
    axles: [3.2, -2.7],
    colors: [0xc4231c],
    falls: { cg: 1.35, roof: [-5, 4.8, 1.1] },
  },
};

/** How often each kind turns up on each sort of road. */
const MIX: Partial<Record<LaneKind, Partial<Record<VehicleKind, number>>>> = {
  motorway: { hatch: 3, coupe: 4, van: 2, lorry: 2.4, coach: 1 },
  highway: { hatch: 4, coupe: 3, van: 2, lorry: 1, coach: 1, scooter: 0.8 },
  country: { hatch: 4, coupe: 2, van: 2, tractor: 1.6, scooter: 1, bicycle: 1.4 },
  pass: { hatch: 3, coupe: 3, van: 1.4, bicycle: 2, scooter: 0.6 },
  avenue: { hatch: 5, coupe: 2, van: 2, coach: 0.8, scooter: 2 },
  block: { hatch: 5, coupe: 2.2, van: 2, lorry: 0.5, coach: 0.5, scooter: 1.6, bicycle: 0.5 },
  street: { hatch: 5, coupe: 1.4, van: 1.4, scooter: 3, bicycle: 1 },
};

/** Metres of lane per vehicle. */
const SPACING: Partial<Record<LaneKind, number>> = {
  motorway: 105,
  highway: 95,
  country: 150,
  pass: 160,
  avenue: 28,
  block: 62,
  street: 95,
};

const SPOT = 24;
/** How far from the player traffic exists. */
const NEAR = 360;
const FAR = 420;
/** Streets in town are only seen from close by. */
const NEAR_IN_TOWN: Partial<Record<LaneKind, number>> = { street: 165, block: 210, avenue: 250 };
const within = (kind: LaneKind): number => NEAR_IN_TOWN[kind] ?? NEAR;

export interface Driver {
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
}

/** A lane that has been left, where, and where the next was joined. */
interface Behind {
  lane: Lane;
  at: number;
  s: number;
  /** The one before that. */
  from: Behind | null;
}

interface Spot {
  lane: Lane;
  s: number;
  x: number;
  z: number;
}

let nextId = 1;

const HULLS: Partial<Record<VehicleKind, Hull>> = {};
/** What a kind of vehicle is like to throw about, if it can be. */
function hullOf(kind: VehicleKind): Hull | null {
  const { falls, mass, length, width, height, axles } = VEHICLES[kind];
  if (!falls) return null;
  return (HULLS[kind] ??= {
    mass,
    // As a box with most of its weight low down and near the middle.
    inertia: [
      (mass * (width ** 2 + height ** 2)) / 11,
      (mass * (length ** 2 + width ** 2)) / 14,
      (mass * (length ** 2 + height ** 2)) / 14,
    ],
    cg: falls.cg,
    axles,
    track: width * 0.43,
    long: length * 0.485,
    wide: width / 2,
    top: [...falls.roof, height],
    offsets: (() => {
      const reach = (length - width) / 2;
      const n = Math.max(2, Math.ceil((2 * reach) / width));
      return Array.from({ length: n + 1 }, (_, i) => reach * ((2 * i) / n - 1));
    })(),
    radius: width / 2,
  });
}
/** Metres a second a knock has to give a vehicle to throw it off its lane for good. */
const FLUNG = 4;
/** Past this it is a wreck, and stays where it is. */
export const WRECKED = 0.45;
/** Seconds that a wreck lies about before it is cleared away once nobody is looking. */
const CLEARED = 45;
const BODY_DT = 1 / 120;

export class Vehicle implements Mover {
  readonly id = nextId++;
  readonly spec: VehicleSpec;
  // --- Mover ---
  x = 0;
  z = 0;
  hx: number;
  hz: number;
  cos = 1;
  sin = 0;
  y0 = 0;
  y1 = 0;
  solid = false;
  vx = 0;
  vz = 0;
  mass: number;
  // --- Pose ---
  y = 0;
  yaw = 0;
  pitch = 0;
  roll = 0;
  /** Distance rolled, for the wheels. */
  rolled = 0;
  steer = 0;
  braking = false;
  /** Indicating: -1 left, 1 right, 0 neither. */
  signal = 0;
  /** Seconds since it appeared. */
  age = 0;
  // --- Driving ---
  v = 0;
  lat = 0;
  passing = false;
  route: Exit[] = [];
  /** Where it joined the lane it is on. */
  from: Behind | null = null;
  claim: Lane | null = null;
  /** Seconds held up, and whether by the player. */
  waiting = 0;
  bothered = false;
  /** Who it is stopped for. */
  blocker: Vehicle | null = null;
  /** In a line that will move by itself: at a crossing, or behind someone who is. */
  queueing = false;
  honk = 0;
  // --- After a knock ---
  dazed = 0;
  ox = 0;
  oz = 0;
  oyaw = 0;
  kx = 0;
  kz = 0;
  kspin = 0;
  // --- After a crash ---
  /** Whether a hard knock does more than push it aside. */
  crash = false;
  /** What it is while it is out of control, or a wreck. */
  loose: Tumbling | null = null;
  /** 0..1 how badly it has been knocked about, and the knocks its bodywork has yet to show. */
  harm = 0;
  readonly blows: { knock: Knock; strength: number }[] = [];
  /** Hardest knock since last looked at, in metres a second. */
  jolt = 0;
  /** Seconds since it came to rest. */
  rest = 0;

  constructor(
    readonly kind: VehicleKind,
    readonly color: number,
    /** Personal haste, about 1. */
    readonly haste: number,
    public lane: Lane,
    public s: number,
  ) {
    this.spec = VEHICLES[kind];
    this.hx = this.spec.length / 2;
    this.hz = this.spec.width / 2;
    this.mass = this.spec.mass;
  }

  struck(jx: number, jz: number, x: number, z: number): void {
    const kick = Math.hypot(jx, jz) / this.mass;
    if (this.loose || (this.crash && kick > FLUNG)) {
      const body = this.fling();
      if (body) {
        body.knock(jx, jz, x, z);
        this.vx = body.v.x;
        this.vz = body.v.z;
        return;
      }
    }
    if (this.crash && kick > 0.8) this.scar(kick, jx, jz, x, z);
    this.kx += jx / this.mass;
    this.kz += jz / this.mass;
    const inertia = (this.mass * this.spec.length ** 2) / 9;
    this.kspin += clamp(((x - this.x) * jz - (z - this.z) * jx) / inertia, -2.2, 2.2);
    if (kick > 0.4) {
      if (this.dazed <= 0) this.honk = 0.35;
      this.dazed = Math.max(this.dazed, 1.6 + Math.min(2.5, kick * 0.4));
    }
  }

  /** A dent from a knock that only pushes it. */
  private scar(kick: number, jx: number, jz: number, x: number, z: number): void {
    const { cos: c, sin: s } = this;
    const [dx, dz] = [x - this.x, z - this.z];
    const j = Math.hypot(jx, jz);
    const [nx, nz] = [jx / j, jz / j];
    this.suffer(kick, {
      f: dx * c + dz * s,
      r: dz * c - dx * s,
      h: 0.55,
      nf: nx * c + nz * s,
      nr: nz * c - nx * s,
      nh: 0,
    });
  }

  private suffer(strength: number, knock: Knock): void {
    this.jolt = Math.max(this.jolt, strength);
    if (strength < 1.5) return;
    // The same corner scraping along would otherwise count dozens of times.
    const last = this.blows[this.blows.length - 1];
    if (last && this.blows.length > 3) {
      if (strength > last.strength) Object.assign(last, { strength, knock });
    } else this.blows.push({ strength, knock });
    this.harm = Math.min(1, this.harm + 0.02 + clamp01((strength - 2) / 26));
  }

  /** Out of its driver's hands. `null` for those that cannot be. */
  private fling(): Tumbling | null {
    if (this.loose) return this.loose;
    const hull = hullOf(this.kind);
    if (!hull) return null;
    const body = new Tumbling(hull, (strength, knock) => this.suffer(strength, knock));
    body.start(this, hull.cg, this.yaw, this.pitch, 0);
    Object.assign(body.v, { x: this.vx, y: 0, z: this.vz });
    this.loose = body;
    this.honk = 0;
    this.dazed = 9;
    this.rest = 0;
    this.v = 0;
    this.kx = this.kz = this.kspin = 0;
    this.signal = 0;
    this.passing = false;
    this.claim = null;
    return body;
  }
}

export interface Honk {
  x: number;
  z: number;
  /** 0 a squeaky scooter .. 1 a lorry. */
  size: number;
}

/** Streets without end, of which only those about the player are laid out. */
export interface Streets {
  /** All that have been so far. */
  readonly lanes: readonly Lane[];
  /**
   * The lanes round about a place, or null if they are the same as before. With `patient` it may be null
   * a few times more, until they have been laid out bit by bit.
   */
  about(x: number, z: number, patient?: boolean): readonly Lane[] | null;
  /** How often each kind of vehicle turns up there. */
  readonly mix: Partial<Record<LaneKind, Partial<Record<VehicleKind, number>>>>;
}

/** Turns that a driver has made up their mind about. */
const AHEAD = 3;
const AHEAD_IN_TOWN = 7;

export class Traffic {
  readonly vehicles: Vehicle[] = [];
  readonly lanes: readonly Lane[];
  /** The most there may be at once. */
  limit = 30;
  /** Seconds on the clock of the traffic lights. */
  clock = 0;
  /** Whether vehicles can be sent flying and wrecked. */
  crash = false;
  /** Bumps heard since last read, and how hard they were in metres a second. */
  readonly crashes: { x: number; y: number; z: number; strength: number; color: number }[] = [];
  /** Horns sounded since last read. */
  readonly honks: Honk[] = [];
  private readonly spots: Spot[] = [];
  private readonly rng: Rng;
  private readonly pose: LanePose = { x: 0, y: 0, z: 0, yaw: 0 };
  private readonly back: LanePose = { x: 0, y: 0, z: 0, yaw: 0 };
  private readonly sample: GroundSample = { y: 0, surface: Surface.Asphalt };
  private readonly nearby: Vehicle[] = [];
  private census = 0;
  /** Where lanes are built over, in metres along them. */
  private readonly shut = new Map<Lane, number[]>();
  private wanted = 0;

  constructor(
    private readonly world: World,
    seed = 7,
    private readonly streets: Streets | null = null,
  ) {
    this.rng = new Rng(seed);
    this.lanes = streets ? streets.lanes : buildLanes(world);
    this.mark(this.lanes);
    world.movers = this.vehicles;
  }

  /** Notes where on some lanes a vehicle may appear. */
  private mark(lanes: readonly Lane[]): void {
    this.spots.length = 0;
    for (const lane of lanes) {
      if (!SPACING[lane.kind] || lane.quiet) continue;
      for (let s = 6; s < lane.length - 6; s += SPOT) {
        const p = lane.pose(s, 0, this.pose);
        this.spots.push({ lane, s, x: p.x, z: p.z });
      }
    }
  }

  /** Those that are to be met at all. */
  get kinds(): VehicleKind[] {
    const mix = Object.values(this.streets?.mix ?? MIX);
    return VEHICLE_KINDS.filter((k) => mix.some((m) => m[k]));
  }

  /** Starts afresh around a new place, as if it had always been busy there. */
  populate(player: Driver): void {
    this.vehicles.length = 0;
    this.honks.length = this.crashes.length = 0;
    this.count(player);
    for (let i = 0; i < this.wanted * 3 && this.vehicles.length < this.wanted; i++) this.spawn(player, true);
  }

  /** Goes round to see where the player has built something in the road. */
  survey(): void {
    const { works } = this.world;
    this.shut.clear();
    if (!works.any) return;
    const near = works.pieces.map((p) => ({ x: p.x, z: p.z, r: p.long + p.wide + 6 }));
    for (const lane of this.lanes) {
      const at: number[] = [];
      for (let s = 0; s < lane.length; s += 2) {
        const p = lane.pose(s, 0, this.pose);
        if (!near.some((n) => Math.abs(n.x - p.x) < n.r && Math.abs(n.z - p.z) < n.r)) continue;
        if (works.blocks(p.x, p.y, p.z, 1, 3.4)) at.push(s);
      }
      if (at.length) this.shut.set(lane, at);
    }
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i]!;
      if (works.blocks(v.x, v.y, v.z, v.hx, 3.4)) this.vehicles.splice(i, 1);
    }
  }

  /** The next place along a lane that is built over. */
  private closed(lane: Lane, from: number): number {
    return this.shut.get(lane)?.find((s) => s >= from) ?? Infinity;
  }

  /** Removes anyone standing where the player is about to be put. */
  makeWay(x: number, z: number, r: number): void {
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i]!;
      if (Math.hypot(v.x - x, v.z - z) < r) this.vehicles.splice(i, 1);
    }
  }

  /** Turns crashes on or off. Nobody is left lying about when they are off. */
  setCrash(on: boolean): void {
    if (this.crash === on) return;
    this.crash = on;
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i]!;
      v.crash = on;
      if (!on && (v.loose || v.harm)) this.vehicles.splice(i, 1);
    }
  }

  private count(player: Driver, patient = false): void {
    const lanes = this.streets?.about(player.x, player.z, patient);
    if (lanes) {
      this.mark(lanes);
      this.survey();
    }
    let sum = 0;
    for (const p of this.spots) {
      if (Math.hypot(p.x - player.x, p.z - player.z) < within(p.lane.kind))
        sum += SPOT / SPACING[p.lane.kind]!;
    }
    this.wanted = Math.min(this.limit, Math.round(sum));
  }

  private spawn(player: Driver, anywhere: boolean): void {
    const { rng, spots } = this;
    const fx = Math.cos(player.yaw);
    const fz = Math.sin(player.yaw);
    for (let tries = 0; tries < 160; tries++) {
      const spot = spots[rng.int(0, spots.length - 1)]!;
      const dx = spot.x - player.x;
      const dz = spot.z - player.z;
      const d = Math.hypot(dx, dz);
      if (d > within(spot.lane.kind) || !rng.chance(48 / SPACING[spot.lane.kind]!)) continue;
      // Mostly on the road the player is looking along.
      const aside = Math.abs(dz * fx - dx * fz);
      if (aside > 45 && !rng.chance(0.5)) continue;
      if (anywhere) {
        const behind = dx * fx + dz * fz < 0;
        if (d < 26 || (behind && d > (NEAR_IN_TOWN[spot.lane.kind] ? 120 : 215))) continue;
      } else {
        // Out of sight: far ahead, or behind.
        const ahead = dx * fx + dz * fz > d * -0.2;
        const town = NEAR_IN_TOWN[spot.lane.kind] !== undefined;
        const hidden = town && aside > 40;
        if (d < (ahead ? (hidden ? 95 : town ? 175 : 230) : 80)) continue;
      }
      const s = clamp(spot.s + rng.range(-8, 8), 2, spot.lane.length - 2);
      if (this.closed(spot.lane, s - 14) < Infinity) continue;
      const p = spot.lane.pose(s, 0, this.pose);
      if (this.vehicles.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 24 && Math.abs(o.y - p.y) < 4))
        continue;
      const kind = this.pickKind(spot.lane);
      const spec = VEHICLES[kind];
      const v = new Vehicle(kind, rng.pick(spec.colors), rng.range(0.9, 1.08), spot.lane, s);
      v.crash = this.crash;
      this.plan(v);
      // No faster than lets it stop at a junction just ahead, which may be at red.
      const next = v.route[0]!;
      const held = next.lane.signal || next.lane.yields || next.lane.conflicts.size > 0;
      const room = held ? Math.max(0, next.at - v.s - v.hx - 1.5) : Infinity;
      v.v = Math.min(this.cruise(v, v.lane, v.s) * 0.9, Math.sqrt(room * 6));
      this.settle(v, 0);
      this.vehicles.push(v);
      return;
    }
  }

  private pickKind(lane: Lane): VehicleKind {
    const mix = Object.entries((this.streets?.mix ?? MIX)[lane.kind]!) as [VehicleKind, number][];
    let r = this.rng.next() * mix.reduce((sum, [, w]) => sum + w, 0);
    for (const [kind, w] of mix) if ((r -= w) <= 0) return kind;
    return 'hatch';
  }

  /** Decides on the next few turns. */
  private plan(v: Vehicle): void {
    while (v.route.length < (this.streets ? AHEAD_IN_TOWN : AHEAD)) {
      const last = v.route[v.route.length - 1];
      const lane = last ? last.lane : v.lane;
      const s = last ? last.s : v.s;
      v.route.push(this.choose(v, lane, s));
    }
  }

  private choose(v: Vehicle, lane: Lane, s: number): Exit {
    const { rng } = this;
    const fits = (e: Exit): boolean => {
      const onto = e.lane.exits[0]?.lane;
      if (this.shut.size && [e, e.lane.exits[0]].some((n) => n && this.closed(n.lane, n.s) < Infinity))
        return false;
      if (v.spec.big && (!e.lane.wide || onto?.wide === false)) return false;
      const slow = v.spec.top < 18;
      return !(slow && (onto?.kind === 'motorway' || onto?.kind === 'ramp'));
    };
    let sum = 0;
    for (const e of lane.exits) {
      if (e.at < lane.length - 0.1) {
        if (e.at > s + 25 && fits(e) && rng.chance(e.weight)) return e;
      } else if (fits(e)) sum += e.weight;
    }
    const ends = lane.exits.filter((e) => e.at >= lane.length - 0.1);
    if (sum > 0) {
      let r = rng.next() * sum;
      for (const e of ends) if (fits(e) && (r -= e.weight) <= 0) return e;
    }
    return ends[rng.int(0, ends.length - 1)]!;
  }

  private cruise(v: Vehicle, lane: Lane, s: number): number {
    return Math.min(lane.pace(s) * v.spec.pace * v.haste, v.spec.top);
  }

  update(dt: number, player: Driver): void {
    if (dt <= 0) return;
    if ((this.census -= dt) <= 0) {
      this.census = 0.2;
      this.count(player, true);
      if (this.vehicles.length < this.wanted) this.spawn(player, false);
    }
    this.clock += dt;
    const n = Math.max(1, Math.ceil(dt / 0.034));
    for (let i = 0; i < n; i++) this.step(dt / n, player);
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i]!;
      const d = Math.hypot(v.x - player.x, v.z - player.z);
      const behind = (v.x - player.x) * Math.cos(player.yaw) + (v.z - player.z) * Math.sin(player.yaw) < 0;
      const lost =
        d > (NEAR_IN_TOWN[v.lane.kind] ? 275 : FAR) ||
        (behind && d > (NEAR_IN_TOWN[v.lane.kind] ? 130 : 230)) ||
        (v.rest > CLEARED && (behind ? d > 25 : d > 90)) ||
        (v.waiting > 4 && d > 45 && this.shut.has(v.lane)) ||
        (v.waiting > 30 && v.v < 1 && !v.bothered && d > (behind ? 50 : 150));
      if (lost) this.vehicles.splice(i, 1);
    }
  }

  private step(dt: number, player: Driver): void {
    for (const v of this.vehicles) {
      v.age += dt;
      if (v.jolt > 1.5) {
        this.crashes.push({ x: v.x, y: v.y, z: v.z, strength: v.jolt, color: v.color });
      }
      v.jolt = 0;
      if (v.loose) {
        this.tumble(v, v.loose, dt);
        continue;
      }
      if (v.dazed > 0) {
        v.dazed -= dt;
        v.v = Math.max(0, v.v - 9 * dt);
        v.braking = true;
      } else this.drive(v, dt, player);
      if (v.honk > 0 && (v.honk -= dt) <= 0) {
        this.honks.push({ x: v.x, z: v.z, size: clamp01((v.mass - 200) / 5000) });
      }
      v.s += v.v * dt;
      v.rolled += v.v * dt;
      while (v.s >= v.route[0]!.at) {
        const e = v.route.shift()!;
        v.from = { lane: v.lane, at: e.at, s: e.s, from: v.from };
        // Nobody is as long as four of them.
        if (v.from.from?.from) v.from.from.from.from = null;
        v.s = v.s - e.at + e.s;
        v.lane = e.lane;
        if (v.claim && v.claim !== e.lane) v.claim = null;
        this.plan(v);
      }
      this.settle(v, dt);
    }
  }

  /** Lets a crash run its course. */
  private tumble(v: Vehicle, body: Tumbling, dt: number): void {
    const { crowd } = this;
    const n = Math.max(1, Math.round(dt / BODY_DT));
    for (let i = 0; i < n; i++) {
      body.step(this.world, dt / n);
      if (body.still < 1) body.collide(crowd, v);
    }
    // Whoever still comes along the road is met even by one that lies there.
    if (
      body.still >= 1 &&
      this.vehicles.some((o) => o !== v && o.v > 3 && Math.hypot(o.x - v.x, o.z - v.z) < 12)
    )
      body.collide(crowd, v);
    body.footprint(v);
    v.y = v.y0;
    v.yaw = body.yaw;
    v.rolled += (v.vx * v.cos + v.vz * v.sin) * dt * (body.wheels ? 1 : 0.4);
    v.braking = true;
    v.dazed = 9;
    if (body.still < 0.5) {
      v.rest = 0;
      return;
    }
    v.rest += dt;
    if (v.rest > 2 && v.harm < WRECKED && body.upright) this.rejoin(v, body);
  }

  /** Gets a car that can still drive going again, if it has not come far from its lane. */
  private rejoin(v: Vehicle, body: Tumbling): void {
    const at = { x: 0, y: 0, z: 0 };
    body.origin(body.hull.cg, at);
    const end = Math.min(v.route[0]!.at, v.lane.length) - 0.5;
    const from = v.s;
    let best = Infinity;
    for (let s = from; s <= Math.min(end, from + 60); s += 0.5) {
      const p = v.lane.pose(s, v.lat, this.pose);
      const d = Math.hypot(p.x - at.x, p.z - at.z);
      if (d < best) [best, v.s] = [d, s];
    }
    const p = v.lane.pose(v.s, v.lat, this.pose);
    const turned = angleDelta(p.yaw, body.yaw);
    if (best > 6 || Math.abs(turned) > 1.3 || Math.abs(p.y - at.y) > 1) {
      v.s = from;
      return;
    }
    v.loose = null;
    v.hx = v.spec.length / 2;
    v.hz = v.spec.width / 2;
    v.dazed = 0.5;
    v.rest = 0;
    v.ox = v.oz = v.oyaw = 0;
    this.settle(v, 0);
    v.ox = at.x - v.x;
    v.oz = at.z - v.z;
    v.oyaw = turned;
    this.settle(v, 0);
    v.vx = v.vz = 0;
  }

  /** What a crashing vehicle can run into: the world, and everybody else in it. */
  private get crowd(): DrivingWorld {
    const { world } = this;
    return {
      ground: (x, y, z, out) => world.ground(x, y, z, out),
      colliders: world.colliders,
      movers: this.vehicles,
      smash: world.smash,
    };
  }

  /** Works out the pose from the place in the lane and any knocks taken. */
  private settle(v: Vehicle, dt: number): void {
    const [f, r] = v.spec.axles;
    const front = this.along(v, f, this.pose);
    const { x: fx, y: fy, z: fz } = front;
    const lead = front.yaw;
    const rear = this.along(v, r, this.back);
    const yaw = Math.atan2(fz - rear.z, fx - rear.x);
    const share = f / (f - r);
    let x = fx + (rear.x - fx) * share;
    let z = fz + (rear.z - fz) * share;
    let y = fy + (rear.y - fy) * share;
    v.steer = clamp(angleDelta(yaw, lead), -0.6, 0.6);

    if (v.kx || v.kz || v.kspin) {
      const speed = Math.hypot(v.kx, v.kz);
      const keep = Math.max(0, 1 - (7 * dt) / Math.max(speed, 0.01));
      v.ox += v.kx * dt;
      v.oz += v.kz * dt;
      v.oyaw = clamp(v.oyaw + v.kspin * dt, -1.9, 1.9);
      v.kx *= keep;
      v.kz *= keep;
      v.kspin *= Math.exp(-3.4 * dt);
      if (Math.abs(v.kspin) < 0.01) v.kspin = 0;
      if (this.world.colliders.blocks(x + v.ox, y + 0.6, z + v.oz, v.hz * 0.9)) {
        v.ox -= v.kx * dt * 1.5;
        v.oz -= v.kz * dt * 1.5;
        v.kx *= -0.3;
        v.kz *= -0.3;
      }
    } else if (v.ox || v.oz || v.oyaw) {
      // Steer back into line as it pulls away.
      const k = Math.exp(-0.32 * v.v * dt);
      v.ox *= k;
      v.oz *= k;
      v.oyaw *= Math.exp(-0.5 * v.v * dt);
      if (Math.hypot(v.ox, v.oz) < 0.02 && Math.abs(v.oyaw) < 0.01) v.ox = v.oz = v.oyaw = 0;
    }
    x += v.ox;
    z += v.oz;
    if (Math.hypot(v.ox, v.oz) > 0.5) y = this.world.ground(x, y + 1, z, this.sample).y;

    if (dt > 0) {
      v.vx = (x - v.x) / dt;
      v.vz = (z - v.z) / dt;
      const turn = angleDelta(v.yaw, yaw + v.oyaw) / dt;
      const lean = v.kind === 'scooter' || v.kind === 'bicycle' ? clamp((v.v * turn) / 9.8, -0.6, 0.6) : 0;
      v.roll = damp(v.roll, lean, 5, dt);
    }
    v.x = x;
    v.y = y;
    v.z = z;
    v.yaw = yaw + v.oyaw;
    v.pitch = Math.atan2(fy - rear.y, f - r);
    v.cos = Math.cos(v.yaw);
    v.sin = Math.sin(v.yaw);
    v.y0 = y;
    v.y1 = y + v.spec.height;
  }

  /** A point on the vehicle's path, `d` metres ahead of its middle or behind it. */
  private along(v: Vehicle, d: number, out: LanePose): LanePose {
    let s = v.s + d;
    if (v.from ? s < v.from.s : s < 0) {
      let b = v.from;
      while (b) {
        s = b.at - (b.s - s);
        if (!b.from || s >= b.from.s) return b.lane.pose(s, v.lat, out);
        b = b.from;
      }
      s = 0;
    }
    let lane = v.lane;
    for (const e of v.route) {
      if (s < e.at) break;
      s = s - e.at + e.s;
      lane = e.lane;
    }
    return lane.pose(s, v.lat, out);
  }

  /** Whether another vehicle has, or is about to take, a turn that crosses this one. */
  private blocked(v: Vehicle, turn: Lane, player: Driver): boolean {
    if (turn.signal && aspectOf(turn.signal.axis, turn.signal.offset, this.clock) !== 'green') return true;
    for (const o of this.vehicles) {
      // Somebody lying there is driven round, not waited for.
      if (o === v || o.loose) continue;
      if (turn.conflicts.has(o.lane) || (o.claim && turn.conflicts.has(o.claim))) return true;
      if (o.from && turn.conflicts.has(o.from.lane) && o.s - o.from.s < o.hx + 0.5) return true;
      const onto = turn.exits[0]!;
      // No room on the far side.
      if (o.lane === onto.lane && o.v < 1.5 && o.s > onto.s - 1 && o.s - o.hx < onto.s + v.spec.length + 1) {
        return true;
      }
      const to = turn.yields?.find((y) => y.lane === o.lane);
      if (!to || (o.v < 1 && v.waiting > 3)) continue;
      const gap = to.s - o.s;
      const window =
        turn.kind === 'ramp'
          ? 16 + Math.max(0, o.v - v.v) * 2.6
          : 12 + o.v * Math.max(1.1, 2.4 - v.waiting * 0.06) + v.spec.length;
      if (gap > -8 && gap < window) return true;
    }
    for (const y of turn.yields ?? []) {
      const p = y.lane.pose(y.s, 0, this.pose);
      const dx = p.x - player.x;
      const dz = p.z - player.z;
      const speed = Math.hypot(player.vx, player.vz);
      const closing = dx * player.vx + dz * player.vz > 0;
      if (Math.abs(p.y - player.y) < 3 && closing && Math.hypot(dx, dz) < speed * 2) return true;
    }
    return false;
  }

  private drive(v: Vehicle, dt: number, player: Driver): void {
    const { nearby } = this;
    nearby.length = 0;
    const waved = v.waiting > 2.5 && this.standoff(v) ? v.blocker : null;
    const horizon = clamp(v.v * 2.7 + 12, 16, 85);
    for (const o of this.vehicles) {
      if (o === v || Math.abs(o.y - v.y) > 6 || o === waved) continue;
      if (Math.hypot(o.x - v.x, o.z - v.z) < horizon + 12) nearby.push(o);
    }
    const near = Math.hypot(player.x - v.x, player.z - v.z) < horizon + 8;

    let allow = Infinity;
    let gap = Infinity;
    let lead = 0;
    let who: Vehicle | 'player' | 'gate' | 'works' | null = null;
    let lane = v.lane;
    let shift = 0;
    let leg = 0;
    const { pose } = this;
    for (let d = 0; d <= horizon && d < gap + v.hx; d += 2) {
      let s = v.s + d - shift;
      while (leg < v.route.length && s >= v.route[leg]!.at) {
        const e = v.route[leg++]!;
        const entry = e.at + shift - v.s;
        shift += e.at - e.s;
        s = v.s + d - shift;
        lane = e.lane;
        const stoppable = entry - v.hx > (v.v * v.v) / 9;
        // Keep looking until it is too late to stop: someone may have turned up since.
        const settled = v.claim === lane && !(stoppable && (lane.yields || lane.signal));
        if ((lane.conflicts.size || lane.yields || lane.signal) && !settled && entry > 0) {
          const near = entry < (v.lane.kind === 'avenue' ? 24 : 9) + v.v * 0.8;
          if (near && !this.blocked(v, lane, player)) v.claim = lane;
          else if (entry - v.hx - 0.2 < gap) {
            v.claim = null;
            gap = Math.max(0, entry - v.hx - 0.2);
            lead = 0;
            who = 'gate';
          }
        }
      }
      if (this.shut.size) {
        const room = d + this.closed(lane, s) - s - v.hx - 2;
        if (d >= v.hx && room < Math.min(gap, horizon)) {
          gap = Math.max(0, room);
          lead = 0;
          who = 'works';
        }
      }
      const pace = this.cruise(v, lane, s);
      allow = Math.min(allow, Math.sqrt(pace * pace + 4.4 * Math.max(0, d - 2)));
      if (d < v.hx) continue;
      const p = lane.pose(s, leg ? 0 : this.drift(v, d), pose);
      const cos = Math.cos(p.yaw);
      const sin = Math.sin(p.yaw);
      for (const o of nearby) {
        // Whoever is further along goes first.
        if ((o.x - v.x) * v.cos + (o.z - v.z) * v.sin <= 0) continue;
        const reach = v.hz + o.hz + 0.25;
        const discs = Math.ceil(o.hx / o.hz);
        for (let k = 0; k <= discs; k++) {
          const at = (o.hx - o.hz) * ((2 * k) / discs - 1);
          if (Math.hypot(o.x + o.cos * at - p.x, o.z + o.sin * at - p.z) > reach) continue;
          const room = d - v.hx - o.hz;
          if (room >= gap) continue;
          gap = room;
          lead = o.vx * cos + o.vz * sin;
          who = o;
        }
      }
      if (!near || Math.abs(player.y - v.y) > 5) continue;
      for (const at of [-1.3, 0, 1.3]) {
        const px = player.x + Math.cos(player.yaw) * at;
        const pz = player.z + Math.sin(player.yaw) * at;
        if (Math.hypot(px - p.x, pz - p.z) > v.hz + 1.2) continue;
        if (d - v.hx - 0.8 >= gap) continue;
        gap = d - v.hx - 0.8;
        lead = player.vx * cos + player.vz * sin;
        who = 'player';
      }
    }

    // Fall in behind whoever will reach the same merge first.
    for (const o of nearby) {
      const m = this.merge(v, o);
      if (!m || m.mine - v.hx < m.theirs - o.hx) continue;
      const room = m.mine - m.theirs - v.hx - o.hx;
      if (m.mine > horizon || room >= gap) continue;
      gap = Math.max(0.2, room);
      lead = o.v;
      who = o;
    }

    // Keep a safe distance, by the intelligent driver model.
    const push = v.spec.big ? 1.3 : 2.1;
    const ease = 1 - (v.v / Math.max(allow, 0.5)) ** 4;
    let a = push * ease;
    if (gap < Infinity) {
      const rest = who === 'gate' ? 0.4 : 2;
      const wish = rest + Math.max(0, v.v * 1.05 + (v.v * (v.v - lead)) / (2 * Math.sqrt(push * 3)));
      a = push * (ease - (wish / Math.max(gap, 0.15)) ** 2);
    }
    a = clamp(a, -9.5, push);
    v.v = Math.max(0, v.v + a * dt);
    if (v.v < 0.06 && a <= 0.05) v.v = 0;
    v.braking = damp(v.braking ? 1 : 0, a < -0.9 || v.v < 0.2 ? 1 : 0, 9, dt) > 0.5 || a < -1.4;

    const held = who !== null && gap < 16 && (v.v < 1 || lead < 0.55 * this.cruise(v, v.lane, v.s));
    v.waiting = held ? v.waiting + dt : Math.max(0, v.waiting - dt * 3);
    v.bothered = who === 'player';
    if (!waved) v.blocker = who instanceof Vehicle ? who : null;
    if (who === 'player' && v.v < 0.6 && v.waiting > 3.5 && v.honk <= 0) {
      v.honk = 5 + this.rng.next() * 6;
      this.honks.push({ x: v.x, z: v.z, size: clamp01((v.mass - 200) / 5000) });
    }
    v.queueing = who === 'gate' || (who instanceof Vehicle && who.queueing && who.lane === v.lane);
    this.pullOut(v, dt, player, !v.queueing && held && v.waiting > 1.2);
  }

  /** Whether everyone is waiting for each other in a ring and this one should go first. */
  private standoff(v: Vehicle): boolean {
    let o = v.blocker;
    for (let i = 0; i < 8 && o; i++) {
      if (o === v) return true;
      if (o.v > 1 || o.id < v.id || o.dazed > 0) return false;
      o = o.blocker;
    }
    return false;
  }

  /** Distances of two vehicles to the place where their lanes run together, if they are about to. */
  private merge(v: Vehicle, o: Vehicle): { mine: number; theirs: number } | null {
    if (v.lane === o.lane || o.loose) return null;
    const a = v.lane.exits.length === 1 ? v.lane.exits[0]! : null;
    const b = o.lane.exits.length === 1 ? o.lane.exits[0]! : null;
    if (a && a.lane === o.lane && o.s <= a.s) return { mine: a.at - v.s, theirs: a.s - o.s };
    if (b && b.lane === v.lane && v.s <= b.s) return { mine: b.s - v.s, theirs: b.at - o.s };
    return null;
  }

  /** Sideways offset expected `d` metres further on, part way through changing lane. */
  private drift(v: Vehicle, d: number): number {
    const target = v.passing ? v.lane.pass : 0;
    const slide = Math.max(0, d - v.hx) * 0.24;
    return v.lat + clamp(target - v.lat, -slide, slide);
  }

  /** Passes whatever is in the way when the other side is clear, then moves back in. */
  private pullOut(v: Vehicle, dt: number, player: Driver, eager: boolean): void {
    const { lane } = v;
    const left = Math.min(v.route[0]!.at, lane.length) - v.s;
    const oncoming = lane.kind === 'country' || lane.kind === 'pass' || lane.kind === 'avenue';
    if (!v.passing) {
      if (eager && lane.pass && !v.spec.big && left > (oncoming ? 70 : 50)) {
        const ahead = oncoming ? 60 + v.waiting * 2 : 26;
        if (
          this.clear(v, lane.pass, oncoming ? -9 : -26, Math.min(left, ahead), player) &&
          (!oncoming || !this.oncoming(v, 190))
        ) {
          v.passing = true;
        }
      }
    } else if (!lane.pass || this.clear(v, 0, -7 - v.hx, v.hx + 9, player)) v.passing = false;
    const target = v.passing ? lane.pass : 0;
    v.signal = Math.abs(target - v.lat) > 0.3 ? Math.sign(target - v.lat) : 0;
    const rate = Math.max(0.35, Math.min(1.5, v.v * 0.2)) * dt * 1.6;
    // Never sideways on the spot: it takes some rolling forward to change lane.
    if (v.v > 0.3) v.lat += clamp(target - v.lat, -rate, rate);
  }

  /** Whether anyone is coming the other way within `reach` metres. */
  private oncoming(v: Vehicle, reach: number): boolean {
    return this.vehicles.some((o) => {
      if (o === v || Math.abs(o.y - v.y) > 25) return false;
      const dx = o.x - v.x;
      const dz = o.z - v.z;
      const d = Math.hypot(dx, dz);
      // Closing in, or already close and facing this way.
      return d < reach && o.vx * dx + o.vz * dz < -0.3 * d * Math.max(o.v, 0.1) && o.lane !== v.lane;
    });
  }

  /** Whether a strip of road from `from` to `to` metres ahead, `lat` to the side, is empty. */
  private clear(v: Vehicle, lat: number, from: number, to: number, player: Driver): boolean {
    const p = this.back;
    for (let d = from; d <= to; d += 3) {
      if (v.s + d < 0 || v.s + d > v.lane.length) continue;
      v.lane.pose(v.s + d, lat, p);
      if (Math.abs(player.y - p.y) < 4 && Math.hypot(player.x - p.x, player.z - p.z) < v.hz + 1.9)
        return false;
      for (const o of this.vehicles) {
        if (o === v || Math.abs(o.y - p.y) > 4) continue;
        if (Math.hypot(o.x - p.x, o.z - p.z) < v.hz + o.hz + Math.max(0.5, o.hx * 0.5)) return false;
      }
    }
    return true;
  }
}
