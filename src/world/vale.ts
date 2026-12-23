/**
 * The forest valley in the north-east: a bowl of woodland with mountain tops all the way round it.
 *
 * Its rim is laid out by hand, as a ring of points seen from the middle; everything between them
 * follows a smooth curve. What stands outside the rim is there to be looked at.
 */
import { clamp01, lerp, noise2, smoothstep, swirl2 } from '../core/math';

/** The middle of the valley floor. */
export const VALE = { x: 1090, z: -975 } as const;

/** The highest place to park, levelled off for the purpose. */
export const SUMMIT = { x: 937, z: -621, r: 24, y: 206 } as const;

/**
 * The rim, every 22.5 degrees from the east round by the south: how far off it is, how high it
 * stands, and how far it takes to come down on the outside.
 */
const RIM: readonly (readonly [number, number, number])[] = [
  [430, 198, 140],
  [425, 184, 200],
  [400, 174, 210],
  [380, 190, 200],
  [365, 201, 190],
  [375, 207, 190],
  [400, 158, 160],
  [385, 106, 100],
  [395, 146, 120],
  [410, 186, 170],
  [405, 204, 170],
  [345, 220, 160],
  [306, 226, 140],
  [326, 228, 140],
  [400, 220, 150],
  [430, 208, 150],
];

/** Everything the valley and its slopes touch lies in here. */
export const VALE_BOX = { x0: 420, x1: 1664, z0: -1408, z1: -300 } as const;

/** How far it is across the slopes, from the crest down to the floor. */
const FLANK = 215;
const FLOOR = 74;

/** Bare horns that stand over the rim. */
const HORNS: readonly { x: number; z: number; y: number; r: number }[] = [
  { x: 1180, z: -1372, y: 306, r: 150 },
  { x: 980, z: -1368, y: 284, r: 120 },
  { x: 742, z: -1352, y: 272, r: 150 },
  { x: 1480, z: -1330, y: 318, r: 190 },
  { x: 1612, z: -1120, y: 290, r: 150 },
  { x: 1590, z: -860, y: 268, r: 140 },
  { x: 1500, z: -640, y: 250, r: 140 },
  { x: 590, z: -1130, y: 246, r: 130 },
  { x: 1090, z: -560, y: 232, r: 85 },
];

/** Reads a column of the rim at an angle, smoothly. */
function rim(angle: number, column: 0 | 1 | 2): number {
  const n = RIM.length;
  const t = ((angle / (Math.PI * 2)) * n + n * 2) % n;
  const i = Math.floor(t);
  const f = t - i;
  const at = (k: number): number => RIM[(i + k + n) % n]![column];
  const [a, b, c, d] = [at(-1), at(0), at(1), at(2)];
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}

/** Where the crest runs, seen from the middle of the valley. */
export function crestAt(angle: number): { x: number; z: number; y: number } {
  const r = rim(angle, 0);
  return { x: VALE.x + Math.cos(angle) * r, z: VALE.z + Math.sin(angle) * r, y: rim(angle, 1) };
}

/** Metres past the crest (negative within the valley), and the room the outer slopes take. */
function past(x: number, z: number): { over: number; r: number; angle: number; foot: number } {
  const dx = x - VALE.x;
  const dz = z - VALE.z;
  const r = Math.hypot(dx, dz);
  const angle = Math.atan2(dz, dx);
  return { over: r - rim(angle, 0), r, angle, foot: rim(angle, 2) };
}

const far = (x: number, z: number): boolean => x < VALE_BOX.x0 || z > VALE_BOX.z1;

/** 1 inside the rim, falling to 0 at the foot of its outer slopes. */
export function inVale(x: number, z: number): number {
  if (far(x, z)) return 0;
  const { over, foot } = past(x, z);
  return smoothstep(foot, 0, over);
}

/** Lays the valley and its rim into the land, given how high the land is without them. */
export function carveVale(x: number, z: number, h: number): number {
  if (far(x, z)) return h;
  const { over, r, angle, foot } = past(x, z);
  if (over < foot) {
    const top = rim(angle, 1);
    // Spurs and gullies down the slopes, dying out along the crest and on the floor.
    const wx = x + 40 * swirl2(x * 0.004, z * 0.004, 91);
    const wz = z + 40 * swirl2(x * 0.004, z * 0.004, 92);
    const spur = 1 - Math.min(1, Math.abs(swirl2(wx * 0.009, wz * 0.009, 93)) * 1.7);
    const t = clamp01(over < 0 ? 1 + over / FLANK : 1 - over / foot);
    const s = lerp(t, smoothstep(0, 1, t), 0.75);
    const low =
      over < 0
        ? FLOOR +
          9 * noise2(x * 0.0075, z * 0.0075, 94) +
          2.5 * noise2(x * 0.024, z * 0.024, 95) +
          10 * (r / 330) ** 2
        : h;
    h = lerp(low, top + 5 * noise2(x * 0.012, z * 0.012, 96), s) + (spur - 0.45) * 92 * s * (1 - s);
  }
  for (const p of HORNS) {
    const d = Math.hypot(x - p.x, z - p.z) / p.r;
    if (d >= 1 || h > p.y) continue;
    // Steep near the top, and ridged all the way down.
    const rough = 0.09 * swirl2(x * 0.017, z * 0.017, 97) + 0.03 * swirl2(x * 0.05, z * 0.05, 98);
    h = lerp(h, p.y, clamp01((1 - d) ** 1.35 + rough * smoothstep(1, 0.7, d)));
  }
  const d = Math.hypot(x - SUMMIT.x, z - SUMMIT.z);
  return lerp(h, SUMMIT.y, smoothstep(SUMMIT.r + 34, SUMMIT.r + 2, d));
}
