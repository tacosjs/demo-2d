import type { Device } from './input/input';
import type { Records } from './run/save';
import type { PowerId, PowerUpKind } from './sim/types';

export type Screen = 'loading' | 'title' | 'upgrades' | 'reward' | 'playing' | 'paused' | 'found' | 'dead' | 'won' | 'error';
export interface MapRoom {
  id: number;
  gx: number;
  gy: number;
  seen: 'visited' | 'known';
  kind: 'plain' | 'boss' | 'treasure' | 'puzzle';
  here: boolean;
  links: { dx: number; dy: number; locked: boolean }[];
}
export interface MenuItem {
  label: string;
  detail?: string;
  /** Name of a picture. */
  icon?: string;
  price?: number;
  disabled?: boolean;
}
/** Everything the React screens show. */
export interface Snapshot {
  screen: Screen;
  device: Device;
  menu: MenuItem[];
  menuIndex: number;
  wallet: number;
  records: Records;
  /** Saving is impossible, for example in some private windows. */
  unsaved: boolean;
  /** The current temple or shop; null on the title and upgrade screens. */
  play: {
    seed: number;
    temple: number;
    shop: boolean;
    hp: number;
    maxHp: number;
    coins: number;
    keys: number;
    powerUps: { kind: PowerUpKind; seconds: number }[];
    powers: PowerId[];
    found: PowerId | null;
    prompt: string | null;
    /** What the goods in front of Jim do. */
    goods: { name: string; text: string } | null;
    boss: { name: string; percent: number } | null;
    map: MapRoom[];
    /** Price tags, in game pixels from the top left of the room. */
    tags: { x: number; y: number; text: string; affordable: boolean }[];
  } | null;
  /** How the last run ended. */
  end: { temple: number; coinsLost: number; steps: number } | null;
}
export const INITIAL: Snapshot = {
  screen: 'loading', device: 'keyboard', menu: [], menuIndex: 0, wallet: 0,
  records: { wins: 0, templesCleared: 0, best: 0, fastest: null }, unsaved: false, play: null, end: null,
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
