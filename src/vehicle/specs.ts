/** The cars there are to choose from: how each is built, and what that makes of it on the road. */

export interface CarSpec {
  mass: number;
  yawInertia: number;
  /** Centre of mass to front/rear axle. */
  front: number;
  rear: number;
  halfTrack: number;
  wheelRadius: number;
  cgHeight: number;
  /** Ride height of the body origin above the ground at rest. */
  ride: number;
  springRate: number;
  damping: number;
  travel: number;
  pitchInertia: number;
  rollInertia: number;
  /** Watts, and the most the gearing can make of them in newtons. */
  power: number;
  maxDriveForce: number;
  /** Share of the drive that goes to the front wheels. */
  driveFront: number;
  brakeForce: number;
  dragArea: number;
  /** Metres per second at the limiter. */
  topSpeed: number;
  /** Peak friction coefficients. */
  gripFront: number;
  gripRear: number;
  /**
   * How it copes with grass, sand and gravel: 1 as if they were tarmac, 0 as any car, and below that
   * for one that sits too low.
   */
  offroad: number;
  /** How quick the steering is, 1 for the coupe. */
  steering: number;
  /** How firmly it is kept from sliding, 1 for the coupe; less lets the tail out under power. */
  stability: number;
  collisionRadius: number;
  collisionOffsets: readonly number[];
  /** What it lands on when upside down: rear and front edge of the roof, half its width, and its height. */
  top: readonly [number, number, number, number];
}

/** What a car does on a dry, level road, as measured by driving it; tests/cars.test.ts checks them. */
export interface Figures {
  /** km/h */
  top: number;
  /** Seconds to 100 km/h. */
  sprint: number;
  /** Sideways grip in a steady corner, in g. */
  corner: number;
  /** Metres to stop from 100 km/h. */
  stop: number;
  /** How far it gets across a field in ten seconds from rest, as a share of how far on a road. */
  field: number;
}

/** How the engine sounds. */
export interface Voice {
  /** Against the coupe's four cylinders. */
  pitch: number;
  /** Loudness of the lope, the two firing notes, the rasp and the rumble. */
  mix: readonly [number, number, number, number, number];
  /** How much of the top end comes through. */
  bright: number;
}

const COUPE: CarSpec = {
  mass: 1040,
  yawInertia: 1480,
  front: 1.26,
  rear: 1.26,
  halfTrack: 0.71,
  wheelRadius: 0.315,
  cgHeight: 0.5,
  ride: 0.315,
  springRate: 34000,
  damping: 3300,
  travel: 0.17,
  pitchInertia: 1350,
  rollInertia: 430,
  power: 128_000,
  maxDriveForce: 7600,
  driveFront: 0,
  brakeForce: 12500,
  dragArea: 0.42,
  topSpeed: 58,
  gripFront: 1.24,
  gripRear: 1.2,
  offroad: 0,
  steering: 1,
  stability: 1,
  collisionRadius: 0.8,
  collisionOffsets: [1.28, 0, -1.28],
  top: [-0.92, 0.32, 0.52, 1.338],
};

export const CAR_IDS = [
  'rondine',
  'cicala',
  'toro',
  'saetta',
  'mulo',
  'colosso',
  'nonna',
  'skyline',
] as const;
export type CarId = (typeof CAR_IDS)[number];

export interface CarEntry {
  name: string;
  /** What sort of car it is, in a few words. */
  kind: string;
  spec: CarSpec;
  figures: Figures;
  voice: Voice;
}

export const CARS: Record<CarId, CarEntry> = {
  rondine: {
    name: 'Rondine',
    kind: 'Rally coupe, good at everything',
    spec: COUPE,
    figures: { top: 201, sprint: 4.8, corner: 1.13, stop: 35, field: 0.41 },
    voice: { pitch: 1, mix: [0.42, 0.3, 0.24, 0.07, 0.22], bright: 1 },
  },
  cicala: {
    name: 'Cicala',
    kind: 'City car, slow but nimble',
    spec: {
      ...COUPE,
      mass: 640,
      yawInertia: 640,
      front: 1,
      rear: 1.04,
      halfTrack: 0.64,
      wheelRadius: 0.27,
      ride: 0.27,
      cgHeight: 0.48,
      springRate: 19000,
      damping: 1900,
      travel: 0.15,
      pitchInertia: 620,
      rollInertia: 230,
      power: 40_000,
      maxDriveForce: 3500,
      driveFront: 1,
      brakeForce: 7600,
      dragArea: 0.4,
      topSpeed: 40,
      gripFront: 1.2,
      gripRear: 1.24,
      steering: 1.22,
      collisionRadius: 0.7,
      collisionOffsets: [0.85, 0, -0.8],
      top: [-1.08, 0.32, 0.5, 1.4],
    },
    figures: { top: 136, sprint: 8.9, corner: 1.11, stop: 36, field: 0.47 },
    voice: { pitch: 0.86, mix: [0.34, 0.34, 0.1, 0.16, 0.06], bright: 0.85 },
  },
  toro: {
    name: 'Toro',
    kind: 'Muscle car, a little wild',
    spec: {
      ...COUPE,
      mass: 1520,
      yawInertia: 2550,
      front: 1.42,
      rear: 1.36,
      halfTrack: 0.78,
      wheelRadius: 0.345,
      ride: 0.345,
      cgHeight: 0.52,
      springRate: 46000,
      damping: 4500,
      pitchInertia: 2300,
      rollInertia: 720,
      power: 275_000,
      maxDriveForce: 12_800,
      brakeForce: 15_800,
      dragArea: 0.5,
      topSpeed: 69,
      gripFront: 1.12,
      gripRear: 1.02,
      steering: 0.92,
      stability: 0.5,
      collisionRadius: 0.88,
      collisionOffsets: [1.45, 0, -1.4],
      top: [-0.98, 0.22, 0.55, 1.355],
    },
    figures: { top: 240, sprint: 4.8, corner: 1.0, stop: 39, field: 0.3 },
    voice: { pitch: 0.62, mix: [0.5, 0.3, 0.28, 0.05, 0.42], bright: 0.8 },
  },
  saetta: {
    name: 'Saetta',
    kind: 'Supercar, fastest on tarmac',
    spec: {
      ...COUPE,
      mass: 1180,
      yawInertia: 1650,
      front: 1.3,
      rear: 1.24,
      halfTrack: 0.82,
      wheelRadius: 0.33,
      ride: 0.33,
      cgHeight: 0.38,
      springRate: 62000,
      damping: 5200,
      travel: 0.13,
      pitchInertia: 1600,
      rollInertia: 560,
      power: 330_000,
      maxDriveForce: 10_600,
      driveFront: 0.25,
      brakeForce: 19_500,
      dragArea: 0.36,
      topSpeed: 83,
      gripFront: 1.52,
      gripRear: 1.55,
      offroad: -0.7,
      steering: 1.04,
      collisionRadius: 0.9,
      collisionOffsets: [1.25, 0, -1.15],
      top: [-0.62, 0.38, 0.5, 1.112],
    },
    figures: { top: 291, sprint: 3.3, corner: 1.42, stop: 27, field: 0.33 },
    voice: { pitch: 1.42, mix: [0.26, 0.32, 0.3, 0.12, 0.12], bright: 1.5 },
  },
  mulo: {
    name: 'Mulo',
    kind: 'Four-wheel drive, goes anywhere',
    spec: {
      ...COUPE,
      mass: 1680,
      yawInertia: 2500,
      front: 1.28,
      rear: 1.28,
      halfTrack: 0.8,
      wheelRadius: 0.4,
      ride: 0.4,
      cgHeight: 0.68,
      springRate: 40000,
      damping: 4400,
      travel: 0.26,
      pitchInertia: 2300,
      rollInertia: 900,
      power: 98_000,
      maxDriveForce: 11_500,
      driveFront: 0.5,
      brakeForce: 16_500,
      dragArea: 0.85,
      topSpeed: 46,
      gripFront: 1.08,
      gripRear: 1.1,
      offroad: 0.8,
      steering: 0.98,
      collisionRadius: 0.9,
      collisionOffsets: [1.12, 0, -1.02],
      top: [-1.7, 0.5, 0.68, 1.735],
    },
    figures: { top: 156, sprint: 8.5, corner: 0.99, stop: 40, field: 0.9 },
    voice: { pitch: 0.72, mix: [0.46, 0.28, 0.22, 0.1, 0.3], bright: 0.7 },
  },
  colosso: {
    name: 'Colosso',
    kind: 'Monster truck, king of the mountain',
    spec: {
      ...COUPE,
      mass: 2700,
      yawInertia: 4700,
      front: 1.42,
      rear: 1.42,
      halfTrack: 1.16,
      wheelRadius: 0.68,
      ride: 0.68,
      cgHeight: 0.8,
      springRate: 52000,
      damping: 7200,
      travel: 0.38,
      pitchInertia: 4600,
      rollInertia: 2300,
      power: 300_000,
      maxDriveForce: 21_000,
      driveFront: 0.5,
      brakeForce: 25_000,
      dragArea: 1.5,
      topSpeed: 43,
      gripFront: 1.02,
      gripRear: 1.08,
      offroad: 1,
      steering: 1,
      stability: 1.2,
      collisionRadius: 1.1,
      collisionOffsets: [1.3, 0, -1.3],
      top: [-0.66, 0.54, 0.68, 2.335],
    },
    figures: { top: 149, sprint: 5.1, corner: 0.94, stop: 40, field: 0.96 },
    voice: { pitch: 0.5, mix: [0.58, 0.3, 0.3, 0.06, 0.5], bright: 0.72 },
  },
  nonna: {
    name: 'Nonna',
    kind: 'Camper van, no hurry at all',
    spec: {
      ...COUPE,
      mass: 1380,
      yawInertia: 2300,
      front: 1.25,
      rear: 1.2,
      halfTrack: 0.79,
      wheelRadius: 0.32,
      ride: 0.32,
      cgHeight: 0.72,
      springRate: 32000,
      damping: 3300,
      travel: 0.18,
      pitchInertia: 2100,
      rollInertia: 820,
      power: 50_000,
      maxDriveForce: 5600,
      brakeForce: 12_600,
      dragArea: 0.95,
      topSpeed: 34,
      gripFront: 0.98,
      gripRear: 1.02,
      offroad: -0.3,
      steering: 0.9,
      collisionRadius: 0.9,
      collisionOffsets: [1.2, 0, -1.2],
      top: [-2.1, 1.7, 0.68, 1.83],
    },
    figures: { top: 113, sprint: 16.4, corner: 0.87, stop: 45, field: 0.24 },
    voice: { pitch: 0.8, mix: [0.46, 0.24, 0.12, 0.13, 0.14], bright: 0.65 },
  },
  skyline: {
    name: 'Skyline',
    kind: 'GT-R R34, four driven wheels',
    spec: {
      ...COUPE,
      mass: 1560,
      yawInertia: 2350,
      front: 1.3,
      rear: 1.365,
      halfTrack: 0.765,
      wheelRadius: 0.32,
      ride: 0.32,
      cgHeight: 0.45,
      springRate: 58000,
      damping: 5400,
      travel: 0.14,
      pitchInertia: 2150,
      rollInertia: 650,
      power: 300_000,
      maxDriveForce: 14_000,
      driveFront: 0.4,
      brakeForce: 20_500,
      dragArea: 0.52,
      topSpeed: 74,
      gripFront: 1.38,
      gripRear: 1.41,
      offroad: -0.6,
      steering: 1.02,
      stability: 0.95,
      collisionRadius: 0.9,
      collisionOffsets: [1.34, 0, -1.4],
      top: [-0.95, 0.05, 0.54, 1.29],
    },
    figures: { top: 258, sprint: 3.4, corner: 1.29, stop: 31, field: 0.42 },
    voice: { pitch: 0.95, mix: [0.34, 0.38, 0.34, 0.1, 0.3], bright: 1.2 },
  },
};

/** The five bars on the card, each from 0 to 1, worked out from the figures. */
export function ratings({ top, sprint, corner, stop, field }: Figures): Record<Rating, number> {
  const between = (v: number, worst: number, best: number): number =>
    Math.min(1, Math.max(0.06, 0.1 + (0.9 * (v - worst)) / (best - worst)));
  return {
    speed: between(top, 100, 300),
    // Halving the time counts the same wherever it starts from.
    acceleration: between(Math.log(sprint), Math.log(26), Math.log(3.4)),
    handling: between(corner, 0.75, 1.4),
    brakes: between(stop, 62, 27),
    offroad: between(field, 0.3, 0.95),
  };
}

export const RATINGS = {
  speed: 'Top speed',
  acceleration: 'Acceleration',
  handling: 'Grip',
  brakes: 'Braking',
  offroad: 'Off road',
} as const;
export type Rating = keyof typeof RATINGS;
