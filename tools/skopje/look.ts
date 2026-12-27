/**
 * Shows the finished city from any place, without the game around it, to compare it with photographs. With `npm run dev`
 * running, look.mjs beside this takes the pictures.
 */
import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { City } from '../../src/skopje/city';
import { Crew } from '../../src/skopje/crew';
import { Distance } from '../../src/skopje/distance';
import { Lie } from '../../src/skopje/lie';
import { unpack } from '../../src/skopje/read';
import { Shop } from '../../src/skopje/work';
import { SkopjeWorld } from '../../src/skopje/world';
import { TIERS } from '../../src/game/quality';

const get = async (name: string): Promise<Response> => fetch(`/skopje/${name}`);
const bytes = await unpack(await (await get('city.sk')).arrayBuffer());
const around = await unpack(await (await get('around.sk')).arrayBuffer());
const picture = await createImageBitmap(await (await get('far.webp')).blob(), {
  colorSpaceConversion: 'none',
});
const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight);
document.body.append(renderer.domElement);
const scene = new Scene();
scene.background = new Color(0xbfd3e2);
scene.fog = new Fog(0xbfd3e2, 900, 9000);
const sun = new DirectionalLight(0xfff2dc, 2.6);
sun.position.set(-0.5, 1, 0.65);
scene.add(sun, new HemisphereLight(0xdfe9f5, 0x9a8f7c, 1.7));
const lie = new Lie(bytes);
const shop = new Shop(lie);
const crew = new Crew([], bytes, () => shop);
const distance = new Distance(lie, picture, around);
const city = new City(new SkopjeWorld(lie), crew, distance, await crew.ask('models', async () => null));
city.setTier({ ...TIERS.high, horizon: 700, shadowDistance: 0 });
scene.add(distance.group, city.group);
const camera = new PerspectiveCamera(55, innerWidth / innerHeight, 0.5, 26000);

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
  renderer.render(scene, camera);
}
Object.assign(window, { look, lie });
document.title = 'ready';
