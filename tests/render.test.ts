import { BoxGeometry, type InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { ringOf } from '../src/render/city/plan';
import { type Air, mixOf } from '../src/render/drift';
import { InstanceField } from '../src/render/field';
import { ChunkedBuilder, GeoBuilder } from '../src/render/geo';
import { DetailGroup } from '../src/render/lod';
import { simplify } from '../src/render/simplify';
import type { Tier } from '../src/world/city';

describe('simplified geometry', () => {
  it('loses detail but keeps the bulk, its colours and its corners', () => {
    const g = new GeoBuilder();
    g.box(0, 0, 0, 10, 6, 8, [0.8, 0.4, 0.2]);
    for (let i = 0; i < 60; i++) g.cylinder(1 + i * 0.13, 6, 4, 0.04, 6.1, 0.03, 8, [0.1, 0.1, 0.1]);
    const fine = g.build();
    const plain = simplify([{ geometry: fine, cell: 1 }]);
    expect(plain.getIndex()!.count).toBeLessThan(fine.getIndex()!.count / 20);
    const { min, max } = plain.boundingBox!;
    expect(min.toArray()).toEqual([0, 0, 0]);
    expect(max.x).toBe(10);
    expect(max.z).toBe(8);
    expect(plain.getAttribute('color').getX(0)).toBeCloseTo(0.8, 2);
    // Every face still points one way only.
    const n = plain.getAttribute('normal');
    for (let i = 0; i < 20; i++) {
      const parts = [n.getX(i), n.getY(i), n.getZ(i)].map(Math.abs);
      expect(Math.max(...parts)).toBeGreaterThan(0.98);
    }
  });
});

describe('fields of copies', () => {
  const setup = (): { field: InstanceField; meshes: InstancedMesh[]; camera: PerspectiveCamera } => {
    const field = new InstanceField();
    const material = new MeshBasicMaterial();
    const box = new BoxGeometry(1, 1, 1);
    // A row straight ahead of the camera, one behind it and one just out of view to the side.
    const at = [
      [0, -10],
      [0, -100],
      [0, -500],
      [0, 200],
      [-60, -5],
    ] as const;
    field.add(
      at.map(([x, z]) => ({ matrix: new Matrix4().makeTranslation(x, 0, z) })),
      [
        { models: [{ geometry: box, material }], casts: true },
        { models: [{ geometry: box, material }], casts: false },
      ],
    );
    field.setLimits([50, 300], 80);
    const camera = new PerspectiveCamera(50, 1, 0.1, 1000);
    camera.updateMatrixWorld();
    return { field, meshes: field.group.children as InstancedMesh[], camera };
  };

  it('draws each copy once, at the level its distance calls for', () => {
    const { field, meshes, camera } = setup();
    field.update(camera);
    expect(meshes.map((m) => m.count)).toEqual([1, 1]);
    expect(meshes[0]!.instanceMatrix.array[14]).toBe(-10);
    expect(meshes[1]!.instanceMatrix.array[14]).toBe(-100);
  });

  it('follows the camera round', () => {
    const { field, meshes, camera } = setup();
    field.update(camera);
    camera.rotation.y = Math.PI;
    camera.updateMatrixWorld();
    field.update(camera);
    // The nearest is behind now. It is kept only for the shadow it may throw into view.
    const near = meshes[0]!;
    (near.onBeforeRender as () => void)();
    expect(near.count).toBe(0);
    (near.onBeforeShadow as () => void)();
    expect(near.count).toBe(1);
    expect(meshes[1]!.instanceMatrix.array[14]).toBe(200);
  });
});

describe('detail by distance', () => {
  it('always shows a wall and exactly one kind of window', () => {
    const wall = new ChunkedBuilder(64);
    const fine = new ChunkedBuilder(32);
    const plain = new ChunkedBuilder(32);
    for (let x = 4; x < 200; x += 8) {
      for (const layer of [wall, fine, plain]) layer.for(x, 0).box(x, 0, 0, x + 6, 6, 6, [1, 1, 1]);
    }
    const group = new DetailGroup(30, 60, 90);
    group.addLayers([
      { chunks: wall, range: 'full', casts: true, cell: 1 },
      { chunks: plain, range: 'beyond', casts: false, cell: 1 },
    ]);
    group.addLayers([{ chunks: fine, range: 'near', casts: false }]);
    for (let x = -120; x < 200; x += 7) {
      group.update(x, 0);
      // Faces in view over the first house: twice, as a wall and as its windows, wherever one stands.
      let faces = 0;
      group.group.traverseVisible((o) => {
        if (!(o instanceof Mesh)) return;
        const p = o.geometry.getAttribute('position');
        const i = o.geometry.getIndex()!;
        for (let k = 0; k < i.count; k += 3) {
          const at = [0, 1, 2].map((j) => p.getX(i.getX(k + j)));
          if (Math.min(...at) >= 3.5 && Math.max(...at) <= 10.5) faces++;
        }
      });
      expect(faces, `from ${x}`).toBe(20);
    }
  });
});

describe('what drifts in the air', () => {
  const air: Air = { green: 1, country: 1, wind: 1, day: 1, dark: 0, foul: 0, snow: 0 };

  it('has butterflies and pollen by day, fireflies by night', () => {
    const [leaves, pollen, flies, wings] = mixOf(air);
    expect(Math.min(leaves, pollen, wings)).toBeGreaterThan(0.5);
    expect(flies).toBe(0);
    const night = mixOf({ ...air, day: 0, dark: 1 });
    expect(night[2]).toBeGreaterThan(0.5);
    expect(night[1] + night[3]).toBe(0);
  });

  it('leaves only the leaves out in the rain, and nothing in snow', () => {
    const [leaves, ...rest] = mixOf({ ...air, foul: 1 });
    expect(leaves).toBeGreaterThan(0.5);
    expect(rest).toEqual([0, 0, 0]);
    expect(mixOf({ ...air, foul: 1, snow: 1 })).toEqual([0, 0, 0, 0]);
  });
});

describe('rounded buildings', () => {
  const tier: Tier = { x0: -10, x1: 10, z0: -8, z1: 8, y0: 0, y1: 20 };

  it('go once round, inside the plot, facing outwards', () => {
    const ring = ringOf(tier, [3, 3, 3, 3], 5);
    let area = 0;
    ring.forEach(({ p, n }, i) => {
      const q = ring[(i + 1) % ring.length]!.p;
      area += (p[0] * q[2] - q[0] * p[2]) / 2;
      expect(Math.abs(p[0])).toBeLessThanOrEqual(10.001);
      expect(Math.abs(p[2])).toBeLessThanOrEqual(8.001);
      expect(p[0] * n[0] + p[2] * n[2]).toBeGreaterThan(0);
      expect(Math.hypot(...n)).toBeCloseTo(1, 3);
    });
    // The full rectangle, less what the four corners lose.
    expect(Math.abs(area)).toBeGreaterThan(320 - 1.1 * (4 - Math.PI) * 9 - 1);
    expect(Math.abs(area)).toBeLessThan(320 - 0.9 * (4 - Math.PI) * 9);
  });
});
