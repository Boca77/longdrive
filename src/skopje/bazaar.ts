/** The old bazaar between the fortress and Bit Pazar: where it is, and what its lanes and shops are made of. */
import { SKOPJE } from './where';
import { rgb } from '../render/geo';

const EDGE: readonly (readonly [number, number])[] = [
  [150, -250],
  [215, -420],
  [300, -700],
  [430, -860],
  [640, -860],
  [700, -640],
  [640, -470],
  [470, -300],
  [330, -245],
];

export function inBazaar(x: number, z: number): boolean {
  if (!SKOPJE) return false;
  if (x < 150 || x > 700 || z < -860 || z > -245) return false;
  let within = false;
  for (let i = 0, j = EDGE.length - 1; i < EDGE.length; j = i++) {
    const [[ax, az], [bx, bz]] = [EDGE[j]!, EDGE[i]!];
    if (az > z !== bz > z && x < ax + ((bx - ax) * (z - az)) / (bz - az)) within = !within;
  }
  return within;
}

/** Slabs of sandstone, worn smooth. */
export const SANDY = rgb(0xc7b08d);
/** Shopfronts of wood, some of them painted. */
export const WOODS = [0x6b4329, 0x55341f, 0x7d5232, 0x6b4329, 0x4a3324, 0x5a2420, 0x2f4a3b].map(rgb);
/** Canvas over the doors. */
export const CANVAS = [0x7c2229, 0xd8c7a3, 0x6a1f24, 0xc9b48a, 0xcfc2a2, 0x8a5a34, 0xe0d6c0].map(rgb);
