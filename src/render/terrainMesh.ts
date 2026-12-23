import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DataUtils,
  Group,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshLambertMaterial,
  RedFormat,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
} from 'three';
import { MAP_HALF } from '../world/nature';
import { type GroundPaint, PAINT_SIZE } from '../world/paint';
import { GRID_SIZE, GRID_STEP, type Terrain } from '../world/terrain';
import { FIELD_ANGLE, ROW_SPACING } from '../world/land';
import { NOISE_GLSL } from './light';
import { shared } from './materials';

export interface GroundTextures {
  color: DataTexture;
  mask: DataTexture;
  /** Lavender, sunflowers, ferns, reeds. */
  flora: DataTexture;
  height: DataTexture;
}

export function createGroundTextures(terrain: Terrain, paint: GroundPaint): GroundTextures {
  const color = new DataTexture(paint.color, PAINT_SIZE, PAINT_SIZE, RGBAFormat, UnsignedByteType);
  color.colorSpace = SRGBColorSpace;
  color.generateMipmaps = true;
  color.minFilter = LinearMipmapLinearFilter;
  color.magFilter = LinearFilter;
  color.anisotropy = 8;
  color.needsUpdate = true;

  const mask = new DataTexture(paint.mask, PAINT_SIZE, PAINT_SIZE, RGBAFormat, UnsignedByteType);
  mask.minFilter = mask.magFilter = LinearFilter;
  mask.needsUpdate = true;

  const flora = new DataTexture(paint.flora, PAINT_SIZE, PAINT_SIZE, RGBAFormat, UnsignedByteType);
  flora.minFilter = flora.magFilter = LinearFilter;
  flora.needsUpdate = true;

  const half = new Uint16Array(terrain.heights.length);
  for (let i = 0; i < half.length; i++) half[i] = DataUtils.toHalfFloat(terrain.heights[i]!);
  const height = new DataTexture(half, GRID_SIZE, GRID_SIZE, RedFormat, HalfFloatType);
  height.minFilter = height.magFilter = LinearFilter;
  height.needsUpdate = true;
  return { color, mask, flora, height };
}

const CHUNK = 32;
/** Beyond this the ground is drawn with an eighth of the triangles. */
const COARSE_FROM = 380;

const GROUND_GLSL = /* glsl */ `#include <map_fragment>
{
  float eye = length(vViewPosition);
  float far = smoothstep(30.0, 260.0, eye);
  float n = vnoise(vGround.xz * 0.16) * 0.5 + vnoise(vGround.xz * 0.6 + 3.0) * 0.3
          + vnoise(vGround.xz * 2.3) * 0.2 * (1.0 - far);
  diffuseColor.rgb *= 1.0 + (n - 0.5) * 0.24;

  // Crumbs of soil and matted stems underfoot.
  float close = 1.0 - smoothstep(6.0, 42.0, eye);
  if (close > 0.0) {
    float grit = vnoise(vGround.xz * 7.0) * 0.6 + vnoise(vGround.xz * vec2(23.0, 17.0)) * 0.4;
    diffuseColor.rgb *= 1.0 + (grit - 0.5) * 0.34 * close;
  }

  // Drilled rows and, through the wheat, the sprayer's paired wheelings.
  float rows = sampledDiffuseColor.a;
  if (rows > 0.02) {
    float across = dot(vGround.xz, vec2(${(-Math.sin(FIELD_ANGLE)).toFixed(5)}, ${Math.cos(FIELD_ANGLE).toFixed(5)}));
    float r = across / ${ROW_SPACING.toFixed(2)};
    float soft = 1.0 - smoothstep(0.22, 0.6, fwidth(r));
    float furrow = 0.5 + 0.5 * cos(r * 6.28318);
    diffuseColor.rgb *= 1.0 - 0.34 * rows * soft * furrow * furrow;
    float wheat = smoothstep(0.1, 0.3, rows) * (1.0 - smoothstep(0.4, 0.5, rows));
    float tram = abs(abs(mod(across, 22.0) - 11.0) - 0.95);
    float line = 1.0 - smoothstep(0.2, 0.55 + fwidth(across), tram);
    diffuseColor.rgb *= 1.0 - 0.3 * wheat * line * (1.0 - smoothstep(0.4, 1.4, fwidth(across)));
  }

  // Bedding planes across the steep rock of the mountains.
  float steep = smoothstep(0.17, 0.36, 1.0 - normalize(vSlope).y) * smoothstep(16.0, 40.0, vGround.y);
  if (steep > 0.0) {
    float wob = vnoise(vGround.xz * 0.035) * 9.0 + vnoise(vGround.xz * 0.21) * 1.6;
    float bed = vnoise(vec2(vGround.y * 0.42 + wob, 3.0)) * 0.6
              + vnoise(vec2(vGround.y * 1.7 + wob * 2.0, 9.0)) * 0.4;
    float cleft = vnoise(vGround.xz * vec2(0.42, 0.42) + vGround.y * 0.03);
    vec3 warm = mix(vec3(0.74, 0.62, 0.66), vec3(1.16, 1.06, 0.95), smoothstep(0.25, 0.75, bed));
    diffuseColor.rgb *= mix(vec3(1.0), warm * (0.86 + 0.28 * cleft), steep);
  }
  diffuseColor.rgb *= cloudShade(vGround.xz, uTime);
}`;

/** The land in square chunks, each drawn in full nearby and simplified further off. */
export class TerrainMesh {
  readonly group = new Group();
  private readonly chunks: {
    x: number;
    z: number;
    mesh: Mesh;
    fine: BufferGeometry;
    coarse: BufferGeometry;
  }[] = [];

  constructor(terrain: Terrain, textures: GroundTextures) {
    const material = new MeshLambertMaterial({ map: textures.color });
    material.onBeforeCompile = (shader) => {
      shader.uniforms['uTime'] = shared.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGround;\nvarying vec3 vSlope;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position;\nvSlope = normal;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vGround;\nvarying vec3 vSlope;\nuniform float uTime;\n${NOISE_GLSL}`,
        )
        .replace('#include <map_fragment>', GROUND_GLSL);
    };

    const row = CHUNK + 1;
    const cell = (a: number): number[] =>
      // a b / c d, split along b-c to match Terrain.height.
      [a, a + row, a + 1, a + 1, a + row, a + row + 1];
    const all: number[] = [];
    for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) all.push(...cell(j * row + i));
    const fineIndex = new BufferAttribute(new Uint16Array(all), 1);
    const coarseIndex = new BufferAttribute(new Uint16Array(coarseCells()), 1);
    const h = (i: number, j: number): number =>
      terrain.heights[
        Math.min(Math.max(j, 0), GRID_SIZE - 1) * GRID_SIZE + Math.min(Math.max(i, 0), GRID_SIZE - 1)
      ]!;
    for (let cj = 0; cj < GRID_SIZE - 1; cj += CHUNK) {
      for (let ci = 0; ci < GRID_SIZE - 1; ci += CHUNK) {
        const n = row * row;
        const pos = new Float32Array(n * 3);
        const nor = new Float32Array(n * 3);
        const uv = new Float32Array(n * 2);
        let highest = -Infinity;
        for (let j = 0; j < row; j++) {
          for (let i = 0; i < row; i++) {
            const gi = ci + i;
            const gj = cj + j;
            const v = j * row + i;
            const x = gi * GRID_STEP - MAP_HALF;
            const z = gj * GRID_STEP - MAP_HALF;
            const y = h(gi, gj);
            highest = Math.max(highest, y);
            pos.set([x, y, z], v * 3);
            const nx = h(gi - 1, gj) - h(gi + 1, gj);
            const nz = h(gi, gj - 1) - h(gi, gj + 1);
            const l = Math.hypot(nx, 2 * GRID_STEP, nz);
            nor.set([nx / l, (2 * GRID_STEP) / l, nz / l], v * 3);
            uv.set([(x + MAP_HALF) / (2 * MAP_HALF), (z + MAP_HALF) / (2 * MAP_HALF)], v * 2);
          }
        }
        // Skip chunks entirely below the sea.
        if (highest < -9) continue;
        const holes: number[] = [];
        for (let j = 0; j < CHUNK; j++) {
          for (let i = 0; i < CHUNK; i++) {
            if (terrain.holes.has((cj + j) * GRID_SIZE + ci + i)) holes.push(j * CHUNK + i);
          }
        }
        const fine = new BufferGeometry();
        fine.setAttribute('position', new BufferAttribute(pos, 3));
        fine.setAttribute('normal', new BufferAttribute(nor, 3));
        fine.setAttribute('uv', new BufferAttribute(uv, 2));
        if (holes.length) {
          const cut = new Set(holes);
          const kept = all.filter((_, k) => !cut.has(Math.floor(k / 6)));
          fine.setIndex(new BufferAttribute(new Uint16Array(kept), 1));
        } else {
          fine.setIndex(fineIndex);
        }
        fine.computeBoundingSphere();
        let coarse = fine;
        if (!holes.length) {
          coarse = new BufferGeometry();
          for (const name of ['position', 'normal', 'uv']) coarse.setAttribute(name, fine.getAttribute(name));
          coarse.setIndex(coarseIndex);
          coarse.boundingSphere = fine.boundingSphere;
        }
        const mesh = new Mesh(fine, material);
        mesh.receiveShadow = true;
        // Hills cast; the flat rest would only cost shadow-map time.
        mesh.castShadow = highest > 34;
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
        const middle = (c: number): number => (c + CHUNK / 2) * GRID_STEP - MAP_HALF;
        this.chunks.push({ x: middle(ci), z: middle(cj), mesh, fine, coarse });
      }
    }
  }

  update(x: number, z: number): void {
    const half = (CHUNK * GRID_STEP) / 2;
    for (const c of this.chunks) {
      const dx = Math.max(0, Math.abs(c.x - x) - half);
      const dz = Math.max(0, Math.abs(c.z - z) - half);
      c.mesh.geometry = dx * dx + dz * dz > COARSE_FROM ** 2 ? c.coarse : c.fine;
    }
  }
}

/** Fans of four by four squares that keep every vertex along the outer edge, so no cracks open. */
function coarseCells(): number[] {
  const row = CHUNK + 1;
  const size = 4;
  const out: number[] = [];
  for (let j = 0; j < CHUNK; j += size) {
    for (let i = 0; i < CHUNK; i += size) {
      const at = (a: number, b: number): number => (j + b) * row + i + a;
      const middle = at(size / 2, size / 2);
      const side = (outer: boolean, f: (k: number) => number): void => {
        const step = outer ? 1 : size;
        for (let k = 0; k < size; k += step) out.push(middle, f(k), f(k + step));
      };
      side(j === 0, (k) => at(size - k, 0));
      side(i === 0, (k) => at(0, k));
      side(j + size === CHUNK, (k) => at(k, size));
      side(i + size === CHUNK, (k) => at(size, size - k));
    }
  }
  return out;
}
