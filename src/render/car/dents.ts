/** Bodywork that gives where it is hit, and can be beaten out again. */
import { type BufferAttribute, BufferGeometry } from 'three';
import { clamp01, lerp, noise2 } from '../../core/math';

/** A knock on the body, in its own frame: where, which way it pushes, how deep and how far round. */
export interface Blow {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny?: number;
  nz: number;
  depth: number;
  reach: number;
}

/** No part ends up further than this from where it belongs, however often it is hit. */
export const MOST = 0.32;

export class Shell {
  private readonly place: BufferAttribute;
  private readonly normal: BufferAttribute;
  private readonly color: BufferAttribute | null;
  /** How it left the works. Copied only once there is a first dent. */
  private fresh: { place: Float32Array; normal: Float32Array; color: ArrayLike<number> | null } | null = null;
  /** Shares its corners with the body, to work out which way they face. */
  private readonly probe = new BufferGeometry();
  private facing: Float32Array | null = null;

  /** `scuffs` is whether its colour suffers too. */
  constructor(geometry: BufferGeometry, scuffs: boolean) {
    this.place = geometry.getAttribute('position') as BufferAttribute;
    this.normal = geometry.getAttribute('normal') as BufferAttribute;
    this.color = scuffs ? (geometry.getAttribute('color') as BufferAttribute) : null;
    this.probe.setAttribute('position', this.place);
    this.probe.setIndex(geometry.getIndex());
  }

  private faces(): Float32Array {
    this.probe.deleteAttribute('normal');
    this.probe.computeVertexNormals();
    return (this.probe.getAttribute('normal') as BufferAttribute).array as Float32Array;
  }

  dent(b: Blow): void {
    const { place, normal, color } = this;
    const n = place.count;
    if (!this.fresh) {
      const ways = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) ways.set([normal.getX(i), normal.getY(i), normal.getZ(i)], i * 3);
      this.fresh = {
        place: (place.array as Float32Array).slice(),
        normal: ways,
        color: color && color.array.slice(),
      };
      this.facing = this.faces().slice();
    }
    const { fresh } = this;
    let touched = false;
    for (let i = 0; i < n; i++) {
      const [ox, oy, oz] = [fresh.place[i * 3]!, fresh.place[i * 3 + 1]!, fresh.place[i * 3 + 2]!];
      // Taller than it is wide, as what it runs into mostly is.
      const d = Math.hypot(ox - b.x, (oy - b.y) * 0.6, oz - b.z) / b.reach;
      if (d >= 1) continue;
      touched = true;
      const w = (1 - d * d) ** 2;
      // Crumpled by where it is, so that edges that meet stay together.
      // Broad folds with a little creasing on them: anything sharper tears it to shreds.
      const broad = noise2(ox * 2.1 + oz * 2.7 + 31, oy * 2.3 - oz * 1.4 + 17);
      const crease = noise2(ox * 8 + oz * 5 + 7, oy * 8 - oz * 6 + 3);
      const fold = 0.8 * broad + 0.2 * crease;
      const push = b.depth * w * (0.6 + 0.75 * fold);
      let dx = place.getX(i) + b.nx * push - ox;
      let dy = place.getY(i) + ((b.ny ?? 0) + (fold - 0.4) * 0.35) * push - oy;
      let dz = place.getZ(i) + b.nz * push - oz;
      const far = Math.hypot(dx, dy, dz);
      if (far > MOST) {
        dx *= MOST / far;
        dy *= MOST / far;
        dz *= MOST / far;
      }
      place.setXYZ(i, ox + dx, oy + dy, oz + dz);
      if (color) {
        const rub = lerp(1, 0.62, clamp01(w * fold * b.depth * 9));
        color.setXYZ(i, color.getX(i) * rub, color.getY(i) * rub, color.getZ(i) * rub);
      }
    }
    if (!touched) return;
    // Only what has changed is added to how it was shaded, or every seam would show.
    const now = this.faces();
    const was = this.facing!;
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [0, 1, 2].map((k) => {
        const at = i * 3 + k;
        return fresh.normal[at]! + now[at]! - was[at]!;
      }) as [number, number, number];
      const l = Math.hypot(x, y, z);
      if (l > 0.05) normal.setXYZ(i, x / l, y / l, z / l);
    }
    this.changed();
  }

  /** As good as new. */
  mend(): void {
    const { fresh, normal, color } = this;
    if (!fresh) return;
    (this.place.array as Float32Array).set(fresh.place);
    for (let i = 0; i < normal.count; i++) {
      normal.setXYZ(i, fresh.normal[i * 3]!, fresh.normal[i * 3 + 1]!, fresh.normal[i * 3 + 2]!);
    }
    if (color && fresh.color) color.array.set(fresh.color);
    this.changed();
  }

  private changed(): void {
    this.place.needsUpdate = this.normal.needsUpdate = true;
    if (this.color) this.color.needsUpdate = true;
  }
}
