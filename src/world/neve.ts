/**
 * Nevola: a village by a frozen lake, in a high basin between the pass and the city where the snow
 * never melts.
 *
 * As with the forest valley, the rim is laid out by hand as a ring of points seen from the middle.
 * It has a gap in the west, where the road comes up from the city. From the pass there is a tunnel.
 */
import { clamp01, lerp, noise2, smoothstep, swirl2, TAU } from '../core/math';

/** The middle of the basin, and how high its floor lies. */
export const NEVE = { x: -900, z: -1110, y: 157 } as const;

/** The lake: its middle, its half lengths, how it lies, and the level of the ice. */
export const LAKE = { x: -912, z: -1142, a: 84, b: 50, turn: -0.12, y: 154.4 } as const;

/** Where the wheels run on it: just proud of the bed, so that the two never fight over a pixel. */
export const ICE = LAKE.y + 0.1;

/**
 * The rim, every 22.5 degrees from the east round by the south: how far off it is, how high it
 * stands, and how far it takes to come down on the outside.
 */
const RIM: readonly (readonly [number, number, number])[] = [
  [256, 212, 130],
  [256, 206, 100],
  [250, 226, 92],
  [244, 236, 100],
  [242, 238, 130],
  [250, 244, 160],
  [262, 216, 210],
  [268, 178, 270],
  [270, 163, 290],
  [280, 214, 220],
  [290, 262, 180],
  [276, 276, 160],
  [262, 268, 160],
  [268, 272, 160],
  [284, 250, 120],
  [266, 214, 130],
];

/** The mountain the village lives under, and those on either side of it. */
const PEAKS: readonly { x: number; z: number; y: number; r: number }[] = [
  { x: -930, z: -1478, y: 408, r: 262 },
  { x: -1138, z: -1378, y: 322, r: 170 },
  { x: -724, z: -1392, y: 308, r: 160 },
  { x: -1010, z: -868, y: 262, r: 96 },
  { x: -776, z: -884, y: 252, r: 78 },
];

/** Level places, eased towards the height the road has there: the bends of the western slope, and such. */
const LEDGES: readonly { x: number; z: number; y: number; r: number }[] = [
  { x: -1204, z: -1012, y: 144, r: 74 },
  { x: -1244, z: -898, y: 126, r: 98 },
  { x: -1344, z: -886, y: 72, r: 80 },
  { x: -1392, z: -906, y: 78, r: 44 },
  { x: -1446, z: -944, y: 98, r: 46 },
  { x: -1494, z: -920, y: 91, r: 66 },
  // Where the church stands.
  { x: -912, z: -1242, y: 159, r: 66 },
];

/** Everything that is any different for the basin being there lies in here. */
export const NEVE_BOX = { x0: -1500, x1: -520, z0: -1760, z1: -690 } as const;

/** How far it is across the slopes, from the crest down to the floor. */
const FLANK = 128;

/** Reads a column of the rim at an angle, smoothly. */
function rim(angle: number, column: 0 | 1 | 2): number {
  const n = RIM.length;
  const t = ((angle / TAU) * n + n * 2) % n;
  const i = Math.floor(t);
  const f = t - i;
  const at = (k: number): number => RIM[(i + k + n) % n]![column];
  const [a, b, c, d] = [at(-1), at(0), at(1), at(2)];
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}

const far = (x: number, z: number): boolean =>
  x < NEVE_BOX.x0 || x > NEVE_BOX.x1 || z < NEVE_BOX.z0 || z > NEVE_BOX.z1;

/** How far out over the lake a place is: 0 in the middle, 1 on the shore. */
export function lakeAt(x: number, z: number): number {
  const dx = x - LAKE.x;
  const dz = z - LAKE.z;
  if (Math.abs(dx) > 160 || Math.abs(dz) > 160) return 9;
  const c = Math.cos(LAKE.turn);
  const s = Math.sin(LAKE.turn);
  const u = dx * c + dz * s;
  const v = -dx * s + dz * c;
  // No lake is quite an oval: a bay here, a spit there.
  const a = Math.atan2(v / LAKE.b, u / LAKE.a);
  const shape = 1 + 0.07 * Math.sin(2 * a + 0.6) + 0.06 * Math.sin(3 * a + 2.1) + 0.025 * Math.sin(7 * a);
  return Math.hypot(u / LAKE.a, v / LAKE.b) / shape;
}

/** Metres from the shore, about: negative out on the ice. */
export const shoreOf = (x: number, z: number): number => (lakeAt(x, z) - 1) * LAKE.b;

/** 1 inside the rim, falling to 0 at the foot of its outer slopes. */
export function inNeve(x: number, z: number): number {
  if (far(x, z)) return 0;
  const angle = Math.atan2(z - NEVE.z, x - NEVE.x);
  return smoothstep(rim(angle, 2), 0, Math.hypot(x - NEVE.x, z - NEVE.z) - rim(angle, 0));
}

/** Where the snow lies all year: within the first distance entirely, past the second not at all. */
export const COLD = { near: 330, far: 500, low: 112, high: 146 } as const;

/** How wintry it is somewhere, 0..1. The ground is drawn by the same rule, see openAir. */
export function coldAt(x: number, z: number, y: number): number {
  const d = Math.hypot(x - NEVE.x, z - NEVE.z);
  if (d >= COLD.far) return 0;
  return smoothstep(COLD.far, COLD.near, d) * smoothstep(COLD.low, COLD.high, y);
}

/** Lays the basin, its lake and its mountains into the land, given how high the land is without them. */
export function carveNeve(x: number, z: number, h: number): number {
  if (far(x, z)) return h;
  const dx = x - NEVE.x;
  const dz = z - NEVE.z;
  const r = Math.hypot(dx, dz);
  const angle = Math.atan2(dz, dx);
  const over = r - rim(angle, 0);
  const foot = rim(angle, 2);
  if (over < foot) {
    const top = rim(angle, 1);
    const wx = x + 34 * swirl2(x * 0.0045, z * 0.0045, 191);
    const wz = z + 34 * swirl2(x * 0.0045, z * 0.0045, 192);
    const spur = 1 - Math.min(1, Math.abs(swirl2(wx * 0.0105, wz * 0.0105, 193)) * 1.7);
    const t = clamp01(over < 0 ? 1 + over / FLANK : 1 - over / foot);
    const s = lerp(t, smoothstep(0, 1, t), 0.8);
    const low = over < 0 ? NEVE.y + 0.6 * noise2(x * 0.011, z * 0.011, 194) + 5 * (r / 200) ** 4 : h;
    // The gap is as smooth as the glacier left it.
    const wild = smoothstep(168, 214, top);
    h = lerp(low, top + 5 * wild * noise2(x * 0.013, z * 0.013, 196), s);
    h += (spur - 0.45) * 78 * s * (1 - s) * (0.25 + 0.75 * wild);
  }
  for (const p of PEAKS) {
    const d = Math.hypot(x - p.x, z - p.z) / p.r;
    if (d >= 1 || h > p.y) continue;
    const rough = 0.1 * swirl2(x * 0.016, z * 0.016, 197) + 0.03 * swirl2(x * 0.05, z * 0.05, 198);
    h = lerp(h, p.y, clamp01((1 - d) ** 1.3 + rough * smoothstep(1, 0.7, d)));
  }
  for (const p of LEDGES) {
    const d = Math.hypot(x - p.x, z - p.z) / p.r;
    if (d < 1) h = lerp(h, p.y, 0.85 * smoothstep(1, 0.3, d));
  }
  const shore = shoreOf(x, z);
  if (shore < 26) h = lerp(LAKE.y, h, smoothstep(1.5, 26, shore));
  return h;
}
