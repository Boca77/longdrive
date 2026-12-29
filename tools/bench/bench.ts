/**
 * Shows the two buildings of `buildings.ts` in the light of the game, without the city. With `npm run dev` running, open
 * /tools/bench/ on the same port. Saving `buildings.ts` puts them up anew and leaves the view as it is.
 *
 * Drag to turn, right drag to move, wheel to come closer.
 *   1 the flats   2 the mall   3 both
 *   G the game's own version and back, to compare
 *   T the next time of day   W the next weather
 */
import {
  BackSide,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TIERS } from '../../src/game/quality';
import { TIMES, WEATHERS } from '../../src/game/settings';
import { Atmosphere } from '../../src/render/atmosphere';
import { dress } from '../../src/render/bake';
import { facadeMaterial } from '../../src/render/city/facade';
import { GeoBuilder, rgb } from '../../src/render/geo';
import { drawGrain, layGrain } from '../../src/render/grain';
import { LIGHT } from '../../src/render/light';
import { surfaceMaterial } from '../../src/render/materials';
import { Pipeline } from '../../src/render/pipeline';
import { loadSkins } from '../../src/render/skins';
import { createSky } from '../../src/render/sky';
import { Sun } from '../../src/render/sun';
import type { Lie } from '../../src/skopje/lie';
import { raise, trim, Yard } from '../../src/skopje/raise';
import type { Tile } from '../../src/skopje/tile';
import * as made from './buildings';

/** Level ground without streets. Nothing else is asked of it here. */
const lie = { height: () => 0, edges: [] } as unknown as Lie;

const renderer = new WebGLRenderer({ antialias: false, alpha: false, depth: false, stencil: false });
renderer.info.autoReset = false;
renderer.shadowMap.enabled = true;
document.body.append(renderer.domElement);
const scene = new Scene();
const sun = new Sun();
sun.setReach(TIERS.high.shadowDistance, 2, 0.3);
sun.setMapSize(2048);
const fill = new HemisphereLight(LIGHT.skyFill, LIGHT.groundFill, LIGHT.fillIntensity);
scene.add(sun, fill, createSky());
const skins = await loadSkins(1024);
if (skins) layGrain(renderer, skins.grain, skins.size);
else drawGrain(renderer, 1024);
const atmosphere = new Atmosphere(renderer, scene, sun, fill, true);
const pipeline = new Pipeline(renderer);
pipeline.configure({ samples: 4, bloom: true, lens: false, shade: true });
const camera = new PerspectiveCamera(50, 1, 0.3, 24000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.maxPolarAngle = Math.PI / 2 - 0.01;

const floor = new GeoBuilder();
floor.box(-3400, -1, -1650, 600, 0, 2350, rgb(0x8f8c86));
const ground = new Mesh(floor.build(), surfaceMaterial({ mottle: 0.05 }));
ground.receiveShadow = true;
scene.add(ground);

const panes = facadeMaterial();
/** As `paints.solid` in `city.ts`. */
const solid = surfaceMaterial({
  ...{ mottle: 0.05, roofs: true, gloss: 'glass' },
  ...{ side: DoubleSide, shadowSide: BackSide },
});
const stand = new Group();
scene.add(stand);

/** The same two as the game has them. Its square lies far out, where there is nothing else to be put on it. */
function theirs(): Mesh[] {
  const tile = { x0: 1e6, z0: 1e6, houses: [made.FLATS, made.MALL], surfaces: [] } as unknown as Tile;
  const shell = raise(lie, tile);
  const fine = new Yard(lie);
  trim(lie, tile, () => fine.solid);
  return [
    new Mesh(dress(shell.panes!), panes),
    new Mesh(dress(shell.solid!), solid),
    new Mesh(fine.solid.build(), solid),
  ];
}

function ours(): Mesh[] {
  const y = new Yard(lie);
  current.flats(y);
  current.mall(y);
  return [new Mesh(y.panes.build(), panes), new Mesh(y.solid.build(), solid)];
}

let current = made;
let old = false;
function putUp(): void {
  for (const o of stand.children) (o as Mesh).geometry.dispose();
  stand.clear();
  stand.add(...(old ? theirs() : ours()));
  for (const o of stand.children) o.castShadow = o.receiveShadow = true;
  tell();
}

/** The fronts look east, so the sun is on them in the morning. */
let [time, weather] = [TIMES.indexOf('morning'), 0];
const tell = (): void => {
  document.title = `${old ? "The game's" : 'Bench'}: ${TIMES[time]}, ${WEATHERS[weather]}`;
};

/** What to look at, and from how far in front of it. */
const VIEWS = [
  { x: -1365, y: 7, z: 307, far: 34 },
  { x: -1375, y: 5, z: 380, far: 62 },
  { x: -1370, y: 5, z: 350, far: 105 },
] as const;
function look(n: number): void {
  const { x, y, z, far } = VIEWS[n]!;
  controls.target.set(x, y, z);
  camera.position.set(x + far * 0.93, y + far * 0.2, z - far * 0.35);
}

addEventListener('keydown', ({ key, ctrlKey, metaKey }) => {
  if (ctrlKey || metaKey) return;
  const k = key.toLowerCase();
  if (k >= '1' && k <= '3') look(+k - 1);
  else if (k === 'g') {
    old = !old;
    putUp();
  } else if (k === 't' || k === 'w') {
    if (k === 't') time = (time + 1) % TIMES.length;
    else weather = (weather + 1) % WEATHERS.length;
    atmosphere.set(TIMES[time]!, WEATHERS[weather]!, true);
    tell();
  }
});

function fit(): void {
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  pipeline.resize(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio(), 1);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', fit);

fit();
look(2);
/** For scripts that take pictures. */
Object.assign(window, { camera, controls });
atmosphere.set(TIMES[time]!, WEATHERS[weather]!, true);
putUp();
renderer.setAnimationLoop((now) => {
  controls.update();
  camera.updateMatrixWorld();
  sun.prepare();
  pipeline.render(scene, camera, now / 1000);
});

import.meta.hot?.accept('./buildings', (next) => {
  if (!next) return;
  current = next as unknown as typeof made;
  putUp();
});
