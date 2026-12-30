/** One race: who is in it, how far everybody has got, and who has won. */
import { clamp } from '../core/math';
import type { Car } from '../vehicle/car';
import { CAR_IDS, type CarId, CARS } from '../vehicle/specs';
import type { DrivingWorld, Pose } from '../world/world';
import type { Mover } from '../world/colliders';
import { CarMover, Rival, type Runner, type Temper } from './rival';
import { type Gate, LINE, type Track } from './track';

export type RaceEvent = 'count' | 'go' | 'gate' | 'finish' | 'missed' | 'wrong';

export interface Result {
  time: number;
  place: number;
}

const COUNT = 3;

/** From the back of the line-up to the front. */
const TEMPERS: readonly Temper[] = [
  { skill: 0.9, side: 0.6 },
  { skill: 0.95, side: -0.5 },
  { skill: 0.985, side: 0.1 },
];

/** Somebody whose driving is worked out elsewhere. */
export interface Foe {
  s: number;
  time: number | null;
  out: boolean;
}

/** A race between people: the others, and where of how many the player lines up. */
export interface Against {
  foes: readonly Foe[];
  slot: number;
  of: number;
}

/** Cars for the others: those most like the player's, but never the same one. */
export function fieldFor(player: CarId, size: number): CarId[] {
  const punch = (id: CarId): number => Math.log(CARS[id].spec.power / CARS[id].spec.mass);
  const own = punch(player);
  return CAR_IDS.filter((id) => id !== player)
    .sort((a, b) => Math.abs(punch(a) - own) - Math.abs(punch(b) - own))
    .slice(0, size);
}

export class Race implements Runner {
  readonly rivals: Rival[];
  /** What the player's car can run into. */
  readonly movers: Mover[];
  phase: 'count' | 'run' | 'over' = 'count';
  /** Seconds until the start; then since. */
  clock = COUNT;
  /** The gate to go through next. */
  next = 0;
  result: Result | null = null;
  s: number;
  lat: number;
  /** Everybody still has to get to the line. */
  held = false;
  /** Where in the line-up the player waits. */
  readonly slot: number;
  private readonly own: CarMover;
  private readonly worlds: DrivingWorld[];
  private events: RaceEvent[] = [];
  private astray = 0;
  private said = 0;

  constructor(
    readonly track: Track,
    private readonly car: Car,
    playing: CarId,
    world: DrivingWorld,
    rivals = 3,
    private readonly against: Against | null = null,
  ) {
    this.slot = against?.slot ?? rivals;
    this.held = against !== null;
    const tempers = TEMPERS.slice(-rivals);
    this.rivals = fieldFor(playing, rivals).map((id, i) => new Rival(id, track, tempers[i]!, car.spec));
    this.rivals.forEach((r, i) => r.line(rivals - 1 - i, world));
    this.movers = this.rivals.map((r) => r.mover);
    this.own = new CarMover(car);
    const all = [...this.movers, this.own];
    this.worlds = this.rivals.map((r) => ({
      ground: (x, y, z, out) => world.ground(x, y, z, out),
      colliders: world.colliders,
      movers: all.filter((m) => m !== r.mover),
    }));
    ({ s: this.s, lat: this.lat } = track.slot(this.slot, against?.of));
  }

  get grid(): Pose {
    return this.track.pose(this.s, this.lat);
  }

  get speed(): number {
    return this.car.speed;
  }

  get gate(): Gate | undefined {
    return this.track.gates[this.next];
  }

  /** Nobody else about: only the clock counts. */
  get trial(): boolean {
    return !this.rivals.length && !this.against;
  }

  /** How many started. */
  get size(): number {
    return 1 + this.rivals.length + (this.against?.foes.length ?? 0);
  }

  /** The player's place, 1 for the lead. */
  get place(): number {
    if (this.against) {
      const { result } = this;
      // Whose time was better may only be heard of a moment after the finish.
      const ahead = (f: Foe): boolean =>
        f.time !== null ? !result || f.time < result.time : !result && !f.out && f.s > this.s;
      return 1 + this.against.foes.filter(ahead).length;
    }
    if (this.result) return this.result.place;
    return 1 + this.rivals.filter((r) => r.time !== null || r.s > this.s).length;
  }

  /** The number of the lap being driven, from 1. */
  get lap(): number {
    const { laps } = this.track.course;
    return clamp(1 + Math.floor(((this.s - LINE) / this.track.distance) * laps), 1, laps);
  }

  /** What has happened since last asked. */
  take(): RaceEvent[] {
    const { events } = this;
    this.events = [];
    return events;
  }

  /** Somewhere on the track to put the car back, no further than it has honestly come. */
  recover(): Pose {
    const last = this.next ? this.track.gates[this.next - 1]!.s : LINE - 8;
    return this.track.pose(clamp(this.s, last, Math.max(last, (this.gate?.s ?? this.s) - 14)));
  }

  /** One fixed step of everybody else's race. */
  step(grip: number): void {
    if (this.phase === 'count') return;
    this.own.sync();
    this.rivals.forEach((r, i) => {
      r.grip = grip;
      const others: Runner[] = [this, ...this.rivals.filter((o) => o !== r)];
      const away = Math.hypot(r.car.x - this.car.x, r.car.z - this.car.z);
      r.step(this.worlds[i]!, others, r.s - this.s, away);
      if (r.time === null && r.s >= this.track.finish) r.time = this.clock;
    });
  }

  /** Once a frame, after the steps. */
  update(dt: number): void {
    if (this.held) return;
    if (this.phase === 'count') {
      const was = Math.ceil(this.clock);
      this.clock -= dt;
      if (this.clock > 0) {
        if (Math.ceil(this.clock) < was) this.events.push('count');
        return;
      }
      // Among people nobody is given a moment that the others do not have.
      this.clock = this.against ? -this.clock : 0;
      this.phase = 'run';
      this.events.push('go');
      return;
    }
    this.clock += dt;
    if (this.phase === 'over') return;
    this.follow(Math.min(dt, 0.1));
  }

  private follow(dt: number): void {
    const { car, track } = this;
    const gate = this.gate!;
    // Only what lies between the last gate and the next counts, so there is nothing in a short cut.
    const last = this.next ? track.gates[this.next - 1]!.s : 0;
    const reach = car.speed * dt + 40;
    const near = track.locate(
      car.x,
      car.z,
      Math.max(last - 20, this.s - reach),
      Math.min(gate.s + 60, this.s + reach),
    );
    this.lat = near.lat;
    const past = near.s - gate.s;
    // Far from the track there is no telling how far along it is.
    if (Math.abs(near.lat) < 60) this.s = Math.min(near.s, gate.s);
    if (Math.hypot(car.x - gate.x, car.z - gate.z) < gate.reach && Math.abs(car.y - gate.y) < 5) {
      this.next++;
      this.s = Math.max(this.s, gate.s - 1);
      this.events.push('gate');
      if (this.next === track.gates.length) {
        this.result = { time: this.clock, place: this.place };
        if (this.against) this.result.place = this.place;
        this.phase = 'over';
        this.events.push('finish');
      }
      return;
    }
    this.said -= dt;
    const here = track.at(near.s);
    const backwards = car.vx * Math.cos(here.yaw) + car.vz * Math.sin(here.yaw) < -4;
    this.astray = backwards ? this.astray + dt : 0;
    if (this.said > 0) return;
    if (past > 30) this.events.push('missed');
    else if (this.astray > 1.2) this.events.push('wrong');
    else return;
    this.said = 5;
  }
}

/** Minutes, seconds and tenths. */
export function clockText(seconds: number): string {
  const tenths = Math.floor(seconds * 10 + 1e-6);
  const m = Math.floor(tenths / 600);
  return `${m}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
}

export const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'] as const;
