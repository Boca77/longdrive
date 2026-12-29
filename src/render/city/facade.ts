/**
 * Walls of high buildings. Hundreds of windows each, so they are painted by a shader on a few big
 * panes instead of being modelled: bays and storeys, glass that mirrors the sky, and lights that
 * come on at night in some rooms and not in others.
 */
import {
  BufferAttribute,
  BufferGeometry,
  type MeshLambertMaterial,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import type { Spot } from '../curves';
import type { Frame, Rgb } from '../geo';
import { MIRRORED_GLSL, SKY_GLSL, skyUniforms } from '../light';
import { surfaceMaterial } from '../materials';

/** Beyond the styles of `TowerStyle`: the shops at the foot, and wall without windows. */
export const SHOPS = 5;
export const BLANK = 6;
/** Added to the number of a building that is put together from panels: no arches, no flowers, but joints. */
export const PANELS = 4096;
/** The same for one that is merely plain: neither arches nor flowers nor joints. */
export const PLAIN = 8192;
/** Added to that where red walls are of large hollow bricks that still wait for their plaster. */
export const HOLLOW = 16384;
/**
 * The same where whoever owns a flat has seen to the wall outside it: other colours here and there, on new insulation,
 * and the old plaster coming off beside it.
 */
export const OWNERS = 32768;
/**
 * And for a pane that lies in a real opening: the same room as the wall would show at that place, with its curtains and
 * its lamp, but no frame, no shutter and no reveal, for those have been built round it.
 */
export const OPEN = 131072;
/**
 * And for houses that are built out from close by: the luck of the house, that decides on the colour of its frames and
 * whether it has shutters, is then drawn in a way that gives the same number here, see `luckOf` in `fittings.ts`.
 */
export const STEADY = 65536;

/** Width of a bay in metres, by style. */
export const BAYS = [1.9, 2.7, 3, 4.2, 2.3, 4.2, 4] as const;

/** Collects panes of wall, each with its place in the grid of windows. */
export class FacadeBuilder {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  /** Bay, storey, style, and a whole number to tell buildings apart. */
  private readonly face: number[] = [];
  /** How many metres a bay and a storey have, and at which storey the wall ends. */
  private readonly size: number[] = [];
  private readonly idx: number[] = [];

  /**
   * A stretch of wall that may bend, and lean if `high` is not right above `low`. Its windows are
   * spread over its length, or make up as many bays as asked.
   */
  band(
    at: Frame,
    low: readonly Spot[],
    high: readonly Spot[],
    f0: number,
    f1: number,
    style: number,
    seed: number,
    c0: Rgb,
    c1: Rgb = c0,
    wanted?: number,
  ): void {
    const along = [0];
    for (let i = 1; i < low.length; i++) {
      const [a, b] = [low[i - 1]!.p, low[i]!.p];
      along.push(along[i - 1]! + Math.hypot(b[0] - a[0], b[2] - a[2]));
    }
    const length = along.at(-1)!;
    const bays = wanted ?? Math.max(1, Math.round(length / BAYS[style]!));
    const start = this.pos.length / 3;
    const tall = Math.hypot(...[0, 1, 2].map((k) => high[0]!.p[k]! - low[0]!.p[k]!));
    const size = [length / bays, tall / Math.max(0.05, Math.abs(f1 - f0)), f1] as const;
    const put = ({ p, n }: Spot, bay: number, floor: number, c: Rgb): void => {
      this.pos.push(at.x + p[0] * at.cos - p[2] * at.sin, at.y + p[1], at.z + p[0] * at.sin + p[2] * at.cos);
      this.nor.push(n[0] * at.cos - n[2] * at.sin, n[1], n[0] * at.sin + n[2] * at.cos);
      this.col.push(c[0], c[1], c[2], 1);
      this.face.push(bay, floor, style, seed);
      this.size.push(...size);
    };
    low.forEach((s, i) => {
      const bay = (along[i]! / length) * bays;
      put(s, bay, f0, c0);
      put(high[i]!, bay, f1, c1);
    });
    for (let i = 0; i < low.length - 1; i++) {
      const k = start + i * 2;
      this.idx.push(k, k + 2, k + 3, k, k + 3, k + 1);
    }
  }

  /**
   * A piece of a wall, so that something can be cut out of it: what is painted on the piece is what `band` would have
   * there. `bays` and `floors` say where it lies in the grid, `size` how wide a bay is, how high a storey, and at
   * which storey the whole wall ends.
   */
  piece(
    at: Frame,
    [a, b]: readonly [Spot, Spot],
    y1: number,
    bays: readonly [number, number],
    floors: readonly [number, number],
    size: readonly [number, number, number],
    style: number,
    seed: number,
    c: Rgb,
  ): void {
    const start = this.pos.length / 3;
    for (const [i, { p, n }] of [a, b].entries())
      for (const [j, y] of [p[1], y1].entries()) {
        this.pos.push(at.x + p[0] * at.cos - p[2] * at.sin, at.y + y, at.z + p[0] * at.sin + p[2] * at.cos);
        this.nor.push(n[0] * at.cos - n[2] * at.sin, n[1], n[0] * at.sin + n[2] * at.cos);
        this.col.push(c[0], c[1], c[2], 1);
        this.face.push(bays[i as 0 | 1], floors[j as 0 | 1], style, seed);
        this.size.push(...size);
      }
    this.idx.push(start, start + 2, start + 3, start, start + 3, start + 1);
  }

  get empty(): boolean {
    return this.idx.length === 0;
  }

  /** Corners of triangles so far, to know later which of them belong to what. */
  get corners(): number {
    return this.idx.length;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 4));
    g.setAttribute('aFace', new BufferAttribute(new Float32Array(this.face), 4));
    g.setAttribute('aSize', new BufferAttribute(new Float32Array(this.size), 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** How high an opening is at one place along it, and whether a spot on the wall lies in it. */
const OPENINGS = /* glsl */ `
float lintel(float x, vec4 r, float arch) {
  float o = clamp((x - (r.x + r.y) * 0.5) / max((r.y - r.x) * 0.5, 0.01), -1.0, 1.0);
  return r.w + arch * 0.55 - arch * (1.0 - sqrt(max(1.0 - o * o, 0.0)));
}
float openAt(vec2 q, vec4 r, float arch, vec2 e) {
  vec2 low = smoothstep(r.xz - e * 0.5, r.xz + e * 0.5, q);
  vec2 top = vec2(r.y, lintel(q.x, r, arch));
  vec2 high = 1.0 - smoothstep(top - e * 0.5, top + e * 0.5, q);
  return low.x * low.y * high.x * high.y;
}`;

const WINDOWS = /* glsl */ `
#include <color_fragment>
float paneAt = 0.0;
float paneLit = 0.0;
vec3 paneGlow = vec3(1.0, 0.66, 0.34);
vec3 paneShop = vec3(0.0);
float paneKeep = 0.0;
{
  // Whole numbers, so that no two pixels of a room disagree.
  float style = floor(vFace.z + 0.5);
  float open_ = step(131071.5, vFace.w);
  float steady = step(65535.5, vFace.w - open_ * 131072.0);
  float marks = vFace.w - open_ * 131072.0 - steady * 65536.0;
  float flats = step(32767.5, marks);
  marks -= flats * 32768.0;
  float hollow = step(16383.5, marks);
  marks -= hollow * 16384.0;
  float plain = step(8191.5, marks);
  float panels = step(4095.5, marks - plain * 8192.0);
  float seed = floor(marks + 0.5) - panels * 4096.0 - plain * 8192.0;
  // Small, and without a remainder, so that the graphics card has no rounding of its own to add.
  seed = steady > 0.5 ? (seed - 211.0 * floor((seed + 0.5) / 211.0)) * 0.25 : seed * 0.371;
  vec2 room = floor(vFace.xy);
  vec2 f = vFace.xy - room;
  vec2 px = fwidth(vFace.xy);

  // Which way the wall faces, which way is along it, and how many metres a bay and a storey have.
  vec3 toEye = cameraPosition - vSurfacePos;
  vec3 n0 = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
  vec3 along = normalize(cross(vec3(0.0, 1.0, 0.0), n0) + vec3(1e-6, 0.0, 0.0));
  vec2 size = clamp(vSize.xy, vec2(0.3), vec2(60.0));
  vec2 pm = px * size;
  vec2 metre = vFace.xy * size;
  vec3 look = normalize(toEye);
  // Into the wall, for each metre of depth.
  float facing = max(dot(look, n0), 0.12);
  vec2 slant = -vec2(dot(look, along), look.y) / facing;
  float sunOn = dot(uSunDir, n0);
  vec2 sunSlant = vec2(dot(uSunDir, along), uSunDir.y) / max(sunOn, 0.08);

  float house = steady > 0.5 ? hash12(vec2(seed, 7.0)) : fract(sin(seed * 12.9898) * 43758.5453);
  // Left, right, bottom and top of the glass within its bay.
  vec4 r = style < 0.5 ? vec4(0.035, 0.965, 0.2, 0.975)
         : style < 1.5 ? vec4(0.27, 0.73, 0.2, 0.8)
         : style < 2.5 ? vec4(0.2, 0.8, 0.24, 0.8)
         : style < 3.5 ? vec4(-1.0, 2.0, 0.3, 0.84)
         : style < 4.5 ? vec4(0.22, 0.78, 0.07, 0.97)
         : style < 5.5 ? vec4(0.04, 0.96, 0.1, 0.8)
         : vec4(2.0, 3.0, 2.0, 3.0);
  // In plain walls the sills are as high as a table, and behind some of the windows there is but a bathroom.
  if (plain + panels > 0.5 && style > 0.5 && style < 2.5) {
    float half_ = mix(0.2, 0.29, house);
    r = vec4(0.5 - half_, 0.5 + half_, 0.32, 0.82);
    if (hash12(vec2(room.x * 1.7, seed * 3.1)) < 0.14) r = vec4(0.39, 0.61, 0.52, 0.82);
  }
  // Some houses have round-headed windows.
  float arch = panels + plain < 0.5 && style > 0.5 && style < 2.5 && fract(seed * 7.31) > 0.42 ? 0.17 : 0.0;
  // Too small to tell apart: give way to their average.
  float near = 1.0 - smoothstep(0.3, 0.75, max(px.x, px.y));
  float share = style > 5.5 ? 0.0 : (min(r.y, 1.0) - max(r.x, 0.0)) * (r.w - r.z);
  vec2 e = max(px, vec2(0.004));
  float head = lintel(f.x, r, arch);
  float opening = max(openAt(f, r, arch, e), open_);

  float h = hash12(room + seed * 17.3);
  float k = hash12(room.yx * 1.7 + seed * 5.1);
  vec3 wall = diffuseColor.rgb;
  // Which way the wall leans, along it and upwards: whatever stands out catches the light on one side.
  vec2 relief = vec2(0.0);
  float detail = 1.0 - smoothstep(0.02, 0.09, max(pm.x, pm.y));
  if (flats > 0.5 && style > 0.5 && style < 4.5) {
    // Two or three windows belong to a flat. Some have been given insulation of their own, in whatever colour there was.
    float wide = 2.0 + step(0.5, house);
    vec2 flat_ = vec2(floor((room.x + floor(house * 7.0)) / wide), room.y);
    float who = hash12(flat_ + seed * 2.3);
    if (who < 0.11) {
      float dye = fract(who * 191.0);
      float bright = dot(wall, vec3(0.3, 0.59, 0.11));
      vec3 paint = dye < 0.3 ? vec3(1.12, 1.08, 1.0) : dye < 0.5 ? vec3(1.2, 1.0, 0.68) : dye < 0.65 ? vec3(0.86, 1.02, 0.84)
        : dye < 0.8 ? vec3(1.14, 0.88, 0.74) : vec3(0.92, 0.95, 0.98);
      wall = mix(wall, clamp(bright, 0.24, 0.5) * paint, 0.8);
      // It is as thick as a hand, so its edges show.
      vec2 in_ = vec2(fract((room.x + floor(house * 7.0)) / wide) * wide + f.x, f.y) * size;
      vec2 edge = min(in_, vec2(wide, 1.0) * size - in_);
      float close_ = 1.0 - smoothstep(0.02, 0.06 + max(pm.x, pm.y), min(edge.x, edge.y));
      wall *= 1.0 - 0.3 * close_ * near;
    }
  }

  // --- What the wall is made of ---
  float redness = step(wall.b * 1.55, wall.r) * step(wall.g * 1.25, wall.r);
  if (panels < 0.5 && redness > 0.5 && style > 1.5) {
    // Bricks, or the larger hollow ones of a house that waits for its plaster, with mortar between them.
    vec2 b = hollow > 0.5 ? vec2(0.26, 0.2) : vec2(0.255, 0.075);
    vec2 q = metre / b;
    q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 cell = floor(q);
    vec2 w = max(pm / b, vec2(0.001));
    float fineness = 1.0 - smoothstep(0.35, 0.9, max(w.x, w.y));
    vec2 gap = vec2(0.011) / b;
    vec2 d = 0.5 - abs(fract(q) - 0.5);
    vec2 on = smoothstep(gap * 0.5 - w * 0.5, gap * 0.5 + w * 0.5 + 0.02, d);
    float brick = on.x * on.y;
    float each = hash12(cell + seed);
    vec3 baked = wall * (0.78 + 0.42 * each) * mix(vec3(1.0), vec3(0.72, 0.66, 0.7), step(0.88, each));
    vec3 mortar = mix(vec3(dot(wall, vec3(0.33))), vec3(0.5, 0.47, 0.43), 0.65);
    // The lower edge of each lies in the shade of itself.
    baked *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.3, fract(q.y))) ;
    wall = mix(wall * 0.95, mix(mortar, baked, brick), fineness);
    // Each stands out a little from its mortar, and none is quite in line with the others.
    vec2 arris = (1.0 - smoothstep(gap * 0.5, gap * 2.2 + w, d)) * sign(fract(q) - 0.5);
    relief += (arris * vec2(0.5, 0.6) + (vec2(each, fract(each * 57.0)) - 0.5) * 0.12) * fineness * step(style, 5.5);
  } else {
    // Plaster: rough, and unevenly put on.
    float fine = 1.0 - smoothstep(0.02, 0.12, max(pm.x, pm.y));
    float rough = texture2D(uBrush, metre * 0.31 + seed).a - 0.5;
    wall *= 1.0 + rough * 0.16 * fine;
  }

  if (style < 5.5) {
    // --- The opening: how deep it is, and what of the way in one sees from here ---
    float deep = (style < 0.5 ? 0.02 : style > 4.5 ? 0.22 : style > 2.5 ? 0.16 : 0.2 + 0.1 * house) * near * (1.0 - open_);
    vec2 at = f + slant * deep / size;
    float glassy = max(openAt(at, r, arch, e), open_);
    vec2 g = (at - r.xz) / max(r.yw - r.xz, vec2(0.01));
    if (style > 2.5 && style < 3.5) g.x = fract(at.x);
    vec2 whole = (r.yw - r.xz) * size;
    if (style > 2.5 && style < 3.5) whole.x = size.x;
    vec2 pg = pm;
    // Sunlight falls in at a slant: the lintel and one side throw their shade on the glass.
    vec2 lit_ = at + sunSlant * deep / size;
    float sunny = sunOn > 0.02 ? openAt(lit_, r, arch, e) : 0.0;
    float shadeOn = mix(1.0, sunOn > 0.02 ? 0.42 : 0.82, (1.0 - sunny) * near * step(0.5, style));

    // --- The room behind it ---
    vec3 inRoom = vec3((style > 2.5 && style < 3.5 ? fract(at.x) : at.x) * size.x, at.y * size.y, 0.0);
    vec3 way = vec3(slant, 1.0);
    vec3 box = vec3(size, style > 4.5 ? 5.0 : 3.6);
    vec3 far = (mix(vec3(0.0), box, step(0.0, way)) - inRoom) / (abs(way) + 1e-4) * vec3(sign(way.x + 1e-5), sign(way.y + 1e-5), 1.0);
    float hit = clamp(min(far.x, min(far.y, far.z)), 0.0, 9.0);
    vec3 there = inRoom + way * hit;
    vec3 paint_ = mix(vec3(0.5, 0.45, 0.37), mix(vec3(0.42, 0.47, 0.46), vec3(0.52, 0.4, 0.33), step(0.5, k)), step(0.4, h));
    vec3 inside = far.y <= min(far.x, far.z) ? (way.y > 0.0 ? vec3(0.52) : vec3(0.2, 0.13, 0.08)) : paint_ * (far.x <= far.z ? 0.75 : 1.0);
    // Something dark stands along the back wall: a cupboard, a picture above it.
    if (far.z < min(far.x, far.y) && style < 4.5) {
      vec2 b = there.xy / size;
      float wide = 0.25 + 0.3 * h;
      inside = mix(inside, vec3(0.13, 0.085, 0.05), step(abs(b.x - k), wide * 0.5) * step(b.y, 0.32 + 0.4 * step(0.6, h)));
      inside = mix(inside, vec3(0.22, 0.25, 0.24), step(abs(b.x - fract(k + 0.45)), 0.09) * step(abs(b.y - 0.62), 0.09));
    }
    float dim_ = exp(-there.z * 0.55);
    vec3 glass = inside * (0.05 + 0.3 * dim_);
    if (style < 0.5) {
      // Tinted panes: a dim office, its lit ceiling, and blinds that somebody has let down.
      glass = mix(vec3(0.05, 0.055, 0.06), wall, 0.22) * (0.75 + 0.5 * h) + inside * dim_ * 0.12;
      float hung = step(0.72, k) * step(1.0 - (0.25 + 0.6 * h), g.y);
      float slat = 0.85 + 0.15 * step(0.5, fract(at.y * size.y / 0.08));
      glass = mix(glass, vec3(0.42, 0.42, 0.4) * slat * shadeOn, hung * 0.75);
      // The floor between two storeys is closed with a darker pane.
      glass = mix(glass, wall * 0.2, 1.0 - smoothstep(0.13, 0.15, g.y));
    }
    float warmth = 0.55 + 0.6 * dot(inside, vec3(0.8));

    float cover = 0.0;
    float goods = 0.0;
    float closed = 0.0;
    if (style > 0.5 && style < 4.5) {
      // Net curtains behind most windows, and heavier ones drawn to the sides.
      float fold = 0.5 + 0.5 * sin(g.x * whole.x * 46.0 + 3.0 * sin(g.x * 7.0 + k * 20.0));
      if (h > 0.38) glass = mix(glass, vec3(0.42, 0.41, 0.385) * (0.62 + 0.38 * fold) * shadeOn, 0.5 + 0.25 * k);
      if (k < 0.36) {
        float hem = 0.2 + 0.09 * h + 0.012 * sin(g.y * 9.0 + k * 20.0);
        float drape = max(1.0 - smoothstep(hem - 0.02, hem, g.x), smoothstep(1.0 - hem, 1.02 - hem, g.x));
        vec3 cloth = h > 0.7 ? vec3(0.3, 0.13, 0.09) : h > 0.4 ? vec3(0.42, 0.36, 0.26) : vec3(0.2, 0.25, 0.27);
        glass = mix(glass, cloth * (0.5 + 0.5 * fold) * shadeOn, drape * 0.9);
      }
    }
    if (style > 4.5) {
      // Shops, each of its own trade, as wide as the board over them: groceries, clothes, a bar, a chemist, or shut.
      float shop = hash12(vec2(floor(room.x * 0.5), seed * 4.0));
      float trade = floor(fract(shop * 13.0) * 5.0);
      float grocer = float(trade < 0.5), clothes = float(trade > 0.5 && trade < 1.5), bar_ = float(trade > 1.5 && trade < 2.5);
      float shut = float(trade > 3.5) * step(0.45, fract(shop * 29.0));
      vec3 skin = mix(mix(vec3(0.62, 0.6, 0.55), vec3(0.55, 0.5, 0.43), clothes), vec3(0.2, 0.12, 0.075), bar_);
      float blur = 1.0 - smoothstep(0.03, 0.14, max(pm.x, pm.y));
      inside = far.y <= min(far.x, far.z) ? (way.y > 0.0 ? mix(vec3(0.7), vec3(0.12, 0.09, 0.07), bar_) : mix(vec3(0.34, 0.31, 0.28), vec3(0.22, 0.13, 0.08), bar_ + 0.5 * clothes)) : skin;
      vec3 lamps = vec3(0.0);
      if (far.y > min(far.x, far.z)) {
        vec2 b = far.z < far.x ? there.xy : vec2(there.z + 7.0, there.y);
        // Shirts hang in two rows, bottles stand close together, and everything else fills its shelf.
        vec2 cell = clothes > 0.5 ? vec2(0.09, 1.05) : bar_ > 0.5 ? vec2(0.1, 0.45) : vec2(0.15 + 0.1 * grocer, 0.38);
        vec2 key = floor(b / cell);
        vec2 o = fract(b / cell);
        float each = hash12(key + seed + room.x * 7.0);
        float same = hash12(vec2(floor(key.x / 5.0), key.y) + seed);
        float high = clothes > 0.5 ? 0.62 + 0.3 * same : 0.45 + 0.42 * mix(each, same, 0.7);
        float what = step(b.y, 2.3) * step(0.08, each) * step(abs(o.x - 0.5), 0.42 - 0.1 * each) * step(clothes > 0.5 ? 1.0 - high : 0.09, o.y) * step(o.y, clothes > 0.5 ? 0.93 : high);
        // Packets are red, yellow, white and brown far more often than anything else.
        vec3 tint = 0.5 + 0.5 * cos(6.283 * (vec3(0.0, 0.17, 0.36) + 0.62 * same * same - 0.08 + 0.1 * each));
        tint = mix(vec3(dot(tint, vec3(0.33))), tint, step(0.3, fract(same * 9.0)) * (grocer > 0.5 ? 0.62 : 0.32)) * (0.3 + 0.6 * fract(each * 13.0));
        // Folds of cloth, and labels.
        tint *= clothes > 0.5 ? 0.7 + 0.4 * o.x : 1.0 + 0.5 * step(abs(o.y - high * 0.55), 0.1) * grocer;
        inside = mix(inside, tint, what * blur);
        inside = mix(inside, skin * 0.4, step(o.y, 0.06) * step(b.y, 2.4) * blur * (1.0 - clothes));
        inside = mix(inside, mix(skin, vec3(0.34, 0.27, 0.22), 0.55), (1.0 - blur) * 0.6 * step(b.y, 2.3));
        // A lit strip over the shelves.
        lamps += vec3(1.5, 1.42, 1.25) * step(abs(b.y - 2.5), 0.05) * (1.0 - bar_) * step(0.4, fract(shop * 7.0));
        goods = what * blur;
      } else if (way.y > 0.0) {
        vec2 b = abs(fract(there.xz / vec2(1.4, 1.6)) - 0.5);
        lamps += vec3(3.2, 2.95, 2.5) * step(b.x, 0.34) * step(b.y, 0.055) * (1.0 - bar_);
      }
      // Light pools under the lamps.
      inside *= 0.8 + 0.5 * smoothstep(0.0, 2.6, there.y) * (0.7 + 0.3 * cos(there.x * 4.5) * cos(there.z * 3.9));
      glass = inside * (0.15 + 0.3 * dim_) + lamps * 0.3;
      // What stands in the window, on the street side of all that.
      vec3 front = inRoom + way * (bar_ > 0.5 ? 1.1 : 0.45);
      if (abs(front.x - size.x * 0.5) < size.x * 0.5 && front.y > 0.0 && blur > 0.0 && shut < 0.5) {
        float unit_ = clothes > 0.5 ? 0.95 : bar_ > 0.5 ? 1.7 : 0.6;
        float n = floor(front.x / unit_);
        float own = hash12(vec2(n + room.x * 5.0, seed * 7.0));
        vec2 q = vec2((fract(front.x / unit_) - 0.5) * unit_, front.y);
        float is = 0.0;
        vec3 of = vec3(0.6);
        if (clothes > 0.5) {
          // Dummies on their stands.
          q.y -= 0.32;
          float trunk = step(abs(q.x), 0.115 + 0.075 * smoothstep(0.95, 1.38, q.y) - 0.05 * smoothstep(1.36, 1.46, q.y) + 0.12 * own * smoothstep(1.0, 0.5, q.y)) * step(0.45 * own + 0.1, q.y) * step(q.y, 1.44);
          float arms = step(abs(abs(q.x) - 0.2 - 0.03 * sin(q.y * 5.0)), 0.035) * step(0.72, q.y) * step(q.y, 1.36);
          float legs = step(abs(abs(q.x) - 0.065), 0.045) * step(0.0, q.y) * step(q.y, 0.8);
          float head_ = step(length((q - vec2(0.0, 1.6)) * vec2(1.35, 1.0)), 0.115) + step(abs(q.x), 0.035) * step(1.4, q.y) * step(q.y, 1.55);
          is = step(0.25, own) * max(max(trunk, arms), max(legs, head_));
          vec3 dye = 0.5 + 0.5 * cos(6.283 * (vec3(0.0, 0.3, 0.6) + own * 3.7));
          of = trunk > 0.5 ? mix(vec3(dot(dye, vec3(0.33))), dye, 0.45) * (q.y > 0.98 ? 0.75 : 0.35) * (0.85 + 0.15 * sin(q.x * 70.0)) : vec3(0.68, 0.62, 0.56);
        } else if (bar_ > 0.5) {
          // Small tables with chairs to them, and lamps that hang low.
          float top = step(abs(q.x), 0.38) * step(abs(q.y - 0.74), 0.022) + step(abs(q.x), 0.025) * step(q.y, 0.74);
          float chair = step(abs(abs(q.x) - 0.6), 0.18) * step(abs(q.y - 0.45), 0.02) + step(abs(abs(q.x) - 0.77), 0.018) * step(q.y, 0.92) + step(abs(abs(q.x) - 0.44), 0.015) * step(q.y, 0.45);
          is = max(top, chair);
          of = vec3(0.1, 0.06, 0.035);
          float bowl = length((q - vec2(0.0, 2.05)) * vec2(1.0, 1.5));
          glass += vec3(1.0, 0.62, 0.28) * (0.7 * step(bowl, 0.13) + 0.1 * exp(-bowl * 3.0));
          is = max(is, step(abs(q.x), 0.008) * step(2.1, q.y));
        } else {
          // Boxes and crates in heaps.
          float heap = 0.35 + 0.75 * own;
          is = step(abs(q.x), 0.27) * step(q.y, heap);
          vec2 crate = vec2(q.x / 0.27, q.y / 0.24);
          float mine = hash12(vec2(floor(crate.x * 1.5 + own), floor(crate.y)) + n);
          vec3 dye = 0.5 + 0.5 * cos(6.283 * (vec3(0.0, 0.15, 0.32) + mine * mine * 0.6 - 0.05));
          of = mix(vec3(dot(dye, vec3(0.33))), dye, 0.45 * grocer + 0.1) * 0.55 * (0.6 + 0.4 * step(0.08, fract(crate.y)) * step(0.06, fract(crate.x * 1.5 + own)));
        }
        glass = mix(glass, of * (0.2 + 0.25 * shadeOn), is * blur);
      }
      // Notices stuck on the pane from inside, hours on the door, and a sale now and then.
      float paper = hash12(vec2(floor(g.x * 3.0) + room.x * 3.0, seed * 11.0));
      vec2 b = vec2((fract(g.x * 3.0) - 0.5) * whole.x / 3.0, (g.y - 0.3 - 0.3 * fract(paper * 7.0)) * whole.y);
      vec2 sheet = paper > 0.9 ? vec2(0.24, 0.34) : vec2(0.105, 0.15);
      if (paper > 0.68 && all(lessThan(abs(b), sheet))) {
        float lines = step(0.5, fract(b.y / sheet.y * 4.0)) * step(abs(b.x), sheet.x * 0.75) * blur;
        glass = mix(glass, (paper > 0.95 ? vec3(0.55, 0.07, 0.05) : paper > 0.9 ? vec3(0.6, 0.5, 0.16) : vec3(0.62)) * (1.0 - 0.45 * lines) * shadeOn, near);
      }
      // Those that have shut let a grating down, and somebody has painted on it.
      if (shut > 0.5) {
        float rib = fract(at.y * size.y / 0.085);
        vec3 tin = vec3(0.36, 0.37, 0.38) * (0.8 + 0.3 * rib * (1.0 - smoothstep(0.02, 0.05, pm.y))) * (0.75 + 0.4 * texture2D(uBrush, metre * 0.21 + seed).a);
        float scrawl = texture2D(uBrush, metre * vec2(0.23, 0.31) + seed * 3.0).r;
        vec3 spray = 0.5 + 0.5 * cos(6.283 * (vec3(0.0, 0.33, 0.67) + shop * 5.0));
        tin = mix(tin, spray * 0.45, smoothstep(0.012, 0.004, abs(scrawl - 0.52)) * step(0.15, g.y) * step(g.y, 0.75) * near);
        glass = tin * shadeOn;
        closed = 1.0;
      }
    }

    // --- Frames: plastic, mostly white, or the brown wood they replaced ---
    vec3 frame_ = house < 0.6 ? vec3(0.74, 0.74, 0.72) : house < 0.82 ? vec3(0.17, 0.085, 0.045) : vec3(0.075, 0.08, 0.085);
    // Each flat has seen to its own.
    if (style > 0.5 && style < 3.5 && hash12(room * 2.3 + seed) < 0.22) frame_ = house < 0.6 ? vec3(0.2, 0.1, 0.05) : vec3(0.72, 0.72, 0.7);
    if (style > 4.5 || style < 0.5) frame_ = house < 0.5 ? vec3(0.09, 0.095, 0.1) : vec3(0.42, 0.43, 0.43);
    vec2 rimAt = min(g, 1.0 - g) * whole;
    float rim_ = style > 2.5 && style < 3.5 ? rimAt.y : min(rimAt.x, rimAt.y);
    float mid = style < 0.5 ? 9.0
      : style < 2.5 ? (whole.x < 0.85 ? 9.0 : abs(g.x - 0.5) * whole.x)
      : style < 3.5 ? abs(fract(at.x * 2.0) - 0.5) * size.x * 0.5
      : style < 4.5 ? min(abs(g.x - 0.5) * whole.x, abs(g.y - 0.34) * whole.y)
      : abs(fract(g.x * 2.0) - 0.5) * whole.x * 0.5;
    float thick = style < 0.5 ? 0.04 : style > 4.5 ? 0.045 : 0.085;
    float soft = max(max(pg.x, pg.y), 0.002);
    float bars = 1.0 - smoothstep(thick - soft * 0.5, thick + soft * 0.5, min(rim_, mid));
    // The seam between frame and sash, and the edge that meets the glass.
    float seam = (1.0 - smoothstep(0.004, 0.008 + soft, abs(min(rim_, mid + 0.028) - 0.045))) * (1.0 - smoothstep(0.004, 0.03, soft)) * step(0.5, style) * step(style, 4.5);
    vec3 framing = frame_ * (1.0 - 0.45 * seam) * shadeOn;
    glass *= 1.0 - 0.5 * near * (1.0 - smoothstep(thick, thick + 0.05, min(rim_, mid)));
    // Half of every other bay is a door, with a kicking plate and a bar to push.
    if (style > 4.5) {
      float door = step(0.5, fract(room.x * 0.5)) * step(0.5, g.x);
      vec2 b = vec2((g.x - 0.5) * whole.x, g.y * whole.y);
      bars = max(bars, door * max(step(b.y, 0.16), step(abs(b.x - 0.13), 0.018) * step(abs(b.y - 1.05), 0.28)));
      bars *= 1.0 - closed;
    }
    bars *= 1.0 - open_;
    glass = mix(glass, framing, bars * near);

    // --- Roller shutters, part way down, in a box under the lintel ---
    float blind = 0.0;
    if (style > 0.5 && style < 4.5 && whole.x > 0.85 && open_ < 0.5) {
      float has = step(0.35, fract(house * 7.7));
      float drop = has > 0.5 ? (k > 0.6 ? 1.0 - (k - 0.6) * 2.4 : 0.93) : 2.0;
      blind = smoothstep(drop - e.y, drop + e.y, g.y) * near;
      float slat = fract(at.y * size.y / 0.047);
      float clear_ = 1.0 - smoothstep(0.006, 0.018, max(pm.y, 0.35 * pm.x));
      vec3 slats = (fract(house * 3.3) < 0.6 ? vec3(0.62, 0.61, 0.57) : vec3(0.5, 0.43, 0.32)) * (0.9 + 0.12 * h);
      slats *= 1.0 - clear_ * (0.42 * (1.0 - smoothstep(0.0, 0.2, slat)) - 0.08 * smoothstep(0.5, 0.9, slat));
      slats *= 1.0 - 0.3 * step(g.y, drop + 0.02);
      glass = mix(glass, slats * shadeOn, blind);
    }
    cover = max(max(bars * near, blind), closed);

    // --- The sides of the opening ---
    vec3 reveal = wall * (style > 4.5 ? 0.8 : 1.05);
    vec2 past = max(vec2(0.0), max(r.xz - at, at - vec2(r.y, lintel(at.x, r, arch))) * size);
    bool byside = past.x > past.y;
    if (byside) reveal *= at.x < r.x ? (sunSlant.x > 0.0 && sunOn > 0.0 ? 1.0 : 0.6) : (sunSlant.x < 0.0 && sunOn > 0.0 ? 1.0 : 0.6);
    else reveal = at.y < r.z ? mix(wall, vec3(0.6, 0.59, 0.56), 0.6) * 1.05 : reveal * 0.42;
    vec3 seenIn = mix(reveal, glass, glassy);

    // --- The wall round it ---
    float bySide = step(r.x - 0.04 / size.x, f.x) * step(f.x, r.y + 0.04 / size.x);
    if (style > 0.5 && style < 4.5) {
      // A sill of stone or tin that stands out, and the shade below it.
      float below = (r.z - f.y) * size.y;
      float sill = step(0.0, below) * (1.0 - smoothstep(0.045, 0.045 + pm.y, below)) * (style > 2.5 && style < 3.5 ? 1.0 : bySide);
      wall *= 1.0 - 0.38 * near * step(0.045, below) * (1.0 - smoothstep(0.045, 0.13, below)) * (style > 2.5 && style < 3.5 ? 1.0 : bySide);
      wall = mix(wall, vec3(0.56, 0.55, 0.52), sill * near);
      relief.y += sill * near * 0.5;
    }
    if (style > 2.5 && style < 3.5) wall *= 1.0 - 0.12 * near * smoothstep(r.w, r.w + 0.03, f.y);
    if (style > 0.5 && style < 1.5) wall *= 1.0 - 0.07 * near * (1.0 - smoothstep(0.0, 0.03 + e.y, f.y));
    if (panels > 0.5) {
      // Joints between the panels, and what has run out of them over the years.
      vec2 joint = min(f, 1.0 - f) * size / max(pm, vec2(0.014));
      wall *= 1.0 - 0.3 * near * (1.0 - smoothstep(0.5, 1.4, min(joint.x, joint.y)));
      wall *= 0.95 + 0.1 * near * hash12(room * 1.3 + seed);
      // Their edges are bevelled, and none hangs quite straight.
      vec2 from = min(f, 1.0 - f) * size;
      relief += (1.0 - smoothstep(vec2(0.01), 0.04 + pm, from)) * sign(f - 0.5) * 0.55 * near * detail;
      relief += (vec2(hash12(room + seed * 1.9), hash12(room + seed * 2.7)) - 0.5) * 0.05;
    } else if (style > 0.5 && style < 2.5 && plain < 0.5) {
      // A pale surround, and boxes of flowers under some of the sills.
      vec2 mid2 = vec2((r.x + r.y) * 0.5, (r.z + head) * 0.5);
      vec2 rim = (abs(f - mid2) - vec2((r.y - r.x) * 0.5, (head - r.z) * 0.5)) * size;
      float ring = (1.0 - smoothstep(0.11, 0.11 + pm.x, max(rim.x, rim.y))) * near;
      wall = mix(wall, min(wall * 1.3 + 0.05, vec3(0.78)), ring * 0.7);
    }
    if (style > 0.5 && style < 4.5 && panels + plain > 0.5) {
      // What runs down from the ends of the sills, dirt splashed up at the foot, and plaster that was mended in another tone.
      float ends = max(1.0 - smoothstep(0.0, 0.05, abs(f.x - r.x)), 1.0 - smoothstep(0.0, 0.05, abs(f.x - r.y)));
      float drip = (0.35 * step(r.x, f.x) * step(f.x, r.y) + ends) * smoothstep(-0.12, r.z, f.y) * (1.0 - step(r.z - 0.02, f.y));
      float lines = texture2D(uBrush, vec2(vFace.x * 1.9 + seed, vFace.y * 0.05)).r;
      wall *= 1.0 - drip * near * 0.17 * smoothstep(0.3, 0.75, lines);
      // Water leaves a sill at its ends. There it has drawn a thin dark line, longer at some windows than at others.
      vec2 off = vec2(min(abs(f.x - r.x + 0.03 / size.x), abs(f.x - r.y - 0.03 / size.x)), r.z - f.y) * size;
      float run = 0.35 + 1.3 * hash12(room * 1.9 + step(0.5, f.x) + seed);
      float thin = 1.0 - smoothstep(0.015, 0.05 + 0.05 * off.y + pm.x, off.x + 0.03 * (lines - 0.5));
      wall *= 1.0 - 0.2 * near * thin * step(0.05, off.y) * (1.0 - smoothstep(run * 0.3, run, off.y));
      wall *= 1.0 - 0.26 * exp(-max(vFace.y - 1.0, 0.0) * 5.0) * step(vFace.y, 2.0);
      float patchy = hash12(floor(vFace.xy * vec2(0.9, 0.7) + seed * 3.0) + seed);
      vec2 rim = abs(fract(vFace.xy * vec2(0.9, 0.7) + seed * 3.0) - 0.5);
      wall *= 1.0 + near * step(0.93, patchy) * step(rim.x, 0.36) * step(rim.y, 0.3) * (patchy > 0.965 ? 0.1 : -0.12);
    }
    if (style > 4.5) {
      // The board over the shop, and the low wall under its panes.
      float shop = hash12(vec2(floor(room.x * 0.5), seed * 4.0));
      vec3 board = shop < 0.3 ? vec3(0.42, 0.06, 0.045) : shop < 0.5 ? vec3(0.05, 0.13, 0.3) : shop < 0.65 ? vec3(0.05, 0.22, 0.12) : shop < 0.82 ? vec3(0.07, 0.07, 0.075) : vec3(0.62, 0.6, 0.55);
      float on = step(r.w + 0.03, f.y) * step(f.y, 0.97);
      wall = mix(wall, board * (0.9 + 0.2 * f.y), on * 0.92 * near * step(0.25, house));
      wall *= 1.0 - 0.4 * near * (1.0 - smoothstep(0.0, 0.025, abs(f.y - r.w - 0.03)));
      wall *= mix(1.0, 0.7, step(f.y, r.z) * near);
    }
    // It stays damp and dirty just above the ground, and soot lies where no rain gets to it.
    float foot = 1.0 - smoothstep(0.0, 1.1, (vFace.y - (style > 4.5 ? 0.0 : 1.0)) * size.y);
    wall *= 1.0 - 0.3 * foot * step(-0.05, vFace.y - (style > 4.5 ? 0.0 : 1.0)) * (0.5 + texture2D(uBrush, metre * 0.11 + seed).a);
    float grime = smoothstep(0.5, 0.8, texture2D(uBrush, metre * vec2(0.09, 0.05) + seed * 0.7).a);
    wall *= mix(vec3(1.0), vec3(0.86, 0.85, 0.83), grime * (style < 0.5 ? 0.2 : 0.6));
    if (style > 0.5) {
      // Most of the rain comes over the edge of the roof: black tongues hang from there, one long, the next one short.
      float below = max(vSize.z - vFace.y, 0.0) * size.y;
      float age = (0.45 + 0.55 * fract(house * 5.3)) * (panels + plain > 0.5 ? 1.0 : 0.6);
      float tongue = texture2D(uBrush, vec2(0.3 + seed * 0.1, metre.x * 0.17 + seed)).r * 0.6 + texture2D(uBrush, vec2(0.7 + metre.y * 0.012, metre.x * 0.61)).r * 0.4;
      float reach = (style > 5.5 ? 0.9 : 4.6) * smoothstep(0.36, 0.72, tongue);
      wall *= 1.0 - (style > 4.5 ? 0.0 : 0.2) * age * (1.0 - smoothstep(reach * 0.25, reach + 0.05, below));
      // Under the eaves the sky does not reach.
      wall *= 1.0 - (style > 4.5 ? 0.0 : 0.22) * (1.0 - smoothstep(0.0, 0.7, below));
    }
    if (flats > 0.5 && style > 0.5 && style < 4.5 && redness < 0.5) {
      // Old plaster: hair cracks, and places where it has come off and the grey coat below it shows.
      float old = smoothstep(0.35, 0.95, fract(house * 9.1)) * flats;
      float crack = texture2D(uBrush, metre * 0.12 + seed).b * detail;
      wall *= 1.0 - 0.3 * crack * old;
      float low = 1.0 - smoothstep(0.0, 2.2, (vFace.y - 1.0) * size.y);
      float coat = texture2D(uBrush, metre * 0.075 + seed * 1.3).a * 0.62 + texture2D(uBrush, metre * 0.37 + seed).a * 0.38 + low * 0.09;
      float edge = 0.79 - 0.13 * old;
      float gone = smoothstep(edge, edge + 0.012, coat) * step(0.02, old);
      float lip = gone * (1.0 - smoothstep(edge + 0.012, edge + 0.03, coat));
      vec3 under = mix(vec3(dot(wall, vec3(0.33))), vec3(0.36, 0.325, 0.275), 0.7) * (0.8 + 0.4 * texture2D(uBrush, metre * 0.9).a);
      wall = mix(wall, under * (1.0 - 0.35 * lip), gone * 0.85);
    }
    // Rain has washed the walls in long streaks.
    float streak = texture2D(uBrush, vec2(vFace.y * 0.035 + seed, vFace.x * 0.42)).r - 0.5;
    wall *= 1.0 + streak * 0.17 * (style < 0.5 ? 0.3 : 1.0);

    // The sash is rounded off towards the glass, and the slats of a shutter lie like tiles.
    vec2 toward = step(rimAt.yx, rimAt) .yx * sign(g - 0.5);
    relief = mix(relief, toward * bars * 0.35 * (1.0 - smoothstep(0.004, 0.03, soft)), opening * glassy);
    float glassNear = opening * glassy;
    paneAt = mix(share * 0.8, glassNear, near);
    diffuseColor.rgb = mix(wall, mix(glass, seenIn, near), mix(share, opening, near));
    // Glass and frames are smooth, and are not dulled by the weather.
    grainAt = 1.0 - mix(share, opening, near);
    paneKeep = mix(share, opening, near);
    // The goods in a lit window can be seen by day as well.
    if (style > 4.5) paneShop = glass * paneAt * (1.0 - bars * near) * (1.0 - closed) * 0.45;
    paneAt *= 1.0 - cover * 0.93;
    // Lights: whole floors at work in the glass towers, a room here and there in the flats.
    float awake = style > 4.5 ? 0.86 : style < 0.5 || (style > 2.5 && style < 4.5)
      ? 0.2 + 0.5 * step(0.55, hash12(vec2(room.y, seed * 3.7))) : 0.4;
    float on = mix(awake, step(1.0 - awake, h), near);
    paneLit = on * mix(share, glassNear * (1.0 - cover * 0.92), near) * mix(0.75, (0.55 + 0.6 * k) * warmth, near);
    if (style > 4.5) paneLit *= mix(0.75, (0.6 + 0.4 * g.y) * (1.0 - 0.5 * goods), near);
    paneGlow = mix(vec3(1.0, 0.58, 0.26), style < 0.5 ? vec3(0.85, 0.86, 0.8) : vec3(1.0, 0.78, 0.5), k);
  }
  grainLean += along * relief.x + vec3(0.0, relief.y, 0.0);
}`;

const GLOW = /* glsl */ `
#include <emissivemap_fragment>
{
  // A whole number again, or some pixels of a pane would mirror what the next house sees.
  float number = floor(vFace.w + 0.5);
  number -= step(131071.5, number) * 131072.0;
  vec3 look = normalize(airAt - cameraPosition);
  vec3 up = viewMatrix[1].xyz;
  // The normal back in world space, to look up the sky that the glass mirrors.
  vec3 out_ = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  vec3 mirror = reflect(look, out_);
  float graze = pow(1.0 - max(dot(-look, out_), 0.0), 3.0);
  float strength = paneAt * mix(vFace.z < 0.5 ? 0.62 : vFace.z > 4.5 ? 0.16 : 0.26, 0.9, graze);
  totalEmissiveRadiance += paneShop;
  if (strength > 0.004) {
    // Each pane hangs a little its own way, and none of them is quite flat.
    vec2 own = floor(vFace.xy) + number;
    vec2 tilt = vec2(hash12(own), hash12(own + 5.3)) - 0.5;
    vec2 bulge = fract(vFace.xy) - 0.5 + (texture2D(uNoise, vFace.xy * vSize.xy * 0.004 + tilt).r - 0.5) * 0.9;
    tilt = tilt * 0.05 + bulge * (vFace.z < 0.5 ? 0.035 : 0.02);
    vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), out_) + vec3(1e-6, 0.0, 0.0));
    mirror = normalize(mirror + side * tilt.x + vec3(0.0, tilt.y, 0.0));
    vec3 seen = across(airAt, mirror, out_, side, airAt.y - max(vFace.y, 0.0) * vSize.y, fract(number * 0.137));
    // Old glass is a little green, and never as blue as the sky.
    seen = mix(vec3(dot(seen, vec3(0.3, 0.55, 0.15))), seen, vFace.z > 0.5 ? 0.55 : 0.72) * vec3(0.95, 1.0, 0.97);
    diffuseColor.rgb *= 1.0 - strength * 0.8;
    totalEmissiveRadiance += seen * strength * 0.85;
  }
  totalEmissiveRadiance += paneGlow * paneLit * uLamps * 0.42 * (0.45 + 1.1 * hash12(floor(vFace.xy) * 1.31 + number * 0.17));
}`;

/** Material for the geometry of a FacadeBuilder. */
export function facadeMaterial(): MeshLambertMaterial {
  const material = surfaceMaterial({ mottle: 0.07, snow: 0 });
  const own = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    own(shader, renderer);
    Object.assign(shader.uniforms, skyUniforms());
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec4 aFace;\nattribute vec3 aSize;\nvarying vec4 vFace;\nvarying vec3 vSize;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = aFace;\nvSize = aSize;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `varying vec4 vFace;\nvarying vec3 vSize;\nuniform vec3 uDay;\n${SKY_GLSL.replace('uniform vec3 uSunDir;', '')}\n${MIRRORED_GLSL}\n${OPENINGS}\nvoid main() {`,
      )
      .replace('#include <color_fragment>', WINDOWS)
      .replace('#include <emissivemap_fragment>', GLOW);
  };
  material.customProgramCacheKey = () => `${key}|facade`;
  return material;
}
