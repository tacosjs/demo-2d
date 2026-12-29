import { enemyDamage, enemyHealthScale } from '../../run/scaling';
import type { EnemyContext } from '../context';
import type { Enemy } from '../entities';
import { facingOf, TILE, towards, type Vec } from '../geometry';
import { moveBox } from '../room';

const JUMP_STEPS = 38;

export function newRaccoon(id: number, at: Vec, temple: number): Enemy {
  const hp = 48 * enemyHealthScale(temple);
  return {
    id, kind: 'raccoon', x: at.x, y: at.y, hw: 15, hh: 11, hp, maxHp: hp, damage: enemyDamage(2, temple),
    facing: 'down', state: 'wake', timer: 80, aim: { x: 0, y: 0 }, push: { x: 0, y: 0 }, flash: 0, z: 0,
  };
}

const enter = (e: Enemy, state: string, timer: number) => {
  e.state = state;
  e.timer = timer;
};

/**
 * Stomps after Jim, then picks an attack. Every attack has a visible wind-up:
 * a jump that lands with a ring of rocks, or a charge that leaves it stunned against the wall.
 * Below half health it speeds up, throws more rocks and calls monsters.
 */
export function stepRaccoon(e: Enemy, ctx: EnemyContext): void {
  const angry = e.hp <= e.maxHp / 2;
  const { player, rng } = ctx;
  e.timer--;
  switch (e.state) {
    case 'wake':
      if (e.timer <= 0) enter(e, 'walk', 60);
      break;
    case 'walk': {
      const dir = towards(e, player);
      e.facing = facingOf(dir, e.facing);
      moveBox(e, dir.x * (angry ? 0.75 : 0.5), dir.y * (angry ? 0.75 : 0.5), ctx.solid);
      if (e.timer > 0) break;
      const minions = ctx.room.enemies.length - 1;
      if (angry && minions === 0 && rng.chance(0.4)) enter(e, 'call', 45);
      else enter(e, rng.chance(0.55) ? 'crouch' : 'windup', angry ? 28 : 40);
      break;
    }
    case 'crouch':
      if (e.timer <= 0) {
        // Land inside the walls, wherever Jim is standing now.
        e.aim = {
          x: Math.min(17 * TILE, Math.max(3 * TILE, player.x)),
          y: Math.min(8.5 * TILE, Math.max(2.5 * TILE, player.y)),
        };
        enter(e, 'jump', JUMP_STEPS);
      }
      break;
    case 'jump': {
      const left = Math.max(1, e.timer + 1);
      e.x += (e.aim.x - e.x) / left;
      e.y += (e.aim.y - e.y) / left;
      e.z = Math.sin((Math.PI * Math.max(0, e.timer)) / JUMP_STEPS) * 44;
      if (e.timer <= 0) {
        e.z = 0;
        ctx.emit('slam', e);
        const rocks = angry ? 12 : 8;
        const turn = rng.next() * Math.PI;
        for (let i = 0; i < rocks; i++) {
          const a = turn + (i / rocks) * Math.PI * 2;
          ctx.shoot(e, { x: Math.cos(a), y: Math.sin(a) }, 1.5, Math.max(1, e.damage - 1));
        }
        enter(e, 'rest', angry ? 35 : 55);
      }
      break;
    }
    case 'windup':
      e.facing = facingOf(towards(e, player), e.facing);
      if (e.timer <= 0) {
        e.aim = towards(e, player);
        ctx.emit('charge', e);
        enter(e, 'charge', 110);
      }
      break;
    case 'charge':
      if (moveBox(e, e.aim.x * 2.6, e.aim.y * 2.6, ctx.solid) || e.timer <= 0) {
        ctx.emit('slam', e);
        enter(e, 'stunned', angry ? 60 : 85);
      }
      break;
    case 'call':
      if (e.timer <= 0) {
        for (const x of [3, 17]) ctx.summon('chaser', { x: x * TILE, y: 5.5 * TILE });
        enter(e, 'walk', 70);
      }
      break;
    default:
      if (e.timer <= 0) enter(e, 'walk', angry ? 45 : 75);
  }
}
