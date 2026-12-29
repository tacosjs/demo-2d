import type { Device } from './input/input';
import type { PowerId, PowerUpKind } from './sim/types';

export type Screen = 'loading' | 'title' | 'playing' | 'paused' | 'found' | 'dead' | 'won' | 'error';
export interface MapRoom {
  id: number;
  gx: number;
  gy: number;
  seen: 'visited' | 'known';
  kind: 'plain' | 'boss' | 'treasure' | 'puzzle';
  here: boolean;
  links: { dx: number; dy: number; locked: boolean }[];
}
/** Everything the React screens show. */
export interface Snapshot {
  screen: Screen;
  device: Device;
  muted: boolean;
  seed: number;
  hp: number;
  maxHp: number;
  coins: number;
  keys: number;
  powerUp: { kind: PowerUpKind; seconds: number } | null;
  powers: PowerId[];
  found: PowerId | null;
  prompt: string | null;
  bossHp: number | null;
  map: MapRoom[];
  wallet: number;
  coinsLost: number;
  menuIndex: number;
}
export const INITIAL: Snapshot = {
  screen: 'loading', device: 'keyboard', muted: false, seed: 0, hp: 8, maxHp: 8, coins: 0, keys: 0, powerUp: null,
  powers: [], found: null, prompt: null, bossHp: null, map: [], wallet: 0, coinsLost: 0, menuIndex: 0,
};

/** Holds one snapshot and tells React only when something shown has changed. */
export class Store {
  private value = INITIAL;
  private text = JSON.stringify(INITIAL);
  private listeners = new Set<() => void>();

  readonly get = (): Snapshot => this.value;
  readonly subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  set(next: Snapshot): void {
    const text = JSON.stringify(next);
    if (text === this.text) return;
    this.text = text;
    this.value = next;
    for (const fn of this.listeners) fn();
  }
}
