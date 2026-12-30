import { cleanName } from '../net/protocol';
import { type StationId, STATIONS } from '../radio/score';
import { LIVE_IDS, type LiveId } from '../radio/stations';
import { HORNS, type HornId, type PaintId, PAINTS, type StickerId, STICKERS } from './garage';
import { SETTINGS, SPAWNS } from '../world/which';
import { CAR_IDS, type CarId } from '../vehicle/specs';
import { type Custom, sanitiseCustom, sanitiseTune, type Tune } from '../vehicle/tuning';

export const QUALITIES = ['auto', 'low', 'medium', 'high', 'ultra'] as const;
export type Quality = (typeof QUALITIES)[number];
export type Tier = Exclude<Quality, 'auto'>;

export { SPAWNS };

export const TRAFFIC = ['off', 'light', 'normal'] as const;

export const TIMES = ['morning', 'midday', 'afternoon', 'sunset', 'night'] as const;
export type TimeOfDay = (typeof TIMES)[number];

export const WEATHERS = ['clear', 'cloudy', 'fog', 'rain', 'storm', 'snow'] as const;
export type Weather = (typeof WEATHERS)[number];

export const STEERING = ['tilt', 'thumb'] as const;

export interface Settings {
  quality: Quality;
  volume: number;
  muted: boolean;
  /** What the car radio is tuned to, and how loud it is next to everything else. */
  radio: StationId | 'off';
  music: number;
  /**
   * The real station last listened to, and whether it is on. Only the first is kept: the internet is not
   * asked for anything until somebody turns it on, on every visit anew.
   */
  live: LiveId;
  onAir: boolean;
  units: 'kmh' | 'mph';
  blur: boolean;
  calm: boolean;
  /** Rumble in the controller. */
  vibration: boolean;
  map: boolean;
  /** Points for jumps, slides and near misses. */
  stunts: boolean;
  /** Perma drift: the car is always sideways. */
  drift: boolean;
  /** Whether knocks leave dents in the car and cost it power. */
  carDamage: boolean;
  /** Whether lamps, trees, fences and the like give way to it. */
  sceneryDamage: boolean;
  traffic: (typeof TRAFFIC)[number];
  /** On phones: turn the phone, or slide a knob. */
  steering: (typeof STEERING)[number];
  /** How eagerly tilting steers, 0.5 to 2. */
  tiltResponse: number;
  car: CarId;
  paint: PaintId;
  sticker: StickerId;
  horn: HornId;
  tuning: Record<CarId, Tune>;
  /** Numbers of one's own, for those who know the word for it, and whether that is known. */
  custom: Partial<Record<CarId, Custom>>;
  boris: boolean;
  spawn: (typeof SPAWNS)[number];
  time: TimeOfDay;
  weather: Weather;
  /** Whether others on the same map are met, where there is a relay, and what they are told to call one. */
  online: boolean;
  name: string;
}

// The game's first name. It stays, or everybody would lose what they have saved.

const each = <T>(of: (id: CarId) => T): Record<CarId, T> =>
  Object.fromEntries(CAR_IDS.map((id) => [id, of(id)])) as Record<CarId, T>;
const inside = (v: unknown, key: string): unknown =>
  typeof v === 'object' && v !== null ? (v as Record<string, unknown>)[key] : null;

export const defaults = (reducedMotion = false): Settings => ({
  quality: 'auto',
  volume: 0.7,
  muted: false,
  radio: 'sole',
  music: 0.6,
  live: LIVE_IDS[0]!,
  onAir: false,
  units: 'kmh',
  blur: true,
  calm: reducedMotion,
  vibration: true,
  map: true,
  stunts: true,
  drift: false,
  carDamage: false,
  sceneryDamage: false,
  traffic: 'normal',
  steering: 'tilt',
  tiltResponse: 1,
  car: 'rondine',
  paint: 'poppy',
  sticker: 'none',
  horn: 'plain',
  tuning: each(() => sanitiseTune(null)),
  custom: {},
  boris: false,
  spawn: 'city',
  time: 'afternoon',
  weather: 'clear',
  online: true,
  name: '',
});

/** Accepts anything and keeps only valid fields, so old or damaged saves can never break a start. */
export function sanitise(raw: unknown, base: Settings): Settings {
  const out = { ...base };
  if (typeof raw !== 'object' || raw === null) return out;
  const r = raw as Record<string, unknown>;
  const oneOf = <T>(v: unknown, list: readonly T[], fallback: T): T =>
    list.includes(v as T) ? (v as T) : fallback;
  const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
  out.quality = oneOf(r['quality'], QUALITIES, base.quality);
  out.radio = oneOf(r['radio'], ['off', ...STATIONS] as const, base.radio);
  out.live = oneOf(r['live'], LIVE_IDS, base.live);
  out.onAir = false;
  out.units = oneOf(r['units'], ['kmh', 'mph'] as const, base.units);
  out.car = oneOf(r['car'], CAR_IDS, base.car);
  const idOf = <T extends string>(v: unknown, list: readonly { id: T }[], fallback: T): T =>
    list.find((i) => i.id === v)?.id ?? fallback;
  out.paint = idOf<PaintId>(r['paint'], PAINTS, base.paint);
  out.sticker = idOf<StickerId>(r['sticker'], STICKERS, base.sticker);
  out.horn = idOf<HornId>(r['horn'], HORNS, base.horn);
  out.tuning = each((id) => sanitiseTune(inside(r['tuning'], id)));
  out.boris = bool(r['boris'], base.boris);
  out.custom = out.boris ? each((id) => sanitiseCustom(inside(r['custom'], id))) : {};
  out.spawn = oneOf(r['spawn'], SPAWNS, base.spawn);
  out.time = oneOf(r['time'], TIMES, base.time);
  out.weather = oneOf(r['weather'], WEATHERS, base.weather);
  out.traffic = oneOf(r['traffic'], TRAFFIC, base.traffic);
  out.steering = oneOf(r['steering'], STEERING, base.steering);
  out.muted = bool(r['muted'], base.muted);
  out.blur = bool(r['blur'], base.blur);
  out.calm = bool(r['calm'], base.calm);
  out.vibration = bool(r['vibration'], base.vibration);
  out.map = bool(r['map'], base.map);
  out.stunts = bool(r['stunts'], base.stunts);
  out.drift = bool(r['drift'], base.drift);
  out.carDamage = bool(r['carDamage'], base.carDamage);
  out.sceneryDamage = bool(r['sceneryDamage'], base.sceneryDamage);
  out.online = bool(r['online'], base.online);
  out.name = cleanName(r['name']) || base.name;
  const within = (v: unknown, low: number, high: number, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : fallback;
  out.volume = within(r['volume'], 0, 1, base.volume);
  out.music = within(r['music'], 0, 1, base.music);
  out.tiltResponse = within(r['tiltResponse'], 0.5, 2, base.tiltResponse);
  return out;
}

export function loadSettings(): Settings {
  const base = defaults(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  try {
    const text = localStorage.getItem(SETTINGS);
    return text ? sanitise(JSON.parse(text), base) : base;
  } catch {
    return base;
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS, JSON.stringify(s));
  } catch {
    // Storage may be full or blocked; settings then last for this visit only.
  }
}
