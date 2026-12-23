/** What stands along the streets of the city and its suburbs, and the signs that lead there. */
import { lerp, Rng, TAU } from '../core/math';
import { CENTRE, OBELISK, SUBURBS, townDistance } from './city';
import { CURB, type District, type Street } from './district';
import { type Road, type RoadNetwork, SAMPLE_STEP } from './roads';
import { PARKED_COLORS, type RoadSign, type Scatter, type TreeKind } from './scatter';
import type { Terrain } from './terrain';

export function furnishCity(s: Scatter, terrain: Terrain, roads: RoadNetwork): void {
  const rng = new Rng(4747);
  for (const d of [CENTRE, ...SUBURBS]) {
    for (const street of d.streets) lineStreet(s, d, street, rng);
  }
  openSpaces(s, rng);
  gardens(s, rng);
  lightRoads(s, terrain, roads);
}

const kerbTree = (street: Street): TreeKind =>
  street.main && street.axis === 'u' ? 'palm' : street.main ? 'round' : 'oak';

/** Lamps and trees along the kerb, and parked cars beside it. */
function lineStreet(s: Scatter, d: District, street: Street, rng: Rng): void {
  const { u0, u1, v0, v1 } = d.bounds;
  const [lo, hi] = street.axis === 'u' ? [v0, v1] : [u0, u1];
  const heading = street.axis === 'u' ? Math.PI / 2 : 0;
  const centre = d === CENTRE;
  const spacing = street.main ? 11 : centre ? 15 : 17;
  let k = 0;
  for (let a = lo + 9; a < hi - 8; a += spacing) {
    k++;
    const gap = d.junctionGap(street, a);
    if (gap < 2) continue;
    for (const side of [-1, 1]) {
      const turn = (k + (side > 0 ? 1 : 0)) % 2;
      const lamp = street.main ? k % 2 === 0 : centre ? turn === 0 : turn === 0 && k % 4 < 2;
      // Room for the drives and the traffic lights.
      if (!lamp && (gap < 7 || (!centre && turn) || rng.chance(0.12))) continue;
      const p = d.on(street, a, side * (street.half + (street.main ? 1 : centre ? 0.7 : 0.4)));
      const w = d.spot(p.u, p.v);
      if (lamp) {
        const inward =
          w.angle + heading + (side > 0 ? -1 : 1) * (street.axis === 'v' ? 1 : -1) * (Math.PI / 2);
        s.lamps.push({ x: w.x, y: w.y + CURB, z: w.z, angle: inward, tall: centre });
      } else if (centre) {
        s.trees.push({
          kind: kerbTree(street),
          x: w.x,
          y: w.y + CURB,
          z: w.z,
          scale: street.main && street.axis === 'u' ? rng.range(0.85, 1.1) : rng.range(0.55, 0.72),
          rot: rng.range(0, TAU),
          tint: rng.next(),
        });
      }
    }
    // Something to sit on and somewhere to put the wrapper.
    if (centre && street.main && k % 3 === 0 && gap > 8) {
      for (const side of [-1, 1]) {
        const p = d.on(street, a + 4.2, side * (street.half + 1));
        const w = d.spot(p.u, p.v);
        const faces = w.angle + heading + (side > 0 === (street.axis === 'v') ? 0 : Math.PI);
        s.benches.push({ x: w.x, y: w.y + CURB, z: w.z, angle: faces });
        const q = d.on(street, a + 6, side * (street.half + 0.8));
        const b = d.spot(q.u, q.v);
        s.props.push({ kind: 'bin', x: b.x, y: b.y + CURB, z: b.z, rot: 0, tint: rng.next() });
      }
    }
  }

  if (!street.parking) return;
  for (let a = lo + 16; a < hi - 16; a += 6.3) {
    for (const side of [-1, 1]) {
      if (!rng.chance(0.24) || d.junctionGap(street, a) < 9) continue;
      // Keep the player's start clear.
      if (street.main && street.axis === 'v' && Math.abs(a + 60) < 14) continue;
      const p = d.on(street, a, side * (street.half - 1.05));
      const w = d.spot(p.u, p.v);
      const flip = side > 0 === (street.axis === 'u') ? Math.PI : 0;
      const yaw = w.angle + heading + flip + rng.range(-0.025, 0.025);
      const e = 1.3;
      const c = Math.cos(yaw) * e;
      const n = Math.sin(yaw) * e;
      const rise = d.height(w.x + c, w.z + n) - d.height(w.x - c, w.z - n);
      s.cars.push({
        x: w.x,
        y: w.y,
        z: w.z,
        yaw,
        pitch: Math.atan2(rise, 2 * e),
        color: rng.pick(PARKED_COLORS),
      });
    }
  }
}

function openSpaces(s: Scatter, rng: Rng): void {
  const d = CENTRE;
  for (const b of d.blocks) {
    const mu = (b.u0 + b.u1) / 2;
    const mv = (b.v0 + b.v1) / 2;
    if (b.kind === 'park') {
      for (let i = 0; i < 34; i++) {
        const u = rng.range(b.u0 + 3, b.u1 - 3);
        const v = rng.range(b.v0 + 3, b.v1 - 3);
        // Leave the paths that cross in the middle open.
        if (Math.abs(u - mu) < 3.4 || Math.abs(v - mv) < 3.4 || Math.hypot(u - mu, v - mv) < 9) continue;
        const w = d.spot(u, v);
        s.trees.push({
          kind: rng.pick(['round', 'oak', 'pine', 'round', 'almond', 'bush'] as const),
          x: w.x,
          y: w.y + CURB,
          z: w.z,
          scale: rng.range(0.75, 1.1),
          rot: rng.range(0, TAU),
          tint: rng.next(),
        });
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + 0.39;
        const w = d.spot(mu + Math.cos(a) * 6.6, mv + Math.sin(a) * 6.6);
        s.benches.push({ x: w.x, y: w.y + CURB, z: w.z, angle: w.angle + a + Math.PI / 2 });
      }
    } else if (b.kind === 'plaza') {
      for (let i = 0; i < 12; i++) {
        const u = lerp(b.u0 + 4, b.u1 - 4, (i % 6) / 5);
        const v = i < 6 ? b.v0 + 5 : b.v1 - 5;
        const w = d.spot(u, v);
        s.trees.push({
          kind: 'palm',
          x: w.x,
          y: w.y + 0.07,
          z: w.z,
          scale: rng.range(0.9, 1.15),
          rot: rng.range(0, TAU),
          tint: rng.next(),
        });
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        const w = d.spot(OBELISK.u + Math.cos(a) * 9, OBELISK.v + Math.sin(a) * 9);
        s.benches.push({ x: w.x, y: w.y + 0.07, z: w.z, angle: w.angle + a - Math.PI / 2 });
      }
      for (const cu of [b.u0 + 9, b.u1 - 9]) {
        for (let i = 0; i < 6; i++) {
          const u = cu + (i % 2 ? 2.7 : -2.7);
          const v = mv + (Math.floor(i / 2) - 1) * 6;
          const w = d.spot(u, v);
          s.parasols.push({ x: w.x, y: w.y + 0.07, z: w.z, tint: i % 2 });
          const t = d.spot(u + 1.25, v);
          s.props.push({ kind: 'table', x: t.x, y: t.y + 0.07, z: t.z, rot: 0, tint: rng.next() });
          for (let c = 0; c < 3; c++) {
            const a = (c / 3) * TAU + rng.range(0, 1);
            const q = d.spot(u + 1.25 + Math.cos(a) * 0.8, v + Math.sin(a) * 0.8);
            s.props.push({ kind: 'chair', x: q.x, y: q.y + 0.07, z: q.z, rot: a, tint: rng.next() });
          }
        }
      }
    }
  }
}

/** Trees and cars of the homes. */
function gardens(s: Scatter, rng: Rng): void {
  for (const t of s.homes.trees) {
    const kind = (['round', 'citrus', 'almond', 'cypress', 'palm', 'pine', 'olive', 'round'] as const)[
      t.seed % 8
    ]!;
    s.trees.push({
      kind,
      x: t.x,
      y: t.y,
      z: t.z,
      scale: rng.range(0.7, 0.95),
      rot: rng.range(0, TAU),
      tint: rng.next(),
    });
  }
  for (const c of s.homes.cars) {
    s.cars.push({
      x: c.x,
      y: c.y,
      z: c.z,
      yaw: c.yaw,
      pitch: 0,
      color: PARKED_COLORS[c.seed % PARKED_COLORS.length]!,
    });
  }
}

/** Tall lamps on the roads that lead in and round, and palms along the sea front. */
function lightRoads(s: Scatter, terrain: Terrain, roads: RoadNetwork): void {
  const scratch = { u: 0, v: 0 };
  const lit: Record<string, (x: number, z: number) => boolean> = {
    riviera: (x) => x < -1690,
    corso: () => true,
    ponente: () => true,
    marina: () => true,
    levante: () => true,
  };
  for (const road of roads.roads) {
    const wants = lit[road.id];
    if (!wants) continue;
    const clear = (x: number, z: number, y: number, gap: number): boolean => {
      const other = roads.beside(road, x, y, z);
      return (!other || other.dist > other.road.half + gap) && townDistance(x, z, scratch) > 1;
    };
    let side = 1;
    for (let i = 5; i < road.n - 5; i += 8) {
      if (!wants(road.x[i]!, road.z[i]!) || road.isBridge(i) || road.isTunnel(i)) continue;
      side = -side;
      const p = road.offset(i, side * (road.half + 1.5));
      if (!clear(p.x, p.z, p.y, 1.4)) continue;
      const angle = Math.atan2(p.tz, p.tx) - side * (Math.PI / 2);
      s.lamps.push({ x: p.x, y: terrain.height(p.x, p.z), z: p.z, angle, tall: true });
    }
    if (road.id !== 'riviera') continue;
    for (let i = 6; i < road.n - 6; i += 3) {
      if (road.x[i]! > -1700 || road.z[i]! < 350 || road.isBridge(i)) continue;
      const seaward = road.offset(i, 1).z > road.z[i]! ? 1 : -1;
      const p = road.offset(i, seaward * (road.half + 4.6));
      if (!clear(p.x, p.z, p.y, 5)) continue;
      const h = (i * 0.618) % 1;
      s.trees.push({
        kind: 'palm',
        x: p.x,
        y: terrain.height(p.x, p.z),
        z: p.z,
        scale: 0.9 + h * 0.35,
        rot: h * TAU,
        tint: h,
      });
    }
  }
}

type AddSign = (
  road: Road,
  t: number,
  ahead: 1 | -1,
  text: string,
  arrow: RoadSign['arrow'],
  color: RoadSign['color'],
) => void;

/** Signposts on the way to the city, and out of it again. */
export function signCity(roads: RoadNetwork, add: AddSign): void {
  const road = (id: string): Road => roads.roads.find((r) => r.id === id)!;
  const m = 46 / SAMPLE_STEP;
  /** Points out where `off` leaves `on`, to traffic both ways. */
  const branch = (on: Road, off: Road, end: 0 | 1, text: string, color: RoadSign['color']): void => {
    const t = end ? off.n - 1 : 0;
    const hit = roads.nearest(off.x[t]!, off.z[t]!, (r) => r === on)!;
    const back = off.at(end ? t - 8 : 8);
    const h = on.at(hit.t);
    const right = (back.x - h.x) * -h.tz + (back.z - h.z) * h.tx > 0;
    add(on, hit.t - m, 1, text, right ? 'right' : 'left', color);
    add(on, hit.t + m, -1, text, right ? 'left' : 'right', color);
  };
  const [highway, hills, riviera, levante, ring] = ['highway', 'hills', 'riviera', 'levante', 'ring'].map(
    road,
  ) as [Road, Road, Road, Road, Road];
  branch(highway, riviera, 0, 'Città', 'white');
  branch(hills, ring, 0, 'Città', 'green');
  branch(riviera, levante, 0, 'Levante', 'blue');
  branch(riviera, road('marina'), 1, 'Centro', 'white');
  branch(riviera, ring, 1, 'Autostrada', 'green');
  branch(riviera, road('ponente'), 1, 'Centro', 'white');
  branch(riviera, levante, 1, 'Levante', 'blue');
  branch(levante, road('corso'), 1, 'Centro', 'white');
  branch(riviera, road('colle-west'), 1, 'Colle', 'blue');
  branch(riviera, road('colle-north'), 1, 'Colle', 'blue');
  branch(riviera, road('lido-south'), 1, 'Lido', 'blue');
}
