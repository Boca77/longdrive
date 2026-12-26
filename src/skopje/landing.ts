/** Where streets come down from bridges, and which way they go on from there. */
import type { Edge } from './lie';

export interface Landing {
  x: number;
  z: number;
  /** Away from the bridge. */
  ux: number;
  uz: number;
  half: number;
}

const CELL = 32;
/** Streets for cars, by the numbers of `Way`. */
const DRIVEN = 8;
const NONE: readonly Landing[] = [];

export class Landings {
  private readonly cells = new Map<number, Landing[]>();

  constructor(edges: readonly Edge[]) {
    // Where a stretch of deck begins or ends with its street, and which way it goes from there.
    const tips = new Map<string, [Edge, number, number][]>();
    const at = (x: number, z: number): string => `${Math.round(x)},${Math.round(z)}`;
    for (const e of edges) {
      const n = e.deck?.length ?? 0;
      if (n < 2) continue;
      for (const [i, j] of [
        [0, 1],
        [n - 1, n - 2],
      ] as const) {
        if (Number.isNaN(e.deck![i]! + e.deck![j]!)) continue;
        const [x, z] = [e.line[i * 2]!, e.line[i * 2 + 1]!];
        const [dx, dz] = [e.line[j * 2]! - x, e.line[j * 2 + 1]! - z];
        const l = Math.hypot(dx, dz) || 1;
        const list = tips.get(at(x, z)) ?? [];
        list.push([e, dx / l, dz / l]);
        tips.set(at(x, z), list);
      }
    }
    for (const edge of edges) {
      const { way, deck, line, width } = edge;
      if (!deck || way > DRIVEN) continue;
      const up = (i: number): boolean => !Number.isNaN(deck[i] ?? NaN);
      const n = deck.length;
      for (let i = 0; i < n; i++) {
        if (!up(i)) continue;
        for (const s of [-1, 1]) {
          // Up there on this side, and nothing on the other.
          if (up(i + s) || !up(i - s)) continue;
          const [x, z] = [line[i * 2]!, line[i * 2 + 1]!];
          const [dx, dz] = [x - line[(i - s) * 2]!, z - line[(i - s) * 2 + 1]!];
          const l = Math.hypot(dx, dz) || 1;
          // Another bridge goes on from here.
          if (tips.get(at(x, z))?.some(([e, ux, uz]) => e !== edge && (ux * dx + uz * dz) / l > 0.3))
            continue;
          this.put({ x, z, ux: dx / l, uz: dz / l, half: width / 2 + 0.6 });
        }
      }
    }
  }

  private put(p: Landing): void {
    const [i, j] = [Math.floor(p.x / CELL), Math.floor(p.z / CELL)];
    for (let u = i - 1; u <= i + 1; u++)
      for (let v = j - 1; v <= j + 1; v++) {
        const key = (u + 1024) * 4096 + v + 1024;
        const list = this.cells.get(key);
        if (list) list.push(p);
        else this.cells.set(key, [p]);
      }
  }

  near(x: number, z: number): readonly Landing[] {
    return this.cells.get((Math.floor(x / CELL) + 1024) * 4096 + Math.floor(z / CELL) + 1024) ?? NONE;
  }
}
