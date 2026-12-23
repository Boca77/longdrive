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
import { NOISE_GLSL } from './light';

export interface GroundTextures {
  color: DataTexture;
  mask: DataTexture;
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

  const half = new Uint16Array(terrain.heights.length);
  for (let i = 0; i < half.length; i++) half[i] = DataUtils.toHalfFloat(terrain.heights[i]!);
  const height = new DataTexture(half, GRID_SIZE, GRID_SIZE, RedFormat, HalfFloatType);
  height.minFilter = height.magFilter = LinearFilter;
  height.needsUpdate = true;
  return { color, mask, height };
}

const CHUNK = 32;

export function createTerrain(terrain: Terrain, textures: GroundTextures): Group {
  const material = new MeshLambertMaterial({ map: textures.color });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vGround;\n${NOISE_GLSL}`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float far = smoothstep(30.0, 260.0, length(vViewPosition));
          float n = vnoise(vGround * 0.16) * 0.5 + vnoise(vGround * 0.6 + 3.0) * 0.3
                  + vnoise(vGround * 2.3) * 0.2 * (1.0 - far);
          diffuseColor.rgb *= 1.0 + (n - 0.5) * 0.2;
        }`,
      );
  };

  const indices = new Uint16Array(CHUNK * CHUNK * 6);
  let k = 0;
  const row = CHUNK + 1;
  for (let j = 0; j < CHUNK; j++) {
    for (let i = 0; i < CHUNK; i++) {
      const a = j * row + i;
      // a b / c d, split along b-c to match Terrain.height.
      indices[k++] = a;
      indices[k++] = a + row;
      indices[k++] = a + 1;
      indices[k++] = a + 1;
      indices[k++] = a + row;
      indices[k++] = a + row + 1;
    }
  }
  const index = new BufferAttribute(indices, 1);
  const group = new Group();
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
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(pos, 3));
      g.setAttribute('normal', new BufferAttribute(nor, 3));
      g.setAttribute('uv', new BufferAttribute(uv, 2));
      g.setIndex(index);
      g.computeBoundingSphere();
      const mesh = new Mesh(g, material);
      mesh.receiveShadow = true;
      // Hills cast; the flat rest would only cost shadow-map time.
      mesh.castShadow = highest > 34;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
  }
  return group;
}
