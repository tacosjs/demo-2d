import { describe, expect, it } from 'vitest';
import { withWalls } from '../../src/gen/populate';
import { templatesFor } from '../../src/gen/templates';
import { heroStats } from '../../src/run/powers';
import { walletAfterDeath } from '../../src/run/economy';
import { loadProfile, newProfile, saveProfile } from '../../src/run/save';
import { centreOf } from '../../src/sim/geometry';
import { collect } from '../../src/sim/loot';
import { ROLL_STEPS } from '../../src/sim/player';
import { findMirrors, flip } from '../../src/sim/puzzles/beam';
import { World } from '../../src/sim/world';
import { NO_INPUT, type ActionState, type GameEvent, type RoomDef, type RoomKind, type Temple } from '../../src/sim/types';

/** Start room with one room to its right. */
function twoRooms(kind: RoomKind, over: Partial<RoomDef> = {}, template = templatesFor(kind)[0]): World {
  const make = (id: number, k: RoomKind, rows: readonly string[], extra: Partial<RoomDef>): RoomDef => ({
    id, gx: id, gy: 0, kind: k, template: '', doors: {}, back: null, spawns: [], hasKey: false, raised: 'red',
    grid: withWalls(rows, id ? ['left'] : ['right']).map((l) => l.replaceAll('M', '.')),
    mirrors: [], ...extra,
  });
  const temple: Temple = {
    seed: 1, number: 1, start: 0, boss: 1,
    rooms: [
      make(0, 'start', templatesFor('start')[0].rows, { doors: { right: { to: 1, lock: null } } }),
      make(1, kind, template.rows, { doors: { left: { to: 0, lock: null } }, back: 'left', ...over }),
    ],
  };
  return new World(temple);
}
function run(w: World, steps: number, input: Partial<ActionState> = {}): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < steps; i++) events.push(...w.step({ ...NO_INPUT, ...input }));
  return events;
}
const enter = (w: World) => {
  run(w, 180, { x: 1 });
  expect(w.room.def.id).toBe(1);
};
const place = (w: World, c: number, r: number, facing = w.player.facing) =>
  Object.assign(w.player, centreOf({ c, r }), { facing });

describe('moving and fighting', () => {
  it('walks through a door into the next room', () => enter(twoRooms('treasure')));

  it('shuts the doors until every monster is dead, then drops the key', () => {
    const w = twoRooms('monster', { spawns: [{ c: 10, r: 5, kind: 'chaser' }], hasKey: true });
    enter(w);
    expect(w.doorState('left')).toBe('shut');
    w.player.hurt = 9999;
    const e = w.room.enemies[0];
    const events: GameEvent[] = [];
    for (let i = 0; i < 200 && w.room.enemies.length; i++) {
      Object.assign(w.player, { x: e.x - 14, y: e.y, facing: 'right' });
      events.push(...run(w, 1, { attack: true }));
    }
    expect(events.some((x) => x.type === 'enemyDead')).toBe(true);
    expect(w.doorState('left')).toBe('open');
    const key = w.room.drops.find((d) => d.kind === 'key')!;
    Object.assign(w.player, { x: key.x, y: key.y });
    run(w, 20);
    expect(w.player.keys).toBe(1);
    expect(w.room.drops).toHaveLength(0);
  });

  it('hits an enemy once per swing', () => {
    const w = twoRooms('monster', { spawns: [{ c: 10, r: 5, kind: 'charger' }] });
    enter(w);
    const e = w.room.enemies[0];
    e.hp = e.maxHp = 100;
    Object.assign(w.player, { x: e.x - 14, y: e.y, facing: 'right' });
    const hits = [...run(w, 1, { attack: true }), ...run(w, 13)].filter((x) => x.type === 'hit' || x.type === 'crit');
    expect(hits).toHaveLength(1);
  });

  it('takes damage from touch, but not while rolling', () => {
    const w = twoRooms('monster', { spawns: [{ c: 10, r: 5, kind: 'chaser' }] });
    enter(w);
    const e = w.room.enemies[0];
    const hp = w.player.hp;
    Object.assign(w.player, { x: e.x, y: e.y, roll: ROLL_STEPS });
    run(w, 1);
    expect(w.player.hp).toBe(hp);
    Object.assign(w.player, { x: e.x, y: e.y, roll: 0 });
    run(w, 1);
    expect(w.player.hp).toBe(hp - 1);
    Object.assign(w.player, { x: e.x, y: e.y });
    run(w, 5);
    expect(w.player.hp, 'brief safety after a hit').toBe(hp - 1);
  });

  it('ends the run at zero health', () => {
    const w = twoRooms('monster', { spawns: [{ c: 10, r: 5, kind: 'chaser' }] });
    enter(w);
    w.player.hp = 1;
    Object.assign(w.player, { x: w.room.enemies[0].x, y: w.room.enemies[0].y });
    expect(run(w, 2).some((x) => x.type === 'playerDead')).toBe(true);
    expect(w.phase).toBe('dead');
  });

  it('opens a portal when the boss falls, and wins by entering it', () => {
    const w = twoRooms('boss');
    enter(w);
    w.boss!.hp = 1;
    Object.assign(w.player, { x: w.boss!.x - 20, y: w.boss!.y, facing: 'right' });
    run(w, 10, { attack: true });
    expect(w.room.portal).toBe(true);
    Object.assign(w.player, { x: 160, y: 88 });
    run(w, 2);
    expect(w.phase).toBe('won');
  });
});

describe('puzzles', () => {
  it('solves the block room by pushing', () => {
    const w = twoRooms('blocks');
    enter(w);
    expect(w.doorState('left')).toBe('open');
    place(w, 9, 4, 'left');
    const on = (c: number) => w.room.blocks.some((b) => b.c === c && b.r === 4);
    for (let i = 0; i < 300 && !on(4); i++) run(w, 1, { x: -1 });
    place(w, 10, 4, 'right');
    for (let i = 0; i < 300 && !on(15); i++) run(w, 1, { x: 1 });
    run(w, 15);
    expect(w.room.done).toBe(true);
  });
  it('puts blocks back on the reset plate', () => {
    const w = twoRooms('blocks');
    enter(w);
    const before = w.room.blocks.map((b) => b.c);
    place(w, 9, 4, 'left');
    run(w, 30, { x: -1 });
    expect(w.room.blocks.map((b) => b.c)).not.toEqual(before);
    place(w, 1, 1);
    run(w, 1);
    expect(w.room.blocks.map((b) => b.c)).toEqual(before);
  });
  it('opens the gate by striking the crystal', () => {
    const w = twoRooms('crystal');
    enter(w);
    place(w, 10, 4);
    run(w, 1);
    const [r, c] = [w.room.def.grid.findIndex((l) => l.includes('C')), w.room.def.grid.find((l) => l.includes('C'))!.indexOf('C')];
    place(w, c, r + 1, 'up');
    expect(run(w, 5, { attack: true }).some((e) => e.type === 'crystal')).toBe(true);
    expect(w.room.raised).toBe('blue');
    const goal = w.room.def.grid.findIndex((l) => l.includes('G'));
    place(w, w.room.def.grid[goal].indexOf('G'), goal);
    run(w, 1);
    expect(w.room.done).toBe(true);
  });
  it('lights the eye by turning mirrors', () => {
    const drawn = findMirrors(withWalls(templatesFor('beam')[0].rows, ['left']));
    const w = twoRooms('beam', { mirrors: drawn.map((m) => flip(m.shape)) });
    enter(w);
    const solution = findMirrors(w.room.def.grid);
    for (const m of solution) {
      place(w, m.c - 1, m.r, 'right');
      expect(w.room.done).toBe(false);
      run(w, 1, { interact: true });
    }
    run(w, 1);
    expect(w.room.done).toBe(true);
  });
  it('gives a power from the chest', () => {
    const w = twoRooms('treasure');
    enter(w);
    const r = w.room.def.grid.findIndex((l) => l.includes('T'));
    place(w, w.room.def.grid[r].indexOf('T'), r + 1, 'up');
    run(w, 1, { interact: true });
    expect(w.phase).toBe('found');
    expect(w.powers).toHaveLength(1);
    w.acknowledge();
    run(w, 1, { interact: true });
    expect(w.powers, 'only once').toHaveLength(1);
  });
});

describe('loot, powers and saving', () => {
  it('leaves hearts on the ground at full health', () => {
    const { player } = twoRooms('monster');
    expect(collect(player, 'heart', [])).toBe(false);
    player.hp -= 1;
    expect(collect(player, 'heart', [])).toBe(true);
    expect(player.hp).toBe(8);
  });
  it('replaces the active power-up and lets it run out', () => {
    const w = twoRooms('monster');
    collect(w.player, 'speed', []);
    collect(w.player, 'double', []);
    expect(w.player.powerUp?.kind).toBe('double');
    run(w, 600);
    expect(w.player.powerUp).toBeNull();
  });
  it('stacks powers', () => {
    expect(heroStats(['heart', 'heart']).maxHp).toBe(12);
    expect(heroStats(['coins']).coinValue).toBe(3);
  });
  it('halves the wallet on death, in favour of Jim', () => {
    expect([0, 1, 7, 10].map(walletAfterDeath)).toEqual([0, 1, 4, 5]);
  });
  it('survives a save round trip and damaged data', () => {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    saveProfile(store, { version: 1, coins: 12, templesCleared: 3 });
    expect(loadProfile(store)).toEqual({ version: 1, coins: 12, templesCleared: 3 });
    for (const k of data.keys()) data.set(k, '{"version":1,"coins":-4}');
    expect(loadProfile(store)).toEqual(newProfile());
    for (const k of data.keys()) data.set(k, '{oops');
    expect(loadProfile(store)).toEqual(newProfile());
  });
});
