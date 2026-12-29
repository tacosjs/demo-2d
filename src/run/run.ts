import { generateTemple } from '../gen/temple';
import { withWalls } from '../gen/populate';
import { templatesFor } from '../gen/templates';
import { cellsOf } from '../sim/room';
import { Rng } from '../sim/rng';
import { BOSS_KINDS, type BossKind, type Offer, type PowerId, type Temple } from '../sim/types';
import { heroStats, POWER_IDS } from './powers';
import type { Upgrades } from './upgrades';

export const FINAL_TEMPLE = 5;
const REWARD_CHOICES = 3;
/** Beating a temple gives back two hearts, so the shop is a choice rather than a necessity. */
const REST_HP = 4;

/** One attempt, as it is saved between temples. */
export interface Run {
  seed: number;
  /** The temple being played, or up next while in the shop. */
  temple: number;
  powers: PowerId[];
  /** In half hearts. */
  hp: number;
  /** Time played, in 60ths of a second. */
  steps: number;
  endless: boolean;
  /** Powers to choose from after a boss, until one is taken. */
  reward: PowerId[] | null;
  /** How many of each offer are left in the current shop. */
  stock: number[] | null;
}

const rngFor = (run: Run, purpose: number): Rng => new Rng((run.seed + Math.imul(run.temple, 65_537) + Math.imul(purpose, 7_919)) >>> 0);

export function newRun(seed: number, upgrades: Upgrades): Run {
  const run: Run = { seed, temple: 1, powers: [], hp: 0, steps: 0, endless: false, reward: null, stock: null };
  if (upgrades.starter) run.powers.push(rngFor(run, 1).pick(POWER_IDS));
  run.hp = heroStats(run.powers, upgrades).maxHp;
  return run;
}

/** Temples 1 to 3 each have a different boss, temple 4 repeats one in its hard form, and 5 is the final boss. */
export function guardianOf(run: Run): { kind: BossKind; hard: boolean } {
  if (run.temple === FINAL_TEMPLE) return { kind: 'samurai', hard: false };
  if (run.temple > FINAL_TEMPLE) return { kind: rngFor(run, 2).pick(BOSS_KINDS), hard: true };
  const order = new Rng(run.seed ^ 0xb055).shuffle(BOSS_KINDS.filter((k) => k !== 'samurai'));
  return run.temple <= order.length ? { kind: order[run.temple - 1], hard: false } : { kind: rngFor(run, 2).pick(order), hard: true };
}

export const templeOf = (run: Run): Temple => generateTemple(run.seed, run.temple, guardianOf(run));

/** The run after its boss is beaten: the next temple is up, with a power to choose first. */
export function afterTemple(run: Run, now: { powers: readonly PowerId[]; hp: number; steps: number }, upgrades: Upgrades): Run {
  const next: Run = {
    ...run, temple: run.temple + 1, powers: [...now.powers], steps: run.steps + now.steps, stock: null, reward: null,
    hp: Math.min(heroStats(now.powers, upgrades).maxHp, now.hp + REST_HP),
  };
  next.reward = rngFor(next, 3).shuffle(POWER_IDS).slice(0, REWARD_CHOICES);
  return next;
}

/** Adds a power. One that raises maximum health fills the new heart too. */
export function withPower(run: Run, id: PowerId, upgrades: Upgrades): Run {
  const powers = [...run.powers, id];
  return { ...run, powers, hp: run.hp + heroStats(powers, upgrades).maxHp - heroStats(run.powers, upgrades).maxHp };
}

export function chooseReward(run: Run, index: number, upgrades: Upgrades): Run {
  const id = run.reward?.[index];
  return id ? { ...withPower(run, id, upgrades), reward: null } : run;
}

/** The shop before a temple. The same run always gets the same goods. */
export function shopOf(run: Run): { temple: Temple; offers: Offer[] } {
  const grid = withWalls(templatesFor('shop')[0].rows, []);
  const spots = cellsOf(grid, 'O');
  const [first, second] = rngFor(run, 4).shuffle(POWER_IDS);
  const power = 18 + 6 * run.temple;
  const goods: Omit<Offer, 'c' | 'r'>[] = [
    { item: 'heartRefill', price: 4, stock: 3 },
    { item: 'potion', price: 14, stock: 1 },
    { item: first, price: power, stock: 1 },
    { item: second, price: power + 6, stock: 1 },
  ];
  return {
    temple: {
      seed: run.seed, number: run.temple, start: 0, boss: 0, guardian: { kind: 'raccoon', hard: false },
      rooms: [{ id: 0, gx: 0, gy: 0, kind: 'shop', template: 'shop', doors: {}, back: null, grid, spawns: [], hasKey: false, raised: 'red', mirrors: [] }],
    },
    offers: goods.map((g, i) => ({ ...g, ...spots[i], stock: run.stock?.[i] ?? g.stock })),
  };
}
