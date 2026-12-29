import { APPROACH_CELLS, COLS, DELTA, DIRS, ROWS, type Cell, type Dir } from '../geometry';

const isApproach = (c: number, r: number) =>
  DIRS.some((d) => APPROACH_CELLS[d].some((a) => a.c === c && a.r === r));

const nearReset = (grid: readonly string[], c: number, r: number) =>
  grid[r][c] === 'R' || DIRS.some((d) => grid[r + DELTA[d].y]?.[c + DELTA[d].x] === 'R');

/** Blocks slide only onto free floor or plates: never against a door or the reset plate, so both stay reachable. */
export function canPush(grid: readonly string[], blocks: readonly Cell[], block: Cell, dir: Dir): boolean {
  const c = block.c + DELTA[dir].x;
  const r = block.r + DELTA[dir].y;
  if (c < 1 || r < 1 || c > COLS - 2 || r > ROWS - 2 || isApproach(c, r) || nearReset(grid, c, r)) return false;
  if (blocks.some((b) => b.c === c && b.r === r)) return false;
  const tile = grid[r][c];
  return tile === '.' || tile === 'P' || tile === 'B';
}

export function platesCovered(grid: readonly string[], blocks: readonly Cell[]): number {
  return blocks.filter((b) => grid[b.r][b.c] === 'P').length;
}

export function blocksSolved(grid: readonly string[], blocks: readonly Cell[]): boolean {
  const plates = grid.join('').split('P').length - 1;
  return plates > 0 && platesCovered(grid, blocks) === plates;
}
