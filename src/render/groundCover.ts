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
import { FIELD_ANGLE } from '../world/land';
import { MAP, MAP_D, MAP_W } from '../world/nature';
import { type GroundPaint, PAINT_H, PAINT_W } from '../world/paint';
import { GRID_H, GRID_W, GRID_STEP, type Terrain } from '../world/terrain';
import { AIR, LIGHT, NOISE_GLSL } from './light';
import { openAir } from './openAir';
import { NATURAL, shared, UNFLIPPED_NORMALS } from './materials';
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

  /** Tapering strip that bends outwards as it rises. */
  blade(a: number, r: number, h: number, out: number, w: number, cuts: number, s0: number, s1: number): void {
    const c = Math.cos(a);
    const s = Math.sin(a);
    let l = this.vert(c * r - s * w, 0, s * r + c * w, s0);
    let q = this.vert(c * r + s * w, 0, s * r - c * w, s0);
    for (let i = 1; i <= cuts; i++) {
      const t = i / (cuts + 1);
      const d = r + out * t * t;
      const y = h * (t - 0.1 * t * t);
      const k = w * (1 - t * t * 0.55);
      const shade = s0 + (s1 - s0) * t;
      const l1 = this.vert(c * d - s * k, y, s * d + c * k, shade);
      const q1 = this.vert(c * d + s * k, y, s * d - c * k, shade);
      this.tri(l, q, q1);
      this.tri(l, q1, l1);
      l = l1;
      q = q1;
    }
    const tip = this.vert(c * (r + out), h * 0.92, s * (r + out), s1);
    this.tri(l, q, tip);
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
          [cx * side * -0.012, 0.024 * full, cz * side * -0.012],
          t * 0.75,
          t * 0.75 + 0.3,
        );
      }
    }
    b.leaf(top, [0, 0.2, 0], [cx * 0.024, 0, cz * 0.024], 0.85, 1.1);
  }
  return b.build();
}

/** Grass: arching blades that fold over near the tip. */
function tufts(far = false): BufferGeometry {
  const b = new SprigBuilder();
  const rng = new Rng(14);
  const blades = far ? 6 : 17;
  for (let k = 0; k < blades; k++) {
    const a = (k / blades) * Math.PI * 2 + rng.range(0, 0.5);
    const r = rng.range(0.02, 0.24);
    const h = rng.range(0.28, 0.54);
    const out = rng.range(0.1, 0.3);
    const wide = (far ? 0.026 : 0.0105) * rng.range(0.7, 1.35);
    b.blade(a, r, h, out, wide, far ? 1 : 2, 0.08, 1);
  }
  return b.build();
}

/** Three blooms on stems. Near ones have a full cup of petals and a dark heart. */
function flowers(far = false): BufferGeometry {
  const b = new SprigBuilder();
  const rng = new Rng(15);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    const ox = Math.cos(a) * rng.range(0.08, 0.3);
    const oz = Math.sin(a) * rng.range(0.08, 0.3);
    const h = rng.range(0.36, 0.6);
    const i0 = b.vert(ox - 0.01, 0, oz, 0.1);
    const i1 = b.vert(ox + 0.01, 0, oz, 0.1);
    const i2 = b.vert(ox, h, oz, 0.5);
    b.tri(i0, i1, i2);
    if (!far)
      b.leaf([ox, h * 0.3, oz], [Math.cos(a) * 0.1, 0.1, Math.sin(a) * 0.1], [0, 0.015, 0.012], 0.3, 0.6);
    // Shallow cup of petals, visible from every side.
    const petals = far ? 1 : 5;
    const n = far ? 6 : 15;
    const m = b.vert(ox, h - 0.012, oz, far ? 0.7 : 0.35, 1);
    const ring: number[] = [];
    const rim: number[] = [];
    for (let j = 0; j < n; j++) {
      const t = (j / n) * Math.PI * 2 + k;
      // Rounded petals with notches between them.
      const lobe = far ? 1 - (j % 2) * 0.12 : 0.72 + 0.28 * Math.abs(Math.sin((t - k) * petals * 0.5)) ** 0.6;
      const p = (q: number, y: number, s: number): number =>
        b.vert(ox + Math.cos(t) * q, h + y, oz + Math.sin(t) * q, s, 1);
      if (far) ring.push(p(0.09 * lobe, 0.05, 1));
      else {
        ring.push(p(0.055, 0.022, 0.8));
        rim.push(p(0.1 * lobe, 0.05 + 0.012 * Math.cos(t * 5), 1.05));
      }
    }
    for (let j = 0; j < n; j++) {
      const q = (j + 1) % n;
      b.tri(m, ring[j]!, ring[q]!);
      if (far) continue;
      b.tri(ring[j]!, rim[j]!, rim[q]!);
      b.tri(ring[j]!, rim[q]!, ring[q]!);
    }
  }
  return b.build();
}

/** A clipped cushion of lavender: grey-green stems, each tipped with a spike of blossom. */
function lavender(far = false): BufferGeometry {
  const b = new SprigBuilder();
  const rng = new Rng(16);
  const n = far ? 9 : 26;
  for (let k = 0; k < n; k++) {
    const a = k * 2.39996;
    const q = Math.sqrt((k + 0.5) / n);
    const lean = q * 0.42;
    const h = (0.62 - q * 0.2) * rng.range(0.88, 1.12);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const base = [c * q * 0.12, 0, s * q * 0.12];
    const w = far ? 0.02 : 0.008;
    const p0 = b.vert(base[0]! - s * w, 0, base[2]! + c * w, 0.05);
    const p1 = b.vert(base[0]! + s * w, 0, base[2]! - c * w, 0.05);
    const x = base[0]! + c * lean;
    const z = base[2]! + s * lean;
    const p2 = b.vert(x, h, z, 0.55);
    b.tri(p0, p1, p2);
    const e = far ? 0.05 : 0.026;
    const up = far ? 0.24 : 0.19;
    const tip = b.vert(x + c * 0.03, h + up, z + s * 0.03, 1.1, 1);
    const ring = [0, 1, 2].map((i) => {
      const t = (i / 3) * Math.PI * 2 + a;
      return b.vert(x + Math.cos(t) * e, h + up * 0.35, z + Math.sin(t) * e, 0.8, 1);
    });
    const low = b.vert(x, h - 0.04, z, 0.5, 1);
    for (let i = 0; i < 3; i++) {
      b.tri(ring[i]!, ring[(i + 1) % 3]!, tip);
      b.tri(ring[(i + 1) % 3]!, ring[i]!, low);
    }
  }
  return b.build();
}

/** One sunflower, its face towards +x. `aBloom` 1 marks petals, 2 the seeded heart. */
function sunflower(far = false): BufferGeometry {
  const b = new SprigBuilder();
  const top = 1.5;
  const w = far ? 0.035 : 0.022;
  for (const [x, z] of [
    [w, 0],
    [0, w],
  ] as const) {
    const p = [b.vert(-x, 0, -z, 0), b.vert(x, 0, z, 0), b.vert(x, top, z, 0.5), b.vert(-x, top, -z, 0.5)];
    b.tri(p[0]!, p[1]!, p[2]!);
    b.tri(p[0]!, p[2]!, p[3]!);
  }
  const leaves = far ? 4 : 7;
  for (let k = 0; k < leaves; k++) {
    const a = k * 2.39996 + 0.6;
    const y = 0.35 + (k / leaves) * 0.9;
    const l = 0.44 - (k / leaves) * 0.14;
    const c = Math.cos(a);
    const s = Math.sin(a);
    b.leaf([0, y, 0], [c * l, 0.02, s * l], [-s * 0.13, 0.03, c * 0.13], 0.25, 0.7);
  }
  // The head nods a little; `f` and `u` span its face.
  const nod = 0.35;
  const c = [0.1, top + 0.02, 0];
  const at = (a: number, r: number, out: number): readonly [number, number, number] => {
    const u = Math.sin(a) * r;
    return [
      c[0]! + out * Math.cos(nod) + u * Math.sin(nod),
      c[1]! - out * Math.sin(nod) + u * Math.cos(nod),
      c[2]! + Math.cos(a) * r,
    ];
  };
  const n = far ? 8 : 18;
  const heart = b.vert(...at(0, 0, 0.05), 1, 2);
  const disc = Array.from({ length: n }, (_, i) => b.vert(...at((i / n) * Math.PI * 2, 0.115, 0.02), 0.7, 2));
  for (let i = 0; i < n; i++) b.tri(heart, disc[i]!, disc[(i + 1) % n]!);
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const half = (Math.PI / n) * 1.25;
    const long = 0.27 + (i % 3) * 0.018;
    const p = [
      b.vert(...at(a0 - half, 0.1, 0.01), 0.78, 1),
      b.vert(...at(a0 + half, 0.1, 0.01), 0.78, 1),
      b.vert(...at(a0 + half * 0.7, 0.2, 0.035), 0.95, 1),
      b.vert(...at(a0, long, 0.01), 1.12, 1),
      b.vert(...at(a0 - half * 0.7, 0.2, 0.035), 0.95, 1),
    ];
    b.tri(p[0]!, p[1]!, p[2]!);
    b.tri(p[0]!, p[2]!, p[4]!);
    b.tri(p[4]!, p[2]!, p[3]!);
  }
  return b.build();
}

/** A shuttlecock of arching fronds. */
function fern(far = false): BufferGeometry {
  const b = new SprigBuilder();
  const rng = new Rng(18);
  const fronds = far ? 5 : 8;
  for (let k = 0; k < fronds; k++) {
    const a = (k / fronds) * Math.PI * 2 + rng.range(-0.2, 0.2);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const l = rng.range(0.55, 0.8);
    const at = (t: number): [number, number, number] => [c * l * t, 0.62 * Math.sin(t * 2.1) * l, s * l * t];
    const cuts = far ? 2 : 7;
    for (let i = 0; i < cuts; i++) {
      const t = 0.18 + (i / cuts) * 0.8;
      const p = at(t);
      const len = (far ? 0.3 : 0.24) * Math.sin(Math.PI * Math.min(1, 0.25 + t * 0.75));
      for (const side of [-1, 1]) {
        b.leaf(
          p,
          [-s * side * len + c * len * 0.45, -len * 0.25, c * side * len + s * len * 0.45],
          [c * (far ? 0.09 : 0.032), 0, s * (far ? 0.09 : 0.032)],
          0.3 + t * 0.4,
          0.6 + t * 0.4,
        );
      }
    }
  }
  return b.build();
}

/** Reeds and marram: stiff blades, some carrying a plume. */
function reeds(far = false): BufferGeometry {
  const b = new SprigBuilder();
  const rng = new Rng(19);
  const n = far ? 5 : 12;
  for (let k = 0; k < n; k++) {
    const a = k * 2.39996;
    const h = rng.range(0.7, 1.25);
    const r = rng.range(0.02, 0.2);
    b.blade(a, r, h, rng.range(0.1, 0.34), far ? 0.045 : 0.017, far ? 1 : 3, 0.05, 0.95);
    if (k % 4 === 0) {
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const p = [b.vert(x - 0.006, 0, z, 0.2), b.vert(x + 0.006, 0, z, 0.2), b.vert(x, h * 1.22, z, 0.8)];
      b.tri(p[0]!, p[1]!, p[2]!);
      for (let j = 0; j < (far ? 1 : 2); j++) {
        const q = j * 1.57;
        b.leaf([x, h * 1.12, z], [0.05, 0.3, 0.02], [Math.cos(q) * 0.035, 0, Math.sin(q) * 0.035], 0.9, 1.15);
      }
    }
  }
  return b.build();
}

/** Side of one square tile of plants, metres. A whole number of them spans the map. */
const TILE = 25.6;
const TILES_X = Math.round(MAP_W / TILE);
const TILES_Z = Math.round(MAP_D / TILE);
/** Heading sunflowers turn to. */
const TO_SUN = Math.atan2(LIGHT.sunDir.z, LIGHT.sunDir.x);

interface LayerSpec {
  near: BufferGeometry;
  far: BufferGeometry;
  /** Which density map it follows, and the channel of it. */
  map: 'mask' | 'flora';
  channel: 'r' | 'g' | 'b' | 'a';
  /** Drilled in rows this far apart, along the lines of the field. */
  row?: number;
  /** Extra vertex shader setting `vTint` from `soil`, `luck`, `tip` and `aBloom`. */
  paint?: string;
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
  peak: readonly number[];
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
  private readonly layers: readonly Layer[];
  private readonly tiles = new Map<number, TileInfo>();
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private density = 1;
  private readonly spread = { value: 1 };

  constructor(
    private readonly textures: GroundTextures,
    private readonly terrain: Terrain,
    private readonly paint: GroundPaint,
  ) {
    const specs: LayerSpec[] = [
      {
        near: stalks(),
        far: stalks(true),
        map: 'mask',
        channel: 'r',
        reach: 92,
        swap: 26,
        count: 1000,
        bright: 1,
        bend: 1,
      },
      {
        near: tufts(),
        far: tufts(true),
        map: 'mask',
        channel: 'g',
        reach: 72,
        swap: 19,
        count: 2300,
        bright: 0.98,
        bend: 0.6,
      },
      {
        near: flowers(),
        far: flowers(true),
        map: 'mask',
        channel: 'b',
        reach: 84,
        swap: 14,
        count: 820,
        bright: 1,
        bend: 0.8,
        // Poppies, or a mixed handful of wildflowers that changes from patch to patch.
        paint: /* glsl */ `
          vec3 poppy = mix(vec3(0.74, 0.045, 0.03), vec3(0.95, 0.15, 0.06), luck.y);
          float patchy = fract(sin(dot(floor(plant / 9.0), vec2(12.9, 78.2))) * 437.5);
          float kind = fract(luck.z * 1.7 + patchy * 0.75);
          vec3 wild = kind < 0.34 ? vec3(0.97, 0.92, 0.80)
                    : kind < 0.58 ? vec3(0.96, 0.62, 0.07)
                    : kind < 0.74 ? vec3(0.30, 0.33, 0.80)
                    : kind < 0.88 ? vec3(0.86, 0.33, 0.55)
                    : poppy;
          bool red = cover.a < 0.4;
          vec3 petal = (red ? poppy : wild) * mix(0.62, 1.08, aShade);
          // Dark hearts in the poppies, yolks in the daisies.
          if (aShade < 0.5) petal = red ? vec3(0.03, 0.012, 0.02) : vec3(0.80, 0.42, 0.04);
          vTint = mix(vTint, petal, aBloom);`,
      },
      {
        near: lavender(),
        far: lavender(true),
        map: 'flora',
        channel: 'r',
        row: 1.2,
        reach: 100,
        swap: 22,
        count: 860,
        bright: 1,
        bend: 0.5,
        paint: /* glsl */ `
          vec3 stem = mix(vec3(0.17, 0.22, 0.10), vec3(0.42, 0.50, 0.25), aShade);
          vec3 spike = mix(vec3(0.20, 0.10, 0.42), vec3(0.62, 0.38, 0.86), aShade * 0.85) * (0.86 + 0.3 * luck.y);
          vTint = mix(stem, spike, aBloom);`,
      },
      {
        near: sunflower(),
        far: sunflower(true),
        map: 'flora',
        channel: 'g',
        row: 2.4,
        reach: 120,
        swap: 24,
        count: 420,
        bright: 1,
        bend: 0.18,
        paint: /* glsl */ `
          vec3 green = mix(vec3(0.10, 0.18, 0.035), vec3(0.36, 0.47, 0.10), aShade);
          vec3 ray = mix(vec3(0.82, 0.36, 0.01), vec3(1.0, 0.68, 0.045), aShade);
          vec3 seeds = mix(vec3(0.055, 0.025, 0.015), vec3(0.20, 0.10, 0.03), aShade);
          vTint = aBloom > 1.5 ? seeds : mix(green, ray, aBloom);`,
      },
      {
        near: fern(),
        far: fern(true),
        map: 'flora',
        channel: 'b',
        reach: 62,
        swap: 18,
        count: 300,
        bright: 1,
        bend: 0.4,
        paint: /* glsl */ `
          vTint = mix(vec3(0.075, 0.15, 0.04), vec3(0.40, 0.50, 0.12), aShade * aShade) * (0.8 + 0.4 * luck.y);`,
      },
      {
        near: reeds(),
        far: reeds(true),
        map: 'flora',
        channel: 'a',
        reach: 84,
        swap: 20,
        count: 640,
        bright: 1,
        bend: 0.5,
        paint: /* glsl */ `
          vTint = mix(vec3(0.20, 0.23, 0.09), vec3(0.82, 0.68, 0.38), aShade) * (0.82 + 0.34 * luck.y);`,
      },
    ];
    this.layers = specs.map((spec) => this.createLayer(spec));
    // One of each, unseen, so that their shaders are ready before the first of them comes into view.
    for (const layer of this.layers) this.slot(layer, false, 0).mesh.visible = false;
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
        uShade: AIR.uShade,
        uSpread: this.spread,
        uWind: shared.uWind,
        uCar: this.car,
        uCarSpeed: this.carSpeed,
        uHeight: { value: this.textures.height },
        uMask: { value: this.textures[spec.map] },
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
          uniform float uSpread;
          uniform float uTime;
          uniform float uWind;
          uniform sampler2D uHeight;
          uniform sampler2D uMask;
          uniform sampler2D uTint;
          varying vec3 vTint;
          ${NOISE_GLSL}
          ${NATURAL}
          const float TILE = ${TILE.toFixed(1)};
          const vec4 MAP = vec4(${MAP.x0.toFixed(1)}, ${MAP.z0.toFixed(1)}, ${MAP_W.toFixed(1)}, ${MAP_D.toFixed(1)});`,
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
${
  spec.row
    ? /* glsl */ `
          // Snap to the drill lines of the field, with a little human error.
          vec2 over = vec2(${(-Math.sin(FIELD_ANGLE)).toFixed(5)}, ${Math.cos(FIELD_ANGLE).toFixed(5)});
          float line = dot(plant, over) / ${spec.row.toFixed(2)};
          plant += over * ((floor(line) + 0.5 - line) * ${spec.row.toFixed(2)} + (luck.x - 0.5) * 0.24);`
    : ''
}
          vec2 groundUv = (plant - MAP.xy) / MAP.zw;
          vec4 cover = texture2D(uMask, groundUv);
          float eye = distance(plant, cameraPosition.xz);
          float fade = 1.0 - smoothstep(${(spec.reach * 0.68).toFixed(1)}, ${spec.reach.toFixed(1)}, (eye + luck.z * 8.0) / uSpread);
          float grow = step(luck.x + 0.02, cover.${spec.channel}) * fade;
          grow *= 0.72 + 0.56 * luck.y;
          // Never let a plant fill the lens.
          grow *= smoothstep(0.7, 2.6, eye);
          vec3 objectNormal = normalize(vec3((luck.x - 0.5) * 0.35, 1.0, (luck.y - 0.5) * 0.35));`,
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          float turn = ${spec.map === 'flora' && spec.channel === 'g' ? `${TO_SUN.toFixed(3)} + (luck.z - 0.5) * 0.7` : 'luck.z * 6.2832'};
          float ca = cos(turn);
          float sa = sin(turn);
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
          vec2 heightUv = ((plant - MAP.xy) / ${GRID_STEP.toFixed(1)} + 0.5) / vec2(${GRID_W.toFixed(1)}, ${GRID_H.toFixed(1)});
          float ground = texture2D(uHeight, heightUv).r;
          transformed += vec3(plant.x - corner.x, ground - 0.03, plant.y - corner.y);
          vec3 soil = texture2D(uTint, groundUv).rgb;
          float tip = clamp(aShade, 0.0, 1.0);
          float bright = ${spec.bright.toFixed(2)} * (0.92 + 0.16 * luck.y) * mix(0.62, 1.2, tip);
          vTint = soil * bright;
          // Ripe heads lean to straw rather than peach.
          vTint *= mix(vec3(1.0), vec3(0.96, 1.17, 0.8), tip * step(soil.b, soil.g));
          vTint += vec3(0.05, 0.038, 0.0) * gust * aShade * 0.5 * soil.r;
          ${spec.paint ?? ''}
          vTint = naturalGreen(vTint) * cloudShade(plant, uTime);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTint;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vTint;')
        .replace('#include <normal_fragment_begin>', UNFLIPPED_NORMALS)
        // Two says that it is grass, which hardly darkens in its own corners. See Pipeline.
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 2.0;');
    };
    material.customProgramCacheKey = () => `cover-${spec.map}-${spec.channel}`;
    openAir(material, { snow: 0.7 });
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
    const key = j * TILES_X + i;
    let info = this.tiles.get(key);
    if (info) return info;
    const x = i * TILE + MAP.x0;
    const z = j * TILE + MAP.z0;
    let lo = Infinity;
    let hi = -Infinity;
    for (let a = 0; a <= 4; a++) {
      for (let b = 0; b <= 4; b++) {
        const h = this.terrain.height(x + (a * TILE) / 4, z + (b * TILE) / 4);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
    }
    const peak = this.layers.map(() => 0);
    const px = PAINT_W / TILES_X;
    for (let b = Math.floor(j * px) - 1; b <= (j + 1) * px + 1; b++) {
      for (let a = Math.floor(i * px) - 1; a <= (i + 1) * px + 1; a++) {
        if (a < 0 || b < 0 || a >= PAINT_W || b >= PAINT_H) continue;
        this.layers.forEach(({ spec }, k) => {
          const v = this.paint[spec.map][(b * PAINT_W + a) * 4 + 'rgba'.indexOf(spec.channel)]!;
          peak[k] = Math.max(peak[k]!, v / 255);
        });
      }
    }
    info = {
      box: new Box3(new Vector3(x - 1, lo - 2, z - 1), new Vector3(x + TILE + 1, hi + 3, z + TILE + 1)),
      peak,
    };
    this.tiles.set(key, info);
    return info;
  }

  /** Fraction of plants to draw and of the usual distance to draw them to, both 0..1. */
  setDensity(density: number, spread: number): void {
    this.density = density;
    this.spread.value = spread;
  }

  update(camera: PerspectiveCamera, car: { x: number; z: number; yaw: number; speed: number }): void {
    this.car.value.set(car.x, car.z, Math.cos(car.yaw), Math.sin(car.yaw));
    this.carSpeed.value = car.speed;
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix);
    const { x: ex, z: ez } = camera.position;
    this.layers.forEach((layer, k) => {
      const { count } = layer.spec;
      const reach = layer.spec.reach * this.spread.value;
      const swap = this.spread.value < 0.6 ? 0 : layer.spec.swap * this.spread.value;
      let near = 0;
      let far = 0;
      const span = Math.ceil(reach / TILE);
      const ci = Math.floor((ex - MAP.x0) / TILE);
      const cj = Math.floor((ez - MAP.z0) / TILE);
      for (let j = Math.max(0, cj - span); j <= Math.min(TILES_Z - 1, cj + span); j++) {
        for (let i = Math.max(0, ci - span); i <= Math.min(TILES_X - 1, ci + span); i++) {
          const x = i * TILE + MAP.x0;
          const z = j * TILE + MAP.z0;
          const dx = Math.max(x - ex, 0, ex - x - TILE);
          const dz = Math.max(z - ez, 0, ez - z - TILE);
          const d = Math.hypot(dx, dz);
          if (d > reach) continue;
          const info = this.tile(i, j);
          if (info.peak[k]! < 0.03 || !this.frustum.intersectsBox(info.box)) continue;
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
