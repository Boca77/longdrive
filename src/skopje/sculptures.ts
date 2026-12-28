/**
 * The people, horses and lions that stand about in Skopje in bronze and marble, modelled in clay. All of them look
 * along x with their right hand at +z. Somebody standing is 1.8 high; the back of a horse is at 1.6.
 */
import { Clay, smooth } from './clay';
import type { P3 } from '../render/geo';

/** How a hand is held. */
type Grip = 'rest' | 'fist' | 'point' | 'open';
/** 1 for what is on the right, -1 for what is on the left. */
type Side = 1 | -1;
const SIDES = [-1, 1] as const;

const FINGERS = [
  [0.031, 0.072],
  [0.0105, 0.08],
  [-0.0105, 0.075],
  [-0.03, 0.058],
] as const;
const CURL: Record<Grip, readonly [number, number, number]> = {
  rest: [0.35, 0.55, 0.35],
  fist: [1.45, 1.6, 1],
  point: [1.45, 1.6, 1],
  open: [0.06, 0.14, 0.1],
};

/** A hand at the end of an arm, with its fingers along `way` and its back towards `back`. */
function hand(c: Clay, wrist: P3, way: P3, back: P3, e: Side, grip: Grip): void {
  c.on('hands', 0.0075, () =>
    c.within(
      wrist,
      way,
      back,
      () => {
        c.limb([-0.045, 0, 0], [0.012, 0, 0], 0.031, 0.027, 0.01);
        c.slab([0.052, 0, 0], [0.046, 0.0135, 0.04], 0.013, 0.02);
        c.egg([0.03, -0.012, 0.028], [0.034, 0.013, 0.016], 0.015);
        FINGERS.forEach(([z, long], i) => {
          const curl = grip === 'point' && i === 0 ? CURL.open : CURL[grip];
          let [x, y, a] = [0.094, 0.001, 0];
          let r = i === 3 ? 0.0085 : 0.0098;
          c.egg([x - 0.004, 0.006, z], [0.011, 0.01, 0.01], 0.008);
          [0.46, 0.32, 0.26].forEach((part, k) => {
            a -= curl[k]! + (grip === 'rest' ? i * 0.05 : 0);
            const [u, v] = [x + Math.cos(a) * long * part, y + Math.sin(a) * long * part];
            c.limb([x, y, z], [u, v, z * (1 + 0.04 * k)], r, r * 0.92, 0.003);
            [x, y] = [u, v];
            r *= 0.92;
          });
        });
        // The thumb, across the fingers when they are closed.
        if (grip === 'fist' || grip === 'point') {
          c.limb([0.02, -0.012, 0.034], [0.066, -0.03, 0.04], 0.014, 0.0115, 0.01);
          c.limb([0.066, -0.03, 0.04], [0.082, -0.041, 0.012], 0.0115, 0.0095, 0.004);
        } else {
          c.limb([0.02, -0.01, 0.034], [0.058, -0.016, 0.063], 0.014, 0.011, 0.01);
          c.limb([0.058, -0.016, 0.063], [0.09, -0.02, 0.07], 0.011, 0.009, 0.004);
        }
      },
      e > 0,
    ),
  );
}

interface Looks {
  hair?: 'short' | 'long' | 'bald';
  beard?: 'none' | 'moustache' | 'full' | 'long';
  hat?: 'helmet' | 'cowl' | 'veil' | 'crown' | 'wreath' | 'none';
}

/** A head on its neck, with the pit of the throat at the origin. The chin is at 0.07, the crown at 0.29. */
function head(c: Clay, looks: Looks, name = 'head'): void {
  const { hair = 'short', beard = 'none', hat = 'none' } = looks;
  // Strands, by which way they run down from the crown.
  const strands =
    (deep: number, many: number) =>
    (x: number, y: number, z: number): number => {
      const q = Math.atan2(z, x + 0.03);
      return (
        deep *
        (Math.sin(q * many + y * 34 + 2.2 * Math.sin(y * 21 + q * 3)) * 0.6 +
          Math.sin(q * many * 1.9 + y * 71) * 0.4)
      );
    };
  c.on(name, 0.0088, () => {
    c.limb([-0.022, -0.05, 0], [-0.004, 0.11, 0], 0.064, 0.055, 0.01);
    // The two cords of the neck, and the apple between them.
    for (const e of SIDES) c.limb([0.032, 0, 0.012 * e], [-0.012, 0.115, 0.05 * e], 0.012, 0.014, 0.02);
    c.egg([0.047, 0.05, 0], [0.012, 0.016, 0.011], 0.012);
    c.egg([-0.004, 0.198, 0], [0.098, 0.088, 0.077], 0.03);
    c.egg([0.032, 0.14, 0], [0.066, 0.09, 0.06], 0.03);
    for (const e of SIDES) c.limb([0, 0.115, 0.05 * e], [0.07, 0.074, 0.022 * e], 0.021, 0.018, 0.02);
    c.egg([0.083, 0.071, 0], [0.02, 0.018, 0.021], 0.015);
    c.egg([0.075, 0.105, 0], [0.026, 0.028, 0.032], 0.02);
    // The forehead, the brow, and the sockets under it.
    c.egg([0.066, 0.208, 0], [0.028, 0.036, 0.05], 0.025);
    for (const e of SIDES) c.limb([0.095, 0.179, 0.012 * e], [0.077, 0.181, 0.05 * e], 0.0095, 0.0085, 0.012);
    for (const e of SIDES) c.egg([0.104, 0.1605, 0.032 * e], [0.0175, 0.0125, 0.02], 0.012, true);
    c.limb([0.091, 0.176, 0], [0.1165, 0.132, 0], 0.0095, 0.0125, 0.012);
    c.egg([0.118, 0.128, 0], [0.012, 0.0105, 0.0115], 0.008);
    for (const e of SIDES) {
      c.egg([0.1035, 0.1245, 0.0125 * e], [0.0135, 0.0088, 0.0075], 0.007);
      c.egg([0.109, 0.117, 0.0075 * e], [0.006, 0.004, 0.0038], 0.003, true);
      c.egg([0.066, 0.142, 0.045 * e], [0.024, 0.017, 0.018], 0.02);
      // The eye between its lids.
      c.egg([0.0855, 0.1605, 0.0315 * e], [0.0135, 0.0118, 0.0155], 0.003);
      c.limb([0.0965, 0.1668, 0.02 * e], [0.0862, 0.1662, 0.046 * e], 0.0046, 0.004, 0.005);
      c.limb([0.0955, 0.1532, 0.021 * e], [0.0862, 0.1538, 0.044 * e], 0.0038, 0.0034, 0.005);
      c.egg([0.0998, 0.1605, 0.0305 * e], [0.0035, 0.0036, 0.0036], 0.002, true);
      // An ear: the shell and what is inside it.
      c.egg([-0.004, 0.147, 0.079 * e], [0.0195, 0.031, 0.0095], 0.007);
      c.egg([0.001, 0.151, 0.089 * e], [0.0095, 0.0175, 0.008], 0.005, true);
    }
    // Lips, and the line between them.
    for (const e of SIDES) {
      c.limb([0.1055, 0.1025, 0.004 * e], [0.0945, 0.0985, 0.024 * e], 0.0058, 0.0036, 0.006);
      c.limb([0.1035, 0.0915, 0], [0.0935, 0.0965, 0.022 * e], 0.0066, 0.0036, 0.006);
      c.limb([0.113, 0.0972, 0], [0.098, 0.0972, 0.024 * e], 0.0022, 0.0016, 0.004);
    }
    c.slab([0.112, 0.0972, 0], [0.012, 0.0013, 0.024], 0.001, 0.004, true);
    if (hat === 'none' || hat === 'wreath' || hat === 'crown') {
      if (hair !== 'bald') {
        const line = (x: number, y: number, z: number): number => {
          // Where the hair begins: high over the forehead, down before the ears, and low at the nape.
          const front =
            x - (0.062 - 0.5 * Math.max(0, 0.232 - y)) + 0.25 * Math.abs(z) * smooth(0.2, 0.24, y);
          // Short hair ends over the ears, with a little of it before them.
          const low = hair === 'long' ? -0.02 : 0.168 - 0.085 * smooth(-0.02, -0.075, x);
          return Math.max(front, low - y);
        };
        const lock = strands(hair === 'long' ? 0.0062 : 0.0042, 17);
        c.shape(
          [-0.015, 0.17, 0],
          0.17,
          (x, y, z) => {
            const [u, v, w] = [(x + 0.012) / 0.108, (y - 0.197) / 0.101, z / 0.089];
            const k = Math.sqrt(u * u + v * v + w * w);
            let far = (k - 1) * 0.09;
            if (y < 0.2) far = Math.max((Math.hypot((x + 0.02) / 0.098, z / 0.089) - 1) * 0.088, y - 0.2);
            return Math.max(far + lock(x, y, z), line(x, y, z)) * 0.7;
          },
          0.004,
        );
        if (hair === 'long') c.egg([-0.095, 0.1, 0], [0.045, 0.05, 0.045], 0.02, false, strands(0.005, 14));
      }
      if (hat === 'wreath')
        for (let i = -9; i <= 9; i++) {
          const a = i * 0.29;
          const p: P3 = [-0.012 + Math.cos(a) * 0.112, 0.232 - 0.03 * Math.cos(a), Math.sin(a) * 0.094];
          c.limb(
            p,
            [p[0] + 0.02 * Math.abs(Math.sin(a)), p[1] + (i % 2 ? 0.03 : -0.01), p[2] - 0.02 * Math.sign(a)],
            0.009,
            0.003,
            0.004,
            0.6,
          );
        }
      if (hat === 'crown')
        c.drape(
          [
            { y: 0.215, x: -0.01, r: 0.115, w: 0.097, deep: 0 },
            { y: 0.245, x: -0.01, r: 0.116, w: 0.098, deep: 0.001 },
            { y: 0.3, x: -0.01, r: 0.126, w: 0.108, deep: 0.011 },
          ],
          15,
          0,
          0.003,
          (x, _y, z) => 0.012 - (Math.hypot((x + 0.01) / 1.18, z) - 0.075),
        );
    }
    if (hat === 'helmet') {
      // Open over the face, with plates on the cheeks and a guard for the neck; and a tall crest of horsehair.
      const shell = (x: number, y: number, z: number): number =>
        (Math.hypot((x + 0.008) / 0.118, (y - 0.195) / 0.115, z / 0.1) - 1) * 0.1;
      c.shape(
        [0, 0.17, 0],
        0.19,
        (x, y, z) => {
          let far = shell(x, Math.max(y, 0.195), z);
          const face = Math.max(x - 0.045, 0.186 - y, -0.2);
          far = Math.max(
            far,
            y < 0.186 ? Math.max(x - 0.052 + 0.5 * Math.max(0, 0.13 - y), 0.07 - y) : -1,
            face - 9,
          );
          return (
            Math.max(far, -(Math.hypot((x + 0.008) / 0.1, z / 0.084) - 1) * 0.09 - (y > 0.2 ? 1 : 0)) * 0.7
          );
        },
        0.003,
      );
      c.limb([0.106, 0.19, -0.07], [0.106, 0.19, 0.07], 0.008, 0.008, 0.01);
      const crest: [P3, number][] = [
        [[0.095, 0.33, 0], 0.03],
        [[0.02, 0.385, 0], 0.045],
        [[-0.08, 0.36, 0], 0.048],
        [[-0.15, 0.27, 0], 0.042],
        [[-0.165, 0.14, 0], 0.034],
        [[-0.15, 0.03, 0], 0.016],
      ];
      for (let i = 1; i < crest.length; i++)
        c.limb(
          crest[i - 1]![0],
          crest[i]![0],
          crest[i - 1]![1],
          crest[i]![1],
          0.008,
          0.42,
          (x, y) => 0.005 * Math.sin(Math.atan2(y - 0.17, x + 0.02) * 46),
        );
    }
    if (hat === 'cowl') {
      // The tall round hat of a priest, and the veil that hangs from it over the shoulders.
      c.drape(
        [
          { y: 0.205, x: -0.012, r: 0.112, w: 0.094, deep: 0 },
          { y: 0.33, x: -0.016, r: 0.118, w: 0.101, deep: 0 },
        ],
        1,
        0,
        0.004,
      );
      c.drape(
        [
          { y: -0.09, x: -0.05, r: 0.15, w: 0.17, deep: 0.012 },
          { y: 0.1, x: -0.035, r: 0.115, w: 0.115, deep: 0.008 },
          { y: 0.322, x: -0.02, r: 0.121, w: 0.106, deep: 0.002 },
        ],
        11,
        2,
        0.004,
        (x, _y, z) => x - 0.012 - 0.1 * Math.abs(z),
      );
    }
    if (hat === 'veil')
      c.drape(
        [
          { y: -0.1, x: -0.03, r: 0.13, w: 0.155, deep: 0.012 },
          { y: 0.1, x: -0.022, r: 0.112, w: 0.1, deep: 0.007 },
          { y: 0.22, x: -0.012, r: 0.112, w: 0.095, deep: 0.003 },
          { y: 0.292, x: -0.012, r: 0.06, w: 0.05, deep: 0.001 },
        ],
        9,
        4,
        0.006,
        (x, y, z) =>
          x -
          0.052 +
          0.35 * Math.max(0, 0.2 - y) * smooth(0.05, 0.02, Math.abs(z)) -
          0.1 * Math.max(0, 0.05 - y),
      );
    if (beard !== 'none')
      for (const e of SIDES) {
        c.limb(
          [0.112, 0.1105, 0.002 * e],
          [0.1, 0.1, 0.032 * e],
          0.0085,
          0.0065,
          0.004,
          1,
          strands(0.0025, 60),
        );
        c.limb([0.1, 0.1, 0.032 * e], [0.087, 0.1, 0.05 * e], 0.0065, 0.002, 0.003);
      }
    if (beard === 'full' || beard === 'long') {
      const low = beard === 'long' ? 0.115 : 0.03;
      const lock = strands(0.0062, 21);
      const all: [P3, P3, number, number][] = [
        [[0.07, 0.078, 0], [0.075, 0.07 - low, 0], 0.045, beard === 'long' ? 0.022 : 0.034],
        [[0.01, 0.12, 0.06], [0.065, 0.066, 0.025], 0.021, 0.03],
        [[0.01, 0.12, -0.06], [0.065, 0.066, -0.025], 0.021, 0.03],
      ];
      for (const [a, b, ra, rb] of all) c.limb(a, b, ra, rb, 0.012, 1, lock);
      // The mouth is left free.
      c.egg([0.121, 0.0965, 0], [0.018, 0.0075, 0.021], 0.006, true);
      c.limb([0.101, 0.0925, -0.012], [0.101, 0.0925, 0.012], 0.0062, 0.0062, 0.003);
    }
  });
}

/** A shoe on the ground, with its heel at the origin and its tip along x. */
function shoe(c: Clay, at: P3, turn: number, boot = false): void {
  c.within(at, [Math.cos(turn), 0, Math.sin(turn)], [0, 1, 0], () => {
    c.egg([0.165, 0.032, 0], [0.085, 0.04, 0.046], 0.02);
    c.egg([0.06, 0.05, 0], [0.085, 0.055, 0.038], 0.03);
    c.slab([0.105, 0.012, 0], [0.145, 0.012, 0.043], 0.01, 0.004);
    c.slab([0.012, 0.018, 0], [0.036, 0.018, 0.036], 0.006, 0.004);
    if (boot) c.limb([0.02, 0.05, 0], [0, 0.42, 0], 0.056, 0.074, 0.02);
  });
}

/** Creases across a sleeve or a trouser leg, deepest at the bend. */
const creased =
  (at: P3, deep: number, seed: number) =>
  (x: number, y: number, z: number): number => {
    const d = Math.hypot(x - at[0], y - at[1], z - at[2]);
    return deep * Math.exp(-d * d * 55) * Math.sin(y * 95 + x * 62 + seed + 2 * Math.sin(z * 30 + seed));
  };

function sleeve(c: Clay, a: P3, b: P3, w: P3, ra: number, rb: number, seed: number): void {
  const fold = creased(b, 0.007, seed);
  c.limb(a, b, ra, rb, 0.045, 1, fold);
  c.limb(b, w, rb, rb * 0.8, 0.012, 1, fold);
}

type Arm = 'down' | 'up' | 'fist' | 'point';

/** Both arms, from the shoulders to the finger tips. Returns where the right hand is, and which way it points. */
function arms(
  c: Clay,
  arm: Arm,
  bare: boolean,
  holds: 'nothing' | 'book' | 'shield' | 'sword',
  left: Arm | 'hip' | 'chest' = 'down',
): { palm: P3; way: P3 } {
  const from = (e: Side): P3 => [-0.012, 1.425, 0.178 * e];
  const [ra, rb] = bare ? [0.062, 0.043] : [0.072, 0.054];
  const reach = (kind: Arm | 'hip' | 'chest', e: Side): [P3, P3, P3, Grip] => {
    if (kind === 'up') return [[0.1, 1.56, 0.34 * e], [0.13, 1.82, 0.31 * e], [0, 0, e], 'open'];
    if (kind === 'fist') return [[0.17, 1.47, 0.32 * e], [0.13, 1.725, 0.27 * e], [-0.2, 0, e], 'fist'];
    if (kind === 'point') return [[0.21, 1.39, 0.27 * e], [0.45, 1.47, 0.22 * e], [0, 0.9, 0.5 * e], 'point'];
    if (kind === 'hip') return [[-0.1, 1.16, 0.38 * e], [0.06, 1.05, 0.2 * e], [-0.1, 0.5, e], 'rest'];
    if (kind === 'chest') return [[0.04, 1.14, 0.29 * e], [0.2, 1.21, 0.09 * e], [0.8, 0.5, 0], 'rest'];
    return [[-0.05, 1.15, 0.272 * e], [0.035, 0.915, 0.262 * e], [0.05, 0, e], 'rest'];
  };
  let out = { palm: [0, 0, 0] as P3, way: [0, 1, 0] as P3 };
  for (const e of SIDES) {
    let [elbow, wrist, back, grip] = reach(e > 0 ? arm : left, e);
    if (e < 0 && holds === 'shield')
      [elbow, wrist, back, grip] = [[0.04, 1.17, -0.3], [0.24, 1.13, -0.2], [0, 0.2, -1], 'fist'];
    if (e > 0 && holds === 'sword' && arm !== 'fist') grip = 'fist';
    const shoulder = from(e);
    if (bare) {
      c.egg([-0.01, 1.42, 0.182 * e], [0.066, 0.075, 0.062], 0.04);
      c.limb(shoulder, elbow, 0.055, 0.044, 0.03);
      const m: P3 = [
        (shoulder[0] + elbow[0]) / 2 + 0.018,
        (shoulder[1] + elbow[1]) / 2,
        (shoulder[2] + elbow[2]) / 2,
      ];
      c.egg(m, [0.036, 0.065, 0.036], 0.03);
      const f: P3 = [
        elbow[0] + (wrist[0] - elbow[0]) * 0.3,
        elbow[1] + (wrist[1] - elbow[1]) * 0.3,
        elbow[2] + (wrist[2] - elbow[2]) * 0.3,
      ];
      c.limb(elbow, f, 0.042, 0.046, 0.012);
      c.limb(f, wrist, 0.046, 0.029, 0.012);
    } else {
      sleeve(c, shoulder, elbow, wrist, ra, rb, 3 * e + 1);
      // The cuff, turned back, and the linen under it.
      const d: P3 = [wrist[0] - elbow[0], wrist[1] - elbow[1], wrist[2] - elbow[2]];
      const at = (t: number): P3 => [elbow[0] + d[0] * t, elbow[1] + d[1] * t, elbow[2] + d[2] * t];
      c.limb(at(0.74), at(0.93), 0.05, 0.053, 0.003);
      c.limb(at(0.93), at(1), 0.034, 0.034, 0.003);
    }
    const way: P3 = [wrist[0] - elbow[0], wrist[1] - elbow[1], wrist[2] - elbow[2]];
    hand(c, wrist, way, back, e, grip);
    const l = Math.hypot(...way);
    if (e > 0)
      out = {
        palm: [
          wrist[0] + (way[0] / l) * 0.07,
          wrist[1] + (way[1] / l) * 0.07,
          wrist[2] + (way[2] / l) * 0.07,
        ],
        way,
      };
    if (e < 0 && holds === 'book')
      c.slab([wrist[0] + 0.02, wrist[1] - 0.075, wrist[2] + 0.028], [0.085, 0.06, 0.018], 0.006, 0.002);
  }
  return out;
}

/** The trunk of a man under his clothes, from the hips to the root of the neck. */
function trunk(c: Clay, thick = 1): void {
  c.egg([0, 1.0, 0], [0.128 * thick, 0.14, 0.168], 0.03);
  c.egg([0.012, 1.12, 0], [0.122 * thick, 0.15, 0.152], 0.05);
  c.egg([0.004, 1.3, 0], [0.13 * thick, 0.175, 0.178], 0.05);
  for (const e of SIDES) c.limb([-0.02, 1.49, 0.05 * e], [-0.014, 1.432, 0.178 * e], 0.052, 0.068, 0.05);
  c.limb([-0.025, 1.4, 0], [-0.012, 1.53, 0], 0.08, 0.06, 0.05);
}

/** Trousers down to the shoes, one leg a little ahead. */
function trousers(c: Clay, ahead: number, boots = false): void {
  for (const e of SIDES) {
    const [kx, ax] = e < 0 ? [0.03 + ahead, -0.01 + ahead] : [0.012, -0.045];
    const knee: P3 = [kx, 0.5, 0.108 * e];
    const ankle: P3 = [ax, 0.095, 0.115 * e];
    const fold = creased(ankle, 0.007, e);
    c.limb([0, 0.93, 0.088 * e], knee, 0.108, 0.078, 0.02, 1, creased([0.05, 0.86, 0.09 * e], 0.006, e * 2));
    if (boots) c.limb(knee, [ax, 0.3, 0.112 * e], 0.078, 0.066, 0.01);
    else
      c.limb(
        knee,
        ankle,
        0.078,
        0.071,
        0.01,
        1,
        (x, y, z) => fold(x, y, z) - 0.004 * smooth(0.02, 0, Math.abs(z - 0.112 * e)) * (x > ax ? 1 : 0),
      );
    shoe(c, [ax - 0.045, 0, 0.115 * e], 0.24 * e, boots);
  }
}

/** A coat buttoned over the chest and open below, as worn about 1900. `long` is how low it comes. */
function coat(c: Clay, long: number, open: boolean): void {
  trunk(c, 1.06);
  c.drape(
    [
      { y: long, x: -0.012, r: 0.2, w: 0.245, deep: 0.026 },
      { y: (long + 1.05) / 2, x: -0.004, r: 0.168, w: 0.206, deep: 0.015 },
      { y: 1.06, x: 0.006, r: 0.138, w: 0.166, deep: 0.002 },
      { y: 1.18, x: 0.01, r: 0.13, w: 0.158, deep: 0 },
    ],
    9,
    1.3,
    0.02,
  );
  // Where it falls open in front.
  c.shape(
    [0.22, long + 0.12, 0],
    0.5,
    (x, y, z) =>
      Math.max(
        Math.abs(z + 0.01) - 0.012 - 0.32 * Math.max(0, (open ? 1.12 : 0.98) - y),
        0.03 - x,
        y - 1.12,
      ) * 0.8,
    0.012,
    true,
  );
  // The V of the shirt, a tie, and a collar turned down over the lapels.
  c.shape(
    [0.13, 1.4, 0],
    0.17,
    (x, y, z) => Math.max(Math.abs(z) - 0.42 * (y - 1.27), 0.095 - x, y - 1.53) * 0.9,
    0.006,
    true,
  );
  const shirt = c.front(1.4, 0.02);
  // A collar and lapels, laid on in strips: wide in the middle and narrow at the button.
  const lapel = SIDES.map((e) =>
    [0, 0.34, 0.67, 1].map((outer) =>
      [0, 0.2, 0.42, 0.62, 0.82, 1].map((q): readonly [P3, number] => {
        const wide = outer * 0.042 * Math.sin(Math.min(1, 0.25 + q * 0.95) * Math.PI) ** 0.7;
        const [y, z] = [1.5 - 0.235 * q, (0.074 - 0.062 * q + (wide || 0)) * e];
        return [[c.front(y, z) + 0.002, y, z], 0.0095 - 0.003 * outer];
      }),
    ),
  );
  c.on('front', 0.0095, () => {
    c.limb([shirt + 0.006, 1.485, 0], [shirt + 0.03, 1.29, 0], 0.012, 0.024, 0.004, 1);
    c.egg([shirt + 0.008, 1.478, 0], [0.017, 0.016, 0.018], 0.004);
  });
  for (const [i, e] of SIDES.entries()) {
    c.on('front', 0.0095, () => {
      for (const strip of lapel[i]!) c.chain(strip, 0.012);
    });
    c.chain(
      [
        [[0.045, 1.5, 0.062 * e], 0.019],
        [[0, 1.535, 0.075 * e], 0.022],
        [[-0.065, 1.545, 0.035 * e], 0.022],
        [[-0.078, 1.545, 0], 0.022],
      ],
      0.004,
    );
    // Pockets.
    const [px, pz] = [c.front(1.01, 0.115 * e), 0.115 * e];
    c.within([px - 0.006, 1.01, pz], [1, 0, 0.55 * e], [0, 1, 0], () =>
      c.slab([0, 0, 0], [0.013, 0.02, 0.055], 0.005, 0.004),
    );
  }
  for (const [y, z] of [
    [1.235, 0.04],
    [1.165, 0.036],
    [1.095, 0.034],
    [1.235, -0.045],
    [1.165, -0.042],
    [1.095, -0.04],
  ] as const)
    c.egg([c.front(y, z) + 0.002, y, z], [0.0085, 0.0125, 0.0125], 0.002);
  // The edge that is buttoned over.
  c.chain(
    [1.255, 1.17, 1.08, 1].map((y) => [[c.front(y, 0.012) - 0.002, y, 0.012], 0.0065] as const),
    0.003,
  );
}

/** A long robe with a cloak thrown over one shoulder: priests, scholars and mothers. */
function robe(c: Clay, belt: boolean): void {
  trunk(c, 1);
  c.drape(
    [
      { y: 0.012, x: 0.004, r: 0.27, w: 0.285, deep: 0.05 },
      { y: 0.3, x: 0.006, r: 0.225, w: 0.24, deep: 0.036 },
      { y: 0.75, x: 0.006, r: 0.168, w: 0.2, deep: 0.02 },
      { y: 1.06, x: 0.006, r: 0.135, w: 0.166, deep: 0.009 },
      { y: 1.24, x: 0.006, r: 0.135, w: 0.17, deep: 0.006 },
      { y: 1.36, x: 0, r: 0.12, w: 0.16, deep: 0.004 },
    ],
    13,
    0.7,
    0.03,
  );
  if (belt) {
    for (const [y, r] of [
      [1.075, 0.012],
      [1.055, 0.01],
    ] as const)
      c.drape(
        [
          { y: y - r, x: 0.006, r: 0.146, w: 0.177, deep: 0 },
          { y: y + r, x: 0.006, r: 0.146, w: 0.177, deep: 0 },
        ],
        1,
        0,
        0.004,
      );
    c.chain(
      [
        [[0.15, 1.065, 0.05], 0.014],
        [[0.17, 0.9, 0.055], 0.012],
        [[0.185, 0.72, 0.045], 0.014],
        [[0.19, 0.68, 0.045], 0.022],
      ],
      0.004,
    );
  }
  // The cloak: over the left shoulder, across the back, and round under the right arm to the front.
  const seed = belt ? 1 : 4;
  c.shape(
    [0, 0.95, 0],
    0.75,
    (x, y, z) => {
      const t = Math.max(0, Math.min(1, (1.42 - y) / 1.1));
      const [r, w] = [0.146 + 0.09 * t, 0.2 + 0.062 * t];
      const q = Math.atan2(z / w, x / r);
      const out = (Math.hypot(x / r, z / w) - 1) * r;
      // Its upper edge falls from the left shoulder to the right hip, and the lower one runs along with it.
      const slope = y + z * 1.05 + (x > 0 ? 0.12 : -0.1) * x * 4;
      const edge = Math.max(slope - 1.3, 0.62 + 0.2 * Math.sin(q + 0.6) - y + 0.02 * Math.sin(q * 9));
      const fold =
        0.017 *
        (0.5 - Math.abs(Math.sin((slope * 13 + 1.3 * Math.sin(q * 2 + seed) + 0.6 * Math.sin(q * 5)) * 1.6)));
      return Math.max(out + fold, -(out + 0.05), edge) * 0.62;
    },
    0.012,
  );
  // What hangs over the shoulder, in front and behind.
  c.drape(
    [
      { y: 0.72, x: 0.02, r: 0.2, w: 0.235, deep: 0.024 },
      { y: 1.35, x: 0.005, r: 0.158, w: 0.208, deep: 0.014 },
      { y: 1.47, x: -0.01, r: 0.1, w: 0.17, deep: 0.006 },
    ],
    17,
    seed,
    0.01,
    (_x, _y, z) => Math.abs(z + 0.115) - 0.062,
  );
  shoe(c, [0.045, 0, 0.1], 0.2);
  shoe(c, [0.1, 0, -0.095], -0.2);
}

/** Bare legs with greaves on the shins and sandals, one ahead of the other. */
function barelegs(c: Clay): void {
  for (const e of SIDES) {
    const ahead = e < 0 ? 0.16 : -0.08;
    const knee: P3 = [ahead * 0.75 + 0.035, 0.5, 0.125 * e];
    const ankle: P3 = [ahead - 0.02, 0.085, 0.14 * e];
    c.limb([0, 0.93, 0.09 * e], knee, 0.1, 0.06, 0.02);
    c.egg([ahead * 0.35 + 0.04, 0.72, 0.11 * e], [0.065, 0.15, 0.07], 0.05);
    c.egg([knee[0] + 0.012, 0.5, knee[2]], [0.05, 0.055, 0.05], 0.02);
    c.limb(knee, ankle, 0.054, 0.04, 0.02);
    c.egg([ahead * 0.8 - 0.012, 0.35, 0.134 * e], [0.058, 0.11, 0.054], 0.03);
    // The greave, with an edge round the knee.
    c.limb([knee[0] + 0.012, 0.46, knee[2]], [ankle[0] + 0.02, 0.14, ankle[2]], 0.057, 0.043, 0.004);
    c.egg([knee[0] + 0.022, 0.505, knee[2]], [0.044, 0.05, 0.05], 0.006);
    shoe(c, [ankle[0] - 0.045, 0, 0.14 * e], 0.22 * e);
  }
}

/** A breastplate in the shape of a chest, with two rows of leather strips below it and at the shoulders. */
function cuirass(c: Clay): void {
  trunk(c, 1.02);
  for (const e of SIDES) {
    c.egg([0.075, 1.345, 0.068 * e], [0.062, 0.06, 0.078], 0.025);
    c.egg([0.128, 1.327, 0.075 * e], [0.007, 0.008, 0.008], 0.004);
    for (const [i, y] of [1.245, 1.19, 1.135].entries())
      c.egg([0.112 - i * 0.002, y, 0.032 * e], [0.026, 0.026, 0.03], 0.012);
    c.limb([0.07, 1.25, 0.125 * e], [0.095, 1.08, 0.075 * e], 0.018, 0.014, 0.02);
    // The straps over the shoulders.
    c.chain(
      [
        [[0.105, 1.4, 0.085 * e], 0.022],
        [[0.03, 1.505, 0.095 * e], 0.026],
        [[-0.09, 1.44, 0.09 * e], 0.024],
      ],
      0.006,
    );
  }
  c.drape(
    [
      { y: 1.03, x: 0.004, r: 0.148, w: 0.183, deep: 0 },
      { y: 1.062, x: 0.004, r: 0.148, w: 0.182, deep: 0 },
    ],
    1,
    0,
    0.004,
  );
  const strips = (low: number, high: number, r: number, many: number, seed: number): void =>
    c.shape(
      [0, (low + high) / 2, 0],
      0.36,
      (x, y, z) => {
        const t = (high - y) / (high - low);
        const [a, b] = [r + 0.05 * t, r + 0.038 + 0.05 * t];
        const q = (Math.atan2(z / b, x / a) / (Math.PI * 2)) * many + seed;
        const gap = Math.abs(q - Math.round(q));
        const out = (Math.hypot(x / a, z / b) - 1) * a;
        const end = low + 0.02 * (1 - Math.sqrt(Math.max(0, 1 - ((0.5 - gap) * 2.2 - 0.1) ** 2)));
        return (
          Math.max(out - 0.004 + 0.022 * smooth(0.1, 0, 0.5 - gap), -(out + 0.045), y - high, end - y) * 0.7
        );
      },
      0.006,
    );
  strips(0.66, 0.99, 0.15, 17, 0);
  strips(0.8, 1.04, 0.158, 17, 0.5);
  c.drape(
    [
      { y: 0.6, x: 0.01, r: 0.196, w: 0.232, deep: 0.02 },
      { y: 0.95, x: 0.005, r: 0.135, w: 0.165, deep: 0.006 },
    ],
    12,
    2,
    0.01,
  );
}

/** A round shield, bulging forward, with a star on it. In its own frame: x is out of its face. */
function buckler(c: Clay, r: number): void {
  c.shape(
    [0, 0, 0],
    r + 0.05,
    (x, y, z) => {
      const d = Math.hypot(y, z);
      const dome = 0.085 * (1 - (d / r) ** 2);
      const q = Math.atan2(z, y);
      const ray = Math.cos((((((q / (Math.PI * 2)) * 16) % 1) + 1) % 1) * Math.PI * 2);
      const star = 0.008 * smooth(0.02, -0.02, d - r * (0.36 + 0.3 * ray)) * (d < r * 0.72 ? 1 : 0);
      const rim = 0.014 * smooth(r * 0.86, r * 0.89, d);
      return Math.max(Math.abs(x - dome) - 0.02 - star - rim, d - r) * 0.6;
    },
    0.004,
  );
}

const sword = (c: Clay, palm: P3, way: P3): void => {
  const l = Math.hypot(...way);
  const at = (t: number): P3 => [
    palm[0] + (way[0] / l) * t,
    palm[1] + (way[1] / l) * t,
    palm[2] + (way[2] / l) * t,
  ];
  c.limb(at(-0.09), at(0.075), 0.013, 0.013, 0.003);
  c.egg(at(-0.1), [0.021, 0.021, 0.021], 0.004);
  // The blade, and the guard across it.
  const side: P3 = Math.abs(way[1] / l) > 0.6 ? [1, 0, 0] : [0, 1, 0];
  const g = at(0.085);
  c.limb(
    [g[0] - side[0] * 0.085, g[1] - side[1] * 0.085, g[2]],
    [g[0] + side[0] * 0.085, g[1] + side[1] * 0.085, g[2]],
    0.012,
    0.012,
    0.003,
  );
  c.rod([at(0.08), at(0.45), at(0.74), at(0.84)], 0.02, 0.006);
};

/** Someone on their feet. */
function standing(c: Clay, dress: string, arm: Arm, extra: string, v: number): void {
  const armed = extra.includes('s');
  const shielded = extra.includes('h');
  if (dress === 'robe') {
    robe(c, v !== 1);
    arms(c, arm, false, v === 0 ? 'book' : 'nothing', v === 0 ? 'chest' : v === 1 ? 'chest' : 'down');
    c.within([-0.012, 1.505, 0], [1, 0, 0.05], [0, 1, 0], () =>
      head(
        c,
        v === 0
          ? { beard: 'long', hat: 'cowl' }
          : v === 1
            ? { hair: 'long', hat: 'veil' }
            : { beard: 'full', hair: 'short' },
      ),
    );
    return;
  }
  if (dress === 'warrior') {
    barelegs(c);
    cuirass(c);
    const { palm } = arms(c, arm, true, shielded ? 'shield' : 'sword');
    if (shielded) c.within([0.25, 1.09, -0.27], [0.75, 0.05, -0.66], [0, 1, 0], () => buckler(c, 0.33));
    c.within([-0.115, 0, 0], [1, 0, 0], [0, 1, 0], () => c.sheet(1.46, 1.2, 0.13, 0.29, 0.03, 2, 0.12));
    for (const e of SIDES) c.egg([0.04, 1.47, 0.125 * e], [0.022, 0.026, 0.026], 0.006);
    if (armed) sword(c, palm, arm === 'down' ? [0.12, -1, 0] : [0.15, 1, 0.05]);
    else if (arm === 'down' && !shielded)
      c.rod(
        [
          [0.1, 0, 0.29],
          [0.06, 2.35, 0.27],
        ],
        0.014,
      );
    c.within([-0.012, 1.505, 0], [1, 0, 0.12], [0, 1, 0], () =>
      head(c, { hat: 'helmet', beard: v === 1 ? 'full' : 'none' }),
    );
    return;
  }
  // A man of 1900, or one of our own time in a jacket.
  // The coat first, as what is cut out of it would be cut out of the legs too.
  coat(c, [0.62, 0.68, 0.8][v]!, v === 2);
  trousers(c, 0.09, v === 1);
  const { palm } = arms(
    c,
    arm,
    false,
    armed ? 'sword' : v === 1 ? 'book' : 'nothing',
    v === 0 ? 'hip' : 'down',
  );
  if (armed) sword(c, palm, arm === 'down' ? [0.25, -1, 0.05] : [0.25, 1, 0]);
  if (v === 1) {
    // Two belts of cartridges, crossed on the chest, and one round the waist.
    for (const e of SIDES)
      for (let i = 0; i < 9; i++) {
        const [y, z] = [1.44 - i * 0.042, (0.15 - i * 0.034) * e];
        c.within([c.front(y, z) + 0.002, y, z], [1, 0, 0.3 * Math.sign(z)], [0, 1, 0.8 * e], () =>
          c.slab([0, 0, 0], [0.014, 0.025, 0.017], 0.005, 0.003),
        );
      }
    c.drape(
      [
        { y: 1.03, x: 0.008, r: 0.153, w: 0.183, deep: 0 },
        { y: 1.075, x: 0.008, r: 0.15, w: 0.18, deep: 0 },
      ],
      1,
      0,
      0.004,
    );
    c.slab([c.front(1.052, 0) + 0.002, 1.052, 0], [0.012, 0.028, 0.034], 0.006, 0.003);
  }
  c.within([-0.012, 1.505, 0], [1, 0.02, v === 2 ? -0.18 : 0.12], [0, 1, 0], () =>
    head(c, v === 0 ? { beard: 'moustache' } : v === 1 ? { beard: 'full' } : { beard: 'none' }),
  );
}

/** A horse. In the air it stands on its hind legs, turned up about its hips by `tip`. */
function horse(c: Clay, tip: number): void {
  const up = tip > 0.1;
  const hip: P3 = [-0.56, up ? 1.02 : 1.2, 0];
  const front = (): void => {
    // From here on the hips are the origin.
    const o = (x: number, y: number, z = 0): P3 => [x + 0.56, y - 1.2, z];
    c.egg(o(-0.06, 1.27), [0.64, 0.33, 0.285], 0.06);
    c.egg(o(0.4, 1.28), [0.31, 0.38, 0.265], 0.1);
    c.egg(o(-0.56, 1.33), [0.34, 0.31, 0.27], 0.1);
    c.egg(o(0.26, 1.54), [0.24, 0.1, 0.075], 0.08);
    c.limb(o(-0.5, 1.56), o(0.1, 1.53), 0.07, 0.07, 0.09, 0.8);
    for (const e of SIDES) {
      c.egg(o(0.68, 1.2, 0.105 * e), [0.13, 0.17, 0.12], 0.06);
      c.limb(o(0.3, 1.5, 0.17 * e), o(0.62, 1.15, 0.2 * e), 0.09, 0.115, 0.06, 0.75);
      c.egg(o(-0.68, 1.24, 0.15 * e), [0.24, 0.29, 0.145], 0.07);
      // Ribs and the hollow of the flank.
      c.egg(o(-0.36, 1.13, 0.27 * e), [0.08, 0.16, 0.05], 0.07, true);
    }
    // The neck: deep where it comes out of the chest, and narrow behind the jaw.
    c.limb(o(0.5, 1.42), o(0.93, 1.98), 0.27, 0.145, 0.09, 0.58);
    c.limb(o(0.36, 1.62), o(0.86, 2.16), 0.115, 0.075, 0.07, 0.62);
    for (const e of SIDES) c.limb(o(0.62, 1.42, 0.12 * e), o(0.95, 1.95, 0.062 * e), 0.05, 0.035, 0.05);
    c.within(o(0.93, 2.1), [0.8, -0.6, 0], [0.6, 0.8, 0], () => skull(c));
    // The mane, in locks that fall to the right.
    const crest: P3[] = [o(0.3, 1.68), o(0.45, 1.86), o(0.6, 2.02), o(0.74, 2.15), o(0.87, 2.25)];
    for (let i = 0; i < 17; i++) {
      const t = (i / 16) * (crest.length - 1);
      const k = Math.min(crest.length - 2, Math.floor(t));
      const a = crest[k]!;
      const b = crest[k + 1]!;
      const s = t - k;
      const p: P3 = [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, 0];
      const w = Math.sin(i * 2.3);
      c.chain(
        [
          [[p[0], p[1], 0.012], 0.042],
          [[p[0] - 0.05, p[1] - 0.09, 0.095], 0.036],
          [[p[0] - 0.12 - 0.02 * w, p[1] - 0.22, 0.15 + 0.012 * w], 0.03],
          [[p[0] - 0.13 + 0.03 * w, p[1] - 0.33 - 0.03 * w, 0.165], 0.012],
        ],
        0.012,
        0.75,
      );
    }
    // The saddle on its cloth, the girth, and a strap round the chest.
    c.shape(
      o(-0.08, 1.4),
      0.56,
      (x, y, z) => {
        const [u, v, w] = [(x - 0.5) / 0.64, (y - 0.08) / 0.345, z / 0.3];
        const q = Math.sqrt(u * u + v * v + w * w);
        const far = (q - 1) * 0.31;
        const cloth = Math.max(Math.abs(x - 0.42) - 0.27, -0.05 - y);
        return Math.max(far - 0.012, -(far + 0.05), cloth) * 0.8;
      },
      0.008,
    );
    c.egg(o(-0.06, 1.625), [0.27, 0.055, 0.15], 0.02);
    c.limb(o(0.17, 1.68, -0.06), o(0.17, 1.68, 0.06), 0.032, 0.032, 0.03);
    c.limb(o(-0.28, 1.68, -0.1), o(-0.28, 1.68, 0.1), 0.032, 0.032, 0.03);
    for (const e of SIDES) {
      c.chain(
        [
          [o(0.18, 1.5, 0.21 * e), 0.016],
          [o(0.52, 1.36, 0.255 * e), 0.016],
          [o(0.76, 1.3, 0.13 * e), 0.016],
          [o(0.82, 1.28, 0), 0.016],
        ],
        0.004,
      );
      c.chain(
        [
          [o(-0.02, 1.5, 0.26 * e), 0.02],
          [o(-0.02, 1.2, 0.298 * e), 0.02],
          [o(-0.02, 1, 0.19 * e), 0.02],
          [o(-0.02, 0.93, 0), 0.02],
        ],
        0.004,
      );
    }
    // The forelegs: on the ground with one lifted to walk, or both drawn up.
    for (const e of SIDES) {
      const z = 0.165 * e;
      const [elbow, knee, fetlock, tip_] = (
        up
          ? [
              o(0.62, 1.02, z),
              o(0.98, 0.98 + 0.07 * e, z),
              o(0.86, 0.63 + 0.05 * e, z),
              o(0.76, 0.56 + 0.05 * e, z),
            ]
          : e > 0
            ? [o(0.55, 1, z), o(0.86, 0.82, z), o(0.8, 0.48, z), o(0.7, 0.4, z)]
            : [o(0.5, 0.98, z), o(0.52, 0.56, z), o(0.5, 0.17, z), o(0.56, 0.05, z)]
      ) as [P3, P3, P3, P3];
      c.limb(o(0.52, 1.18, 0.18 * e), elbow, 0.15, 0.115, 0.05, 0.75);
      c.limb(elbow, knee, 0.105, 0.058, 0.03);
      c.egg(knee, [0.066, 0.07, 0.06], 0.02);
      c.limb(knee, fetlock, 0.047, 0.04, 0.015);
      c.egg(fetlock, [0.05, 0.05, 0.045], 0.015);
      hoof(c, fetlock, tip_);
    }
  };
  c.tipped(hip, tip, front);
  for (const e of SIDES) {
    const z = 0.17 * e;
    // Where they stand on the ground: under the hips when it rears, and bent as under a weight.
    const s = up ? 0.1 * e : e > 0 ? 0.1 : -0.12;
    const stifle: P3 = up ? [-0.36 + s * 0.6, 0.74, z] : [-0.42 + s * 0.4, 0.93, z];
    const hock: P3 = up ? [-0.74 + s, 0.47, z] : [-0.86 + s * 0.8, 0.6, z];
    const fetlock: P3 = up ? [-0.56 + s, 0.15, z] : [-0.8 + s, 0.16, z];
    c.limb([hip[0] - 0.02, hip[1], 0.15 * e], stifle, 0.225, 0.135, 0.07, 0.68);
    c.limb(
      [hip[0] - 0.16, hip[1] - 0.06, 0.15 * e],
      [(stifle[0] + hock[0]) / 2 - 0.05, (stifle[1] + hock[1]) / 2 + 0.02, z],
      0.17,
      0.085,
      0.06,
      0.65,
    );
    c.limb(stifle, hock, 0.125, 0.056, 0.03, 0.8);
    c.egg([hock[0] - 0.012, hock[1] + 0.01, z], [0.066, 0.075, 0.052], 0.02);
    c.limb([hock[0] - 0.05, hock[1] + 0.05, z], [stifle[0] - 0.12, stifle[1] + 0.02, z], 0.024, 0.04, 0.03);
    c.limb(hock, fetlock, 0.052, 0.042, 0.015);
    c.egg(fetlock, [0.052, 0.05, 0.047], 0.015);
    hoof(c, fetlock, [fetlock[0] + 0.07, 0.05, z]);
  }
  // The tail: a thick fall of combed hair that swings out behind, or props it up when it rears.
  const fall: readonly (readonly [P3, number])[] = up
    ? [
        [[-0.84, 0.86, 0], 0.055],
        [[-1.08, 0.86, 0], 0.075],
        [[-1.25, 0.66, 0.01], 0.095],
        [[-1.31, 0.4, 0.03], 0.09],
        [[-1.27, 0.2, 0.05], 0.06],
      ]
    : [
        [[-0.86, 1.42, 0], 0.055],
        [[-1.02, 1.4, 0], 0.075],
        [[-1.18, 1.14, 0.01], 0.095],
        [[-1.24, 0.82, 0.03], 0.09],
        [[-1.22, 0.58, 0.05], 0.06],
      ];
  const hair = (x: number, y: number, z: number): number => {
    const q = z + 0.02 * Math.sin(y * 7 + x * 3);
    return 0.013 * (0.6 - Math.abs(Math.sin(q * 48))) + 0.004 * Math.sin(q * 150 + y * 6);
  };
  for (let i = 1; i < fall.length; i++)
    c.limb(fall[i - 1]![0], fall[i]![0], fall[i - 1]![1], fall[i]![1], 0.03, 1.25, hair);
  const [last, tip_] = fall.slice(-2).map((f) => f[0]) as [P3, P3];
  for (let i = 0; i < 6; i++) {
    const w = (i - 2.5) * 0.026;
    const k = Math.sin(i * 2.3);
    c.chain(
      [
        [[last[0] + 0.02 * k, last[1], last[2] + w * 1.3], 0.05],
        [[tip_[0] - 0.02 + 0.03 * k, tip_[1], tip_[2] + w * 1.2], 0.036],
        [[tip_[0] + 0.07 + 0.03 * k, tip_[1] - 0.13 + 0.03 * k, tip_[2] + w + 0.02], 0.012],
      ],
      0.03,
    );
  }
}

function hoof(c: Clay, fetlock: P3, tip: P3): void {
  c.limb(fetlock, tip, 0.04, 0.043, 0.012);
  const d: P3 = [tip[0] - fetlock[0], tip[1] - fetlock[1], tip[2] - fetlock[2]];
  const l = Math.hypot(...d);
  const by = 0.055 / l;
  c.limb(tip, [tip[0] + d[0] * by, Math.max(0.012, tip[1] + d[1] * by), tip[2]], 0.055, 0.066, 0.004);
}

/** The head of a horse, from its poll to its lips along x. */
function skull(c: Clay): void {
  c.on('muzzle', 0.015, () => {
    c.limb([-0.12, -0.05, 0], [0.06, 0, 0], 0.13, 0.115, 0.03, 0.75);
    c.limb([0.02, 0.012, 0], [0.4, -0.012, 0], 0.112, 0.066, 0.03, 0.72);
    for (const e of SIDES) {
      c.egg([0.06, -0.065, 0.04 * e], [0.13, 0.125, 0.045], 0.04);
      // The ridge of the cheek, down to the nostril.
      c.limb([0.12, 0.012, 0.075 * e], [0.34, -0.005, 0.048 * e], 0.018, 0.012, 0.025);
      c.egg([0.11, 0.055, 0.075 * e], [0.05, 0.027, 0.022], 0.02);
      c.egg([0.115, 0.034, 0.088 * e], [0.032, 0.021, 0.018], 0.01, true);
      c.egg([0.115, 0.034, 0.075 * e], [0.021, 0.018, 0.017], 0.003);
      c.egg([0.425, 0.012, 0.04 * e], [0.034, 0.027, 0.02], 0.012);
      c.egg([0.438, 0.014, 0.056 * e], [0.021, 0.015, 0.012], 0.006, true);
      c.limb([-0.045, 0.095, 0.055 * e], [-0.02, 0.225, 0.07 * e], 0.036, 0.009, 0.015, 0.8);
      c.egg([-0.01, 0.165, 0.071 * e], [0.014, 0.05, 0.014], 0.008, true);
    }
    c.egg([0.425, -0.035, 0], [0.055, 0.045, 0.043], 0.02);
    c.egg([0.37, -0.085, 0], [0.06, 0.028, 0.034], 0.025);
    c.slab([0.45, -0.062, 0], [0.075, 0.0045, 0.07], 0.003, 0.006, true);
    // Between the ears a lock falls over the forehead.
    for (const w of [-0.02, 0.01, 0.03])
      c.chain(
        [
          [[-0.04, 0.12, w * 0.5], 0.032],
          [[0.07, 0.135, w], 0.026],
          [[0.17, 0.095, w * 1.5], 0.008],
        ],
        0.01,
      );
    // The bridle, with a ring at each side of the mouth.
    for (const e of SIDES) {
      c.chain(
        [
          [[-0.05, 0.12, 0.045 * e], 0.011],
          [[0.02, 0.02, 0.1 * e], 0.011],
          [[0.36, -0.045, 0.064 * e], 0.011],
        ],
        0.003,
      );
      c.chain(
        [
          [[0.27, 0.088, 0], 0.011],
          [[0.27, 0.04, 0.066 * e], 0.011],
          [[0.26, -0.04, 0.07 * e], 0.011],
          [[0.27, -0.1, 0], 0.011],
        ],
        0.003,
      );
      c.chain(
        [
          [[0.03, 0.128, 0], 0.011],
          [[0.02, 0.07, 0.09 * e], 0.011],
        ],
        0.003,
      );
      c.egg([0.37, -0.05, 0.066 * e], [0.021, 0.021, 0.01], 0.003);
    }
  });
}

/** Somebody on a horse. */
function mounted(c: Clay, tip: number, armed: boolean, warrior: boolean): void {
  // So that it stands over the middle of its plinth.
  const back = tip > 0.1 ? -0.3 : 0;
  c.within([back, 0, 0], [1, 0, 0], [0, 1, 0], () => {
    horse(c, tip);
    const [px, py] =
      tip > 0.1
        ? [
            -0.56 + Math.cos(tip) * 0.52 - Math.sin(tip) * 0.5,
            1.02 + Math.sin(tip) * 0.52 + Math.cos(tip) * 0.5,
          ]
        : [-0.06, 1.7];
    // The seat is where his hips are; he leans forward less than the horse goes up.
    const seat = 0.98;
    const turn = tip * 0.42;
    c.on('rider', GRAIN, () =>
      c.tipped([px, py, 0], turn, () => {
        c.within([0, -seat + 0.06, 0], [1, 0, 0], [0, 1, 0], () => {
          if (warrior) cuirass(c);
          else coat(c, 0.86, false);
          const palm: P3 = armed ? [0.2, 1.86, 0.36] : [0.33, 1.13, 0.06];
          const reach: [P3, P3][] = [
            [
              [0.06, 1.18, -0.27],
              [0.31, 1.15, -0.08],
            ],
            armed
              ? [
                  [0.09, 1.55, 0.35],
                  [0.17, 1.8, 0.36],
                ]
              : [
                  [0.06, 1.18, 0.27],
                  [0.31, 1.15, 0.08],
                ],
          ];
          SIDES.forEach((e, i) => {
            const [elbow, wrist] = reach[i]!;
            const from: P3 = [-0.012, 1.425, 0.178 * e];
            if (warrior) {
              c.egg([-0.01, 1.42, 0.182 * e], [0.066, 0.075, 0.062], 0.04);
              c.limb(from, elbow, 0.056, 0.045, 0.03);
              c.limb(elbow, wrist, 0.046, 0.03, 0.012);
            } else sleeve(c, from, elbow, wrist, 0.072, 0.054, e);
            hand(
              c,
              wrist,
              [wrist[0] - elbow[0], wrist[1] - elbow[1], wrist[2] - elbow[2]],
              armed && e > 0 ? [0, 0, 1] : [0.1, 1, 0.2 * e],
              e,
              'fist',
            );
          });
          if (armed) sword(c, palm, [0.32, 1, 0.06]);
          c.within([-0.012, 1.505, 0], [1, -0.05 + turn * -0.5, 0.16], [0, 1, 0], () =>
            head(c, warrior ? { hat: 'none', hair: 'long' } : { beard: 'moustache' }),
          );
          if (warrior)
            c.within(
              [-0.1, 1.46, 0],
              [Math.cos(0.75), Math.sin(-0.75), 0],
              [Math.sin(0.75), Math.cos(0.75), 0],
              () => c.sheet(0.02, 1.15, 0.14, 0.4, 0.05, 1, 0.22),
            );
        });
        // His legs, astride: over the saddle and down behind the girth.
        for (const e of SIDES) {
          const knee: P3 = [0.33, -0.17, 0.325 * e];
          const heel: P3 = [0.12, -0.62, 0.35 * e];
          c.limb([0.02, 0.05, 0.12 * e], knee, 0.115, 0.08, 0.04, 0.9);
          if (warrior) {
            c.limb(knee, heel, 0.06, 0.044, 0.02);
            c.egg([0.22, -0.34, 0.345 * e], [0.055, 0.1, 0.055], 0.03);
          } else c.limb(knee, heel, 0.082, 0.064, 0.015);
          c.within([heel[0] - 0.045, heel[1] - 0.1, heel[2]], [1, 0.12, 0.15 * e], [-0.12, 1, 0], () =>
            shoe(c, [0, 0, 0], 0),
          );
          c.rod(
            [
              [0.16, 0.02, 0.27 * e],
              [0.17, -0.35, 0.36 * e],
              [0.19, -0.7, 0.37 * e],
            ],
            0.009,
          );
          c.slab([0.19, -0.725, 0.355 * e], [0.05, 0.012, 0.06], 0.006, 0.003);
        }
      }),
    );
    // The reins, from the rings at the mouth to his left hand.
    let bit: P3[] = [];
    let fist: P3 = [0, 0, 0];
    c.tipped([-0.56, tip > 0.1 ? 1.02 : 1.2, 0], tip, () =>
      c.within(
        [1.49, 0.9, 0],
        [0.8, -0.6, 0],
        [0.6, 0.8, 0],
        () => (bit = SIDES.map((e) => c.place([0.37, -0.05, 0.075 * e]))),
      ),
    );
    c.tipped([px, py, 0], turn, () => (fist = c.place([0.36, 0.25, -0.05])));
    bit.forEach((b, i) => {
      const e = SIDES[i]!;
      c.rods.push({
        points: [b, [(b[0] + fist[0]) / 2, (b[1] + fist[1]) / 2 - 0.06, 0.16 * e], fist],
        r: 0.009,
        end: 0.009,
      });
    });
  });
}

/** An emperor on his throne, in a long robe. He is 1.75 from his feet to the top of his crown. */
function enthroned(c: Clay): void {
  c.slab([-0.16, 0.26, 0], [0.37, 0.26, 0.42], 0.015, 0.004);
  c.slab([-0.14, 0.52, 0], [0.4, 0.03, 0.45], 0.012, 0.004);
  c.slab([-0.13, 0.03, 0], [0.42, 0.035, 0.47], 0.012, 0.004);
  c.slab([-0.46, 0.95, 0], [0.05, 0.55, 0.38], 0.02, 0.004);
  c.shape(
    [-0.46, 1.45, 0],
    0.42,
    (x, y, z) => Math.max(Math.hypot(z, (y - 1.42) * 1.3) - 0.38, Math.abs(x + 0.46) - 0.05, 1.4 - y) * 0.75,
    0.01,
  );
  for (const e of SIDES) {
    c.slab([-0.12, 0.87, 0.4 * e], [0.36, 0.035, 0.055], 0.015, 0.004);
    c.limb([0.2, 0.84, 0.4 * e], [0.2, 0.55, 0.4 * e], 0.035, 0.045, 0.01);
    c.egg([0.24, 0.87, 0.4 * e], [0.05, 0.05, 0.06], 0.008);
    c.limb([-0.47, 1.42, 0.36 * e], [-0.47, 1.58, 0.36 * e], 0.035, 0.012, 0.01);
    // Panels let into the sides.
    c.slab([-0.16, 0.27, 0.43 * e], [0.26, 0.15, 0.02], 0.004, 0.004, true);
  }
  const lap = -0.45;
  c.within([-0.13, lap, 0], [1, 0, 0], [0, 1, 0], () => {
    trunk(c, 1.04);
    // Folds that run round the chest from shoulder to hip.
    c.shape(
      [0, 1.2, 0],
      0.4,
      (x, y, z) => {
        const out = (Math.hypot(x / 0.155, z / 0.2) - 1) * 0.155;
        const fold = 0.016 * (0.5 - Math.abs(Math.sin((y * 9 + z * 9 + 0.7 * Math.sin(z * 9)) * 1.5)));
        return Math.max(out + fold, y - 1.42, 0.97 - y) * 0.6;
      },
      0.02,
    );
  });
  // The lap, and the robe that falls from the knees.
  for (const e of SIDES) {
    c.limb(
      [-0.12, 0.66, 0.11 * e],
      [0.31, 0.67, 0.165 * e],
      0.135,
      0.115,
      0.05,
      1,
      creased([0.12, 0.72, 0.13 * e], 0.012, e),
    );
    c.limb([0.32, 0.65, 0.165 * e], [0.36, 0.1, 0.17 * e], 0.11, 0.1, 0.04);
    shoe(c, [0.33, 0, 0.16 * e], 0.15 * e);
  }
  c.shape(
    [0.3, 0.36, 0],
    0.55,
    (x, y, z) => {
      const t = Math.max(0, Math.min(1, (0.7 - y) / 0.65));
      const front =
        x - (0.4 + 0.035 * t) + 0.55 * Math.max(0, Math.abs(z) - 0.2) - 0.05 * Math.cos(z * 17) * (1 - t);
      const fold =
        (0.012 + 0.02 * t) * Math.sin(z * 62 + 1.6 * Math.sin(y * 6 + z * 8)) +
        0.02 * Math.sin(y * 9 - Math.abs(z) * 14) * (1 - t);
      return (
        Math.max(
          front + fold,
          -(x - 0.17),
          Math.abs(z) - 0.29 - 0.03 * t,
          y - 0.72 + 1.2 * Math.max(0, x - 0.36),
          0.025 - y,
        ) * 0.55
      );
    },
    0.03,
  );
  const lift = (p: P3): P3 => [p[0] - 0.13, p[1] + lap, p[2]];
  const reach: Record<Side, [P3, P3, P3, Grip]> = {
    1: [[0.05, 1.12, 0.36], [0.27, 1.36, 0.4], [0, 0, 1], 'open'],
    [-1]: [[0.02, 1.15, -0.34], [0.28, 1.17, -0.33], [0.1, 1, -0.1], 'fist'],
  };
  for (const e of SIDES) {
    const [elbow, wrist, back, grip] = reach[e];
    sleeve(c, lift([-0.012, 1.425, 0.178 * e]), lift(elbow), lift(wrist), 0.08, 0.068, e);
    const [a, b] = [lift(elbow), lift(wrist)];
    // Wide sleeves that hang from the arm.
    c.limb([a[0] + 0.05, a[1] - 0.02, a[2]], [b[0] - 0.03, b[1] - 0.07, b[2]], 0.06, 0.06, 0.03, 0.7);
    hand(c, b, [b[0] - a[0], b[1] - a[1], b[2] - a[2]], back, e, grip);
  }
  const s = lift([0.35, 1.2, -0.33]);
  c.rod(
    [
      [s[0], s[1] - 0.1, s[2]],
      [s[0] + 0.03, s[1] + 0.62, s[2]],
    ],
    0.014,
  );
  c.egg([s[0] + 0.03, s[1] + 0.65, s[2]], [0.035, 0.035, 0.035], 0.003);
  c.within(lift([-0.012, 1.505, 0]), [1, -0.04, 0], [0, 1, 0], () =>
    head(c, { hat: 'crown', beard: 'full', hair: 'long' }),
  );
}

/** A lion, on all fours with one paw ahead, or sitting up. Its back is about 0.9 high. */
function lion(c: Clay, sits: boolean): void {
  const chest: P3 = sits ? [0.24, 0.72, 0] : [0.34, 0.73, 0];
  const rump: P3 = sits ? [-0.36, 0.3, 0] : [-0.47, 0.74, 0];
  const mid: P3 = [(chest[0] + rump[0]) / 2, (chest[1] + rump[1]) / 2, 0];
  c.egg(chest, [0.24, 0.27, 0.19], 0.05);
  c.limb(chest, rump, 0.195, 0.15, 0.1, 0.86);
  c.egg(rump, [0.2, sits ? 0.22 : 0.19, 0.165], 0.08);
  // The spine, ribs that show, and a belly drawn in behind them.
  c.chain(
    [
      [[chest[0] - 0.14, chest[1] + 0.17, 0], 0.07],
      [[mid[0], mid[1] + 0.14, 0], 0.045],
      [[rump[0] - 0.02, rump[1] + 0.13, 0], 0.06],
    ],
    0.07,
  );
  for (const e of SIDES) {
    c.egg([chest[0] + 0.02, chest[1] - 0.02, 0.13 * e], [0.15, 0.22, 0.085], 0.05);
    if (!sits) c.egg([rump[0] + 0.02, rump[1] - 0.05, 0.11 * e], [0.18, 0.2, 0.085], 0.05);
    for (let i = 0; i < 4; i++)
      c.limb(
        [mid[0] + 0.08 - i * 0.055, mid[1] + 0.07, 0.15 * e],
        [mid[0] + 0.12 - i * 0.055, mid[1] - 0.1, 0.13 * e],
        0.012,
        0.009,
        0.03,
      );
    c.egg([rump[0] + 0.23, rump[1] - (sits ? -0.02 : 0.13), 0.13 * e], [0.1, 0.09, 0.06], 0.08, true);
  }
  const paw = (x: number, y: number, z: number): void => {
    c.egg([x + 0.05, y + 0.05, z], [0.1, 0.055, 0.075], 0.02);
    for (const w of [-0.05, -0.017, 0.017, 0.05]) {
      c.egg([x + 0.125, y + 0.04, z + w], [0.042, 0.04, 0.021], 0.008);
      c.limb([x + 0.15, y + 0.045, z + w], [x + 0.175, y + 0.018, z + w], 0.009, 0.003, 0.004);
    }
  };
  for (const e of SIDES) {
    const z = 0.135 * e;
    const step = sits ? 0 : e > 0 ? 0.16 : -0.08;
    const elbow: P3 = [chest[0] - 0.02 + step * 0.4, 0.5, z];
    c.limb([chest[0] + 0.02, 0.76, 0.12 * e], elbow, 0.125, 0.085, 0.05, 0.8);
    c.limb(elbow, [chest[0] + 0.05 + step, 0.09, z], 0.08, 0.058, 0.03);
    paw(chest[0] + 0.03 + step, 0, z);
    if (sits) {
      c.egg([-0.3, 0.27, 0.175 * e], [0.24, 0.22, 0.095], 0.05);
      c.limb([-0.2, 0.16, 0.19 * e], [-0.42, 0.07, 0.19 * e], 0.08, 0.05, 0.03);
      paw(-0.13, 0, 0.21 * e);
      c.limb([-0.42, 0.06, 0.2 * e], [-0.1, 0.05, 0.21 * e], 0.05, 0.05, 0.03);
    } else {
      const back = e > 0 ? -0.12 : 0.08;
      const knee: P3 = [-0.45 + back * 0.6, 0.47, z];
      const hock: P3 = [-0.68 + back, 0.27, z];
      c.limb([-0.56, 0.68, 0.11 * e], knee, 0.15, 0.09, 0.05, 0.7);
      c.limb(knee, hock, 0.085, 0.045, 0.03);
      c.limb(hock, [-0.64 + back, 0.07, z], 0.045, 0.045, 0.02);
      paw(-0.66 + back, 0, z);
    }
  }
  const tail: [P3, number][] = sits
    ? [
        [[-0.56, 0.16, 0], 0.045],
        [[-0.72, 0.06, 0.12], 0.034],
        [[-0.6, 0.045, 0.32], 0.03],
        [[-0.36, 0.05, 0.38], 0.03],
      ]
    : [
        [[-0.72, 0.8, 0], 0.045],
        [[-0.9, 0.7, 0.04], 0.034],
        [[-0.94, 0.42, 0.08], 0.03],
        [[-1.02, 0.24, 0.09], 0.03],
      ];
  c.chain(tail, 0.03);
  const end = tail.at(-1)![0];
  c.egg(end, [0.06, 0.05, 0.05], 0.02, false, (x, y, z) => 0.008 * Math.sin(x * 60 + z * 80 + y * 50));
  c.within([chest[0] + (sits ? 0.12 : 0.2), 1.02, 0], [1, -0.06, 0], [0, 1, 0], () => {
    c.on('muzzle', 0.013, () => {
      // The mane: thick hair that is combed back from the face, with some locks that stand out at its edges.
      const strands: (
        deep: number,
        many: number,
        turn: number,
      ) => (x: number, y: number, z: number) => number = (deep, many, turn) => (x, y, z) => {
        const out = Math.hypot(y, z);
        const a = Math.atan2(z, y + 0.02) + turn * Math.sin(x * 17 + out * 9) * 0.16;
        const lock = Math.abs(Math.sin(a * many * 0.5 + 0.8 * Math.sin(a * 3 + turn)));
        const hair = Math.sin(a * many * 2.1 + Math.sin(x * 31) * 0.8);
        // Row upon row, each one lifting where it ends.
        const row = ((((x * 9.5 + 0.35 * Math.sin(a * many * 0.5 + 1)) % 1) + 1) % 1) - 0.5;
        return deep * (0.55 - lock - 0.18 * hair + 0.75 * row) * smooth(0.05, 0.13, out);
      };
      c.egg([-0.19, -0.2, 0], [0.23, 0.29, 0.21], 0.05, false, strands(0.016, 15, 1));
      c.egg([-0.1, -0.03, 0], [0.18, 0.265, 0.235], 0.03, false, strands(0.02, 17, -1));
      c.egg([-0.02, 0.01, 0], [0.11, 0.2, 0.185], 0.012, false, strands(0.016, 15, 1));
      for (let i = 0; i < 15; i++) {
        const a = ((i + 0.5) / 15) * Math.PI * 2;
        const [q, k, w] = [Math.sin(a), Math.cos(a), Math.sin(i * 2.7)];
        const low = k < 0 ? 1.2 : 1;
        c.chain(
          [
            [[-0.06, k * 0.19 * low, q * 0.17], 0.05],
            [[-0.15, k * 0.25 * low, q * 0.22 + 0.01 * w], 0.036],
            [[-0.24, k * 0.265 * low - 0.05, q * 0.235 + 0.03 * w], 0.007],
          ],
          0.03,
        );
      }
      c.egg([0.06, 0.03, 0], [0.13, 0.12, 0.115], 0.02);
      c.egg([0.17, -0.02, 0], [0.095, 0.072, 0.068], 0.03);
      c.limb([0.08, 0.075, 0], [0.225, 0.028, 0], 0.045, 0.03, 0.02);
      c.egg([0.25, 0.015, 0], [0.02, 0.02, 0.034], 0.01);
      c.egg([0.185, -0.085, 0], [0.065, 0.032, 0.045], 0.02);
      for (const e of SIDES) {
        c.egg([0.21, -0.035, 0.034 * e], [0.05, 0.038, 0.036], 0.012);
        c.limb([0.13, 0.095, 0.03 * e], [0.1, 0.092, 0.085 * e], 0.022, 0.018, 0.015);
        c.egg([0.158, 0.06, 0.06 * e], [0.022, 0.016, 0.02], 0.012, true);
        c.egg([0.136, 0.058, 0.058 * e], [0.02, 0.016, 0.019], 0.003);
        c.egg([0.156, 0.059, 0.063 * e], [0.005, 0.006, 0.006], 0.003, true);
        c.egg([0.262, 0.008, 0.016 * e], [0.01, 0.008, 0.008], 0.004, true);
        c.egg([-0.01, 0.15, 0.1 * e], [0.025, 0.045, 0.04], 0.012);
        c.egg([0.015, 0.152, 0.104 * e], [0.016, 0.028, 0.025], 0.008, true);
      }
      c.slab([0.25, -0.066, 0], [0.085, 0.006, 0.07], 0.004, 0.008, true);
      c.slab([0.262, -0.035, 0], [0.02, 0.03, 0.0035], 0.003, 0.006, true);
    });
  });
}

/** How far the finest grain and what is modelled reach, for `Clay`: that of a coat. */
const GRAIN = 0.021;

/** Models whatever a name asks for, see `figures.ts`. */
export function mould(name: string): Clay {
  const [kind, a = '', b = '', d = '', e = '0'] = name.split('/');
  const c = new Clay(kind === 'rider' || kind === 'lion' ? GRAIN * 1.25 : GRAIN);
  if (kind === 'man') standing(c, a, b as Arm, d, +e);
  else if (kind === 'rider') mounted(c, +a, b === 'sword', d === 'warrior');
  else if (kind === 'throne') enthroned(c);
  else if (kind === 'lion') lion(c, a === 'sits');
  else throw new Error(`Nobody knows how to model ${name}`);
  return c;
}
