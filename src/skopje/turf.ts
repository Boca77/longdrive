/**
 * Grass that stands up. Round the camera, wherever the ground is green, tufts are set out in small squares; those
 * left behind are used again for the ones ahead, so there are never more than a fixed number. How long it is
 * depends on what the land is: mown in parks and between the blocks, long on fields and scrub.
 */
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  type Frustum,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshLambertMaterial,
  Sphere,
  Vector3,
  Vector4,
} from 'three';
import { hash2, Rng } from '../core/math';
import { AIR, LIGHT, NOISE_GLSL } from '../render/light';
import { shared, UNFLIPPED_NORMALS } from '../render/materials';
import { openAir } from '../render/openAir';
import { Land } from './tile';

/** Metres to the side of a square of tufts, and how many there are in one. */
const SIDE = 4;
const COUNT = 960;
/** What share of them stands so far from the eye, out of how far they go. The same in the shader. */
const dense = (t: number): number => Math.min(1, Math.max(0.22, 1.12 - 1.5 * t));

/** How long the grass is on each sort of land, metres; none where nothing is said. */
const LENGTH: Partial<Record<number, number>> = {
  [Land.Yard]: 0.13,
  [Land.Park]: 0.085,
  [Land.Wood]: 0.17,
  [Land.Scrub]: 0.3,
  [Land.Field]: 0.26,
  [Land.Meadow]: 0.3,
  [Land.Pitch]: 0.045,
  [Land.Graves]: 0.14,
  [Land.Orchard]: 0.2,
  [Land.Vines]: 0.14,
  [Land.Block]: 0.11,
};

/** What it has to know of the ground: the colour, or nothing where no grass grows; and how high it lies. */
export interface Soil {
  green(x: number, z: number, out: [number, number, number]): number | null;
  height(x: number, z: number): number;
}
export const lengthOn = (land: number): number => LENGTH[land] ?? 0;

/** Milliseconds of each frame that go into setting out new tufts. */
const TIME = 1.5;

interface Patch {
  key: number;
  x: number;
  z: number;
  mesh: Mesh;
  geometry: InstancedBufferGeometry;
  spot: InstancedBufferAttribute;
  tint: InstancedBufferAttribute;
  sphere: Sphere;
  count: number;
}

/** A few blades that lean every which way; `y` from 0 at the foot to 1 at the tip. */
function tuft(): BufferGeometry {
  const rng = new Rng(61);
  const pos: number[] = [];
  const index: number[] = [];
  for (let k = 0; k < 7; k++) {
    const a = k * 2.39996;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const out = rng.range(0.1, 0.62);
    const lean = rng.range(0.15, 0.75);
    const tall = rng.range(0.6, 1);
    const wide = rng.range(0.03, 0.055);
    const i = pos.length / 3;
    for (const [t, w] of [
      [0, 1],
      [0.55, 0.75],
      [1, 0],
    ] as const) {
      const r = out + lean * t * t;
      for (const side of w ? [-1, 1] : [0])
        pos.push(c * r - s * wide * w * side, tall * t * (1 - 0.2 * lean * t), s * r + c * wide * w * side);
    }
    index.push(i, i + 1, i + 3, i, i + 3, i + 2, i + 2, i + 3, i + 4);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(index);
  return g;
}

export class Turf {
  readonly group = new Group();
  private readonly free: Patch[] = [];
  private readonly used = new Map<number, Patch>();
  private readonly bare = new Set<number>();
  private readonly shape = tuft();
  private readonly material = grassMaterial(this);
  private reach = 0;
  private share = 1;
  private version = -1;
  /** The square being set out, for as many frames as it takes. */
  private job: { i: number; j: number; k: number; n: number; lo: number; hi: number; patch: Patch } | null =
    null;
  readonly uReach = { value: 30 };
  /** x, z and heading of the car, that presses it down. */
  readonly uCar = { value: new Vector4(1e6, 0, 1, 0) };

  constructor(private readonly soil: Soil) {
    this.group.matrixAutoUpdate = false;
    // One unseen, so that its shader is ready before the first grass comes into view.
    this.free.push(this.patch());
  }

  /** How far off it is still drawn, and what share of it. */
  set(reach: number, share: number): void {
    this.reach = reach;
    this.share = share;
    this.uReach.value = reach;
    this.group.visible = reach > 0;
  }

  /** `version` says when the ground has changed, `time` how many milliseconds this may take. */
  update(eye: Vector3, frustum: Frustum, version: number, time = TIME): void {
    const { reach, used, free, bare } = this;
    if (!reach) return;
    if (version !== this.version) {
      this.version = version;
      // Squares that had no ground yet may have one now.
      bare.clear();
      if (this.job) Object.assign(this.job, { k: 0, n: 0, lo: Infinity, hi: -Infinity });
    }
    const n = Math.ceil(reach / SIDE);
    const [ci, cj] = [Math.floor(eye.x / SIDE), Math.floor(eye.z / SIDE)];
    const off = (i: number, j: number): number =>
      Math.hypot((i + 0.5) * SIDE - eye.x, (j + 0.5) * SIDE - eye.z) - SIDE * 0.7;
    for (const [key, p] of used) {
      if (Math.hypot(p.x + SIDE / 2 - eye.x, p.z + SIDE / 2 - eye.z) - SIDE * 0.7 < reach + SIDE) continue;
      used.delete(key);
      p.mesh.visible = false;
      free.push(p);
    }
    // The nearest first, as many as there is time for.
    const until = performance.now() + time;
    while (performance.now() < until) {
      if (this.job) {
        this.sow(until);
        continue;
      }
      let nearest = reach;
      let best: [number, number] | null = null;
      for (let j = cj - n; j <= cj + n; j++)
        for (let i = ci - n; i <= ci + n; i++) {
          const key = (j + 4096) * 8192 + i + 4096;
          if (used.has(key) || bare.has(key)) continue;
          const d = off(i, j);
          if (d < nearest) [nearest, best] = [d, [i, j]];
        }
      if (!best) break;
      const [i, j] = best;
      const patch = free.pop() ?? this.patch();
      this.job = { i, j, k: 0, n: 0, lo: Infinity, hi: -Infinity, patch };
    }
    for (const p of used.values()) {
      p.mesh.visible = frustum.intersectsSphere(p.sphere);
      const near = Math.max(0, p.sphere.center.distanceTo(eye) - p.sphere.radius);
      p.geometry.instanceCount = Math.min(p.count, Math.ceil(COUNT * dense(near / reach)));
    }
  }

  /** Goes on with the square in hand until it is done, or the time is up. */
  private sow(until: number): void {
    const job = this.job!;
    const { i, j, patch: p } = job;
    const key = (j + 4096) * 8192 + i + 4096;
    const [x0, z0] = [i * SIDE, j * SIDE];
    const [spot, tint] = [p.spot.array as Float32Array, p.tint.array as Float32Array];
    const c: [number, number, number] = [0, 0, 0];
    let { k, n, lo, hi } = job;
    for (; k < COUNT * this.share; k++) {
      if (k % 32 === 31 && performance.now() > until) {
        Object.assign(job, { k, n, lo, hi });
        return;
      }
      const x = x0 + hash2(i, j, 100 + k * 2) * SIDE;
      const z = z0 + hash2(i, j, 101 + k * 2) * SIDE;
      const tall = this.soil.green(x, z, c);
      if (!tall) continue;
      const y = this.soil.height(x, z);
      if (Number.isNaN(y)) continue;
      [lo, hi] = [Math.min(lo, y), Math.max(hi, y)];
      spot.set([x - x0, y, z - z0, tall * (0.65 + 0.7 * hash2(k, i, j))], n * 4);
      tint.set(c, n * 3);
      n++;
    }
    this.job = null;
    if (!n) {
      this.bare.add(key);
      this.free.push(p);
      return;
    }
    p.key = key;
    [p.x, p.z] = [x0, z0];
    p.spot.needsUpdate = p.tint.needsUpdate = true;
    p.count = n;
    p.mesh.position.set(x0, 0, z0);
    p.mesh.updateMatrixWorld(true);
    p.sphere.center.set(x0 + SIDE / 2, (lo + hi) / 2, z0 + SIDE / 2);
    p.sphere.radius = SIDE * 0.75 + (hi - lo) / 2;
    this.used.set(key, p);
  }

  private patch(): Patch {
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(this.shape.getIndex());
    geometry.setAttribute('position', this.shape.getAttribute('position'));
    const spot = new InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(DynamicDrawUsage);
    const tint = new InstancedBufferAttribute(new Float32Array(COUNT * 3), 3).setUsage(DynamicDrawUsage);
    geometry.setAttribute('aSpot', spot as InstancedBufferAttribute);
    geometry.setAttribute('aTint', tint as InstancedBufferAttribute);
    const mesh = new Mesh(geometry, this.material);
    mesh.visible = mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    // Its place is written straight into its matrix.
    mesh.updateMatrixWorld = () => {
      mesh.matrix.makeTranslation(mesh.position);
      mesh.matrixWorld.copy(mesh.matrix);
    };
    return {
      key: 0,
      x: 0,
      z: 0,
      mesh,
      geometry,
      spot,
      tint,
      sphere: new Sphere(new Vector3(), 1),
      count: 0,
    } as Patch;
  }
}

function grassMaterial(turf: Turf): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ side: DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uTime: shared.uTime,
      uWind: shared.uWind,
      uShade: AIR.uShade,
      uSnow: AIR.uSnow,
      uReach: turf.uReach,
      uCar: turf.uCar,
      uSunDir: { value: LIGHT.sunDir },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        attribute vec4 aSpot;
        attribute vec3 aTint;
        uniform float uTime;
        uniform float uWind;
        uniform float uReach;
        uniform float uSnow;
        uniform vec4 uCar;
        varying vec3 vTint;
        varying float vTip;
        ${NOISE_GLSL}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        vec2 plant = modelMatrix[3].xz + aSpot.xz;
        float luck = hash12(plant * 7.0);
        vec3 objectNormal = normalize(vec3((luck - 0.5) * 0.7, 1.0, (fract(luck * 7.0) - 0.5) * 0.7));`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        float away = distance(vec3(plant.x, aSpot.y, plant.y), cameraPosition);
        float grow = aSpot.w * (1.0 - smoothstep(uReach * 0.55, uReach, away + luck * uReach * 0.2));
        // Fewer of them further off.
        grow *= smoothstep(0.0, 0.1, clamp(1.12 - 1.5 * away / uReach, 0.22, 1.0) - float(gl_InstanceID) / ${COUNT.toFixed(1)});
        // Under snow, but for a stalk here and there.
        grow *= 1.0 - uSnow * step(fract(luck * 29.0), 0.96);
        float turn = luck * 43.0;
        vec3 transformed = position;
        transformed.xz = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * transformed.xz;
        // Blades get wider where they are far off, or they would flicker.
        transformed.xz *= 0.085 + aSpot.w * 0.36 + away * 0.004;
        transformed.y *= grow;
        float gust = sin(dot(plant, vec2(0.35, 0.21)) - uTime * 2.1) + 0.5 * sin(dot(plant, vec2(-0.7, 0.5)) - uTime * 3.4);
        transformed.xz += vec2(0.16, 0.09) * (0.4 + gust * 0.6) * uWind * position.y * position.y * grow;
        vec2 rel = plant - uCar.xy;
        vec2 local = vec2(dot(rel, uCar.zw), dot(rel, vec2(-uCar.w, uCar.z)));
        float press = (1.0 - smoothstep(1.9, 2.6, abs(local.x))) * (1.0 - smoothstep(0.7, 1.2, abs(local.y)));
        transformed.y *= 1.0 - 0.9 * press;
        transformed += vec3(aSpot.x, aSpot.y - 0.012, aSpot.z);
        vTip = position.y;
        vTint = aTint * vec3(0.92, 1.04, 0.86) * mix(0.55, 1.5, position.y) * (0.78 + 0.44 * luck) * cloudShade(plant, uTime);
        // Some of it is always dry.
        vTint = mix(vTint, vTint * vec3(1.5, 1.22, 0.9), step(0.86, fract(luck * 13.0)));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vTint;\nvarying float vTip;\nuniform vec3 uSunDir;\nuniform vec3 uDay;',
      )
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vTint;')
      .replace('#include <normal_fragment_begin>', UNFLIPPED_NORMALS)
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
        float through = max(-dot(normalize(vViewPosition), (viewMatrix * vec4(uSunDir, 0.0)).xyz), 0.0);
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.2, 1.1, 0.5) * uDay * through * through * vTip * 0.6;`,
      )
      // See the shade of corners in Pipeline.
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 2.0;');
  };
  material.customProgramCacheKey = () => 'turf';
  return openAir(material, { snow: 0.7 });
}
