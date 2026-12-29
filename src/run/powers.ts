import type { PowerId } from '../sim/types';
import { NO_UPGRADES, type Upgrades } from './upgrades';

export interface PowerInfo {
  name: string;
  text: string;
}
export const POWERS: Record<PowerId, PowerInfo> = {
  damage: { name: 'Sharp Edge', text: 'Sword damage +35%' },
  heart: { name: 'Big Heart', text: 'One more heart' },
  speed: { name: 'Light Boots', text: 'Move 10% faster' },
  reach: { name: 'Long Blade', text: 'Sword reach +20%' },
  roll: { name: 'Acrobat', text: 'Roll again 25% sooner' },
  critical: { name: 'Keen Eye', text: '+15% chance of double damage' },
  coins: { name: 'Golden Touch', text: 'Coins are worth 50% more' },
  heal: { name: 'Second Wind', text: 'Heal half a heart when a room is cleared' },
};
export const POWER_IDS = Object.keys(POWERS) as PowerId[];

export interface HeroStats {
  /** In half hearts. */
  maxHp: number;
  damage: number;
  speed: number;
  reach: number;
  rollCooldown: number;
  critical: number;
  /** What one coin on the ground adds to the wallet. */
  coinValue: number;
  healOnClear: number;
}

/** Powers stack: holding the same one twice counts twice. Upgrades are smaller and permanent. */
export function heroStats(powers: readonly PowerId[], upgrades: Upgrades = NO_UPGRADES): HeroStats {
  const n = (id: PowerId) => powers.filter((p) => p === id).length;
  return {
    maxHp: 8 + 2 * (n('heart') + upgrades.heart),
    damage: 2 * (1 + 0.35 * n('damage') + 0.1 * upgrades.damage),
    speed: 1.35 * Math.min(1.6, 1 + 0.1 * n('speed') + 0.04 * upgrades.speed),
    reach: 18 * Math.min(2, 1 + 0.2 * n('reach')),
    rollCooldown: Math.round(32 * 0.75 ** n('roll')),
    critical: Math.min(0.75, 0.05 + 0.15 * n('critical')),
    coinValue: 2 * (1 + 0.5 * n('coins')),
    healOnClear: n('heal'),
  };
}
