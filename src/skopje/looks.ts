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
 * stand out of the wall; `school` rows of large windows between piers, with colour under them; and `bare` is a wall with windows.
 */
type Order =
  'classical' | 'slabs' | 'boxes' | 'fins' | 'bands' | 'stripes' | 'city' | 'frames' | 'school' | 'bare';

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
  // Hospitals.
  [-2470, -978, 6, 'bands', 0xd9d0bc, 0xcabfa6, { style: 3, foot: 'plain', high: 4 }],
  [-1615, 616, 2, 'school', 0xa9b3a6, 0xc4ccc0, { foot: 'plain' }],
  [-728, 772, 3, 'school', 0xe6e6e0, 0xd3d6d2, { foot: 'plain' }],
  [-1047, 806, 3, 'school', 0xcfd8d2, 0xb3c4bc, { foot: 'plain' }],
  [-980, 776, 3, 'school', 0xb9bdae, 0xd2d4c8, { foot: 'plain' }],
  [-1148, 1003, 3, 'bands', 0xe9eae6, 0xf4f4f0, { foot: 'plain' }],
  [-1065, 948, 2, 'bands', 0xe4e6e0, 0xf2f2ec, { foot: 'plain' }],
  [-2463, -785, 8, 'bands', 0xb4a88e, 0xd2c8b0, { style: 3, foot: 'plain', high: 4 }],
  [-2432, -1885, 6, 'bands', 0x6f8fa8, 0x8c99a6, { style: 0, foot: 'plain', high: 4 }],
  [631, -718, 3, 'school', 0xe8dfda, 0xd39a94, { foot: 'plain' }],
  [929, -2645, 1, 'school', 0xb7a598, 0x8a4a42, { foot: 'plain' }],
  [2390, 890, 1, 'slabs', 0xa5614a, 0xddd8cc, { foot: 'plain', high: 3.4 }],
  [-2543, -653, 3, 'school', 0x8f8286, 0x5f4a50, { foot: 'plain' }],
  [680, 1062, 1, 'bands', 0xe7e6e0, 0xf0efe9, { foot: 'plain', high: 3.6 }],
  // Schools and faculties.
  [918, -327, 2, 'bands', 0xd8d4ca, 0xe8e5dc, { foot: 'plain', high: 3.6 }],
  [823, -418, 2, 'school', 0xe2d486, 0xa7cda2, { foot: 'plain' }],
  [870, -529, 2, 'school', 0xa9d0ad, 0xe6d885, { foot: 'plain' }],
  [811, -287, 2, 'fins', 0xa7a196, 0xb8b2a6, { foot: 'plain', high: 3.8 }],
  [609, 874, 1, 'school', 0xe2d3aa, 0xb9b19a, { foot: 'plain' }],
  [-2887, -977, 1, 'school', 0xe3dac4, 0xb65a4e, { foot: 'plain' }],
  [-776, 331, 3, 'bare', 0xeceae4, 0xf6f5f0, { foot: 'plain', high: 4 }],
  [-1193, -341, 3, 'school', 0xb7a661, 0xa89852, { foot: 'plain', high: 3 }],
  [3834, -595, 3, 'school', 0xb6c4c6, 0xd6858c, { foot: 'plain' }],
  [-1035, -25, 2, 'school', 0xe8e8e2, 0x4aa596, { foot: 'plain' }],
  [-2593, -303, 2, 'bare', 0xd3d6b8, 0xe4e6d0, { style: 4, foot: 'plain', high: 3.6 }],
  [-1910, -852, 2, 'school', 0xe6e2da, 0x9a3f42, { foot: 'plain' }],
  [-2011, -726, 1, 'school', 0x9db8cc, 0x5a92bc, { foot: 'plain' }],
  [-2060, -878, 4, 'bands', 0xe6e5e0, 0xefeeea, { foot: 'plain', high: 3.8 }],
  [-2660, -802, 1, 'school', 0xd9cfa4, 0xc8bb84, { foot: 'plain' }],
  [3144, 1989, 1, 'school', 0x8a9ca8, 0xb4594a, { foot: 'plain', high: 3.8 }],
  [-3216, -191, 2, 'bands', 0xd8b23e, 0xc98a3c, { foot: 'plain', high: 3.8 }],
  [-3290, -203, 2, 'bands', 0x9c4f42, 0xb0604c, { foot: 'plain', high: 3.8 }],
  [263, 1599, 2, 'school', 0xeae9e4, 0xf3f2ee, { foot: 'plain' }],
  [-3369, -410, 5, 'frames', 0xb29a72, 0xf2f1ec, { foot: 'plain', high: 4 }],
  [693, -1494, 3, 'school', 0xb0afb4, 0x8b7f88, { foot: 'plain' }],
  [368, -1566, 2, 'school', 0xe0cf92, 0xa84f42, { foot: 'plain' }],
  [-1114, -360, 2, 'school', 0xdcc060, 0xc9ab48, { foot: 'plain' }],
  [990, 1865, 1, 'bare', 0xf0efeb, 0xf8f8f5, { foot: 'plain', high: 3.6 }],
  [4008, -613, 3, 'school', 0xe6e6e2, 0xf2f2ee, { foot: 'plain' }],
  [3393, 457, 5, 'bands', 0x58a392, 0xd6d9d5, { style: 0, foot: 'plain', high: 4.4 }],
  [-4253, -540, 2, 'school', 0xd8bf6c, 0xe6d7a0, { foot: 'plain', mansard: 0x7d4a3e }],
  // Ministries, courts and town halls.
  [766, -71, 3, 'fins', 0xa8ada2, 0xbcc0b5, { foot: 'plain', high: 3.8 }],
  [678, -132, 5, 'fins', 0x4a4142, 0x5c5152, { foot: 'plain', high: 4 }],
  [780, -131, 5, 'classical', 0xe2dccd, 0xf1ece0, { foot: 'arches', high: 7.4, storey: 3.2 }],
  [-558, -658, 4, 'bands', 0x5f4038, 0x6e4a40, { foot: 'plain', high: 3.6 }],
  [-1075, -670, 1, 'bands', 0xe6e5de, 0xf2f1ec, { foot: 'plain', high: 3.8 }],
  [-735, 704, 4, 'school', 0xe4e4de, 0xf0f0ea, { foot: 'plain' }],
  [-1857, 271, 6, 'bands', 0x7fa8b4, 0xe4e6e4, { style: 0, foot: 'plain', high: 4 }],
  [-944, -366, 3, 'bare', 0xb9b2a4, 0xcbc5b8, { foot: 'plain', high: 3.6 }],
  [-1663, 465, 1, 'school', 0xe0b2ac, 0xeed2ca, { foot: 'plain' }],
  [-3024, -750, 5, 'bands', 0xe0c25c, 0x6d9fb8, { foot: 'plain', high: 3.8 }],
  // Banks, companies and hotels.
  [-654, 491, 5, 'bands', 0x4f9e88, 0xe8e9e5, { style: 0, high: 4.4 }],
  [-3332, -1132, 4, 'bands', 0x9a6a48, 0xb98a62, { foot: 'plain', high: 4 }],
  [-202, -68, 7, 'fins', 0x5a4c46, 0x6e5e56, { foot: 'plain', high: 4.4 }],
  [-515, 699, 6, 'classical', 0xe8d9a8, 0xf3ead0, { foot: 'arches', high: 7 }],
  [3296, 740, 5, 'bare', 0xebe8de, 0xf4f2ea, { high: 4.6, mansard: 0x75604f }],
  [-2211, -1048, 4, 'bands', 0x8fb0bc, 0xe6e8e6, { style: 0, high: 4.6 }],
  [-3764, -1891, 2, 'bands', 0x59656e, 0x4a545c, { style: 0, foot: 'plain', high: 6, base: 0xe3e2dc }],
  [3905, 69, 3, 'bands', 0x4a6072, 0xdfe2e2, { style: 0, foot: 'plain', high: 4 }],
  [-3412, -166, 2, 'boxes', 0xebe8dc, 0xf5f3ea, { high: 4 }],
  [-2125, -537, 3, 'bands', 0xe2c863, 0x78abc4, { foot: 'plain', high: 3.6 }],
  [1564, 602, 7, 'bands', 0x54636e, 0xb03a3c, { style: 0, high: 4.4 }],
  [-2378, -1874, 3, 'bands', 0x5e7890, 0x7b8894, { style: 0, foot: 'plain', high: 4 }],
  [-136, 355, 5, 'boxes', 0xd3d5d0, 0xe6e7e2],
];

const NEAR = 3;

const styleOf = (order: Order): number => (order === 'bands' || order === 'school' ? 3 : 2);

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
    storey: order === 'school' ? 3.4 : 3,
    foot: 'shops',
    high: order === 'city' ? 6.8 : order === 'school' ? 3.4 : 3.8,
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

/** Which looks are about, by squares of 64 m. */
const CELL = 64;
const cells = new Map<string, typeof LOOKS>();
for (const k of LOOKS)
  for (const x of new Set([k.x - NEAR, k.x + NEAR].map((v) => Math.floor(v / CELL))))
    for (const z of new Set([k.z - NEAR, k.z + NEAR].map((v) => Math.floor(v / CELL))))
      cells.set(`${x} ${z}`, [...(cells.get(`${x} ${z}`) ?? []), k]);

const seen = (x: number, z: number): Look | undefined =>
  cells
    .get(`${Math.floor(x / CELL)} ${Math.floor(z / CELL)}`)
    ?.find((k) => Math.abs(k.x - x) < NEAR && Math.abs(k.z - z) < NEAR)?.look;

/** Schools and clinics are painted in pale colours, and brighter ones under the windows. */
const CLASSES = [0xe8e4d6, 0xe2d6b0, 0xdfe2dc, 0xd9d3c4, 0xe6d9c0, 0xd2dccf].map(aged);
const BRIGHT = [0xb65a4e, 0x5f97b8, 0xd8b24a, 0x6fa88a, 0xc9c3b2, 0xc98a52].map(aged);
const CLINIC = /КЛИНИК|БОЛНИЦ|АМБУЛАНТ|ИНСТИТУТ/;

function schoolOf(h: House): Look {
  const wall = CLASSES[h.seed % CLASSES.length]!;
  const plain = CLINIC.test(h.name);
  return {
    order: 'school',
    floors: Math.max(1, Math.round(h.top / 3.4) - 1),
    storey: 3.4,
    foot: 'plain',
    high: 3.4,
    base: wall,
    wall,
    second: plain ? CLASSES[(h.seed + 2) % CLASSES.length]! : BRIGHT[(h.seed >> 3) % BRIGHT.length]!,
    style: 3,
  };
}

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
  const [x, z] = middle(ring);
  const known = seen(x, z);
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
  else if (h.kind === Kind.School && h.top > 5.5) h.look = schoolOf(h);
  if (!h.look) return;
  h.top = h.look.high + h.look.floors * h.look.storey;
  h.roof = Roof.Flat;
  if (h.kind === Kind.House) h.kind = Kind.Flats;
}
