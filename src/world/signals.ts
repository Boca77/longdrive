/** Traffic lights: where they stand and what they show at any moment. */
import { CENTRE } from './city';
import type { District, Street } from './district';

export interface Junction {
  district: District;
  u: Street;
  v: Street;
  /** Seconds its clock runs ahead of the others'. */
  offset: number;
}

/** Seconds: a whole round, the green of one direction, and the amber after it. */
export const ROUND = 26;
export const GREEN = 9.5;
export const AMBER = 2;

const inner = (streets: readonly Street[]): readonly Street[] => streets.slice(1, -1);

/** The busier crossings of the centre: all but those on its outermost streets. */
export const JUNCTIONS: readonly Junction[] = inner(CENTRE.uStreets).flatMap((u, i) =>
  inner(CENTRE.vStreets).map((v, j) => ({ district: CENTRE, u, v, offset: (i * 5.2 + j * 7.9) % ROUND })),
);

export const junctionOf = (d: District, a: Street, b: Street): Junction | undefined =>
  d === CENTRE ? JUNCTIONS.find((j) => (j.u === a && j.v === b) || (j.u === b && j.v === a)) : undefined;

/** Seconds into the round for traffic along one axis; its green comes first. */
export const phaseOf = (axis: Street['axis'], offset: number, time: number): number =>
  (time + offset + (axis === 'v' ? ROUND / 2 : 0)) % ROUND;

export type Aspect = 'red' | 'amber' | 'green';

export function aspectOf(axis: Street['axis'], offset: number, time: number): Aspect {
  const t = phaseOf(axis, offset, time);
  return t < GREEN ? 'green' : t < GREEN + AMBER ? 'amber' : 'red';
}

/** How far short of the middle of the crossed street traffic stops: behind the zebra. */
export const stopShort = (crossed: Street): number => crossed.half + crossed.walk + 4.2;
/** Where the zebra lies. */
export const zebraAt = (crossed: Street): number => crossed.half + crossed.walk + 1.7;

export interface SignalPost {
  x: number;
  y: number;
  z: number;
  /** The way the traffic it speaks to is heading. */
  yaw: number;
  /** How far the arm reaches over the road. */
  arm: number;
  axis: Street['axis'];
  offset: number;
}

/** One post for each way in to each junction, at the stop line on the right. */
export const SIGNAL_POSTS: readonly SignalPost[] = JUNCTIONS.flatMap(({ district, u, v, offset }) =>
  (
    [
      [u, v],
      [v, u],
    ] as const
  ).flatMap(([street, crossed]) =>
    ([1, -1] as const).map((dir) => {
      const right = street.axis === 'v' ? dir : -dir;
      const along = crossed.at - dir * (stopShort(crossed) - 0.5);
      const p = district.on(street, along, right * (street.half + 0.7));
      const s = district.spot(p.u, p.v);
      return {
        x: s.x,
        y: s.y + 0.13,
        z: s.z,
        yaw: s.angle + (street.axis === 'u' ? Math.PI / 2 : 0) + (dir > 0 ? 0 : Math.PI),
        arm: street.half - 1.2,
        axis: street.axis,
        offset,
      };
    }),
  ),
);
