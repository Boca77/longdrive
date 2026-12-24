/** Shares the building of the world out among as many threads as the machine can spare. */
import type { Hire } from './hire';
import { type Message, type Order, perform, type Place, type Reply, type Task, type Yield } from './jobs';

interface Job {
  id: number;
  task: Task;
  order: Order<Task>;
  /** Not needed before the game can start. */
  later: boolean;
  done: (made: Yield<Task>) => void;
  failed: (error: unknown) => void;
}

interface Hand {
  worker: Worker;
  /** What it has been given and not yet brought back. */
  busy: Map<number, Job>;
}

/** Lets the browser paint, and bring in what the helpers have made. */
export const breathe = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/**
 * A few helpers and the main thread, working off one list of jobs.
 *
 * Where there can be no helpers, or one breaks down, the main thread does it all: it takes longer,
 * but the same world comes of it.
 */
export class Crew {
  private hands: Hand[] = [];
  private readonly list: Job[] = [];
  private count = 0;
  /** Wakes up whoever waits for news. */
  private news: (() => void) | null = null;
  /** Jobs that a helper is given ahead, so as not to run out while the main thread is busy. */
  ahead = 2;

  constructor(helpers: readonly Hire[]) {
    for (const { worker, lost } of helpers) if (!lost) this.welcome(worker);
  }

  private welcome(worker: Worker): void {
    const hand: Hand = { worker, busy: new Map() };
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      const job = hand.busy.get(data.id);
      if (!job) return;
      hand.busy.delete(data.id);
      if ('made' in data) job.done(data.made);
      else {
        // The main thread will see for itself what is wrong with it.
        console.warn(`A helper could not do the ${job.task}:`, data.failed);
        this.list.unshift(job);
      }
      this.share();
      this.news?.();
    };
    const leave = (event: Event): void => {
      event.preventDefault();
      console.warn('A helper has left:', event instanceof ErrorEvent ? event.message : event.type);
      worker.terminate();
      this.hands = this.hands.filter((h) => h !== hand);
      this.list.unshift(...hand.busy.values());
      hand.busy.clear();
      this.share();
      this.news?.();
    };
    worker.onerror = leave;
    worker.onmessageerror = leave;
    this.hands.push(hand);
  }

  /** Tells every helper something they need to know for what comes next. */
  tell(message: Message): void {
    for (const { worker } of this.hands) worker.postMessage(message);
  }

  /** Whether there is nobody but the main thread. */
  get alone(): boolean {
    return !this.hands.length;
  }

  /** Puts a job at the end of the list. Whoever waits for it has to `help` too. */
  ask<T extends Task>(task: T, order: Order<T>, later = false): Promise<Yield<T>> {
    return new Promise((done, failed) => {
      this.list.push({ id: this.count++, task, order, later, done: done as Job['done'], failed });
      this.share();
    });
  }

  private share(): void {
    for (let n = 0; n < this.ahead; n++) {
      for (const { worker, busy } of this.hands) {
        if (busy.size > n) continue;
        const job = this.list.shift();
        if (!job) return;
        busy.set(job.id, job);
        const { id, task, order } = job;
        worker.postMessage({ say: 'do', id, task, order } satisfies Message);
      }
    }
  }

  /**
   * Waits for something that comes of the jobs on the list, and lends a hand until it is there: with
   * those that cannot wait, or, if there is nobody else, with any.
   */
  async help<T>(place: Place, goal: Promise<T>, progress?: () => void): Promise<T> {
    let over = false;
    const end = (): void => {
      over = true;
      this.news?.();
    };
    goal.then(end, end);
    for (;;) {
      progress?.();
      await breathe();
      if (over) return goal;
      const [next] = this.list;
      if (next && (!next.later || this.alone)) {
        this.list.shift();
        try {
          next.done(perform(place, next.task, next.order));
        } catch (error) {
          next.failed(error);
        }
      } else {
        await new Promise<void>((r) => (this.news = r));
        this.news = null;
      }
    }
  }

  /** Lets everybody go, and all the memory they took up with them. */
  dismiss(): void {
    for (const { worker } of this.hands) worker.terminate();
    this.hands = [];
  }
}
