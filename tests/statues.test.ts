import { describe, expect, it } from 'vitest';
import type { Bare } from '../src/render/bake';
import { GeoBuilder, rgb } from '../src/render/geo';
import { fire } from '../src/skopje/clay';
import { figure, lion, rider } from '../src/skopje/figures';
import { gather } from '../src/skopje/gather';
import { pedestal, relief, rotund } from '../src/skopje/plinths';
import { mould } from '../src/skopje/sculptures';

const KINDS = [
  'man/coat/down//0',
  'man/coat/point/s/2',
  'man/robe/up//1',
  'man/warrior/fist/h/0',
  'rider/0/reins/coat',
  'rider/0.5/sword/warrior',
  'throne',
  'lion/sits',
  'lion/walks',
];
const of = (b: Bare, name: string): ArrayLike<number> => b.attributes.find((a) => a.name === name)!.array;

/** How many edges have a triangle on one side only, or two that face different ways. */
function gaps({ index }: Bare): number {
  const edges = new Map<number, number>();
  for (let i = 0; i < index!.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [index![i + k]!, index![i + ((k + 1) % 3)]!];
      const key = Math.min(a, b) * 1e6 + Math.max(a, b);
      edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1));
    }
  return [...edges.values()].filter((n) => n).length;
}

describe('statues', () => {
  it.each(KINDS)('%s has a skin of finite points that face outwards', (name) => {
    const rough = fire(mould(name), 4.3);
    const [pos, nor] = [of(rough, 'position'), of(rough, 'normal')];
    expect(Array.from(pos).every(Number.isFinite)).toBe(true);
    const n = pos.length / 3;
    let long = 0;
    for (let i = 0; i < n; i++) if (Math.hypot(nor[i * 4]!, nor[i * 4 + 1]!, nor[i * 4 + 2]!) > 115) long++;
    expect(long / n).toBeGreaterThan(0.99);
    expect(Math.max(...rough.index!)).toBeLessThan(n);
    // Light enough for a street full of them.
    expect(rough.index!.length / 3).toBeLessThan(6000);
  });

  it.each(KINDS)('%s has no holes', (name) => {
    const clay = mould(name);
    // Swords and reins are tubes, and open at their ends.
    clay.rods.length = 0;
    expect([2.1, 4.3].map((coarse) => gaps(fire(clay, coarse)))).toEqual([0, 0]);
  });

  it('stand on their feet, and are as tall from afar as from close by', () => {
    const [near, far] = [2.1, 4.3].map((c) => {
      const pos = of(fire(mould('man/coat/down//0'), c), 'position');
      const ys = Array.from(pos).filter((_, i) => i % 3 === 1);
      return [Math.min(...ys), Math.max(...ys)] as const;
    });
    expect(near![0]).toBeCloseTo(0, 1);
    expect(near![1]).toBeGreaterThan(1.7);
    expect(near![1]).toBeLessThan(1.9);
    expect(Math.abs(far![1] - near![1])).toBeLessThan(0.06);
  });

  it('are asked for by name, and only by names that can be modelled', () => {
    const g = new GeoBuilder();
    figure(g, 0, 0, 0, 2, 0, rgb(0x6b5a3e), { arm: 'up', robe: true });
    rider(g, 0, 0, 0, 3, 0.4, 0, rgb(0x6b5a3e));
    lion(g, 0, 0, 0, 1, 0, rgb(0x6b5a3e), true);
    relief(g, 3, 0, 1.5, 12, rgb(0x6b5a3e));
    expect(g.casts).toHaveLength(15);
    for (const { name } of g.casts) expect(() => mould(name)).not.toThrow();
  });

  it('are sorted by kind and size, and none gets lost', () => {
    const g = new GeoBuilder();
    for (let i = 0; i < 9; i++) lion(g, i * 5, 0, 0, i % 3 ? 1 : 4, i, rgb(0x6b5a3e));
    const batches = gather(g.casts);
    expect(batches.map((b) => b.kind).sort()).toEqual(['cast:lion/walks@0', 'cast:lion/walks@2']);
    expect(batches.reduce((n, b) => n + b.matrices.length / 16, 0)).toBe(9);
  });

  it('stand on plinths that end where the feet are', () => {
    for (const make of [pedestal.bind(null), undefined]) {
      const g = new GeoBuilder(false);
      if (make) make(g, 1, 0.8, 2.4, rgb(0xf0ebe0));
      else rotund(g, 1.4, 2.4, rgb(0xf0ebe0), true);
      const box = g.build();
      box.computeBoundingBox();
      expect(box.boundingBox!.max.y).toBeCloseTo(2.4, 2);
      expect(Array.from(box.getAttribute('position').array).every(Number.isFinite)).toBe(true);
    }
  });
});
