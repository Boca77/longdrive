/** Everything placed beyond the town walls, gathered up and drawn as far as it matters. */
import { Group, InstancedMesh, Matrix4, Mesh, type PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { damp, hash2, TAU } from '../../core/math';
import { cowSpots, toWorld } from '../../world/landmarks';
import { fenceAt } from '../../world/things';
import type { World } from '../../world/world';
import { bake, type Baked } from '../bake';
import { ChunkedBuilder, type Part, gathered } from '../geo';
import { InstanceField } from '../field';
import { DetailGroup } from '../lod';
import { surfaceMaterial } from '../materials';
import { beach } from './beach';
import { cowGeometry, farmyard, fences, sheepGeometry } from './farm';
import { landmarks, sailsGeometry } from './landmarks';
import { Butterflies, createStream, woodlandFloor } from './wild';

interface Sheep {
  hx: number;
  hz: number;
  x: number;
  z: number;
  yaw: number;
  phase: number;
  /** Seconds of running left. */
  fright: number;
}

const FLOCK = 11;

/** Builds what stands in some squares of the countryside, or in all of them. */
export function layCountryside(world: World, part?: Part): Baked[] {
  const mine = part && { ...part, size: 128 };
  const lasting = new ChunkedBuilder(128, mine);
  const solid = new ChunkedBuilder(64, mine);
  const fine = new ChunkedBuilder(64, mine);
  landmarks(world, lasting, fine);
  farmyard(world, solid, fine);
  beach(world, solid, fine);
  woodlandFloor(world, solid, fine);
  return [
    bake([{ chunks: lasting, range: 'full', casts: true, mottle: 0.09, cell: 0.7 }]),
    bake([
      { chunks: solid, range: 'mid', casts: true, mottle: 0.08 },
      { chunks: fine, range: 'near', casts: false, mottle: 0.06 },
    ]),
  ];
}

export class Countryside {
  readonly group = new Group();
  private readonly detail = new DetailGroup(80, 220, 400);
  private readonly herd = new InstanceField();
  private readonly sails: Mesh[] = [];
  private readonly sheep: Sheep[] = [];
  private readonly flock: InstancedMesh;
  private readonly butterflies: Butterflies;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly tilt = new Quaternion();
  private readonly v = new Vector3();
  private readonly s = new Vector3();
  private readonly loose = surfaceMaterial({ mottle: 0.08, grain: null });
  private time = 0;

  constructor(private readonly world: World) {
    const material = surfaceMaterial({ mottle: 0.05 });
    const turning = sailsGeometry().build();
    for (const p of world.sites.of('windmill')) {
      const mast = new Group();
      mast.position.set(p.x, p.y, p.z);
      mast.rotation.y = -p.angle;
      const sails = new Mesh(turning, material);
      sails.position.set(0, 7.8, 3.7);
      sails.castShadow = sails.receiveShadow = true;
      mast.add(sails);
      this.sails.push(sails);
      this.group.add(mast);
    }

    for (let tint = 0; tint < 3; tint++) {
      const cows = world.sites.of('herd').flatMap((p) =>
        cowSpots(p)
          .filter((c) => c.kind % 3 === tint)
          .map((c) => {
            const w = toWorld(p, c.x, c.z);
            return new Matrix4().compose(
              new Vector3(w.x, world.terrain.height(w.x, w.z), w.z),
              new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -c.yaw),
              new Vector3(1, 1, 1).multiplyScalar(0.92 + 0.16 * hash2(c.kind, p.seed % 997, 3)),
            );
          }),
      );
      if (!cows.length) continue;
      const g = cowGeometry(tint).build();
      this.herd.add(
        cows.map((matrix) => ({ matrix })),
        [{ models: [{ geometry: g, material }], casts: true }],
      );
    }

    for (const p of world.sites.of('flock')) {
      for (let i = 0; i < FLOCK; i++) {
        const a = hash2(p.seed % 9973, i, 11) * TAU;
        const d = Math.sqrt(hash2(p.seed % 9973, i, 12)) * p.r * 0.9;
        const w = toWorld(p, Math.cos(a) * d, Math.sin(a) * d);
        this.sheep.push({
          hx: w.x,
          hz: w.z,
          x: w.x,
          z: w.z,
          yaw: hash2(p.seed % 9973, i, 13) * TAU,
          phase: hash2(p.seed % 9973, i, 14) * 50,
          fright: 0,
        });
      }
    }
    this.flock = new InstancedMesh(sheepGeometry().build(), material, Math.max(1, this.sheep.length));
    this.flock.frustumCulled = false;
    this.flock.castShadow = this.flock.receiveShadow = true;
    this.butterflies = new Butterflies(world);
    this.group.add(
      this.detail.group,
      this.herd.group,
      this.flock,
      this.butterflies.mesh,
      createStream(world),
    );
    this.animate(0, 1e6, 1e6, 0);
  }

  /** Puts up what `layCountryside` has made. */
  add(layers: readonly Baked[]): void {
    for (const l of layers) this.detail.add(l);
  }

  /** Takes away a length of fence, and returns it standing at the origin. */
  takeFence(index: number, at: { x: number; y: number; z: number }): Group {
    const { run, post } = fenceAt(index);
    for (const p of [post - 1, post]) this.detail.take(`post:${run}:${p}`);
    this.detail.take(`rail:${run}:${post - 1}`);
    const solid = new ChunkedBuilder(64);
    fences([this.world.dressing.fences[run]!.slice(post - 1, post + 1)], solid);
    return gathered([solid], at, this.loose);
  }

  restore(): void {
    this.detail.restore();
  }

  setDistances(detail: number, reach: number, simple: number, shadows: number): void {
    this.detail.set(detail, reach, simple, shadows);
    this.herd.setLimits([reach], shadows);
  }

  update(camera: PerspectiveCamera): void {
    this.detail.update(camera.position.x, camera.position.z);
    this.herd.update(camera);
  }

  /** Butterflies only come out in the sun. */
  set sunny(yes: boolean) {
    this.butterflies.mesh.visible = yes;
  }

  /** Sails, sheep and butterflies. */
  animate(dt: number, x: number, z: number, speed: number): void {
    this.time += dt;
    this.sails.forEach((s, i) => (s.rotation.z = -this.time * (0.42 + 0.06 * i) - i));
    let shown = 0;
    this.sheep.forEach((b) => {
      const away = Math.hypot(b.x - x, b.z - z);
      if (away > 330) return;
      if (away < 9 + speed * 0.5 && speed > 2) b.fright = 1.6;
      let gait = 0;
      if (b.fright > 0) {
        b.fright -= dt;
        // Bolt, but never far from the fold.
        const home = Math.hypot(b.x - b.hx, b.z - b.hz) > 7;
        const to = home
          ? Math.atan2(b.hz - b.z, b.hx - b.x)
          : Math.atan2(b.z - z, b.x - x) + Math.sin(b.phase) * 0.5;
        b.yaw += Math.atan2(Math.sin(to - b.yaw), Math.cos(to - b.yaw)) * Math.min(1, dt * 7);
        gait = 3.4;
      } else {
        // Graze, wandering a step or two at a time.
        const step = Math.sin(this.time * 0.23 + b.phase);
        if (step > 0.72) gait = 0.35;
        const to = Math.atan2(b.hz - b.z, b.hx - b.x);
        const pull = Math.min(1, Math.hypot(b.x - b.hx, b.z - b.hz) / 5) * gait;
        b.yaw += Math.sin(to - b.yaw) * pull * dt * 2 + Math.sin(this.time * 0.1 + b.phase) * dt * 0.12;
      }
      b.x += Math.cos(b.yaw) * gait * dt;
      b.z += Math.sin(b.yaw) * gait * dt;
      const hop = gait > 1 ? Math.abs(Math.sin(this.time * 9 + b.phase)) * 0.12 : 0;
      const nod = gait > 1 ? 0 : 0.1 * damp(0, 1, 1, Math.max(0, Math.sin(this.time * 0.4 + b.phase)) * 3);
      this.v.set(b.x, this.world.terrain.height(b.x, b.z) + hop, b.z);
      this.q.setFromAxisAngle(this.s.set(0, 1, 0), -b.yaw);
      this.tilt.setFromAxisAngle(this.s.set(0, 0, 1), -nod);
      this.m.compose(this.v, this.q.multiply(this.tilt), this.s.setScalar(0.92 + 0.2 * (b.phase % 1)));
      this.flock.setMatrixAt(shown++, this.m);
    });
    // Only the flocks near enough to see are drawn at all.
    this.flock.count = shown;
    this.flock.visible = shown > 0;
    this.flock.instanceMatrix.needsUpdate = shown > 0;
    this.butterflies.update(dt, x, z);
  }
}
