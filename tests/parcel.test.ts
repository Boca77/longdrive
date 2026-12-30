import { describe, expect, it } from 'vitest';
import { strip } from '../src/render/bake';
import { GeoBuilder, rgb } from '../src/render/geo';
import { cutUp, parcel } from '../src/render/parcel';
import { kindOf, type Numbers, smooth, unsmooth } from '../src/render/squeeze';

const C = rgb(0x808080);
/** Large boxes in a row, and a tiny one on each. */
function row(): GeoBuilder {
  const g = new GeoBuilder();
  for (let i = 0; i < 8; i++) {
    const x = i * 40;
    g.box(x, 0, 0, x + 10, 10, 10, C);
    g.box(x, 10, 0, x + 0.1, 10.1, 0.1, C);
  }
  return g;
}
const place = (x: number): number => Math.min(3, Math.floor(x / 80));
const triangles = (index: ArrayLike<number>): string[] =>
  Array.from({ length: index.length / 3 }, (_, t) =>
    [index[t * 3], index[t * 3 + 1], index[t * 3 + 2]].join(),
  ).sort();

describe('A large mesh sorted by place', () => {
  it('keeps every triangle, the way round it was', () => {
    const bare = strip(row().build());
    const before = triangles(bare.index!);
    parcel(bare, 4, place);
    expect(triangles(bare.index!)).toEqual(before);
  });

  it('has its lots one after the other, each within its ball, the tiny things last', () => {
    const bare = strip(row().build());
    const { lots, small } = parcel(bare, 4, place);
    const pos = bare.attributes.find((a) => a.name === 'position')!.array;
    let at = 0;
    for (const { from, count, ball } of lots) {
      expect(from).toBe(at);
      expect(count).toBeGreaterThan(0);
      at += count;
      for (let i = from; i < from + count; i++) {
        const o = bare.index![i]! * 3;
        const d = Math.hypot(pos[o]! - ball[0], pos[o + 1]! - ball[1], pos[o + 2]! - ball[2]);
        expect(d).toBeLessThanOrEqual(ball[3] + 1e-3);
      }
    }
    expect(at).toBe(bare.index!.length);
    // As many faces on the tiny boxes as on the large ones.
    expect(small).toBe(at / 2);
  });

  it('is cut up without a copy of its numbers', () => {
    const whole = row().build();
    const parts = cutUp(whole, 4, place);
    expect(parts).toHaveLength(4);
    expect(parts.reduce((n, p) => n + p.drawRange.count, 0)).toBe(whole.index!.count);
    for (const p of parts) expect(p.getAttribute('position')).toBe(whole.getAttribute('position'));
  });
});

describe('Numbers made ready to be squeezed', () => {
  it.each<Numbers>([
    new Uint16Array([0, 1, 2, 2, 1, 3, 65535, 0, 7]),
    new Uint32Array([5, 70000, 1, 4294967295, 0, 2]),
    new Float32Array([1.5, -2.25, 1e-9, 4]),
    new Int8Array([-128, 127, 0, 4]),
    new Uint8Array([0, 255, 3]),
    new Uint16Array(0),
  ])('come back as they were', (a) => {
    const kind = kindOf(a);
    const before = a.slice();
    expect(unsmooth(smooth(a).slice().buffer as ArrayBuffer, kind)).toEqual(before);
    expect(a).toEqual(before);
  });
});
