import { clamp, clamp01, lerp, smoothstep } from '../core/math';

/** Everything the soundscape reacts to, once per frame. */
export interface SoundState {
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
}

/** Fully synthesised audio: no samples to download. Created on the first user gesture. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engine: { osc: OscillatorNode; ratio: number }[] = [];
  private engineGain!: GainNode;
  private engineTone!: BiquadFilterNode;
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
  private bellTimer = 1;
  private noise!: AudioBuffer;
  private birdTimer = 2;
  private level = 0.7;

  /** Must be called from a user gesture. Safe to call repeatedly. */
  start(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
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

    // Four-cylinder voice: half-order lope, firing order and an octave, softly clipped.
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineTone = ctx.createBiquadFilter();
    this.engineTone.type = 'lowpass';
    this.engineTone.Q.value = 1.1;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(512);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 255.5 - 1) * 2.2);
    shaper.curve = curve;
    for (const [type, ratio, gain, detune] of [
      ['triangle', 0.5, 0.42, 0],
      ['sawtooth', 1, 0.3, -5],
      ['sawtooth', 1, 0.24, 6],
      ['square', 2, 0.07, 3],
      ['sine', 0.25, 0.22, 0],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = gain;
      osc.connect(g).connect(shaper);
      osc.start();
      this.engine.push({ osc, ratio });
    }
    shaper.connect(this.engineTone).connect(this.engineGain).connect(this.master);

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
    this.setLevel(this.level);
  }

  setLevel(level: number): void {
    this.level = level;
    if (this.ctx) this.master.gain.setTargetAtTime(level * 0.85, this.ctx.currentTime, 0.08);
  }

  /** Fades everything while paused, without tearing the graph down. */
  hush(quiet: boolean): void {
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
    const firing = (s.rpm / 60) * 2;
    for (const { osc, ratio } of this.engine) osc.frequency.setTargetAtTime(firing * ratio, t, 0.018);
    const revs = clamp01((s.rpm - 900) / 6000);
    this.engineTone.frequency.setTargetAtTime(
      lerp(280, 900, revs) + s.throttle * lerp(300, 1700, revs),
      t,
      0.04,
    );
    this.engineGain.gain.setTargetAtTime(0.085 + 0.075 * revs + 0.115 * s.throttle, t, 0.05);
    this.intakeTone.frequency.setTargetAtTime(260 + revs * 900, t, 0.05);
    this.intake.gain.setTargetAtTime(0.015 + s.throttle * (0.03 + revs * 0.09), t, 0.05);
    this.echo.gain.setTargetAtTime(s.enclosed * 0.55, t, 0.3);
    const rush = clamp01(s.speed / 55);
    this.wind.gain.setTargetAtTime(rush ** 1.7 * 0.34 + 0.012, t, 0.15);
    this.windTone.frequency.setTargetAtTime(280 + rush * 1500, t, 0.15);
    this.tyre.gain.setTargetAtTime(s.grounded ? s.squeal ** 1.5 * 0.42 : 0, t, 0.05);
    this.tyreTone.frequency.setTargetAtTime(840 + s.squeal * 260 + Math.min(s.speed, 30) * 7, t, 0.08);
    this.gravelGain.gain.setTargetAtTime(
      s.grounded ? s.gravel * smoothstep(1, 20, s.speed) * 0.75 : 0,
      t,
      0.06,
    );

    const hushed = 1 - 0.75 * smoothstep(6, 34, s.speed);
    const outside = 1 - clamp01(s.enclosed);
    this.sea.gain.setTargetAtTime(s.sea * 0.3 * hushed, t, 0.6);
    this.stream.gain.setTargetAtTime(s.stream * 0.2 * hushed, t, 0.4);
    this.cicadas.gain.setTargetAtTime(s.country * outside * 0.05 * hushed, t, 0.8);

    this.bellTimer -= dt;
    if (this.bellTimer < 0) {
      this.bellTimer = 0.35 + Math.random() * 1.6;
      if (s.herd > 0.05) this.bell(0.035 * s.herd * hushed);
    }

    // A bird now and then, mostly heard when driving slowly.
    this.birdTimer -= dt;
    if (this.birdTimer < 0) {
      this.birdTimer = 2.5 + Math.random() * 7;
      const loud = 0.03 * (1 - smoothstep(8, 24, s.speed)) * (1 - clamp01(s.enclosed * 0.5));
      if (loud > 0.002) this.chirp(loud);
    }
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

  dispose(): void {
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }
}
