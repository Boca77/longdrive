/** The small things there are many of in the streets of Skopje, near and far. */
import type { BufferGeometry } from 'three';
import { bar, steps } from '../render/curves';
import { frame, GeoBuilder, type P3, rgb, shade } from '../render/geo';

const STEEL = rgb(0x6d6c70);
const LIT = rgb(0xfff0cf);
/** Where the light of each sort of lamp is: out from its foot, and up. */
export const GLOW = {
  lamp: { reach: 1.05, up: 5.5, r: 14 },
  mast: { reach: 2.1, up: 8.9, r: 19 },
  pole: { reach: 1.5, up: 6.9, r: 14 },
  post: { reach: 1.3, up: 7.2, r: 15 },
} as const;
export const isLamp = (kind: string): kind is keyof typeof GLOW => kind in GLOW;

/** Where the wires hang: how high, and how far to the sides of the pole. */
export const WIRES = { up: 8.4, apart: [-0.55, 0, 0.55] } as const;

const IRON = rgb(0x2f3133);
const GREEN = rgb(0x3f6d58);

/** Tall ones have two arms bent like shepherds' crooks; those in the lanes one, with a bell on it. */
function lamp(tall: boolean, sides: number): BufferGeometry {
  const g = new GeoBuilder();
  const { reach, up } = GLOW[tall ? 'mast' : 'lamp'];
  const c = tall ? STEEL : IRON;
  g.cylinder(0, -0.3, 0, tall ? 0.15 : 0.13, 1, tall ? 0.13 : 0.1, sides, c, { cap: false });
  g.cylinder(0, 1, 0, 0.09, up + 0.1, 0.05, sides, c, { cap: false });
  for (const s of tall ? [1, -0.72] : [1]) {
    const n = sides > 4 ? 8 : 3;
    const r = (reach * Math.abs(s)) / 2;
    const arm = steps(0, 1, n).map((t): P3 => {
      const a = Math.PI * (1 - t);
      return [Math.sign(s) * (r + Math.cos(a) * r), up + 0.1 + Math.sin(a) * r * 0.85, 0];
    });
    bar(g, arm, 0.04, c, sides > 4 ? 6 : 3);
    const x = reach * s;
    g.cylinder(x, up + 0.06, 0, 0.3, up + 0.32, 0.07, sides, tall ? GREEN : IRON, { cap: false });
    g.glow = 1;
    g.cylinder(x, up - 0.04, 0, 0.16, up + 0.07, 0.26, sides, LIT, { cap: false });
    g.box(x - 0.13, up - 0.05, -0.13, x + 0.13, up - 0.03, 0.13, LIT, { bottom: true });
    g.glow = 0;
  }
  return g.build();
}

/** A plain post of steel with its lamp on an arm. Of concrete it carries the wires of the lane as well. */
function post(wired: boolean, sides: number): BufferGeometry {
  const g = new GeoBuilder();
  const { reach, up } = GLOW[wired ? 'pole' : 'post'];
  const c = wired ? rgb(0xaaa59b) : rgb(0x90959a);
  const steel = rgb(0x8a8f92);
  const tall = wired ? WIRES.up : up - 0.3;
  g.cylinder(0, -0.3, 0, wired ? 0.17 : 0.1, tall, wired ? 0.1 : 0.055, wired ? 4 : sides, c);
  g.beam([0, up - 0.35, 0], [reach - 0.25, up + 0.04, 0], 0.035, steel);
  g.box(reach - 0.4, up - 0.02, -0.12, reach + 0.3, up + 0.09, 0.12, steel);
  g.glow = 1;
  g.box(reach - 0.3, up - 0.06, -0.09, reach + 0.22, up - 0.02, 0.09, LIT, { bottom: true });
  g.glow = 0;
  if (wired) {
    for (const s of WIRES.apart) {
      if (sides > 4) g.cylinder(s, tall - 0.42, 0, 0.045, tall - 0.24, 0.05, 6, rgb(0xd9d5ca));
    }
    g.box(-0.62, tall - 0.5, -0.05, 0.62, tall - 0.42, 0.05, steel, { bottom: true });
  }
  return g.build();
}

/** For the rubbish of a whole street: steel on four wheels, with a rounded lid. */
function container(fine: boolean): BufferGeometry {
  const g = new GeoBuilder();
  const green = rgb(0x4a6b52);
  g.box(-0.62, 0.2, -0.45, 0.62, 1.08, 0.45, green, { base: shade(green, 0.8), bottom: true });
  g.box(-0.68, 1.04, -0.5, 0.68, 1.14, 0.5, shade(green, 1.15));
  g.box(-0.62, 1.14, -0.36, 0.62, 1.32, 0.42, rgb(0x39413c));
  if (fine) {
    for (const x of [-0.35, 0, 0.35]) g.box(x - 0.03, 0.3, -0.48, x + 0.03, 1.04, -0.45, shade(green, 0.85));
    for (const x of [-0.5, 0.5])
      for (const z of [-0.34, 0.34]) g.box(x - 0.07, 0, z - 0.05, x + 0.07, 0.2, z + 0.05, IRON);
  }
  return g.build();
}

function bench(fine: boolean): BufferGeometry {
  const g = new GeoBuilder();
  const wood = rgb(0x9a6a43);
  if (fine) {
    for (let i = 0; i < 4; i++)
      g.box(-0.9, 0.42, -0.24 + i * 0.13, 0.9, 0.46, -0.14 + i * 0.13, wood, { bottom: true });
    for (let i = 0; i < 3; i++) g.box(-0.9, 0.56 + i * 0.13, 0.26, 0.9, 0.66 + i * 0.13, 0.3, wood);
  } else {
    g.box(-0.9, 0.42, -0.24, 0.9, 0.46, 0.25, wood);
    g.box(-0.9, 0.56, 0.26, 0.9, 0.92, 0.3, wood);
  }
  for (const x of [-0.7, 0.7]) {
    g.box(x - 0.04, 0, -0.2, x + 0.04, 0.42, -0.12, STEEL);
    g.box(x - 0.04, 0, 0.2, x + 0.04, 0.92, 0.27, STEEL);
  }
  return g.build();
}

/** A shelter with glass at the back, and the green sign of the city's buses. */
function stop(): BufferGeometry {
  const g = new GeoBuilder();
  const green = rgb(0x2f7d4f);
  const glass = rgb(0x9db7bd);
  g.box(-2.1, 2.35, -0.9, 2.1, 2.5, 0.75, rgb(0x4a4d52), { bottom: true });
  for (const x of [-1.95, 0, 1.95]) g.box(x - 0.045, 0, 0.55, x + 0.045, 2.35, 0.64, STEEL);
  g.box(-1.9, 0.35, 0.57, 1.9, 2.15, 0.61, glass);
  g.box(1.88, 0.35, -0.5, 1.92, 2.15, 0.55, glass);
  g.box(-1.5, 0.42, 0.1, 1.2, 0.48, 0.5, rgb(0x9a6a43), { bottom: true });
  g.box(-1.2, 0, 0.3, -1.1, 0.42, 0.4, STEEL);
  g.box(0.8, 0, 0.3, 0.9, 0.42, 0.4, STEEL);
  g.cylinder(-2.9, 0, -0.6, 0.04, 2.8, 0.04, 6, STEEL);
  g.at = frame(-2.9, 0, -0.6);
  g.box(-0.03, 2.1, -0.3, 0.03, 2.75, 0.3, green, { bottom: true });
  g.box(-0.035, 2.28, -0.2, 0.035, 2.6, 0.2, rgb(0xf4ecdc));
  return g.build();
}

function tap(): BufferGeometry {
  const g = new GeoBuilder();
  const stone = rgb(0xd2c5b0);
  g.cylinder(0, -0.2, 0, 0.32, 0.12, 0.32, 10, stone);
  g.cylinder(0, 0.1, 0, 0.15, 0.95, 0.13, 8, stone);
  g.cylinder(0, 0.95, 0, 0.26, 1.08, 0.28, 10, stone, { capColor: rgb(0x7fa9ab) });
  return g.build();
}

function bollard(): BufferGeometry {
  const g = new GeoBuilder();
  g.cylinder(0, -0.2, 0, 0.09, 0.85, 0.08, 8, rgb(0x3f4147));
  g.cylinder(0, 0.62, 0, 0.095, 0.72, 0.095, 8, rgb(0xe8e2d4), { cap: false });
  return g.build();
}

function bin(): BufferGeometry {
  const g = new GeoBuilder();
  g.cylinder(0, 0.08, 0, 0.22, 0.85, 0.26, 9, rgb(0x3f6b4a), { capColor: rgb(0x26282b) });
  g.cylinder(0, 0.85, 0, 0.28, 0.9, 0.28, 9, rgb(0x33553c), { capColor: rgb(0x26282b) });
  return g.build();
}

/** A low bush of roses, as in the middle of every boulevard here. */
function rose(fine: boolean): BufferGeometry {
  const g = new GeoBuilder();
  const green = [rgb(0x4f7038), rgb(0x65843f), rgb(0x587a3a)];
  const n = fine ? 3 : 1;
  for (let k = 0; k < n; k++) {
    const a = k * 2.1;
    const [x, z] = fine ? [Math.cos(a) * 0.36, Math.sin(a) * 0.36] : [0, 0];
    const w = fine ? 0.4 : 0.7;
    g.cylinder(x, -0.05, z, w * 0.7, 0.4 + k * 0.05, w, 6, green[k]!, { cap: false });
    g.cylinder(x, 0.4 + k * 0.05, z, w, 0.68 + k * 0.05, w * 0.45, 6, shade(green[k]!, 1.12));
  }
  const buds = [rgb(0xc62f3f), rgb(0xe0566a), rgb(0xc62f3f), rgb(0xf0c9c4)];
  for (let k = 0; k < (fine ? 11 : 4); k++) {
    const a = k * 2.4;
    const r = 0.2 + 0.11 * (k % 5);
    const [x, z, h] = [Math.cos(a) * r, Math.sin(a) * r, 0.8 - r * 0.45];
    const s = fine ? 0.075 : 0.13;
    g.box(x - s, h - s, z - s, x + s, h + s, z + s, buds[k % 4]!);
  }
  return g.build();
}

/** Each of them close by, and simpler further off. */
export const smallModels = (): Record<
  'lamp' | 'mast' | 'post' | 'pole' | 'container' | 'bench' | 'stop' | 'tap' | 'bollard' | 'bin' | 'rose',
  readonly BufferGeometry[]
> => ({
  lamp: [lamp(false, 8), lamp(false, 4)],
  mast: [lamp(true, 8), lamp(true, 4)],
  post: [post(false, 7), post(false, 4)],
  pole: [post(true, 7), post(true, 4)],
  container: [container(true), container(false)],
  bench: [bench(true), bench(false)],
  stop: [stop()],
  tap: [tap()],
  bollard: [bollard()],
  bin: [bin()],
  rose: [rose(true), rose(false)],
});
