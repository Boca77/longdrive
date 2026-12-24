import { describe, expect, it } from 'vitest';
import { TIMES, WEATHERS } from '../src/game/settings';
import { look } from '../src/render/atmosphere';
import { GeoBuilder } from '../src/render/geo';
import { lampMap } from '../src/render/lamplight';
import { simplify } from '../src/render/simplify';
import { MAP, MAP_D, MAP_W } from '../src/world/nature';

const light = (c: readonly number[]): number => c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722;

describe('time of day and weather', () => {
  it('makes a sound picture of every hour in every weather', () => {
    for (const time of TIMES) {
      for (const weather of WEATHERS) {
        const l = look(time, weather);
        for (const v of Object.values(l).flat() as number[]) expect(Number.isFinite(v)).toBe(true);
        // The sun and the moon stay up, or the shadows would come from below.
        expect(l.sunDir[1]).toBeGreaterThan(0.1);
        // Never so dark that the road is lost, nor so slippery that the car is.
        expect(light(l.skyFill) * l.fillIntensity).toBeGreaterThan(0.05);
        expect(l.grip).toBeGreaterThan(0.6);
        expect(l.grip).toBeLessThanOrEqual(1);
      }
    }
  });

  it('leaves a clear afternoon as it was', () => {
    const l = look('afternoon', 'clear');
    expect(l).toMatchObject({ haze: 1, cover: 0, lamps: 0, wet: 0, snow: 0, wind: 1, grip: 1, shade: 0.3 });
    expect(l.sunIntensity).toBe(4.1);
  });

  it('lights the lamps at night and in the gloom of a storm, but not at midday', () => {
    expect(look('night', 'clear').lamps).toBe(1);
    expect(look('midday', 'storm').lamps).toBeGreaterThan(0.5);
    expect(look('midday', 'clear').lamps).toBe(0);
  });

  it('hides the stars and the sun behind closed cloud', () => {
    const l = look('night', 'rain');
    expect(l.stars).toBe(0);
    expect(Math.max(...l.disc)).toBe(0);
    expect(look('night', 'clear').stars).toBe(1);
  });
});

describe('lamplight', () => {
  it('falls round each lamp and remembers how high the ground is there', () => {
    // One lamp on a bridge, and one on the road below.
    const map = lampMap([
      { x: 100, z: -200, y: 42, r: 20, raised: false },
      { x: 100, z: -200, y: 50, r: 10, raised: true },
    ]);
    const { data, width, height } = map.image as { data: Uint8Array; width: number; height: number };
    const at = (x: number, z: number, layer = 0): [number, number] => {
      const i = Math.floor(((x - MAP.x0) / MAP_W) * width);
      const k = Math.floor(((z - MAP.z0) / MAP_D) * height) * width + i;
      return [data[k * 4 + layer * 2]!, data[k * 4 + layer * 2 + 1]!];
    };
    expect(at(100, -200)[0]).toBeGreaterThan(100);
    expect(at(112, -200)[0]).toBeLessThan(at(100, -200)[0]);
    expect(at(140, -200)[0]).toBe(0);
    // The ground's height still stands just outside the pool, so that its edge is not cut off.
    expect(at(121, -200)[1]).toBe(at(100, -200)[1]);
    // Neither takes the other's place where one passes over the other.
    expect(at(100, -200, 1)[0]).toBeGreaterThan(100);
    expect(at(100, -200, 1)[1]).toBeGreaterThan(at(100, -200)[1]);
  });

  it('survives simplification, so that windows shine from afar', () => {
    const g = new GeoBuilder();
    g.glow = 0.75;
    g.quad([0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0], [0.5, 0.5, 0.5]);
    const fine = g.build();
    expect(fine.getAttribute('color').getW(0)).toBeCloseTo(0.25, 3);
    const far = simplify([{ geometry: fine, cell: 1 }]);
    expect(far.getAttribute('color').getW(0)).toBeCloseTo(0.25, 3);
  });
});
