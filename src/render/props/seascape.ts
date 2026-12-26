/** Islets, a lighthouse and sailing boats: something to look at from the coast road. */
import { Group, Mesh } from 'three';
import { clamp01, lerp, noise2, Rng } from '../../core/math';
import { bar, lathe, lens, roundBox, sheet, steps, torus, unit3 } from '../curves';
import { blend, frame, GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';
import { HEADING, onStraight } from '../../world/plain';
import { surfaceMaterial } from '../materials';

const WOOD = rgb(0xa9764e);
const UP: P3 = [0, 1, 0];

/** Sheet from a point function, with normals away from `inside`. */
function skin(
  g: GeoBuilder,
  rows: number,
  cols: number,
  f: (u: number, v: number) => P3,
  inside: P3,
  color: (p: P3) => Rgb,
): void {
  const e = 0.01;
  sheet(
    g,
    rows + 1,
    cols + 1,
    (i, j) => {
      const u = i / rows;
      const v = j / cols;
      const p = f(u, v);
      const a = f(Math.min(1, u + e), v);
      const b = f(Math.max(0, u - e), v);
      const c = f(u, v + e);
      const d = f(u, v - e);
      const s: P3 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      const t: P3 = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
      const n = unit3([s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]]);
      const out = n[0] * (p[0] - inside[0]) + n[1] * (p[1] - inside[1]) + n[2] * (p[2] - inside[2]);
      return { p, n: out < 0 ? [-n[0], -n[1], -n[2]] : n };
    },
    color,
  );
}

export function createSeascape(): Group {
  const g = new GeoBuilder();
  const rock = rgb(0xc9a287);
  const dark = rgb(0x9b8080);
  const grass = rgb(0xa7ae52);
  const islet = (x: number, z: number, r: number, h: number, seed: number): void => {
    g.at = frame(x, -3, z, seed);
    const f = (u: number, v: number): P3 => {
      const a = v * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const lump =
        1 + 0.2 * noise2(c * 1.7 + seed, s * 1.7, 21) + 0.07 * noise2(c * 5 + u * 4, s * 5 + seed, 22);
      const q = r * 1.12 * Math.cos((u * Math.PI) / 2) ** 0.62 * lump;
      return [
        c * q,
        (3 + h) * Math.sin((u * Math.PI) / 2) ** 0.9 * (0.94 + 0.1 * noise2(c * 2, s * 2 + u * 3, seed)),
        s * q,
      ];
    };
    skin(g, 14, 40, f, [0, h * 0.3, 0], (p) => {
      const t = p[1] / (3 + h);
      const stone = blend(rock, dark, 0.5 + 0.5 * noise2(p[0] * 0.25, p[1] * 0.8 + p[2] * 0.25, 23));
      return blend(
        stone,
        grass,
        Math.max(0, Math.min(1, (t - 0.72 + 0.12 * noise2(p[0] * 0.2, p[2] * 0.2, 24)) * 6)),
      );
    });
  };
  islet(-250, 640, 20, 5, 3);
  islet(290, 768, 30, 11, 5);
  islet(326, 792, 18, 7, 6);
  islet(-560, 690, 30, 11, 8);
  islet(-700, 1590, 60, 26, 9);
  islet(640, 1660, 46, 20, 10);

  g.at = frame(-250, 4.6, 640);
  lighthouse(g);

  const group = new Group();
  const mesh = new Mesh(g.build(), surfaceMaterial({ mottle: 0.08 }));
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

/** A lighthouse with red and white bands, and the cottage of its keeper beside it. */
export function lighthouse(g: GeoBuilder): void {
  const white = rgb(0xfdf4e3);
  const red = rgb(0xdb5a3f);
  const radius = (t: number): number => 2.5 - 1.4 * t ** 0.7;
  for (let i = 0; i < 6; i++) {
    lathe(
      g,
      [0, 0, 0],
      UP,
      steps(i / 6, (i + 1) / 6, 3).map((t) => [radius(t), t * 18] as const),
      26,
      i % 2 ? red : white,
    );
  }
  lathe(
    g,
    [0, 17.9, 0],
    UP,
    [
      [1.1, -0.5],
      [1.5, 0],
      [1.85, 0.15],
      [1.85, 0.38],
      [0.9, 0.4],
    ],
    26,
    white,
  );
  torus(g, [0, 19.2, 0], UP, 1.75, 0.045, rgb(0x5b5057), 28, 5);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    bar(
      g,
      [
        [Math.cos(a) * 1.75, 18.25, Math.sin(a) * 1.75],
        [Math.cos(a) * 1.75, 19.2, Math.sin(a) * 1.75],
      ],
      0.03,
      rgb(0x5b5057),
      4,
    );
  }
  g.glow = 1;
  lathe(
    g,
    [0, 18.3, 0],
    UP,
    [
      [0.85, 0],
      [0.9, 0.9],
      [0.85, 1.7],
    ],
    18,
    rgb(0xffe9b0),
  );
  g.glow = 0;
  lathe(
    g,
    [0, 19.9, 0],
    UP,
    [
      [1.15, 0],
      [1.05, 0.35],
      [0.7, 0.8],
      [0.25, 1.1],
      [0.12, 1.25],
      [0.14, 1.4],
      [0, 1.5],
    ],
    20,
    red,
  );
  // Keeper's cottage with a vaulted roof.
  g.box(2.4, 0, -2, 7.4, 2.9, 2, white);
  sheet(
    g,
    2,
    13,
    (i, j) => {
      const a = (j / 12) * Math.PI;
      return {
        p: [i ? 7.7 : 2.1, 2.85 + 1.35 * Math.sin(a), Math.cos(a) * 2.3],
        n: [0, Math.sin(a), Math.cos(a) * 0.6],
      };
    },
    red,
  );
  for (const s of [-1, 1]) {
    sheet(
      g,
      2,
      13,
      (i, j) => {
        const a = (j / 12) * Math.PI;
        return {
          p: [s > 0 ? 7.4 : 2.4, i ? 2.85 + 1.35 * Math.sin(a) : 2.85, Math.cos(a) * 2.2],
          n: [s, 0, 0],
        };
      },
      white,
    );
  }
  for (const x of [3.6, 6.2]) lens(g, [x, 1.6, 2.01], [0, 0, 1], 0.4, 0.05, rgb(0x4c5f78), 16, 2);
}

const HULLS = [0xfaf0dc, 0x4f7f9b, 0xd9593f, 0x3b8583] as const;

function sailingBoat(tint: number): GeoBuilder {
  const g = new GeoBuilder();
  const hull = rgb(HULLS[tint % HULLS.length]!);
  /** Half-breadth and sheer along the boat. */
  const plan = (u: number): { x: number; w: number; top: number } => ({
    x: lerp(-3.3, 4.5, u),
    w: 1.3 * Math.sin(Math.PI * Math.min(1, 0.3 + u * 0.7) ** 1.15) ** 0.75 + 0.015,
    top: 0.95 + 0.42 * (u - 0.35) ** 2 * 2,
  });
  for (const s of [1, -1]) {
    skin(
      g,
      14,
      6,
      (u, v) => {
        const p = plan(u);
        const a = (Math.max(0, Math.min(1, v)) * Math.PI) / 2;
        return [p.x, -0.45 + (p.top + 0.45) * Math.sin(a) ** 1.1, s * p.w * (1 - (1 - Math.sin(a)) ** 2.2)];
      },
      [0.5, 0.6, 0],
      (p) => (p[1] > 0.8 ? shade(hull, 1.1) : p[1] < 0.18 ? shade(hull, 0.6) : hull),
    );
    bar(
      g,
      steps(0, 1, 14).map((u): P3 => [plan(u).x, plan(u).top, s * plan(u).w]),
      0.055,
      WOOD,
      5,
    );
  }
  sheet(
    g,
    15,
    2,
    (r, j) => {
      const p = plan(r / 14);
      return { p: [p.x, p.top - 0.14, (j ? 1 : -1) * p.w * 0.97], n: UP };
    },
    WOOD,
  );
  lathe(
    g,
    [-0.9, 0.9, 0],
    UP,
    [
      [0.75, 0],
      [0.72, 0.4],
      [0.45, 0.62],
      [0, 0.7],
    ],
    14,
    rgb(0xfaf0dc),
  );
  bar(
    g,
    [
      [0.55, 0.9, 0],
      [0.55, 8.6, 0],
    ],
    (t) => 0.06 - 0.03 * t,
    WOOD,
    6,
  );
  bar(
    g,
    [
      [0.55, 1.65, 0],
      [-3.0, 1.85, 0.35],
    ],
    0.045,
    WOOD,
    6,
  );
  // Bellied sails.
  const sail = rgb(tint % 3 === 2 ? 0xf2b5a0 : 0xfdf4e3);
  const cut = (a: P3, b: P3, c: P3, belly: number): void => {
    for (const k of [1, -1]) {
      sheet(
        g,
        7,
        6,
        (r, j) => {
          const v = r / 6;
          const u = j / 5;
          const l = [0, 1, 2].map((m) => lerp(a[m]!, c[m]!, v));
          const q = [0, 1, 2].map((m) => lerp(b[m]!, c[m]!, v ** 0.88));
          const out = belly * Math.sin(u * Math.PI * 0.85 + 0.15) * Math.sin(Math.PI * (0.25 + v * 0.75));
          return {
            p: [lerp(l[0]!, q[0]!, u), lerp(l[1]!, q[1]!, u), lerp(l[2]!, q[2]!, u) + out + k * 0.01],
            n: unit3([(u - 0.5) * 0.7 * k, 0.12 * k, k]),
          };
        },
        k > 0 ? sail : shade(sail, 0.86),
      );
    }
  };
  cut([0.45, 1.75, 0], [-2.9, 1.95, 0.35], [0.45, 8.4, 0], 0.55);
  cut([0.75, 1.6, 0], [4.2, 1.35, -0.1], [0.62, 7.6, 0], 0.4);
  return g;
}

/** Double-ended wooden fishing boat with a little wheelhouse. */
function fishingBoat(): GeoBuilder {
  const g = new GeoBuilder();
  const blue = rgb(0x3f86a8);
  const white = rgb(0xfdf4e3);
  const plan = (u: number): { x: number; w: number; top: number } => ({
    x: lerp(-3.6, 3.8, u),
    w: 1.35 * Math.sin(Math.PI * clamp01(0.08 + u * 0.9)) ** 0.6 + 0.02,
    top: 0.75 + 2.2 * (u - 0.45) ** 2,
  });
  for (const s of [1, -1]) {
    skin(
      g,
      16,
      7,
      (u, v) => {
        const p = plan(clamp01(u));
        const a = clamp01(v) * (Math.PI / 2);
        return [p.x, -0.5 + (p.top + 0.5) * Math.sin(a) ** 1.1, s * p.w * (1 - (1 - Math.sin(a)) ** 2.4)];
      },
      [0, 0.4, 0],
      (p) => (p[1] < 0.12 ? rgb(0xb9483c) : p[1] > 0.62 + 0.13 * Math.abs(p[0]) ** 1.4 * 0.35 ? white : blue),
    );
    bar(
      g,
      steps(0, 1, 16).map((u): P3 => [plan(u).x, plan(u).top, s * plan(u).w]),
      0.06,
      WOOD,
      5,
    );
  }
  sheet(
    g,
    17,
    2,
    (r, j) => {
      const p = plan(r / 16);
      return { p: [p.x, Math.min(0.62, p.top - 0.1), (j ? 1 : -1) * p.w * 0.96], n: UP };
    },
    shade(WOOD, 0.9),
  );
  roundBox(g, -1.9, 0.55, -0.62, -0.5, 2.15, 0.62, 0.12, white, 2);
  roundBox(g, -2.05, 2.1, -0.76, -0.3, 2.24, 0.76, 0.07, rgb(0xd9593f), 2);
  roundBox(g, -1.7, 1.35, -0.64, -0.7, 1.9, 0.64, 0.05, rgb(0x4c5f78), 1);
  roundBox(g, -0.62, 1.35, -0.42, -0.48, 1.9, 0.42, 0.05, rgb(0x4c5f78), 1);
  bar(
    g,
    [
      [0.9, 0.5, 0],
      [0.9, 3.6, 0],
    ],
    0.05,
    WOOD,
    6,
  );
  bar(
    g,
    [
      [0.9, 1.5, 0],
      [-0.3, 3.2, 0.3],
    ],
    0.035,
    WOOD,
    5,
  );
  for (const [x, z] of [
    [2.0, 0.3],
    [2.2, -0.35],
    [1.6, -0.2],
  ] as const) {
    roundBox(g, x - 0.25, 0.6, z - 0.2, x + 0.25, 0.86, z + 0.2, 0.04, rgb(0xe8b84a), 1);
  }
  return g;
}

/** Where there is room to sail: the lagoon between one bridge and the next, and the open sea. */
const WATERS = [
  { x: [-760, -640], z: [640, 740] },
  { x: [-430, -400], z: [690, 740] },
  { x: [80, 110], z: [650, 760] },
  { x: [-1800, -1200], z: [640, 740] },
  { x: [-2700, 1200], z: [1430, 1660] },
  { x: [-1600, 900], z: [1430, 1560] },
] as const;
/** The fishing boats keep closer in. */
const GROUNDS = [-1850, -1450, -520, 250] as const;

interface Vessel {
  mesh: Mesh;
  x: number;
  z: number;
  /** Half axes of the slow oval it sails, and radians per second round it. */
  rx: number;
  rz: number;
  rate: number;
  phase: number;
}

/** Boats tied up at the quays: metres along the line of the straight, and to the south of it. */
const MOORED = [
  { s: 4764, lat: 26.4, turn: 0, working: true },
  { s: 4744, lat: 26.6, turn: Math.PI, working: false },
  { s: 4758, lat: -26.6, turn: Math.PI, working: true },
  { s: 4638, lat: -35.4, turn: 0, working: false },
  { s: 4624, lat: -84.4, turn: Math.PI, working: true },
] as const;

/** Boats under way, each on its own slow oval off the coast. */
export class Fleet {
  readonly group = new Group();
  private readonly vessels: Vessel[] = [];
  private readonly moored: { mesh: Mesh; x: number; z: number; yaw: number; phase: number }[] = [];
  private time = 0;

  constructor() {
    const material = surfaceMaterial({ mottle: 0.05, grain: null });
    const rng = new Rng(17);
    const sails = HULLS.map((_, i) => sailingBoat(i).build());
    const trawler = fishingBoat().build();
    for (let i = 0; i < 15; i++) {
      const working = i >= 11;
      const mesh = new Mesh(working ? trawler : sails[i % sails.length], material);
      mesh.receiveShadow = true;
      this.group.add(mesh);
      const water = WATERS[i % WATERS.length]!;
      const rx = working ? rng.range(90, 170) : rng.range(50, 130);
      this.vessels.push({
        mesh,
        x: working ? GROUNDS[i - 11]! : rng.range(water.x[0], water.x[1]),
        z: working ? rng.range(600, 625) : rng.range(water.z[0], water.z[1]),
        rx,
        rz: working ? rng.range(12, 24) : rng.range(18, 40),
        rate: ((working ? 3.2 : 2.3) / rx) * (rng.chance(0.5) ? 1 : -1),
        phase: rng.range(0, 6),
      });
    }
    // And some made fast along the quays by the runway and on the island.
    for (const [i, { s, lat, turn, working }] of MOORED.entries()) {
      const mesh = new Mesh(working ? trawler : sails[i % sails.length], material);
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.moored.push({ mesh, ...onStraight(s, lat), yaw: HEADING + turn, phase: i * 1.7 });
    }
    this.update(0);
  }

  update(dt: number): void {
    this.time += dt;
    for (const m of this.moored) {
      m.mesh.position.set(m.x, 0.08 + Math.sin(this.time * 0.8 + m.phase) * 0.06, m.z);
      m.mesh.rotation.set(Math.sin(this.time * 0.6 + m.phase) * 0.035, -m.yaw, 0);
    }
    for (const v of this.vessels) {
      const a = v.phase + this.time * v.rate;
      const x = v.x + Math.cos(a) * v.rx;
      const z = v.z + Math.sin(a) * v.rz;
      const way = Math.sign(v.rate);
      const yaw = Math.atan2(Math.cos(a) * v.rz * way, -Math.sin(a) * v.rx * way);
      v.mesh.position.set(x, 0.08 + Math.sin(this.time * 0.9 + v.phase) * 0.09, z);
      v.mesh.rotation.set(
        Math.sin(this.time * 0.7 + v.phase) * 0.05,
        -yaw,
        Math.sin(this.time * 1.1 + v.phase * 2) * 0.03,
      );
    }
  }
}
