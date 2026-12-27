/**
 * Deterministic Mulberry32 PRNG with explicit state serialization for Ironman saves
 * and reproducible procedural generation / combat tests.
 */
export class SeededRng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Current internal uint32 state for save-file serialization. */
  getState(): number {
    return this.state >>> 0;
  }

  /** Restore a previously serialized internal state. */
  static fromState(state: number): SeededRng {
    return new SeededRng(state);
  }

  /** Clone this RNG at its exact current state (useful for pure previews). */
  clone(): SeededRng {
    return new SeededRng(this.state);
  }

  /** Next float in [0, 1). */
  nextFloat(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Uniform integer in [min, max] inclusive. */
  nextInt(min: number, max: number): number {
    if (max < min) {
      throw new RangeError(`Invalid range: min (${min}) > max (${max})`);
    }
    if (min === max) return min;
    return min + Math.floor(this.nextFloat() * (max - min + 1));
  }

  /** Returns true with probability p in [0, 1]. */
  chance(probability: number): boolean {
    if (probability <= 0) return false;
    if (probability >= 1) return true;
    return this.nextFloat() < probability;
  }

  /** Pick a uniform random element from a non-empty array. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new RangeError('Cannot pick from an empty array');
    }
    const item = items[this.nextInt(0, items.length - 1)];
    if (item === undefined) {
      throw new Error('Unexpected undefined element during RNG pick');
    }
    return item;
  }

  /** Fisher-Yates shuffle returning a new shuffled array. */
  shuffle<T>(items: readonly T[]): T[] {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.nextInt(0, i);
      const tmp = out[i];
      const swap = out[j];
      if (tmp !== undefined && swap !== undefined) {
        out[i] = swap;
        out[j] = tmp;
      }
    }
    return out;
  }
}
