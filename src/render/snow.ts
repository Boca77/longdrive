/**
 * Deep snow: drifts in the open, lumps where it has slid and settled, and banks along the roads where the
 * plough has thrown it. Close by it is a blanket with a shape of its own, laid over the land round the eye;
 * further off the land is only shaded as if it had one. Both ask the same `snowTop`, so nobody sees where one
 * gives way to the other.
 */
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DataUtils,
  FloatType,
  Group,
  HalfFloatType,
  LinearFilter,
  Mesh,
  MeshLambertMaterial,
  NearestFilter,
  RGBAFormat,
  RGFormat,
} from 'three';
import { NEVE } from '../world/neve';
import { clearSnow, LIE_H, LIE_W, type Snowfield, SNOWFIELD } from '../world/snowfield';
import { GRID_STEP } from '../world/terrain';
import { AIR, TEXTURE_NOISE_GLSL, uNoise } from './light';
import { shared } from './materials';
import { openAir } from './openAir';
import { SNOW, SNOW_GLSL } from './snowLie';

/** Squares along each side of a sheet, and how large they are on the finest. Each further sheet doubles that. */
export const CELLS = 128;
const FINEST = 0.35;
const SHEETS = 4;

/** A flat sheet of squares, with a hole for the finer one inside it. */
export function sheet(hole: boolean): BufferGeometry {
  const row = CELLS + 1;
  const half = CELLS / 2;
  const pos = new Float32Array(row * row * 3);
  for (let i = 0; i < row * row; i++) pos.set([(i % row) - half, 0, Math.floor(i / row) - half], i * 3);
  const index: number[] = [];
  // They overlap a little, as each moves in steps of its own.
  const inside = (i: number): boolean => Math.abs(i + 0.5 - half) < CELLS / 4 - 2;
  for (let j = 0; j < CELLS; j++) {
    for (let i = 0; i < CELLS; i++) {
      if (hole && inside(i) && inside(j)) continue;
      const a = j * row + i;
      index.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  const normal = new Float32Array(pos.length);
  for (let i = 1; i < normal.length; i += 3) normal[i] = 1;
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
}

export class Snow {
  readonly group = new Group();
  private readonly map: DataTexture;
  private readonly half: Uint16Array<ArrayBuffer>;
  private readonly last = { x: Infinity, z: Infinity };

  constructor(private readonly field: Snowfield) {
    const { w, h } = SNOWFIELD;
    this.half = new Uint16Array(field.map.length);
    for (let i = 0; i < this.half.length; i++) this.half[i] = DataUtils.toHalfFloat(field.map[i]!);
    this.map = new DataTexture(this.half, w, h, RGFormat, HalfFloatType);
    this.map.minFilter = this.map.magFilter = LinearFilter;
    this.map.needsUpdate = true;
    SNOW.uSnowMap.value = this.map;
    SNOW.uBasin.value = 1;

    const lie = new DataTexture(field.lie as Float32Array<ArrayBuffer>, LIE_W, LIE_H, RGBAFormat, FloatType);
    lie.minFilter = lie.magFilter = NearestFilter;
    lie.needsUpdate = true;

    const reach = (CELLS / 2) * FINEST * 2 ** (SHEETS - 1);
    const material = new MeshLambertMaterial({ color: 0xf6efe6 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, SNOW, {
        uNoise,
        uLie: { value: lie },
        uTime: shared.uTime,
        uShade: AIR.uShade,
      });
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform highp sampler2D uLie;
          uniform float uTime;
          varying float vCloud;
          ${TEXTURE_NOISE_GLSL}
          ${SNOW_GLSL}
          vec4 lieAt(ivec2 at) { return texelFetch(uLie, clamp(at, ivec2(0), ivec2(${LIE_W - 1}, ${LIE_H - 1})), 0); }`,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `vec2 snowAt = (modelMatrix * vec4(position, 1.0)).xz;
          // On the very triangles that the land is drawn with, see Terrain.height.
          vec2 lieGrid = (snowAt - vec2(${SNOWFIELD.x0.toFixed(1)}, ${SNOWFIELD.z0.toFixed(1)})) / ${GRID_STEP.toFixed(1)};
          ivec2 lieCell = ivec2(floor(lieGrid));
          vec2 lieIn = fract(lieGrid);
          vec4 lieB = lieAt(lieCell + ivec2(1, 0));
          vec4 lieC = lieAt(lieCell + ivec2(0, 1));
          vec4 lieA = lieAt(lieCell);
          vec4 lieD = lieAt(lieCell + ivec2(1, 1));
          vec4 lieHere = lieIn.x + lieIn.y <= 1.0
            ? lieA + (lieB - lieA) * lieIn.x + (lieC - lieA) * lieIn.y
            : lieD + (lieC - lieD) * (1.0 - lieIn.x) + (lieB - lieD) * (1.0 - lieIn.y);
          // The sheet is stretched, and what stands up from it is not.
          vec3 objectNormal = normalize(vec3(-lieHere.y, 1.0, -lieHere.z)) * vec3(modelMatrix[0][0], 1.0, modelMatrix[2][2]);`,
        )
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = position;
          {
            vec2 m = snowMap(snowAt);
            float top = snowTop(snowAt, m, 1.0);
            // It thins out where the sheet ends, and where there is none it stays under the ground.
            top *= 1.0 - smoothstep(${(reach * 0.72).toFixed(1)}, ${(reach * 0.96).toFixed(1)}, distance(snowAt, cameraPosition.xz));
            vec2 off = abs(lieGrid - vec2(${((LIE_W - 1) / 2).toFixed(1)}, ${((LIE_H - 1) / 2).toFixed(1)})) - vec2(${((LIE_W - 3) / 2).toFixed(1)}, ${((LIE_H - 3) / 2).toFixed(1)});
            float none = max(1.0 - smoothstep(0.01, 0.06, top), step(0.0, max(off.x, off.y)));
            transformed.y = lieHere.x + top - 0.45 * none;
          }
          vCloud = cloudShade(snowAt, uTime);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying float vCloud;\n${TEXTURE_NOISE_GLSL}`)
        .replace('#include <map_fragment>', 'diffuseColor.rgb *= vCloud;');
    };
    material.customProgramCacheKey = () => 'snow-blanket';
    openAir(material, { drifts: true });

    const [whole, ring] = [sheet(false), sheet(true)];
    for (let i = 0; i < SHEETS; i++) {
      const mesh = new Mesh(i ? ring : whole, material);
      const cell = FINEST * 2 ** i;
      mesh.scale.set(cell, 1, cell);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  /** Keeps the blanket round the eye. It moves by whole squares, so that nothing in it swims. */
  update(x: number, z: number): void {
    const away = Math.hypot(x - NEVE.x, z - NEVE.z);
    this.group.visible = away < 800;
    if (!this.group.visible) return;
    for (const mesh of this.group.children) {
      const step = mesh.scale.x * 2;
      mesh.position.set(Math.round(x / step) * step, 0, Math.round(z / step) * step);
    }
  }

  /** A car goes through it here, and leaves a furrow that stays. */
  plough(x: number, z: number): void {
    const { last, field, half, map } = this;
    if (Math.hypot(x - last.x, z - last.z) < 0.4) return;
    last.x = x;
    last.z = z;
    const rows = clearSnow(field, x, z, 1.9, 0.16);
    if (!rows) return;
    const { x0, w } = SNOWFIELD;
    const from = Math.max(0, Math.floor(x - x0) - 3);
    const to = Math.min(w, from + 7);
    for (let j = rows[0]; j <= rows[1]; j++) {
      for (let k = (j * w + from) * 2; k < (j * w + to) * 2; k++)
        half[k] = DataUtils.toHalfFloat(field.map[k]!);
      // The library counts four numbers to a dot, however many there are.
      map.addUpdateRange((j * w + from) * 4, (to - from) * 4);
    }
    map.needsUpdate = true;
  }
}
