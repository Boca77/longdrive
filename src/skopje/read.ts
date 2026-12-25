/** Reads the files that `tools/skopje` writes: whole numbers, most of them as the way from the last. */
export class Reader {
  at = 0;
  private static readonly words = new TextDecoder();

  constructor(readonly bytes: Uint8Array) {}

  u8(): number {
    return this.bytes[this.at++]!;
  }

  /** A whole number, nought or more. */
  vu(): number {
    let v = 0;
    for (let k = 1; ; k *= 128) {
      const b = this.bytes[this.at++];
      if (b === undefined) throw new Error('The map ends too soon');
      v += (b & 127) * k;
      if (b < 128) return v;
    }
  }

  /** One that may be less than nought. */
  vs(): number {
    const v = this.vu();
    return v % 2 ? -(v + 1) / 2 : v / 2;
  }

  raw(n: number): Uint8Array {
    return this.bytes.subarray(this.at, (this.at += n));
  }

  text(): string {
    return Reader.words.decode(this.raw(this.vu()));
  }

  /** A line of points, x and z in turn, scaled and moved. */
  line(x0: number, z0: number, unit: number, from: readonly [number, number] = [0, 0]): Float32Array {
    const n = this.vu();
    const out = new Float32Array(n * 2);
    let [x, z] = from;
    for (let i = 0; i < n; i++) {
      x += this.vs();
      z += this.vs();
      out[i * 2] = x0 + x / unit;
      out[i * 2 + 1] = z0 + z / unit;
    }
    return out;
  }
}

/** Unpacks a file, unless whoever sent it has done so already. */
export async function unpack(data: ArrayBuffer): Promise<Uint8Array> {
  const bytes = new Uint8Array(data);
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
