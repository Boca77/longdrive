/** The buildings that everybody in Skopje knows, put up by hand. */
import type { Plot, Yard } from './raise';

type Builder = (y: Yard, p: Plot) => void;

/** By the numbers that `tools/skopje/whole.py` gives them. */
const MARKS: Partial<Record<number, Builder>> = {};

/** Puts up a landmark. Returns whether it is one that is known here. */
export function build(y: Yard, p: Plot): boolean {
  const one = MARKS[p.house.mark];
  one?.(y, p);
  return !!one;
}
