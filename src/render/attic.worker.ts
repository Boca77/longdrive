/** Squeezes arrays together and brings them back, off the main thread. See `attic.ts`. */
import { type Answer, type Order, smooth, unsmooth } from './squeeze';

const pass = (data: BlobPart, through: CompressionStream | DecompressionStream): Promise<ArrayBuffer> =>
  new Response(new Blob([data]).stream().pipeThrough(through)).arrayBuffer();
const answer = (a: Answer, move: Transferable[]): void =>
  (self as unknown as { postMessage(a: Answer, move: Transferable[]): void }).postMessage(a, move);

self.onmessage = async ({ data: o }: MessageEvent<Order>): Promise<void> => {
  const { id } = o;
  if ('raw' in o) {
    try {
      const packed: ArrayBuffer[] = [];
      for (const a of o.raw)
        packed.push(await pass(smooth(a) as BlobPart, new CompressionStream('deflate-raw')));
      answer({ id, packed }, packed);
    } catch {
      // Without a copy of its own, whoever asked would have lost them.
      answer({ id, raw: o.raw }, [...new Set(o.raw.map((a) => a.buffer as ArrayBuffer))]);
    }
    return;
  }
  try {
    const plain = await Promise.all(o.packed.map((p) => pass(p, new DecompressionStream('deflate-raw'))));
    const raw = plain.map((b, i) => unsmooth(b, o.kinds[i]!));
    answer({ id, raw }, plain);
  } catch (error) {
    answer({ id, failed: String(error) }, []);
  }
};
answer({ id: -1, packed: [] }, []);
