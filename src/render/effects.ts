import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import { clamp01 } from '../core/math';
import { AIR, LIGHT } from './light';
import { openAir } from './openAir';

const SMOKE = 260;

/** Soft, sunlit puffs for tyre smoke and dust. */
class Puffs {
  readonly mesh: Mesh;
  private readonly pos = new Float32Array(SMOKE * 4);
  private readonly look = new Float32Array(SMOKE * 4);
  private readonly vel = new Float32Array(SMOKE * 3);
  private readonly age = new Float32Array(SMOKE).fill(9);
  private readonly life = new Float32Array(SMOKE).fill(1);
  private readonly size = new Float32Array(SMOKE);
  private readonly strength = new Float32Array(SMOKE);
  private readonly posAttr: InstancedBufferAttribute;
  private readonly lookAttr: InstancedBufferAttribute;
  private next = 0;

  constructor() {
    const base = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', base.getAttribute('position'));
    g.setIndex(base.getIndex());
    this.posAttr = new InstancedBufferAttribute(this.pos, 4).setUsage(DynamicDrawUsage);
    this.lookAttr = new InstancedBufferAttribute(this.look, 4).setUsage(DynamicDrawUsage);
    g.setAttribute('aPos', this.posAttr);
    g.setAttribute('aLook', this.lookAttr);
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uSunDir: { value: LIGHT.sunDir }, uDay: AIR.uDay },
      vertexShader: /* glsl */ `
        attribute vec4 aPos;
        attribute vec4 aLook;
        varying vec2 vP;
        varying vec4 vLook;
        varying vec3 vSun;
        uniform vec3 uSunDir;
        void main() {
          vP = position.xy * 2.0;
          vLook = aLook;
          vSun = (viewMatrix * vec4(uSunDir, 0.0)).xyz;
          vec4 v = viewMatrix * vec4(aPos.xyz, 1.0);
          v.xy += position.xy * aPos.w;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP;
        varying vec4 vLook;
        varying vec3 vSun;
        uniform vec3 uDay;
        void main() {
          float r2 = dot(vP, vP);
          if (r2 > 1.0) discard;
          float a = (1.0 - r2);
          vec3 n = vec3(vP, sqrt(1.0 - r2));
          float light = 0.62 + 0.55 * max(dot(n, normalize(vSun)), 0.0);
          gl_FragColor = vec4(vLook.rgb * light * uDay, vLook.a * a * a);
        }`,
    });
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2000;
  }

  emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: Color,
    strength: number,
    size: number,
    life: number,
  ): void {
    const i = this.next;
    this.next = (this.next + 1) % SMOKE;
    this.pos.set([x, y, z, size], i * 4);
    this.vel.set([vx, vy, vz], i * 3);
    this.look.set([color.r, color.g, color.b, 0], i * 4);
    this.age[i] = 0;
    this.life[i] = life;
    this.size[i] = size;
    this.strength[i] = strength;
  }

  update(dt: number): void {
    let alive = false;
    for (let i = 0; i < SMOKE; i++) {
      const life = this.life[i]!;
      if (this.age[i]! >= life) {
        this.look[i * 4 + 3] = 0;
        this.pos[i * 4 + 3] = 0;
        continue;
      }
      alive = true;
      this.age[i]! += dt;
      const t = clamp01(this.age[i]! / life);
      const k = Math.exp(-1.7 * dt);
      for (let a = 0; a < 3; a++) {
        this.vel[i * 3 + a]! *= k;
        this.pos[i * 4 + a]! += this.vel[i * 3 + a]! * dt;
      }
      this.pos[i * 4] = this.pos[i * 4]! + 0.5 * dt;
      this.pos[i * 4 + 3] = this.size[i]! * (1 + 2.6 * Math.sqrt(t));
      this.look[i * 4 + 3] = this.strength[i]! * Math.min(1, t * 9) * (1 - t) ** 1.4;
    }
    this.mesh.visible = alive;
    if (alive) {
      this.posAttr.needsUpdate = true;
      this.lookAttr.needsUpdate = true;
    }
  }
}

const BITS = 420;

/** Petals, chaff and leaves: flat flecks that tumble and settle. */
class Flecks {
  readonly mesh: Mesh;
  private readonly pos = new Float32Array(BITS * 4);
  private readonly spin = new Float32Array(BITS * 4);
  private readonly tint = new Float32Array(BITS * 3);
  private readonly vel = new Float32Array(BITS * 3);
  private readonly age = new Float32Array(BITS).fill(9);
  private readonly life = new Float32Array(BITS).fill(1);
  private readonly size = new Float32Array(BITS);
  private readonly attrs: InstancedBufferAttribute[];
  private next = 0;

  constructor() {
    const g = new InstancedBufferGeometry();
    // Rounded petal: a squashed hexagon.
    const p: number[] = [0, 0, 0];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      p.push(Math.cos(a), Math.sin(a) * 0.72, Math.cos(a) * 0.2);
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
    g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 1]);
    const pos = new InstancedBufferAttribute(this.pos, 4).setUsage(DynamicDrawUsage);
    const spin = new InstancedBufferAttribute(this.spin, 4).setUsage(DynamicDrawUsage);
    const tint = new InstancedBufferAttribute(this.tint, 3).setUsage(DynamicDrawUsage);
    this.attrs = [pos, spin, tint];
    g.setAttribute('aPos', pos);
    g.setAttribute('aSpin', spin);
    g.setAttribute('aTint', tint);
    const material = new ShaderMaterial({
      side: DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aPos;
        attribute vec4 aSpin;
        attribute vec3 aTint;
        varying vec3 vTint;
        void main() {
          vTint = aTint * (0.85 + 0.4 * abs(sin(aSpin.w)));
          float c = cos(aSpin.w);
          float s = sin(aSpin.w);
          vec3 k = aSpin.xyz;
          vec3 p = position * c + cross(k, position) * s + k * dot(k, position) * (1.0 - c);
          gl_Position = projectionMatrix * viewMatrix * vec4(aPos.xyz + p * aPos.w, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vTint;
        void main() { gl_FragColor = vec4(vTint, 1.0); }`,
    });
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
  }

  emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: Color,
    size: number,
  ): void {
    const i = this.next;
    this.next = (this.next + 1) % BITS;
    this.pos.set([x, y, z, size], i * 4);
    const a = Math.random() * Math.PI * 2;
    const b = Math.random() * 2 - 1;
    const r = Math.sqrt(1 - b * b);
    this.spin.set([Math.cos(a) * r, b, Math.sin(a) * r, Math.random() * 6], i * 4);
    this.tint.set([color.r, color.g, color.b], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.age[i] = 0;
    this.life[i] = 1.4 + Math.random() * 1.6;
    this.size[i] = size;
  }

  update(dt: number, ground: (x: number, y: number, z: number) => number): void {
    let alive = false;
    for (let i = 0; i < BITS; i++) {
      if (this.age[i]! >= this.life[i]!) {
        this.pos[i * 4 + 3] = 0;
        continue;
      }
      alive = true;
      this.age[i]! += dt;
      const t = clamp01(this.age[i]! / this.life[i]!);
      const v = i * 3;
      const p = i * 4;
      const drag = Math.exp(-2.4 * dt);
      this.vel[v]! *= drag;
      this.vel[v + 2]! *= drag;
      this.vel[v + 1] = Math.max(-1.6, this.vel[v + 1]! * drag - 5 * dt);
      this.pos[p] = this.pos[p]! + (this.vel[v]! + Math.sin(this.age[i]! * 5 + i) * 0.5) * dt;
      this.pos[p + 1]! += this.vel[v + 1]! * dt;
      this.pos[p + 2]! += this.vel[v + 2]! * dt;
      // Terrain lookups are cheap but not free; stagger them.
      if (this.vel[v + 1]! < 0 && (i + Math.floor(this.age[i]! * 60)) % 4 === 0) {
        const h = ground(this.pos[p]!, this.pos[p + 1]!, this.pos[p + 2]!) + 0.03;
        if (this.pos[p + 1]! < h) {
          this.pos[p + 1] = h;
          this.vel[v] = this.vel[v + 1] = this.vel[v + 2] = 0;
        }
      }
      this.spin[p + 3]! += dt * (3 + (i % 7));
      this.pos[p + 3] = this.size[i]! * Math.min(1, (1 - t) * 4);
    }
    this.mesh.visible = alive;
    if (alive) for (const a of this.attrs) a.needsUpdate = true;
  }
}

const SKID_SEGMENTS = 1400;

/** Tyre marks as one ring-buffered ribbon mesh. */
class Skids {
  readonly mesh: Mesh;
  private readonly pos = new Float32Array(SKID_SEGMENTS * 4 * 3);
  private readonly col = new Float32Array(SKID_SEGMENTS * 4 * 4);
  private readonly posAttr: BufferAttribute;
  private readonly colAttr: BufferAttribute;
  private readonly last: ({ l: Vector3; r: Vector3; a: number } | null)[] = [null, null, null, null];
  private next = 0;
  private dirty = false;

  constructor() {
    const g = new BufferGeometry();
    this.posAttr = new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage);
    this.colAttr = new BufferAttribute(this.col, 4).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('color', this.colAttr);
    const normals = new Float32Array(SKID_SEGMENTS * 4 * 3);
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    g.setAttribute('normal', new BufferAttribute(normals, 3));
    const idx = new Uint16Array(SKID_SEGMENTS * 6);
    for (let i = 0; i < SKID_SEGMENTS; i++) {
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    g.setIndex(new BufferAttribute(idx, 1));
    const material = openAir(
      new MeshLambertMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
      { snow: 0, soak: 0 },
    );
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 10;
  }

  /** Extends the mark of one wheel, or lifts it when `alpha` is 0. */
  mark(
    wheel: number,
    x: number,
    y: number,
    z: number,
    rx: number,
    rz: number,
    alpha: number,
    paved: boolean,
  ): void {
    const prev = this.last[wheel]!;
    if (alpha < 0.05) {
      this.last[wheel] = null;
      return;
    }
    const w = paved ? 0.085 : 0.11;
    const l = new Vector3(x - rx * w, y + 0.03, z - rz * w);
    const r = new Vector3(x + rx * w, y + 0.03, z + rz * w);
    if (!prev) {
      this.last[wheel] = { l, r, a: 0 };
      return;
    }
    const d = prev.l.distanceToSquared(l);
    if (d < 0.06) return;
    if (d > 9) {
      this.last[wheel] = { l, r, a: 0 };
      return;
    }
    const i = this.next;
    this.next = (this.next + 1) % SKID_SEGMENTS;
    this.pos.set(
      [prev.l.x, prev.l.y, prev.l.z, prev.r.x, prev.r.y, prev.r.z, r.x, r.y, r.z, l.x, l.y, l.z],
      i * 12,
    );
    const c = paved ? [0.022, 0.017, 0.028] : [0.16, 0.09, 0.045];
    for (let k = 0; k < 4; k++) this.col.set([c[0]!, c[1]!, c[2]!, k < 2 ? prev.a : alpha], i * 16 + k * 4);
    this.last[wheel] = { l, r, a: alpha };
    this.dirty = true;
  }

  lift(): void {
    this.last.fill(null);
  }

  flush(): void {
    if (!this.dirty) return;
    this.dirty = false;
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }
}

export const PALETTE = {
  smoke: new Color(0xfff3e4),
  dust: new Color(0xe2bd84),
  sand: new Color(0xf3dcae),
  poppy: new Color(0xe33a22),
  wheat: new Color(0xf4c14e),
  grass: new Color(0xb3bd4e),
  lavender: new Color(0xb197d6),
  splinter: new Color(0xd89a62),
  spark: new Color(0xffe9b8),
} as const;

export class Effects {
  readonly group = new Group();
  readonly puffs = new Puffs();
  readonly flecks = new Flecks();
  readonly skids = new Skids();

  constructor() {
    this.group.add(this.skids.mesh, this.flecks.mesh, this.puffs.mesh);
  }

  /** A burst of bits, for collisions. */
  burst(x: number, y: number, z: number, vx: number, vz: number, color: Color, count: number): void {
    for (let i = 0; i < count; i++) {
      this.flecks.emit(
        x + (Math.random() - 0.5) * 0.6,
        y + Math.random() * 0.6,
        z + (Math.random() - 0.5) * 0.6,
        vx * (0.3 + Math.random() * 0.6) + (Math.random() - 0.5) * 5,
        1.5 + Math.random() * 3.5,
        vz * (0.3 + Math.random() * 0.6) + (Math.random() - 0.5) * 5,
        color,
        0.03 + Math.random() * 0.05,
      );
    }
  }

  update(dt: number, ground: (x: number, y: number, z: number) => number): void {
    this.puffs.update(dt);
    this.flecks.update(dt, ground);
    this.skids.flush();
  }
}
