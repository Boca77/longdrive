/** What can be changed under the bonnet and below it, and what that makes of a car. */
import { clamp } from '../core/math';
import { type CarId, CARS, type CarSpec } from './specs';

export const PARTS = {
  engine: ['standard', 'street', 'sport', 'race'],
  gearing: ['short', 'standard', 'long'],
  brakes: ['standard', 'sport', 'race'],
  tyres: ['standard', 'sport', 'slick', 'offroad'],
  ride: ['low', 'standard', 'high'],
} as const;
export type Part = keyof typeof PARTS;
export type Tune = { [P in Part]: (typeof PARTS)[P][number] };

export const STOCK: Tune = {
  engine: 'standard',
  gearing: 'standard',
  brakes: 'standard',
  tyres: 'standard',
  ride: 'standard',
};

const G = 9.81;

const ENGINE = { standard: 1, street: 1.13, sport: 1.28, race: 1.45 };
const GEARING = { short: 0.87, standard: 1, long: 1.13 };
const BRAKES = { standard: 1, sport: 1.12, race: 1.25 };
/** Grip on the road, and how much is gained or lost off it. */
const TYRES = { standard: [1, 0], sport: [1.06, -0.08], slick: [1.13, -0.4], offroad: [0.95, 0.4] } as const;
/** Metres the body is raised by. */
const RIDE = { low: -0.05, standard: 0, high: 0.09 };

/** How far up the bodywork sits, for show; a big wheel leaves more room. */
export const lift = (id: CarId, t: Tune): number => (RIDE[t.ride] * CARS[id].spec.wheelRadius) / 0.315;

/** The car as it leaves the workshop. Front and rear always get the same tyres, so it stays as well-behaved. */
export function tuned(id: CarId, t: Tune): CarSpec {
  const s = CARS[id].spec;
  const engine = ENGINE[t.engine];
  const gears = GEARING[t.gearing];
  const up = RIDE[t.ride];
  const [road, field] = TYRES[t.tyres];
  const grip = road * (1 - up * 0.2);
  const pull = (s.maxDriveForce * (1 + (engine - 1) * 0.55)) / gears ** 0.15;
  // Whoever builds the engine knows better than to have it spin the wheels all day.
  const driven = s.driveFront > 0.2 && s.driveFront < 0.8 ? 0.95 : 0.56;
  const hold = Math.max(s.maxDriveForce, driven * s.mass * G * s.gripRear) * grip;
  return {
    ...s,
    // Short gears keep it on the boil.
    power: (s.power * engine) / gears ** 0.4,
    maxDriveForce: engine === 1 && gears === 1 ? s.maxDriveForce : Math.min(pull, hold),
    topSpeed: s.topSpeed * gears * engine ** 0.34,
    brakeForce: s.brakeForce * BRAKES[t.brakes],
    gripFront: s.gripFront * grip,
    gripRear: s.gripRear * grip,
    offroad: clamp(s.offroad + field + up * 2, -0.9, 1),
    cgHeight: s.cgHeight + up * 0.8,
    // More to keep in check.
    stability: s.stability * (1 + (engine - 1) * 0.4),
  };
}

/** Numbers that can be made up, for those who know the word: the least, the most, and the usual unit. */
export const KNOBS = {
  power: { name: 'Power', unit: 'hp', low: 5, high: 5000 },
  launch: { name: 'Pull', unit: 'g', low: 0.1, high: 6 },
  top: { name: 'Top speed', unit: 'km/h', low: 20, high: 900 },
  mass: { name: 'Weight', unit: 'kg', low: 150, high: 20_000 },
  grip: { name: 'Grip', unit: 'g', low: 0.2, high: 6 },
  brakes: { name: 'Brakes', unit: 'g', low: 0.1, high: 6 },
  offroad: { name: 'Off-road', unit: '0–100', low: 0, high: 100 },
  steering: { name: 'Steering', unit: '%', low: 20, high: 300 },
} as const;
export type Knob = keyof typeof KNOBS;
export const KNOB_IDS = Object.keys(KNOBS) as Knob[];
export type Custom = Partial<Record<Knob, number>>;

const HORSE = 735.5;

/** What the knobs stand at for a car as it is. */
export function readKnobs(s: CarSpec): Record<Knob, number> {
  return {
    power: Math.round(s.power / HORSE),
    launch: Math.round((s.maxDriveForce / s.mass / G) * 100) / 100,
    top: Math.round(s.topSpeed * 3.6),
    mass: Math.round(s.mass),
    grip: Math.round((s.gripFront + s.gripRear) * 50) / 100,
    brakes: Math.round((s.brakeForce / s.mass / G) * 100) / 100,
    offroad: Math.round(clamp(s.offroad, 0, 1) * 100),
    steering: Math.round(s.steering * 100),
  };
}

/** Puts made-up numbers in place of a car's own. Whatever is not mentioned stays in proportion. */
export function custom(s: CarSpec, c: Custom): CarSpec {
  const now = readKnobs(s);
  const set = (k: Knob): boolean => c[k] !== undefined;
  const at = (k: Knob): number => clamp(c[k] ?? now[k], KNOBS[k].low, KNOBS[k].high);
  const mass = set('mass') ? at('mass') : s.mass;
  // Springs and all that turns grow with the weight, or a heavy car would sit on its belly.
  const heavy = mass / s.mass;
  const top = set('top') ? at('top') / 3.6 : s.topSpeed;
  const power = set('power') ? at('power') * HORSE : s.power;
  const grip = set('grip') ? at('grip') / ((s.gripFront + s.gripRear) / 2) : 1;
  return {
    ...s,
    mass,
    yawInertia: s.yawInertia * heavy,
    pitchInertia: s.pitchInertia * heavy,
    rollInertia: s.rollInertia * heavy,
    springRate: s.springRate * heavy,
    damping: s.damping * heavy,
    power,
    // More power pulls harder too, unless told otherwise.
    maxDriveForce: set('launch')
      ? at('launch') * G * mass
      : s.maxDriveForce * heavy * Math.sqrt(set('power') ? power / s.power : 1),
    topSpeed: top,
    // The air would stop it long before that, unless it slips through better.
    dragArea: set('top') ? Math.min(s.dragArea, (power * 0.8) / top ** 3) : s.dragArea,
    brakeForce: set('brakes') ? at('brakes') * G * mass : s.brakeForce * heavy,
    gripFront: s.gripFront * grip,
    gripRear: s.gripRear * grip,
    offroad: set('offroad') ? at('offroad') / 100 : s.offroad,
    steering: set('steering') ? at('steering') / 100 : s.steering,
    // A car this quick has to be held on to.
    stability: Math.max(s.stability, Math.min(2, Math.sqrt(power / mass / (s.power / s.mass)) * s.stability)),
  };
}

/** Keeps whatever makes sense of a saved tune. */
export function sanitiseTune(raw: unknown): Tune {
  const out: Record<Part, string> = { ...STOCK };
  if (typeof raw !== 'object' || raw === null) return out as Tune;
  for (const part of Object.keys(PARTS) as Part[]) {
    const v = (raw as Record<string, unknown>)[part];
    if ((PARTS[part] as readonly unknown[]).includes(v)) out[part] = v as string;
  }
  return out as Tune;
}

export function sanitiseCustom(raw: unknown): Custom {
  const out: Custom = {};
  if (typeof raw !== 'object' || raw === null) return out;
  for (const k of KNOB_IDS) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = clamp(v, KNOBS[k].low, KNOBS[k].high);
  }
  return out;
}
