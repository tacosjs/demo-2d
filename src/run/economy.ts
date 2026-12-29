import type { Profile } from './save';
import { nextPrice, type UpgradeId } from './upgrades';

/** Dying costs half the wallet, rounded in Jim's favour. */
export const walletAfterDeath = (coins: number): number => Math.ceil(coins / 2);

/** Returns the profile with the upgrade bought, or null when it is maxed out or too expensive. */
export function buyUpgrade(profile: Profile, id: UpgradeId): Profile | null {
  const price = nextPrice(profile.upgrades, id);
  if (price === null || price > profile.coins) return null;
  return { ...profile, coins: profile.coins - price, upgrades: { ...profile.upgrades, [id]: profile.upgrades[id] + 1 } };
}

/** Jim keeps his upgrades, records and half of the coins he was carrying. The run is over. */
export function afterDeath(profile: Profile, carried: number): Profile {
  return { ...profile, coins: walletAfterDeath(carried), run: null };
}

/** Counts a beaten temple. The coins he carried out are safe from now on. */
export function afterClear(profile: Profile, carried: number, temple: number): Profile {
  const { records } = profile;
  return {
    ...profile,
    coins: carried,
    records: { ...records, templesCleared: records.templesCleared + 1, best: Math.max(records.best, temple) },
  };
}

/** Counts a run that beat the final boss. */
export function afterWin(profile: Profile, steps: number): Profile {
  const { records } = profile;
  return {
    ...profile,
    records: { ...records, wins: records.wins + 1, fastest: Math.min(records.fastest ?? Infinity, steps) },
  };
}
