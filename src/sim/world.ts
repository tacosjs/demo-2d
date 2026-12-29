import { heroStats, POWER_IDS, type HeroStats } from '../run/powers';
import { NO_UPGRADES, type Upgrades } from '../run/upgrades';
import { newBoss, stepBoss } from './bosses';
import { hitEnemy, hitPlayer, isBoss, swordDamage } from './combat';
import type { EnemyContext } from './context';
import type { Enemy } from './entities';
import {
  APPROACH_CELLS, cellBox, cellKey, cellOf, centreOf, COLS, DELTA, DIRS, OPPOSITE, overlaps,
  ROOM_H, ROOM_W, ROWS, TILE, towards, facingOf, type Cell, type Dir, type Vec,
} from './geometry';
import { collect, newDrop, rollLoot } from './loot';
import { newMonster, stepMonster } from './monsters';
import { isInvulnerable, newPlayer, startActions, swordBox, type Player } from './player';
import { beamSolved, flip, traceBeams } from './puzzles/beam';
import { blocksSolved, canPush, platesCovered } from './puzzles/blocks';
import { isRaised, otherColour } from './puzzles/crystal';
import { Rng } from './rng';
import { boxHitsSolid, clearLine, doorDirAt, isSolid, moveBox, newRoom, resetPuzzle, type RoomState } from './room';
import type { ActionState, DropKind, GameEvent, GameEventType, Offer, PowerId, Temple } from './types';

export const TRANSITION_STEPS = 32;
export const SLIDE_STEPS = 10;
const LEAN_STEPS = 12;
const ROLL_SPEED = 2.9;
/** How long floor spikes stay up. */
export const HAZARD_STEPS = 18;

export interface WorldOptions {
  powers?: readonly PowerId[];
  coins?: number;
  upgrades?: Upgrades;
  /** Starting health in half hearts; full when left out. */
  hp?: number;
  /** Goods on the pedestals, when this is a shop. */
  offers?: readonly Offer[];
}

/** One temple or shop being played. Advance it with step(); read anything; change nothing from outside. */
export class World {
  readonly rooms: RoomState[];
  readonly player: Player;
  readonly powers: PowerId[];
  readonly upgrades: Upgrades;
  readonly offers: Offer[];
  readonly opened = new Set<number>();
  room: RoomState;
  phase: 'play' | 'transition' | 'found' | 'dead' | 'won' = 'play';
  transition: { from: RoomState; dir: Dir; left: number } | null = null;
  /** The power just taken from a chest, while phase is "found". */
  found: PowerId | null = null;
  /** What interact would do now, for the on-screen hint. */
  prompt: string | null = null;
  /** The goods Jim is looking at. */
  offer: Offer | null = null;
  steps = 0;
  private readonly rng: Rng;
  private events: GameEvent[] = [];
  private nextId = 1;
  private routes = new Map<number, number>();
  private touchingReset = false;

  constructor(readonly temple: Temple, options: WorldOptions = {}) {
    this.rng = new Rng(temple.seed ^ 0x5eed);
    this.powers = [...(options.powers ?? [])];
    this.upgrades = options.upgrades ?? NO_UPGRADES;
    this.offers = (options.offers ?? []).map((o) => ({ ...o }));
    this.rooms = temple.rooms.map(newRoom);
    this.room = this.rooms[temple.start];
    this.room.visited = true;
    const shop = this.room.def.kind === 'shop';
    if (shop) this.room.portal = { x: ROOM_W / 2, y: 2.5 * TILE };
    this.player = newPlayer({ x: ROOM_W / 2, y: shop ? 9 * TILE : ROOM_H / 2 }, this.stats, options.coins ?? 0, options.hp);
  }

  get stats(): HeroStats {
    return heroStats(this.powers, this.upgrades);
  }
  get boss(): Enemy | null {
    return this.room.enemies.find(isBoss) ?? null;
  }

  /** Whether the way through a door is open. Doors start shut until the room is done. */
  doorState(dir: Dir, room = this.room): 'open' | 'shut' | 'locked' | null {
    const door = room.def.doors[dir];
    if (!door) return null;
    if (door.lock !== null && !this.opened.has(door.lock)) return 'locked';
    if (room.done) return 'open';
    const fight = room.def.kind === 'monster' || room.def.kind === 'boss';
    return !fight && dir === room.def.back ? 'open' : 'shut';
  }

  /** Closes the "found a power" message. */
  acknowledge(): void {
    if (this.phase === 'found') {
      this.phase = 'play';
      this.found = null;
    }
  }

  step(input: ActionState): GameEvent[] {
    this.events = [];
    this.steps++;
    if (this.phase === 'transition') this.stepTransition();
    else if (this.phase === 'play') this.stepPlay(input);
    return this.events;
  }

  private emit(type: GameEventType, at: Vec, extra: Partial<GameEvent> = {}): void {
    this.events.push({ type, x: at.x, y: at.y, ...extra });
  }

  private readonly solidForPlayer = (c: number, r: number): boolean =>
    isSolid(this.room, c, r, (dc, dr) => this.doorState(doorDirAt(dc, dr)) === 'open');
  private readonly solidForEnemies = (c: number, r: number): boolean =>
    c < 1 || r < 1 || c > COLS - 2 || r > ROWS - 2 || isSolid(this.room, c, r, () => false);

  private stepPlay(input: ActionState): void {
    this.stepPlayer(input);
    if (this.phase !== 'play') return;
    this.stepPuzzles();
    this.stepEnemies();
    this.stepProjectiles();
    this.stepHazards();
    this.stepDrops();
    this.checkDone();
    if (this.player.hp <= 0) {
      this.phase = 'dead';
      this.emit('playerDead', this.player);
      return;
    }
    if (this.room.portal && overlaps(this.player, { ...this.room.portal, hw: 5, hh: 5 })) {
      this.phase = 'won';
      this.emit('won', this.player);
      return;
    }
    this.checkExit();
  }

  // ---- Jim ----

  private stepPlayer(input: ActionState): void {
    const p = this.player;
    const stats = this.stats;
    const len = Math.hypot(input.x, input.y);
    const dir = len > 1 ? { x: input.x / len, y: input.y / len } : { x: input.x, y: input.y };
    const started = startActions(p, input.attack, input.roll, dir, stats);
    if (started) this.emit(started, p);

    p.moving = false;
    if (p.roll) {
      moveBox(p, p.rollDir.x * ROLL_SPEED, p.rollDir.y * ROLL_SPEED, this.solidForPlayer);
      p.facing = facingOf(p.rollDir, p.facing);
    } else if (!p.swing && len > 0.1) {
      p.moving = true;
      // Keep facing the same way on diagonals, so the sword does not flicker between directions.
      const f = DELTA[p.facing];
      if (f.x * dir.x + f.y * dir.y < 0.35) p.facing = facingOf(dir, p.facing);
      const speed = stats.speed * (p.powerUps.speed ? 1.45 : 1);
      this.walk(dir, speed);
    } else p.lean = 0;

    if (Math.abs(p.push.x) + Math.abs(p.push.y) > 0.2) {
      moveBox(p, p.push.x, p.push.y, this.solidForPlayer);
      p.push = { x: p.push.x * 0.8, y: p.push.y * 0.8 };
    }
    this.swingSword(stats);
    this.interact(input.interact);
  }

  private walk(dir: Vec, speed: number): void {
    const p = this.player;
    const hit = moveBox(p, dir.x * speed, dir.y * speed, this.solidForPlayer);
    const straight = Math.abs(dir.x) < 0.2 || Math.abs(dir.y) < 0.2;
    if (!hit || !straight) {
      p.lean = 0;
      return;
    }
    const heading = facingOf(dir, p.facing);
    const d = DELTA[heading];
    const front = cellOf({ x: p.x + d.x * (p.hw + 3), y: p.y + d.y * (p.hh + 3) });
    const block = this.room.blocks.find((b) => b.c === front.c && b.r === front.r);
    if (block) {
      if (++p.lean >= LEAN_STEPS) {
        p.lean = 0;
        this.pushBlock(block, heading);
      }
      return;
    }
    p.lean = 0;
    if (this.solidForPlayer(front.c, front.r)) {
      this.tryUnlock(front);
      return;
    }
    // The way ahead is free but a corner is in the way: slide around it.
    const centre = centreOf(front);
    if (d.x) moveBox(p, 0, Math.sign(centre.y - p.y) * Math.min(1, Math.abs(centre.y - p.y)), this.solidForPlayer);
    else moveBox(p, Math.sign(centre.x - p.x) * Math.min(1, Math.abs(centre.x - p.x)), 0, this.solidForPlayer);
  }

  private pushBlock(block: RoomState['blocks'][number], dir: Dir): void {
    const { room } = this;
    if (room.done || block.slide || !canPush(room.def.grid, room.blocks, block, dir)) return;
    const covered = platesCovered(room.def.grid, room.blocks);
    block.from = { c: block.c, r: block.r };
    block.c += DELTA[dir].x;
    block.r += DELTA[dir].y;
    block.slide = SLIDE_STEPS;
    this.emit('push', centreOf(block));
    if (platesCovered(room.def.grid, room.blocks) > covered) this.emit('plate', centreOf(block));
  }

  private tryUnlock(cell: Cell): void {
    if (this.room.def.grid[cell.r]?.[cell.c] !== 'D') return;
    const dir = doorDirAt(cell.c, cell.r);
    const door = this.room.def.doors[dir];
    if (!door || door.lock === null || this.doorState(dir) !== 'locked') return;
    if (this.player.keys > 0 && this.room.done) {
      this.player.keys--;
      this.opened.add(door.lock);
      this.emit('unlock', centreOf(cell));
    } else if (!this.player.keys && this.steps % 45 === 0) this.emit('needKey', centreOf(cell));
  }

  private swingSword(stats: HeroStats): void {
    const p = this.player;
    const sword = swordBox(p, stats.reach);
    if (!sword) return;
    for (const e of [...this.room.enemies]) {
      if (e.z > 6 || p.swingHits.has(e.id) || !overlaps(sword, e)) continue;
      p.swingHits.add(e.id);
      const { amount, critical } = swordDamage(p, stats, this.rng);
      hitEnemy(e, p, amount);
      this.emit(critical ? 'crit' : 'hit', e, { value: amount });
      if (e.hp <= 0) this.killEnemy(e);
    }
    // A well-timed swing knocks shots out of the air.
    const shots = this.room.projectiles.filter((s) => overlaps(sword, s));
    for (const s of shots) this.emit('blocked', s);
    if (shots.length) this.room.projectiles = this.room.projectiles.filter((s) => !shots.includes(s));

    if (!p.swingUsed && this.room.def.kind === 'crystal') {
      const grid = this.room.def.grid;
      const at = cellOf(p);
      for (let r = at.r - 2; r <= at.r + 2; r++) {
        for (let c = at.c - 2; c <= at.c + 2; c++) {
          if (p.swingUsed || grid[r]?.[c] !== 'C' || !overlaps(sword, cellBox({ c, r }))) continue;
          if (!clearLine(p, { c, r }, this.solidForPlayer)) continue;
          p.swingUsed = true;
          this.hitCrystal({ c, r });
        }
      }
    }
  }

  private hitCrystal(cell: Cell): void {
    const { room } = this;
    const next = otherColour(room.raised);
    // Never raise a barrier underneath Jim.
    const trapped = boxHitsSolid(this.player, (c, r) => isRaised(room.def.grid[r]?.[c] ?? '.', next));
    if (trapped) {
      this.emit('denied', centreOf(cell));
      return;
    }
    room.raised = next;
    this.emit('crystal', centreOf(cell));
  }

  private interact(pressed: boolean): void {
    const { player: p, room } = this;
    this.prompt = null;
    const d = DELTA[p.facing];
    const front = cellOf({ x: p.x + d.x * 13, y: p.y + d.y * 13 });
    const mirror = room.done ? undefined : room.mirrors.find((m) => m.c === front.c && m.r === front.r);
    const chest = room.def.grid[front.r]?.[front.c] === 'T' && !room.chestOpen;
    if (mirror) this.prompt = 'Turn mirror';
    if (chest) this.prompt = 'Open chest';
    const offer = this.offers.find((o) => o.c === front.c && o.r === front.r) ?? null;
    this.offer = offer;
    if (offer) this.prompt = this.refusal(offer) ?? `Buy for ${offer.price}`;
    if (!pressed) return;
    if (mirror) {
      mirror.shape = flip(mirror.shape);
      room.beams = traceBeams(room.def.grid, room.mirrors);
      this.emit('mirror', centreOf(front));
    } else if (chest) {
      room.chestOpen = true;
      const fresh = POWER_IDS.filter((id) => !this.powers.includes(id));
      this.found = this.rng.pick(fresh.length ? fresh : POWER_IDS);
      this.gainPower(this.found);
      this.phase = 'found';
      this.emit('chest', centreOf(front), { what: this.found });
    } else if (offer) this.buy(offer);
  }

  /** Why Jim cannot buy this now, or null when he can. */
  private refusal(offer: Offer): string | null {
    if (!offer.stock) return 'Sold out';
    if ((offer.item === 'heartRefill' || offer.item === 'potion') && this.player.hp >= this.stats.maxHp) return 'Health is full';
    return this.player.coins < offer.price ? `Costs ${offer.price} coins` : null;
  }

  private buy(offer: Offer): void {
    const { player: p } = this;
    const at = centreOf(offer);
    if (this.refusal(offer)) {
      this.emit('noCoins', at);
      return;
    }
    p.coins -= offer.price;
    offer.stock--;
    if (offer.item === 'heartRefill') p.hp = Math.min(this.stats.maxHp, p.hp + 2);
    else if (offer.item === 'potion') p.hp = this.stats.maxHp;
    else this.gainPower(offer.item);
    this.emit('buy', at, { what: offer.item });
  }

  private gainPower(id: PowerId): void {
    const before = this.stats.maxHp;
    this.powers.push(id);
    this.player.hp += this.stats.maxHp - before;
  }

  // ---- Puzzles and doors ----

  private stepPuzzles(): void {
    const { room, player: p } = this;
    for (const b of room.blocks) if (b.slide) b.slide--;
    const here = cellOf(p);
    const tile = room.def.grid[here.r]?.[here.c];
    const onReset = tile === 'R' && !room.done;
    if (onReset && !this.touchingReset) {
      resetPuzzle(room);
      this.emit('reset', centreOf(here));
    }
    this.touchingReset = onReset;
    if (room.done) return;
    const solved =
      (room.def.kind === 'blocks' && blocksSolved(room.def.grid, room.blocks) && room.blocks.every((b) => !b.slide)) ||
      (room.def.kind === 'beam' && beamSolved(room.beams)) ||
      (room.def.kind === 'crystal' && tile === 'G');
    if (solved) {
      this.emit('solved', p);
      this.finishRoom();
    }
  }

  private checkDone(): void {
    const { room } = this;
    if (room.done || (room.def.kind !== 'monster' && room.def.kind !== 'boss')) return;
    if (!room.enemies.length) this.finishRoom();
  }

  private finishRoom(): void {
    this.room.done = true;
    this.emit('doorsOpen', this.player);
    const heal = this.stats.healOnClear;
    if (heal) this.player.hp = Math.min(this.stats.maxHp, this.player.hp + heal);
  }

  private checkExit(): void {
    const p = this.player;
    const dir = p.x < 5 ? 'left' : p.x > ROOM_W - 5 ? 'right' : p.y < 5 ? 'up' : p.y > ROOM_H - 5 ? 'down' : null;
    const door = dir && this.room.def.doors[dir];
    if (!dir || !door) return;
    const from = this.room;
    from.projectiles = [];
    from.hazards = [];
    this.room = this.rooms[door.to];
    this.transition = { from, dir, left: TRANSITION_STEPS };
    this.phase = 'transition';
    this.prompt = null;
    if (!this.room.done) resetPuzzle(this.room);

    const inside = APPROACH_CELLS[OPPOSITE[dir]].map(centreOf);
    if (dir === 'left' || dir === 'right') {
      p.x = inside[0].x;
      p.y = inside[0].y;
    } else {
      p.x = Math.min(inside[1].x, Math.max(inside[0].x, p.x));
      p.y = inside[0].y;
    }
    p.swing = p.roll = p.lean = 0;
    p.push = { x: 0, y: 0 };
    if (!this.room.visited) {
      this.room.visited = true;
      this.spawnEnemies();
    }
  }

  private stepTransition(): void {
    if (!this.transition || --this.transition.left > 0) return;
    this.transition = null;
    this.phase = 'play';
    const { kind } = this.room.def;
    if (!this.room.done) {
      if (kind === 'monster' || kind === 'boss') this.emit('doorsShut', this.player);
      if (kind === 'boss') this.emit('enterBoss', this.player);
    }
  }

  // ---- Enemies, shots and drops ----

  private spawnEnemies(): void {
    const { room } = this;
    for (const s of room.def.spawns) {
      room.enemies.push(newMonster(this.nextId++, s.kind, centreOf(s), this.temple.number));
    }
    if (room.def.kind === 'boss') {
      room.enemies.push(newBoss(this.temple.guardian, this.nextId++, { x: ROOM_W / 2, y: ROOM_H / 2 }, this.temple.number));
    }
  }

  private readonly enemyContext = (): EnemyContext => ({
    room: this.room,
    player: this.player,
    rng: this.rng,
    solid: this.solidForEnemies,
    route: (from) => this.route(from),
    shoot: (from, dir, speed, damage) => {
      const shot = { x: from.x, y: from.y, hw: 3, hh: 3, vx: dir.x * speed, vy: dir.y * speed, damage, life: 240 };
      this.room.projectiles.push(shot);
      this.emit('shoot', from);
      return shot;
    },
    summon: (kind, at) => {
      const e = newMonster(this.nextId++, kind, at, this.temple.number);
      this.room.enemies.push(e);
      return e;
    },
    hazard: (at, delay, damage) => {
      this.room.hazards.push({ x: at.x, y: at.y, hw: 8, hh: 7, delay, left: HAZARD_STEPS, damage });
    },
    emit: (type, at) => this.emit(type, at),
  });

  private stepEnemies(): void {
    const { player: p, room } = this;
    if (!room.enemies.length) return;
    if (this.steps % 12 === 0 || !this.routes.size) this.updateRoutes();
    const ctx = this.enemyContext();
    for (const e of [...room.enemies]) {
      if (e.flash) e.flash--;
      const shoved = Math.abs(e.push.x) + Math.abs(e.push.y) > 0.3;
      if (shoved) {
        moveBox(e, e.push.x, e.push.y, this.solidForEnemies);
        e.push = { x: e.push.x * 0.78, y: e.push.y * 0.78 };
      }
      if (isBoss(e)) stepBoss(e, ctx);
      else if (!shoved) stepMonster(e, ctx);
      const body = { ...p, hw: 4, hh: 4 };
      if ((e.z <= 6 && overlaps(e, body)) || (e.strike && overlaps(e.strike, body))) this.hurtPlayer(e, e.damage);
    }
    // Keep monsters from standing inside each other.
    for (const a of room.enemies) {
      for (const b of room.enemies) {
        if (a.id >= b.id || isBoss(a) || isBoss(b) || !overlaps(a, b)) continue;
        const apart = towards(a, b);
        moveBox(b, apart.x * 0.5, apart.y * 0.5, this.solidForEnemies);
        moveBox(a, -apart.x * 0.5, -apart.y * 0.5, this.solidForEnemies);
      }
    }
  }

  private hurtPlayer(from: { x: number; y: number; hw: number; hh: number }, damage: number): void {
    const result = hitPlayer(this.player, from, damage);
    if (result !== 'none') this.emit(result, this.player, { value: damage });
  }

  private killEnemy(e: Enemy): void {
    const { room } = this;
    room.enemies = room.enemies.filter((x) => x !== e);
    if (isBoss(e)) {
      for (const minion of room.enemies) this.emit('enemyDead', minion);
      room.enemies = [];
      room.projectiles = [];
      room.hazards = [];
      room.portal = { x: ROOM_W / 2, y: ROOM_H / 2 };
      this.emit('bossDead', e);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        this.drop(i % 5 === 0 ? 'heart' : 'coin', { x: ROOM_W / 2 + Math.cos(a) * 40, y: ROOM_H / 2 + Math.sin(a) * 34 });
      }
      return;
    }
    this.emit('enemyDead', e);
    // Monsters called by a boss leave nothing, so stalling the fight never pays.
    if (room.def.kind === 'boss') return;
    if (room.def.hasKey && !room.enemies.length) this.drop('key', e);
    else {
      const loot = rollLoot(this.rng);
      if (loot) this.drop(loot, e);
    }
  }

  private drop(kind: DropKind, at: Vec): void {
    this.room.drops.push(newDrop(this.nextId++, kind, at));
  }

  private stepProjectiles(): void {
    const { room, player: p } = this;
    room.projectiles = room.projectiles.filter((s) => {
      s.x += s.vx;
      s.y += s.vy;
      s.life--;
      if (overlaps(s, { ...p, hw: 4, hh: 5 }) && !(isInvulnerable(p) && !p.powerUps.shield)) {
        this.hurtPlayer(s, s.damage);
        return false;
      }
      return s.life > 0 && !boxHitsSolid({ ...s, hw: 1, hh: 1 }, this.solidForEnemies);
    });
  }

  private stepHazards(): void {
    const { room, player: p } = this;
    room.hazards = room.hazards.filter((h) => {
      if (h.delay > 0) {
        if (--h.delay === 0) this.emit('spikes', h);
        return true;
      }
      if (overlaps(h, { ...p, hw: 4, hh: 4 })) this.hurtPlayer(h, h.damage);
      return --h.left > 0;
    });
  }

  private stepDrops(): void {
    const { room, player: p } = this;
    const { stats } = this;
    room.drops = room.drops.filter((d) => {
      d.age++;
      if (d.age < 15 || !overlaps(d, p) || !collect(p, d.kind, stats)) return true;
      this.emit('pickup', d, { what: d.kind });
      return false;
    });
  }

  /** Walking distance from every tile to Jim, so monsters can go around obstacles. */
  private updateRoutes(): void {
    this.routes = new Map();
    const start = cellOf(this.player);
    this.routes.set(cellKey(start.c, start.r), 0);
    const queue = [start];
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i];
      const cost = this.routes.get(cellKey(at.c, at.r))!;
      for (const dir of DIRS) {
        const c = at.c + DELTA[dir].x;
        const r = at.r + DELTA[dir].y;
        if (this.routes.has(cellKey(c, r)) || this.solidForEnemies(c, r)) continue;
        this.routes.set(cellKey(c, r), cost + 1);
        queue.push({ c, r });
      }
    }
  }

  private route(from: Vec): Vec {
    const target = cellOf(this.player);
    if (Math.hypot(this.player.x - from.x, this.player.y - from.y) < TILE * 1.6 || clearLine(from, target, this.solidForEnemies)) {
      return towards(from, this.player);
    }
    const at = cellOf(from);
    let best: Cell = at;
    let cost = this.routes.get(cellKey(at.c, at.r)) ?? Infinity;
    for (const dir of DIRS) {
      const cell = { c: at.c + DELTA[dir].x, r: at.r + DELTA[dir].y };
      const next = this.routes.get(cellKey(cell.c, cell.r)) ?? Infinity;
      if (next < cost) {
        cost = next;
        best = cell;
      }
    }
    return towards(from, best === at ? this.player : centreOf(best));
  }
}
