/** What the game and the relay (`server/relay.ts`) say to each other. Neither page nor renderer in here. */
import { angleDelta, clamp } from '../core/math';
import { PAINTS, STICKERS, type PaintId, type StickerId } from '../game/garage';
import { COURSES, SAN_FRANCISCO_COURSES, SKOPJE_COURSES } from '../race/courses';
import { CAR_IDS, type CarId } from '../vehicle/specs';
import { MAPS, type MapId } from '../world/which';

/** Goes up when an old game and a new relay would not understand each other. */
export const VERSION = 2;
/** Notes that each game sends a second, and rounds that the relay makes. */
export const RATE = 10;
/** Bytes in a note about where a car is. */
export const NOTE = 28;
export const NAME_LENGTH = 16;
/** As many as find room on the line. */
export const MOST_RACING = 8;

/** Why the relay hangs up. Above 4000 is ours to give a meaning. */
export const FULL = 4001;
export const OUTDATED = 4002;
export const IDLE = 4003;
export const REFUSED = 4004;

/** What somebody looks like. */
export interface Look {
  name: string;
  car: CarId;
  paint: PaintId;
  sticker: StickerId;
}

export interface Hello extends Look {
  v: number;
  map: MapId;
}

export type Said =
  | ({ t: 'hello' } & Hello)
  /** Another car, or other paint. */
  | ({ t: 'look' } & Look)
  | { t: 'horn' }
  /** Wants to run this race against others, or joins those who do. */
  | { t: 'meet'; race: string }
  /** Has waited long enough for others. Only whoever asked first may say so. */
  | { t: 'start' }
  /** Stands on the line. */
  | { t: 'ready' }
  /** Has gone through a gate, and which is next. */
  | { t: 'gate'; n: number }
  | { t: 'done'; time: number }
  /** Has had enough, or does not want to race after all. */
  | { t: 'quit' };

/** A race that some want to run, and who: whoever asked for it first. */
export interface MeetEntry {
  race: string;
  ids: number[];
}

export type Heard =
  | { t: 'welcome'; id: number }
  | ({ t: 'driver'; id: number } & Look)
  | { t: 'gone'; id: number }
  | { t: 'horn'; id: number }
  /** All races on this map that can be joined just now. */
  | { t: 'meets'; meets: MeetEntry[] }
  /** To the line, in this order. */
  | { t: 'grid'; race: string; ids: number[] }
  /** Everybody is there: three, two, one. */
  | { t: 'go' }
  | { t: 'gate'; id: number; n: number }
  | { t: 'done'; id: number; time: number }
  | { t: 'out'; id: number };

const RACES: Record<MapId, readonly string[]> = {
  riviera: COURSES.map((c) => c.id),
  skopje: SKOPJE_COURSES.map((c) => c.id),
  'san-francisco': SAN_FRANCISCO_COURSES.map((c) => c.id),
};
export const racesOf = (map: MapId): readonly string[] => RACES[map];

export const BRAKING = 1;
export const REVERSING = 2;
/** In a menu, so its car only stands there. */
export const AWAY = 4;

/** Where a car is and what it is doing. */
export interface Note {
  id: number;
  flags: number;
  /** When it was so, in milliseconds by the clock of whoever sent it, starting over every 65536. */
  at: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  vx: number;
  vz: number;
  steer: number;
}

const CM = 100;
const TURN = 32_000 / Math.PI;
const turns = (a: number): number => Math.round(angleDelta(0, a) * TURN);
const short = (v: number): number => clamp(Math.round(v), -32_768, 32_767);
/** Farther than any map goes, in centimetres. */
const EDGE = 100_000 * CM;
const long = (v: number): number => clamp(Math.round(v * CM), -EDGE, EDGE);

export function writeNote(view: DataView, at: number, n: Note): void {
  view.setUint16(at, n.id, true);
  view.setUint8(at + 2, n.flags);
  view.setInt8(at + 3, clamp(Math.round(n.steer * 100), -127, 127));
  view.setInt32(at + 4, long(n.x), true);
  view.setInt32(at + 8, long(n.y), true);
  view.setInt32(at + 12, long(n.z), true);
  view.setInt16(at + 16, turns(n.yaw), true);
  view.setInt16(at + 18, turns(n.pitch), true);
  view.setInt16(at + 20, turns(n.roll), true);
  view.setInt16(at + 22, short(n.vx * CM), true);
  view.setInt16(at + 24, short(n.vz * CM), true);
  view.setUint16(at + 26, n.at & 0xffff, true);
}

export function readNote(view: DataView, at: number): Note {
  return {
    id: view.getUint16(at, true),
    flags: view.getUint8(at + 2),
    steer: view.getInt8(at + 3) / 100,
    x: view.getInt32(at + 4, true) / CM,
    y: view.getInt32(at + 8, true) / CM,
    z: view.getInt32(at + 12, true) / CM,
    yaw: view.getInt16(at + 16, true) / TURN,
    pitch: view.getInt16(at + 18, true) / TURN,
    roll: view.getInt16(at + 20, true) / TURN,
    vx: view.getInt16(at + 22, true) / CM,
    vz: view.getInt16(at + 24, true) / CM,
    at: view.getUint16(at + 26, true),
  };
}

/** A name that can be shown to anybody: one line, no odd characters, not too long. May come out empty. */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // Control characters, and those that are not seen or turn the text round.
  const plain = raw.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '');
  return [...plain.replace(/\s+/g, ' ').trim()].slice(0, NAME_LENGTH).join('').trim();
}

/** Accepts anything, and makes something of it that can be drawn. */
export function cleanLook(raw: Record<string, unknown>): Look {
  const { car, paint, sticker } = raw;
  return {
    name: cleanName(raw['name']) || 'Driver',
    car: CAR_IDS.includes(car as CarId) ? (car as CarId) : 'rondine',
    paint: PAINTS.find((p) => p.id === paint)?.id ?? 'poppy',
    sticker: STICKERS.find((s) => s.id === sticker)?.id ?? 'none',
  };
}

/** What a game said, or nothing if it makes no sense. */
export function understand(text: string): Said | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r['t'] === 'horn') return { t: 'horn' };
  if (r['t'] === 'start' || r['t'] === 'ready' || r['t'] === 'quit') return { t: r['t'] };
  if (r['t'] === 'meet') return typeof r['race'] === 'string' ? { t: 'meet', race: r['race'] } : null;
  if (r['t'] === 'gate') {
    const n = r['n'];
    return Number.isInteger(n) && (n as number) >= 0 && (n as number) < 1000
      ? { t: 'gate', n: n as number }
      : null;
  }
  if (r['t'] === 'done') {
    const { time } = r;
    return typeof time === 'number' && Number.isFinite(time) ? { t: 'done', time } : null;
  }
  if (r['t'] === 'look') return { t: 'look', ...cleanLook(r) };
  if (r['t'] !== 'hello' || !MAPS.includes(r['map'] as MapId)) return null;
  return { t: 'hello', v: Number(r['v']), map: r['map'] as MapId, ...cleanLook(r) };
}
