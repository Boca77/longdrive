/** Birds that come and go: small flocks on the verge, starlings at dusk and dawn, and geese passing over. */
import {
  BufferAttribute,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { clamp01, damp, lerp, Rng, TAU } from '../../core/math';
import { rgb } from '../geo';
import { surfaceMaterial } from '../materials';
import { birdBody, wingGeometry } from './country';

/** Where the car is, and what it is like there. */
export interface Setting {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  /** 0..1 how far out in the country, and nothing overhead. */
  country: number;
  /** 0..1 how much of the day it is for starlings, and for geese. */
  dusk: number;
  day: number;
}

/** Finds the ground at a place if a flock could settle there. */
export type Verge = (x: number, z: number) => number | null;

const FLOCK = 22;
/** Seconds in the air before they are gone. */
const AWAY = 7.5;
/** How near a car they put up with, and a moment more for every metre a second. */
const NERVE = 13;

interface Small {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  /** Seconds since it took off; below 0 it still sits. */
  air: number;
  phase: number;
  scale: number;
}

/** A bird far off is two wings that beat. Where each one flies is worked out on the graphics card. */
function sky(
  count: number,
  path: string,
  span: number,
  beat: number,
  rng: Rng,
): { mesh: Mesh; material: ShaderMaterial } {
  const g = new InstancedBufferGeometry();
  // Along x it flies; the last number says how far out on the wing a corner is.
  const corner = new Float32Array([
    0.42, 0, 0, -0.3, 0, 0, -0.12, 0, 1, 0.42, 0, 0, -0.12, 0, -1, -0.3, 0, 0,
  ]);
  g.setAttribute('position', new BufferAttribute(corner, 3));
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    // Even through a ball, thicker towards the middle.
    const y = rng.range(-1, 1);
    const a = rng.range(0, TAU);
    const r = rng.next() ** 0.55;
    const flat = Math.sqrt(1 - y * y) * r;
    seed.set([Math.cos(a) * flat, y * r, Math.sin(a) * flat, i], i * 4);
  }
  g.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4));
  g.instanceCount = count;
  const material = new ShaderMaterial({
    side: DoubleSide,
    uniforms: {
      uAt: { value: new Vector3() },
      uClock: { value: 0 },
      uAhead: { value: 0 },
      uShow: { value: 0 },
      uColor: { value: new Color(0.028, 0.024, 0.034) },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform vec3 uAt;
      uniform float uClock, uAhead, uShow;
      vec3 place(float t) {
        ${path}
      }
      void main() {
        vec3 at = place(uClock);
        vec3 ahead = normalize(place(uClock + 0.12) - at + vec3(1e-4, 0.0, 0.0));
        vec3 side = normalize(cross(ahead, vec3(0.0, 1.0, 0.0)));
        vec3 up = cross(side, ahead);
        float beat = sin(uClock * ${beat.toFixed(1)} + aSeed.w * 2.4);
        float size = ${span.toFixed(2)} * smoothstep(0.0, 1.0, uShow * 1.6 - fract(aSeed.w * 0.618) * 0.6);
        vec3 p = at + size * (ahead * position.x + side * position.z + up * abs(position.z) * beat * 0.55);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      void main() { gl_FragColor = vec4(uColor, 1.0); }`,
  });
  const mesh = new Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return { mesh, material };
}

/** A cloud of birds that stretches, folds and turns over on itself. */
const STARLINGS = /* glsl */ `
  vec3 s = aSeed.xyz;
  float turn = t * 0.36 + 0.9 * sin(t * 0.21 + s.y * 1.7) + s.y * 1.1;
  s.xz = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * s.xz;
  vec3 stretch = vec3(1.0 + 0.5 * sin(t * 0.31), 0.52 + 0.24 * sin(t * 0.43 + 1.0), 1.0 + 0.45 * sin(t * 0.27 + 2.0));
  vec3 p = s * stretch * 34.0;
  p.y += 9.0 * sin(p.x * 0.045 + t * 0.7) + 5.0 * sin(p.z * 0.07 - t * 0.9);
  p.x += 12.0 * sin(p.y * 0.07 + t * 0.52);
  p.z += 10.0 * sin(p.x * 0.05 - t * 0.44);
  p += 0.7 * vec3(sin(t * 1.9 + aSeed.w), sin(t * 2.3 + aSeed.w * 1.7), cos(t * 1.7 + aSeed.w * 0.6));
  p += vec3(46.0 * sin(t * 0.11), 9.0 * sin(t * 0.17), 46.0 * cos(t * 0.083));
  return uAt + p;`;

/** One in front and the rest behind it, each a little out of the wake of the one before. */
const GEESE = /* glsl */ `
  float n = aSeed.w;
  float row = ceil(n * 0.5);
  float arm = mod(n, 2.0) < 0.5 ? 1.0 : -1.0;
  vec3 p = vec3(-row * 3.3, 0.0, arm * row * (arm > 0.0 ? 2.7 : 2.4));
  p += 0.35 * vec3(sin(t * 0.7 + n * 2.0), sin(t * 0.9 + n * 1.3), cos(t * 0.6 + n));
  p.x += t * 15.0;
  float c = cos(uAhead);
  float s = sin(uAhead);
  return uAt + vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);`;

/** Seconds geese take to go over, and how far off they come from. */
const OVER = 66;

export class Flocks {
  readonly group = new Group();
  private readonly rng = new Rng(808);
  private readonly birds: Small[] = [];
  private readonly body: InstancedMesh;
  private readonly wings: InstancedMesh;
  private readonly starlings;
  private readonly geese;
  private readonly m = new Matrix4();
  private readonly w = new Matrix4();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly v = new Vector3();
  private time = 0;
  /** Seconds until the next flock settles by the road, and the next geese come over. */
  private wait = 4;
  private pass = 25;
  /** Something loud has just happened. */
  private alarm = false;

  constructor(many = 900) {
    const { rng } = this;
    const count = FLOCK;
    this.body = new InstancedMesh(birdBody(), surfaceMaterial({ mottle: 0.02 }), count);
    this.wings = new InstancedMesh(
      wingGeometry(),
      surfaceMaterial({ mottle: 0.02, side: 2, unflipped: true }),
      count * 2,
    );
    const color = new Color();
    for (let i = 0; i < count; i++) {
      color.set(...rgb([0x4d4452, 0x5b4d52, 0x3f3a4a, 0x6a5a55][i % 4]!));
      this.body.setColorAt(i, color);
      this.wings.setColorAt(i * 2, color);
      this.wings.setColorAt(i * 2 + 1, color);
    }
    for (const mesh of [this.body, this.wings]) {
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.visible = false;
      this.group.add(mesh);
    }
    this.starlings = sky(many, STARLINGS, 1.15, 17, rng);
    this.geese = sky(15, GEESE, 2.2, 7.5, rng);
    this.geese.material.uniforms['uColor']!.value = new Color(0.075, 0.062, 0.06);
    this.group.add(this.starlings.mesh, this.geese.mesh);
  }

  /** Everything that sits near takes off. */
  scare(): void {
    this.alarm = true;
  }

  /** Returns how many birds took off this step. */
  update(dt: number, at: Setting, verge: Verge): number {
    this.time += dt;
    this.dusk(dt, at);
    this.passing(dt, at);
    const startled = this.beside(dt, at, verge);
    this.alarm = false;
    return startled;
  }

  private dusk(dt: number, at: Setting): void {
    const { mesh, material } = this.starlings;
    const u = material.uniforms as {
      uAt: { value: Vector3 };
      uClock: { value: number };
      uShow: { value: number };
    };
    u.uClock.value = this.time;
    const far = Math.hypot(u.uAt.value.x - at.x, u.uAt.value.z - at.z);
    const wanted = at.dusk * clamp01(at.country * 1.6) > 0.35 && far < 620;
    u.uShow.value = clamp01(u.uShow.value + (wanted ? dt : -dt) * 0.4);
    // They gather again wherever the car has got to, off to one side of the road ahead.
    if (u.uShow.value <= 0 && at.dusk * at.country > 0.2) {
      const a = at.yaw + (this.rng.chance(0.5) ? 0.2 : -0.2);
      u.uAt.value.set(at.x + Math.cos(a) * 290, at.y + 43, at.z + Math.sin(a) * 290);
    }
    mesh.visible = u.uShow.value > 0;
  }

  private passing(dt: number, at: Setting): void {
    const { mesh, material } = this.geese;
    const u = material.uniforms;
    const show = u['uShow']!;
    if (mesh.visible) {
      const t = ((u['uClock']!.value as number) += dt);
      show.value = clamp01(Math.min(t + OVER / 2, OVER / 2 - t) * 0.5);
      if (t < OVER / 2) return;
      mesh.visible = false;
      this.pass = this.rng.range(45, 100);
      return;
    }
    if (at.day < 0.5 || (this.pass -= dt) > 0) return;
    // Across the road ahead, so that they are seen without looking for them.
    const across = at.yaw + (this.rng.chance(0.5) ? 1 : -1) * this.rng.range(1, 2);
    const near = 130 + at.speed * 11;
    (u['uAt']!.value as Vector3).set(
      at.x + Math.cos(at.yaw) * near,
      at.y + this.rng.range(42, 60),
      at.z + Math.sin(at.yaw) * near,
    );
    u['uAhead']!.value = across;
    u['uClock']!.value = -OVER / 2;
    show.value = 0;
    mesh.visible = true;
  }

  /** Puts a flock down beside the road ahead, or doesn't if there is no good spot. */
  private settle(at: Setting, verge: Verge): void {
    const { rng } = this;
    const ahead = rng.range(75, 110);
    const side = (rng.chance(0.5) ? 1 : -1) * rng.range(7.5, 13);
    const c = Math.cos(at.yaw);
    const s = Math.sin(at.yaw);
    const x = at.x + c * ahead - s * side;
    const z = at.z + s * ahead + c * side;
    const n = rng.int(10, FLOCK);
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, TAU);
      const r = 4.4 * Math.sqrt(rng.next());
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      const y = verge(px, pz);
      if (y === null || Math.abs(y - at.y) > 9) continue;
      this.birds.push({
        x: px,
        y,
        z: pz,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: rng.range(0, TAU),
        // They do not all make up their minds at once.
        air: -rng.range(0.02, 0.5),
        phase: rng.range(0, 100),
        scale: rng.range(1.5, 1.9),
      });
    }
  }

  private beside(dt: number, at: Setting, verge: Verge): number {
    const { birds, rng } = this;
    if (!birds.length) {
      if (at.speed > 7 && at.country > 0.45) this.wait -= dt;
      if (this.wait <= 0) {
        this.settle(at, verge);
        this.wait = birds.length ? rng.range(7, 18) : 1.2;
      }
    }
    let startled = 0;
    const [lead] = birds;
    if (lead && lead.vy === 0) {
      const d = Math.hypot(lead.x - at.x, lead.z - at.z);
      if (d < NERVE + at.speed * 1.3 || (this.alarm && d < 90)) {
        // Off together, away from the car, up and to the side.
        const off = Math.atan2(lead.z - at.z, lead.x - at.x);
        for (const b of birds) {
          const a = off + rng.range(-0.35, 0.35);
          const v = rng.range(9, 13) + Math.min(at.speed, 30) * 0.32;
          b.vx = Math.cos(a) * v;
          b.vz = Math.sin(a) * v;
          b.vy = rng.range(4.5, 7.5);
        }
        startled = birds.length;
      } else if (d > 190) birds.length = 0;
    }
    birds.forEach((b, i) => {
      if (b.vy !== 0 && (b.air += dt) > 0) {
        // Climbing at first, then streaming away in a wave.
        const wave = Math.sin(this.time * 1.7 + b.phase * 0.02 + i * 0.13);
        b.x += (b.vx - b.vz * wave * 0.28) * dt;
        b.z += (b.vz + b.vx * wave * 0.28) * dt;
        b.y += b.vy * dt;
        b.vy = damp(b.vy, 1.4 + wave, 0.7, dt) || 0.01;
        b.yaw = Math.atan2(b.vz + b.vx * wave * 0.28, b.vx - b.vz * wave * 0.28);
      }
      const up = b.air > 0;
      const size = b.scale * (up ? 1 - clamp01((b.air - AWAY + 1.5) / 1.5) : 1);
      const flap = up ? Math.sin(this.time * 31 + b.phase) * 0.9 + 0.15 : 0;
      const fold = up ? clamp01(b.air * 6) : 0;
      const peck = up ? 0 : Math.max(0, Math.sin(this.time * 2.6 + b.phase * 5)) ** 5 * 0.55;
      this.q.setFromAxisAngle(this.v.set(0, 1, 0), -b.yaw);
      if (peck) this.q.multiply(new Quaternion().setFromAxisAngle(this.v.set(0, 0, 1), -peck));
      this.m.compose(this.v.set(b.x, b.y, b.z), this.q, this.s.setScalar(Math.max(0.001, size)));
      this.body.setMatrixAt(i, this.m);
      for (const side of [1, -1]) {
        this.q.setFromAxisAngle(this.v.set(1, 0, 0), side * -flap);
        const open = lerp(0.01, 1, fold);
        this.w.compose(this.v.set(0, 0.165, side * 0.045), this.q, this.s.set(open, 1, side * open));
        this.wings.setMatrixAt(i * 2 + (side > 0 ? 0 : 1), this.w.premultiply(this.m));
      }
    });
    if (birds.length && birds.every((b) => b.air > AWAY)) birds.length = 0;
    this.body.count = birds.length;
    this.wings.count = birds.length * 2;
    for (const mesh of [this.body, this.wings]) {
      mesh.visible = birds.length > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
    return startled;
  }
}
