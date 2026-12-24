/**
 * The heavy half of making static things: from filled builders to bare arrays.
 *
 * Nothing in here needs the graphics card or the page, so it can be done on any thread, and what
 * comes out can be handed from one to another. `DetailGroup` turns it into something to draw.
 */
import { Box3, BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three';
import type { ChunkedBuilder } from './geo';
import type { Range } from './lod';
import { simplify } from './simplify';

type Numbers = Float32Array | Int8Array | Uint8Array | Uint16Array | Uint32Array;

/** A geometry as nothing but arrays. */
export interface Bare {
  attributes: { name: string; array: Numbers; size: number; normalized: boolean }[];
  index: Numbers | null;
  box: number[] | null;
  sphere: number[] | null;
  /** See `GeoBuilder.mark`. */
  pieces?: Map<string, [number, number]>;
}

export function strip(g: BufferGeometry): Bare {
  const { boundingBox: b, boundingSphere: s } = g;
  return {
    attributes: Object.entries(g.attributes).map(([name, a]) => ({
      name,
      array: a.array as Numbers,
      size: a.itemSize,
      normalized: a.normalized,
    })),
    index: (g.index?.array as Numbers | undefined) ?? null,
    box: b && [...b.min.toArray(), ...b.max.toArray()],
    sphere: s && [...s.center.toArray(), s.radius],
    pieces: g.userData['pieces'] as Map<string, [number, number]> | undefined,
  };
}

export function dress({ attributes, index, box, sphere, pieces }: Bare): BufferGeometry {
  const g = new BufferGeometry();
  for (const a of attributes) g.setAttribute(a.name, new BufferAttribute(a.array, a.size, a.normalized));
  if (index) g.setIndex(new BufferAttribute(index, 1));
  if (box) g.boundingBox = new Box3(new Vector3().fromArray(box), new Vector3().fromArray(box, 3));
  if (sphere) g.boundingSphere = new Sphere(new Vector3().fromArray(sphere), sphere[3]);
  if (pieces) g.userData['pieces'] = pieces;
  return g;
}

/** Several geometries of the same make, none with an index, as one. */
export function join(parts: readonly Bare[]): Bare {
  const attributes = parts[0]!.attributes.map((a, k) => {
    const all = parts.map((p) => p.attributes[k]!.array as Float32Array);
    const array = new Float32Array(all.reduce((n, l) => n + l.length, 0));
    let at = 0;
    for (const l of all) {
      array.set(l, at);
      at += l.length;
    }
    return { ...a, array };
  });
  return { attributes, index: null, box: null, sphere: null };
}

/**
 * A layer of static, vertex-coloured geometry. Those with a `cell` also go into the simplified
 * version, with detail finer than that many metres lost.
 */
export interface Layer extends Look {
  chunks: ChunkedBuilder;
  range: Range;
  casts: boolean;
  cell?: number;
}

/** What a layer is painted with. */
export interface Look {
  mottle?: number;
  /** Roads: they mirror the sky when wet, and snow does not settle on all of them. */
  road?: boolean;
  /** Lit by nothing but its own colours. */
  unlit?: boolean;
}

/** One map square of a layer. */
export interface Slab {
  x: number;
  z: number;
  geometry: Bare;
}

export interface Baked {
  layers: (Look & { size: number; range: Range; casts: boolean; slabs: Slab[] })[];
  /** What stands in for all of them from far away, by the squares of the first layer. */
  simple: Slab[];
  size: number;
  road: boolean;
}

/** The map square of a size that a point lies in. */
export const around = (x: number, z: number, size: number): { x: number; z: number; half: number } => ({
  x: (Math.floor(x / size) + 0.5) * size,
  z: (Math.floor(z / size) + 0.5) * size,
  half: size / 2,
});

/** The first layer has the largest map squares, which the others have to fit into. */
export function bake(layers: readonly Layer[]): Baked {
  const simple = new Map<
    string,
    { x: number; z: number; parts: { geometry: BufferGeometry; cell: number }[] }
  >();
  const { size } = layers[0]!.chunks;
  const baked = layers.map(({ chunks, cell, ...look }) => ({
    ...look,
    size: chunks.size,
    slabs: chunks.buildPlaced().map(({ x, z, geometry }) => {
      if (cell) {
        const whole = around(x, z, size);
        const key = `${whole.x},${whole.z}`;
        const entry = simple.get(key) ?? { x: whole.x, z: whole.z, parts: [] };
        entry.parts.push({ geometry, cell });
        simple.set(key, entry);
      }
      return { x, z, geometry: strip(geometry) };
    }),
  }));
  return {
    layers: baked,
    simple: [...simple.values()]
      .map(({ x, z, parts }) => ({ x, z, geometry: strip(simplify(parts)) }))
      .filter((s) => s.geometry.index!.length > 0),
    size,
    road: layers.some((l) => l.road),
  };
}
