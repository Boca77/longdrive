/** Sorts the triangles of a large mesh by where they are, so that only those in view need to be drawn. */
import { BufferGeometry, Sphere, Vector3 } from 'three';
import { type Bare, strip } from './bake';

/** One stretch of the corners: where it begins, how many there are, and the ball round them. */
export interface Lot {
  from: number;
  count: number;
  ball: [number, number, number, number];
}

export interface Parcels {
  /** What there is in each place, and after all of those, what is too small to be seen from afar in each. */
  lots: Lot[];
  /** Where the small things begin. */
  small: number;
}

/** Square metres, and metres across, below which nothing is missed from a few hundred metres away. */
const LEAST = 0.6;
const THIN = 0.14;

/** The ball round a stretch of corners. */
export function ballOf(
  pos: ArrayLike<number>,
  index: ArrayLike<number>,
  from: number,
  count: number,
): Lot['ball'] {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = from; i < from + count; i++) {
    for (let a = 0, o = index[i]! * 3; a < 3; a++, o++) {
      const v = pos[o]!;
      if (v < lo[a]!) lo[a] = v;
      if (v > hi[a]!) hi[a] = v;
    }
  }
  const r = Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) / 2;
  return [(lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2, (lo[2]! + hi[2]!) / 2, r];
}

/** Which triangles belong to surfaces so small that they can be left out from afar. */
export function trifles(pos: ArrayLike<number>, index: ArrayLike<number>): Uint8Array {
  const points = pos.length / 3;
  const boss = new Uint32Array(points);
  for (let i = 0; i < points; i++) boss[i] = i;
  const find = (i: number): number => {
    while (boss[i] !== i) i = boss[i] = boss[boss[i]!]!;
    return i;
  };
  for (let t = 0; t < index.length; t += 3) {
    const a = find(index[t]!);
    boss[find(index[t + 1]!)] = a;
    boss[find(index[t + 2]!)] = a;
  }
  // Of each surface that hangs together: how much there is of it, and how long it is.
  const area = new Float32Array(points);
  const box = new Float32Array(points * 6);
  for (let i = 0; i < points; i++) for (let a = 0; a < 6; a++) box[i * 6 + a] = a < 3 ? Infinity : -Infinity;
  for (let t = 0; t < index.length; t += 3) {
    const [i, j, k] = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3];
    const [ux, uy, uz] = [pos[j]! - pos[i]!, pos[j + 1]! - pos[i + 1]!, pos[j + 2]! - pos[i + 2]!];
    const [vx, vy, vz] = [pos[k]! - pos[i]!, pos[k + 1]! - pos[i + 1]!, pos[k + 2]! - pos[i + 2]!];
    const b = find(index[t]!);
    area[b] = area[b]! + Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    for (const o of [i, j, k])
      for (let a = 0; a < 3; a++) {
        const v = pos[o + a]!;
        if (v < box[b * 6 + a]!) box[b * 6 + a] = v;
        if (v > box[b * 6 + 3 + a]!) box[b * 6 + 3 + a] = v;
      }
  }
  const out = new Uint8Array(index.length / 3);
  for (let t = 0; t < out.length; t++) {
    const b = find(index[t * 3]!);
    const o = b * 6;
    const long = Math.hypot(box[o + 3]! - box[o]!, box[o + 4]! - box[o + 1]!, box[o + 5]! - box[o + 2]!);
    out[t] = area[b]! < LEAST || area[b]! < long * THIN ? 1 : 0;
  }
  return out;
}

/**
 * Puts the corners of a mesh in order, by the number that `place` gives for the middle of each triangle, and
 * within that as they were. The mesh as a whole stays the same. Only the first `upto` corners are put in order, and
 * without `sift` small things stay with the others.
 */
export function parcel(
  bare: Bare,
  places: number,
  place: (x: number, z: number) => number,
  { upto = bare.index!.length, sift = true } = {},
): Parcels {
  const pos = bare.attributes.find((a) => a.name === 'position')!.array;
  const index = bare.index!.subarray(0, upto);
  const small = sift ? trifles(pos, index) : null;
  const key = new Uint16Array(index.length / 3);
  const sizes = new Uint32Array(places * 2);
  for (let t = 0; t < key.length; t++) {
    const [i, j, k] = [index[t * 3]! * 3, index[t * 3 + 1]! * 3, index[t * 3 + 2]! * 3];
    const at = place((pos[i]! + pos[j]! + pos[k]!) / 3, (pos[i + 2]! + pos[j + 2]! + pos[k + 2]!) / 3);
    key[t] = at + (small?.[t] ? places : 0);
    sizes[key[t]!] = sizes[key[t]!]! + 3;
  }
  const next = new Uint32Array(places * 2);
  for (let i = 1; i < next.length; i++) next[i] = next[i - 1]! + sizes[i - 1]!;
  const starts = next.slice();
  const old = index.slice();
  for (let t = 0; t < key.length; t++) {
    const to = next[key[t]!]!;
    index[to] = old[t * 3]!;
    index[to + 1] = old[t * 3 + 1]!;
    index[to + 2] = old[t * 3 + 2]!;
    next[key[t]!] = to + 3;
  }
  return {
    lots: Array.from(starts, (from, i) => ({
      from,
      count: sizes[i]!,
      ball: ballOf(pos, index, from, sizes[i]!),
    })),
    small: starts[places]!,
  };
}

/** One stretch of a geometry as another one, which shares all of its numbers. */
export function lotOf(whole: BufferGeometry, { from, count, ball: [x, y, z, r] }: Lot): BufferGeometry {
  const geometry = new BufferGeometry().setIndex(whole.index);
  for (const [name, a] of Object.entries(whole.attributes)) geometry.setAttribute(name, a);
  geometry.setDrawRange(from, count);
  geometry.boundingSphere = new Sphere(new Vector3(x, y, z), r);
  return geometry;
}

/** Cuts a geometry up by where its triangles are, see `parcel`. All of them are always there. */
export function cutUp(
  whole: BufferGeometry,
  places: number,
  place: (x: number, z: number) => number,
): BufferGeometry[] {
  return parcel(strip(whole), places, place, { sift: false })
    .lots.filter((l) => l.count)
    .map((l) => lotOf(whole, l));
}
