export type UpgradeId = 'heart' | 'damage' | 'speed' | 'starter';
export type Upgrades = Record<UpgradeId, number>;
export const NO_UPGRADES: Upgrades = { heart: 0, damage: 0, speed: 0, starter: 0 };

/** Permanent, bought before a run. One price per level, so the list length is also the cap. */
export const UPGRADES: Record<UpgradeId, { name: string; text: string; prices: readonly number[] }> = {
  heart: { name: 'Tough', text: 'One more heart', prices: [30, 70, 120] },
  damage: { name: 'Strong', text: 'Sword damage +10%', prices: [25, 45, 75, 110, 160] },
  speed: { name: 'Quick', text: 'Move 4% faster', prices: [25, 55, 90] },
  starter: { name: 'Prepared', text: 'Start each run with a power', prices: [100] },
};
export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];

/** Price of the next level, or null when it is maxed out. */
export const nextPrice = (upgrades: Upgrades, id: UpgradeId): number | null => UPGRADES[id].prices[upgrades[id]] ?? null;
