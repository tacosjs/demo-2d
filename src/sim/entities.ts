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
