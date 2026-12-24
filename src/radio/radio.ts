/** Plays the stations: a small band made of oscillators and noise, booked one bar ahead. */
import { damp } from '../core/math';
import { BEATS, type Note, type Part, SONG_BARS, Song, type StationId, STATIONS } from './score';

const hertz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** How loud each of the band is on each station. */
const MIX: Record<StationId, Record<Part, number>> = {
  sole: { bass: 0.2, chord: 0.1, pluck: 0.26, lead: 0.17, kick: 0.2, snare: 0.12, hat: 0.09 },
  costa: { bass: 0.15, chord: 0.055, pluck: 0.15, lead: 0.12, kick: 0.3, snare: 0.2, hat: 0.1 },
  notte: { bass: 0.2, chord: 0.17, pluck: 0.1, lead: 0.2, kick: 0.3, snare: 0.17, hat: 0.07 },
  vento: { bass: 0.12, chord: 0.05, pluck: 0.24, lead: 0.1, kick: 0, snare: 0, hat: 0 },
};
/** How much of the hall is heard. */
const HALL: Record<StationId, number> = { sole: 0.16, costa: 0.34, notte: 0.26, vento: 0.7 };

/** Notes made of overtones that die away one after another, the high ones first. */
const ring = (
  f: number,
  rate: number,
  long: number,
  tones: readonly (readonly [number, number, number])[],
) => {
  const wave = new Float32Array(Math.floor(rate * long));
  for (const [ratio, loud, fade] of tones) {
    const step = (2 * Math.PI * f * ratio) / rate;
    if (step > 2.6) continue;
    // A swinging pendulum with friction gives sin times exp, and needs neither.
    const r = Math.exp(-fade / rate);
    const [k, k2] = [2 * r * Math.cos(step), r * r];
    let was = 0;
    let now = loud * r * Math.sin(step);
    for (let i = 1; i < wave.length; i++) {
      wave[i]! += now;
      const next = k * now - k2 * was;
      was = now;
      now = next;
    }
  }
  // Nothing begins or ends with a click.
  const rim = Math.floor(rate * 0.004);
  for (let i = 0; i < rim; i++) wave[i]! *= i / rim;
  const tail = Math.floor(rate * 0.06);
  for (let i = 0; i < tail; i++) wave[wave.length - 1 - i]! *= i / tail;
  return wave;
};

const STRUCK = {
  /** A nylon string: a burst of noise going round and round, getting softer each time. */
  string(f: number, rate: number) {
    const wave = new Float32Array(Math.floor(rate * 1.3));
    const loop = rate / f - 0.5;
    const n = Math.floor(loop);
    const part = loop - n;
    // Always the same burst, so that a string always sounds like itself.
    let seed = Math.round(f * 100);
    let soft = 0;
    for (let i = 0; i < wave.length; i++) {
      if (i <= n + 1) {
        seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
        soft += 0.42 * ((seed / 2147483648 - 1) * 1.6 - soft);
        wave[i] = soft;
        continue;
      }
      const a = wave[i - n]!;
      const b = wave[i - n - 1]!;
      const c = wave[i - n - 2]!;
      wave[i] = 0.9955 * (0.5 * (a * (1 - part) + b * part) + 0.5 * (b * (1 - part) + c * part));
    }
    const tail = Math.floor(rate * 0.2);
    for (let i = 0; i < tail; i++) wave[wave.length - 1 - i]! *= i / tail;
    return wave;
  },
  /** An electric piano: almost a pure tone, struck with a small bell. */
  keys: (f: number, rate: number) =>
    ring(f, rate, 2.6, [
      [1, 0.8, 1.7],
      [2, 0.24, 2.6],
      [3, 0.07, 4],
      [7, 0.09, 16],
    ]),
  /** A synthesiser, briefly. */
  spark: (f: number, rate: number) =>
    ring(
      f,
      rate,
      0.5,
      [1, 2, 3, 4, 5, 6, 7, 8].map((k) => [k, 0.55 / k, 6 + 2.4 * k] as const),
    ),
};
type Struck = keyof typeof STRUCK;

export class Radio {
  station: StationId | null = null;
  private song: Song | null = null;
  private bar = 0;
  /** When the next bar begins. */
  private next = 0;
  /** Everything of the station that is on, so that it can be cut off. */
  private desk: GainNode | null = null;
  private hall: GainNode | null = null;
  private readonly out: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly echo: ConvolverNode;
  private readonly numbers = {} as Record<StationId, number>;
  private readonly struck = new Map<string, AudioBuffer>();
  private level = 0;
  /** The song that has just come on, until somebody asks. */
  private news: Song | null = null;

  constructor(
    private readonly ctx: BaseAudioContext,
    to: AudioNode,
    private readonly noise: AudioBuffer,
    first = Math.floor(Math.random() * 1000),
  ) {
    STATIONS.forEach((s, i) => (this.numbers[s] = first + i * 17));
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 9000;
    this.echo = ctx.createConvolver();
    this.echo.buffer = this.room();
    this.echo.connect(this.tone);
    this.tone.connect(this.out).connect(to);
  }

  /** The sound of a room: noise that dies away, a little different for each ear. */
  private room(): AudioBuffer {
    const { ctx } = this;
    const n = Math.floor(ctx.sampleRate * 1.9);
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (const side of [0, 1]) {
      const d = b.getChannelData(side);
      let soft = 0;
      for (let i = 0; i < n; i++) {
        soft += 0.35 * (Math.random() * 2 - 1 - soft);
        d[i] = soft * (1 - i / n) ** 3.2;
      }
    }
    return b;
  }

  /** Turns to a station, or off. */
  tune(station: StationId | null): void {
    if (station === this.station) return;
    const { ctx } = this;
    const t = ctx.currentTime;
    const was = this.desk;
    if (was) {
      was.gain.setTargetAtTime(0, t, 0.05);
      this.hall!.gain.setTargetAtTime(0, t, 0.05);
      const hall = this.hall!;
      setTimeout(() => {
        was.disconnect();
        hall.disconnect();
      }, 700);
    }
    this.station = station;
    this.desk = this.hall = null;
    this.song = null;
    if (was || station) this.crackle();
    if (!station) return;
    this.desk = ctx.createGain();
    this.desk.connect(this.tone);
    this.hall = ctx.createGain();
    this.hall.gain.value = HALL[station];
    this.desk.connect(this.hall).connect(this.echo);
    this.next = t + 0.35;
    this.begin();
  }

  private begin(): void {
    this.song = this.news = new Song(this.station!, this.numbers[this.station!]++);
    this.bar = 0;
  }

  /** The song that has come on since last asked. */
  takeNews(): Song | null {
    const { news } = this;
    this.news = null;
    return news;
  }

  get playing(): Song | null {
    return this.song;
  }

  /** What is heard between stations. */
  private crackle(): void {
    const { ctx } = this;
    const t = ctx.currentTime;
    const n = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    n.buffer = this.noise;
    f.type = 'bandpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(3400, t + 0.14);
    f.frequency.exponentialRampToValueAtTime(1400, t + 0.32);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.03);
    g.gain.linearRampToValueAtTime(0, t + 0.34);
    n.connect(f).connect(g).connect(this.out);
    n.start(t, Math.random());
    n.stop(t + 0.36);
  }

  /**
   * Keeps the music coming. `level` is how loud it should be and `reach` how good the reception is, 0..1.
   * Books whole bars, so that a slow frame is never heard.
   */
  update(dt: number, level: number, reach = 1): void {
    const { ctx } = this;
    const t = ctx.currentTime;
    if (Math.abs(level - this.level) > 0.002) {
      this.level = dt > 0 ? damp(this.level, level, 5, dt) : level;
      this.out.gain.setTargetAtTime(this.level, t, 0.05);
    }
    this.tone.frequency.setTargetAtTime(1300 + 7700 * reach, t, 0.2);
    while (this.song && this.next < t + 0.6) {
      if (this.next < t) this.next = t + 0.05;
      const { song } = this;
      const beat = song.bar / BEATS;
      for (const n of song.play(this.bar)) this.sound(n, this.next + n.at * beat, n.beats * beat);
      this.next += song.bar;
      if (++this.bar < SONG_BARS) continue;
      this.next += beat * 2;
      this.begin();
    }
  }

  // --- The band ------------------------------------------------------------------------------

  private sound(n: Note, at: number, long: number): void {
    const station = this.station!;
    const v = MIX[station][n.part] * n.loud;
    if (v <= 0) return;
    const f = hertz(n.midi);
    switch (n.part) {
      case 'kick':
        return this.kick(at, v);
      case 'snare':
        return this.snare(at, v, station === 'sole' ? 0.05 : station === 'notte' ? 0.13 : 0.19);
      case 'hat':
        return this.hiss(at, v, station === 'sole' ? 0.07 : 0.045, 7200);
      case 'bass':
        return this.voice(at, long, v, station === 'costa' ? 'sawtooth' : 'triangle', [[f, 1]], {
          attack: 0.012,
          release: 0.08,
          bright: station === 'costa' ? 520 : 700,
        });
      case 'chord':
        if (station === 'notte') return this.strike('keys', at, n.midi, v);
        // Two of them, slightly apart, swelling up out of nowhere.
        return this.voice(
          at,
          long,
          v,
          'sawtooth',
          [
            [f * 0.997, 1],
            [f * 1.003, 1],
          ],
          {
            attack: station === 'vento' ? 1.1 : 0.12,
            release: station === 'vento' ? 1.8 : 0.4,
            bright: station === 'vento' ? 750 : 1300,
          },
        );
      case 'pluck':
        return this.strike(
          station === 'sole' ? 'string' : station === 'vento' ? 'keys' : 'spark',
          at,
          n.midi,
          v,
        );
      case 'lead':
        if (station === 'notte') return this.strike('keys', at, n.midi + 12, v);
        return this.voice(
          at,
          long,
          v,
          station === 'costa' ? 'square' : 'triangle',
          [
            [f, 1],
            [f * 2, 0.16],
          ],
          {
            attack: 0.05,
            release: 0.16,
            bright: station === 'costa' ? 1700 : 3200,
            waver: 1,
          },
        );
    }
  }

  private voice(
    at: number,
    long: number,
    volume: number,
    type: OscillatorType,
    tones: readonly (readonly [number, number])[],
    how: { attack: number; release: number; bright: number; waver?: number },
  ): void {
    const { ctx } = this;
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = how.bright;
    const end = at + Math.max(long, how.attack + 0.02);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(volume, at + how.attack);
    g.gain.setValueAtTime(volume, end);
    g.gain.linearRampToValueAtTime(0, end + how.release);
    f.connect(g).connect(this.desk!);
    let waver: GainNode | null = null;
    if (how.waver) {
      const lfo = ctx.createOscillator();
      waver = ctx.createGain();
      lfo.frequency.value = 5.2;
      waver.gain.setValueAtTime(0, at);
      waver.gain.linearRampToValueAtTime(9, at + 0.5);
      lfo.connect(waver);
      lfo.start(at);
      lfo.stop(end + how.release);
    }
    for (const [pitch, loud] of tones) {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.type = type;
      o.frequency.value = pitch;
      og.gain.value = loud;
      waver?.connect(o.detune);
      o.connect(og).connect(f);
      o.start(at);
      o.stop(end + how.release);
    }
  }

  /** A note that was worked out beforehand, as those that are struck or plucked can be. */
  private strike(kind: Struck, at: number, midi: number, volume: number): void {
    const { ctx } = this;
    const key = `${kind}${midi}`;
    let buffer = this.struck.get(key);
    if (!buffer) {
      const wave = STRUCK[kind](hertz(midi), ctx.sampleRate);
      buffer = ctx.createBuffer(1, wave.length, ctx.sampleRate);
      buffer.copyToChannel(wave, 0);
      this.struck.set(key, buffer);
    }
    const n = ctx.createBufferSource();
    const g = ctx.createGain();
    n.buffer = buffer;
    g.gain.value = volume;
    n.connect(g).connect(this.desk!);
    n.start(at);
  }

  private kick(at: number, volume: number): void {
    const { ctx } = this;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(130, at);
    o.frequency.exponentialRampToValueAtTime(46, at + 0.09);
    g.gain.setValueAtTime(volume, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
    o.connect(g).connect(this.desk!);
    o.start(at);
    o.stop(at + 0.31);
  }

  private snare(at: number, volume: number, ring: number): void {
    this.hiss(at, volume, ring, 1700);
    const { ctx } = this;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(230, at);
    o.frequency.exponentialRampToValueAtTime(165, at + 0.06);
    g.gain.setValueAtTime(volume * 0.6, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.11);
    o.connect(g).connect(this.desk!);
    o.start(at);
    o.stop(at + 0.12);
  }

  private hiss(at: number, volume: number, ring: number, above: number): void {
    const { ctx } = this;
    const n = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    n.buffer = this.noise;
    f.type = 'highpass';
    f.frequency.value = above;
    g.gain.setValueAtTime(volume, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + ring);
    n.connect(f).connect(g).connect(this.desk!);
    n.start(at, (at * 7.3) % 1.6);
    n.stop(at + ring + 0.01);
  }
}
