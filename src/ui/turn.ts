/** Degrees the page is turned clockwise. */
export type Turn = 0 | 90 | -90;

const wrap = (degrees: number): number => ((((degrees + 180) % 360) + 360) % 360) - 180;

/**
 * Which way to turn a page on an upright screen. `held` is how the device was last held sideways, so
 * that the picture stays put if the screen itself flips upright in the middle of a hard corner.
 */
export const pickTurn = (screenAngle: number, held: number): Turn =>
  wrap(held - screenAngle) === -90 ? -90 : 90;
