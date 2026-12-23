/** Rain and snow in a box of air that travels with the camera. All of the falling happens on the GPU. */
import {
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  type PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import { Rng } from '../core/math';
import { AIR } from './light';

/** Sides of the box, metres. */
const BOX = new Vector3(28, 17, 28);
const MOST = 3600;

const wrap = (v: number, size: number): number => ((v % size) + size) % size;

class Drops {
  readonly mesh: Mesh;
  private readonly geometry = new InstancedBufferGeometry();
  private readonly moved = new Vector3();
  private readonly trail = { value: new Vector3() };
  private readonly strength = { value: 0 };

  constructor(
    private readonly fall: Vector3,
    kind: 'rain' | 'snow',
    time: { value: number },
  ) {
    const quad = new PlaneGeometry(1, 1);
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.geometry.setIndex(quad.getIndex());
    const rng = new Rng(kind === 'rain' ? 71 : 72);
    const seed = Float32Array.from({ length: MOST * 4 }, () => rng.next());
    this.geometry.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4));
    const box = `vec3(${BOX.toArray()
      .map((v) => v.toFixed(1))
      .join(', ')})`;
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      // Streaks turn whichever way they fall.
      side: DoubleSide,
      uniforms: {
        uMoved: { value: this.moved },
        uTrail: this.trail,
        uStrength: this.strength,
        uDay: AIR.uDay,
        uTime: time,
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform vec3 uMoved;
        uniform vec3 uTrail;
        uniform float uTime;
        varying vec2 vP;
        varying float vFade;
        void main() {
          vP = position.xy * 2.0;
          // Everything falls together and comes back in at the far side of the box.
          vec3 at = mod(aSeed.xyz * ${box} + uMoved * (0.8 + 0.4 * ${kind === 'rain' ? '0.5' : 'step(0.5, aSeed.w)'}) - cameraPosition, ${box}) - ${box} * 0.5;
          ${
            kind === 'snow'
              ? 'at.xz += vec2(sin(uTime * 1.1 + aSeed.w * 40.0), cos(uTime * 0.9 + aSeed.w * 57.0)) * 0.45;'
              : ''
          }
          float away = length(at);
          vFade = smoothstep(${(BOX.x / 2).toFixed(1)}, ${(BOX.x / 2 - 6).toFixed(1)}, away) * smoothstep(0.5, 2.0, away);
          at += cameraPosition;
          ${
            kind === 'rain'
              ? /* glsl */ `
          vec4 a = viewMatrix * vec4(at, 1.0);
          vec4 b = viewMatrix * vec4(at - uTrail * (0.7 + 0.6 * aSeed.w), 1.0);
          vec2 along = normalize(b.xy / max(-b.z, 0.1) - a.xy / max(-a.z, 0.1) + 0.00001);
          vec4 v = mix(a, b, position.y + 0.5);
          v.xy += vec2(-along.y, along.x) * position.x * (0.010 + away * 0.0022);`
              : /* glsl */ `
          vec4 v = viewMatrix * vec4(at, 1.0);
          vec4 w = viewMatrix * vec4(at - uTrail, 1.0);
          float size = 0.03 + 0.04 * fract(aSeed.w * 7.0) + away * 0.0026;
          v.xyz = mix(v.xyz, w.xyz, position.y + 0.5);
          v.xy += position.xy * size;`
          }
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP;
        varying float vFade;
        uniform vec3 uDay;
        uniform float uStrength;
        void main() {
          ${
            kind === 'rain'
              ? 'float a = (1.0 - abs(vP.x)) * (1.0 - vP.y * vP.y) * 0.5;'
              : 'float r = dot(vP, vP); if (r > 1.0) discard; float a = (1.0 - r) * 1.5;'
          }
          vec3 light = uDay * ${kind === 'rain' ? '1.1' : '1.35'} + vec3(0.2, 0.18, 0.16);
          gl_FragColor = vec4(min(light, 1.4), min(a, 0.92) * vFade * uStrength);
        }`,
    });
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2100;
  }

  /** `vx`, `vy`, `vz` is how the camera moves, which slants and stretches the streaks. */
  update(dt: number, amount: number, most: number, wind: number, v: Vector3, exposure: number): void {
    this.mesh.visible = amount > 0.01;
    if (!this.mesh.visible) return;
    const { fall, moved } = this;
    moved.x = moved.x + fall.x * wind * dt;
    moved.y = moved.y + fall.y * dt;
    moved.z = moved.z + fall.z * wind * dt;
    // The two speeds of snow, 0.8 and 1.2, both come round after five boxes.
    for (const a of ['x', 'y', 'z'] as const) moved[a] = wrap(moved[a], BOX[a] * 5);
    this.geometry.instanceCount = Math.round(Math.min(MOST, most * (0.3 + 0.7 * amount)));
    this.strength.value = Math.min(1, amount * 1.6) * exposure;
    this.trail.value.set(fall.x * wind - v.x, fall.y - v.y, fall.z * wind - v.z).multiplyScalar(0.036);
  }
}

export class Precipitation {
  readonly group = new Group();
  /** Drops at full strength. */
  most = 1200;
  private readonly rain: Drops;
  private readonly snow: Drops;
  private readonly was = new Vector3(NaN);
  private readonly speed = new Vector3();
  private readonly v = new Vector3();
  private exposure = 1;

  constructor(time: { value: number }) {
    this.rain = new Drops(new Vector3(1.6, -13, 0.7), 'rain', time);
    this.snow = new Drops(new Vector3(0.9, -1.7, 0.4), 'snow', time);
    this.group.add(this.rain.mesh, this.snow.mesh);
  }

  /** `sheltered` under a tunnel roof, where nothing falls. */
  update(
    dt: number,
    now: { rain: number; flakes: number; wind: number },
    camera: PerspectiveCamera,
    sheltered: boolean,
  ): void {
    if (dt > 0) {
      this.v.subVectors(camera.position, this.was).divideScalar(dt);
      // A cut to another view is not a movement.
      if (!(this.v.length() < 90)) this.v.set(0, 0, 0);
      this.speed.lerp(this.v, Math.min(1, dt * 8));
      this.was.copy(camera.position);
      this.exposure += ((sheltered ? 0 : 1) - this.exposure) * Math.min(1, dt * 5);
    }
    this.rain.update(dt, now.rain, this.most, now.wind, this.speed, this.exposure);
    this.snow.update(dt, now.flakes, this.most, now.wind, this.speed, this.exposure);
  }
}
