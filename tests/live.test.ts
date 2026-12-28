import { describe, expect, it } from 'vitest';
import { defaults, sanitise } from '../src/game/settings';
import { LiveRadio, type LiveState, PATIENCE, type Player } from '../src/radio/live';
import { STATIONS } from '../src/radio/score';
import { LIVE, LIVE_IDS, liveStation, REGIONS } from '../src/radio/stations';

describe('the list of real stations', () => {
  it('has each of them once, and none mixed up with those of the game', () => {
    const ids: string[] = [...LIVE_IDS, ...STATIONS, 'off'];
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(LIVE.map((s) => s.url)).size).toBe(LIVE.length);
    for (const id of LIVE_IDS) expect(liveStation(id).id).toBe(id);
  });

  it('gives each a name, a city, a region and a secure address without secrets', () => {
    for (const s of LIVE) {
      expect(s.name).not.toBe('');
      expect(s.city).not.toBe('');
      expect(Object.keys(REGIONS)).toContain(s.region);
      const url = new URL(s.url);
      expect(url.protocol, s.id).toBe('https:');
      expect(url.username + url.password).toBe('');
      expect(s.url, s.id).not.toMatch(/token|m3u|\.pls|radio-browser/i);
    }
  });

  it('has something in every region, one after another on the dial', () => {
    const order = LIVE.map((s) => s.region).filter((r, i, all) => r !== all[i - 1]);
    expect(order).toEqual(Object.keys(REGIONS));
  });
});

describe('what is remembered', () => {
  it('keeps the station, but never comes on by itself', () => {
    const s = sanitise({ live: 'kexp', onAir: true }, defaults());
    expect(s.live).toBe('kexp');
    expect(s.onAir).toBe(false);
    expect(sanitise({ live: 'gone' }, defaults()).live).toBe(defaults().live);
    expect(defaults().onAir).toBe(false);
  });
});

/** Stands in for the browser's player: it only does what it is told. */
class Fake {
  src = '';
  volume = 1;
  muted = false;
  paused = true;
  ended = false;
  currentTime = 0;
  /** Every address it was sent to. */
  asked: string[] = [];
  refuse: string | null = null;
  private readonly on: Record<string, () => void> = {};

  play(): Promise<void> {
    this.asked.push(this.src);
    this.currentTime = 0;
    this.paused = false;
    if (!this.refuse) return Promise.resolve();
    return Promise.reject(Object.assign(new Error(), { name: this.refuse }));
  }
  pause(): void {
    this.paused = true;
    this.fire('pause');
  }
  load(): void {
    this.currentTime = 0;
  }
  removeAttribute(): void {
    this.src = '';
  }
  addEventListener(type: string, then: () => void): void {
    this.on[type] = then;
  }
  fire(type: string): void {
    this.on[type]?.();
  }
}

function setUp(level = 0.5) {
  const fake = new Fake();
  const seen: LiveState[] = [];
  let made = 0;
  const radio = new LiveRadio(
    () => {
      made++;
      return fake as unknown as Player;
    },
    (s) => seen.push(s),
  );
  /** Lets time go by, with sound coming in or not. */
  const run = (seconds: number, sound: boolean, loud = level): void => {
    for (let t = 0; t < seconds; t += 0.1) {
      if (sound && fake.src) fake.currentTime += 0.1;
      radio.update(0.1, loud);
    }
  };
  radio.update(0, level);
  return { fake, seen, radio, run, made: () => made };
}
const A = 'https://a.test/a';
const B = 'https://b.test/b';
const C = 'https://c.test/c';

describe('the live radio', () => {
  it('makes no player and asks nobody before it is turned on', () => {
    const { run, made, seen } = setUp();
    run(20, true);
    expect(made()).toBe(0);
    expect(seen).toEqual([]);
  });

  it('connects at once, says when it plays, and hangs up when turned off', () => {
    const { fake, radio, run, seen } = setUp();
    radio.tune(A);
    expect(fake.asked).toEqual([A]);
    run(1, true);
    expect(seen).toEqual(['connecting', 'playing']);
    expect(fake.volume).toBeCloseTo(0.5);
    radio.tune(null);
    expect(fake.src).toBe('');
    expect(fake.paused).toBe(true);
    expect(seen.at(-1)).toBe('off');
  });

  it('calls only the last of the stations the dial is turned past', () => {
    const { fake, radio, run } = setUp();
    radio.tune(A);
    run(1, true);
    radio.tune(B);
    expect(fake.src).toBe('');
    run(0.2, true);
    radio.tune(C);
    run(1, true);
    expect(fake.asked).toEqual([A, C]);
    expect(radio.state).toBe('playing');
  });

  it('gives up on a station that never comes, and lets another be picked', () => {
    const { fake, radio, run } = setUp();
    radio.tune(A);
    run(PATIENCE - 1, false);
    expect(radio.state).toBe('connecting');
    run(2, false);
    expect(radio.state).toBe('failed');
    expect(fake.src).toBe('');
    run(30, true);
    expect(fake.asked).toEqual([A]);
    radio.tune(B);
    run(1, true);
    expect(radio.state).toBe('playing');
  });

  it('says so when a server refuses, by event or by promise', async () => {
    const one = setUp();
    one.radio.tune(A);
    one.fake.fire('error');
    expect(one.radio.state).toBe('failed');
    const two = setUp();
    two.fake.refuse = 'NotSupportedError';
    two.radio.tune(A);
    await Promise.resolve();
    await Promise.resolve();
    expect(two.radio.state).toBe('failed');
    two.fake.refuse = null;
    expect(two.radio.retry()).toBe(true);
    two.run(1, true);
    expect(two.radio.state).toBe('playing');
    expect(two.radio.retry()).toBe(false);
  });

  it('ignores what a station left behind has to say', async () => {
    const { fake, radio, run } = setUp();
    fake.refuse = 'AbortError';
    radio.tune(A);
    radio.tune(B);
    fake.refuse = null;
    await Promise.resolve();
    await Promise.resolve();
    expect(radio.state).toBe('connecting');
    run(1, true);
    expect(radio.state).toBe('playing');
  });

  it('waits for a tap where the browser wants one', async () => {
    const { fake, radio, run } = setUp();
    fake.refuse = 'NotAllowedError';
    radio.tune(A);
    await Promise.resolve();
    await Promise.resolve();
    expect(radio.state).toBe('blocked');
    run(5, true);
    expect(fake.asked).toHaveLength(1);
    fake.refuse = null;
    radio.nudge();
    run(1, true);
    expect(radio.state).toBe('playing');
  });

  it('notices a stall, and tries a station that had been fine once more', () => {
    const { fake, radio, run } = setUp();
    radio.tune(A);
    run(15, true);
    run(3, false);
    expect(radio.state).toBe('connecting');
    run(1, true);
    expect(radio.state).toBe('playing');
    fake.fire('ended');
    expect(radio.state).toBe('connecting');
    run(3, false);
    expect(fake.asked).toEqual([A, A]);
    run(PATIENCE, false);
    expect(radio.state).toBe('failed');
  });

  it('fetches nothing while nobody can hear it', () => {
    const { fake, radio, run } = setUp();
    radio.tune(A);
    run(1, true);
    run(2, true, 0);
    expect(fake.muted).toBe(true);
    expect(fake.src).toBe(A);
    run(4, true, 0);
    expect(fake.src).toBe('');
    expect(radio.state).toBe('silent');
    radio.tune(B);
    run(5, true, 0);
    expect(fake.asked).toEqual([A]);
    run(1, true);
    expect(fake.asked).toEqual([A, B]);
    expect(fake.muted).toBe(false);
    // Out of sight and back again.
    radio.rest();
    expect(fake.src).toBe('');
    run(1, true);
    expect(radio.state).toBe('playing');
  });

  it('stays paused when paused from outside', () => {
    const { fake, radio, run } = setUp();
    radio.tune(A);
    run(1, true);
    fake.pause();
    run(5, true);
    expect(radio.state).toBe('paused');
    expect(fake.src).toBe('');
    expect(radio.retry()).toBe(true);
    run(1, true);
    expect(radio.state).toBe('playing');
  });
});
