/** What the player builds: painted plywood on steel legs, and hoops with lights round them. */
import {
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type MeshLambertMaterial,
  RingGeometry,
  SphereGeometry,
} from 'three';
import { clamp, lerp, TAU } from '../core/math';
import {
  footing,
  type Footing,
  hollow,
  legsOf,
  type Piece,
  shapeOf,
  SLAB,
  toPiece,
  type Works,
} from '../world/works';
import { bar, ellipsoid, steps } from './curves';
import { blend, GeoBuilder, type P3, type Rgb, rgb, shade } from './geo';
import { surfaceMaterial } from './materials';

/** In the order of the numbers pieces keep. */
export const COAT_HEX = [0xd8402b, 0xf0b140, 0x1f8f8a, 0x4a63c4, 0x5a4a63] as const;

const PAPER = rgb(0xfdf3e0);
const INK = rgb(0x4a3f55);
const PLY = rgb(0xc89a63);
const STEEL = rgb(0x8d929c);
const BULB = rgb(0xffe2a0);

/** Metres between the seams of the boards. */
const BOARD = 1.2;
/** How far paint stands off what it is painted on. */
const PAINT = 0.03;
const STRIPE = 0.28;

/** The shape of a piece with its near edge at the origin, one driving along +x. */
export function pieceModel(p: Piece, ground: Footing): GeoBuilder {
  const g = new GeoBuilder();
  const coat = rgb(COAT_HEX[p.coat] ?? COAT_HEX[0]);
  if (p.kind === 'hoop') hoop(g, p, coat);
  else boards(g, p, coat);
  for (const l of legsOf(p, ground)) {
    const { u, v } = toPiece(p, l.x, l.z);
    g.cylinder(u, l.y0 - p.y - 0.4, v, 0.13, l.y1 - p.y + 0.05, 0.11, 8, STEEL, { cap: false });
    g.cylinder(u, l.y0 - p.y - 0.1, v, 0.3, l.y0 - p.y + 0.1, 0.24, 8, shade(STEEL, 0.75));
  }
  if (p.kind !== 'hoop') braces(g, p, ground);
  return g;
}

function boards(g: GeoBuilder, p: Piece, coat: Rgb): void {
  const { long, wide } = p;
  const half = wide / 2;
  const y = (u: number, v: number): number => footing(p, u, v) - p.y + shapeOf(p, u, v);
  const under = (u: number, v: number): number =>
    (hollow(p) ? y(u, v) : Math.min(y(u, v), footing(p, u, v) - p.y)) - SLAB;
  const at = (u: number, v: number, off = 0): P3 => [u, y(u, v) + off, v];
  // Boards lie across, and are bent to the shape in short lengths.
  const n = Math.max(2, Math.ceil(long / (BOARD / 2)));
  const us = steps(0, long, n);
  const vs = steps(-half, half, p.kind === 'bank' ? Math.max(4, Math.round(wide / 0.8)) : 2);
  const rim = blend(coat, PAPER, 0.12);
  for (let i = 0; i < n; i++) {
    const [a, b] = [us[i]!, us[i + 1]!];
    const board = Math.floor(i / 2);
    const tone = 0.93 + 0.13 * ((board * 0.618) % 1);
    const wood = shade(PLY, i % 2 ? tone : tone * 0.965);
    for (let j = 0; j + 1 < vs.length; j++) {
      const [c, d] = [vs[j]!, vs[j + 1]!];
      g.quad(at(a, d), at(b, d), at(b, c), at(a, c), wood);
    }
    // The sides in lengths that catch the light a little differently.
    const panel = shade(coat, Math.floor(a / 2.4) % 2 ? 0.9 : 1);
    for (const side of [1, -1]) {
      const v = half * side;
      const band = 0.2;
      const low = (u: number): number => Math.min(under(u, v), y(u, v) - band);
      const [p0, p1]: [P3, P3] = [
        [a, low(a), v],
        [b, low(b), v],
      ];
      const [m0, m1] = [at(a, v, -band), at(b, v, -band)];
      const [t0, t1] = [at(a, v), at(b, v)];
      if (side > 0) {
        g.quad(p0, p1, m1, m0, shade(panel, 0.78), panel);
        g.quad(m0, m1, t1, t0, PAPER);
      } else {
        g.quad(p1, p0, m0, m1, shade(panel, 0.78), panel);
        g.quad(m1, m0, t0, t1, PAPER);
      }
      // A painted line along either edge.
      const [o, k] = side > 0 ? [v - 0.1, v - 0.1 - STRIPE] : [v + 0.1 + STRIPE, v + 0.1];
      g.quad(at(a, o, PAINT), at(b, o, PAINT), at(b, k, PAINT), at(a, k, PAINT), rim);
    }
    g.quad([a, under(a, -half), -half], [b, under(b, -half), -half], [b, under(b, half), half], [a, under(a, half), half], shade(PLY, 0.5)); // prettier-ignore
  }
  // The two ends, that one would run into from behind in stripes.
  for (const far of [false, true]) {
    const u = far ? long : 0;
    const blocks = Math.max(2, Math.round(wide / 0.9));
    for (let i = 0; i < blocks; i++) {
      const [c, d] = [lerp(-half, half, i / blocks), lerp(-half, half, (i + 1) / blocks)];
      const lip = 0.34;
      const [bc, bd] = [under(u, c), under(u, d)];
      const [mc, md] = [Math.max(bc, y(u, c) - lip), Math.max(bd, y(u, d) - lip)];
      const face = (y0: number, y1: number, y2: number, y3: number, tint: Rgb, foot: Rgb): void =>
        far
          ? g.quad([u, y1, d], [u, y0, c], [u, y2, c], [u, y3, d], foot, tint)
          : g.quad([u, y0, c], [u, y1, d], [u, y3, d], [u, y2, c], foot, tint);
      const tint = i % 2 ? PAPER : coat;
      face(bc, bd, mc, md, shade(coat, 0.95), shade(coat, 0.7));
      face(mc, md, y(u, c), y(u, d), tint, tint);
    }
  }
  chevrons(g, p, at);
}

/** Arrows that point the way over it. */
function chevrons(g: GeoBuilder, p: Piece, at: (u: number, v: number, off?: number) => P3): void {
  const { long, wide } = p;
  const arm = clamp(wide * 0.26, 0.7, 2.6);
  const deep = arm * 0.75;
  const thick = arm * 0.42;
  const gap = Math.max(3.4, deep * 2.6);
  const count = Math.max(1, Math.floor((long - 0.8) / gap));
  const pad = (long - (count - 1) * gap - deep - thick) / 2;
  const parts = 4;
  for (let i = 0; i < count; i++) {
    const from = pad + i * gap;
    for (const side of [-1, 1])
      for (let k = 0; k < parts; k++) {
        const [s, t] = [k / parts, (k + 1) / parts];
        const u = (f: number): number => from + deep * (1 - f);
        const v = (f: number): number => side * arm * f;
        const corners: [P3, P3, P3, P3] = [
          at(u(s), v(s), PAINT),
          at(u(s) + thick, v(s), PAINT),
          at(u(t) + thick, v(t), PAINT),
          at(u(t), v(t), PAINT),
        ];
        const [a, b, c, d] = corners;
        if (side > 0) g.quad(d, c, b, a, PAPER);
        else g.quad(a, b, c, d, PAPER);
      }
  }
}

/** Crossed bars between legs that are long enough for it. */
function braces(g: GeoBuilder, p: Piece, ground: Footing): void {
  const legs = legsOf(p, ground).map((l) => ({ ...toPiece(p, l.x, l.z), y0: l.y0 - p.y, y1: l.y1 - p.y }));
  for (const a of legs) {
    // The next one along on the same side, and the one across.
    const ahead = legs
      .filter((b) => Math.abs(b.v - a.v) < 0.1 && b.u > a.u + 0.1)
      .sort((b, c) => b.u - c.u)[0];
    const across = legs.find((b) => Math.abs(b.u - a.u) < 0.1 && b.v > a.v + 0.1);
    for (const b of [ahead, across]) {
      if (!b || Math.min(a.y1 - a.y0, b.y1 - b.y0) < 1.8 || b.u - a.u > 9) continue;
      const [low, high] = [0.35, 0.15];
      g.beam([a.u, a.y0 + low, a.v], [b.u, b.y1 - high, b.v], 0.05, shade(STEEL, 0.9));
      g.beam([a.u, a.y1 - high, a.v], [b.u, b.y0 + low, b.v], 0.05, shade(STEEL, 0.9));
    }
  }
}

function hoop(g: GeoBuilder, p: Piece, coat: Rgb): void {
  const r = p.wide / 2 + 0.18;
  const mid = p.high + p.wide / 2;
  const on = (a: number, reach: number): P3 => [0, mid + Math.sin(a) * reach, Math.cos(a) * reach];
  const parts = 16;
  for (let i = 0; i < parts; i++) {
    const arc = steps((i / parts) * TAU, ((i + 1) / parts) * TAU, 4).map((a) => on(a, r));
    bar(g, arc, 0.2, i % 2 ? PAPER : coat, 8);
  }
  const bulbs = Math.round(p.wide * 2.5);
  g.glow = 1;
  for (let i = 0; i < bulbs; i++) {
    const [, y, z] = on(((i + 0.5) / bulbs) * TAU, r);
    for (const x of [-0.24, 0.24]) ellipsoid(g, [x, y, z], [0.09, 0.09, 0.09], BULB, 6, 4);
  }
  g.glow = 0;
  for (const side of [-1, 1]) {
    // Clasps that hold it to its posts.
    const z = side * (p.wide / 2 + 0.3);
    g.box(-0.2, mid - 0.35, z - 0.2, 0.2, mid + 0.35, z + 0.2, INK, { bottom: true });
  }
}

const DOTS = 46;

/** The pieces as they stand, the one being placed, and the way a car would fly off it. */
export class WorksView {
  readonly group = new Group();
  /** Only there while building. */
  readonly plans = new Group();
  private readonly solid = surfaceMaterial({ mottle: 0.06, snow: 0.35 });
  private readonly ghostly: MeshLambertMaterial;
  private readonly lit: MeshLambertMaterial;
  private readonly meshes = new Map<Piece, Mesh>();
  private held: { mesh: Mesh; key: string } | null = null;
  private readonly dots: InstancedMesh;
  private readonly mark: Mesh;
  private readonly m = new Matrix4();
  private time = 0;

  constructor(
    private readonly works: Works,
    private readonly ground: Footing,
  ) {
    this.ghostly = surfaceMaterial({ mottle: 0.06, transparent: true, opacity: 0.78 });
    this.lit = surfaceMaterial({ mottle: 0.06 });
    this.lit.emissive.setHex(0xf0b140);
    this.ghostly.emissive.setHex(0xfff3df);
    this.ghostly.emissiveIntensity = 0.12;
    const yellow = new MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.95 });
    this.dots = new InstancedMesh(new SphereGeometry(0.16, 8, 6), yellow, DOTS);
    this.dots.frustumCulled = false;
    this.mark = new Mesh(new RingGeometry(1.5, 2, 32).rotateX(-Math.PI / 2), yellow);
    this.plans.add(this.dots, this.mark);
    this.dots.visible = this.mark.visible = this.plans.visible = false;
    this.group.add(this.plans);
  }

  private build(p: Piece, material: MeshLambertMaterial): Mesh {
    const mesh = new Mesh(pieceModel(p, this.ground).build(), material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(p.x, p.y, p.z);
    mesh.rotation.y = -p.yaw;
    this.group.add(mesh);
    return mesh;
  }

  private drop(mesh: Mesh): void {
    this.group.remove(mesh);
    mesh.geometry.dispose();
  }

  /** Builds what is new and removes what is gone. `changed` is one that is no longer as it was. */
  sync(changed?: Piece): void {
    const { pieces, stored } = this.works;
    for (const [p, mesh] of this.meshes)
      if (p === changed || !pieces.includes(p)) {
        this.drop(mesh);
        this.meshes.delete(p);
      }
    for (const p of pieces) {
      let mesh = this.meshes.get(p);
      if (!mesh) this.meshes.set(p, (mesh = this.build(p, this.solid)));
      mesh.visible = !stored;
    }
  }

  /** Shows a piece that is still in the builder's hands, or none. */
  hold(p: Piece | null): void {
    const key = p ? JSON.stringify(p) : '';
    if (this.held?.key === key) return;
    if (this.held) this.drop(this.held.mesh);
    this.held = p ? { mesh: this.build(p, this.ghostly), key } : null;
  }

  /** Makes one stand out, or none. */
  choose(p: Piece | null): void {
    for (const [q, mesh] of this.meshes) mesh.material = q === p ? this.lit : this.solid;
  }

  /** Draws a way through the air, and where it comes down. */
  trace(way: readonly { x: number; y: number; z: number }[]): void {
    this.dots.visible = this.mark.visible = way.length > 1;
    if (way.length < 2) return;
    for (let i = 0; i < DOTS; i++) {
      const s = (i / (DOTS - 1)) * (way.length - 1);
      const k = Math.min(way.length - 2, Math.floor(s));
      const [a, b] = [way[k]!, way[k + 1]!];
      const t = s - k;
      this.m.makeTranslation(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
      this.dots.setMatrixAt(i, this.m);
    }
    this.dots.instanceMatrix.needsUpdate = true;
    const end = way[way.length - 1]!;
    this.mark.position.set(end.x, end.y + 0.15, end.z);
  }

  update(dt: number): void {
    this.time += dt;
    this.lit.emissiveIntensity = 0.24 + 0.12 * Math.sin(this.time * 5);
  }
}
