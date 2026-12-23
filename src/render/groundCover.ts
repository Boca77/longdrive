import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Frustum,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  type PerspectiveCamera,
  Vector3,
  Vector4,
} from 'three';
import { Rng } from '../core/math';
import { MAP_HALF } from '../world/nature';
import { type GroundPaint, PAINT_SIZE } from '../world/paint';
import { GRID_SIZE, GRID_STEP, type Terrain } from '../world/terrain';
import { shared, UNFLIPPED_NORMALS } from './materials';
import type { GroundTextures } from './terrainMesh';

/** Geometry with a per-vertex shade in `aShade` (0 root .. 1 tip) and flower flag in `aBloom`. */
class SprigBuilder {
  private readonly pos: number[] = [];
  private readonly shade: number[] = [];
  private readonly bloom: number[] = [];
  private readonly idx: number[] = [];

  vert(x: number, y: number, z: number, s: number, bloom = 0): number {
    this.pos.push(x, y, z);
    this.shade.push(s);
    this.bloom.push(bloom);
    return this.pos.length / 3 - 1;
  }

  /** Pointed leaf from a base point along a direction. */
  leaf(b: readonly number[], d: readonly number[], w: readonly number[], s0: number, s1: number): void {
    const [bx, by, bz] = b as [number, number, number];
    const [dx, dy, dz] = d as [number, number, number];
    const [wx, wy, wz] = w as [number, number, number];
    const a = this.vert(bx, by, bz, s0);
    const l = this.vert(bx + dx * 0.45 + wx, by + dy * 0.45 + wy, bz + dz * 0.45 + wz, (s0 + s1) / 2);
    const r = this.vert(bx + dx * 0.45 - wx, by + dy * 0.45 - wy, bz + dz * 0.45 - wz, (s0 + s1) / 2);
    const t = this.vert(bx + dx, by + dy, bz + dz, s1);
    this.idx.push(a, l, t, a, t, r);
  }

  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('aShade', new BufferAttribute(new Float32Array(this.shade), 1));
    g.setAttribute('aBloom', new BufferAttribute(new Float32Array(this.bloom), 1));
    g.setIndex(this.idx);
    return g;
  }
}

/** Fern-like crop stalks: a stem with paired leaves, the signature plant of the fields. */
function stalks(far = false): BufferGeometry {
  const b = new SprigBuilder();
  const rng = new Rng(12);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.4;
    const ox = Math.cos(a) * 0.24;
    const oz = Math.sin(a) * 0.24;
    const face = rng.range(0, Math.PI);
    const cx = Math.cos(face);
    const cz = Math.sin(face);
    const height = rng.range(0.85, 1.1);
    const lean = 0.1;
    const at = (t: number): [number, number, number] => [
      ox + cz * lean * t * t,
      height * t,
      oz - cx * lean * t * t,
    ];
    const s = 0.014;
    const r0 = b.vert(ox - cx * s, 0, oz - cz * s, 0);
    const r1 = b.vert(ox + cx * s, 0, oz + cz * s, 0);
    const top = at(1);
    const tip = b.vert(top[0], top[1], top[2], 0.8);
    b.tri(r0, r1, tip);
    // Distant plants keep the silhouette with fewer, fuller leaves.
    const pairs = far ? 2 : 5;
    const full = far ? 1.7 : 1;
    for (let i = 0; i < pairs; i++) {
      const t = 0.34 + (i / pairs) * 0.62;
      const p = at(t);
      const len = 0.24 * (1 - (i * 0.55) / pairs) * (far ? 1.25 : 1);
      for (const side of [-1, 1]) {
        b.leaf(
          p,
          [cx * side * len * 0.8, len * 0.75, cz * side * len * 0.8],
          [cx * side * -0.02, 0.045 * full, cz * side * -0.02],
          t * 0.75,
          t * 0.75 + 0.3,
        );
      }
    }
    b.leaf(top, [0, 0.2, 0], [cx * 0.045, 0, cz * 0.045], 0.85, 1.1);
  }
  return b.build();
}

function tufts(far = false): BufferGeometry {
  const b = new SprigBuilder();
  const rng = new Rng(14);
  const blades = far ? 3 : 7;
  const wide = far ? 0.06 : 0.035;
  for (let k = 0; k < blades; k++) {
    const a = (k / blades) * Math.PI * 2 + rng.range(0, 0.5);
    const r = rng.range(0.03, 0.2);
    const h = rng.range(0.22, 0.42);
    const out = rng.range(0.08, 0.24);
    const c = Math.cos(a);
    const s = Math.sin(a);
    b.leaf([c * r, 0, s * r], [c * out, h, s * out], [-s * wide, 0, c * wide], 0.1, 1);
  }
  return b.build();
}

function flowers(): BufferGeometry {
  const b = new SprigBuilder();
  const rng = new Rng(15);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    const ox = Math.cos(a) * rng.range(0.08, 0.3);
    const oz = Math.sin(a) * rng.range(0.08, 0.3);
    const h = rng.range(0.4, 0.62);
    const i0 = b.vert(ox - 0.01, 0, oz, 0.1);
    const i1 = b.vert(ox + 0.01, 0, oz, 0.1);
    const i2 = b.vert(ox, h, oz, 0.5);
    b.tri(i0, i1, i2);
    // Shallow cup of petals, visible from every side.
    const m = b.vert(ox, h - 0.015, oz, 0.7, 1);
    const n = 6;
    const ring: number[] = [];
    for (let j = 0; j < n; j++) {
      const t = (j / n) * Math.PI * 2;
      ring.push(b.vert(ox + Math.cos(t) * 0.085, h + 0.045 + (j % 2) * 0.02, oz + Math.sin(t) * 0.085, 1, 1));
    }
    for (let j = 0; j < n; j++) b.tri(m, ring[j]!, ring[(j + 1) % n]!);
  }
  return b.build();
}

/** Side of one square tile of plants, metres. A whole number of them spans the map. */
const TILE = 25.6;
const TILES = Math.round((MAP_HALF * 2) / TILE);

interface LayerSpec {
  near: BufferGeometry;
  far: BufferGeometry;
  /** Density channel of the vegetation mask. */
  channel: 'r' | 'g' | 'b';
  /** Plants stand out to this distance from the camera, metres. */
  reach: number;
  /** Detailed plants give way to the light version beyond this. */
  swap: number;
  /** Plants per tile at full density. */
  count: number;
  bright: number;
  bend: number;
}

interface TileInfo {
  box: Box3;
  /** Peak density per layer, 0..1. */
  peak: readonly [number, number, number];
}

interface Slot {
  mesh: Mesh;
  geometry: InstancedBufferGeometry;
}

interface Layer {
  spec: LayerSpec;
  material: MeshLambertMaterial;
  spot: InstancedBufferAttribute;
  rand: InstancedBufferAttribute;
  near: Slot[];
  far: Slot[];
}

/**
 * Fields of crops, grass and flowers.
 *
 * One tile of random positions is reused for every tile near the camera. The vertex shader reads
 * terrain height, density and colour from textures, so moving costs the CPU only a visibility
 * test per tile, and tiles with nothing growing on them are never drawn.
 */
export class GroundCover {
  readonly group = new Group();
  /** x, z, heading cosine and sine of the car. */
  private readonly car = { value: new Vector4() };
  private readonly carSpeed = { value: 0 };
  private readonly layers: Layer[];
  private readonly tiles = new Map<number, TileInfo>();
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private density = 1;

  constructor(
    private readonly textures: GroundTextures,
    private readonly terrain: Terrain,
    private readonly paint: GroundPaint,
  ) {
    const bloom = flowers();
    const specs: LayerSpec[] = [
      {
        near: stalks(),
        far: stalks(true),
        channel: 'r',
        reach: 88,
        swap: 26,
        count: 980,
        bright: 1.12,
        bend: 1,
      },
      {
        near: tufts(),
        far: tufts(true),
        channel: 'g',
        reach: 66,
        swap: 24,
        count: 1380,
        bright: 1.1,
        bend: 0.6,
      },
      { near: bloom, far: bloom, channel: 'b', reach: 74, swap: 0, count: 780, bright: 1, bend: 0.8 },
    ];
    this.layers = specs.map((spec) => this.createLayer(spec));
  }

  private createLayer(spec: LayerSpec): Layer {
    const rng = new Rng(900 + spec.count);
    const spot = new Float32Array(spec.count * 2);
    const rand = new Float32Array(spec.count * 3);
    // Jittered grid in shuffled order, so any prefix of it is still evenly spread.
    const side = Math.ceil(Math.sqrt(spec.count));
    const order = Array.from({ length: side * side }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    for (let i = 0; i < spec.count; i++) {
      const cell = order[i]!;
      spot[i * 2] = ((cell % side) + rng.next()) / side;
      spot[i * 2 + 1] = (Math.floor(cell / side) + rng.next()) / side;
      rand.set([rng.next(), rng.next(), rng.next()], i * 3);
    }

    const material = new MeshLambertMaterial({ side: DoubleSide });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        uTime: shared.uTime,
        uWind: shared.uWind,
        uCar: this.car,
        uCarSpeed: this.carSpeed,
        uHeight: { value: this.textures.height },
        uMask: { value: this.textures.mask },
        uTint: { value: this.textures.color },
      });
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          attribute float aShade;
          attribute float aBloom;
          attribute vec2 aSpot;
          attribute vec3 aRand;
          uniform vec4 uCar;
          uniform float uCarSpeed;
          uniform float uTime;
          uniform float uWind;
          uniform sampler2D uHeight;
          uniform sampler2D uMask;
          uniform sampler2D uTint;
          varying vec3 vTint;
          const float TILE = ${TILE.toFixed(1)};
          const float MAP = ${(MAP_HALF * 2).toFixed(1)};`,
        )
        .replace(
          '#include <beginnormal_vertex>',
          /* glsl */ `
          // The tile's corner is its model position. Turn each tile so the repeat cannot be seen.
          vec2 corner = modelMatrix[3].xz;
          float pick = fract(dot(corner / TILE, vec2(0.618, 0.754)));
          vec2 spot = pick < 0.5 ? aSpot : aSpot.yx;
          spot = fract(pick * 4.0) < 0.5 ? spot : 1.0 - spot;
          vec3 luck = fract(aRand + pick * vec3(3.1, 5.3, 7.7));
          vec2 plant = corner + spot * TILE;
          vec2 groundUv = (plant + MAP * 0.5) / MAP;
          vec4 cover = texture2D(uMask, groundUv);
          float eye = distance(plant, cameraPosition.xz);
          float fade = 1.0 - smoothstep(${(spec.reach * 0.68).toFixed(1)}, ${spec.reach.toFixed(1)}, eye + luck.z * 8.0);
          float grow = step(luck.x + 0.02, cover.${spec.channel}) * fade;
          grow *= 0.72 + 0.56 * luck.y;
          // Never let a plant fill the lens.
          grow *= smoothstep(0.7, 2.6, eye);
          vec3 objectNormal = normalize(vec3((luck.x - 0.5) * 0.35, 1.0, (luck.y - 0.5) * 0.35));`,
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          float ca = cos(luck.z * 6.2832);
          float sa = sin(luck.z * 6.2832);
          vec3 transformed = position * grow;
          transformed.xz = mat2(ca, sa, -sa, ca) * transformed.xz;
          float reach = position.y * grow;
          float bend = reach * reach * ${spec.bend.toFixed(2)};
          // Gusts travel across the field as visible waves.
          float gust = sin(dot(plant, vec2(0.085, 0.052)) - uTime * 1.9)
                     + 0.5 * sin(dot(plant, vec2(-0.21, 0.16)) - uTime * 2.7);
          vec2 lean = vec2(0.16, 0.09) * (0.35 + gust * 0.5) * uWind;
          lean += 0.05 * uWind * sin(uTime * 4.0 + luck.yz * 31.0);
          // The car parts the stalks, harder the faster it goes.
          vec2 rel = plant - uCar.xy;
          vec2 local = vec2(dot(rel, uCar.zw), dot(rel, vec2(-uCar.w, uCar.z)));
          float press = (1.0 - smoothstep(1.9, 3.1, abs(local.x))) * (1.0 - smoothstep(0.7, 1.5, abs(local.y)));
          float wash = exp(-dot(local, local) * 0.09) * clamp(uCarSpeed * 0.05, 0.0, 1.0);
          vec2 away = normalize(rel + 0.001);
          lean += away * wash * 0.9;
          transformed.xz += lean * bend;
          transformed.y *= 1.0 - 0.86 * press;
          transformed.y -= dot(lean, lean) * bend * 0.35;
          vec2 heightUv = ((plant + ${MAP_HALF.toFixed(1)}) / ${GRID_STEP.toFixed(1)} + 0.5) / ${GRID_SIZE.toFixed(1)};
          float ground = texture2D(uHeight, heightUv).r;
          transformed += vec3(plant.x - corner.x, ground - 0.03, plant.y - corner.y);
          vec3 soil = texture2D(uTint, groundUv).rgb;
          float tip = clamp(aShade, 0.0, 1.0);
          float bright = ${spec.bright.toFixed(2)} * (0.92 + 0.16 * luck.y) * mix(0.62, 1.2, tip);
          vTint = soil * bright;
          // Ripe heads lean to straw rather than peach.
          vTint *= mix(vec3(1.0), vec3(0.96, 1.17, 0.8), tip * step(soil.b, soil.g));
          vTint += vec3(0.05, 0.038, 0.0) * gust * aShade * 0.5 * soil.r;
          ${
            spec.channel === 'b'
              ? `vec3 poppy = mix(vec3(0.78, 0.06, 0.035), vec3(0.92, 0.17, 0.07), luck.y);
          vec3 daisy = mix(vec3(0.95, 0.86, 0.70), vec3(0.93, 0.62, 0.12), step(0.62, luck.z));
          vec3 petal = mix(poppy, daisy, step(0.4, cover.a)) * mix(0.72, 1.1, aShade);
          vTint = mix(vTint, petal, aBloom);`
              : ''
          }`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTint;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vTint;')
        .replace('#include <normal_fragment_begin>', UNFLIPPED_NORMALS);
    };
    material.customProgramCacheKey = () => `cover-${spec.channel}`;
    return {
      spec,
      material,
      spot: new InstancedBufferAttribute(spot, 2),
      rand: new InstancedBufferAttribute(rand, 3),
      near: [],
      far: [],
    };
  }

  private slot(layer: Layer, far: boolean, i: number): Slot {
    const pool = far ? layer.far : layer.near;
    let s = pool[i];
    if (!s) {
      const source = far ? layer.spec.far : layer.spec.near;
      const geometry = new InstancedBufferGeometry();
      for (const name of ['position', 'aShade', 'aBloom']) {
        geometry.setAttribute(name, source.getAttribute(name));
      }
      geometry.setIndex(source.getIndex());
      geometry.setAttribute('aSpot', layer.spot);
      geometry.setAttribute('aRand', layer.rand);
      const mesh = new Mesh(geometry, layer.material);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      s = { mesh, geometry };
      pool.push(s);
    }
    return s;
  }

  private tile(i: number, j: number): TileInfo {
    const key = j * TILES + i;
    let info = this.tiles.get(key);
    if (info) return info;
    const x = i * TILE - MAP_HALF;
    const z = j * TILE - MAP_HALF;
    let lo = Infinity;
    let hi = -Infinity;
    for (let a = 0; a <= 4; a++) {
      for (let b = 0; b <= 4; b++) {
        const h = this.terrain.height(x + (a * TILE) / 4, z + (b * TILE) / 4);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
    }
    const peak: [number, number, number] = [0, 0, 0];
    const px = PAINT_SIZE / TILES;
    const { mask } = this.paint;
    for (let b = Math.floor(j * px) - 1; b <= (j + 1) * px + 1; b++) {
      for (let a = Math.floor(i * px) - 1; a <= (i + 1) * px + 1; a++) {
        if (a < 0 || b < 0 || a >= PAINT_SIZE || b >= PAINT_SIZE) continue;
        for (let c = 0; c < 3; c++) {
          peak[c] = Math.max(peak[c]!, mask[(b * PAINT_SIZE + a) * 4 + c]! / 255);
        }
      }
    }
    info = {
      box: new Box3(new Vector3(x - 1, lo - 2, z - 1), new Vector3(x + TILE + 1, hi + 3, z + TILE + 1)),
      peak,
    };
    this.tiles.set(key, info);
    return info;
  }

  /** Fraction of plants to draw, 0..1. */
  setDensity(density: number): void {
    this.density = density;
  }

  update(camera: PerspectiveCamera, car: { x: number; z: number; yaw: number; speed: number }): void {
    this.car.value.set(car.x, car.z, Math.cos(car.yaw), Math.sin(car.yaw));
    this.carSpeed.value = car.speed;
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix);
    const { x: ex, z: ez } = camera.position;
    this.layers.forEach((layer, channel) => {
      const { reach, swap, count } = layer.spec;
      let near = 0;
      let far = 0;
      const span = Math.ceil(reach / TILE);
      const ci = Math.floor((ex + MAP_HALF) / TILE);
      const cj = Math.floor((ez + MAP_HALF) / TILE);
      for (let j = Math.max(0, cj - span); j <= Math.min(TILES - 1, cj + span); j++) {
        for (let i = Math.max(0, ci - span); i <= Math.min(TILES - 1, ci + span); i++) {
          const x = i * TILE - MAP_HALF;
          const z = j * TILE - MAP_HALF;
          const dx = Math.max(x - ex, 0, ex - x - TILE);
          const dz = Math.max(z - ez, 0, ez - z - TILE);
          const d = Math.hypot(dx, dz);
          if (d > reach) continue;
          const info = this.tile(i, j);
          if (info.peak[channel]! < 0.03 || !this.frustum.intersectsBox(info.box)) continue;
          const light = d >= swap;
          const s = this.slot(layer, light, light ? far++ : near++);
          s.mesh.visible = true;
          s.mesh.position.set(x, 0, z);
          s.mesh.updateMatrixWorld();
          // Thin out with distance, where plants overlap on screen anyway.
          const thin = 1 - 0.45 * Math.min(1, d / reach);
          s.geometry.instanceCount = Math.max(1, Math.floor(count * this.density * thin));
        }
      }
      for (let i = near; i < layer.near.length; i++) layer.near[i]!.mesh.visible = false;
      for (let i = far; i < layer.far.length; i++) layer.far[i]!.mesh.visible = false;
    });
  }
}
