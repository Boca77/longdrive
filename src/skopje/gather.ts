/** Sorts the statues that a square asks for by their kind and size, for `Crowd`. */
import type { Cast } from '../render/geo';
import type { Batch, CastKind } from './plant';

/** Copies of one kind of statue, of about the same size, in one square. */
export function gather(casts: readonly Cast[]): Batch[] {
  const kinds = new Map<CastKind, Cast[]>();
  for (const c of casts) {
    // Large ones are looked at from further off, so they go by themselves.
    const kind: CastKind = `cast:${c.name}@${Math.round(Math.log2(c.size))}`;
    const list = kinds.get(kind);
    if (list) list.push(c);
    else kinds.set(kind, [c]);
  }
  return [...kinds].map(([kind, list]) => {
    const matrices = new Float32Array(list.length * 16);
    const colors = new Float32Array(list.length * 3);
    const cells = new Float32Array(list.length * 6);
    list.forEach(({ x, y, z, turn, size, c }, i) => {
      const [cos, sin] = [Math.cos(turn) * size, Math.sin(turn) * size];
      matrices.set([cos, 0, sin, 0, 0, size, 0, 0, -sin, 0, cos, 0, x, y, z, 1], i * 16);
      colors.set(c, i * 3);
      cells.set([x, y + size, z, size * 1.6, i, 1], i * 6);
    });
    return { kind, matrices, colors, cells };
  });
}
