/** The buildings that everybody in Skopje knows, put up by hand. */
import { SHOPS } from '../render/city/facade';
import { frame, type P3, type Rgb, rgb, shade } from '../render/geo';
import { figure, MARBLE } from './figures';
import { arcade, columns, from, inset, mass, pediment, rect, round, stop, within } from './masonry';
import { LEAD, type Plot, STONE, type Yard } from './raise';

type Builder = (y: Yard, p: Plot) => void;

const WHITE = rgb(0xf3efe6);
const CREAM = rgb(0xefe4cc);
const CONCRETE = rgb(0xc2b9ac);
const BRICK = rgb(0xc9977a);
const TILES = rgb(0xb0573b);
const COPPER = rgb(0x7fae9c);
const GOLD = rgb(0xe0b652);
const GLASS = rgb(0x86aab8);
const DARK = rgb(0x3d3a3c);

/** Bands of stone and brick by turns, as builders here liked it five hundred years ago. */
function banded(y: Yard, rings: Plot['rings'], y0: number, y1: number, step = 0.75): void {
  const n = Math.max(2, Math.round((y1 - y0) / step));
  for (let i = 0; i < n; i++) {
    const at = (k: number): number => y0 + ((y1 - y0) * k) / n;
    y.round(rings, at(i), at(i + 1), 0, 1, 6, 3, i % 2 ? BRICK : STONE);
  }
}

interface Mosque {
  dome?: boolean;
  minaret: number;
  /** Domes over the porch, and the side of u it is on. */
  porch: number;
  side?: 1 | -1;
}

/** A square hall under one roof, a porch, and a minaret by its corner. */
const mosque =
  ({ dome = true, minaret, porch, side = 1 }: Mosque): Builder =>
  (y, p) => {
    const [y0, wall] = [p.low - 0.5, p.top];
    const deep = Math.min(4.6, p.long * 0.4);
    const w = p.wide;
    // The hall, and what is in front of it.
    const [a, b] = [-p.long * side, (p.long - deep) * side];
    const hall = rect(p, Math.min(a, b), -w, Math.max(a, b), w);
    if (dome) {
      banded(y, hall, y0, wall);
      y.cap(hall, wall, LEAD);
      const [cx, cz] = from(p, (a + b) / 2, 0);
      const r = Math.min(w, Math.abs(b - a) / 2) * 0.88;
      y.solid.cylinder(cx, wall - 0.4, cz, r * 1.06, wall + r * 0.28, r * 1.02, 12, STONE, {
        capColor: LEAD,
      });
      y.dome(cx, wall + r * 0.28, cz, r, LEAD, 0.82, 20);
      y.cross(cx, wall + r * 1.08, cz, 1.6, p.angle, GOLD);
    } else {
      y.round(hall, y0, wall, 0, Math.max(1, Math.round((wall - y0) / 4)), 1, 5, STONE);
      const plot: Plot = { ...p, rings: hall, long: Math.abs(b - a) / 2, wide: w };
      [plot.x, plot.z] = from(p, (a + b) / 2, 0);
      if (plot.wide > plot.long) {
        [plot.long, plot.wide] = [plot.wide, plot.long];
        plot.angle += Math.PI / 2;
      }
      y.pitched(plot, wall, 0.5, false, TILES, STONE, 0.8);
    }
    stop(y, p, Math.min(a, b), -w, Math.max(a, b), w, y0 - 3, wall + 3);
    const top = (wall - y0) * 0.62 + y0;
    const front = p.long * side;
    const [x, z] = from(p, front - 0.4 * side, 0);
    y.solid.at = frame(x, 0, z, p.angle + Math.PI / 2);
    arcade(y.solid, -w, w, -0.35, 0.35, y0, top, porch, STONE, { pier: 0.2, crown: 0.5 });
    y.solid.reset();
    const cover = rect(p, Math.min(b, front), -w, Math.max(b, front), w);
    y.cap(cover, top + 0.02, LEAD);
    for (let i = 0; i < porch; i++) {
      const v = -w + ((i + 0.5) * 2 * w) / porch;
      const [dx, dz] = from(p, (b + front) / 2, v);
      const r = Math.min(deep / 2, w / porch) * 0.92;
      if (dome) y.dome(dx, top, dz, r, LEAD, 0.7, 12);
      const [px, pz] = from(p, front - 0.4 * side, -w + (i * 2 * w) / porch);
      y.block(px, pz, 0.4, 0.4, p.angle, y0 - 3, top);
    }
    const [mx, mz] = from(p, b, -w - 1.2);
    y.minaret(mx, y.lie.height(mx, mz), mz, minaret);
  };

/** A bath house: many domes, great and small, with little windows of glass in them. */
const hamam: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const wall = p.top - 5;
  banded(y, p.rings, y0, wall);
  y.round(p.rings, wall, wall + 0.3, 0, 1, 6, 1, shade(STONE, 0.9));
  y.cap(p.rings, wall + 0.3, LEAD);
  y.stop(p, wall + 3);
  const [l, w] = [p.long, p.wide];
  const put = (u: number, v: number, r: number): void => {
    const [x, z] = from(p, u, v);
    y.solid.cylinder(x, wall, z, r * 1.06, wall + 0.3 + r * 0.32, r * 1.02, 10, STONE, { capColor: LEAD });
    y.dome(x, wall + 0.3 + r * 0.32, z, r, LEAD, 0.8, 14);
  };
  put(-l * 0.62, -w * 0.42, w * 0.5);
  put(-l * 0.62, w * 0.55, w * 0.38);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++) put(-l * 0.1 + i * l * 0.33, (j - 1) * w * 0.62, w * (i % 2 ? 0.2 : 0.27));
};

/** An inn for caravans: two storeys round a yard. */
const inn =
  (lead: boolean): Builder =>
  (y, p) => {
    const y0 = p.low - 0.5;
    const [outer, inner] = p.rings as [Float32Array, Float32Array | undefined];
    const wall = p.top - 1.6;
    banded(y, [outer], y0, y0 + (wall - y0) * 0.55, 0.6);
    y.round([outer], y0 + (wall - y0) * 0.55, wall, 1, 2, 1, p.house.seed, lead ? STONE : CREAM);
    y.stop(p, wall);
    if (!inner) {
      y.sloped([outer], wall, 0.4, lead ? LEAD : TILES);
      return;
    }
    // The yard is a rectangle as well, near enough, and the roof slopes both ways from a ridge.
    const n = outer.length / 2;
    const near = (x: number, z: number): [number, number] => {
      let best: [number, number] = [x, z];
      let least = Infinity;
      const m = inner.length / 2;
      for (let i = 0; i < m; i++) {
        const [ax, az] = [inner[i * 2]!, inner[i * 2 + 1]!];
        const [bx, bz] = [inner[((i + 1) % m) * 2]!, inner[((i + 1) % m) * 2 + 1]!];
        const [dx, dz] = [bx - ax, bz - az];
        const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        const [qx, qz] = [ax + dx * t, az + dz * t];
        const d = Math.hypot(qx - x, qz - z);
        if (d < least) [least, best] = [d, [qx, qz]];
      }
      return best;
    };
    y.round(
      [inner].map((r) => r.slice()),
      y0,
      wall,
      0,
      2,
      1,
      7,
      CREAM,
    );
    const c = lead ? LEAD : TILES;
    let area = 0;
    for (let i = 0, j = n - 1; i < n; j = i++)
      area += outer[j * 2]! * outer[i * 2 + 1]! - outer[i * 2]! * outer[j * 2 + 1]!;
    const steps: { x: number; z: number }[] = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const long = Math.hypot(outer[j * 2]! - outer[i * 2]!, outer[j * 2 + 1]! - outer[i * 2 + 1]!);
      const k = Math.max(1, Math.round(long / 5));
      for (let m = 0; m < k; m++)
        steps.push({
          x: outer[i * 2]! + ((outer[j * 2]! - outer[i * 2]!) * m) / k,
          z: outer[i * 2 + 1]! + ((outer[j * 2 + 1]! - outer[i * 2 + 1]!) * m) / k,
        });
    }
    if (area > 0) steps.reverse();
    const lit = shade(c, 1.1);
    steps.forEach((a, i) => {
      const b = steps[(i + 1) % steps.length]!;
      const [ia, ib] = [near(a.x, a.z), near(b.x, b.z)];
      const ridge = (s: { x: number; z: number }, t: [number, number]): P3 => [
        (s.x + t[0]) / 2,
        wall + 2.1,
        (s.z + t[1]) / 2,
      ];
      const [ra, rb] = [ridge(a, ia), ridge(b, ib)];
      y.solid.quad([a.x, wall, a.z], [b.x, wall, b.z], rb, ra, c, lit);
      y.solid.quad([ib[0], wall, ib[1]], [ia[0], wall, ia[1]], ra, rb, c, lit);
      if (i % 2) {
        const [x, z] = [a.x * 0.8 + ia[0] * 0.2, a.z * 0.8 + ia[1] * 0.2];
        y.solid.cylinder(x, wall, z, 0.4, wall + 2.6, 0.36, 7, lead ? STONE : WHITE, { cap: false });
        y.solid.cylinder(x, wall + 2.6, z, 0.55, wall + 3.2, 0.05, 7, LEAD, { cap: false });
      }
    });
  };

interface Hall {
  /** The side of v with the columns. */
  side: 1 | -1;
  floors: number;
  wall?: Rgb;
  /** Of the front, how much is taken up by the columns. */
  porch?: number;
  gable?: boolean;
  dome?: Rgb;
  /** Statues along the edge of the roof. */
  figures?: number;
  round?: boolean;
}

/** One of the white halls with columns of ten years ago. */
const classic =
  ({ side, floors, wall = WHITE, porch = 0.5, gable, dome, figures = 0, round: turret }: Hall): Builder =>
  (y, p) => {
    const { long: l, wide: w, top } = p;
    const y0 = p.low - 0.5;
    const foot = p.high + 1;
    y.stop(p);
    y.round(p.rings, y0, foot, 0, 1, 6, 3, shade(wall, 0.86));
    mass(y, p.rings, foot, top, wall, {
      style: 4,
      floors,
      seed: p.house.seed,
      rim: 1.1,
      ledge: wall,
      roof: rgb(0xa9a49b),
    });
    const front = w * side;
    const out = (d: number): number => front + d * side;
    within(y, p, 0, (g) => {
      const band = (y1: number, h: number, d: number, c: Rgb): void => {
        if (!p.square) return;
        for (const s of [-1, 1]) {
          g.box(-l - d, y1, Math.min(s * w, s * (w + d)), l + d, y1 + h, Math.max(s * w, s * (w + d)), c, {
            bottom: true,
          });
          g.box(Math.min(s * l, s * (l + d)), y1, -w, Math.max(s * l, s * (l + d)), y1 + h, w, c, {
            bottom: true,
          });
        }
      };
      band(top - 0.9, 0.35, 0.3, shade(wall, 0.92));
      band(top - 0.2, 0.45, 0.75, wall);
      band(foot + (top - foot) / floors - 0.25, 0.3, 0.25, shade(wall, 0.94));
      const pw = l * porch;
      const [near, far] = [Math.min(out(0), out(4)), Math.max(out(0), out(4))];
      g.box(-pw - 0.6, y0, near, pw + 0.6, foot, far, shade(wall, 0.9));
      for (let i = 0; i < 4; i++) {
        const [a, b] = [out(4), out(4 + (4 - i) * 0.42)];
        g.box(
          -pw,
          y0,
          Math.min(a, b),
          pw,
          y0 + ((foot - y0) * (i + 1)) / 5,
          Math.max(a, b),
          shade(wall, 0.84),
        );
      }
      const beam = top - (gable ? 1.5 : 2.2);
      const n = Math.max(4, Math.round((pw * 2) / 3.1));
      columns(g, -pw + 0.4, pw - 0.4, out(3.2), n, foot, beam, 0.52, wall);
      g.box(-pw - 0.5, beam, near, pw + 0.5, beam + 1.5, far, wall, { bottom: true });
      if (gable)
        pediment(g, -pw - 0.7, pw + 0.7, out(-3), out(4), beam + 1.5, pw * 0.36, wall, shade(LEAD, 0.95));
      for (let i = 0; i < figures; i++) {
        const u = -l * 0.92 + (l * 1.84 * i) / Math.max(1, figures - 1);
        if (gable && Math.abs(u) < pw + 1) continue;
        figure(g, u, top + 1.1, front - 0.5 * side, 2.7, (side * Math.PI) / 2, MARBLE, {
          robe: i % 2 === 0,
          arm: i % 3 ? 'down' : 'up',
        });
      }
    });
    if (dome) {
      const r = Math.min(w * 0.55, 8);
      const [x, z] = from(p, turret ? l - r * 0.9 : 0, turret ? (w - r * 0.9) * side : 0);
      y.solid.cylinder(x, turret ? y0 : top, z, r, top + r * 0.75, r, 20, wall, { cap: false });
      within(y, { x, z, angle: p.angle }, 0, (g) => {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          columns(
            g,
            Math.cos(a) * (r + 0.5),
            Math.cos(a) * (r + 0.5),
            Math.sin(a) * (r + 0.5),
            1,
            top + 1,
            top + r * 0.75,
            0.3,
            wall,
          );
        }
      });
      y.solid.cylinder(x, top + r * 0.75, z, r + 1, top + r * 0.75 + 0.6, r + 1, 20, wall);
      y.dome(x, top + r * 0.75 + 0.6, z, r, dome, 0.95, 20);
      y.solid.cylinder(x, top + r * 1.68, z, r * 0.16, top + r * 2.05, r * 0.14, 8, wall);
      y.dome(x, top + r * 2.05, z, r * 0.17, dome, 1.4, 8);
    }
  };

/** St Clement: no wall at all, but one arch and dome after the other. */
const clement: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const { x, z, angle } = p;
  const pale = rgb(0xf2ead8);
  const brown = rgb(0x8d5a41);
  const r = 13.2;
  y.block(x, z, 14, 14, angle, y0 - 3, p.top + 6);
  y.solid.cylinder(x, y0, z, r, y0 + 7, r, 32, pale, { cap: false });
  y.dome(x, y0 + 7, z, r * 1.02, brown, 0.92, 32);
  y.solid.cylinder(x, y0 + 18.4, z, 2.6, y0 + 20.4, 2.6, 14, pale);
  y.dome(x, y0 + 20.4, z, 2.7, brown, 0.9, 14);
  y.cross(x, y0 + 22.6, z, 3.4, angle);
  // Four great arches with half a dome in each, and four small ones between them.
  for (let i = 0; i < 8; i++) {
    const a = angle + (i * Math.PI) / 4;
    const big = i % 2 === 0;
    const rr = big ? 7.6 : 5;
    const d = big ? 12.6 : 13.4;
    const [cx, cz] = [x + Math.cos(a) * d, z + Math.sin(a) * d];
    y.block(cx, cz, rr * 0.75, rr * 0.75, a, y0 - 3, y0 + (big ? 11 : 7));
    y.solid.cylinder(cx, y0, cz, rr, y0 + (big ? 4.6 : 2.8), rr, 20, pale, { cap: false });
    y.dome(cx, y0 + (big ? 4.6 : 2.8), cz, rr * 1.02, brown, 0.98, 20);
    y.solid.at = frame(cx + Math.cos(a) * (rr - 0.6), y0, cz + Math.sin(a) * (rr - 0.6), a + Math.PI / 2);
    const g = y.solid;
    const h = big ? 4.2 : 2.6;
    // The rim of the arch stands out white, with glass in it.
    const w = rr * 0.66;
    const steps = 12;
    for (let k = 0; k < steps; k++) {
      const at = (j: number, q: number): P3 => {
        const t = Math.PI * (1 - j / steps);
        return [Math.cos(t) * w * q, h + Math.sin(t) * w * q, -1.35];
      };
      const toward = (v: P3, by: number): P3 => [v[0], v[1], v[2] + by];
      for (const [q0, q1, tone] of [
        [0.86, 1.12, WHITE],
        [0.02, 0.86, GLASS],
      ] as const) {
        const by = -0.4;
        g.quad(
          toward(at(k, q0), by),
          toward(at(k + 1, q0), by),
          toward(at(k + 1, q1), by),
          toward(at(k, q1), by),
          tone,
        );
      }
      g.quad(
        toward(at(k, 1.12), 0),
        toward(at(k, 1.12), -0.4),
        toward(at(k + 1, 1.12), -0.4),
        toward(at(k + 1, 1.12), 0),
        WHITE,
      );
    }
    g.reset();
  }
  // The belfry stands by itself.
  const [bx, bz] = from(p, p.long + 13, -p.wide - 4);
  const by = y.lie.height(bx, bz);
  for (const [u, v] of [
    [-1.6, -1.6],
    [1.6, -1.6],
    [1.6, 1.6],
    [-1.6, 1.6],
  ] as const) {
    y.solid.at = frame(bx, by, bz, angle);
    y.solid.box(u - 0.45, -1, v - 0.45, u + 0.45, 38, v + 0.45, pale);
  }
  for (const h of [8, 16, 24, 31, 37.4])
    y.solid.box(-2.1, h, -2.1, 2.1, h + 0.7, 2.1, pale, { bottom: true });
  y.solid.reset();
  y.dome(bx, by + 38, bz, 2.2, brown, 1, 12);
  y.cross(bx, by + 40, bz, 3, angle);
  y.block(bx, bz, 2.1, 2.1, angle, by - 3, by + 40);
};

/** The old station, broken off where the earthquake left it, with its clock at 5:17. */
const station: Builder = (y, p) => {
  const { long: l, wide: w } = p;
  const y0 = p.low - 0.5;
  const pale = rgb(0xeadcc0);
  const h = p.top;
  y.stop(p, h + 5);
  // The hall in the middle, with three tall windows, and a wing to either side.
  mass(y, rect(p, -l, -w * 0.72, -l * 0.28, w * 0.7), y0, h, pale, {
    style: 2,
    floors: 2,
    seed: 9,
    rim: 0.9,
  });
  mass(y, rect(p, l * 0.2, -w * 0.72, l * 0.82, w * 0.7), y0, h, pale, {
    style: 2,
    floors: 2,
    seed: 9,
    rim: 0.9,
  });
  mass(y, rect(p, -l * 0.28, -w, l * 0.2, w), y0, h + 5, shade(pale, 1.03), { rim: 0.8 });
  within(y, p, y0, (g) => {
    const m = -l * 0.04;
    for (const k of [-1, 0, 1]) {
      const u = m + k * 4.9;
      const v = -w - 0.06;
      g.box(u - 1.8, 1, v - 0.25, u + 1.8, 9.6, v, GLASS, { top: WHITE });
      for (const e of [-1.9, 0, 1.75]) g.box(u + e, 0.6, v - 0.45, u + e + 0.16, 9.9, v, WHITE);
      for (const e of [4, 7]) g.box(u - 1.8, e, v - 0.4, u + 1.8, e + 0.14, v, WHITE);
    }
    // The clock, up by the corner of the hall.
    const [cu, cv, cy, r] = [m, -w - 0.1, h - y0 + 2.4, 1.95];
    const disc = (rr: number, out: number, c: Rgb): void => {
      for (let i = 0; i < 24; i++) {
        const at = (j: number): P3 => [
          cu + Math.cos((j / 24) * Math.PI * 2) * rr,
          cy + Math.sin((j / 24) * Math.PI * 2) * rr,
          cv - out,
        ];
        g.tri(at(i + 1), at(i), [cu, cy, cv - out], c);
      }
    };
    disc(r + 0.22, 0.1, DARK);
    disc(r, 0.16, WHITE);
    // Seen from the front, u runs to the left.
    const hand = (turn: number, long: number, wide: number): void => {
      const a = turn * Math.PI * 2;
      g.beam([cu, cy, cv - 0.24], [cu - Math.sin(a) * long, cy + Math.cos(a) * long, cv - 0.24], wide, DARK);
    };
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beam(
        [cu + Math.sin(a) * r * 0.82, cy + Math.cos(a) * r * 0.82, cv - 0.2],
        [cu + Math.sin(a) * r * 0.95, cy + Math.cos(a) * r * 0.95, cv - 0.2],
        0.05,
        DARK,
      );
    }
    hand((5 + 17 / 60) / 12, r * 0.52, 0.09);
    hand(17 / 60, r * 0.8, 0.065);
    // The far end was never put back: the wall just stops, in steps.
    let u = l * 0.82;
    for (const [tall, wide] of [
      [7.4, 1.7],
      [5.2, 1.4],
      [6, 1.1],
      [2.9, 1.8],
      [1.2, 1.5],
    ] as const) {
      const end = Math.min(l, u + wide);
      g.box(u, 0, -w * 0.72, end, tall, -w * 0.72 + 0.5, shade(BRICK, 0.95), { top: BRICK });
      g.box(u, 0, w * 0.7 - 0.5, end, tall * 0.7, w * 0.7, shade(BRICK, 0.95), { top: BRICK });
      u = end;
    }
    g.box(-l * 0.32, h - y0 + 0.2, -w - 1.4, l * 0.24, h - y0 + 0.5, -w * 0.72, WHITE, { bottom: true });
  });
};

/** The post office: a drum of concrete with ribs that open like a flower. */
const post: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const c = rgb(0xb9ae9f);
  const { x, z, angle } = p;
  y.block(x, z, 18, 18, angle, y0 - 3, y0 + 16);
  y.block(x, z, 18, 18, angle + Math.PI / 4, y0 - 3, y0 + 16);
  const g = y.solid;
  mass(y, round(p, 0, 0, 19, 32), y0, y0 + 5, shade(c, 0.94), { style: 3, floors: 1, rim: 1.2, ledge: c });
  mass(y, round(p, 0, 0, 14.5, 32), y0 + 5, y0 + 12, GLASS, { style: 0, floors: 2, rim: 0 });
  y.dome(x, y0 + 12, z, 14.6, shade(c, 0.95), 0.3, 32);
  g.cylinder(x, y0 + 15.5, z, 3, y0 + 18.6, 3.8, 12, c, { capColor: GLASS });
  const n = 20;
  for (let i = 0; i < n; i++) {
    const a = angle + (i / n) * Math.PI * 2;
    g.at = frame(x, y0, z, a);
    // A petal: from the ground outwards and up, and back in over the roof.
    const rib = [
      [17.6, 0, 1.5],
      [16.4, 6, 1.3],
      [17.2, 10.5, 1.2],
      [19.6, 15.2, 1],
      [16.2, 16.6, 0.9],
      [9, 15.6, 0.7],
    ] as const;
    for (let k = 0; k + 1 < rib.length; k++) {
      const [[ax, ay, at], [bx, by, bt]] = [rib[k]!, rib[k + 1]!];
      const [w0, w1] = [at * 0.55, bt * 0.55];
      const [dx, dy] = [bx - ax, by - ay];
      const l = Math.hypot(dx, dy);
      const [nx, ny] = [(dy / l) * at * 0.6, (-dx / l) * at * 0.6];
      const q = (s: number, t: number, e: number): P3 =>
        e ? [bx + nx * s, by + ny * s, w1 * t] : [ax + nx * s, ay + ny * s, w0 * t];
      g.quad(q(1, 1, 0), q(1, -1, 0), q(1, -1, 1), q(1, 1, 1), c);
      g.quad(q(-1, -1, 0), q(-1, 1, 0), q(-1, 1, 1), q(-1, -1, 1), shade(c, 0.85));
      g.quad(q(-1, 1, 0), q(1, 1, 0), q(1, 1, 1), q(-1, 1, 1), shade(c, 0.95));
      g.quad(q(1, -1, 0), q(-1, -1, 0), q(-1, -1, 1), q(1, -1, 1), shade(c, 0.9));
    }
  }
  g.reset();
  // The wing with the counters, and the tower with the mast behind.
  mass(y, rect(p, -p.long * 1.02, -5, -14, 7), y0, y0 + 9, c, { style: 3, floors: 2 });
  stop(y, p, -p.long, -5, -14, 7, y0 - 3, y0 + 9);
};

/** The opera: slabs of white stone, tipped against each other like ice on a river. */
const opera: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const c = rgb(0xf5f2ec);
  y.stop(p, y0 + 9);
  const [l, w] = [p.long, p.wide];
  // Low walls about all of it, and a roof that rises from the street.
  y.round(p.rings, y0, y0 + 2.6, 0, 1, 6, 2, c);
  y.cap(p.rings, y0 + 2.6, shade(c, 0.96));
  /** A slab: four corners on the ground plan, each with its own height. */
  const slab = (points: readonly (readonly [number, number, number])[], tone: number, glass = -1): void => {
    within(y, p, y0, (g) => {
      const at = points.map(([u, v, h]): P3 => [u * l, h, v * w]);
      g.quad(at[3]!, at[2]!, at[1]!, at[0]!, shade(c, tone));
      at.forEach((a, i) => {
        const b = at[(i + 1) % 4]!;
        const side = i === glass ? GLASS : shade(c, tone * 0.93);
        g.quad([b[0], 2, b[2]], [a[0], 2, a[2]], a, b, side);
        g.quad([a[0], 2, a[2]], [b[0], 2, b[2]], b, a, side);
      });
    });
  };
  slab(
    [
      [-0.18, -0.52, 9],
      [0.34, -0.5, 14],
      [0.3, 0.42, 19],
      [-0.16, 0.36, 12],
    ],
    1,
    1,
  );
  slab(
    [
      [0.02, -0.34, 17],
      [0.3, -0.36, 23],
      [0.27, 0.2, 24.5],
      [0.02, 0.18, 18],
    ],
    0.97,
  );
  slab(
    [
      [-0.72, -0.4, 2.7],
      [-0.12, -0.46, 11],
      [-0.14, 0.3, 13],
      [-0.7, 0.2, 2.7],
    ],
    1.02,
  );
  slab(
    [
      [0.3, -0.48, 12],
      [0.74, -0.3, 3],
      [0.7, 0.22, 3],
      [0.3, 0.4, 14],
    ],
    0.98,
  );
  slab(
    [
      [-0.95, -0.24, 6],
      [-0.66, -0.3, 8],
      [-0.66, 0.16, 7],
      [-0.93, 0.1, 2.7],
    ],
    1,
    3,
  );
};

/** The Sobranie: heavy and square, and since not long ago with domes of glass. */
const parliament: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const c = rgb(0xe9dfcb);
  const [l, w, h] = [p.long, p.wide, p.top];
  y.stop(p);
  mass(y, p.rings, y0, h, c, { style: 4, floors: 3, seed: 6, rim: 1, ledge: c });
  within(y, p, 0, (g) => {
    const v = w;
    const pw = l * 0.24;
    g.box(-pw, y0, v - 1, pw, p.high + 1.2, v + 4.5, shade(c, 0.9));
    for (let i = 0; i < 5; i++)
      g.box(-pw * 0.8, y0, v + 4.5, pw * 0.8, p.high + 1 - i * 0.24, v + 5 + i * 0.4, shade(c, 0.86));
    columns(g, -pw + 0.8, pw - 0.8, v + 3.4, 8, p.high + 1.2, h - 1.6, 0.62, c);
    g.box(-pw - 0.4, h - 1.6, v - 1, pw + 0.4, h + 1.4, v + 4.4, c, { bottom: true });
    g.box(-pw + 1, h + 1.4, v - 9, pw - 1, h + 3.6, v + 2.6, c);
  });
  const lantern = (u: number, v: number, r: number): void => {
    const [x, z] = from(p, u, v);
    y.solid.cylinder(x, h, z, r * 1.08, h + r * 0.5, r * 1.08, 20, c);
    y.solid.cylinder(x, h + r * 0.5, z, r, h + r * 0.75, r, 20, GLASS, { cap: false });
    y.dome(x, h + r * 0.75, z, r, rgb(0x9cc4cf), 0.85, 20);
    y.solid.at = frame(x, h + r * 0.75, z, p.angle);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      for (let k = 0; k < 4; k++) {
        const at = (j: number): P3 => {
          const t = (j / 4) * (Math.PI / 2);
          return [
            Math.cos(a) * Math.cos(t) * r * 1.02,
            Math.sin(t) * r * 0.88,
            Math.sin(a) * Math.cos(t) * r * 1.02,
          ];
        };
        y.solid.beam(at(k), at(k + 1), 0.09, WHITE);
      }
    }
    y.solid.reset();
    y.solid.cylinder(x, h + r * 1.58, z, 0.08, h + r * 1.58 + 3, 0.05, 5, GOLD);
  };
  lantern(0, 0, 9.5);
  for (const s of [-1, 1]) lantern(s * l * 0.72, w * 0.42, 5.2);
};

/** The government: a sober block that was given columns, and a great many of them. */
const government: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const foot = p.high + 1;
  y.stop(p);
  y.round(p.rings, y0, foot, 0, 1, 6, 3, shade(WHITE, 0.86));
  mass(y, p.rings, foot, p.top, WHITE, { style: 4, floors: 4, seed: 5, rim: 1.2, ledge: WHITE });
  const ring = p.rings[0]!;
  const n = ring.length / 2;
  let area = 0;
  for (let i = 0, j = n - 1; i < n; j = i++)
    area += ring[j * 2]! * ring[i * 2 + 1]! - ring[i * 2]! * ring[j * 2 + 1]!;
  for (let i = 0; i < n; i++) {
    const [a, b] = area > 0 ? [(i + 1) % n, i] : [i, (i + 1) % n];
    const [ax, az, bx, bz] = [ring[a * 2]!, ring[a * 2 + 1]!, ring[b * 2]!, ring[b * 2 + 1]!];
    const long = Math.hypot(bx - ax, bz - az);
    if (long < 11) continue;
    y.solid.at = frame((ax + bx) / 2, 0, (az + bz) / 2, Math.atan2(bz - az, bx - ax));
    const g = y.solid;
    columns(g, -long / 2 + 1, long / 2 - 1, 0.7, Math.round(long / 3.4), foot, p.top - 1, 0.5, WHITE);
    g.box(-long / 2, p.top - 1, 0, long / 2, p.top + 0.6, 1.5, WHITE, { bottom: true });
    g.box(-long / 2, y0, 0, long / 2, foot, 1.5, shade(WHITE, 0.88));
    if (long > 20) pediment(g, -long * 0.3, long * 0.3, -2, 1.6, p.top + 0.6, long * 0.1, WHITE, LEAD);
  }
  y.solid.reset();
};

/** Four and a half hundred feet of flats with a crown on them. */
const cevahir: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const c = rgb(0xe6d8c0);
  const dark = rgb(0x9c6a50);
  y.stop(p);
  y.round(p.rings, y0, y0 + 7, 0, 1, SHOPS, 4, c);
  y.round(p.rings, y0 + 7, p.top - 6, 2, 40, 2, p.house.mark, c);
  y.round(p.rings, p.top - 6, p.top, 0, 2, 0, 3, dark);
  y.cap(p.rings, p.top, shade(c, 0.8));
  within(y, p, 0, (g) => {
    // Ribs of brick red all the way up.
    for (const u of [-0.98, -0.34, 0.34, 0.98])
      for (const s of [-1, 1]) {
        const v = s * p.wide * (Math.abs(u) > 0.9 ? 0.62 : 0.97);
        g.box(u * p.long - 0.9, y0, v - 0.55, u * p.long + 0.9, p.top + 2, v + 0.55, dark);
      }
    g.box(-p.long * 0.42, p.top, -p.wide * 0.5, p.long * 0.42, p.top + 5.5, p.wide * 0.5, c, { top: dark });
    g.box(-p.long * 0.48, p.top + 5.5, -p.wide * 0.6, p.long * 0.48, p.top + 6.4, p.wide * 0.6, dark, {
      bottom: true,
    });
    g.beam([0, p.top + 6, 0], [0, p.top + 17, 0], 0.18, rgb(0xd9d5cc));
  });
};

/** Universal Hall: a dome like a tent, faceted, over a ring of glass. */
const universal: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  y.stop(p, y0 + 9);
  y.round(p.rings, y0, y0 + 4.4, 1, 2, 3, 4, WHITE);
  y.round(p.rings, y0 + 4.4, y0 + 5.4, 0, 1, 6, 4, rgb(0xb9543c));
  y.cap(p.rings, y0 + 5.4, shade(WHITE, 0.9));
  const [x, z] = [p.x, p.z];
  const r = 19.5;
  y.solid.cylinder(x, y0 + 5, z, r, y0 + 8, r, 20, GLASS, { cap: false });
  const rows = [
    [r + 1.4, 8],
    [r * 0.86, 11.4],
    [r * 0.5, 14.6],
    [3, 16],
  ] as const;
  const c = rgb(0xdfe3e2);
  for (let k = 0; k + 1 < rows.length; k++)
    for (let i = 0; i < 20; i++) {
      const at = (j: number, m: number): P3 => {
        const a = (j / 20) * Math.PI * 2;
        const [rr, h] = rows[m]!;
        return [x + Math.cos(a) * rr, y0 + h, z + Math.sin(a) * rr];
      };
      y.solid.quad(at(i + 1, k), at(i, k), at(i, k + 1), at(i + 1, k + 1), shade(c, i % 2 ? 1 : 0.9));
    }
  y.solid.cylinder(x, y0 + 15.6, z, 3.2, y0 + 17.6, 2.6, 12, GLASS);
};

/** Boxes of white marble, moved up and down against each other. */
const cubes =
  (floors: number, c: Rgb = WHITE): Builder =>
  (y, p) => {
    const y0 = p.low - 0.5;
    y.stop(p);
    const step = (p.top - y0) / (floors + 1);
    y.round(p.rings, y0, y0 + step, 0, 1, 3, 4, shade(c, 0.88));
    mass(y, p.rings, y0 + step, p.top - step * 0.4, c, { style: 6, rim: 1, ledge: c, roof: shade(c, 0.86) });
    const [a, b, d, e] = inset(p, 0);
    // Skylights, and halls that are higher than the others.
    if (!p.square) return;
    mass(y, rect(p, a * 0.5, b * 0.7, d * 0.2, e * 0.5), p.top - step * 0.4, p.top + step * 0.7, c, {
      roof: GLASS,
    });
  };

/** The arena for handball: a great shell over glass. */
const arena: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  const [l, w] = [p.long, p.wide];
  y.stop(p);
  y.round(p.rings, y0, y0 + 9, 0, 2, 0, 4, rgb(0x7fa0b2));
  y.round(p.rings, y0 + 9, y0 + 13, 0, 1, 6, 4, rgb(0xe3e2dc));
  y.cap(p.rings, y0 + 13, rgb(0xc9ccca));
  within(y, p, y0 + 13, (g) => {
    const n = 12;
    const at = (k: number, u: number): P3 => {
      const t = k / n;
      return [u * (0.94 - 0.1 * Math.sin(Math.PI * t)), Math.sin(Math.PI * t) * 8, (t * 2 - 1) * w * 0.96];
    };
    for (let k = 0; k < n; k++) {
      const c = k % 2 ? rgb(0xd9dad5) : rgb(0xcfd1cd);
      g.quad(at(k + 1, -l), at(k + 1, l), at(k, l), at(k, -l), c);
      for (const s of [-1, 1]) {
        const [a, b]: [P3, P3] = [at(k, s * l), at(k + 1, s * l)];
        const [c0, d0]: [P3, P3] = [
          [a[0], 0, a[2]],
          [b[0], 0, b[2]],
        ];
        if (s > 0) g.quad(d0, c0, a, b, GLASS);
        else g.quad(c0, d0, b, a, GLASS);
      }
    }
    for (const u of [-0.6, -0.2, 0.2, 0.6])
      for (let k = 0; k < n; k++) {
        const [a, b] = [at(k, u * l), at(k + 1, u * l)];
        g.beam([a[0], a[1] + 0.5, a[2]], [b[0], b[1] + 0.5, b[2]], 0.35, rgb(0xd8a23a));
      }
  });
};

/** The clock tower on its mound. */
const clock: Builder = (y, p) => {
  const y0 = y.lie.height(p.x, p.z) - 1;
  const { x, z, angle } = p;
  const g = y.solid;
  const c = rgb(0xc07a58);
  y.block(x, z, 4, 4, angle, y0 - 2, y0 + 37);
  g.at = frame(x, y0, z, angle);
  g.box(-4.1, 0, -4.1, 4.1, 15, 4.1, rgb(0xcbb69a), { base: rgb(0xb8a58c) });
  g.box(-4.4, 15, -4.4, 4.4, 15.6, 4.4, STONE, { bottom: true });
  g.cylinder(0, 15.6, 0, 3.9, 27, 3.7, 6, c, { cap: false });
  g.cylinder(0, 27, 0, 4.4, 27.7, 4.4, 6, STONE);
  g.cylinder(0, 27.7, 0, 3.3, 31.6, 3.2, 8, c, { cap: false });
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    const [s, t] = [Math.cos(a), Math.sin(a)];
    g.beam([s * 3.05, 28.4, t * 3.05], [s * 3.02, 30.8, t * 3.02], 0.55, DARK);
  }
  g.cylinder(0, 31.6, 0, 3.8, 32, 3.8, 8, STONE);
  g.cylinder(0, 32, 0, 3.6, 36.8, 0.1, 8, LEAD, { cap: false });
  g.reset();
  y.cross(x, y0 + 36.6, z, 1.6, angle, GOLD);
};

/** Holocaust memorial and others of sheer glass and stone. */
const prism =
  (c: Rgb): Builder =>
  (y, p) => {
    const y0 = p.low - 0.5;
    y.stop(p);
    y.round(p.rings, y0, p.top, 0, 3, 0, 8, c);
    y.round(p.rings, p.top, p.top + 1.4, 0, 1, 6, 8, shade(WHITE, 0.95));
    y.cap(p.rings, p.top + 0.9, shade(c, 0.8));
    within(y, p, 0, (g) => {
      for (const s of [-1, 1]) {
        const v = s * (p.wide + 0.2);
        for (let i = 0; i <= 6; i++) {
          const u = -p.long + (i * p.long) / 3;
          g.beam([u, y0, v], [u + (i % 2 ? 3 : -3), p.top, v], 0.28, WHITE);
        }
      }
    });
  };

/** The tower on the ridge: a shaft, a pod with a view, and masts. */
const tower: Builder = (y, p) => {
  const y0 = p.low - 1;
  const g = y.solid;
  const c = rgb(0xd9d6cf);
  const { x, z } = p;
  y.block(x, z, 5, 5, 0, y0 - 2, y0 + 150);
  mass(y, round(p, 0, 0, 12.5, 20), y0, y0 + 6, c, { style: 3, floors: 1 });
  y.block(x, z, 10, 10, p.angle, y0 - 2, y0 + 6);
  g.cylinder(x, y0, z, 5.2, y0 + 92, 3.2, 16, c, { cap: false });
  g.cylinder(x, y0 + 84, z, 3.4, y0 + 91, 10.5, 24, shade(c, 0.85), { cap: false });
  g.cylinder(x, y0 + 91, z, 10.5, y0 + 98, 10.8, 24, GLASS, { cap: false });
  g.cylinder(x, y0 + 98, z, 11.4, y0 + 99.4, 11.4, 24, WHITE);
  g.cylinder(x, y0 + 99.4, z, 8, y0 + 105, 7, 20, GLASS, { capColor: c });
  g.cylinder(x, y0 + 105, z, 2.2, y0 + 122, 1.6, 10, c);
  for (let i = 0; i < 6; i++)
    g.cylinder(
      x,
      y0 + 122 + i * 5.4,
      z,
      0.75 - i * 0.09,
      y0 + 127.4 + i * 5.4,
      0.7 - i * 0.09,
      8,
      i % 2 ? WHITE : rgb(0xc0392b),
    );
};

/** St Spas hides in the ground; all that is seen of it is a low roof and a wooden belfry. */
const spas: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  y.stop(p, y0 + 5);
  y.round(p.rings, y0, y0 + 3.2, 0, 1, 1, 3, STONE);
  y.pitched(p, y0 + 3.2, 0.42, true, TILES, STONE, 0.7);
  const [x, z] = from(p, p.long + 4, 0);
  const g = y.solid;
  g.at = frame(x, y.lie.height(x, z), z, p.angle);
  g.box(-1.9, -1, -1.9, 1.9, 5, 1.9, STONE);
  const wood = rgb(0x8a5f41);
  for (const [u, v] of [
    [-1.6, -1.6],
    [1.6, -1.6],
    [1.6, 1.6],
    [-1.6, 1.6],
  ] as const)
    g.box(u - 0.16, 5, v - 0.16, u + 0.16, 8.6, v + 0.16, wood);
  g.cylinder(0, 6.6, 0, 0.55, 7.8, 0.2, 9, GOLD);
  g.cylinder(0, 8.6, 0, 3.1, 11, 0.05, 4, TILES, { cap: false });
  g.reset();
  y.block(x, z, 1.9, 1.9, p.angle, y0 - 2, y0 + 9);
};

/** The station of 1981: tracks high up between shells of concrete. */
const transit: Builder = (y, p) => {
  const y0 = p.low - 0.5;
  y.stop(p);
  y.round(p.rings, y0, y0 + 5, 0, 1, SHOPS, 4, CONCRETE);
  mass(y, p.rings, y0 + 5, p.top, CONCRETE, { style: 3, floors: 2, rim: 1.2 });
  within(y, p, p.top + 1.2, (g) => {
    const n = 8;
    for (let i = 0; i < 9; i++) {
      const u0 = -p.long + (i * 2 * p.long) / 9;
      const u1 = u0 + (2 * p.long) / 9 - 0.5;
      for (let k = 0; k < n; k++) {
        const at = (j: number, r: number): P3 => {
          const a = Math.PI * (1 - j / n);
          return [0, Math.sin(a) * 6.4 * r, Math.cos(a) * p.wide * r];
        };
        const [a, b] = [at(k, 1), at(k + 1, 1)];
        g.quad([u1, a[1], a[2]], [u0, a[1], a[2]], [u0, b[1], b[2]], [u1, b[1], b[2]], shade(CONCRETE, 1.05));
        g.quad([u0, a[1], a[2]], [u1, a[1], a[2]], [u1, b[1], b[2]], [u0, b[1], b[2]], shade(CONCRETE, 0.7));
      }
    }
  });
};

/** By the numbers that `tools/skopje/whole.py` gives them. */
const MARKS: Partial<Record<number, Builder>> = {
  3: classic({ side: -1, floors: 2, porch: 0.62, gable: true, figures: 8 }),
  4: classic({ side: 1, floors: 3, wall: CREAM, porch: 0.3, gable: true, dome: rgb(0x8d6a55), figures: 9 }),
  5: post,
  6: opera,
  8: station,
  9: clement,
  10: mosque({ minaret: 42, porch: 3 }),
  11: mosque({ minaret: 30, porch: 5 }),
  12: clock,
  13: hamam,
  14: inn(false),
  15: inn(false),
  16: inn(true),
  17: parliament,
  18: government,
  19: cevahir,
  20: cevahir,
  21: cevahir,
  22: cevahir,
  23: tower,
  24: transit,
  25: cubes(3),
  26: cubes(2),
  27: cubes(1),
  28: cubes(2, rgb(0xe4dccd)),
  29: prism(rgb(0x7c8f95)),
  30: classic({ side: -1, floors: 3, wall: CREAM, porch: 0.55, figures: 8 }),
  32: mosque({ dome: false, minaret: 27, porch: 3 }),
  33: mosque({ dome: false, minaret: 38, porch: 4 }),
  34: mosque({ dome: false, minaret: 48, porch: 5 }),
  36: mosque({ minaret: 24, porch: 3 }),
  37: universal,
  38: arena,
  39: spas,
  42: classic({ side: -1, floors: 4, porch: 0.4, dome: COPPER, figures: 0 }),
  43: classic({ side: 1, floors: 4, porch: 0.62, gable: true, figures: 12 }),
  44: classic({ side: 1, floors: 3, porch: 0.42, dome: COPPER, round: true, figures: 10 }),
};

/** Puts up a landmark. Returns whether it is one that is known here. */
export function build(y: Yard, p: Plot): boolean {
  const one = MARKS[p.house.mark];
  one?.(y, p);
  return !!one;
}
