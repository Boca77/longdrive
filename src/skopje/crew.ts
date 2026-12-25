/** Hands out squares of the city to the helpers, the most urgent first, for as long as one drives. */
import type { Hire } from '../build/hire';
import type { Makes, Message, Order, Reply, Shop, Task } from './work';

interface Job {
  id: number;
  task: Task;
  order: () => Promise<Makes[Task]['order']>;
  done: (made: Makes[Task]['made']) => void;
  failed: (error: unknown) => void;
}

export class Crew {
  private hands: { worker: Worker; job: Job | null }[] = [];
  private count = 0;

  constructor(
    helpers: readonly Hire[],
    city: Uint8Array,
    /** Does the work where there is nobody to help. */
    private readonly shop: () => Shop,
  ) {
    for (const { worker, lost } of helpers) {
      if (lost) continue;
      const hand: (typeof this.hands)[number] = { worker, job: null };
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        const { job } = hand;
        if (job?.id !== data.id) return;
        hand.job = null;
        if ('made' in data) job.done(data.made);
        else job.failed(new Error(data.failed));
      };
      const leave = (event: Event): void => {
        event.preventDefault();
        console.warn('A helper has left:', event instanceof ErrorEvent ? event.message : event.type);
        worker.terminate();
        this.hands = this.hands.filter((h) => h !== hand);
        hand.job?.failed(new Error('left'));
      };
      worker.onerror = leave;
      worker.onmessageerror = leave;
      this.hands.push(hand);
      worker.postMessage({ say: 'city', bytes: city } satisfies Message);
    }
  }

  /** Whether there is nobody to help. */
  get alone(): boolean {
    return !this.hands.length;
  }

  /** How many more jobs could be begun at once. */
  get free(): number {
    return this.hands.length ? this.hands.filter((h) => !h.job).length : 1;
  }

  /** Begins a job. There has to be somebody free. */
  async ask<T extends Task>(task: T, order: () => Promise<Makes[T]['order']>): Promise<Makes[T]['made']> {
    const hand = this.hands.find((h) => !h.job);
    if (!hand) return this.shop().do(task, await order());
    return new Promise((done, failed) => {
      const job: Job = { id: this.count++, task, order, done: done as Job['done'], failed };
      hand.job = job;
      order().then(
        (o) => hand.worker.postMessage({ say: 'do', id: job.id, task, order: o as Order } satisfies Message),
        (error: unknown) => {
          hand.job = null;
          failed(error as Error);
        },
      );
    });
  }
}
