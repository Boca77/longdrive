/** Everybody else who is driving on this map just now: their cars, their names over them, and where they are. */
import { type Camera, type Scene, Vector3 } from 'three';
import { clamp01, smoothstep } from '../core/math';
import { Link, type LinkState } from '../net/link';
import { AWAY, BRAKING, type Look, REVERSING } from '../net/protocol';
import type { Remote } from '../net/remote';
import { CarModel } from '../render/carModel';
import type { Car } from '../vehicle/car';
import type { CarId } from '../vehicle/specs';
import type { MapId } from '../world/which';
import { PAINTS } from './garage';

/** Metres within which their cars are drawn, in full, and with a name over them. */
const REACH = 600;
const DETAIL = 40;
const NAMED = 190;

interface Shown {
  who: Remote;
  model: CarModel;
  /** What the model looks like at the moment. */
  look: Look | null;
}

export class Company {
  readonly link: Link;
  /** Everybody whose place is known, by the order they came in. */
  all: readonly Remote[] = [];
  private readonly shown = new Map<Remote, Shown>();
  /** Cars that nobody drives any more, for the next to come along. */
  private readonly spare: CarModel[] = [];
  private readonly names = new Map<Remote, HTMLElement>();
  private readonly at = new Vector3();

  constructor(
    address: string,
    private readonly scene: Scene,
    private readonly board: HTMLElement,
  ) {
    this.link = new Link(address);
  }

  get state(): LinkState {
    return this.link.state;
  }

  join(map: MapId, look: Look): void {
    this.link.open(map, look);
  }

  leave(): void {
    this.link.close();
    this.all = [];
    this.tidy([]);
  }

  /** Says where the car is, if it is time to, or at once with `now`. */
  tell(car: Car, away: boolean, urgent = false): void {
    const now = performance.now();
    if (!urgent && !this.link.due(now, away)) return;
    const flags =
      (away ? AWAY : 0) |
      (car.braking && car.speed > 0.2 ? BRAKING : 0) |
      (car.reversing && car.forward < 0.5 ? REVERSING : 0);
    const { x, y, z, yaw, pitch, roll, vx, vz, steerAngle: steer } = car;
    this.link.send({ x, y, z, yaw, pitch, roll, vx, vz, steer, flags }, now);
  }

  /** The car has been put somewhere else, perhaps right on top of somebody. */
  part(): void {
    for (const who of this.link.others.values()) who.firm = false;
  }

  /** Once a frame: moves everybody to where they are. */
  update(dt: number, car: Car): void {
    const now = performance.now();
    this.all = [...this.link.others.values()].filter((who) => who.placed);
    for (const who of this.all) {
      who.update(now, dt);
      who.meet(car);
    }
  }

  /** Those near enough to run into. */
  bumpers(car: Car): Remote[] {
    return this.all.filter((w) => w.firm && Math.abs(w.x - car.x) < 60 && Math.abs(w.z - car.z) < 60);
  }

  /** Those in the same race, or nobody. */
  enter(ids: readonly number[]): void {
    for (const who of this.link.others.values()) who.racing = ids.includes(who.id);
  }

  /** Those whose cars are on the road just now, for shadows and lamps. */
  get near(): readonly Remote[] {
    return [...this.shown.keys()];
  }

  /** Puts up the cars of those nearest, at most so many. `lamps` is how far the headlights are on. */
  draw(eye: { x: number; z: number }, most: number, lamps: number): void {
    const off = (w: Remote): number => Math.hypot(w.x - eye.x, w.z - eye.z);
    const wanted = this.all
      .filter((w) => off(w) < REACH)
      .sort((a, b) => off(a) - off(b))
      .slice(0, most);
    this.tidy(wanted);
    // One at a time, as a new car takes a moment to build.
    const next = wanted.find((w) => !this.shown.has(w));
    if (next) this.shown.set(next, { who: next, model: this.modelOf(next.car), look: null });
    for (const s of this.shown.values()) {
      const { who, model } = s;
      if (s.look !== who.look) {
        s.look = who.look;
        const { hex, metal } = PAINTS.find((p) => p.id === who.look.paint)!;
        model.setPaint(hex, metal);
        model.setSticker(who.look.sticker);
      }
      model.setDetail(off(who) < DETAIL);
      model.setPose(who.x, who.y, who.z, who.yaw, who.pitch, who.roll);
      for (let i = 0; i < 4; i++) model.setWheel(i, 0, who.rolled, i < 2 ? who.steer : 0);
      model.setLights(who.braking, who.reversing, lamps);
    }
  }

  private modelOf(id: CarId): CarModel {
    const i = this.spare.findIndex((m) => m.id === id);
    const model = i < 0 ? new CarModel(id) : this.spare.splice(i, 1)[0]!;
    this.scene.add(model.root);
    return model;
  }

  /** Puts the cars away of those who have gone, or got into another. */
  private tidy(wanted: readonly Remote[]): void {
    for (const [who, { model }] of this.shown) {
      if (wanted.includes(who) && model.id === who.car) continue;
      this.scene.remove(model.root);
      this.spare.push(model);
      this.shown.delete(who);
    }
  }

  /** Writes their names over the cars, on a page of so many pixels. */
  label(camera: Camera, wide: number, high: number): void {
    const { names, board, at } = this;
    for (const [who, tag] of names) {
      if (this.shown.has(who)) continue;
      tag.remove();
      names.delete(who);
    }
    for (const who of this.shown.keys()) {
      let tag = names.get(who);
      if (!tag) {
        tag = document.createElement('span');
        board.append(tag);
        names.set(who, tag);
      }
      if (tag.textContent !== who.look.name) tag.textContent = who.look.name;
      const away = at.set(who.x, who.y + 1.55, who.z).distanceTo(camera.position);
      const seen = clamp01(1 - smoothstep(NAMED * 0.6, NAMED, away)) * (who.away ? 0.55 : 1);
      at.project(camera);
      const visible = seen > 0.02 && at.z < 1 && Math.abs(at.x) < 1.1 && Math.abs(at.y) < 1.1;
      tag.hidden = !visible;
      if (!visible) continue;
      tag.style.opacity = seen.toFixed(2);
      const [x, y] = [((at.x + 1) / 2) * wide, ((1 - at.y) / 2) * high];
      tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }
}
