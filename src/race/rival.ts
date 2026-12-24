/** Somebody to race against: a real car, driven along the track by somebody with an eye for gaps. */
import { angleDelta, clamp, clamp01, damp, lerp } from '../core/math';
import { Car, type CarInput, FIXED_DT } from '../vehicle/car';
import { type CarId, CARS, type CarSpec } from '../vehicle/specs';
import type { Knock } from '../vehicle/tumble';
import type { Mover } from '../world/colliders';
import type { DrivingWorld } from '../world/world';
import type { Track } from './track';

/** Lets a car be bumped into by other cars. */
export class CarMover implements Mover {
  x = 0;
  z = 0;
  hx = 0;
  hz = 0;
  cos = 1;
  sin = 0;
  y0 = 0;
  y1 = 0;
  solid = false;
  vx = 0;
  vz = 0;
  mass = 1;

  constructor(private readonly car: Car) {
    this.sync();
  }

  sync(): void {
    const { car } = this;
    const { spec } = car;
    this.x = car.x;
    this.z = car.z;
    this.hx = Math.max(...spec.collisionOffsets) + spec.collisionRadius * 0.85;
    this.hz = spec.collisionRadius;
    this.cos = Math.cos(car.yaw);
    this.sin = Math.sin(car.yaw);
    this.y0 = car.y - spec.ride;
    this.y1 = this.y0 + 1.4;
    this.vx = car.vx;
    this.vz = car.vz;
    this.mass = spec.mass;
  }

  struck(jx: number, jz: number, x: number, z: number): void {
    this.car.push(jx, jz, x, z);
    this.vx = this.car.vx;
    this.vz = this.car.vz;
  }
}

/** What a driver can see of the others. */
export interface Runner {
  /** Metres along the track, and to the right of its line. */
  s: number;
  lat: number;
  speed: number;
}

/** A car of one kind that goes about as well as another, so that every car gets a fair race. */
export function matched(id: CarId, to: CarSpec): CarSpec {
  const own = CARS[id].spec;
  const pull = Math.max(own.maxDriveForce / own.mass, to.maxDriveForce / to.mass);
  return {
    ...own,
    power: (to.power / to.mass) * own.mass,
    maxDriveForce: Math.min(pull, 9) * own.mass,
    dragArea: (to.dragArea / to.mass) * own.mass,
    // Beyond this they would need the supercar's grip as well.
    topSpeed: Math.min(to.topSpeed, 70),
    gripFront: Math.max(own.gripFront, to.gripFront * 0.92),
    gripRear: Math.max(own.gripRear, to.gripRear * 0.94, own.gripFront),
    stability: 1,
  };
}

/** Beyond this the driving is only sketched. */
const FAR = 190;
/** Seconds between decisions. */
const THINK = 1 / 30;
const BRAKES = 6.5;

export interface Temper {
  /** Share of what the car could do in a corner and on a straight. */
  skill: number;
  /** Where on the road it likes to be: -1 far left, 1 far right. */
  side: number;
}

export class Rival implements Runner {
  readonly car: Car;
  readonly mover: CarMover;
  /** Pose one step ago, for drawing in between. */
  readonly before = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
  s = 0;
  lat = 0;
  /** The hardest knock since last looked at, and where it was. */
  hit = 0;
  readonly knock: Knock = { f: 0, r: 0, h: 0, nf: 0, nr: 0, nh: 0 };
  /** Seconds it took, once it is through. */
  time: number | null = null;
  /** 0..1 grip left by the weather. */
  grip = 1;
  private want = 0;
  private aim = 0;
  private think = 0;
  private stuck = 0;
  private sketched = false;
  private readonly input: CarInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };

  constructor(
    readonly id: CarId,
    readonly track: Track,
    private readonly temper: Temper,
    like: CarSpec,
  ) {
    this.car = new Car(matched(id, like));
    this.mover = new CarMover(this.car);
  }

  get speed(): number {
    return this.car.speed;
  }

  line(slot: number, world: DrivingWorld): void {
    const { s, lat } = this.track.slot(slot);
    this.car.place(this.track.pose(s, lat), world);
    this.s = s;
    this.lat = this.want = this.aim = lat;
    this.remember();
    this.mover.sync();
  }

  private remember(): void {
    const { x, y, z, yaw, pitch, roll } = this.car;
    Object.assign(this.before, { x, y, z, yaw, pitch, roll });
  }

  /**
   * One fixed step. `lead` is how far it is ahead of the player, who is `away` metres off;
   * `others` are all the cars it has to mind.
   */
  step(world: DrivingWorld, others: readonly Runner[], lead: number, away: number): void {
    this.remember();
    // Nobody sees how a car gets round a corner on the other side of the hill.
    if (away > (this.sketched ? FAR - 30 : FAR) && !this.car.tumbling) {
      this.sketch(lead);
      return;
    }
    if (this.sketched) this.resume(world);
    this.think -= FIXED_DT;
    if (this.think <= 0) {
      this.think += THINK;
      this.decide(others, lead);
      if (this.stuck > 2.5) this.resume(world);
    }
    this.car.traction = this.grip;
    this.car.step(this.input, world);
    const hit = this.car.takeImpact();
    if (hit > this.hit) {
      this.hit = hit;
      Object.assign(this.knock, this.car.knock);
    }
    this.mover.sync();
  }

  /** How hard it tries: a little less when well ahead, a little more when left behind. */
  private pace(lead: number): number {
    return this.temper.skill * clamp(1 - lead / 700, 0.84, 1.07);
  }

  /** The highest speed from which everything ahead can still be taken. */
  private limit(pace: number): number {
    const { track, car } = this;
    const side = 7.4 * this.grip * pace * pace;
    let v = car.spec.topSpeed * Math.min(1, pace);
    const reach = Math.min(60, 4 + Math.ceil(car.speed ** 2 / (2 * BRAKES * track.step)));
    const from = Math.floor(this.s / track.step);
    for (let k = 0; k <= reach; k++) {
      const i = from + k;
      const bend = i < track.n ? track.bend[i]! : 1;
      const there = bend > 1e-4 ? side / bend : Infinity;
      v = Math.min(v, Math.sqrt(there + 2 * BRAKES * this.grip * Math.max(0, k - 1) * track.step));
    }
    return v;
  }

  private decide(others: readonly Runner[], lead: number): void {
    const { car, track, input, temper } = this;
    const near = track.locate(car.x, car.z, this.s - 15, this.s + 30);
    this.s = near.s;
    this.lat = near.lat;
    const pace = this.pace(lead);
    let v = this.limit(pace);
    const here = track.at(this.s + 4 + car.speed * 0.5);
    let want = lerp(-here.left, here.right, clamp01(0.5 + temper.side / 2));

    // Whoever is in the way is passed where there is room, and followed where there is not.
    for (const o of others) {
      const gap = o.s - this.s;
      if (gap < -4 || gap > 9 + Math.max(0, car.speed - o.speed) * 2.2) continue;
      if (Math.abs(o.lat - this.lat) > 2.3 && Math.abs(o.lat - want) > 2.3) continue;
      const free = [o.lat - 2.7, o.lat + 2.7].filter((l) => l >= -here.left - 0.2 && l <= here.right + 0.2);
      if (free.length) {
        want = free.reduce((a, b) => (Math.abs(b - this.lat) < Math.abs(a - this.lat) ? b : a));
      }
      const beside = Math.abs(o.lat - this.lat) > 2;
      if (gap > 0 && !beside) v = Math.min(v, Math.max(0, o.speed + (gap - 7.5) * 0.7));
    }
    if (this.time !== null) {
      // Pulls over and stops to watch the others come in.
      v = Math.min(v, Math.sqrt(Math.max(0, track.length - 8 - this.s) * 4));
      want = here.right;
    }
    this.want = want;
    const slide = THINK * (0.8 + Math.min(3, car.speed * 0.16));
    this.aim += clamp(this.want - this.aim, -slide, slide);

    const look = 5 + car.speed * 0.4;
    const to = track.pose(this.s + look, this.aim);
    const error = angleDelta(car.yaw, Math.atan2(to.z - car.z, to.x - car.x));
    // The wheel turns the car ever less as it goes faster.
    input.steer = clamp(error * (3 + 4 * clamp01((car.speed - 20) / 45)), -1, 1);
    const over = car.speed - v;
    input.throttle = clamp(-over * 0.5, 0, 1) * clamp(1.05 - Math.abs(car.driftAngle) * 1.6, 0.2, 1);
    input.brake = over > 0.6 ? clamp(over * 0.3, 0, 1) : 0;
    const lost = Math.abs(near.lat) > 14 || Math.abs(error) > 1.8 || (car.speed < 1.2 && v > 4);
    this.stuck = lost ? this.stuck + THINK : 0;
  }

  /** Runs along the line without any physics. */
  private sketch(lead: number): void {
    const { car, track } = this;
    this.sketched = true;
    const top = this.time === null ? this.limit(this.pace(lead)) : 0;
    const { power, mass, maxDriveForce, dragArea } = car.spec;
    const v = car.speed;
    const push = (Math.min(maxDriveForce, power / Math.max(v, 4)) * 0.8 - dragArea * v * v) / mass;
    const next = v < top ? Math.min(top, v + push * FIXED_DT) : Math.max(top, v - BRAKES * FIXED_DT);
    this.s = Math.min(track.length - 6, this.s + next * FIXED_DT);
    this.lat = this.aim = damp(this.lat, 0, 1, FIXED_DT);
    const p = track.pose(this.s, this.lat);
    car.x = p.x;
    car.z = p.z;
    car.y = p.y - 1 + car.spec.ride;
    car.yaw = p.yaw;
    car.vx = Math.cos(p.yaw) * next;
    car.vz = Math.sin(p.yaw) * next;
    this.mover.sync();
  }

  /** Puts it back on its wheels, at the speed it was doing. */
  private resume(world: DrivingWorld): void {
    const { car, track } = this;
    const v = this.sketched ? car.speed : 5;
    const p = track.pose(this.s, clamp(this.lat, -0.5, 0.5));
    car.place(p, world);
    car.vx = Math.cos(p.yaw) * v;
    car.vz = Math.sin(p.yaw) * v;
    car.forward = v;
    this.aim = this.lat = clamp(this.lat, -0.5, 0.5);
    this.sketched = false;
    this.stuck = 0;
    this.remember();
    this.mover.sync();
  }
}
