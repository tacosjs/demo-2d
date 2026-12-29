import type { Enemy, Projectile } from './entities';
import type { Vec } from './geometry';
import type { Player } from './player';
import type { Rng } from './rng';
import type { RoomState, SolidAt } from './room';
import type { GameEventType, MonsterKind } from './types';

/** What enemies may see and do. */
export interface EnemyContext {
  room: RoomState;
  player: Player;
  rng: Rng;
  solid: SolidAt;
  /** Unit direction leading around obstacles to the player. */
  route(from: Vec): Vec;
  shoot(from: Vec, dir: Vec, speed: number, damage: number): Projectile;
  summon(kind: MonsterKind, at: Vec): Enemy;
  /** Marks a spot that bursts out of the floor after a delay. */
  hazard(at: Vec, delay: number, damage: number): void;
  emit(type: GameEventType, at: Vec): void;
}
