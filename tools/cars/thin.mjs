/** Thins out meshes for `skyline.py`: `<name>.v` and `<name>.i` in a folder become `<name>.o`, what is left of the triangles. */
import { readFileSync, writeFileSync } from 'node:fs';
import { argv } from 'node:process';
import { MeshoptSimplifier as S } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

const [folder, most] = argv.slice(2);
await S.ready;
for (const [name, triangles] of Object.entries(JSON.parse(most))) {
  const v = new Float32Array(new Uint8Array(readFileSync(`${folder}/${name}.v`)).buffer);
  const i = new Uint32Array(new Uint8Array(readFileSync(`${folder}/${name}.i`)).buffer);
  const n = v.length / 9;
  const place = new Float32Array(n * 3);
  const look = new Float32Array(n * 6);
  for (let k = 0; k < n; k++) {
    place.set(v.subarray(k * 9, k * 9 + 3), k * 3);
    look.set(v.subarray(k * 9 + 3, k * 9 + 9), k * 6);
  }
  // Which way it faces matters more than its colour, and neither as much as its shape.
  const weights = [0.35, 0.35, 0.35, 0.25, 0.25, 0.25];
  const [left] = S.simplifyWithAttributes(
    i,
    place,
    3,
    look,
    6,
    weights,
    null,
    Math.min(triangles * 3, i.length),
    0.05,
    [],
  );
  writeFileSync(`${folder}/${name}.o`, left);
}
