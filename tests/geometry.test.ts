import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { parkedCarGeometry } from '../src/render/carModel';
import { ellipsoid, lathe, roundBox, torus } from '../src/render/curves';
import { GeoBuilder } from '../src/render/geo';
import { boulderGeometry } from '../src/render/props/country';
import { cowGeometry, sheepGeometry } from '../src/render/props/farm';
import { sailsGeometry } from '../src/render/props/landmarks';
import { propGeometry } from '../src/render/props/loose';
import { scooterGeometry } from '../src/render/props/scooter';
import { addChurch, addFountain } from '../src/render/town/landmarks';
import { PROP_KINDS } from '../src/world/scatter';

const sound = (g: BufferGeometry): boolean =>
  ['position', 'normal', 'color'].every((n) => g.getAttribute(n)!.array.every(Number.isFinite)) &&
  g.boundingSphere !== null;
const triangles = (g: BufferGeometry): number => g.index!.count / 3;

/** Six times the volume inside a closed surface; positive when its faces look outwards. */
function volume(g: BufferGeometry): number {
  const p = g.getAttribute('position').array;
  const index = g.index!.array;
  let v = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3];
    v +=
      p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) +
      p[a + 1]! * (p[b + 2]! * p[c]! - p[b]! * p[c + 2]!) +
      p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
  }
  return v;
}

describe('curved shapes', () => {
  it.each([
    ['ellipsoid', (g: GeoBuilder) => ellipsoid(g, [0, 0, 0], [1, 2, 1], [1, 1, 1], 16, 12)],
    ['torus', (g: GeoBuilder) => torus(g, [0, 0, 0], [0, 1, 0], 1, 0.2, [1, 1, 1], 16, 8)],
    ['round box', (g: GeoBuilder) => roundBox(g, -1, -1, -1, 1, 1, 1, 0.3, [1, 1, 1], 2)],
    [
      'lathe',
      (g: GeoBuilder) =>
        lathe(
          g,
          [0, -1, 0],
          [0, 1, 0],
          [
            [0, 0],
            [1, 0],
            [1, 0],
            [0.5, 2],
            [0.5, 2],
            [0, 2],
          ],
          16,
          [1, 1, 1],
        ),
    ],
  ])('%s is closed and faces outwards', (_, build) => {
    const g = new GeoBuilder();
    build(g);
    expect(volume(g.build())).toBeGreaterThan(1);
  });
});

describe('models', () => {
  it('contain only finite numbers', () => {
    const landmarks = new GeoBuilder();
    addChurch(landmarks, 0, 0);
    addFountain(landmarks);
    const all = [
      landmarks.build(),
      sailsGeometry().build(),
      sheepGeometry().build(),
      ...[0, 1, 2].map((tint) => cowGeometry(tint).build()),
      ...PROP_KINDS.map(propGeometry),
      ...[0, 1, 2].map((s) => boulderGeometry(s, 2)),
      ...[0.28, 0.72].flatMap((d) => Object.values(scooterGeometry(d))),
      ...[0.16, 0.42].flatMap((d) => Object.values(parkedCarGeometry(d)) as BufferGeometry[]),
    ];
    for (const g of all) {
      if (!g.boundingSphere) g.computeBoundingSphere();
      expect(sound(g)).toBe(true);
    }
  });

  it('get much lighter in the distance', () => {
    const cost = (d: number): number => {
      const { paint, trim } = parkedCarGeometry(d);
      return triangles(paint) + triangles(trim);
    };
    expect(cost(0.16)).toBeLessThan(cost(0.42) * 0.5);
  });
});
