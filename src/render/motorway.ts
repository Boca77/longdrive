/** Tunnels, the central barrier, sign bridges and tall lamps of the motorway. */
import {
  type BufferGeometry,
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import { clamp, lerp } from '../core/math';
import type { GantryPanel } from '../world/dressing';
import { PORTAL_APRON, type Road } from '../world/roads';
import { PORTAL_ROOF } from '../world/terrain';
import { TUNNEL_HEIGHT, tunnelRise, type World } from '../world/world';
import { openAir } from './openAir';
import { bar, ellipsoid, lathe, sheet, steps, unit3 } from './curves';
import { blend, ChunkedBuilder, frame, type P3, type Rgb, rgb, shade } from './geo';

const STONE = rgb(0xd6bb98);
const STONE_DARK = rgb(0xab8f7c);
const COPING = rgb(0xeedcbf);
const CONCRETE = rgb(0xdccab0);
const STEEL = rgb(0xc9c6c4);
const LINING = rgb(0xd9c2a0);
const TILE = rgb(0xf0dfc0);
const LAMP = rgb(0xffe3a6);

const APRON = PORTAL_APRON;

/** Half the width of the lining, and the lateral positions its arch is cut at. */
const archLats = (road: Road): number[] => {
  const w = road.half + 1.4;
  return steps(-1, 1, 22).map((t) => w * Math.sin((t * Math.PI) / 2));
};

/** Everything that catches the sun: portals, barriers and steelwork. */
export function motorwayWorks(world: World, solid: ChunkedBuilder, lamplit: ChunkedBuilder): void {
  for (const road of world.roads.roads) portals(road, world, solid);
  for (const m of world.medians) barrier(m.road, m.from, m.to, solid, lamplit);
  for (const g of world.dressing.gantries) gantry(g.road, g.t, g.ahead, solid);
  for (const m of world.dressing.masts) mast(m, solid);
}

function portals(road: Road, world: World, solid: ChunkedBuilder): void {
  const { terrain } = world;
  for (const { at, dir } of road.portals()) {
    const p = road.at(at);
    const g = solid.for(p.x, p.z);
    g.reset();
    // Local plan: `deep` metres into the hill, `lat` to the right of the road.
    const point = (deep: number, lat: number): { x: number; z: number; ground: number; y: number } => {
      const o = road.offset(at + (dir * deep) / road.step, lat);
      return { x: o.x, z: o.z, y: o.y, ground: terrain.height(o.x, o.z) };
    };
    const wide = road.half + 7.6;
    const inner = road.half + 1.4;
    const lats = [...steps(-wide, -inner, 5), ...archLats(road).slice(1, -1), ...steps(inner, wide, 5)];
    /** Crown of the masonry: level over the arch, shoulders sloping down either side. */
    const crown = (lat: number): number =>
      TUNNEL_HEIGHT + 2 - Math.max(0, Math.abs(lat) - road.half - 2.4) * 0.72;
    const deeps = steps(-APRON, PORTAL_ROOF + 1, 6);
    const grass = rgb(0xa9ad55);
    const top = (deep: number, lat: number): number => {
      const q = point(deep, lat);
      return Math.max(q.y + crown(lat), q.ground + 0.12);
    };
    sheet(
      g,
      deeps.length,
      lats.length,
      (i, j) => {
        const d = deeps[i]!;
        const l = lats[j]!;
        const q = point(d, l);
        const h = top(d, l);
        const slope = (top(d + 0.5, l) - top(d - 0.5, l)) * dir;
        const lean = top(d, l + 0.5) - top(d, l - 0.5);
        const n = unit3([-p.tx * slope + p.tz * lean, 1, -p.tz * slope - p.tx * lean]);
        return { p: [q.x, h, q.z], n };
      },
      (v) => (v[1] > p.y + TUNNEL_HEIGHT + 2.4 ? grass : blend(STONE, grass, 0.55)),
    );
    // Flanks, down into the ground.
    for (const side of [-1, 1]) {
      const n: P3 = [-p.tz * side, 0, p.tx * side];
      sheet(
        g,
        deeps.length,
        2,
        (i, j) => {
          const q = point(deeps[i]!, side * wide);
          return { p: [q.x, j ? top(deeps[i]!, side * wide) : Math.min(q.ground, q.y) - 2, q.z], n };
        },
        STONE_DARK,
      );
    }
    // The face, in courses of alternating stone, with the arch cut out of it.
    const face: P3 = [-p.tx * dir, 0, -p.tz * dir];
    const out = (lat: number, y: number, by: number): P3 => {
      const q = point(-APRON - by, lat);
      return [q.x, q.y + y, q.z];
    };
    for (let j = 0; j < lats.length - 1; j++) {
      const a = lats[j]!;
      const b = lats[j + 1]!;
      const foot = (lat: number): number => {
        const abs = Math.abs(lat);
        if (abs <= inner - 1e-3) return tunnelRise(road, lat);
        return Math.min(-0.6, point(-APRON, lat).ground - p.y - 1.5);
      };
      const open = Math.abs(a + b) / 2 < inner;
      const fa = open && Math.abs(a) > inner - 1e-3 ? tunnelRise(road, a) : foot(a);
      const fb = open && Math.abs(b) > inner - 1e-3 ? tunnelRise(road, b) : foot(b);
      const rows = 5;
      for (let r = 0; r < rows; r++) {
        const y = (l: number, f: number, t: number): number => lerp(f, crown(l), t);
        const c = shade(STONE, r % 2 ? 0.94 : 1.02);
        sheet(
          g,
          2,
          2,
          (i, k) => ({
            p: out(k ? b : a, y(k ? b : a, k ? fb : fa, (r + i) / rows), 0),
            n: face,
          }),
          c,
        );
      }
    }
    // Moulded ring round the arch, and a coping along the crown.
    const ring = archLats(road);
    bar(
      g,
      [
        out(-inner, -0.4, 0.05),
        ...ring.map((l) => out(l, tunnelRise(road, l) + 0.18, 0.05)),
        out(inner, -0.4, 0.05),
      ],
      0.42,
      COPING,
      7,
    );
    bar(
      g,
      lats.map((l) => out(l, crown(l) + 0.08, -0.05)),
      0.36,
      COPING,
      7,
    );
    ellipsoid(g, out(0, TUNNEL_HEIGHT + 0.35, 0.25), [0.6, 0.85, 0.6], COPING, 12, 8);
  }
}

/** Precast barrier with sloping flanks, and reflectors that catch the eye at speed. */
function barrier(road: Road, from: number, to: number, solid: ChunkedBuilder, lamplit: ChunkedBuilder): void {
  const light = underLamps(road);
  const section = [
    [-0.32, -0.05],
    [-0.3, 0.1],
    [-0.14, 0.34],
    [-0.09, 0.96],
    [0.09, 0.96],
    [0.14, 0.34],
    [0.3, 0.1],
    [0.32, -0.05],
  ] as const;
  for (let i = from; i < to; i++) {
    const glow = light(i + 0.5);
    const g = (glow ? lamplit : solid).for(road.x[i]!, road.z[i]!);
    g.reset();
    const at = (t: number, k: number): P3 => {
      const [l, y] = section[k]!;
      const p = road.offset(t, l);
      return [p.x, p.y + y, p.z];
    };
    for (let k = 0; k < section.length - 1; k++) {
      const plain = shade(CONCRETE, k === 3 ? 1.06 : 0.9);
      const c = glow ? glow(plain) : plain;
      g.quad(at(i + 1, k), at(i, k), at(i, k + 1), at(i + 1, k + 1), c);
    }
    if (i % 4 === 0) {
      const p = road.offset(i, 0);
      g.at = frame(p.x, p.y, p.z, Math.atan2(p.tz, p.tx));
      g.box(-0.05, 0.96, -0.08, 0.05, 1.1, 0.08, rgb(0xf0a030));
    }
  }
  for (const [i, face] of [
    [from, -1],
    [to, 1],
  ] as const) {
    const p = road.offset(i, 0);
    const g = solid.for(p.x, p.z);
    g.at = frame(p.x, p.y, p.z, Math.atan2(p.tz, p.tx));
    // Rounded nose in warning stripes.
    lathe(
      g,
      [face * 0.1, 0, 0],
      [0, 1, 0],
      [
        [0.5, -0.05],
        [0.5, 0.5],
        [0.48, 0.52],
        [0.48, 1.0],
        [0.3, 1.12],
        [0, 1.14],
      ],
      18,
      [rgb(0xd9543f), rgb(0xd9543f), rgb(0xfdf4e3), rgb(0xfdf4e3), rgb(0xfdf4e3), rgb(0xfdf4e3)],
    );
  }
}

const GANTRY_HEIGHT = 6.6;

/** Lateral positions of a sign bridge's far post and near post, in its own direction of travel. */
const gantrySpan = (road: Road, ahead: 1 | -1): [number, number] => [ahead * 0.1, ahead * (road.half + 1.6)];

function gantry(road: Road, t: number, ahead: 1 | -1, solid: ChunkedBuilder): void {
  const p = road.at(t);
  const g = solid.for(p.x, p.z);
  g.reset();
  const [inside, outside] = gantrySpan(road, ahead);
  const at = (lat: number, y: number, along = 0): P3 => {
    const o = road.offset(t, lat);
    return [o.x + p.tx * along, o.y + y, o.z + p.tz * along];
  };
  bar(g, [at(outside, -0.6), at(outside, GANTRY_HEIGHT + 0.7)], 0.2, STEEL, 10);
  lathe(
    g,
    at(outside, -0.6),
    [0, 1, 0],
    [
      [0.55, 0],
      [0.5, 0.7],
      [0.25, 0.8],
    ],
    12,
    CONCRETE,
  );
  // Box truss cantilevered over the carriageway.
  const n = 9;
  for (const [y, d] of [
    [0, -0.35],
    [0, 0.35],
    [0.7, -0.35],
    [0.7, 0.35],
  ] as const) {
    bar(g, [at(outside, GANTRY_HEIGHT + y, d), at(inside, GANTRY_HEIGHT + y, d)], 0.06, STEEL, 6);
  }
  for (let i = 0; i < n; i++) {
    const a = lerp(outside, inside, i / n);
    const b = lerp(outside, inside, (i + 1) / n);
    for (const d of [-0.35, 0.35]) {
      const up = i % 2 ? 0.7 : 0;
      bar(g, [at(a, GANTRY_HEIGHT + up, d), at(b, GANTRY_HEIGHT + 0.7 - up, d)], 0.032, STEEL, 5);
    }
    bar(g, [at(b, GANTRY_HEIGHT, -0.35), at(b, GANTRY_HEIGHT, 0.35)], 0.03, STEEL, 5);
  }
}

function mast(m: { x: number; y: number; z: number; angle: number }, solid: ChunkedBuilder): void {
  const g = solid.for(m.x, m.z);
  g.at = frame(m.x, m.y, m.z, m.angle);
  bar(
    g,
    [
      [0, 0.9, 0],
      [0, 6, 0],
      [0, 11, 0],
    ],
    (t) => 0.13 - 0.06 * t,
    STEEL,
    8,
  );
  for (const s of [-1, 1]) {
    bar(
      g,
      steps(0, 1, 6).map((t): P3 => [0, 10.9 + 0.75 * Math.sin((t * Math.PI) / 2), s * 2.6 * t ** 1.4]),
      0.05,
      STEEL,
      6,
    );
    ellipsoid(g, [0, 11.6, s * 2.9], [0.16, 0.09, 0.48], rgb(0x8c8790), 10, 6);
    g.glow = 1;
    ellipsoid(g, [0, 11.55, s * 2.9], [0.12, 0.08, 0.4], LAMP, 10, 5);
    g.glow = 0;
  }
}

/** What every tunnel is lined with. */
export function createLinings(world: World): BufferGeometry[] {
  const tube = new ChunkedBuilder(180);
  for (const road of world.roads.roads) lining(road, tube);
  return tube.build();
}

/** The tunnel lining, lit by its own lamps rather than the sun, plus the faces of the sign bridges. */
export function createMotorway(world: World): Group {
  const group = new Group();
  const glow = new MeshBasicMaterial({ vertexColors: true });
  for (const geometry of createLinings(world)) {
    const mesh = new Mesh(geometry, glow);
    // Seen from within; its outside keeps the sun off the road.
    mesh.castShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  const faces = new Map<string, MeshLambertMaterial>();
  const plane = new PlaneGeometry(1, 1);
  for (const { road, t, ahead, panels } of world.dressing.gantries) {
    const [inside, outside] = gantrySpan(road, ahead);
    panels.forEach((panel, i) => {
      const lat = lerp(inside, outside, (i + 0.55) / panels.length);
      const o = road.offset(t, lat);
      const mesh = new Mesh(plane, panelMaterial(panel, faces));
      mesh.scale.set(4.6, 2.3, 1);
      // Towards the drivers it speaks to.
      const nx = -o.tx * ahead;
      const nz = -o.tz * ahead;
      mesh.position.set(o.x + nx * 0.45, o.y + GANTRY_HEIGHT + 0.5, o.z + nz * 0.45);
      mesh.rotation.y = Math.atan2(nx, nz);
      mesh.receiveShadow = true;
      group.add(mesh);
      const back = new Mesh(plane, backMaterial);
      back.scale.copy(mesh.scale);
      back.position.set(o.x + nx * 0.42, mesh.position.y, o.z + nz * 0.42);
      back.rotation.y = mesh.rotation.y + Math.PI;
      group.add(back);
    });
  }
  return group;
}

const backMaterial = openAir(new MeshLambertMaterial({ color: 0x9a959b }));

function panelMaterial(p: GantryPanel, cache: Map<string, MeshLambertMaterial>): MeshLambertMaterial {
  const key = `${p.text}|${p.arrow}`;
  const known = cache.get(key);
  if (known) return known;
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 384;
  const c = canvas.getContext('2d')!;
  c.fillStyle = p.exit ? '#f7ecd6' : '#33754f';
  const ink = p.exit ? '#2f3b52' : '#fff7e8';
  c.beginPath();
  c.roundRect(0, 0, 768, 384, 34);
  c.fill();
  c.strokeStyle = c.fillStyle = ink;
  c.lineWidth = 12;
  c.beginPath();
  c.roundRect(16, 16, 736, 352, 24);
  c.stroke();
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  c.font = '600 190px "Barlow Condensed", "Arial Narrow", sans-serif';
  c.fillText(p.text, 56, 204, 500);
  c.translate(660, 196);
  c.rotate(p.arrow === 'up' ? 0 : Math.PI / 4);
  c.beginPath();
  for (const [x, y] of [
    [0, -96],
    [66, -16],
    [22, -16],
    [22, 96],
    [-22, 96],
    [-22, -16],
    [-66, -16],
  ] as const) {
    c.lineTo(x, y);
  }
  c.fill();
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  const material = openAir(new MeshLambertMaterial({ map, alphaTest: 0.5 }));
  cache.set(key, material);
  return material;
}

const LAMP_EVERY = 14;

const sodium = (c: Rgb, k: number): Rgb => [c[0] * k * 1.12, c[1] * k * 0.92, c[2] * k * 0.66];

/** Brightness inside a tunnel by sample, height over the road and nearness to the crown (0..1). */
const tunnelLight =
  (from: number, to: number, step: number) =>
  (t: number, y: number, crown: number): number => {
    const s = (t - from) * step;
    const pool = 0.5 + 0.5 * Math.cos((s / LAMP_EVERY) * Math.PI * 2);
    // Daylight reaches a little way in.
    const mouth = Math.max(0, 1 - Math.max(0, Math.min(s, (to - t) * step)) / 22);
    return 0.3 + 0.2 * pool * (0.45 + 0.55 * crown) + 0.12 * clamp(y / 6, 0, 1) + 0.38 * mouth ** 1.5;
  };

/** Colours of things on the road inside a tunnel, under its lamps; null in the open. */
export function underLamps(road: Road): (t: number) => ((c: Rgb) => Rgb) | null {
  const mouths = road.portals();
  return (t) => {
    for (let m = 0; m < mouths.length; m += 2) {
      const from = mouths[m]!.at;
      const to = mouths[m + 1]!.at;
      if (t < from || t > to) continue;
      const pad = APRON / road.step;
      const k = tunnelLight(from - pad, to + pad, road.step)(t, 0, 1) * 1.55;
      return (c) => sodium(c, k);
    }
    return null;
  };
}

function lining(road: Road, tube: ChunkedBuilder): void {
  const mouths = road.portals();
  for (let m = 0; m < mouths.length; m += 2) {
    const from = mouths[m]!.at - APRON / road.step;
    const to = mouths[m + 1]!.at + APRON / road.step;
    const ring = archLats(road);
    const inner = road.half + 1.4;
    // Finer than the road samples, for pools of light between the lamps.
    const cuts = steps(from, to, Math.ceil((to - from) * 1.5));
    const lit = tunnelLight(from, to, road.step);
    const paint = (t: number, lat: number, y: number): Rgb => {
      const wall = y < 2.45;
      const base = wall ? (y < 0.5 ? shade(LINING, 0.55) : TILE) : LINING;
      const k = lit(t, y, 1 - Math.abs(lat) / inner);
      return sodium(base, k);
    };
    // From one edge of the road to the other: a raised footway, the wall, the arch, and down again.
    const section: [number, number][] = [
      [0.04 - road.half, -0.04],
      [0.01 - road.half, 0.13],
      [-inner, 0.16],
      [-inner, 0.5],
      [-inner, 0.52],
      [-inner, 1.5],
      ...ring.map((l): [number, number] => [l, tunnelRise(road, l)]),
      [inner, 1.5],
      [inner, 0.52],
      [inner, 0.5],
      [inner, 0.16],
      [road.half - 0.01, 0.13],
      [road.half - 0.04, -0.04],
    ];
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i]!;
      const b = cuts[i + 1]!;
      const o = road.at(a);
      const g = tube.for(o.x, o.z);
      const up: P3 = [0, 1, 0];
      const at = (t: number, k: number): P3 => {
        const [l, y] = section[k]!;
        const q = road.offset(t, l);
        return [q.x, q.y + y, q.z];
      };
      for (let k = 0; k < section.length - 1; k++) {
        const c = (t: number, j: number): Rgb => paint(t, section[j]![0], section[j]![1]);
        const v = g.vertex(at(a, k), up, c(a, k));
        g.vertex(at(b, k), up, c(b, k));
        g.vertex(at(b, k + 1), up, c(b, k + 1));
        g.vertex(at(a, k + 1), up, c(a, k + 1));
        g.face(v, v + 1, v + 2);
        g.face(v, v + 2, v + 3);
      }
    }
    // A double row of lamps along the crown.
    const length = (to - from) * road.step;
    for (let s = LAMP_EVERY; s < length - 4; s += LAMP_EVERY) {
      for (const side of [-1, 1]) {
        const p = road.offset(from + s / road.step, side * inner * 0.46);
        const g = tube.for(p.x, p.z);
        g.at = frame(p.x, p.y, p.z, Math.atan2(p.tz, p.tx));
        const y = tunnelRise(road, inner * 0.46) - 0.16;
        g.box(-1.3, y - 0.12, -0.2, 1.3, y, 0.2, [2.2, 1.75, 1.0], { bottom: true });
      }
    }
  }
}
