/** Turns a model from .fbx into .glb without its pictures, for `build.py`: node tools/cars/fbx.mjs <in.fbx> <out.glb> */
import { readFileSync, writeFileSync } from 'node:fs';
import { argv } from 'node:process';
import { MeshBasicMaterial } from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// What the two want of a browser.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    void blob.arrayBuffer().then((b) => {
      this.result = b;
      this.onloadend();
    });
  }
};
const nothing = { addEventListener() {}, removeEventListener() {} };
globalThis.document ??= { createElementNS: () => nothing };

const [from, to] = argv.slice(2);
const file = readFileSync(from);
const model = new FBXLoader().parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '');
const plain = new Map();
const dull = (m) => {
  if (!plain.has(m.name)) plain.set(m.name, new MeshBasicMaterial({ name: m.name, color: m.color }));
  return plain.get(m.name);
};
model.traverse((o) => {
  if (!o.isMesh) return;
  o.material = Array.isArray(o.material) ? o.material.map(dull) : dull(o.material);
  o.geometry = mergeVertices(o.geometry, 1e-5);
});
writeFileSync(to, new Uint8Array(await new GLTFExporter().parseAsync(model, { binary: true })));
