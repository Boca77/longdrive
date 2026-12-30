/** A race against other people: how far each of them has got, by what their games say. */
import type { Foe, Race } from './race';
import { LINE, type Track } from './track';

/** One of the others, and where on the track they are. */
export class Opponent implements Foe {
  s = LINE - 10;
  /** The gate they go through next, by their own word. */
  next = 0;
  time: number | null = null;
  /** Has left, and is not coming back. */
  out = false;

  constructor(
    readonly id: number,
    readonly name: string,
  ) {}

  /** Finds them on the track, between the last gate they went through and the next. */
  follow(track: Track, x: number, z: number): void {
    const { gates } = track;
    const from = this.next ? gates[this.next - 1]!.s : 0;
    const to = gates[this.next]?.s ?? track.finish;
    const so = Math.max(from, this.s);
    const near = track.locate(x, z, Math.max(from - 20, so - 60), Math.min(to + 20, so + 160));
    if (Math.abs(near.lat) < 60) this.s = Math.max(from, Math.min(to - 0.1, near.s));
    else this.s = Math.max(from, this.s);
  }
}

/** A line of the results. */
export interface Standing {
  place: number;
  name: string;
  time: number | null;
  you: boolean;
  out: boolean;
}

export class Versus {
  readonly foes: Opponent[];
  /** When it was driven off, once it has been, by this computer's clock. */
  since: number | null = null;

  /** `ids` are all who take part, in the order they line up. */
  constructor(
    readonly race: string,
    readonly ids: readonly number[],
    readonly own: number,
    nameOf: (id: number) => string,
  ) {
    this.foes = ids.filter((id) => id !== own).map((id) => new Opponent(id, nameOf(id)));
  }

  /** Where in the line-up the player waits. */
  get slot(): number {
    return Math.max(0, this.ids.indexOf(this.own));
  }

  foe(id: number): Opponent | undefined {
    return this.foes.find((f) => f.id === id);
  }

  /** Everybody has left who is not through. */
  get alone(): boolean {
    return this.foes.every((f) => f.out);
  }

  /** Those who are through by their times, then the rest by how far they have got, then those who left. */
  standings(race: Pick<Race, 's' | 'result'>, own: string): Standing[] {
    const all = [
      { name: own, s: race.s, time: race.result?.time ?? null, you: true, out: false },
      ...this.foes.map((f) => ({
        name: f.name,
        s: f.s,
        time: f.time,
        you: false,
        out: f.out && f.time === null,
      })),
    ];
    all.sort(
      (a, b) =>
        Number(a.out) - Number(b.out) || (a.time ?? Infinity) - (b.time ?? Infinity) || b.s - a.s || 0,
    );
    return all.map(({ name, time, you, out }, i) => ({ place: i + 1, name, time, you, out }));
  }
}
