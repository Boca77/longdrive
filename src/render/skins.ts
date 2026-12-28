/**
 * Photographs of real surfaces and leaves, packed by `tools/skins/build.py`. If they can't be had, the game
 * makes do with those it draws itself, see `grain.ts` and `leaves.ts`.
 */
import { GRAINS, type Grain } from './grain';

export interface Skins {
  /** The layers of `uGrain` one after the other, `size` dots to the side. */
  grain: Uint8Array;
  size: number;
  leaves: ImageBitmap;
}

const FILES = import.meta.glob<string>('./skins/*.webp', { query: '?url', import: 'default', eager: true });

async function picture(name: string): Promise<ImageBitmap> {
  const url = FILES[`./skins/${name}.webp`];
  if (!url) throw new Error(`There is no picture of ${name}`);
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
  // Numbers rather than colours, so nothing may touch them on the way.
  return createImageBitmap(await answer.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}

/** Brings the four grey pictures that make up a layer together, into the four channels of its dots. */
export function weave(from: Uint8ClampedArray, size: number, into: Uint8Array, at: number): void {
  const row = size * 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const to = at + (y * size + x) * 4;
      const a = (y * row + x) * 4;
      const b = a + size * row * 4;
      into[to] = from[a]!;
      into[to + 1] = from[a + size * 4]!;
      into[to + 2] = from[b]!;
      into[to + 3] = from[b + size * 4]!;
    }
  }
}

/** Up to this many dots to the side, the small pictures will do. */
const SMALL = 512;

/** Fetches them all. `size` is the number of dots to the side of a surface, up to 1024. */
export async function loadSkins(size: number): Promise<Skins | null> {
  try {
    const names = Object.keys(GRAINS) as Grain[];
    const [leaves, ...surfaces] = await Promise.all([
      picture('leaves'),
      ...names.map((name) => picture(size > SMALL ? name : `${name}-small`)),
    ]);
    const grain = new Uint8Array(size * size * 4 * names.length);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size * 2;
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    surfaces.forEach((bitmap, i) => {
      c.drawImage(bitmap, 0, 0, size * 2, size * 2);
      bitmap.close();
      weave(c.getImageData(0, 0, size * 2, size * 2).data, size, grain, i * size * size * 4);
    });
    return { grain, size, leaves: leaves! };
  } catch (error) {
    console.warn('Without photographs of surfaces:', error);
    return null;
  }
}
