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
import { BEYOND, MAP, MAP_D, MAP_W } from '../world/nature';
import { type GroundPaint, PAINT_H, PAINT_W } from '../world/paint';
import { GRID_H, GRID_STEP, GRID_W, type Terrain } from '../world/terrain';
import { FIELD_ANGLE, ROW_SPACING } from '../world/land';
import { type Bare, dress, strip } from './bake';
import { uBrush } from './brush';
import { openAir } from './openAir';
import { GRAIN_GLSL, uGrain } from './grain';
import { AIR, NOISE_GLSL, TEXTURE_NOISE_GLSL, uNoise } from './light';
import { GRAIN, NATURAL, shared } from './materials';

export interface GroundTextures {
  color: DataTexture;
  mask: DataTexture;
  /** Lavender, sunflowers, ferns, reeds. */
  flora: DataTexture;
  height: DataTexture;
}

export function createGroundTextures(terrain: Terrain, paint: GroundPaint): GroundTextures {
  const color = new DataTexture(paint.color, PAINT_W, PAINT_H, RGBAFormat, UnsignedByteType);
  color.colorSpace = SRGBColorSpace;
  color.generateMipmaps = true;
  color.minFilter = LinearMipmapLinearFilter;
  color.magFilter = LinearFilter;
  color.anisotropy = 8;
  color.needsUpdate = true;

  const mask = new DataTexture(paint.mask, PAINT_W, PAINT_H, RGBAFormat, UnsignedByteType);
  mask.minFilter = mask.magFilter = LinearFilter;
  mask.needsUpdate = true;

  const flora = new DataTexture(paint.flora, PAINT_W, PAINT_H, RGBAFormat, UnsignedByteType);
  flora.minFilter = flora.magFilter = LinearFilter;
  flora.needsUpdate = true;

  const half = new Uint16Array(terrain.heights.length);
  for (let i = 0; i < half.length; i++) half[i] = DataUtils.toHalfFloat(terrain.heights[i]!);
  const height = new DataTexture(half, GRID_W, GRID_H, RedFormat, HalfFloatType);
  height.minFilter = height.magFilter = LinearFilter;
  height.needsUpdate = true;
  return { color, mask, flora, height };
}

const CHUNK = 32;
/** Chunks to the side of a far-off block, drawn as one. */
const BLOCK = 4;

const GROUND_GLSL = /* glsl */ `#include <map_fragment>
{
  float eye = length(vViewPosition);
  float far = smoothstep(30.0, 260.0, eye);
  // Drier here and lusher there, over hundreds of metres and over a few.
  float wash = texture2D(uBrush, vGround.xz * 0.0071).a - 0.5;
  float broad = texture2D(uBrush, vGround.xz * 0.034 + 0.3).a - 0.5;
  float fine = (texture2D(uBrush, vGround.zx * 0.19).a - 0.5) * (1.0 - 0.8 * far);
  diffuseColor.rgb = naturalGreen(diffuseColor.rgb);
  diffuseColor.rgb *= 1.0 + vec3(1.15, 1.0, 0.7) * (wash * 0.7 + broad * 0.45 + fine * 0.3);
  grainLayer = (diffuseColor.g - diffuseColor.b) / max(diffuseColor.g, 0.01) > 0.42 && diffuseColor.g > diffuseColor.r * 0.9 ? 2.0 : 3.0;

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
    if (steep > 0.45) grainLayer = 5.0;
  }
  diffuseColor.rgb *= vCloud;
  // Neither soil nor stones show through deep snow.
  if (uBasin > 0.5) grainAt = 1.0 - winter(vGround) * smoothstep(0.55, 0.75, normalize(vSlope).y);
}`;

interface Chunk {
  x: number;
  z: number;
  mesh: Mesh;
  fine: BufferGeometry;
  coarse: BufferGeometry;
}

/** The land in square chunks, each drawn in full nearby and simplified further off. */
export class TerrainMesh {
  readonly group = new Group();
  /** Beyond this the ground is drawn with an eighth of the triangles. */
  coarseFrom = 380;
  private last = { x: Infinity, z: Infinity, from: 0 };
  private readonly blocks: { x: number; z: number; near: Group; far: Mesh; chunks: Chunk[] }[] = [];

  constructor(land: readonly LaidBlock[], textures: GroundTextures) {
    const material = new MeshLambertMaterial({ map: textures.color });
    material.onBeforeCompile = (shader) => {
      shader.uniforms['uNoise'] = uNoise;
      shader.uniforms['uBrush'] = uBrush;
      shader.uniforms['uGrain'] = uGrain;
      shader.uniforms['uTime'] = shared.uTime;
      shader.uniforms['uShade'] = AIR.uShade;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vGround;\nvarying vec3 vSlope;\nvarying float vCloud;\nuniform float uTime;\n${NOISE_GLSL}`,
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvGround = position;\nvSlope = normal;\nvCloud = cloudShade(position.xz, uTime);',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vGround;\nvarying vec3 vSlope;\nvarying float vCloud;\n#define vSurfacePos vGround\nfloat grainLayer = 3.0;\nfloat grainAt = 1.0;\nuniform sampler2D uBrush;\n${TEXTURE_NOISE_GLSL}\n${NATURAL}\n${GRAIN_GLSL}`,
        )
        .replace('#include <map_fragment>', GROUND_GLSL)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${GRAIN}`);
    };
    openAir(material, { drifts: true });

    const fineIndex = new BufferAttribute(fineCells(), 1);
    const coarseIndex = new BufferAttribute(new Uint16Array(coarseCells()), 1);
    const middle = (c: number): number => (c + CHUNK / 2) * GRID_STEP;
    const side = CHUNK * GRID_STEP * BLOCK;
    for (const { i: bi, j: bj, patches, whole } of land) {
      const chunks = patches.map(({ i, j, highest, geometry }): Chunk => {
        const fine = dress(geometry);
        let coarse = fine;
        if (!fine.index) {
          fine.setIndex(fineIndex);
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
        return { x: middle(i) + MAP.x0, z: middle(j) + MAP.z0, mesh, fine, coarse };
      });
      const near = new Group();
      near.add(...chunks.map((c) => c.mesh));
      const far = new Mesh(dress(whole), material);
      far.receiveShadow = true;
      this.group.add(near, far);
      this.blocks.push({
        x: (bi + 0.5) * side + MAP.x0,
        z: (bj + 0.5) * side + MAP.z0,
        near,
        far,
        chunks,
      });
    }
    this.group.updateMatrixWorld = () => undefined;
  }

  update(x: number, z: number): void {
    const { last, coarseFrom } = this;
    if (last.from === coarseFrom && Math.hypot(x - last.x, z - last.z) < 2) return;
    this.last = { x, z, from: coarseFrom };
    const half = (CHUNK * GRID_STEP) / 2;
    const away = (o: { x: number; z: number }, size: number): number =>
      Math.hypot(Math.max(0, Math.abs(o.x - x) - size), Math.max(0, Math.abs(o.z - z) - size));
    for (const b of this.blocks) {
      const far = away(b, half * BLOCK) > coarseFrom;
      b.near.visible = !far;
      b.far.visible = far;
      if (far) continue;
      for (const c of b.chunks) c.mesh.geometry = away(c, half) > coarseFrom ? c.coarse : c.fine;
    }
  }
}

const ROW = CHUNK + 1;

/** Two triangles for every square, split along b-c to match Terrain.height. */
function fineCells(holes?: ReadonlySet<number>): Uint16Array {
  const out: number[] = [];
  for (let j = 0; j < CHUNK; j++) {
    for (let i = 0; i < CHUNK; i++) {
      if (holes?.has(j * CHUNK + i)) continue;
      const a = j * ROW + i;
      out.push(a, a + ROW, a + 1, a + 1, a + ROW, a + ROW + 1);
    }
  }
  return new Uint16Array(out);
}

/** A chunk of the land. It has an index only where there are holes in it. */
interface Patch {
  i: number;
  j: number;
  highest: number;
  geometry: Bare;
}

/** A block of chunks, and all of them in one for far away. */
export interface LaidBlock {
  i: number;
  j: number;
  patches: Patch[];
  whole: Bare;
}

/** Works out the ground from the lie of the land. */
export function layLand({ heights, holes }: Pick<Terrain, 'heights' | 'holes'>): LaidBlock[] {
  const h = (i: number, j: number): number =>
    heights[Math.min(Math.max(j, 0), GRID_H - 1) * GRID_W + Math.min(Math.max(i, 0), GRID_W - 1)]!;
  const blocks = new Map<string, LaidBlock>();
  for (let cj = 0; cj < GRID_H - 1; cj += CHUNK) {
    for (let ci = 0; ci < GRID_W - 1; ci += CHUNK) {
      // The backdrop takes care of the mountains out there.
      if (ci * GRID_STEP + MAP.x0 >= BEYOND.x && cj * GRID_STEP + MAP.z0 < BEYOND.z) continue;
      const pos = new Float32Array(ROW * ROW * 3);
      const nor = new Float32Array(ROW * ROW * 3);
      const uv = new Float32Array(ROW * ROW * 2);
      let highest = -Infinity;
      for (let v = 0; v < ROW * ROW; v++) {
        const gi = ci + (v % ROW);
        const gj = cj + Math.floor(v / ROW);
        const x = gi * GRID_STEP + MAP.x0;
        const z = gj * GRID_STEP + MAP.z0;
        const y = h(gi, gj);
        highest = Math.max(highest, y);
        pos[v * 3] = x;
        pos[v * 3 + 1] = y;
        pos[v * 3 + 2] = z;
        const nx = h(gi - 1, gj) - h(gi + 1, gj);
        const nz = h(gi, gj - 1) - h(gi, gj + 1);
        const l = Math.sqrt(nx * nx + 4 * GRID_STEP * GRID_STEP + nz * nz);
        nor[v * 3] = nx / l;
        nor[v * 3 + 1] = (2 * GRID_STEP) / l;
        nor[v * 3 + 2] = nz / l;
        uv[v * 2] = (x - MAP.x0) / MAP_W;
        uv[v * 2 + 1] = (z - MAP.z0) / MAP_D;
      }
      // Skip chunks entirely below the sea.
      if (highest < -9) continue;
      const cut = new Set<number>();
      for (let j = 0; j < CHUNK; j++) {
        for (let i = 0; i < CHUNK; i++) if (holes.has((cj + j) * GRID_W + ci + i)) cut.add(j * CHUNK + i);
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(pos, 3));
      geometry.setAttribute('normal', new BufferAttribute(nor, 3));
      geometry.setAttribute('uv', new BufferAttribute(uv, 2));
      if (cut.size) geometry.setIndex(new BufferAttribute(fineCells(cut), 1));
      geometry.computeBoundingSphere();
      const [i, j] = [Math.floor(ci / CHUNK / BLOCK), Math.floor(cj / CHUNK / BLOCK)];
      const key = `${i},${j}`;
      const block = blocks.get(key) ?? { i, j, patches: [], whole: strip(geometry) };
      block.patches.push({ i: ci, j: cj, highest, geometry: strip(geometry) });
      blocks.set(key, block);
    }
  }
  const coarse = new Uint16Array(coarseCells());
  for (const b of blocks.values()) b.whole = joined(b.patches, coarse);
  return [...blocks.values()];
}

/** Several pieces of ground in one, without their finest detail, keeping only the vertices in use. */
function joined(patches: readonly Patch[], coarse: Uint16Array): Bare {
  const out = { position: [] as number[], normal: [] as number[], uv: [] as number[] };
  const index: number[] = [];
  let count = 0;
  for (const { geometry } of patches) {
    const moved = new Map<number, number>();
    for (const v of geometry.index ?? coarse) {
      let to = moved.get(v);
      if (to === undefined) {
        moved.set(v, (to = count++));
        for (const { name, array, size } of geometry.attributes) {
          for (let k = 0; k < size; k++) out[name as keyof typeof out].push(array[v * size + k]!);
        }
      }
      index.push(to);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(out.position), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(out.normal), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(out.uv), 2));
  g.setIndex(index);
  g.computeBoundingSphere();
  return strip(g);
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
