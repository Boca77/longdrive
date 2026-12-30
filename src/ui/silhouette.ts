/** The cars from the side, as flat shapes for the menus. They follow the same numbers as the bodywork itself. */
import { lerp } from '../core/math';
import { DESIGNS } from '../render/car/design';
import { beltLine, D, lowerEdge, roofY, shaped } from '../render/car/shape';
import { type CarId, CARS } from '../vehicle/specs';

type Point = readonly [x: number, y: number];

/** All of them are drawn to the same scale, on the same ground: metres from tail to nose, and up. */
const [REACH, HIGH] = [2.95, 2.2] as const;
export const VIEW = `${-REACH} ${-HIGH} ${2 * REACH} ${HIGH}`;

/** What stands on a car and makes it out from afar. */
const EXTRAS: Partial<Record<CarId, readonly (readonly Point[])[]>> = {
  skyline: [
    [
      [-2.36, 1.26],
      [-2.08, 1.2],
      [-2.08, 1.14],
      [-2.16, 1.14],
      [-2.02, 0.9],
      [-2.12, 0.9],
      [-2.26, 1.16],
      [-2.36, 1.18],
    ],
  ],
  falco: [
    [
      [-1.3, 0.95],
      [-2.1, 1.03],
      [-2.08, 0.95],
      [-1.86, 0.9],
      [-1.8, 0.75],
      [-1.4, 0.8],
    ],
  ],
  pulce: [
    [
      [-0.7, 1.46],
      [-0.7, 1.66],
      [-0.12, 1.66],
      [-0.12, 1.46],
    ],
  ],
  lumaca: [
    [
      [-1.65, 2.02],
      [-1, 1.98],
      [0.2, 1.98],
      [0.65, 2.1],
      [0.1, 2.05],
      [-1, 2.05],
    ],
  ],
  mulo: [
    [
      [-1.62, 1.8],
      [-1.62, 1.98],
      [-0.1, 1.98],
      [-0.1, 1.8],
    ],
    [
      [-1.8, 0.65],
      [-2.03, 0.68],
      [-2.03, 1.38],
      [-1.8, 1.4],
    ],
  ],
};

const STEPS = 72;

const line = (points: readonly Point[]): string =>
  `M${points.map(([x, y]) => `${x.toFixed(3)} ${(-y).toFixed(3)}`).join('L')}Z`;

export interface Silhouette {
  /** Body and roof, with holes for the windows. */
  body: string;
  wheels: readonly { x: number; r: number }[];
}

export function silhouette(id: CarId): Silhouette {
  return shaped(DESIGNS[id], () => {
    const { nose, tail, cabin } = D;
    const along = (from: number, to: number, y: (x: number) => number): Point[] =>
      Array.from({ length: STEPS + 1 }, (_, i) => {
        const x = lerp(from, to, i / STEPS);
        return [x, y(x)];
      });
    // The corners of nose and tail are rounded off.
    const top = (x: number): number => {
      const end = Math.max(0, 1 - Math.min(nose - x, x - tail) / 0.16);
      return beltLine(x) - 0.12 * end * end;
    };
    const body = [...along(tail, nose, top), ...along(nose, tail, lowerEdge)];
    const [low, high] = cabin.y;
    const house: Point[] = [
      [cabin.rear[0], Math.min(low, beltLine(cabin.rear[0]) - 0.02)],
      [cabin.rear[1], high],
      ...along(cabin.rear[1] + 0.09, cabin.front[1] - 0.09, (x) => roofY(x, 0)),
      [cabin.front[1], high],
      [cabin.front[0], Math.min(low, beltLine(cabin.front[0]) - 0.02)],
    ];
    // Clear of the belt line, which may stand higher than the foot of the cabin.
    const [sill, head] = [low + 0.05, lerp(low, high, 0.94)];
    const windows = cabin.windows.map(([r0, r1, f0, f1]): Point[] => [
      [r0 + 0.03, sill],
      [r1 + 0.03, head],
      [f1 - 0.03, head],
      [f0 - 0.03, sill],
    ]);
    // Holes run the other way round.
    const solid = [body, house, ...(EXTRAS[id] ?? [])].map((p) => line(clockwise(p, true)));
    const holes = windows.map((p) => line(clockwise(p, false)));
    const r = CARS[id].spec.wheelRadius;
    return { body: [...solid, ...holes].join(''), wheels: [D.axleF, D.axleR].map((x) => ({ x, r })) };
  });
}

function clockwise(points: readonly Point[], want: boolean): readonly Point[] {
  let area = 0;
  points.forEach(([x, y], i) => {
    const [u, v] = points[(i + 1) % points.length]!;
    area += x * v - u * y;
  });
  return area < 0 === want ? points : [...points].reverse();
}

const NS = 'http://www.w3.org/2000/svg';

/** One that can be put on the page; it takes the colour of the text about it. */
export function drawSilhouette(id: CarId): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', VIEW);
  svg.setAttribute('aria-hidden', 'true');
  const { body, wheels } = silhouette(id);
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', body);
  svg.append(path);
  for (const { x, r } of wheels) {
    const tyre = document.createElementNS(NS, 'circle');
    for (const [k, v] of Object.entries({ cx: x, cy: -r, r: r * 0.78, 'stroke-width': r * 0.44 }))
      tyre.setAttribute(k, String(v));
    svg.append(tyre);
  }
  return svg;
}
