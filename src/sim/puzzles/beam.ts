import { cellKey, COLS, DELTA, ROWS, type Cell, type Dir } from '../geometry';
import type { MirrorShape } from '../types';

export interface Mirror extends Cell {
  shape: MirrorShape;
}
export interface BeamStep extends Cell {
  /** Direction the light arrives from the previous cell, and leaves in. */
  into: Dir;
  out: Dir;
}
export interface BeamResult {
  steps: BeamStep[];
  /** Keys of the eyes that are lit. */
  lit: Set<number>;
  eyes: number;
}
export const EMITTERS: Record<string, Dir> = { '>': 'right', '<': 'left', '^': 'up', v: 'down' };

const TURN: Record<MirrorShape, Record<Dir, Dir>> = {
  '/': { right: 'up', up: 'right', left: 'down', down: 'left' },
  '\\': { right: 'down', down: 'right', left: 'up', up: 'left' },
};
export const flip = (s: MirrorShape): MirrorShape => (s === '/' ? '\\' : '/');

/** Finds mirrors in reading order, with the shapes written in the grid. */
export function findMirrors(grid: readonly string[]): Mirror[] {
  const out: Mirror[] = [];
  grid.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      if (ch === '/' || ch === '\\') out.push({ c, r, shape: ch });
    }),
  );
  return out;
}

export function traceBeams(grid: readonly string[], mirrors: readonly Mirror[]): BeamResult {
  const shapes = new Map(mirrors.map((m) => [cellKey(m.c, m.r), m.shape]));
  const steps: BeamStep[] = [];
  const lit = new Set<number>();
  let eyes = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (grid[r][c] === 'S') eyes++;
      let dir = EMITTERS[grid[r][c]];
      if (!dir) continue;
      let at = { c, r };
      const seen = new Set<string>();
      for (;;) {
        at = { c: at.c + DELTA[dir].x, r: at.r + DELTA[dir].y };
        const tile = grid[at.r]?.[at.c];
        if (tile === 'S') lit.add(cellKey(at.c, at.r));
        const shape = shapes.get(cellKey(at.c, at.r));
        if (tile === undefined || (tile !== '.' && !shape)) break;
        const id = `${at.c},${at.r},${dir}`;
        if (seen.has(id)) break;
        seen.add(id);
        const out: Dir = shape ? TURN[shape][dir] : dir;
        steps.push({ ...at, into: dir, out });
        dir = out;
      }
    }
  }
  return { steps, lit, eyes };
}

export const beamSolved = (b: BeamResult): boolean => b.eyes > 0 && b.lit.size === b.eyes;
