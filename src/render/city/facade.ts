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
import type { Frame, P3, Rgb } from '../geo';
import { SKY_GLSL, skyUniforms } from '../light';
import { surfaceMaterial } from '../materials';

/** Beyond the styles of `TowerStyle`: the shops at the foot, and wall without windows. */
export const SHOPS = 5;
export const BLANK = 6;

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
   * An upright pane from `a` to `b` on the ground, seen from the side where `a` is on the left.
   * Windows are spread evenly over its length, `f0` and `f1` being the storeys it starts and ends at.
   */
  wall(
    at: Frame,
    a: readonly [number, number],
    b: readonly [number, number],
    y0: number,
    y1: number,
    f0: number,
    f1: number,
    style: number,
    seed: number,
    low: Rgb,
    high: Rgb = low,
  ): void {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const bays = Math.max(1, Math.round(length / BAYS[style]!));
    const nx = -(b[1] - a[1]) / length;
    const nz = (b[0] - a[0]) / length;
    const start = this.pos.length / 3;
    const put = (p: readonly [number, number], y: number, bay: number, floor: number, c: Rgb): void => {
      const w: P3 = [at.x + p[0] * at.cos - p[1] * at.sin, at.y + y, at.z + p[0] * at.sin + p[1] * at.cos];
      this.pos.push(...w);
      this.nor.push(nx * at.cos - nz * at.sin, 0, nx * at.sin + nz * at.cos);
      this.col.push(c[0], c[1], c[2], 1);
      this.face.push(bay, floor, style, seed);
    };
    put(a, y0, 0, f0, low);
    put(b, y0, bays, f0, low);
    put(b, y1, bays, f1, high);
    put(a, y1, 0, f1, high);
    this.idx.push(start, start + 1, start + 2, start, start + 2, start + 3);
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
{
  // Whole numbers, so that no two pixels of a room disagree.
  float style = floor(vFace.z + 0.5);
  float seed = floor(vFace.w + 0.5) * 0.371;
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
  vec2 e = max(px, vec2(0.004));
  vec2 in0 = smoothstep(r.xz - e * 0.5, r.xz + e * 0.5, f);
  vec2 in1 = 1.0 - smoothstep(r.yw - e * 0.5, r.yw + e * 0.5, f);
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
    vec3 glass = style < 0.5 ? wall * mix(0.5, 0.78, g.y) : mix(vec3(0.055, 0.085, 0.12), vec3(0.12, 0.17, 0.21), g.y);
    glass *= mix(1.0, 0.8 + 0.4 * h, near);
    // Goods in the shop windows, on a lighter back wall.
    float goods = 0.0;
    if (style > 4.5) {
      vec2 slot = vec2(floor(g.x * 11.0), room.x + seed * 9.0);
      float tall = hash12(slot);
      goods = step(g.y, 0.1 + 0.3 * tall) * step(0.12, fract(g.x * 11.0)) * step(0.25, hash12(slot + 7.0));
      goods = max(goods, step(abs(g.y - 0.62), 0.012) * step(0.5, k)) * near;
      glass = mix(glass, 0.12 + 0.3 * vec3(hash12(slot + 1.0), hash12(slot + 2.0), hash12(slot + 3.0)), goods * 0.7);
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
      wall *= 1.0 - 0.09 * near * step(0.5, fract(f.y * 14.0 + step(0.5, fract(vFace.x * 4.0)) * 0.5));
    if (style > 0.5 && style < 1.5) wall *= 1.0 - 0.1 * near * (1.0 - smoothstep(0.0, 0.03 + e.y, f.y));
    diffuseColor.rgb = mix(wall, glass, paneAt);
    paneAt *= 1.0 - blind * 0.8 * near;
    // Lights: whole floors at work in the glass towers, a room here and there in the flats.
    float awake = style > 4.5 ? 0.86 : style < 0.5 || (style > 2.5 && style < 4.5)
      ? 0.2 + 0.5 * step(0.55, hash12(vec2(room.y, seed * 3.7))) : 0.4;
    float on = mix(awake, step(1.0 - awake, h), near);
    paneLit = on * mix(share, pane * (1.0 - bars * 0.7), near) * mix(0.75, 0.55 + 0.6 * k, near);
    if (style > 4.5) paneLit *= mix(0.75, (0.5 + 0.4 * g.y) * (1.0 - 0.6 * goods), near);
    paneGlow = mix(vec3(1.0, 0.58, 0.26), style < 0.5 ? vec3(0.85, 0.86, 0.8) : vec3(1.0, 0.76, 0.46), k);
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
  float strength = paneAt * mix(vFace.z < 0.5 ? 0.42 : 0.2, 0.85, graze);
  // What is reflected from below the horizon is only the street.
  vec3 seen = skyColor(normalize(vec3(mirror.x, max(mirror.y, 0.0) + 0.02, mirror.z)));
  seen *= mix(0.45, 1.0, smoothstep(-0.25, 0.05, mirror.y));
  diffuseColor.rgb *= 1.0 - strength * 0.8;
  totalEmissiveRadiance += seen * strength * 0.62;
  totalEmissiveRadiance += paneGlow * paneLit * uLamps * 0.95;
}`;

/** Material for the geometry of a FacadeBuilder. */
export function facadeMaterial(): MeshLambertMaterial {
  const material = surfaceMaterial({ mottle: 0.05, snow: 0 });
  const own = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    own(shader, renderer);
    Object.assign(shader.uniforms, skyUniforms());
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aFace;\nvarying vec4 vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = aFace;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `varying vec4 vFace;\n${SKY_GLSL}\nvoid main() {`)
      .replace('#include <color_fragment>', WINDOWS)
      .replace('#include <emissivemap_fragment>', GLOW);
  };
  material.customProgramCacheKey = () => `${key}|facade`;
  return material;
}
