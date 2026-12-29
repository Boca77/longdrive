/** Has the models of statues made when they are needed, the nearest first, and tells the crowd about them. */
import type { TierSpec } from '../game/quality';
import { type Bare, dress } from '../render/bake';
import { castMaterial } from '../render/cast';
import { handOver } from '../render/lod';
import type { Crowd } from './crowd';
import type { Batch, CastKind } from './plant';

/** Metres from which a statue as large as life is shown in less detail, by level. */
const LEVELS = [10, 32, 420] as const;

/** What to model: a rough one in two levels of detail for a start, or one to stand right in front of. */
export interface Mould {
  name: string;
  fine: boolean;
}

type Model = ReturnType<typeof dress>;
interface Known {
  /** Of every size that it stands about in. */
  kinds: Set<CastKind>;
  rough?: Model[];
  fine?: Model[];
  /** What has been asked for. */
  asked: { rough?: true; fine?: true };
}

/** Has statues cast, each kind once, and hands them to the crowd. */
export class Foundry {
  private readonly material = castMaterial();
  private readonly known = new Map<string, Known>();
  private near = 1;
  private shadow = 60;

  constructor(private readonly crowd: Crowd) {}

  /** Makes a note of what is about to be put up. */
  expect(batches: readonly Batch[]): void {
    for (const { kind } of batches) {
      const name = nameOf(kind);
      let k = this.known.get(name);
      if (!k) this.known.set(name, (k = { kinds: new Set(), asked: {} }));
      if (k.kinds.has(kind as CastKind)) continue;
      k.kinds.add(kind as CastKind);
      this.show(k, kind as CastKind);
    }
  }

  /** What is missing most for somebody who stands there. It counts as asked for from then on. */
  next(x: number, z: number): Mould | null {
    let [best, least]: [Mould | null, number] = [null, Infinity];
    for (const [name, k] of this.known) {
      if (k.asked.rough && k.asked.fine) continue;
      let d = Infinity;
      // Seen from ten metres, one of ten metres is like one of a metre from one.
      for (const kind of k.kinds) d = Math.min(d, this.crowd.nearest(kind, x, z) / sizeOf(kind));
      const fine = !!k.asked.rough;
      if (d === Infinity || (fine && d > LEVELS[0] * this.near * 1.8)) continue;
      // Those that can be seen at all come before the details of those that are close.
      const rank = fine ? d * 4 + 20 : d;
      if (rank < least) [best, least] = [{ name, fine }, rank];
    }
    if (best) this.known.get(best.name)!.asked[best.fine ? 'fine' : 'rough'] = true;
    return best;
  }

  arrive({ name, fine }: Mould, levels: readonly Bare[]): void {
    const k = this.known.get(name)!;
    k[fine ? 'fine' : 'rough'] = levels.map((b) => handOver(dress(b)));
    for (const kind of k.kinds) this.show(k, kind);
  }

  setTier(t: TierSpec): void {
    this.near = Math.min(1.2, t.propDistance / 110);
    this.shadow = t.smallShadows * 1.5;
    for (const k of this.known.values()) for (const kind of k.kinds) this.limit(k, kind);
  }

  private show(k: Known, kind: CastKind): void {
    const models = k.rough ? [...(k.fine ?? []), ...k.rough] : [];
    this.crowd.define(
      kind,
      models.map((geometry) => ({ models: [{ geometry, material: this.material }], casts: true })),
      true,
    );
    this.limit(k, kind);
  }

  private limit(k: Known, kind: CastKind): void {
    const size = sizeOf(kind);
    const limits = LEVELS.map((d, i) => d * size * (i < 2 ? this.near : Math.max(0.5, this.near)));
    this.crowd.setLimits(kind, k.fine ? limits : limits.slice(1), this.shadow * Math.max(1, size));
  }
}

const nameOf = (kind: string): string => kind.slice(5, kind.lastIndexOf('@'));
const sizeOf = (kind: string): number => 2 ** Number(kind.slice(kind.lastIndexOf('@') + 1));
