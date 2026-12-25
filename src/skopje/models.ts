/** The small things there are many of in the streets of Skopje, near and far. */
import type { BufferGeometry } from 'three';
import { bar, steps } from '../render/curves';
import { frame, GeoBuilder, type P3, rgb } from '../render/geo';

const STEEL = rgb(0x6d6c70);
const LIT = rgb(0xfff0cf);
/** Where the light of each sort of lamp is: out from its foot, and up. */
export const GLOW = { lamp: { reach: 1.05, up: 5.5, r: 14 }, mast: { reach: 2.1, up: 8.9, r: 19 } } as const;

function lamp(tall: boolean, sides: number): BufferGeometry {
  const g = new GeoBuilder();
  const { reach, up } = GLOW[tall ? 'mast' : 'lamp'];
  g.cylinder(0, -0.3, 0, 0.14, 0.9, 0.12, sides, STEEL, { cap: false });
  g.cylinder(0, 0.9, 0, 0.085, up - 0.7, 0.055, sides, STEEL, { cap: false });
  const arm = steps(0, 1, sides > 4 ? 6 : 2).map((t): P3 => [
    reach * 0.85 * t,
    up - 0.7 + 0.8 * Math.sin((t * Math.PI) / 2),
    0,
  ]);
  bar(g, arm, 0.045, STEEL, sides > 4 ? 6 : 3);
  g.box(reach - 0.4, up + 0.03, -0.14, reach + 0.32, up + 0.16, 0.14, STEEL);
  g.glow = 1;
  g.box(reach - 0.32, up, -0.11, reach + 0.26, up + 0.04, 0.11, LIT, { bottom: true });
  g.glow = 0;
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

/** Each of them close by, and simpler further off. */
export const smallModels = (): Record<
  'lamp' | 'mast' | 'bench' | 'stop' | 'tap' | 'bollard' | 'bin',
  readonly BufferGeometry[]
> => ({
  lamp: [lamp(false, 8), lamp(false, 4)],
  mast: [lamp(true, 8), lamp(true, 4)],
  bench: [bench(true), bench(false)],
  stop: [stop()],
  tap: [tap()],
  bollard: [bollard()],
  bin: [bin()],
});
