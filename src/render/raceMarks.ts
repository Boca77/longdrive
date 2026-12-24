/** What races put in the world: columns of light to drive through, with a flag or an arrow in each. */
import {
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  PlaneGeometry,
  Shape,
  ShaderMaterial,
  SRGBColorSpace,
} from 'three';
import { smoothstep } from '../core/math';
import { shared } from './materials';

const SUN = [1, 0.5, 0.06] as const;
const POPPY = [0.86, 0.1, 0.05] as const;
const PAPER = [1, 0.9, 0.74] as const;

export interface Beacon {
  x: number;
  y: number;
  z: number;
  radius: number;
  /** A place to start from, the next gate, the one after it, or the last. */
  kind: 'spot' | 'next' | 'later' | 'finish';
  /** Which way to go from there. */
  yaw: number;
}

const HIGH = 9;

function chevron(): ExtrudeGeometry {
  const s = new Shape();
  s.moveTo(0.95, 0);
  s.lineTo(-0.15, 1.15);
  s.lineTo(-0.85, 1.15);
  s.lineTo(0.25, 0);
  s.lineTo(-0.85, -1.15);
  s.lineTo(-0.15, -1.15);
  s.closePath();
  return new ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05 });
}

function flagGeometry(): PlaneGeometry {
  const g = new PlaneGeometry(2.2, 1.45, 12, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + 1.1;
    p.setXYZ(i, x, p.getY(i) + 0.05 * Math.sin(x * 2.6), 0.16 * Math.sin(x * 3.1));
  }
  g.computeVertexNormals();
  return g;
}

function chequers(): DataTexture {
  const data = new Uint8Array(6 * 4 * 4);
  for (let i = 0; i < 24; i++) {
    const dark = ((i % 6) + Math.floor(i / 6)) % 2 === 0;
    data.set(dark ? [42, 31, 51, 255] : [255, 243, 223, 255], i * 4);
  }
  const t = new DataTexture(data, 6, 4);
  t.magFilter = t.minFilter = NearestFilter;
  t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** One column. They are few, and only those nearby are drawn. */
class Column {
  readonly group = new Group();
  private readonly light: Mesh<CylinderGeometry, ShaderMaterial>;
  private readonly arrow = new Group();
  private readonly flag = new Group();

  constructor(parts: {
    tube: CylinderGeometry;
    arrow: ExtrudeGeometry;
    flag: PlaneGeometry;
    pole: CylinderGeometry;
  }) {
    this.light = new Mesh(
      parts.tube,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: {
          uTime: shared.uTime,
          uColor: { value: [...SUN] },
          uStrength: { value: 1 },
          uChequer: { value: 0 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vAt;
          varying vec3 vOut;
          varying vec3 vTo;
          void main() {
            vAt = uv;
            vOut = vec3(position.x, 0.0, position.z);
            vTo = cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uColor;
          uniform float uStrength;
          uniform float uChequer;
          varying vec2 vAt;
          varying vec3 vOut;
          varying vec3 vTo;
          void main() {
            float h = vAt.y;
            // Thins out towards its sides, so that they draw no line down the view.
            float side = dot(normalize(vOut.xz), normalize(vTo.xz));
            float soft = side * side;
            // Soft bands climb the column.
            float wave = 0.5 + 0.5 * sin((h * 5.0 - uTime * 0.55) * 6.2832);
            float a = pow(1.0 - h, 2.1) * (0.5 + 0.16 * wave) + 0.4 * smoothstep(0.045, 0.0, h);
            vec3 c = uColor;
            float square = step(0.5, fract(vAt.x * 14.0)) == step(0.5, fract(h * 9.0)) ? 1.0 : 0.0;
            float band = uChequer * step(h, 0.334);
            c = mix(c, mix(vec3(0.03, 0.02, 0.05), vec3(1.0, 0.9, 0.74), square), band);
            a = mix(a, 0.72, band);
            gl_FragColor = vec4(c, a * soft * uStrength);
          }`,
      }),
    );
    this.light.renderOrder = 1990;
    const paint = new MeshBasicMaterial({ color: 0xfff3df });
    for (const at of [-0.55, 0.65]) {
      const m = new Mesh(parts.arrow, paint);
      m.rotation.x = -Math.PI / 2;
      m.position.x = at;
      this.arrow.add(m);
    }
    const cloth = new Mesh(parts.flag, new MeshLambertMaterial({ map: chequers(), side: DoubleSide }));
    cloth.position.y = 2.6;
    const pole = new Mesh(parts.pole, new MeshLambertMaterial({ color: 0x4a3b55 }));
    pole.position.y = 1.6;
    this.flag.add(cloth, pole);
    this.group.add(this.light, this.arrow, this.flag);
    this.group.visible = false;
  }

  show(b: Beacon, time: number, eye: { x: number; z: number }): void {
    const away = Math.hypot(b.x - eye.x, b.z - eye.z);
    const { light, arrow, flag, group } = this;
    group.visible = true;
    group.position.set(b.x, b.y - 0.4, b.z);
    // From far off a start stands taller, to be seen over trees and roofs.
    const far = b.kind === 'spot' ? smoothstep(50, 300, away) : 0;
    light.scale.set(b.radius, HIGH + far * 34, b.radius);
    flag.scale.setScalar(1 + far * 4.5);
    const { uniforms: u } = light.material;
    u['uColor']!.value = b.kind === 'spot' ? SUN : b.kind === 'finish' ? PAPER : POPPY;
    const dim = b.kind === 'later' ? 0.4 : 1;
    // Gone by the time it is reached, or its near side would split the view.
    u['uStrength']!.value = dim * smoothstep(b.radius + 5, 38, away) + far * 0.8;
    u['uChequer']!.value = b.kind === 'finish' ? 1 : 0;
    // Out of the way of whoever stands there.
    flag.visible = b.kind === 'spot' && away > 13;
    arrow.visible = b.kind === 'next';
    const bob = Math.sin(time * 2.2) * 0.14;
    flag.position.y = 2.7 + bob + far * 18;
    flag.rotation.y = -time * 0.9;
    arrow.position.y = 4.4 + bob;
    // Tipped up towards whoever is coming.
    arrow.rotation.set(0, -b.yaw, 0.62, 'YZX');
    arrow.scale.setScalar(b.radius > 7 ? 1.7 : 1.25);
  }
}

export class RaceMarks {
  readonly group = new Group();
  private readonly columns: Column[];

  constructor(most = 3) {
    const tube = new CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, 0.5, 0);
    const parts = {
      tube,
      arrow: chevron(),
      flag: flagGeometry(),
      pole: new CylinderGeometry(0.05, 0.05, 3.6, 8),
    };
    this.columns = Array.from({ length: most }, () => new Column(parts));
    this.group.add(...this.columns.map((c) => c.group));
  }

  update(beacons: readonly Beacon[], time: number, eye: { x: number; z: number }): void {
    this.columns.forEach((c, i) => {
      const b = beacons[i];
      if (b) c.show(b, time, eye);
      else c.group.visible = false;
    });
  }
}
