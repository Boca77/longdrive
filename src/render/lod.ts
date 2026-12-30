import {
  BufferAttribute,
  type BufferGeometry,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
} from 'three';
import { Stored } from './attic';
import { around, bake, type Baked, dress, type Layer, type Look } from './bake';
import { surfaceMaterial } from './materials';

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
  parts: { object: Object3D; range: Range; stored?: Stored }[];
}

/** Where in an index the corners of something with a name are. */
interface Piece {
  index: BufferAttribute;
  from: number;
  count: number;
}

/** Metres past which even simple versions are left out: hills and haze hide most of them. */
export const HORIZON = { value: Infinity };

const ROAD = { snow: 0.45, sheen: true, packed: true } as const;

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

/** Metres from a point to the edge of a square, 0 inside it. */
const away = (b: { x: number; z: number; half: number }, x: number, z: number): number =>
  Math.hypot(Math.max(0, Math.abs(b.x - x) - b.half), Math.max(0, Math.abs(b.z - z) - b.half));

/** Static things grouped by map square, with detailed and simple versions swapped by distance. */
export class DetailGroup {
  readonly group = new Group();
  private readonly blocks = new Map<string, Block>();
  private readonly paints = new Map<string, Material>();
  private last = { x: Infinity, z: Infinity };
  private readonly pieces = new Map<string, Piece[]>();
  /** What has been taken away, some of it maybe before it was even delivered, and the corners it had. */
  private readonly taken = new Map<
    string,
    { index: BufferAttribute; from: number; corners: Uint16Array }[]
  >();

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

  private put(x: number, z: number, size: number, outer: number, object: Mesh, range: Range): void {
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
    // What shows only from close by is put away until then.
    const stored =
      range === 'near' || range === 'mid'
        ? new Stored(object.geometry, () => (this.last.x = Infinity))
        : undefined;
    block.parts.push({ object, range, stored });
    block.group.add(object);
  }

  /** Takes away everything marked with a name. */
  take(name: string): void {
    if (this.taken.has(name)) return;
    this.taken.set(name, []);
    for (const piece of this.pieces.get(name) ?? []) this.empty(name, piece);
  }

  private empty(name: string, { index, from, count }: Piece): void {
    this.taken
      .get(name)!
      .push({ index, from, corners: index.array.slice(from, from + count) as Uint16Array });
    index.array.fill(0, from, from + count);
    index.addUpdateRange(from, count);
    index.needsUpdate = true;
  }

  /** Puts back all that was taken away. */
  restore(): void {
    for (const { index, from, corners } of [...this.taken.values()].flat()) {
      index.array.set(corners, from);
      index.addUpdateRange(from, corners.length);
      index.needsUpdate = true;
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

  /** Each kind of paint once, however many deliveries it comes in. */
  private paint({ mottle = 0.05, road, unlit }: Look): Material {
    const key = `${mottle}-${road}-${unlit}`;
    let paint = this.paints.get(key);
    if (!paint) {
      paint = unlit
        ? new MeshBasicMaterial({ vertexColors: true })
        : surfaceMaterial({ mottle, ...(road && ROAD) });
      this.paints.set(key, paint);
    }
    return paint;
  }

  /** Adds layers of static, vertex-coloured geometry. See `bake`. */
  addLayers(layers: readonly Layer[]): void {
    this.add(bake(layers));
  }

  /** Adds layers that have been worked out already, maybe on another thread. */
  add({ layers, simple, size, road }: Baked): void {
    for (const layer of layers) {
      const paint = this.paint(layer);
      for (const { x, z, geometry: bare } of layer.slabs) {
        const geometry = dress(bare);
        this.put(x, z, layer.size, size, this.mesh(geometry, paint, layer.casts), layer.range);
        for (const [name, [from, count]] of bare.pieces ?? []) {
          const list = this.pieces.get(name) ?? [];
          const piece = { index: geometry.index!, from, count };
          list.push(piece);
          this.pieces.set(name, list);
          if (this.taken.has(name)) this.empty(name, piece);
        }
      }
    }
    const plain = this.paint({ road });
    for (const { x, z, geometry } of simple) {
      this.put(x, z, size, size, this.mesh(dress(geometry), plain, false), 'simple');
    }
    this.last.x = Infinity;
  }

  update(x: number, z: number): void {
    if (Math.hypot(x - this.last.x, z - this.last.z) < 1.5) return;
    this.last = { x, z };
    for (const b of this.blocks.values()) {
      const d = away(b, x, z);
      let near = d < this.distance;
      for (const { range, stored } of b.parts) {
        if (!stored) continue;
        stored.keep(d - (range === 'near' ? this.distance : this.reach));
        // Until all of it is there, what stands in for it stays.
        if (range === 'near' && !stored.usable) near = false;
      }
      const outer = away(b.outer, x, z);
      const simple = outer >= this.simpleFrom;
      const beyond = outer > HORIZON.value * this.far;
      const casting = d < this.shadowReach;
      let any = false;
      for (const { object, range, stored } of b.parts) {
        object.castShadow = casting && object.userData.casts === true;
        object.visible =
          range === 'near'
            ? near
            : range === 'mid'
              ? d < this.reach && stored!.usable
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
