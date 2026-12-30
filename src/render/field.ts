/**
 * Great numbers of the same few models, spread over the map.
 *
 * Every model has one draw call per level of detail, however many squares of the map are in view.
 * The copies in view are gathered into its buffer when the camera has moved or turned enough.
 */
import {
  type BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Frustum,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  Matrix4,
  MeshBasicMaterial,
  type PerspectiveCamera,
  Quaternion,
  Vector3,
} from 'three';
import { LIGHT } from './light';

export interface Copy {
  matrix: Matrix4;
  color?: number | Color;
}

export interface Level {
  /** Drawn together, all in the same places. Only the first casts a shadow. */
  models: readonly { geometry: BufferGeometry; material: Material }[];
  casts: boolean;
  /** Casts the shadow in place of the first, see {@link shadesOf}. */
  shade?: Shade;
}

/** Of the same outline as what throws the shadow, but far simpler: with its leaves close by, and solid further off. */
export interface Shade {
  near: BufferGeometry;
  far: BufferGeometry;
}

const SOLID = new MeshBasicMaterial({ side: DoubleSide });

/**
 * Copies that are there for the shadow pass alone, which draws a near stretch and then a far one. `count` says how
 * many throw a shadow. Those with `level` above nought are too far off for the near stretch.
 */
export function shadesOf(
  { near, far }: Shade,
  material: Material,
  places: InstancedBufferAttribute,
  tints: InstancedBufferAttribute | null,
  level: number,
  count: () => number,
): InstancedMesh[] {
  const throwing = (geometry: BufferGeometry, by: Material, stretch: number): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, by, 0);
    mesh.instanceMatrix = places;
    mesh.instanceColor = tints;
    mesh.frustumCulled = mesh.matrixAutoUpdate = false;
    mesh.castShadow = true;
    let [frame, pass] = [-1, 0];
    mesh.onBeforeRender = () => (mesh.count = 0);
    mesh.onBeforeShadow = (renderer) => {
      const now = renderer.info.render.frame;
      pass = now === frame ? pass + 1 : 0;
      frame = now;
      mesh.count = pass === stretch ? count() : 0;
    };
    return mesh;
  };
  const distant = throwing(far, SOLID, 1);
  return level > 0 ? [distant] : [throwing(near, material, 0), distant];
}

interface Cell {
  x: number;
  y: number;
  z: number;
  r: number;
  /** From the eye. */
  away: number;
  start: number;
  count: number;
}

interface Species {
  matrices: Float32Array;
  colors: Float32Array | null;
  cells: Cell[];
  levels: { meshes: InstancedMesh[]; casts: boolean; view: number; all: number }[];
}

const CELL = 32;
const SPARSE = 260;
/** How far a shadow reaches from the foot of what casts it, for the tallest trees. */
const THROW = 20;

/** Copies of one model, any of which can be taken out of its place. */
export interface Stock {
  /** Leaves its place empty, and returns a copy of its own that stands at the origin. */
  take(k: number): Group;
}

export class InstanceField {
  readonly group = new Group();
  shadowReach = 100;
  private limits: number[] = [];
  private share = 1;
  private readonly species: Species[] = [];
  /** Puts back what was taken. */
  private readonly undo: (() => void)[] = [];
  private stale = true;
  private readonly eye = new Vector3(Infinity, 0, 0);
  private readonly aim = new Quaternion();
  private zoom = 0;
  private aspect = 0;
  private readonly frustum = new Frustum();
  private readonly projection = new Matrix4();
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();

  constructor() {
    // Everything stays where it was put.
    this.group.updateMatrixWorld = () => undefined;
  }

  /** Puts everything taken back in its place. */
  restore(): void {
    if (this.undo.length) this.stale = true;
    for (const put of this.undo) put();
    this.undo.length = 0;
  }

  add(copies: readonly Copy[], levels: readonly Level[]): Stock {
    const slots = new Map<Copy, number>();
    const stock: Stock = { take: () => new Group() };
    if (!copies.length) return stock;
    const squares = new Map<string, Copy[]>();
    for (const c of copies) {
      const e = c.matrix.elements;
      const key = `${Math.floor(e[12] / CELL)},${Math.floor(e[14] / CELL)}`;
      const list = squares.get(key);
      if (list) list.push(c);
      else squares.set(key, [c]);
    }
    const n = copies.length;
    const matrices = new Float32Array(n * 16);
    const colors = copies.some((c) => c.color !== undefined) ? new Float32Array(n * 3).fill(1) : null;
    const cells: Cell[] = [];
    const color = new Color();
    const own = levels[0]!.models[0]!.geometry;
    if (!own.boundingSphere) own.computeBoundingSphere();
    const size = own.boundingSphere!.radius + own.boundingSphere!.center.length();
    let i = 0;
    for (const list of squares.values()) {
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      const start = i;
      let big = 0;
      for (const c of list) {
        const e = c.matrix.elements;
        matrices.set(e, i * 16);
        slots.set(c, i);
        if (colors && c.color !== undefined) color.set(c.color).toArray(colors, i * 3);
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k]!, e[12 + k]!);
          hi[k] = Math.max(hi[k]!, e[12 + k]!);
        }
        big = Math.max(big, c.matrix.getMaxScaleOnAxis());
        i++;
      }
      cells.push({
        x: (lo[0]! + hi[0]!) / 2,
        y: (lo[1]! + hi[1]!) / 2,
        z: (lo[2]! + hi[2]!) / 2,
        r: Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) / 2 + size * big,
        away: 0,
        start,
        count: list.length,
      });
    }
    this.species.push({
      matrices,
      colors,
      cells,
      levels: levels.map(({ models, casts, shade }, order) => {
        const level: Species['levels'][number] = { meshes: [], casts, view: 0, all: 0 };
        const places = new InstancedBufferAttribute(new Float32Array(n * 16), 16);
        places.setUsage(DynamicDrawUsage);
        const tints = colors && new InstancedBufferAttribute(new Float32Array(n * 3), 3);
        tints?.setUsage(DynamicDrawUsage);
        models.forEach(({ geometry, material }, k) => {
          const mesh = new InstancedMesh(geometry, material, 0);
          mesh.instanceMatrix = places;
          mesh.instanceColor = tints;
          mesh.frustumCulled = mesh.matrixAutoUpdate = false;
          mesh.receiveShadow = true;
          mesh.renderOrder = order * 0.1;
          mesh.castShadow = casts && k === 0 && !shade;
          mesh.visible = false;
          // What is out of view but throws its shadow into it comes last in the buffer.
          mesh.onBeforeRender = () => (mesh.count = level.view);
          mesh.onBeforeShadow = () => (mesh.count = level.all);
          this.group.add(mesh);
          level.meshes.push(mesh);
        });
        if (casts && shade) {
          for (const mesh of shadesOf(shade, models[0]!.material, places, tints, order, () => level.all)) {
            mesh.visible = false;
            this.group.add(mesh);
            level.meshes.push(mesh);
          }
        }
        return level;
      }),
    });
    stock.take = (k) => {
      const copy = copies[k]!;
      const at = slots.get(copy)! * 16;
      // Shrunk to nothing where it stood.
      matrices.fill(0, at, at + 12);
      this.stale = true;
      this.undo.push(() => matrices.set(copy.matrix.elements, at));
      const out = new Group();
      const own = copy.matrix.clone().setPosition(0, 0, 0);
      // Drawn like the others, so that the renderer has nothing new to prepare.
      for (const { geometry, material } of levels[0]!.models) {
        const mesh = new InstancedMesh(geometry, material, 1);
        mesh.setMatrixAt(0, own);
        if (colors) mesh.setColorAt(0, color.set(copy.color ?? 0xffffff));
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        out.add(mesh);
      }
      return out;
    };
    return stock;
  }

  /**
   * How far each level is drawn, nearest first. Past the last, nothing is. Beyond `SPARSE` metres
   * only a `share` of the copies are.
   */
  setLimits(limits: readonly number[], shadowReach: number, share = 1): void {
    this.share = share;
    this.limits = [...limits];
    this.shadowReach = shadowReach;
    this.stale = true;
  }

  update(camera: PerspectiveCamera): void {
    camera.matrixWorld.decompose(this.at, this.turn, _scale);
    if (
      !this.stale &&
      this.at.distanceToSquared(this.eye) < 9 &&
      this.turn.angleTo(this.aim) < 0.05 &&
      camera.fov < this.zoom + 2 &&
      camera.aspect === this.aspect
    ) {
      return;
    }
    this.stale = false;
    this.eye.copy(this.at);
    this.aim.copy(this.turn);
    this.zoom = camera.fov;
    this.aspect = camera.aspect;
    this.frustum.setFromProjectionMatrix(
      this.projection.copy(camera.matrixWorld).invert().premultiply(camera.projectionMatrix),
    );
    for (const s of this.species) this.gather(s);
  }

  /** Used over and over, so that no memory has to be found for it. */
  private readonly close: Cell[] = [];

  private gather(s: Species): void {
    const { limits, eye, shadowReach } = this;
    const { levels, matrices, colors, cells } = s;
    for (const l of levels) l.view = l.all = 0;
    const put = (c: Cell, l: Species['levels'][number], count = c.count): void => {
      const { instanceMatrix, instanceColor } = l.meshes[0]!;
      const from = c.start * 16;
      instanceMatrix.array.set(matrices.subarray(from, from + count * 16), l.all * 16);
      if (colors && instanceColor) {
        instanceColor.array.set(colors.subarray(c.start * 3, (c.start + count) * 3), l.all * 3);
      }
      l.all += count;
    };
    const levelOf = (c: Cell): number => {
      const d = Math.max(0, c.away - c.r);
      for (let i = 0; i < levels.length; i++) if (d < limits[i]!) return i;
      return -1;
    };
    const aside: Cell[] = [];
    // Most are too far away, and need neither be measured exactly nor sorted.
    const far = Math.max(0, ...limits.slice(0, levels.length));
    const { close } = this;
    close.length = 0;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]!;
      const dx = c.x - eye.x;
      const dz = c.z - eye.z;
      const square = dx * dx + dz * dz;
      if (square >= (far + c.r) * (far + c.r)) continue;
      c.away = Math.sqrt(square);
      close.push(c);
    }
    // The nearest first, so that whatever they hide need not be painted.
    close.sort((a, b) => a.away - b.away);
    for (const c of close) {
      const i = levelOf(c);
      if (i < 0) continue;
      const d = c.away;
      // A little more than the view, as this has to last until the next time.
      if (this.sees(c.x, c.y, c.z, c.r + 4 + d * 0.06)) {
        put(c, levels[i]!, d > SPARSE ? Math.ceil(c.count * this.share) : c.count);
        levels[i]!.view = levels[i]!.all;
      } else if (levels[i]!.casts && d - c.r < shadowReach) aside.push(c);
    }
    for (const c of aside) {
      const { sunDir } = LIGHT;
      const x = c.x - sunDir.x * THROW * 0.5;
      const z = c.z - sunDir.z * THROW * 0.5;
      if (this.sees(x, c.y, z, c.r + 4 + THROW * 0.5)) put(c, levels[levelOf(c)]!);
    }
    for (const l of levels) {
      const { instanceMatrix, instanceColor } = l.meshes[0]!;
      if (l.all) {
        for (const [a, size] of [
          [instanceMatrix, 16],
          [instanceColor, 3],
        ] as const) {
          if (!a) continue;
          a.clearUpdateRanges();
          a.addUpdateRange(0, l.all * size);
          a.needsUpdate = true;
        }
      }
      for (const m of l.meshes) {
        m.visible = l.all > 0;
        m.count = l.all;
      }
    }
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
