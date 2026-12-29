import { enemyDamage, enemyHealthScale } from '../../run/scaling';
import type { EnemyContext } from '../context';
import type { Enemy } from '../entities';
import type { Vec } from '../geometry';
import type { BossKind, Temple } from '../types';
import { stepBamboo } from './bamboo';
import { enter } from './common';
import { stepRaccoon } from './raccoon';
import { stepSamurai } from './samurai';
import { stepSlime } from './slime';

/** Health is for temple 1 and grows with the temple number. */
const BASE: Record<BossKind, { hp: number; hw: number; hh: number }> = {
  raccoon: { hp: 48, hw: 15, hh: 11 },
  slime: { hp: 46, hw: 17, hh: 10 },
  bamboo: { hp: 44, hw: 13, hh: 11 },
  samurai: { hp: 60, hw: 14, hh: 11 },
};
const BRAINS: Record<BossKind, (e: Enemy, ctx: EnemyContext) => void> = {
  raccoon: stepRaccoon, slime: stepSlime, bamboo: stepBamboo, samurai: stepSamurai,
};

export function newBoss({ kind, hard }: Temple['guardian'], id: number, at: Vec, temple: number): Enemy {
  const base = BASE[kind];
  const hp = base.hp * enemyHealthScale(temple);
  return {
    id, kind, hard, x: at.x, y: at.y, hw: base.hw, hh: base.hh, hp, maxHp: hp, damage: enemyDamage(2, temple),
    facing: 'down', state: 'wake', timer: 80, aim: { x: 0, y: 0 }, push: { x: 0, y: 0 }, flash: 0, z: 0,
    count: 0, stage: 0, strike: null,
  };
}

/** Every boss starts by standing still, then walks and picks attacks. */
export function stepBoss(e: Enemy, ctx: EnemyContext): void {
  e.timer--;
  if (e.state === 'wake') {
    if (e.timer <= 0) enter(e, 'walk', 45);
  } else BRAINS[e.kind as BossKind](e, ctx);
}
