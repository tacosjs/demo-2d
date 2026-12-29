import { describe, expect, it } from 'vitest';
import { reflect, withWalls } from '../../src/gen/populate';
import { TEMPLATES, templatesFor } from '../../src/gen/templates';
import { APPROACH_CELLS, cellKey, COLS, DELTA, DIRS, type Cell } from '../../src/sim/geometry';
import { beamSolved, findMirrors, flip, traceBeams } from '../../src/sim/puzzles/beam';
import { blocksSolved, canPush } from '../../src/sim/puzzles/blocks';
import { isRaised, otherColour } from '../../src/sim/puzzles/crystal';
import { cellsOf } from '../../src/sim/room';
import type { Colour } from '../../src/sim/types';

const gridOf = (rows: readonly string[]) => withWalls(rows, DIRS);
const step = (at: Cell, dir: (typeof DIRS)[number]): Cell => ({ c: at.c + DELTA[dir].x, r: at.r + DELTA[dir].y });

function flood(from: Cell, free: (c: number, r: number) => boolean): Set<number> {
  const seen = new Set([cellKey(from.c, from.r)]);
  const queue = [from];
  while (queue.length) {
    const at = queue.pop()!;
    for (const dir of DIRS) {
      const n = step(at, dir);
      const k = cellKey(n.c, n.r);
      if (seen.has(k) || !free(n.c, n.r)) continue;
      seen.add(k);
      queue.push(n);
    }
  }
  return seen;
}
const entrance = APPROACH_CELLS.left[0];

describe('every template', () => {
  it.each(TEMPLATES.map((t) => [t.name, t] as const))('%s is well formed with all doors connected', (_, t) => {
    expect(t.rows).toHaveLength(9);
    for (const row of t.rows) expect(row).toMatch(/^[.#MTBPRCrbG><^v/\\SOK]{18}$/);
    for (const [h, v] of [[false, false], [true, false], [false, true], [true, true]]) {
      const grid = gridOf(reflect(t.rows, h, v));
      const reached = flood(entrance, (c, r) => '.MPRG'.includes(grid[r][c]));
      for (const dir of DIRS) {
        for (const a of APPROACH_CELLS[dir]) expect(reached.has(cellKey(a.c, a.r)), `${dir} door`).toBe(true);
      }
      for (const m of cellsOf(grid, 'M')) {
        expect(reached.has(cellKey(m.c, m.r)), 'monsters can be reached').toBe(true);
        for (const dir of DIRS) {
          for (const a of APPROACH_CELLS[dir]) expect(Math.hypot(a.c - m.c, a.r - m.r)).toBeGreaterThan(1.9);
        }
      }
    }
  });
});

it('has enough variety', () => {
  expect(TEMPLATES.length).toBeGreaterThanOrEqual(40);
  expect(new Set(TEMPLATES.map((t) => t.name)).size).toBe(TEMPLATES.length);
});

describe('block puzzles', () => {
  it.each(templatesFor('blocks').map((t) => [t.name, t] as const))(
    '%s can be solved or reset from every position the player can create', (_, t) => {
      const grid = gridOf(t.rows);
      const reset = cellsOf(grid, 'R')[0];
      const region = (blocks: Cell[], from: Cell) =>
        flood(from, (c, r) => '.PRB'.includes(grid[r][c]) && !blocks.some((b) => b.c === c && b.r === r));
      const seen = new Set<string>();
      const queue = [{ blocks: cellsOf(grid, 'B'), at: entrance }];
      let solvable = false;
      while (queue.length) {
        const { blocks, at } = queue.pop()!;
        const open = region(blocks, at);
        const id = blocks.map((b) => cellKey(b.c, b.r)).sort((a, b) => a - b).join() + '|' + Math.min(...open);
        if (seen.has(id)) continue;
        seen.add(id);
        if (blocksSolved(grid, blocks)) {
          solvable = true;
          for (const dir of DIRS) for (const a of APPROACH_CELLS[dir]) expect(open.has(cellKey(a.c, a.r))).toBe(true);
          continue;
        }
        expect(open.has(cellKey(reset.c, reset.r)), 'reset plate reachable').toBe(true);
        for (const block of blocks) {
          for (const dir of DIRS) {
            const stand = { c: block.c - DELTA[dir].x, r: block.r - DELTA[dir].y };
            if (!open.has(cellKey(stand.c, stand.r)) || !canPush(grid, blocks, block, dir)) continue;
            queue.push({ blocks: blocks.map((b) => (b === block ? step(b, dir) : b)), at: { c: block.c, r: block.r } });
          }
        }
      }
      expect(solvable).toBe(true);
    });
});

describe('crystal puzzles', () => {
  it.each(templatesFor('crystal').map((t) => [t.name, t] as const))(
    '%s needs the crystal and can never trap the player', (_, t) => {
      const grid = gridOf(t.rows);
      const goal = cellsOf(grid, 'G')[0];
      const free = (raised: Colour) => (c: number, r: number) =>
        '.G'.includes(grid[r][c]) || ('rb'.includes(grid[r][c]) && !isRaised(grid[r][c], raised));
      const moves = (at: Cell, raised: Colour) => {
        const out: { at: Cell; raised: Colour }[] = [];
        for (const dir of DIRS) {
          const n = step(at, dir);
          if (free(raised)(n.c, n.r)) out.push({ at: n, raised });
          const next = otherColour(raised);
          if (grid[n.r][n.c] === 'C' && !isRaised(grid[at.r][at.c], next)) out.push({ at, raised: next });
        }
        return out;
      };
      const canFinish = (from: { at: Cell; raised: Colour }) => {
        const seen = new Map([[`${cellKey(from.at.c, from.at.r)}${from.raised}`, from]]);
        for (const s of seen.values()) {
          for (const n of moves(s.at, s.raised)) seen.set(`${cellKey(n.at.c, n.at.r)}${n.raised}`, seen.get(`${cellKey(n.at.c, n.at.r)}${n.raised}`) ?? n);
        }
        return { seen, ok: seen.has(`${cellKey(goal.c, goal.r)}red`) || seen.has(`${cellKey(goal.c, goal.r)}blue`) };
      };
      expect(flood(entrance, free('red')).has(cellKey(goal.c, goal.r)), 'starts unsolved').toBe(false);
      const all = canFinish({ at: entrance, raised: 'red' });
      expect(all.ok).toBe(true);
      for (const s of all.seen.values()) expect(canFinish(s).ok, 'never trapped').toBe(true);
    });
});

describe('beam puzzles', () => {
  it.each(templatesFor('beam').map((t) => [t.name, t] as const))('%s works in every reflection', (_, t) => {
    for (const [h, v] of [[false, false], [true, false], [false, true], [true, true]]) {
      const grid = gridOf(reflect(t.rows, h, v));
      const mirrors = findMirrors(grid);
      expect(beamSolved(traceBeams(grid, mirrors)), 'drawn solution lights every eye').toBe(true);
      expect(beamSolved(traceBeams(grid, mirrors.map((m) => ({ ...m, shape: flip(m.shape) }))))).toBe(false);
      const reached = flood(entrance, (c, r) => grid[r][c] === '.');
      for (const m of mirrors) {
        expect(DIRS.some((d) => reached.has((m.r + DELTA[d].y) * COLS + m.c + DELTA[d].x)), 'mirror reachable').toBe(true);
      }
    }
  });
});
