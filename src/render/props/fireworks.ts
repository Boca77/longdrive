/** Fireworks over the roofs on clear nights: a show every so often, and a dark sky in between. */
import { BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector4 } from 'three';
import { Rng, TAU } from '../../core/math';
import { rgb } from '../geo';
import { GLOWING } from '../light';

const SHELLS = 6;
const SPARKS = 220;
const LIFE = 3.4;
const RISE = 1.3;
const TINTS = [0xff6a4a, 0xffc04a, 0x6fd0e8, 0xff7ab0, 0x9ae06a, 0xfff0cf].map(rgb);

export interface Bang {
  x: number;
  y: number;
  z: number;
}

export class Fireworks {
  readonly points: Points;
  /** Shells that have burst since last read. */
  readonly bangs: Bang[] = [];
  private readonly shells = Array.from({ length: SHELLS }, () => new Vector4(0, -1e4, 0, -100));
  private readonly tints = Array.from({ length: SHELLS }, () => new Vector4(1, 1, 1, 0));
  private readonly heard = new Set<number>();
  private readonly clock = { value: 0 };
  private readonly rng = new Rng(1907);
  private next = 0;
  private wait = 6;
  private left = 0;
  /** Shells of a show put on for the player, by day as well. */
  private feast: Bang | null = null;

  constructor(private readonly sites: readonly Bang[]) {
    const g = new BufferGeometry();
    const n = SHELLS * SPARKS;
    const dir = new Float32Array(n * 3);
    const info = new Float32Array(n * 2);
    const { rng } = this;
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * ((i % SPARKS) + 0.5)) / SPARKS;
      const a = (i % SPARKS) * 2.39996;
      const r = Math.sqrt(1 - y * y);
      const k = rng.range(0.86, 1.06);
      dir.set([Math.cos(a) * r * k, y * k, Math.sin(a) * r * k], i * 3);
      info.set([Math.floor(i / SPARKS), rng.next()], i * 2);
    }
    g.setAttribute('position', new BufferAttribute(dir, 3));
    g.setAttribute('aInfo', new BufferAttribute(info, 2));
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      ...GLOWING,
      uniforms: { uShell: { value: this.shells }, uTint: { value: this.tints }, uClock: this.clock },
      vertexShader: /* glsl */ `
        attribute vec2 aInfo;
        uniform vec4 uShell[${SHELLS}];
        uniform vec4 uTint[${SHELLS}];
        uniform float uClock;
        varying vec3 vColor;
        void main() {
          int i = int(aInfo.x + 0.5);
          vec4 shell = uShell[i];
          vec4 tint = uTint[i];
          float age = uClock - shell.w;
          vec3 at = shell.xyz;
          float light;
          if (age < 0.0) {
            // On its way up, all in one spark with a short tail.
            float k = clamp(-age / ${RISE.toFixed(1)} + aInfo.y * 0.06, 0.0, 1.0);
            at.y -= 85.0 * k * k;
            light = step(aInfo.y, 0.14) * step(-age, ${RISE.toFixed(1)}) * 0.8;
            tint.rgb = vec3(1.0, 0.75, 0.4);
          } else {
            float t = age / ${LIFE.toFixed(1)};
            float size = 21.0 + 13.0 * tint.a;
            at += position * size * (1.0 - exp(-age * 2.6));
            at.y -= 2.4 * age * age;
            light = step(t, 1.0) * pow(1.0 - min(t, 1.0), 1.3) * 4.5;
            // Some crackle out at the end.
            light *= t > 0.45 && aInfo.y > 0.4 ? step(0.45, fract(age * 9.0 + aInfo.y * 17.0)) * 1.5 : 1.0;
            tint.rgb = mix(vec3(1.0, 0.95, 0.85), tint.rgb, smoothstep(0.0, 0.22, t));
          }
          vColor = tint.rgb * light;
          vec4 v = viewMatrix * vec4(at, 1.0);
          gl_Position = light < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * v;
          gl_PointSize = clamp(1900.0 / max(-v.z, 1.0), 2.5, 12.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r = max(1.0 - dot(p, p), 0.0);
          gl_FragColor = vec4(vColor * r, r);
        }`,
    });
    this.points = new Points(g, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 1990;
    this.points.visible = false;
  }

  /** A long show over one place, whatever the hour. */
  celebrate(over: Bang): void {
    this.feast = over;
    this.left = 34;
    this.wait = 0.4;
  }

  /** `dark` is 1 on a clear night. */
  update(dt: number, dark: number, x: number, z: number): void {
    this.clock.value += dt;
    const now = this.clock.value;
    this.shells.forEach((s, i) => {
      if (now >= s.w && !this.heard.has(i)) {
        this.heard.add(i);
        if (now - s.w < 1) this.bangs.push({ x: s.x, y: s.y, z: s.z });
      }
    });
    this.points.visible = this.shells.some((s) => now < s.w + LIFE);
    if ((dark < 0.7 && !this.feast) || dt <= 0) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    const { rng } = this;
    if (this.left <= 0) this.left = rng.int(12, 22);
    this.left--;
    this.wait = this.left > 0 ? rng.range(0.35, this.feast ? 0.9 : 2.4) : rng.range(35, 70);
    const { feast } = this;
    if (this.left <= 0) this.feast = null;
    const site =
      feast ??
      this.sites.reduce((a, b) => (Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b));
    const a = rng.range(0, TAU);
    const r = rng.range(0, 45);
    const i = this.next++ % SHELLS;
    this.shells[i]!.set(
      site.x + Math.cos(a) * r,
      site.y + rng.range(-12, 26),
      site.z + Math.sin(a) * r,
      now + RISE,
    );
    this.tints[i]!.set(...rng.pick(TINTS), rng.next());
    this.heard.delete(i);
  }
}
