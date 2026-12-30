/** What the attic and its helper say to each other, and how numbers are made easier to squeeze. */
export type Numbers = Float32Array | Int8Array | Uint8Array | Uint16Array | Uint32Array;
export type Kind = 'f32' | 'i8' | 'u8' | 'u16' | 'u32';

export type Order = { id: number } & ({ raw: Numbers[] } | { packed: ArrayBuffer[]; kinds: Kind[] });
export type Answer = { id: number } & ({ packed: ArrayBuffer[] } | { raw: Numbers[] } | { failed: string });

export const kindOf = (a: Numbers): Kind =>
  a instanceof Float32Array
    ? 'f32'
    : a instanceof Int8Array
      ? 'i8'
      : a instanceof Uint8Array
        ? 'u8'
        : a instanceof Uint16Array
          ? 'u16'
          : 'u32';

const MAKE = {
  f32: (b: ArrayBuffer) => new Float32Array(b),
  i8: (b: ArrayBuffer) => new Int8Array(b),
  u8: (b: ArrayBuffer) => new Uint8Array(b),
  u16: (b: ArrayBuffer) => new Uint16Array(b),
  u32: (b: ArrayBuffer) => new Uint32Array(b),
};

/** Corners mostly count upwards, so how much they differ says the same over and over. */
const counts = (a: Numbers): boolean => a instanceof Uint16Array || a instanceof Uint32Array;

/** A copy with every number as its distance from the third before it. Only for whole numbers. */
export function smooth(a: Numbers): Numbers {
  if (!counts(a)) return a;
  const out = a.slice();
  for (let i = out.length - 1; i > 2; i--) out[i] = out[i]! - out[i - 3]!;
  return out;
}

export function unsmooth(b: ArrayBuffer, kind: Kind): Numbers {
  const a = MAKE[kind](b);
  if (counts(a)) for (let i = 3; i < a.length; i++) a[i] = a[i]! + a[i - 3]!;
  return a;
}
