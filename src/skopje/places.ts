/** Where one starts from in Skopje, and what is worth finding there. */
import type { SkopjeSpawnId } from '../world/which';

/** Where to start: near what place, and which way to face, in radians from east to south. */
export interface From {
  x: number;
  z: number;
  yaw: number;
  /** Stays right there, instead of going to the nearest lane. */
  free?: boolean;
}

export const FROM: Record<SkopjeSpawnId, From> = {
  square: { x: -62, z: 152, yaw: Math.PI, free: true },
  bridge: { x: 20, z: 52, yaw: -1.75, free: true },
  bazaar: { x: 250, z: -330, yaw: Math.PI / 2 },
  fortress: { x: -120, z: -420, yaw: 0 },
  park: { x: -800, z: -560, yaw: Math.PI },
  station: { x: 1050, z: 560, yaw: Math.PI },
  boulevard: { x: -700, z: 330, yaw: 0 },
  vodno: { x: -1900, z: 2300, yaw: 0.6 },
  aerodrom: { x: 2890, z: 1220, yaw: 0 },
};
