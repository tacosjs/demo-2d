import type { EnemyContext } from '../context';
import type { Enemy } from '../entities';
import { TILE } from '../geometry';
import { enter, isAngry, lighter, ring, startJump, stepJump } from './common';

const HOPS = 3;
const HOP_STEPS = 30;

/**
 * Hops at Jim three times, splashing on each landing, then lies flat and tired: the moment to
 * strike. Loses a chunk of itself as small slimes at two thirds and one third of its health.
 */
export function stepSlime(e: Enemy, ctx: EnemyContext): void {
  const angry = isAngry(e);
  switch (e.state) {
    case 'walk':
      if (e.timer <= 0) enter(e, 'crouch', angry ? 16 : 24);
      break;
    case 'crouch':
      if (e.timer <= 0) startJump(e, ctx.player, HOP_STEPS);
      break;
    case 'jump': {
      if (!stepJump(e, 34, HOP_STEPS)) break;
      ctx.emit('slam', e);
      e.count++;
      const last = e.count % HOPS === 0;
      ring(e, ctx, last ? (angry ? 12 : 8) : angry ? 6 : 4, (e.count * Math.PI) / 7, 1.35, lighter(e));
      const lost = 1 - e.hp / e.maxHp;
      if (e.stage < 2 && lost >= (e.stage + 1) / 3) {
        e.stage++;
        for (let i = 0; i < (e.hard ? 3 : 2); i++) ctx.summon('chaser', { x: [3, 17, 10][i] * TILE, y: [5.5, 5.5, 2.5][i] * TILE });
      }
      enter(e, last ? 'tired' : 'walk', last ? (angry ? 75 : 100) : 6);
      break;
    }
    default:
      if (e.timer <= 0) enter(e, 'walk', 20);
  }
}
