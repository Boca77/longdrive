import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { strip } from '../src/render/bake';
import { GeoBuilder } from '../src/render/geo';
import { SKOPJE_COURSES } from '../src/race/courses';
import { Track } from '../src/race/track';
import { enclose } from '../src/skopje/garden';
import { Lay, Lie, TILES_X, TILES_Z, Way } from '../src/skopje/lie';
import { layStreets } from '../src/skopje/pave';
import { FROM, SIGHTS } from '../src/skopje/places';
import { raise, type Shell, trim, Yard } from '../src/skopje/raise';
import { Reader } from '../src/skopje/read';
import { CityStreets, latsOf } from '../src/skopje/streets';
import {
  Fence,
  fill,
  Land,
  LAID,
  LampKind,
  lay,
  readTile,
  Stripe,
  ThingKind,
  type Tile,
} from '../src/skopje/tile';
import { SkopjeWorld } from '../src/skopje/world';
import { mapOf, SKOPJE_SPAWNS } from '../src/world/which';

const FILES = 'public/skopje/';
const load = (name: string): Uint8Array => new Uint8Array(gunzipSync(readFileSync(FILES + name)));
const lie = new Lie(load('city.sk'));
const world = new SkopjeWorld(lie);
const streets = new CityStreets(world);

/** All the squares, four to a file. */
const tiles: Tile[] = [];
for (const name of readdirSync(FILES)) {
  const at = /^(\d+)-(\d+)\.sk$/.exec(name);
  if (!at) continue;
  const r = new Reader(load(name));
  for (let k = 0; k < 4; k++)
    tiles.push(readTile(+at[1]! * 2 + (k % 2), +at[2]! * 2 + (k >> 1), r.raw(r.vu())));
}
/** The square a place lies in. */
const around = (x: number, z: number): Tile =>
  tiles.find((t) => x >= t.x0 && x < t.x0 + 512 && z >= t.z0 && z < t.z0 + 512)!;

const sound = (shell: Pick<Shell, 'solid'>['solid']): boolean =>
  !shell || (shell.attributes[0]!.array as Float32Array).every(Number.isFinite);

describe('Skopje', () => {
  it('has every square, with houses all over the city', () => {
    expect(tiles).toHaveLength(TILES_X * TILES_Z);
    expect(tiles.reduce((n, t) => n + t.houses.length, 0)).toBeGreaterThan(50000);
    for (const t of tiles)
      for (const h of t.houses) {
        expect(h.top).toBeGreaterThan(1);
        expect(h.top).toBeLessThan(200);
      }
  });

  it('says so when a file ends too soon, instead of reading on for ever', () => {
    expect(() => new Reader(new Uint8Array([200])).vu()).toThrow(/too soon/);
  });

  it('has each landmark that is built by hand once', () => {
    const marks = tiles.flatMap((t) => t.houses.map((h) => h.mark)).filter((m) => m > 0);
    for (const m of [3, 4, 5, 6, 8, 9, 12, 17, 18, 37, 38, 42, 44, 48, 51, 57, 58, 59, 60])
      expect(marks.filter((v) => v === m).length, `landmark ${m}`).toBeGreaterThan(0);
  });

  it('puts up the centre without a hole in it', () => {
    for (const [x, z] of [
      [-100, 100],
      [150, 60],
      [250, -450],
      [-527, 100],
      [700, -60],
    ] as const) {
      const t = around(x, z);
      const shell = raise(lie, t);
      expect(sound(shell.solid)).toBe(true);
      expect(shell.panes!.index!.length).toBeGreaterThan(500);
      expect(shell.hard.every(Number.isFinite)).toBe(true);
      const g = new GeoBuilder();
      trim(lie, t, () => g);
      expect(sound(strip(g.build()))).toBe(true);
      expect(sound(layStreets(lie, t, lay(t)).paved)).toBe(true);
    }
  });

  it('has gardens with gates, wires over the lanes, and none of it on the road', () => {
    const count = (kind: number): number =>
      tiles.reduce((n, t) => n + t.fences.filter((f) => f.kind === kind).length, 0);
    expect(count(Fence.Gate)).toBeGreaterThan(15000);
    expect(count(Fence.Side)).toBeGreaterThan(15000);
    expect(count(Fence.Line)).toBeGreaterThan(1000);
    expect(tiles.flatMap((t) => t.lamps).filter((l) => l.kind === LampKind.Pole).length).toBeGreaterThan(
      5000,
    );
    expect(tiles.some((t) => t.land.includes(Land.Block))).toBe(true);
    let [all, bad] = [0, 0];
    for (const [x, z] of [
      [301, 1895],
      [812, -1490],
      [-4305, -879],
    ] as const) {
      const t = around(x, z);
      const laid = lay(t);
      for (const { kind, line } of t.fences) {
        if (kind < Fence.Rail || kind > Fence.Side) continue;
        for (let i = 0; i + 3 < line.length; i += 2)
          for (const u of [0.1, 0.5, 0.9]) {
            const [px, pz] = [0, 1].map((k) => line[i + k]! + (line[i + 2 + k]! - line[i + k]!) * u);
            const [a, b] = [Math.floor((px! - t.x0) * 2), Math.floor((pz! - t.z0) * 2)];
            if (a < 0 || b < 0 || a >= LAID || b >= LAID) continue;
            all++;
            if (laid[b * LAID + a] === Lay.Road) bad++;
          }
      }
      const yard = new Yard(lie);
      enclose(lie, t, () => yard);
      expect((yard.solid.build().getAttribute('position').array as Float32Array).every(Number.isFinite)).toBe(
        true,
      );
      expect(yard.hard.every(Number.isFinite)).toBe(true);
    }
    expect(all).toBeGreaterThan(1000);
    expect(bad / all).toBeLessThan(0.002);
  });

  it('has containers, posters and kiosks about its streets', () => {
    const things = tiles.flatMap((t) => t.things);
    for (const [kind, least] of [
      [ThingKind.Container, 1000],
      [ThingKind.Billboard, 150],
      [ThingKind.Kiosk, 50],
    ] as const)
      expect(things.filter((t) => t.kind === kind).length, `kind ${kind}`).toBeGreaterThan(least);
  });

  it('gives the boulevards the lanes they have', () => {
    const wide = lie.edges.filter(
      (e) => /Партизански одреди|Булевар Србија/.test(e.name) && e.oneway && e.way <= Way.Tertiary,
    );
    expect(wide.length).toBeGreaterThan(50);
    expect(wide.filter((e) => latsOf(e).length === 3).length / wide.length).toBeGreaterThan(0.9);
  });

  it('tells drivers at crossings where to stop, which lane to take and what is ahead', () => {
    const paint = tiles.flatMap((t) => t.stripes);
    const many = (ok: (kind: number) => boolean): number => paint.filter((s) => ok(s.kind)).length;
    expect(many((k) => k === Stripe.Stop)).toBeGreaterThan(300);
    expect(many((k) => k === Stripe.Yield)).toBeGreaterThan(300);
    expect(many((k) => k > Stripe.Arrow && k <= Stripe.Arrow + 7)).toBeGreaterThan(800);
    const signs = tiles.flatMap((t) => t.signs);
    expect(signs.length).toBeGreaterThan(100);
    for (const s of signs) {
      expect(s.rows.length).toBeGreaterThan(0);
      for (const r of s.rows) expect(r.text.length).toBeGreaterThan(0);
    }
  });

  it('starts out in the open, not in a house', () => {
    for (const id of SKOPJE_SPAWNS) {
      if (!FROM[id].free) continue;
      const { x, z } = world.spawn(id);
      const t = around(x, z);
      const size = 1024;
      const built = new Uint8Array(size * size);
      for (const h of t.houses) fill(h.rings, t.x0, t.z0, 2, size, (a, b) => built.fill(1, a, b));
      for (let dx = -4; dx <= 4; dx++)
        for (let dz = -4; dz <= 4; dz++) {
          const [i, j] = [Math.floor((x + dx - t.x0) * 2), Math.floor((z + dz - t.z0) * 2)];
          if (i >= 0 && j >= 0 && i < size && j < size) expect(built[j * size + i], id).toBe(0);
        }
    }
  });

  it('starts on solid ground, and has places that can be driven to', () => {
    for (const id of SKOPJE_SPAWNS) {
      expect(mapOf(id)).toBe('skopje');
      expect(Number.isFinite(lie.height(FROM[id].x, FROM[id].z))).toBe(true);
    }
    const drive = lie.edges.filter((e) => e.way <= Way.Service);
    for (const s of SIGHTS) {
      let near = Infinity;
      for (const e of drive)
        for (let i = 0; i < e.line.length; i += 2)
          near = Math.min(near, Math.hypot(e.line[i]! - s.x, e.line[i + 1]! - s.z));
      expect(near, s.id).toBeLessThan(s.r + 10);
    }
  });

  it.each(SKOPJE_COURSES)('has a way round for the race $id', (course) => {
    expect(streets.route(course.via)).not.toBeNull();
    const track = new Track(course, streets);
    expect(track.length).toBeGreaterThan(3000);
    expect([...track.bend].every(Number.isFinite)).toBe(true);
  });
});
