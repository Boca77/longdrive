import { describe, expect, it } from 'vitest';
import { strip } from '../src/render/bake';
import { GeoBuilder, rgb } from '../src/render/geo';
import { balcony, door, LEAN, type Rail, railOf } from '../src/skopje/balcony';
import { equip } from '../src/skopje/rooftop';

const GREY = rgb(0x999999);
const points = (g: GeoBuilder): number[][] => {
  const { array } = strip(g.build()).attributes.find((a) => a.name === 'position')!;
  return Array.from({ length: array.length / 3 }, (_, i) => [...array.slice(i * 3, i * 3 + 3)]);
};

describe('balconies', () => {
  const b = { l: -1.5, r: 1.5, y: 3, d: 1.2, rail: GREY, slab: GREY };

  it.each<Rail>(['wall', 'low', 'sheets', 'bars'])('has a rail of %s one can lean on, and no lid', (kind) => {
    const g = new GeoBuilder();
    balcony(g, b, kind);
    const all = points(g);
    expect(all.flat().every(Number.isFinite)).toBe(true);
    expect(Math.max(...all.map((p) => p[1]!))).toBeCloseTo(b.y + LEAN, 1);
    for (const [x, , z] of all) {
      expect(Math.abs(x!)).toBeLessThan(1.6);
      expect(z).toBeGreaterThan(-0.05);
      expect(z).toBeLessThan(1.3);
    }
    // Nothing at the height of the rail covers the middle.
    const { index, attributes } = strip(g.build());
    const at = attributes.find((a) => a.name === 'position')!.array;
    for (let i = 0; i < index!.length; i += 3) {
      const t = [0, 1, 2].map((k) => index![i + k]! * 3);
      if (t.some((v) => at[v + 1]! < b.y + 0.4)) continue;
      const deep = t.map((v) => at[v + 2]!);
      const wide = t.map((v) => at[v]!);
      const across = Math.max(...wide) - Math.min(...wide);
      expect(across > 1 && Math.max(...deep) - Math.min(...deep) > 0.5).toBe(false);
    }
  });

  it('gives houses every sort of rail', () => {
    expect(new Set(Array.from({ length: 100 }, (_, i) => railOf(i / 100))).size).toBe(4);
  });

  it('puts a door between the floor and the lintel', () => {
    const g = new GeoBuilder();
    door(g, 0, 1.6, 3, 5.4, 0.3);
    const high = points(g).map((p) => p[1]!);
    expect(Math.min(...high)).toBeGreaterThanOrEqual(3);
    expect(Math.max(...high)).toBeLessThanOrEqual(5.41);
  });
});

describe('machines on roofs', () => {
  it('stay on the roof and off what is taken', () => {
    for (let seed = 0; seed < 40; seed++) {
      const g = new GeoBuilder();
      const [long, wide] = [30, 12];
      equip(
        g,
        long,
        wide,
        seed,
        (u, v, room) => Math.abs(u) + room < long && Math.abs(v) + room < wide && u > 0,
      );
      for (const [x, y, z] of points(g)) {
        expect(Math.abs(x!)).toBeLessThan(long);
        expect(Math.abs(z!)).toBeLessThan(wide);
        expect(x).toBeGreaterThan(-4);
        expect(y).toBeLessThan(3);
      }
    }
  });
});
