/**
 * Snow in the city while it snows: banks along the kerbs and drifts on everything green. It is a blanket round
 * the eye as in the high basin of the Riviera, see `render/snow.ts`, but a city is too large to be known all at
 * once. So the map of it goes round with the eye: what falls behind on one side is written over on the other.
 */
import {
  DataTexture,
  DataUtils,
  FloatType,
  Group,
  HalfFloatType,
  LinearFilter,
  Mesh,
  MeshLambertMaterial,
  NearestFilter,
  RepeatWrapping,
  RGBAFormat,
} from 'three';
import { AIR, TEXTURE_NOISE_GLSL, uNoise } from '../render/light';
import { shared } from '../render/materials';
import { openAir } from '../render/openAir';
import { CELLS, sheet } from '../render/snow';
import { TOWN, TOWN_GLSL, TOWN_SPAN } from '../render/snowLie';
import { DOT, DOTS, type Piece, PIECE, RISE, RISES, shovelling, type Streets } from './shovelled';

const FINEST = 0.3;
const SHEETS = 3;
/** Pieces to the side of the map. */
const SIDE = TOWN_SPAN / PIECE;
/** Metres round the eye that are kept. Any more, and both ends of the map would be wanted at once. */
const KEEP = 111;
/** Milliseconds of each frame that go into it. */
const TIME = 1.5;

const wrap = (i: number): number => ((i % SIDE) + SIDE) % SIDE;

export class CitySnow {
  readonly group = new Group();
  private readonly half = new Uint16Array((SIDE * DOTS) ** 2 * 4);
  private readonly map = new DataTexture(this.half, SIDE * DOTS, SIDE * DOTS, RGBAFormat, HalfFloatType);
  private readonly heights = new Float32Array((SIDE * RISES) ** 2 * 4);
  private readonly lie = new DataTexture(this.heights, SIDE * RISES, SIDE * RISES, RGBAFormat, FloatType);
  /** Which piece is where on the map, and at which state of the city it was not whole yet. */
  private readonly held: ({ i: number; j: number; part: number | null } | null)[] = Array.from(
    { length: SIDE * SIDE },
    () => null,
  );
  /** The piece in hand. */
  private job: { i: number; j: number; version: number; work: Generator<void, Piece> } | null = null;
  private readonly last = { x: Infinity, z: Infinity };

  constructor(private readonly city: Streets) {
    this.map.wrapS = this.map.wrapT = RepeatWrapping;
    this.map.minFilter = this.map.magFilter = LinearFilter;
    this.lie.minFilter = this.lie.magFilter = NearestFilter;
    this.map.needsUpdate = this.lie.needsUpdate = true;
    TOWN.uTownMap.value = this.map;
    AIR.uCity.value = 1;

    const material = blanket(this.lie);
    const [whole, ring] = [sheet(false), sheet(true)];
    for (let i = 0; i < SHEETS; i++) {
      const mesh = new Mesh(i ? ring : whole, material);
      const cell = FINEST * 2 ** i;
      mesh.scale.set(cell, 1, cell);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.group.visible = false;
  }

  /** `version` says when more of the city has come, `lying` how much snow there is. */
  update(x: number, z: number, version: number, lying: number): void {
    this.group.visible = lying > 0.02;
    if (!this.group.visible) return;
    for (const mesh of this.group.children) {
      const step = mesh.scale.x * 2;
      mesh.position.set(Math.round(x / step) * step, 0, Math.round(z / step) * step);
    }
    const until = performance.now() + TIME;
    const [ci, cj] = [Math.floor(x / PIECE), Math.floor(z / PIECE)];
    const off = (i: number, j: number): number =>
      Math.hypot(
        Math.max(i * PIECE - x, 0, x - (i + 1) * PIECE),
        Math.max(j * PIECE - z, 0, z - (j + 1) * PIECE),
      );
    for (;;) {
      if (this.job && !this.go(until)) break;
      let nearest = KEEP;
      let best: [number, number] | null = null;
      for (let j = cj - 4; j <= cj + 4; j++)
        for (let i = ci - 4; i <= ci + 4; i++) {
          const d = off(i, j);
          if (d >= KEEP) continue;
          const h = this.held[wrap(j) * SIDE + wrap(i)];
          const here = h?.i === i && h.j === j;
          // One that is not whole will do until there is nothing more urgent.
          if (here && (h.part === null || h.part === version)) continue;
          const first = here ? d + KEEP : d;
          if (!best || first < nearest) [nearest, best] = [first, [i, j]];
        }
      if (!best || performance.now() > until) break;
      const [i, j] = best;
      this.job = { i, j, version, work: shovelling(this.city, i * PIECE, j * PIECE) };
    }
    // As far as nothing is missing.
    let ready = KEEP;
    for (let j = cj - 4; j <= cj + 4; j++)
      for (let i = ci - 4; i <= ci + 4; i++) {
        const h = this.held[wrap(j) * SIDE + wrap(i)];
        if (h?.i !== i || h.j !== j) ready = Math.min(ready, off(i, j));
      }
    const eye = TOWN.uTownEye.value;
    // What has just come in grows into the picture.
    const far = Math.min(ready, eye.z + 1.5);
    eye.set(x, z, Math.hypot(x - eye.x, z - eye.y) > PIECE ? Math.min(far, 4) : far);
  }

  /** Goes on with the piece in hand, and says whether that is done. */
  private go(until: number): boolean {
    const { i, j, version, work } = this.job!;
    for (;;) {
      const step = work.next();
      if (step.done) {
        this.job = null;
        this.held[wrap(j) * SIDE + wrap(i)] = { i, j, part: step.value.whole ? null : version };
        this.write(step.value, wrap(i), wrap(j));
        return true;
      }
      if (performance.now() > until) return false;
    }
  }

  private write(p: Piece, i: number, j: number): void {
    for (const [from, to, tex, n] of [
      [p.map, this.half, this.map, DOTS],
      [p.lie, this.heights, this.lie, RISES],
    ] as const) {
      const wide = SIDE * n;
      for (let v = 0; v < n; v++) {
        const at = ((j * n + v) * wide + i * n) * 4;
        for (let k = 0; k < n * 4; k++) {
          const value = from[v * n * 4 + k]!;
          to[at + k] = n === DOTS ? DataUtils.toHalfFloat(value) : value;
        }
        tex.addUpdateRange(at, n * 4);
      }
      tex.needsUpdate = true;
    }
  }

  /** A car goes through it here, and leaves a furrow as long as one stays about. */
  plough(x: number, z: number): void {
    const { last, half, map } = this;
    if (!this.group.visible || Math.hypot(x - last.x, z - last.z) < 0.3) return;
    Object.assign(last, { x, z });
    const n = SIDE * DOTS;
    const [ci, cj] = [Math.floor(x / DOT), Math.floor(z / DOT)];
    let any = false;
    for (let j = cj - 3; j <= cj + 3; j++)
      for (let i = ci - 3; i <= ci + 3; i++) {
        const d = Math.hypot((i + 0.5) * DOT - x, (j + 0.5) * DOT - z);
        if (d > 1.5) continue;
        const at = ((((j % n) + n) % n) * n + (((i % n) + n) % n)) * 4;
        const most = 0.1 + 0.9 * Math.max(0, d - 1.1);
        for (const k of [1, 2]) {
          if (DataUtils.fromHalfFloat(half[at + k]!) <= most) continue;
          half[at + k] = DataUtils.toHalfFloat(most);
          any = true;
        }
        if (any) map.addUpdateRange(at, 4);
      }
    if (any) map.needsUpdate = true;
  }
}

function blanket(lie: DataTexture): MeshLambertMaterial {
  const reach = (CELLS / 2) * FINEST * 2 ** (SHEETS - 1);
  const material = new MeshLambertMaterial({ color: 0xf6efe6 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, TOWN, {
      uNoise,
      uLie: { value: lie },
      uTime: shared.uTime,
      uShade: AIR.uShade,
      uSnow: AIR.uSnow,
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform highp sampler2D uLie;
        uniform float uTime;
        uniform float uSnow;
        varying float vCloud;
        ${TEXTURE_NOISE_GLSL}
        ${TOWN_GLSL}
        vec4 lieAt(ivec2 at) { return texelFetch(uLie, at & ${SIDE * RISES - 1}, 0); }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `vec2 snowAt = (modelMatrix * vec4(position, 1.0)).xz;
        // On the very triangles that the ground is drawn with, see layGround.
        vec2 lieGrid = snowAt / ${RISE.toFixed(1)};
        ivec2 lieCell = ivec2(floor(lieGrid));
        vec2 lieIn = fract(lieGrid);
        vec4 lieB = lieAt(lieCell + ivec2(1, 0));
        vec4 lieC = lieAt(lieCell + ivec2(0, 1));
        vec4 lieA = lieAt(lieCell);
        vec4 lieD = lieAt(lieCell + ivec2(1, 1));
        vec4 lieHere = lieIn.x + lieIn.y <= 1.0
          ? lieA + (lieB - lieA) * lieIn.x + (lieC - lieA) * lieIn.y
          : lieD + (lieC - lieD) * (1.0 - lieIn.x) + (lieB - lieD) * (1.0 - lieIn.y);
        vec3 objectNormal = normalize(vec3(-lieHere.y, 1.0, -lieHere.z)) * vec3(modelMatrix[0][0], 1.0, modelMatrix[2][2]);`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = position;
        {
          vec4 m = townMap(snowAt);
          float off = distance(snowAt, uTownEye.xy);
          float top = townTop(snowAt, m, 1.0) * uSnow;
          top *= 1.0 - smoothstep(0.7, 0.95, off / min(${reach.toFixed(1)}, uTownEye.z));
          transformed.y = lieHere.x + m.a + top - 0.45 * (1.0 - smoothstep(0.012, 0.05, top));
        }
        vCloud = cloudShade(snowAt, uTime);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vCloud;\n${TEXTURE_NOISE_GLSL}`)
      .replace('#include <map_fragment>', 'diffuseColor.rgb *= vCloud;');
  };
  material.customProgramCacheKey = () => 'city-blanket';
  return openAir(material, { drifts: 'town' });
}
