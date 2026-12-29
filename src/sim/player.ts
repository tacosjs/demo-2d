import type { HeroStats } from '../run/powers';
import { DELTA, type Box, type Dir, type Vec } from './geometry';
import type { PowerUpKind } from './types';

export const SWING_STEPS = 14;
export const ROLL_STEPS = 17;
const ROLL_SAFE_STEPS = 15;
export const HURT_STEPS = 60;
export const POWER_UP_STEPS = 600;
/** Picking up the same kind again adds time, up to this much. */
export const POWER_UP_MAX_STEPS = 1200;
const BUFFER_STEPS = 7;

export interface Player extends Box {
  facing: Dir;
  hp: number;
  keys: number;
  coins: number;
  /** Steps left in the current swing or roll; 0 when not doing it. */
  swing: number;
  /** Enemies already hit by this swing. */
  swingHits: Set<number>;
  swingUsed: boolean;
  roll: number;
  rollDir: Vec;
  rollWait: number;
  /** Steps of invulnerability left after being hurt. */
  hurt: number;
  push: Vec;
  moving: boolean;
  /** Steps left for each active power-up. Different kinds work at the same time. */
  powerUps: Partial<Record<PowerUpKind, number>>;
  /** Remembers a press made slightly too early. */
  wants: { attack: number; roll: number };
  /** Steps spent leaning on a block. */
  lean: number;
}

export function newPlayer(at: Vec, stats: HeroStats, coins: number, hp = stats.maxHp): Player {
  return {
    ...at, hw: 5, hh: 5, facing: 'up', hp: Math.min(hp, stats.maxHp), keys: 0, coins,
    swing: 0, swingHits: new Set(), swingUsed: false, roll: 0, rollDir: { x: 0, y: 1 }, rollWait: 0,
    hurt: 0, push: { x: 0, y: 0 }, moving: false, powerUps: {}, wants: { attack: 0, roll: 0 }, lean: 0,
  };
}

export const isInvulnerable = (p: Player): boolean =>
  p.hurt > 0 || !!p.powerUps.shield || p.roll > ROLL_STEPS - ROLL_SAFE_STEPS;

/** The area the sword covers, or null outside the active part of a swing. */
export function swordBox(p: Player, reach: number): Box | null {
  const elapsed = SWING_STEPS - p.swing;
  if (!p.swing || elapsed < 1 || elapsed > 9) return null;
  const d = DELTA[p.facing];
  const half = reach / 2;
  const offset = 3 + half;
  return {
    x: p.x + d.x * offset,
    y: p.y + d.y * offset - 2,
    hw: d.x ? half : 13,
    hh: d.y ? half : 13,
  };
}

/** Counts down timers and starts a swing or roll when asked and allowed. */
export function startActions(p: Player, attack: boolean, roll: boolean, dir: Vec, stats: HeroStats): 'swing' | 'roll' | null {
  p.wants.attack = attack ? BUFFER_STEPS : Math.max(0, p.wants.attack - 1);
  p.wants.roll = roll ? BUFFER_STEPS : Math.max(0, p.wants.roll - 1);
  if (p.swing) p.swing--;
  if (p.roll) p.roll--;
  else if (p.rollWait) p.rollWait--;
  if (p.hurt) p.hurt--;
  for (const kind of Object.keys(p.powerUps) as PowerUpKind[]) {
    p.powerUps[kind]!--;
    if (!p.powerUps[kind]) delete p.powerUps[kind];
  }
  if (p.roll) return null;

  if (p.wants.roll && !p.rollWait) {
    p.wants.roll = 0;
    p.swing = 0;
    p.roll = ROLL_STEPS;
    p.rollWait = stats.rollCooldown;
    const len = Math.hypot(dir.x, dir.y);
    p.rollDir = len > 0.1 ? { x: dir.x / len, y: dir.y / len } : { ...DELTA[p.facing] };
    return 'roll';
  }
  if (p.wants.attack && !p.swing) {
    p.wants.attack = 0;
    p.swing = SWING_STEPS;
    p.swingHits.clear();
    p.swingUsed = false;
    return 'swing';
  }
  return null;
}
