/**
 * Great numbers of the same few models, coming and going with the squares of the city they stand in.
 * Drawn like those of `InstanceField`: what is in view is gathered into one buffer for each model.
 */
import {
  type BufferGeometry,
  DynamicDrawUsage,
  Frustum,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  Matrix4,
  type PerspectiveCamera,
  Quaternion,
  Vector3,
} from 'three';
import { type Shade, shadesOf } from '../render/field';
import { LIGHT } from '../render/light';
import type { Batch } from './plant';

type Any = Batch['kind'];

export interface CrowdLevel {
  /** Drawn together. Only the first casts a shadow, and only the first is coloured. */
  models: readonly { geometry: BufferGeometry; material: Material; plain?: boolean }[];
  casts: boolean;
  /** See `Level.shade`. */
  shade?: Shade;
}

interface Shown {
  meshes: InstancedMesh[];
  casts: boolean;
  view: number;
  all: number;
  room: number;
}

interface Kind {
  limits: readonly number[];
  shadow: number;
  share: number;
  tinted: boolean;
  levels: Shown[];
  source: readonly CrowdLevel[];
  batches: Map<number, Batch>;
}

/** Some copies out of a batch: from which on, how many, and how far off. */
type Lot = [Batch, number, number, number];

const SPARSE = 260;
/** How far a shadow reaches from the foot of what casts it, for the tallest trees. */
const THROW = 20;

export class Crowd {
  readonly group = new Group();
  private readonly kinds = new Map<Any, Kind>();
  private stale = true;
  private readonly eye = new Vector3(Infinity, 0, 0);
  private readonly aim = new Quaternion();
  private zoom = 0;
  private aspect = 0;
  private readonly frustum = new Frustum();
  private readonly projection = new Matrix4();
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();
  private readonly undo: (() => void)[] = [];

  constructor() {
    this.group.updateMatrixWorld = () => undefined;
  }

  define(kind: Any, source: readonly CrowdLevel[], tinted: boolean): void {
    // It may have been waited for.
    const old = this.kinds.get(kind);
    for (const l of old?.levels ?? [])
      for (const m of l.meshes) {
        this.group.remove(m);
        m.dispose();
      }
    this.kinds.set(kind, {
      limits: source.map(() => 0),
      shadow: 0,
      share: 1,
      tinted,
      source,
      levels: source.map(({ casts }) => ({ meshes: [], casts, view: 0, all: 0, room: 0 })),
      batches: old?.batches ?? new Map(),
    });
    this.stale = true;
  }

  setLimits(kind: Any, limits: readonly number[], shadow: number, share = 1): void {
    Object.assign(this.kinds.get(kind)!, { limits, shadow, share });
    this.stale = true;
  }

  put(square: number, batches: readonly Batch[]): void {
    for (const b of batches) this.kinds.get(b.kind)?.batches.set(square, b);
    this.stale = true;
  }

  /** How far the nearest of a kind is from a place, on the ground. */
  nearest(kind: Any, x: number, z: number): number {
    let least = Infinity;
    for (const { cells: c } of this.kinds.get(kind)?.batches.values() ?? [])
      for (let o = 0; o < c.length; o += 6) least = Math.min(least, Math.hypot(x - c[o]!, z - c[o + 2]!));
    return least;
  }

  drop(square: number): void {
    for (const k of this.kinds.values()) k.batches.delete(square);
    this.stale = true;
  }

  /** Takes one out of its place, and returns a copy of its own that stands at the origin. */
  take(square: number, kind: Any, i: number): Group {
    const out = new Group();
    const k = this.kinds.get(kind);
    const b = k?.batches.get(square);
    if (!k || !b) return out;
    const was = b.matrices.slice(i * 16, i * 16 + 16);
    const own = new Matrix4().fromArray(was).setPosition(0, 0, 0);
    b.matrices.fill(0, i * 16, i * 16 + 12);
    this.stale = true;
    this.undo.push(() => b.matrices.set(was, i * 16));
    for (const { geometry, material, plain } of k.source[0]!.models) {
      const mesh = new InstancedMesh(geometry, material, 1);
      mesh.setMatrixAt(0, own);
      if (b.colors) {
        mesh.instanceColor = new InstancedBufferAttribute(
          plain ? new Float32Array([1, 1, 1]) : b.colors.slice(i * 3, i * 3 + 3),
          3,
        );
      }
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      out.add(mesh);
    }
    return out;
  }

  /** Puts everything taken back in its place. */
  restore(): void {
    if (this.undo.length) this.stale = true;
    for (const put of this.undo) put();
    this.undo.length = 0;
  }

  update(camera: PerspectiveCamera): void {
    camera.matrixWorld.decompose(this.at, this.turn, _scale);
    if (
      !this.stale &&
      this.at.distanceToSquared(this.eye) < 9 &&
      this.turn.angleTo(this.aim) < 0.05 &&
      camera.fov < this.zoom + 2 &&
      camera.aspect === this.aspect
    )
      return;
    this.stale = false;
    this.eye.copy(this.at);
    this.aim.copy(this.turn);
    this.zoom = camera.fov;
    this.aspect = camera.aspect;
    this.frustum.setFromProjectionMatrix(
      this.projection.copy(camera.matrixWorld).invert().premultiply(camera.projectionMatrix),
    );
    for (const k of this.kinds.values()) this.gather(k);
  }

  /** Makes room for so many copies, and half as many again. */
  private enlarge(k: Kind, level: number, count: number): void {
    const l = k.levels[level]!;
    const room = (l.room = Math.ceil(count * 1.5) + 32);
    for (const m of l.meshes) {
      this.group.remove(m);
      m.dispose();
    }
    const places = new InstancedBufferAttribute(new Float32Array(room * 16), 16);
    places.setUsage(DynamicDrawUsage);
    const tints = k.tinted ? new InstancedBufferAttribute(new Float32Array(room * 3), 3) : null;
    tints?.setUsage(DynamicDrawUsage);
    const { models, shade } = k.source[level]!;
    l.meshes = models.map(({ geometry, material, plain }, i) => {
      const mesh = new InstancedMesh(geometry, material, 0);
      mesh.instanceMatrix = places;
      if (!plain) mesh.instanceColor = tints;
      mesh.frustumCulled = mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      mesh.renderOrder = level * 0.1;
      mesh.castShadow = l.casts && i === 0 && !shade;
      // What is out of view but throws its shadow into it comes last in the buffer.
      mesh.onBeforeRender = () => (mesh.count = l.view);
      mesh.onBeforeShadow = () => (mesh.count = l.all);
      this.group.add(mesh);
      return mesh;
    });
    if (l.casts && shade) {
      const shades = shadesOf(shade, models[0]!.material, places, tints, level, () => l.all);
      this.group.add(...shades);
      l.meshes.push(...shades);
    }
  }

  private gather(k: Kind): void {
    const { eye } = this;
    const { limits, levels, shadow, share } = k;
    const seen: Lot[][] = levels.map(() => []);
    const aside: Lot[][] = levels.map(() => []);
    const far = Math.max(0, ...limits.slice(0, levels.length));
    for (const b of k.batches.values()) {
      const c = b.cells;
      for (let o = 0; o < c.length; o += 6) {
        const x = c[o]!;
        const z = c[o + 2]!;
        const r = c[o + 3]!;
        const dx = x - eye.x;
        const dz = z - eye.z;
        // Most are too far away to be measured exactly.
        if (dx * dx + dz * dz >= (far + r) * (far + r)) continue;
        const y = c[o + 1]!;
        const d = Math.sqrt(dx * dx + dz * dz);
        const near = Math.max(0, d - r);
        let i = 0;
        while (i < levels.length && near >= limits[i]!) i++;
        if (i === levels.length) continue;
        const count = c[o + 5]!;
        if (this.sees(x, y, z, r + 4 + d * 0.06))
          seen[i]!.push([b, c[o + 4]!, d > SPARSE ? Math.ceil(count * share) : count, d]);
        else if (levels[i]!.casts && near < shadow) {
          const { sunDir } = LIGHT;
          if (this.sees(x - sunDir.x * THROW * 0.5, y, z - sunDir.z * THROW * 0.5, r + 4 + THROW * 0.5))
            aside[i]!.push([b, c[o + 4]!, count, d]);
        }
      }
    }
    // The nearest first, so that whatever they hide need not be painted.
    for (const list of seen) list.sort((a, b) => a[3] - b[3]);
    levels.forEach((l, i) => {
      const count = (list: Lot[]): number => list.reduce((n, [, , m]) => n + m, 0);
      l.view = count(seen[i]!);
      l.all = l.view + count(aside[i]!);
      if (l.all > l.room) this.enlarge(k, i, l.all);
      for (const m of l.meshes) {
        m.visible = l.all > 0;
        m.count = l.all;
      }
      if (!l.all) return;
      const places = l.meshes[0]!.instanceMatrix;
      const tints = l.meshes[0]!.instanceColor;
      let at = 0;
      for (const [b, from, n] of [...seen[i]!, ...aside[i]!]) {
        places.array.set(b.matrices.subarray(from * 16, (from + n) * 16), at * 16);
        if (tints && b.colors) tints.array.set(b.colors.subarray(from * 3, (from + n) * 3), at * 3);
        at += n;
      }
      places.clearUpdateRanges();
      places.addUpdateRange(0, l.all * 16);
      places.needsUpdate = true;
      if (tints) {
        tints.clearUpdateRanges();
        tints.addUpdateRange(0, l.all * 3);
        tints.needsUpdate = true;
      }
    });
  }

  private sees(x: number, y: number, z: number, r: number): boolean {
    const { planes } = this.frustum;
    for (let i = 0; i < planes.length; i++) {
      const { normal, constant } = planes[i]!;
      if (normal.x * x + normal.y * y + normal.z * z + constant < -r) return false;
    }
    return true;
  }
}

const _scale = new Vector3();
