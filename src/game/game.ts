import { Color, HemisphereLight, Scene, Vector3, WebGLRenderer } from 'three';
import { angleDelta, clamp, clamp01, damp, lerp, smoothstep } from '../core/math';
import { DESIGNS } from '../render/car/design';
import { CarModel } from '../render/carModel';
import { Effects, PALETTE } from '../render/effects';
import { Sun } from '../render/sun';
import { Atmosphere } from '../render/atmosphere';
import { HORIZON } from '../render/lod';
import { Contact } from '../render/contact';
import { type Lamplight } from '../render/lamplight';
import { drawGrain, layGrain } from '../render/grain';
import { layLeaves } from '../render/leaves';
import { loadSkins } from '../render/skins';
import { AIR, LIGHT } from '../render/light';
import { shared } from '../render/materials';
import { Pipeline } from '../render/pipeline';
import { Drift } from '../render/drift';
import { Precipitation } from '../render/precipitation';
import { Probe } from '../render/probe';
import { type Pier, pierAt, runUp } from '../world/docks';
import { HEADING } from '../world/plain';
import { RaceMarks } from '../render/raceMarks';
import type { Remote } from '../net/remote';
import type { Rival } from '../race/rival';
import { clockText, ORDINALS } from '../race/race';
import { Versus } from '../race/versus';
import { ONLINE, type RaceNews, relayAddress } from '../net/link';
import { type Look, MOST_RACING } from '../net/protocol';
import { Atlas } from '../ui/atlas';
import type { Plan } from '../ui/chart';
import { Minimap } from '../ui/minimap';
import { type Mode, type Offer, type RaceEntry, type Tab, Ui } from '../ui/ui';
import { Blinkers } from '../vehicle/blinkers';
import { BURNING, Car, FIXED_DT } from '../vehicle/car';
import { Cruise } from '../vehicle/cruise';
import { type CarId, CARS } from '../vehicle/specs';
import { lift, STOCK, tuned } from '../vehicle/tuning';
import type { Collider } from '../world/colliders';
import { mapOf, SPAWNS_OF } from '../world/which';
import type { Around, Region, Scenery } from './region';
import { raiseRiviera } from './riviera';
import type { ThingKind } from '../world/things';
import { Surface, SURFACES } from '../world/surfaces';
import { type Bit, BIT_MAKES, type Cloud, CLOUD_MAKES, kickedUp, type Stuff, trackTone } from './tyres';
import { type GroundSample, type Pose, type World } from '../world/world';
import type { LiveState } from '../radio/live';
import { STATION_NAMES, STATIONS } from '../radio/score';
import { LIVE_IDS, liveStation } from '../radio/stations';
import { workshopPose } from '../world/landmarks';
import { Sound } from './audio';
import { Journey } from './journey';
import { isTouch, stage } from '../ui/stage';
import { type Driver, WRECKED } from '../life/traffic';
import { Tilt, tiltToSteer } from './tilt';
import { CameraRig, type Target, VIEWS } from './camera';
import { Company } from './company';
import { LABELS, type PadButton } from './gamepad';
import { type Action, Input } from './input';
import { breathe } from '../build/crew';
import type { Hire } from '../build/hire';
import { Props } from './props';
import { type Goal, type Racing } from './racing';
import { Password } from './cheat';
import { loadPieces, Studio } from './studio';
import { WorksView } from '../render/works';
import { StudioPanel } from '../ui/studioPanel';
import { PIECE_KINDS } from '../world/works';
import { Flight } from './flight';
import { Wreckage } from './wreckage';
import { Governor, guessTier, TIERS, unaided } from './quality';
import { share, signed } from './share';
import { type Deeds, earned, has, HORNS, madeUp, PAINTS, PLAIN, specOf, STICKERS, TUNING } from './garage';
import { loadSettings, saveSettings, type Settings, type Tier } from './settings';
import { type StuntNews, Stunts } from './stunts';

/** What controller buttons do on the road. The pedals, handbrake and mirrors are held instead. */
const PAD_ACTIONS: Partial<Record<PadButton, Action>> = {
  y: 'camera',
  l3: 'horn',
  r3: 'radio',
  x: 'reset',
  menu: 'pause',
  view: 'photo',
  up: 'map',
  down: 'cruise',
};

const STUNTS = { jump: 'Jump', slide: 'Slide' } as const;

/** Where the lamps of a car are, up from the origin of its body. */
function glowOf(id: CarId): { front: number; back: number; side: number; low: number; high: number } {
  const { front, back, low, high, side } = DESIGNS[id].glow;
  const { ride } = CARS[id].spec;
  return { front, back, side, low: low - ride, high: high - ride };
}

/** What the wheels of one car have yet to throw up, in parts of a piece. */
const nothingOwed = (): Partial<Record<Stuff, number>>[] => [{}, {}, {}, {}];

export class Unsupported extends Error {}

/** Seconds between a car blowing up and the next one. */
const RESTART = 2.6;

/** What flies off things as they break, how much of it, and how bright they sound, 0..1. */
const DEBRIS: Record<ThingKind, readonly [keyof typeof PALETTE, number, number]> = {
  tree: ['grass', 34, 0.3],
  lamp: ['spark', 16, 0.9],
  pole: ['splinter', 18, 0.4],
  sign: ['spark', 6, 1],
  parasol: ['splinter', 8, 0.8],
  bale: ['wheat', 40, 0.1],
  bench: ['splinter', 18, 0.6],
  fence: ['splinter', 14, 0.7],
  planter: ['grass', 20, 0.5],
  stall: ['poppy', 30, 0.6],
  scooter: ['spark', 14, 0.9],
};

function gpuName(renderer: WebGLRenderer): string {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
}

/** The detail to begin with: as chosen, or what the graphics card looks good for. */
const firstTier = (gpu: string, { quality }: Settings): Tier =>
  quality === 'auto'
    ? guessTier(gpu, window.matchMedia('(pointer: coarse)').matches, navigator.hardwareConcurrency || 4)
    : quality;

export class Game {
  private readonly world: World;
  private readonly scenery: Scenery;
  private readonly pipeline: Pipeline;
  private readonly rig: CameraRig;
  private readonly car = new Car();
  private readonly cruise = new Cruise();
  private readonly before = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
  private model: CarModel;
  private readonly models = new Map<CarId, CarModel>();
  private readonly effects = new Effects();
  private readonly lamplight: Lamplight;
  private readonly contact = new Contact();
  private readonly precipitation = new Precipitation(shared.uTime);
  private readonly probe = new Probe();
  private readonly mirrorAt = new Vector3();
  private readonly mirroredAt = new Vector3();
  private readonly blinkers = new Blinkers();
  private readonly drift = new Drift(shared.uTime);
  private readonly props: Props;
  private readonly input = new Input();
  private readonly tilt = new Tilt(
    () => stage.angle,
    () => stage.flip(),
  );
  private readonly sound = new Sound();
  private readonly ui: Ui;
  private readonly minimap: Minimap;
  private readonly atlas: Atlas;
  private readonly labels: Plan['labels'];
  private readonly racing: Racing;
  private readonly journey: Journey;
  private readonly stunts = new Stunts();
  private readonly marks = new RaceMarks();
  /** The cars of the others, while there is a race. */
  private field: { rival: Rival; model: CarModel; owed: Partial<Record<Stuff, number>>[] }[] = [];
  /** How a race went, shown until the winner has had enough of it. */
  private outcome: {
    offer: Offer;
    race: number;
    trial: boolean;
    left: number;
    yes?: () => void;
  } | null = null;
  private readonly flight: Flight;
  /** The others on the road, where there is a relay to tell of them. */
  private readonly company: Company | null = null;
  private readonly studio: Studio;
  private readonly built: WorksView;
  /** The best run against the clock, driving along. */
  private ghost: CarModel | null = null;
  /** How one is doing against it. */
  private gap: string | null = null;
  private governor: Governor;
  private mode: Mode = 'loading';
  private accumulator = 0;
  private last = 0;
  private frame = 0;
  private time = 0;
  private running = true;
  /** Parts of pieces that each tyre has yet to throw up. */
  private readonly owed = nothingOwed();
  private readonly tone = new Color();
  private emitFleck = 0;
  private enclosed = 0;
  private readonly around: Around = {
    sea: 0,
    stream: 0,
    country: 0,
    herd: 0,
    city: 0,
    homes: 0,
    church: 0,
    woods: 0,
  };
  /** The pier the car last drove on, and how fast, until it comes down somewhere else. */
  private leap: { pier: Pier; speed: number } | null = null;
  private teleport: { pose: Pose; then?: () => void } | null = null;
  private readonly wreckage: Wreckage;
  /** Puffs of smoke that a battered engine still owes. */
  private fumes = 0;
  /** Seconds until there is a fresh car, once this one has blown up. */
  private blown = 0;
  private photoBlur = 0.6;
  private readonly sample: GroundSample = { y: 0, surface: Surface.Asphalt };
  private readonly target: Target = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    vx: 0,
    vz: 0,
    forward: 0,
    speed: 0,
    rough: 0,
    loose: false,
    donut: 0,
  };
  /** Which way the camera looks while the car is off its wheels. */
  private heading = 0;

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly renderer: WebGLRenderer,
    private readonly scene: Scene,
    private readonly region: Region,
    private readonly settings: Settings,
    private readonly sun: Sun,
    private readonly atmosphere: Atmosphere,
  ) {
    const { world, scenery, lamplight, plan } = region;
    this.world = world;
    this.scenery = scenery;
    this.lamplight = lamplight;
    this.pipeline = new Pipeline(renderer);
    this.rig = new CameraRig(world, world.colliders);
    if (region.far) this.rig.camera.far = region.far;
    this.props = new Props(world);
    this.wreckage = new Wreckage(world, { ...scenery, lamplight: region.lamps ?? this.lamplight });
    scenery.life.people.toppled = (x, z) => this.props.toppled(x, z) || this.wreckage.toppled(x, z);
    this.scene.add(this.lamplight.group, this.precipitation.group, this.drift.mesh);
    atmosphere.onThunder = (delay, near) => this.mode === 'drive' && this.sound.thunder(delay, near);
    this.racing = scenery.racing;
    this.racing.garages = world.sites.workshops.map((w) => ({ ...workshopPose(w.place), r: 8.5 }));
    this.journey = new Journey(region.sights);
    this.studio = new Studio(world);
    this.built = new WorksView(world.works, (x, z, y) => world.footAt(x, z, y));
    this.scene.add(this.effects.group, this.props.group, this.wreckage.group, this.marks.group);
    this.scene.add(this.built.group);
    this.checkOut();
    this.model = this.take(settings.car);
    const gpu = gpuName(this.renderer);
    this.governor = this.createGovernor(gpu);
    this.ui = new Ui(
      settings,
      {
        start: () => this.start(),
        resume: () => {
          // Tilt may only just have been chosen; say so, once, if this phone can't.
          const known = this.tilt.live || this.tilt.failed;
          const ready = this.readyTilt();
          this.setMode('drive');
          if (isTouch && !known) void ready.then((text) => this.ui.hint(text, 6));
        },
        pause: () => this.setMode('pause'),
        photo: () => this.setMode('photo'),
        garage: () => this.findGarage(),
        leaveGarage: () => this.leaveGarage(),
        tryHorn: () => void this.sound.ready().then(() => this.soundHorn()),
        savePhoto: () => this.savePhoto(),
        sharePhoto: () => this.sharePhoto(),
        photoBlur: (v) => (this.photoBlur = v),
        reset: () => {
          this.setMode('drive');
          this.recover();
        },
        title: () => this.toTitle(),
        camera: () => this.cycleView(),
        cruise: () => this.act('cruise'),
        map: () => this.openMap(),
        zoom: (by) => this.atlas.zoom(by),
        pick: (i) => this.pickRace(i),
        guide: (i) => {
          if (this.racing.guided === i) {
            this.racing.guide(null, this.car);
            this.listRaces();
            return;
          }
          this.racing.guide(i, this.car);
          if (!this.settings.map) {
            this.settings.map = true;
            this.applySettings();
          }
          this.setMode('drive');
          this.ui.hint('Follow the blue line on the map', 4);
        },
        travel: (i) => {
          this.racing.guide(null, this.car);
          this.setMode('drive');
          this.teleport = { pose: this.racing.startPose(i) };
          // Whatever was on offer where the car stood is not any more, and no key would answer to it.
          this.ui.showOffer(null);
        },
        challenge: (i) => {
          this.setMode('drive');
          this.askToRace(i);
        },
        tab: (tab) => {
          this.tab = tab;
          this.listRaces();
          if (tab !== 'races') this.atlas.overview();
        },
        pickGarage: (i) => this.pickGarage(i),
        guideGarage: (i) => {
          const goal = this.racing.garages[i]!;
          if (this.racing.place === goal) {
            this.racing.guide(null, this.car);
            this.listRaces();
          } else this.leadTo(goal);
        },
        travelGarage: (i) => {
          this.racing.guide(null, this.car);
          this.setMode('drive');
          this.teleport = { pose: this.garagePose(i) };
          this.ui.showOffer(null);
        },
        pickDriver: (i) => this.pickDriver(i),
        travelDriver: (i) => this.joinDriver(i),
        waypoint: {
          drive: () => {
            if (!this.settings.map) {
              this.settings.map = true;
              this.applySettings();
            }
            this.setMode('drive');
          },
          teleport: () => {
            const { waypoint } = this.racing;
            if (!waypoint) return;
            this.racing.guide(null, this.car);
            this.setMode('drive');
            this.teleport = { pose: waypoint.pose };
          },
          remove: () => {
            this.racing.guide(null, this.car);
            this.listRaces();
          },
        },
        flight: () => this.takeOff(),
        leaveFlight: () => this.leaveFlight(),
        studio: () => this.openStudio(),
        building: {
          pick: (tool) => this.studio.pick(tool),
          measure: (what, value) => this.studio.measure(what, value),
          paint: (coat) => this.studio.paint(coat),
          turn: (degrees) => this.studio.turn(degrees),
          speed: (value) => {
            this.studio.speed = value;
            this.ui.showStudio(this.studio.state);
          },
          place: () => this.studio.place(),
          move: () => this.studio.move(),
          copy: () => this.studio.copy(),
          remove: () => this.studio.remove(),
          undo: () => this.studio.undo(),
          clear: () => this.studio.clear(),
          tryOut: () => this.tryOut(),
          done: () => this.leaveStudio(),
        },
        dropCar: () => this.dropCar(),
        pickPlace: (i) => this.pickPlace(i),
        guidePlace: (i) => {
          const sight = this.journey.sights[i]!;
          if (this.racing.place === sight) {
            this.racing.guide(null, this.car);
            this.listRaces();
          } else this.leadTo(sight);
        },
        radio: () => this.act('radio'),
        live: () => this.act('live'),
        horn: () => this.act('horn'),
        accept: () => this.act('accept'),
        acceptOther: () => this.act('trial'),
        leaveRace: () => {
          this.endRace();
          this.setMode('drive');
          this.ui.hint('You left the race', 2);
        },
        settings: () => this.applySettings(),
        land: (map) => {
          // Another world altogether, so everything starts afresh.
          this.settings.spawn = SPAWNS_OF[map][0]!;
          saveSettings(this.settings);
          location.reload();
        },
      },
      this.input,
    );
    this.minimap = new Minimap(this.ui.map, plan);
    this.atlas = new Atlas(this.ui.atlas, plan, () => this.ui.mapInset);
    this.atlas.works = world.works.pieces;
    this.atlas.onPick = (i) => this.pickRace(i);
    this.atlas.onPin = (i) => this.pickPlace(i);
    this.labels = plan.labels;
    this.atlas.onSpot = (at, slack) => this.markSpot(at.x, at.z, slack);
    this.atlas.onGarage = (i) => {
      this.tab = 'garages';
      this.pickGarage(i);
    };
    const { height } = world.terrain;
    this.flight = new Flight(
      (x, z) => Math.max(0, height.call(world.terrain, x, z), world.river.over(x, z)),
      world.area,
    );
    this.flight.bind(this.canvas, (dx, dy) => stage.local(dx, dy));
    this.bindStudio();
    if (ONLINE) this.company = this.bindCompany();
    window.addEventListener('keydown', (e) => {
      if (this.mode === 'garage' && !e.repeat && this.password.press(e)) this.letBorisIn();
    });
    this.input.onAction = (a) => this.act(a);
    this.input.onPad = (b) => this.press(b);
    this.input.onDevice = () => this.applyDevice();
    this.bindWindow();
    this.bindOrbit();
    this.bindLook();
    this.tilt.onLive = () => this.applySteering();
    if (isTouch) this.tilt.start();
  }

  static async create(
    canvas: HTMLCanvasElement,
    helpers: readonly Hire[],
    progress: (fraction: number, text: string) => void,
  ): Promise<Game> {
    const settings = loadSettings();
    const probe = document.createElement('canvas').getContext('webgl2');
    if (!probe) throw new Unsupported('WebGL 2 is not available');
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    const renderer = new WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    renderer.info.autoReset = false;

    const scene = new Scene();
    const sun = new Sun();
    renderer.shadowMap.enabled = true;
    const fill = new HemisphereLight(LIGHT.skyFill, LIGHT.groundFill, LIGHT.fillIntensity);
    scene.add(sun, fill);
    const fine = firstTier(gpuName(renderer), settings) !== 'low';
    const photos = loadSkins(fine ? 1024 : 512);
    const site = { renderer, scene, sun, fill, settings, helpers, progress };
    const map = mapOf(settings.spawn);
    // What is loaded next asks for this, see `skopje/where.ts`.
    if (map !== 'riviera') (globalThis as { city?: string }).city = map;
    const region =
      map !== 'riviera'
        ? await (await import('../skopje/region')).raiseSkopje(site)
        : await raiseRiviera(site);

    progress(0.9, 'Warming up the engine');
    await breathe();
    const skins = await photos;
    if (skins) layGrain(renderer, skins.grain, skins.size);
    else drawGrain(renderer, fine ? 1024 : 512);
    layLeaves(skins?.leaves ?? null);
    const atmosphere = new Atmosphere(renderer, scene, sun, fill, fine);
    atmosphere.set(settings.time, settings.weather, true);
    const game = new Game(canvas, renderer, scene, region, settings, sun, atmosphere);
    game.applySettings();
    game.resize();
    game.placeCar(region.world.spawn(settings.spawn));
    game.frameTitle();
    game.rig.orbitAround(game.target, 0, 0);
    await game.pipeline.ready(game.scene, game.rig.camera);
    progress(1, 'Warming up the engine');
    game.draw(0);

    // Whatever is too far off to be seen from here goes up while the title shows.
    const rest = region.finish().finally(() => performance.mark('world complete'));
    if (region.alone) await rest;
    return game;
  }

  private createGovernor(gpu = gpuName(this.renderer)): Governor {
    const touch = window.matchMedia('(pointer: coarse)').matches;
    const governor = new Governor(
      firstTier(gpu, this.settings),
      this.settings.quality === 'auto',
      touch ? 'low' : 'high',
    );
    // Every point costs dearly there, so it begins with as few as it may.
    if (unaided(gpu)) governor.scale = 0.5;
    return governor;
  }

  /** Starts the frame loop and shows the title. */
  run(): void {
    this.setMode('title');
    this.last = performance.now();
    this.renderer.setAnimationLoop((now) => this.tick(now));
  }

  // --- Modes ---------------------------------------------------------------------------------

  private setMode(mode: Mode): void {
    const from = this.mode;
    this.mode = mode;
    this.input.release();
    this.input.active = mode === 'drive';
    this.input.menu = mode === 'title' || mode === 'pause' || mode === 'map' || mode === 'garage';
    if (from === 'flight') this.flight.end();
    if (from === 'studio') this.studio.end();
    this.sound.hush(mode !== 'drive');
    if (mode === 'title') this.company?.leave();
    else if (mode === 'drive') this.meet();
    // No more frames may come after this one, if the page is being hidden.
    else this.company?.tell(this.car, true, true);
    if (mode === 'pause') this.showJourney();
    if (from === 'drive') {
      this.journey.save();
      this.stunts.save();
    }
    this.canvas.style.cursor =
      mode === 'photo' || mode === 'flight' || mode === 'drive'
        ? 'grab'
        : mode === 'studio'
          ? 'crosshair'
          : '';
    if (mode === 'photo') {
      const c = this.rig.camera.position;
      const o = this.rig.orbit;
      o.yaw = Math.atan2(c.z - this.target.z, c.x - this.target.x);
      o.pitch = 0.16;
      o.distance = 6.6 * this.rig.size;
      o.height = 0.72;
      o.fov = 36;
      o.panX = o.panY = 0;
    }
    if (mode === 'garage') this.enterGarage(from);
    if (mode === 'drive' && from !== 'pause' && from !== 'map') this.rig.snap(this.target);
    this.ui.show(mode);
    // Only now is it known how much room there is.
    if (mode === 'garage') this.composeGarage();
  }

  private start(): void {
    this.sound.start();
    this.sound.setLevel(this.settings.muted ? 0 : this.settings.volume);
    // Both need to be asked for within the tap itself.
    const pad = this.input.device === 'pad';
    const ready = pad ? null : this.readyTilt();
    void stage.fill();
    this.setMode('drive');
    if (!ready) {
      const l = LABELS;
      this.ui.hint(`${l.rt} to go, ${l.lt} to brake, ${l.a} for the handbrake. ${l.menu} shows the rest.`, 6);
    } else if (!isTouch) this.ui.hint('W A S D or arrow keys to drive, Space for the handbrake', 6);
    else void ready.then((text) => this.ui.hint(text, 6));
  }

  /** Gets the sensor going if it should steer, and resolves to what the driver needs to know. */
  private async readyTilt(): Promise<string> {
    const thumb = 'Slide the knob to steer. Drift locks the rear wheels.';
    if (!isTouch || this.settings.steering !== 'tilt') return thumb;
    if (await this.tilt.ask()) return 'Turn the phone like a steering wheel. Drift locks the rear wheels.';
    return 'Tilt steering isn’t available here. Slide the knob to steer.';
  }

  private get tilting(): boolean {
    return isTouch && this.input.device !== 'pad' && this.settings.steering === 'tilt' && this.tilt.live;
  }

  private applySteering(): void {
    this.ui.setTilting(this.tilting);
    if (!this.tilting) this.input.tilt = 0;
  }

  private toTitle(): void {
    this.endRace();
    this.racing.guide(null, this.car);
    this.placeCar(this.world.spawn(this.settings.spawn));
    this.props.restoreAll();
    this.wreckage.restore();
    this.setMode('title');
    this.frameTitle();
  }

  private frameTitle(): void {
    const shot = this.region.shot(this.settings.spawn);
    const o = this.rig.orbit;
    this.swing = 0;
    o.yaw = this.car.yaw + shot.yaw;
    o.pitch = shot.pitch;
    o.fov = shot.fov;
    o.height = 0.62;
    this.composeTitle();
  }

  /** How far the camera has yet to come round after another car was chosen. */
  private swing = 0;

  /** Finds the car a place among the controls: above them, and beside the title if there is room. */
  private composeTitle(): void {
    const { orbit, camera } = this.rig;
    const wide = camera.aspect > 1.15;
    // In the middle of what the controls leave free.
    const dock = this.ui.dock || 0.4;
    orbit.panX = this.ui.plate || (wide ? 0.3 : 0);
    orbit.panY = dock + 0.02;
    orbit.distance =
      this.region.shot(this.settings.spawn).distance *
      this.rig.size *
      (wide ? 0.72 : 1) *
      (1 + 0.9 * Math.max(0, dock - 0.3));
  }

  /** A button on the controller. */
  private press(b: PadButton): void {
    const { mode } = this;
    if (this.sound.asleep) this.sound.start();
    if (mode === 'title') {
      if (b === 'menu') this.start();
      else this.ui.navigate(b);
    } else if (mode === 'pause') {
      if (b === 'menu' || b === 'b') this.setMode('drive');
      else this.ui.navigate(b);
    } else if (mode === 'map') {
      if (b === 'menu' || b === 'b') this.setMode('drive');
      else if (b === 'x') this.atlas.pickMiddle();
      else this.ui.navigate(b);
    } else if (mode === 'garage') {
      if (b === 'menu' || b === 'b') this.leaveGarage();
      else this.ui.navigate(b);
    } else if (mode === 'flight') {
      if (b === 'menu' || b === 'b') this.leaveFlight();
      else if (b === 'x') this.dropCar();
    } else if (mode === 'studio') {
      this.pressInStudio(b);
    } else if (mode === 'photo') {
      if (b === 'a' && this.ui.canSave) this.savePhoto();
      else if (b === 'b' || b === 'view') this.setMode('drive');
      else if (b === 'menu') this.setMode('pause');
    } else if (mode === 'drive') {
      const answer = this.offer() && ({ x: 'accept', y: 'trial' } as const)[b as 'x' | 'y'];
      const action = answer || PAD_ACTIONS[b];
      if (action) this.act(action);
    }
  }

  private applyDevice(): void {
    this.ui.setDevice(this.input.device);
    this.applySteering();
  }

  private act(action: Action): void {
    const { mode } = this;
    switch (action) {
      case 'pause':
        if (mode === 'drive') this.setMode('pause');
        else if (mode === 'pause' || mode === 'photo' || mode === 'map') this.setMode('drive');
        else if (mode === 'garage') this.leaveGarage();
        else if (mode === 'flight') this.leaveFlight();
        else if (mode === 'studio') this.leaveStudio();
        break;
      case 'build':
        if (mode === 'drive' || mode === 'pause') this.openStudio();
        else if (mode === 'studio') this.leaveStudio();
        break;
      case 'photo':
        if (mode === 'drive') this.setMode('photo');
        else if (mode === 'photo') this.setMode('drive');
        break;
      case 'camera':
        if (mode === 'drive') this.cycleView();
        break;
      case 'reset':
        if (mode === 'drive') this.recover();
        break;
      case 'cruise':
        if (mode === 'drive') this.setCruise();
        break;
      case 'map':
        if (mode === 'drive' || mode === 'pause') this.openMap();
        else if (mode === 'map') this.setMode('drive');
        break;
      case 'accept':
        if (mode === 'drive') this.acceptOffer(false);
        break;
      case 'trial':
        if (mode === 'drive') this.acceptOffer(true);
        break;
      case 'horn':
        if (mode === 'drive') this.honk();
        break;
      case 'drift':
        if (mode !== 'drive') break;
        this.settings.drift = !this.settings.drift;
        this.applySettings();
        this.ui.hint(
          this.settings.drift
            ? 'Perma drift on: steer to slide, and full gas with full lock from a standstill for donuts'
            : 'Perma drift off',
          this.settings.drift ? 4 : 1.4,
        );
        break;
      case 'radio': {
        if (mode !== 'drive') break;
        if (this.settings.onAir) {
          const { live } = this.settings;
          this.settings.live = LIVE_IDS[(LIVE_IDS.indexOf(live) + 1) % LIVE_IDS.length]!;
          this.applySettings();
          break;
        }
        const dial = [...STATIONS, 'off'] as const;
        this.settings.radio = dial[(dial.indexOf(this.settings.radio) + 1) % dial.length]!;
        this.applySettings();
        const { radio } = this.settings;
        if (radio === 'off') this.ui.showTune('Radio off', '');
        else this.ui.showTune(STATION_NAMES[radio].name, STATION_NAMES[radio].about);
        break;
      }
      case 'live': {
        if (mode !== 'drive' || (this.settings.onAir && this.sound.live.retry())) break;
        this.settings.onAir = !this.settings.onAir;
        this.applySettings();
        if (!this.settings.onAir) this.ui.showTune('Live radio off', '');
        break;
      }
      case 'mute':
        if (mode === 'loading') break;
        this.settings.muted = !this.settings.muted;
        if (!this.settings.muted && this.settings.volume === 0) this.settings.volume = 0.7;
        this.applySettings();
        if (mode === 'drive') this.ui.hint(this.settings.muted ? 'Sound off' : 'Sound on', 1.4);
        break;
    }
  }

  private lastHonk = 0;

  private honk(): void {
    if (this.time - this.lastHonk < 0.35) return;
    this.lastHonk = this.time;
    const { life, birds, flocks } = this.scenery;
    this.soundHorn();
    this.company?.link.horn();
    life.hail(this.car);
    birds.scare();
    flocks.scare();
  }

  private soundHorn(): void {
    // One at a time: some of them go on for a while.
    const now = performance.now() / 1000;
    if (now < this.hornOver) return;
    this.hornOver = now + this.sound.horn(clamp01((this.car.spec.mass - 500) / 3500), this.settings.horn);
  }

  private hornOver = 0;

  // --- Garage ----------------------------------------------------------------------------------

  /** Where the garage was entered from. */
  private outside: Mode = 'title';
  private owned: Set<string> | null = null;
  private news: string[] = [];
  private newsIn = 0;

  private deeds(): Deeds {
    const { log } = this.journey;
    const { points, jump, slide, near } = this.stunts.log;
    const results = Object.values(this.racing.records);
    return {
      places: this.journey.places,
      driven: log.driven / 1000,
      finished: results.length,
      won: results.filter((r) => r.place === 1).length,
      points,
      jump,
      slide,
      near,
    };
  }

  /** Where a car stands at one of the workshops. */
  private garagePose(i: number): Pose {
    return workshopPose(this.world.sites.workshops[i]!.place);
  }

  /** The workshop nearest to the car. */
  private get nearestGarage(): number {
    const { car, racing } = this;
    const away = racing.garages.map((g) => Math.hypot(g.x - car.x, g.z - car.z));
    return away.indexOf(Math.min(...away));
  }

  /** From the title screen straight into the nearest one, and on the road the way there. */
  private findGarage(): void {
    if (this.teleport) return;
    if (this.mode === 'title') {
      this.goInto(this.nearestGarage);
      return;
    }
    this.tab = 'garages';
    this.openMap();
    this.pickGarage(this.nearestGarage);
  }

  private goInto(i: number): void {
    this.garage = i;
    this.teleport = { pose: this.garagePose(i), then: () => this.setMode('garage') };
  }

  /** How wintry it is where the camera is. */
  private cold = 0;

  /** Which one the car is at. */
  private garage = 0;

  private enterGarage(from: Mode): void {
    this.outside = from;
    if (this.racing.place === this.racing.garages[this.garage]) this.racing.guide(null, this.car);
    const o = this.rig.orbit;
    o.pitch = 0.11;
    o.fov = 40;
    o.height = 0.85;
    o.panY = 0;
    this.sway = 0;
    this.swayGarage(0);
    this.ui.showGarage(this.deeds());
    this.ui.showBench('look');
  }

  private sway = 0;

  /** To and fro in front of the workshop, never round the back of it. */
  private swayGarage(dt: number): void {
    this.sway += dt;
    const front = this.world.sites.workshops[this.garage]!.place.angle + Math.PI / 2;
    this.rig.orbit.yaw = front + 0.18 + 0.62 * Math.sin(this.sway * 0.16 + 0.35);
  }

  /** Beside the shelves. */
  private composeGarage(): void {
    const { orbit } = this.rig;
    orbit.panX = this.ui.shelves;
    orbit.distance = (6.4 * this.rig.size) / (1 - this.ui.shelves) ** 0.8;
  }

  private leaveGarage(): void {
    if (this.teleport) return;
    if (this.outside === 'title') {
      this.teleport = {
        pose: this.world.spawn(this.settings.spawn),
        then: () => {
          this.setMode('title');
          this.frameTitle();
        },
      };
      return;
    }
    this.setMode('drive');
  }

  // --- Boris -----------------------------------------------------------------------------------

  private readonly password = new Password('boris', ['борис']);

  private letBorisIn(): void {
    const { settings, ui, sound } = this;
    const again = settings.boris;
    settings.boris = true;
    this.applySettings();
    ui.showGarage(this.deeds());
    ui.showBench('boris');
    ui.notice(again ? 'Hello again, Boris' : 'Hello Boris. Help yourself.');
    sound.chime([0, 4, 7, 12, 16, 19, 24]);
  }

  /** Leaves the car standing, and the body in it. */
  private takeOff(): void {
    if (!this.settings.boris || this.racing.race || this.teleport) return;
    this.flight.begin(this.rig.camera);
    this.setMode('flight');
  }

  private leaveFlight(): void {
    if (this.teleport) return;
    // Those who came from the title screen have not started the engine yet.
    if (this.outside === 'title' && this.fromTitle) this.leaveGarage();
    else {
      this.scenery.life.arrive(this.car, true);
      this.setMode('drive');
    }
  }

  /** Whether the flight began in a workshop entered from the title screen. */
  private get fromTitle(): boolean {
    const g = this.racing.garages[this.garage]!;
    return Math.hypot(g.x - this.car.x, g.z - this.car.z) < 1;
  }

  private dropCar(): void {
    const { flight, world } = this;
    const { x, z, yaw } = flight;
    if (this.teleport) return;
    const on = world.ground(x, flight.y, z, this.sample).y;
    if (!world.dry(x, z, on)) {
      this.ui.notice('The car can’t swim. Find it some dry land.');
      return;
    }
    this.outside = 'drive';
    this.teleport = { pose: { x, y: on + 1, z, yaw }, then: () => this.start() };
  }

  // --- Ramp studio -----------------------------------------------------------------------------

  private bindStudio(): void {
    const { studio, world, built } = this;
    studio.flight.bind(this.canvas, (dx, dy) => stage.local(dx, dy));
    studio.onNotice = (text) => this.ui.notice(text);
    studio.onChanged = (p) => built.sync(p);
    studio.onState = () => {
      built.sync();
      built.choose(studio.chosen);
      if (this.mode === 'studio') this.ui.showStudio(studio.state);
    };
    studio.onBuilt = () => this.settleWorks();
    window.addEventListener('keydown', (e) => {
      if (this.mode !== 'studio' || this.teleport) return;
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
        e.preventDefault();
        studio.undo();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
      if (e.code === 'KeyR') studio.turn(e.shiftKey ? -15 : 15);
      else if (e.code === 'Delete' || e.code === 'Backspace') studio.remove();
      else if (e.repeat) return;
      else if (e.code === 'Enter') {
        // A button that has been reached with Tab is what Enter is for then.
        if (!(e.target instanceof HTMLElement && e.target.matches('button:focus-visible'))) {
          e.preventDefault();
          studio.press();
        }
      } else if (e.code === 'KeyT') this.tryOut();
      else if (digit) {
        const n = Number(digit[1]);
        if (n === 0) studio.pick('change');
        else if (PIECE_KINDS[n - 1]) studio.pick(PIECE_KINDS[n - 1]!);
      }
    });
    for (const p of loadPieces()) world.works.add(p);
    built.sync();
    this.settleWorks();
  }

  /** Trees and lamps make room for what has been built, and traffic keeps clear of it. */
  private settleWorks(): void {
    const { works } = this.world;
    this.wreckage.makeRoom(() => works.things());
    this.scenery.life.traffic.survey();
  }

  private openStudio(): void {
    if (this.teleport || this.blown) return;
    if (this.racing.race) {
      this.ui.hint('Finish the race first', 2.5);
      return;
    }
    this.studio.begin(this.rig.camera, this.car);
    this.setMode('studio');
    this.ui.showStudio(this.studio.state);
    this.built.plans.visible = true;
  }

  private leaveStudio(): void {
    if (this.teleport) return;
    this.setMode('drive');
    this.outOfStudio();
    // It may have been built upon where it stood.
    const { car, world } = this;
    const top = world.works.over(car.x, car.y + 2.5, car.z);
    if (top && top.y > car.y) this.placeCar({ x: car.x, y: top.y + 1, z: car.z, yaw: car.yaw });
    else this.scenery.life.arrive(car, true);
  }

  private outOfStudio(): void {
    this.built.plans.visible = false;
    this.built.hold(null);
    this.built.choose(null);
  }

  /** Puts the car in front of what was built last, with some road to get going on. */
  private tryOut(): void {
    const pose = this.studio.runUp();
    if (!pose || this.teleport) return;
    this.teleport = {
      pose,
      then: () => {
        this.start();
        this.outOfStudio();
        this.scenery.life.arrive(this.car, true);
        this.ui.hint(`Off you go. ${this.input.device === 'keys' ? 'V' : 'The menu'} takes you back.`, 4);
      },
    };
  }

  private pressInStudio(b: PadButton): void {
    const { studio } = this;
    if (b === 'menu' || b === 'b') this.leaveStudio();
    else if (b === 'a') studio.press();
    else if (b === 'x') studio.remove();
    else if (b === 'y') this.tryOut();
    else if (b === 'view') studio.undo();
    else if (b === 'lb' || b === 'rb') studio.turn(b === 'rb' ? 15 : -15);
    else if (b === 'left' || b === 'right')
      studio.pick(StudioPanel.next(studio.tool, b === 'right' ? 1 : -1));
    else if (b === 'up' || b === 'down') {
      const { piece } = studio.state;
      if (piece) studio.measure('high', piece.high * (b === 'up' ? 1.15 : 1 / 1.15));
    }
  }

  /** Gives back what has not been earned, should the settings say otherwise. */
  private checkOut(): void {
    const { settings } = this;
    const deeds = this.deeds();
    const may = (list: typeof PAINTS | typeof STICKERS | typeof HORNS, id: string): boolean =>
      list.some((i) => i.id === id && has(i, deeds));
    if (!may(PAINTS, settings.paint)) settings.paint = 'poppy';
    if (!may(STICKERS, settings.sticker)) settings.sticker = 'none';
    if (!may(HORNS, settings.horn)) settings.horn = 'plain';
    for (const tune of Object.values(settings.tuning))
      for (const { part, items } of TUNING)
        if (!items.some((i) => i.id === tune[part] && has(i, deeds)))
          Object.assign(tune, { [part]: STOCK[part] });
    this.owned = earned(deeds);
  }

  /** Says what there is in the garage that was not before, once there is a quiet moment. */
  private unwrap(dt: number): void {
    if ((this.newsIn -= dt) > 0) return;
    this.newsIn = 1;
    const now = earned(this.deeds());
    for (const name of now) if (!this.owned!.has(name)) this.news.push(name);
    this.owned = now;
    if (!this.news.length || this.racing.race?.phase === 'run') return;
    // Whatever earned it has the first word.
    if (!this.waited) {
      this.waited = true;
      this.newsIn = 5.5;
      return;
    }
    this.waited = false;
    this.ui.hint(`New in the garage: ${this.news.join(', ')}`, 5);
    this.sound.chime([0, 7, 12]);
    this.news = [];
  }

  private waited = false;

  // --- Places ----------------------------------------------------------------------------------

  /** What is listed beside the map, and which of the places and workshops is opened up. */
  private tab: Tab = 'races';
  private pickedGarage: number | null = null;
  private pickedPlace: number | null = null;

  private followJourney(dt: number): void {
    const { journey, car, ui } = this;
    if (this.teleport) return;
    if (car.grounded) journey.drive(car.speed * dt);
    // Somebody racing has other things on their mind.
    if (this.racing.race) return;
    const news = journey.update(dt, car);
    if (!news) return;
    const { sight, first, all } = news;
    ui.showArrival(sight.name, sight.line, first, journey.log.found.length, journey.sights.length);
    if (first) this.sound.chime(all ? [0, 4, 7, 12, 16, 19, 24] : [0, 4, 7, 12]);
    if (all) this.scenery.life.celebrate(car);
  }

  private score(dt: number, handbrake: boolean, hit: number): void {
    const { stunts, ui, car } = this;
    if (!this.settings.stunts || this.teleport || this.blown || this.racing.race?.phase === 'count') return;
    const news = stunts.update(dt, car, handbrake || car.drifty, this.world.movers, hit);
    if (!news.length && stunts.sliding > 8) ui.showStunt(`Slide, ${ui.span(stunts.sliding)}`, '', 1);
    for (const n of news) this.tellStunt(n);
  }

  private tellStunt(n: StuntNews): void {
    const { ui, sound } = this;
    if (n.type === 'lost') return ui.showStunt('Points lost', '', 1.6);
    if (n.type === 'banked') {
      if (n.best) sound.chime([7, 12, 16]);
      return ui.showStunt(n.best ? 'Your best yet' : 'In the bank', `${n.points} points`, 2.4, n.best);
    }
    const times = n.chain > 1 ? ` ×${n.chain}` : '';
    const what =
      n.kind === 'near'
        ? 'Near miss'
        : n.kind === 'hoop'
          ? 'Through the hoop'
          : `${STUNTS[n.kind]}, ${ui.span(n.metres)}`;
    ui.showStunt(what, `+${n.points}${times}`, 4.2);
    sound.chime([2 + 2 * n.chain]);
  }

  private showJourney(): void {
    const { journey, racing } = this;
    const won = racing.tracks.filter((_, i) => racing.resultOf(i)?.place === 1).length;
    const { found, driven } = journey.log;
    const { points } = this.stunts.log;
    this.ui.showJourney(found.length, journey.sights.length, driven, won, racing.tracks.length, points);
  }

  /** Draws the way to somewhere, and gets going. */
  private leadTo(goal: Goal): void {
    this.racing.guideTo(goal, this.car);
    if (!this.settings.map) {
      this.settings.map = true;
      this.applySettings();
    }
    this.setMode('drive');
    this.ui.hint('Follow the blue line on the map', 4);
  }

  /** Puts a waypoint on the road nearest to a place on the map, and shows the way there. */
  private markSpot(x: number, z: number, slack: number): void {
    const { racing, car, world, labels } = this;
    if (racing.race) return;
    const yaw = Math.atan2(z - car.z, x - car.x);
    const place = world.onRoad(x, z, yaw, slack);
    if (!place) {
      this.ui.showWaypoint({ name: 'No road there', text: 'Pick a spot closer to a road', set: false });
      return;
    }
    const { pose } = place;
    // Roads without a name are told by what is near them.
    const near = labels
      .map((l) => ({ text: l.text, d: Math.hypot(l.x - pose.x, l.z - pose.z) }))
      .reduce((a, b) => (b.d < a.d ? b : a), { text: '', d: 2500 });
    const name = place.name || (near.text ? `Near ${near.text}` : 'Waypoint');
    const y = pose.y === undefined ? undefined : pose.y - 1;
    racing.mark({ x: pose.x, y, z: pose.z, r: 14, name, pose }, car);
    racing.picked = this.pickedPlace = this.pickedGarage = null;
    this.listRaces();
    this.atlas.reveal(pose, this.ui.pointHeight);
    this.sound.chime([7]);
  }

  private showWaypoint(): void {
    const { waypoint, togo, byRoad, race } = this.racing;
    if (race) this.ui.showWaypoint(null);
    else if (waypoint)
      this.ui.showWaypoint({
        name: waypoint.name,
        text: `${this.ui.far(togo ?? 0)} ${byRoad ? 'by road' : 'as the crow flies'}`,
        set: true,
      });
    else this.ui.showWaypoint({ name: '', text: '', set: false });
  }

  private pickGarage(i: number | null): void {
    if (this.racing.race) return;
    this.pickedGarage = i;
    this.listRaces();
    if (i === null) this.atlas.overview();
    else {
      const { x, z } = this.racing.garages[i]!;
      const wide = 330;
      this.atlas.frame([
        { x: x - wide, z: z - wide },
        { x: x + wide, z: z + wide },
      ]);
    }
  }

  /** Where in a list of sights or workshops the way leads to, if it does. */
  private guidedIn(list: readonly Goal[]): number | null {
    const i = list.indexOf(this.racing.place!);
    return i < 0 ? null : i;
  }

  private pickPlace(i: number | null): void {
    if (this.racing.race) return;
    this.pickedPlace = i;
    this.listRaces();
    if (i === null) this.atlas.overview();
    else {
      const { x, z, r } = this.journey.sights[i]!;
      const wide = r + 260;
      this.atlas.frame([
        { x: x - wide, z: z - wide },
        { x: x + wide, z: z + wide },
      ]);
    }
  }

  // --- Other drivers ---------------------------------------------------------------------------

  private pickedDriver: Remote | null = null;

  private bindCompany(): Company {
    const company = new Company(relayAddress(), this.scene, this.ui.names);
    const { link } = company;
    link.onCompany = (name, here) => {
      if (this.mode === 'drive') this.ui.notice(here ? `${name} has joined` : `${name} has left`);
      if (this.mode === 'map' && this.tab === 'drivers') this.listRaces();
    };
    link.onHorn = (who) => {
      if (this.mode !== 'drive') return;
      const { car } = this;
      const [dx, dz] = [who.x - car.x, who.z - car.z];
      const away = Math.hypot(dx, dz);
      const volume = clamp01(1 - away / 160) ** 2;
      const pan = clamp((-dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw)) / (away + 4), -1, 1);
      if (volume > 0.01) this.sound.call({ kind: 'horn', volume, pan, size: 0.4 });
    };
    link.onRace = (what) => this.hearOfRace(what);
    link.onState = (state) => {
      if (state === 'full') this.ui.notice('The road is full. You’re driving alone for now.');
      if (state === 'outdated') this.ui.notice('There’s a newer version. Reload to meet other drivers.');
    };
    return company;
  }

  private look(): Look {
    const { name, car, paint, sticker } = this.settings;
    return { name: name || 'Driver', car, paint, sticker };
  }

  private meet(): void {
    if (this.settings.online) this.company?.join(mapOf(this.settings.spawn), this.look());
  }

  private pickDriver(i: number | null): void {
    const who = i === null ? null : this.company!.all[i];
    this.pickedDriver = who ?? null;
    this.listRaces();
    if (who) this.atlas.frame([who, this.car]);
    else this.atlas.overview();
  }

  /** Puts the car on the road just behind somebody. */
  private joinDriver(i: number): void {
    const who = this.company!.all[i];
    if (!who || this.racing.race) return;
    this.racing.guide(null, this.car);
    this.setMode('drive');
    const { world } = this;
    const { yaw } = who;
    const [x, z] = [who.x - who.cos * 9, who.z - who.sin * 9];
    // Where they have just come from there is mostly room, road or not. Otherwise the nearest road will do.
    const { y } = world.ground(x, who.y + 1, z, this.sample);
    const room = Math.abs(y - who.y) < 2 && world.dry(x, z, y) && !world.colliders.blocks(x, y + 0.6, z, 2.2);
    this.teleport = { pose: room ? { x, y: y + 1, z, yaw } : world.recover(x, z, yaw, who.y) };
    this.ui.showOffer(null);
  }

  private listDrivers(): void {
    const { company, car } = this;
    const all = company!.all;
    const { state } = company!;
    const picked = this.pickedDriver ? all.indexOf(this.pickedDriver) : -1;
    const note = !this.settings.online
      ? 'Meet other drivers is switched off in the pause menu.'
      : state === 'on'
        ? 'Nobody else is on this map just now. Send a friend the link.'
        : state === 'full'
          ? 'The road is full just now.'
          : state === 'outdated'
            ? 'Reload the page to meet other drivers.'
            : 'Looking for other drivers…';
    this.ui.listDrivers(
      all.map((w) => ({
        name: w.look.name,
        car: CARS[w.car].name,
        away: Math.hypot(w.x - car.x, w.z - car.z),
        paused: w.away,
      })),
      picked < 0 ? null : picked,
      note,
    );
  }

  /** The others as the maps show them. */
  private drivers(): { x: number; z: number; name: string }[] {
    return (this.company?.all ?? []).map((w) => ({ x: w.x, z: w.z, name: w.look.name }));
  }

  /** Once a frame, whatever is on the screen: says where the car is, and moves the others along. */
  private keepCompany(dt: number): void {
    const { company, car, world, racing } = this;
    if (!company || this.mode === 'title') return;
    company.tell(car, this.mode !== 'drive' || !!this.blown);
    company.update(dt, car);
    const { life } = this.scenery;
    const { versus } = this;
    // Against bots or the clock the others can be seen, but not run into. Against each other they can.
    if (racing.race) {
      if (versus) world.movers = company.bumpers(car).filter((w) => w.racing);
      return;
    }
    const near = company.bumpers(car);
    world.movers = near.length ? [...life.traffic.vehicles, ...near] : life.traffic.vehicles;
    life.racers = near;
  }

  // --- The map and races ---------------------------------------------------------------------

  private openMap(): void {
    const { racing, atlas, car } = this;
    if (racing.race?.phase === 'over') this.endRace();
    const { race } = racing;
    racing.picked = race ? null : racing.guided;
    this.pickedPlace = this.guidedIn(this.journey.sights);
    this.pickedGarage = this.guidedIn(racing.garages);
    this.listRaces();
    this.setMode('map');
    atlas.aim = this.input.device === 'pad';
    atlas.car = { x: car.x, z: car.z, yaw: car.yaw };
    atlas.open();
    const shown = race ? racing.tracks.indexOf(race.track) : racing.picked;
    if (this.tab !== 'races' && !race) {
      if (racing.place) atlas.frame([racing.place, car]);
    } else if (shown !== null) atlas.frame([...racing.line(shown), car]);
  }

  private pickRace(i: number | null): void {
    const { racing, atlas } = this;
    if (racing.race) return;
    racing.picked = i;
    this.listRaces();
    if (i === null) atlas.overview();
    else atlas.frame(racing.line(i));
  }

  private entry(i: number): RaceEntry {
    const { racing } = this;
    const track = racing.tracks[i]!;
    const { name, about, laps } = track.course;
    return {
      name,
      about,
      laps,
      metres: track.distance,
      best: racing.resultOf(i) ?? null,
      ghost: racing.ghostOf(i)?.time ?? null,
    };
  }

  private listRaces(): void {
    this.showWaypoint();
    const { racing, journey } = this;
    const { sights, log } = journey;
    this.ui.setTabs(this.tab, log.found.length, sights.length, this.company?.all.length ?? 0);
    if (this.tab === 'drivers' && !racing.race) {
      this.listDrivers();
      this.atlas.over = { ...racing.everything(), track: [], gates: [], spots: [], drivers: this.drivers() };
      this.atlas.touch();
      return;
    }
    if (this.tab === 'garages' && !racing.race) {
      const { garages } = racing;
      const { car, pickedGarage } = this;
      this.ui.listGarages(
        this.world.sites.workshops.map(({ name, about }, i) => ({
          name,
          about,
          away: Math.hypot(garages[i]!.x - car.x, garages[i]!.z - car.z),
        })),
        pickedGarage,
        this.guidedIn(garages),
      );
      this.atlas.over = {
        ...racing.everything(),
        track: [],
        gates: [],
        spots: [],
        garages: garages.map((g, i) => ({ x: g.x, z: g.z, on: i === pickedGarage })),
      };
      this.atlas.touch();
      return;
    }
    if (this.tab === 'places' && !racing.race) {
      const guided = this.guidedIn(sights);
      this.ui.listPlaces(
        sights.map((s) => ({ ...s, found: journey.has(s) })),
        this.pickedPlace,
        guided,
      );
      this.atlas.over = {
        ...racing.everything(),
        track: [],
        gates: [],
        spots: [],
        pins: sights.map((s, i) => ({
          x: s.x,
          z: s.z,
          found: journey.has(s),
          on: i === (this.pickedPlace ?? guided),
        })),
      };
      this.atlas.touch();
      return;
    }
    this.ui.listRaces(
      racing.tracks.map((_, i) => this.entry(i)),
      racing.picked,
      racing.guided,
      this.accompanied,
    );
    this.atlas.over = racing.everything();
    this.atlas.touch();
  }

  /** What there is to say yes to just now, and whether the first answer is a race against the clock. */
  private offer(): {
    offer: Offer;
    race: number;
    trial: boolean;
    garage?: number;
    /** What the two answers do, if it is about racing other people. */
    yes?: () => void;
    no?: () => void;
  } | null {
    if (this.teleport) return null;
    const meet = this.meetOffer();
    if (meet) return meet;
    if (this.outcome) return this.outcome;
    const { here, garages, race } = this.racing;
    const { car } = this;
    const at = race ? -1 : garages.findIndex((g) => Math.hypot(g.x - car.x, g.z - car.z) < g.r);
    if (at >= 0 && car.speed < 12) {
      const title = this.world.sites.workshops[at]!.name;
      const offer = { title, text: 'Paint, stickers, horn and tuning', action: 'Go in', other: null };
      return { offer, race: 0, trial: false, garage: at };
    }
    if (here === null) return null;
    const e = this.entry(here);
    if (this.accompanied) {
      const offer = { title: e.name, text: this.ui.raceOffer(e), action: 'Race drivers', other: 'Race bots' };
      return {
        offer,
        race: here,
        trial: false,
        yes: () => this.askToRace(here),
        no: () => this.lineUp(here),
      };
    }
    const other = e.ghost ? 'Beat your ghost' : 'Race the clock';
    const offer = { title: e.name, text: this.ui.raceOffer(e), action: 'Race', other };
    return { offer, race: here, trial: false };
  }

  private acceptOffer(second: boolean): void {
    const o = this.offer();
    if (!o) return;
    if (o.yes) {
      if (second ? o.offer.other : o.offer.action) this.outcome = null;
      if (second) o.no?.();
      else if (o.offer.action) o.yes();
      return;
    }
    this.outcome = null;
    if (o.garage !== undefined) {
      if (!second) this.goInto(o.garage);
      return;
    }
    this.lineUp(o.race, o.trial !== second);
  }

  /** To the start of a race against the cars that belong to the game, or against the clock. */
  private lineUp(i: number, trial = false): void {
    this.teleport = { pose: this.racing.startPose(i), then: () => this.startRace(i, trial) };
  }

  // --- Races between people --------------------------------------------------------------------

  /** The race against other people that is on, from the line-up until the car has left the finish. */
  private versus: Versus | null = null;
  /** Invitations that have been turned down. */
  private readonly declined = new Set<string>();
  /** When the race clock was last moved on. It goes on in menus, as it does for everybody else. */
  private clocked = 0;

  /** Whether there is anybody to race. */
  private get accompanied(): boolean {
    return this.company?.state === 'on' && this.company.all.length > 0;
  }

  private nameOf(id: number): string {
    return this.company?.link.others.get(id)?.look.name ?? 'Driver';
  }

  private askToRace(i: number): void {
    this.outcome = null;
    this.company?.link.race({ t: 'meet', race: this.racing.tracks[i]!.course.id });
  }

  /** The card about a race that is being got together. */
  private meetOffer(): ReturnType<Game['offer']> {
    const link = this.company?.link;
    if (!link || link.state !== 'on' || (this.racing.race && this.racing.race.phase !== 'over')) return null;
    const numberOf = (race: string): number => this.racing.tracks.findIndex((t) => t.course.id === race);
    const quit = (): void => link.race({ t: 'quit' });
    const mine = link.meets.find((m) => m.ids.includes(link.id));
    if (mine) {
      const race = numberOf(mine.race);
      const { name } = this.entry(race);
      const names = mine.ids.filter((id) => id !== link.id).map((id) => this.nameOf(id));
      const host = mine.ids[0] === link.id;
      const text = !names.length
        ? 'Everybody on this map has been asked. Waiting for somebody to join.'
        : host
          ? `${names.join(', ')} ${names.length > 1 ? 'are' : 'is'} in`
          : `${mine.ids.length} drivers in. ${names[0]} starts it.`;
      return {
        offer: {
          title: name,
          text,
          action: host && names.length ? 'Start' : null,
          other: host ? 'Call it off' : 'Leave',
        },
        race,
        trial: false,
        yes: () => link.race({ t: 'start' }),
        no: quit,
      };
    }
    // Goes before the result of the last race: that is in the list of names too.
    const asked = link.meets.find(
      (m) => m.ids.length < MOST_RACING && !this.declined.has(`${m.race} ${m.ids[0]}`),
    );
    if (!asked) return null;
    const race = numberOf(asked.race);
    const e = this.entry(race);
    return {
      offer: {
        title: `${this.nameOf(asked.ids[0]!)} wants to race`,
        text: `${e.name}, ${this.ui.raceOffer(e)}`,
        action: 'Join',
        other: 'Not now',
      },
      race,
      trial: false,
      yes: () => this.askToRace(race),
      no: () => this.declined.add(`${asked.race} ${asked.ids[0]}`),
    };
  }

  /** Something has been said about a race. */
  private hearOfRace(what: RaceNews): void {
    const { versus } = this;
    if (what.t === 'meets') {
      // Whoever asks again means it.
      const open = new Set(what.meets.map((m) => `${m.race} ${m.ids[0]}`));
      for (const key of this.declined) if (!open.has(key)) this.declined.delete(key);
      const last = what.meets.at(-1);
      const news = last?.ids.length === 1 && last.ids[0] !== this.company!.link.id;
      if (news && this.mode === 'drive' && !this.racing.race) this.sound.chime([3, 10]);
    } else if (what.t === 'grid') this.toGrid(what.race, what.ids);
    else if (!versus) return;
    else if (what.t === 'go') {
      versus.since = performance.now();
      this.driveOff();
    } else {
      const foe = versus.foe(what.id);
      if (!foe) return;
      if (what.t === 'gate') foe.next = what.n;
      else if (what.t === 'done') foe.time = what.time;
      else {
        foe.out = true;
        if (this.mode === 'drive') this.ui.notice(`${foe.name} left the race`);
      }
      if (this.outcome && this.racing.race?.result) this.outcome.offer = this.verdict();
    }
  }

  private toGrid(id: string, ids: readonly number[]): void {
    const { racing, company } = this;
    const i = racing.tracks.findIndex((t) => t.course.id === id);
    const free = ['drive', 'pause', 'map', 'photo'].includes(this.mode);
    if (i < 0 || !free) return company!.link.race({ t: 'quit' });
    this.endRace();
    racing.guide(null, this.car);
    const versus = new Versus(id, ids, company!.link.id, (n) => this.nameOf(n));
    this.versus = versus;
    if (this.mode !== 'drive') this.setMode('drive');
    this.ui.showOffer(null);
    const { s, lat } = racing.tracks[i]!.slot(versus.slot, ids.length);
    this.teleport = {
      pose: racing.tracks[i]!.pose(s, lat),
      then: () => {
        if (this.versus !== versus) return;
        this.startRace(i, false);
        company!.link.race({ t: 'ready' });
        // Those who took their time find the others gone already.
        if (versus.since !== null) this.driveOff();
        else this.ui.hint('Waiting for the others to line up', 3);
      },
    };
  }

  /** Everybody is there. */
  private driveOff(): void {
    const { race } = this.racing;
    if (!race?.held || !this.versus) return;
    race.held = false;
    this.clocked = this.versus.since!;
    this.ui.hint('', 0);
    this.ui.showCount('3');
    this.sound.beep(false);
  }

  /** Once a frame: how far everybody has got. */
  private keepUp(): void {
    const { versus, company } = this;
    const { race } = this.racing;
    if (!versus || !race) return;
    company!.enter(versus.ids);
    for (const foe of versus.foes) {
      const who = company!.link.others.get(foe.id);
      if (!who) foe.out = true;
      else if (who.placed && !race.held) foe.follow(race.track, who.x, who.z);
    }
    this.ui.showStandings(versus.standings(race, this.look().name), race.phase === 'over');
  }

  /** What is said at the finish of a race against other people. */
  private verdict(): Offer {
    const race = this.racing.race!;
    const time = race.result!.time;
    const { place } = race;
    const still = this.versus!.foes.filter((f) => f.time === null && !f.out).length;
    return {
      title: place === 1 ? 'You won' : `${ORDINALS[place - 1]!} of ${race.size}`,
      text: `${race.track.course.name}: ${clockText(time)}${still ? `, ${still} still driving` : ''}`,
      action: 'Race again',
      other: null,
    };
  }

  private startRace(i: number, trial: boolean): void {
    const { versus } = this;
    this.endRace(!!versus);
    const { racing, car, world, settings, scenery } = this;
    scenery.life.closeRoads(true);
    // Everybody races over the same ground.
    world.works.store(true);
    this.built.sync();
    const against = versus && { foes: versus.foes, slot: versus.slot, of: versus.ids.length };
    // Made-up numbers are left in the workshop when others race too.
    if (versus) this.fit();
    const rivals = trial || versus ? 0 : TIERS[this.governor.tier].rivals;
    const race = racing.begin(i, car, settings.car, world, rivals, against);
    world.movers = race.movers;
    this.placeCar(race.grid);
    this.effects.skids.lift();
    const paints = PLAIN.filter((p) => p.id !== settings.paint);
    this.field = race.rivals.map((rival, k) => {
      rival.car.crash = settings.carDamage;
      const model = this.modelOf(rival.id);
      model.setPaint(paints[k % paints.length]!.hex);
      model.setSticker('none');
      this.scene.add(model.root);
      return { rival, model, owed: nothingOwed() };
    });
    this.gap = null;
    if (racing.haunt) this.summon(racing.haunt.ghost.car);
    scenery.life.racers = race.rivals.map((r) => r.car);
    this.ui.setRacing(race.track.course.name);
    if (race.held) return;
    this.ui.showCount('3');
    this.sound.beep(false);
  }

  private summon(id: CarId): void {
    if (this.ghost?.id !== id) {
      this.ghost = new CarModel(id);
      this.ghost.haunt();
    }
    this.ghost.fade(0);
    this.scene.add(this.ghost.root);
  }

  /** Moves the ghost to where the car was at this moment of its best run. */
  private haunt(): void {
    const { racing, ghost, car } = this;
    racing.follow(car);
    if (!ghost || !racing.haunt || !racing.race) return;
    const { shade: s } = racing;
    const { clock, phase } = racing.race;
    ghost.setPose(s.x, s.y, s.z, s.yaw, s.pitch, s.roll);
    this.rolled += (Math.hypot(s.x - this.shadeAt.x, s.z - this.shadeAt.z) / 0.32) % (Math.PI * 2);
    Object.assign(this.shadeAt, { x: s.x, z: s.z });
    for (let i = 0; i < 4; i++) ghost.setWheel(i, 0, this.rolled, 0);
    // Out of the way when it is right on top of the car, and gone once it is home.
    const eye = this.rig.camera.position;
    const clear = Math.min(
      smoothstep(2.4, 7, Math.hypot(s.x - car.x, s.z - car.z)),
      smoothstep(3, 8, Math.hypot(s.x - eye.x, s.z - eye.z)),
    );
    const left = racing.haunt.ghost.time + 1.5 - clock;
    ghost.fade(phase === 'count' ? 0 : clear * clamp01(left));
  }

  private rolled = 0;
  private readonly shadeAt = { x: 0, z: 0 };

  /** Sends everybody home and gives the roads back. `on` if a race against other people is about to begin. */
  private endRace(on = false): void {
    this.outcome = null;
    if (this.versus && !on) {
      if (this.racing.race?.phase !== 'over') this.company?.link.race({ t: 'quit' });
      this.versus = null;
      this.company?.enter([]);
      this.fit();
    }
    if (!this.racing.race) return;
    this.racing.end();
    if (this.ghost) this.scene.remove(this.ghost.root);
    this.ui.setRacing(null);
    for (const f of this.field) {
      this.scene.remove(f.model.root);
      f.model.mend();
    }
    this.field = [];
    const { life } = this.scenery;
    life.racers = [];
    life.closeRoads(false);
    this.world.movers = life.traffic.vehicles;
    this.world.works.store(false);
    this.built.sync();
  }

  private updateRace(dt: number): void {
    const { racing, ui, sound } = this;
    const reached = racing.update(dt, this.car);
    if (reached === 'arrived') ui.hint('This is the start', 2.5);
    if (reached === 'marked') {
      ui.hint('You’re there', 2.5);
      sound.chime([3, 10]);
    }
    ui.showAdvice(this.teleport ? null : racing.advice(this.car));
    if (this.outcome && (this.outcome.left -= dt) <= 0) this.outcome = null;
    const { race } = racing;
    // The clock of a race against others does not wait for anybody.
    if (race && (!this.teleport || this.versus)) {
      const now = performance.now();
      race.update(this.versus ? (now - this.clocked) / 1000 : dt);
      this.clocked = now;
      this.keepUp();
      this.haunt();
      for (const e of race.take()) {
        if (e === 'count') {
          ui.showCount(String(Math.ceil(race.clock)));
          sound.beep(false);
        } else if (e === 'go') {
          ui.showCount('Go');
          sound.beep(true);
        } else if (e === 'gate') this.passGate();
        else if (e === 'finish') this.finishRace();
        else if (e === 'wrong') ui.hint('You’re going the wrong way', 2.5);
        else ui.hint(`You missed a checkpoint. ${this.backAgain}`, 4);
      }
      // Once the winner has driven off, so do the others.
      if (race.phase === 'over') {
        const end = race.track.gates.at(-1)!;
        if (Math.hypot(end.x - this.car.x, end.z - this.car.z) > 190) this.endRace();
      }
    }
    const on = racing.race;
    ui.showRace(
      on && on.phase !== 'over'
        ? {
            title: on.trial ? (this.gap ?? 'Time trial') : null,
            place: on.place,
            of: on.size,
            time: on.phase === 'count' ? 0 : on.clock,
            gate: on.next,
            gates: on.track.gates.length,
            lap: on.lap,
            laps: on.track.course.laps,
          }
        : null,
    );
    ui.showOffer(this.offer()?.offer ?? null);
  }

  private passGate(): void {
    if (this.versus) this.company?.link.race({ t: 'gate', n: this.racing.race!.next });
    const behind = this.racing.split();
    if (behind === null) return this.sound.chime([3, 10]);
    // Up if the ghost is behind, down if it is ahead.
    this.sound.chime(behind <= 0 ? [3, 10] : [3, -2]);
    this.gap = `${Math.abs(behind).toFixed(1)} s ${behind <= 0 ? 'ahead' : 'behind'}`;
  }

  /** How to be put back on the road with whatever is in the driver's hands. */
  private get backAgain(): string {
    const { device } = this.input;
    if (device === 'touch') return 'Pause, then Put car back on the road.';
    return `${device === 'pad' ? LABELS.x : 'R'} puts you back.`;
  }

  private finishRace(): void {
    const { racing } = this;
    const race = racing.race!;
    const { time, place } = race.result!;
    this.cruise.off();
    // Made-up numbers make for made-up records.
    const fair = !!this.versus || !madeUp(this.settings, this.settings.car);
    const { beaten, before } = fair ? racing.keep(this.settings.car) : { beaten: false, before: null };
    if (race.trial) return this.finishTrial(time, beaten, before, fair);
    const { best, time: record } = fair ? racing.record(race.result!) : { best: false, time };
    this.sound.chime(place === 1 ? [3, 7, 10, 15] : place === 2 ? [3, 7, 10] : [3, 5]);
    this.ui.showCount(ORDINALS[place - 1]!);
    if (this.versus) {
      this.company?.link.race({ t: 'done', time });
      const again = racing.tracks.indexOf(race.track);
      this.outcome = {
        offer: this.verdict(),
        race: again,
        trial: false,
        left: 40,
        yes: () => this.askToRace(again),
      };
      if (place === 1) this.cheer();
      return;
    }
    const title = place === 1 ? 'You won' : `${ORDINALS[place - 1]!} of ${race.rivals.length + 1}`;
    const note = !fair ? 'on made-up numbers' : best ? 'your best time yet' : `best ${clockText(record)}`;
    this.outcome = {
      offer: {
        title,
        text: `${race.track.course.name}: ${clockText(time)}, ${note}`,
        action: 'Race again',
        other: 'Beat your ghost',
      },
      race: racing.tracks.indexOf(race.track),
      trial: false,
      left: 20,
    };
    this.cheer();
  }

  private finishTrial(time: number, beaten: boolean, before: number | null, fair: boolean): void {
    const { racing } = this;
    const { track } = racing.race!;
    this.sound.chime(beaten ? [3, 7, 10, 15] : [3, 5]);
    this.ui.showCount(clockText(time));
    const by = before === null ? 0 : Math.abs(time - before).toFixed(1);
    const [title, note] = !fair
      ? ['Finished', 'on made-up numbers']
      : before === null
        ? ['A time to beat', 'your ghost will be waiting']
        : beaten
          ? ['You beat your ghost', `${by} s faster`]
          : ['Your ghost was faster', `by ${by} s`];
    this.outcome = {
      offer: {
        title,
        text: `${track.course.name}: ${clockText(time)}, ${note}`,
        action: 'Try again',
        other: 'Race others',
      },
      race: racing.tracks.indexOf(track),
      trial: true,
      left: 20,
    };
    if (beaten) this.cheer();
  }

  private cheer(): void {
    const { car } = this;
    this.effects.burst(car.x, car.y + 1.5, car.z, car.vx, car.vz, PALETTE.poppy, 16);
    this.effects.burst(car.x, car.y + 1.5, car.z, car.vx, car.vz, PALETTE.wheat, 16);
  }

  /** One km/h or mph in m/s. */
  private get unit(): number {
    return this.settings.units === 'kmh' ? 1 / 3.6 : 1 / 2.23694;
  }

  private setCruise(): void {
    const { car, cruise } = this;
    if (cruise.target === null && (car.reversing || car.forward < -0.5)) {
      this.ui.hint('Cruise control only works going forwards', 2);
      return;
    }
    cruise.toggle(car.forward, this.unit);
    if (cruise.target === null) this.ui.hint('Cruise off', 1.2);
    else {
      const { device } = this.input;
      const how =
        device === 'keys' ? 'Q and E change it.' : device === 'pad' ? 'D-pad left and right change it.' : '';
      this.ui.hint(`Cruise on. ${how} Gas or brake turns it off.`, 3.4);
    }
  }

  private cycleView(): void {
    this.rig.view = VIEWS[(VIEWS.indexOf(this.rig.view) + 1) % VIEWS.length]!;
    this.rig.snap(this.target);
  }

  // --- Settings and sizing -------------------------------------------------------------------

  private appliedQuality: string | null = null;

  private applySettings(): void {
    const s = this.settings;
    if (this.appliedQuality !== null && this.appliedQuality !== s.quality) {
      this.governor = this.createGovernor();
    }
    if (this.appliedQuality !== s.quality) this.applyTier();
    this.appliedQuality = s.quality;
    if (this.model.id !== s.car) {
      this.model = this.take(s.car);
      const { x, y, z, yaw } = this.car;
      this.placeCar({ x, y: y + 1, z, yaw });
      if (this.mode === 'title') {
        this.frameTitle();
        if (!s.calm) this.rig.orbit.yaw += this.swing = 1.1;
      }
    }
    this.fit();
    const { hex, metal } = PAINTS.find((p) => p.id === s.paint)!;
    this.model.setPaint(hex, metal);
    this.model.setSticker(s.sticker);
    this.rig.calm = s.calm;
    this.input.vibration = s.vibration;
    this.world.smash = s.sceneryDamage ? (c, vx, vz) => this.broke(c, vx, vz) : null;
    if (!s.sceneryDamage) this.wreckage.restore();
    this.car.crash = s.carDamage;
    this.car.drifty = s.drift;
    this.scenery.life.traffic.setCrash(s.carDamage);
    for (const { rival, model } of this.field) {
      rival.car.crash = s.carDamage;
      if (!s.carDamage) model.mend();
    }
    if (!s.carDamage) {
      this.mend();
      if (this.car.tumbling) this.recover();
    }
    this.atmosphere.calm = s.calm;
    this.atmosphere.set(s.time, s.weather);
    this.sound.setLevel(s.muted ? 0 : s.volume);
    this.sound.tuneLive(s.onAir ? liveStation(s.live).url : null, s.music);
    this.scenery.life.setTraffic(s.traffic, this.car);
    if (!s.online) this.company?.leave();
    else if (this.company && this.company.state !== 'off') this.company.link.dress(this.look());
    this.applySteering();
    this.ui.refresh();
    saveSettings(s);
    if (this.mode === 'title') {
      const pose = this.world.spawn(s.spawn);
      if (Math.hypot(pose.x - this.car.x, pose.z - this.car.z) > 5) {
        this.placeCar(pose);
        this.frameTitle();
      }
    }
  }

  private modelOf(id: CarId): CarModel {
    let model = this.models.get(id);
    if (!model) {
      model = new CarModel(id);
      this.models.set(id, model);
    }
    return model;
  }

  /** Puts the parts on that have been chosen for the car. */
  private fit(): void {
    const { car: id, tuning } = this.settings;
    this.car.spec = this.versus ? tuned(id, tuning[id]) : specOf(this.settings, id);
    this.cruise.most = this.car.spec.topSpeed;
    this.model.setLift(lift(id, tuning[id]));
  }

  /** Gets into one of the cars. Those driven before are kept, so going back to them is instant. */
  private take(id: CarId): CarModel {
    // The one left behind may yet be driven by somebody else.
    if (this.model) this.mend();
    const model = this.modelOf(id);
    model.setDetail(true);
    if (this.model) this.scene.remove(this.model.root);
    this.scene.add(model.root);
    const { spec, voice } = CARS[id];
    const { eye, chase } = DESIGNS[id];
    this.car.spec = spec;
    this.cruise.most = spec.topSpeed;
    this.sound.setVoice(voice);
    this.rig.size = chase;
    this.rig.eye.x = eye[0];
    this.rig.eye.y = eye[1] - spec.ride;
    this.glow = glowOf(id);
    return model;
  }

  private applyTier(): void {
    const t = TIERS[this.governor.tier];
    // Two stretches of them lie side by side in one picture, which not every graphics card takes that wide.
    this.sun.setMapSize(Math.min(t.shadowSize, this.renderer.capabilities.maxTextureSize / 2));
    this.probe.set(t.mirror);
    this.sun.setReach(t.shadowDistance, t.cascades, this.rig.camera.near);
    const { terrain, roads, buildings, towers, suburbs, signals } = this.scenery;
    const { foliage, cover, street, country, birds, life } = this.scenery;
    terrain.coarseFrom = t.land;
    roads.set(t.reach * 1.6, t.reach, t.simple * 1.5, t.shadowDistance);
    HORIZON.value = t.horizon;
    foliage.setDistances(t.trees, t.forest, t.treeShadows);
    buildings.setDistances(
      t.windowDistance,
      t.reach,
      t.simple,
      t.cascades === 1 ? t.shadowDistance : t.smallShadows,
    );
    towers.setDistances(t.propDistance, t.reach, t.simple, t.shadowDistance, t.smallShadows);
    suburbs.setDistances(
      t.windowDistance,
      t.reach,
      t.simple,
      t.cascades === 1 ? t.shadowDistance : t.smallShadows,
    );
    signals.setDistances(Math.max(90, t.reach), t.smallShadows);
    street.setDistances(t.propDistance, t.reach, t.simple, t.smallShadows);
    country.setDistances(t.propDistance, t.reach, t.simple, t.smallShadows);
    birds.group.traverse((o) => (o.castShadow = t.cascades === 2));
    life.setDistances(t.traffic, t.vehicleDistance, t.reach);
    this.props.reach = t.reach * 0.7;
    cover.setDensity(t.plants, t.plantSpread);
    this.region.setTier?.(t);
    this.precipitation.most = t.drops;
    this.drift.share = t.drift;
    this.pipeline.configure({ samples: t.samples, bloom: t.bloom, lens: t.lens, shade: t.shade });
    this.resize();
  }

  private resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const { maxPixelRatio: cap, bloom, lens } = TIERS[this.governor.tier];
    // In a single pass there is nothing to gain from a canvas finer than the scene.
    const native = Math.min(window.devicePixelRatio || 1, bloom || lens ? 2 : cap);
    this.renderer.setPixelRatio(native);
    this.renderer.setSize(w, h, false);
    const scale = (Math.min(native, cap) / native) * this.governor.scale;
    this.pipeline.resize(Math.round(w * native), Math.round(h * native), scale);
    this.rig.camera.aspect = w / Math.max(1, h);
    this.rig.camera.updateProjectionMatrix();
    if (this.mode === 'title') this.composeTitle();
    if (this.mode === 'garage') this.composeGarage();
  }

  private bindWindow(): void {
    new ResizeObserver(() => this.resize()).observe(this.canvas);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'drive') this.setMode('pause');
      if (document.hidden) this.sound.silence();
      this.last = performance.now();
    });
    // A controller alone may not be allowed to start the sound. The first tap or key then does.
    for (const type of ['pointerdown', 'keydown']) {
      window.addEventListener(type, () => {
        if (this.sound.asleep) this.sound.start();
        this.sound.live.nudge();
      });
    }
    this.sound.onLive = (state) => this.showLive(state);
    window.addEventListener('gamepadconnected', () => this.ui.notice('Controller connected'));
    window.addEventListener('gamepaddisconnected', (e) => {
      this.ui.notice('Controller disconnected');
      // Don't let the car run on without its driver.
      if (e.gamepad.id === this.input.pad.id && this.input.device === 'pad' && this.mode === 'drive') {
        this.setMode('pause');
      }
    });
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.running = false;
      this.renderer.setAnimationLoop(null);
      this.sound.silence();
      Ui.fail(
        'The graphics card took a break',
        'Your browser reclaimed the graphics memory. Your settings are saved, so trying again is quick.',
      );
    });
  }

  /** Looking around with the mouse while driving, with any of its buttons held. */
  private bindLook(): void {
    const { canvas, rig } = this;
    let id = -1;
    const last = { x: 0, y: 0 };
    canvas.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'drive' || e.pointerType === 'touch') return;
      canvas.setPointerCapture(e.pointerId);
      id = e.pointerId;
      Object.assign(last, { x: e.clientX, y: e.clientY });
      rig.hold(true);
      canvas.style.cursor = 'grabbing';
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id || this.mode !== 'drive') return;
      const d = stage.local(e.clientX - last.x, e.clientY - last.y);
      Object.assign(last, { x: e.clientX, y: e.clientY });
      rig.turn(d.x * 0.0052, d.y * 0.0042);
    });
    const drop = (e: PointerEvent): void => {
      if (e.pointerId !== id) return;
      id = -1;
      rig.hold(false);
      if (this.mode === 'drive') canvas.style.cursor = 'grab';
    };
    canvas.addEventListener('pointerup', drop);
    canvas.addEventListener('pointercancel', drop);
    canvas.addEventListener('contextmenu', (e) => {
      if (this.mode === 'drive') e.preventDefault();
    });
  }

  /** Drag, wheel and pinch for the photo camera. */
  private bindOrbit(): void {
    const pointers = new Map<number, { x: number; y: number }>();
    const o = this.rig.orbit;
    const spread = (): number => {
      const [a, b] = [...pointers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const zoom = (f: number): void => {
      o.distance = clamp(o.distance * f, 2.6, 26);
    };
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'photo') return;
      this.canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.canvas.style.cursor = 'grabbing';
    });
    this.canvas.addEventListener('pointermove', (e) => {
      const p = pointers.get(e.pointerId);
      if (!p || this.mode !== 'photo') return;
      const was = spread();
      if (pointers.size === 1) {
        const d = stage.local(e.clientX - p.x, e.clientY - p.y);
        o.yaw += d.x * 0.0052;
        o.pitch = clamp(o.pitch + d.y * 0.0042, -0.04, 1.35);
      }
      p.x = e.clientX;
      p.y = e.clientY;
      const now = spread();
      if (was > 0 && now > 0) zoom(was / now);
    });
    const drop = (e: PointerEvent): void => {
      pointers.delete(e.pointerId);
      if (this.mode === 'photo') this.canvas.style.cursor = 'grab';
    };
    this.canvas.addEventListener('pointerup', drop);
    this.canvas.addEventListener('pointercancel', drop);
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.mode !== 'photo') return;
        e.preventDefault();
        zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0014));
      },
      { passive: false },
    );
  }

  private savePhoto(): void {
    // Draw and read back in the same task, before the browser clears the buffer.
    this.draw(0);
    this.canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'cruisetta.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }, 'image/png');
  }

  private sharePhoto(): void {
    this.draw(0);
    signed(this.canvas).toBlob(
      (blob) => {
        if (!blob) return;
        void share(blob).then(
          (done) => done || this.ui.notice('Sharing didn’t work. Save the photo instead.'),
        );
      },
      'image/jpeg',
      0.92,
    );
  }

  // --- Simulation ----------------------------------------------------------------------------

  private remember(): void {
    const { car, before } = this;
    before.x = car.x;
    before.y = car.y;
    before.z = car.z;
    before.yaw = car.yaw;
    before.pitch = car.pitch;
    before.roll = car.roll;
  }

  private placeCar(pose: Pose): void {
    const afar = Math.hypot(pose.x - this.before.x, pose.z - this.before.z) > 120;
    this.car.place(pose, this.world);
    this.company?.part();
    this.stunts.reset();
    this.mend();
    this.remember();
    this.scenery.life.arrive(this.car, afar);
    this.accumulator = 0;
    this.cruise.off();
    this.effects.skids.lift();
    this.updateTarget(1);
    this.rig.snap(this.target);
  }

  /** Beats out the dents and gets the engine going again. */
  private mend(): void {
    this.blown = 0;
    this.car.wear = 0;
    this.model.mend();
  }

  /** What a knock of so many metres a second does to the car, if that is wanted. */
  private batter(hit: number): void {
    const { car } = this;
    if (!this.settings.carDamage || hit < 2.5) return;
    const news = this.blown ? null : car.suffer(hit);
    const k = clamp01((hit - 2.5) / 20);
    this.model.dent(car.knock, k);
    if (news === 'gone') this.explode();
    else if (news === 'burning')
      this.ui.hint('It’s on fire! Put it back on the road: another bad knock will blow it up.', 5);
    else if (news) this.ui.hint('The engine is struggling. Put the car back on the road to mend it.', 5);
  }

  /** The end of this car. There is another one in a moment. */
  private explode(): void {
    if (this.teleport) return;
    const { car } = this;
    this.blown = RESTART;
    this.cruise.off();
    this.effects.explode(car.x, car.y, car.z);
    this.model.scorch(true);
    car.blast(Math.random() < 0.5 ? -1 : 1);
    this.sound.boom();
    this.rig.kick(1);
    this.input.rumble(1, 500);
    this.ui.hint('That was too much for it. Here comes another.', RESTART);
  }

  /** Lets it burn for as long as it takes to have a look at it. */
  private burn(dt: number): void {
    if (!this.blown || this.teleport) return;
    this.blown = Math.max(0.001, this.blown - dt);
    if (this.blown < 0.01) this.recover();
  }

  /** Smoke from under the bonnets of cars that have taken a beating. */
  private fume(dt: number): void {
    const { car } = this;
    const bad = smoothstep(0.35, 1, car.wear);
    if (bad) {
      this.fumes += dt * (3 + 16 * bad);
      for (; this.fumes >= 1; this.fumes--) this.puff(car, 1.4, car.y + 0.55, bad);
    }
    if (car.wear >= BURNING && Math.random() < dt * 30) this.flame();
    for (const v of this.scenery.life.traffic.vehicles) {
      if (v.harm < WRECKED || Math.hypot(v.x - car.x, v.z - car.z) > 110) continue;
      if (Math.random() < dt * 14 * v.harm) this.puff(v, v.hx * 0.75, (v.y0 + v.y1) / 2, 0.7 * v.harm);
    }
  }

  /** Licks out from under the bonnet, or from all over once it has blown up. */
  private flame(): void {
    const { car } = this;
    const along = this.blown ? Math.random() * 3 - 1.5 : 0.9 + Math.random() * 0.8;
    const side = (Math.random() - 0.5) * 1.1;
    const [c, s] = [Math.cos(car.yaw), Math.sin(car.yaw)];
    this.effects.puffs.emit(
      car.x + c * along - s * side,
      car.y + 0.4,
      car.z + s * along + c * side,
      car.vx * 0.8,
      1.4 + Math.random() * 1.4,
      car.vz * 0.8,
      Math.random() < 0.6 ? PALETTE.flame : PALETTE.ember,
      0.85,
      0.22 + Math.random() * 0.25,
      0.3 + Math.random() * 0.35,
    );
  }

  private puff(car: Driver, ahead: number, y: number, bad: number): void {
    const { effects } = this;
    const c = Math.cos(car.yaw);
    const s = Math.sin(car.yaw);
    const side = (Math.random() - 0.5) * 0.9;
    effects.puffs.emit(
      car.x + c * ahead - s * side,
      y,
      car.z + s * ahead + c * side,
      car.vx * 0.5 + (Math.random() - 0.5) * 0.6,
      1 + Math.random() * 0.9,
      car.vz * 0.5 + (Math.random() - 0.5) * 0.6,
      this.tone.copy(PALETTE.smoke).multiplyScalar(lerp(0.75, 0.2, bad)),
      0.22 + 0.3 * bad,
      0.4 + Math.random() * 0.4,
      0.9 + Math.random() * 0.7,
    );
  }

  /** Broken glass, flakes of paint and sparks. */
  private shatter(x: number, y: number, z: number, vx: number, vz: number, hit: number, paint: Color): void {
    const k = clamp01((hit - 4) / 20);
    this.effects.burst(x, y, z, vx * 0.5, vz * 0.5, PALETTE.spark, Math.round(4 + k * 14));
    if (hit < 7) return;
    this.effects.burst(x, y + 0.3, z, vx * 0.5, vz * 0.5, PALETTE.glass, Math.round(8 + k * 30));
    this.effects.burst(x, y, z, vx * 0.5, vz * 0.5, paint, Math.round(3 + k * 12));
  }

  /** What the crashes of others look and sound like from here. */
  private witness(): void {
    const { car, settings } = this;
    const { crashes } = this.scenery.life.traffic;
    for (const e of crashes) {
      const near = clamp01(1 - Math.hypot(e.x - car.x, e.z - car.z) / 110);
      if (!near) continue;
      const k = clamp01(e.strength / 18);
      this.sound.hit((0.15 + 0.85 * k) * near ** 1.5, 0.25);
      if (e.strength > 4) this.shatter(e.x, e.y + 0.6, e.z, 0, 0, e.strength, this.tone.setHex(e.color));
    }
    crashes.length = 0;
    for (const { rival, model } of this.field) {
      const { hit, knock, car: c } = rival;
      rival.hit = 0;
      if (!settings.carDamage || hit < 2.5) continue;
      model.dent(knock, clamp01((hit - 2.5) / 20));
      const near = clamp01(1 - Math.hypot(c.x - car.x, c.z - car.z) / 110);
      if (near) this.sound.hit((0.15 + 0.85 * clamp01(hit / 18)) * near ** 1.5, 0.2);
      if (near && hit > 4) this.shatter(c.x, c.y + 0.3, c.z, c.vx, c.vz, hit, PALETTE.spark);
    }
  }

  /** Something has given way to the car, or to one that has been sent flying. */
  private broke(c: Collider, vx: number, vz: number): void {
    const { kind } = c.thing!;
    const [color, count, bright] = DEBRIS[kind];
    const k = clamp01(Math.hypot(vx, vz) / 30);
    this.wreckage.smash(c, vx, vz);
    this.effects.burst(c.x, this.car.y + 0.4, c.z, vx, vz, PALETTE[color], count);
    if (kind === 'tree') this.effects.burst(c.x, this.car.y + 0.2, c.z, vx, vz, PALETTE.splinter, 16);
    const near = clamp01(1.05 - Math.hypot(c.x - this.car.x, c.z - this.car.z) / 90);
    this.sound.hit((0.35 + k * 0.6) * near, bright);
    if (near < 0.95) return;
    this.rig.kick(0.15 + k * 0.3);
    this.input.rumble(0.3 + 0.5 * k, 130);
  }

  /** Fades out, moves the car to the nearest road, fades back in. */
  private recover(): void {
    if (this.teleport) return;
    const { x, y, z, yaw } = this.car;
    const { race } = this.racing;
    if (race?.phase === 'count') return;
    this.teleport = { pose: race?.phase === 'run' ? race.recover() : this.world.recover(x, z, yaw, y) };
  }

  private updateTeleport(dt: number): void {
    const p = this.pipeline;
    if (!this.teleport) {
      p.fade = Math.max(0, p.fade - dt * 4);
      return;
    }
    p.fade = Math.min(1, p.fade + dt * 5);
    if (p.fade >= 1) {
      const { pose, then } = this.teleport;
      // Out there nothing may be standing yet, so it stays dark until it is.
      if (!this.region.ready(pose.x, pose.z)) return;
      this.placeCar(pose);
      this.teleport = null;
      then?.();
    }
  }

  private simulate(dt: number): void {
    const { car, world, input } = this;
    if (this.tilting) input.tilt = tiltToSteer(this.tilt.lean, this.settings.tiltResponse);
    input.update(dt);
    this.cruise.adjust(input.cruise, this.unit, dt);
    const { race } = this.racing;
    const waiting = race?.phase === 'count';
    // A copy, or the cruise control would later take its own gas for the driver's.
    const pedals = { ...input.state };
    if (waiting) {
      this.cruise.off();
      Object.assign(pedals, { throttle: 0, brake: 0, handbrake: true });
    }
    // Nobody is driving a burnt-out car.
    if (this.blown) Object.assign(pedals, { throttle: 0, brake: 0, steer: 0, handbrake: true });
    if (this.cruise.drive(pedals, car.forward, dt)) this.ui.hint('Cruise off', 1.2);
    // Everybody has weather of their own, so among people it is always dry underfoot.
    car.traction = this.enclosed > 1 || this.versus ? 1 : this.atmosphere.now.grip;
    this.accumulator = Math.min(this.accumulator + dt, 0.1);
    while (this.accumulator >= FIXED_DT) {
      this.remember();
      car.step(pedals, world);
      const thrown = car.donut > 0.1 || !car.grounded || Math.abs(car.driftAngle) > 0.35;
      this.blinkers.update(FIXED_DT, car.steerAngle, car.speed, thrown);
      race?.step(this.atmosphere.now.grip);
      if (world.works.through(this.before, car)) this.stunts.hoop();
      this.followLeap();
      this.accumulator -= FIXED_DT;
    }
    this.updateRace(dt);
    for (const { rival } of this.field) {
      const { x, z } = rival.car;
      if (Math.hypot(x - car.x, z - car.z) < 120) this.props.collide(rival.car, () => undefined);
    }
    this.props.collide(car, (kind, x, y, z, speed) => {
      const k = clamp01(speed / 18);
      this.sound.hit(0.25 + k * 0.5, kind === 'cone' || kind === 'bollard' ? 0.55 : 1);
      this.rig.kick(0.1 + k * 0.16);
      this.input.rumble(0.3 * k, 90);
      if (kind === 'crate' || kind === 'barrel') {
        this.effects.burst(x, y + 0.3, z, car.vx, car.vz, PALETTE.splinter, 14);
      } else if (kind === 'pot') {
        this.effects.burst(x, y + 0.3, z, car.vx, car.vz, PALETTE.poppy, 12);
        this.effects.burst(x, y + 0.2, z, car.vx, car.vz, PALETTE.grass, 8);
      }
    });
    this.props.update(dt, car.x, car.z);
    this.wreckage.update(dt, car.x, car.z);

    const hit = car.takeImpact();
    this.batter(hit);
    this.score(dt, pedals.handbrake, hit);
    this.burn(dt);
    this.fume(dt);
    this.witness();
    if (car.scraping && Math.random() < dt * 70 * car.scraping) {
      const side = Math.random() * 2 - 1;
      this.effects.burst(car.x + side, car.y - 0.5, car.z - side, car.vx, car.vz, PALETTE.spark, 2);
    }
    if (hit > 1.2) {
      const k = clamp01(hit / 16);
      this.sound.hit(0.2 + k, 0.1);
      this.rig.kick(0.15 + k * 0.8);
      this.input.rumble(0.3 + k, 160);
      if (hit > 4) {
        this.cruise.off();
        const c = Math.cos(car.yaw);
        const s = Math.sin(car.yaw);
        const { f, r } = car.knock;
        const [x, z] = this.settings.carDamage ? [f, r] : [1.8, 0];
        const at = [car.x + c * x - s * z, car.y + 0.2, car.z + s * x + c * z] as const;
        if (this.settings.carDamage) {
          const paint = PAINTS.find((p) => p.id === this.settings.paint)!.hex;
          this.shatter(...at, car.vx, car.vz, hit, this.tone.setHex(paint));
        } else this.effects.burst(...at, 0, 0, PALETTE.spark, Math.round(4 + k * 12));
      }
    }
    if (!this.teleport && world.outOfBounds(car.x, car.y, car.z)) {
      const wet = world.drowned(car);
      if (wet) this.splash();
      if (this.leap && wet) this.again(this.leap);
      else this.recover();
    }
    if (car.stranded && !this.teleport) {
      if (car.tumbling && !this.blown) this.ui.hint('Putting you back on your wheels', 2.5);
      this.recover();
    }
    this.input.purr(this.target.rough * smoothstep(2, 16, car.speed) * 0.5);
    this.trail(dt, car, this.owed, 1);
    this.petals(dt);
    for (const { rival, owed } of this.field) {
      if (Math.hypot(rival.car.x - car.x, rival.car.z - car.z) < 90) this.trail(dt, rival.car, owed, 0.5);
    }
  }

  /** Keeps track of the pier the car was last driving on, for as long as it is in the air after that. */
  private followLeap(): void {
    const { car } = this;
    if (!car.grounded) return;
    const on = mapOf(this.settings.spawn) === 'riviera' && pierAt(car.x, car.z);
    this.leap =
      on && on.pier.dir * Math.cos(car.yaw - HEADING) > 0.5 ? { pier: on.pier, speed: car.speed } : null;
  }

  /** After falling short: back to where there is room to get faster, unless in a race. */
  private again({ pier, speed }: { pier: Pier; speed: number }): void {
    this.leap = null;
    if (this.teleport) return;
    if (this.racing.race) return this.recover();
    const [had, needs] = [speed, pier.needs].map((v) => Math.round(v / this.unit));
    const name = this.settings.units === 'kmh' ? 'km/h' : 'mph';
    this.teleport = {
      pose: runUp(pier),
      then: () => this.ui.hint(`You left the dock at ${had} ${name}. It takes about ${needs}.`, 6),
    };
  }

  private splash(): void {
    const { car, effects } = this;
    this.sound.hit(0.9, 0.2);
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = 1.5 + Math.random() * 3.5;
      effects.puffs.emit(
        car.x + Math.cos(a) * 1.4,
        Math.max(0, this.world.river.over(car.x, car.z)) + 0.2,
        car.z + Math.sin(a) * 1.4,
        car.vx * 0.3 + Math.cos(a) * out,
        2 + Math.random() * 4,
        car.vz * 0.3 + Math.sin(a) * out,
        PALETTE.smoke,
        0.55,
        0.5 + Math.random() * 0.5,
        0.6 + Math.random() * 0.6,
      );
    }
  }

  /** Whatever the tyres of a car throw up, and the marks that the player's leave. */
  private trail(dt: number, car: Car, owed: Partial<Record<Stuff, number>>[], amount: number): void {
    const { effects, world } = this;
    const cos = Math.cos(car.yaw);
    const sin = Math.sin(car.yaw);
    const speed = car.speed;
    const open = this.enclosed <= 1;
    const wet = open ? this.atmosphere.now.wet : 0;
    const snow = open ? Math.max(this.atmosphere.now.snow, this.region.cold(car.x, car.z, car.y)) : 0;
    const { kick } = TIERS[this.governor.tier];
    if (snow > 0 && car === this.car && car.wheels.some((w) => w.grounded))
      this.region.plough?.(car.x, car.z);
    // How the ground rises along x and z.
    const [climb, lean] = [Math.tan(car.pitch), Math.tan(car.roll)];
    const gx = cos * climb - sin * lean;
    const gz = sin * climb + cos * lean;
    const back = Math.sign(car.forward) || 1;
    const some = ([a, b]: readonly [number, number]): number => a + Math.random() * (b - a);
    const any = (): number => Math.random() - 0.5;
    car.wheels.forEach((w, i) => {
      const f = i < 2 ? car.spec.front : -car.spec.rear;
      const r = i % 2 ? car.spec.halfTrack : -car.spec.halfTrack;
      const x = car.x + cos * f - sin * r;
      const z = car.z + sin * f + cos * r;
      const hard = SURFACES[w.surface].paved;
      let mark = hard
        ? smoothstep(0.32, 0.85, w.slip) * 0.72 * (1 - 0.5 * wet)
        : smoothstep(1.5, 5, speed) * 0.34 + w.slip * 0.25;
      if (snow > 0.35) mark = smoothstep(0.5, 3, speed) * 0.3 * snow + w.slip * 0.2;
      if (!w.grounded || w.surface === Surface.Water) mark = 0;
      if (car === this.car) {
        effects.skids.mark(
          i,
          x,
          w.ground,
          z,
          -sin,
          cos,
          mark,
          trackTone(w.surface, snow),
          hard ? 0.085 : 0.11,
        );
      }
      if (!w.grounded) return;

      const rates = kickedUp(w.surface, { speed, slip: w.slip, wet, snow });
      // The rear wheels follow in the tracks of the front ones, but do most of the work.
      const share = kick * amount * dt * (i < 2 ? 0.4 : 1);
      const level = w.surface === Surface.Water ? Math.max(0, world.river.over(x, z)) : w.ground;
      const own = world.paint.colorAt(x, z);
      const ground = [own.r, own.g, own.b].map((c) => (c / 255) ** 2.2);
      for (const [stuff, rate] of Object.entries(rates) as [Stuff, number][]) {
        let n = (owed[i]![stuff] ?? 0) + rate * share;
        for (; n >= 1; n--) {
          const cloud = stuff in CLOUD_MAKES ? CLOUD_MAKES[stuff as Cloud] : null;
          const make = cloud ?? BIT_MAKES[stuff as Bit];
          const pale = 1 + any() * 2 * make.vary;
          const color = make.tint.map((c, k) => lerp(c, ground[k]!, make.ground) * pale) as [
            number,
            number,
            number,
          ];
          // From where the tread leaves the ground, and off to the side as well as up.
          const out = any() * 0.3;
          const behind = back * (0.16 + Math.random() * 0.12);
          const px = x - cos * behind - sin * out;
          const pz = z - sin * behind + cos * out;
          const aside = any() * make.spread + Math.sign(r) * make.spread * 0.18;
          // A spinning wheel shoots it out backwards.
          const shot = back * w.slip * (cloud ? 0.8 : 3) * Math.random();
          const vx = car.vx * make.carry - cos * shot - sin * aside + any() * make.spread * 0.6;
          const vz = car.vz * make.carry - sin * shot + cos * aside + any() * make.spread * 0.6;
          const lift =
            some(make.up) * (cloud ? 1 : 0.5 + 0.7 * Math.max(smoothstep(3, 26, speed), 0.8 * w.slip));
          if (cloud) {
            effects.puffs.emit(
              px,
              level + 0.16,
              pz,
              vx,
              lift,
              vz,
              this.tone.setRGB(...color),
              cloud.strength,
              some(cloud.size),
              some(cloud.life),
              level,
            );
          } else {
            const { shape, drag, fall, linger, size } = BIT_MAKES[stuff as Bit];
            effects.bits.emit(
              { x: px, y: level + 0.08, z: pz, vx, vy: lift, vz, drag, fall },
              shape,
              color,
              some(size),
              linger,
              level,
              gx,
              gz,
            );
          }
        }
        owed[i]![stuff] = n;
      }
    });
  }

  /** Plants give way under the car, and roadside petals lift in its wake. */
  private petals(dt: number): void {
    const { car, effects } = this;
    const cos = Math.cos(car.yaw);
    const sin = Math.sin(car.yaw);
    const { speed } = car;
    if (speed > 4) {
      const under = this.world.paint.sample(car.x + cos * 1.6, car.z + sin * 1.6);
      const on = car.wheels[1].surface;
      const inCrop = on === Surface.Field || on === Surface.Grass;
      const cut = inCrop ? Math.max(under.tall, under.flower * 0.8, under.tuft * 0.3) : 0;
      const verge = Math.random() < 0.5 ? 1 : -1;
      const reach = 5.5 + Math.random() * 3.5;
      const beside = this.world.paint.sample(car.x - sin * reach * verge, car.z + cos * reach * verge);
      const swirl = inCrop ? 0 : Math.max(beside.flower, beside.tall * 0.35) * smoothstep(13, 32, speed);
      this.emitFleck += dt * (cut * smoothstep(3, 18, speed) * 105 + swirl * 30);
      while (this.emitFleck >= 1) {
        this.emitFleck--;
        const spot = inCrop ? under : beside;
        const flower = Math.random() < spot.flower / (spot.flower + spot.tall + 0.05);
        const lateral = inCrop ? (Math.random() - 0.5) * 1.8 : verge * reach * (0.7 + Math.random() * 0.4);
        const back = inCrop ? 1.9 : -1.5 - Math.random() * 3;
        const x = car.x + cos * back - sin * lateral;
        const z = car.z + sin * back + cos * lateral;
        const crop = this.cropColor(x, z);
        effects.flecks.emit(
          x,
          (inCrop ? car.y : this.world.ground(x, car.y + 1, z, this.sample).y) + 0.2 + Math.random() * 0.5,
          z,
          car.vx * (inCrop ? 0.55 : 0.28) - sin * Math.sign(lateral) * (1 + Math.random() * 3),
          1.6 + Math.random() * 3,
          car.vz * (inCrop ? 0.55 : 0.28) + cos * Math.sign(lateral) * (1 + Math.random() * 3),
          flower ? PALETTE.poppy : crop,
          0.035 + Math.random() * 0.045,
        );
      }
    }
  }

  private cropColor(x: number, z: number): Color {
    const c = this.world.paint.colorAt(x, z);
    if (c.b > c.g) return PALETTE.lavender;
    return c.r > c.g * 1.18 ? PALETTE.wheat : PALETTE.grass;
  }

  // --- Frame ---------------------------------------------------------------------------------

  /** Makes it dark under the cars. */
  private settle(eye: { x: number; z: number }): void {
    const { contact, target: t, model } = this;
    contact.begin();
    const own = (id: CarId, x: number, y: number, z: number, yaw: number, away: number): void => {
      const { spec, wheelbase } = { spec: CARS[id].spec, wheelbase: DESIGNS[id].axleF - DESIGNS[id].axleR };
      const half = spec.halfTrack + 0.12;
      contact.add({ x, y: y - spec.ride, z, yaw, length: wheelbase + 1.5, width: half * 2 }, away);
    };
    if (model.root.visible) own(model.id, t.x, t.y, t.z, t.yaw, 0);
    for (const w of this.company?.near ?? [])
      own(w.car, w.x, w.y, w.z, w.yaw, Math.hypot(w.x - eye.x, w.z - eye.z));
    for (const { rival, model: other } of this.field) {
      if (!other.root.visible) continue;
      const { x, y, z } = other.root.position;
      own(other.id, x, y, z, rival.car.yaw, Math.hypot(x - eye.x, z - eye.z));
    }
    for (const v of this.scenery.life.traffic.vehicles) {
      const away = Math.hypot(v.x - eye.x, v.z - eye.z);
      if (away > 70) continue;
      const { length, width } = v.spec;
      contact.add({ x: v.x, y: v.y, z: v.z, yaw: v.yaw, length: length * 0.96, width: width * 0.94 }, away);
    }
    contact.end();
  }

  private updateTarget(alpha: number): void {
    const { car, before, target: t } = this;
    t.x = lerp(before.x, car.x, alpha);
    t.y = lerp(before.y, car.y, alpha);
    t.z = lerp(before.z, car.z, alpha);
    t.yaw = before.yaw + angleDelta(before.yaw, car.yaw) * alpha;
    t.pitch = lerp(before.pitch, car.pitch, alpha);
    t.roll = lerp(before.roll, car.roll, alpha);
    t.vx = car.vx;
    t.vz = car.vz;
    t.forward = car.forward;
    t.speed = car.speed;
    t.rough = car.grounded ? SURFACES[car.wheels[2].surface].rough : 0;
    t.loose = car.tumbling;
    t.donut = car.donut;
    if (t.loose) {
      // Going over, its angles jump from one step to the next, so there is nothing in between.
      this.model.setPose(t.x, t.y, t.z, car.yaw, car.pitch, car.roll);
      t.yaw = this.heading;
      t.pitch = t.roll = 0;
    } else {
      this.model.setPose(t.x, t.y, t.z, t.yaw, t.pitch, t.roll);
      this.heading = t.yaw;
    }
    car.wheels.forEach((w, i) => {
      this.model.setWheel(i, w.compression, w.spin, i < 2 ? car.steerAngle : 0);
    });
    const { blinkers } = this;
    this.model.setLights(
      car.braking && car.speed > 0.2,
      car.reversing,
      AIR.uLamps.value,
      blinkers.lit ? blinkers.way : 0,
    );
    const eye = this.rig.camera.position;
    for (const { rival, model } of this.field) {
      const { car: c, before: b } = rival;
      const x = lerp(b.x, c.x, alpha);
      const z = lerp(b.z, c.z, alpha);
      const away = Math.hypot(x - eye.x, z - eye.z);
      model.root.visible = away < 700;
      model.setDetail(away < 45);
      const part = c.tumbling ? 1 : alpha;
      model.setPose(
        x,
        lerp(b.y, c.y, alpha),
        z,
        b.yaw + angleDelta(b.yaw, c.yaw) * part,
        lerp(b.pitch, c.pitch, part),
        lerp(b.roll, c.roll, part),
      );
      c.wheels.forEach((w, i) => model.setWheel(i, w.compression, w.spin, i < 2 ? c.steerAngle : 0));
      model.setLights(c.braking && c.speed > 0.2, false, AIR.uLamps.value);
    }
  }

  private tick(now: number): void {
    if (!this.running) return;
    const ms = now - this.last;
    // On a 120 Hz phone every other frame is plenty, and spares the battery.
    if (isTouch && ms < 10) return;
    this.last = now;
    const dt = clamp(ms / 1000, 0, 0.1);
    this.frame++;
    this.input.poll(ms);
    const { mode, rig } = this;
    this.updateRadio(dt);
    this.keepCompany(dt);

    if (mode === 'map') {
      if (this.company && this.frame % 12 === 0) {
        this.atlas.over = { ...this.atlas.over, drivers: this.drivers() };
        this.atlas.touch();
      }
      // Nothing of the world shows, so nothing of it is drawn.
      const pad = this.input.pad.now;
      this.atlas.update(dt, pad?.right, (pad?.throttle ?? 0) - (pad?.brake ?? 0));
      return;
    }
    if (mode === 'drive') {
      this.simulate(dt);
      this.updateTarget(this.accumulator / FIXED_DT);
      rig.follow(this.target, dt, this.input.behind, this.input.pad.now?.right);
      this.followJourney(dt);
      this.unwrap(dt);
      this.updateSound(dt);
      this.updateDash();
    } else if (mode === 'title') {
      this.updateTarget(1);
      const left = this.swing * Math.exp(-3.2 * dt);
      rig.orbit.yaw += left - this.swing;
      this.swing = left;
      rig.orbitAround(this.target, dt, this.settings.calm ? 0 : 0.028);
    } else if (mode === 'garage') {
      this.updateTarget(1);
      this.swayGarage(this.settings.calm ? 0 : dt);
      rig.orbitAround(this.target, dt, 0);
    } else if (mode === 'flight') {
      this.flight.update(dt, this.input.pad.now);
      this.flight.look(rig.camera);
    } else if (mode === 'studio') {
      const pad = this.input.device === 'pad' ? this.input.pad.now : null;
      this.studio.update(dt, rig.camera, pad);
      this.built.hold(this.studio.held);
      this.built.trace(this.studio.leap());
      this.built.update(dt);
    } else if (mode === 'photo') {
      const pad = this.input.pad.now;
      const o = rig.orbit;
      if (pad) {
        o.yaw += pad.right.x * dt * 1.8;
        o.pitch = clamp(o.pitch + pad.right.y * dt * 1.2, -0.04, 1.35);
        o.distance = clamp(o.distance * Math.exp((pad.brake - pad.throttle) * dt * 1.4), 2.6, 26);
        o.height = clamp(o.height - pad.left.y * dt * 1.1, 0.3, 3);
      }
      rig.orbitAround(this.target, dt, 0);
    }
    this.updateTeleport(dt);
    // The world holds still while paused or posing.
    const live = mode === 'drive' || mode === 'title' || mode === 'flight' || mode === 'studio';
    /** Whoever the world turns round. */
    const ghost = mode === 'flight' ? this.flight : mode === 'studio' ? this.studio.flight : null;
    const { car } = this;
    const soul = ghost ? { x: ghost.x, y: ghost.y, z: ghost.z, yaw: ghost.yaw, vx: 0, vz: 0 } : car;
    if (live) {
      this.time += dt;
      // Gusts ease in and out with the weather, without making anything jump.
      shared.uWind.value = this.atmosphere.now.wind * (this.settings.calm ? 0.35 : 1);
      this.effects.update(dt, (x, y, z) => this.world.ground(x, y, z, this.sample).y);
      this.scenery.balloons.update(this.settings.calm ? 0 : dt);
      const { birds } = this.scenery;
      this.sound.flutter(birds.update(dt, soul.x, soul.z, mode === 'drive' ? this.car.speed : 0));
      this.updateFlocks(dt, mode === 'drive' ? this.car.speed : 0);
      this.scenery.country.animate(
        this.settings.calm ? 0 : dt,
        soul.x,
        soul.z,
        mode === 'drive' ? this.car.speed : 0,
      );
    }
    if (live) {
      const drift = clamp01(Math.abs(this.car.driftAngle) * 2) * smoothstep(5, 12, this.car.speed);
      const { stars, cover } = this.atmosphere.now;
      this.scenery.life.update(dt, soul, drift, this.settings.calm, stars * (1 - cover));
    }
    this.atmosphere.update(dt, live);
    this.draw(live ? dt : 0);
    // Frames that share the machine with the builders say little about it.
    if (live && this.region.settled() && this.governor.sample(ms, dt)) this.applyGovernor();
  }

  private lastTier = '';

  private applyGovernor(): void {
    if (this.governor.tier !== this.lastTier) {
      this.lastTier = this.governor.tier;
      this.applyTier();
    } else {
      this.resize();
    }
  }

  private draw(dt: number): void {
    const { rig, pipeline, target } = this;
    const { camera } = rig;
    shared.uTime.value = this.time;
    camera.updateMatrixWorld();
    const { x, z } = camera.position;
    this.props.cull(x, z);
    // In the dark, before somebody turns up far away, it is there that things have to be put up.
    const away = this.teleport && pipeline.fade >= 1 ? this.teleport.pose : null;
    this.region.update?.(away ? { x: away.x, y: away.y ?? 0, z: away.z } : camera.position, dt);
    this.scenery.cover.update(camera, target);
    const { terrain, roads, buildings, towers, suburbs, signals } = this.scenery;
    const { foliage, street, country } = this.scenery;
    for (const s of [terrain, roads, buildings, towers, suburbs]) s.update(x, z);
    signals.update(x, z, this.scenery.life.traffic.clock);
    for (const s of [foliage, street, country]) s.update(camera);

    this.scenery.life.draw(this.rig.camera, this.time);
    if (this.company) {
      this.company.draw(camera.position, TIERS[this.governor.tier].others, AIR.uLamps.value);
      if (this.mode === 'drive')
        this.company.label(camera, this.canvas.clientWidth, this.canvas.clientHeight);
    }
    this.marks.update(
      this.mode === 'title' ? [] : this.racing.beacons(x, z),
      this.time,
      this.rig.camera.position,
    );

    const { now } = this.atmosphere;
    const fine = now.cover < 0.5 && now.lamps < 0.9;
    country.sunny = fine;
    pipeline.shine = (1 - now.cover) * (1 - now.stars) * 0.9;
    const frosty = Math.max(this.cold, this.region.white ? now.snow : 0);
    pipeline.frost = frosty * (1 - 0.6 * now.cover) * (1 - 0.6 * now.stars);
    this.scenery.balloons.group.visible = now.rain + now.flakes < 0.3;
    // Up in the snow it never quite stops, and rain does not come down as rain.
    const at = camera.position;
    this.cold = damp(this.cold, this.region.cold(at.x, at.z, at.y), 1.5, dt || 1);
    const { cold } = this;
    const falling = {
      rain: now.rain * (1 - cold),
      flakes: Math.max(now.flakes, now.rain * cold, 0.2 * cold),
      wind: now.wind,
    };
    this.precipitation.update(dt, falling, camera, this.enclosed > 1);
    const { around } = this;
    const fall = clamp01(now.rain + now.flakes);
    this.drift.update(
      dt,
      {
        green: clamp01(Math.max(around.country, around.homes, 0.45 * around.city) + 0.35),
        country: Math.max(around.country, 0.7 * around.homes),
        wind: shared.uWind.value,
        day: (1 - now.stars) * (1 - 0.6 * now.cover),
        dark: now.stars,
        foul: fall,
        snow: Math.max(now.snow, cold),
      },
      camera,
      this.target.y,
      this.enclosed > 1,
    );
    const { car, scenery } = this;
    this.settle(camera.position);
    this.lamplight.update(
      {
        ...target,
        yaw: car.yaw,
        pitch: car.pitch,
        glow: this.glow,
        braking: car.braking && !car.reversing && car.speed > 0.2,
      },
      scenery.life.traffic.vehicles,
      camera.position,
      TIERS[this.governor.tier].reach * 2 + 80,
      [
        ...this.field.map(({ rival: { car: c, id } }) => ({
          x: c.x,
          y: c.y,
          z: c.z,
          yaw: c.yaw,
          pitch: c.pitch,
          braking: c.braking && c.speed > 0.2,
          glow: glowOf(id),
        })),
        ...(this.company?.near ?? []).map((w) => ({
          x: w.x,
          y: w.y,
          z: w.z,
          yaw: w.yaw,
          pitch: w.pitch,
          braking: w.braking,
          glow: glowOf(w.car),
        })),
      ],
      this.blown > 0,
    );

    // Lens: subtle on the move, generous for portraits of the car.
    const l = pipeline.lens;
    const d = camera.position.distanceTo(this.model.root.position);
    if (this.mode === 'photo') {
      l.focus = d;
      l.far = lerp(140, 16, this.photoBlur);
      l.near = Math.max(1, d * 0.9);
      // Everything on the car itself stays crisp.
      l.focus = Math.max(1, d - 0.4);
      l.strength = this.photoBlur;
      l.radius = 5 + this.photoBlur * 19;
    } else if (this.mode === 'flight') l.strength = 0;
    else if (this.mode === 'title') {
      l.focus = d + 1.5;
      l.far = 60;
      l.near = 1e4;
      l.strength = 0.75;
      l.radius = 12;
    } else {
      l.focus = d + 34;
      l.far = 420;
      l.near = 1e4;
      l.strength = 0.2;
      l.radius = 5;
    }
    if (!this.settings.blur && this.mode !== 'photo') l.strength = 0;

    this.renderer.info.reset();
    this.sun.prepare();
    pipeline.render(this.scene, camera, this.time + dt);
    // What the car mirrors in the frames to come, while the shadows of this one are still there.
    const { root } = this.model;
    const eye = this.mirrorAt.copy(root.position);
    eye.y += 0.75;
    const jumped = eye.distanceTo(this.mirroredAt) > 25;
    this.mirroredAt.copy(eye);
    this.probe.update(
      this.renderer,
      this.scene,
      eye,
      [root, this.precipitation.group, this.drift.mesh, this.effects.group],
      jumped,
    );
  }

  private updateDash(): void {
    const { car } = this;
    const gear = car.reversing && car.forward < 0.5 ? 'R' : String(car.gear);
    this.ui.dash(Math.abs(car.forward), gear, car.rpm);
    this.ui.showLamps(this.input.state.handbrake, this.settings.drift);
    this.ui.showCruise(this.cruise.target);
    if (this.tilting) this.ui.showSteer(this.input.state.steer);
    if (this.settings.map && this.frame % 2 === 0) {
      this.minimap.draw(this.target.x, this.target.z, this.target.yaw, car.speed, {
        ...this.racing.nearby(),
        drivers: this.drivers(),
        works: this.world.works.pieces,
      });
    }
  }

  private updateRadio(dt: number): void {
    const { settings, sound, scenery } = this;
    const { radio, music } = settings;
    // A guitarist at the kerb is worth turning it down for, and tunnels swallow most of it.
    const busker = this.mode === 'drive' ? scenery.life.murmur.music : 0;
    const volume = music * (1 - 0.75 * busker);
    // Only one of the two at a time.
    sound.updateRadio(
      dt,
      radio === 'off' || settings.onAir ? null : radio,
      volume,
      this.enclosed > 1.5 ? 0.12 : 1,
    );
    sound.updateLive(dt, volume);
    if (this.mode !== 'drive' || settings.muted || !music) return;
    const song = sound.radio?.takeNews();
    if (song) this.ui.showTune(STATION_NAMES[song.station].name, song.title);
  }

  private showLive(state: LiveState): void {
    this.ui.showLive(liveStation(this.settings.live), state);
  }

  private updateFlocks(dt: number, speed: number): void {
    const { car, world, atmosphere, settings, around } = this;
    const { now } = atmosphere;
    const fair = now.rain + now.flakes < 0.15 && !settings.calm;
    const { time } = settings;
    const up = this.scenery.flocks.update(
      dt,
      {
        x: car.x,
        y: car.y,
        z: car.z,
        yaw: car.yaw,
        speed,
        country: this.enclosed > 1 ? 0 : around.country,
        dusk: fair ? (time === 'sunset' ? 1 : time === 'morning' ? 0.8 : 0) : 0,
        day: fair && this.enclosed <= 1 ? 1 - now.stars : 0,
      },
      (x, z) => {
        const { y, surface } = world.ground(x, car.y + 12, z, this.sample);
        const soft = surface === Surface.Grass || surface === Surface.Field || surface === Surface.Dirt;
        return y > 0.4 && soft && !world.colliders.blocks(x, y + 0.4, z, 0.5) ? y : null;
      },
    );
    if (up) this.sound.flutter(up);
  }

  private updateSound(dt: number): void {
    const { car, world } = this;
    if (this.frame % 12 === 0) {
      let walls = 0;
      const c = Math.cos(car.yaw);
      const s = Math.sin(car.yaw);
      for (const side of [-1, 1]) {
        for (const d of [3, 5.5, 9]) {
          if (world.colliders.blocks(car.x - s * d * side, car.y + 1, car.z + c * d * side, 0.6)) {
            walls += d < 4 ? 0.5 : d < 6 ? 0.4 : 0.22;
            break;
          }
        }
      }
      const tunnel = Number.isFinite(world.ceiling(car.x, car.y + 1, car.z));
      this.enclosed = tunnel ? 1.6 : walls;
      this.region.listen(car, this.around, tunnel, this.cold);
    }
    let squeal = 0;
    let gravel = 0;
    for (const w of car.wheels) {
      if (!w.grounded) continue;
      const p = SURFACES[w.surface];
      if (p.paved) squeal = Math.max(squeal, w.slip * (w.surface === Surface.Asphalt ? 1 : 0.7));
      gravel = Math.max(gravel, p.paved ? p.rough * 0.7 : p.rough + 0.25);
    }
    this.squeal = damp(this.squeal, squeal, 14, dt);
    this.sound.update(
      {
        rpm: car.rpm,
        throttle: car.throttle,
        speed: car.speed,
        squeal: this.squeal,
        gravel,
        grounded: car.grounded,
        enclosed: this.enclosed,
        rain: this.atmosphere.now.rain * (1 - this.cold),
        gale: clamp01(this.atmosphere.now.wind - 1.2),
        night: this.settings.time === 'night' ? 1 : 0,
        wet: this.atmosphere.now.wet,
        ...this.around,
        ...this.scenery.life.murmur,
      },
      dt,
    );
    const { calls } = this.scenery.life;
    for (const c of calls) this.sound.call(c);
    calls.length = 0;
  }

  private squeal = 0;
  private glow = DESIGNS.rondine.glow;

  /** Development hook: jump somewhere and look at it. Only exposed by the dev server. */
  debug(): Record<string, unknown> {
    return {
      game: this,
      go: (x: number, z: number, yaw: number) => this.placeCar({ x, z, yaw }),
      info: () => ({
        ...this.renderer.info.render,
        ...this.renderer.info.memory,
        tier: this.governor.tier,
        scale: this.governor.scale,
      }),
    };
  }
}
