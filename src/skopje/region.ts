/** Skopje as the game wants it: the world to drive in, and all there is to see and hear of it. */
import { Frustum, Group, Matrix4, PerspectiveCamera } from 'three';
import { breathe } from '../build/crew';
import { smoothstep } from '../core/math';
import { Life } from '../game/life';
import { Racing } from '../game/racing';
import type { Region, Scenery, Shot, Site } from '../game/region';
import { Animals } from '../life/animals';
import { Traffic } from '../life/traffic';
import { Signals } from '../render/city/signals';
import { AIR } from '../render/light';
import { warm } from '../render/pipeline';
import { createSky } from '../render/sky';
import { SAN_FRANCISCO_COURSES, SKOPJE_COURSES } from '../race/courses';
import type { SpawnId } from '../world/world';
import { City } from './city';
import { Crew } from './crew';
import { Distance } from './distance';
import { CityLamps } from './lamps';
import { CityFolk } from './folk';
import { latin } from './latin';
import { Lay, Lie, LIFT } from './lie';
import { SIGHTS } from './places';
import { BAY_SIGHTS } from './bay';
import { CityPlan } from './plan';
import { unpack } from './read';
import { CitySnow } from './snow';
import { Turf } from './turf';
import { Land } from './tile';
import { CityStreets } from './streets';
import { Shop } from './work';
import { CITY, FOLDER, SAN_FRANCISCO, SKOPJE } from './where';
import { SkopjeWorld } from './world';

const SHOTS: Partial<Record<SpawnId, Shot>> = {
  square: { yaw: 2.5, pitch: 0.1, distance: 8.6, fov: 50 },
  vodno: { yaw: 2.4, pitch: 0.2, distance: 9, fov: 50 },
};
const SHOT: Shot = { yaw: 2.6, pitch: 0.12, distance: 8.6, fov: 46 };

async function fetched(name: string): Promise<Response> {
  const answer = await fetch(`${import.meta.env.BASE_URL}${FOLDER}${name}`);
  if (!answer.ok) throw new Error(`${name} is not to be had: ${answer.status}`);
  return answer;
}

export async function raiseSkopje(site: Site): Promise<Region> {
  const { renderer, scene, settings, helpers, progress } = site;
  progress(0.05, `Unfolding the map of ${CITY.name}`);
  const drawn = async (name: string): Promise<ImageBitmap> =>
    createImageBitmap(await (await fetched(name)).blob(), { colorSpaceConversion: 'none' });
  const [bytes, around, town, wide] = await Promise.all([
    fetched('city.sk')
      .then((r) => r.arrayBuffer())
      .then(unpack),
    fetched('around.sk')
      .then((r) => r.arrayBuffer())
      .then(unpack),
    drawn('far.webp'),
    CITY.town ? drawn('wide.webp') : null,
  ]);
  let shop: Shop | null = null;
  const crew = new Crew(helpers, bytes, () => (shop ??= new Shop(new Lie(bytes))));
  const models = crew.ask('models', async () => null);
  progress(0.2, SKOPJE ? 'Following the Vardar' : 'Laying out the streets');
  await breathe();
  const lie = new Lie(bytes);
  const world = new SkopjeWorld(lie);

  progress(0.3, SKOPJE ? 'Raising Vodno' : 'Raising the hills');
  await breathe();
  const pictures = { town, all: wide ?? town };
  const distance = new Distance(lie, pictures, around);
  const city = new City(world, crew, distance, await models);
  scene.add(distance.group, city.group, createSky());

  const streets = new CityStreets(world);
  world.post(streets.posts);
  const signals = new Signals(streets.posts);
  scene.add(signals.group);
  const traffic = new Traffic(world, 7, streets);
  const people = new CityFolk(world);
  const life = new Life(world, {
    traffic,
    people,
    animals: new Animals(world, people, true),
    plumes: [],
    shows: SKOPJE
      ? [
          { x: -110, y: 190, z: 148 },
          { x: 20, y: 200, z: -470 },
        ]
      : SAN_FRANCISCO
        ? [{ x: 1500, y: 160, z: -1300 }]
        : [],
    above: [],
    below: [],
  });
  scene.add(life.group);
  const racing = new Racing(streets, SKOPJE ? SKOPJE_COURSES : SAN_FRANCISCO ? SAN_FRANCISCO_COURSES : []);
  const lamps = new CityLamps(world, city);

  const from = world.spawn(settings.spawn);
  let begun = 0;
  for (;;) {
    city.update(from.x, from.z, 4);
    if (city.stands(from.x, from.z, 260, 120)) break;
    // Everything there is by then has to have been counted once.
    const up = [...city.squares.values()].filter((s) => s.body).length;
    begun = Math.max(begun, up / 14);
    progress(0.4 + 0.45 * Math.min(1, begun), 'Building the houses');
    await new Promise((r) => setTimeout(r, 8));
  }
  const eye = new PerspectiveCamera();
  warm(renderer, city.group, scene, eye);
  warm(renderer, distance.group, scene, eye);
  city.forward();

  const turf = new Turf({
    green: (x, z, out) => city.green(x, z, out),
    height: (x, z) => lie.height(x, z) + (world.layAt(x, z) === Lay.Verge ? LIFT[Lay.Verge] : 0),
  });
  scene.add(turf.group);
  const snow = new CitySnow({
    laidOver: (x, z, n, out) => world.laidOver(x, z, n, out),
    landAt: (x, z) => world.landAt(x, z),
    height: (x, z) => lie.height(x, z),
    deck: (x, z) => world.deckOver(x, z),
  });
  scene.add(snow.group);
  const [seen, onto] = [new Frustum(), new Matrix4()];

  const still = { update: () => undefined, setDistances: () => undefined };
  const quiet = { update: () => 0, scare: () => undefined, group: new Group() };
  const take = (id: number): Group => {
    const l = world.looseAt(id);
    return l ? city.crowd.take(l.square, l.kind, l.i) : new Group();
  };
  const restore = (): void => city.crowd.restore();
  const scenery: Scenery = {
    terrain: { update: () => undefined, coarseFrom: 0 },
    roads: { update: () => undefined, set: () => undefined },
    buildings: still,
    towers: still,
    suburbs: still,
    signals,
    foliage: { setDistances: () => undefined, update: (camera) => city.crowd.update(camera), take, restore },
    cover: {
      update(camera, car) {
        turf.uCar.value.set(car.x, car.z, Math.cos(car.yaw), Math.sin(car.yaw));
        seen.setFromProjectionMatrix(
          onto.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        );
        turf.update(camera.position, seen, city.version);
      },
      setDensity: (share, spread) => turf.set(spread < 0.5 ? 0 : spread < 1 ? 18 : 28, share < 1 ? 0.6 : 1),
    },
    street: { ...still, take: (_, id) => take(id), restore: () => undefined },
    signs: new Group(),
    balloons: { update: () => undefined, group: new Group() },
    birds: quiet,
    flocks: quiet,
    country: {
      ...still,
      animate: () => undefined,
      takeFence: () => new Group(),
      restore: () => undefined,
    } as unknown as Scenery['country'],
    life,
    racing,
  };

  return {
    world,
    scenery,
    plan: new CityPlan(lie, city, pictures),
    sights: CITY.picked
      ? CITY.picked.sights.map((s) => ({ ...s, name: latin(s.name), clue: latin(s.clue), r: 90 }))
      : SKOPJE
        ? SIGHTS
        : BAY_SIGHTS,
    lamplight: lamps.light,
    lamps,
    alone: false,
    far: 24_000,
    shot: (id) => SHOTS[id] ?? SHOT,
    cold: () => 0,
    white: true,
    ready: (x, z) => city.stands(x, z, 120, 40),
    settled: () => city.idle,
    listen(car, near, tunnel) {
      const land = world.landAt(car.x, car.z);
      const green = land === Land.Wood || land === Land.Park || land === Land.Scrub ? 1 : 0;
      const out = smoothstep(2500, 6000, Math.hypot(car.x, car.z));
      near.sea = near.herd = near.church = 0;
      let water = 0;
      for (const [dx, dz] of [
        [0, 0],
        [40, 0],
        [-40, 0],
        [0, 40],
        [0, -40],
      ] as const)
        if (world.layAt(car.x + dx, car.z + dz) === Lay.Water) water = 1;
      near.stream += ((tunnel ? 0 : water * 0.7) - near.stream) * 0.1;
      near.city = tunnel ? 0 : 1 - out;
      near.homes = tunnel ? 0 : 0.4 * out;
      near.woods = green;
      near.country = tunnel ? 0 : Math.max(green * 0.6, out * 0.5);
    },
    update(at, dt) {
      city.update(at.x, at.z);
      lamps.update(at.x, at.z, dt);
      snow.update(at.x, at.z, city.version, AIR.uSnow.value);
    },
    plough: (x, z) => snow.plough(x, z),
    setTier: (t) => city.setTier(t),
    finish: () => Promise.resolve(),
  };
}
