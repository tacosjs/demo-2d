import type { HeroStats } from '../run/powers';
import type { Enemy } from './entities';
import { towards, type Box } from './geometry';
import { HURT_STEPS, isInvulnerable, type Player } from './player';
import type { Rng } from './rng';
import { BOSS_KINDS } from './types';

export const isBoss = (e: Enemy): boolean => (BOSS_KINDS as readonly string[]).includes(e.kind);

export function swordDamage(player: Player, stats: HeroStats, rng: Rng): { amount: number; critical: boolean } {
  const critical = rng.chance(stats.critical);
  const boost = player.powerUps.double ? 2 : 1;
  return { amount: stats.damage * boost * (critical ? 2 : 1), critical };
}

export function hitEnemy(enemy: Enemy, from: Box, amount: number): void {
  enemy.hp -= amount;
  enemy.flash = 8;
  const dir = towards(from, enemy);
  const force = isBoss(enemy) ? 0.6 : 4.2;
  enemy.push = { x: dir.x * force, y: dir.y * force };
}

/** Returns what happened: nothing while rolling, "blocked" by a shield, or "hurt". */
export function hitPlayer(player: Player, from: Box, amount: number): 'none' | 'blocked' | 'hurt' {
  if (player.powerUps.shield && !player.hurt && !player.roll) {
    player.hurt = 20;
    return 'blocked';
  }
  if (isInvulnerable(player)) return 'none';
  player.hp = Math.max(0, player.hp - amount);
  player.hurt = HURT_STEPS;
  player.swing = 0;
  const dir = towards(from, player);
  player.push = { x: dir.x * 3.6, y: dir.y * 3.6 };
  return 'hurt';
}
