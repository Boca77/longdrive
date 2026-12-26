/** What each wheel throws up: which stuff, and how much of it, from the ground it rolls over. */
import { clamp01, smoothstep } from '../core/math';
import { Surface } from '../world/surfaces';

/** Everything that can come off a tyre. The first few hang in the air; the rest fly and fall. */
export const CLOUDS = ['smoke', 'dust', 'haze', 'mist', 'powder'] as const;
export const BITS = [
  'rubber',
  'grit',
  'pebbles',
  'soil',
  'mud',
  'blades',
  'straw',
  'sand',
  'drops',
  'snow',
] as const;
export type Cloud = (typeof CLOUDS)[number];
export type Bit = (typeof BITS)[number];
export type Stuff = Cloud | Bit;

export interface Rolling {
  /** Metres per second. */
  speed: number;
  /** 0..1 how hard the tyre slides or spins. */
  slip: number;
  /** 0..1 of water and snow lying about. */
  wet: number;
  snow: number;
}

/** Leaves out whatever there is next to nothing of. */
const worthwhile = (rates: Partial<Record<Stuff, number>>): Partial<Record<Stuff, number>> =>
  Object.fromEntries(Object.entries(rates).filter(([, rate]) => rate > 0.01));

/** Pieces a second from one wheel. */
export function kickedUp(
  surface: Surface,
  { speed, slip, wet, snow }: Rolling,
): Partial<Record<Stuff, number>> {
  const roll = smoothstep(3, 18, speed);
  const fast = smoothstep(7, 30, speed);
  if (surface === Surface.Snow) snow = 1;
  if (surface === Surface.Ice) {
    return worthwhile({ powder: fast * 8 + slip * 26, snow: roll * 8 + slip * 110 });
  }
  if (surface === Surface.Water) {
    const wade = smoothstep(0.8, 9, speed);
    return worthwhile({ drops: wade * 340 + slip * 40, mist: wade * 52 });
  }
  const dry = (1 - clamp01(wet)) * (1 - clamp01(snow));
  // Snow covers the ground, though a sliding tyre digs through it.
  const bare = 1 - clamp01(snow) * (1 - 0.35 * slip);
  const out: Partial<Record<Stuff, number>> = {};
  let paved = 1;
  switch (surface) {
    case Surface.Asphalt:
      out.smoke = smoothstep(0.38, 0.9, slip) * 34 * dry;
      out.rubber = smoothstep(0.5, 0.95, slip) * 26 * dry;
      break;
    case Surface.Pavement:
    case Surface.Plaza:
    case Surface.Cobble:
      out.smoke = smoothstep(0.42, 0.95, slip) * 22 * dry;
      out.grit = (roll * 9 + slip * 30) * dry;
      break;
    case Surface.Grass:
      paved = 0;
      out.blades = (roll * 95 + slip * 120) * bare;
      out.soil = (roll * 34 + slip * 90) * bare;
      out.dust = (roll * 9 + slip * 12) * dry;
      break;
    case Surface.Field:
      paved = 0;
      out.straw = (roll * 110 + slip * 110) * bare;
      out.soil = (roll * 48 + slip * 90) * bare;
      out.dust = (roll * 26 + slip * 14) * dry;
      break;
    case Surface.Dirt:
      paved = 0;
      out.pebbles = (roll * 85 + slip * 120) * bare;
      out.dust = (roll * 46 + slip * 18) * dry;
      break;
    case Surface.Sand:
      paved = 0;
      out.sand = (roll * 300 + slip * 200) * bare;
      out.haze = (roll * 44 + slip * 18) * dry;
      break;
  }
  if (wet > 0 && !paved) {
    // Earth turns to mud.
    out.mud = ((out.soil ?? 0) + 0.6 * (out.pebbles ?? 0) + 0.15 * (out.sand ?? 0)) * clamp01(wet);
    if (out.soil) out.soil *= 1 - clamp01(wet);
  }
  // Water stands on roads, and soaks away elsewhere.
  const puddle = clamp01(wet) * (paved ? 1 : 0.45);
  out.drops = puddle * (smoothstep(4, 20, speed) * 95 + slip * 40);
  out.mist = puddle * fast * 24;
  const deep = clamp01(snow) * (paved ? 0.7 : 1);
  out.snow = deep * (roll * 75 + slip * 90);
  out.powder = deep * (smoothstep(4, 24, speed) * 22 + slip * 14);
  return worthwhile(out);
}

export type Rgb = readonly [number, number, number];

interface Make {
  /** Colour, how much of the ground's own colour goes into it, and how much it varies. */
  tint: Rgb;
  ground: number;
  vary: number;
  size: readonly [number, number];
  /** Upward speed, and the share of the car's speed it takes along. */
  up: readonly [number, number];
  carry: number;
  spread: number;
}

export interface CloudMake extends Make {
  strength: number;
  life: readonly [number, number];
}

export interface BitMake extends Make {
  /** 0 a lump, 1 a blade, 2 a drop. */
  shape: 0 | 1 | 2;
  /** How the air slows it, how fast it falls, and how long it lies about. */
  drag: number;
  fall: number;
  linger: number;
}

const rgb = (hex: number): Rgb =>
  [hex >> 16, (hex >> 8) & 255, hex & 255].map((v) => (v / 255) ** 2.2) as unknown as Rgb;

export const CLOUD_MAKES: Record<Cloud, CloudMake> = {
  smoke: {
    tint: rgb(0xfff3e4),
    ground: 0,
    vary: 0.05,
    size: [0.5, 0.85],
    up: [0.5, 1.4],
    carry: 0.22,
    spread: 1.6,
    strength: 0.46,
    life: [0.9, 1.8],
  },
  dust: {
    tint: rgb(0xf6d9aa),
    ground: 0.12,
    vary: 0.12,
    size: [0.55, 1.1],
    up: [0.5, 1.5],
    carry: 0.42,
    spread: 1.7,
    strength: 0.32,
    life: [1, 2.2],
  },
  haze: {
    tint: rgb(0xffeecb),
    ground: 0.1,
    vary: 0.08,
    size: [0.45, 0.9],
    up: [0.4, 1.1],
    carry: 0.44,
    spread: 1.5,
    strength: 0.32,
    life: [0.5, 1.1],
  },
  mist: {
    tint: rgb(0xf4f6fa),
    ground: 0,
    vary: 0.04,
    size: [0.35, 0.8],
    up: [0.5, 1.3],
    carry: 0.4,
    spread: 1.8,
    strength: 0.36,
    life: [0.35, 0.85],
  },
  powder: {
    tint: rgb(0xffffff),
    ground: 0,
    vary: 0.03,
    size: [0.35, 0.7],
    up: [0.6, 1.7],
    carry: 0.42,
    spread: 1.8,
    strength: 0.55,
    life: [0.5, 1.1],
  },
};

export const BIT_MAKES: Record<Bit, BitMake> = {
  rubber: {
    shape: 0,
    tint: rgb(0x2b2830),
    ground: 0,
    vary: 0.2,
    size: [0.01, 0.024],
    up: [0.8, 2.4],
    carry: 0.45,
    spread: 1.8,
    drag: 1.2,
    fall: 9.8,
    linger: 0.9,
  },
  grit: {
    shape: 0,
    tint: rgb(0xb9ab98),
    ground: 0,
    vary: 0.25,
    size: [0.008, 0.02],
    up: [0.8, 2.4],
    carry: 0.45,
    spread: 1.8,
    drag: 1.1,
    fall: 9.8,
    linger: 0.5,
  },
  pebbles: {
    shape: 0,
    tint: rgb(0xa8916f),
    ground: 0.4,
    vary: 0.35,
    size: [0.01, 0.042],
    up: [1.4, 3.8],
    carry: 0.5,
    spread: 2,
    drag: 0.7,
    fall: 9.8,
    linger: 0.8,
  },
  soil: {
    shape: 0,
    tint: rgb(0x6e4a2c),
    ground: 0.15,
    vary: 0.3,
    size: [0.016, 0.065],
    up: [1.4, 3.9],
    carry: 0.5,
    spread: 1.7,
    drag: 0.8,
    fall: 9.8,
    linger: 1.1,
  },
  mud: {
    shape: 0,
    tint: rgb(0x47301e),
    ground: 0.08,
    vary: 0.25,
    size: [0.016, 0.07],
    up: [1.5, 4.2],
    carry: 0.5,
    spread: 1.7,
    drag: 0.8,
    fall: 9.8,
    linger: 0.8,
  },
  blades: {
    shape: 1,
    tint: rgb(0x9cc23e),
    ground: 0.2,
    vary: 0.35,
    size: [0.04, 0.09],
    up: [1.5, 3.8],
    carry: 0.45,
    spread: 2.2,
    drag: 2.6,
    fall: 7,
    linger: 1.2,
  },
  straw: {
    shape: 1,
    tint: rgb(0xe0b64e),
    ground: 0.5,
    vary: 0.3,
    size: [0.04, 0.09],
    up: [1.6, 4],
    carry: 0.45,
    spread: 2.3,
    drag: 2.8,
    fall: 6.5,
    linger: 1.2,
  },
  sand: {
    shape: 0,
    tint: rgb(0xf0d09a),
    ground: 0.2,
    vary: 0.3,
    size: [0.007, 0.022],
    up: [1.2, 4],
    carry: 0.42,
    spread: 1.5,
    drag: 1.5,
    fall: 9.8,
    linger: 0.3,
  },
  drops: {
    shape: 2,
    tint: rgb(0xdfeaf2),
    ground: 0,
    vary: 0.1,
    size: [0.005, 0.013],
    up: [1, 4],
    carry: 0.48,
    spread: 2,
    drag: 1.1,
    fall: 9.8,
    linger: 0.06,
  },
  snow: {
    shape: 0,
    tint: rgb(0xf4f8ff),
    ground: 0,
    vary: 0.06,
    size: [0.012, 0.05],
    up: [1.2, 3.4],
    carry: 0.46,
    spread: 1.8,
    drag: 1.4,
    fall: 8.5,
    linger: 0.6,
  },
};

/** Colour of the track a tyre leaves behind. */
export function trackTone(surface: Surface, snow: number): Rgb {
  if (surface === Surface.Ice) return [0.72, 0.8, 0.88];
  if (snow > 0.35 || surface === Surface.Snow) return [0.2, 0.22, 0.29];
  switch (surface) {
    case Surface.Grass:
      return [0.1, 0.095, 0.03];
    case Surface.Sand:
      return [0.42, 0.28, 0.14];
    case Surface.Field:
    case Surface.Dirt:
    case Surface.Water:
      return [0.16, 0.09, 0.045];
    default:
      return [0.022, 0.017, 0.028];
  }
}
