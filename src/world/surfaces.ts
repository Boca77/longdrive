export const Surface = {
  Asphalt: 0,
  Cobble: 1,
  Pavement: 2,
  Plaza: 3,
  Grass: 4,
  Field: 5,
  Dirt: 6,
  Sand: 7,
  Water: 8,
  Snow: 9,
  Ice: 10,
} as const;

export type Surface = (typeof Surface)[keyof typeof Surface];

export interface SurfaceProps {
  /** Tyre friction multiplier. */
  grip: number;
  /** Extra rolling drag, in m/s² of deceleration at speed. */
  drag: number;
  /** Amplitude of the high-frequency roughness fed to camera and audio. */
  rough: number;
  /** Whether tyres leave dark rubber here (otherwise they throw up dust). */
  paved: boolean;
}

export const SURFACES: Record<Surface, SurfaceProps> = {
  [Surface.Asphalt]: { grip: 1, drag: 0.1, rough: 0.02, paved: true },
  [Surface.Cobble]: { grip: 0.92, drag: 0.18, rough: 0.35, paved: true },
  [Surface.Pavement]: { grip: 0.96, drag: 0.15, rough: 0.12, paved: true },
  [Surface.Plaza]: { grip: 0.9, drag: 0.15, rough: 0.2, paved: true },
  [Surface.Grass]: { grip: 0.68, drag: 1.1, rough: 0.55, paved: false },
  [Surface.Field]: { grip: 0.62, drag: 1.9, rough: 0.7, paved: false },
  [Surface.Dirt]: { grip: 0.74, drag: 0.6, rough: 0.5, paved: false },
  [Surface.Sand]: { grip: 0.58, drag: 2.3, rough: 0.45, paved: false },
  [Surface.Water]: { grip: 0.4, drag: 6, rough: 0.3, paved: false },
  [Surface.Snow]: { grip: 0.66, drag: 0.6, rough: 0.2, paved: false },
  [Surface.Ice]: { grip: 0.46, drag: 0.03, rough: 0.03, paved: false },
};
