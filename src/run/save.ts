/** What survives between runs. */
export interface Profile {
  version: 1;
  coins: number;
  templesCleared: number;
}
export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
const KEY = 'jims-temples';
export const newProfile = (): Profile => ({ version: 1, coins: 0, templesCleared: 0 });

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** Falls back to a new profile when nothing is stored or the stored data is unusable. */
export function loadProfile(store: Store): Profile {
  try {
    const data = JSON.parse(store.getItem(KEY) ?? 'null');
    if (data?.version === 1 && isCount(data.coins) && isCount(data.templesCleared)) {
      return { version: 1, coins: data.coins, templesCleared: data.templesCleared };
    }
  } catch {
    // Unreadable storage or damaged JSON: start fresh.
  }
  return newProfile();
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
