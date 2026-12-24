/** A helping hand: a thread that does whatever job it is given. See `crew.ts`. */
import { type Message, perform, Place, type Reply } from './jobs';

/** Every array buffer in something, to be handed over instead of copied. */
function buffers(o: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (ArrayBuffer.isView(o)) out.add(o.buffer as ArrayBuffer);
  else if (Array.isArray(o)) {
    // Lists of numbers and names hold none.
    if (typeof o[0] === 'object') for (const v of o) buffers(v, out);
  } else if (o && typeof o === 'object' && !(o instanceof Map)) {
    for (const v of Object.values(o)) buffers(v, out);
  }
  return out;
}

const place = new Place();

self.onmessage = ({ data }: MessageEvent<Message>) => {
  if (data.say === 'heights') place.settle(data.heights);
  else if (data.say === 'plans') place.follow(data.plans);
  else {
    const { id, task, order } = data;
    try {
      const made = perform(place, task, order);
      self.postMessage({ id, made } satisfies Reply, { transfer: [...buffers(made)] });
    } catch (error) {
      self.postMessage({ id, failed: String(error) } satisfies Reply);
    }
  }
};
