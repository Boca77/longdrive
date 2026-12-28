/** What colours walls have in each part of the city, as measured from pictures taken along its streets. */
import { hash2 } from '../core/math';
import { rgb, type Rgb } from '../render/geo';
import type { Reader } from './read';

/** Metres to the side of a square whose colours are known, and how its number is put together. */
const SQUARE = 256;
const ROW = 256;

export class Tones {
  /** For each square: how often one sees a colour, counted up, and the colour. */
  private readonly squares = new Map<number, [upTo: number, tone: Rgb][]>();

  constructor(
    r: Reader,
    private readonly x0: number,
    private readonly z0: number,
  ) {
    for (let n = r.vu(); n > 0; n--) {
      const key = r.vu();
      let sum = 0;
      const list = Array.from({ length: r.u8() }, (): [number, Rgb] => {
        sum += r.u8();
        return [sum, rgb((r.u8() << 16) | (r.u8() << 8) | r.u8())];
      });
      if (list.length) this.squares.set(key, list);
    }
  }

  get size(): number {
    return this.squares.size;
  }

  /** The colour of a house that stands there, or nothing where nobody has taken pictures. */
  at(x: number, z: number, seed: number): Rgb | null {
    // Next to the edge of a square some are like those beyond it, or one would see the edge.
    const off = (n: number): number => (hash2(Math.round(x), Math.round(z), n) - 0.5) * 150;
    const [i, j] = [
      Math.floor((x + off(61) - this.x0) / SQUARE),
      Math.floor((z + off(62) - this.z0) / SQUARE),
    ];
    const list = this.squares.get(i * ROW + j);
    if (!list) return null;
    const luck = hash2(seed, Math.round(x + z), 63) * list.at(-1)![0];
    return list.find(([upTo]) => luck <= upTo)![1];
  }
}
