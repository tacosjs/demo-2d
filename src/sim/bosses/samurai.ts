import type { EnemyContext } from '../context';
import type { Enemy } from '../entities';
import { ROOM_H, ROOM_W, TILE, towards } from '../geometry';
import { moveBox } from '../room';
import { enter, isAngry, lighter, ring, walkTowards } from './common';

const DASH_STEPS = 20;
const SLASH_STEPS = 16;

/**
 * The final boss. Dashes in and sweeps both swords, sends out rings of blades, or calls spikes
 * along the row and column Jim stands in. When angry it chains two dashes and calls help once.
 */
export function stepSamurai(e: Enemy, ctx: EnemyContext): void {
  const angry = isAngry(e);
  const { player, rng } = ctx;
  e.strike = null;
  switch (e.state) {
    case 'walk':
      walkTowards(e, player, angry ? 0.85 : 0.6, ctx);
      if (e.timer > 0) break;
      e.count = 0;
      if (angry && !e.stage) {
        e.stage = 1;
        enter(e, 'call', 50);
      } else {
        const roll = rng.next();
        if (roll < 0.5) enter(e, 'windup', angry ? 26 : 36);
        else enter(e, roll < 0.75 ? 'blades' : 'cross', angry ? 74 : 60);
      }
      break;
    case 'windup':
      e.facing = player.x < e.x ? 'left' : 'right';
      if (e.timer > 0) break;
      e.aim = towards(e, player);
      ctx.emit('charge', e);
      enter(e, 'dash', DASH_STEPS);
      break;
    case 'dash': {
      const close = Math.hypot(player.x - e.x, player.y - e.y) < 30;
      if (!moveBox(e, e.aim.x * 3.6, e.aim.y * 3.6, ctx.solid) && !close && e.timer > 0) break;
      ctx.emit('slash', e);
      enter(e, 'slash', SLASH_STEPS);
      break;
    }
    case 'slash':
      if (e.timer > SLASH_STEPS - 8) {
        const side = e.facing === 'left' ? -1 : 1;
        e.strike = { x: e.x + side * 12, y: e.y + 4, hw: 30, hh: 20 };
      }
      if (e.timer > 0) break;
      if (angry && ++e.count < 2) enter(e, 'windup', 18);
      else enter(e, 'tired', angry ? 60 : 80);
      break;
    case 'blades':
      // Each ring is turned by half a gap, so the way through moves.
      if (e.timer % 24 === 2) ring(e, ctx, angry ? 14 : 10, (++e.count * Math.PI) / (angry ? 14 : 10), 1.45, lighter(e));
      if (e.timer <= 0) enter(e, 'tired', 55);
      break;
    case 'cross':
      if (e.timer === 40 || (angry && e.timer === 14)) {
        for (let x = 1.5 * TILE; x < ROOM_W - TILE; x += TILE * 1.5) ctx.hazard({ x, y: player.y }, 44, e.damage);
        for (let y = 1.5 * TILE; y < ROOM_H - TILE; y += TILE * 1.5) {
          if (Math.abs(y - player.y) > 12) ctx.hazard({ x: player.x, y }, 44, e.damage);
        }
      }
      if (e.timer <= 0) enter(e, 'tired', 50);
      break;
    case 'call':
      if (e.timer > 0) break;
      ctx.summon('charger', { x: 3 * TILE, y: 5.5 * TILE });
      ctx.summon('shooter', { x: 17 * TILE, y: 5.5 * TILE });
      enter(e, 'walk', 60);
      break;
    default:
      if (e.timer <= 0) enter(e, 'walk', angry ? 40 : 65);
  }
}
