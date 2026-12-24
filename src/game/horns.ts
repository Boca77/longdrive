/** The horns one can have in the car, each of them put together from a few oscillators. */
import { lerp } from '../core/math';
import type { HornId } from './garage';

/** One tone: when, what pitch or pitches it goes through, for how long and how loud. */
interface Tone {
  at: number;
  pitch: readonly number[];
  long: number;
  loud: number;
  wave: OscillatorType;
  /** Rings out instead of being held. */
  rings?: boolean;
  /** What of it gets through: a low-pass, or a band for something nasal. */
  filter: { type: 'lowpass' | 'bandpass'; at: readonly number[]; q?: number };
}

const note = (n: number): number => 440 * 2 ** (n / 12);

/** `size` is 0 for a small car up to 1 for a big one. */
export function hornTones(id: HornId, size: number): Tone[] {
  switch (id) {
    case 'plain': {
      const base = lerp(430, 190, size);
      const filter = { type: 'lowpass', at: [lerp(2400, 1100, size)] } as const;
      return [1, 1.26].map((r) => ({
        at: 0,
        pitch: [base * r],
        long: 0.36,
        loud: 0.145,
        wave: 'square',
        filter,
      }));
    }
    case 'bell':
      // Two pulls of the lever, each of them a quick rattle.
      return [0, 0.05, 0.1, 0.15, 0.42, 0.47, 0.52, 0.57].flatMap((at, i) =>
        [2217, 2960, 5250].map((p, k) => ({
          at,
          pitch: [p * (i % 2 ? 1.006 : 1)],
          long: i % 4 === 3 ? 0.9 : 0.3,
          loud: 0.075 / (k + 1),
          wave: 'sine' as const,
          rings: true,
          filter: { type: 'lowpass' as const, at: [9000] },
        })),
      );
    case 'duck':
      return [0, 0.24].map((at) => ({
        at,
        pitch: [250, 310, 215],
        long: 0.17,
        loud: 0.8,
        wave: 'sawtooth',
        filter: { type: 'bandpass', at: [900, 1500, 1050], q: 3.5 },
      }));
    case 'ahooga':
      return [1, 1.012].map((r) => ({
        at: 0,
        pitch: [150, 420, 440, 440, 240, 170].map((p) => p * r),
        long: 1.05,
        loud: 0.28,
        wave: 'sawtooth',
        filter: { type: 'bandpass', at: [600, 1300, 1400, 1300, 800], q: 1.1 },
      }));
    case 'tune': {
      // The old song, twice over its first bar.
      const beat = 0.115;
      const bar = [
        [0, 1],
        [1, 1],
        [2, 1],
        [3, 2],
        [5, 1.6],
      ] as const;
      const pitch = [-9, -9, -9, -4, 0];
      return [0, 7].flatMap((from) =>
        bar.flatMap(([b, l], i) =>
          [1, 2.004].map((r) => ({
            at: (from + b) * beat,
            pitch: [note(pitch[i]!) * r],
            long: l * beat * 0.88,
            loud: r > 1 ? 0.07 : 0.15,
            wave: 'square' as const,
            filter: { type: 'lowpass' as const, at: [2600] },
          })),
        ),
      );
    }
    case 'ship':
      return [82, 82.7, 123.5, 164].map((p, i) => ({
        at: 0,
        pitch: [p * 0.97, p, p, p, p * 0.985],
        long: 1.9,
        loud: i === 3 ? 0.08 : 0.2,
        wave: 'sawtooth',
        filter: { type: 'lowpass', at: [260, 520, 520, 420, 240], q: 0.8 },
      }));
  }
}

/** Sounds a horn, and says how many seconds it goes on. */
export function sound(ctx: BaseAudioContext, out: AudioNode, id: HornId, size: number): number {
  const now = ctx.currentTime + 0.005;
  const along = (p: AudioParam, values: readonly number[], t: number, long: number): void => {
    p.setValueAtTime(values[0]!, t);
    for (let i = 1; i < values.length; i++) {
      p.linearRampToValueAtTime(values[i]!, t + (long * i) / (values.length - 1));
    }
  };
  let end = 0;
  for (const tone of hornTones(id, size)) {
    const { long, loud, filter } = tone;
    const t = now + tone.at;
    const o = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = tone.wave;
    along(o.frequency, tone.pitch, t, long);
    f.type = filter.type;
    f.Q.value = filter.q ?? 0.7;
    along(f.frequency, filter.at, t, long);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(loud, t + (tone.rings ? 0.003 : Math.min(0.02, long / 4)));
    if (tone.rings) g.gain.exponentialRampToValueAtTime(0.0004, t + long);
    else {
      g.gain.setValueAtTime(loud, t + long * 0.8);
      g.gain.linearRampToValueAtTime(0, t + long);
    }
    o.connect(f).connect(g).connect(out);
    o.start(t);
    o.stop(t + long + 0.02);
    end = Math.max(end, tone.at + long);
  }
  return end;
}
