/** Tells a driver where to turn: the corners along a way, and how far off the next one is. */
import { angleDelta } from '../core/math';
import type { LanePose } from './lanes';
import type { Leg, PathPoint } from './routes';

/** Which way an arrow points. */
export type Bearing = 'left' | 'right' | 'soft-left' | 'soft-right' | 'back' | 'on' | 'there';

/** A place where one has to turn off. */
export interface Corner {
  bearing: Bearing;
  /** The street one comes into, if it has a name. */
  name: string;
  /** Metres to go from there to the end of the way. */
  left: number;
}

/** What to tell the driver right now. */
export interface Advice {
  bearing: Bearing;
  name: string;
  /** Metres to where it is to be done, and to the end. */
  away: number;
  left: number;
}

/** Less than this is only a bend, and more than the other a real turn (radians). */
const [SOFT, SHARP, ABOUT] = [0.5, 0.95, 2.6];
/** Corners so close together are taken as one, as where a boulevard with two carriageways is crossed. */
const CLOSE = 26;
/** Nobody needs to be told of a turn earlier than this. */
export const SOON = 900;

export function bearingOf(turn: number): Bearing {
  const much = Math.abs(turn);
  if (much < SOFT) return 'on';
  if (much > ABOUT) return 'back';
  if (much < SHARP) return turn < 0 ? 'soft-left' : 'soft-right';
  return turn < 0 ? 'left' : 'right';
}

/** Metres to go from each point of a line to its end. */
export function toGo(line: readonly { x: number; z: number }[]): number[] {
  const out = new Array<number>(line.length).fill(0);
  for (let i = line.length - 2; i >= 0; i--)
    out[i] = out[i + 1]! + Math.hypot(line[i + 1]!.x - line[i]!.x, line[i + 1]!.z - line[i]!.z);
  return out;
}

/** All corners along the legs of a way. `path` is the line drawn along them, with what `toGo` says of it. */
export function cornersOf(
  legs: readonly Leg[],
  path: readonly PathPoint[],
  left: readonly number[],
): Corner[] {
  const real = legs.filter((l) => l.lane.kind !== 'turn');
  const pose = (leg: Leg, s: number): LanePose => leg.lane.pose(s, 0, { x: 0, y: 0, z: 0, yaw: 0 });
  const found: { from: number; to: number; name: string; left: number }[] = [];
  let at = 0;
  for (let i = 0; i + 1 < real.length; i++) {
    const [a, b] = [real[i]!, real[i + 1]!];
    if (a.lane === b.lane && b.from >= a.to) continue;
    const [p, q] = [pose(a, a.to), pose(b, b.from)];
    // The point of the line nearest to where the turn begins, a little further on than the last.
    let least = Infinity;
    for (let k = at, seen = 0; k < path.length && seen < 60; k++) {
      const d = Math.hypot(path[k]!.x - p.x, path[k]!.z - p.z);
      if (d < least) [least, at, seen] = [d, k, 0];
      else seen++;
    }
    const last = found.at(-1);
    const to = left[at] ?? 0;
    const turn = angleDelta(p.yaw, q.yaw);
    if (Math.abs(turn) < 0.2) continue;
    if (last && last.left - to < CLOSE && !opposite(angleDelta(last.from, last.to), turn)) {
      [last.to, last.name] = [q.yaw, b.lane.name];
    } else found.push({ from: p.yaw, to: q.yaw, name: b.lane.name, left: to });
  }
  return found
    .map((f) => ({ bearing: bearingOf(angleDelta(f.from, f.to)), name: f.name, left: f.left }))
    .filter((c) => c.bearing !== 'on');
}

/** One real turn to the left and one to the right are two turns, however close. */
const opposite = (a: number, b: number): boolean => a * b < 0 && Math.min(Math.abs(a), Math.abs(b)) > SOFT;

/** What to say with so many metres to go. Corners already passed are dropped from the list. */
export function advise(corners: Corner[], left: number, goal: string): Advice {
  while (corners.length && corners[0]!.left > left + 4) corners.shift();
  const next = corners[0];
  if (!next) return { bearing: left < SOON ? 'there' : 'on', name: goal, away: left, left };
  const away = Math.max(0, left - next.left);
  return away > SOON
    ? { bearing: 'on', name: '', away, left }
    : { bearing: next.bearing, name: next.name, away, left };
}
