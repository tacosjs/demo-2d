import type { EnemyContext } from '../context';
import type { Enemy } from '../entities';
import { facingOf, TILE, towards } from '../geometry';
import { moveBox } from '../room';
import { enter, isAngry, lighter, ring, startJump, stepJump, walkTowards } from './common';

/**
 * Stomps after Jim, then jumps and lands with a ring of rocks, or charges and is stunned
 * against the wall. When angry it speeds up, throws more rocks and calls monsters.
 */
export function stepRaccoon(e: Enemy, ctx: EnemyContext): void {
  const angry = isAngry(e);
  const { player, rng } = ctx;
  switch (e.state) {
    case 'walk':
      walkTowards(e, player, angry ? 0.75 : 0.5, ctx);
      if (e.timer > 0) break;
      if (angry && ctx.room.enemies.length === 1 && rng.chance(0.4)) enter(e, 'call', 45);
      else enter(e, rng.chance(0.55) ? 'crouch' : 'windup', angry ? 28 : 40);
      break;
    case 'crouch':
      if (e.timer <= 0) startJump(e, player);
      break;
    case 'jump':
      if (!stepJump(e, 44)) break;
      ctx.emit('slam', e);
      ring(e, ctx, angry ? 12 : 8, rng.next() * Math.PI, 1.5, lighter(e));
      enter(e, 'rest', angry ? 35 : 55);
      break;
    case 'windup':
      e.facing = facingOf(towards(e, player), e.facing);
      if (e.timer > 0) break;
      e.aim = towards(e, player);
      ctx.emit('charge', e);
      enter(e, 'charge', 110);
      break;
    case 'charge':
      if (!moveBox(e, e.aim.x * 2.6, e.aim.y * 2.6, ctx.solid) && e.timer > 0) break;
      ctx.emit('slam', e);
      enter(e, 'stunned', angry ? 60 : 85);
      break;
    case 'call':
      if (e.timer > 0) break;
      for (const x of [3, 17]) ctx.summon('chaser', { x: x * TILE, y: 5.5 * TILE });
      enter(e, 'walk', 70);
      break;
    default:
      if (e.timer <= 0) enter(e, 'walk', angry ? 45 : 75);
  }
}
