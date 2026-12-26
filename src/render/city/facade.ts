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
import { SKY_GLSL, skyUniforms } from '../light';
import { surfaceMaterial } from '../materials';

/** Beyond the styles of `TowerStyle`: the shops at the foot, and wall without windows. */
export const SHOPS = 5;
export const BLANK = 6;
/** Added to the number of a building that is put together from panels: no arches, no flowers, but joints. */
export const PANELS = 4096;
/** The same for one that is merely plain: neither arches nor flowers nor joints. */
export const PLAIN = 8192;

/** Width of a bay in metres, by style. */
export const BAYS = [1.9, 2.7, 3, 4.2, 2.3, 4.2, 4] as const;

/** Collects panes of wall, each with its place in the grid of windows. */
export class FacadeBuilder {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  /** Bay, storey, style, and a whole number to tell buildings apart. */
  private readonly face: number[] = [];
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
    const put = ({ p, n }: Spot, bay: number, floor: number, c: Rgb): void => {
      this.pos.push(at.x + p[0] * at.cos - p[2] * at.sin, at.y + p[1], at.z + p[0] * at.sin + p[2] * at.cos);
      this.nor.push(n[0] * at.cos - n[2] * at.sin, n[1], n[0] * at.sin + n[2] * at.cos);
      this.col.push(c[0], c[1], c[2], 1);
      this.face.push(bay, floor, style, seed);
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

  get empty(): boolean {
    return this.idx.length === 0;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 4));
    g.setAttribute('aFace', new BufferAttribute(new Float32Array(this.face), 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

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
  float plain = step(8191.5, vFace.w);
  float panels = step(4095.5, vFace.w - plain * 8192.0);
  float seed = (floor(vFace.w + 0.5) - panels * 4096.0 - plain * 8192.0) * 0.371;
  vec2 room = floor(vFace.xy);
  vec2 f = vFace.xy - room;
  vec2 px = fwidth(vFace.xy);
  // Left, right, bottom and top of the glass within its bay.
  vec4 r = style < 0.5 ? vec4(0.035, 0.965, 0.2, 0.975)
         : style < 1.5 ? vec4(0.27, 0.73, 0.2, 0.8)
         : style < 2.5 ? vec4(0.2, 0.8, 0.24, 0.8)
         : style < 3.5 ? vec4(-1.0, 2.0, 0.3, 0.84)
         : style < 4.5 ? vec4(0.22, 0.78, 0.07, 0.97)
         : style < 5.5 ? vec4(0.05, 0.95, 0.09, 0.82)
         : vec4(2.0, 3.0, 2.0, 3.0);
  // In plain walls the sills are as high as a table.
  if (plain + panels > 0.5 && style > 0.5 && style < 2.5) r = vec4(0.25, 0.75, 0.33, 0.81);
  vec2 e = max(px, vec2(0.004));
  vec2 in0 = smoothstep(r.xz - e * 0.5, r.xz + e * 0.5, f);
  // Some houses have round-headed windows.
  float arch = panels + plain < 0.5 && style > 0.5 && style < 2.5 && fract(seed * 7.31) > 0.42 ? 0.17 : 0.0;
  float ox = clamp((f.x - (r.x + r.y) * 0.5) / max((r.y - r.x) * 0.5, 0.01), -1.0, 1.0);
  float head = r.w + arch * 0.55 - arch * (1.0 - sqrt(max(1.0 - ox * ox, 0.0)));
  vec2 in1 = 1.0 - smoothstep(vec2(r.y, head) - e * 0.5, vec2(r.y, head) + e * 0.5, f);
  // Too small to tell apart: give way to their average.
  float near = 1.0 - smoothstep(0.3, 0.75, max(px.x, px.y));
  float share = style > 5.5 ? 0.0 : (min(r.y, 1.0) - max(r.x, 0.0)) * (r.w - r.z);
  float pane = in0.x * in0.y * in1.x * in1.y;
  paneAt = mix(share, pane, near);

  float h = hash12(room + seed * 17.3);
  float k = hash12(room.yx * 1.7 + seed * 5.1);
  vec3 wall = diffuseColor.rgb;
  if (style < 5.5) {
    vec2 g = (f - r.xz) / max(r.yw - r.xz, vec2(0.01));
    vec3 glass = style < 0.5 ? wall * mix(0.42, 0.95, g.y) : mix(vec3(0.022, 0.027, 0.03), vec3(0.06, 0.07, 0.074), g.y);
    glass *= mix(1.0, 0.72 + 0.56 * h, near);
    // Curtains drawn to the sides.
    if (style > 0.5 && style < 4.5 && h > 0.45) {
      float hem = 0.17 + 0.07 * k + 0.012 * sin(g.y * 9.0 + k * 20.0);
      float drape = max(1.0 - smoothstep(hem - 0.02, hem, g.x), smoothstep(1.0 - hem, 1.02 - hem, g.x));
      glass = mix(glass, mix(vec3(0.62, 0.55, 0.45), vec3(0.34, 0.27, 0.22), step(0.8, k)) * (0.7 + 0.2 * sin(g.x * 90.0)), drape * near * 0.8);
    }
    // Shops: a warm room, two shelves of goods, and lamps hung from the ceiling.
    float goods = 0.0;
    float lamps = 0.0;
    if (style > 4.5) {
      float shop = hash12(vec2(room.x, seed * 9.0));
      vec3 inside = mix(vec3(0.2, 0.17, 0.14), vec3(0.15, 0.17, 0.17), step(0.62, shop)) * (0.3 + 0.75 * g.y);
      for (int i = 0; i < 2; i++) {
        float base = i == 0 ? 0.02 : 0.36;
        // Each shop has its own sort of goods: how many, how tall, and how round.
        float many = floor(5.0 + 9.0 * fract(shop * 7.3 + float(i) * 0.31));
        float sort = fract(shop * 13.7);
        vec2 key = vec2(floor(g.x * many), room.x + seed * 9.0 + float(i) * 13.0);
        float tall = mix(0.07, 0.2, sort) * (0.65 + 0.6 * hash12(key));
        vec2 o = vec2(abs(fract(g.x * many) - 0.5) / (0.26 + 0.2 * hash12(key + 3.0)), (g.y - base) / tall);
        // Boxes, books and folded things, some of them rounder.
        float side = sort > 0.72 ? sqrt(max(1.0 - 0.6 * o.y * o.y, 0.0)) : 1.0;
        float shape = step(o.x, side) * step(0.0, o.y) * step(o.y, 1.0) * step(0.22, hash12(key + 7.0));
        float hue = hash12(key + 1.0);
        vec3 tint = mix(vec3(0.62, 0.3, 0.12), vec3(0.75, 0.62, 0.42), hue);
        tint = mix(tint, vec3(0.45, 0.1, 0.07), step(0.62, hue) * 0.8);
        tint = mix(tint, vec3(0.12, 0.3, 0.27), step(0.82, hue));
        inside = mix(inside, mix(vec3(dot(tint, vec3(0.33))), tint, 0.5) * (0.35 + 0.4 * o.y), shape * near);
        goods = max(goods, shape * near);
        inside *= 1.0 - 0.45 * near * step(abs(g.y - base + 0.012), 0.014);
      }
      vec2 drop2 = vec2((fract(g.x * 3.0) - 0.5) / 3.0 * 2.2, g.y - 0.8);
      lamps = exp(-dot(drop2, drop2) * 420.0) + 0.3 * exp(-dot(drop2, drop2) * 45.0);
      inside += vec3(1.0, 0.72, 0.38) * lamps * near * 0.55;
      glass = mix(vec3(0.19, 0.17, 0.14), inside, 0.25 + 0.75 * near);
    }
    // Blinds, part way down.
    float drop = k > 0.62 && style > 0.5 && style < 4.5 ? 1.0 - (k - 0.62) * 1.9 : 2.0;
    float blind = smoothstep(drop - 0.02, drop + 0.02, g.y) * near;
    glass = mix(glass, vec3(0.62, 0.55, 0.45), blind * 0.85);
    // Set back into the wall: the top and one side lie in shade.
    float deep = style < 0.5 ? 0.0 : 1.0;
    glass *= 1.0 - deep * near * 0.55 * max(smoothstep(0.82, 1.0, g.y), style < 3.0 ? smoothstep(0.88, 1.0, g.x) : 0.0);
    // Bars between the panes.
    float bars = style < 0.5 ? 0.0
      : style < 2.5 ? step(abs(g.x - 0.5), 0.035)
      : style < 3.5 ? step(abs(fract(vFace.x * 3.0) - 0.5), 0.035)
      : style < 4.5 ? step(abs(g.y - 0.34), 0.02) : step(abs(fract(g.x * 3.0) - 0.5), 0.02);
    glass = mix(glass, wall * 0.85, bars * near * 0.8);
    // The wall itself: sills, courses at each storey, brighter lintels.
    float line = style > 0.5 && style < 2.5
      ? smoothstep(0.0, e.y, f.y - r.z + 0.07) * (1.0 - smoothstep(-e.y, 0.0, f.y - r.z + 0.005))
          * step(r.x - 0.05, f.x) * step(f.x, r.y + 0.05) : 0.0;
    wall *= 1.0 + line * 0.3 * near;
    if (style > 2.5 && style < 3.5) wall *= 1.0 - 0.12 * near * smoothstep(r.w, r.w + 0.03, f.y);
    if (style > 1.5 && style < 2.5)
      wall *= 1.0 - 0.09 * near * (1.0 - panels) * step(0.5, fract(f.y * 14.0 + step(0.5, fract(vFace.x * 4.0)) * 0.5));
    if (style > 0.5 && style < 1.5) wall *= 1.0 - 0.1 * near * (1.0 - smoothstep(0.0, 0.03 + e.y, f.y));
    if (panels > 0.5) {
      // Joints between the panels, and what has run out of them over the years.
      vec2 joint = min(f, 1.0 - f) / max(px, vec2(0.012));
      wall *= 1.0 - 0.2 * near * (1.0 - smoothstep(0.5, 1.4, min(joint.x, joint.y)));
      wall *= 0.95 + 0.1 * near * hash12(room * 1.3 + seed);
    } else if (style > 0.5 && style < 2.5) {
      // A pale surround, and boxes of flowers under some of the sills.
      vec2 mid = vec2((r.x + r.y) * 0.5, (r.z + head) * 0.5);
      vec2 rim = abs(f - mid) - vec2((r.y - r.x) * 0.5 + 0.055, (head - r.z) * 0.5 + 0.035);
      float ring = (1.0 - smoothstep(0.0, e.x, max(rim.x, rim.y))) * near;
      wall = mix(wall, min(wall * 1.3 + 0.05, vec3(0.92)), ring * 0.75);
      if (k < 0.3 && plain < 0.5) {
        vec2 box = vec2(f.x, f.y - r.z + 0.06);
        float bush = hash12(floor(vec2(vFace.x * 34.0, vFace.y * 38.0)) + seed);
        float full = step(r.x - 0.03, box.x) * step(box.x, r.y + 0.03) * step(-0.05, box.y) * step(box.y, 0.03 + 0.05 * bush);
        vec3 bloom = bush > 0.7 ? mix(vec3(0.75, 0.12, 0.1), vec3(0.85, 0.35, 0.45), h) : vec3(0.1, 0.2, 0.05) * (0.7 + bush);
        wall = mix(wall, box.y < -0.015 ? vec3(0.3, 0.12, 0.06) : bloom, full * near);
        paneAt *= 1.0 - full * near;
      }
    }
    if (style > 0.5 && style < 4.5 && panels + plain > 0.5) {
      // What runs down from the sills, dirt splashed up at the foot, and plaster that was mended in another tone.
      float drip = step(r.x, f.x) * step(f.x, r.y) * smoothstep(-0.12, r.z, f.y) * (1.0 - step(r.z - 0.02, f.y));
      float lines = texture2D(uBrush, vec2(vFace.x * 1.9 + seed, vFace.y * 0.05)).r;
      wall *= 1.0 - drip * near * 0.34 * smoothstep(0.35, 0.75, lines);
      wall *= 1.0 - 0.26 * exp(-max(vFace.y - 1.0, 0.0) * 5.0) * step(vFace.y, 2.0);
      float patchy = hash12(floor(vFace.xy * vec2(0.9, 0.7) + seed * 3.0) + seed);
      vec2 rim = abs(fract(vFace.xy * vec2(0.9, 0.7) + seed * 3.0) - 0.5);
      wall *= 1.0 + near * step(0.93, patchy) * step(rim.x, 0.36) * step(rim.y, 0.3) * (patchy > 0.965 ? 0.14 : -0.16);
    }
    // Rain has washed the walls in long streaks.
    float streak = texture2D(uBrush, vec2(vFace.y * 0.035 + seed, vFace.x * 0.42)).r - 0.5;
    wall *= 1.0 + streak * 0.22 * (style < 0.5 ? 0.3 : 1.0);
    diffuseColor.rgb = mix(wall, glass, paneAt);
    // Glass and frames are smooth, and are not dulled by the weather.
    grainAt = 1.0 - paneAt;
    paneKeep = paneAt;
    // The goods in a lit window can be seen by day as well.
    if (style > 4.5) paneShop = glass * paneAt * 0.3;
    paneAt *= 1.0 - blind * 0.8 * near;
    // Lights: whole floors at work in the glass towers, a room here and there in the flats.
    float awake = style > 4.5 ? 0.86 : style < 0.5 || (style > 2.5 && style < 4.5)
      ? 0.2 + 0.5 * step(0.55, hash12(vec2(room.y, seed * 3.7))) : 0.4;
    float on = mix(awake, step(1.0 - awake, h), near);
    paneLit = on * mix(share, pane * (1.0 - bars * 0.7), near) * mix(0.75, 0.55 + 0.6 * k, near);
    if (style > 4.5) paneLit *= mix(0.75, (0.5 + 0.4 * g.y) * (1.0 - 0.6 * goods), near);
    paneGlow = mix(vec3(1.0, 0.58, 0.26), style < 0.5 ? vec3(0.85, 0.86, 0.8) : vec3(1.0, 0.78, 0.5), k);
  }
}`;

const GLOW = /* glsl */ `
#include <emissivemap_fragment>
{
  vec3 look = normalize(airAt - cameraPosition);
  vec3 up = viewMatrix[1].xyz;
  // The normal back in world space, to look up the sky that the glass mirrors.
  vec3 out_ = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  vec3 mirror = reflect(look, out_);
  float graze = pow(1.0 - max(dot(-look, out_), 0.0), 3.0);
  float strength = paneAt * mix(vFace.z < 0.5 ? 0.5 : vFace.z > 4.5 ? 0.22 : 0.26, vFace.z > 4.5 ? 0.8 : 0.88, graze);
  totalEmissiveRadiance += paneShop;
  // What is reflected from below the horizon is only the street.
  // Low down there are the houses across the street, each pane tilted a little its own way.
  float tilt = hash12(floor(vFace.xy) + floor(vFace.w)) - 0.5;
  mirror = normalize(mirror + vec3(tilt * 0.05, tilt * 0.03, -tilt * 0.05));
  vec3 seen = skyColor(normalize(vec3(mirror.x, max(mirror.y, 0.0) + 0.02, mirror.z)));
  float over = mirror.y + 0.12 * (texture2D(uNoise, mirror.xz * 0.05 + vFace.w * 0.013).r - 0.5);
  seen = mix(vec3(0.17, 0.16, 0.15) * uDay * mix(0.5, 1.0, smoothstep(-0.3, 0.05, mirror.y)), seen, smoothstep(0.12, 0.3, over));
  diffuseColor.rgb *= 1.0 - strength * 0.8;
  totalEmissiveRadiance += seen * strength * 0.85;
  totalEmissiveRadiance += paneGlow * paneLit * uLamps * 0.42 * (0.45 + 1.1 * hash12(floor(vFace.xy) * 1.31 + floor(vFace.w) * 0.17));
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
      .replace('#include <common>', '#include <common>\nattribute vec4 aFace;\nvarying vec4 vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = aFace;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `varying vec4 vFace;\nuniform vec3 uDay;\n${SKY_GLSL}\nvoid main() {`)
      .replace('#include <color_fragment>', WINDOWS)
      .replace('#include <emissivemap_fragment>', GLOW);
  };
  material.customProgramCacheKey = () => `${key}|facade`;
  return material;
}
