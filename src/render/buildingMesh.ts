import { Group, Mesh } from 'three';
import { clamp, Rng } from '../core/math';
import { CHURCH, FOUNTAIN } from '../world/scatter';
import { type Building, planFrame, planToWorld, townHeight } from '../world/town';
import type { World } from '../world/world';
import { blend, ChunkedBuilder, frame, type GeoBuilder, type P3, type Rgb, rgb, shade } from './geo';
import { surfaceMaterial } from './materials';

const GLASS = rgb(0x4c5f78);
const GLASS_LIT = rgb(0x8fa9bd);
const FRAME = rgb(0xfbf3e2);
const STONE = rgb(0xcdb394);
const EAVE = rgb(0x9b5a41);
const DOORS = [0x3d6d6b, 0x7d3f34, 0x4d6647, 0x7b5436, 0x3e5374].map(rgb);
const AWNINGS = [
  [0xd9543f, 0xfdf3df],
  [0x3b8583, 0xfdf3df],
  [0xe5a93c, 0xfdf3df],
  [0x55729b, 0xfdf3df],
].map(([a, b]) => [rgb(a!), rgb(b!)] as const);
const SHADOW_TINT: Rgb = [0.62, 0.55, 0.66];

/** Cheap baked occlusion: walls darken and cool towards the ground and under the eaves. */
const occlude = (c: Rgb, k: number): Rgb => [
  c[0] * (1 - k * (1 - SHADOW_TINT[0])),
  c[1] * (1 - k * (1 - SHADOW_TINT[1])),
  c[2] * (1 - k * (1 - SHADOW_TINT[2])),
];

const CHUNK = 100;

/** Where the parts of a building go. All three share one frame. */
interface Layers {
  /** Walls, roofs and everything big enough to cast a shadow. */
  shell: GeoBuilder;
  /** Windows with bars, louvres and flower boxes, for nearby streets. */
  fine: GeoBuilder;
  /** The same windows as a few flat panels, for the rest. */
  plain: GeoBuilder;
}

/** The town and the farmhouses, with window detail switched by distance. */
export class Buildings {
  readonly group = new Group();
  /** Beyond this, windows use the flat version. Metres. */
  detailDistance = 130;
  private readonly fine: { x: number; z: number; mesh: Mesh }[] = [];
  private readonly plain: { x: number; z: number; mesh: Mesh }[] = [];

  constructor(world: World) {
    const shell = new ChunkedBuilder(CHUNK);
    const fine = new ChunkedBuilder(CHUNK);
    const plain = new ChunkedBuilder(CHUNK);
    for (const b of [...world.buildings, ...world.scatter.farms]) {
      addBuilding({ shell: shell.for(b.x, b.z), fine: fine.for(b.x, b.z), plain: plain.for(b.x, b.z) }, b);
    }
    const c = planToWorld(CHURCH.u, CHURCH.v);
    const g = shell.for(c.x, c.z);
    addChurch(g, c.x, c.z);
    addFountain(g);

    const material = surfaceMaterial({ mottle: 0.05 });
    const add = (chunks: ChunkedBuilder, casts: boolean) =>
      chunks.buildPlaced().map(({ x, z, geometry }) => {
        const mesh = new Mesh(geometry, material);
        mesh.castShadow = casts;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
        return { x, z, mesh };
      });
    add(shell, true);
    this.fine = add(fine, false);
    this.plain = add(plain, false);
  }

  update(x: number, z: number): void {
    const near = (c: { x: number; z: number }): boolean =>
      Math.hypot(Math.max(0, Math.abs(c.x - x) - CHUNK / 2), Math.max(0, Math.abs(c.z - z) - CHUNK / 2)) <
      this.detailDistance;
    for (const c of this.fine) c.mesh.visible = near(c);
    for (const c of this.plain) c.mesh.visible = !near(c);
  }
}

/** A vertical wall from (x0,z0) to (x1,z1), seen with x0 on the left. */
function wall(
  g: GeoBuilder,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  h: number,
  color: Rgb,
  plinth: boolean,
): void {
  const strip = (y0: number, y1: number, c0: Rgb, c1: Rgb): void =>
    g.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], c0, c1);
  const low = plinth ? STONE : color;
  strip(-3, 0, occlude(low, 1), occlude(low, 1));
  strip(0, 0.7, occlude(low, 0.75), occlude(low, 0.4));
  strip(0.7, 2.2, occlude(color, 0.38), color);
  strip(2.2, h - 0.9, color, color);
  strip(h - 0.9, h, color, occlude(color, 0.55));
}

interface FacadeSpec {
  width: number;
  floors: number;
  shop: boolean;
  door: boolean;
  seed: number;
  shutter: Rgb;
  wall: Rgb;
}

/** Openings on one facade. The current frame has +x along it and +z out of it, origin centred. */
function facade(layers: Layers, f: FacadeSpec): void {
  const g = layers.shell;
  const rng = new Rng(f.seed);
  const bays = Math.max(1, Math.floor((f.width - 0.8) / 2.55));
  const pitch = f.width / bays;
  const doorBay = f.door ? rng.int(0, bays - 1) : -1;
  const awning = rng.pick(AWNINGS);
  const balconyFloor = rng.chance(0.42) ? rng.int(1, Math.max(1, f.floors - 1)) : -1;
  for (let floor = 0; floor < f.floors; floor++) {
    const y = floor * 3.05;
    for (let bay = 0; bay < bays; bay++) {
      const x = (bay + 0.5) * pitch - f.width / 2;
      if (floor === 0 && bay === doorBay) {
        door(g, x, rng.pick(DOORS));
        continue;
      }
      if (floor === 0 && f.shop) {
        shopFront(g, x, pitch * 0.42, awning);
        continue;
      }
      if (rng.chance(0.06)) continue;
      window(layers, x, y + (floor === 0 ? 1.15 : 1), floor === 0 ? 1.15 : 1.42, f.shutter, rng);
    }
    if (floor === balconyFloor) {
      const bay = rng.int(0, bays - 1);
      balcony(g, (bay + 0.5) * pitch - f.width / 2, y + 0.82, Math.min(1.25, pitch * 0.46), rng);
    }
    // String course between ground floor and upper floors.
    if (floor === 1 && f.width > 6) {
      g.box(-f.width / 2, y - 0.09, 0, f.width / 2, y + 0.09, 0.07, blend(f.wall, FRAME, 0.55));
    }
  }
}

function window(layers: Layers, x: number, y: number, h: number, shutter: Rgb, rng: Rng): void {
  const g = layers.fine;
  const w = 0.46;
  const z = 0.025;
  const y1 = y + h;
  // Surround, glass with a sky gradient, glazing bars.
  g.quad(
    [x - w - 0.09, y - 0.05, z],
    [x + w + 0.09, y - 0.05, z],
    [x + w + 0.09, y1 + 0.09, z],
    [x - w - 0.09, y1 + 0.09, z],
    FRAME,
  );
  const closed = rng.chance(0.16);
  const zz = z + 0.012;
  const flat = (x0: number, x1: number, low: number, high: number, at: number, c: Rgb, top = c): void =>
    layers.plain.quad([x0, low, at], [x1, low, at], [x1, high, at], [x0, high, at], c, top);
  flat(x - w - 0.12, x + w + 0.12, y - 0.13, y1 + 0.09, 0.05, FRAME);
  if (closed) flat(x - w, x + w, y, y1, 0.1, shutter);
  else {
    // Glazing bars are too thin to draw from afar, so lift the glass colour a little instead.
    flat(x - w, x + w, y, y1, 0.1, blend(GLASS, FRAME, 0.14), blend(GLASS_LIT, FRAME, 0.1));
    flat(x - w - 0.53, x - w - 0.07, y, y1, 0.1, shade(shutter, 0.92));
    flat(x + w + 0.07, x + w + 0.53, y, y1, 0.1, shade(shutter, 0.92));
  }
  if (closed) {
    g.quad([x - w, y, zz], [x + w, y, zz], [x + w, y1, zz], [x - w, y1, zz], shade(shutter, 0.92), shutter);
    g.box(x - 0.015, y, zz, x + 0.015, y1, zz + 0.02, shade(shutter, 0.6));
  } else {
    g.quad([x - w, y, zz], [x + w, y, zz], [x + w, y1, zz], [x - w, y1, zz], GLASS, GLASS_LIT);
    g.quad(
      [x - w, y1 - 0.17, zz + 0.004],
      [x + w, y1 - 0.17, zz + 0.004],
      [x + w, y1, zz + 0.004],
      [x - w, y1, zz + 0.004],
      shade(GLASS, 0.55),
    );
    g.quad(
      [x - 0.025, y, zz + 0.01],
      [x + 0.025, y, zz + 0.01],
      [x + 0.025, y1, zz + 0.01],
      [x - 0.025, y1, zz + 0.01],
      FRAME,
    );
    const my = y + h * 0.56;
    g.quad(
      [x - w, my, zz + 0.01],
      [x + w, my, zz + 0.01],
      [x + w, my + 0.05, zz + 0.01],
      [x - w, my + 0.05, zz + 0.01],
      FRAME,
    );
    for (const s of [-1, 1]) {
      const a = x + s * (w + 0.07);
      const b = x + s * (w + 0.53);
      g.box(Math.min(a, b), y - 0.03, z, Math.max(a, b), y1 + 0.03, 0.085, shutter, {
        base: shade(shutter, 0.86),
      });
      // Louvre shadow lines.
      for (let k = 1; k < 5; k++) {
        const ly = y + (h * k) / 5;
        g.quad(
          [Math.min(a, b) + 0.05, ly, 0.089],
          [Math.max(a, b) - 0.05, ly, 0.089],
          [Math.max(a, b) - 0.05, ly + 0.045, 0.089],
          [Math.min(a, b) + 0.05, ly + 0.045, 0.089],
          shade(shutter, 0.68),
        );
      }
    }
  }
  g.box(x - w - 0.14, y - 0.15, 0, x + w + 0.14, y - 0.04, 0.17, FRAME);
  if (!closed && rng.chance(0.2)) flowerBox(g, x, y - 0.04, w, 0.16, rng);
}

function flowerBox(g: GeoBuilder, x: number, y: number, w: number, z: number, rng: Rng): void {
  g.box(x - w, y, z - 0.13, x + w, y + 0.16, z + 0.07, rgb(0xb8623f));
  const bloom = rng.pick([0xe4573d, 0xf08f8a, 0xf6e6c8, 0xd9476a].map(rgb));
  const leaf = rgb(0x6f8f42);
  for (let i = 0; i < 6; i++) {
    const cx = x - w + ((i + 0.5) / 6) * 2 * w;
    const s = rng.range(0.09, 0.15);
    const c = i % 2 ? bloom : leaf;
    g.box(cx - s, y + 0.12, z - 0.08, cx + s, y + 0.2 + s, z + 0.1 + s * 0.4, c, { top: shade(c, 1.15) });
  }
}

function door(g: GeoBuilder, x: number, color: Rgb): void {
  const w = 0.62;
  const h = 2.35;
  g.box(x - w - 0.16, 0, 0, x + w + 0.16, h + 0.2, 0.06, STONE, { base: occlude(STONE, 0.5) });
  g.quad(
    [x - w, 0, 0.066],
    [x + w, 0, 0.066],
    [x + w, h, 0.066],
    [x - w, h, 0.066],
    shade(color, 0.75),
    color,
  );
  for (const s of [-1, 1]) {
    for (const [a, b] of [
      [0.25, 1.05],
      [1.2, 2.1],
    ] as const) {
      const c = x + s * w * 0.5;
      g.quad(
        [c - 0.2, a, 0.072],
        [c + 0.2, a, 0.072],
        [c + 0.2, b, 0.072],
        [c - 0.2, b, 0.072],
        shade(color, 1.3),
      );
    }
  }
  g.box(x - w - 0.3, -0.4, 0, x + w + 0.3, 0.06, 0.42, STONE);
}

function shopFront(g: GeoBuilder, x: number, w: number, awning: readonly [Rgb, Rgb]): void {
  g.quad(
    [x - w - 0.1, 0, 0.02],
    [x + w + 0.1, 0, 0.02],
    [x + w + 0.1, 2.5, 0.02],
    [x - w - 0.1, 2.5, 0.02],
    occlude(awning[0], 0.5),
    awning[0],
  );
  g.quad(
    [x - w, 0.45, 0.03],
    [x + w, 0.45, 0.03],
    [x + w, 2.35, 0.03],
    [x - w, 2.35, 0.03],
    shade(GLASS, 0.8),
    GLASS_LIT,
  );
  g.quad(
    [x - 0.03, 0.45, 0.04],
    [x + 0.03, 0.45, 0.04],
    [x + 0.03, 2.35, 0.04],
    [x - 0.03, 2.35, 0.04],
    FRAME,
  );
  // Striped awning with a scalloped front.
  const n = 7;
  const y0 = 2.78;
  const y1 = 2.28;
  const out = 1.15;
  const W = w + 0.16;
  for (let i = 0; i < n; i++) {
    const a = x - W + (i / n) * 2 * W;
    const b = x - W + ((i + 1) / n) * 2 * W;
    const c = awning[i % 2]!;
    g.quad([a, y1, out], [b, y1, out], [b, y0, 0.02], [a, y0, 0.02], c);
    g.quad([b, y1, out], [a, y1, out], [a, y0, 0.02], [b, y0, 0.02], shade(c, 0.62));
    g.quad([a, y1 - 0.22, out], [b, y1 - 0.22, out], [b, y1, out], [a, y1, out], c);
    g.quad([b, y1 - 0.22, out], [a, y1 - 0.22, out], [a, y1, out], [b, y1, out], shade(c, 0.62));
  }
}

function balcony(g: GeoBuilder, x: number, y: number, w: number, rng: Rng): void {
  g.box(x - w, y - 0.14, 0, x + w, y, 0.85, STONE, { bottom: true });
  const iron = rgb(0x5b5057);
  const n = Math.round(w * 9);
  for (let i = 0; i <= n; i++) {
    const a = x - w + 0.03 + (i / n) * (2 * w - 0.06);
    g.box(a - 0.014, y, 0.79, a + 0.014, y + 0.86, 0.818, iron);
  }
  g.box(x - w, y + 0.84, 0.77, x + w, y + 0.9, 0.84, iron);
  for (const s of [-1, 1]) {
    const e = x + s * (w - 0.02);
    g.box(e - 0.03, y + 0.84, 0, e + 0.03, y + 0.9, 0.84, iron);
    for (const z of [0.2, 0.4, 0.6]) g.box(e - 0.014, y, z, e + 0.014, y + 0.86, z + 0.028, iron);
  }
  if (rng.chance(0.6)) flowerBox(g, x, y, w * 0.7, 0.66, rng);
}

function addBuilding(layers: Layers, b: Building): void {
  const rng = new Rng(b.seed);
  const base = frame(b.x, b.base, b.z, b.angle);
  const g = layers.shell;
  g.at = base;
  const w = b.width / 2;
  const d = b.depth / 2;
  const h = b.height;
  const color = rgb(b.wall);
  const shutter = rgb(b.shutter);
  const plinth = rng.chance(0.55);
  wall(g, -w, d, w, d, h, color, plinth);
  wall(g, w, -d, -w, -d, h, color, plinth);
  wall(g, w, d, w, -d, h, color, plinth);
  wall(g, -w, -d, -w, d, h, color, plinth);

  const side = (angle: number, off: number, width: number, front: boolean, seed: number): void => {
    // Compose the building frame with a facade frame pushed out to the wall plane.
    const a = b.angle + angle;
    const lx = -Math.sin(angle) * off;
    const lz = Math.cos(angle) * off;
    const at = frame(b.x + lx * base.cos - lz * base.sin, b.base, b.z + lx * base.sin + lz * base.cos, a);
    layers.shell.at = layers.fine.at = layers.plain.at = at;
    facade(layers, {
      width,
      floors: b.floors,
      shop: front && b.shop,
      door: front,
      seed,
      shutter,
      wall: color,
    });
    g.at = base;
  };
  side(0, d, b.width, true, b.seed + 1);
  if (b.open.back) side(Math.PI, d, b.width, false, b.seed + 2);
  if (b.open.right) side(-Math.PI / 2, w, b.depth, false, b.seed + 3);
  if (b.open.left) side(Math.PI / 2, w, b.depth, false, b.seed + 4);

  roof(g, b, rng);
}

function roof(g: GeoBuilder, b: Building, rng: Rng): void {
  const w = b.width / 2;
  const d = b.depth / 2;
  const h = b.height;
  const tile = rgb(b.roofTint);
  const sunny = shade(tile, 1.08);
  const wallColor = rgb(b.wall);
  if (b.roof === 'terrace') {
    g.quad([-w, h - 0.02, d], [w, h - 0.02, d], [w, h - 0.02, -d], [-w, h - 0.02, -d], rgb(0xd9ae8b));
    const t = 0.24;
    const p = 0.85;
    const cap = blend(wallColor, FRAME, 0.6);
    g.box(-w, h - 0.02, d - t, w, h + p, d, wallColor, { top: cap });
    g.box(-w, h - 0.02, -d, w, h + p, -d + t, wallColor, { top: cap });
    g.box(-w, h - 0.02, -d + t, -w + t, h + p, d - t, wallColor, { top: cap });
    g.box(w - t, h - 0.02, -d + t, w, h + p, d - t, wallColor, { top: cap });
    if (rng.chance(0.55)) {
      const x = rng.range(-w * 0.4, w * 0.4);
      const z = rng.range(-d * 0.4, d * 0.2);
      g.cylinder(x, h, z, 0.62, h + 1.5, 0.62, 12, rgb(0xe9dcc4), { capColor: rgb(0xb9785a) });
    }
    if (rng.chance(0.5)) {
      // Pergola.
      const x = rng.range(-w * 0.3, w * 0.3);
      const wood = rgb(0x9a6a48);
      for (const px of [-1.4, 1.4])
        for (const pz of [0, 2.2])
          g.box(x + px - 0.06, h, pz - 0.06, x + px + 0.06, h + 2.2, pz + 0.06, wood);
      for (let i = 0; i < 6; i++)
        g.box(x - 1.6 + i * 0.6, h + 2.2, -0.3, x - 1.5 + i * 0.6, h + 2.3, 2.5, wood, { bottom: true });
    }
    return;
  }
  const o = 0.42;
  const rise = clamp(d * 0.44, 1.1, 2.4);
  const th = 0.16;
  const W = w + (b.open.left || b.open.right ? 0.3 : 0.02);
  const xl = -(b.open.left ? W : w + 0.02);
  const xr = b.open.right ? W : w + 0.02;
  const D = d + o;
  // Eaves sit slightly below the wall top because the slope continues outwards.
  const ye = h - (o * rise) / d;
  const ridge = h + rise;
  const hip = b.roof === 'hip' ? Math.min(d * 0.95, w * 0.8) : 0;
  const rl = xl + (b.open.left ? hip : 0);
  const rr = xr - (b.open.right ? hip : 0);

  g.quad([xl, ye + th, D], [xr, ye + th, D], [rr, ridge + th, 0], [rl, ridge + th, 0], tile, sunny);
  g.quad([xr, ye + th, -D], [xl, ye + th, -D], [rl, ridge + th, 0], [rr, ridge + th, 0], tile, sunny);
  // Fascia and soffit.
  g.quad([xl, ye, D], [xr, ye, D], [xr, ye + th, D], [xl, ye + th, D], EAVE);
  g.quad([xr, ye, -D], [xl, ye, -D], [xl, ye + th, -D], [xr, ye + th, -D], EAVE);
  g.quad([xl, ye, d - 0.05], [xr, ye, d - 0.05], [xr, ye, D], [xl, ye, D], shade(EAVE, 0.7));
  g.quad([xl, ye, -D], [xr, ye, -D], [xr, ye, -d + 0.05], [xl, ye, -d + 0.05], shade(EAVE, 0.7));
  const end = (x: number, r: number, s: 1 | -1, wx: number): void => {
    if (r !== x) {
      const a: P3 = [x, ye + th, s * D];
      const c: P3 = [x, ye + th, -s * D];
      g.tri(a, c, [r, ridge + th, 0], tile, sunny);
      g.quad([x, ye, s * D], [x, ye, -s * D], c, a, EAVE);
      return;
    }
    // Gable: plastered triangle, then the verge of the roof.
    g.tri([wx, h - 0.01, s * d], [wx, h - 0.01, -s * d], [wx, ridge, 0], wallColor);
    for (const z of [1, -1]) {
      const lo: P3 = [x, ye, z * D];
      const hi: P3 = [x, ridge, 0];
      const lo2: P3 = [x, ye + th, z * D];
      const hi2: P3 = [x, ridge + th, 0];
      if (z * s > 0) g.quad(lo, hi, hi2, lo2, EAVE);
      else g.quad(hi, lo, lo2, hi2, EAVE);
    }
  };
  end(xr, rr, 1, w);
  end(xl, rl, -1, -w);
  // Ridge tiles.
  g.box(rl, ridge + th - 0.06, -0.12, rr, ridge + th + 0.07, 0.12, shade(tile, 0.86));
  // Rows of tiles, suggested by a few raised courses.
  const courses = 4;
  for (let i = 1; i <= courses; i++) {
    const t = i / (courses + 1);
    const y = ye + th + (ridge - ye) * t;
    const zz = D * (1 - t);
    const cl = xl + (rl - xl) * t;
    const cr = xr + (rr - xr) * t;
    const lift = 0.035;
    for (const s of [1, -1]) {
      const a: P3 = [cl, y + lift - 0.05, s * (zz + 0.09)];
      const b1: P3 = [cr, y + lift - 0.05, s * (zz + 0.09)];
      const c1: P3 = [cr, y + lift, s * zz];
      const d1: P3 = [cl, y + lift, s * zz];
      if (s > 0) g.quad(a, b1, c1, d1, shade(tile, 0.8));
      else g.quad(b1, a, d1, c1, shade(tile, 0.8));
    }
  }
  if (rng.chance(0.6)) {
    const x = rng.range(rl + 0.6, Math.max(rl + 0.7, rr - 0.6));
    const z = rng.range(-d * 0.45, d * 0.2);
    const y = ridge - (Math.abs(z) / d) * rise;
    g.box(x - 0.32, y - 0.6, z - 0.26, x + 0.32, y + 0.95, z + 0.26, wallColor);
    g.box(x - 0.4, y + 0.95, z - 0.34, x + 0.4, y + 1.06, z + 0.34, tile, { bottom: true });
  }
  if (rng.chance(0.3)) {
    const x = rng.range(-w * 0.6, w * 0.6);
    const y = ridge + 0.1;
    const metal = rgb(0x7c7480);
    g.box(x - 0.02, y, -0.02, x + 0.02, y + 1.7, 0.02, metal);
    for (let i = 0; i < 3; i++)
      g.box(
        x - 0.45 + i * 0.1,
        y + 1.2 + i * 0.2,
        -0.015,
        x + 0.45 - i * 0.1,
        y + 1.23 + i * 0.2,
        0.015,
        metal,
        { bottom: true },
      );
  }
}

function addChurch(g: GeoBuilder, x: number, z: number): void {
  const { angle } = planFrame(CHURCH.u, CHURCH.v);
  // Facade looks north, onto the plaza.
  const y = townHeight(x, z) + 0.05;
  g.at = frame(x, y, z, angle + Math.PI);
  const wallColor = rgb(0xf5e6c8);
  const trim = rgb(0xe0b98d);
  const tile = rgb(0xc85f38);
  const w = CHURCH.width / 2 - 3.2;
  const d = CHURCH.depth / 2;
  const h = 9.5;
  // The nave sits left of the bell tower.
  const cx = 2.6;
  g.at = frame(x + Math.cos(angle + Math.PI) * cx, y, z + Math.sin(angle + Math.PI) * cx, angle + Math.PI);
  wall(g, -w, d, w, d, h, wallColor, true);
  wall(g, w, -d, -w, -d, h, wallColor, true);
  wall(g, w, d, w, -d, h, wallColor, true);
  wall(g, -w, -d, -w, d, h, wallColor, true);
  const ridge = h + 3.4;
  const o = 0.5;
  g.quad(
    [w + o, h - 0.32, d + 0.3],
    [w + o, h - 0.32, -d - 0.3],
    [0, ridge, -d - 0.3],
    [0, ridge, d + 0.3],
    tile,
    shade(tile, 1.1),
  );
  g.quad(
    [-w - o, h - 0.32, -d - 0.3],
    [-w - o, h - 0.32, d + 0.3],
    [0, ridge, d + 0.3],
    [0, ridge, -d - 0.3],
    tile,
    shade(tile, 1.1),
  );
  for (const s of [1, -1] as const) {
    const zz = s * d;
    if (s > 0) g.tri([-w, h, zz], [w, h, zz], [0, ridge - 0.1, zz], wallColor);
    else g.tri([w, h, zz], [-w, h, zz], [0, ridge - 0.1, zz], wallColor);
  }
  // Portal, pilasters and rose window.
  for (const px of [-w + 0.35, w - 0.35]) g.box(px - 0.35, 0, d, px + 0.35, h, d + 0.22, trim);
  g.box(-w - 0.1, h - 0.5, d, w + 0.1, h, d + 0.3, trim, { bottom: true });
  g.box(-1.5, 0, d, 1.5, 3.9, d + 0.24, trim);
  g.quad(
    [-1.05, 0, d + 0.25],
    [1.05, 0, d + 0.25],
    [1.05, 3.3, d + 0.25],
    [-1.05, 3.3, d + 0.25],
    rgb(0x7a4431),
    rgb(0x96583d),
  );
  const disc = (cy: number, r: number, zz: number, c: Rgb, n = 20): void => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const b = ((i + 1) / n) * Math.PI * 2;
      g.tri(
        [0, cy, zz],
        [Math.cos(a) * r, cy + Math.sin(a) * r, zz],
        [Math.cos(b) * r, cy + Math.sin(b) * r, zz],
        c,
      );
    }
  };
  disc(6.6, 1.35, d + 0.03, trim);
  disc(6.6, 1.05, d + 0.05, rgb(0x56708c));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    const dx = Math.cos(a) * 1.05;
    const dy = Math.sin(a) * 1.05;
    g.beam([-dx, 6.6 - dy, d + 0.05], [dx, 6.6 + dy, d + 0.05], 0.04, trim);
  }
  for (let i = 0; i < 3; i++)
    g.box(-2.4 + i * 0.3, -0.3, d, 2.4 - i * 0.3, 0.12 + i * 0.0, d + 1.5 - i * 0.45, STONE);

  // Campanile.
  const tx = -5.6;
  const cos = Math.cos(angle + Math.PI);
  const sin = Math.sin(angle + Math.PI);
  const lz = -d + 2.6;
  g.at = frame(x + tx * cos - lz * sin, y, z + tx * sin + lz * cos, angle + Math.PI);
  const t = 2.1;
  const top = 19;
  for (const [x0, z0, x1, z1] of [
    [-t, t, t, t],
    [t, -t, -t, -t],
    [t, t, t, -t],
    [-t, -t, -t, t],
  ] as const) {
    wall(g, x0, z0, x1, z1, top, wallColor, true);
  }
  for (const by of [6.3, 12.6, top])
    g.box(-t - 0.18, by - 0.2, -t - 0.18, t + 0.18, by + 0.2, t + 0.18, trim, { bottom: true });
  // Open belfry.
  const bt = top + 4;
  for (const px of [-1, 1])
    for (const pz of [-1, 1])
      g.box(
        px * (t - 0.4) - 0.4,
        top,
        pz * (t - 0.4) - 0.4,
        px * (t - 0.4) + 0.4,
        bt,
        pz * (t - 0.4) + 0.4,
        wallColor,
      );
  g.box(-t, bt - 0.7, -t, t, bt, t, wallColor, { bottom: true });
  g.box(-t - 0.25, bt, -t - 0.25, t + 0.25, bt + 0.35, t + 0.25, trim, { bottom: true });
  g.cylinder(0, top + 1.7, 0, 0.75, top + 2.9, 0.35, 12, rgb(0xb98a45));
  const s = t + 0.3;
  const apex: P3 = [0, bt + 4.6, 0];
  const sy = bt + 0.35;
  g.tri([-s, sy, s], [s, sy, s], apex, tile, shade(tile, 1.15));
  g.tri([s, sy, s], [s, sy, -s], apex, tile, shade(tile, 1.15));
  g.tri([s, sy, -s], [-s, sy, -s], apex, tile, shade(tile, 1.15));
  g.tri([-s, sy, -s], [-s, sy, s], apex, tile, shade(tile, 1.15));
  g.box(-0.04, bt + 4.4, -0.04, 0.04, bt + 6, 0.04, rgb(0x5b5057));
  g.box(-0.4, bt + 5.3, -0.04, 0.4, bt + 5.4, 0.04, rgb(0x5b5057), { bottom: true });
  // Clock faces.
  for (let k = 0; k < 4; k++) {
    const a = angle + Math.PI + (k * Math.PI) / 2;
    g.at = frame(x + tx * cos - lz * sin, y + 9, z + tx * sin + lz * cos, a);
    disc(6.8, 0.95, t + 0.03, rgb(0xfbf3e2));
    g.beam([0, 6.8, t + 0.06], [0, 7.5, t + 0.06], 0.035, rgb(0x5b5057));
    g.beam([0, 6.8, t + 0.06], [0.45, 6.6, t + 0.06], 0.045, rgb(0x5b5057));
  }
}

function addFountain(g: GeoBuilder): void {
  const p = planToWorld(FOUNTAIN.u, FOUNTAIN.v);
  g.at = frame(p.x, townHeight(p.x, p.z) + 0.05, p.z);
  const stone = rgb(0xe8d3b0);
  const water = rgb(0x69b7bd);
  g.cylinder(0, -0.3, 0, 3.9, 0.12, 3.9, 28, shade(stone, 0.85));
  g.cylinder(0, 0, 0, 3.4, 0.75, 3.45, 28, stone, { capColor: stone });
  g.cylinder(0, 0.7, 0, 3.05, 0.77, 3.05, 28, water, { capColor: water });
  g.cylinder(0, 0.7, 0, 0.42, 2, 0.32, 12, stone);
  g.cylinder(0, 1.85, 0, 0.5, 2.15, 1.45, 20, stone, { capColor: water });
  g.cylinder(0, 2.1, 0, 0.2, 2.9, 0.12, 10, stone);
  g.cylinder(0, 2.85, 0, 0.16, 3.05, 0.55, 14, stone, { capColor: water });
}
