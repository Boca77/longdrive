/**
 * What each car looks like, as numbers. The bodywork in shape.ts and the fittings in body.ts read
 * whichever design is in use, so every car is made of the same smooth, rounded surfaces.
 *
 * Metres, with x forward, y up from the road and z to the right.
 */
import { CARS, type CarId } from '../../vehicle/specs';
import { curve } from '../curves';
import { type P3, type Rgb, rgb, shade } from '../geo';

export const BLACK = rgb(0x1c1d1f);
/** Bare metal is told from paint by being a touch blue, see `METAL_GLSL` in materials.ts. */
export const CHROME = rgb(0xcdd2d8);
export const CREAM = rgb(0xe6e2d8);
export const GOLD = rgb(0xa9aeb5);
const STEEL = rgb(0xb4b9c0);
const SATIN = shade(BLACK, 1.35);

type Pair = readonly [number, number];
type Triple = readonly [number, number, number];

export interface WheelStyle {
  color: Rgb;
  spokes: number;
  /** Of the spokes, 1 for the coupe's. */
  thick: number;
  /** Of the whole wheel, 1 for the coupe's. */
  wide: number;
  /** A bright cap over the middle, this big. */
  cap: number;
  /** Blocks on the tread. */
  knobbly: boolean;
  /** Deep bars across the tread instead, this many a side. */
  lugs?: number;
}

export interface Design {
  id: CarId;
  /** Ends of the car, and of the straight stretch of its flanks. */
  nose: number;
  tail: number;
  front: number;
  rear: number;
  /** How square the nose and tail are, seen from above: 2 is round. */
  squareF: number;
  squareR: number;
  axleF: number;
  axleR: number;
  archR: number;
  archY: number;
  /** Top of the wings, seen from the side. */
  belt: (x: number) => number;
  /** Half width at its widest, how high up that is, and how fast it falls away under and over it. */
  waist: number;
  waistY: number;
  under: number;
  tumble: number;
  /** Swelling of the flanks at the front and rear wheels. */
  haunch: Pair;
  /** Lip around the wheels: how far out, and how far round. */
  flare: Pair;
  /** Height of the lower edge, and how much it rises to the nose and the tail. */
  sill: Triple;
  /** Roll from the flank to the deck, along the sides and at the ends. */
  shoulderIn: Pair;
  shoulderUp: Pair;
  /** Upright of nose and tail: height of the foremost point, and how it falls away over and under. */
  leanF: Triple;
  leanR: Triple;
  /** Bonnet and boot: arch from side to side, ridges over the wings, power bulge, and hollow between. */
  crown: number;
  crest: number;
  bulge: number;
  hollow: number;
  cabin: {
    /** Each at the belt and at the roof. */
    front: Pair;
    rear: Pair;
    z: Pair;
    y: Pair;
    /** Rounding of the corners from above. */
    cornerF: number;
    cornerR: number;
    square: number;
    /** Swelling of the glass forwards, backwards and sideways. */
    bow: Triple;
    /** How much the belt line climbs per metre towards the front. */
    rake: number;
    roof: { y: number; mid: number; half: number; drop: number; side: number };
    /** Side windows from the rear: rear edge at the belt and roof, then front edge. */
    windows: readonly (readonly [number, number, number, number])[];
    /** Share of the width that is glass at the front and rear. */
    screens: Pair;
    /** Divider in the rearmost window. */
    divided: boolean;
  };
  /** The roof and pillars, when they are not in the paint colour. */
  upper: Rgb | null;
  /** Bumpers, rims and mouldings. */
  bright: Rgb;
  door: { front: number; rear: number; low: number; handle: Pair; second: Pair | null };
  repeater: Pair | null;
  vents: boolean;
  /** Rain gutter over the doors; flaps behind the rear wheels. */
  gutter: boolean;
  flaps: boolean;
  mirror: P3;
  moulding: number | null;
  /** Mouth between the lamps: half width, bottom and top. */
  grille: { half: number; low: number; high: number; bars: number; upright: boolean } | null;
  /** Round lamps: distance from the middle, height and radius. */
  headLamps: readonly Triple[];
  /** Lamps under glass on top of the wings: x and z ranges. */
  faired: { x: Pair; z: Pair } | null;
  indicator: { z: Pair; y: number };
  ducts: Pair | null;
  bumpers: { front: Bumper | null; rear: Bumper | null };
  /** Lip under the nose: height and half width. */
  chin: Pair | null;
  /** Dark panel between the tail lamps, as `grille`. */
  panel: { half: number; low: number; high: number } | null;
  tailLamps: readonly Triple[];
  /** Square tail lamps: ranges of distance from the middle and of height. */
  tailBlocks: readonly { z: Pair; y: Pair }[];
  reverse: Pair | null;
  /** Height and distance from the middle. */
  pipes: readonly Pair[];
  /** How much further forward they end than usual. */
  tuck?: number;
  /** The boot sweeping up at its end, 1 for the coupe's. */
  lip: number;
  /** Height and distance from the bodywork. */
  plates: { front: Pair; rear: Pair };
  crestY: number;
  /** Solid middle that keeps the arches from being seen through: from, to and top. */
  core: Triple;
  /** Where the seats and driver go, and how they are scaled. */
  cockpit: { at: P3; scale: P3 };
  /** How far the driver has to move where the wheel is elsewhere: only for cars out of a file, see `scan.ts`. */
  seat: P3;
  wheels: WheelStyle;
  /** Where lamps shine from at night: how far forward, back and up from the road, and out to the side. */
  glow: { front: number; back: number; low: number; high: number; side: number };
  /** Where the driver's eye is in the bonnet view, and how much further off the chase view stays. */
  eye: P3;
  chase: number;
}

export interface Bumper {
  y: number;
  /** How far along the flank it wraps. */
  reach: number;
  size: number;
  /** Overriders, this far from the middle. */
  posts: number | null;
}

const axles = (id: CarId, gap: number): Pick<Design, 'id' | 'axleF' | 'axleR' | 'archR' | 'archY'> => {
  const { front, rear, wheelRadius } = CARS[id].spec;
  return { id, axleF: front, axleR: -rear, archR: wheelRadius + gap, archY: wheelRadius + 0.003 };
};

/** A coupe that nobody drives: the others say only where they are not like it. */
const BASE: Design = {
  ...axles('rondine', 0.047),
  nose: 2.07,
  tail: -2.05,
  front: 1.22,
  rear: -1.2,
  squareF: 3.3,
  squareR: 3.1,
  belt: curve([
    [-2.05, 0.822],
    [-1.72, 0.862],
    [-1.25, 0.888],
    [-0.65, 0.872],
    [0.05, 0.858],
    [0.7, 0.868],
    [1.2, 0.852],
    [1.65, 0.8],
    [2.07, 0.72],
  ]),
  waist: 0.786,
  waistY: 0.6,
  under: 0.52,
  tumble: 0.55,
  haunch: [0.024, 0.034],
  flare: [0.052, 0.27],
  sill: [0.232, 0.05, 0.1],
  shoulderIn: [0.105, 0.2],
  shoulderUp: [0.105, 0.135],
  leanF: [0.55, -0.5, -0.95],
  leanR: [0.6, 0.35, 1.1],
  crown: 0.03,
  crest: 0.016,
  bulge: 0.026,
  hollow: 0,
  cabin: {
    front: [0.83, 0.17],
    rear: [-1.4, -0.8],
    z: [0.728, 0.572],
    y: [0.86, 1.262],
    cornerF: 0.42,
    cornerR: 0.4,
    square: 2.7,
    bow: [0.035, 0.045, 0.03],
    rake: 0,
    roof: { y: 1.338, mid: -0.3, half: 0.62, drop: 0.0465, side: 0.52 },
    windows: [
      [-1.07, -0.735, -0.545, -0.5],
      [-0.46, -0.425, 0.605, 0.06],
    ],
    screens: [0.87, 0.8],
    divided: true,
  },
  upper: null,
  bright: CHROME,
  door: { front: 0.62, rear: -0.52, low: 0.29, handle: [-0.33, 0.74], second: null },
  repeater: [0.92, 0.66],
  vents: true,
  gutter: true,
  flaps: true,
  mirror: [0.6, 0.985, 0.875],
  moulding: 0.3,
  grille: { half: 0.68, low: 0.515, high: 0.685, bars: 4, upright: false },
  headLamps: [
    [0.555, 0.6, 0.106],
    [0.33, 0.6, 0.083],
  ],
  faired: null,
  indicator: { z: [0.5, 0.69], y: 0.448 },
  ducts: [0.42, 0.315],
  bumpers: {
    front: { y: 0.385, reach: 1.8, size: 1, posts: 0.26 },
    rear: { y: 0.45, reach: -1.8, size: 1, posts: 0.36 },
  },
  chin: [0.285, 0.76],
  panel: { half: 0.7, low: 0.565, high: 0.745 },
  tailLamps: [
    [0.585, 0.655, 0.07],
    [0.42, 0.655, 0.07],
  ],
  tailBlocks: [],
  reverse: [0.275, 0.655],
  pipes: [
    [0.292, 0.36],
    [0.292, 0.45],
  ],
  lip: 1,
  plates: { front: [0.385, 0.1], rear: [0.655, 0.012] },
  crestY: 0.735,
  core: [-1.72, 1.74, 0.66],
  cockpit: { at: [0, 0, 0], scale: [1, 1, 1] },
  seat: [0, 0, 0],
  wheels: { color: GOLD, spokes: 8, thick: 1, wide: 1, cap: 0, knobbly: false },
  glow: { front: 1.78, back: 1.8, low: 0.55, high: 0.6, side: 0.55 },
  eye: [0.42, 1.245, 0],
  chase: 1,
};

/** Small, round and cheerful, with the engine turning the front wheels and no boot to speak of. */
const TOWN: Design = {
  ...BASE,
  ...axles('cicala', 0.04),
  nose: 1.53,
  tail: -1.52,
  front: 0.78,
  rear: -0.92,
  squareF: 2.7,
  squareR: 3,
  belt: curve([
    [-1.52, 0.8],
    [-1.2, 0.85],
    [-0.7, 0.862],
    [0, 0.852],
    [0.6, 0.842],
    [1, 0.812],
    [1.3, 0.755],
    [1.53, 0.68],
  ]),
  waist: 0.7,
  waistY: 0.55,
  haunch: [0.02, 0.02],
  flare: [0.04, 0.2],
  sill: [0.215, 0.05, 0.07],
  leanF: [0.5, -0.9, -0.8],
  leanR: [0.52, 0.5, 0.9],
  crown: 0.05,
  crest: 0.02,
  bulge: 0,
  cabin: {
    front: [0.66, 0.2],
    rear: [-1.4, -1.0],
    z: [0.645, 0.53],
    y: [0.845, 1.3],
    cornerF: 0.38,
    cornerR: 0.42,
    square: 2.8,
    bow: [0.04, 0.05, 0.035],
    rake: 0,
    roof: { y: 1.4, mid: -0.38, half: 0.7, drop: 0.055, side: 0.5 },
    windows: [
      [-1.08, -0.93, -0.53, -0.51],
      [-0.44, -0.42, 0.45, 0.1],
    ],
    screens: [0.86, 0.78],
    divided: false,
  },
  door: { front: 0.5, rear: -0.5, low: 0.28, handle: [-0.33, 0.73], second: null },
  repeater: [0.62, 0.66],
  vents: false,
  flaps: false,
  mirror: [0.46, 0.97, 0.79],
  moulding: 0.3,
  grille: null,
  headLamps: [[0.45, 0.585, 0.112]],
  indicator: { z: [0.4, 0.5], y: 0.415 },
  ducts: null,
  bumpers: {
    front: { y: 0.34, reach: 1.26, size: 0.82, posts: 0.24 },
    rear: { y: 0.38, reach: -1.26, size: 0.82, posts: 0.28 },
  },
  chin: null,
  panel: null,
  tailLamps: [
    [0.5, 0.66, 0.06],
    [0.5, 0.535, 0.048],
  ],
  reverse: null,
  pipes: [[0.24, 0.32]],
  lip: 0,
  plates: { front: [0.34, 0.082], rear: [0.56, 0.012] },
  crestY: 0.6,
  core: [-1.22, 1.2, 0.62],
  cockpit: { at: [-0.15, 0.045, 0], scale: [0.86, 0.98, 0.86] },
  wheels: { color: CREAM, spokes: 0, thick: 1, wide: 0.86, cap: 0.13, knobbly: false },
  glow: { front: 1.36, back: 1.38, low: 0.56, high: 0.6, side: 0.45 },
  eye: [0.4, 1.2, 0],
  chase: 0.9,
};

/** Long bonnet, fast back and hips. */
const MUSCLE: Design = {
  ...BASE,
  ...axles('rondine', 0.05),
  nose: 2.46,
  tail: -2.4,
  front: 1.86,
  rear: -1.86,
  squareF: 5,
  squareR: 5,
  belt: curve([
    [-2.4, 0.93],
    [-2.0, 0.965],
    [-1.4, 0.975],
    [-0.75, 0.925],
    [0, 0.9],
    [0.8, 0.905],
    [1.45, 0.905],
    [2.05, 0.87],
    [2.46, 0.81],
  ]),
  waist: 0.862,
  waistY: 0.64,
  under: 0.5,
  tumble: 0.5,
  haunch: [0.018, 0.05],
  flare: [0.048, 0.2],
  sill: [0.25, 0.05, 0.08],
  shoulderIn: [0.09, 0.13],
  shoulderUp: [0.085, 0.09],
  leanF: [0.74, -0.6, -0.55],
  leanR: [0.86, 0.3, 0.5],
  crown: 0.022,
  crest: 0.022,
  bulge: 0.05,
  cabin: {
    front: [0.72, 0.06],
    rear: [-1.98, -0.86],
    z: [0.795, 0.61],
    y: [0.905, 1.285],
    cornerF: 0.36,
    cornerR: 0.5,
    square: 3,
    bow: [0.035, 0.03, 0.03],
    rake: 0,
    roof: { y: 1.355, mid: -0.38, half: 0.6, drop: 0.045, side: 0.55 },
    windows: [
      [-1.12, -0.86, -0.72, -0.66],
      [-0.6, -0.56, 0.5, -0.03],
    ],
    screens: [0.88, 0.76],
    divided: false,
  },
  door: { front: 0.56, rear: -0.68, low: 0.32, handle: [-0.46, 0.79], second: null },
  repeater: [1.98, 0.66],
  vents: false,
  flaps: false,
  mirror: [0.5, 1.03, 0.93],
  moulding: 0.33,
  grille: { half: 0.79, low: 0.575, high: 0.765, bars: 5, upright: false },
  headLamps: [[0.665, 0.67, 0.088]],
  indicator: { z: [0.56, 0.72], y: 0.39 },
  ducts: null,
  bumpers: {
    front: { y: 0.49, reach: 2.24, size: 0.95, posts: null },
    rear: { y: 0.55, reach: -2.2, size: 0.95, posts: null },
  },
  chin: [0.31, 0.82],
  panel: { half: 0.79, low: 0.665, high: 0.835 },
  tailLamps: [],
  tailBlocks: [
    { z: [0.3, 0.42], y: [0.69, 0.81] },
    { z: [0.45, 0.57], y: [0.69, 0.81] },
    { z: [0.6, 0.72], y: [0.69, 0.81] },
  ],
  reverse: null,
  pipes: [
    [0.3, 0.52],
    [0.3, 0.62],
  ],
  lip: 1.15,
  plates: { front: [0.49, 0.1], rear: [0.745, 0.012] },
  crestY: 0.795,
  core: [-2.08, 2.12, 0.72],
  cockpit: { at: [-0.18, 0.025, 0], scale: [1, 1, 1.06] },
  wheels: { color: STEEL, spokes: 5, thick: 2, wide: 1.18, cap: 0.055, knobbly: false },
  glow: { front: 2.24, back: 2.22, low: 0.64, high: 0.75, side: 0.62 },
  eye: [0.32, 1.27, 0],
  chase: 1.07,
};

/** Barely taller than a table: cabin far forward, engine behind it, wings crowning the wheels. */
const WEDGE: Design = {
  ...BASE,
  ...axles('saetta', 0.036),
  nose: 2.2,
  tail: -1.98,
  front: 1.2,
  rear: -1.35,
  squareF: 2.7,
  squareR: 4.4,
  belt: curve([
    [-1.98, 0.845],
    [-1.6, 0.885],
    [-1.2, 0.9],
    [-0.62, 0.815],
    [0.05, 0.75],
    [0.65, 0.765],
    [1.2, 0.812],
    [1.65, 0.715],
    [2.2, 0.47],
  ]),
  waist: 0.88,
  waistY: 0.5,
  under: 0.6,
  tumble: 0.65,
  haunch: [0.03, 0.07],
  flare: [0.03, 0.2],
  sill: [0.165, 0.03, 0.1],
  shoulderIn: [0.13, 0.2],
  shoulderUp: [0.075, 0.09],
  leanF: [0.32, -1.6, -0.9],
  leanR: [0.8, 0.3, 0.35],
  crown: 0.02,
  crest: 0,
  bulge: 0,
  hollow: 0.085,
  cabin: {
    front: [1.12, 0.2],
    rear: [-1.42, -0.42],
    z: [0.735, 0.5],
    y: [0.755, 1.045],
    cornerF: 0.62,
    cornerR: 0.5,
    square: 2.5,
    bow: [0.05, 0.02, 0.05],
    rake: -0.03,
    roof: { y: 1.112, mid: -0.12, half: 0.5, drop: 0.035, side: 0.5 },
    windows: [[-0.42, -0.36, 0.72, 0.08]],
    screens: [0.9, 0.62],
    divided: false,
  },
  bright: SATIN,
  door: { front: 0.72, rear: -0.44, low: 0.25, handle: [-0.28, 0.66], second: null },
  repeater: [1.72, 0.5],
  vents: false,
  gutter: false,
  flaps: false,
  mirror: [0.66, 0.9, 0.94],
  moulding: null,
  grille: { half: 0.42, low: 0.225, high: 0.315, bars: 0, upright: false },
  headLamps: [],
  faired: { x: [1.5, 1.86], z: [0.5, 0.71] },
  indicator: { z: [0.52, 0.68], y: 0.335 },
  ducts: null,
  bumpers: { front: null, rear: null },
  chin: [0.185, 0.86],
  panel: { half: 0.8, low: 0.565, high: 0.755 },
  tailLamps: [
    [0.68, 0.66, 0.068],
    [0.5, 0.66, 0.068],
  ],
  reverse: null,
  pipes: [
    [0.42, 0.08],
    [0.42, 0.19],
  ],
  lip: 0,
  plates: { front: [0.27, 0.014], rear: [0.66, 0.012] },
  crestY: 0.44,
  core: [-1.68, 1.5, 0.5],
  cockpit: { at: [0.28, -0.17, 0], scale: [1, 0.92, 1] },
  wheels: { color: GOLD, spokes: 5, thick: 2.5, wide: 1.32, cap: 0, knobbly: false },
  glow: { front: 1.74, back: 1.86, low: 0.68, high: 0.66, side: 0.6 },
  eye: [0.75, 1.02, 0],
  chase: 0.98,
};

/** A box with a wheel at each corner and one to spare. */
const MULO: Design = {
  ...BASE,
  ...axles('mulo', 0.075),
  nose: 1.86,
  tail: -1.8,
  front: 1.68,
  rear: -1.66,
  squareF: 5,
  squareR: 6,
  belt: curve([
    [-1.8, 1.1],
    [-1, 1.1],
    [0, 1.1],
    [0.8, 1.1],
    [1.4, 1.085],
    [1.86, 1.055],
  ]),
  waist: 0.8,
  waistY: 0.8,
  under: 0.1,
  tumble: 0.25,
  haunch: [0, 0],
  flare: [0.07, 0.2],
  sill: [0.44, 0.04, 0.06],
  shoulderIn: [0.07, 0.08],
  shoulderUp: [0.065, 0.07],
  leanF: [0.7, -0.12, -0.15],
  leanR: [0.7, 0.08, 0.15],
  crown: 0.018,
  crest: 0,
  bulge: 0.03,
  cabin: {
    front: [0.7, 0.5],
    rear: [-1.74, -1.68],
    z: [0.765, 0.71],
    y: [1.1, 1.66],
    cornerF: 0.18,
    cornerR: 0.16,
    square: 3,
    bow: [0.01, 0.01, 0.01],
    rake: 0,
    roof: { y: 1.735, mid: -0.6, half: 1.1, drop: 0.02, side: 0.68 },
    windows: [
      [-1.56, -1.53, -0.62, -0.61],
      [-0.5, -0.49, 0.5, 0.35],
    ],
    screens: [0.9, 0.84],
    divided: false,
  },
  upper: CREAM,
  bright: SATIN,
  door: { front: 0.58, rear: -0.56, low: 0.5, handle: [-0.42, 0.98], second: null },
  repeater: [0.72, 0.98],
  vents: false,
  mirror: [0.6, 1.26, 0.96],
  moulding: null,
  grille: { half: 0.42, low: 0.72, high: 0.94, bars: 9, upright: true },
  headLamps: [[0.6, 0.83, 0.098]],
  indicator: { z: [0.55, 0.65], y: 0.67 },
  ducts: null,
  bumpers: {
    front: { y: 0.56, reach: 1.7, size: 1.35, posts: null },
    rear: { y: 0.56, reach: -1.66, size: 1.2, posts: null },
  },
  chin: null,
  panel: null,
  tailLamps: [
    [0.68, 0.93, 0.05],
    [0.68, 0.81, 0.05],
  ],
  reverse: null,
  pipes: [[0.42, 0.55]],
  lip: 0,
  plates: { front: [0.56, 0.11], rear: [0.56, 0.1] },
  crestY: 1.0,
  core: [-1.62, 1.66, 0.95],
  cockpit: { at: [-0.17, 0.27, 0], scale: [0.9, 1.06, 1.04] },
  wheels: { color: CREAM, spokes: 6, thick: 1.8, wide: 1.28, cap: 0.06, knobbly: true },
  glow: { front: 1.78, back: 1.74, low: 0.8, high: 0.87, side: 0.6 },
  eye: [0.64, 1.58, 0],
  chase: 1.12,
};

/** A pick-up truck set on top of wheels as high as its doors ought to be. */
const PICKUP: Design = {
  ...BASE,
  ...axles('colosso', 0.08),
  nose: 2.4,
  tail: -2.4,
  front: 2.18,
  rear: -2.26,
  squareF: 4.6,
  squareR: 6,
  belt: curve([
    [-2.4, 1.72],
    [-1, 1.72],
    [0, 1.72],
    [0.8, 1.73],
    [1.6, 1.71],
    [2.4, 1.64],
  ]),
  waist: 0.9,
  waistY: 1.42,
  under: 0.12,
  tumble: 0.3,
  haunch: [0.02, 0.03],
  flare: [0.09, 0.22],
  sill: [1.08, 0.04, 0.05],
  shoulderIn: [0.075, 0.1],
  shoulderUp: [0.07, 0.085],
  leanF: [1.36, -0.2, -0.3],
  leanR: [1.34, 0.08, 0.2],
  crown: 0.024,
  crest: 0,
  bulge: 0.075,
  cabin: {
    front: [0.92, 0.5],
    rear: [-0.72, -0.62],
    z: [0.82, 0.71],
    y: [1.72, 2.26],
    cornerF: 0.24,
    cornerR: 0.16,
    square: 3,
    bow: [0.015, 0.01, 0.015],
    rake: 0,
    roof: { y: 2.335, mid: -0.06, half: 0.6, drop: 0.025, side: 0.68 },
    windows: [[-0.54, -0.48, 0.68, 0.33]],
    screens: [0.9, 0.82],
    divided: false,
  },
  bright: CHROME,
  door: { front: 0.72, rear: -0.58, low: 1.16, handle: [-0.42, 1.56], second: null },
  repeater: null,
  vents: false,
  flaps: false,
  mirror: [0.72, 1.9, 1.04],
  moulding: null,
  grille: { half: 0.47, low: 1.3, high: 1.56, bars: 11, upright: true },
  headLamps: [[0.65, 1.43, 0.105]],
  indicator: { z: [0.56, 0.74], y: 1.27 },
  ducts: null,
  bumpers: {
    front: { y: 1.15, reach: 2.24, size: 1.7, posts: null },
    rear: { y: 1.15, reach: -2.3, size: 1.5, posts: null },
  },
  chin: null,
  panel: null,
  tailLamps: [],
  tailBlocks: [{ z: [0.69, 0.83], y: [1.32, 1.58] }],
  reverse: null,
  pipes: [],
  lip: 0,
  plates: { front: [1.15, 0.135], rear: [1.15, 0.125] },
  crestY: 1.62,
  core: [-2.1, 2.1, 1.55],
  cockpit: { at: [-0.08, 0.9, 0], scale: [0.9, 1.04, 1.12] },
  wheels: { color: CREAM, spokes: 8, thick: 1.5, wide: 2.3, cap: 0.05, knobbly: false, lugs: 22 },
  glow: { front: 2.32, back: 2.34, low: 1.41, high: 1.48, side: 0.66 },
  eye: [0.78, 2.14, 0],
  chase: 1.42,
};

/**
 * What stands in for the model in `skyline.car` until that has arrived, casts its shadow, and says where its lamps and
 * its driver are: a square coupe with round lamps behind and a large wing.
 */
const SKYLINE: Design = {
  ...MUSCLE,
  ...axles('skyline', 0.05),
  nose: 2.22,
  tail: -2.24,
  front: 1.62,
  rear: -1.75,
  squareF: 4.4,
  squareR: 5,
  belt: curve([
    [-2.24, 0.9],
    [-1.8, 0.935],
    [-1.3, 0.925],
    [-0.6, 0.875],
    [0, 0.85],
    [0.8, 0.83],
    [1.4, 0.78],
    [1.9, 0.71],
    [2.22, 0.63],
  ]),
  waist: 0.87,
  waistY: 0.6,
  haunch: [0.03, 0.04],
  flare: [0.03, 0.2],
  sill: [0.16, 0.04, 0.04],
  leanF: [0.5, -0.4, -0.5],
  leanR: [0.66, 0.3, 0.5],
  bulge: 0.035,
  cabin: {
    front: [0.86, 0.02],
    rear: [-1.72, -1.0],
    z: [0.765, 0.58],
    y: [0.85, 1.225],
    cornerF: 0.36,
    cornerR: 0.4,
    square: 3,
    bow: [0.035, 0.03, 0.03],
    rake: 0,
    roof: { y: 1.29, mid: -0.45, half: 0.6, drop: 0.04, side: 0.53 },
    windows: [
      [-1.2, -0.86, -0.6, -0.55],
      [-0.54, -0.5, 0.56, 0.02],
    ],
    screens: [0.88, 0.8],
    divided: false,
  },
  bright: shade(BLACK, 1.4),
  door: { front: 0.6, rear: -0.55, low: 0.25, handle: [-0.42, 0.76], second: null },
  repeater: [0.8, 0.64],
  gutter: false,
  mirror: [0.52, 0.94, 0.9],
  moulding: null,
  grille: { half: 0.34, low: 0.5, high: 0.58, bars: 2, upright: false },
  headLamps: [
    [0.66, 0.6, 0.066],
    [0.5, 0.6, 0.06],
  ],
  indicator: { z: [0.56, 0.7], y: 0.43 },
  bumpers: { front: null, rear: null },
  chin: [0.17, 0.86],
  panel: null,
  tailLamps: [
    [0.64, 0.8, 0.085],
    [0.46, 0.79, 0.07],
  ],
  tailBlocks: [],
  pipes: [],
  lip: 0.4,
  plates: { front: [0.36, 0.02], rear: [0.47, 0.012] },
  crestY: 0.62,
  core: [-1.9, 1.85, 0.62],
  cockpit: { at: [-0.12, -0.05, 0], scale: [1, 1, 1.04] },
  seat: [-0.03, -0.07, 0.73],
  wheels: { color: shade(BLACK, 1.3), spokes: 5, thick: 1.6, wide: 1.25, cap: 0.05, knobbly: false },
  glow: { front: 2.05, back: 2.15, low: 0.6, high: 0.81, side: 0.64 },
  eye: [0.38, 1.2, 0],
  chase: 1.03,
};

/**
 * A design with its lengths, heights and widths changed: `x` and `y` each say what a place becomes. The cars below were
 * drawn before there were models for them; now they stand in until those have arrived, and have to be of their size.
 */
function resized(d: Design, x: Pair, y: Pair, wide: number): Design {
  const X = (v: number): number => v * x[0] + x[1];
  const Y = (v: number): number => v * y[0] + y[1];
  const W = (v: number): number => v * wide;
  const lamp = ([z, h, r]: Triple): Triple => [W(z), Y(h), r];
  const bumper = (b: Bumper | null): Bumper | null => b && { ...b, y: Y(b.y), reach: X(b.reach) };
  const { cabin, door, glow, cockpit } = d;
  return {
    ...d,
    nose: X(d.nose),
    tail: X(d.tail),
    front: X(d.front),
    rear: X(d.rear),
    belt: (v) => Y(d.belt((v - x[1]) / x[0])),
    waist: W(d.waist),
    waistY: Y(d.waistY),
    sill: [Y(d.sill[0]), d.sill[1], d.sill[2]],
    leanF: [Y(d.leanF[0]), d.leanF[1], d.leanF[2]],
    leanR: [Y(d.leanR[0]), d.leanR[1], d.leanR[2]],
    cabin: {
      ...cabin,
      front: [X(cabin.front[0]), X(cabin.front[1])],
      rear: [X(cabin.rear[0]), X(cabin.rear[1])],
      z: [W(cabin.z[0]), W(cabin.z[1])],
      y: [Y(cabin.y[0]), Y(cabin.y[1])],
      roof: {
        ...cabin.roof,
        y: Y(cabin.roof.y),
        mid: X(cabin.roof.mid),
        half: cabin.roof.half * x[0],
        side: W(cabin.roof.side),
      },
      windows: cabin.windows.map(([a, b, e, f]) => [X(a), X(b), X(e), X(f)] as const),
    },
    door: {
      front: X(door.front),
      rear: X(door.rear),
      low: Y(door.low),
      handle: [X(door.handle[0]), Y(door.handle[1])],
      second: door.second && [X(door.second[0]), X(door.second[1])],
    },
    repeater: d.repeater && [X(d.repeater[0]), Y(d.repeater[1])],
    mirror: [X(d.mirror[0]), Y(d.mirror[1]), W(d.mirror[2])],
    moulding: d.moulding === null ? null : Y(d.moulding),
    grille: d.grille && { ...d.grille, half: W(d.grille.half), low: Y(d.grille.low), high: Y(d.grille.high) },
    headLamps: d.headLamps.map(lamp),
    faired: d.faired && { x: [X(d.faired.x[0]), X(d.faired.x[1])], z: [W(d.faired.z[0]), W(d.faired.z[1])] },
    indicator: { z: [W(d.indicator.z[0]), W(d.indicator.z[1])], y: Y(d.indicator.y) },
    bumpers: { front: bumper(d.bumpers.front), rear: bumper(d.bumpers.rear) },
    chin: d.chin && [Y(d.chin[0]), W(d.chin[1])],
    panel: d.panel && { half: W(d.panel.half), low: Y(d.panel.low), high: Y(d.panel.high) },
    tailLamps: d.tailLamps.map(lamp),
    tailBlocks: d.tailBlocks.map((b) => ({ z: [W(b.z[0]), W(b.z[1])], y: [Y(b.y[0]), Y(b.y[1])] })),
    pipes: d.pipes.map(([h, z]) => [Y(h), W(z)] as const),
    plates: {
      front: [Y(d.plates.front[0]), d.plates.front[1]],
      rear: [Y(d.plates.rear[0]), d.plates.rear[1]],
    },
    crestY: Y(d.crestY),
    core: [X(d.core[0]), X(d.core[1]), Y(d.core[2])],
    cockpit: {
      at: [X(cockpit.at[0]), Y(cockpit.at[1]), W(cockpit.at[2])],
      scale: [cockpit.scale[0], cockpit.scale[1] * y[0], cockpit.scale[2] * wide],
    },
    glow: {
      front: X(glow.front),
      back: -X(-glow.back),
      low: Y(glow.low),
      high: Y(glow.high),
      side: W(glow.side),
    },
  };
}

/** Of a Mustang's length. */
const RONDINE: Design = {
  ...resized(MUSCLE, [0.97, -0.05], [0.968, -0.042], 1),
  seat: [0.06, -0.09, 0],
  eye: [0.2, 1.13, 0],
};

/** Of an Abarth's. */
const CICALA: Design = {
  ...resized(TOWN, [1.2, 0.07], [1.05, 0], 1.12),
  ...axles('cicala', 0.04),
  seat: [0.05, 0, 0],
  eye: [0.55, 1.3, 0],
};

/** Of an Aventador's. */
const SAETTA: Design = {
  ...resized(WEDGE, [1.135, -0.12], [1, 0], 1.08),
  ...axles('saetta', 0.036),
  seat: [0.08, -0.2, -0.02],
  eye: [1.0, 1.06, 0],
};

/** Of a Raptor's: lower than it was, and longer behind. */
const COLOSSO: Design = {
  ...resized(PICKUP, [1.14, -0.13], [1.18, -0.805], 1.06),
  ...axles('colosso', 0.08),
  wheels: { ...PICKUP.wheels, color: shade(BLACK, 1.3), wide: 1.5, lugs: 0, knobbly: true },
  seat: [0.45, 0.38, -0.12],
  eye: [0.75, 1.72, 0],
  chase: 1.25,
};

/** Two people, four at a push, and an engine behind them no bigger than a suitcase. */
const PULCE: Design = {
  ...TOWN,
  ...axles('pulce', 0.036),
  nose: 1.6,
  tail: -1.62,
  front: 0.85,
  rear: -0.85,
  squareF: 2.6,
  squareR: 2.7,
  belt: curve([
    [-1.62, 0.72],
    [-1.3, 0.8],
    [-0.8, 0.845],
    [0, 0.85],
    [0.6, 0.84],
    [1, 0.8],
    [1.3, 0.735],
    [1.6, 0.64],
  ]),
  waist: 0.665,
  waistY: 0.5,
  haunch: [0.02, 0.03],
  flare: [0.03, 0.16],
  sill: [0.2, 0.05, 0.06],
  leanF: [0.44, -0.75, -0.7],
  leanR: [0.44, 0.75, 0.35],
  crown: 0.06,
  crest: 0.012,
  cabin: {
    ...TOWN.cabin,
    front: [0.64, 0.2],
    rear: [-1.3, -0.82],
    z: [0.61, 0.485],
    y: [0.845, 1.28],
    roof: { y: 1.38, mid: -0.32, half: 0.62, drop: 0.055, side: 0.46 },
    windows: [
      [-0.95, -0.76, -0.42, -0.4],
      [-0.34, -0.32, 0.44, 0.1],
    ],
    screens: [0.86, 0.74],
  },
  door: { front: 0.5, rear: -0.38, low: 0.27, handle: [-0.24, 0.73], second: null },
  repeater: [0.66, 0.66],
  mirror: [0.42, 0.95, 0.74],
  moulding: 0.29,
  headLamps: [[0.47, 0.6, 0.086]],
  indicator: { z: [0.42, 0.51], y: 0.425 },
  bumpers: {
    front: { y: 0.31, reach: 1.32, size: 0.7, posts: 0.22 },
    rear: { y: 0.32, reach: -1.34, size: 0.7, posts: 0.24 },
  },
  tailLamps: [[0.49, 0.53, 0.05]],
  pipes: [[0.21, -0.3]],
  plates: { front: [0.31, 0.075], rear: [0.5, 0.012] },
  crestY: 0.575,
  core: [-1.25, 1.24, 0.6],
  cockpit: { at: [-0.12, 0.05, 0], scale: [0.84, 0.95, 0.8] },
  wheels: { color: CREAM, spokes: 0, thick: 1, wide: 0.72, cap: 0.12, knobbly: false },
  glow: { front: 1.45, back: 1.5, low: 0.55, high: 0.53, side: 0.46 },
  eye: [0.38, 1.17, 0],
  chase: 0.86,
};

/** Wings that stand proud of the bonnet, a back that runs down in one line, and hips. */
const FALCO: Design = {
  ...BASE,
  ...axles('falco', 0.042),
  nose: 2.16,
  tail: -1.98,
  front: 1.22,
  rear: -1.05,
  squareF: 2.8,
  squareR: 3,
  belt: curve([
    [-1.98, 0.71],
    [-1.6, 0.83],
    [-1.1, 0.9],
    [-0.5, 0.875],
    [0.1, 0.85],
    [0.8, 0.835],
    [1.33, 0.795],
    [1.75, 0.71],
    [2.16, 0.56],
  ]),
  waist: 0.825,
  waistY: 0.58,
  haunch: [0.02, 0.075],
  flare: [0.045, 0.2],
  sill: [0.2, 0.03, 0.1],
  shoulderIn: [0.12, 0.2],
  shoulderUp: [0.1, 0.13],
  leanF: [0.42, -0.9, -0.8],
  leanR: [0.52, 0.5, 0.3],
  crown: 0.012,
  crest: 0.05,
  bulge: 0,
  hollow: 0.03,
  cabin: {
    front: [0.82, 0.24],
    rear: [-1.72, -0.5],
    z: [0.72, 0.53],
    y: [0.85, 1.21],
    cornerF: 0.4,
    cornerR: 0.5,
    square: 2.6,
    bow: [0.035, 0.11, 0.035],
    rake: 0,
    roof: { y: 1.29, mid: -0.18, half: 0.62, drop: 0.045, side: 0.5 },
    windows: [
      [-1.0, -0.58, -0.47, -0.41],
      [-0.42, -0.36, 0.6, 0.12],
    ],
    screens: [0.88, 0.72],
    divided: false,
  },
  bright: SATIN,
  door: { front: 0.62, rear: -0.46, low: 0.27, handle: [-0.32, 0.74], second: null },
  repeater: null,
  vents: false,
  gutter: false,
  flaps: false,
  mirror: [0.55, 0.95, 0.88],
  moulding: null,
  grille: null,
  headLamps: [[0.6, 0.665, 0.105]],
  indicator: { z: [0.46, 0.68], y: 0.405 },
  ducts: [0.42, 0.29],
  bumpers: {
    front: { y: 0.33, reach: 1.78, size: 0.9, posts: null },
    rear: { y: 0.4, reach: -1.6, size: 0.9, posts: 0.3 },
  },
  chin: [0.225, 0.78],
  panel: { half: 0.7, low: 0.535, high: 0.64 },
  tailLamps: [],
  tailBlocks: [{ z: [0.4, 0.68], y: [0.545, 0.63] }],
  reverse: null,
  pipes: [
    [0.25, 0.42],
    [0.25, -0.42],
  ],
  tuck: 0.09,
  lip: 0,
  plates: { front: [0.33, 0.1], rear: [0.585, 0.014] },
  crestY: 0.53,
  core: [-1.6, 1.6, 0.58],
  cockpit: { at: [0.02, -0.02, 0], scale: [0.92, 0.95, 1] },
  wheels: { color: shade(BLACK, 1.6), spokes: 5, thick: 2.4, wide: 1.25, cap: 0.05, knobbly: false },
  glow: { front: 1.95, back: 1.85, low: 0.64, high: 0.59, side: 0.58 },
  eye: [0.5, 1.13, 0],
  chase: 0.97,
};

/** Drawn with a ruler, then given arches for the tyres of a rally car. */
const LUPO: Design = {
  ...BASE,
  ...axles('lupo', 0.056),
  nose: 1.98,
  tail: -1.9,
  front: 1.6,
  rear: -1.62,
  squareF: 5,
  squareR: 6,
  belt: curve([
    [-1.9, 0.93],
    [-1.2, 0.925],
    [-0.4, 0.9],
    [0.4, 0.88],
    [1, 0.86],
    [1.5, 0.82],
    [1.98, 0.765],
  ]),
  waist: 0.775,
  waistY: 0.62,
  under: 0.3,
  tumble: 0.35,
  haunch: [0.03, 0.03],
  flare: [0.085, 0.13],
  sill: [0.235, 0.03, 0.07],
  shoulderIn: [0.07, 0.09],
  shoulderUp: [0.06, 0.07],
  leanF: [0.62, -0.25, -0.35],
  leanR: [0.7, 0.2, 0.1],
  crown: 0.018,
  crest: 0,
  bulge: 0.05,
  cabin: {
    front: [0.8, 0.22],
    rear: [-1.84, -1.42],
    z: [0.72, 0.575],
    y: [0.89, 1.31],
    cornerF: 0.24,
    cornerR: 0.2,
    square: 3.2,
    bow: [0.02, 0.015, 0.015],
    rake: -0.015,
    roof: { y: 1.38, mid: -0.55, half: 0.9, drop: 0.03, side: 0.54 },
    windows: [
      [-1.46, -1.27, -1.08, -1.0],
      [-1.0, -0.95, -0.36, -0.36],
      [-0.28, -0.28, 0.56, 0.12],
    ],
    screens: [0.9, 0.84],
    divided: false,
  },
  bright: SATIN,
  door: { front: 0.62, rear: -0.31, low: 0.29, handle: [-0.18, 0.77], second: [-0.33, -0.94] },
  repeater: [0.72, 0.62],
  vents: false,
  gutter: true,
  flaps: true,
  mirror: [0.55, 0.99, 0.88],
  moulding: 0.32,
  grille: { half: 0.71, low: 0.555, high: 0.725, bars: 4, upright: false },
  headLamps: [
    [0.6, 0.64, 0.072],
    [0.43, 0.64, 0.06],
  ],
  indicator: { z: [0.5, 0.68], y: 0.475 },
  ducts: [0.5, 0.31],
  bumpers: {
    front: { y: 0.4, reach: 1.66, size: 1.25, posts: null },
    rear: { y: 0.43, reach: -1.7, size: 1.25, posts: null },
  },
  chin: [0.255, 0.74],
  panel: null,
  tailLamps: [],
  tailBlocks: [
    { z: [0.42, 0.54], y: [0.63, 0.76] },
    { z: [0.56, 0.71], y: [0.63, 0.76] },
  ],
  reverse: null,
  pipes: [
    [0.27, 0.42],
    [0.27, 0.5],
  ],
  tuck: 0.09,
  lip: 0,
  plates: { front: [0.4, 0.115], rear: [0.69, 0.014] },
  crestY: 0.775,
  core: [-1.7, 1.75, 0.66],
  cockpit: { at: [-0.1, 0.04, 0], scale: [0.98, 1.02, 0.98] },
  wheels: { color: CREAM, spokes: 8, thick: 1.5, wide: 1.2, cap: 0.05, knobbly: false },
  glow: { front: 1.95, back: 1.92, low: 0.64, high: 0.7, side: 0.56 },
  eye: [0.48, 1.2, 0],
  chase: 0.98,
};

/** A loaf of bread with a holiday in it. */
const LUMACA: Design = {
  ...BASE,
  ...axles('lumaca', 0.05),
  nose: 2.12,
  tail: -2.1,
  front: 1.62,
  rear: -1.62,
  squareF: 3.4,
  squareR: 3.6,
  belt: curve([
    [-2.1, 1.16],
    [-1, 1.17],
    [0, 1.17],
    [1.2, 1.17],
    [2.12, 1.15],
  ]),
  waist: 0.83,
  waistY: 0.78,
  under: 0.14,
  tumble: 0.12,
  haunch: [0, 0],
  flare: [0.02, 0.12],
  sill: [0.3, 0.02, 0.04],
  shoulderIn: [0.05, 0.07],
  shoulderUp: [0.045, 0.05],
  leanF: [0.72, -0.16, -0.22],
  leanR: [0.72, 0.12, 0.08],
  crown: 0.01,
  crest: 0,
  bulge: 0,
  cabin: {
    front: [2.05, 1.78],
    rear: [-2.02, -1.9],
    z: [0.785, 0.69],
    y: [1.17, 1.77],
    cornerF: 0.5,
    cornerR: 0.42,
    square: 3,
    bow: [0.03, 0.02, 0.02],
    rake: 0,
    roof: { y: 1.93, mid: -0.06, half: 1.9, drop: 0.06, side: 0.62 },
    windows: [
      [-1.56, -1.53, -0.86, -0.86],
      [-0.72, -0.72, 0.04, 0.04],
      [0.18, 0.18, 0.86, 0.86],
      [1.0, 1.0, 1.56, 1.4],
    ],
    screens: [0.86, 0.7],
    divided: false,
  },
  upper: CREAM,
  door: { front: 1.6, rear: 0.94, low: 0.42, handle: [1.04, 0.98], second: [0.86, -0.0] },
  repeater: null,
  vents: false,
  gutter: true,
  flaps: false,
  mirror: [1.62, 1.34, 0.98],
  moulding: 0.42,
  grille: null,
  headLamps: [[0.56, 0.86, 0.108]],
  indicator: { z: [0.5, 0.6], y: 1.05 },
  ducts: null,
  bumpers: {
    front: { y: 0.46, reach: 1.72, size: 1.15, posts: 0.4 },
    rear: { y: 0.46, reach: -1.76, size: 1.15, posts: 0.4 },
  },
  chin: null,
  panel: null,
  tailLamps: [[0.66, 0.72, 0.062]],
  reverse: null,
  pipes: [[0.29, -0.4]],
  tuck: 0.09,
  lip: 0,
  plates: { front: [0.46, 0.105], rear: [0.76, 0.014] },
  crestY: 0.9,
  core: [-1.75, 1.75, 1.05],
  cockpit: { at: [1.1, 0.46, 0], scale: [0.9, 1, 1.06] },
  wheels: { color: CREAM, spokes: 0, thick: 1, wide: 0.9, cap: 0.14, knobbly: false },
  glow: { front: 1.98, back: 2.05, low: 0.85, high: 0.72, side: 0.56 },
  eye: [1.7, 1.62, 0],
  chase: 1.2,
};

export const DESIGNS: Record<CarId, Design> = {
  rondine: RONDINE,
  cicala: CICALA,
  saetta: SAETTA,
  mulo: MULO,
  colosso: COLOSSO,
  skyline: SKYLINE,
  falco: FALCO,
  lupo: LUPO,
  pulce: PULCE,
  lumaca: LUMACA,
};
