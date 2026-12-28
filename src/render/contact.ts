/** The dark under a car: neither sun nor sky gets there, which is what tells the eye that it stands on the ground. */
import { AIR, UNDER } from './light';

/** Something with wheels: the ground it stands on, which way it points, and how long and wide it is. */
export interface Standing {
  x: number;
  y: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
}

const near = Array.from({ length: UNDER }, () => ({ away: Infinity, who: null as Standing | null }));

export class Contact {
  private count = 0;

  /** Starts anew. What is added first is certain of a place, the rest go by how close they are. */
  begin(): void {
    this.count = 0;
  }

  add(who: Standing, away: number): void {
    let i = Math.min(this.count, UNDER);
    if (i === UNDER && near[i - 1]!.away <= away) return;
    if (this.count < UNDER) this.count++;
    else i--;
    // The last one makes way, and those further off move up.
    const place = near[i]!;
    for (; i > 0 && near[i - 1]!.away > away; i--) near[i] = near[i - 1]!;
    near[i] = place;
    place.away = away;
    place.who = who;
  }

  end(): void {
    AIR.uUnders.value = this.count;
    for (let i = 0; i < this.count; i++) {
      const { x, y, z, yaw, length, width } = near[i]!.who!;
      AIR.uUnderAt.value[i]!.set(x, y, z, Math.cos(yaw));
      AIR.uUnderBox.value[i]!.set(length / 2, width / 2, Math.sin(yaw), 0);
    }
  }
}
