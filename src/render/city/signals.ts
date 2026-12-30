/** Traffic lights: posts with an arm over the road, and lenses that keep time by themselves. */
import {
  BufferAttribute,
  type BufferGeometry,
  type Group,
  Mesh,
  MeshBasicMaterial,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { AMBER, GREEN, phaseOf, ROUND, SIGNAL_POSTS, type SignalPost } from '../../world/signals';
import { ChunkedBuilder, frame, GeoBuilder, type P3, type Rgb, rgb } from '../geo';
import { around } from '../bake';
import { DetailGroup } from '../lod';

const STEEL = rgb(0x5d5a66);
const CASE = rgb(0x34333e);
const LENSES: readonly Rgb[] = [rgb(0xff3b22), rgb(0xffab2e), rgb(0x3fe08a)];

/** Seconds on the clock of the lights, as kept by the traffic. */
export const uSignalClock = { value: 0 };

/** Metres to the side of what is drawn at once, and from the middle of it to where a light is less than a dot. */
const BLOCK = 384;
const SEEN = 1100;

export class Signals {
  readonly group: Group;
  private readonly lenses: { mesh: Mesh; x: number; z: number }[] = [];
  private readonly detail = new DetailGroup(120, 260);

  constructor(all: readonly SignalPost[] = SIGNAL_POSTS) {
    const posts = new ChunkedBuilder(64);
    const blocks = new Map<string, { x: number; z: number; lenses: GeoBuilder; timing: number[] }>();
    for (const s of all) {
      const { x, z } = around(s.x, s.z, BLOCK);
      const key = `${x},${z}`;
      let block = blocks.get(key);
      if (!block) blocks.set(key, (block = { x, z, lenses: new GeoBuilder(), timing: [] }));
      /** `timing`: seconds each lens runs ahead, and which of the three it is. */
      const { lenses, timing } = block;
      const g = posts.for(s.x, s.z);
      // +x is the way the traffic is heading, so its drivers look at the -x side.
      g.at = lenses.at = frame(s.x, s.y, s.z, s.yaw);
      g.cylinder(0, -0.2, 0, 0.16, 0.5, 0.13, 10, STEEL);
      g.cylinder(0, 0.5, 0, 0.09, 5.75, 0.07, 10, STEEL);
      g.beam([0, 5.6, 0], [0, 5.75, -s.arm], 0.055, STEEL);
      const lead = phaseOf(s.axis, s.offset, 0);
      for (const [y, z, k] of [
        [2.35, -0.02, 0.8],
        [4.62, -s.arm + 0.1, 1],
      ] as const) {
        const e = 0.17 * k;
        g.box(-0.32, y, z - 0.21 * k, -0.08, y + 1.12 * k, z + 0.21 * k, CASE, { bottom: true });
        for (let i = 0; i < 3; i++) {
          const cy = y + (0.92 - i * 0.36) * k;
          // A visor over each lens.
          g.box(-0.5, cy + e * 0.86, z - e, -0.32, cy + e * 1.02, z + e, CASE, { bottom: true });
          const rim = 12;
          const middle = lenses.vertex([-0.335, cy, z], [-1, 0, 0], LENSES[i]!);
          for (let j = 0; j <= rim; j++) {
            const a = (j / rim) * Math.PI * 2;
            const p: P3 = [-0.33, cy + Math.sin(a) * e, z + Math.cos(a) * e];
            lenses.vertex(p, [-1, 0, 0], LENSES[i]!);
            if (j) lenses.face(middle, middle + j + 1, middle + j);
          }
          for (let j = 0; j < rim + 2; j++) timing.push(lead, i);
        }
      }
    }
    this.detail.addLayers([{ chunks: posts, range: 'mid', casts: true }]);
    this.group = this.detail.group;
    const material = lensMaterial();
    for (const { x, z, lenses, timing } of blocks.values()) {
      const geometry: BufferGeometry = lenses.build();
      geometry.setAttribute('aTiming', new BufferAttribute(new Float32Array(timing), 2));
      const mesh = new Mesh(geometry, material);
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      this.lenses.push({ mesh, x, z });
    }
  }

  setDistances(reach: number, shadows: number): void {
    this.detail.set(reach, reach, Infinity, shadows);
  }

  update(x: number, z: number, clock: number): void {
    // Kept small, as phones count in few digits.
    uSignalClock.value = clock % ROUND;
    this.detail.update(x, z);
    for (const l of this.lenses) l.mesh.visible = Math.hypot(l.x - x, l.z - z) < SEEN;
  }
}

function lensMaterial(): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ vertexColors: true, side: 2 });
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms['uClock'] = uSignalClock;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aTiming;\nuniform float uClock;')
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        float t = mod(uClock + aTiming.x, ${ROUND.toFixed(1)});
        float shows = t < ${GREEN.toFixed(1)} ? 2.0 : t < ${(GREEN + AMBER).toFixed(1)} ? 1.0 : 0.0;
        vColor.rgb *= abs(shows - aTiming.y) < 0.5 ? 2.6 : 0.09;`,
      );
  };
  return material;
}
