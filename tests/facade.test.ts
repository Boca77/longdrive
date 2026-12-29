import { describe, expect, it } from 'vitest';
import { frame, rgb } from '../src/render/geo';
import { BLANK, FacadeBuilder, HOLLOW, OWNERS, PANELS, PLAIN } from '../src/render/city/facade';
import { GeoBuilder } from '../src/render/geo';
import { balcony } from '../src/skopje/balcony';

const HERE = frame(0, 0, 0, 0);
const row = (y: number) => [0, 12].map((x) => ({ p: [x, y, 0], n: [0, 0, 1] }) as never);

describe('walls with windows', () => {
  it('knows at every corner where the wall ends, for the rain runs down from there', () => {
    const b = new FacadeBuilder();
    b.band(HERE, row(0), row(15), 1, 6, 1, 7, rgb(0x999999));
    b.band(HERE, row(15), row(15.45), 0, 1, BLANK, 7, rgb(0x999999));
    const size = b.build().getAttribute('aSize');
    expect(size.itemSize).toBe(3);
    expect(size.getY(0)).toBeCloseTo(3);
    expect(Array.from({ length: 8 }, (_, i) => size.getZ(i))).toEqual([6, 6, 6, 6, 1, 1, 1, 1]);
  });

  it('keeps the marks on the number of a house apart, and exact on the graphics card', () => {
    const marks = [PANELS, PLAIN, HOLLOW, OWNERS];
    expect(new Set(marks.map(Math.log2)).size).toBe(4);
    const all = marks.reduce((a, m) => a + m, 4095);
    expect(Math.fround(all)).toBe(all);
  });

  it('gives no balcony the leaves of a hedge', () => {
    const g = new GeoBuilder();
    const green = rgb(0x8fae86);
    balcony(g, { l: -1, r: 1, y: 3, d: 1, rail: green, slab: green }, 'wall');
    const c = g.build().getAttribute('color');
    for (let i = 0; i < c.count; i++) expect(c.getZ(i) * 1.3).toBeGreaterThan(c.getY(i));
  });
});
