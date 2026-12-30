/**
 * Skopje's airport, out on the plain by Petrovec. Where everything stands is as the map has it: the terminal, its six
 * bridges, the tower, and the road along the front. Nobody has measured how high it all is or what it looks like, so the
 * roof that sweeps over the road, the glass and the aircraft are made up. The runway is painted by `tools/skopje/airport.py`.
 */
import { jet, type Livery } from '../render/props/aircraft';
import { frame, GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';
import { TWIN } from '../world/aircraft';
import { CONCRETE, DARK, DARK_GLASS, STEEL } from './look';
import { type Builder, from, type Spot } from './masonry';
import type { Monument } from './monuments';
import { signOn } from './signs';

const WHITE = rgb(0xeef0f0);
const SOFFIT = rgb(0xd9dcdc);
const METAL = rgb(0xb4babd);
const PLINTH = rgb(0x9b9d9c);
const NAVY = rgb(0x28435f);
const LAMP = rgb(0xfff2d0);

/** The middle of the terminal: `u` runs south along it, and `v` from the road in front to the aircraft behind. */
const HALL: Spot = { x: 16040.2, z: 4017.6, angle: 1.3188 };
/** Half its length, and how far its glass is from the middle on either side. */
const LONG = 101.5;
const FRONT = -50.4;
const BACK = 50.5;
/** Its roof from the far side of the road to the aircraft: how far from the middle, and how high. */
const ROOF: readonly (readonly [number, number])[] = [
  [-66, 9.6],
  [-58, 10.8],
  [-50, 12.3],
  [-38, 14.6],
  [-24, 16.4],
  [-8, 17],
  [10, 16.4],
  [28, 14.7],
  [44, 12.7],
  [57, 11],
];
const THICK = 0.9;
/** Where passengers walk inside, and what the bridges start from. */
const UPPER = 4.6;

/** Where each bridge turns, and where the nose wheel of an aircraft stops. */
const STANDS: readonly (readonly [number, number, number, number])[] = [
  [15939, 3925.6, 15935.8, 3957.5],
  [15951.4, 3975.4, 15947.1, 3998.8],
  [15962.8, 4018.6, 15958.1, 4039.1],
  [15973.3, 4055.6, 15969.3, 4080.1],
  [15984.7, 4098.7, 15980.3, 4120.5],
  [15994.6, 4139.4, 15995.7, 4176.9],
];
/** Aircraft point at the terminal. */
const NOSE_IN = HALL.angle - Math.PI / 2;
/** From the middle of an aircraft to its nose wheel, and to the door that the bridge comes to. */
const WHEEL = TWIN.gear.nose;
const DOOR = 15;

const PAINTS = {
  plum: livery(0xb5287f, 0x4a2c7a),
  blue: livery(0x24508f, 0xf2b53c),
  red: livery(0xc8322f, 0xf4f1ea),
  green: livery(0x2f7f5c, 0xf4f1ea),
};
function livery(fin: number, badge: number): Livery {
  const white = rgb(0xf5f5f2);
  const grey = rgb(0xcfd2d3);
  return {
    top: white,
    line: rgb(fin),
    belly: grey,
    wing: grey,
    tip: rgb(fin),
    fin: rgb(fin),
    badge: rgb(badge),
  };
}

/** A box whose ends are not equally high, for the passage of a bridge. */
function passage(g: GeoBuilder, a: P3, b: P3, half: number, high: number, c: Rgb): void {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
  const [nx, nz] = [(-(b[2] - a[2]) / l) * half, ((b[0] - a[0]) / l) * half];
  const at = (p: P3, s: number, y: number): P3 => [p[0] + nx * s, p[1] + y, p[2] + nz * s];
  const band = (y0: number, y1: number, k: Rgb): void => {
    g.quad(at(b, -1, y0), at(a, -1, y0), at(a, -1, y1), at(b, -1, y1), k);
    g.quad(at(a, 1, y0), at(b, 1, y0), at(b, 1, y1), at(a, 1, y1), k);
  };
  band(0, 0.9, c);
  band(0.9, 2, DARK_GLASS);
  band(2, high, c);
  g.quad(at(a, 1, high), at(b, 1, high), at(b, -1, high), at(a, -1, high), shade(c, 0.94));
  g.quad(at(a, -1, 0), at(b, -1, 0), at(b, 1, 0), at(a, 1, 0), shade(c, 0.6));
  g.quad(at(a, -1, 0), at(a, 1, 0), at(a, 1, high), at(a, -1, high), c);
  g.quad(at(b, 1, 0), at(b, -1, 0), at(b, -1, high), at(b, 1, high), DARK);
}

/** Where the roof is over a place, from below. */
function under(v: number): number {
  let i = 1;
  while (i < ROOF.length - 1 && ROOF[i]![0] < v) i++;
  const [[a, ha], [b, hb]] = [ROOF[i - 1]!, ROOF[i]!];
  return ha + ((hb - ha) * (v - a)) / (b - a) - THICK;
}

const terminal: Builder = (y) => {
  const { lie } = y;
  const corners = [-1, 1].flatMap((i) => [FRONT, BACK].map((v) => lie.height(...from(HALL, i * LONG, v))));
  const ground = Math.max(...corners) + 0.1;
  const low = Math.min(...corners) - 1.5 - ground;
  const g = y.solid;
  g.at = frame(HALL.x, ground, HALL.z, HALL.angle);

  // Glass from end to end on both long sides, in steel, on a low wall; and one storey of white behind the aircraft.
  const glass = (v: number, out: 1 | -1, y0: number): void => {
    const top = under(v) + 0.4;
    const wall = (a: number, b: number, h0: number, h1: number, w: number, c: Rgb): void => {
      if (out > 0) g.quad([a, h0, w], [b, h0, w], [b, h1, w], [a, h1, w], c);
      else g.quad([b, h0, w], [a, h0, w], [a, h1, w], [b, h1, w], c);
    };
    wall(-LONG, LONG, low, y0, v + out * 0.1, PLINTH);
    wall(-LONG, LONG, y0, top, v, DARK_GLASS);
    for (let i = 0; i <= 58; i++) {
      const u = -LONG + (i * 2 * LONG) / 58;
      const r = i % 4 ? 0.07 : 0.16;
      g.box(
        u - r,
        y0,
        v - 0.05 + Math.min(0, out * 0.35),
        u + r,
        top,
        v + 0.05 + Math.max(0, out * 0.35),
        METAL,
      );
    }
    for (const h of [y0 + 2.6, UPPER + 0.2, UPPER + 3.4, UPPER + 6.2])
      if (h < top - 0.6)
        g.box(
          -LONG,
          h,
          v - 0.05 + Math.min(0, out * 0.2),
          LONG,
          h + 0.14,
          v + 0.05 + Math.max(0, out * 0.2),
          METAL,
          {
            bottom: true,
          },
        );
  };
  glass(FRONT, -1, 0.35);
  glass(BACK, 1, 4);
  // Both ends are closed up to the roof, with glass in the middle.
  for (const s of [-1, 1] as const) {
    const u = s * LONG;
    const flip = (a: P3, b: P3, c: P3, d: P3, k: Rgb): void => {
      if (s > 0) g.quad(b, a, d, c, k);
      else g.quad(a, b, c, d, k);
    };
    for (let i = 0; i < 20; i++) {
      const [a, b] = [FRONT + ((BACK - FRONT) * i) / 20, FRONT + ((BACK - FRONT) * (i + 1)) / 20];
      const [ha, hb] = [under(a) + 0.4, under(b) + 0.4];
      const pane = i > 2 && i < 17;
      flip([u, low, a], [u, low, b], [u, pane ? 5 : hb, b], [u, pane ? 5 : ha, a], WHITE);
      if (!pane) continue;
      flip([u, 5, a], [u, 5, b], [u, hb - 1.4, b], [u, ha - 1.4, a], DARK_GLASS);
      flip([u, ha - 1.4, a], [u, hb - 1.4, b], [u, hb, b], [u, ha, a], WHITE);
      g.box(u - 0.12, 5, a - 0.06, u + 0.12, ha - 1.4, a + 0.06, METAL);
    }
  }

  // One roof over all of it, that comes down over the road.
  const [u0, u1] = [-LONG - 4, LONG + 4];
  ROOF.slice(1).forEach(([b, hb], i) => {
    const [a, ha] = ROOF[i]!;
    g.quad([u0, hb, b], [u1, hb, b], [u1, ha, a], [u0, ha, a], WHITE);
    g.quad([u0, ha - THICK, a], [u1, ha - THICK, a], [u1, hb - THICK, b], [u0, hb - THICK, b], SOFFIT);
    g.quad([u0, ha - THICK, a], [u0, hb - THICK, b], [u0, hb, b], [u0, ha, a], WHITE);
    g.quad([u1, hb - THICK, b], [u1, ha - THICK, a], [u1, ha, a], [u1, hb, b], WHITE);
    // Light from above, in bands across it.
    if (a < -40 || a > 20) return;
    for (let u = -84; u < 90; u += 24)
      g.quad([u, hb + 0.05, b], [u + 5, hb + 0.05, b], [u + 5, ha + 0.05, a], [u, ha + 0.05, a], DARK_GLASS);
  });
  const [[va, ha], [vb, hb]] = [ROOF[0]!, ROOF.at(-1)!];
  g.quad(
    [u1, ha - THICK - 0.5, va],
    [u0, ha - THICK - 0.5, va],
    [u0, ha + 0.1, va],
    [u1, ha + 0.1, va],
    WHITE,
  );
  g.quad(
    [u0, ha - THICK - 0.5, va],
    [u1, ha - THICK - 0.5, va],
    [u1, ha + 0.1, va + 0.3],
    [u0, ha + 0.1, va + 0.3],
    WHITE,
  );
  g.quad([u0, hb - THICK, vb], [u1, hb - THICK, vb], [u1, hb, vb], [u0, hb, vb], WHITE);

  // It stands on slanting pairs of columns, on the far side of the road.
  for (let u = -96; u <= 97; u += 24) {
    for (const s of [-1, 1]) {
      const foot = from(HALL, u, -62.2);
      const h = lie.height(foot[0], foot[1]) - ground - 0.4;
      g.beam([u, h, -62.2], [u + s * 4.2, under(-62.6), -62.6], 0.22, METAL);
    }
    const [x, z] = from(HALL, u, -62.2);
    y.block(x, z, 0.45, 0.45, HALL.angle, ground - 2, ground + 8);
  }
  g.glow = 0.9;
  for (let u = -90; u <= 91; u += 12)
    g.box(u - 1.2, under(-55) - 0.12, -55.3, u + 1.2, under(-55), -54.7, LAMP, { bottom: true });
  g.glow = 0;
  // Doors, each under a small roof with a number of its own.
  for (const u of [-72, -36, 0, 36, 72]) {
    g.box(u - 4, 3, FRONT - 1.5, u + 4, 3.35, FRONT, NAVY, { bottom: true });
    for (const s of [-4, 0, 4]) g.box(u + s - 0.09, 0, FRONT - 0.42, u + s + 0.09, 3, FRONT - 0.1, WHITE);
  }
  // The passages out to where the bridges turn, each on a drum of its own.
  const cos = Math.cos(HALL.angle);
  const sin = Math.sin(HALL.angle);
  const local = (x: number, z: number): [number, number] => {
    const [dx, dz] = [x - HALL.x, z - HALL.z];
    return [dx * cos + dz * sin, dz * cos - dx * sin];
  };
  for (const [x, z] of STANDS) {
    const [u, v] = local(x, z);
    passage(
      g,
      [Math.max(-LONG + 2, Math.min(LONG - 2, u)), UPPER, BACK - 0.3],
      [u, UPPER, v],
      1.5,
      2.9,
      WHITE,
    );
    const h = lie.height(x, z) - ground - 0.5;
    g.cylinder(u, h, v, 0.8, UPPER, 0.8, 12, CONCRETE);
    g.cylinder(u, UPPER - 0.1, v, 2.5, UPPER + 3.1, 2.5, 18, WHITE, { capColor: SOFFIT });
    y.block(x, z, 0.9, 0.9, 0, ground - 2, ground + 8);
  }
  g.reset();

  // What it is called: to those who arrive on the road, and to those who land.
  const name = (v: number, h: number, turn: number, text: string, wide: number, high: number): void => {
    const [x, z] = from(HALL, 0, v);
    signOn(g, { x, y: ground + h, z, angle: HALL.angle + turn, out: 0.05 }, text, wide, high, NAVY);
  };
  name(ROOF[0]![0], ROOF[0]![1] - 1.35, Math.PI, 'SKOPJE INTERNATIONAL AIRPORT', 60, 1.5);
  name(BACK + 6.5, 8.4, 0, 'SKOPJE', 34, 1.7);

  const [mx, mz] = from(HALL, 0, (FRONT + BACK) / 2);
  y.block(mx, mz, LONG, (BACK - FRONT) / 2, HALL.angle, ground + low - 1, ground + 17);
};

/** The tower: a slim shaft on the roof of the house that belongs to it, and a room of glass that is wider at the top. */
const tower: Builder = (y, p) => {
  const g = y.solid;
  const ground = p.high + 0.05;
  y.round(p.rings, p.low - 1, ground + 7, 1, 3, 3, 9, WHITE);
  y.cap(p.rings, ground + 7, SOFFIT);
  y.stop(p, ground + 7);
  g.at = frame(p.x, ground, p.z, p.angle);
  g.cylinder(0, 0, 0, 3.4, 28, 3, 16, WHITE, { cap: false });
  for (const h of [12, 18, 24]) g.cylinder(0, h, 0, 3.42, h + 0.5, 3.4, 16, NAVY, { cap: false });
  g.cylinder(0, 27, 0, 3, 30, 5.6, 16, CONCRETE, { cap: true, capColor: SOFFIT });
  g.cylinder(0, 30, 0, 5.6, 31.2, 5.6, 16, WHITE, { cap: true });
  g.cylinder(0, 31.2, 0, 4.7, 34.4, 5.5, 8, DARK_GLASS, { cap: false });
  for (let i = 0; i < 8; i++) {
    const [c, s] = [Math.cos((i / 8) * Math.PI * 2), Math.sin((i / 8) * Math.PI * 2)];
    g.beam([c * 4.74, 31.2, s * 4.74], [c * 5.54, 34.4, s * 5.54], 0.08, METAL);
  }
  g.cylinder(0, 34.35, 0, 6.1, 35, 6.1, 16, WHITE, { cap: true, capColor: SOFFIT });
  // A rail round the walk outside, and what listens and turns on the roof.
  for (let i = 0; i < 16; i++) {
    const at = (k: number, h: number): P3 => [
      Math.cos((k / 16) * Math.PI * 2) * 5.5,
      h,
      Math.sin((k / 16) * Math.PI * 2) * 5.5,
    ];
    g.beam(at(i, 31.2), at(i, 32.2), 0.03, STEEL);
    g.beam(at(i, 32.2), at(i + 1, 32.2), 0.03, STEEL);
  }
  g.cylinder(0, 35, 0, 0.16, 40, 0.06, 6, STEEL);
  g.beam([-1.6, 36.4, 0], [1.6, 36.4, 0], 0.14, WHITE);
  g.glow = 1;
  g.cylinder(0, 40, 0, 0.2, 40.4, 0.2, 6, rgb(0xff5a44));
  g.reset();
  y.block(p.x, p.z, 3.4, 3.4, p.angle, ground, ground + 35);
};

export const AIRPORT: Partial<Record<number, Builder>> = { 141: terminal, 142: tower };

/** One that is parked. Its rough parts and its fine ones are kept apart, so what is not asked for is made and forgotten. */
function aircraft(x: number, z: number, angle: number, paint: Livery): Monument {
  return {
    x,
    z,
    angle,
    clear: [-23, -22, 24, 22],
    build(y, p, h) {
      const g = y.solid;
      g.at = frame(p.x, h + 0.06, p.z, p.angle);
      jet(g, new GeoBuilder(), TWIN, paint);
      g.reset();
      y.block(p.x, p.z, 20.5, 1.9, p.angle, h + 1.4, h + 6.2);
      for (const { x: u, z: v } of TWIN.engines)
        for (const s of [-1, 1]) y.block(...from(p, u, v * s), 2.4, 1.1, p.angle, h, h + 3);
      for (const s of [-1, 1]) y.block(...from(p, TWIN.gear.x, TWIN.gear.z * s), 0.9, 0.5, p.angle, h, h + 2);
      y.block(...from(p, WHEEL, 0), 0.5, 0.4, p.angle, h, h + 2);
    },
    detail(g, p, h) {
      g.at = frame(p.x, h + 0.06, p.z, p.angle);
      jet(new GeoBuilder(), g, TWIN, paint);
      g.reset();
    },
  };
}

/** The end of a bridge that can move, from where it turns to the door of an aircraft. */
function bridge([rx, rz, x, z]: (typeof STANDS)[number], parked: boolean): Monument {
  const [c, s] = [Math.cos(NOSE_IN), Math.sin(NOSE_IN)];
  // The door is on the left of whoever sits in it. With nobody there the bridge is drawn back a little.
  const back = DOOR - WHEEL;
  const side = parked ? 3.4 : 9;
  const [dx, dz] = [x + c * back + s * side, z + s * back - c * side];
  const at: Spot = { x: rx, z: rz, angle: 0 };
  return {
    ...at,
    build(y, _, h) {
      const g = y.solid;
      const ground = y.lie.height(dx, dz);
      const floor =
        Math.max(...[-1, 1].map((i) => y.lie.height(...from(HALL, i * LONG, BACK)))) + UPPER + 0.1;
      g.at = frame(rx, 0, rz, 0);
      const end: P3 = [dx - rx, ground + 3.35, dz - rz];
      passage(g, [0, floor + 0.05, 0], end, 1.45, 2.7, WHITE);
      // Two thirds of the way out it rests on wheels.
      const [u, v] = [end[0] * 0.7, end[2] * 0.7];
      const top = floor + (end[1] - floor) * 0.7;
      const foot = y.lie.height(rx + u, rz + v);
      for (const k of [-1, 1]) g.beam([u + k * 0.9, foot + 0.5, v], [u + k * 0.9, top, v], 0.16, STEEL);
      g.box(u - 1.6, foot + 0.05, v - 0.45, u + 1.6, foot + 0.95, v + 0.45, DARK);
      g.reset();
      y.block(rx + u, rz + v, 1.6, 0.5, 0, h - 1, h + 5);
    },
  };
}

/** Light for an apron, from a tall mast. */
const mast = (x: number, z: number): Monument => ({
  x,
  z,
  angle: NOSE_IN,
  build(y, p, h) {
    const g = y.solid;
    g.at = frame(p.x, h, p.z, p.angle);
    g.cylinder(0, -0.5, 0, 0.34, 24, 0.16, 8, STEEL);
    g.box(-0.5, 23.4, -2, -0.1, 24.6, 2, STEEL, { bottom: true });
    g.glow = 1;
    for (const v of [-1.5, -0.5, 0.5, 1.5]) g.box(-0.62, 23.5, v - 0.35, -0.5, 24.4, v + 0.35, LAMP);
    g.reset();
    y.block(p.x, p.z, 0.45, 0.45, p.angle, h - 1, h + 24);
  },
});

const [cos, sin] = [Math.cos(NOSE_IN), Math.sin(NOSE_IN)];
const AT_BRIDGES = [PAINTS.plum, null, PAINTS.blue, PAINTS.plum, null, PAINTS.red];
/** The ends of the lanes on the southern apron that somebody is parked on. */
const FAR_STANDS = [
  [16018, 4375, PAINTS.plum],
  [16033, 4456, PAINTS.green],
  [16059, 4542, PAINTS.plum],
  [16114, 4754, PAINTS.blue],
] as const;

export const AIRFIELD: readonly Monument[] = [
  ...STANDS.map((s, i) => bridge(s, !!AT_BRIDGES[i])),
  ...STANDS.flatMap(([, , x, z], i) => {
    const paint = AT_BRIDGES[i];
    return paint ? [aircraft(x - cos * WHEEL, z - sin * WHEEL, NOSE_IN, paint)] : [];
  }),
  ...FAR_STANDS.map(([x, z, paint]) => aircraft(x - cos * WHEEL, z - sin * WHEEL, NOSE_IN, paint)),
  mast(15944, 3946),
  mast(15966, 4031),
  mast(15989, 4113),
  mast(16046, 4418),
  mast(16078, 4545),
  mast(16110, 4670),
];
