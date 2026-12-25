import { describe, expect, it } from 'vitest';
import { sweep } from '../tools/skopje/sweep';

describe('the streets of Skopje', () => {
  it('have nothing standing in the lanes, from one side of the centre to the other', () => {
    const { found, metres } = sweep(16, 20);
    expect(metres).toBeGreaterThan(100_000);
    const of = (...what: string[]): string[] =>
      found
        .filter((f) => what.includes(f.what) && f.way < 8)
        .map((f) => `${f.what} ${f.by.toFixed(2)} m into ${f.name} at ${f.x.toFixed()}, ${f.z.toFixed()}`);
    const all = new Set(found.map((f) => f.what));
    // Steps and the like are counted below. Of whatever stands there, there is none.
    for (const what of ['kerb', 'gap', 'paving', 'low bridge', 'bridge']) all.delete(what);
    expect(of(...all)).toEqual([]);
    expect(of('bridge', 'low bridge').length).toBeLessThan(12);
    expect(of('kerb', 'gap', 'paving').length / (metres / 1000)).toBeLessThan(0.6);
  });
});
