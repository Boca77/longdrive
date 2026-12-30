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

/** A light coupe, to which the others are compared. */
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
  'saetta',
  'mulo',
  'colosso',
  'skyline',
  'falco',
  'lupo',
  'pulce',
  'lumaca',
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
    kind: '1969 Mustang, loud and a little wild',
    spec: {
      ...COUPE,
      mass: 1450,
      yawInertia: 2400,
      front: 1.378,
      rear: 1.365,
      halfTrack: 0.755,
      wheelRadius: 0.303,
      ride: 0.303,
      springRate: 46000,
      damping: 4500,
      pitchInertia: 2200,
      rollInertia: 680,
      power: 300_000,
      maxDriveForce: 11_600,
      brakeForce: 16_500,
      dragArea: 0.48,
      topSpeed: 71,
      gripFront: 1.2,
      gripRear: 1.17,
      steering: 0.96,
      stability: 0.68,
      collisionRadius: 0.88,
      collisionOffsets: [1.44, 0, -1.48],
      top: [-0.95, 0.2, 0.55, 1.27],
    },
    figures: { top: 248, sprint: 4.1, corner: 1.12, stop: 36, field: 0.33 },
    voice: { pitch: 0.62, mix: [0.5, 0.3, 0.28, 0.05, 0.42], bright: 0.85 },
  },
  cicala: {
    name: 'Cicala',
    kind: 'Abarth 695, small and nimble',
    spec: {
      ...COUPE,
      mass: 1060,
      yawInertia: 1250,
      front: 1.162,
      rear: 1.155,
      halfTrack: 0.674,
      springRate: 38000,
      damping: 3600,
      travel: 0.15,
      pitchInertia: 1150,
      rollInertia: 420,
      power: 148_000,
      maxDriveForce: 7600,
      driveFront: 1,
      brakeForce: 13_500,
      dragArea: 0.46,
      topSpeed: 64,
      gripFront: 1.3,
      gripRear: 1.34,
      offroad: -0.1,
      steering: 1.18,
      collisionRadius: 0.8,
      collisionOffsets: [1.12, 0, -0.95],
      top: [-1.3, 0.25, 0.55, 1.47],
    },
    figures: { top: 221, sprint: 5.9, corner: 1.24, stop: 33, field: 0.35 },
    voice: { pitch: 1.12, mix: [0.34, 0.34, 0.26, 0.14, 0.12], bright: 1.15 },
  },
  saetta: {
    name: 'Saetta',
    kind: 'Aventador, fastest on tarmac',
    spec: {
      ...COUPE,
      mass: 1625,
      yawInertia: 2700,
      front: 1.249,
      rear: 1.453,
      halfTrack: 0.861,
      wheelRadius: 0.335,
      ride: 0.335,
      cgHeight: 0.4,
      springRate: 82000,
      damping: 7000,
      travel: 0.12,
      pitchInertia: 2500,
      rollInertia: 820,
      power: 515_000,
      maxDriveForce: 17_500,
      driveFront: 0.35,
      brakeForce: 27_000,
      dragArea: 0.42,
      topSpeed: 90,
      gripFront: 1.5,
      gripRear: 1.54,
      offroad: -0.7,
      steering: 1.02,
      collisionRadius: 0.95,
      collisionOffsets: [1.4, 0, -1.4],
      top: [-0.5, 0.35, 0.55, 1.12],
    },
    figures: { top: 316, sprint: 2.7, corner: 1.44, stop: 27, field: 0.31 },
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
    figures: { top: 156, sprint: 8.5, corner: 1.01, stop: 40, field: 0.9 },
    voice: { pitch: 0.72, mix: [0.46, 0.28, 0.22, 0.1, 0.3], bright: 0.7 },
  },
  colosso: {
    name: 'Colosso',
    kind: 'F-150 Raptor, king of the mountain',
    spec: {
      ...COUPE,
      mass: 2600,
      yawInertia: 5600,
      front: 1.711,
      rear: 1.69,
      halfTrack: 0.917,
      wheelRadius: 0.44,
      ride: 0.44,
      cgHeight: 0.76,
      springRate: 54000,
      damping: 7000,
      travel: 0.33,
      pitchInertia: 5200,
      rollInertia: 1700,
      power: 336_000,
      maxDriveForce: 15_500,
      driveFront: 0.45,
      brakeForce: 25_000,
      dragArea: 1.15,
      topSpeed: 48,
      gripFront: 1.02,
      gripRear: 1.07,
      offroad: 1,
      steering: 0.97,
      stability: 1.15,
      collisionRadius: 1,
      collisionOffsets: [1.64, 0, -1.85],
      top: [-0.85, 0.45, 0.66, 1.95],
    },
    figures: { top: 167, sprint: 5.3, corner: 0.95, stop: 39, field: 0.95 },
    voice: { pitch: 0.5, mix: [0.58, 0.3, 0.3, 0.06, 0.5], bright: 0.72 },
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
    figures: { top: 258, sprint: 3.4, corner: 1.32, stop: 31, field: 0.42 },
    voice: { pitch: 0.95, mix: [0.34, 0.38, 0.34, 0.1, 0.3], bright: 1.2 },
  },
  falco: {
    name: 'Falco',
    kind: '1975 911 Turbo, all its weight behind',
    spec: {
      ...COUPE,
      mass: 1195,
      yawInertia: 1750,
      front: 1.33,
      rear: 0.94,
      halfTrack: 0.745,
      wheelRadius: 0.312,
      ride: 0.312,
      cgHeight: 0.46,
      springRate: 46000,
      damping: 4300,
      travel: 0.14,
      pitchInertia: 1600,
      rollInertia: 520,
      power: 191_000,
      maxDriveForce: 8300,
      brakeForce: 16_000,
      dragArea: 0.46,
      topSpeed: 73,
      gripFront: 1.3,
      gripRear: 1.36,
      offroad: -0.35,
      steering: 1.06,
      stability: 0.85,
      collisionRadius: 0.86,
      collisionOffsets: [1.3, 0, -1.12],
      top: [-0.75, 0.25, 0.5, 1.29],
    },
    figures: { top: 251, sprint: 4.4, corner: 1.21, stop: 31, field: 0.31 },
    voice: { pitch: 0.88, mix: [0.3, 0.42, 0.4, 0.06, 0.22], bright: 1.25 },
  },
  lupo: {
    name: 'Lupo',
    kind: 'Delta Integrale, quick on gravel',
    spec: {
      ...COUPE,
      mass: 1300,
      yawInertia: 1800,
      front: 1.2,
      rear: 1.28,
      halfTrack: 0.745,
      wheelRadius: 0.312,
      ride: 0.33,
      cgHeight: 0.52,
      springRate: 42000,
      damping: 4300,
      travel: 0.2,
      pitchInertia: 1650,
      rollInertia: 560,
      power: 158_000,
      maxDriveForce: 9000,
      driveFront: 0.47,
      brakeForce: 15_500,
      dragArea: 0.6,
      topSpeed: 62,
      gripFront: 1.24,
      gripRear: 1.27,
      offroad: 0.32,
      steering: 1.1,
      stability: 0.9,
      collisionRadius: 0.84,
      collisionOffsets: [1.14, 0, -1.08],
      top: [-1.35, 0.15, 0.54, 1.38],
    },
    figures: { top: 213, sprint: 4.9, corner: 1.18, stop: 35, field: 0.85 },
    voice: { pitch: 1.04, mix: [0.34, 0.36, 0.38, 0.16, 0.2], bright: 1.1 },
  },
  pulce: {
    name: 'Pulce',
    kind: 'Zastava 750, the good old Fićo',
    spec: {
      ...COUPE,
      mass: 605,
      yawInertia: 620,
      front: 1.08,
      rear: 0.92,
      halfTrack: 0.575,
      wheelRadius: 0.27,
      ride: 0.27,
      cgHeight: 0.5,
      springRate: 19000,
      damping: 1850,
      travel: 0.17,
      pitchInertia: 560,
      rollInertia: 210,
      power: 20_500,
      maxDriveForce: 2700,
      brakeForce: 6000,
      dragArea: 0.6,
      topSpeed: 36,
      gripFront: 1,
      gripRear: 1.05,
      offroad: 0,
      steering: 1.15,
      stability: 1.1,
      collisionRadius: 0.68,
      collisionOffsets: [0.93, 0, -0.94],
      top: [-0.95, 0.15, 0.44, 1.37],
    },
    figures: { top: 111, sprint: 21.7, corner: 0.93, stop: 40, field: 0.61 },
    voice: { pitch: 1.3, mix: [0.42, 0.24, 0.12, 0.3, 0.06], bright: 0.8 },
  },
  lumaca: {
    name: 'Lumaca',
    kind: 'Old camper van, gets there tomorrow',
    spec: {
      ...COUPE,
      mass: 1350,
      yawInertia: 2300,
      front: 1.22,
      rear: 1.18,
      halfTrack: 0.69,
      wheelRadius: 0.33,
      ride: 0.33,
      cgHeight: 0.66,
      springRate: 33000,
      damping: 3700,
      travel: 0.2,
      pitchInertia: 2100,
      rollInertia: 760,
      power: 40_000,
      maxDriveForce: 5200,
      brakeForce: 11_500,
      dragArea: 1.05,
      topSpeed: 37,
      gripFront: 0.93,
      gripRear: 0.98,
      offroad: 0.12,
      steering: 0.92,
      stability: 1.2,
      collisionRadius: 0.86,
      collisionOffsets: [1.28, 0, -1.24],
      top: [-1.8, 1.55, 0.6, 1.93],
    },
    figures: { top: 115, sprint: 22.3, corner: 0.85, stop: 47, field: 0.65 },
    voice: { pitch: 0.8, mix: [0.46, 0.22, 0.16, 0.34, 0.16], bright: 0.62 },
  },
};

/** The five bars on the card, each from 0 to 1, worked out from the figures. */
export function ratings({ top, sprint, corner, stop, field }: Figures): Record<Rating, number> {
  const between = (v: number, worst: number, best: number): number =>
    Math.min(1, Math.max(0.06, 0.1 + (0.9 * (v - worst)) / (best - worst)));
  return {
    speed: between(top, 100, 325),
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
