import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { closeUp } from '../src/skopje/block';
import { cellOf, CELLS, Lie, Way } from '../src/skopje/lie';
import { measure, opens, raise, Yard } from '../src/skopje/raise';
import { Reader } from '../src/skopje/read';
import { readTile, type Tile } from '../src/skopje/tile';

const load = (name: string): Uint8Array =>
  new Uint8Array(gunzipSync(readFileSync(`public/skopje/${name}.sk`)));
const lie = new Lie(load('city'));

function square(tx: number, tz: number): Tile {
  const r = new Reader(load(`${tx >> 1}-${tz >> 1}`));
  for (let k = 0; ; k++) {
    const bytes = r.raw(r.vu());
    if (k === (tx % 2) + (tz % 2) * 2) return readTile(tx, tz, bytes);
  }
}

/** How far it is to the nearest of all that is solid, see `Yard.hard`. */
function clear(hard: ArrayLike<number>, x: number, z: number): number {
  let far = Infinity;
  for (let k = 0; k < hard.length; k += 8) {
    const [dx, dz, angle] = [x - hard[k]!, z - hard[k + 1]!, hard[k + 4]!];
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const u = Math.max(0, Math.abs(dx * c + dz * s) - hard[k + 2]!);
    const v = Math.max(0, Math.abs(dz * c - dx * s) - hard[k + 3]!);
    far = Math.min(far, Math.hypot(u, v));
  }
  return far;
}

const HALLS = [63, 68, 69, 70, 71, 72, 73, 74, 83, 84, 85, 86];
/** The files they are in. */
const FILES = ['20-18', '21-18', '23-16', '23-18', '24-18', '24-19', '25-19', '25-20', '26-20'];

/** Two crowded squares near the middle and one with fewer houses. */
describe.each([
  [43, 36],
  [44, 36],
  [42, 36],
])('The plain flats and shops of square %i, %i', (tx, tz) => {
  const tile = square(tx, tz);
  const shell = raise(lie, tile);
  const cells = new Map<number, Yard>();
  closeUp(lie, tile, (x, z) => {
    const cell = cellOf(x - tile.x0, z - tile.z0);
    if (!cells.has(cell)) cells.set(cell, new Yard(lie));
    return cells.get(cell)!;
  });
  const index = shell.panes!.index!;

  it('keep all their walls from afar, sorted by small squares', () => {
    const { cuts } = shell;
    expect(cuts).toHaveLength(CELLS * CELLS + 1);
    expect(cuts[0]).toBeGreaterThan(0);
    for (let i = 0; i < CELLS * CELLS; i++) {
      expect(cuts[i + 1]).toBeGreaterThanOrEqual(cuts[i]!);
      expect((cuts[i + 1]! - cuts[i]!) % 3).toBe(0);
    }
    expect(cuts[CELLS * CELLS]).toBe(index.length);
    // None is there twice and none is lost: every corner is still used.
    const used = new Set(index);
    expect(used.size).toBe(shell.panes!.attributes[0]!.array.length / 3);
  });

  it('have walls from close by wherever those from afar are taken away', () => {
    for (let i = 0; i < CELLS * CELLS; i++) {
      const gone = shell.cuts[i + 1]! > shell.cuts[i]!;
      expect(cells.has(i) && !cells.get(i)!.panes.empty, `small square ${i}`).toBe(gone);
    }
  });

  it('are sound and not too dear', () => {
    let corners = 0;
    for (const y of cells.values())
      for (const g of [y.panes, y.solid]) {
        if (g.empty) continue;
        const made: BufferGeometry = g.build();
        corners += made.index!.count;
        expect((made.getAttribute('position').array as Float32Array).every(Number.isFinite)).toBe(true);
      }
    expect(corners / 3 / tile.houses.filter(opens).length).toBeLessThan(12000);
  });
});

describe('The plain shopping centres', () => {
  const tiles = FILES.flatMap((name) => {
    const [fx, fz] = name.split('-').map(Number) as [number, number];
    return [0, 1, 2, 3].map((k) => square(fx * 2 + (k % 2), fz * 2 + (k >> 1)));
  });
  const halls = tiles.flatMap((tile) =>
    tile.houses.filter((h) => HALLS.includes(h.mark)).map((house) => ({ tile, house })),
  );

  it('are all there', () => {
    expect(halls.map((h) => h.house.mark).sort((a, b) => a - b)).toEqual(HALLS);
  });

  it('leave the streets before their doors free', () => {
    for (const { tile, house } of halls) {
      const p = measure(lie, house);
      const { hard, solid } = raise(lie, { ...tile, houses: [house] });
      expect((solid!.attributes[0]!.array as Float32Array).every(Number.isFinite)).toBe(true);
      const own = new Yard(lie);
      own.stop(p);
      const reach = Math.hypot(p.long, p.wide) + 12;
      for (const { way, line, width } of lie.edges) {
        if (way > Way.Service) continue;
        for (let i = 0; i + 3 < line.length; i += 2) {
          const [ax, az, bx, bz] = [line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!];
          const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
          for (let s = 0; s <= steps; s++) {
            const [x, z] = [ax + ((bx - ax) * s) / steps, az + ((bz - az) * s) / steps];
            if (Math.hypot(x - p.x, z - p.z) > reach) continue;
            // Some lanes are drawn right along the wall: there the doors may stand out by half a metre.
            const least = Math.min(width / 2 - 0.3, clear(own.hard, x, z) - 0.6);
            expect(clear(hard, x, z), `${house.mark} at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBeGreaterThan(
              least,
            );
          }
        }
      }
    }
  });
});
