import { describe, expect, it } from 'vitest';
import { type Guest, Hub, type Wire } from '../netlify/server/hub';
import { Echo } from '../src/net/echo';
import {
  BYE,
  CODE_LENGTH,
  MOST,
  PATH,
  readCode,
  readName,
  type Report,
  REPORT_LENGTH,
  type ToPlayer,
  VERSION,
} from '../src/net/protocol';
import { config } from '../netlify/server/index';

class Phone implements Wire {
  heard: ToPlayer[] = [];
  closed: number | null = null;
  backlog = 0;
  send(text: string): void {
    this.heard.push(JSON.parse(text) as ToPlayer);
  }
  close(code: number): void {
    this.closed = code;
  }
  take<K extends ToPlayer['kind']>(kind: K): Extract<ToPlayer, { kind: K }>[] {
    const found = this.heard.filter((m) => m.kind === kind) as Extract<ToPlayer, { kind: K }>[];
    this.heard = this.heard.filter((m) => m.kind !== kind);
    return found;
  }
}

const sky = { time: 'sunset', weather: 'rain' };
const look = (name: string): object => ({ name, car: 'toro', paint: 'plum' });
const at = (doing = 0): Report => [5, 1, 2, 3, 0, 0, 0, 4, 0, 0, doing];

function call(hub: Hub, name: string, more: object = {}, now = 0): { phone: Phone; guest: Guest } {
  const phone = new Phone();
  const guest = hub.enter(phone, now);
  const hello = { kind: 'hello', version: VERSION, code: null, make: true, look: look(name), sky };
  hub.hear(guest, JSON.stringify({ ...hello, ...more }), now);
  return { phone, guest };
}

describe('the meeting place', () => {
  it('starts a drive, lets others in by its code and tells everybody', () => {
    const hub = new Hub();
    const ana = call(hub, 'Ana');
    const [hi] = ana.phone.take('welcome');
    expect(readCode(hi!.code)).toBe(hi!.code);
    expect(hi!.players).toEqual([]);

    const other = { time: 'night', weather: 'snow' };
    const boris = call(hub, 'Boris', { code: hi!.code.toLowerCase(), make: false, sky: other });
    const [welcome] = boris.phone.take('welcome');
    expect(welcome!.players.map((p) => p.look.name)).toEqual(['Ana']);
    // Whoever comes later finds the weather as it is.
    expect(welcome!.sky).toEqual(sky);
    expect(ana.phone.take('player')[0]!.player).toEqual({ id: welcome!.you, look: look('Boris') });

    hub.hear(boris.guest, JSON.stringify({ kind: 'at', at: at() }), 10);
    expect(ana.phone.take('at')).toEqual([{ kind: 'at', id: welcome!.you, at: at() }]);
    expect(boris.phone.take('at')).toEqual([]);

    hub.hear(ana.guest, JSON.stringify({ kind: 'sky', sky: other }), 20);
    expect(boris.phone.take('sky')[0]!.sky).toEqual(other);

    hub.leave(boris.guest);
    expect(ana.phone.take('left')).toEqual([{ kind: 'left', id: welcome!.you }]);
    hub.leave(ana.guest);
    expect(hub.busy).toBe(false);
  });

  it('keeps drives apart', () => {
    const hub = new Hub();
    const [a, b] = [call(hub, 'Ana'), call(hub, 'Boris')];
    b.phone.heard = [];
    hub.hear(a.guest, JSON.stringify({ kind: 'at', at: at() }), 1);
    expect(b.phone.heard).toEqual([]);
  });

  it('turns away wrong codes, but brings back a drive that was cut off', () => {
    const hub = new Hub();
    expect(call(hub, 'Ana', { code: 'BCDF', make: false }).phone.closed).toBe(BYE.unknown);
    const { phone } = call(hub, 'Ana', { code: 'BCDF', make: true });
    expect(phone.take('welcome')[0]!.code).toBe('BCDF');
    expect(call(hub, 'Boris', { version: VERSION + 1 }).phone.closed).toBe(BYE.version);
  });

  it('is full at some point', () => {
    const hub = new Hub();
    const all = Array.from({ length: MOST + 1 }, () => call(hub, 'Ana', { code: 'BCDF' }));
    expect(all.map((c) => c.phone.closed)).toEqual([...Array<null>(MOST).fill(null), BYE.full]);
  });

  it('never passes on nonsense', () => {
    const hub = new Hub();
    const ana = call(hub, 'Ana', { code: 'BCDF' });
    const rude = { name: '  <b>\u202eAna\nof the very long name ', car: '../x', paint: 7 };
    const { guest } = call(hub, '', { code: 'BCDF', look: rude });
    const seen = ana.phone.take('player')[0]!.player.look;
    expect(seen).toEqual({ name: '<b>Ana of the ve', car: '', paint: '' });
    for (const bad of [[], [1, 2], at().map(String), [...at(), 1], null]) {
      hub.hear(guest, JSON.stringify({ kind: 'at', at: bad }), 1);
    }
    expect(ana.phone.take('at')).toEqual([]);
    for (const text of ['{', 'null', '[]', '{"kind":"shout"}', 'x'.repeat(5000), new ArrayBuffer(4)]) {
      const { phone, guest: g } = call(hub, 'Boris', { code: 'CDFG' });
      hub.hear(g, text, 1);
      expect(phone.closed, String(text).slice(0, 20)).toBe(BYE.noise);
    }
  });

  it('puts up with a game, but not with a flood', () => {
    const hub = new Hub();
    const { phone, guest } = call(hub, 'Ana');
    const say = (now: number): void => hub.hear(guest, JSON.stringify({ kind: 'at', at: at() }), now);
    for (let t = 0; t < 60_000; t += 1000 / 16) say(t);
    expect(phone.closed).toBeNull();
    for (let i = 0; i < 200; i++) say(60_000);
    expect(phone.closed).toBe(BYE.noise);
  });

  it('sees off those who never say hello or stay parked, and nobody who drives', () => {
    const hub = new Hub();
    const silent = new Phone();
    hub.enter(silent, 0);
    const parked = call(hub, 'Ana');
    const driving = call(hub, 'Boris');
    for (let t = 0; t <= 16 * 60_000; t += 5000) {
      hub.hear(parked.guest, JSON.stringify({ kind: 'at', at: at(8) }), t);
      hub.hear(driving.guest, JSON.stringify({ kind: 'at', at: at() }), t);
      hub.sweep(t);
    }
    expect([silent.closed, parked.phone.closed, driving.phone.closed]).toEqual([BYE.idle, BYE.idle, null]);
  });

  it('spares a slow line old positions, but no news', () => {
    const hub = new Hub();
    const slow = call(hub, 'Ana', { code: 'BCDF' });
    const { guest } = call(hub, 'Boris', { code: 'BCDF' });
    slow.phone.backlog = 1e6;
    hub.hear(guest, JSON.stringify({ kind: 'at', at: at() }), 1);
    hub.leave(guest);
    expect(slow.phone.take('at')).toEqual([]);
    expect(slow.phone.take('left')).toHaveLength(1);
  });

  it('is found by the game, on a single instance', () => {
    expect(config.path).toBe(PATH);
    expect(config.scale).toEqual({ max: 1 });
  });
});

describe('codes and names', () => {
  it('reads codes the way people write them', () => {
    expect(readCode(' bcd-f ')).toBe('BCDF');
    for (const bad of ['', 'BCD', 'BCDFG', 'BCDA', 'BC1F']) expect(readCode(bad)).toBeNull();
    expect(CODE_LENGTH).toBe(4);
  });

  it('keeps names short and plain', () => {
    expect(readName('  Боби  Р ')).toBe('Боби Р');
    expect(readName(5)).toBe('');
    expect(readName('x'.repeat(50))).toHaveLength(16);
  });
});

describe('a car seen from afar', () => {
  /** A car on a circle of 60 m at 25 m/s, by its own clock. */
  const drive = (t: number): Report => {
    const a = (t / 1000) * (25 / 60);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return [t, 60 * c, 0, 60 * s, a + Math.PI / 2, 0, 0, -25 * s, 25 * c, 0.1, 0];
  };

  it('moves smoothly though its reports come unevenly', () => {
    expect(drive(0)).toHaveLength(REPORT_LENGTH);
    const echo = new Echo();
    // Their clock is far from ours, and every report takes 40 to 100 ms.
    const post = Array.from({ length: 150 }, (_, i) => {
      const t = i * 66.7;
      return { due: t + 5e6 + 40 + ((i * 37) % 61), r: drive(t) };
    }).sort((p, q) => p.due - q.due);
    let last: { x: number; z: number } | null = null;
    for (let now = 5e6 + 200; now < 5e6 + 9000; now += 1000 / 60) {
      while (post[0] && post[0].due <= now) {
        const { r, due } = post.shift()!;
        echo.hear(r, due);
      }
      const m = echo.at(now)!;
      if (now > 5e6 + 1500) {
        // On the circle, and at an even pace.
        expect(Math.abs(Math.hypot(m.x, m.z) - 60)).toBeLessThan(0.1);
        const step = Math.hypot(m.x - last!.x, m.z - last!.z) * 60;
        expect(step).toBeGreaterThan(22);
        expect(step).toBeLessThan(28);
      }
      last = m;
    }
  });

  it('rolls on briefly when nothing is heard, then stops', () => {
    const echo = new Echo();
    echo.hear([0, 0, 0, 0, 0, 0, 0, 20, 0, 0, 0], 50);
    expect(echo.at(50 + 120 + 200)!.x).toBeCloseTo(4, 5);
    const late = echo.at(9000)!;
    expect([late.x, late.vx]).toEqual([5, 0]);
    expect(echo.fresh(500)).toBe(true);
    expect(echo.fresh(9000)).toBe(false);
  });

  it('is not dragged across the map when it is put down elsewhere', () => {
    const echo = new Echo();
    echo.hear([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0);
    echo.hear([66, 900, 0, 0, 0, 0, 0, 0, 0, 0, 0], 66);
    expect(echo.at(120 + 40)!.x).toBe(0);
    expect(echo.at(120 + 70)!.x).toBe(900);
  });

  it('starts over when their clock does', () => {
    const echo = new Echo();
    echo.hear([80_000, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0], 100_000);
    echo.hear([10, 7, 0, 0, 0, 0, 0, 0, 0, 0, 0], 101_000);
    expect(echo.at(101_200)!.x).toBe(7);
  });
});
