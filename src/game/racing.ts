/** Finding races and running them: start spots, the way there, the race itself and the records. */
import type { Lane } from '../life/lanes';
import { Router, trace } from '../life/routes';
import type { Beacon } from '../render/raceMarks';
import { type Course, COURSES, type CourseId } from '../race/courses';
import { Race, type Result } from '../race/race';
import { type Ghost, Haunt, loadGhost, Recorder, saveGhost, type Stance } from '../race/ghost';
import { improve, loadRecords, type Records, saveRecords } from '../race/records';
import { LINE, Track } from '../race/track';
import type { Overlay, Spot } from '../ui/chart';
import type { Car } from '../vehicle/car';
import type { CarId } from '../vehicle/specs';
import type { Vec2 } from '../world/district';
import type { DrivingWorld, Pose } from '../world/world';

/** Where on the track the spot is that a race is started from. */
const SPOT_AT = 12;
const SPOT_RADIUS = 16;
/** Metres between points of a line on the map. */
const DOTS = 9;
const SIGHT = 520;

/** Somewhere to be led to, and how near is near enough. */
export interface Goal extends Vec2 {
  r: number;
}

interface Start extends Vec2 {
  y: number;
  yaw: number;
}

export class Racing {
  readonly tracks: readonly Track[];
  readonly starts: readonly Start[];
  records: Records = loadRecords();
  race: Race | null = null;
  /** The race the map leads to, by number. */
  guided: number | null = null;
  /** The place the map leads to instead. */
  place: Goal | null = null;
  /** Workshops, for the map. */
  garages: readonly Goal[] = [];
  /** The race picked on the map. */
  picked: number | null = null;
  /** The start spot the car is on. */
  here: number | null = null;
  /** The best run there is to beat, while there is a race against the clock. */
  haunt: Haunt | null = null;
  readonly shade: Stance = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
  private recorder: Recorder | null = null;
  private readonly ghosts = new Map<number, Ghost | null>();
  private readonly router: Router;
  private readonly lines: Vec2[][];
  private way: Vec2[] = [];
  private wait = 0;
  private linger = 0;
  private over: Overlay = { way: [], track: [], gates: [], spots: [], rivals: [] };

  constructor(
    lanes: readonly Lane[],
    private readonly courses: readonly (Course & { id: CourseId })[] = COURSES,
  ) {
    this.router = new Router(lanes);
    this.tracks = courses.map((c) => new Track(c, this.router));
    this.starts = this.tracks.map((t) => t.at(SPOT_AT));
    this.lines = this.tracks.map((t) => {
      const n = Math.ceil((t.finish - LINE) / DOTS);
      return Array.from({ length: n + 1 }, (_, i) => t.at(LINE + ((t.finish - LINE) * i) / n));
    });
  }

  /** Where a car waits for the start. */
  startPose(i: number): Pose {
    return this.tracks[i]!.pose(SPOT_AT - 4);
  }

  /** Points of a race to fit on a map. */
  line(i: number): readonly Vec2[] {
    return this.lines[i]!;
  }

  guide(i: number | null, car: Car): void {
    this.guided = i;
    this.place = null;
    this.way = [];
    if (i !== null) this.findWay(car);
  }

  /** Leads to a place instead of a race. */
  guideTo(place: Goal, car: Car): void {
    this.guide(null, car);
    this.place = place;
    this.findWay(car);
  }

  private findWay(car: Car): void {
    const { place } = this;
    const from = { x: car.x, z: car.z, y: car.y, yaw: car.yaw };
    const legs = this.router.route([from, place ? { x: place.x, z: place.z } : this.starts[this.guided!]!]);
    this.way = legs ? trace(legs, 8) : place ? [from] : [];
    // The last bit may be off the road.
    if (place) this.way.push({ x: place.x, z: place.z });
    this.wait = 1.5;
  }

  begin(i: number, car: Car, id: CarId, world: DrivingWorld, rivals: number): Race {
    this.guide(null, car);
    this.here = null;
    this.recorder = new Recorder();
    const ghost = rivals ? null : this.ghostOf(i);
    this.haunt = ghost && new Haunt(ghost);
    return (this.race = new Race(this.tracks[i]!, car, id, world, rivals));
  }

  ghostOf(i: number): Ghost | null {
    let ghost = this.ghosts.get(i);
    if (ghost === undefined) {
      ghost = loadGhost(this.courses[i]!.id, this.tracks[i]!.distance);
      this.ghosts.set(i, ghost);
    }
    return ghost;
  }

  /** Once a frame while racing: takes notes, and moves the ghost along. */
  follow(car: Car): void {
    const { race, haunt } = this;
    if (!race) return;
    const clock = race.phase === 'count' ? 0 : race.clock;
    if (race.phase !== 'over') this.recorder?.update(clock, car);
    haunt?.pose(clock, this.shade);
  }

  /** Notes the time at a gate. Gives the seconds behind the ghost, less than none if ahead of it. */
  split(): number | null {
    const { race, recorder, haunt } = this;
    const clock = race!.result?.time ?? race!.clock;
    const n = recorder!.splits.push(clock);
    const then = haunt?.ghost.splits[n - 1];
    return then === undefined ? null : clock - then;
  }

  /** Keeps the run just finished if there has been no better one. Says what there was to beat. */
  keep(car: CarId): { beaten: boolean; before: number | null } {
    const race = this.race!;
    const i = this.tracks.indexOf(race.track);
    const { time } = race.result!;
    const before = this.ghostOf(i)?.time ?? null;
    if (before !== null && time >= before) return { beaten: false, before };
    const ghost = this.recorder!.finish(car, time, race.track.distance);
    this.ghosts.set(i, ghost);
    saveGhost(this.courses[i]!.id, ghost);
    return { beaten: true, before };
  }

  end(): void {
    this.race = this.haunt = this.recorder = null;
  }

  /** Notes a result. Returns whether it is the best time yet, and what the best is. */
  record(r: Result): { best: boolean; time: number } {
    const id = this.race!.track.course.id as CourseId;
    const next = improve(this.records, id, r);
    this.records = next.records;
    saveRecords(next.records);
    return { best: next.best, time: next.records[id]!.time };
  }

  resultOf(i: number): Result | undefined {
    return this.records[this.courses[i]!.id];
  }

  /** Once a frame while driving. Says so when the way has been followed to its end. */
  update(dt: number, car: Car): 'arrived' | 'there' | null {
    if (this.race) {
      this.here = null;
      return null;
    }
    const on = this.starts.findIndex(
      (s) => Math.hypot(s.x - car.x, s.z - car.z) < SPOT_RADIUS && Math.abs(s.y - car.y) < 5,
    );
    if (on >= 0) {
      this.here = on;
      this.linger = 1.6;
    } else if ((this.linger -= dt) <= 0) this.here = null;
    const { place } = this;
    if (this.guided === null && !place) return null;
    if (place ? Math.hypot(place.x - car.x, place.z - car.z) < place.r : this.guided === on) {
      this.guide(null, car);
      return place ? 'there' : 'arrived';
    }
    this.wait -= dt;
    // Forget what has been driven, and think again once the driver has turned off.
    let near = 0;
    let least = Infinity;
    for (let i = 0; i < Math.min(this.way.length, 50); i++) {
      const d = Math.hypot(this.way[i]!.x - car.x, this.way[i]!.z - car.z);
      if (d < least) [near, least] = [i, d];
    }
    if (near > 0) this.way.splice(0, near);
    if (least > 38 && this.wait <= 0) this.findWay(car);
    return null;
  }

  private spots(on: number | null): Spot[] {
    return this.starts.map((s, i) => ({ x: s.x, z: s.z, on: i === on, place: this.resultOf(i)?.place }));
  }

  private garageSpots(): (Vec2 & { on: boolean })[] {
    return this.garages.map((g) => ({ x: g.x, z: g.z, on: g === this.place }));
  }

  /** For the small map: only what is near. */
  nearby(): Overlay {
    const { race, over } = this;
    if (race) {
      const line = this.lines[this.tracks.indexOf(race.track)]!;
      const from = Math.max(0, Math.floor((race.s - LINE) / DOTS) - 6);
      over.way = [];
      over.spots = [];
      over.garages = [];
      over.track = race.phase === 'over' ? [] : line.slice(from, from + 75);
      const { gates } = race.track;
      over.gates = gates
        .slice(race.next, race.next + 3)
        .map((g, i) => ({ x: g.x, z: g.z, last: race.next + i === gates.length - 1 }));
      over.rivals = this.haunt ? [this.shade] : race.rivals.map((r) => r.car);
      return over;
    }
    this.over = {
      way: this.way.slice(0, 110),
      track: [],
      gates: [],
      spots: this.spots(this.guided),
      rivals: [],
      garages: this.garageSpots(),
    };
    return this.over;
  }

  /** For the big map: everything. */
  everything(): Overlay {
    const { race } = this;
    const shown = race ? this.tracks.indexOf(race.track) : this.picked;
    const end = shown === null ? null : this.tracks[shown]!.gates.at(-1)!;
    return {
      way: race ? [] : this.way,
      track: shown === null ? [] : this.lines[shown]!,
      gates: end ? [{ x: end.x, z: end.z, last: true }] : [],
      spots: race ? [] : this.spots(this.picked ?? this.guided),
      rivals: race ? race.rivals.map((r) => r.car) : [],
      garages: race ? [] : this.garageSpots(),
    };
  }

  /** Columns of light worth drawing, nearest first. */
  beacons(x: number, z: number): Beacon[] {
    const { race } = this;
    if (race) {
      if (race.phase === 'over') return [];
      const { gates } = race.track;
      return gates.slice(race.next, race.next + 2).map((g, i) => ({
        x: g.x,
        y: g.y,
        z: g.z,
        radius: g.reach - 7,
        kind: race.next + i === gates.length - 1 ? 'finish' : i ? 'later' : 'next',
        yaw: race.track.at(g.s + 26).yaw,
      }));
    }
    return this.starts
      .map((s) => ({ s, d: Math.hypot(s.x - x, s.z - z) }))
      .filter(({ d }) => d < SIGHT)
      .sort((a, b) => a.d - b.d)
      .slice(0, 3)
      .map(({ s }) => ({ x: s.x, y: s.y, z: s.z, radius: 4.6, kind: 'spot', yaw: s.yaw }));
  }
}
