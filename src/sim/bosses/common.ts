import type { EnemyContext } from '../context';
import type { Enemy } from '../entities';
import { TILE, towards, facingOf, type Vec } from '../geometry';
import { moveBox } from '../room';

export const enter = (e: Enemy, state: string, timer: number): void => {
  e.state = state;
  e.timer = timer;
};

/** Below half health, or from the start for the hard version. */
export const isAngry = (e: Enemy): boolean => e.hard || e.hp <= e.maxHp / 2;

export function walkTowards(e: Enemy, target: Vec, speed: number, ctx: EnemyContext): void {
  const dir = towards(e, target);
  e.facing = facingOf(dir, e.facing);
  moveBox(e, dir.x * speed, dir.y * speed, ctx.solid);
}

export const JUMP_STEPS = 38;

/** Picks the landing spot: where Jim stands now, kept away from the walls. */
export function startJump(e: Enemy, at: Vec, steps = JUMP_STEPS): void {
  e.aim = {
    x: Math.min(17 * TILE, Math.max(3 * TILE, at.x)),
    y: Math.min(8.5 * TILE, Math.max(2.5 * TILE, at.y)),
  };
  enter(e, 'jump', steps);
}

/** Moves along the jump. Returns true on landing. */
export function stepJump(e: Enemy, height: number, steps = JUMP_STEPS): boolean {
  const left = Math.max(1, e.timer + 1);
  e.x += (e.aim.x - e.x) / left;
  e.y += (e.aim.y - e.y) / left;
  e.z = Math.sin((Math.PI * Math.max(0, e.timer)) / steps) * height;
  if (e.timer > 0) return false;
  e.z = 0;
  return true;
}

/** Shots in all directions, turned by an angle. */
export function ring(e: Enemy, ctx: EnemyContext, shots: number, turn: number, speed: number, damage: number): void {
  for (let i = 0; i < shots; i++) {
    const a = turn + (i / shots) * Math.PI * 2;
    ctx.shoot(e, { x: Math.cos(a), y: Math.sin(a) }, speed, damage);
  }
}

export const lighter = (e: Enemy): number => Math.max(1, e.damage - 1);
