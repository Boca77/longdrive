import { describe, expect, it } from 'vitest';
import { createFountains } from '../src/render/fountains';
import { Springs } from '../src/render/springs';
import { fountainSprings } from '../src/render/town/landmarks';

describe('fountains', () => {
  it('runs dry without any water', () => {
    expect(createFountains(new Springs().all)).toHaveLength(0);
  });

  it('plays in the towns of the Riviera', () => {
    const { jets, pools } = fountainSprings();
    expect(jets.length).toBeGreaterThan(0);
    expect(jets.length % 9).toBe(0);
    expect(pools.length).toBeGreaterThan(0);
    expect(pools.length % 4).toBe(0);
    expect([...jets, ...pools].every(Number.isFinite)).toBe(true);
    expect(createFountains({ jets, pools }).length).toBeGreaterThan(0);
  });
});
