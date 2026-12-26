/**
 * Bronzes away from the square, and the chimneys of the old works. They stand where OpenStreetMap has them; the one
 * of Todor Aleksandrov is after a photograph, the poses of the others and the heights of the chimneys are guesses.
 */
import { type GeoBuilder, rgb, type Rgb, shade } from '../render/geo';
import { BRONZE, figure, MARBLE, type Pose, rider } from './figures';
import { type Spot, within } from './masonry';
import type { Yard } from './raise';

type Put = (y: Yard, p: Spot, h: number) => void;
type Clear = readonly [number, number, number, number];
const OLD = shade(BRONZE, 0.7);
const GILT = rgb(0xb08a3c);
const RED = rgb(0xb0473a);
const PALE = rgb(0xd8d4ca);

/** A round foot of light stone, on a step. */
function drum(g: GeoBuilder, high: number, r: number): void {
  g.cylinder(0, -0.8, 0, r + 0.75, 0.3, r + 0.7, 18, shade(MARBLE, 0.82));
  g.cylinder(0, 0.3, 0, r + 0.3, 0.6, r + 0.28, 18, shade(MARBLE, 0.9));
  g.cylinder(0, 0.6, 0, r * 0.94, high - 0.3, r * 0.9, 18, MARBLE);
  g.cylinder(0, high - 0.3, 0, r, high, r, 18, shade(MARBLE, 1.02));
  // Boards with writing on them.
  for (const a of [-0.5, 0.5]) {
    const [c, s] = [Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98];
    g.beam([c, high * 0.38, s], [c, high * 0.72, s], 0.24, shade(OLD, 0.8));
  }
}

const one =
  (tall: number, high: number, pose: Pose = {}, c: Rgb = OLD): Put =>
  (y, p, h) => {
    within(y, p, h, (g) => {
      g.box(-0.95, -0.8, -0.95, 0.95, 0.22, 0.95, shade(MARBLE, 0.8));
      g.box(-0.6, 0.22, -0.6, 0.6, high, 0.6, shade(MARBLE, 0.96), { base: shade(MARBLE, 0.84) });
      figure(g, 0, high, 0, tall, 0, c, pose);
    });
    y.block(p.x, p.z, 0.95, 0.95, p.angle, h - 1, h + high + tall, false);
  };

const mounted: Put = (y, p, h) => {
  within(y, p, h, (g) => {
    drum(g, 2.9, 1.55);
    rider(g, -0.2, 2.9, 0, 2.5, 0, 0, OLD, false);
  });
  y.block(p.x, p.z, 1.9, 1.9, p.angle, h - 1, h + 7);
};

/** Partisans who come down into the city, one ahead of the others. */
const partisans: Put = (y, p, h) => {
  within(y, p, h, (g) => {
    g.box(-4.4, -0.8, -3, 4.4, 0.4, 3, shade(MARBLE, 0.78));
    g.box(-3, 0.4, -1.9, 3, 2.7, 1.9, shade(MARBLE, 0.92), { base: shade(MARBLE, 0.82) });
    const poses = ['up', 'point', 'down', 'fist', 'down', 'up', 'point'] as const;
    poses.forEach((arm, i) =>
      figure(g, 1.9 - i * 0.62, 2.7 + (i % 3) * 0.15, ((i * 2) % 5) * 0.55 - 1.1, 3.3, 0.1 * (i % 3), OLD, {
        arm,
        robe: i === 4,
      }),
    );
  });
  y.block(p.x, p.z, 3.4, 2.3, p.angle, h - 1, h + 6);
};

/** Two who play and one who dances, on the pavement among everybody else. */
const music: Put = (y, p, h) => {
  within(y, p, h, (g) => {
    g.cylinder(0, -0.4, 0, 1.7, 0.06, 1.7, 14, shade(MARBLE, 0.72));
    figure(g, 0.8, 0.06, 0, 1.85, Math.PI, BRONZE, { arm: 'up' });
    for (const s of [-1, 1]) {
      figure(g, -0.7, 0.06, 0.62 * s, 1.8, 0, BRONZE, { arm: s < 0 ? 'point' : 'fist' });
      g.cylinder(-0.35, 0.95, 0.62 * s, 0.24, 1.3, 0.24, 10, shade(BRONZE, 1.3));
    }
  });
  y.block(p.x, p.z, 1.2, 1, p.angle, h - 1, h + 1.8, false);
};

const chimney =
  (tall: number, r: number, c: Rgb): Put =>
  (y, p, h) => {
    const at = (t: number): number => r * (1 - 0.42 * t);
    const n = 8;
    for (let k = 0; k < n; k++) {
      const [a, b] = [k / n, (k + 1) / n];
      // Red and white at the top, for those who fly.
      const tone = tall > 45 && k >= n - 3 ? (k % 2 ? RED : PALE) : c;
      y.solid.cylinder(p.x, h + a * tall - (k ? 0 : 1), p.z, at(a), h + b * tall, at(b), 14, tone, {
        cap: k === n - 1,
        capColor: rgb(0x2b2a2a),
      });
    }
    y.solid.cylinder(p.x, h - 1, p.z, r * 1.35, h + 1.6, r * 1.3, 14, shade(c, 0.85));
    y.block(p.x, p.z, r, r, 0, h - 2, h + tall);
  };

const GREY = rgb(0xb5afa4);
const BRICK = rgb(0x9d5a44);
const NORTH = -Math.PI / 2;
const about = (r: number): Clear => [-r, -r, r, r];

const at = (
  x: number,
  z: number,
  angle: number,
  build: Put,
  room = 2,
): Spot & { clear: Clear; build: Put } => ({
  ...{ x, z, angle, build },
  clear: about(room),
});

export const STATUES = [
  // Vasil Čakalarov, on the roundabout by the church of Saint Clement, is in `monuments.ts`.
  at(487, 1515.5, -1.75, mounted, 3),
  at(-327.9, -310, -NORTH, partisans, 5),
  at(43, 419.2, NORTH, one(2.7, 1.5, { arm: 'up' }, GILT)),
  at(-5.9, 447, 0.4, one(2.8, 1.8)),
  at(8.2, 377.4, 2.4, one(2.5, 1.6, { arm: 'fist' })),
  at(4.2, 371.6, 2, one(2.1, 1.3)),
  at(-81.9, 300.4, 0.6, one(2.4, 1.5)),
  at(-202.6, 342, NORTH, one(2.1, 0.8, { robe: true })),
  at(-200.9, 304.6, 0.3, music, 2),
  at(641.1, 115.8, NORTH, one(2.4, 1.2)),
  at(675.9, 21.8, NORTH, one(2.6, 1.4)),
  at(641.7, -60.7, NORTH, one(2.4, 1.6)),
  // Jurij Gagarin: the map has him in the middle of the street that is named after him.
  at(-1851.5, 227.5, NORTH, one(2.4, 1.8)),
  at(3133.5, 1541.7, NORTH, one(3, 2.2)),
  at(1614.2, 267.6, 0, chimney(34, 1.3, BRICK), 3),
  at(1700.2, 381.2, 0, chimney(38, 1.5, BRICK), 3),
  at(326.2, -2066.9, 0, chimney(30, 1.2, BRICK), 3),
  at(4684, 343.7, 0, chimney(32, 1.3, GREY), 3),
  // The map has this one in the driveway of the car park beside it.
  at(-3451.2, -437.4, 0, chimney(30, 1.2, GREY), 3),
  at(2100.5, 3202, 0, chimney(62, 2.4, GREY), 4),
  at(2141.6, 3221.9, 0, chimney(56, 2.2, GREY), 4),
  at(1873.9, 3243.2, 0, chimney(48, 1.9, GREY), 4),
  at(2820.9, -2179.7, 0, chimney(48, 1.9, GREY), 4),
  at(2612, -2635, 0, chimney(58, 2.3, GREY), 4),
  at(2614, -2705.4, 0, chimney(58, 2.3, GREY), 4),
  at(2615.7, -2776.1, 0, chimney(58, 2.3, GREY), 4),
  at(2633.9, -2876.8, 0, chimney(64, 2.5, GREY), 4),
] as const;
