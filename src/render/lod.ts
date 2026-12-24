import { BufferAttribute, type BufferGeometry, Group, type Material, Mesh, type Object3D } from 'three';
import type { ChunkedBuilder } from './geo';
import { surfaceMaterial } from './materials';
import { simplify } from './simplify';

/**
 * When a layer shows. `near` within `distance`, `mid` within `reach`, `beyond` from `distance` up to
 * `simpleFrom`, `full` anywhere up to `simpleFrom`, and `simple` past that.
 */
export type Range = 'near' | 'mid' | 'beyond' | 'full' | 'simple';

interface Block {
  x: number;
  z: number;
  half: number;
  /** The square that is simplified as one, this one or a larger one around it. */
  outer: { x: number; z: number; half: number };
  group: Group;
  parts: { object: Object3D; range: Range }[];
}

/** Metres past which even simple versions are left out: hills and haze hide most of them. */
export const HORIZON = { value: Infinity };

const ROAD = { snow: 0.45, sheen: true } as const;

/** Lets go of a geometry's numbers once the graphics card has its own copy. For what never changes. */
export function handOver(geometry: BufferGeometry): BufferGeometry {
  const drop = function (this: { array: unknown }): void {
    this.array = null;
  };
  // What can lose pieces has to be able to say which corners are left.
  const index = geometry.userData['pieces'] ? null : geometry.index;
  for (const a of [index, ...Object.values(geometry.attributes)]) {
    if (a instanceof BufferAttribute) a.onUpload(drop);
  }
  return geometry;
}

const still = (): void => undefined;

/** The map square of a size that a point lies in. */
const around = (x: number, z: number, size: number): { x: number; z: number; half: number } => ({
  x: (Math.floor(x / size) + 0.5) * size,
  z: (Math.floor(z / size) + 0.5) * size,
  half: size / 2,
});

/** Metres from a point to the edge of a square, 0 inside it. */
const away = (b: { x: number; z: number; half: number }, x: number, z: number): number =>
  Math.hypot(Math.max(0, Math.abs(b.x - x) - b.half), Math.max(0, Math.abs(b.z - z) - b.half));

/** Static things grouped by map square, with detailed and simple versions swapped by distance. */
export class DetailGroup {
  readonly group = new Group();
  private readonly blocks = new Map<string, Block>();
  private last = { x: Infinity, z: Infinity };
  private readonly pieces = new Map<string, { index: BufferAttribute; from: number; count: number }[]>();
  /** What has been taken away, and the corners it had. */
  private readonly taken = new Map<string, Uint16Array[]>();

  constructor(
    /** How far fine detail carries, in metres from the edge of a map square. */
    private distance: number,
    /** How far small things are drawn at all. */
    private reach: number,
    /** Where everything gives way to its simplified version. */
    private simpleFrom = Infinity,
    /** How far things cast shadows. */
    private shadowReach = reach,
    /** Share of the horizon up to which it is drawn; long things show from farther away. */
    private readonly far = 1,
  ) {}

  set(distance: number, reach: number, simpleFrom: number, shadowReach: number): void {
    Object.assign(this, { distance, reach, simpleFrom, shadowReach });
    this.last.x = Infinity;
  }

  private add(x: number, z: number, size: number, outer: number, object: Object3D, range: Range): void {
    const key = `${x},${z},${size},${outer}`;
    let block = this.blocks.get(key);
    if (!block) {
      // Hidden squares are hidden as a whole, so the renderer need not look at what is in them.
      const group = new Group();
      group.matrixAutoUpdate = false;
      group.updateMatrixWorld = still;
      block = { x, z, half: size / 2, outer: around(x, z, outer), group, parts: [] };
      this.blocks.set(key, block);
      this.group.add(group);
    }
    block.parts.push({ object, range });
    block.group.add(object);
  }

  /** Takes away everything marked with a name. */
  take(name: string): void {
    const places = this.pieces.get(name);
    if (!places || this.taken.has(name)) return;
    this.taken.set(
      name,
      places.map(({ index, from, count }) => {
        const corners = index.array.slice(from, from + count) as Uint16Array;
        index.array.fill(0, from, from + count);
        index.addUpdateRange(from, count);
        index.needsUpdate = true;
        return corners;
      }),
    );
  }

  /** Puts back all that was taken away. */
  restore(): void {
    for (const [name, corners] of this.taken) {
      for (const [i, { index, from, count }] of this.pieces.get(name)!.entries()) {
        index.array.set(corners[i]!, from);
        index.addUpdateRange(from, count);
        index.needsUpdate = true;
      }
    }
    this.taken.clear();
  }

  private mesh(geometry: BufferGeometry, material: Material, casts: boolean): Mesh {
    const mesh = new Mesh(handOver(geometry), material);
    mesh.castShadow = mesh.userData.casts = casts;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }

  /**
   * Adds layers of static, vertex-coloured geometry. Those with a `cell` also go into the simplified
   * version, with detail finer than that many metres lost. The first has the largest map squares,
   * which the others have to fit into.
   */
  addLayers(
    layers: readonly {
      chunks: ChunkedBuilder;
      range: Range;
      casts: boolean;
      mottle?: number;
      /** Roads: they mirror the sky when wet, and snow does not settle on all of them. */
      road?: boolean;
      cell?: number;
      material?: Material;
    }[],
  ): void {
    const simple = new Map<
      string,
      { x: number; z: number; parts: { geometry: BufferGeometry; cell: number }[] }
    >();
    const size = layers[0]!.chunks.size;
    for (const { chunks, range, casts, mottle = 0.05, road, cell, material } of layers) {
      const paint = material ?? surfaceMaterial({ mottle, ...(road && ROAD) });
      for (const { x, z, geometry } of chunks.buildPlaced()) {
        this.add(x, z, chunks.size, size, this.mesh(geometry, paint, casts), range);
        const marked = geometry.userData['pieces'] as Map<string, [number, number]> | undefined;
        for (const [name, [from, count]] of marked ?? []) {
          const list = this.pieces.get(name) ?? [];
          list.push({ index: geometry.index!, from, count });
          this.pieces.set(name, list);
        }
        if (!cell) continue;
        const whole = around(x, z, size);
        const key = `${whole.x},${whole.z}`;
        const entry = simple.get(key) ?? { x: whole.x, z: whole.z, parts: [] };
        entry.parts.push({ geometry, cell });
        simple.set(key, entry);
      }
    }
    const plain = surfaceMaterial({ mottle: 0.05, ...(layers.some((l) => l.road) && ROAD) });
    for (const { x, z, parts } of simple.values()) {
      const geometry = simplify(parts);
      if (geometry.getIndex()!.count) this.add(x, z, size, size, this.mesh(geometry, plain, false), 'simple');
    }
  }

  update(x: number, z: number): void {
    if (Math.hypot(x - this.last.x, z - this.last.z) < 1.5) return;
    this.last = { x, z };
    for (const b of this.blocks.values()) {
      const d = away(b, x, z);
      const near = d < this.distance;
      const outer = away(b.outer, x, z);
      const simple = outer >= this.simpleFrom;
      const beyond = outer > HORIZON.value * this.far;
      const casting = d < this.shadowReach;
      let any = false;
      for (const { object, range } of b.parts) {
        object.castShadow = casting && object.userData.casts === true;
        object.visible =
          range === 'near'
            ? near
            : range === 'mid'
              ? d < this.reach
              : range === 'simple'
                ? simple && !beyond
                : range === 'full'
                  ? !simple
                  : !near && !simple;
        any ||= object.visible;
      }
      b.group.visible = any;
    }
  }
}
