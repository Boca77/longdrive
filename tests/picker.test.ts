import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EVERY, PICKED } from '../src/world/picked';
import { mapOf, MAPS, SPAWNS_OF } from '../src/world/which';
import { asked, own } from '../tools/picker/serve';

const GOOD = { name: ' Ohrid ', lat: 41.113, lon: 20.801, across: 4, down: 3 };

describe('Picking a new city', () => {
  it('takes a name, a place and a size', () => {
    expect(asked(GOOD)).toEqual({ ...GOOD, name: 'Ohrid' });
  });

  it.each([
    ['no name', { ...GOOD, name: '  ' }],
    ['a name that would be read as an option', { ...GOOD, name: ' --help' }],
    ['a name of several lines', { ...GOOD, name: 'a\nb' }],
    ['a name without an end', { ...GOOD, name: 'a'.repeat(41) }],
    ['a place that is none', { ...GOOD, lat: 91 }],
    ['words for numbers', { ...GOOD, lon: '20' }],
    ['no number at all', { ...GOOD, lat: Number.NaN }],
    ['half a kilometre', { ...GOOD, across: 2.5 }],
    ['a whole country', { ...GOOD, down: 100 }],
    ['nothing', null],
  ])('does not take %s', (_, raw) => {
    expect(asked(raw)).toBeNull();
  });

  it('only listens to its own page', () => {
    const page = {
      host: 'localhost:5173',
      origin: 'http://localhost:5173',
      'content-type': 'application/json',
    };
    expect(own(page)).toBe(true);
    expect(own({ ...page, origin: 'http://elsewhere.example' })).toBe(false);
    expect(own({ host: page.host, 'content-type': page['content-type'] })).toBe(false);
    expect(own({ ...page, 'content-type': 'text/plain' })).toBe(false);
    // Somebody else's name that leads to this computer.
    expect(own({ ...page, host: 'elsewhere.example', origin: 'http://elsewhere.example' })).toBe(false);
  });
});

describe('The cities that were picked', () => {
  it('are on the list of maps once they are finished, each with places to start from', () => {
    expect(MAPS.slice(0, 3)).toEqual(['riviera', 'skopje', 'san-francisco']);
    expect(MAPS.slice(3)).toEqual(PICKED.map((c) => c.id));
    for (const c of PICKED) {
      expect(SPAWNS_OF[c.id]!.length).toBeGreaterThan(0);
      for (const id of SPAWNS_OF[c.id]!) expect(mapOf(id)).toBe(c.id);
    }
  });

  it('fit into their squares', () => {
    for (const { area, id, ready } of EVERY) {
      expect((area.x1 - area.x0) % 1024).toBe(0);
      expect((area.z1 - area.z0) % 1024).toBe(0);
      if (ready) expect(readFileSync(`public/${id}/city.sk`).length).toBeGreaterThan(0);
    }
  });

  it('do not take the place of one that is known already', () => {
    expect(new Set(MAPS).size).toBe(MAPS.length);
  });
});
