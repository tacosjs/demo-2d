import { POWER_IDS } from './powers';
import type { Run } from './run';
import { NO_UPGRADES, UPGRADE_IDS, UPGRADES, type Upgrades } from './upgrades';

export interface Records {
  wins: number;
  templesCleared: number;
  /** Highest temple number cleared in one run. */
  best: number;
  /** Shortest winning run, in 60ths of a second. */
  fastest: number | null;
}
/** Everything kept in the browser. */
export interface Profile {
  version: 2;
  coins: number;
  upgrades: Upgrades;
  records: Records;
  /** A run waiting in the reward screen or shop between two temples. */
  run: Run | null;
}
export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
const KEY = 'jims-temples';
export const newProfile = (): Profile => ({
  version: 2, coins: 0, upgrades: { ...NO_UPGRADES }, records: { wins: 0, templesCleared: 0, best: 0, fastest: null }, run: null,
});

const count = (v: unknown, max = Number.MAX_SAFE_INTEGER): number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 ? Math.min(v, max) : 0;
const isPowers = (v: unknown): v is Run['powers'] => Array.isArray(v) && v.every((id) => POWER_IDS.includes(id));

/** Returns the run only if every part is usable, since a damaged one could not be continued. */
function readRun(v: any): Run | null {
  if (!v || typeof v !== 'object') return null;
  const stockOk = v.stock === null || (Array.isArray(v.stock) && v.stock.every((n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0));
  const rewardOk = v.reward === null || (isPowers(v.reward) && v.reward.length > 0);
  if (!count(v.seed) || count(v.temple) < 2 || !count(v.hp) || !isPowers(v.powers) || !stockOk || !rewardOk) return null;
  return {
    seed: v.seed, temple: v.temple, powers: v.powers, hp: v.hp, steps: count(v.steps), endless: v.endless === true,
    reward: v.reward, stock: v.stock,
  };
}

/** Falls back to defaults for anything missing or unusable, and carries over saves from the first version. */
export function loadProfile(store: Store): Profile {
  const profile = newProfile();
  try {
    const data = JSON.parse(store.getItem(KEY) ?? 'null');
    if (data?.version !== 1 && data?.version !== 2) return profile;
    profile.coins = count(data.coins);
    profile.records.templesCleared = count(data.version === 1 ? data.templesCleared : data.records?.templesCleared);
    if (data.version === 2) {
      for (const id of UPGRADE_IDS) profile.upgrades[id] = count(data.upgrades?.[id], UPGRADES[id].prices.length);
      profile.records.wins = count(data.records?.wins);
      profile.records.best = count(data.records?.best);
      profile.records.fastest = count(data.records?.fastest) || null;
      profile.run = readRun(data.run);
    }
  } catch {
    // Unreadable storage or damaged JSON: start fresh.
  }
  return profile;
}

/** Returns false when the browser refuses to store data, for example in some private windows. */
export function saveProfile(store: Store, profile: Profile): boolean {
  try {
    store.setItem(KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}
