/**
 * Cars that somebody has modelled, in place of those built from code. `tools/cars` makes the files. Each is fetched when
 * its car is first wanted; until it is there, or if it never comes, the car is the one built from code.
 */
import { BufferAttribute, BufferGeometry } from 'three';
import { unpack } from '../../skopje/read';
import type { CarId } from '../../vehicle/specs';

const FILES = import.meta.glob<string>('./*.car', { eager: true, query: '?url', import: 'default' });

export const PARTS = [
  'paint',
  'trim',
  'glass',
  'headLamps',
  'brakeLamps',
  'right',
  'left',
  'inside',
  'wheel',
  'brake',
  'stickerRight',
  'stickerLeft',
  'shadow',
] as const;
export interface Scan extends Record<(typeof PARTS)[number], BufferGeometry> {
  /** Where the wheels behind are not like those in front. */
  wheelRear?: BufferGeometry;
  /** Where the plate goes behind: how far back, and how high. */
  plate: readonly [number, number];
}

interface Head {
  /** Steps in a metre. */
  fine: number;
  plate: readonly [number, number];
  /** Corners, and three for each triangle. */
  parts: Record<string, [corners: number, index: number]>;
}

/** Shapes of its own for one car, as each gets its own dents. */
export function carve(bytes: Uint8Array): Scan {
  const long = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + long))) as Head;
  let at = 4 + long;
  /** The next so many bytes, moved to where numbers of any size may begin. */
  const next = (n: number): ArrayBuffer => bytes.slice(at, (at += n)).buffer;
  const out: Partial<Scan> = { plate: head.plate };
  for (const [name, [corners, index]] of Object.entries(head.parts)) {
    const n = corners * 3;
    const place = Float32Array.from(new Int16Array(next(n * 2)), (v) => v / head.fine);
    const normal = Float32Array.from(new Int8Array(next(n)), (v) => v / 127);
    // Kept as roots, so that what is dark has as many shades as what is light.
    const roots = new Uint8Array(next(n));
    // With a fourth number, as built cars have it, or it would take shaders of its own: half a second of waiting.
    const color = new Float32Array(corners * 4).fill(1);
    for (let i = 0; i < n; i++) color[Math.floor(i / 3) * 4 + (i % 3)] = (roots[i]! / 255) ** 2;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(place, 3));
    g.setAttribute('normal', new BufferAttribute(normal, 3));
    g.setAttribute('color', new BufferAttribute(color, 4));
    g.setIndex(
      new BufferAttribute(
        corners < 65536 ? new Uint16Array(next(index * 2)) : new Uint32Array(next(index * 4)),
        1,
      ),
    );
    g.computeBoundingBox();
    g.computeBoundingSphere();
    out[name as (typeof PARTS)[number]] = g;
  }
  return out as Scan;
}

const files = new Map<string, Promise<Uint8Array | null>>();

async function fetched(url: string): Promise<Uint8Array | null> {
  try {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`${answer.status} for ${url}`);
    return await unpack(await answer.arrayBuffer());
  } catch (error) {
    console.warn('The model of a car is not to be had:', error);
    // Perhaps next time.
    files.delete(url);
    return null;
  }
}

/** Nothing, if nobody has modelled that car or its file is not to be had. */
export async function scanOf(id: CarId): Promise<Scan | null> {
  const url = FILES[`./${id}.car`];
  if (!url) return null;
  let file = files.get(url);
  if (!file) files.set(url, (file = fetched(url)));
  const bytes = await file;
  return bytes && carve(bytes);
}
