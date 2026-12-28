import { clamp, clamp01, lerp, smoothstep } from '../core/math';
import { CARS, type Voice } from '../vehicle/specs';
import { LiveRadio, type LiveState } from '../radio/live';
import { Radio } from '../radio/radio';
import type { StationId } from '../radio/score';
import type { HornId } from './garage';
import { sound } from './horns';
import type { Call, Murmur } from './life';
import { Samples, shares, SPEEDS } from './samples';

/** Everything the soundscape reacts to, once per frame. */
export interface SoundState extends Murmur {
  rpm: number;
  throttle: number;
  speed: number;
  /** 0..1 tyre slip on paved ground. */
  squeal: number;
  /** 0..1 loose-surface or cobble rumble. */
  gravel: number;
  grounded: boolean;
  /** 0..1 closeness to town walls, for reflections; above 1 in a tunnel. */
  enclosed: number;
  /** 0..1 nearness of the shore. */
  sea: number;
  /** 0..1 nearness of the mountain stream. */
  stream: number;
  /** 0..1 how open and dry the country is, for cicadas. */
  country: number;
  /** 0..1 nearness of grazing animals. */
  herd: number;
  /** 0..1 how near the city, quiet streets of houses, the church and tall trees are. */
  city: number;
  homes: number;
  church: number;
  woods: number;
  /** 0..1 how hard it rains, how wild the wind is, and how dark it is. */
  rain: number;
  gale: number;
  night: number;
  /** Water on the road. */
  wet: number;
}

/** Order in which the strings of a chord are picked. */
const PICKING = [0, 2, 3, 2, 1, 3, 4, 3] as const;

/** What the street musicians know: chords from the bass up, notes that go with them, and seconds a note. */
const TUNES: readonly {
  chords: readonly (readonly number[])[];
  scale: readonly number[];
  step: number;
}[] = [
  {
    chords: [
      [45, 52, 57, 60, 64],
      [41, 53, 57, 60, 65],
      [48, 52, 55, 60, 64],
      [43, 50, 55, 59, 62],
    ],
    scale: [57, 60, 62, 64, 67, 69, 72],
    step: 0.21,
  },
  {
    chords: [
      [50, 57, 62, 65, 69],
      [43, 55, 58, 62, 67],
      [45, 52, 57, 61, 64],
      [50, 57, 62, 65, 69],
    ],
    scale: [62, 64, 65, 69, 70, 73, 74],
    step: 0.25,
  },
  {
    chords: [
      [43, 50, 55, 59, 67],
      [48, 55, 60, 64, 67],
      [40, 52, 55, 59, 64],
      [50, 57, 62, 66, 69],
    ],
    scale: [59, 62, 64, 67, 69, 71, 74],
    step: 0.185,
  },
];

/**
 * All that is heard. Engines, tyres and horns are recordings, see `samples.ts`; the rest is worked out here, and so
 * are those until they have come. Created on the first user gesture.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  /** For what is heard even while everything else holds its breath. */
  private signal!: GainNode;
  private engine: { osc: OscillatorNode; ratio: number; loud: GainNode }[] = [];
  private voice: Voice = CARS.rondine.voice;
  private engineGain!: GainNode;
  private engineTone!: BiquadFilterNode;
  /** The part of the engine that is worked out, and the recordings that take its place. */
  private made!: GainNode;
  private samples: Samples | null = null;
  private real: { source: AudioBufferSourceNode; loud: GainNode }[] = [];
  private realTone!: BiquadFilterNode;
  private squeal: { source: AudioBufferSourceNode; loud: GainNode } | null = null;
  private other: AudioBufferSourceNode | null = null;
  private drone!: GainNode;
  private intake!: GainNode;
  private intakeTone!: BiquadFilterNode;
  private wind!: GainNode;
  private windTone!: BiquadFilterNode;
  private tyre!: GainNode;
  private tyreTone!: BiquadFilterNode;
  private gravelGain!: GainNode;
  private echo!: GainNode;
  private sea!: GainNode;
  private stream!: GainNode;
  private cicadas!: GainNode;
  private crickets!: GainNode;
  private hum!: GainNode;
  private leaves!: GainNode;
  private rain!: GainNode;
  private patter!: GainNode;
  private spray!: GainNode;
  private passing!: GainNode;
  private passingPan!: StereoPannerNode;
  private passingTone!: BiquadFilterNode;
  private passingOsc: OscillatorNode[] = [];
  private voiceTimer = 1;
  private bellTimer = 1;
  private noise!: AudioBuffer;
  private birdTimer = 2;
  private farTimer = 4;
  private churchTimer = 12;
  /** When the next note of the street musician is due, and which it is. */
  private beat = 0;
  private note = 0;
  private level = 0.7;
  /** The car radio. It has a volume of its own and plays on in the menus. */
  radio: Radio | null = null;
  /** Real stations. They play outside of all the rest here, as their servers need not let us at the sound. */
  readonly live = new LiveRadio(
    () => new Audio(),
    (state) => this.onLive(state),
  );
  onLive: (state: LiveState) => void = () => undefined;
  private still = true;

  /** Must be called from a user gesture. Safe to call repeatedly. */
  /** Built, but kept silent by the browser until somebody taps or types. */
  get asleep(): boolean {
    return this.ctx !== null && this.ctx.state !== 'running' && this.ctx.state !== 'closed';
  }

  start(): void {
    if (this.ctx) {
      if (this.asleep) void this.ctx.resume().catch(() => undefined);
      return;
    }
    try {
      this.build(new AudioContext({ latencyHint: 'interactive' }));
    } catch {
      this.ctx = null;
    }
  }

  private build(ctx: AudioContext): void {
    this.ctx = ctx;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 6;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(limiter).connect(ctx.destination);
    this.signal = ctx.createGain();
    this.signal.gain.value = this.level * 0.85;
    this.signal.connect(limiter);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      brown = (brown + 0.03 * white) / 1.03;
      data[i] = white * 0.55 + brown * 4;
    }
    const loop = (): AudioBufferSourceNode => {
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      n.loop = true;
      n.start(0, Math.random() * 2);
      return n;
    };
    const chain = (type: BiquadFilterType, freq: number, q: number): [BiquadFilterNode, GainNode] => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      loop().connect(f).connect(g).connect(this.master);
      return [f, g];
    };

    // The engine: half-order lope, firing order and an octave, softly clipped.
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineTone = ctx.createBiquadFilter();
    this.engineTone.type = 'lowpass';
    this.engineTone.Q.value = 1.1;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(512);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 255.5 - 1) * 2.2);
    shaper.curve = curve;
    for (const [type, ratio, detune] of [
      ['triangle', 0.5, 0],
      ['sawtooth', 1, -5],
      ['sawtooth', 1, 6],
      ['square', 2, 3],
      ['sine', 0.25, 0],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = this.voice.mix[this.engine.length]!;
      osc.connect(g).connect(shaper);
      osc.start();
      this.engine.push({ osc, ratio, loud: g });
    }
    this.made = ctx.createGain();
    shaper.connect(this.engineTone).connect(this.made).connect(this.engineGain).connect(this.master);

    // Short slapback in narrow streets.
    const delay = ctx.createDelay(0.3);
    delay.delayTime.value = 0.062;
    const damping = ctx.createBiquadFilter();
    damping.type = 'lowpass';
    damping.frequency.value = 1500;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.34;
    this.echo = ctx.createGain();
    this.echo.gain.value = 0;
    this.engineGain.connect(delay);
    delay.connect(damping).connect(feedback).connect(delay);
    damping.connect(this.echo).connect(this.master);

    [this.intakeTone, this.intake] = chain('bandpass', 420, 1.4);
    [this.windTone, this.wind] = chain('lowpass', 500, 0.3);
    [this.tyreTone, this.tyre] = chain('bandpass', 1050, 7);
    [, this.gravelGain] = chain('lowpass', 260, 0.8);

    // Surf that swells and draws back, and the brighter rush of the stream.
    [, this.sea] = chain('lowpass', 620, 0.4);
    const swell = ctx.createGain();
    swell.gain.value = 0.6;
    this.sea.disconnect();
    this.sea.connect(swell).connect(this.master);
    for (const [rate, depth] of [
      [0.11, 0.28],
      [0.073, 0.18],
    ] as const) {
      const lfo = ctx.createOscillator();
      const by = ctx.createGain();
      lfo.frequency.value = rate;
      by.gain.value = depth;
      lfo.connect(by).connect(swell.gain);
      lfo.start();
    }
    [, this.stream] = chain('bandpass', 1500, 0.5);

    // Cicadas: a thin hiss chopped into a rattle.
    let filter: BiquadFilterNode;
    [filter, this.cicadas] = chain('bandpass', 5200, 5);
    const rattle = ctx.createGain();
    rattle.gain.value = 0.5;
    filter.disconnect();
    filter.connect(rattle).connect(this.cicadas);
    const wings = ctx.createOscillator();
    const chop = ctx.createGain();
    wings.type = 'triangle';
    wings.frequency.value = 17;
    chop.gain.value = 0.5;
    wings.connect(chop).connect(rattle.gain);
    wings.start();

    // Crickets after dark: a purer note, in short even bursts.
    [filter, this.crickets] = chain('bandpass', 4300, 26);
    const burst = ctx.createGain();
    burst.gain.value = 0.5;
    filter.disconnect();
    filter.connect(burst).connect(this.crickets);
    for (const [rate, depth] of [
      [2.3, 0.35],
      [31, 0.4],
    ] as const) {
      const lfo = ctx.createOscillator();
      const by = ctx.createGain();
      lfo.frequency.value = rate;
      by.gain.value = depth;
      lfo.connect(by).connect(burst.gain);
      lfo.start();
    }

    // The city breathing in the distance, and wind in the leaves.
    [, this.hum] = chain('lowpass', 210, 0.5);
    [, this.leaves] = chain('bandpass', 2600, 0.45);

    // Rain: a bright hush in the open, drops drumming on the roof, and the hiss of wet tyres.
    [, this.rain] = chain('bandpass', 3400, 0.35);
    [, this.patter] = chain('bandpass', 760, 0.9);
    [, this.spray] = chain('highpass', 2100, 0.4);

    // Another vehicle going by: a rough drone under a rush of tyres.
    this.passingPan = ctx.createStereoPanner();
    this.passingPan.connect(this.master);
    this.passing = ctx.createGain();
    this.passing.gain.value = 0;
    this.passing.connect(this.passingPan);
    this.passingTone = ctx.createBiquadFilter();
    this.passingTone.type = 'lowpass';
    this.passingTone.frequency.value = 700;
    this.passingTone.connect(this.passing);
    this.drone = ctx.createGain();
    this.drone.connect(this.passingTone);
    const rush = ctx.createGain();
    rush.gain.value = 0.5;
    loop().connect(rush).connect(this.passingTone);
    for (const [ratio, gain] of [
      [1, 0.3],
      [2.02, 0.12],
    ] as const) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 62 * ratio;
      g.gain.value = gain;
      osc.connect(g).connect(this.drone);
      osc.start();
      this.passingOsc.push(osc);
    }
    this.radio = new Radio(ctx, limiter, this.noise);
    this.setLevel(this.level);
    void Samples.load(ctx).then((s) => s && this.replace(ctx, s));
  }

  /** Puts the recordings in place of what was worked out until now. */
  private replace(ctx: AudioContext, samples: Samples): void {
    if (this.ctx !== ctx) return;
    this.samples = samples;
    const voiced = (
      source: AudioBufferSourceNode,
      out: AudioNode,
    ): { source: AudioBufferSourceNode; loud: GainNode } => {
      const loud = ctx.createGain();
      loud.gain.value = 0;
      source.connect(loud).connect(out);
      return { source, loud };
    };
    this.realTone = ctx.createBiquadFilter();
    this.realTone.type = 'lowpass';
    this.realTone.Q.value = 0.5;
    this.realTone.connect(this.engineGain);
    this.real = SPEEDS.map((_, i) => voiced(samples.engine(ctx, i), this.realTone));
    // A little of it stays, as that is what tells one car from another.
    this.made.gain.setTargetAtTime(0.14, ctx.currentTime, 0.2);
    this.squeal = voiced(samples.squeal(ctx), this.master);
    const other = voiced(samples.engine(ctx, 0), this.passingTone);
    other.loud.gain.value = 2.4;
    this.other = other.source;
    this.drone.gain.value = 0.12;
  }

  private playReal(s: SoundState, revs: number, t: number): void {
    const { voice } = this;
    // Bigger engines turn over more slowly, but not by as much as their number of cylinders would have it.
    const rpm = s.rpm * lerp(1, voice.pitch, 0.45);
    const loud = shares(rpm);
    this.real.forEach(({ source, loud: g }, i) => {
      source.playbackRate.setTargetAtTime(clamp(rpm / SPEEDS[i]!, 0.35, 2.6), t, 0.03);
      g.gain.setTargetAtTime(loud[i]! * 3.4, t, 0.04);
    });
    // It opens up when one steps on it.
    this.realTone.frequency.setTargetAtTime(
      Math.min(
        12000,
        (lerp(900, 3200, revs) + s.throttle * lerp(1500, 6500, revs)) * lerp(1, voice.bright, 0.6),
      ),
      t,
      0.05,
    );
    const { source, loud: g } = this.squeal!;
    source.playbackRate.setTargetAtTime(0.88 + 0.2 * s.squeal + Math.min(s.speed, 30) * 0.004, t, 0.08);
    g.gain.setTargetAtTime(s.grounded ? s.squeal ** 1.4 * 0.62 : 0, t, 0.05);
  }

  /**
   * Keeps the radio going on a station. `volume` is that of the music alone, `reach` how good the
   * reception is.
   */
  updateRadio(dt: number, station: StationId | null, volume: number, reach: number): void {
    if (this.ctx?.state !== 'running') return;
    this.radio?.tune(station);
    this.radio?.update(dt, this.level * volume * (this.still ? 0.6 : 1), reach);
  }

  /** The same for a real station: its address, or null for off. */
  tuneLive(url: string | null, volume: number): void {
    this.updateLive(0, volume);
    this.live.tune(url);
  }

  updateLive(dt: number, volume: number): void {
    this.live.update(dt, this.level * volume * (this.still ? 0.6 : 1));
  }

  /** Nothing at all, for when the page is out of sight. */
  silence(): void {
    this.live.rest();
    this.hush(true);
    this.radio?.update(0, 0);
  }

  setLevel(level: number): void {
    this.level = level;
    if (!this.ctx) return;
    this.signal.gain.setTargetAtTime(level * 0.85, this.ctx.currentTime, 0.08);
    if (!this.still) this.master.gain.setTargetAtTime(level * 0.85, this.ctx.currentTime, 0.08);
  }

  /** Gives the engine another character. */
  setVoice(voice: Voice): void {
    this.voice = voice;
    this.engine.forEach(({ loud }, i) => (loud.gain.value = voice.mix[i]!));
  }

  /** Fades everything while paused, without tearing the graph down. */
  hush(quiet: boolean): void {
    this.still = quiet;
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(
      quiet ? 0 : this.level * 0.85,
      this.ctx.currentTime,
      quiet ? 0.12 : 0.25,
    );
  }

  update(s: SoundState, dt: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const firing = (s.rpm / 60) * 2 * this.voice.pitch;
    for (const { osc, ratio } of this.engine) osc.frequency.setTargetAtTime(firing * ratio, t, 0.018);
    const revs = clamp01((s.rpm - 900) / 6000);
    this.engineTone.frequency.setTargetAtTime(
      (lerp(280, 900, revs) + s.throttle * lerp(300, 1700, revs)) * this.voice.bright,
      t,
      0.04,
    );
    if (this.real.length) this.playReal(s, revs, t);
    this.engineGain.gain.setTargetAtTime(0.085 + 0.075 * revs + 0.115 * s.throttle, t, 0.05);
    this.intakeTone.frequency.setTargetAtTime(260 + revs * 900, t, 0.05);
    this.intake.gain.setTargetAtTime(0.015 + s.throttle * (0.03 + revs * 0.09), t, 0.05);
    this.echo.gain.setTargetAtTime(s.enclosed * 0.55, t, 0.3);
    const rush = clamp01(s.speed / 55);
    const open = 1 - clamp01(s.enclosed - 0.6);
    const gust = s.gale * open * (0.1 + 0.05 * Math.sin(t * 0.7) + 0.04 * Math.sin(t * 1.9 + 2));
    this.wind.gain.setTargetAtTime(rush ** 1.7 * 0.34 + 0.012 + gust, t, 0.15);
    this.rain.gain.setTargetAtTime(s.rain * open * 0.12, t, 0.3);
    this.patter.gain.setTargetAtTime(s.rain * open * 0.1, t, 0.12);
    this.spray.gain.setTargetAtTime(
      s.grounded ? s.wet * open * smoothstep(3, 26, s.speed) * 0.12 : 0,
      t,
      0.15,
    );
    this.windTone.frequency.setTargetAtTime(280 + rush * 1500, t, 0.15);
    this.tyre.gain.setTargetAtTime(s.grounded ? s.squeal ** 1.5 * (this.squeal ? 0.08 : 0.42) : 0, t, 0.05);
    this.tyreTone.frequency.setTargetAtTime(840 + s.squeal * 260 + Math.min(s.speed, 30) * 7, t, 0.08);
    this.gravelGain.gain.setTargetAtTime(
      s.grounded ? s.gravel * smoothstep(1, 20, s.speed) * 0.75 : 0,
      t,
      0.06,
    );

    const hushed = 1 - 0.75 * smoothstep(6, 34, s.speed);
    const outside = 1 - clamp01(s.enclosed);
    // Small creatures keep quiet in bad weather.
    const fair = 1 - clamp01(s.rain * 3 + s.gale);
    this.sea.gain.setTargetAtTime(s.sea * 0.3 * hushed, t, 0.6);
    this.stream.gain.setTargetAtTime(s.stream * 0.2 * hushed, t, 0.4);
    this.cicadas.gain.setTargetAtTime(s.country * outside * 0.05 * hushed * fair * (1 - s.night), t, 0.8);
    this.crickets.gain.setTargetAtTime(
      (0.35 + 0.65 * s.country) * outside * 0.12 * hushed * fair * s.night,
      t,
      0.8,
    );

    this.hum.gain.setTargetAtTime((0.26 * s.city + 0.05 * s.homes) * hushed * (1 - 0.4 * s.night), t, 1);
    // Gusts come and go through the trees.
    const sough = 0.55 + 0.3 * Math.sin(t * 0.37) + 0.15 * Math.sin(t * 0.83 + 1);
    this.leaves.gain.setTargetAtTime(s.woods * outside * hushed * sough * (0.022 + 0.05 * s.gale), t, 0.5);
    this.farAway(s, dt, hushed * outside, fair);
    this.busk(s, hushed);

    this.passing.gain.setTargetAtTime(s.passing * 0.55, t, 0.09);
    this.passingPan.pan.setTargetAtTime(s.passingPan * 0.8, t, 0.06);
    this.passingTone.frequency.setTargetAtTime(420 + 900 * s.passing, t, 0.08);
    this.other?.playbackRate.setTargetAtTime((1750 / SPEEDS[0]!) * s.passingPitch, t, 0.06);
    this.passingOsc.forEach((o, i) => o.frequency.setTargetAtTime((62 + 63 * i) * s.passingPitch, t, 0.06));

    // The murmur of a busy street, one half-heard word at a time.
    this.voiceTimer -= dt;
    if (this.voiceTimer < 0) {
      this.voiceTimer = lerp(1.6, 0.09, s.crowd) * (0.4 + Math.random());
      const loud = 0.05 * s.crowd * hushed;
      if (loud > 0.002) this.word(loud * (0.5 + Math.random() * 0.5), Math.random() * 1.6 - 0.8);
    }

    this.bellTimer -= dt;
    if (this.bellTimer < 0) {
      this.bellTimer = 0.35 + Math.random() * 1.6;
      if (s.herd > 0.05) this.bell(0.035 * s.herd * hushed);
    }

    // A bird now and then, mostly heard when driving slowly.
    this.birdTimer -= dt;
    if (this.birdTimer < 0) {
      this.birdTimer = 2.5 + Math.random() * 7;
      const loud =
        0.03 * (1 - smoothstep(8, 24, s.speed)) * (1 - clamp01(s.enclosed * 0.5)) * fair * (1 - s.night);
      if (loud > 0.002) this.chirp(loud);
    }
  }

  /** Now and then something from further off, that belongs to the place and the hour. */
  private farAway(s: SoundState, dt: number, clear: number, fair: number): void {
    this.churchTimer -= dt;
    if (this.churchTimer < 0) {
      this.churchTimer = 38 + Math.random() * 30;
      const strokes = 2 + Math.floor(Math.random() * 3);
      if (s.church * clear > 0.03) {
        for (let i = 0; i < strokes; i++) this.toll(0.1 * s.church * clear, i * 2.1, i % 2 ? 0.84 : 1);
      }
    }
    this.farTimer -= dt;
    if (this.farTimer > 0) return;
    this.farTimer = 3.5 + Math.random() * 8;
    const pan = Math.random() * 1.6 - 0.8;
    const kinds: [number, () => void][] = [
      [s.sea * fair * (1 - s.night), () => this.gull(0.035 * clear, pan)],
      [Math.max(s.homes, 0.5 * s.city) * fair * (1 - s.night), () => this.dove(0.05 * clear, pan)],
      [Math.max(s.woods, 0.5 * s.homes) * fair * s.night, () => this.owl(0.05 * clear, pan)],
      [
        s.city,
        () =>
          this.call({ kind: 'horn', volume: 0.06 * clear * (0.5 + Math.random()), pan, size: Math.random() }),
      ],
    ];
    let luck =
      Math.random() *
      Math.max(
        1,
        kinds.reduce((a, [k]) => a + k, 0),
      );
    for (const [k, play] of kinds) {
      luck -= k;
      if (luck > 0) continue;
      if (clear * k > 0.1) play();
      return;
    }
  }

  /** One soft tone that slides through some pitches, given as [seconds, hertz]. */
  private tone(
    type: OscillatorType,
    path: readonly (readonly [number, number])[],
    volume: number,
    pan: number,
    delay = 0,
  ): void {
    const ctx = this.ctx!;
    const at = ctx.currentTime + delay;
    const long = path[path.length - 1]![0];
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const side = ctx.createStereoPanner();
    o.type = type;
    side.pan.value = pan;
    path.forEach(([t, f], i) =>
      i ? o.frequency.linearRampToValueAtTime(f, at + t) : o.frequency.setValueAtTime(f, at),
    );
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(volume, at + long * 0.25);
    g.gain.linearRampToValueAtTime(volume * 0.7, at + long * 0.7);
    g.gain.linearRampToValueAtTime(0, at + long);
    o.connect(g).connect(side).connect(this.master);
    o.start(at);
    o.stop(at + long + 0.02);
  }

  private gull(volume: number, pan: number): void {
    const f = 1150 + Math.random() * 250;
    const cries = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < cries; i++) {
      const path = [
        [0, f * 0.8],
        [0.08, f * 1.25],
        [0.32, f * 0.78],
      ] as const;
      this.tone('triangle', path, volume * (1 - i * 0.12), pan, i * 0.38);
    }
  }

  private dove(volume: number, pan: number): void {
    const f = 430 + Math.random() * 60;
    for (const [at, long, k] of [
      [0, 0.32, 1],
      [0.42, 0.55, 1.12],
      [1.1, 0.35, 0.96],
    ] as const) {
      const path = [
        [0, f * k * 0.94],
        [long * 0.4, f * k],
        [long, f * k * 0.92],
      ] as const;
      this.tone('sine', path, volume, pan, at);
    }
  }

  private owl(volume: number, pan: number): void {
    const f = 340 + Math.random() * 40;
    for (const [at, long] of [
      [0, 0.45],
      [0.9, 0.16],
      [1.12, 0.16],
      [1.34, 0.6],
    ] as const) {
      const path = [
        [0, f * 0.95],
        [long * 0.3, f],
        [long, f * 0.9],
      ] as const;
      this.tone('sine', path, volume, pan, at);
    }
  }

  /** The bell in the tower of the old town. */
  private toll(volume: number, delay: number, pitch: number): void {
    const ctx = this.ctx!;
    const at = ctx.currentTime + delay;
    for (const [ratio, gain, ring] of [
      [0.5, 0.5, 3.4],
      [1, 1, 2.6],
      [1.19, 0.5, 1.9],
      [1.5, 0.3, 1.4],
      [2.02, 0.35, 0.9],
      [2.67, 0.15, 0.5],
    ] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 330 * pitch * ratio;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(volume * gain, at + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, at + ring);
      o.connect(g).connect(this.master);
      o.start(at);
      o.stop(at + ring);
    }
  }

  /** Whoever plays the guitar on the corner: a few chords, picked round and round, and a tune over them. */
  private busk(s: SoundState, clear: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const loud = s.music * clear;
    if (loud < 0.01) {
      this.beat = 0;
      return;
    }
    if (this.beat < t) this.beat = t + 0.05;
    while (this.beat < t + 0.2) {
      const { chords, scale, step } = TUNES[s.tune % TUNES.length]!;
      const i = this.note++;
      const chord = chords[Math.floor(i / 8) % chords.length]!;
      const swing = i % 2 ? step * 0.06 : 0;
      this.pluck(this.beat + swing, chord[PICKING[i % 8]!]!, 0.1 * loud, s.musicPan, 0.9);
      // The tune wanders about the scale, resting often.
      const seed = Math.sin(Math.floor(i / 2) * 12.9898 + s.tune * 7.7) * 43758.5453;
      const luck = seed - Math.floor(seed);
      if (i % 2 === 0 && luck < 0.6) {
        this.pluck(
          this.beat,
          scale[Math.floor(luck * 13) % scale.length]! + 12,
          0.12 * loud,
          s.musicPan,
          1.2,
        );
      }
      this.beat += step;
    }
  }

  /** A plucked string, by its number on the piano as MIDI counts them. */
  private pluck(at: number, midi: number, volume: number, pan: number, ring: number): void {
    const ctx = this.ctx!;
    const f = 440 * 2 ** ((midi - 69) / 12);
    const g = ctx.createGain();
    const tone = ctx.createBiquadFilter();
    const side = ctx.createStereoPanner();
    side.pan.value = pan * 0.8;
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(f * 7, at);
    tone.frequency.exponentialRampToValueAtTime(f * 1.6, at + ring * 0.6);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(volume, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + ring);
    for (const [type, detune] of [
      ['triangle', 0],
      ['sawtooth', 4],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = detune;
      o.connect(tone);
      o.start(at);
      o.stop(at + ring);
    }
    tone.connect(g).connect(side).connect(this.master);
  }

  private chirp(volume: number): void {
    const ctx = this.ctx!;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(this.master);
    const base = 2300 + Math.random() * 1700;
    const notes = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < notes; i++) {
      const at = ctx.currentTime + i * (0.09 + Math.random() * 0.05);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const f = base * (1 + (Math.random() - 0.5) * 0.22);
      o.frequency.setValueAtTime(f, at);
      o.frequency.exponentialRampToValueAtTime(f * (Math.random() < 0.5 ? 1.3 : 0.75), at + 0.07);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(volume, at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.085);
      o.connect(g).connect(pan);
      o.start(at);
      o.stop(at + 0.1);
    }
  }

  /** A syllable or two in nobody's language: a buzz shaped by a moving vowel. */
  private word(volume: number, pan: number, pitch = 0, bend = 0, length = 0): void {
    const ctx = this.ctx!;
    const at = ctx.currentTime;
    const long = length || 0.09 + Math.random() * 0.14;
    const f = pitch || (Math.random() < 0.5 ? 105 + Math.random() * 50 : 185 + Math.random() * 80);
    const o = ctx.createOscillator();
    const vowel = ctx.createBiquadFilter();
    const g = ctx.createGain();
    const side = ctx.createStereoPanner();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f, at);
    o.frequency.linearRampToValueAtTime(f * (1 + (bend || (Math.random() - 0.5) * 0.3)), at + long);
    vowel.type = 'bandpass';
    vowel.Q.value = 3.2;
    vowel.frequency.setValueAtTime(420 + Math.random() * 500, at);
    vowel.frequency.linearRampToValueAtTime(500 + Math.random() * 900, at + long);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(volume, at + long * 0.25);
    g.gain.linearRampToValueAtTime(0, at + long);
    side.pan.value = pan;
    o.connect(vowel).connect(g).connect(side).connect(this.master);
    o.start(at);
    o.stop(at + long + 0.02);
  }

  /** Horns, barks and voices from the roadside. */
  call(c: Call): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    if (c.kind === 'bang') {
      // Light first, then the sound of it.
      this.thud(t + c.size / 340, 0.5 * c.volume, c.pan);
      return;
    }
    if (c.kind === 'yelp') {
      this.word(0.3 * c.volume, c.pan, 210 + 150 * c.size, -0.25, 0.22);
      return;
    }
    if (c.kind === 'cheer') {
      for (let i = 0; i < 5; i++) {
        this.word(
          0.16 * c.volume,
          c.pan * 0.7 + (i - 2) * 0.12,
          190 + i * 47 + 40 * c.size,
          0.32,
          0.55 + i * 0.09,
        );
      }
      return;
    }
    const side = ctx.createStereoPanner();
    side.pan.value = c.pan * 0.8;
    side.connect(this.master);
    if (
      c.kind === 'horn' &&
      this.samples?.horn(ctx, side, 'plain', c.size, 0.4 * c.volume, 0.18 + 0.45 * Math.random())
    )
      return;
    const g = ctx.createGain();
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.connect(g).connect(side);
    g.gain.setValueAtTime(0, t);
    if (c.kind === 'horn') {
      const base = lerp(430, 190, c.size);
      const long = 0.16 + 0.3 * Math.random();
      tone.frequency.value = lerp(2400, 1100, c.size);
      g.gain.linearRampToValueAtTime(0.16 * c.volume, t + 0.015);
      g.gain.setValueAtTime(0.16 * c.volume, t + long);
      g.gain.linearRampToValueAtTime(0, t + long + 0.05);
      for (const ratio of [1, 1.26]) {
        const o = ctx.createOscillator();
        o.type = 'square';
        o.frequency.value = base * ratio;
        o.connect(tone);
        o.start(t);
        o.stop(t + long + 0.06);
      }
    } else {
      const base = lerp(560, 300, clamp01((c.size - 0.5) * 2)) * (0.92 + Math.random() * 0.16);
      tone.frequency.value = 1500;
      g.gain.linearRampToValueAtTime(0.26 * c.volume, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.15);
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(base * 0.8, t);
      o.frequency.linearRampToValueAtTime(base * 1.25, t + 0.03);
      o.frequency.exponentialRampToValueAtTime(base * 0.55, t + 0.14);
      o.connect(tone);
      o.start(t);
      o.stop(t + 0.16);
    }
  }

  /** The car's own horn, and how many seconds it goes on. It is heard in the garage as well. */
  horn(size: number, id: HornId): number {
    const { ctx } = this;
    if (ctx?.state !== 'running') return 0;
    return this.samples?.horn(ctx, this.signal, id, size, 0.42) || sound(ctx, this.signal, id, size);
  }

  /** Resolves once anything can be heard. Needs a tap or a key to have come first. */
  async ready(): Promise<void> {
    this.start();
    await this.ctx?.resume().catch(() => undefined);
  }

  /** A flock taking off: many small wings at once. */
  flutter(birds: number): void {
    if (!this.ctx || !birds) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1250;
    f.Q.value = 0.8;
    const beat = ctx.createGain();
    beat.gain.value = 0.5;
    const wing = ctx.createOscillator();
    wing.frequency.setValueAtTime(23, t);
    wing.frequency.linearRampToValueAtTime(15, t + 1.3);
    const depth = ctx.createGain();
    depth.gain.value = 0.5;
    wing.connect(depth).connect(beat.gain);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.02 + 0.09 * Math.min(1, birds / 16), t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 1.4);
    n.connect(f).connect(beat).connect(g).connect(this.master);
    n.start(t, Math.random());
    wing.start(t);
    n.stop(t + 1.45);
    wing.stop(t + 1.45);
  }

  /** A firework far overhead, and its crackle. */
  private thud(at: number, volume: number, pan: number): void {
    const ctx = this.ctx!;
    const side = ctx.createStereoPanner();
    side.pan.value = pan * 0.7;
    side.connect(this.master);
    for (const [type, freq, gain, after, long] of [
      ['lowpass', 180, 1, 0, 0.7],
      ['highpass', 2600, 0.1, 0.5, 1.1],
    ] as const) {
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at + after);
      g.gain.exponentialRampToValueAtTime(volume * gain, at + after + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, at + after + long);
      n.connect(f).connect(g).connect(side);
      n.start(at + after, Math.random() * 0.7);
      n.stop(at + after + long);
    }
  }

  /** Something blowing up right here. */
  boom(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    this.hit(1, 0);
    this.thud(ctx.currentTime, 1.3, 0);
  }

  /** Thunder, `delay` seconds from now: a crack if it is near, then a long roll. */
  thunder(delay: number, near: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const at = ctx.currentTime + delay;
    const long = 3.2 + Math.random() * 2;
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    n.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(lerp(160, 900, near), at);
    f.frequency.exponentialRampToValueAtTime(70, at + long * 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(lerp(0.25, 0.8, near), at + lerp(0.5, 0.05, near));
    // It rolls: a few swells, each fainter.
    for (let i = 1; i < 5; i++) {
      const swell = lerp(0.3, 0.55, near) * 0.62 ** i;
      g.gain.exponentialRampToValueAtTime(swell * 0.45, at + (long * (i - 0.4)) / 5);
      g.gain.exponentialRampToValueAtTime(swell, at + (long * i) / 5);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    n.connect(f).connect(g).connect(this.master);
    n.start(at, Math.random());
    n.stop(at + long + 0.1);
  }

  /** A small cracked bell round some animal's neck. */
  private bell(volume: number): void {
    const ctx = this.ctx!;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.4 - 0.7;
    pan.connect(this.master);
    const base = 620 + Math.random() * 420;
    for (const [ratio, gain, ring] of [
      [1, 1, 0.5],
      [1.52, 0.5, 0.3],
      [2.74, 0.35, 0.16],
    ] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = base * ratio;
      g.gain.setValueAtTime(volume * gain, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + ring);
      o.connect(g).connect(pan);
      o.start();
      o.stop(ctx.currentTime + ring);
    }
  }

  /** One-shot thump. `bright` 0 is a dull body hit, 1 a clattering crate. */
  hit(strength: number, bright: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const v = clamp(strength, 0, 1);
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = bright > 0.5 ? 'bandpass' : 'lowpass';
    f.frequency.value = lerp(260, 1300, bright) * (0.85 + Math.random() * 0.3);
    f.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.75 * v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + lerp(0.32, 0.16, bright));
    n.connect(f).connect(g).connect(this.master);
    n.start(t, Math.random());
    n.stop(t + 0.4);
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.frequency.setValueAtTime(lerp(110, 320, bright), t);
    o.frequency.exponentialRampToValueAtTime(lerp(42, 140, bright), t + 0.16);
    og.gain.setValueAtTime(0.5 * v, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(og).connect(this.master);
    o.start(t);
    o.stop(t + 0.22);
  }

  /** The countdown: three alike and a higher, longer one to go on. */
  beep(go: boolean): void {
    this.sing(0, go ? 988 : 494, go ? 0.55 : 0.2, 0.2);
  }

  /** Through a gate, or over the line: the better the place, the higher it climbs. */
  chime(notes: readonly number[]): void {
    notes.forEach((n, i) =>
      this.sing(i * 0.11, 440 * 2 ** (n / 12), i === notes.length - 1 ? 0.6 : 0.22, 0.13),
    );
  }

  private sing(delay: number, pitch: number, length: number, volume: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime + delay;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    g.connect(this.master);
    for (const [k, share] of [
      [1, 1],
      [2, 0.25],
    ] as const) {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = pitch * k;
      og.gain.value = share;
      o.connect(og).connect(g);
      o.start(t);
      o.stop(t + length + 0.02);
    }
  }

  dispose(): void {
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }
}
