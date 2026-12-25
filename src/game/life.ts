/** Keeps the living world going: traffic, people, animals, boats, smoke, the red biplane and the airliner. */
import { type Camera, Frustum, Group, Matrix4, Sphere } from 'three';
import { clamp, clamp01, hash2, Rng, smoothstep } from '../core/math';
import { Animals } from '../life/animals';
import { dressUp, type Outfit, People } from '../life/people';
import { type Driver, Traffic, type Vehicle } from '../life/traffic';
import { BeastModels } from '../render/props/beasts';
import { Airliner } from '../render/props/airliner';
import { Airship } from '../render/props/airship';
import { Biplane } from '../render/props/biplane';
import { Fireworks } from '../render/props/fireworks';
import { FolkModels } from '../render/props/folk';
import { Fleet } from '../render/props/seascape';
import { createSmoke, type Plume } from '../render/props/smoke';
import { vehicleMatrix, VehicleModels } from '../render/props/vehicles';
import { CENTRE, OBELISK } from '../world/city';
import { CAMP, chaletPlan, toWorld } from '../world/landmarks';
import type { World } from '../world/world';
import type { Settings } from './settings';

/** One-off noises, heard from where they happen. */
export interface Call {
  kind: 'horn' | 'bark' | 'cheer' | 'yelp' | 'bang';
  /** 0..1, already allowing for distance. */
  volume: number;
  /** -1 left .. 1 right. */
  pan: number;
  size: number;
}

/** The vehicle heard above the others, and how lively the street is. */
export interface Murmur {
  passing: number;
  passingPitch: number;
  passingPan: number;
  crowd: number;
  /** The nearest street musician: how loud, on which side, and what they play. */
  music: number;
  musicPan: number;
  tune: number;
}

/** Something with a life of its own that takes no notice of anybody. */
interface Extra {
  group: Group;
  update(dt: number): void;
}

/** Who and what there is on a map. */
export interface Cast {
  traffic: Traffic;
  people: People;
  animals: Animals;
  plumes: readonly Plume[];
  /** Where the fireworks go up at night. */
  shows: { x: number; y: number; z: number }[];
  /** High up, and further down. */
  above: readonly Extra[];
  below: readonly Extra[];
}

/** Everybody on the first map there was. */
function rivieraCast(world: World): Cast {
  const traffic = new Traffic(world);
  const people = new People(world);
  const animals = new Animals(world, people);
  const plumes: Plume[] = [];
  for (const p of world.sites.of('camp')) {
    const w = toWorld(p, CAMP.fire.x, CAMP.fire.z);
    plumes.push({ x: w.x, y: world.terrain.height(w.x, w.z) + 0.5, z: w.z, size: 1.2 });
  }
  for (const [i, p] of world.sites.of('chalet').entries()) {
    const { chimney } = chaletPlan(p.seed);
    if (i % 2 === 0)
      plumes.push({ ...toWorld(p, chimney.x, chimney.z), y: p.y + chimney.y + 0.2, size: 1.1 });
  }
  // Steam from under the streets of the centre.
  for (const s of CENTRE.streets) {
    for (let t = -300, i = 0; t < 300; t += 97, i++) {
      const w = s.axis === 'u' ? CENTRE.spot(s.at + s.half - 0.5, t) : CENTRE.spot(t, s.at - s.half + 0.5);
      if (hash2(s.at, i, 7) < 0.3 && CENTRE.distance(w.x, w.z, { u: 0, v: 0 }) < -20) {
        plumes.push({ x: w.x, y: w.y + 0.05, z: w.z, size: 0.62 });
      }
    }
  }
  const beach = world.spawn('coast');
  const plaza = CENTRE.spot(OBELISK.u, OBELISK.v);
  return {
    traffic,
    people,
    animals,
    plumes,
    shows: [
      { x: plaza.x, y: plaza.y + 150, z: plaza.z },
      { x: beach.x, y: 95, z: beach.z + 230 },
    ],
    above: [new Airship(), new Airliner()],
    below: [new Fleet(), new Biplane()],
  };
}

export class Life {
  readonly group = new Group();
  readonly traffic: Traffic;
  readonly people: People;
  readonly animals: Animals;
  readonly murmur: Murmur = {
    passing: 0,
    passingPitch: 1,
    passingPan: 0,
    crowd: 0,
    music: 0,
    musicPan: 0,
    tune: 0,
  };
  readonly calls: Call[] = [];
  /** How far people and animals are drawn. */
  reach = 110;
  private readonly vehicles: VehicleModels;
  private readonly folk = new FolkModels();
  private readonly beasts: BeastModels;
  private readonly extras: readonly Extra[];
  private readonly fireworks: Fireworks;
  private readonly riders = new WeakMap<Vehicle, Outfit>();
  private readonly rng = new Rng(616);
  private readonly m = new Matrix4();
  private readonly frustum = new Frustum();
  private readonly ball = new Sphere();
  private tierLimit = 22;
  private share = 1;
  private closed = false;
  /** Cars in a race, to be heard going by. */
  racers: readonly (Driver & { speed: number })[] = [];

  constructor(world: World, cast = rivieraCast(world)) {
    this.traffic = cast.traffic;
    this.vehicles = new VehicleModels(this.traffic.kinds);
    this.people = cast.people;
    this.animals = cast.animals;
    this.beasts = new BeastModels(this.animals.all);
    this.fireworks = new Fireworks(cast.shows);
    this.extras = [...cast.below, ...cast.above];
    this.group.add(
      ...cast.above.map((e) => e.group),
      this.fireworks.points,
      this.vehicles.group,
      this.folk.group,
      this.beasts.group,
      ...cast.below.map((e) => e.group),
      createSmoke(cast.plumes),
    );
  }

  /** Lights a fire in every third house. */
  stoke(chimneys: readonly (readonly [number, number, number])[]): void {
    const lit = chimneys.filter((_, i) => i % 3 === 0);
    this.group.add(createSmoke(lit.map(([x, y, z]) => ({ x, y, z, size: 1 }))));
  }

  setDistances(limit: number, detail: number, reach: number): void {
    this.tierLimit = limit;
    this.vehicles.distance = detail;
    this.reach = Math.min(150, reach * 0.55);
    this.applyLimit();
  }

  setTraffic(amount: Settings['traffic'], player: Driver): void {
    const share = { off: 0, light: 0.45, normal: 1 }[amount];
    if (share === this.share) return;
    this.share = share;
    this.applyLimit();
    this.traffic.populate(player);
  }

  /** Keeps traffic off the roads for a race. It drifts back afterwards. */
  closeRoads(closed: boolean): void {
    this.closed = closed;
    this.applyLimit();
  }

  private applyLimit(): void {
    this.traffic.limit = this.closed ? 0 : Math.round(this.tierLimit * this.share);
    const { vehicles } = this.traffic;
    if (vehicles.length > this.traffic.limit) vehicles.length = this.traffic.limit;
  }

  /** The car has been put down somewhere: fill a new neighbourhood, or just make room. */
  arrive(player: Driver, afar: boolean): void {
    if (afar) this.traffic.populate(player);
    else this.traffic.makeWay(player.x, player.z, 16);
  }

  /**
   * `drift` is how sideways the car is, 0..1. With `calm`, only what takes part in the drive moves.
   * `dark` is 1 on a clear night.
   */
  update(dt: number, car: Driver, drift: number, calm: boolean, dark = 0): void {
    this.traffic.update(dt, car);
    this.people.update(
      dt,
      car,
      drift,
      this.traffic.vehicles.filter((v) => v.loose),
    );
    this.animals.update(dt, car);
    for (const e of this.extras) e.update(calm ? 0 : dt);
    this.fireworks.update(dt, calm ? 0 : dark, car.x, car.z);
    this.listen(car);
  }

  /** The player sounds the horn: people wave, drivers answer, and whatever grazes looks up and moves off. */
  hail(car: Driver): void {
    const off = (o: { x: number; z: number }): number => Math.hypot(o.x - car.x, o.z - car.z);
    let glad = 0;
    for (const p of this.people.near) {
      const d = off(p);
      if (d > 48 || p.fear > 0 || p.act === 'lie' || p.act === 'swim' || p.act === 'play') continue;
      if (p.phase % 1 < 0.75) p.wave = Math.max(p.wave, 1.6 + (p.phase % 1.4));
      if (d < 26 && p.phase % 1 < 0.3 && glad++ < 2) this.people.shouts.push({ x: p.x, z: p.z, glad: true });
    }
    this.traffic.vehicles
      .filter((v) => v.kind !== 'bicycle' && !v.loose && v.honk <= 0 && off(v) < 75)
      .sort((a, b) => off(a) - off(b))
      .slice(0, 2)
      .forEach((v, i) => (v.honk = 0.45 + i * 0.4 + this.rng.next() * 0.5));
    for (const a of this.animals.all) if (off(a) < 34) a.spook = Math.max(a.spook, 0.9 + (a.phase % 1));
  }

  /** Fireworks for the player, over a place not far ahead. */
  celebrate(car: Driver): void {
    this.fireworks.celebrate({
      x: car.x + Math.cos(car.yaw) * 190,
      y: car.y + 95,
      z: car.z + Math.sin(car.yaw) * 190,
    });
  }

  private listen(car: Driver): void {
    const { traffic, people, animals, murmur, calls } = this;
    const pan = (x: number, z: number): number => {
      const dx = x - car.x;
      const dz = z - car.z;
      return clamp((-dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw)) / (Math.hypot(dx, dz) + 4), -1, 1);
    };
    const near = (x: number, z: number, range: number): number =>
      clamp01(1 - Math.hypot(x - car.x, z - car.z) / range) ** 2;
    murmur.passing = 0;
    const passing = [
      ...traffic.vehicles
        .filter((v) => v.kind !== 'bicycle')
        .map((v) => ({
          v,
          speed: v.v,
          size: v.spec.big ? 1.5 : 1,
          tone: v.spec.big ? 0.62 : v.kind === 'scooter' ? 1.9 : 1,
        })),
      ...this.racers.map((v) => ({ v, speed: v.speed, size: 1.5, tone: 1.15 })),
    ];
    for (const { v, speed, size, tone } of passing) {
      const loud = near(v.x, v.z, 75) * (0.25 + 0.75 * smoothstep(0, 22, speed)) * size;
      if (loud <= murmur.passing) continue;
      murmur.passing = loud;
      murmur.passingPan = pan(v.x, v.z);
      const d = Math.hypot(v.x - car.x, v.z - car.z) || 1;
      const parting = ((v.x - car.x) * (v.vx - car.vx) + (v.z - car.z) * (v.vz - car.vz)) / d;
      murmur.passingPitch = tone * (1 - clamp(parting / 200, -0.3, 0.3));
      murmur.passingPitch *= 0.7 + 0.5 * smoothstep(0, 28, speed);
    }
    let crowd = 0;
    for (const p of people.near) if (p.act !== 'swim') crowd += near(p.x, p.z, 38);
    murmur.crowd = 1 - Math.exp(-crowd * 0.22);

    murmur.music = 0;
    for (const m of people.music) {
      const loud = near(m.x, m.z, 46);
      if (loud <= murmur.music) continue;
      Object.assign(murmur, { music: loud, musicPan: pan(m.x, m.z), tune: m.tune });
    }

    const call = (kind: Call['kind'], x: number, z: number, range: number, size = 0): void => {
      const volume = near(x, z, range);
      if (volume > 0.01 && calls.length < 6) calls.push({ kind, volume, pan: pan(x, z), size });
    };
    for (const h of traffic.honks) call('horn', h.x, h.z, 110, h.size);
    for (const b of animals.barks) call('bark', b.x, b.z, 70, b.size);
    let cheers = 0;
    for (const s of people.shouts) {
      if (s.glad && cheers++) continue;
      call(s.glad ? 'cheer' : 'yelp', s.x, s.z, s.glad ? 60 : 30, this.rng.next());
    }
    for (const b of this.fireworks.bangs) call('bang', b.x, b.z, 900, Math.hypot(b.x - car.x, b.z - car.z));
    this.fireworks.bangs.length = 0;
    traffic.honks.length = animals.barks.length = people.shouts.length = 0;
  }

  /** Lays out everything in view for drawing, with room for shadows falling into it. */
  draw(camera: Camera, time: number): void {
    const { folk, reach, frustum, ball } = this;
    const { x, z } = camera.position;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(
      this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    const seen = (o: { x: number; y: number; z: number }, r: number): boolean => {
      ball.center.set(o.x, o.y + 1, o.z);
      ball.radius = r;
      return frustum.intersectsSphere(ball);
    };
    this.vehicles.update(
      this.traffic.vehicles.filter((v) => seen(v, 11)),
      x,
      z,
      time,
      this.traffic.vehicles,
    );
    folk.begin();
    for (const v of this.traffic.vehicles) {
      const astride = v.kind === 'scooter' || v.kind === 'bicycle' || v.kind === 'tractor';
      if (!astride || Math.hypot(v.x - x, v.z - z) > reach * 1.6 || !seen(v, 5)) continue;
      let outfit = this.riders.get(v);
      if (!outfit) {
        outfit = dressUp(this.rng, v.kind === 'tractor' ? 'field' : 'rider');
        this.riders.set(v, outfit);
      }
      vehicleMatrix(v, this.m);
      if (v.kind === 'bicycle') folk.ride(this.m, outfit, -0.22, 0.98, v.rolled * 1.6);
      else
        folk.ride(
          this.m,
          outfit,
          v.kind === 'tractor' ? -0.72 : -0.3,
          v.kind === 'tractor' ? 1.2 : 0.88,
          null,
        );
    }
    for (const p of this.people.near) {
      if (Math.hypot(p.x - x, p.z - z) < reach && seen(p, 5)) folk.draw(p, time);
    }
    folk.end();
    this.beasts.update(
      this.animals.near.filter((a) => seen(a, 5)),
      time,
    );
  }
}
