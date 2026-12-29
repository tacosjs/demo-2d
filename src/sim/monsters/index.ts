import { enemyDamage, enemyHealthScale } from '../../run/scaling';
import type { EnemyContext } from '../context';
import type { Enemy } from '../entities';
import { DELTA, DIRS, distance, facingOf, towards, type Vec } from '../geometry';
import { clearLine, moveBox } from '../room';
import { cellOf } from '../geometry';
import type { MonsterKind } from '../types';

const BASE: Record<MonsterKind, { hp: number; damage: number }> = {
  chaser: { hp: 4, damage: 1 },
  shooter: { hp: 4, damage: 1 },
  charger: { hp: 6, damage: 2 },
};
/** Monsters stand still briefly when Jim walks in. */
const GRACE_STEPS = 35;

export function newMonster(id: number, kind: MonsterKind, at: Vec, temple: number): Enemy {
  const base = BASE[kind];
  const hp = base.hp * enemyHealthScale(temple);
  return {
    id, kind, x: at.x, y: at.y, hw: 5, hh: 5, hp, maxHp: hp, damage: enemyDamage(base.damage, temple),
    facing: 'down', state: 'wait', timer: GRACE_STEPS + (id % 4) * 6, aim: { x: 0, y: 0 },
    push: { x: 0, y: 0 }, flash: 0, z: 0, hard: false, count: 0, stage: 0, strike: null,
  };
}

function walk(e: Enemy, dir: Vec, speed: number, ctx: EnemyContext): boolean {
  e.facing = facingOf(dir, e.facing);
  return moveBox(e, dir.x * speed, dir.y * speed, ctx.solid);
}

const enter = (e: Enemy, state: string, timer: number) => {
  e.state = state;
  e.timer = timer;
};

function wander(e: Enemy, ctx: EnemyContext, speed: number): void {
  if (e.timer <= 0 || walk(e, e.aim, speed, ctx)) {
    const dir = DELTA[ctx.rng.pick(DIRS)];
    e.aim = ctx.rng.chance(0.25) ? { x: 0, y: 0 } : { ...dir };
    e.timer = ctx.rng.int(25, 60);
  }
}

function chaser(e: Enemy, ctx: EnemyContext): void {
  // Moves in hops: a short pause, then a burst.
  if (e.state === 'wait') {
    if (e.timer <= 0) enter(e, 'hop', 26);
  } else {
    walk(e, ctx.route(e), 1.05, ctx);
    if (e.timer <= 0) enter(e, 'wait', ctx.rng.int(10, 22));
  }
}

function shooter(e: Enemy, ctx: EnemyContext): void {
  const d = distance(e, ctx.player);
  if (e.state === 'aim') {
    e.facing = facingOf(towards(e, ctx.player), e.facing);
    if (e.timer <= 0) {
      ctx.shoot(e, towards(e, ctx.player), 1.7, e.damage);
      enter(e, 'reload', ctx.rng.int(70, 110));
    }
  } else if (e.state === 'reload') {
    // Backs away only while reloading; once ready it looks for a clear shot, even up close.
    if (d < 56 && e.timer > 0) {
      const away = towards(ctx.player, e);
      walk(e, away, 0.7, ctx);
    } else if (d > 110) walk(e, ctx.route(e), 0.55, ctx);
    if (e.timer <= 0) {
      if (clearLine(e, cellOf(ctx.player), ctx.solid)) enter(e, 'aim', 28);
      else walk(e, ctx.route(e), 0.6, ctx);
    }
  } else if (e.timer <= 0) enter(e, 'reload', ctx.rng.int(20, 60));
}

function charger(e: Enemy, ctx: EnemyContext): void {
  const { player } = ctx;
  switch (e.state) {
    case 'roam': {
      wander(e, ctx, 0.5);
      const near = distance(e, player) < 120;
      if (near && ctx.rng.chance(0.03) && clearLine(e, cellOf(player), ctx.solid)) {
        e.facing = facingOf(towards(e, player), e.facing);
        enter(e, 'windup', 32);
      }
      break;
    }
    case 'windup':
      e.facing = facingOf(towards(e, player), e.facing);
      if (e.timer <= 0) {
        e.aim = towards(e, player);
        ctx.emit('charge', e);
        enter(e, 'charge', 48);
      }
      break;
    case 'charge':
      if (walk(e, e.aim, 2.7, ctx)) enter(e, 'stunned', 55);
      else if (e.timer <= 0) enter(e, 'stunned', 25);
      break;
    default:
      if (e.timer <= 0) enter(e, 'roam', 0);
  }
}

const BRAINS: Record<MonsterKind, (e: Enemy, ctx: EnemyContext) => void> = { chaser, shooter, charger };

export function stepMonster(e: Enemy, ctx: EnemyContext): void {
  e.timer--;
  BRAINS[e.kind as MonsterKind](e, ctx);
}
