/** Woodland floor, the mountain stream and butterflies. */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { clamp01, hash2, Rng, TAU } from '../../core/math';
import { gorgeX, STREAM } from '../../world/nature';
import type { World } from '../../world/world';
import { bar, ellipsoid, lathe } from '../curves';
import { blend, type ChunkedBuilder, frame, GeoBuilder, type P3, rgb, shade } from '../geo';
import { LIGHT, SKY_GLSL, skyUniforms, TEXTURE_NOISE_GLSL, uNoise } from '../light';
import { shared, surfaceMaterial } from '../materials';

const BARK = rgb(0x8a6550);
const HEART = rgb(0xe0b985);
const MOSS = rgb(0x8c9e48);

export function woodlandFloor(world: World, solid: ChunkedBuilder, fine: ChunkedBuilder): void {
  for (const l of world.dressing.litter) {
    if (!solid.keeps(l.x, l.z)) continue;
    const g = (l.kind === 2 ? fine : solid).for(l.x, l.z);
    g.at = frame(l.x, l.y, l.z, l.rot);
    if (l.kind === 0) {
      const w = 1.7 * l.k;
      const c = Math.cos(l.rot);
      const s = Math.sin(l.rot);
      const y = (x: number): number => world.terrain.height(l.x + x * c, l.z + x * s) - l.y + 0.18;
      const line: P3[] = [
        [-w, y(-w), 0],
        [0, y(0), 0.08],
        [w, y(w), 0],
      ];
      bar(
        g,
        line,
        (t) => 0.25 - 0.06 * t,
        (p) => (p[1] > y(p[0]) + 0.13 ? blend(BARK, MOSS, 0.7) : BARK),
        10,
      );
      for (const [x, k] of [
        [-w, 1],
        [w, 0.78],
      ] as const) {
        ellipsoid(g, [x, y(x), 0], [0.05, 0.235 * k, 0.235 * k], HEART, 12, 6);
      }
      bar(
        g,
        [
          [0.3, y(0.3) + 0.1, 0],
          [0.6, y(0.5) + 0.62, 0.28],
        ],
        (t) => 0.07 - 0.04 * t,
        BARK,
        6,
      );
    } else if (l.kind === 1) {
      const r = 0.34 * l.k;
      lathe(
        g,
        [0, -0.25, 0],
        [0, 1, 0],
        [
          [r * 1.5, 0],
          [r * 1.15, 0.35],
          [r, 0.62],
          [r * 0.94, 0.68],
          [r * 0.8, 0.68],
          [0, 0.67],
        ],
        14,
        [BARK, BARK, BARK, BARK, HEART, HEART],
      );
      ellipsoid(g, [-r * 0.9, 0.1, 0.1], [0.16, 0.1, 0.2], MOSS, 8, 5);
    } else {
      for (let i = 0; i < 5; i++) {
        const a = i * 2.4;
        const d = 0.1 + 0.09 * i;
        const h = (0.2 - i * 0.022) * l.k;
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        bar(
          g,
          [
            [x, -0.05, z],
            [x, h, z],
          ],
          0.024,
          rgb(0xfdf0da),
          6,
        );
        lathe(
          g,
          [x, h - 0.02, z],
          [0, 1, 0],
          [
            [0.085, 0],
            [0.09, 0.02],
            [0.06, 0.065],
            [0, 0.085],
          ],
          10,
          i % 2 ? rgb(0xd9482f) : rgb(0xe58a4a),
        );
      }
    }
    g.reset();
  }
}

/** Clear, stepped water with foam where it falls, over the pebbles of its own bed. */
export function createStream(world: World): Mesh {
  const pos: number[] = [];
  const aux: number[] = [];
  const idx: number[] = [];
  const step = 1.5;
  const lats = [-15, -11, -8, -5.5, -3, -1, 1, 3, 5.5, 8, 11, 15];
  const n = Math.floor((STREAM.to - 1 - STREAM.from) / step);
  for (let i = 0; i <= n; i++) {
    const z = STREAM.from + i * step;
    const y = world.river.level(z);
    const drop = clamp01(((world.river.level(z - 1.5) - world.river.level(z + 1.5)) / 3) * 3.2);
    for (const lat of lats) {
      const x = gorgeX(z) + lat;
      pos.push(x, y, z);
      aux.push(y - world.terrain.height(x, z), drop);
    }
    if (i === n) continue;
    for (let k = 0; k < lats.length - 1; k++) {
      const a = i * lats.length + k;
      // Dry banks are not worth drawing.
      if (Math.max(aux[a * 2]!, aux[a * 2 + 2]!) < -1.2) continue;
      idx.push(a, a + lats.length, a + 1, a + 1, a + lats.length, a + lats.length + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aStream', new BufferAttribute(new Float32Array(aux), 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const material = new ShaderMaterial({
    transparent: true,
    side: DoubleSide,
    uniforms: { ...skyUniforms(), uTime: shared.uTime, uNoise, uSunColor: { value: LIGHT.sun } },
    vertexShader: /* glsl */ `
      attribute vec2 aStream;
      varying vec2 vStream;
      varying vec3 vWorld;
      void main() {
        vStream = aStream;
        vWorld = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vStream;
      varying vec3 vWorld;
      uniform float uTime;
      uniform vec3 uSunColor;
      uniform vec3 uDay;
      ${SKY_GLSL}
      ${TEXTURE_NOISE_GLSL}
      void main() {
        float depth = vStream.x;
        if (depth < 0.0) discard;
        vec2 p = vWorld.xz;
        // Everything is carried downstream, +z, faster over the falls.
        float run = uTime * 1.6;
        float a = vnoise(vec2(p.x * 1.1, p.y * 0.55 - run));
        float b = vnoise(vec2(p.x * 2.7 + 4.0, p.y * 1.3 - run * 1.9));
        float ripple = a * 0.6 + b * 0.4;
        vec3 c = mix(vec3(0.36, 0.60, 0.50), vec3(0.06, 0.32, 0.36), smoothstep(0.1, 0.9, depth));
        c *= (0.86 + 0.28 * ripple) * uDay;
        vec3 view = normalize(vWorld - cameraPosition);
        vec3 n = normalize(vec3((a - 0.5) * 0.4, 1.0, (b - 0.5) * 0.4));
        vec3 r = reflect(view, n);
        r.y = abs(r.y);
        float fresnel = 0.04 + 0.6 * pow(1.0 - max(dot(-view, n), 0.0), 4.0);
        c = mix(c, skyColor(normalize(r)), fresnel);
        float fall = vStream.y;
        float streak = vnoise(vec2(p.x * 3.6, vWorld.y * 1.6 + p.y * 0.8 - run * 3.2));
        float foam = 0.92 * smoothstep(0.3, 0.95, fall * 0.72 + (streak - 0.5) * 1.1) * smoothstep(0.02, 0.3, fall);
        float edge = 1.0 - smoothstep(0.03, 0.13 + 0.08 * a, depth);
        foam = max(foam, edge * 0.5);
        foam = max(foam, smoothstep(0.78, 0.84, ripple) * 0.4);
        c = mix(c, vec3(1.0, 0.97, 0.9) * uDay, foam);
        c *= cloudShade(p, uTime);
        gl_FragColor = vec4(c, mix(0.62 + 0.35 * smoothstep(0.0, 0.7, depth), 0.97, max(foam, fresnel)));
      }`,
  });
  const mesh = new Mesh(g, material);
  mesh.matrixAutoUpdate = false;
  return mesh;
}

const WINGS = [0xf6b13c, 0xfdf4e3, 0x6a8fd6, 0xe8643c, 0xf6d24a];

/** A few butterflies that keep company with the camera wherever there are flowers. */
export class Butterflies {
  readonly mesh: InstancedMesh;
  private readonly items: { at: Vector3; phase: number; show: number }[] = [];
  private readonly rng = new Rng(616);
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly roll = new Quaternion();
  private readonly v = new Vector3();
  private readonly size = new Vector3();
  private time = 0;

  constructor(private readonly world: World) {
    const g = new GeoBuilder();
    // One wing, hinged along x and reaching to +z.
    const wing: P3[] = [
      [0.03, 0, 0],
      [0.075, 0, 0.06],
      [0.05, 0, 0.1],
      [-0.01, 0, 0.055],
      [-0.055, 0, 0.075],
      [-0.06, 0, 0.03],
      [-0.03, 0, 0],
    ];
    const c = rgb(0xffffff);
    const hub = g.vertex([0, 0, 0], [0, 1, 0], c);
    const ids = wing.map((p, i) => g.vertex(p, [0, 1, 0], shade(c, i === 2 || i === 4 ? 0.35 : 1)));
    for (let i = 0; i < ids.length - 1; i++) g.face(hub, ids[i]!, ids[i + 1]!);
    const count = 26;
    this.mesh = new InstancedMesh(
      g.build(),
      surfaceMaterial({ mottle: 0, side: 2, unflipped: true }),
      count * 2,
    );
    this.mesh.frustumCulled = false;
    const color = new Color();
    for (let i = 0; i < count; i++) {
      this.items.push({ at: new Vector3(1e6, 0, 0), phase: hash2(i, 1, 5) * 100, show: 0 });
      color.setHex(WINGS[i % WINGS.length]!);
      this.mesh.setColorAt(i * 2, color);
      this.mesh.setColorAt(i * 2 + 1, color);
    }
  }

  update(dt: number, x: number, z: number): void {
    this.time += dt;
    this.items.forEach((b, i) => {
      if (Math.hypot(b.at.x - x, b.at.z - z) > 34) {
        // Settle somewhere new nearby, if it is in bloom.
        const a = this.rng.next() * TAU;
        const d = 7 + this.rng.next() * 22;
        const px = x + Math.cos(a) * d;
        const pz = z + Math.sin(a) * d;
        const bloom = this.world.paint.sample(px, pz);
        b.show = bloom.flower > 0.25 ? 1 : 0;
        b.at.set(px, this.world.terrain.height(px, pz) + 0.9, pz);
      }
      const t = this.time + b.phase;
      const flutter = 0.25 + 0.95 * Math.abs(Math.sin(t * 11));
      this.v.set(
        b.at.x + Math.sin(t * 0.7) * 1.9 + Math.sin(t * 2.9) * 0.3,
        b.at.y + Math.sin(t * 1.9) * 0.35 + Math.sin(t * 5.3) * 0.1,
        b.at.z + Math.cos(t * 0.55) * 1.9,
      );
      const yaw = Math.atan2(-Math.sin(t * 0.55) * 1.05, Math.cos(t * 0.7) * 1.33);
      this.q.setFromAxisAngle(this.size.set(0, 1, 0), -yaw);
      for (const side of [1, -1]) {
        this.roll.setFromAxisAngle(this.size.set(1, 0, 0), -side * flutter).premultiply(this.q);
        this.m.compose(this.v, this.roll, this.size.set(b.show, b.show, side * b.show || 0.0001));
        this.mesh.setMatrixAt(i * 2 + (side > 0 ? 0 : 1), this.m);
      }
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
