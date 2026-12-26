/**
 * The middle of the city as it is. Nobody has measured how high the houses there are or what they look like, so
 * somebody has gone from door to door in photographs and written it down: how many storeys, what colour, and what
 * sort of front. They are put together from that in `fronts.ts`.
 */
import { blend, rgb, type Rgb } from '../render/geo';
import { HOMES } from './homes';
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
  // The rest of the middle, door by door from the square outwards.
  [-162, 212, 4, 'boxes', 0xa59c8e, 0xb9b0a2],
  [234, 274, 8, 'bare', 0xdfae4a, 0xecca82, { high: 4 }],
  [86, 483, 3, 'bands', 0x8d7468, 0xa08a7e, { high: 4 }],
  [-319, -30, 9, 'stripes', 0xd8d0c4, 0x7e3f5c],
  [-84, 611, 7, 'city', 0xd6d2c6, 0x7e5b49],
  [297, 559, 14, 'boxes', 0x9b8878, 0xb0a79b],
  [-182, 582, 5, 'classical', 0xddd0ae, 0xece2c6, { high: 7 }],
  [-330, 470, 5, 'classical', 0xa39a90, 0xc4bbae, { high: 5 }],
  [240, 596, 14, 'fins', 0xe4dccd, 0xd3c6b0],
  [211, 615, 14, 'boxes', 0xcfc8bc, 0xb98a5e],
  [-468, 79, 6, 'boxes', 0xd9d6cc, 0xc9c4b8],
  [63, 668, 3, 'boxes', 0xcdb56a, 0xe2d7a4, { foot: 'plain' }],
  [81, 682, 3, 'boxes', 0xcdb56a, 0xe2d7a4, { foot: 'plain' }],
  [-465, 328, 6, 'city', 0xe4dccb, 0xc98a3c],
  [-384, 496, 5, 'city', 0xdcdad3, 0x8f5b45],
  [-114, 675, 14, 'stripes', 0xc9c0b2, 0xa5523f],
  [-187, 648, 7, 'city', 0xe2e6ea, 0x4f7f9c],
  [384, -286, 6, 'bare', 0xcfc6b2, 0xb9ae98],
  [-235, 636, 14, 'stripes', 0xd8cfbf, 0x9a6a4a],
  [65, 710, 3, 'boxes', 0x8c2c32, 0xa8545a, { foot: 'plain' }],
  [-267, 625, 14, 'stripes', 0xd6c4a6, 0xa06a44],
  [-527, 84, 7, 'city', 0xe6e0d8, 0xb5685a],
  [-525, 229, 14, 'stripes', 0xd6ccb8, 0xa06a4e],
  [-526, 33, 6, 'city', 0xece2cc, 0xc0884e],
  [221, 703, 3, 'bare', 0xa98068, 0xb89480, { foot: 'plain' }],
  [-526, 2, 7, 'city', 0xdfe2da, 0xa06a50],
  [-546, 133, 5, 'boxes', 0xdcc08c, 0xc98c3a],
  [-546, 165, 14, 'stripes', 0xd8cdbf, 0xb08a68],
  [-20, 734, 4, 'boxes', 0xcfc684, 0xdad4a6],
  [379, -329, 5, 'boxes', 0xd9c49a, 0xe4d6b8],
  [335, 659, 4, 'boxes', 0xcbb7a8, 0xddd6cc, { mansard: 0x4f7f78 }],
  [-527, -31, 14, 'stripes', 0xdad2c4, 0xc29a66],
  [-500, -104, 14, 'stripes', 0xdcd6ca, 0xa5523f],
  [58, 748, 3, 'boxes', 0xb06a4c, 0xc28a70, { foot: 'plain' }],
  [27, 750, 3, 'boxes', 0xb56e52, 0xd9a088, { foot: 'plain' }],
  [-336, 617, 5, 'classical', 0xddd0ae, 0xece2c6, { high: 7 }],
  [-430, -223, 14, 'stripes', 0xb0a89c, 0x80604e],
  [-192, 705, 2, 'fins', 0xe6dfc8, 0xf0ead8, { high: 4.4 }],
  [-564, 80, 6, 'city', 0xe6e4dc, 0xc08a6a],
  [447, -306, 4, 'boxes', 0xa89a90, 0x9c3b35],
  [-567, 227, 4, 'boxes', 0xd8ccb4, 0x9c4a48, { foot: 'plain' }],
  [-437, 535, 6, 'city', 0xe6dcc2, 0x8a5a3e],
  [133, 760, 2, 'bare', 0xd8d0b8, 0x8f897c],
  [-113, 750, 5, 'fins', 0xdfe2e2, 0xc9cdcd, { high: 5 }],
  [-183, -437, 5, 'classical', 0xe4e2de, 0xf1efea, { high: 6 }],
  [-476, 512, 14, 'stripes', 0xd8c0b0, 0xb85a42],
  [-520, -139, 14, 'stripes', 0xe4e6e8, 0xa5624e],
  [-590, 168, 7, 'slabs', 0xb97e38, 0xc79a5a],
  [5, 783, 4, 'slabs', 0xd9cf8e, 0xb8aa62],
  [-564, -49, 7, 'boxes', 0x9c3f36, 0xc9c6be],
  [-448, -259, 6, 'slabs', 0x7c3a38, 0xd8d4cc],
  [-583, 282, 3, 'bare', 0xd6cfb6, 0xc4bba0, { foot: 'plain' }],
  [-51, 785, 5, 'boxes', 0xdfac3e, 0x9fb06a, { foot: 'plain' }],
  [-598, 75, 6, 'city', 0xe6e4dc, 0xc08a6a],
  [-504, 494, 14, 'stripes', 0xdfd3c2, 0xb07a56],
  [-8, 792, 4, 'boxes', 0xe3d79a, 0xc9a865],
  [-610, 165, 5, 'slabs', 0x8fa3ac, 0xb6c3c8],
  [-19, 800, 4, 'boxes', 0xe3cf82, 0xc9a865],
  [169, 793, 3, 'bands', 0xe2dcae, 0xd0c7a0, { high: 6 }],
  [-532, 477, 14, 'stripes', 0xe6dac6, 0xb5794e],
  [-610, 37, 5, 'boxes', 0xbdb3a4, 0xa79c8c, { foot: 'plain' }],
  [-587, -59, 7, 'boxes', 0x9c4238, 0xdedad2],
  [-500, -234, 5, 'slabs', 0xd6cbb0, 0x8f7f6c],
  [223, 789, 3, 'slabs', 0xcfc48c, 0xc9a845],
  [52, 823, 5, 'boxes', 0xd8d4c2, 0x5c5a60, { foot: 'plain' }],
  [-634, 165, 4, 'slabs', 0xd9d2ae, 0xb9b096],
  [-580, 427, 5, 'boxes', 0xddd2b4, 0x8f6a48],
  [-636, 220, 5, 'slabs', 0xb9b8b2, 0x7fae9c],
  [-611, -68, 6, 'boxes', 0xb0523c, 0xdcd8d0, { high: 5 }],
  [-539, -220, 4, 'slabs', 0xc8bda6, 0x8f7f6c],
  [-644, 87, 5, 'stripes', 0xe6e2da, 0x8a5a42],
  [-474, -309, 4, 'bare', 0xcfc7a8, 0xc9a83c, { foot: 'plain' }],
  [-629, -28, 4, 'slabs', 0xb3a28c, 0x8f7f70],
  [-653, 106, 4, 'slabs', 0x9a5f48, 0xcfcac0],
  [-590, 445, 6, 'boxes', 0xe2d4ae, 0xb57f48],
  [535, -339, 5, 'boxes', 0xc9bfa8, 0xa89c86],
  [-656, 137, 4, 'boxes', 0xa86440, 0xc08a66],
  [407, 743, 3, 'school', 0xa0523c, 0x8fa0ac, { foot: 'plain' }],
  [328, 797, 4, 'boxes', 0xb9b690, 0x8f3038, { foot: 'plain' }],
  [-533, -266, 5, 'slabs', 0xcfc7b4, 0x8f7f6c],
  [241, 831, 8, 'bands', 0xc79a5c, 0x3f6fb0],
  [-666, 237, 4, 'boxes', 0xa9a69a, 0x4f8f78],
  [-576, -217, 5, 'boxes', 0xa9a48c, 0x5f7a9c],
  [751, 271, 5, 'boxes', 0xdcdad0, 0xc2bfb4, { foot: 'plain' }],
  [196, 855, 5, 'boxes', 0xd2c08e, 0x8a4a38],
  [-619, 447, 5, 'slabs', 0xddd0b6, 0xa65a44],
  [-556, -258, 4, 'slabs', 0xc9bda2, 0xa08f74],
  [523, -395, 6, 'bare', 0xc5b5a8, 0xb0a094],
  [253, 848, 12, 'fins', 0x3f7fae, 0xd3b070, { high: 5 }],
  [-457, -394, 1, 'classical', 0xe2cfc6, 0xefe4de, { foot: 'plain' }],
  [303, 840, 2, 'bare', 0xa89078, 0xc2b09a, { foot: 'plain' }],
  [-681, -18, 5, 'bare', 0xcfc6bc, 0x2f4f9c, { high: 4.4 }],
  [728, -127, 4, 'bands', 0xc4c8c8, 0xa9adad, { foot: 'plain' }],
  [371, 814, 11, 'bare', 0xb89a5c, 0x8f7a50, { foot: 'plain' }],
  [-177, 860, 7, 'fins', 0xe2dfd6, 0xbdbab2, { high: 5 }],
  [-675, 351, 6, 'boxes', 0xa87866, 0xcfc8bc],
  [-494, 673, 6, 'bare', 0xd6c69a, 0xa99a78],
  [-686, -92, 5, 'bands', 0x3a444e, 0xc9b48a, { high: 5 }],
  [-689, 381, 3, 'bands', 0x7fb2b0, 0x9fc4c2, { high: 6 }],
  [-687, 399, 3, 'bands', 0x7fb2b0, 0x9fc4c2, { high: 6 }],
  [-543, -345, 3, 'slabs', 0xc9c4a0, 0xb0aa8c],
  [606, -366, 3, 'slabs', 0x8f8f94, 0x6c4f54],
  [-565, -320, 4, 'bands', 0x8f8a70, 0x6f6b5a, { foot: 'arches', high: 6 }],
  [-727, 115, 4, 'bands', 0xc9b99c, 0xa89c86],
  [-717, 25, 6, 'slabs', 0xb0583e, 0xe4e0d6],
  [266, 885, 3, 'bands', 0xd8dadc, 0x7f9fb0],
  [-604, -271, 6, 'fins', 0xd6d8d6, 0x7c8086, { high: 5, sign: 'FEROINVEST' }],
  [-661, -171, 6, 'bands', 0xcfcfca, 0xe2e2de, { foot: 'arches', high: 6 }],
  [-642, -217, 3, 'bare', 0xd9c89a, 0xb04a3c],
  [210, 906, 4, 'bands', 0x7a5f50, 0x4f6a80],
  [587, 699, 3, 'boxes', 0xcfcfc8, 0xb0b0aa, { foot: 'plain' }],
  [528, 753, 4, 'bands', 0x6f9ab0, 0x4a5660, { high: 5, sign: 'ANHOCH' }],
  [703, 567, 4, 'slabs', 0xc9b064, 0xa8925a, { foot: 'plain' }],
  [-604, -300, 5, 'slabs', 0x9a4a38, 0xd6d0c4],
  [666, 626, 2, 'slabs', 0xd8d4c8, 0xc4c0b4, { foot: 'plain' }],
  [714, -256, 4, 'school', 0xd8d4cc, 0xc4c0b8],
  [-715, -86, 3, 'bands', 0xb8a994, 0x8f8474, { high: 4.4 }],
  [602, 708, 3, 'boxes', 0xc99a6a, 0xb08a60, { foot: 'plain' }],
  [581, 728, 4, 'boxes', 0xb9b2a4, 0x9c968a, { foot: 'plain' }],
  [322, 893, 2, 'bare', 0xa9a89c, 0x8f8e84, { foot: 'plain' }],
  [-751, 256, 4, 'bare', 0xc4ccd0, 0x5f9cc0, { foot: 'plain' }],
  [491, 809, 1, 'school', 0xcdb792, 0xa88f6c, { foot: 'plain' }],
  [-695, -165, 7, 'bands', 0xd9cfae, 0x3f7f9c, { high: 5 }],
  [-613, -313, 3, 'bands', 0xb9ac8c, 0x9c4a3a],
  [-762, 148, 4, 'bands', 0xcdb67c, 0xb39f70, { foot: 'plain' }],
  [-763, 99, 3, 'boxes', 0xd9b48a, 0xb99a78, { foot: 'plain' }],
  [-684, -202, 6, 'bands', 0x3f4a58, 0x5f6f80, { high: 5 }],
  [-588, -364, 4, 'boxes', 0xd6d4d2, 0x8a5f58],
  [-579, -377, 3, 'boxes', 0xdcc870, 0xb8a878, { foot: 'plain' }],
  [-624, -321, 3, 'slabs', 0xb8ae98, 0x9c927e],
  [-674, -245, 4, 'bare', 0x8f8f7c, 0x9c3040],
  [-388, 845, 5, 'slabs', 0xb4b6b4, 0xc98a3c, { foot: 'plain' }],
  [-421, 825, 5, 'boxes', 0xdccac0, 0xa86858, { foot: 'plain' }],
  [-366, 860, 5, 'slabs', 0xcfcaa0, 0xe0dcc4, { foot: 'plain' }],
  [-449, 808, 5, 'boxes', 0xcbb894, 0xe6e2d8, { foot: 'plain' }],
  [-742, -99, 2, 'bare', 0xc9b99c, 0x6c7c8c, { high: 4.4 }],
  [-474, 792, 5, 'boxes', 0xc98250, 0x5fb09a],
  [276, 940, 6, 'boxes', 0xc9b99c, 0xa89c8a],
  [-784, 193, 6, 'boxes', 0xdfd2b4, 0x8f9ca8, { high: 4.4 }],
  [-719, -178, 7, 'bands', 0xcfc4a0, 0x5f8fa0, { high: 5 }],
  [176, -665, 3, 'bare', 0xc9c4b8, 0xa9a49a],
  [-488, 787, 5, 'slabs', 0xd6bfa0, 0xc4ae92],
  [-514, 765, 5, 'bands', 0xe6e0dc, 0xcfc6c0, { foot: 'plain' }],
  [-781, 261, 4, 'boxes', 0xc9bd88, 0xb0a478, { foot: 'plain' }],
  [696, 657, 4, 'boxes', 0xa3503a, 0xc4bcb0, { foot: 'plain' }],
  [-525, 759, 4, 'slabs', 0xdcd8d6, 0xe8e6e4, { foot: 'plain' }],
  [-548, 738, 5, 'boxes', 0xc08a70, 0xa8a4a0, { high: 5 }],
  [-639, -330, 4, 'slabs', 0xcfcbbe, 0xb4b0a4],
  [-560, 730, 4, 'slabs', 0xcfc098, 0x9a4038, { foot: 'plain' }],
  [600, -471, 4, 'slabs', 0xcfd6d0, 0x5f9c84],
  [632, 746, 4, 'slabs', 0xa3483a, 0xcfc8bc, { foot: 'plain' }],
  [833, -127, 4, 'bare', 0xcfc8b4, 0xb8b2a0, { foot: 'plain' }],
  [107, -688, 2, 'slabs', 0xdcd8ca, 0xc9c4b4, { foot: 'plain' }],
  [-580, 718, 5, 'boxes', 0xc07a5c, 0xd0c8be, { high: 5 }],
  [-598, 710, 3, 'boxes', 0xcfcabc, 0xa8a49a, { high: 5 }],
  [-193, 967, 5, 'classical', 0xdfd6c4, 0xeee8da, { foot: 'plain' }],
  [779, 569, 3, 'boxes', 0xb89c6c, 0x9c8458, { foot: 'plain' }],
  [-399, 880, 7, 'stripes', 0xd6cba8, 0x9c6c40],
  [-631, 674, 5, 'slabs', 0x9fb0a0, 0xd0ccc0],
  [-661, -340, 3, 'bands', 0xc4c8cc, 0xa4a8ac],
  [-773, -120, 6, 'bands', 0xb4a68c, 0x9c907a],
  [-740, -205, 7, 'bands', 0x7fb0c4, 0xd0d4d6, { high: 5 }],
  [498, -575, 3, 'slabs', 0xcfc8b4, 0xa9a48f, { high: 4.4 }],
  [-811, 266, 5, 'boxes', 0xc4b47c, 0xa89a68, { foot: 'plain' }],
  [871, -67, 4, 'school', 0xd4d8d2, 0xb8bcb6],
  [-456, 852, 7, 'stripes', 0xe6dcc0, 0xc9bfa4],
  [-509, 814, 8, 'stripes', 0xe6d8b8, 0xa8743c],
  [-654, 661, 3, 'slabs', 0xc9ccce, 0x5c6064, { foot: 'plain' }],
  [-173, 985, 5, 'slabs', 0xc9b850, 0x8a8c94, { foot: 'plain' }],
  [680, 731, 4, 'boxes', 0x8f4438, 0xb8b4ae, { foot: 'plain' }],
  [724, 681, 3, 'boxes', 0xa8503c, 0xb8a090, { foot: 'plain' }],
  [821, 530, 4, 'slabs', 0xa8a69a, 0x9c4038, { foot: 'plain' }],
  [-590, -448, 3, 'slabs', 0xd0b880, 0x6a5540, { mansard: 0x7a4c3c }],
  [106, -717, 1, 'bare', 0xd6c47c, 0xc4b26c, { foot: 'plain' }],
  [-565, -474, 3, 'bare', 0xdcc896, 0xc4b080, { foot: 'plain' }],
  [-536, 803, 3, 'boxes', 0xcfd0a4, 0xe0d8c4, { foot: 'plain' }],
  [-15, 1021, 6, 'slabs', 0xd6d0ae, 0x6f7a80],
  [-656, -378, 3, 'slabs', 0xc08a58, 0xd8c08c],
  [-556, 794, 3, 'bare', 0xe0d6c2, 0xcfc6b2, { high: 4.4 }],
  [-142, 1008, 4, 'classical', 0xe6dcc4, 0xf0e9d6, { high: 6 }],
  [318, 985, 9, 'stripes', 0xc4bfa4, 0xa8a48c],
  [-796, -129, 5, 'bands', 0xa89a84, 0x8f8470, { high: 4.4 }],
  [-835, 264, 4, 'boxes', 0xcfc2a4, 0xb0a68c],
  [231, 1013, 6, 'slabs', 0xd6d6a0, 0xc4c488],
  [-690, 651, 4, 'bare', 0xc49a84, 0x6a5048, { high: 4.4 }],
  [-162, -716, 1, 'school', 0xcfd0b4, 0xb0b098, { foot: 'plain' }],
  [-488, 866, 5, 'slabs', 0xb8644a, 0xd0c49a, { mansard: 0x5a5c64 }],
  [-691, -358, 5, 'slabs', 0xd9d6cc, 0xb0aca0],
  [-427, 911, 7, 'slabs', 0xe6e0c0, 0xd6c46c],
  [-680, 679, 4, 'bare', 0xd6a886, 0xa8806a, { high: 4.4 }],
  [-852, 87, 3, 'bare', 0xe0dcc8, 0xc49a7a, { foot: 'plain' }],
  [-729, 606, 2, 'slabs', 0x9c8c74, 0x82745f],
  [207, -729, 4, 'bare', 0x8a5548, 0x6f4a40],
  [-768, -235, 5, 'slabs', 0x8f8f94, 0x6c6c70],
  [-830, 368, 4, 'bands', 0xb8b4ac, 0x4a5460, { high: 4.4 }],
  [-643, -434, 3, 'boxes', 0xc4a878, 0x9c4a48, { foot: 'plain' }],
  [-678, -394, 3, 'bands', 0xc0b090, 0xa89a7c],
  [-711, -348, 4, 'slabs', 0xd0d6d8, 0xb8bec0, { foot: 'plain' }],
  [753, 704, 3, 'boxes', 0xb85a40, 0xd0b8a0, { foot: 'plain' }],
  [-664, -417, 4, 'boxes', 0xc49a50, 0xa88848, { foot: 'plain' }],
  [-854, -10, 3, 'boxes', 0x8f8f80, 0x7a7a6c, { foot: 'plain' }],
  [-862, 40, 3, 'slabs', 0xc9bfae, 0xc09a34],
  [-868, 82, 4, 'boxes', 0xdcd0a8, 0xc4b88c, { foot: 'plain' }],
  [-628, -471, 3, 'slabs', 0xb8b0a0, 0x9c9484],
  [-865, 277, 4, 'boxes', 0xa89454, 0x8f7f50, { foot: 'plain' }],
  [207, -749, 5, 'bare', 0x8a7464, 0x6f5f54, { high: 5 }],
  [-613, -489, 4, 'boxes', 0xa8a890, 0x7a7868, { foot: 'plain' }],
  [-752, -307, 5, 'slabs', 0xcfc4b0, 0x8f3c34],
  [-532, 865, 6, 'slabs', 0xe6dc9c, 0xb07a50],
  [-746, 621, 3, 'slabs', 0xdcb888, 0xc49c70],
  [89, 1065, 6, 'boxes', 0xdcd8d4, 0xa07060],
  [-581, -525, 2, 'slabs', 0xc9b98c, 0xa85c40, { foot: 'plain' }],
  [-876, 209, 6, 'slabs', 0xe6dcac, 0xc4b88c],
  [-811, -198, 6, 'classical', 0xd6d0b8, 0xe6e0ca, { foot: 'arches', high: 6.2 }],
  [-768, -288, 5, 'slabs', 0xb8b2a4, 0x8a4a40],
  [-803, -222, 7, 'boxes', 0xa06a54, 0x8c9494, { high: 4.4 }],
  [-882, 148, 4, 'boxes', 0xa8a09c, 0x9c9490, { foot: 'plain' }],
  [-570, -543, 3, 'boxes', 0xbdbcb4, 0x5c5c60, { foot: 'plain' }],
  [-883, 125, 2, 'classical', 0x8f7252, 0xa88a68, { foot: 'plain' }],
  [727, 768, 4, 'bands', 0xcfa878, 0xb89468, { foot: 'plain' }],
  [-884, 110, 2, 'classical', 0xa07850, 0xb89470, { foot: 'plain' }],
  [-884, 94, 4, 'slabs', 0xc4c2be, 0xa8a6a2, { foot: 'plain' }],
  [-883, 77, 4, 'slabs', 0xcfc8b4, 0xb0a898],
  [-883, 52, 3, 'bands', 0xc9a040, 0xd0cabc],
  [37, 1082, 3, 'slabs', 0xc4b890, 0xd0cab4, { foot: 'plain' }],
  [-875, -29, 4, 'boxes', 0xd8d8d6, 0xb8b8b4],
  [-866, -74, 1, 'bands', 0xd8d6cc, 0x6a3438, { mansard: 0x6a3438 }],
  [-862, -99, 5, 'boxes', 0xa89c94, 0x8f8480],
  [-797, 575, 4, 'slabs', 0x8fae80, 0xc98a3c, { mansard: 0x6a4038 }],
  [-702, -427, 4, 'slabs', 0xc9c4a0, 0xa8a484],
  [781, 728, 4, 'boxes', 0xb85048, 0xd0b8a0, { foot: 'plain' }],
  [-738, -381, 3, 'slabs', 0xc9b490, 0xb0a080],
  [862, 610, 3, 'bare', 0xa8a8a0, 0xa05a44, { foot: 'plain' }],
  [-649, -493, 3, 'boxes', 0xd8ccb0, 0xa86850, { high: 4.4 }],
  [-732, -392, 3, 'classical', 0x7c8a8c, 0xa0acac, { high: 4.4 }],
  [-513, -615, 4, 'slabs', 0xa8a498, 0x8f8c84, { foot: 'plain' }],
  [176, 1084, 5, 'slabs', 0xcfa898, 0xe0ccc0, { mansard: 0x5c3038 }],
  [-772, -332, 5, 'boxes', 0xdcd8b8, 0xb8b090],
  [-688, -452, 3, 'slabs', 0xc9c4ac, 0xb0ac98, { foot: 'plain' }],
  [-682, -462, 2, 'slabs', 0xb0a898, 0x98907f, { foot: 'plain' }],
  // Round the clinics and up to Vodno.
  [-1111, 788, 5, 'boxes', 0xd0c08c, 0xa88858],
  [-1129, 798, 5, 'slabs', 0xd0c8b0, 0xc07a3c],
  [-1106, 729, 4, 'bare', 0xcfcfbc, 0x9c4a50, { foot: 'plain' }],
  [-1086, 697, 5, 'boxes', 0xd0dcb8, 0xb8a888, { foot: 'plain' }],
  [-1101, 1005, 3, 'school', 0xcfc498, 0xb0a478, { foot: 'plain' }],
  [-1077, 664, 4, 'boxes', 0xa8b89c, 0x9c4038, { foot: 'plain' }],
  [-970, 1066, 7, 'slabs', 0xd9c47c, 0xebe7da, { foot: 'plain' }],
  [-1167, 682, 7, 'boxes', 0xb0a89a, 0x3f4244],
  [-1232, 907, 5, 'boxes', 0xbda476, 0xa08858, { foot: 'plain' }],
  [-898, 632, 4, 'slabs', 0xa09c88, 0x8a8674],
  [-1146, 655, 7, 'boxes', 0xcfc6b8, 0x3c3c40, { high: 4.4 }],
  [-1164, 646, 7, 'boxes', 0xcfc6b8, 0x3c3c40, { high: 4.4 }],
  [-1101, 625, 5, 'slabs', 0xdcc88c, 0xa86c48, { foot: 'plain' }],
  [-930, 612, 4, 'boxes', 0xe0e0dc, 0xc4c8c4, { foot: 'plain', mansard: 0x8a3c40 }],
  [-839, 630, 6, 'bands', 0x3f4244, 0xc4bc9c, { high: 5 }],
  [-1183, 642, 8, 'boxes', 0xa8ac9c, 0x5c6054],
  [-1087, 1113, 4, 'slabs', 0xb08a68, 0xa07850],
  [-906, 580, 4, 'bare', 0xb07c54, 0x98684a, { foot: 'plain' }],
  [-966, 544, 5, 'bare', 0xa8482f, 0x7a3a2c, { high: 5 }],
  [-1213, 628, 4, 'slabs', 0x9ca49c, 0x7c847c, { foot: 'plain' }],
  [-920, 552, 4, 'slabs', 0xcfcfc4, 0x5c7468, { high: 5, mansard: 0x3f6a58 }],
  [-1291, 961, 5, 'boxes', 0xc4b49c, 0xb0a088, { high: 4.4 }],
  [-1051, 537, 6, 'bands', 0xd6dccf, 0xa8b0a4],
  [-954, 515, 5, 'slabs', 0xb0a294, 0x6a5a50],
  [-975, 510, 5, 'slabs', 0xcf9850, 0xd8a868, { high: 4.4 }],
  [-939, 514, 4, 'slabs', 0x5c6874, 0xa8344c, { high: 5 }],
  [-1126, 530, 6, 'bands', 0xc4c8bc, 0xa8aca0, { high: 4.4 }],
  [-1175, 520, 5, 'boxes', 0x7c3438, 0x5c4448],
  [-946, 1233, 3, 'bare', 0x8c8880, 0xa05c48, { foot: 'plain' }],
  [-785, 1184, 3, 'boxes', 0xd8d8d8, 0x4a3030, { foot: 'plain' }],
  [-1302, 524, 2, 'school', 0xcfcf9c, 0xa83c40, { foot: 'plain' }],
  [-1363, 504, 12, 'stripes', 0xb0b49c, 0x6c5044],
  [-525, 1065, 5, 'boxes', 0xe6e4d6, 0xd0ccbc, { foot: 'plain' }],
  [-487, 975, 5, 'bare', 0xcfcfcc, 0xbcbcb8, { foot: 'plain' }],
  [-549, 1138, 5, 'slabs', 0xc49c80, 0xd6c0a0, { foot: 'plain' }],
  [-492, 1072, 5, 'slabs', 0xe0d8b0, 0x8a4a3c, { mansard: 0x7a3a34 }],
  [-505, 1139, 10, 'stripes', 0xd0c49c, 0xa0503c, { foot: 'plain' }],
  [-454, 1147, 3, 'bands', 0xe0d6b4, 0x6c7078, { foot: 'plain' }],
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

/** Finds what was seen at a place, or near enough; kept by squares of 64 m. */
function near<T extends { x: number; z: number }>(
  all: readonly T[],
): (x: number, z: number) => T | undefined {
  const cell = (v: number): number => Math.floor(v / 64);
  const cells = new Map<string, T[]>();
  for (const k of all)
    for (const x of new Set([cell(k.x - NEAR), cell(k.x + NEAR)]))
      for (const z of new Set([cell(k.z - NEAR), cell(k.z + NEAR)]))
        cells.set(`${x} ${z}`, [...(cells.get(`${x} ${z}`) ?? []), k]);
  return (x, z) =>
    cells.get(`${cell(x)} ${cell(z)}`)?.find((k) => Math.abs(k.x - x) < NEAR && Math.abs(k.z - z) < NEAR);
}

const seen = near(LOOKS);
const home = near(
  HOMES.map(([x, z, storeys, wall]) => ({ x, z, top: storeys * 2.9 + 0.5, wall: aged(wall) })),
);

/** Schools and clinics are painted in pale colours, and brighter ones under the windows. */
const CLASSES = [0xe8e4d6, 0xe2d6b0, 0xdfe2dc, 0xd9d3c4, 0xe6d9c0, 0xd2dccf].map(aged);
const BRIGHT = [0xb65a4e, 0x5f97b8, 0xd8b24a, 0x6fa88a, 0xc9c3b2, 0xc98a52].map(aged);
const CLINIC = /КЛИНИК|БОЛНИЦ|АМБУЛАНТ|ИНСТИТУТ|ХИРУРГ|СТОМАТОЛОГ/;
/** The grounds of the Mother Teresa clinics, where all but a few houses stand without a name on the map. */
const clinics = (x: number, z: number): boolean => x > -1245 && x < -540 && z > 745 && z < 1150;

function schoolOf(h: House, x: number, z: number): Look {
  const wall = CLASSES[h.seed % CLASSES.length]!;
  const plain = CLINIC.test(h.name) || clinics(x, z);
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
  const small = home(x, z);
  if (known) h.look = known.look;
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
  else if (small) [h.top, h.wall] = [small.top, small.wall];
  else if (h.kind === Kind.School && h.top > 5.5) h.look = schoolOf(h, x, z);
  if (!h.look) return;
  h.top = h.look.high + h.look.floors * h.look.storey;
  h.roof = Roof.Flat;
  if (h.kind === Kind.House) h.kind = Kind.Flats;
}
