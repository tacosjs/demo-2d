import type { HeroStats } from '../run/powers';
import type { Drop } from './entities';
import type { Vec } from './geometry';
import { POWER_UP_MAX_STEPS, POWER_UP_STEPS, type Player } from './player';
import type { Rng } from './rng';
import type { DropKind, PowerUpKind } from './types';

const POWER_UPS: readonly PowerUpKind[] = ['speed', 'double', 'shield'];

/** What an ordinary monster leaves behind; null for nothing. */
export function rollLoot(rng: Rng): DropKind | null {
  const n = rng.next();
  if (n < 0.24) return 'heart';
  if (n < 0.74) return 'coin';
  if (n < 0.83) return rng.pick(POWER_UPS);
  return null;
}

export const newDrop = (id: number, kind: DropKind, at: Vec): Drop => ({ id, kind, x: at.x, y: at.y, hw: 6, hh: 6, age: 0 });

/** Applies a drop. Returns false when it should stay on the ground, such as a heart at full health. */
export function collect(player: Player, kind: DropKind, stats: HeroStats): boolean {
  switch (kind) {
    case 'heart':
      if (player.hp >= stats.maxHp) return false;
      player.hp = Math.min(stats.maxHp, player.hp + 2);
      return true;
    case 'coin':
      player.coins += Math.ceil(stats.coinValue);
      return true;
    case 'key':
      player.keys++;
      return true;
    default:
      player.powerUps[kind] = Math.min(POWER_UP_MAX_STEPS, (player.powerUps[kind] ?? 0) + POWER_UP_STEPS);
      return true;
  }
}
