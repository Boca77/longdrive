/** The first map there was: a made-up stretch of the Riviera, with towns, a city, mountains and the sea. */
import { type Group, PerspectiveCamera } from 'three';
import { buildWorld, type Delivery } from '../build/build';
import { breathe, Crew } from '../build/crew';
import { smoothstep } from '../core/math';
import { createBackdrop } from '../render/backdrop';
import { Buildings } from '../render/buildingMesh';
import { Suburbs } from '../render/city/homes';
import { Signals } from '../render/city/signals';
import { Towers } from '../render/city/towers';
import { Foliage } from '../render/foliage';
import { createFountains } from '../render/fountains';
import { GroundCover } from '../render/groundCover';
import { createIce } from '../render/ice';
import { Snow } from '../render/snow';
import { Lamplight } from '../render/lamplight';
import type { DetailGroup } from '../render/lod';
import { createMotorway } from '../render/motorway';
import { warm } from '../render/pipeline';
import { Balloons, Birds } from '../render/props/country';
import { Countryside } from '../render/props/countryside';
import { Flocks } from '../render/props/flocks';
import { createSigns } from '../render/props/hangings';
import { createSeascape } from '../render/props/seascape';
import { StreetFurniture } from '../render/props/street';
import { createRoads } from '../render/roadMesh';
import { createSky } from '../render/sky';
import { parkedCar } from '../skopje/parked';
import { createGroundTextures, TerrainMesh } from '../render/terrainMesh';
import { fountainSprings } from '../render/town/landmarks';
import { createWater } from '../render/water';
import { Chart } from '../ui/chart';
import { CENTRE, SUBURBS } from '../world/city';
import { Land, landAt, type LandInfo } from '../world/land';
import { gorgeX, offshore, STREAM } from '../world/nature';
import { coldAt } from '../world/neve';
import { CHURCH } from '../world/scatter';
import { findSights } from '../world/sights';
import { planToWorld } from '../world/town';
import type { SpawnId } from '../world/world';
import { Life } from './life';
import { Router } from '../life/routes';
import { Racing } from './racing';
import type { Region, Shot, Site } from './region';

/** Title camera per starting place: yaw relative to the car, pitch, distance. */
const TITLE_SHOTS: Partial<Record<SpawnId, Shot>> = {
  city: { yaw: 0.62, pitch: 0.05, distance: 8.4, fov: 50 },
  town: { yaw: 0.62, pitch: 0.1, distance: 7.4, fov: 38 },
  coast: { yaw: -0.75, pitch: 0.11, distance: 8.2, fov: 38 },
  fields: { yaw: 0.7, pitch: 0.07, distance: 7.6, fov: 36 },
  forest: { yaw: 2.5, pitch: 0.1, distance: 8.4, fov: 44 },
  mountain: { yaw: 2.5, pitch: 0.16, distance: 8.6, fov: 42 },
  straight: { yaw: 2.75, pitch: 0.12, distance: 8.8, fov: 46 },
  airfield: { yaw: 2.7, pitch: 0.1, distance: 9, fov: 48 },
  island: { yaw: 2.75, pitch: 0.12, distance: 9, fov: 48 },
  snow: { yaw: 2.6, pitch: 0.1, distance: 8.8, fov: 46 },
  motorway: { yaw: 2.7, pitch: 0.2, distance: 9.4, fov: 44 },
};

export async function raiseRiviera({ renderer, scene, settings, helpers, progress }: Site): Promise<Region> {
  const crew = new Crew(helpers);
  const built = await buildWorld(crew, settings.spawn, progress);
  const { world, wait } = built;

  const textures = createGroundTextures(world.terrain, world.paint);
  let terrain!: TerrainMesh;
  let snow!: Snow;
  let roads!: DetailGroup;
  let buildings!: Buildings;
  let towers!: Towers;
  let suburbs!: Suburbs;
  let signals!: Signals;
  let foliage!: Foliage;
  let cover!: GroundCover;
  let street!: StreetFurniture;
  let signs!: Group;
  let balloons!: Balloons;
  let birds!: Birds;
  let flocks!: Flocks;
  let country!: Countryside;
  let life!: Life;
  let racing!: Racing;
  // In the order that waits least for the helpers, who go on building meanwhile.
  const parts: [string, () => unknown][] = [
    [
      'Hanging out the washing',
      () => {
        const [near, far] = [true, false].map((fine) => parkedCar('hatch', fine));
        street = new StreetFurniture(world, near!, far!);
        scene.add(street.group);
      },
    ],
    ['Letting the water in', () => scene.add(...createFountains(fountainSprings()))],
    ['Counting the sheep', () => scene.add((country = new Countryside(world)).group)],
    ['Laying tarmac', () => scene.add((roads = createRoads()).group, createMotorway(world))],
    [
      'Raising the skyline',
      () => {
        buildings = new Buildings();
        towers = new Towers();
        suburbs = new Suburbs();
        signals = new Signals();
        scene.add(buildings.group, towers.group, suburbs.group, signals.group);
      },
    ],
    ['Painting the road signs', () => scene.add((signs = createSigns(world.scatter.signs)))],
    [
      'Feeding the pigeons',
      () => {
        balloons = new Balloons(world);
        birds = new Birds(world);
        flocks = new Flocks();
        scene.add(balloons.group, birds.group, flocks.group);
      },
    ],
    [
      'Rolling out the hills',
      async () => {
        terrain = new TerrainMesh(await wait(built.land), textures);
        scene.add(terrain.group, createIce(), createBackdrop(await wait(built.backdrop)));
      },
    ],
    [
      'Planting cypresses',
      async () => {
        foliage = new Foliage(world.scatter.trees, await wait(built.trees));
        scene.add(foliage.group);
      },
    ],
    ['Shovelling snow', async () => scene.add((snow = new Snow(await wait(built.snow))).group)],
    ['Growing wheat', () => scene.add((cover = new GroundCover(textures, world.terrain, world.paint)).group)],
    ['Waking everybody up', () => scene.add((life = new Life(world)).group)],
    ['Chalking the start lines', () => (racing = new Racing(new Router(life.traffic.lanes)))],
    ['Filling the sea', () => scene.add(createWater(textures.height), createSeascape(), createSky())],
  ];
  const eye = new PerspectiveCamera();
  for (const [i, [text, build]] of parts.entries()) {
    progress(0.5 + (0.25 * i) / parts.length, text);
    await breathe();
    const before = scene.children.length;
    await build();
    // The graphics driver gets to work on the shaders while the next part goes up.
    for (const part of scene.children.slice(before)) warm(renderer, part, scene, eye);
  }
  /** Puts up everything in a delivery as it comes in. */
  const receive = async (goods: Delivery): Promise<void> => {
    await Promise.all([
      ...goods.roads.map(async (part) => roads.add(await part)),
      Promise.all(goods.buildings).then((all) => buildings.add(all)),
      ...goods.suburbs.map(async (part) => suburbs.add(await part)),
      ...goods.towers.map(async (part) => towers.add(await part)),
      ...goods.streets.map(async (part) => street.add(await part)),
      ...goods.country.map(async (part) => country.add(await part)),
    ]);
  };
  progress(0.8, 'Building the towns');
  await wait(receive(built.near));
  const bands = await wait(built.painted);

  const church = planToWorld(CHURCH.u, CHURCH.v);
  const ground: LandInfo = { land: Land.Meadow, edge: 0, fu: 0, fv: 0, id: 0 };
  /** What has been built already, until everything has. */
  let only: typeof built.about | null = built.about;
  return {
    world,
    scenery: {
      terrain,
      roads,
      buildings,
      towers,
      suburbs,
      signals,
      foliage,
      cover,
      street,
      signs,
      balloons,
      birds,
      flocks,
      country,
      life,
      racing,
    },
    plan: new Chart(world, bands),
    sights: findSights(world),
    lamplight: new Lamplight(world),
    alone: crew.alone,
    shot: (from) => TITLE_SHOTS[from] ?? TITLE_SHOTS.city!,
    cold: coldAt,
    update: (eye) => snow.update(eye.x, eye.z),
    plough: (x, z) => snow.plough(x, z),
    ready: (x, z) => !only || Math.hypot(x - only.x, z - only.z) <= only.r / 2,
    settled: () => !only,
    listen(car, around, tunnel, cold) {
      const near = (d: number, from: number, to: number): number =>
        tunnel ? 0 : 1 - smoothstep(from, to, Math.max(0, d));
      const inland = -offshore(car.x, car.z);
      around.sea = near(inland, 25, 170);
      const along = car.z > STREAM.from && car.z < STREAM.to;
      around.stream = along ? near(Math.abs(car.x - gorgeX(car.z)), 12, 90) : 0;
      around.country = tunnel ? 0 : smoothstep(230, 330, Math.hypot(car.x, car.z)) * (1 - 0.6 * around.sea);
      const from = (d: { x: number; z: number; reach: number }): number =>
        near(Math.hypot(car.x - d.x, car.z - d.z) - d.reach, -40, 160);
      around.city = from(CENTRE);
      around.homes = Math.max(...SUBURBS.map(from));
      around.church = near(Math.hypot(car.x - church.x, car.z - church.z), 20, 420);
      const plot = landAt(car.x, car.z, ground);
      around.woods = plot.land === Land.Wood || plot.land === Land.Forest ? 1 : 0.35 * around.country;
      around.country *= 1 - Math.max(around.city, 0.6 * around.homes, 0.85 * cold);
      around.herd = 0;
      for (const p of world.sites.places) {
        if (p.kind !== 'flock' && p.kind !== 'herd') continue;
        around.herd = Math.max(around.herd, near(Math.hypot(p.x - car.x, p.z - car.z), 15, 90));
      }
    },
    finish: () =>
      wait(receive(built.far))
        .then(() => life.stoke(buildings.chimneys))
        .catch((error: unknown) => console.error(error))
        .finally(() => {
          only = null;
          crew.dismiss();
        }),
  };
}
