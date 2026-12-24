/** Workshops by the road: a bay with its door up, an office with an awning, and a sign with a spanner. */
import { lerp, TAU } from '../../core/math';
import { GARAGE } from '../../world/landmarks';
import { bar, ellipsoid, lathe, lens, roundBox, steps, torus } from '../curves';
import { blend, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';

const UP: P3 = [0, 1, 0];
const PAPER = rgb(0xfdf3e0);
const TEAL = rgb(0x1f7f84);
const RED = rgb(0xd8482f);
const SUN = rgb(0xf0b140);
const GLASS = rgb(0x4c5f78);
const STEEL = rgb(0xa9adb3);
const IRON = rgb(0x4e4753);
const RUBBER = rgb(0x3a343f);
const WOOD = rgb(0x9a6b45);
const FLOOR = rgb(0xb9ab9b);
/** Every one is plastered in a colour of its own. */
const WALLS = [0xf5dcae, 0xf2c4a0, 0xf6e6c4, 0xe9b894].map(rgb);

export function workshop(
  g: GeoBuilder,
  f: GeoBuilder,
  ground: (x: number, z: number) => number,
  seed: number,
): void {
  const { back, front, left, middle, right, height, wall, door } = GARAGE;
  const plaster = WALLS[seed % WALLS.length]!;
  const walls = (v: P3): Rgb => (v[1] < 0.75 ? TEAL : plaster);
  const inside = shade(plaster, 0.84);
  yard(g, ground);

  // The bay: three walls, and a lintel over the way in.
  roundBox(g, left, -1.2, back, left + wall, height, front, 0.1, walls, 6);
  roundBox(g, left, -1.2, back, middle, height, back + wall, 0.1, walls, 6);
  roundBox(g, left, door.height, front - wall, middle, height, front, 0.08, plaster, 2);
  for (const [a, b] of [
    [left, door.x0],
    [door.x1, middle],
  ] as const)
    roundBox(g, a, -1.2, front - wall, b, height, front, 0.08, walls, 6);
  // Lined a shade darker, for depth.
  const [x0, x1, z0, z1] = [left + wall, middle, back + wall, front - wall];
  const top = height - 0.15;
  g.quad([x0, 0, z0 + 0.01], [x1, 0, z0 + 0.01], [x1, top, z0 + 0.01], [x0, top, z0 + 0.01], inside);
  g.quad([x0 + 0.01, 0, z1], [x0 + 0.01, 0, z0], [x0 + 0.01, top, z0], [x0 + 0.01, top, z1], inside);
  g.quad([x1 - 0.01, 0, z0], [x1 - 0.01, 0, z1], [x1 - 0.01, top, z1], [x1 - 0.01, top, z0], inside);
  g.quad([x0, top, z0], [x1, top, z0], [x1, top, z1], [x0, top, z1], shade(PAPER, 0.7));
  fittings(g, f, x0, x1, z0, z1);

  // The office.
  roundBox(g, middle, -1.2, back, right, height, front, 0.1, walls, 6);
  // One roof over both, with a rim, and a name board that stands up in front.
  roundBox(g, left - 0.3, height, back - 0.3, right + 0.3, height + 0.34, front + 0.35, 0.14, TEAL, 3);
  roundBox(
    g,
    left - 0.05,
    height + 0.3,
    front - 0.1,
    right + 0.05,
    height + 1.3,
    front + 0.24,
    0.12,
    PAPER,
    3,
  );
  roundBox(g, left + 0.6, height + 0.95, front, right - 0.6, height + 1.9, front + 0.26, 0.4, PAPER, 5);
  board(g, height + 1.02, front + 0.27);

  // The rolled-up door, and its rails.
  bar(
    g,
    [
      [door.x0 - 0.1, door.height + 0.1, front + 0.2],
      [door.x1 + 0.1, door.height + 0.1, front + 0.2],
    ],
    0.3,
    STEEL,
    14,
  );
  for (const x of [door.x0, door.x1])
    g.box(x - 0.09, 0, front - 0.02, x + 0.09, door.height, front + 0.1, RED);

  // Window and door of the office, under a striped awning.
  const [w0, w1] = [middle + 2.6, right - 0.7];
  roundBox(g, w0 - 0.13, 0.95, front - 0.2, w1 + 0.13, 2.75, front + 0.07, 0.08, PAPER, 2);
  g.glow = 0.4;
  roundBox(g, w0, 1.08, front - 0.2, w1, 2.62, front + 0.1, 0.06, GLASS, 2);
  g.glow = 0;
  f.box((w0 + w1) / 2 - 0.03, 1.08, front, (w0 + w1) / 2 + 0.03, 2.62, front + 0.13, PAPER);
  roundBox(g, middle + 0.75, -0.2, front - 0.2, middle + 2.05, 2.6, front + 0.07, 0.08, PAPER, 2);
  roundBox(g, middle + 0.88, 0.05, front - 0.2, middle + 1.92, 2.48, front + 0.11, 0.06, RED, 2);
  roundBox(f, middle + 1.05, 1.3, front - 0.1, middle + 1.75, 2.25, front + 0.14, 0.05, GLASS, 2);
  ellipsoid(f, [middle + 1.78, 1.12, front + 0.17], [0.05, 0.05, 0.05], SUN, 8, 5);
  awning(g, middle + 0.5, right - 0.35, 3.35, front);

  // Tyres in stacks, oil drums, and pots by the door.
  const heap = left - 0.55;
  for (let i = 0; i < 4; i++) {
    const y = ground(heap, front - 0.6) + 0.2 + i * 0.25;
    torus(f, [heap, y, front - 0.6], UP, 0.34, 0.14, RUBBER, 18, 8);
  }
  const [dx, dz] = GARAGE.drums;
  for (const [i, x, z] of [
    [0, dx, dz],
    [1, dx + 0.1, dz - 0.8],
  ] as const)
    drum(f, x, ground(x, z), z, i ? TEAL : RED);
  for (const x of [middle + 0.45, right - 0.35]) pot(f, x, ground(x, front + 0.45), front + 0.45);

  const { sign } = GARAGE;
  const y = ground(sign.x, sign.z);
  bar(
    g,
    [
      [sign.x, y - 0.8, sign.z],
      [sign.x, y + 5.6, sign.z],
    ],
    0.12,
    PAPER,
    10,
  );
  // Seen from both ways along the road.
  for (const s of [-1, 1]) {
    lens(g, [sign.x + s * 0.12, y + 6.3, sign.z], [s, 0, 0], 1.3, 0.1, TEAL, 32, 3);
    lens(g, [sign.x + s * 0.2, y + 6.3, sign.z], [s, 0, 0], 1.08, 0.08, SUN, 32, 3);
    spanner(g, (u, v) => [sign.x + s * 0.3, y + 6.3 + v, sign.z - s * u], 0.78, IRON);
  }
}

/** Concrete from the back wall to the drive, lying on the ground as it comes. */
function yard(g: GeoBuilder, ground: (x: number, z: number) => number): void {
  const { left, right, back } = GARAGE;
  const [x0, x1, z0, z1] = [left - 1.6, right + 1.6, back, 7.4];
  const [n, m] = [16, 16];
  const at = (i: number, j: number): P3 => {
    const x = lerp(x0, x1, i / n);
    const z = lerp(z0, z1, j / m);
    return [x, ground(x, z) + 0.05, z];
  };
  for (let j = 0; j < m; j++) {
    for (let i = 0; i < n; i++) {
      // Big slabs, no two quite the same, and a patch of oil where the cars stand.
      const slab = 0.94 + 0.05 * (((i >> 2) * 3 + (j >> 2) * 5) % 4);
      const oil = Math.hypot(lerp(x0, x1, (i + 0.5) / n) + 2.6, lerp(z0, z1, (j + 0.5) / m) + 4) < 1.4;
      const c = shade(FLOOR, oil ? slab * 0.82 : slab);
      g.quad(at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j), c);
    }
  }
}

/** What hangs and stands inside the bay. */
function fittings(g: GeoBuilder, f: GeoBuilder, x0: number, x1: number, z0: number, z1: number): void {
  // Workbench with drawers along the back.
  roundBox(g, x0 + 0.5, 0.86, z0, x1 - 1.9, 1, z0 + 0.8, 0.05, WOOD, 2);
  for (let i = 0; i < 4; i++) {
    const a = x0 + 0.6 + i * 1.03;
    roundBox(g, a, 0, z0, a + 0.95, 0.86, z0 + 0.72, 0.04, i % 2 ? RED : TEAL, 2);
    for (const y of [0.25, 0.5, 0.72]) f.box(a + 0.28, y, z0 + 0.72, a + 0.67, y + 0.04, z0 + 0.76, STEEL);
  }
  // Tools on the wall, in order of size.
  roundBox(f, x0 + 0.6, 1.5, z0, x1 - 2, 2.9, z0 + 0.06, 0.03, shade(SUN, 0.95), 2);
  for (let i = 0; i < 7; i++) {
    const x = x0 + 0.95 + i * 0.52;
    const k = 0.42 - i * 0.03;
    if (i % 3 === 1) {
      f.box(x - 0.025, 2.2 - k, z0 + 0.06, x + 0.025, 2.2 + k * 0.6, z0 + 0.11, WOOD);
      f.box(x - 0.14, 2.2 + k * 0.5, z0 + 0.06, x + 0.14, 2.2 + k * 0.85, z0 + 0.14, STEEL);
    } else spanner(f, (u, v) => [x + u, 2.2 + v, z0 + 0.1], k, i % 3 ? IRON : STEEL);
  }
  // A rack of spare tyres on the side wall.
  for (const y of [1.2, 2.4]) {
    f.box(x1 - 0.72, y - 0.5, z0 + 1, x1, y - 0.44, z1 - 1, STEEL);
    for (let i = 0; i < 5; i++)
      torus(f, [x1 - 0.4, y - 0.05, z0 + 1.5 + i * 0.75], [0, 0, 1], 0.27, 0.11, RUBBER, 16, 7);
  }
  // Tubes of light under the roof.
  g.glow = 1;
  for (const x of [lerp(x0, x1, 0.3), lerp(x0, x1, 0.7)])
    g.box(x - 0.09, 4.3, z0 + 1, x + 0.09, 4.4, z1 - 0.8, rgb(0xfff4d6), { bottom: true });
  g.glow = 0;
}

/** Spanner between two paint brushes over the door: what is done here, for all to read. */
function board(g: GeoBuilder, y: number, z: number): void {
  lens(g, [0, y, z], [0, 0, 1], 0.8, 0.08, TEAL, 32, 3);
  spanner(g, (u, v) => [u, y + v, z + 0.12], 0.56, PAPER);
  const stripes = [RED, SUN, TEAL];
  for (const s of [-1, 1])
    stripes.forEach((c, i) => {
      const a = y - 0.3 + i * 0.22;
      roundBox(
        g,
        s < 0 ? -5.4 + i * 0.35 : 1.3,
        a,
        z - 0.05,
        s < 0 ? -1.3 : 5.4 - i * 0.35,
        a + 0.13,
        z + 0.05,
        0.05,
        c,
        2,
      );
    });
}

/** A spanner lying aslant in a plane given by `at`, `size` from its middle to either end. */
function spanner(g: GeoBuilder, at: (u: number, v: number) => P3, size: number, color: Rgb): void {
  const c = Math.SQRT1_2 * size;
  bar(g, [at(-c * 0.62, -c * 0.62), at(c * 0.62, c * 0.62)], size * 0.13, color, 8);
  for (const s of [-1, 1]) {
    // Open jaws, pointing on along the shaft.
    const jaws = steps(0.2, 0.8, 9).map((t): P3 => {
      const a = Math.PI / 4 + (s < 0 ? Math.PI : 0) + t * TAU;
      return at(s * c * 0.86 + Math.cos(a) * size * 0.24, s * c * 0.86 + Math.sin(a) * size * 0.24);
    });
    bar(g, jaws, size * 0.12, color, 8);
  }
}

function awning(g: GeoBuilder, x0: number, x1: number, y: number, z: number): void {
  const n = 9;
  for (let i = 0; i < n; i++) {
    const [a, b] = [lerp(x0, x1, i / n), lerp(x0, x1, (i + 1) / n)];
    const c = i % 2 ? PAPER : RED;
    const [p, q]: [P3, P3] = [
      [a, y - 0.55, z + 1.35],
      [b, y - 0.55, z + 1.35],
    ];
    g.quad(p, q, [b, y, z], [a, y, z], c);
    g.quad(
      [a, y - 0.04, z],
      [b, y - 0.04, z],
      [b, y - 0.59, z + 1.35],
      [a, y - 0.59, z + 1.35],
      shade(c, 0.75),
    );
    g.quad([a, y - 0.82, z + 1.36], [b, y - 0.82, z + 1.36], q, p, blend(c, PAPER, 0.1));
  }
}

function drum(f: GeoBuilder, x: number, y: number, z: number, color: Rgb): void {
  lathe(
    f,
    [x, y, z],
    UP,
    [
      [0.3, 0],
      [0.3, 0.3],
      [0.33, 0.32],
      [0.3, 0.34],
      [0.3, 0.62],
      [0.33, 0.64],
      [0.3, 0.66],
      [0.3, 0.94],
      [0.27, 0.95],
      [0, 0.92],
    ],
    16,
    color,
  );
}

function pot(f: GeoBuilder, x: number, y: number, z: number): void {
  lathe(
    f,
    [x, y, z],
    UP,
    [
      [0.17, -0.1],
      [0.25, 0.4],
      [0.29, 0.42],
      [0.29, 0.5],
      [0.2, 0.47],
    ],
    12,
    rgb(0xd06a48),
  );
  for (let i = 0; i < 10; i++) {
    const a = i * 2.4;
    const r = 0.22 * Math.sqrt(i / 10);
    ellipsoid(
      f,
      [x + Math.cos(a) * r, y + 0.62 + 0.06 * (i % 3), z + Math.sin(a) * r],
      [0.12, 0.1, 0.12],
      i % 3 ? rgb(0x6f9440) : rgb(0xf0b140),
      7,
      5,
    );
  }
}
