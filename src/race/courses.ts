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

export type CourseId = (typeof COURSES)[number]['id'];

export const courseOf = (id: string): Course | undefined => COURSES.find((c) => c.id === id);
