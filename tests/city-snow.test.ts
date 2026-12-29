import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { AREA, Lay, Lie, TILE, TILES_X } from '../src/skopje/lie';
import { DOT, DOTS, PIECE, shovel, shovelling, type Streets } from '../src/skopje/shovelled';
import { FROM } from '../src/skopje/places';
import { Reader } from '../src/skopje/read';
import { lay, readTile } from '../src/skopje/tile';
import { SkopjeWorld } from '../src/skopje/world';

const load = (name: string): Uint8Array => new Uint8Array(gunzipSync(readFileSync(`public/skopje/${name}`)));
const world = new SkopjeWorld(new Lie(load('city.sk')));
const known = new Set<number>();
/** Lays the ground of the square that a place is in. */
function open(x: number, z: number): void {
  const [tx, tz] = [Math.floor((x - AREA.x0) / TILE), Math.floor((z - AREA.z0) / TILE)];
  const id = tz * TILES_X + tx;
  if (known.has(id)) return;
  known.add(id);
  const r = new Reader(load(`${tx >> 1}-${tz >> 1}.sk`));
  for (let k = 0; k < 4; k++) {
    const bytes = r.raw(r.vu());
    if (k !== (tx & 1) + (tz & 1) * 2) continue;
    const tile = readTile(tx, tz, bytes);
    world.lay(id, { laid: lay(tile), land: tile.land }, new Float32Array(0));
  }
}
const city: Streets = {
  laidOver: (x, z, n, out) => world.laidOver(x, z, n, out),
  landAt: (x, z) => world.landAt(x, z),
  height: (x, z) => world.lie.height(x, z),
  deck: (x, z) => world.deckOver(x, z),
};
const corner = (v: number): number => Math.floor(v / PIECE) * PIECE;

describe('Snow in the streets of Skopje', () => {
  it('knows what lies on the ground, over the edge of a square as well', () => {
    const [x, z] = [AREA.x0 + 45 * TILE - 20, AREA.z0 + 36 * TILE - 20];
    open(x, z);
    const out = new Uint8Array(80 * 80);
    expect(world.laidOver(x, z, 80, out)).toBe(false);
    for (const [a, b] of [
      [40, 0],
      [0, 40],
      [40, 40],
    ] as const)
      open(x + a, z + b);
    expect(world.laidOver(x, z, 80, out)).toBe(true);
    for (let j = 0; j < 80; j++)
      for (let i = 0; i < 80; i++)
        expect(out[j * 80 + i]).toBe(world.layAt(x + (i + 0.5) / 2, z + (j + 0.5) / 2));
  });

  it('is thrown on the kerbs, and stays off the streets and the water', () => {
    let [banks, fields, streets, wet] = [0, 0, 0, 0];
    for (const s of ['boulevard', 'karpos', 'cair', 'vodno', 'bridge'] as const) {
      const at = FROM[s];
      for (const dx of [-32, 0, 32])
        for (const dz of [-32, 0, 32]) {
          const [x0, z0] = [corner(at.x + dx), corner(at.z + dz)];
          for (const a of [-12, 44]) for (const b of [-12, 44]) open(x0 + a, z0 + b);
          const { map, lie, whole } = shovel(city, x0, z0);
          expect(whole).toBe(true);
          expect(map.every(Number.isFinite) && lie.every(Number.isFinite)).toBe(true);
          for (let k = 0; k < DOTS * DOTS; k++) {
            const [e, thrown, lies] = [map[k * 4]!, map[k * 4 + 1]!, map[k * 4 + 2]!];
            const on = world.layAt(x0 + ((k % DOTS) + 0.5) * DOT, z0 + (Math.floor(k / DOTS) + 0.5) * DOT);
            if (on === Lay.Water) {
              wet++;
              expect(thrown + lies).toBe(0);
            } else if (on === Lay.Road) {
              streets++;
              expect(lies).toBe(0);
              expect(e).toBeLessThan(1);
            } else if (e > 0 && e < 1 && thrown > 0.4) banks++;
            else if (on === Lay.None && lies > 0.4) fields++;
          }
        }
    }
    expect(streets).toBeGreaterThan(10000);
    expect(banks).toBeGreaterThan(2000);
    expect(fields).toBeGreaterThan(5000);
    expect(wet).toBeGreaterThan(100);
  });

  it('does not lie under bridges, nor across the way onto one', () => {
    // Where a street of some width comes down from a bridge, on the ground a little before it.
    let seen = 0;
    for (const e of world.lie.edges) {
      if (!e.deck || e.way > 4 || e.line.length < 8 || seen > 12) continue;
      if (Math.hypot(e.line[0]!, e.line[1]!) > 3000 || !Number.isNaN(e.deck[0]!)) continue;
      const i = e.deck.findIndex((h) => !Number.isNaN(h));
      const [x, z] = [e.line[i * 2]!, e.line[i * 2 + 1]!];
      const [x0, z0] = [corner(x), corner(z)];
      for (const a of [-12, 44]) for (const b of [-12, 44]) open(x0 + a, z0 + b);
      const { map } = shovel(city, x0, z0);
      const k = (Math.floor((z - z0) / DOT) * DOTS + Math.floor((x - x0) / DOT)) * 4;
      expect(map[k]).toBeLessThan(0.5);
      seen++;
    }
    expect(seen).toBeGreaterThan(3);
  });

  it('is worked out fast enough to keep up with a car', () => {
    const at = FROM.boulevard;
    const [x0, z0] = [corner(at.x), corner(at.z)];
    const [all, longest]: number[][] = [[], []];
    for (let k = 0; k < 40; k++) {
      let [sum, most] = [0, 0];
      const work = shovelling(city, x0, z0);
      for (let done = false; !done;) {
        const from = performance.now();
        done = !!work.next().done;
        const ms = performance.now() - from;
        sum += ms;
        most = Math.max(most, ms);
      }
      all!.push(sum);
      longest!.push(most);
    }
    const middle = (list: number[]): number => list.sort((a, b) => a - b)[list.length >> 1]!;
    const [each, step] = [middle(all!), middle(longest!)];
    if (process.env['TIMES'])
      process.stderr.write(
        `a piece of snow takes ${each.toFixed(2)} ms, ${step.toFixed(2)} at most without a pause\n`,
      );
    // At 200 km/h some twelve come into view each second.
    expect(each).toBeLessThan(40);
    // And no frame waits for more than a small part of one.
    expect(step).toBeLessThan(each / 2);
  });
});
