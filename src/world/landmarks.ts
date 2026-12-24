/** Plans of the landmarks, shared by their models and their colliders. */
import { FREIGHTER, HOLD, JET, PROPLINER } from './aircraft';
import { AIRFIELD } from './airfield';
import { hash2, TAU } from '../core/math';
import { boxCollider, circleCollider, type Collider } from './colliders';
import type { Place, Sites } from './sites';
import type { Terrain } from './terrain';

/** Local (x, z) of a place to world. */
export const toWorld = (p: Place, x: number, z: number): { x: number; z: number } => {
  const c = Math.cos(p.angle);
  const s = Math.sin(p.angle);
  return { x: p.x + x * c - z * s, z: p.z + x * s + z * c };
};

/** Aqueduct: arches `pitch` apart, the middle one over the road. */
export const AQUEDUCT = {
  pitch: 12.5,
  pier: 1.3,
  deep: 1.35,
  arches: 6,
  rise: 11.4,
  broken: [4, -6],
} as const;

/** Curtain wall corners of the ruined castle, and which stretches still stand. */
export const CASTLE = {
  keep: { x: -3, z: -6, r: 5.2, height: 19 },
  corners: [
    [-17, 13],
    [15, 14],
    [18, -12],
    [-4, -20],
    [-20, -9],
  ] as const,
  /** Height of the wall from each corner to the next; 0 has fallen. */
  walls: [0, 6.2, 3.1, 6.8, 5],
  towers: [6.5, 9.5, 5, 10.5, 8],
  towerRadius: 2.7,
  gate: { x: -1, z: 13.6, width: 5 },
} as const;

export const CHAPEL = { width: 6.4, depth: 10 } as const;
export const STATION = {
  kiosk: { x: 0, z: -7, width: 11, depth: 5 },
  canopy: { x: 0, z: 1.2, width: 13, depth: 7.4, height: 4.3 },
  pumps: [-2.6, 2.6],
} as const;
/** A workshop: a bay open to the road on the left, a small office on the right, and a sign by the road. */
export const GARAGE = {
  back: -8.6,
  front: -1.4,
  height: 4.7,
  wall: 0.3,
  /** Outer sides of the building, and of the wall between bay and office. */
  left: -6.6,
  middle: 0.4,
  right: 6.6,
  door: { x0: -5.9, x1: -0.3, height: 3.8 },
  sign: { x: 9.4, z: 8.2 },
  drums: [7.6, -2.4],
  /** Where a car stands to be worked on, just outside the bay. */
  spot: { x: -2.6, z: 3.2, turn: -0.5 },
} as const;

/** Where the car stands at a workshop, nose to the road. */
export function workshopPose(p: Place): { x: number; z: number; yaw: number } {
  const { spot } = GARAGE;
  return { ...toWorld(p, spot.x, spot.z), yaw: p.angle + Math.PI / 2 + spot.turn };
}

/** What a house in the snow measures, worked out from its seed alone. */
export function chaletPlan(seed: number): {
  width: number;
  depth: number;
  floors: number;
  chimney: { x: number; y: number; z: number };
} {
  const h = (k: number): number => hash2(seed, k, 610);
  const width = 8 + h(1) * 2.6;
  const depth = 7.6 + h(2) * 1.6;
  const floors = h(3) < 0.3 ? 3 : 2;
  const ridge = 3.1 + (floors - 1) * 2.6 + (width / 2 + 1.1) * 0.52;
  return {
    width,
    depth,
    floors,
    chimney: { x: (h(4) < 0.5 ? -1 : 1) * width * 0.2, y: ridge + 0.75, z: -depth * 0.22 },
  };
}

/** The church of the village, its tower in front. */
export const KIRK = { width: 8.4, depth: 14, tower: { half: 2.1, height: 13.4 } } as const;

/** The market square: how tall the tree is, where the stalls stand and which way they look, and the posts. */
export const SQUARE = {
  tree: 11,
  stalls: [
    { x: -9.6, z: 2.2, angle: -Math.PI / 2 },
    { x: -8.4, z: -5.4, angle: -0.7 },
    { x: 8.4, z: -5.4, angle: 0.7 },
    { x: 9.6, z: 2.2, angle: Math.PI / 2 },
  ],
  posts: [
    [-7.4, 8],
    [-12, -1.6],
    [-3.6, -9.4],
    [3.6, -9.4],
    [12, -1.6],
    [7.4, 8],
  ],
} as const;

export const CAMP = {
  van: { x: -7, z: -3, angle: 0.35 },
  tents: [
    { x: 5, z: -6, angle: 0.5, color: 0 },
    { x: 9.5, z: 1, angle: 1.5, color: 1 },
    { x: -2, z: -10, angle: -0.2, color: 2 },
  ],
  fire: { x: 2, z: 1 },
} as const;

/** The car park on the summit: bays along the front, a railing round the edge, a hut at the back. */
export const BELVEDERE = {
  hut: { x: -15, z: -9, width: 7.6, depth: 5.4, angle: 0.5 },
  /** Middles of the bays, across the front, and where the wheels stop. */
  bays: [-11.2, -8, -4.8, -1.6, 1.6, 4.8, 8, 11.2],
  stop: 13.6,
  /** Which bays are taken when you get there. */
  taken: [0, 2, 6],
  rail: { r: 22.6, from: 0.1, to: Math.PI - 0.1, posts: 17 },
  benches: [-9.6, -3.2, 9.6],
  scope: { x: 3.4, z: 19.6 },
  board: { x: -14.6, z: 14.4, angle: 0.75 },
  cross: { x: 17.6, z: -9.5 },
} as const;

/** Posts of the railing, from one end to the other. */
export const railPosts = (): { x: number; z: number }[] => {
  const { r, from, to, posts } = BELVEDERE.rail;
  return Array.from({ length: posts }, (_, i) => {
    const a = from + ((to - from) * i) / (posts - 1);
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
  });
};

export const hiveSpots = (): { x: number; z: number; color: number }[] =>
  Array.from({ length: 7 }, (_, i) => ({ x: (i - 3) * 1.15, z: i % 2 ? 0.25 : -0.15, color: i }));

export const stackSpots = (p: Place): { x: number; z: number; k: number }[] =>
  Array.from({ length: 4 }, (_, i) => {
    const a = (i / 4) * TAU + hash2(p.seed, i, 3);
    const d = 3.4 + hash2(p.seed, i, 4) * 3.6;
    return { x: Math.cos(a) * d, z: Math.sin(a) * d, k: 0.8 + hash2(p.seed, i, 5) * 0.4 };
  });

export const cowSpots = (p: Place): { x: number; z: number; yaw: number; kind: number }[] =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * TAU + hash2(p.seed, i, 6) * 0.8;
    const d = 2.5 + hash2(p.seed, i, 7) * (p.r - 4);
    return { x: Math.cos(a) * d, z: Math.sin(a) * d, yaw: hash2(p.seed, i, 8) * TAU, kind: i };
  });

export function landmarkColliders(sites: Sites, terrain: Terrain): Collider[] {
  const out: Collider[] = [];
  for (const p of sites.places) {
    const round = (x: number, z: number, r: number, tall: number): void => {
      const w = toWorld(p, x, z);
      const y = terrain.height(w.x, w.z);
      out.push(circleCollider(w.x, w.z, r, y - 2, y + tall));
    };
    const box = (
      x: number,
      z: number,
      hx: number,
      hz: number,
      angle: number,
      tall: number,
      solid = true,
      low = -3,
    ): void => {
      const w = toWorld(p, x, z);
      const y = terrain.height(w.x, w.z);
      out.push(boxCollider(w.x, w.z, hx, hz, p.angle + angle, y + low, y + tall, solid));
    };
    switch (p.kind) {
      case 'windmill':
        box(0, 0, 2.6, 2.6, 0, 9);
        round(0, 0, 3.3, 9);
        break;
      case 'watchtower':
        round(0, 0, 3.5, 12);
        break;
      case 'castle': {
        const { corners, walls, keep, towerRadius } = CASTLE;
        round(keep.x, keep.z, keep.r, 19);
        corners.forEach(([x, z], i) => {
          round(x, z, towerRadius, 6);
          const [x1, z1] = corners[(i + 1) % corners.length]!;
          if (!walls[i]) return;
          const len = Math.hypot(x1 - x, z1 - z);
          box((x + x1) / 2, (z + z1) / 2, len / 2, 0.6, Math.atan2(z1 - z, x1 - x), walls[i]!);
        });
        break;
      }
      case 'chapel':
        box(0, 0, CHAPEL.width / 2, CHAPEL.depth / 2, 0, 5);
        break;
      case 'station': {
        const { kiosk, canopy, pumps } = STATION;
        box(kiosk.x, kiosk.z, kiosk.width / 2, kiosk.depth / 2, 0, 4);
        for (const x of pumps) box(x, canopy.z, 0.75, 0.4, 0, 1.8, false);
        for (const x of [-1, 1]) round(canopy.x + x * (canopy.width / 2 - 1), canopy.z, 0.16, 4);
        break;
      }
      case 'garage': {
        const { back, front, left, middle, right, wall, sign, drums, height } = GARAGE;
        const z = (back + front) / 2;
        const deep = (front - back) / 2;
        box(left + wall / 2, z, wall / 2, deep, 0, height);
        box((left + middle) / 2, back + wall / 2, (middle - left) / 2, wall / 2, 0, height);
        box((middle + right) / 2, z, (right - middle) / 2, deep, 0, height);
        round(sign.x, sign.z, 0.16, 6);
        round(drums[0], drums[1], 0.5, 1);
        break;
      }
      case 'chalet': {
        const { width, depth, floors } = chaletPlan(p.seed);
        box(0, 0, width / 2, depth / 2, 0, 3 + floors * 2.6);
        break;
      }
      case 'kirk': {
        const { width, depth, tower } = KIRK;
        box(0, 0, width / 2, depth / 2, 0, 9);
        box(0, depth / 2 - 0.4 + tower.half, tower.half, tower.half, 0, 25);
        break;
      }
      case 'square':
        round(0, 0, 2.1, 12);
        for (const s of SQUARE.stalls) box(s.x, s.z, 1.55, 1.05, s.angle, 3);
        for (const [x, z] of SQUARE.posts) round(x, z, 0.12, 4.2);
        break;
      case 'camp':
        box(CAMP.van.x, CAMP.van.z, 2.2, 0.95, CAMP.van.angle, 2.1);
        for (const t of CAMP.tents) round(t.x, t.z, 1.4, 1.3);
        round(CAMP.fire.x, CAMP.fire.z, 0.6, 0.5);
        break;
      case 'aqueduct': {
        const { pitch, pier, deep, arches } = AQUEDUCT;
        for (let i = -arches; i <= arches + 1; i++) box((i - 0.5) * pitch, 0, pier, deep, 0, 14);
        break;
      }
      case 'tractor':
        box(0, 0, 1.7, 0.85, 0, 2, false);
        box(-4, 0, 1.6, 0.95, 0, 1.4, false);
        break;
      case 'hives':
        for (const h of hiveSpots()) round(h.x, h.z, 0.32, 1);
        break;
      case 'scarecrow':
        round(0, 0, 0.12, 1.8);
        break;
      case 'haystacks':
        for (const h of stackSpots(p)) round(h.x, h.z, 1.35 * h.k, 2);
        break;
      case 'herd':
        for (const c of cowSpots(p)) round(c.x, c.z, 0.62, 1.4);
        break;
      case 'belvedere': {
        const { hut, bays, stop, scope, board, cross } = BELVEDERE;
        box(hut.x, hut.z, hut.width / 2, hut.depth / 2, hut.angle, 4.4);
        const posts = railPosts();
        for (let i = 1; i < posts.length; i++) {
          const [a, b] = [posts[i - 1]!, posts[i]!];
          const half = Math.hypot(b.x - a.x, b.z - a.z) / 2;
          box((a.x + b.x) / 2, (a.z + b.z) / 2, half, 0.12, Math.atan2(b.z - a.z, b.x - a.x), 1.1, false);
        }
        box((bays[0]! + bays.at(-1)!) / 2, stop + 2.5, 12.4, 0.16, 0, 0.42, false);
        round(scope.x, scope.z, 0.2, 1.5);
        box(board.x, board.z, 0.9, 0.12, board.angle, 1.9);
        round(cross.x, cross.z, 0.9, 5);
        break;
      }
      case 'lighthouse':
        round(0, 0, 2.7, 20);
        box(4.9, 0, 2.6, 2.1, 0, 4);
        break;
      case 'airfield':
        airfieldColliders(box, round);
        break;
      case 'flock':
        break;
    }
  }
  return out;
}

type Box = (
  x: number,
  z: number,
  hx: number,
  hz: number,
  angle: number,
  tall: number,
  solid?: boolean,
  low?: number,
) => void;

/** The buildings of the airfield, and its aircraft: a car fits under the bodies of the biggest. */
function airfieldColliders(box: Box, round: (x: number, z: number, r: number, tall: number) => void): void {
  const f = AIRFIELD;
  for (const { x, z, width, depth, height } of f.hangars) {
    // Three walls, open at the front but for the doors slid back to either side.
    for (const side of [-1, 1]) {
      box(x + side * (width / 2 - 0.3), z, 0.3, depth / 2, 0, height * 0.6);
      const door = width * 0.099;
      box(x + side * (width / 2 - door), z + depth / 2 + 0.1, door, 0.3, 0, height * 0.6);
    }
    box(x, z - depth / 2 + 0.3, width / 2, 0.3, 0, height);
  }
  for (const b of [f.hut, f.terminal]) box(b.x, b.z, b.width / 2, b.depth / 2, 0, 6);
  const { station } = f;
  box(station.x, station.z - 1, station.width / 2, station.depth / 2 - 1, 0, station.height);
  round(f.tower.x, f.tower.z, f.tower.radius + 0.5, f.tower.height);
  for (const t of f.tanks) round(t.x, t.z, t.r + 0.1, 5);
  round(f.radar.x, f.radar.z, 1.5, 12);
  for (const q of [...f.socks, ...f.flags]) round(q.x, q.z, 0.14, 6);
  for (const [x, z] of f.barrels) round(x, z, 0.34, 1);
  for (const q of f.stairs) box(q.x, q.z, 2.6, 1, q.angle, 3, false);
  for (const q of f.tankers) box(q.x, q.z, 4.3, 1.25, q.angle, 3, false);
  for (const q of f.engines) box(q.x, q.z, 3.9, 1.25, q.angle, 3, false);
  const { tug } = f;
  const long = 2.1 + tug.carts * 1.45;
  const back = 1.2 - long;
  box(
    tug.x + back * Math.cos(tug.angle),
    tug.z + back * Math.sin(tug.angle),
    long,
    0.8,
    tug.angle,
    1.6,
    false,
  );
  for (const q of [...f.light, f.biplane]) {
    const [c, s] = [Math.cos(q.angle), Math.sin(q.angle)];
    box(q.x, q.z, 3, 0.6, q.angle, 1.8, false);
    box(q.x + 0.7 * c, q.z + 0.7 * s, 0.75, 4.9, q.angle, 1.9, false);
  }
  for (const [at, plane] of [
    [f.liner, JET],
    [f.propliner, PROPLINER],
    [f.repair, PROPLINER],
    [f.wreck, PROPLINER],
    [f.freighter, FREIGHTER],
  ] as const) {
    const on = (u: number, v: number, hu: number, hv: number, tall: number, low = -3): void =>
      box(
        at.x + u * Math.cos(at.angle) - v * Math.sin(at.angle),
        at.z + u * Math.sin(at.angle) + v * Math.cos(at.angle),
        hu,
        hv,
        at.angle,
        tall,
        false,
        low,
      );
    const { gear, engines } = plane;
    if (at === f.wreck) {
      // Down on its belly.
      on(1, 0, 14, 1.5, 3);
      on(1.6, 0, 2.4, 13, 1.7);
      continue;
    }
    if (plane === FREIGHTER) {
      // Two sides with room between them, and the end of the hold.
      for (const side of [-1, 1]) {
        on((HOLD.from + HOLD.to) / 2, side * (HOLD.half + 0.5), (HOLD.to - HOLD.from) / 2 + 0.4, 0.4, 5);
        on(HOLD.from - 2.2, side * (HOLD.half + 0.14), 2.2, 0.12, 1.1);
      }
      on((HOLD.to + plane.nose) / 2 - 0.3, 0, (plane.nose - HOLD.to) / 2 - 0.3, 1.9, 5);
      continue;
    }
    on((plane.nose + plane.back) / 2, 0, (plane.nose - plane.back) / 2, plane.radius * 0.8, 5, 2.05);
    on(gear.nose, 0, 0.6, 0.35, 3);
    for (const side of [-1, 1]) {
      on(gear.x, side * gear.z, 0.7 * gear.pairs, 0.5, 3);
      for (const e of engines) {
        if (plane === JET) on(e.x, side * e.z, 2.1, 0.8, e.y + 0.8, e.y - 0.85);
        else on(e.x + 1.9, side * e.z, 0.2, 1.3, e.y + 1.7, e.y - 1.7);
      }
    }
  }
}
