/**
 * Two buildings on their own, to work on how they look: a plain block of flats with shops below, and a plain mall. Both
 * began as copies of what `raise.ts` and `malls.ts` in `src/skopje` make of them, and the game stays as it is until
 * something from here is carried over. `bench.ts` shows them, and with G what the game makes of the same two.
 *
 * What is still shared with the game: the panes, which a shader paints (`src/render/city/facade.ts`), and a few parts
 * such as the slabs of balconies and the machines on roofs. A change in there is seen all over the city.
 */
export { FLATS, flats } from './flats';
export { MALL, mall } from './mall';
