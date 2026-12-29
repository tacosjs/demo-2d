import { expect, it } from 'vitest';
import { generateTemple } from '../../src/gen/temple';
import { World } from '../../src/sim/world';
import { Bot } from './bot';

/** Split over several test files so Vitest runs them in parallel. */
export function finishTemples(from: number, to: number): void {
  it(`finishes temples ${from} to ${to} with real inputs: puzzles, keys, locks, chest, boss and portal`, () => {
    for (let seed = from; seed <= to; seed++) {
      const w = new World(generateTemple(seed, 1));
      try {
        new Bot(w, true).play();
      } catch (error) {
        throw new Error(`Seed ${seed}: ${(error as Error).message}`);
      }
      expect(w.phase, `seed ${seed}`).toBe('won');
      expect(w.powers).toHaveLength(1);
      expect(w.player.keys).toBe(0);
    }
  }, 60_000);
}
