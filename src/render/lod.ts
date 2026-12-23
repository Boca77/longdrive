import {
  type BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  type Material,
  type Matrix4,
  Mesh,
  type Object3D,
} from 'three';
import type { ChunkedBuilder } from './geo';
import { surfaceMaterial } from './materials';

/**
 * When a layer shows: `near` within `distance`, `mid` within `reach`, `far` between the two,
 * `beyond` anywhere past `distance`.
 */
export type Range = 'near' | 'mid' | 'far' | 'beyond' | 'always';

interface Block {
  x: number;
  z: number;
  half: number;
  parts: Part[];
}

interface Part {
  object: Object3D;
  range: Range;
}

/** Things grouped by map square, with a detailed and a simple version swapped by distance. */
export class DetailGroup {
  readonly group = new Group();
  private readonly blocks: Block[] = [];

  constructor(
    private readonly size: number,
    /** How far fine detail carries, in metres from the edge of a map square. */
    public distance: number,
    /** How far small things are drawn at all. */
    public reach: number,
    /** How far they cast shadows. */
    public shadowReach = reach,
  ) {}

  add(x: number, z: number, parts: Part[], size = this.size): void {
    this.blocks.push({ x, z, half: size / 2, parts });
    for (const p of parts) this.group.add(p.object);
  }

  /** Adds a whole layer of static, vertex-coloured geometry. */
  addLayer(chunks: ChunkedBuilder, range: Range, casts: boolean, mottle = 0.05): void {
    const material = surfaceMaterial({ mottle });
    for (const { x, z, geometry } of chunks.buildPlaced()) {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = mesh.userData.casts = casts;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      if (range === 'always') this.group.add(mesh);
      else this.add(x, z, [{ object: mesh, range }], chunks.size);
    }
  }

  /** Spreads copies of a model over the map, sharing its material. */
  addInstances(
    items: readonly { matrix: Matrix4; color?: number }[],
    near: BufferGeometry,
    far: BufferGeometry,
    material: Material,
  ): void {
    const squares = new Map<string, { matrix: Matrix4; color?: number }[]>();
    const cell = (v: number): number => Math.floor(v / this.size);
    for (const item of items) {
      const e = item.matrix.elements;
      const key = `${cell(e[12])},${cell(e[14])}`;
      const list = squares.get(key);
      if (list) list.push(item);
      else squares.set(key, [item]);
    }
    const color = new Color();
    for (const [key, list] of squares) {
      const make = (geometry: BufferGeometry): InstancedMesh => {
        const mesh = new InstancedMesh(geometry, material, list.length);
        list.forEach((item, i) => {
          mesh.setMatrixAt(i, item.matrix);
          if (item.color !== undefined) mesh.setColorAt(i, color.setHex(item.color));
        });
        mesh.castShadow = mesh.receiveShadow = mesh.userData.casts = true;
        mesh.computeBoundingSphere();
        return mesh;
      };
      const [cx, cz] = key.split(',').map(Number) as [number, number];
      const x = (cx + 0.5) * this.size;
      const z = (cz + 0.5) * this.size;
      this.add(x, z, [
        { object: make(near), range: 'near' },
        { object: make(far), range: 'far' },
      ]);
    }
  }

  update(x: number, z: number): void {
    for (const b of this.blocks) {
      const dx = Math.max(0, Math.abs(b.x - x) - b.half);
      const dz = Math.max(0, Math.abs(b.z - z) - b.half);
      const d = Math.hypot(dx, dz);
      const near = d < this.distance;
      const mid = d < this.reach;
      const casting = d < this.shadowReach;
      for (const { object, range } of b.parts) {
        object.castShadow = casting && object.userData.casts === true;
        object.visible =
          range === 'near' ? near : range === 'mid' ? mid : range === 'far' ? !near && mid : !near;
      }
    }
  }
}
