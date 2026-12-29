import { expect, it } from 'vitest';
import { NO_UPGRADES } from '../../src/run/upgrades';
import { playRun } from './playRun';

/** Split over several test files so Vitest runs them in parallel. */
export function finishRuns(from: number, to: number): void {
  it(`finishes whole runs ${from} to ${to}: five temples, every boss, rewards and shops`, () => {
    for (let seed = from; seed <= to; seed++) {
      const result = playRun(seed, NO_UPGRADES, true);
      expect(result, `seed ${seed}`).toMatchObject({ won: true, temple: 5, boss: 'samurai' });
      expect(result.powers).toBeGreaterThanOrEqual(9);
    }
  }, 60_000);
  it(`lets a fully upgraded but clumsy bot win some runs, never all (${from} to ${to})`, () => {
    let wins = 0;
    const best = { heart: 3, damage: 5, speed: 3, starter: 1 };
    for (let seed = from; seed <= to; seed++) if (playRun(seed, best, false).won) wins++;
    console.log(`upgraded bot wins ${wins}/${to - from + 1}`);
    expect(wins).toBeGreaterThan(0);
    expect(wins).toBeLessThan(to - from + 1);
  }, 60_000);
}
