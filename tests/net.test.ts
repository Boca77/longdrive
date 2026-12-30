import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { type Relay, type RelayOptions, startRelay } from '../server/relay';
import {
  AWAY,
  cleanName,
  FULL,
  type Heard,
  IDLE,
  NOTE,
  type Note,
  OUTDATED,
  readNote,
  understand,
  VERSION,
  writeNote,
} from '../src/net/protocol';
import { Remote } from '../src/net/remote';
import { SKOPJE_COURSES } from '../src/race/courses';
import { Race } from '../src/race/race';
import { Opponent, Versus } from '../src/race/versus';
import { Car, FIXED_DT } from '../src/vehicle/car';
import { coast, flat } from '../src/vehicle/proving';
import { CARS } from '../src/vehicle/specs';

const LOOK = { name: 'Ana', car: 'mulo', paint: 'plum', sticker: 'bolt' } as const;
const note = (over: Partial<Note> = {}): Note => ({
  id: 7,
  flags: 0,
  at: 1000,
  x: 0,
  y: 40,
  z: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  vx: 0,
  vz: 0,
  steer: 0,
  ...over,
});

describe('what the game and the relay say', () => {
  it('writes a note down closely enough', () => {
    const was = note({ x: -18_123.45, y: 1022.37, z: 14_001.02, yaw: 9, pitch: -0.4, roll: 3.1, vx: -88.12 });
    const view = new DataView(new ArrayBuffer(NOTE * 2));
    writeNote(view, NOTE, { ...was, steer: -0.61, vz: 12, flags: 5 });
    const is = readNote(view, NOTE);
    expect(is).toMatchObject({ id: 7, flags: 5, at: 1000 });
    for (const k of ['x', 'y', 'z', 'vx'] as const) expect(is[k]).toBeCloseTo(was[k], 1);
    expect(Math.cos(is.yaw - was.yaw)).toBeCloseTo(1, 5);
    expect(is.pitch).toBeCloseTo(-0.4, 3);
    expect(is.steer).toBeCloseTo(-0.61, 2);
  });

  it('keeps names short, on one line and readable', () => {
    expect(cleanName('  Борис \n Н.  ')).toBe('Борис Н.');
    expect(cleanName('a\u202Eb\u200Bc\u0007')).toBe('abc');
    expect(cleanName('x'.repeat(80))).toHaveLength(16);
    expect(cleanName(42)).toBe('');
  });

  it('makes nothing of nonsense, and something that can be drawn of the rest', () => {
    for (const text of ['', '{', '[]', 'null', '{"t":"hello","map":"moon"}', '{"t":"x"}'])
      expect(understand(text)).toBeNull();
    expect(understand('{"t":"look","car":"tank","paint":7,"sticker":"<b>","name":""}')).toEqual({
      t: 'look',
      name: 'Driver',
      car: 'rondine',
      paint: 'poppy',
      sticker: 'none',
    });
  });
});

describe('somebody else’s car', () => {
  /** Hears of a car going east at 20 m/s, ten times a second from `from` on, with uneven delays. */
  const drive = (who: Remote, from: number, count: number, x0 = 0, clock = 0): void => {
    for (let i = 0; i < count; i++) {
      const t = from + i * 100;
      who.hear(
        note({ at: (t + clock) & 0xffff, x: x0 + (i * 100 * 20) / 1000, vx: 20 }),
        t + 40 + (i % 3) * 15,
      );
    }
  };

  it('moves evenly, a little behind, even as the clock of the other starts over', () => {
    const who = new Remote(7, LOOK);
    let x = 0;
    for (let i = 0; i < 40; i++) {
      const t = 5000 + i * 100;
      who.hear(note({ at: (t + 58_000) & 0xffff, x: i * 2, vx: 20 }), t + 40 + (i % 3) * 15);
      if (i < 5) continue;
      who.update(t + 75, 0.1);
      if (i > 5) expect(who.x - x).toBeCloseTo(2, 0);
      x = who.x;
      expect(i * 2 - x).toBeGreaterThan(0);
      expect(i * 2 - x).toBeLessThan(6);
    }
  });

  it('goes on for a moment when nothing is heard, and then waits', () => {
    const who = new Remote(7, LOOK);
    drive(who, 0, 10);
    who.update(1300, 0.016);
    const { x } = who;
    expect(x).toBeGreaterThan(18);
    who.update(4000, 0.016);
    expect(who.x).toBeLessThan(18 + 20 * 0.31);
  });

  it('is not dragged across the map when it is put somewhere else', () => {
    const who = new Remote(7, LOOK);
    drive(who, 0, 10);
    who.firm = true;
    who.hear(note({ at: 1000, x: 5000 }), 1040);
    who.update(1050, 0.016);
    expect(who.x).toBe(5000);
    expect(who.firm).toBe(false);
  });

  it('is shown where it has got to by now in a race, in a bend as well, and without jumping', () => {
    const who = new Remote(7, LOOK);
    who.racing = true;
    // Round a circle of 60 m at 25 m/s, heard of 60 to 110 ms late.
    const w = 25 / 60;
    const at = (t: number): Partial<Note> => ({
      x: 60 * Math.sin(w * t),
      z: 60 * (1 - Math.cos(w * t)),
      vx: 25 * Math.cos(w * t),
      vz: 25 * Math.sin(w * t),
      yaw: w * t,
    });
    let worst = 0;
    let leap = 0;
    let was = { x: 0, z: 0 };
    let next = 0;
    for (let ms = 0; ms < 6000; ms += 16) {
      const late = 60 + (next % 3) * 25;
      if (ms >= next * 100 + late) {
        who.hear(note({ at: next * 100, ...at(next / 10) }), ms);
        next++;
      }
      if (!who.placed) continue;
      who.update(ms, 0.016);
      const is = at(ms / 1000);
      if (ms > 1500) {
        worst = Math.max(worst, Math.hypot(who.x - is.x!, who.z - is.z!));
        leap = Math.max(leap, Math.hypot(who.x - was.x, who.z - was.z));
      }
      was = { x: who.x, z: who.z };
    }
    expect(worst).toBeLessThan(1.5);
    // It goes 0.4 m a frame.
    expect(leap).toBeLessThan(0.75);
  });

  it('can only be run into once the two have been apart, and not while its driver is in a menu', () => {
    const who = new Remote(7, LOOK);
    who.hear(note(), 0);
    who.meet({ x: 1, y: 40, z: 0 });
    expect(who.firm).toBe(false);
    who.meet({ x: 12, y: 40, z: 0 });
    who.meet({ x: 1, y: 40, z: 0 });
    expect(who.firm).toBe(true);
    who.hear(note({ at: 1100, flags: AWAY }), 100);
    who.update(500, 0.016);
    who.meet({ x: 12, y: 40, z: 0 });
    expect(who.firm).toBe(false);
  });
});

describe('two cars that meet', () => {
  /** Steps a car for a second with somebody else's in the way. */
  const meet = (vx: number, other: Partial<Note>): Car => {
    const car = new Car(CARS.rondine.spec);
    const world = flat();
    car.place({ x: 0, z: 0, yaw: 0 }, world);
    car.vx = vx;
    const who = new Remote(7, LOOK);
    who.hear(note({ y: car.y, ...other }), 0);
    world.movers = [who];
    for (let t = 0; t < 1; t += FIXED_DT) car.step(coast, world);
    return car;
  };

  it('stops one that runs into another, and shoves one that is run into', () => {
    expect(meet(12, { x: 8 }).x).toBeLessThan(6);
    expect(meet(12, { x: 8, z: 6 }).x).toBeGreaterThan(9);
    expect(meet(0, { x: -4, vx: 12 }).vx).toBeGreaterThan(2);
  });
});

describe('the relay', () => {
  let relay: Relay | null = null;
  const lines: WebSocket[] = [];
  afterEach(async () => {
    for (const s of lines.splice(0)) s.terminate();
    await relay?.close();
    relay = null;
  });

  interface Line {
    socket: WebSocket;
    heard: Heard[];
    notes: Note[];
    closed: Promise<number>;
    say(what: object): void;
    send(n: Partial<Note>): void;
  }
  const call = async (headers: Record<string, string> = {}): Promise<Line> => {
    const socket = new WebSocket(`ws://127.0.0.1:${relay!.port}/ws`, { headers });
    lines.push(socket);
    const line: Line = {
      socket,
      heard: [],
      notes: [],
      closed: new Promise((r) => socket.on('close', r)),
      say: (what) => socket.send(JSON.stringify(what)),
      send: (n) => {
        const view = new DataView(new ArrayBuffer(NOTE));
        writeNote(view, 0, note(n));
        socket.send(view.buffer);
      },
    };
    socket.on('message', (data: Buffer, binary: boolean) => {
      if (!binary) return line.heard.push(JSON.parse(String(data)) as Heard);
      const view = new DataView(data.buffer, data.byteOffset, data.length);
      for (let i = 0; i < data.length; i += NOTE) line.notes.push(readNote(view, i));
    });
    socket.on('error', () => undefined);
    await new Promise((r) => socket.on('open', r).on('close', r));
    return line;
  };
  const join = async (map = 'skopje', name = 'Ana', headers = {}): Promise<Line> => {
    const line = await call(headers);
    line.say({ t: 'hello', v: VERSION, map, ...LOOK, name });
    await expect.poll(() => line.heard.length + Number(line.socket.readyState !== 1)).toBeGreaterThan(0);
    return line;
  };
  const start = async (over: Partial<RelayOptions> = {}): Promise<void> => {
    relay = await startRelay({ port: 0, ...over });
  };
  const idOf = (l: Line): number => (l.heard[0] as { id: number }).id;

  it('introduces those on the same map, and says when they go', async () => {
    await start();
    const [ana, far] = [await join(), await join('riviera', 'Far')];
    const ben = await join('skopje', 'Ben');
    await expect.poll(() => ana.heard.at(-1)).toMatchObject({ t: 'driver', id: idOf(ben), name: 'Ben' });
    expect(ben.heard[1]).toMatchObject({ t: 'driver', id: idOf(ana), name: 'Ana', car: 'mulo' });
    expect(far.heard).toHaveLength(1);
    ben.say({ t: 'look', ...LOOK, name: 'Ben', car: 'saetta' });
    await expect.poll(() => ana.heard.at(-1)).toMatchObject({ t: 'driver', car: 'saetta' });
    ben.socket.close();
    await expect.poll(() => ana.heard.at(-1)).toEqual({ t: 'gone', id: idOf(ben) });
  });

  it('passes on where they are, under their own number, and never to other maps', async () => {
    await start();
    const [ana, ben, far] = [await join(), await join(), await join('riviera')];
    ben.send({ id: 999, x: 321.5 });
    await expect.poll(() => ana.notes.length).toBeGreaterThan(0);
    expect(ana.notes[0]).toMatchObject({ id: idOf(ben), x: 321.5 });
    // Nothing new, so nothing is sent but once a second.
    await new Promise((r) => setTimeout(r, 700));
    expect(ana.notes.length).toBeLessThan(4);
    expect(far.notes).toHaveLength(0);
    expect(ben.notes).toHaveLength(0);
  });

  it('tells of those far off only now and then, and sounds no horn to them', async () => {
    await start();
    const [ana, ben] = [await join(), await join()];
    ana.send({ x: 0 });
    for (let i = 0; i < 20; i++) {
      ben.send({ x: 9000 + i });
      await new Promise((r) => setTimeout(r, 100));
    }
    ben.say({ t: 'horn' });
    expect(ana.notes.length).toBeGreaterThan(0);
    expect(ana.notes.length).toBeLessThan(5);
    ben.send({ x: 50 });
    ben.say({ t: 'horn' });
    await expect.poll(() => ana.heard.filter((h) => h.t === 'horn').length).toBe(1);
  });

  it('turns away what is too much, too old, too odd or from elsewhere', async () => {
    await start({ room: 1, perAddress: 3, origins: ['https://here'] });
    const from = (n: number): Record<string, string> => ({
      origin: 'https://here',
      'x-real-ip': `10.0.0.${n}`,
    });
    const stranger = await call({ origin: 'https://elsewhere' });
    expect(stranger.socket.readyState).not.toBe(WebSocket.OPEN);
    await join('skopje', 'Ana', from(1));
    expect(await (await join('skopje', 'Ben', from(2))).closed).toBe(FULL);
    const old = await call(from(3));
    old.say({ t: 'hello', v: VERSION - 1, map: 'skopje', ...LOOK });
    expect(await old.closed).toBe(OUTDATED);
    const big = await call(from(4));
    big.socket.send('x'.repeat(5000));
    await big.closed;
    const loud = await call(from(5));
    for (let i = 0; i < 200; i++) loud.socket.send('{}');
    await loud.closed;
    for (let i = 0; i < 3; i++) await call(from(6));
    expect(await (await call(from(6))).closed).toBe(FULL);
    expect(relay!.drivers()).toBe(1);
  });

  const RACE = SKOPJE_COURSES[0].id;
  const said = (l: Line, t: string): Heard[] => l.heard.filter((h) => h.t === t);

  it('gets a race together, starts it for all at once, and passes on how it goes', async () => {
    await start();
    const [ana, ben, cem] = [await join('skopje', 'Ana'), await join('skopje', 'Ben'), await join()];
    const all = [idOf(ana), idOf(ben)];
    ana.say({ t: 'meet', race: 'no-such-race' });
    ana.say({ t: 'meet', race: RACE });
    await expect
      .poll(() => said(cem, 'meets').at(-1))
      .toEqual({ t: 'meets', meets: [{ race: RACE, ids: [all[0]] }] });
    // Nobody races alone, and only whoever asked first may start it.
    ana.say({ t: 'start' });
    ben.say({ t: 'meet', race: RACE });
    ben.say({ t: 'start' });
    await expect
      .poll(() => said(cem, 'meets').at(-1))
      .toEqual({ t: 'meets', meets: [{ race: RACE, ids: all }] });
    // Whoever comes later is told as well.
    const dea = await join();
    await expect.poll(() => said(dea, 'meets')).toHaveLength(1);
    expect(said(ana, 'grid')).toHaveLength(0);
    ana.say({ t: 'start' });
    await expect.poll(() => said(ben, 'grid')).toEqual([{ t: 'grid', race: RACE, ids: all }]);
    await expect.poll(() => said(cem, 'meets').at(-1)).toEqual({ t: 'meets', meets: [] });
    ana.say({ t: 'ready' });
    await new Promise((r) => setTimeout(r, 150));
    expect(said(ana, 'go')).toHaveLength(0);
    ben.say({ t: 'ready' });
    await expect.poll(() => said(ana, 'go').length + said(ben, 'go').length).toBe(2);
    ben.say({ t: 'gate', n: 1 });
    await expect.poll(() => said(ana, 'gate')).toEqual([{ t: 'gate', id: all[1], n: 1 }]);
    // A time that cannot be true is not taken for one.
    ben.say({ t: 'done', time: 9999 });
    await expect.poll(() => said(ana, 'done').length).toBe(1);
    expect((said(ana, 'done')[0] as { time: number }).time).toBeLessThan(3);
    ana.socket.close();
    await expect.poll(() => said(ben, 'out')).toEqual([{ t: 'out', id: all[0] }]);
    expect([cem, dea].flatMap((l) => [...said(l, 'grid'), ...said(l, 'go'), ...said(l, 'done')])).toEqual([]);
  });

  it('starts without those who do not turn up, and hands an unstarted race on', async () => {
    await start({ patience: 200 });
    const [ana, ben, cem] = [await join('skopje', 'Ana'), await join('skopje', 'Ben'), await join()];
    for (const l of [ana, ben, cem]) {
      l.say({ t: 'meet', race: RACE });
      await expect
        .poll(() =>
          (said(l, 'meets').at(-1) as { meets: { ids: number[] }[] } | undefined)?.meets[0]?.ids.includes(
            idOf(l),
          ),
        )
        .toBe(true);
    }
    ana.say({ t: 'quit' });
    await expect
      .poll(() => said(cem, 'meets').at(-1))
      .toEqual({ t: 'meets', meets: [{ race: RACE, ids: [idOf(ben), idOf(cem)] }] });
    ben.say({ t: 'start' });
    ben.say({ t: 'ready' });
    await expect.poll(() => said(ben, 'go').length).toBe(1);
    expect(said(ana, 'grid')).toHaveLength(0);
  });

  it('has a meaning for every way of hanging up', () => {
    expect(new Set([FULL, OUTDATED, IDLE]).size).toBe(3);
  });
});

describe('a race between people', () => {
  const foes = [new Opponent(2, 'Ben'), new Opponent(3, 'Cem')];
  // A straight of a kilometre and a half, with a gate every 230 m or so.
  const track = {
    course: { laps: 1 },
    distance: 1400,
    finish: 1434,
    length: 1479,
    gates: [250, 480, 710].map((s) => ({ s, x: s, y: 0, z: 0, yaw: 0, reach: 15 })),
    slot: (i: number) => ({ s: 28 - i * 7, lat: 0 }),
    at: (s: number) => ({ x: s, y: 0, z: 0, yaw: 0, left: 4, right: 4 }),
    pose: (s: number, z: number) => ({ x: s, y: 0, z, yaw: 0 }),
    locate: (x: number, z: number, from: number, to: number) => ({
      s: Math.max(from, Math.min(to, x)),
      lat: z,
    }),
  } as unknown as ConstructorParameters<typeof Race>[0];

  it('waits for the start, has no bots in it, and puts everybody in their place', () => {
    const world = flat();
    const car = new Car();
    const race = new Race(track, car, 'rondine', world, 0, { foes, slot: 1, of: 3 });
    expect(race.rivals).toHaveLength(0);
    expect(race.trial).toBe(false);
    expect(race.size).toBe(3);
    car.place(race.grid, world);
    race.update(5);
    expect([race.phase, race.clock]).toEqual(['count', 3]);
    race.held = false;
    race.update(3.25);
    // Somebody who was in a menu has lost that time.
    expect([race.phase, race.clock]).toEqual(['run', 0.25]);
    car.x = 100;
    race.update(0.1);
    foes[0]!.follow(track, 160, 0);
    foes[1]!.follow(track, 60, 0);
    expect(race.place).toBe(2);
    foes[0]!.out = true;
    expect(race.place).toBe(1);
    foes[0]!.out = false;
    for (const x of [250, 480, 710]) {
      car.x = x;
      race.update(1);
    }
    expect(race.phase).toBe('over');
    expect(race.place).toBe(1);
    // Word of a better time may come a little later.
    foes[0]!.time = race.result!.time - 0.2;
    expect(race.place).toBe(2);
    const versus = new Versus('x', [2, 1, 3], 1, (id) => ['', '', 'Ben', 'Cem'][id]!);
    Object.assign(versus.foe(2)!, { time: race.result!.time - 0.2 });
    versus.foe(3)!.out = true;
    expect(versus.slot).toBe(1);
    expect(versus.standings(race, 'Ana').map((r) => [r.place, r.name, r.out])).toEqual([
      [1, 'Ben', false],
      [2, 'Ana', false],
      [3, 'Cem', true],
    ]);
  });

  it('knows how far somebody is only between the gates they have been through', () => {
    const ben = new Opponent(2, 'Ben');
    ben.follow(track, 400, 0);
    // Not through the first gate by their own word, so the short cut does not count.
    expect(ben.s).toBeLessThan(250);
    ben.next = 1;
    ben.follow(track, 400, 0);
    expect(ben.s).toBeCloseTo(400);
    ben.follow(track, 430, 200);
    expect(ben.s).toBeCloseTo(400);
  });
});
