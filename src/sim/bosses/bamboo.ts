import type { EnemyContext } from '../context';
import type { Enemy } from '../entities';
import { facingOf, towards } from '../geometry';
import { enter, isAngry, lighter, walkTowards } from './common';

/**
 * Slow, but fills the room: aimed fans of shots, a turning spray, and spikes that chase Jim's
 * footsteps. Each attack ends with a pause up close.
 */
export function stepBamboo(e: Enemy, ctx: EnemyContext): void {
  const angry = isAngry(e);
  const { player, rng } = ctx;
  switch (e.state) {
    case 'walk':
      walkTowards(e, player, angry ? 0.55 : 0.4, ctx);
      if (e.timer <= 0) {
        // Never the same attack twice running.
        e.stage = (e.stage + rng.int(1, 2)) % 3;
        enter(e, 'windup', angry ? 28 : 38);
      }
      break;
    case 'windup':
      e.facing = facingOf(towards(e, player), e.facing);
      if (e.timer > 0) break;
      e.count = 0;
      if (e.stage === 0) enter(e, 'fan', angry ? 70 : 50);
      else if (e.stage === 1) enter(e, 'spray', angry ? 110 : 84);
      else enter(e, 'spikes', angry ? 104 : 80);
      break;
    case 'fan':
      if (e.timer % 24 === 1) {
        const aim = towards(e, player);
        const middle = Math.atan2(aim.y, aim.x);
        const side = angry ? 3 : 2;
        for (let i = -side; i <= side; i++) {
          const a = middle + i * 0.3;
          ctx.shoot(e, { x: Math.cos(a), y: Math.sin(a) }, 1.7, lighter(e));
        }
      }
      if (e.timer <= 0) enter(e, 'tired', angry ? 50 : 70);
      break;
    case 'spray':
      if (e.timer % 8 === 0) {
        const arms = angry ? 3 : 2;
        for (let i = 0; i < arms; i++) {
          const a = e.count * 0.33 + (i / arms) * Math.PI * 2;
          ctx.shoot(e, { x: Math.cos(a), y: Math.sin(a) }, 1.35, lighter(e));
        }
        e.count++;
      }
      if (e.timer <= 0) enter(e, 'tired', angry ? 50 : 70);
      break;
    case 'spikes':
      if (e.timer % 16 === 0) ctx.hazard(player, angry ? 34 : 42, e.damage);
      if (e.timer <= 0) enter(e, 'tired', angry ? 50 : 70);
      break;
    default:
      if (e.timer <= 0) enter(e, 'walk', angry ? 45 : 70);
  }
}
