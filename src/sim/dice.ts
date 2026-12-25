/** Chance with a seed, for putting a level together: the same seed always gives the same throws. */
import { nextRandom } from './math';

export class Dice {
  rng: number;

  constructor(seed: number) {
    // Neighbouring seeds should not give neighbouring dungeons.
    this.rng = Math.imul(seed | 0, 0x9e3779b1) ^ 0x5bf03635;
  }

  /** 0 up to, but not including, 1. */
  roll(): number {
    return nextRandom(this);
  }

  chance(p: number): boolean {
    return this.roll() < p;
  }

  between(lo: number, hi: number): number {
    return lo + (hi - lo) * this.roll();
  }

  /** A whole number from lo to hi, both included. */
  whole(lo: number, hi: number): number {
    return lo + Math.floor(this.roll() * (hi - lo + 1));
  }

  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.roll() * list.length)];
  }

  shuffled<T>(list: readonly T[]): T[] {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.roll() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
}
