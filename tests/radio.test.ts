import { describe, expect, it } from 'vitest';
import { BEATS, sectionAt, Song, SONG_BARS, STATION_NAMES, STATIONS } from '../src/radio/score';

describe.each(STATIONS)('%s', (station) => {
  const songs = Array.from({ length: 12 }, (_, i) => new Song(station, i));

  it('has a name and songs with titles', () => {
    expect(STATION_NAMES[station].name).not.toBe('');
    for (const s of songs) expect(s.title).not.toBe('');
    expect(new Set(songs.map((s) => s.title)).size).toBeGreaterThan(5);
  });

  it('plays the same song the same way every time', () => {
    const again = new Song(station, 5);
    for (let bar = 0; bar < SONG_BARS; bar++) expect(again.play(bar)).toEqual(songs[5]!.play(bar));
  });

  it('keeps every note within its bar, in reach and in measure', () => {
    for (const s of songs) {
      for (let bar = 0; bar < SONG_BARS; bar++) {
        for (const n of s.play(bar)) {
          expect(n.at).toBeGreaterThanOrEqual(0);
          expect(n.at).toBeLessThan(BEATS + 0.1);
          expect(n.beats).toBeGreaterThan(0);
          expect(n.loud).toBeGreaterThan(0);
          expect(n.loud).toBeLessThanOrEqual(1);
          if (n.part === 'bass') expect(n.midi >= 36 && n.midi <= 60, `${n.midi}`).toBe(true);
          if (n.part === 'lead') expect(n.midi >= 55 && n.midi <= 84, `${n.midi}`).toBe(true);
          if (n.part === 'chord') expect(n.midi >= 50 && n.midi <= 67, `${n.midi}`).toBe(true);
        }
      }
    }
  });

  it('rests long notes of the tune on the chord', () => {
    for (const s of songs) {
      for (let bar = 0; bar < SONG_BARS; bar++) {
        const chord = s.voicing(bar).map((m) => m % 12);
        for (const n of s.play(bar)) {
          if (n.part === 'lead' && n.beats >= 1) expect(chord).toContain(n.midi % 12);
        }
      }
    }
  });

  it('builds up and calms down again', () => {
    const count = (bar: number): number => songs[0]!.play(bar).length;
    expect(sectionAt(0).lead).toBe(false);
    expect(count(8) + count(9)).toBeGreaterThan(count(0) + count(1));
    expect(count(33) + count(34)).toBeGreaterThan(count(46) + count(47));
  });
});
