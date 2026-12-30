/** Skopje from afar: all of it as one picture laid over the land, and the mountains round the valley. */
import { CITY, SKOPJE } from './where';
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  Mesh,
  NearestFilter,
  RedFormat,
  SRGBColorSpace,
  Texture,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { clamp01, noise2, smoothstep } from '../core/math';
import { blend, frame, GeoBuilder, type Rgb, rgb } from '../render/geo';
import { handOver } from '../render/lod';
import { cutUp } from '../render/parcel';
import { surfaceMaterial } from '../render/materials';
import { AREA, type Lie, TILES_X, TILES_Z, TOWN } from './lie';
import { cross, CROSS } from './monuments';
import towers from '../cities/san-francisco.skyline.json';
import { spans } from './spans';
import { sutro } from './westside';

const WIDTH = AREA.x1 - AREA.x0;
const DEPTH = AREA.z1 - AREA.z0;
const STEP = 64;
/** Parts of 4096 metres, or for a smaller city of what comes out even: each has to be whole steps wide and deep. */
const ACROSS = WIDTH % 4096 ? 8 : WIDTH / 4096;
const DOWN = !(DEPTH % 4096) ? DEPTH / 4096 : DEPTH % 2048 ? DEPTH / 1024 : DEPTH / 2048;

/** The mountains are measured this far apart, out to this far off. */
const { step: COARSE, reach: REACH } = CITY.horizon;
const N = (2 * REACH) / COARSE + 1;

/** How many parts the mountains all round are drawn in. */
const QUARTERS = 12;

type Picture = ImageBitmap | HTMLImageElement;
/** What it looks like from above: the city at eight metres to a dot, and all of the map at sixteen. */
export interface Pictures {
  town: Picture;
  all: Picture;
}

function painted(picture: Picture): Texture {
  const map = new Texture(picture);
  map.flipY = false;
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

/** A box of the map as the shaders have it: where it begins, and how large it is. */
const box = (b: { x0: number; x1: number; z0: number; z1: number }): string =>
  `vec4(${[b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0].map((v) => v.toFixed(1)).join(', ')})`;

/** Says which squares are up in full, so that the picture makes way for them. */
export class Distance {
  readonly group = new Group();
  private readonly mask = new Uint8Array(TILES_X * TILES_Z);
  private readonly sheet = new DataTexture(this.mask, TILES_X, TILES_Z, RedFormat);

  constructor(lie: Lie, pictures: Pictures, around: Uint8Array) {
    this.sheet.minFilter = this.sheet.magFilter = NearestFilter;
    this.sheet.unpackAlignment = 1;
    this.sheet.needsUpdate = true;
    const all = painted(pictures.all);
    const material = this.cut(
      surfaceMaterial({ mottle: 0.06, vertexColors: false, map: all, grain: 'ground' }),
      pictures.town === pictures.all ? all : painted(pictures.town),
    );
    for (let j = 0; j < DOWN; j++) for (let i = 0; i < ACROSS; i++) this.add(plate(lie, i, j), material);
    const far = surfaceMaterial({ mottle: 0.12 });
    // By the quarter that they stand in, as no more than a few of those are ever in view.
    const sector = (x: number, z: number): number =>
      Math.min(QUARTERS - 1, Math.floor((Math.atan2(z, x) / (2 * Math.PI) + 0.5) * QUARTERS));
    for (const g of cutUp(mountains(around, lie), QUARTERS, sector)) this.add(g, far);
    if (!SKOPJE) {
      const g = new GeoBuilder();
      spans(g);
      if (CITY.spans) sutro(g, lie);
      if (CITY.spans) skyline(g, lie);
      if (CITY.spans) {
        const paint = surfaceMaterial({ mottle: 0 });
        const block = (v: number): number => Math.min(15, Math.max(0, Math.floor(v / 1024) + 8));
        for (const part of cutUp(g.build(), 256, (x, z) => block(z) * 16 + block(x))) this.add(part, paint);
      }
      return;
    }
    // The cross is seen from everywhere.
    const g = new GeoBuilder();
    g.at = frame(CROSS.x, lie.height(CROSS.x, CROSS.z), CROSS.z, CROSS.angle);
    cross(g);
    this.add(g.build(), surfaceMaterial({ mottle: 0 }));
  }

  private add(g: BufferGeometry, material: Material): void {
    const mesh = new Mesh(handOver(g), material);
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = false;
    this.group.add(mesh);
  }

  private cut<T extends Material>(material: T, town: Texture): T {
    const own = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
      own(shader, renderer);
      shader.uniforms['uUp'] = { value: this.sheet };
      shader.uniforms['uTown'] = { value: town };
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform sampler2D uUp;\nuniform sampler2D uTown;\nvoid main() {')
        .replace(
          '#include <map_fragment>',
          `vec4 inTown = ${box(TOWN)};
          vec2 town = (vSurfacePos.xz - inTown.xy) / inTown.zw;
          vec2 rim = min(town, 1.0 - town) * inTown.zw;
          diffuseColor.rgb *= mix(texture2D(map, vMapUv).rgb, texture2D(uTown, town).rgb,
                                  smoothstep(4.0, 60.0, min(rim.x, rim.y)));`,
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `vec4 inAll = ${box(AREA)};
          if (texture2D(uUp, (vSurfacePos.xz - inAll.xy) / inAll.zw).r > 0.5) discard;
          #include <clipping_planes_fragment>`,
        );
    };
    material.customProgramCacheKey = () => `${key}|cut`;
    return material;
  }

  show(square: number, up: boolean): void {
    this.mask[square] = up ? 255 : 0;
    this.sheet.needsUpdate = true;
  }
}

/** A part of the city, `i` from the west and `j` from the north. */
function plate(lie: Lie, i: number, j: number): BufferGeometry {
  const [w, d] = [WIDTH / ACROSS / STEP, DEPTH / DOWN / STEP];
  const [x0, z0] = [AREA.x0 + i * w * STEP, AREA.z0 + j * d * STEP];
  const pos = new Float32Array((w + 1) * (d + 1) * 3);
  const nor = new Int8Array((w + 1) * (d + 1) * 4);
  const uv = new Float32Array((w + 1) * (d + 1) * 2);
  const index = new Uint16Array(w * d * 6);
  for (let v = 0, k = 0; v <= d; v++) {
    for (let u = 0; u <= w; u++, k++) {
      const [x, z] = [x0 + u * STEP, z0 + v * STEP];
      const h = lie.height(x, z);
      const [sx, sz] = [
        (lie.height(x + 24, z) - lie.height(x - 24, z)) / 48,
        (lie.height(x, z + 24) - lie.height(x, z - 24)) / 48,
      ];
      const l = Math.hypot(sx, 1, sz);
      pos.set([x, h, z], k * 3);
      nor.set([(-sx / l) * 127, 127 / l, (-sz / l) * 127, 0], k * 4);
      uv.set([(x - AREA.x0) / WIDTH, (z - AREA.z0) / DEPTH], k * 2);
    }
  }
  for (let v = 0, k = 0; v < d; v++)
    for (let u = 0; u < w; u++, k += 6) {
      const a = v * (w + 1) + u;
      index.set([a, a + w + 1, a + 1, a + 1, a + w + 1, a + w + 2], k);
    }
  return shape(pos, nor, index).setAttribute('uv', new BufferAttribute(uv, 2));
}

function shape(pos: Float32Array, nor: Int8Array, index: Uint16Array | Uint32Array): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 4, true));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

/** The towers of the middle of the city from afar, plain, until the houses themselves are there round them. */
function skyline(g: GeoBuilder, lie: Lie): void {
  for (const [x, z, u, v, angle, high, sharp] of towers as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ][]) {
    const c = blend(TOWERS[Math.abs(x * 7 + z) % TOWERS.length]!, SEA, 0.12);
    const foot = lie.height(x, z);
    if (sharp) {
      g.cylinder(x, foot, z, u * 1.3, foot + high, 0.1, 4, c, { cap: false });
      continue;
    }
    g.at = frame(x, foot, z, angle);
    g.box(-u, 0, -v, u, high, v, c);
    g.reset();
  }
}
const TOWERS = [0xb9b3a6, 0x8d98a0, 0xa49a8c, 0x76848e, 0xc6c0b4, 0x8a7a6c].map(rgb);

const FOREST = rgb(0x5f7a3c);
const SCRUB = rgb(0x9a9a55);
const FIELD = rgb(0xc2b366);
const STONE = rgb(0xc4b39a);
const SNOW = rgb(0xf6efe6);
const SEA = rgb(0x4f7f8f);

function colour(x: number, z: number, high: number, slope: number): Rgb {
  if (CITY.water.sea !== null && high + CITY.floor < 1.5) return SEA;
  // By how high it is over the valley of the Vardar.
  const h = high + CITY.floor - 200;
  const n = noise2(x * 0.0011, z * 0.0011, 61);
  let c = blend(FIELD, SCRUB, smoothstep(60, 260, h + n * 90));
  c = blend(c, FOREST, smoothstep(220, 480, h + n * 160) * clamp01(0.8 + n * 0.6));
  c = blend(c, SCRUB, smoothstep(1050, 1350, h + n * 160) * 0.9);
  c = blend(c, STONE, smoothstep(0.42, 0.8, slope) * 0.6);
  return blend(c, SNOW, smoothstep(1650, 1850, h + n * 160));
}

/** All that can be seen past the edges of the map. */
function mountains(bytes: Uint8Array, lie: Lie): BufferGeometry {
  const raw = new Int16Array(bytes.slice().buffer);
  for (let j = 0; j < N; j++) for (let i = 1; i < N; i++) raw[j * N + i]! += raw[j * N + i - 1]!;
  for (let j = 1; j < N; j++) for (let i = 0; i < N; i++) raw[j * N + i]! += raw[(j - 1) * N + i]!;
  const at = (i: number, j: number): number =>
    raw[Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))]! / 8;
  const pos = new Float32Array(N * N * 3);
  const nor = new Int8Array(N * N * 4);
  const col = new Float32Array(N * N * 4);
  const index: number[] = [];
  const within = (x: number, z: number, pad: number): boolean =>
    x > AREA.x0 + pad && x < AREA.x1 - pad && z > AREA.z0 + pad && z < AREA.z1 - pad;
  for (let j = 0, k = 0; j < N; j++) {
    for (let i = 0; i < N; i++, k++) {
      const [x, z] = [i * COARSE - REACH, j * COARSE - REACH];
      const h = at(i, j);
      const [sx, sz] = [
        (at(i + 1, j) - at(i - 1, j)) / (2 * COARSE),
        (at(i, j + 1) - at(i, j - 1)) / (2 * COARSE),
      ];
      const l = Math.hypot(sx, 1, sz);
      const edge = lie.inside(x, z, -1);
      // It goes on a little way underneath the city, so that no gap shows between them.
      pos.set([x, within(x, z, 0) ? h - 130 : edge ? lie.height(x, z) - 1.5 : h, z], k * 3);
      nor.set([(-sx / l) * 127, 127 / l, (-sz / l) * 127, 0], k * 4);
      col.set([...colour(x, z, h, Math.hypot(sx, sz)), 1], k * 4);
    }
  }
  for (let j = 0; j < N - 1; j++) {
    for (let i = 0; i < N - 1; i++) {
      const [x, z] = [(i + 0.5) * COARSE - REACH, (j + 0.5) * COARSE - REACH];
      if (within(x, z, COARSE)) continue;
      const a = j * N + i;
      index.push(a, a + N, a + 1, a + 1, a + N, a + N + 1);
    }
  }
  return shape(pos, nor, new Uint32Array(index)).setAttribute('color', new BufferAttribute(col, 4));
}
