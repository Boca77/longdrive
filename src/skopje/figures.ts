/**
 * Statues, of which Skopje has more than anyone has counted. Here they are only asked for, by name: `sculptures.ts`
 * models each kind once, on one of the helping threads, and `casts.ts` puts copies of it up.
 */
import { hash2 } from '../core/math';
import { type GeoBuilder, type Rgb, rgb } from '../render/geo';

export const BRONZE = rgb(0x6b5a3e);
export const MARBLE = rgb(0xf0ebe0);

export interface Pose {
  /** What the right arm does. */
  arm?: 'down' | 'up' | 'fist' | 'point';
  sword?: boolean;
  robe?: boolean;
  shield?: boolean;
}

/** Someone standing, `tall` metres from sole to crown, who looks along x once turned by `turn`. */
export function figure(
  g: GeoBuilder,
  x: number,
  y: number,
  z: number,
  tall: number,
  turn: number,
  c: Rgb,
  pose: Pose = {},
): void {
  const { arm = 'down', robe, sword, shield } = pose;
  const dress = robe ? 'robe' : shield ? 'warrior' : 'coat';
  const extra = (sword ? 's' : '') + (shield ? 'h' : '');
  // Three of each, told apart by where they stand.
  const v = Math.floor(hash2(Math.round((g.at.x + x) * 3), Math.round((g.at.z + z) * 3), 14) * 3);
  g.cast(`man/${dress}/${arm}/${extra}/${v}`, x, y, z, turn, tall / 1.8, c);
}

/**
 * Somebody on horseback, looking along x. `size` is how high the back of the horse is, and `tip` how
 * far it rears up.
 */
export function rider(
  g: GeoBuilder,
  x: number,
  y: number,
  z: number,
  size: number,
  tip: number,
  turn: number,
  c: Rgb,
  /** Whether a sword is held up, or both hands the reins. */
  sword = true,
  /** Whether it is somebody out of antiquity, and not in a coat. */
  ancient = false,
): void {
  const by = tip > 0.1 ? 0.5 : 0;
  g.cast(
    `rider/${by}/${sword ? 'sword' : 'reins'}/${ancient ? 'warrior' : 'coat'}`,
    x,
    y,
    z,
    turn,
    size / 1.6,
    c,
  );
}

/** Somebody of rank, sitting on a throne in a long robe and looking along x; `tall` is from the feet to the crown. */
export function throned(
  g: GeoBuilder,
  x: number,
  y: number,
  z: number,
  tall: number,
  turn: number,
  c: Rgb,
): void {
  g.cast('throne', x, y, z, turn, tall / 1.75, c);
}

/** A lion on all fours, or sitting up, that looks along x. */
export function lion(
  g: GeoBuilder,
  x: number,
  y: number,
  z: number,
  size: number,
  turn: number,
  c: Rgb,
  sits = false,
): void {
  g.cast(`lion/${sits ? 'sits' : 'walks'}`, x, y, z, turn, size, c);
}
