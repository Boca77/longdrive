/** What Skopje is painted with. The tools colour the far view of the city with the same, see `far.mjs`. */
import { rgb, type Rgb } from '../render/geo';

/** By what lies on the ground, see `Lay`. */
export const PAVED = [
  0xa9ac5c, 0x7c7a77, 0xb7b1a7, 0xccc0ae, 0x83807c, 0xb09a7c, 0x87944c, 0xb5ab9c, 0x8f857c, 0x5f7a66,
] as const;
export const PAVED_RGB: readonly Rgb[] = PAVED.map(rgb);

/** By what the land is like, see `Land`: two tones that run into each other. */
export const GROWN: readonly (readonly [number, number])[] = [
  [0xa9a070, 0x929657],
  [0x84934a, 0x9a9f56],
  [0x6f8040, 0x7f8a47],
  [0x9d9c52, 0xb5a968],
  [0xd2b765, 0xb3ac55],
  [0xa3a359, 0xb8a968],
  [0xbfa78c, 0xa8958a],
  [0xb8aa98, 0xa79c8e],
  [0x7fa056, 0x8daa5c],
  [0x9aa35a, 0xb0ab6e],
  [0x9fae55, 0xb7b064],
  [0xb5aa9d, 0xa59b90],
  [0xe2cb9c, 0xd6bd8c],
  [0xb09a58, 0x9fa050],
  [0x858f52, 0xa39b6e],
];

export const KERB = rgb(0xc6c0b6);
export const LINE = rgb(0xf4ecdc);
export const STEEL = rgb(0x9a9794);
export const SLEEPER = rgb(0x6e5f55);
export const CONCRETE = rgb(0xc9bcaa);
export const CONCRETE_DARK = rgb(0xa39688);

/** Roofs as seen from far above: flat ones and pitched ones, see `far.mjs`. */
export const ROOFS = { 255: 0xa79c91, 254: 0xb0694c } as const;

/** What landmarks are made of. Kept here, where nothing else has to be ready first. */
export const WHITE = rgb(0xf3efe6);
export const CREAM = rgb(0xefe4cc);
export const GOLD = rgb(0xe0b652);
export const GLASS = rgb(0x86aab8);
/** Panes that are not part of a wall: dark, and the material of all that is solid lets those mirror the sky. */
export const DARK_GLASS = rgb(0x38454b);
export const CURTAIN = rgb(0xaaa69c);
export const DARK = rgb(0x3d3a3c);
export const STONE = rgb(0xd9c8ab);
export const LEAD = rgb(0x93a0a4);
