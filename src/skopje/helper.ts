/** A helping hand in Skopje: a thread that builds whatever square it is given. See `crew.ts`. */
import { Lie } from './lie';
import { type Message, type Reply, Shop } from './work';

/** Every array buffer in something, to be handed over instead of copied. */
function buffers(o: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (ArrayBuffer.isView(o)) out.add(o.buffer as ArrayBuffer);
  else if (Array.isArray(o)) {
    if (typeof o[0] === 'object') for (const v of o) buffers(v, out);
  } else if (o && typeof o === 'object') for (const v of Object.values(o)) buffers(v, out);
  return out;
}

let shop: Shop | null = null;

self.onmessage = ({ data }: MessageEvent<Message>) => {
  if (data.say === 'city') {
    shop = new Shop(new Lie(data.bytes));
    return;
  }
  const { id, task, order } = data;
  try {
    if (!shop) throw new Error('Nobody has said where the city lies');
    const made = shop.do(task, order);
    self.postMessage({ id, made } satisfies Reply, { transfer: [...buffers(made)] });
  } catch (error) {
    self.postMessage({ id, failed: String(error) } satisfies Reply);
  }
};
