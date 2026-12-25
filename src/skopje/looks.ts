/**
 * The middle of the city as it is. Nobody has measured how high the houses there are or what they look like, so
 * somebody has gone from door to door in photographs and written it down: how many storeys, what colour, and what
 * sort of front. They are put together from that in `fronts.ts`.
 */
import { blend, rgb, type Rgb } from '../render/geo';
import { Fence, type House, Kind, Roof, type Tile } from './tile';

/**
 * What a front is made of. `classical` has pilasters, a cornice and balustrades; `slabs` balconies as long as the
 * house; `boxes` balconies for one flat each; `fins` upright slabs of concrete; `bands` windows in long rows;
 * `stripes` upright bands of another colour; `city` is the City Wall; `frames` has frames round the windows that
 * stand out of the wall; and `bare` is a wall with windows.
 */
type Order = 'classical' | 'slabs' | 'boxes' | 'fins' | 'bands' | 'stripes' | 'city' | 'frames' | 'bare';

export interface Look {
  order: Order;
  /** Storeys above the ground floor, and how high each of them is. */
  floors: number;
  storey: number;
  /** What the ground floor is like, how high it is, and its colour. */
  foot: 'shops' | 'arches' | 'plain';
  high: number;
  base: Rgb;
  wall: Rgb;
  /** The colour of balconies, stripes, bricks or cornices. */
  second: Rgb;
  /** See `BAYS`. */
  style: number;
  /** A steep roof of this colour, with rooms in it. */
  mansard?: Rgb;
  /** What stands on the roof in letters. */
  sign?: string;
}

type More = Partial<Omit<Look, 'base' | 'mansard'>> & { base?: number; mansard?: number };
type Row = [x: number, z: number, floors: number, order: Order, wall: number, second: number, more?: More];

const WHITE = 0xe9e6de;
const STONE = 0xe3dac8;
/** The concrete and the bricks of the City Wall. */
const PIER = 0xdcdad3;
const BRICK = 0xb5694a;
const OCHRE = 0xb98a4e;
const BROWN = 0x9a705a;

/** The middle of each house, and what it looks like. */
const HOUSES: Row[] = [
  // Round the square and along Makedonija street.
  [-141, 192, 5, 'classical', 0xe0c4b6, 0xf0e4da, { foot: 'arches', high: 7.4, base: 0xb48c78 }],
  [-186, 179, 5, 'classical', 0xb5764a, 0xd8c3a4, { high: 4.4, mansard: 0x6a4a42 }],
  [-201, 167, 5, 'classical', 0xa96a48, 0xd5bfa2, { high: 4.4, sign: 'EVN' }],
  [-172, 65, 5, 'classical', STONE, 0xf1ebdf, { foot: 'arches', high: 7.4, mansard: 0x5d5a5c }],
  [-110, 282, 6, 'boxes', 0xc2c4b8, 0xa9aca2],
  [-117, 337, 6, 'boxes', 0xb9beb1, 0xa3a89c, { base: 0xb4302c }],
  [-110, 410, 6, 'boxes', 0xbdbfb4, 0xa7a99e],
  [-148, 277, 5, 'classical', WHITE, 0xf5f1e8, { foot: 'arches', high: 6.2 }],
  [-173, 267, 5, 'classical', 0xece7da, 0xf6f2e9, { foot: 'arches', high: 6.2 }],
  [-204, 236, 5, 'classical', 0xeae4d6, 0xf6f2e9, { foot: 'arches', high: 6.2 }],
  [-196, 211, 6, 'slabs', 0xb9b5ac, 0xd9d6cd],
  [-172, 242, 6, 'slabs', 0xc3beb3, 0xdedad0],
  [-223, 252, 6, 'frames', 0xe2d8c2, 0xf1ebde],
  [-220, 178, 5, 'classical', 0xd9a99a, 0xf0ddd0, { foot: 'arches', high: 7 }],
  [-228, 151, 5, 'classical', 0xdcb0a0, 0xf0ddd0, { foot: 'arches', high: 7 }],
  [-256, 243, 5, 'fins', 0xb3b2ab, 0xc9c7bf],
  [-241, 286, 4, 'classical', 0xcf9f4e, 0xe9cf9a, { high: 4.4 }],
  [-282, 236, 4, 'classical', 0xd2a455, 0xebd3a0, { high: 4.4 }],
  [-228, 323, 5, 'boxes', 0x9d9a92, 0xb5b2a9],
  [-282, 184, 5, 'boxes', 0xe6d9b4, 0xefece4],
  [-306, 197, 6, 'boxes', 0xe0d1aa, 0xefece4],
  [-286, 218, 3, 'classical', 0xb8463c, 0xf2efe8, { high: 4.4 }],
  [-330, 207, 4, 'classical', 0xe6bd3e, 0xf3dc8c, { high: 4.4, sign: 'FIBULA' }],
  [-341, 216, 4, 'classical', 0xe6bd3e, 0xf3dc8c, { high: 4.4 }],
  [-360, 217, 4, 'classical', 0xdfb548, 0xf0d78f, { high: 4.4 }],
  [-338, 261, 8, 'bands', 0xe6e4dd, 0xd2d0c8, { style: 3 }],
  [-243, 367, 4, 'bare', 0xb9aa92, 0xd8ccb8],
  [-264, 390, 7, 'boxes', 0xc9c3b4, 0xe2ded2],
  [-294, 423, 5, 'bands', 0xb4663f, 0x6f9c8c, { style: 0, base: 0xa65c38 }],
  [-359, 321, 6, 'bands', 0xe8e5de, 0xf3f1ea, { style: 3 }],
  [-395, 291, 5, 'bands', 0xe6e2d9, 0xf3f1ea, { style: 3 }],
  [-395, 344, 3, 'bands', 0xe4e2db, 0x4b4d50, { style: 3, high: 4.2 }],
  [-361, 383, 5, 'boxes', 0xd8d2c4, 0xc2bbab],
  [-394, 203, 4, 'bare', 0xa3a098, 0xc4c1b8, { mansard: 0x5f7f6c }],
  [-409, 197, 3, 'bare', 0xc7bfae, 0xdfd8ca],
  [-413, 175, 4, 'bands', 0x9a7052, 0xc9a988, { style: 3 }],
  [-363, 85, 4, 'boxes', 0xe5d096, 0xf0e6c8, { foot: 'plain' }],
  [-380, 86, 4, 'boxes', 0xe8dcb8, 0xf2ead2, { foot: 'plain' }],
  [-393, 81, 3, 'boxes', 0xe6cf8e, 0xf2ead2, { foot: 'plain' }],
  [-406, 78, 4, 'bare', 0xe9dfc2, 0xf2ead2, { foot: 'plain' }],
  [-422, 74, 5, 'stripes', 0xe3ddcf, 0x7a2b30],
  [-337, -21, 8, 'stripes', 0xd3c3a4, 0x7b2f2c],
  [-348, -51, 5, 'stripes', 0xd3c3a4, 0x7b2f2c],
  [-355, -70, 6, 'stripes', 0xd6cbb2, 0x8a5a44],
  [-375, 45, 5, 'bands', 0xe0b84c, 0x8fa9a0, { style: 3 }],
  [-390, -5, 6, 'bands', 0xe2bd55, 0x8fa9a0, { style: 3 }],
  [-361, -14, 2, 'bare', 0xe8e4d9, 0xf4f0e6, { foot: 'plain', high: 3.4, mansard: 0x9c5038 }],
  [-377, -46, 2, 'bare', 0xb8b1a4, 0xd3ccbf, { foot: 'plain', high: 3.4, mansard: 0x8f5a48 }],
  [-401, 42, 5, 'boxes', 0x94927c, 0xb4b29c],
  [-322, -92, 6, 'bands', 0x6f9bb0, 0xb9c4c8, { style: 0 }],
  [-278, -80, 9, 'fins', 0xa9a398, 0x928c82, { foot: 'plain', high: 4.5 }],
  // South of it, towards the station.
  [-246, 478, 5, 'boxes', 0xd29a5c, 0xe6c79a],
  [-276, 460, 5, 'boxes', 0xc98d50, 0xe6c79a],
  [-286, 493, 5, 'slabs', 0xd8b9a2, 0xc6a48c],
  [-247, 515, 6, 'boxes', 0xd6c08c, 0xb9a26c],
  [-300, 533, 6, 'boxes', 0xd5a94e, 0xe6cb8a],
  [-224, 523, 6, 'boxes', 0xc6b28a, 0xdccba8],
  [-275, 562, 6, 'classical', STONE, 0xf0e9da, { foot: 'arches', high: 7.6 }],
  [-308, 559, 5, 'classical', 0xe2c990, 0xf1e2ba, { foot: 'arches', high: 7.6 }],
  [-315, 574, 4, 'classical', 0xece2c4, 0xf6efdc, { foot: 'arches', high: 8.4 }],
  [-295, 623, 5, 'classical', 0xe6d8b6, 0xf3ead4, { foot: 'arches', high: 8.4 }],
  [-253, 578, 6, 'city', BRICK, PIER],
  [-112, 629, 6, 'city', BRICK, PIER],
  [-80, 639, 6, 'city', 0xa26a52, PIER],
  [-31, 625, 7, 'city', BROWN, PIER],
  [-429, 492, 5, 'city', BROWN, PIER],
  [-373, 547, 6, 'boxes', 0xd9c27a, 0xe9dcae],
  [68, 593, 5, 'boxes', 0xd5d0c2, 0xc0baa9],
  [116, 570, 6, 'boxes', 0xd9d4c6, 0xc3bcab],
  [129, 545, 6, 'boxes', 0xd2ccbd, 0xbdb6a5],
  [143, 602, 5, 'boxes', 0x9cc4b6, 0x86b0a2, { foot: 'plain', base: 0x6fb0ac }],
  [75, 613, 6, 'boxes', 0xc9d6d8, 0x8fa9b2, { foot: 'plain' }],
  [86, 633, 5, 'boxes', 0xe0d3a4, 0xcdbd84, { foot: 'plain', base: 0xb9b7a4 }],
  [99, 655, 5, 'boxes', 0xe2d6aa, 0xcdbd84, { foot: 'plain', base: 0xaebcb8 }],
  [116, 672, 5, 'slabs', 0xd2dad3, 0xe6ebe5],
  [187, 657, 5, 'boxes', 0xbfae92, 0xd6c8ae, { foot: 'plain' }],
  [159, 647, 5, 'boxes', 0xc9b492, 0xb08a68, { foot: 'plain' }],
  [94, 705, 4, 'boxes', 0xe4c368, 0xf0dfa4, { foot: 'plain' }],
  [118, 710, 4, 'boxes', 0xe2c98a, 0xefe0b4, { foot: 'plain' }],
  [297, 647, 6, 'boxes', 0xc4bfb0, 0x8c5a4c],
  [268, 672, 4, 'slabs', 0xb4524e, 0xe6d8b8],
  [359, 613, 3, 'boxes', 0xdfe0c0, 0xa9c49c],
  [382, 601, 4, 'boxes', 0xe6e2cc, 0xf0ede0],
  [184, 438, 7, 'bare', 0xddd8cc, 0xc9c4b7, { high: 4.6 }],
  [34, 541, 9, 'boxes', 0xd8d3c6, 0xc2bcae],
  // The City Wall, on both sides of the boulevards.
  [-489, 134, 6, 'city', 0xc0644a, PIER],
  [-490, 170, 6, 'city', 0xb8624a, PIER],
  [-504, 117, 6, 'city', 0xc0644a, PIER],
  [-500, 106, 6, 'city', 0xc0644a, PIER],
  [-515, 153, 6, 'city', 0xc0644a, PIER],
  [-491, 228, 6, 'city', BRICK, PIER],
  [-489, -13, 6, 'city', 0xa86a48, PIER],
  [-466, -87, 6, 'city', 0x8c9298, PIER],
  [-440, -85, 7, 'city', OCHRE, PIER],
  [-430, -101, 7, 'city', OCHRE, PIER],
  [-402, -146, 7, 'city', OCHRE, PIER],
  [-375, -192, 7, 'city', 0x8e8a80, PIER],
  [-367, -208, 7, 'city', 0x8e8a80, PIER],
  [-382, -226, 6, 'city', BROWN, PIER],
  // North of the river, and east.
  [118, -77, 4, 'boxes', 0xe5d8b2, 0xd38f7a, { base: 0x3c3a3b }],
  [166, -81, 3, 'classical', 0xeae4d6, 0xf6f1e6, { foot: 'arches', high: 6 }],
  [126, -101, 3, 'classical', 0xefebe1, 0xf8f5ee, { foot: 'arches', high: 6 }],
  [55, -182, 4, 'bare', 0x8f9294, 0xa8abad, { style: 4, foot: 'plain', high: 4.4 }],
  [162, -212, 3, 'bands', 0x6e6257, 0x8c7f72, { style: 3, foot: 'plain' }],
  [181, -253, 3, 'bands', 0x8c6242, 0xa87a54, { style: 3 }],
  [335, 83, 2, 'classical', 0xeeebe2, 0xf8f6f0, { foot: 'arches', high: 6.4 }],
  [404, 132, 5, 'classical', 0xece8dd, 0xf8f5ec, { foot: 'arches', high: 7.6, storey: 3.4 }],
  [366, -16, 5, 'classical', 0xebe6da, 0xf8f5ec, { foot: 'arches', high: 7.6, storey: 3.4 }],
  [431, 26, 5, 'boxes', 0xd6cfc0, 0xe6e1d5],
  [191, 345, 9, 'bands', 0x3f4346, 0x2f8a83, { style: 0 }],
  [560, -40, 4, 'bands', 0xc2263a, 0xe0b84c, { style: 3 }],
  [448, -253, 4, 'slabs', 0xb9b8b2, 0xe2e1dc],
  [453, 472, 3, 'bare', 0xc4b89e, 0xdcd2bc, { foot: 'plain' }],
];

/** Further out than this from the middle nobody has gone. */
const FAR = 1100;
const NEAR = 3;

const styleOf = (order: Order): number => (order === 'bands' ? 3 : 2);

/** Paint that has been in the sun and the smoke for years. */
function aged(hex: number): Rgb {
  const c = rgb(hex);
  const grey = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  return blend(c, [grey, grey, grey], 0.3);
}

export const LOOKS = HOUSES.map(([x, z, floors, order, wall, second, more = {}]) => {
  const { base, mansard, ...rest } = more;
  const look: Look = {
    order,
    floors,
    storey: 3,
    foot: 'shops',
    high: order === 'city' ? 6.8 : 3.8,
    base: aged(base ?? wall),
    wall: aged(wall),
    second: aged(second),
    style: styleOf(order),
    ...rest,
  };
  if (mansard !== undefined) look.mansard = aged(mansard);
  return { x, z, look };
});

/** The bricks of the City Wall, which are not of one colour all the way round. */
const BRICKS = [BRICK, 0xb8624a, OCHRE, BROWN, 0xa26a52].map(aged);

/** The middle of what an outline encloses. */
function middle(r: Float32Array): [number, number] {
  let [sum, x, z] = [0, 0, 0];
  // Near nought, or the numbers get too large to be exact.
  const [ox, oz] = [r[0]!, r[1]!];
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    const [ax, az, bx, bz] = [r[i]! - ox, r[i + 1]! - oz, r[j]! - ox, r[j + 1]! - oz];
    const c = ax * bz - bx * az;
    sum += c;
    x += (ax + bx) * c;
    z += (az + bz) * c;
  }
  return sum ? [ox + x / (3 * sum), oz + z / (3 * sum)] : [ox, oz];
}

/** How far from a shop window nobody builds a garden wall. */
const OPEN = 7;

/** Shops open onto the street: what stands before them as if they had gardens goes. */
export function openFronts(tile: Tile): void {
  const shops = tile.houses.filter((h) => h.look && h.look.foot !== 'plain').map((h) => h.rings[0]!);
  if (!shops.length) return;
  const close = (x: number, z: number): boolean =>
    shops.some((r) => {
      for (let i = 0; i < r.length; i += 2) {
        const j = (i + 2) % r.length;
        const [dx, dz] = [r[j]! - r[i]!, r[j + 1]! - r[i + 1]!];
        const t = ((x - r[i]!) * dx + (z - r[i + 1]!) * dz) / (dx * dx + dz * dz || 1);
        const k = Math.min(1, Math.max(0, t));
        if (Math.hypot(r[i]! + dx * k - x, r[i + 1]! + dz * k - z) < OPEN) return true;
      }
      return false;
    });
  tile.fences = tile.fences.filter(({ kind, line }) => {
    if (kind < Fence.Rail || kind >= Fence.Line) return true;
    for (let i = 0; i + 3 < line.length; i += 2)
      if (close((line[i]! + line[i + 2]!) / 2, (line[i + 1]! + line[i + 3]!) / 2)) return false;
    return true;
  });
}

/** Writes on a house what is known of it. */
export function asSeen(h: House): void {
  const [ring] = h.rings;
  if (!ring || h.mark || h.kind === Kind.Canopy || h.kind === Kind.Shed) return;
  if (Math.hypot(ring[0]!, ring[1]!) > FAR) return;
  const [x, z] = middle(ring);
  const known = LOOKS.find((k) => Math.abs(k.x - x) < NEAR && Math.abs(k.z - z) < NEAR)?.look;
  if (known) h.look = known;
  else if (h.kind === Kind.Wall && h.top < 32)
    h.look = {
      order: 'city',
      floors: Math.max(4, Math.round((h.top - 6.8) / 3)),
      storey: 3,
      foot: 'shops',
      high: 6.8,
      base: rgb(PIER),
      wall: BRICKS[h.seed % BRICKS.length]!,
      second: rgb(PIER),
      style: 2,
    };
  if (!h.look) return;
  h.top = h.look.high + h.look.floors * h.look.storey;
  h.roof = Roof.Flat;
  if (h.kind === Kind.House) h.kind = Kind.Flats;
}
