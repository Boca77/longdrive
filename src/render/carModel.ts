/** The player's car, whichever it is, and the parked cousins of the coupe, built from code. */
import {
  BackSide,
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
import type { StickerId } from '../game/garage';
import { CARS, type CarId } from '../vehicle/specs';
import { buildBody, buildDriver, buildInterior, type CarParts, SIDES } from './car/body';
import { METAL_GLSL } from './materials';
import { openAir } from './openAir';
import { mirrorSurroundings } from './probe';
import type { Knock } from '../vehicle/tumble';
import { type Blow, Shell } from './car/dents';
import { DESIGNS } from './car/design';
import { across, beltLine, D, flank, shaped, sill } from './car/shape';
import { type Scan, scanOf } from './car/scan';
import { stickerTexture } from './car/stickers';
import { caliperGeometry, kerbWheel, wheelGeometry } from './car/wheel';
import { sheet, type Spot } from './curves';
import { GeoBuilder, type Rgb, rgb } from './geo';

const HEADLAMP = 0xe4e9ec;
const BRAKE = 0x7d0f0d;

function plateTexture(text: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#ecece6';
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

const WHITE: Rgb = [1, 1, 1];

/**
 * The sky is in the light of the scene already, so a car takes only its mirror image from the surroundings;
 * lit by it a second time, red paint goes pink.
 */
/** Chrome and alloy among the trim: they have no colour of their own, only what they mirror. */
function metals(material: MeshStandardMaterial, dull: number): MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    mirrorSurroundings(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${METAL_GLSL}\nvoid main() {`)
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float bare = bareMetal(vColor.rgb);
        roughnessFactor = mix(roughnessFactor, mix(0.34, ${dull.toFixed(2)}, smoothstep(0.42, 0.6, vColor.g)), bare);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = max(metalnessFactor, bare);',
      );
  };
  material.customProgramCacheKey = () => `metals-${dull}`;
  return material;
}

/** Glass is as clear as one looks straight at it, and as good as a mirror along it. */
function glazing(material: MeshStandardMaterial): MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    mirrorSurroundings(shader);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `#include <opaque_fragment>
      float along = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 4.0);
      gl_FragColor.a = clamp(mix(gl_FragColor.a, 1.0, along) + dot(gl_FragColor.rgb, vec3(0.25)), 0.0, 1.0);`,
    );
  };
  material.customProgramCacheKey = () => 'glazing';
  return material;
}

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

/** Turns a picture round, so that its front is at the front on the other side too. */
function mirrorArt(geometry: BufferGeometry): void {
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
}

/** What fire leaves of the paint, and how much of the colour of all else. */
const SOOT = 0x2a2422;
const CHARRED = 0x3d3632;

/** Where the model of the Skyline has a hollow for its plate. */
const PLATE = { x: -2.347, y: 0.42 };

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
  private haunted = false;
  /** Puts on what somebody has modelled. */
  private dress: (scan: Scan) => void = () => {};
  private readonly chars: { color: Color }[] = [];
  private hex = 0xffffff;
  private metal = 0;
  private readonly stickers = new Group();
  /** What the works had painted on, where stickers go. */
  private art: Mesh | null = null;
  private readonly stuck = new MeshStandardMaterial({
    transparent: true,
    roughness: 0.45,
    envMapIntensity: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  private readonly paint = new MeshPhysicalMaterial({
    side: DoubleSide,
    shadowSide: BackSide,
    vertexColors: true,
    roughness: 0.42,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.035,
    envMapIntensity: 1,
  });
  private readonly brakeLamps = new MeshStandardMaterial({
    color: BRAKE,
    emissive: 0xff2a12,
    emissiveIntensity: 0.12,
    roughness: 0.12,
  });

  private readonly headLamps = new MeshStandardMaterial({
    color: HEADLAMP,
    vertexColors: true,
    emissive: 0xfff0d2,
    emissiveIntensity: 0.05,
    roughness: 0.08,
  });

  /** Orange glass on either side, for `SIDES` in turn. */
  private readonly blinkers = [1, 1].map(
    () =>
      new MeshStandardMaterial({
        vertexColors: true,
        emissive: 0xff7a08,
        emissiveIntensity: 0,
        roughness: 0.12,
      }),
  );

  constructor(readonly id: CarId = 'rondine') {
    shaped(DESIGNS[id], () => this.build());
    void scanOf(id).then((scan) => {
      if (!scan) return;
      shaped(DESIGNS[id], () => this.dress(scan));
      if (this.haunted) this.haunt();
    });
  }

  private build(): void {
    const spec = CARS[this.id].spec;
    const parts: CarParts = {
      paint: new GeoBuilder(),
      trim: new GeoBuilder(),
      glass: new GeoBuilder(),
      headLamps: new GeoBuilder(),
      brakeLamps: new GeoBuilder(),
      blinkers: [new GeoBuilder(), new GeoBuilder()],
    };
    if (this.id === 'colosso') parts.art = new GeoBuilder();
    buildBody(parts, { livery: true, detail: 1 });
    const cockpit = new GeoBuilder();
    buildInterior(cockpit);

    const trim = metals(
      new MeshStandardMaterial({
        // Lips and bumpers are but one sheet thick.
        side: DoubleSide,
        shadowSide: BackSide,
        vertexColors: true,
        roughness: 0.5,
      }),
      0.08,
    );
    const glass = glazing(
      new MeshStandardMaterial({ vertexColors: true, roughness: 0.03, transparent: true, opacity: 0.55 }),
    );
    const inside = new MeshLambertMaterial({ vertexColors: true });
    this.paint.onBeforeCompile = mirrorSurroundings;
    this.paint.customProgramCacheKey = () => 'paint';
    // It is on the move, so nothing settles on it.
    for (const m of [this.paint, trim, glass, inside]) openAir(m, { snow: 0, soak: 0 });
    this.chars.push(trim, inside);
    const cage = new Group();
    const seats = new Mesh(
      cockpit
        .build()
        .scale(...D.cockpit.scale)
        .translate(...D.cockpit.at),
      inside,
    );
    this.fine.push(seats);
    const panels = {
      paint: new Mesh(parts.paint.build(), this.paint),
      trim: new Mesh(parts.trim.build(), trim),
      brakeLamps: new Mesh(parts.brakeLamps.build(), this.brakeLamps),
      headLamps: new Mesh(parts.headLamps.build(), this.headLamps),
      glass: new Mesh(parts.glass.build(), glass),
      right: new Mesh(parts.blinkers![0]!.build(), this.blinkers[0]),
      left: new Mesh(parts.blinkers![1]!.build(), this.blinkers[1]),
    };
    this.body.add(seats, cage, ...Object.values(panels));

    if (parts.art) {
      this.art = new Mesh(parts.art.build(), trim);
      this.body.add(this.art);
    }

    const plate = new MeshLambertMaterial({ map: plateTexture('CR·077') });
    this.chars.push(plate);
    const plates: Mesh[] = [];
    for (const front of [true, false]) {
      const w = 0.4;
      const h = 0.1;
      const [y, out] = front ? D.plates.front : D.plates.rear;
      const s = front ? 1 : -1;
      const mesh = new Mesh(
        decal((a, b) => across(-s * lerp(-w / 2, w / 2, a), y + lerp(-h / 2, h / 2, b), front, out), 6),
        plate,
      );
      plates.push(mesh);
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

    // Between the wheels, and under the windows.
    const [from, to] = [D.axleR + D.archR + 0.05, D.axleF - D.archR - 0.05];
    for (const s of [1, -1]) {
      const at = (a: number, b: number): Spot => {
        const x = lerp(from, to, s > 0 ? a : 1 - a);
        const low = sill(x) + 0.1;
        return flank(x, lerp(low, beltLine(x) - 0.09, b), s, 0.004);
      };
      const geometry = decal(at, 22);
      if (s < 0) mirrorArt(geometry);
      const mesh = new Mesh(geometry, this.stuck);
      this.shells.push(new Shell(geometry, false));
      this.stickers.add(mesh);
    }
    this.stickers.visible = false;
    this.chars.push(this.stuck);

    for (const o of this.body.children) {
      if (!(o instanceof Mesh) || o === seats) continue;
      const geometry = o.geometry as BufferGeometry;
      this.shells.push(new Shell(geometry, o.material === this.paint));
      if (o.material === this.paint) this.size.copy(geometry.boundingBox!);
    }

    const tyre = wheelGeometry(spec.wheelRadius, D.wheels);
    const caliper = caliperGeometry().scale(spec.wheelRadius / 0.315, spec.wheelRadius / 0.315, 1);
    const rubber = metals(new MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }), 0.2);
    const [tyres, clamps]: [Mesh[], Mesh[]] = [[], []];
    for (let i = 0; i < 4; i++) {
      const steer = new Group();
      const mesh = new Mesh(tyre, rubber);
      const clamp = new Mesh(caliper, rubber);
      steer.position.set(i < 2 ? D.axleF : D.axleR, 0, i % 2 ? spec.halfTrack : -spec.halfTrack);
      const spin = new Group();
      if (i % 2 === 0) mesh.rotation.y = clamp.rotation.y = Math.PI;
      spin.add(mesh);
      tyres.push(mesh);
      clamps.push(clamp);
      this.fine.push(clamp);
      steer.add(spin, clamp);
      this.wheels.push({ steer, spin });
      this.root.add(steer);
    }
    this.body.add(this.stickers);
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

    this.dress = (scan) => {
      this.shells.length = 0;
      this.dented = false;
      const put = (mesh: Mesh, geometry: BufferGeometry, scuffs = false): void => {
        mesh.geometry.dispose();
        mesh.geometry = geometry;
        this.shells.push(new Shell(geometry, scuffs));
      };
      for (const [name, mesh] of Object.entries(panels) as [keyof typeof panels, Mesh][])
        put(mesh, scan[name], name === 'paint');
      this.size.copy(scan.paint.boundingBox!);
      [scan.stickerRight, scan.stickerLeft].forEach((geometry, i) => {
        const mesh = this.stickers.children[i] as Mesh;
        geometry.setAttribute('uv', mesh.geometry.getAttribute('uv'));
        put(mesh, geometry);
      });
      // Its doors are lined, and the lining gives way with them.
      put(seats, scan.inside);
      // Whoever drives sits where the wheel is.
      const driver = new GeoBuilder();
      buildDriver(driver);
      const { seat } = D;
      const at = new Mesh(driver.build().translate(...seat), inside);
      at.receiveShadow = true;
      cage.add(at);
      this.fine.push(cage);
      // It has a plate only behind.
      plates[0]!.removeFromParent();
      const back = new GeoBuilder();
      sheet(
        back,
        2,
        2,
        (i, j) => ({ p: [PLATE.x, PLATE.y + (i - 0.5) * 0.1, (j - 0.5) * 0.4], n: [-1, 0, 0] }),
        WHITE,
      );
      const card = back.build();
      card.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
      put(plates[1]!, card);
      for (const mesh of tyres) mesh.geometry = scan.wheel;
      for (const mesh of clamps) mesh.geometry = scan.brake;
    };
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

  /** Raises or lowers the body on its springs, in metres. */
  setLift(by: number): void {
    this.body.position.y = by - CARS[this.id].spec.ride;
  }

  /** Makes it a see-through likeness of itself, for good. */
  haunt(): void {
    this.haunted = true;
    this.root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      if (o.castShadow) o.visible = false;
      o.material = this.mist;
      o.receiveShadow = false;
      o.renderOrder = 2;
    });
    this.stickers.visible = false;
  }

  /** How plain to see the likeness is, 0..1. */
  fade(amount: number): void {
    this.mist.opacity = 0.46 * amount;
    this.root.visible = amount > 0.02;
  }

  private readonly mist = new MeshLambertMaterial({
    color: 0xd9efff,
    emissive: 0x5f8fb0,
    emissiveIntensity: 0.55,
    transparent: true,
  });

  /** `metal` is 0 for plain paint, 1 for bare metal. */
  setPaint(hex: number, metal = 0): void {
    this.hex = hex;
    this.metal = metal;
    const { paint, burnt } = this;
    paint.color = new Color(burnt ? SOOT : hex);
    paint.metalness = burnt ? 0 : metal;
    paint.roughness = burnt ? 0.9 : lerp(0.42, 0.3, metal);
    paint.clearcoat = burnt ? 0 : 1;
  }

  setSticker(id: StickerId): void {
    this.stickers.visible = id !== 'none';
    if (this.art) this.art.visible = id === 'none';
    if (id === 'none') return;
    this.stuck.map = stickerTexture(id);
    this.stuck.needsUpdate = true;
  }

  /** Burnt out, or as it came from the paint shop. */
  scorch(burnt: boolean): void {
    if (burnt === this.burnt) return;
    this.burnt = burnt;
    this.setPaint(this.hex, this.metal);
    for (const m of this.chars) m.color.setHex(burnt ? CHARRED : 0xffffff);
  }

  /** `lamps` is how far the headlights are on, 0..1. */
  /** `blink` is the side whose indicators are lit just now, 1 or -1 as in `SIDES`, or 0. */
  setLights(braking: boolean, reversing: boolean, lamps: number, blink = 0): void {
    this.blinkers.forEach((m, i) => (m.emissiveIntensity = !this.burnt && blink === SIDES[i] ? 4 : 0));
    if (this.burnt) {
      this.brakeLamps.emissiveIntensity = this.headLamps.emissiveIntensity = 0;
      return;
    }
    this.brakeLamps.emissiveIntensity = braking && !reversing ? 3.2 : 0.06 + 0.8 * lamps;
    this.headLamps.emissiveIntensity = 0.05 + 2.75 * lamps;
  }
}
