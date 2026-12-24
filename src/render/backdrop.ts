/** The mountains that carry on past the edge of the map, to be looked at from the tops. */
import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three';
import { clamp01, noise2, smoothstep } from '../core/math';
import { BEYOND, MAP, naturalHeight, shoreDistance } from '../world/nature';
import { type Bare, dress, strip } from './bake';
import { handOver } from './lod';
import { surfaceMaterial } from './materials';
import { blend, type Rgb, rgb } from './geo';

/** How far it reaches beyond the map: finely up to the first distance, coarsely up to the second. */
const NEAR = 512;
const FAR = 1280;

const FOREST = rgb(0x5f7a3c);
const MEADOW = rgb(0x9aa953);
const STONE = rgb(0xdcc7ae);
const ROCK = rgb(0xbb9b86);
const SNOW = rgb(0xf6efe6);

function colour(x: number, z: number, h: number, slope: number): Rgb {
  const n = noise2(x * 0.012, z * 0.012, 61);
  let c = blend(MEADOW, FOREST, clamp01(0.75 + n));
  c = blend(c, MEADOW, smoothstep(125, 165, h + n * 20) * 0.7);
  c = blend(c, STONE, smoothstep(150, 205, h + n * 22) * 0.8);
  c = blend(c, ROCK, smoothstep(0.7, 1.15, slope));
  return blend(c, SNOW, smoothstep(214, 236, h + n * 16 - slope * 14));
}

/**
 * A ring of land around the map, from `inner` to `outer` metres beyond its edges. It carries on a
 * little way underneath what it surrounds, so that no gap shows between them.
 */
function ring(step: number, inner: number, outer: number): BufferGeometry {
  const x0 = MAP.x0 - outer;
  const z0 = MAP.z0 - outer;
  const cols = (BEYOND.x + outer - x0) / step + 1;
  const rows = (MAP.z1 - z0) / step + 1;
  const ids = new Int32Array(cols * rows).fill(-1);
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  /** Metres inside the hole in the middle; negative out on the ring. */
  const depth = (x: number, z: number): number => Math.min(x - MAP.x0, BEYOND.x - x, z - MAP.z0) + inner;
  const vertex = (i: number, j: number): number => {
    const k = j * cols + i;
    if (ids[k]! >= 0) return ids[k]!;
    const x = x0 + i * step;
    const z = z0 + j * step;
    const h = naturalHeight(x, z);
    const dx = (naturalHeight(x + 8, z) - naturalHeight(x - 8, z)) / 16;
    const dz = (naturalHeight(x, z + 8) - naturalHeight(x, z - 8)) / 16;
    const l = Math.hypot(dx, 1, dz);
    const d = depth(x, z);
    pos.push(x, h - (d > 0 ? 45 : d === 0 ? 3 : 0), z);
    nor.push(-dx / l, 1 / l, -dz / l);
    // The fourth is how little it glows of its own accord.
    col.push(...colour(x, z, h, Math.hypot(dx, dz)), 1);
    return (ids[k] = pos.length / 3 - 1);
  };
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const x = x0 + (i + 0.5) * step;
      const z = z0 + (j + 0.5) * step;
      // Beyond the shore is the sea's business.
      if (depth(x, z) > step || shoreDistance(x, z) > 60) continue;
      const [a, b, c, d] = [vertex(i, j), vertex(i + 1, j), vertex(i, j + 1), vertex(i + 1, j + 1)];
      index.push(a, c, b, b, c, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 4));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/** `far` of them is the coarse one further out. */
export const layBackdrop = (far: boolean): Bare => strip(far ? ring(32, NEAR, FAR) : ring(16, 0, NEAR));

export function createBackdrop(rings: readonly Bare[]): Group {
  const group = new Group();
  const material = surfaceMaterial({ mottle: 0.12 });
  for (const g of rings) {
    const mesh = new Mesh(handOver(dress(g)), material);
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  return group;
}
