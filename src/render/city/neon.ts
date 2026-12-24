/** Lettering above the streets: tall blade signs on the corners and names in lights on the roofs. */
import {
  CanvasTexture,
  Mesh,
  MeshLambertMaterial,
  SRGBColorSpace,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { type Bare, dress } from '../bake';
import type { Frame, P3 } from '../geo';
import { AIR } from '../light';
import { openAir } from '../openAir';

const BLADES: readonly (readonly [string, string, string])[] = [
  ['HOTEL', '#b8323a', '#ffe9c4'],
  ['CINEMA', '#20507a', '#ffd873'],
  ['TEATRO', '#7a2a58', '#ffd9a8'],
  ['PIZZA', '#2f7a58', '#fff2cf'],
  ['JAZZ', '#2c2a4a', '#ff9e7a'],
  ['CAFFÈ', '#a8552a', '#fff0cf'],
  ['MUSICA', '#1f7378', '#ffe08a'],
  ['ALBERGO', '#c98a24', '#4a2430'],
];
const ROOFS: readonly (readonly [string, string])[] = [
  ['CRUISETTA', '#ff6a4a'],
  ['AURORA', '#ffc04a'],
  ['BELVEDERE', '#5fd0c0'],
  ['VERMUT', '#ff5a78'],
  ['LA STELLA', '#ffe08a'],
  ['RADIO MARE', '#6fc4f0'],
];
export const BLADE_KINDS = BLADES.length;
export const ROOF_KINDS = ROOFS.length;

const W = 1024;
const H = 1024;
const COLUMN = W / 2 / BLADES.length;
const ROW = H / ROOFS.length;

let painted: CanvasTexture | null = null;

function letters(): CanvasTexture {
  if (painted) return painted;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const font = (px: number): string => `700 ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  BLADES.forEach(([word, back, ink], i) => {
    const x = i * COLUMN;
    c.fillStyle = back;
    c.fillRect(x, 0, COLUMN, H);
    c.strokeStyle = ink;
    c.lineWidth = 3;
    c.beginPath();
    c.roundRect(x + 7, 10, COLUMN - 14, H - 20, 22);
    c.stroke();
    c.fillStyle = ink;
    const step = (H - 90) / word.length;
    c.font = font(Math.min(86, step * 0.95));
    [...word].forEach((l, k) => c.fillText(l, x + COLUMN / 2, 45 + (k + 0.5) * step + 4, COLUMN - 18));
  });
  ROOFS.forEach(([word, ink], i) => {
    c.fillStyle = ink;
    c.font = font(ROW * 0.92);
    c.fillText(word, W * 0.75, (i + 0.5) * ROW + 6, W / 2 - 16);
  });
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return (painted = t);
}

export class Neon {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];

  private quad(
    at: Frame,
    p: readonly [P3, P3, P3, P3],
    n: P3,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
  ): void {
    const uv = [
      [u0, v1],
      [u1, v1],
      [u1, v0],
      [u0, v0],
    ] as const;
    for (const i of [0, 1, 2, 0, 2, 3] as const) {
      const [x, y, z] = p[i];
      this.pos.push(at.x + x * at.cos - z * at.sin, at.y + y, at.z + x * at.sin + z * at.cos);
      this.nor.push(n[0] * at.cos - n[2] * at.sin, n[1], n[0] * at.sin + n[2] * at.cos);
      this.uv.push(uv[i][0], 1 - uv[i][1]);
    }
  }

  /** Both faces of a board that stands out from a wall, +z being out of it. */
  blade(at: Frame, x: number, y0: number, y1: number, z0: number, z1: number, kind: number): void {
    const u = (k: number): number => ((kind + k) * COLUMN) / W;
    const o = 0.13;
    this.quad(
      at,
      [
        [x + o, y0, z1],
        [x + o, y0, z0],
        [x + o, y1, z0],
        [x + o, y1, z1],
      ],
      [1, 0, 0],
      u(0.02),
      0,
      u(0.98),
      1,
    );
    this.quad(
      at,
      [
        [x - o, y0, z0],
        [x - o, y0, z1],
        [x - o, y1, z1],
        [x - o, y1, z0],
      ],
      [-1, 0, 0],
      u(0.02),
      0,
      u(0.98),
      1,
    );
  }

  /** Letters standing on a roof, to be read from both sides. */
  roof(at: Frame, x0: number, x1: number, y0: number, y1: number, z: number, kind: number): void {
    const v = (k: number): number => (kind + k) / ROOFS.length;
    this.quad(
      at,
      [
        [x0, y0, z],
        [x1, y0, z],
        [x1, y1, z],
        [x0, y1, z],
      ],
      [0, 0, 1],
      0.5,
      v(0),
      1,
      v(1),
    );
    this.quad(
      at,
      [
        [x1, y0, z - 0.02],
        [x0, y0, z - 0.02],
        [x0, y1, z - 0.02],
        [x1, y1, z - 0.02],
      ],
      [0, 0, -1],
      0.5,
      v(0),
      1,
      v(1),
    );
  }

  build(): Bare {
    const part = (name: string, list: readonly number[], size: number): Bare['attributes'][number] => ({
      name,
      array: new Float32Array(list),
      size,
      normalized: false,
    });
    const attributes = [part('position', this.pos, 3), part('normal', this.nor, 3), part('uv', this.uv, 2)];
    return { attributes, index: null, box: null, sphere: null };
  }
}

export function lightUp(neon: Bare): Mesh {
  const material = new MeshLambertMaterial({ map: letters(), alphaTest: 0.5 });
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, AIR);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      // The bright strokes are the tubes; the board behind them only catches their light.
      totalEmissiveRadiance += diffuseColor.rgb * uLamps
        * mix(0.5, 2.6, smoothstep(0.3, 0.75, max(diffuseColor.r, diffuseColor.g)));`,
    );
  };
  material.customProgramCacheKey = () => 'neon';
  const mesh = new Mesh(dress(neon), openAir(material, { snow: 0, soak: 0 }));
  mesh.matrixAutoUpdate = false;
  return mesh;
}
