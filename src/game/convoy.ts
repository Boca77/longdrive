/** The people driven with: their cars in this world, and where this one is in theirs. */
import { Group } from 'three';
import { clamp, smoothstep } from '../core/math';
import { Echo } from '../net/echo';
import { Link, type LinkEvents } from '../net/link';
import { DOING, type Look, type Player, type Report, type Sky } from '../net/protocol';
import { CarModel } from '../render/carModel';
import { CarMover } from '../race/rival';
import type { Mate } from '../ui/chart';
import { Car } from '../vehicle/car';
import { CAR_IDS, type CarId, CARS } from '../vehicle/specs';
import type { Mover } from '../world/colliders';
import { type GroundSample, type Pose, type World } from '../world/world';
import { Surface } from '../world/surfaces';
import { PAINTS } from './settings';
import type { Stuff } from './tyres';

/** Further than this from the camera nobody sees the wheels work. */
const FINE = 120;
/** Cars closer than this may be inside each other. */
const CLEAR = 6;
/** Metres between cars that are put down one behind the other. */
const SPACE = 8;

const paintOf = (look: Look): number => (PAINTS.find((p) => p.id === look.paint) ?? PAINTS[0]).hex;
const carOf = (look: Look): CarId => CAR_IDS.find((id) => id === look.car) ?? 'rondine';

export class Friend {
  readonly car = new Car();
  readonly mover = new CarMover(this.car);
  /** Drawn like a rival, which moves between two steps. This one is always just where it is. */
  readonly before = this.car;
  readonly echo = new Echo();
  readonly owed: Partial<Record<Stuff, number>>[] = [{}, {}, {}, {}];
  id: CarId = 'rondine';
  model!: CarModel;
  name = '';
  hex = 0;
  /** Whether it is on the road at all, and whether it can be bumped into. */
  here = false;
  solid = false;
  private clear = false;
  private readonly sample: GroundSample = { y: 0, surface: Surface.Asphalt };

  dress(look: Look): void {
    this.id = carOf(look);
    this.name = look.name;
    this.hex = paintOf(look);
    this.car.spec = CARS[this.id].spec;
  }

  /** Lets it be driven through until there is room between the two again. */
  unsettle(): void {
    this.clear = false;
    this.solid = false;
  }

  update(now: number, dt: number, me: Car, eye: { x: number; z: number }, world: World): void {
    const m = this.echo.at(now);
    this.here = m !== null && !(m.doing & DOING.away);
    if (!m || !this.here) {
      this.unsettle();
      return;
    }
    const { car } = this;
    const { x, y, z, yaw, pitch, roll, vx, vz, doing } = m;
    Object.assign(car, { x, y, z, yaw, pitch, roll, vx, vz, steerAngle: m.steer });
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    car.forward = vx * c + vz * s;
    car.lateral = -vx * s + vz * c;
    car.braking = (doing & DOING.braking) !== 0;
    car.reversing = (doing & DOING.reversing) !== 0;
    this.roll(dt, (doing & DOING.handbrake) !== 0, Math.hypot(x - eye.x, z - eye.z) < FINE ? world : null);

    // Someone in a menu, or whose line is down, can't get out of the way.
    const awake = !(doing & DOING.parked) && this.echo.fresh(now);
    if (!awake) this.unsettle();
    else if (Math.hypot(x - me.x, z - me.z) > CLEAR || Math.abs(y - me.y) > 3) this.clear = true;
    this.solid = awake && this.clear;
    this.mover.sync();
  }

  /** Works out from the ground here what its wheels must be doing. */
  private roll(dt: number, locked: boolean, world: World | null): void {
    const { car } = this;
    const { spec } = car;
    const c = Math.cos(car.yaw);
    const s = Math.sin(car.yaw);
    const slide = Math.abs(Math.atan2(car.lateral, Math.max(1.2, Math.abs(car.forward))));
    const moving = smoothstep(2.5, 7, car.speed);
    car.wheels.forEach((w, i) => {
      const held = locked && i >= 2;
      if (!held) w.spin += (car.forward / spec.wheelRadius) * dt;
      w.slip = Math.max(smoothstep(0.12, 0.34, slide), held ? 0.9 : 0) * moving;
      if (!world) return;
      const f = i < 2 ? spec.front : -spec.rear;
      const r = i % 2 ? spec.halfTrack : -spec.halfTrack;
      const mount = car.y + f * Math.sin(car.pitch) + r * Math.sin(car.roll);
      world.ground(car.x + c * f - s * r, mount, car.z + s * f + c * r, this.sample);
      const up = this.sample.y + spec.ride - mount;
      w.ground = this.sample.y;
      w.surface = this.sample.surface;
      w.grounded = up > -0.16;
      w.compression = clamp(up, -0.16, spec.travel);
    });
  }
}

export interface ConvoyEvents {
  changed(): void;
  arrived(name: string): unknown;
  left(name: string): unknown;
  sky(sky: Sky): void;
  ended(why: string): void;
}

export class Convoy {
  readonly group = new Group();
  readonly link: Link;
  /** Those who are on the road. */
  present: Friend[] = [];
  private readonly friends = new Map<number, Friend>();
  /** Cars that nobody drives any more, for the next one who comes in the same kind. */
  private readonly garage: CarModel[] = [];

  constructor(
    private readonly world: World,
    events: ConvoyEvents,
  ) {
    const link: LinkEvents = {
      changed: () => {
        this.muster();
        events.changed();
      },
      arrived: (p) => events.arrived(p.look.name),
      left: (p) => events.left(p.look.name),
      report: (id, at) => this.friends.get(id)?.echo.hear(at, performance.now()),
      sky: events.sky,
      ended: events.ended,
    };
    this.link = new Link(link);
  }

  /** Whether there is a drive, even if its line is down for the moment. */
  get on(): boolean {
    return this.link.state === 'on' || this.link.state === 'lost';
  }

  /** Everybody else in the drive, on the road or not. */
  get roster(): { id: number; name: string; here: boolean }[] {
    return [...this.friends].map(([id, f]) => ({ id, name: f.name, here: f.here }));
  }

  /** For the maps. */
  get mates(): Mate[] {
    return this.present.map(({ car: { x, z }, name, hex }) => ({ x, z, name, hex }));
  }

  friendsNear(
    from: { x: number; z: number },
    reach: number,
  ): { id: number; name: string; car: Car; away: number }[] {
    return [...this.friends]
      .map(([id, { name, car, here }]) => {
        const away = here ? Math.hypot(car.x - from.x, car.z - from.z) : Infinity;
        return { id, name, car, away };
      })
      .filter((f) => f.away < reach);
  }

  /** Brings the cars into line with the list of players. */
  private muster(): void {
    const { players } = this.link;
    for (const [id, f] of this.friends) if (!players.has(id)) this.scrap(id, f);
    for (const p of players.values()) this.fit(p);
  }

  private fit({ id, look }: Player): void {
    let f = this.friends.get(id);
    if (!f) this.friends.set(id, (f = new Friend()));
    f.dress(look);
    if (f.model?.id !== f.id) {
      this.park(f);
      const i = this.garage.findIndex((m) => m.id === f.id);
      f.model = i >= 0 ? this.garage.splice(i, 1)[0]! : new CarModel(f.id);
      f.model.root.visible = false;
      this.group.add(f.model.root);
    }
    f.model.setPaint(f.hex);
  }

  private park(f: Friend): void {
    if (!f.model) return;
    this.group.remove(f.model.root);
    this.garage.push(f.model);
  }

  private scrap(id: number, f: Friend): void {
    this.park(f);
    this.friends.delete(id);
    this.present = this.present.filter((o) => o !== f);
  }

  update(now: number, dt: number, me: Car, eye: { x: number; z: number }): void {
    if (!this.friends.size) return;
    const all = [...this.friends.values()];
    for (const f of all) {
      f.update(now, dt, me, eye, this.world);
      f.model.root.visible = f.here;
    }
    this.present = all.filter((f) => f.here);
  }

  get movers(): Mover[] {
    return this.present.filter((f) => f.solid).map((f) => f.mover);
  }

  /** The player's car has been put down somewhere, perhaps on top of somebody. */
  unsettle(): void {
    for (const f of this.friends.values()) f.unsettle();
  }

  /** The nearest place in a line behind `pose` where nobody stands yet. */
  slot(pose: Pose, from = 0): Pose {
    const { present, world } = this;
    for (let i = from; i < from + 12; i++) {
      const x = pose.x - Math.cos(pose.yaw) * SPACE * i;
      const z = pose.z - Math.sin(pose.yaw) * SPACE * i;
      const at = i ? world.recover(x, z, pose.yaw, pose.y) : pose;
      if (present.every(({ car: c }) => Math.hypot(c.x - at.x, c.z - at.z) > CLEAR)) return at;
    }
    return pose;
  }

  /** A place behind one of the others, or `null` if they are not on the road. */
  behind(id: number): Pose | null {
    const f = this.friends.get(id);
    if (!f?.here) return null;
    const { x, y, z, yaw } = f.car;
    return this.slot({ x, y, z, yaw }, 1);
  }
}

/** What there is to tell about the player's own car. */
export function reportOf(
  now: number,
  at: Omit<Pose, 'y'> & { y: number; pitch: number; roll: number; vx: number; vz: number },
  steer: number,
  doing: number,
): Report {
  const cm = (v: number): number => Math.round(v * 100) / 100;
  const fine = (v: number): number => Math.round(v * 1000) / 1000;
  return [
    Math.round(now),
    cm(at.x),
    cm(at.y),
    cm(at.z),
    fine(at.yaw),
    fine(at.pitch),
    fine(at.roll),
    cm(at.vx),
    cm(at.vz),
    fine(steer),
    doing,
  ];
}
