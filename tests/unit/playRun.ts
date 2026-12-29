import { heroStats } from '../../src/run/powers';
import { afterTemple, chooseReward, FINAL_TEMPLE, guardianOf, newRun, shopOf, templeOf } from '../../src/run/run';
import type { Upgrades } from '../../src/run/upgrades';
import { World } from '../../src/sim/world';
import { Bot } from './bot';

export interface RunResult {
  won: boolean;
  /** Temple reached, and whether it ended against the boss there. */
  temple: number;
  atBoss: boolean;
  boss: string;
  /** Coins picked up over the whole run. */
  earned: number;
  powers: number;
  steps: number;
}

/** Plays a whole run the way the game strings it together: temple, reward, shop, next temple. */
export function playRun(seed: number, upgrades: Upgrades, immortal: boolean): RunResult {
  let run = newRun(seed, upgrades);
  let coins = 0;
  let earned = 0;
  for (;;) {
    const w = new World(templeOf(run), { powers: run.powers, upgrades, hp: run.hp, coins });
    const bot = new Bot(w, immortal);
    const guardian = guardianOf(run);
    const boss = guardian.kind + (guardian.hard ? '+' : '');
    try {
      bot.play();
    } catch (error) {
      throw new Error(`Seed ${seed}, temple ${run.temple} (${boss}): ${(error as Error).message}`);
    }
    earned += w.player.coins - coins;
    coins = w.player.coins;
    const result = { temple: run.temple, atBoss: w.room.def.kind === 'boss', boss, earned, powers: w.powers.length, steps: run.steps + bot.steps };
    if (w.phase !== 'won') return { won: false, ...result };
    if (run.temple === FINAL_TEMPLE) return { won: true, ...result };

    run = afterTemple(run, { powers: w.powers, hp: w.player.hp, steps: bot.steps }, upgrades);
    const liked = ['damage', 'heart', 'critical'];
    run = chooseReward(run, Math.max(0, run.reward!.findIndex((id) => liked.includes(id))), upgrades);
    const { temple, offers } = shopOf(run);
    const shop = new World(temple, { powers: run.powers, upgrades, hp: run.hp, coins, offers });
    new Bot(shop, false).shop();
    if (shop.player.hp > heroStats(shop.powers, upgrades).maxHp || shop.player.coins < 0) throw new Error('Shop gave too much');
    coins = shop.player.coins;
    run = { ...run, powers: [...shop.powers], hp: shop.player.hp };
  }
}
