/** The races there are, and where each of them goes. */
import type { Place } from '../life/routes';

export interface Course {
  id: string;
  name: string;
  /** What to expect, in a few words. */
  about: string;
  laps: number;
  /** Places it runs through in turn. The first is the start. */
  via: readonly Place[];
}

const [E, S, W, N] = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

/** Once round the middle of the city. */
const BLOCK: readonly Place[] = [
  { x: -2380, z: 63, yaw: E },
  { x: -2256, z: 160, yaw: S },
  { x: -2380, z: 204, yaw: W },
  { x: -2497, z: 100, yaw: N },
  { x: -2580, z: -86, yaw: W },
  { x: -2668, z: 20, yaw: S },
];

export const COURSES = [
  {
    id: 'city',
    name: 'Downtown Laps',
    about: 'Square corners between the towers',
    laps: 2,
    via: [{ x: -2460, z: 63, yaw: E }, ...BLOCK, ...BLOCK, { x: -2440, z: 63, yaw: E }],
  },
  {
    id: 'town',
    name: 'Old Town Dash',
    about: 'Narrow streets, then out through the fields',
    laps: 1,
    via: [
      { x: -130, z: 3, yaw: E },
      { x: 200, z: 80 },
      { x: 60, z: 160 },
      { x: -200, z: 40 },
      { x: 29, z: -425 },
      { x: 505, z: -494 },
    ],
  },
  {
    id: 'coast',
    name: 'Coast Run',
    about: 'Long fast bends beside the sea',
    laps: 1,
    via: [
      { x: 300, z: 416, yaw: W },
      { x: -780, z: 443, yaw: W },
      { x: -2160, z: 362, yaw: W },
    ],
  },
  {
    id: 'climb',
    name: 'Mountain Climb',
    about: 'Hairpins all the way up the pass',
    laps: 1,
    via: [
      { x: -430, z: -590, yaw: N },
      { x: -486, z: -960 },
      { x: -150, z: -1190 },
      { x: -200, z: -1267, yaw: E },
    ],
  },
  {
    id: 'descent',
    name: 'Hairpin Descent',
    about: 'Down the far side, brakes glowing',
    laps: 1,
    via: [
      { x: -96, z: -1080, yaw: S },
      { x: 0, z: -846 },
      { x: 100, z: -906 },
      { x: -20, z: -600, yaw: S },
    ],
  },
  {
    id: 'tunnel',
    name: 'Tunnel Sprint',
    about: 'Flat out through the mountains',
    laps: 1,
    via: [
      { x: 386, z: 60, yaw: N },
      { x: -300, z: -902, yaw: W },
      { x: -1040, z: 0, yaw: S },
    ],
  },
  {
    id: 'ring',
    name: 'Ring Road',
    about: 'Top speed round the skyline',
    laps: 1,
    via: [
      { x: -1100, z: -100, yaw: W },
      { x: -2500, z: -346, yaw: W },
      { x: -3018, z: 200, yaw: S },
    ],
  },
  {
    id: 'suburbs',
    name: 'Garden Suburbs',
    about: 'Hedges, driveways and one fast road',
    laps: 1,
    via: [
      { x: -1960, z: 320, yaw: E },
      { x: -1840, z: 236 },
      { x: -1910, z: 130, yaw: N },
      { x: -1770, z: -20, yaw: N },
      { x: -1840, z: -395, yaw: W },
      { x: -2090, z: -400 },
      { x: -2089, z: -590, yaw: N },
      { x: -2440, z: -600, yaw: W },
    ],
  },
  {
    id: 'snow',
    name: 'Snow Climb',
    about: 'Up from the city into winter',
    laps: 1,
    via: [
      { x: -1737, z: -693, yaw: E },
      { x: -1478, z: -942 },
      { x: -912, z: -1044, yaw: E },
      { x: -652, z: -1100, yaw: E },
    ],
  },
  {
    id: 'tour',
    name: 'Grand Tour',
    about: 'The whole map in one go',
    laps: 1,
    via: [
      { x: 215, z: 16, yaw: E },
      { x: 705, z: 210, yaw: S },
      { x: 300, z: 416, yaw: W },
      { x: -1420, z: 400, yaw: W },
      { x: -2500, z: 320, yaw: N },
      { x: -2500, z: -200, yaw: N },
      { x: -1776, z: -410, yaw: S },
      { x: -1480, z: -145, yaw: E },
      { x: -132, z: -398, yaw: E },
      { x: 40, z: -270, yaw: S },
    ],
  },
] as const satisfies readonly Course[];

/** Round the bridges of Skopje. */
const BRIDGES: readonly Place[] = [
  { x: 628, z: 100, yaw: N },
  { x: 440, z: -200, yaw: W },
  { x: -290, z: -223, yaw: W },
  { x: -432, z: 200, yaw: S },
  { x: 27, z: 460, yaw: E },
];
/** Round the blocks of Aerodrom. */
const BLOCKS: readonly Place[] = [
  { x: 2155, z: 847, yaw: E },
  { x: 3017, z: 1762 },
  { x: 4391, z: 1442 },
  { x: 2625, z: 526, yaw: W },
];

export const SKOPJE_COURSES = [
  {
    id: 'sk-bridges',
    name: 'Both Banks',
    about: 'Two rounds over the Vardar and back',
    laps: 2,
    via: [{ x: 300, z: 440 }, ...BRIDGES, ...BRIDGES, { x: 300, z: 440 }],
  },
  {
    id: 'sk-boulevard',
    name: 'Boulevard Sprint',
    about: 'From Vlae to the centre, flat out',
    laps: 1,
    via: [
      { x: -5400, z: -1400, yaw: E },
      { x: -700, z: -130, yaw: E },
    ],
  },
  {
    id: 'sk-vodno',
    name: 'Vodno Climb',
    about: 'Out of the city, up into the woods',
    laps: 1,
    via: [
      { x: -729, z: 400, yaw: S },
      { x: -1285, z: 1000 },
      { x: -1900, z: 2300 },
    ],
  },
  {
    id: 'sk-ring',
    name: 'Skopje Bypass',
    about: 'Top speed past the whole city',
    laps: 1,
    via: [
      { x: -5896, z: -6299, yaw: 0.33 },
      { x: 8262, z: -2609, yaw: 1.27 },
    ],
  },
  {
    id: 'sk-aerodrom',
    name: 'Aerodrom Blocks',
    about: 'Two rounds between the towers',
    laps: 2,
    via: [...BLOCKS, ...BLOCKS, { x: 2155, z: 847, yaw: E }],
  },
  {
    id: 'sk-tour',
    name: 'Tour of Skopje',
    about: 'Every quarter, in one go',
    laps: 1,
    via: [
      { x: 27, z: 460, yaw: E },
      { x: 3017, z: 1762 },
      { x: 4700, z: -670 },
      { x: 1799, z: -4900 },
      { x: -2013, z: -3120 },
      { x: -5500, z: -1400 },
      { x: -700, z: 330 },
    ],
  },
] as const satisfies readonly Course[];

export const SAN_FRANCISCO_COURSES = [
  {
    id: 'sf-waterfront',
    name: 'The Embarcadero',
    about: 'Along the piers, from the ballpark to the Wharf',
    laps: 1,
    via: [
      { x: 1560, z: 900 },
      { x: 1165, z: -840 },
      { x: 300, z: -2120 },
      { x: -500, z: -2190 },
    ],
  },
  {
    id: 'sf-hills',
    name: 'Three Hills',
    about: 'Nob, Russian and Telegraph, up and down again',
    laps: 1,
    via: [
      { x: 700, z: -530 },
      { x: -430, z: -430 },
      { x: -1120, z: -1570 },
      { x: 60, z: -1570 },
    ],
  },
  {
    id: 'sf-goldengate',
    name: 'The Golden Gate',
    about: 'From the Marina through the Presidio and over the bridge',
    laps: 1,
    via: [
      { x: -2500, z: -1480 },
      { x: -4400, z: -1640 },
      { x: -6110, z: -2350 },
      { x: -6400, z: -4900 },
    ],
  },
  {
    id: 'sf-ocean',
    name: 'Peaks to Ocean',
    about: 'Down from Twin Peaks, through the park, along the beach',
    laps: 1,
    via: [
      { x: -3530, z: 3700 },
      { x: -4250, z: 2300 },
      { x: -6600, z: 2000 },
      { x: -9130, z: 2900 },
    ],
  },
] as const satisfies readonly Course[];

export type CourseId = (typeof COURSES | typeof SKOPJE_COURSES | typeof SAN_FRANCISCO_COURSES)[number]['id'];

export const courseOf = (id: string): Course | undefined => COURSES.find((c) => c.id === id);
