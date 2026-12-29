/** Where water springs up and where it stands, as plain numbers, so that helpers can send it over. */
export class Springs {
  /** Nine for each jet: where from, where to, how high above its start, how thick, and how much it plays. */
  readonly jets: number[] = [];
  /** Four for each basin: middle and half its width. */
  readonly pools: number[] = [];

  jet(from: readonly number[], to: readonly number[], high: number, thick: number, play = 0): void {
    this.jets.push(from[0]!, from[1]!, from[2]!, to[0]!, to[1]!, to[2]!, high, thick, play);
  }

  pool(x: number, y: number, z: number, r: number): void {
    this.pools.push(x, y, z, r);
  }

  get all(): Water {
    return { jets: new Float32Array(this.jets), pools: new Float32Array(this.pools) };
  }
}

export interface Water {
  jets: Float32Array;
  pools: Float32Array;
}
