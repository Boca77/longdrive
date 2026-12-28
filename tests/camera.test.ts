import { describe, expect, it } from 'vitest';
import { CameraRig, type Target } from '../src/game/camera';
import type { ColliderGrid } from '../src/world/colliders';
import type { World } from '../src/world/world';

const world = { ground: () => ({ y: 0, surface: 0 }), ceiling: () => Infinity } as unknown as World;
const open = { blocks: () => false } as unknown as ColliderGrid;

/** A car heading east. */
const at = (speed: number): Target => ({
  ...{ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, vx: speed, vz: 0, forward: speed, speed },
  ...{ rough: 0, loose: false, donut: 0 },
});

describe('looking around with the mouse', () => {
  const rig = (): CameraRig => {
    const r = new CameraRig(world, open);
    r.calm = true;
    r.snap(at(0));
    return r;
  };
  const run = (r: CameraRig, t: Target, seconds: number): void => {
    for (let i = 0; i < seconds * 60; i++) r.follow(t, 1 / 60, false);
  };
  /** Which way the camera looks: 0 is along with the car. */
  const way = (r: CameraRig): number => {
    const e = (r.camera.updateMatrixWorld(), r.camera.matrixWorld.elements);
    return Math.atan2(-e[10]!, -e[8]!);
  };

  it('goes round the car, and stays there while it stands', () => {
    const r = rig();
    run(r, at(0), 1);
    expect(way(r)).toBeCloseTo(0, 2);
    r.hold(true);
    r.turn(Math.PI / 2, 0.3);
    r.hold(false);
    run(r, at(0), 5);
    expect(way(r)).toBeCloseTo(Math.PI / 2, 1);
    expect(r.camera.position.z).toBeLessThan(-3);
  });

  it('comes back behind the car once it is driven on, but not while the button is held', () => {
    for (const view of ['chase', 'high', 'bonnet'] as const) {
      const r = rig();
      r.view = view;
      r.hold(true);
      r.turn(2, 0);
      run(r, at(20), 4);
      expect(way(r)).toBeCloseTo(2, 1);
      r.hold(false);
      run(r, at(20), 5);
      expect(way(r)).toBeCloseTo(0, 2);
    }
  });

  it('never looks from under the road or over the top', () => {
    const r = rig();
    for (const tip of [-9, 9]) {
      r.turn(0, tip);
      run(r, at(0), 1);
      expect(r.camera.position.y).toBeGreaterThan(0.4);
      expect(Math.abs(way(r))).toBeLessThan(0.01);
    }
  });
});
