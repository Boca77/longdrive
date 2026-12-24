/**
 * What is on the radio. Four stations that never repeat themselves quite the same way: every song is made up
 * from its number, so there is nothing to download and nothing to run out of. No sound here, only notes.
 */
import { clamp, Rng } from '../core/math';

export const STATIONS = ['sole', 'costa', 'notte', 'vento'] as const;
export type StationId = (typeof STATIONS)[number];

export const STATION_NAMES: Record<StationId, { name: string; about: string }> = {
  sole: { name: 'Radio Sole', about: 'Sunny guitars' },
  costa: { name: 'Costa FM', about: 'Synths for the open road' },
  notte: { name: 'Radio Notte', about: 'Slow beats' },
  vento: { name: 'Onda Vento', about: 'Hardly anything at all' },
};

/** Who plays a note: the player has an instrument for each. */
export type Part = 'bass' | 'chord' | 'pluck' | 'lead' | 'kick' | 'snare' | 'hat';

export interface Note {
  part: Part;
  /** Beats from the start of the bar, and how long it is held. */
  at: number;
  beats: number;
  /** Pitch as MIDI counts it; drums ignore it. */
  midi: number;
  /** 0..1 */
  loud: number;
}

export const BEATS = 4;

/** A chord: its root above the key, and what is stacked on it, in semitones. */
type Chord = readonly [root: number, ...stack: number[]];
const maj7 = [0, 4, 7, 11] as const;
const min7 = [0, 3, 7, 10] as const;
const maj9 = [0, 4, 7, 11, 14] as const;
const min9 = [0, 3, 7, 10, 14] as const;
const nine = [0, 4, 10, 14] as const;
const triad = [0, 4, 7, 12] as const;
const minor = [0, 3, 7, 12] as const;
const on = (root: number, stack: readonly number[]): Chord => [root, ...stack];

interface Style {
  tempo: readonly [number, number];
  /** Rounds of chords to choose from, one chord to a bar. */
  rounds: readonly (readonly Chord[])[];
  /** Keys that suit it, as the note that is home. */
  keys: readonly number[];
  /** Late off-beats, 0 straight to 1 a full triplet. */
  swing: number;
  titles: readonly string[];
}

const STYLES: Record<StationId, Style> = {
  sole: {
    tempo: [104, 118],
    rounds: [
      [on(0, maj7), on(9, min7), on(2, min7), on(7, nine)],
      [on(0, maj7), on(5, maj7), on(4, min7), on(2, min7)],
      [on(5, maj7), on(7, nine), on(4, min7), on(9, min7)],
      [on(2, min7), on(7, nine), on(0, maj7), on(0, maj9)],
    ],
    keys: [0, 2, 5, 7, 9],
    swing: 0.12,
    titles: [
      'Lungomare',
      'Secondo caffè',
      'Finestrini giù',
      'Limonata',
      'Domenica',
      'Biciclette',
      'Via dei Cipressi',
      'Mezzogiorno',
      'Sale e sole',
      'La spesa',
    ],
  },
  costa: {
    tempo: [92, 104],
    rounds: [
      [on(9, minor), on(5, triad), on(0, triad), on(7, triad)],
      [on(5, triad), on(7, triad), on(9, minor), on(9, minor)],
      [on(9, minor), on(0, triad), on(7, triad), on(5, triad)],
      [on(2, minor), on(9, minor), on(5, triad), on(7, triad)],
    ],
    keys: [0, 3, 5, 7, 8],
    swing: 0,
    titles: [
      'Rettilineo',
      'Fari alti',
      'Autostrada blu',
      'Casello 14',
      'Neon',
      'Ultima uscita',
      'Duecento all’ora',
      'Orizzonte',
      'Cabriolet',
      'Notte americana',
    ],
  },
  notte: {
    tempo: [70, 80],
    rounds: [
      [on(2, min9), on(7, nine), on(0, maj9), on(9, min9)],
      [on(5, maj9), on(4, min7), on(2, min9), on(0, maj9)],
      [on(0, maj9), on(4, min7), on(5, maj9), on(7, nine)],
      [on(9, min9), on(2, min9), on(5, maj9), on(4, min7)],
    ],
    keys: [0, 1, 3, 5, 8],
    swing: 0.42,
    titles: [
      'Insonnia',
      'Pioggia sui vetri',
      'Lampioni',
      'Ultimo tram',
      'Tetti',
      'Portico',
      'Le tre e un quarto',
      'Gatto nero',
      'Camomilla',
      'Finestra accesa',
    ],
  },
  vento: {
    tempo: [58, 66],
    rounds: [
      [on(0, maj9), on(0, maj9), on(5, maj9), on(5, maj9)],
      [on(5, maj9), on(5, maj9), on(9, min9), on(7, triad)],
      [on(9, min9), on(9, min9), on(5, maj9), on(0, maj9)],
    ],
    keys: [0, 2, 3, 5, 10],
    swing: 0,
    titles: [
      'Alta quota',
      'Nuvole',
      'Erba',
      'Altopiano',
      'Foschia',
      'Primo sole',
      'Neve vecchia',
      'Aquilone',
    ],
  },
};

/** When the notes of two bars of a tune fall, and how long they last, in beats. */
const RHYTHMS: Record<StationId, readonly (readonly (readonly [number, number])[])[]> = {
  sole: [
    [
      [0.5, 0.5],
      [1, 0.5],
      [1.5, 1],
      [3, 0.5],
      [3.5, 1],
      [5, 0.5],
      [5.5, 1.5],
    ],
    [
      [0, 1],
      [1.5, 0.5],
      [2, 1],
      [3.5, 1.5],
      [5.5, 0.5],
      [6, 1.5],
    ],
    [
      [1, 0.5],
      [1.5, 0.5],
      [2, 0.5],
      [2.5, 1.5],
      [4.5, 0.5],
      [5, 2],
    ],
  ],
  costa: [
    [
      [0, 1.5],
      [1.5, 1.5],
      [3, 1],
      [4, 3],
    ],
    [
      [0, 0.5],
      [0.5, 0.5],
      [1, 2],
      [3, 1],
      [4, 1.5],
      [5.5, 2],
    ],
    [
      [0, 3],
      [3, 0.5],
      [3.5, 0.5],
      [4, 3.5],
    ],
  ],
  notte: [
    [
      [0.5, 0.5],
      [1, 1.5],
      [3, 0.5],
      [3.5, 2],
    ],
    [
      [1, 0.5],
      [1.5, 0.5],
      [2, 1.5],
      [4.5, 0.5],
      [5, 0.5],
      [5.5, 1.5],
    ],
    [
      [0, 0.5],
      [0.5, 1.5],
      [2.5, 0.5],
      [3, 2.5],
    ],
  ],
  vento: [
    [
      [0, 3],
      [4, 3.5],
    ],
    [
      [1, 2],
      [3, 2],
      [6, 2],
    ],
    [[2, 4]],
  ],
};

/** The five notes that go with every chord of a key. */
const FIVE = [0, 2, 4, 7, 9] as const;
const fifth = (step: number): number => FIVE[((step % 5) + 5) % 5]! + 12 * Math.floor(step / 5);

/** Bars in a song, and what plays from which bar on. */
export const SONG_BARS = 48;
interface Section {
  from: number;
  round: 0 | 1;
  bass: boolean;
  drums: boolean;
  lead: boolean;
}
const FORM: readonly Section[] = [
  { from: 0, round: 0, bass: false, drums: false, lead: false },
  { from: 4, round: 0, bass: true, drums: true, lead: false },
  { from: 8, round: 0, bass: true, drums: true, lead: true },
  { from: 16, round: 1, bass: true, drums: true, lead: false },
  { from: 20, round: 1, bass: true, drums: true, lead: true },
  { from: 28, round: 0, bass: true, drums: false, lead: false },
  { from: 32, round: 0, bass: true, drums: true, lead: true },
  { from: 40, round: 1, bass: true, drums: true, lead: false },
  { from: 44, round: 0, bass: false, drums: false, lead: false },
];
export const sectionAt = (bar: number): Section => FORM.findLast((s) => bar >= s.from)!;

export class Song {
  readonly title: string;
  readonly tempo: number;
  /** Seconds in a bar. */
  readonly bar: number;
  readonly swing: number;
  private readonly key: number;
  private readonly rounds: readonly (readonly Chord[])[];
  /** Two ideas of two bars each: when, how long, and which step of the five. */
  private readonly ideas: { at: number; beats: number; step: number }[][];
  private readonly seed: number;

  constructor(
    readonly station: StationId,
    readonly number: number,
  ) {
    const style = STYLES[station];
    this.seed = 9176 + number * 131 + STATIONS.indexOf(station) * 7919;
    const rng = new Rng(this.seed);
    this.title = style.titles[((number % style.titles.length) + style.titles.length) % style.titles.length]!;
    this.tempo = Math.round(rng.range(...style.tempo));
    this.bar = (BEATS * 60) / this.tempo;
    this.swing = style.swing;
    this.key = rng.pick(style.keys);
    const first = Math.floor(rng.range(0, style.rounds.length));
    const other = (first + 1 + Math.floor(rng.range(0, style.rounds.length - 1))) % style.rounds.length;
    this.rounds = [style.rounds[first]!, style.rounds[other]!];
    this.ideas = [0, 1].map(() => {
      let step = Math.floor(rng.range(3, 7));
      return rng.pick(RHYTHMS[station]).map(([at, beats]) => {
        const idea = { at, beats, step };
        // Mostly to the neighbour, now and then a leap, and never far away.
        step += rng.chance(0.72) ? (rng.chance(0.5) ? 1 : -1) : rng.chance(0.5) ? 2 : -2;
        step = clamp(step, 1, 9);
        return idea;
      });
    });
  }

  private chord(bar: number): Chord {
    const round = this.rounds[sectionAt(bar).round]!;
    return round[bar % round.length]!;
  }

  /** The chord from the middle of the keyboard, so that one leads to the next without jumping. */
  voicing(bar: number): number[] {
    const [root, ...stack] = this.chord(bar);
    const low = this.station === 'vento' ? 52 : 55;
    return stack
      .map((s) => low + ((((this.key + root + s - low) % 12) + 12) % 12))
      .filter((m, i, all) => all.indexOf(m) === i)
      .sort((a, b) => a - b);
  }

  private bassNote(bar: number): number {
    return 36 + ((this.key + this.chord(bar)[0]) % 12);
  }

  /** The tune in one bar: an idea, the same again, another one, and home. */
  private tune(bar: number): Note[] {
    const idea = this.ideas[[0, 0, 1, 0][Math.floor(bar / 2) % 4]!]!;
    const half = bar % 2;
    const chord = this.voicing(bar).map((m) => m % 12);
    const last = Math.floor(bar / 2) % 4 === 3;
    return idea
      .filter((n) => Math.floor(n.at / BEATS) === half)
      .map((n, i) => {
        let midi = 60 + this.key + fifth(n.step - (last ? 1 : 0));
        // Long notes and those on the beat belong to the chord.
        if (n.beats >= 1 || n.at % 2 === 0) {
          for (const d of [0, -1, 1, -2, 2, -3, 3]) {
            if (!chord.includes((midi + d) % 12)) continue;
            midi += d;
            break;
          }
        }
        while (midi > 84) midi -= 12;
        return { part: 'lead', at: n.at - half * BEATS, beats: n.beats, midi, loud: i % 2 ? 0.7 : 0.85 };
      });
  }

  /** Everything played in one bar. */
  play(bar: number): Note[] {
    const s = sectionAt(bar);
    const rng = new Rng(this.seed * 31 + bar);
    const out: Note[] = [];
    const add = (part: Part, at: number, beats: number, midi: number, loud: number): void => {
      // Nobody hits everything equally hard.
      out.push({ part, at, beats, midi, loud: clamp(loud * rng.range(0.88, 1.06), 0, 1) });
    };
    const chord = this.voicing(bar);
    const bass = this.bassNote(bar);
    const strum = (at: number, beats: number, loud: number, part: Part = 'chord'): void =>
      chord.forEach((m, i) => add(part, at + i * 0.018, beats, m, loud));
    const fill = bar % 8 === 7;

    if (this.station === 'sole') {
      // A nylon guitar: thumb on the beat, fingers off it.
      for (const [at, k] of bar % 2
        ? ([
            [0.5, 0.6],
            [1.5, 0.75],
            [2.5, 0.6],
            [3, 0.5],
          ] as const)
        : ([
            [0, 0.7],
            [1, 0.55],
            [1.5, 0.7],
            [2.5, 0.6],
            [3.5, 0.7],
          ] as const))
        strum(at, 0.6, k * 0.8, 'pluck');
      if (s.bass) {
        add('bass', 0, 1.4, bass, 0.9);
        add('bass', 1.5, 0.5, bass + 7, 0.6);
        add('bass', 2, 1.4, bass + 7, 0.8);
        add('bass', 3.5, 0.5, bass, 0.6);
      }
      if (s.drums) {
        for (let i = 0; i < 8; i++) add('hat', i / 2, 0.1, 0, i % 2 ? 0.5 : 0.3);
        for (const at of bar % 2 ? [1, 2.5] : [0, 1.5, 3]) add('snare', at, 0.1, 80, 0.32);
        add('kick', 0, 0.2, 0, 0.55);
        add('kick', 2, 0.2, 0, 0.45);
      }
    } else if (this.station === 'costa') {
      strum(0, 4, 0.7);
      const climb = [...chord, chord[1]! + 12, chord[2]! + 12];
      for (let i = 0; i < 16; i++) {
        const k = [0, 2, 1, 3, 2, 4, 3, 5][i % 8]! % climb.length;
        add('pluck', i / 4, 0.25, climb[k]! + 12, (i % 4 ? 0.34 : 0.5) * (s.drums ? 1 : 0.8));
      }
      if (s.bass)
        for (let i = 0; i < 8; i++)
          add('bass', i / 2, 0.42, bass + (i % 4 === 3 ? 12 : 0), i % 2 ? 0.62 : 0.85);
      if (s.drums) {
        for (let i = 0; i < 4; i++) add('kick', i, 0.2, 0, 0.9);
        for (const at of fill ? [1, 3, 3.5, 3.75] : [1, 3]) add('snare', at, 0.2, 60, 0.7);
        for (let i = 0; i < 4; i++) add('hat', i + 0.5, 0.1, 0, 0.5);
      }
    } else if (this.station === 'notte') {
      strum(0, 2.4, 0.75);
      if (bar % 2) strum(2.5, 1.2, 0.5);
      if (s.bass) {
        add('bass', 0, 1.6, bass, 0.9);
        add('bass', 2.5, 0.5, bass + 12, 0.5);
        add('bass', 3, 0.9, bass + 7, 0.7);
      }
      if (s.drums) {
        for (const at of bar % 2 ? [0, 0.75, 2.5] : [0, 2.5]) add('kick', at, 0.2, 0, 0.85);
        for (const at of [1, 3]) add('snare', at, 0.2, 60, 0.6);
        for (let i = 0; i < 8; i++) add('hat', i / 2, 0.1, 0, i % 2 ? 0.26 : 0.42);
        if (fill) add('snare', 3.75, 0.1, 60, 0.3);
      }
    } else {
      strum(0, 4.4, 0.7);
      if (s.bass) add('bass', 0, 3.8, bass, 0.6);
      // Drops from a piano somewhere.
      if (rng.chance(0.75)) {
        const at = rng.pick([1, 1.5, 2, 3] as const);
        add('pluck', at, 2, rng.pick(chord) + 12, 0.5);
        if (rng.chance(0.5)) add('pluck', at + 0.75, 2, rng.pick(chord) + 24, 0.34);
      }
    }
    if (s.lead) out.push(...this.tune(bar));
    for (const n of out) if (this.swing && n.at % 1 === 0.5) n.at += this.swing / 6;
    return out;
  }
}
