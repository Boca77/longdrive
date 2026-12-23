/** The centre of the city: towers, shopfronts at their feet, and what stands on their roofs. */
import { Group, Mesh } from 'three';
import { lerp, Rng } from '../../core/math';
import { CENTRE, OBELISK, STOREY, type Tier, type Tower } from '../../world/city';
import type { World } from '../../world/world';
import { ChunkedBuilder, frame, type Frame, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';
import { DetailGroup, handOver } from '../lod';
import { surfaceMaterial } from '../materials';
import { AWNINGS, FRAME, IRON, STONE } from '../town/palette';
import { SHOPS as SIGNS, signColor, SignPainter } from '../town/signs';
import { BLANK, facadeMaterial, FacadeBuilder, SHOPS } from './facade';

const CHUNK = 160;
const ROOF = rgb(0xb9aca0);
const PLANT = rgb(0xcfc9c2);
const WOOD = rgb(0x9a6b4a);
const DARK = rgb(0x3b3a46);
const LIT = rgb(0xffe2b0);
const BEACON = rgb(0xff5a3c);

export class Towers {
  readonly group = new Group();
  private readonly street = new DetailGroup(90, 260);
  private readonly bulk: { mesh: Mesh; x: number; z: number }[] = [];
  private shadows = 200;

  constructor(world: World) {
    const walls = new Map<string, { builder: FacadeBuilder; x: number; z: number }>();
    const solid = new ChunkedBuilder(CHUNK);
    const mid = new ChunkedBuilder(64);
    const fine = new ChunkedBuilder(32);
    const signs = new SignPainter();
    for (const t of world.towers) {
      const x = Math.floor(t.x / CHUNK);
      const z = Math.floor(t.z / CHUNK);
      let chunk = walls.get(`${x},${z}`);
      if (!chunk) {
        chunk = { builder: new FacadeBuilder(), x: (x + 0.5) * CHUNK, z: (z + 0.5) * CHUNK };
        walls.set(`${x},${z}`, chunk);
      }
      raise(t, chunk.builder, solid.for(t.x, t.z), mid.for(t.x, t.z), fine.for(t.x, t.z), signs);
    }
    obelisk(solid);
    const add = (mesh: Mesh, x: number, z: number): void => {
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.bulk.push({ mesh, x, z });
      this.group.add(mesh);
    };
    const glass = facadeMaterial();
    for (const c of walls.values()) add(new Mesh(handOver(c.builder.build()), glass), c.x, c.z);
    const plain = surfaceMaterial({ mottle: 0.06 });
    for (const c of solid.buildPlaced()) add(new Mesh(handOver(c.geometry), plain), c.x, c.z);
    this.street.addLayers([{ chunks: mid, range: 'mid', casts: true }]);
    this.street.addLayers([{ chunks: fine, range: 'near', casts: false }]);
    this.group.add(this.street.group, signs.build());
  }

  /** The skyline shows from anywhere; its shopfronts and balconies within `reach`. */
  setDistances(detail: number, reach: number, shadows: number, smallShadows: number): void {
    this.street.set(detail, reach, Infinity, smallShadows);
    this.shadows = shadows;
  }

  update(x: number, z: number): void {
    this.street.update(x, z);
    for (const b of this.bulk) {
      // High buildings throw their shadows a long way.
      b.mesh.castShadow = Math.hypot(b.x - x, b.z - z) < this.shadows + CHUNK * 1.1;
    }
  }
}

function raise(
  t: Tower,
  walls: FacadeBuilder,
  solid: GeoBuilder,
  mid: GeoBuilder,
  fine: GeoBuilder,
  signs: SignPainter,
): void {
  const rng = new Rng(t.seed);
  const at = frame(t.x, t.base, t.z, t.angle);
  const seed = t.seed % 97;
  const wall = rgb(t.wall);
  const trim = rgb(t.trim);
  const storey = (y: number): number => (y - t.foot) / STOREY;
  for (const [i, tier] of t.tiers.entries()) {
    const { x0, x1, z0, z1, y1 } = tier;
    const corners = [
      [x0, z1],
      [x1, z1],
      [x1, z0],
      [x0, z0],
    ] as const;
    // Sides in the order front, right, back, left.
    corners.forEach((a, k) => {
      const b = corners[(k + 1) % 4]!;
      let y0 = tier.y0;
      if (i === 0) {
        const front = t.fronts[([0, 2, 1, 3] as const)[k]!];
        walls.wall(at, a, b, -1.5, 0, -1, 0, BLANK, seed, shade(trim, 0.7));
        walls.wall(at, a, b, 0, t.foot, 0, 1, front ? SHOPS : BLANK, seed, shade(front ? trim : wall, 0.8));
        y0 = t.foot;
      }
      // Darker towards the street, where less of the sky gets in.
      const c = (y: number): Rgb => shade(wall, lerp(0.86, 1.05, Math.min(1, y / 60)));
      walls.wall(at, a, b, y0, y1, storey(y0), storey(y1), t.style, seed + (k + i * 4) * 101, c(y0), c(y1));
    });
    solid.at = at;
    cap(solid, tier, trim, t.style === 1 ? 0.5 : 0.18);
  }
  // Not where a higher part of the building stands.
  const roofs = t.tiers.filter((a) => !t.tiers.some((b) => b.y0 >= a.y1 - 0.1 && overlaps(a, b)));
  for (const r of roofs) clutter(solid, r, t, rng);

  const sides = [
    { angle: 0, off: t.tiers[0]!.z1, half: t.tiers[0]!.x1 },
    { angle: Math.PI, off: t.tiers[0]!.z1, half: t.tiers[0]!.x1 },
    { angle: -Math.PI / 2, off: t.tiers[0]!.x1, half: t.tiers[0]!.z1 },
    { angle: Math.PI / 2, off: t.tiers[0]!.x1, half: t.tiers[0]!.z1 },
  ];
  const main = t.fronts.indexOf(true);
  sides.forEach(({ angle, off, half }, k) => {
    if (!t.fronts[k]) return;
    const side = turned(at, angle, off);
    mid.at = fine.at = side;
    shops(mid, fine, signs, side, half, t.foot, trim, k === main && t.top > 24, rng);
    if ((t.style === 2 || t.style === 3) && t.tiers[0]!.y1 < 40) {
      balconies(mid, half, t, wall, trim, rng);
    }
  });
}

const overlaps = (a: Tier, b: Tier): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

/** The frame of one side: +x along it, +z out of it. */
function turned(at: Frame, angle: number, off: number): Frame {
  const lx = -Math.sin(angle) * off;
  const lz = Math.cos(angle) * off;
  const whole = Math.atan2(at.sin, at.cos) + angle;
  return frame(at.x + lx * at.cos - lz * at.sin, at.y, at.z + lx * at.sin + lz * at.cos, whole);
}

/** Roof, with a parapet round it and a cornice under that. */
function cap(g: GeoBuilder, t: Tier, trim: Rgb, out: number): void {
  const { x0, x1, z0, z1, y1 } = t;
  const o = out;
  const d = 0.35;
  g.quad([x0, y1 + 0.25, z1], [x1, y1 + 0.25, z1], [x1, y1 + 0.25, z0], [x0, y1 + 0.25, z0], ROOF);
  const rim = (a0: number, b0: number, a1: number, b1: number): void =>
    g.box(a0, y1 - 0.35, b0, a1, y1 + 1, b1, trim, { bottom: true });
  rim(x0 - o, z1 - d, x1 + o, z1 + o);
  rim(x0 - o, z0 - o, x1 + o, z0 + d);
  rim(x1 - d, z0 + d, x1 + o, z1 - d);
  rim(x0 - o, z0 + d, x0 + d, z1 - d);
}

/** Lift houses, cooling plant, water tanks and masts. */
function clutter(g: GeoBuilder, r: Tier, t: Tower, rng: Rng): void {
  const y = r.y1 + 0.25;
  const w = (r.x1 - r.x0) / 2 - 1.6;
  const d = (r.z1 - r.z0) / 2 - 1.6;
  const cx = (r.x0 + r.x1) / 2;
  const cz = (r.z0 + r.z1) / 2;
  if (w < 1.5 || d < 1.5) return;
  const spot = (hx: number, hz: number): [number, number] => [
    cx + rng.range(-1, 1) * Math.max(0, w - hx),
    cz + rng.range(-1, 1) * Math.max(0, d - hz),
  ];
  const hx = Math.min(w, rng.range(1.8, 3.6));
  const hz = Math.min(d, rng.range(1.6, 2.6));
  const [hox, hoz] = spot(hx, hz);
  const tall = rng.range(2.6, 4);
  g.box(hox - hx, y, hoz - hz, hox + hx, y + tall, hoz + hz, shade(rgb(t.wall), 0.95), { top: ROOF });
  for (let i = rng.int(1, 4); i > 0; i--) {
    const [x, z] = spot(1.1, 0.8);
    g.box(x - 1, y, z - 0.7, x + 1, y + rng.range(0.9, 1.4), z + 0.7, PLANT, { top: DARK });
  }
  if ((t.style === 1 || t.style === 2) && rng.chance(0.65)) {
    // A water tank on legs, with a conical lid.
    const [x, z] = spot(1.6, 1.6);
    for (const a of [-1, 1])
      for (const b of [-1, 1]) g.beam([x + a, y, z + b], [x + a, y + 2, z + b], 0.08, DARK);
    g.cylinder(x, y + 2, z, 1.5, y + 4.6, 1.42, 14, WOOD, { cap: false });
    g.cylinder(x, y + 4.6, z, 1.65, y + 5.6, 0.05, 14, DARK, { cap: false });
  }
  if (r.y1 > 48 && r.y1 >= t.top - 0.1) {
    const h = rng.range(9, 19);
    g.cylinder(hox, y + tall, hoz, 0.32, y + tall + h, 0.09, 8, PLANT);
    for (const k of [0.35, 0.62]) {
      g.beam([hox - 0.9, y + tall + h * k, hoz], [hox + 0.9, y + tall + h * k, hoz], 0.05, PLANT);
    }
    g.glow = 1;
    g.cylinder(hox, y + tall + h, hoz, 0.24, y + tall + h + 0.45, 0.2, 8, BEACON);
    g.glow = 0;
  }
}

/** The ground floor towards a street: piers, a fascia, awnings and the way in. */
function shops(
  mid: GeoBuilder,
  fine: GeoBuilder,
  signs: SignPainter,
  at: Frame,
  half: number,
  foot: number,
  trim: Rgb,
  lobby: boolean,
  rng: Rng,
): void {
  const n = Math.max(1, Math.round((half * 2) / 4.2));
  const pitch = (half * 2) / n;
  const top = foot - 0.82;
  mid.box(-half - 0.12, top, 0, half + 0.12, foot + 0.12, 0.34, trim, { bottom: true });
  for (let i = 0; i <= n; i++) {
    const x = -half + i * pitch;
    mid.box(x - 0.24, 0, 0, x + 0.24, top, 0.2, shade(trim, 0.94), { base: shade(trim, 0.72) });
  }
  const door = lobby ? Math.floor(n / 2) : rng.int(0, n - 1);
  if (lobby) {
    // A canopy over the main door, lit from beneath.
    const x = -half + (door + 0.5) * pitch;
    mid.box(x - pitch * 0.62, 3.1, 0, x + pitch * 0.62, 3.4, 2.1, IRON, { bottom: true });
    mid.glow = 1;
    mid.quad(
      [x - pitch * 0.5, 3.09, 0.3],
      [x + pitch * 0.5, 3.09, 0.3],
      [x + pitch * 0.5, 3.09, 1.9],
      [x - pitch * 0.5, 3.09, 1.9],
      LIT,
    );
    mid.glow = 0;
  }
  let left = 0;
  let cloth: readonly [Rgb, Rgb] = AWNINGS[0]!;
  let canopied = false;
  for (let i = 0; i < n; i++) {
    const x0 = -half + i * pitch + 0.24;
    const x1 = x0 + pitch - 0.48;
    const x = (x0 + x1) / 2;
    if (left-- <= 0) {
      // Each shop takes a bay or two.
      left = rng.int(0, 1);
      cloth = rng.pick(AWNINGS);
      canopied = rng.chance(0.55);
      const kind = rng.int(0, SIGNS - 1);
      const wide = Math.min(3.2, x1 - x0);
      if (!(lobby && i === door)) {
        fine.box(
          x - wide / 2 + 0.2,
          top + 0.17,
          0.34,
          x + wide / 2 - 0.2,
          top + 0.72,
          0.39,
          rgb(signColor(kind)),
        );
        signs.board(at, x, top + 0.445, 0.4, wide, 0.55, kind);
      }
    }
    if (canopied && !(lobby && i === door)) awning(mid, x0, x1, top - 0.02, cloth);
    // Stall risers and door frames.
    fine.box(x0, 0, 0, x1, 0.42, 0.09, shade(cloth[0], 0.75));
    if (i === door || rng.chance(0.4)) {
      fine.box(x - 0.68, 0, 0, x + 0.68, 2.6, 0.11, FRAME);
      fine.box(x - 0.56, 0.06, 0.05, x + 0.56, 2.45, 0.13, DARK);
      fine.box(x - 0.06, 0.06, 0.08, x + 0.06, 2.45, 0.15, FRAME);
    }
    fine.box(x0, 2.72, 0, x1, 2.82, 0.1, FRAME);
  }
}

function awning(g: GeoBuilder, x0: number, x1: number, y: number, [cloth, pale]: readonly [Rgb, Rgb]): void {
  const n = 6;
  const deep = 1.35;
  for (let i = 0; i < n; i++) {
    const a = lerp(x0, x1, i / n);
    const b = lerp(x0, x1, (i + 1) / n);
    const c = i % 2 ? pale : cloth;
    const p = (x: number, k: number, dy = 0): P3 => [x, y - 0.75 * k + dy, 0.05 + deep * k];
    g.quad(p(a, 1), p(b, 1), p(b, 0), p(a, 0), c);
    g.quad(p(b, 1, -0.03), p(a, 1, -0.03), p(a, 0, -0.03), p(b, 0, -0.03), shade(c, 0.62));
    g.quad(p(a, 1, -0.26), p(b, 1, -0.26), p(b, 1), p(a, 1), shade(c, 0.92));
  }
}

/** Slabs with railings in front of some of the flats, in the same bays on every floor. */
function balconies(g: GeoBuilder, half: number, t: Tower, wall: Rgb, trim: Rgb, rng: Rng): void {
  const pitchWanted = t.style === 2 ? 3 : 4.2;
  const n = Math.max(1, Math.round((half * 2) / pitchWanted));
  const pitch = (half * 2) / n;
  const every = rng.pick([2, 2, 3]);
  const shift = rng.int(0, 1);
  const floors = Math.round((t.tiers[0]!.y1 - t.foot) / STOREY);
  const rail = rng.chance(0.5) ? shade(wall, 0.8) : IRON;
  for (let i = shift; i < n; i += every) {
    const x = -half + (i + 0.5) * pitch;
    const w = pitch * 0.47;
    for (let f = 1; f < floors; f++) {
      const y = t.foot + f * STOREY + 0.1;
      g.box(x - w, y - 0.16, 0, x + w, y, 1.25, trim, { bottom: true });
      g.box(x - w, y + 0.1, 1.16, x + w, y + 0.98, 1.22, rail);
      for (const s of [-1, 1]) g.box(x + s * w - 0.03, y + 0.1, 0, x + s * w + 0.03, y + 0.98, 1.2, rail);
    }
  }
}

/** The monument in the square: steps, a plinth and a needle of stone. */
function obelisk(out: ChunkedBuilder): void {
  const s = CENTRE.spot(OBELISK.u, OBELISK.v);
  const g = out.for(s.x, s.z);
  g.at = frame(s.x, s.y + 0.07, s.z, s.angle);
  for (const [half, y0, y1] of [
    [4, -0.3, 0.22],
    [3.2, 0.22, 0.44],
    [2.4, 0.44, 0.9],
    [1.7, 0.9, 3.4],
    [1.95, 3.4, 3.8],
  ] as const) {
    g.box(-half, y0, -half, half, y1, half, STONE, { base: shade(STONE, 0.8), bottom: true });
  }
  const ring = (r: number, y: number): P3[] => [
    [-r, y, r],
    [r, y, r],
    [r, y, -r],
    [-r, y, -r],
  ];
  const a = ring(1.05, 3.8);
  const b = ring(0.62, 16.4);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    g.quad(a[i]!, a[j]!, b[j]!, b[i]!, shade(STONE, 0.95), shade(STONE, 1.12));
    g.tri(b[i]!, b[j]!, [0, 17.8, 0], rgb(0xe0b45c));
  }
}
