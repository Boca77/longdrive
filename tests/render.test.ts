import { BoxGeometry, type InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { InstanceField } from '../src/render/field';
import { ChunkedBuilder, GeoBuilder } from '../src/render/geo';
import { DetailGroup } from '../src/render/lod';
import { simplify } from '../src/render/simplify';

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
