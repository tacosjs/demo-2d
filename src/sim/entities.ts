import type { Box, Dir, Vec } from './geometry';
import type { DropKind, EnemyKind } from './types';

export interface Enemy extends Box {
  id: number;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  /** In half hearts. */
  damage: number;
  facing: Dir;
  state: string;
  /** Steps left in the current state. */
  timer: number;
  /** Direction or target remembered by the current state. */
  aim: Vec;
  push: Vec;
  flash: number;
  /** Height above the floor, for jumps. Enemies in the air cannot hit or be hit. */
  z: number;
  /** Bosses only: the harder version. */
  hard: boolean;
  /** Bosses only: counts hops, shots or dashes within an attack. */
  count: number;
  /** Bosses only: how many times it has changed with lost health. */
  stage: number;
  /** An area this enemy is striking right now, besides its own body. */
  strike: Box | null;
}
/** A marked spot on the floor that bursts after a delay. */
export interface Hazard extends Box {
  delay: number;
  /** Steps it stays dangerous after bursting. */
  left: number;
  damage: number;
}
export interface Projectile extends Box {
  vx: number;
  vy: number;
  damage: number;
  life: number;
}
export interface Drop extends Box {
  id: number;
  kind: DropKind;
  age: number;
}
