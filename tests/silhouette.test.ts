import { describe, expect, it } from 'vitest';
import { DESIGNS } from '../src/render/car/design';
import { silhouette, VIEW } from '../src/ui/silhouette';
import { CAR_IDS } from '../src/vehicle/specs';

describe.each(CAR_IDS)('the %s from the side', (id) => {
  it('is all there, on its wheels and inside the picture', () => {
    const [left, top, width, height] = VIEW.split(' ').map(Number) as [number, number, number, number];
    const { body, wheels } = silhouette(id);
    expect(body).not.toMatch(/NaN|Infinity/);
    const points = [...body.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(
      (m) => [Number(m[1]), Number(m[2])] as const,
    );
    for (const [x, y] of points) {
      expect(x).toBeGreaterThan(left);
      expect(x).toBeLessThan(left + width);
      expect(y).toBeGreaterThan(top);
      expect(y).toBeLessThan(top + height);
    }
    expect(Math.max(...points.map(([x]) => x))).toBeCloseTo(DESIGNS[id].nose, 1);
    // Outline, cabin, and a hole for every window.
    expect(body.split('M').length - 1).toBeGreaterThanOrEqual(2 + DESIGNS[id].cabin.windows.length);
    expect(wheels).toHaveLength(2);
  });
});
