import type { Cell, Dir, Vec } from './geometry';

export type RoomKind = 'start' | 'monster' | 'blocks' | 'crystal' | 'beam' | 'treasure' | 'boss' | 'shop';
export const PUZZLE_KINDS = ['blocks', 'crystal', 'beam'] as const;
export type MonsterKind = 'chaser' | 'shooter' | 'charger';
export const BOSS_KINDS = ['raccoon', 'slime', 'bamboo', 'samurai'] as const;
export type BossKind = (typeof BOSS_KINDS)[number];
export type EnemyKind = MonsterKind | BossKind;
export type PowerUpKind = 'speed' | 'double' | 'shield';
export type DropKind = 'heart' | 'coin' | 'key' | PowerUpKind;
export type PowerId =
  | 'damage' | 'heart' | 'speed' | 'reach' | 'roll' | 'critical' | 'coins' | 'heal';
export type Colour = 'red' | 'blue';
export type MirrorShape = '/' | '\\';

export interface Door {
  to: number;
  /** Identifies the lock shared by both sides of this door, or null when it needs no key. */
  lock: number | null;
}

export interface MonsterSpawn extends Cell {
  kind: MonsterKind;
}

/** A generated room. Never changes during play. */
export interface RoomDef {
  id: number;
  gx: number;
  gy: number;
  kind: RoomKind;
  template: string;
  doors: Partial<Record<Dir, Door>>;
  /** The door leading back towards the start, or null for the start room. */
  back: Dir | null;
  /** 11 rows of 20 characters, borders included. See gen/templates for the characters. */
  grid: readonly string[];
  spawns: readonly MonsterSpawn[];
  /** The last monster defeated here drops a small key. */
  hasKey: boolean;
  /** Which raised barrier colour the room starts with. */
  raised: Colour;
  /** Starting mirror shapes, in reading order. */
  mirrors: readonly MirrorShape[];
}

export interface Temple {
  seed: number;
  number: number;
  rooms: readonly RoomDef[];
  start: number;
  boss: number;
  /** Which boss waits at the end. Hard ones fight as if already below half health. */
  guardian: { kind: BossKind; hard: boolean };
}

/** Something for sale in a shop. */
export interface Offer extends Cell {
  item: PowerId | 'heartRefill' | 'potion';
  price: number;
  stock: number;
}

/** What the player is asking for during one step. Buttons are true only on the step they are pressed. */
export interface ActionState {
  x: number;
  y: number;
  attack: boolean;
  roll: boolean;
  interact: boolean;
}
export const NO_INPUT: ActionState = { x: 0, y: 0, attack: false, roll: false, interact: false };

export type GameEventType =
  | 'swing' | 'roll' | 'hit' | 'crit' | 'enemyDead' | 'hurt' | 'blocked' | 'playerDead' | 'pickup'
  | 'push' | 'plate' | 'reset' | 'crystal' | 'denied' | 'mirror' | 'solved' | 'doorsOpen' | 'doorsShut'
  | 'unlock' | 'needKey' | 'chest' | 'shoot' | 'slam' | 'charge' | 'bossDead' | 'spikes' | 'slash' | 'buy' | 'noCoins' | 'enterBoss' | 'won';

export interface GameEvent extends Vec {
  type: GameEventType;
  value?: number;
  what?: string;
}
