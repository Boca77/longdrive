/**
 * Plays real stations over the internet with a plain audio element. Nothing is asked of any station before
 * the driver turns it on, and the connection is dropped, not merely muted, when it is off or unheard.
 */

export type LiveState =
  | 'off'
  | 'connecting'
  | 'playing'
  /** The browser wants a tap or a key first. */
  | 'blocked'
  /** Somebody stopped it from outside, as with the keys on a headset. */
  | 'paused'
  /** Nobody can hear it, so it is not fetched. */
  | 'silent'
  | 'failed';

/** What of an audio element is used here, so that the tests can bring their own. */
export type Player = Pick<
  HTMLAudioElement,
  | 'src'
  | 'volume'
  | 'muted'
  | 'paused'
  | 'ended'
  | 'currentTime'
  | 'play'
  | 'pause'
  | 'load'
  | 'removeAttribute'
  | 'addEventListener'
>;

/** Seconds a station may take to be heard, or to come back once it stops. */
export const PATIENCE = 12;
/** Seconds without sound before it counts as stuck. */
const HICCUP = 1.5;
/** Turning the dial past stations should not call each of them. */
const SETTLE = 0.5;
/** Seconds of silence before the stream is let go. */
const HUSHED = 4;
/** What has played for this long gets a second try when it breaks off. */
const PROVEN = 10;

export class LiveRadio {
  state: LiveState = 'off';
  /** The address that is tuned in. */
  private url: string | null = null;
  private player: Player | null = null;
  /** Whether the player has an address, and so perhaps a connection. */
  private open = false;
  /** Counts the connections, as answers may come after the dial has moved on. */
  private turn = 0;
  private clock = 0;
  /** When to connect. */
  private due: number | null = null;
  /** When sound was last seen to move on, and where it was then. */
  private moved = 0;
  private at = 0;
  private playedFor = 0;
  private quietSince: number | null = null;
  private level = 0;

  constructor(
    private readonly make: () => Player,
    private readonly onChange: (state: LiveState) => void,
  ) {}

  /** Tunes to an address, or off. To be called within the tap or key itself, or it may be blocked. */
  tune(url: string | null): void {
    if (url === this.url) return;
    const fresh = this.url === null;
    this.url = url;
    this.playedFor = 0;
    this.quietSince = null;
    this.drop();
    if (url === null) return this.become('off');
    // Another station begins anew, even if it is no further than the last one was.
    this.state = 'off';
    if (this.level <= 0) return this.become('silent');
    this.become('connecting');
    if (fresh) this.connect();
    else this.wait(SETTLE);
  }

  /** Lets the stream go without forgetting the station, for when the page is out of sight. */
  rest(): void {
    if (this.url === null || this.state === 'failed' || this.state === 'paused') return;
    this.drop();
    this.become('silent');
  }

  /** A tap or a key: what the browser held back may now play. */
  nudge(): void {
    if (this.state === 'blocked') this.connect();
  }

  /** Tries a station that has gone quiet once more. Returns whether there was one. */
  retry(): boolean {
    if (this.state !== 'failed' && this.state !== 'paused' && this.state !== 'blocked') return false;
    this.connect();
    return true;
  }

  /** Follows the volume and watches the stream. */
  update(dt: number, level: number): void {
    this.clock += dt;
    if (level !== this.level) this.loudness(level);
    if (this.url === null || this.state === 'failed' || this.state === 'paused') return;
    if (level > 0) {
      this.quietSince = null;
      if (this.state === 'silent') {
        this.become('connecting');
        this.connect();
        return;
      }
    } else {
      this.quietSince ??= this.clock;
      if (this.clock - this.quietSince > HUSHED) return this.rest();
    }
    if (this.due !== null) {
      if (this.clock >= this.due) this.connect();
      return;
    }
    if (this.open && (this.state === 'connecting' || this.state === 'playing')) this.watch(dt);
  }

  /** The only sure sign of sound: that it moves on. */
  private watch(dt: number): void {
    const now = this.player!.currentTime;
    if (now !== this.at) {
      this.at = now;
      this.moved = this.clock;
      this.playedFor += dt;
      if (now > 0) this.become('playing');
      return;
    }
    const stuck = this.clock - this.moved;
    if (stuck > PATIENCE) this.fail();
    else if (stuck > HICCUP) this.become('connecting');
  }

  private wait(seconds: number): void {
    this.due = this.clock + seconds;
  }

  private connect(): void {
    const { url } = this;
    if (url === null) return;
    this.drop();
    const turn = ++this.turn;
    const player = (this.player ??= this.equip());
    this.become('connecting');
    this.moved = this.clock;
    this.at = 0;
    this.open = true;
    this.loudness(this.level);
    player.src = url;
    // Failures are told by the `error` event too, but only the promise says that a tap is needed.
    player.play()?.catch((e: unknown) => {
      if (turn !== this.turn || !this.open) return;
      if (e instanceof Error && e.name === 'NotAllowedError') {
        this.drop();
        this.become('blocked');
      } else this.fail();
    });
  }

  private equip(): Player {
    const player = this.make();
    player.addEventListener('error', () => this.open && this.fail());
    player.addEventListener('ended', () => this.open && this.fail());
    player.addEventListener('pause', () => {
      if (!this.open || !player.paused || player.ended || this.state !== 'playing') return;
      this.drop();
      this.become('paused');
    });
    return player;
  }

  /** A stream that was fine a moment ago is worth one more try; the rest are up to the driver. */
  private fail(): void {
    const again = this.playedFor > PROVEN;
    this.playedFor = 0;
    this.drop();
    if (again) {
      this.become('connecting');
      this.wait(1);
    } else this.become('failed');
  }

  /** Hangs up. Without an address the browser stops downloading; a pause alone would not do. */
  private drop(): void {
    this.due = null;
    this.turn++;
    if (!this.open) return;
    this.open = false;
    this.player!.pause();
    this.player!.removeAttribute('src');
    this.player!.load();
  }

  private loudness(level: number): void {
    this.level = level;
    if (!this.player) return;
    this.player.volume = Math.min(1, Math.max(0, level));
    // iPhones keep the volume to their own buttons, but do as they are told here.
    this.player.muted = level <= 0;
  }

  private become(state: LiveState): void {
    if (state === this.state) return;
    this.state = state;
    this.onChange(state);
  }
}
