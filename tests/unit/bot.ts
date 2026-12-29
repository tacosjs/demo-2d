import { cellKey, cellOf, centreOf, COLS, DELTA, DIRS, distance, DOOR_CELLS, OPPOSITE, towards, type Cell, type Dir, type Vec } from '../../src/sim/geometry';
import { beamSolved, traceBeams } from '../../src/sim/puzzles/beam';
import { canPush } from '../../src/sim/puzzles/blocks';
import { otherColour } from '../../src/sim/puzzles/crystal';
import { cellsOf, clearLine, isSolid } from '../../src/sim/room';
import { NO_INPUT, type ActionState, type Colour } from '../../src/sim/types';
import { World } from '../../src/sim/world';

/** Plays a temple using only the inputs a person has. */
export class Bot {
  steps = 0;
  constructor(readonly w: World, private readonly immortal: boolean) {}

  press(input: Partial<ActionState>): void {
    if (this.immortal) this.w.player.hurt = 99;
    this.w.step({ ...NO_INPUT, ...input });
    if (this.w.phase === 'found') this.w.acknowledge();
    if (++this.steps > 60_000) throw new Error(`Stuck in ${this.w.room.def.kind} "${this.w.room.def.template}" at ${Math.round(this.w.player.x)},${Math.round(this.w.player.y)}; enemies ${this.w.room.enemies.map((e) => `${e.kind}:${e.state}@${Math.round(e.x)},${Math.round(e.y)}`)}; drops ${this.w.room.drops.map((d) => `${d.kind}@${Math.round(d.x)},${Math.round(d.y)}`)}`);
  }
  private free = (c: number, r: number): boolean =>
    c > 0 && r > 0 && c < COLS - 1 && r < 10 && !isSolid(this.w.room, c, r, () => false);

  /** First step of the shortest path to any of the goals. */
  private pathTo(goals: Cell[], avoid: Cell[] = []): Cell | null {
    const start = cellOf(this.w.player);
    const from = new Map<number, Cell | null>([[cellKey(start.c, start.r), null]]);
    const queue = [start];
    for (const at of queue) {
      if (goals.some((g) => g.c === at.c && g.r === at.r)) {
        let cell = at;
        for (let prev = from.get(cellKey(cell.c, cell.r)); prev; prev = from.get(cellKey(cell.c, cell.r))) {
          if (prev.c === start.c && prev.r === start.r) return cell;
          cell = prev;
        }
        return cell;
      }
      for (const d of DIRS) {
        const n = { c: at.c + DELTA[d].x, r: at.r + DELTA[d].y };
        if (from.has(cellKey(n.c, n.r)) || !this.free(n.c, n.r) || avoid.some((a) => a.c === n.c && a.r === n.r)) continue;
        from.set(cellKey(n.c, n.r), at);
        queue.push(n);
      }
    }
    return null;
  }
  private steer(to: Vec): void {
    const p = this.w.player;
    const [dx, dy] = [to.x - p.x, to.y - p.y];
    // One axis at a time, like a careful player on a D-pad.
    if (Math.abs(dx) > 1.5) this.press({ x: Math.sign(dx) });
    else this.press({ y: Math.sign(dy) });
  }
  goTo(goal: Cell): void {
    const target = centreOf(goal);
    const resets = cellsOf(this.w.room.def.grid, 'R').filter((r) => r.c !== goal.c || r.r !== goal.r);
    while (this.w.phase === 'play' && distance(this.w.player, target) > 2) {
      const next = this.pathTo([goal], resets);
      if (!next) throw new Error(`No path in ${this.w.room.def.kind} "${this.w.room.def.template}"`);
      this.steer(centreOf(next));
    }
  }
  private face(dir: Dir): void {
    while (this.w.player.facing !== dir) this.press({ x: DELTA[dir].x, y: DELTA[dir].y });
  }
  private besides(cell: Cell): { at: Cell; dir: Dir } {
    for (const dir of DIRS) {
      const at = { c: cell.c - DELTA[dir].x, r: cell.r - DELTA[dir].y };
      if (this.free(at.c, at.r) && this.pathTo([at])) return { at, dir };
    }
    throw new Error(`Cannot reach ${JSON.stringify(cell)} in "${this.w.room.def.template}"`);
  }
  useOn(cell: Cell, input: Partial<ActionState>): void {
    const { at, dir } = this.besides(cell);
    this.goTo(at);
    this.face(dir);
    this.press(input);
    for (let i = 0; i < 20; i++) this.press({});
  }

  /** Buys powers first, then health if hurt, and leaves through the portal. */
  shop(): void {
    const { w } = this;
    const want = (item: string) => (item === 'potion' ? w.player.hp <= w.stats.maxHp / 2 : item === 'heartRefill' ? w.player.hp <= w.stats.maxHp - 2 : true);
    for (const offer of [...w.offers].reverse()) {
      while (offer.stock && offer.price <= w.player.coins && want(offer.item)) this.useOn(offer, { interact: true });
    }
    this.goTo({ c: 10, r: 2 });
    while (w.phase === 'play') this.steer(w.room.portal!);
  }

  fight(): void {
    const { player: p } = this.w;
    while (this.w.room.enemies.length && this.w.phase === 'play') {
      const e = [...this.w.room.enemies].sort((a, b) => distance(a, p) - distance(b, p))[0];
      const d = towards(p, e);
      const gap = distance(p, e);
      const sees = clearLine(p, cellOf(e), (c, r) => !this.free(c, r));
      const spike = this.w.room.hazards.find((h) => h.delay < 24 && Math.abs(h.x - p.x) < 14 && Math.abs(h.y - p.y) < 13);
      if (spike && !p.roll) {
        const away = towards(spike, p);
        this.press({ x: away.x || 1, y: away.y });
        continue;
      }
      const danger = this.w.room.projectiles.some((s) => distance(s, p) < 22) || (e.state === 'charge' && gap < 45) || (e.state === 'jump' && e.timer < 12) || (e.state === 'dash' && gap < 60);
      if (danger && !p.rollWait && !p.roll) this.press({ x: -d.y, y: d.x, roll: true });
      else if (gap < e.hw + 17) {
        const straight = Math.abs(d.x) > Math.abs(d.y) ? { x: Math.sign(d.x), y: 0 } : { x: 0, y: Math.sign(d.y) };
        this.press({ ...straight, attack: this.steps % 6 === 0 });
      } else {
        const next = this.pathTo([cellOf(e)]);
        if (next) this.steer(gap < 30 && sees ? e : centreOf(next));
        else this.press(d);
      }
    }
  }

  solve(): void {
    const { room } = this.w;
    const { grid, kind } = room.def;
    if (room.done) return;
    if (kind === 'monster' || kind === 'boss') this.fight();
    if (kind === 'beam') {
      const n = room.mirrors.length;
      for (let mask = 0; mask < 2 ** n; mask++) {
        const shapes = room.mirrors.map((m, i) => ({ ...m, shape: mask & (1 << i) ? ('/' as const) : ('\\' as const) }));
        if (!beamSolved(traceBeams(grid, shapes))) continue;
        for (const m of shapes) {
          if (!room.done && room.mirrors.find((x) => x.c === m.c && x.r === m.r)!.shape !== m.shape) this.useOn(m, { interact: true });
        }
        return;
      }
    }
    if (kind === 'crystal') this.solveCrystal(cellsOf(grid, 'G')[0]);
    if (kind === 'blocks') this.solveBlocks();
  }

  private solveCrystal(goal: Cell): void {
    const { room } = this.w;
    const { grid } = room.def;
    interface S { at: Cell; raised: Colour; plan: Cell[] }
    const queue: S[] = [{ at: cellOf(this.w.player), raised: room.raised, plan: [] }];
    const seen = new Set<string>();
    for (const s of queue) {
      const id = `${cellKey(s.at.c, s.at.r)}${s.raised}`;
      if (seen.has(id)) continue;
      seen.add(id);
      if (s.at.c === goal.c && s.at.r === goal.r) {
        for (const crystal of s.plan) this.useOn(crystal, { attack: true });
        this.goTo(goal);
        return;
      }
      for (const d of DIRS) {
        const n = { c: s.at.c + DELTA[d].x, r: s.at.r + DELTA[d].y };
        const tile = grid[n.r][n.c];
        if (tile === 'C') queue.push({ at: s.at, raised: otherColour(s.raised), plan: [...s.plan, n] });
        else if ('.G'.includes(tile) || (tile === 'r' && s.raised !== 'red') || (tile === 'b' && s.raised !== 'blue')) queue.push({ ...s, at: n });
      }
    }
    throw new Error('No crystal solution');
  }

  private solveBlocks(): void {
    // Solve one block at a time; every template allows that.
    const { room } = this.w;
    const { grid } = room.def;
    const plates = cellsOf(grid, 'P');
    for (const plate of plates) {
      const plans = room.blocks.flatMap((block) => {
        if (grid[block.r][block.c] === 'P') return [];
        const plan = this.planBlock(block, plate, room.blocks.filter((b) => b !== block));
        return plan ? [{ block, plan }] : [];
      }).sort((a, b) => a.plan.length - b.plan.length);
      if (!plans.length) throw new Error(`No block plan in "${room.def.template}"`);
      const { block, plan } = plans[0];
      for (const dir of plan) {
        const before = { c: block.c, r: block.r };
        this.goTo({ c: block.c - DELTA[dir].x, r: block.r - DELTA[dir].y });
        while (block.c === before.c && block.r === before.r) this.press({ x: DELTA[dir].x, y: DELTA[dir].y });
        for (let i = 0; i < 12; i++) this.press({});
      }
    }
  }
  private planBlock(block: Cell, plate: Cell, others: Cell[]): Dir[] | null {
    const { grid } = this.w.room.def;
    const reach = (from: Cell, to: Cell, b: Cell) => {
      const seen = new Set([cellKey(from.c, from.r)]);
      const queue = [from];
      for (const at of queue) {
        if (at.c === to.c && at.r === to.r) return true;
        for (const d of DIRS) {
          const n = { c: at.c + DELTA[d].x, r: at.r + DELTA[d].y };
          if (seen.has(cellKey(n.c, n.r)) || !'.PB'.includes(grid[n.r][n.c]) || [b, ...others].some((x) => x.c === n.c && x.r === n.r)) continue;
          seen.add(cellKey(n.c, n.r));
          queue.push(n);
        }
      }
      return false;
    };
    const queue = [{ b: { c: block.c, r: block.r }, at: cellOf(this.w.player), plan: [] as Dir[] }];
    const seen = new Set<string>();
    for (const s of queue) {
      if (s.b.c === plate.c && s.b.r === plate.r) return s.plan;
      for (const dir of DIRS) {
        const b = { c: s.b.c + DELTA[dir].x, r: s.b.r + DELTA[dir].y };
        const id = `${cellKey(b.c, b.r)}${dir}`;
        const stand = { c: s.b.c - DELTA[dir].x, r: s.b.r - DELTA[dir].y };
        if (seen.has(id) || !canPush(grid, [s.b, ...others], s.b, dir) || !reach(s.at, stand, s.b)) continue;
        seen.add(id);
        queue.push({ b, at: s.b, plan: [...s.plan, dir] });
      }
    }
    return null;
  }

  leave(dir: Dir): void {
    const { room } = this.w;
    const d = DELTA[dir];
    const door = DOOR_CELLS[dir][0];
    this.goTo({ c: door.c - d.x, r: door.r - d.y });
    while (this.w.room === room) this.press({ x: d.x, y: d.y });
    while (this.w.phase === 'transition') this.press({});
  }

  /** Visits every room, picking up keys, and saves the locked doors for when a key is in hand. */
  play(): void {
    const { w } = this;
    const unseen = (id: number): boolean =>
      id !== w.temple.boss && (!w.rooms[id].visited ||
        Object.entries(w.rooms[id].def.doors).some(([dir, d]) => dir !== w.rooms[id].def.back && unseen(d.to)));
    const visit = (): void => {
      this.solve();
      if (w.phase !== 'play') return;
      const { room } = w;
      if (room.def.kind === 'boss') {
        this.collect();
        this.goTo({ c: 10, r: 5 });
        for (let i = 0; i < 30 && w.phase === 'play'; i++) this.steer({ x: 160, y: 88 });
        return;
      }
      if (room.def.kind === 'treasure' && !room.chestOpen) this.useOn(cellsOf(room.def.grid, 'T')[0], { interact: true });
      this.collect();
      for (const dir of DIRS) {
        const door = room.def.doors[dir];
        if (!door || dir === room.def.back || !unseen(door.to)) continue;
        // Come back later for doors there is no key for yet.
        if (w.doorState(dir) === 'locked' && !w.player.keys) continue;
        this.leave(dir);
        visit();
        if (w.phase !== 'play') return;
        this.leave(OPPOSITE[dir]);
      }
    };
    for (let pass = 0; pass < 4 && w.phase === 'play' && unseen(w.temple.start); pass++) visit();
    if (w.phase !== 'play') return;
    const route: Dir[] = [];
    for (let at = w.temple.rooms[w.temple.boss]; at.back; at = w.temple.rooms[at.doors[at.back]!.to]) route.unshift(OPPOSITE[at.back]);
    for (const dir of route) this.leave(dir);
    visit();
  }
  /** Picks up everything useful. Hearts stay on the floor at full health. */
  private collect(): void {
    const { room, player } = this.w;
    const wanted = () => room.drops.find((d) => (d.kind === 'heart' ? player.hp < this.w.stats.maxHp : true));
    for (let drop = wanted(); drop && this.w.phase === 'play'; drop = wanted()) this.goToPoint(drop);
  }
  private goToPoint(to: Vec): void {
    const here = cellOf(this.w.player);
    const goal = cellOf(to);
    const next = here.c === goal.c && here.r === goal.r ? null : this.pathTo([goal]);
    this.steer(next ? centreOf(next) : to);
  }
}
