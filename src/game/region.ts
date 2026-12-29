/** What the game needs to know of a map, whichever it is. */
import type { Group, HemisphereLight, Scene, WebGLRenderer } from 'three';
import type { Hire } from '../build/hire';
import type { Buildings } from '../render/buildingMesh';
import type { Suburbs } from '../render/city/homes';
import type { Signals } from '../render/city/signals';
import type { Towers } from '../render/city/towers';
import type { Foliage } from '../render/foliage';
import type { GroundCover } from '../render/groundCover';
import type { Lamplight } from '../render/lamplight';
import type { DetailGroup } from '../render/lod';
import type { Balloons, Birds } from '../render/props/country';
import type { Countryside } from '../render/props/countryside';
import type { Flocks } from '../render/props/flocks';
import type { StreetFurniture } from '../render/props/street';
import type { Sun } from '../render/sun';
import type { TerrainMesh } from '../render/terrainMesh';
import type { Plan } from '../ui/chart';
import type { Sight } from '../world/sights';
import type { SpawnId, World } from '../world/world';
import type { Life } from './life';
import type { TierSpec } from './quality';
import type { Racing } from './racing';
import type { Settings } from './settings';

type Seen = 'update' | 'setDistances';

/** Parts of the landscape that react to the camera, the car or the clock. */
export interface Scenery {
  terrain: Pick<TerrainMesh, 'update' | 'coarseFrom'>;
  buildings: Pick<Buildings, Seen>;
  towers: Pick<Towers, Seen>;
  suburbs: Pick<Suburbs, Seen>;
  signals: Pick<Signals, Seen>;
  roads: Pick<DetailGroup, 'update' | 'set'>;
  foliage: Pick<Foliage, Seen | 'take' | 'restore'>;
  cover: Pick<GroundCover, 'update' | 'setDensity'>;
  street: Pick<StreetFurniture, Seen | 'take' | 'restore'>;
  /** The painted faces of the road signs. */
  signs: Group;
  balloons: Pick<Balloons, 'update' | 'group'>;
  birds: Pick<Birds, 'update' | 'scare' | 'group'>;
  flocks: Pick<Flocks, 'update' | 'scare'>;
  country: Pick<Countryside, Seen | 'animate' | 'takeFence' | 'restore' | 'sunny'>;
  life: Life;
  racing: Racing;
}

/** Title camera: yaw relative to the car, pitch, distance. */
export interface Shot {
  yaw: number;
  pitch: number;
  distance: number;
  fov: number;
}

/** How near things are that can be heard all the time, 0..1 each. */
export interface Around {
  sea: number;
  stream: number;
  country: number;
  herd: number;
  city: number;
  homes: number;
  church: number;
  woods: number;
}

export interface Region {
  world: World;
  scenery: Scenery;
  plan: Plan;
  sights: readonly Sight[];
  lamplight: Lamplight;
  /** Puts lamps out by their numbers in `scatter`, if that takes more than `lamplight` itself. */
  lamps?: Pick<Lamplight, 'douse' | 'restore'>;
  /** How far one can see, in metres, if it is further than usual. */
  far?: number;
  shot(from: SpawnId): Shot;
  /** How wintry it is somewhere, whatever the weather. */
  cold(x: number, z: number, y: number): number;
  /** Notes what is to be heard about a place. */
  listen(car: { x: number; y: number; z: number }, around: Around, tunnel: boolean, cold: number): void;
  /** Whether everything stands about a place that has to before anybody gets to see it. */
  ready(x: number, z: number): boolean;
  /** Whether there is nothing going on that would hold the picture up. */
  settled(): boolean;
  /** For what is only there while one is near it. Called before each frame. */
  update?(eye: { x: number; y: number; z: number }, dt: number): void;
  /** The player's car drives through whatever lies here. */
  plough?(x: number, z: number): void;
  /** Whether all of it turns white when it snows, and not only gets a thin cover. */
  white?: boolean;
  setTier?(t: TierSpec): void;
  /** Whether there is nobody to help, so that `finish` has to be waited for. */
  alone: boolean;
  /** Called once the title shows. Resolves when all of the map is there. */
  finish(): Promise<void>;
}

/** What there is to build a map with. */
export interface Site {
  renderer: WebGLRenderer;
  scene: Scene;
  sun: Sun;
  fill: HemisphereLight;
  settings: Settings;
  helpers: readonly Hire[];
  progress(fraction: number, text: string): void;
}
