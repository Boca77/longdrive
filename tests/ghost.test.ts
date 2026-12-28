import { describe, expect, it } from 'vitest';
import { type Ghost, Haunt, pack, Recorder, sanitiseGhost, type Stance, unpack } from '../src/race/ghost';

/** A lap of sorts: round a circle of 80 m, over a hill, at some 30 m/s. */
const at = (t: number): Stance => {
  const a = t * 0.38;
  return {
    x: -2400 + 80 * Math.cos(a),
    y: 12 + 3 * Math.sin(a * 2),
    z: 300 + 80 * Math.sin(a),
    yaw: a + Math.PI / 2,
    pitch: 0.08 * Math.cos(a * 2),
    roll: 0.04,
  };
};
const none = (): Stance => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 });

/** Drives for a while, with frames as uneven as they come. */
function drive(seconds: number, where = at): Ghost {
  const r = new Recorder();
  let clock = 0;
  for (let f = 0; clock < seconds; f++) {
    r.update(clock, where(clock));
    clock += [0.016, 0.017, 0.033, 0.021][f % 4]!;
  }
  r.update(seconds, where(seconds));
  r.splits.push(seconds / 2, seconds);
  return r.finish('rondine', seconds, 1234);
}

describe('the ghost', () => {
  it('drives the way it was driven, without a wobble', () => {
    const haunt = new Haunt(drive(60));
    let last = haunt.pose(0, none());
    for (let t = 0; t < 59.5; t += 1 / 60) {
      const [is, was] = [haunt.pose(t, none()), at(t)];
      const off = Math.hypot(is.x - was.x, is.y - was.y, is.z - was.z);
      // This one starts at full speed, which no car does.
      expect(off, `at ${t}`).toBeLessThan(t < 0.1 ? 0.4 : 0.03);
      expect(Math.abs(Math.sin((is.yaw - was.yaw) / 2))).toBeLessThan(0.01);
      const pace = Math.hypot(is.x - last.x, is.z - last.z) * 60;
      if (t > 0.2) expect(Math.abs(pace - 30.4)).toBeLessThan(3);
      last = is;
    }
    // Before the start and after the end it stands still.
    expect(haunt.pose(-3, none())).toEqual(haunt.pose(0, none()));
    expect(haunt.pose(500, none())).toEqual(haunt.pose(60, none()));
  });

  it('does not slide across the country when the car was put back on the road', () => {
    const put = (t: number): Stance => ({ ...at(t), x: at(t).x + (t > 5.03 ? 200 : 0) });
    const haunt = new Haunt(drive(10, put));
    for (let t = 0; t < 9.9; t += 0.01) {
      const { x } = haunt.pose(t, none());
      expect(Math.min(Math.abs(x - at(t).x), Math.abs(x - at(t).x - 200))).toBeLessThan(3.5);
    }
  });

  it('fits in what a browser keeps, and comes back the same', () => {
    const ghost = drive(300);
    const text = JSON.stringify({ ...ghost, run: pack(ghost.run) });
    expect(text.length).toBeLessThan(60_000);
    expect(unpack(pack(ghost.run))).toEqual(ghost.run);
    expect(sanitiseGhost(JSON.parse(text), 1234)).toEqual(ghost);
    // The road has changed since.
    expect(sanitiseGhost(JSON.parse(text), 1300)).toBeNull();
  });

  it('is not raised from a damaged save', () => {
    const fine = { ...drive(20), run: pack(drive(20).run) };
    expect(sanitiseGhost(fine, 1234)).not.toBeNull();
    for (const bad of [
      null,
      7,
      {},
      { ...fine, run: '%%%' },
      { ...fine, run: 'AAAA' },
      { ...fine, car: 'tram' },
      { ...fine, time: -1 },
      { ...fine, splits: ['x'] },
      { ...fine, from: [1, null, 2] },
    ]) {
      expect(sanitiseGhost(bad, 1234)).toBeNull();
    }
  });
});
