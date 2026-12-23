/** Makes distant versions of static geometry: far fewer triangles, same silhouette and colours. */
import { BufferAttribute, BufferGeometry } from 'three';

/** Open-addressing table from integer keys to running numbers. Many times faster than a Map here. */
class Ids {
  size = 0;
  private readonly mask: number;
  private readonly keys: Float64Array;
  private readonly ids: Int32Array;

  constructor(most: number) {
    let n = 16;
    while (n < most * 2) n *= 2;
    this.mask = n - 1;
    this.keys = new Float64Array(n);
    this.ids = new Int32Array(n).fill(-1);
  }

  of(key: number): number {
    let h = Math.imul((key % 4294967291) | 0, 0x9e3779b1);
    h = (h ^ (h >>> 15)) & this.mask;
    while (this.ids[h] !== -1) {
      if (this.keys[h] === key) return this.ids[h]!;
      h = (h + 1) & this.mask;
    }
    this.keys[h] = key;
    return (this.ids[h] = this.size++);
  }
}

/**
 * Merges everything into one mesh, pulling vertices within the same `cell` metres together and
 * dropping triangles that collapse. Vertices facing different ways stay apart, so walls keep
 * their edges. Normals and colours come out packed, as from `GeoBuilder.build`.
 */
export function simplify(parts: readonly { geometry: BufferGeometry; cell: number }[]): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  for (const { geometry, cell } of parts) {
    const p = geometry.getAttribute('position') as BufferAttribute;
    const n = geometry.getAttribute('normal') as BufferAttribute;
    const c = geometry.getAttribute('color') as BufferAttribute;
    const tris = geometry.getIndex()!.array;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const { min } = geometry.boundingBox!;
    const count = p.count;
    const spots = new Ids(count);
    const corners = new Ids(count);
    const spotOf = new Int32Array(count);
    const cornerOf = new Int32Array(count);
    const at = new Float64Array(count * 4);
    const look = new Float64Array(count * 8);
    const spotOfCorner = new Int32Array(count);
    const ps = p.array;
    const ns = n.array;
    const cs = c.array;
    const nStride = n.itemSize;
    const cStride = c.itemSize;
    const nk = n.normalized ? 1 / 127 : 1;
    const ck = c.normalized ? 1 / 65535 : 1;
    for (let i = 0; i < count; i++) {
      const x = ps[i * 3]!;
      const y = ps[i * 3 + 1]!;
      const z = ps[i * 3 + 2]!;
      const key =
        (Math.round((x - min.x) / cell) * 8192 + Math.round((y - min.y) / cell)) * 8192 +
        Math.round((z - min.z) / cell);
      const s = spots.of(key);
      spotOf[i] = s;
      at[s * 4] = at[s * 4]! + x;
      at[s * 4 + 1] = at[s * 4 + 1]! + y;
      at[s * 4 + 2] = at[s * 4 + 2]! + z;
      at[s * 4 + 3] = at[s * 4 + 3]! + 1;
      const nx = ns[i * nStride]! * nk;
      const ny = ns[i * nStride + 1]! * nk;
      const nz = ns[i * nStride + 2]! * nk;
      const ax = Math.abs(nx);
      const ay = Math.abs(ny);
      const az = Math.abs(nz);
      const way = ay >= ax && ay >= az ? (ny > 0 ? 0 : 1) : ax > az ? (nx > 0 ? 2 : 3) : nz > 0 ? 4 : 5;
      const k = corners.of(s * 6 + way);
      cornerOf[i] = k;
      spotOfCorner[k] = s;
      const o = k * 8;
      look[o] = look[o]! + nx;
      look[o + 1] = look[o + 1]! + ny;
      look[o + 2] = look[o + 2]! + nz;
      const q = i * cStride;
      look[o + 3] = look[o + 3]! + cs[q]! * ck;
      look[o + 4] = look[o + 4]! + cs[q + 1]! * ck;
      look[o + 5] = look[o + 5]! + cs[q + 2]! * ck;
      look[o + 6] = look[o + 6]! + 1;
      // What glows at night, see GeoBuilder.
      look[o + 7] = look[o + 7]! + (cStride === 4 ? cs[q + 3]! * ck : 1);
    }
    const base = pos.length / 3;
    const place = new Int32Array(corners.size).fill(-1);
    const seen = new Set<number>();
    const vertex = (i: number): number => {
      const k = cornerOf[i]!;
      if (place[k] !== -1) return place[k]!;
      const s = spotOfCorner[k]! * 4;
      const o = k * 8;
      const m = at[s + 3]!;
      const l = Math.hypot(look[o]!, look[o + 1]!, look[o + 2]!) || 1;
      const w = look[o + 6]!;
      pos.push(at[s]! / m, at[s + 1]! / m, at[s + 2]! / m);
      nor.push(look[o]! / l, look[o + 1]! / l, look[o + 2]! / l);
      col.push(look[o + 3]! / w, look[o + 4]! / w, look[o + 5]! / w, look[o + 7]! / w);
      return (place[k] = pos.length / 3 - 1);
    };
    for (let t = 0; t < tris.length; t += 3) {
      const [i, j, k] = [tris[t]!, tris[t + 1]!, tris[t + 2]!];
      const [a, b, d] = [spotOf[i]!, spotOf[j]!, spotOf[k]!];
      if (a === b || b === d || a === d) continue;
      const [u, v, w] = [vertex(i), vertex(j), vertex(k)];
      // The same triangle again, whichever corner it starts from.
      const low = Math.min(u, v, w);
      const [q, r] = low === u ? [v, w] : low === v ? [w, u] : [u, v];
      const key = ((low - base) * 65536 + (q - base)) * 65536 + (r - base);
      if (seen.has(key)) continue;
      seen.add(key);
      index.push(u, v, w);
    }
  }
  const count = pos.length / 3;
  const normals = new Int8Array(count * 4);
  const colors = new Uint16Array(count * 4);
  for (let i = 0; i < count * 3; i++) normals[i + Math.floor(i / 3)] = Math.round(nor[i]! * 127);
  for (let i = 0; i < count * 4; i++) colors[i] = Math.round(Math.max(0, Math.min(1, col[i]!)) * 65535);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(normals, 4, true));
  g.setAttribute('color', new BufferAttribute(colors, 4, true));
  g.setIndex(new BufferAttribute(count > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}
