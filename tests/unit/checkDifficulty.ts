import { expect, it } from 'vitest';
import { generateTemple } from '../../src/gen/temple';
import { World } from '../../src/sim/world';
import { Bot } from './bot';

/** Split over several test files so Vitest runs them in parallel. */
export function checkDifficulty(from: number, to: number): void {
  it(`is dangerous but fair: a clumsy bot sometimes wins and sometimes dies (temples ${from} to ${to})`, () => {
    const count = to - from + 1;
    let wins = 0;
    let steps = 0;
    let boss = 0;
    for (let seed = from; seed <= to; seed++) {
      const w = new World(generateTemple(seed, 1));
      const bot = new Bot(w, false);
      try {
        bot.play();
      } catch (error) {
        const seen = w.room.enemies.map((e) => `${e.kind}:${e.state}@${Math.round(e.x)},${Math.round(e.y)}`);
        throw new Error(`Seed ${seed}: ${(error as Error).message} ${Math.round(w.player.x)},${Math.round(w.player.y)} ${seen}`);
      }
      if (w.phase === 'won') wins++;
      if (w.room.def.kind === 'boss') boss++;
      steps += bot.steps;
    }
    console.log(`bot wins ${wins}/${count}, reaches boss ${boss}/${count}, average ${(steps / count / 60).toFixed(0)}s`);
    expect(wins).toBeGreaterThan(count * 0.05);
    expect(wins).toBeLessThan(count * 0.98);
  }, 60_000);
}
