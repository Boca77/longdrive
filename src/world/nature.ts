/** Untouched landscape: the height the land would have if nobody had built on it. */
import { clamp01, fbm, lerp, noise2, smoothstep, swirl2 } from '../core/math';

/** Half the side of the square playable map, in metres. */
export const MAP_HALF = 1408;
export const SEA_LEVEL = 0;
/** Heights within this of the sea are flattened into sand. */
const BEACH = 4.6;

/** Centre line of the river gorge that the highway and hill road bridge over. */
export const gorgeX = (z: number): number => 596 + 34 * Math.sin(z * 0.0072 + 0.6);

/** Signed distance past the shoreline (positive is out to sea). */
export const shoreDistance = (x: number, z: number): number =>
  z - (492 + 30 * noise2(x * 0.0045, 3.7, 11) + 9 * noise2(x * 0.021, 8.1, 12));

/** 0 on the plain to 1 in the high mountains. */
export function mountain(x: number, z: number): number {
  const wobble = 46 * noise2(x * 0.0045, z * 0.0045, 47);
  return Math.max(
    smoothstep(610, 1080, -z + wobble),
    smoothstep(846, 1060, x + wobble * 0.3),
    smoothstep(1110, 1330, -x + wobble),
  );
}

/** Where the stream springs, and where it meets the tidal reach of the gorge. */
export const STREAM = { from: -842, to: -398 } as const;
/** Length of one pool and the fall below it, metres. */
const POOL = 36;

/** Turns the even fall of the gorge floor into pools joined by cascades. */
function terrace(z: number): number {
  if (z < STREAM.from - 40 || z > STREAM.to + 6) return 0;
  const fall =
    0.075 * smoothstep(-400, -470, z) + 0.09 * smoothstep(-540, -640, z) + 0.2 * smoothstep(-700, -790, z);
  const t = z / POOL - Math.floor(z / POOL);
  return fall * POOL * (t - smoothstep(0.74, 0.97, t));
}

/** `gorge` off gives the lie of the land from rim to rim, for roads that bridge it. */
export function naturalHeight(x: number, z: number, gorge = true): number {
  let h = 17 + 8.5 * fbm(x * 0.0031, z * 0.0031, 3, 21) + 1.1 * noise2(x * 0.017, z * 0.017, 25);

  // Land climbs gently to the north into wooded hills.
  const north = smoothstep(-230, -720, z);
  h += north * (18 + 20 * noise2(x * 0.0052, z * 0.0052, 31));

  // Mountains wall in every side but the sea; the northern range is broad enough to drive into.
  const m = mountain(x, z);
  if (m > 0) {
    // Ridges that branch into spurs, each octave turned and pushed about by the last.
    const wx = x + 70 * swirl2(x * 0.0021, z * 0.0021, 41);
    const wz = z + 70 * swirl2(x * 0.0021, z * 0.0021, 42);
    const crest = (k: number, turn: number, seed: number): number => {
      const c = Math.cos(turn) * k;
      const s = Math.sin(turn) * k;
      return 1 - Math.min(1, Math.abs(swirl2(wx * c - wz * s, wx * s + wz * c, seed)) * 1.5);
    };
    const main = crest(0.0024, 0.5, 43);
    const spur = crest(0.0056, 1.3, 44);
    const rib = crest(0.0135, 2.2, 45);
    h += m * (16 + 128 * main * main + (18 + 52 * main) * spur * spur + (6 + 20 * main * spur) * rib);
    h += m * m * 6 * swirl2(x * 0.035, z * 0.035, 46);
  }

  // River gorge.
  const g = (x - gorgeX(z)) / 40;
  if (gorge && Math.abs(g) < 3.2) {
    const depth = 21 * smoothstep(-760, -480, z);
    h -= depth * Math.exp(-g * g * g * g * 1.2 - g * g * 0.35);
    h += terrace(z) * Math.exp(-g * g * g * g * 3);
  }

  // Sea to the south.
  const shore = shoreDistance(x, z);
  if (shore > -70) {
    h = lerp(h, -11, smoothstep(-52, 62, shore));
    // Ease the slope near the waterline into a beach.
    const t = clamp01(Math.abs(h) / BEACH);
    h *= 0.34 + 0.66 * t;
  }
  return h;
}
