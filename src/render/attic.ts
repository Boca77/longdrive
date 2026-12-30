/**
 * Where the fine detail of streets far away is kept: squeezed to about a quarter, until somebody comes near.
 *
 * Unpacked, all of it takes half a gigabyte, more than some phones let a page have.
 */
import type { BufferAttribute, BufferGeometry } from 'three';
import { type Answer, type Kind, kindOf, type Numbers, type Order } from './squeeze';

/** Metres before something is needed at which it is unpacked, and past that at which it is put away again. */
export const FETCH = 160;
export const STORE = 260;
/** How many are on their way there at once. */
const HANDS = 8;

type Wish = Order extends infer O ? (O extends Order ? Omit<O, 'id'> : never) : never;

class Attic {
  private readonly worker: Worker;
  private readonly asked = new Map<number, (a: Answer) => void>();
  private queue: { size: number; job: () => Promise<void> | undefined }[] = [];
  private sorted = true;
  private busy = 0;
  private next = 0;
  /** Nothing is handed over before it has said that it is there. */
  private ready = false;

  constructor() {
    this.worker = new Worker(new URL('./attic.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (data.id < 0) {
        this.ready = true;
        this.work();
        return;
      }
      this.asked.get(data.id)?.(data);
      this.asked.delete(data.id);
    };
  }

  ask(wish: Wish, move: Transferable[]): Promise<Answer> {
    const id = this.next++;
    return new Promise((done) => {
      this.asked.set(id, done);
      this.worker.postMessage({ ...wish, id }, move);
    });
  }

  /** Putting away can wait, and is done a few at a time, so that fetching never has to. The largest go first. */
  later(size: number, job: () => Promise<void> | undefined): void {
    this.queue.push({ size, job });
    this.sorted = false;
    this.work();
  }

  private work(): void {
    if (!this.ready || this.busy >= HANDS) return;
    if (!this.sorted) this.queue.sort((a, b) => a.size - b.size);
    this.sorted = true;
    while (this.busy < HANDS && this.queue.length) {
      const done = this.queue.pop()!.job();
      if (!done) continue;
      this.busy++;
      void done.finally(() => {
        this.busy--;
        this.work();
      });
    }
  }
}

let attic: Attic | null | undefined;
/** There is none where nothing can be squeezed, and everything stays as it is. */
function open(): Attic | null {
  if (attic === undefined) {
    try {
      attic = typeof Worker === 'undefined' || typeof CompressionStream === 'undefined' ? null : new Attic();
    } catch {
      attic = null;
    }
  }
  return attic;
}

/** The numbers of one geometry that never changes, wherever they are at the moment. */
export class Stored {
  /**
   * `out`: they are here, or with the graphics card. `going` and `coming`: on the way. `in`: only the squeezed copy
   * is there, and it must not be drawn.
   */
  private state: 'out' | 'waiting' | 'going' | 'in' | 'coming' = 'out';
  private packed: ArrayBuffer[] | null = null;
  private kinds: Kind[] = [];
  private hopeless = false;
  private readonly goods: BufferAttribute[];

  constructor(
    private readonly geometry: BufferGeometry,
    /** Called once it can be drawn again, or no longer needs to wait. */
    private readonly changed: () => void,
  ) {
    // What can lose pieces keeps its corners at hand, see `handOver`.
    const index = geometry.userData['pieces'] ? null : geometry.index;
    this.goods = [index, ...(Object.values(geometry.attributes) as BufferAttribute[])].filter(
      (a) => a !== null,
    );
  }

  get usable(): boolean {
    return this.state === 'out' || this.state === 'waiting';
  }

  /** Says how far it is from being needed, in metres; less than nothing if it is needed now. */
  keep(off: number): void {
    if (off > STORE) this.away();
    else if (off < FETCH) this.fetch();
  }

  private away(): void {
    if (this.state !== 'out') return;
    if (this.packed) {
      this.geometry.dispose();
      this.empty();
      this.state = 'in';
      return;
    }
    // The graphics card may have the only copy, and what shares its room with others cannot leave alone.
    const alone = (a: Numbers | null): boolean => !!a && a.byteLength === a.buffer.byteLength;
    if (this.hopeless || !this.goods.every((a) => alone(a.array as Numbers | null))) return;
    const attic = open();
    if (!attic) return;
    this.state = 'waiting';
    const size = this.goods.reduce((n, a) => n + a.array.byteLength, 0);
    attic.later(size, () => {
      // Somebody came by meanwhile.
      if (this.state !== 'waiting') return undefined;
      const raw = this.goods.map((a) => a.array as Numbers | null);
      if (raw.some((a) => !a)) {
        this.state = 'out';
        return undefined;
      }
      return this.pack(attic, raw as Numbers[]);
    });
  }

  private async pack(attic: Attic, raw: Numbers[]): Promise<void> {
    this.state = 'going';
    this.kinds = raw.map(kindOf);
    this.empty();
    const answer = await attic.ask({ raw }, [...new Set(raw.map((a) => a.buffer as ArrayBuffer))]);
    if ('packed' in answer) {
      this.packed = answer.packed;
      this.state = 'in';
    } else if ('raw' in answer) {
      this.hopeless = true;
      this.fill(answer.raw);
    }
    this.changed();
  }

  private fetch(): void {
    if (this.state === 'waiting') this.state = 'out';
    if (this.state !== 'in') return;
    this.state = 'coming';
    void open()!
      .ask({ packed: this.packed!, kinds: this.kinds }, [])
      .then((answer) => {
        if ('raw' in answer) this.fill(answer.raw);
        else this.state = 'in';
        this.changed();
      });
  }

  private empty(): void {
    for (const a of this.goods) (a as { array: Numbers | null }).array = null;
  }

  private fill(raw: Numbers[]): void {
    this.goods.forEach((a, i) => (a.array = raw[i]!));
    this.state = 'out';
  }
}
