/**
 * Shows the finished city from any place, without the game around it, to compare it with photographs. With `npm run dev`
 * running, look.mjs beside this takes the pictures.
 */
import { Frustum, HemisphereLight, Matrix4, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { TIERS } from '../../src/game/quality';
import type { TimeOfDay, Weather } from '../../src/game/settings';
import { Atmosphere } from '../../src/render/atmosphere';
import { drawGrain, layGrain } from '../../src/render/grain';
import { layLeaves } from '../../src/render/leaves';
import { LIGHT } from '../../src/render/light';
import { Pipeline } from '../../src/render/pipeline';
import { loadSkins } from '../../src/render/skins';
import { createSky } from '../../src/render/sky';
import { Sun } from '../../src/render/sun';
import { City } from '../../src/skopje/city';
import { Crew } from '../../src/skopje/crew';
import { Distance } from '../../src/skopje/distance';
import { Lay, Lie, LIFT } from '../../src/skopje/lie';
import { unpack } from '../../src/skopje/read';
import { Turf } from '../../src/skopje/turf';
import { Shop } from '../../src/skopje/work';
import { SkopjeWorld } from '../../src/skopje/world';

const get = async (name: string): Promise<Response> => fetch(`/skopje/${name}`);
const bytes = await unpack(await (await get('city.sk')).arrayBuffer());
const around = await unpack(await (await get('around.sk')).arrayBuffer());
const drawn = async (name: string): Promise<ImageBitmap> =>
  createImageBitmap(await (await get(name)).blob(), { colorSpaceConversion: 'none' });
const pictures = { town: await drawn('far.webp'), all: await drawn('wide.webp') };
const renderer = new WebGLRenderer({
  antialias: false,
  alpha: false,
  depth: false,
  stencil: false,
  preserveDrawingBuffer: true,
});
renderer.info.autoReset = false;
renderer.shadowMap.enabled = true;
renderer.setSize(innerWidth, innerHeight);
document.body.append(renderer.domElement);
const tier = TIERS.high;
const scene = new Scene();
const sun = new Sun();
sun.setReach(tier.shadowDistance, 2, 0.3);
sun.setMapSize(2048);
const fill = new HemisphereLight(LIGHT.skyFill, LIGHT.groundFill, LIGHT.fillIntensity);
scene.add(sun, fill, createSky());
const skins = await loadSkins(1024);
if (skins) layGrain(renderer, skins.grain, skins.size);
else drawGrain(renderer, 1024);
layLeaves(skins?.leaves ?? null);
const atmosphere = new Atmosphere(renderer, scene, sun, fill, true);
const pipeline = new Pipeline(renderer);
pipeline.configure({ samples: 4, bloom: true, lens: false, shade: true });
pipeline.resize(innerWidth, innerHeight, 1);
const lie = new Lie(bytes);
const shop = new Shop(lie);
const crew = new Crew([], bytes, () => shop);
const distance = new Distance(lie, pictures, around);
const world = new SkopjeWorld(lie);
const city = new City(world, crew, distance, await crew.ask('models', async () => null));
city.setTier({ ...TIERS.high, horizon: 700 });
const turf = new Turf({
  green: (x, z, out) => city.green(x, z, out),
  height: (x, z) => lie.height(x, z) + (world.layAt(x, z) === Lay.Verge ? LIFT[Lay.Verge] : 0),
});
turf.set(28, 1);
scene.add(distance.group, city.group, turf.group);
const camera = new PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 24000);

let sown = 0;
/** From `x, z` and so many metres above the ground, towards a place on it. */
async function look(x: number, up: number, z: number, tx: number, tz: number, aim = 6): Promise<void> {
  camera.position.set(x, lie.height(x, z) + up, z);
  camera.lookAt(tx, lie.height(tx, tz) + aim, tz);
  camera.updateMatrixWorld();
  for (let i = 0; i < 4000; i++) {
    city.update(tx, tz, 8);
    if (city.stands(tx, tz, 330, 150)) break;
    await new Promise((r) => setTimeout(r, 2));
  }
  city.crowd.update(camera);
  // Grass is sown a few squares in each frame; here all of it at once.
  const seen = new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
  for (let i = 0; i < 60; i++) turf.update(camera.position, seen, i ? sown : ++sown, 1000);
  sun.prepare();
  pipeline.render(scene, camera, 1);
}
const hour = (time: TimeOfDay, weather: Weather): void => atmosphere.set(time, weather, true);
hour('afternoon', 'clear');
Object.assign(window, { look, hour, city });
document.title = 'ready';
