/** Measurements of the big aircraft at the airfield, shared by what is drawn and what can be run into. */

/** A wing, or half of a tailplane: where its root is, how far it reaches, and how it tapers. */
export interface Aerofoil {
  /** Leading edge at the root. */
  x: number;
  y: number;
  /** Distance of the root from the middle. */
  z: number;
  /** From the root to the tip. */
  reach: number;
  root: number;
  tip: number;
  /** How far back the tip lies, and how far up. */
  sweep: number;
  rise: number;
  /** Thickness at the root. */
  thick: number;
}

/** All in metres, with the nose along +x and wheels standing on y = 0. */
export interface Airframe {
  nose: number;
  tail: number;
  /** Where the body starts to taper towards either end. */
  front: number;
  back: number;
  /** Radius of the body, and height of its middle. */
  radius: number;
  middle: number;
  wing: Aerofoil;
  tailplane: Aerofoil;
  /** Height the fin reaches above the back. */
  fin: number;
  engines: readonly { x: number; y: number; z: number }[];
  /** Main wheels on each side, and the nose wheel. */
  gear: { x: number; z: number; pairs: number; nose: number; wheel: number };
}

/** Four engines, a triple tail and a body like a dolphin. */
export const PROPLINER: Airframe = {
  nose: 16.5,
  tail: -15.5,
  front: 11,
  back: -3.5,
  radius: 1.75,
  middle: 3.75,
  wing: { x: 4.2, y: 2.75, z: 1.1, reach: 17.4, root: 5.4, tip: 1.9, sweep: 1.9, rise: 1.7, thick: 0.72 },
  tailplane: {
    x: -11.4,
    y: 4.75,
    z: 0.2,
    reach: 6.6,
    root: 2.7,
    tip: 1.6,
    sweep: 0.8,
    rise: 0.8,
    thick: 0.26,
  },
  fin: 3.1,
  engines: [
    { x: 6.3, y: 3.2, z: 5.4 },
    { x: 5.8, y: 3.66, z: 10.4 },
  ],
  gear: { x: 1.4, z: 5.4, pairs: 1, nose: 12.4, wheel: 0.62 },
};

/** A long jet with swept wings. */
export const JET: Airframe = {
  nose: 21.5,
  tail: -21,
  front: 16.4,
  back: -7,
  radius: 2.05,
  middle: 4.05,
  wing: { x: 6.2, y: 3, z: 1.4, reach: 19.4, root: 8.8, tip: 2, sweep: 11.4, rise: 1.9, thick: 0.95 },
  tailplane: { x: -14.8, y: 4.9, z: 0.5, reach: 7.2, root: 4, tip: 1.5, sweep: 4.4, rise: 0.7, thick: 0.3 },
  fin: 6.6,
  engines: [
    { x: 4.9, y: 1.85, z: 7.2 },
    { x: 0.9, y: 2.2, z: 13 },
  ],
  gear: { x: -1.6, z: 3.1, pairs: 2, nose: 16.2, wheel: 0.6 },
};

/** The same with one large engine under each wing, as most of those have that fly today. */
export const TWIN: Airframe = { ...JET, engines: [{ x: 4.6, y: 1.8, z: 7 }] };

/** High wings, a deep belly and a ramp at the back that a car can be driven up. */
export const FREIGHTER: Airframe = {
  nose: 15.5,
  tail: -16.5,
  front: 10,
  back: -5.5,
  radius: 2.6,
  middle: 2.95,
  wing: { x: 4.4, y: 5.75, z: 0, reach: 20.2, root: 5, tip: 2.5, sweep: 0.8, rise: 0.35, thick: 0.75 },
  tailplane: { x: -12.6, y: 5.5, z: 0.2, reach: 8, root: 3.5, tip: 1.9, sweep: 1.2, rise: 0.2, thick: 0.34 },
  fin: 6.4,
  engines: [
    { x: 7.4, y: 5.42, z: 5.2 },
    { x: 7.2, y: 5.52, z: 10.6 },
  ],
  gear: { x: -0.4, z: 2.75, pairs: 2, nose: 11.2, wheel: 0.62 },
};

/** The hold of the freighter: its floor, the foot of the ramp up to it, and the wall at the far end. */
export const HOLD = {
  floor: 1.2,
  half: 1.95,
  from: FREIGHTER.back,
  to: 9.2,
  foot: FREIGHTER.back - 6.6,
  /** Headroom, for the camera behind the car. */
  high: 3.9,
} as const;

/** Height of the ramp and the hold above the ground, `u` along the freighter and `v` across it. */
export function holdFloor(u: number, v: number): number | null {
  if (Math.abs(v) > HOLD.half || u < HOLD.foot || u > HOLD.to) return null;
  return HOLD.floor * Math.min(1, (u - HOLD.foot) / (HOLD.from - HOLD.foot));
}
