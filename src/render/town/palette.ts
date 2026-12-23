import { type GeoBuilder, type P3, type Rgb, rgb } from '../geo';

export const GLASS = rgb(0x4c5f78);
export const GLASS_LIT = rgb(0x8fa9bd);
export const FRAME = rgb(0xfbf3e2);
export const STONE = rgb(0xcdb394);
export const EAVE = rgb(0x9b5a41);
export const IRON = rgb(0x5b5057);
export const TERRACOTTA = rgb(0xb8623f);
export const LEAF = rgb(0x6f8f42);
export const DOORS = [0x3d6d6b, 0x7d3f34, 0x4d6647, 0x7b5436, 0x3e5374].map(rgb);
export const BLOOMS = [0xe4573d, 0xf08f8a, 0xf6e6c8, 0xd9476a, 0xf0b13c].map(rgb);
export const AWNINGS = [
  [0xd9543f, 0xfdf3df],
  [0x3b8583, 0xfdf3df],
  [0xe5a93c, 0xfdf3df],
  [0x55729b, 0xfdf3df],
].map(([a, b]) => [rgb(a!), rgb(b!)] as const);

const SHADOW_TINT: Rgb = [0.62, 0.55, 0.66];

/** Cheap baked occlusion: walls darken and cool towards the ground and under the eaves. */
export const occlude = (c: Rgb, k: number): Rgb => [
  c[0] * (1 - k * (1 - SHADOW_TINT[0])),
  c[1] * (1 - k * (1 - SHADOW_TINT[1])),
  c[2] * (1 - k * (1 - SHADOW_TINT[2])),
];

/** Where the parts of a building go. All share one frame. */
export interface Layers {
  /** Walls, roofs and everything big enough to cast a shadow. */
  shell: GeoBuilder;
  /** Arches, mouldings, louvres, tiles and ironwork, for nearby streets. */
  fine: GeoBuilder;
  /** Flat stand-ins for the fine parts, for everything further off. */
  plain: GeoBuilder;
  /** Collects the world position of every chimney top. */
  chimneys?: P3[];
}
