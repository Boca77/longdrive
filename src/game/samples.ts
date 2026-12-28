/** What was recorded rather than worked out: an engine at several speeds, tyres and horns. See `tools/sounds`. */
import { clamp01, smoothstep } from '../core/math';
import type { HornId } from './garage';
import LOOPS from './sounds/loops.json';

const FILES = import.meta.glob<string>('./sounds/*.mp3', { eager: true, query: '?url', import: 'default' });

/** Speeds the engine was recorded at, slowest first. */
export const SPEEDS = LOOPS.engine.map((l) => l.rpm);

/** How loud each of the recordings has to be at some speed; they pass over into one another. */
export function shares(rpm: number): number[] {
  const awake = smoothstep(150, 500, rpm);
  const at = Math.log(Math.max(rpm, 1));
  return SPEEDS.map((own, i) => {
    const here = Math.log(own);
    const [below, above] = [SPEEDS[i - 1], SPEEDS[i + 1]];
    const up = below === undefined ? 1 : clamp01((at - Math.log(below)) / (here - Math.log(below)));
    const down = above === undefined ? 1 : clamp01((Math.log(above) - at) / (Math.log(above) - here));
    return awake * Math.sin((Math.min(up, down) * Math.PI) / 2);
  });
}

const HORN: Partial<Record<HornId, string>> = { bell: 'bell', duck: 'bulb', ahooga: 'klaxon', ship: 'ship' };

/** Those that are over before the ear has taken them in. */
const LOUDER: Record<string, number> = { bell: 2.2, bulb: 1.5 };

export class Samples {
  private constructor(private readonly sounds: ReadonlyMap<string, AudioBuffer>) {}

  /** Nothing if any of it is not to be had; the game then goes on making all of its sounds itself. */
  static async load(ctx: BaseAudioContext): Promise<Samples | null> {
    try {
      const all = await Promise.all(
        Object.entries(FILES).map(async ([path, url]) => {
          const answer = await fetch(url);
          if (!answer.ok) throw new Error(`${answer.status} for ${path}`);
          const name = path.slice(path.lastIndexOf('/') + 1, -4);
          return [name, await ctx.decodeAudioData(await answer.arrayBuffer())] as const;
        }),
      );
      return new Samples(new Map(all));
    } catch (error) {
      console.warn('The recordings are not to be had:', error);
      return null;
    }
  }

  private source(ctx: BaseAudioContext, name: string): AudioBufferSourceNode {
    const n = ctx.createBufferSource();
    n.buffer = this.sounds.get(name)!;
    return n;
  }

  private ring(ctx: BaseAudioContext, name: string, long: number): AudioBufferSourceNode {
    const n = this.source(ctx, name);
    n.loop = true;
    n.loopStart = LOOPS.spare;
    n.loopEnd = LOOPS.spare + long;
    n.start(0, LOOPS.spare + Math.random() * long);
    return n;
  }

  /** The engine at one of its speeds, going round and round. */
  engine(ctx: BaseAudioContext, i: number): AudioBufferSourceNode {
    return this.ring(ctx, `engine${i}`, LOOPS.engine[i]!.long);
  }

  squeal(ctx: BaseAudioContext): AudioBufferSourceNode {
    return this.ring(ctx, 'squeal', LOOPS.squeal.long);
  }

  /**
   * Sounds a horn, for `long` seconds or as long as it was held when it was recorded, and says how long that is.
   * Nought if there is no recording of it. `size` is 0 for a small car up to 1 for a big one.
   */
  horn(ctx: BaseAudioContext, out: AudioNode, id: HornId, size: number, loud: number, long = 9): number {
    const big = size > 0.45;
    const name = id === 'plain' ? (big ? 'truck' : 'fiesta') : HORN[id];
    if (!name) return 0;
    const n = this.source(ctx, name);
    // Smaller cars have higher horns.
    const rate = id === 'plain' ? (big ? 1.12 - 0.25 * size : 1.1 - 0.4 * size) : 1;
    const end = Math.min(long, n.buffer!.duration / rate);
    const g = ctx.createGain();
    const t = ctx.currentTime;
    n.playbackRate.value = rate;
    loud *= LOUDER[name] ?? 1;
    g.gain.setValueAtTime(loud, t);
    g.gain.setValueAtTime(loud, t + Math.max(0, end - 0.05));
    g.gain.linearRampToValueAtTime(0, t + end);
    n.connect(g).connect(out);
    n.start(t);
    n.stop(t + end + 0.01);
    return end;
  }
}
