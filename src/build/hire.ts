import type { MapId } from '../world/which';

/**
 * Takes on helpers for building the world. Nothing else is needed for that, so they can be on their
 * way before the rest of the game has even been loaded.
 */
export interface Hire {
  worker: Worker;
  /** Did not make it here. */
  lost: boolean;
}

/** The most threads worth having, the main one not counted; more of them would mostly wait. */
const MOST = 6;

/** How many to ask for help, leaving one core to the page itself. */
export const spare = (cores: number | undefined, touch: boolean): number =>
  Math.max(1, Math.min((cores || 4) - 1, touch ? 4 : MOST));

export function hire(map: MapId = 'riviera'): Hire[] {
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const out: Hire[] = [];
  try {
    for (let i = spare(navigator.hardwareConcurrency, touch); i > 0; i--) {
      const one = {
        worker:
          map !== 'riviera'
            ? new Worker(new URL('../skopje/helper.ts', import.meta.url), { type: 'module', name: map })
            : new Worker(new URL('./helper.ts', import.meta.url), { type: 'module' }),
        lost: false,
      };
      one.worker.onerror = () => (one.lost = true);
      out.push(one);
    }
  } catch (error) {
    console.warn('No help with building the world:', error);
  }
  return out;
}
