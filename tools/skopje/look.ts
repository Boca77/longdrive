/**
 * Shows the finished city from any place, without the game around it, to compare it with photographs. With `npm run dev`
 * running, look.mjs beside this takes the pictures.
 */
import { HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { TIERS } from '../../src/game/quality';
import type { TimeOfDay, Weather } from '../../src/game/settings';
import { Atmosphere } from '../../src/render/atmosphere';
import { drawGrain } from '../../src/render/grain';
import { LIGHT } from '../../src/render/light';
import { Pipeline } from '../../src/render/pipeline';
import { createSky } from '../../src/render/sky';
import { Sun } from '../../src/render/sun';
import { City } from '../../src/skopje/city';
import { Crew } from '../../src/skopje/crew';
import { Distance } from '../../src/skopje/distance';
import { Lie } from '../../src/skopje/lie';
import { unpack } from '../../src/skopje/read';
import { Shop } from '../../src/skopje/work';
import { SkopjeWorld } from '../../src/skopje/world';

const get = async (name: string): Promise<Response> => fetch(`/skopje/${name}`);
const bytes = await unpack(await (await get('city.sk')).arrayBuffer());
const around = await unpack(await (await get('around.sk')).arrayBuffer());
const picture = await createImageBitmap(await (await get('far.webp')).blob(), {
  colorSpaceConversion: 'none',
});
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
drawGrain(renderer, 1024);
const atmosphere = new Atmosphere(renderer, scene, sun, fill, true);
const pipeline = new Pipeline(renderer);
pipeline.configure({ samples: 4, bloom: true, lens: false, shade: true });
pipeline.resize(innerWidth, innerHeight, 1);
const lie = new Lie(bytes);
const shop = new Shop(lie);
const crew = new Crew([], bytes, () => shop);
const distance = new Distance(lie, picture, around);
const city = new City(new SkopjeWorld(lie), crew, distance, await crew.ask('models', async () => null));
city.setTier({ ...TIERS.high, horizon: 700 });
scene.add(distance.group, city.group);
const camera = new PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 24000);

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
  sun.prepare();
  pipeline.render(scene, camera, 1);
}
const hour = (time: TimeOfDay, weather: Weather): void => atmosphere.set(time, weather, true);
hour('afternoon', 'clear');
Object.assign(window, { look, hour });
document.title = 'ready';
