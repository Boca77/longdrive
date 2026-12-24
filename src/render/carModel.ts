/** The player's car, whichever it is, and the parked cousins of the coupe, built from code. */
import {
  Box3,
  BufferAttribute,
  type BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  Mesh,
  type Object3D,
  MeshLambertMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SRGBColorSpace,
} from 'three';
import { clamp, lerp } from '../core/math';
import { CARS, type CarId } from '../vehicle/specs';
import { buildBody, buildInterior, type CarParts } from './car/body';
import { openAir } from './openAir';
import type { Knock } from '../vehicle/tumble';
import { type Blow, Shell } from './car/dents';
import { DESIGNS } from './car/design';
import { across, D, flank, shaped } from './car/shape';
import { caliperGeometry, kerbWheel, wheelGeometry } from './car/wheel';
import { sheet, type Spot } from './curves';
import { GeoBuilder, type Rgb, rgb } from './geo';

const HEADLAMP = 0xfff3d6;
const BRAKE = 0xa8201c;

function plateTexture(text: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#fbf3e2';
  c.fillRect(0, 0, 256, 64);
  c.strokeStyle = '#2f2838';
  c.lineWidth = 4;
  c.strokeRect(4, 4, 248, 56);
  c.fillStyle = '#2f2838';
  c.font = '600 50px "Barlow Condensed", "Arial Narrow", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 128, 35);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function numberTexture(text: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#2f2838';
  c.font = '600 112px "Barlow Condensed", "Arial Narrow", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 64, 70);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export interface CarGeometry {
  /** White vertex colours, tinted by the paint colour. */
  paint: BufferGeometry;
  trim: BufferGeometry;
}

/** One-piece car with wheels, for the kerbside. `detail` scales the smoothness of the curves. */
export function parkedCarGeometry(detail: number): CarGeometry {
  const trim = new GeoBuilder();
  const parts: CarParts = {
    paint: new GeoBuilder(),
    trim,
    glass: trim,
    headLamps: new GeoBuilder(),
    brakeLamps: new GeoBuilder(),
  };
  buildBody(parts, { livery: false, detail });
  trim.append(parts.headLamps, rgb(HEADLAMP));
  trim.append(parts.brakeLamps, rgb(BRAKE));
  for (const x of [D.axleF, D.axleR]) for (const s of [-1, 1] as const) kerbWheel(trim, x, s, detail);
  return { paint: parts.paint.build(), trim: trim.build() };
}

/** The same car out in traffic: its wheels and brake lamps come separately. */
export function trafficCarGeometry(detail: number): CarGeometry & { lamps: BufferGeometry } {
  const trim = new GeoBuilder();
  const parts: CarParts = {
    paint: new GeoBuilder(),
    trim,
    glass: trim,
    headLamps: new GeoBuilder(),
    brakeLamps: new GeoBuilder(),
  };
  buildBody(parts, { livery: false, detail });
  trim.append(parts.headLamps, rgb(HEADLAMP));
  return { paint: parts.paint.build(), trim: trim.build(), lamps: parts.brakeLamps.build() };
}

const WHITE: Rgb = [1, 1, 1];

/** Decal with texture coordinates that hugs the bodywork. */
function decal(at: (a: number, b: number) => Spot, n: number): BufferGeometry {
  const g = new GeoBuilder();
  sheet(g, n + 1, n + 1, (i, j) => at(j / n, i / n), WHITE);
  const geometry = g.build();
  const uv = new Float32Array((n + 1) * (n + 1) * 2);
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) uv.set([j / n, i / n], (i * (n + 1) + j) * 2);
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  return geometry;
}

/** What fire leaves of the paint, and how much of the colour of all else. */
const SOOT = 0x2a2422;
const CHARRED = 0x3d3632;

export class CarModel {
  /** Origin at ride height, matching the simulated body. */
  readonly root = new Group();
  private readonly body = new Group();
  private readonly wheels: { steer: Group; spin: Group }[] = [];
  /** Parts nobody misses from far away. */
  private readonly fine: Object3D[] = [];
  /** The bodywork, which can be dented. */
  private readonly shells: Shell[] = [];
  private readonly size = new Box3();
  private dented = false;
  private burnt = false;
  private readonly chars: { color: Color }[] = [];
  private hex = 0xffffff;
  private readonly paint = new MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.5,
    metalness: 0,
    clearcoat: 0.6,
    clearcoatRoughness: 0.2,
    envMapIntensity: 0.62,
  });
  private readonly brakeLamps = new MeshStandardMaterial({
    color: BRAKE,
    emissive: 0xff2a12,
    emissiveIntensity: 0.12,
    roughness: 0.3,
  });

  private readonly headLamps = new MeshStandardMaterial({
    color: HEADLAMP,
    vertexColors: true,
    emissive: 0xffe3ae,
    emissiveIntensity: 0.2,
    roughness: 0.2,
  });

  constructor(readonly id: CarId = 'rondine') {
    shaped(DESIGNS[id], () => this.build());
  }

  private build(): void {
    const spec = CARS[this.id].spec;
    const parts: CarParts = {
      paint: new GeoBuilder(),
      trim: new GeoBuilder(),
      glass: new GeoBuilder(),
      headLamps: new GeoBuilder(),
      brakeLamps: new GeoBuilder(),
    };
    buildBody(parts, { livery: true, detail: 1 });
    const cockpit = new GeoBuilder();
    buildInterior(cockpit);

    const trim = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.32,
      metalness: 0.05,
      envMapIntensity: 0.8,
    });
    const glass = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.08,
      envMapIntensity: 1.1,
      transparent: true,
      opacity: 0.62,
    });
    const inside = new MeshLambertMaterial({ vertexColors: true });
    // It is on the move, so nothing settles on it.
    for (const m of [this.paint, trim, glass, inside]) openAir(m, { snow: 0, soak: 0 });
    this.chars.push(trim, inside);
    const seats = new Mesh(
      cockpit
        .build()
        .scale(...D.cockpit.scale)
        .translate(...D.cockpit.at),
      inside,
    );
    this.fine.push(seats);
    this.body.add(
      new Mesh(parts.paint.build(), this.paint),
      new Mesh(parts.trim.build(), trim),
      seats,
      new Mesh(parts.brakeLamps.build(), this.brakeLamps),
      new Mesh(parts.headLamps.build(), this.headLamps),
      new Mesh(parts.glass.build(), glass),
    );

    const plate = new MeshLambertMaterial({ map: plateTexture('LD·077') });
    this.chars.push(plate);
    for (const front of [true, false]) {
      const w = 0.4;
      const h = 0.1;
      const [y, out] = front ? D.plates.front : D.plates.rear;
      const s = front ? 1 : -1;
      const mesh = new Mesh(
        decal((a, b) => across(-s * lerp(-w / 2, w / 2, a), y + lerp(-h / 2, h / 2, b), front, out), 6),
        plate,
      );
      this.fine.push(mesh);
      this.body.add(mesh);
    }
    if (this.id === 'rondine') {
      const digits = new MeshLambertMaterial({
        map: numberTexture('77'),
        transparent: true,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      this.chars.push(digits);
      for (const s of [1, -1]) {
        const at = (a: number, b: number): Spot =>
          flank(0.05 + s * (a - 0.5) * 0.27, 0.583 + (b - 0.5) * 0.27, s, 0.0085);
        const mesh = new Mesh(decal(at, 6), digits);
        mesh.renderOrder = 1;
        this.body.add(mesh);
      }
    }

    for (const o of this.body.children) {
      if (!(o instanceof Mesh) || o === seats) continue;
      const geometry = o.geometry as BufferGeometry;
      this.shells.push(new Shell(geometry, o.material === this.paint));
      if (o.material === this.paint) this.size.copy(geometry.boundingBox!);
    }

    const tyre = wheelGeometry(spec.wheelRadius, D.wheels);
    const caliper = caliperGeometry().scale(spec.wheelRadius / 0.315, spec.wheelRadius / 0.315, 1);
    const rubber = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, envMapIntensity: 0.5 });
    for (let i = 0; i < 4; i++) {
      const steer = new Group();
      const mesh = new Mesh(tyre, rubber);
      const clamp = new Mesh(caliper, rubber);
      steer.position.set(i < 2 ? D.axleF : D.axleR, 0, i % 2 ? spec.halfTrack : -spec.halfTrack);
      const spin = new Group();
      if (i % 2 === 0) mesh.rotation.y = clamp.rotation.y = Math.PI;
      spin.add(mesh);
      this.fine.push(clamp);
      steer.add(spin, clamp);
      this.wheels.push({ steer, spin });
      this.root.add(steer);
    }
    this.body.position.y = -spec.ride;
    this.root.add(this.body);
    this.root.rotation.order = 'YZX';
    this.root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.receiveShadow = true;
    });
    // A much simpler body casts the shadow. It is open underneath, so its outer faces cast too.
    const proxy = parkedCarGeometry(0.3);
    const unseen = new MeshLambertMaterial({ colorWrite: false, depthWrite: false, shadowSide: DoubleSide });
    for (const geometry of [proxy.paint, proxy.trim]) {
      const mesh = new Mesh(geometry, unseen);
      mesh.castShadow = true;
      this.body.add(mesh);
    }
  }

  /**
   * Leaves a dent, `strength` 0..1, where the car was knocked. Not lower than there is bodywork to
   * see it on.
   */
  dent(at: Knock, strength: number): void {
    const { min, max } = this.size;
    const blow: Blow = {
      x: clamp(at.f, min.x, max.x),
      y: clamp(at.h, lerp(min.y, max.y, 0.35), max.y),
      z: clamp(at.r, min.z, max.z),
      nx: at.nf,
      ny: at.nh,
      nz: at.nr,
      depth: 0.04 + 0.26 * strength,
      reach: 0.55 + 0.55 * strength,
    };
    for (const s of this.shells) s.dent(blow);
    this.dented = true;
  }

  /** Beats out every dent. */
  mend(): void {
    this.scorch(false);
    if (!this.dented) return;
    for (const s of this.shells) s.mend();
    this.dented = false;
  }

  setPose(x: number, y: number, z: number, yaw: number, pitch: number, roll: number): void {
    this.root.position.set(x, y, z);
    this.root.rotation.set(-roll, -yaw, pitch);
  }

  setWheel(i: number, compression: number, spin: number, steer: number): void {
    const w = this.wheels[i]!;
    w.steer.position.y = compression;
    w.steer.rotation.y = -steer;
    w.spin.rotation.z = -spin;
  }

  /** Leaves out what cannot be made out from far away. */
  setDetail(near: boolean): void {
    for (const o of this.fine) o.visible = near;
  }

  setPaint(hex: number): void {
    this.hex = hex;
    this.paint.color = new Color(this.burnt ? SOOT : hex);
  }

  /** Burnt out, or as it came from the paint shop. */
  scorch(burnt: boolean): void {
    if (burnt === this.burnt) return;
    this.burnt = burnt;
    this.setPaint(this.hex);
    for (const m of this.chars) m.color.setHex(burnt ? CHARRED : 0xffffff);
  }

  /** `lamps` is how far the headlights are on, 0..1. */
  setLights(braking: boolean, reversing: boolean, lamps: number): void {
    if (this.burnt) {
      this.brakeLamps.emissiveIntensity = this.headLamps.emissiveIntensity = 0;
      return;
    }
    this.brakeLamps.emissiveIntensity = braking && !reversing ? 3.2 : 0.12 + 0.75 * lamps;
    this.headLamps.emissiveIntensity = 0.2 + 2.6 * lamps;
  }
}
