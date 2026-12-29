export const TILE = 16;
export const COLS = 20;
export const ROWS = 11;
export const ROOM_W = COLS * TILE;
export const ROOM_H = ROWS * TILE;

export type Dir = 'up' | 'down' | 'left' | 'right';
export const DIRS: readonly Dir[] = ['up', 'down', 'left', 'right'];
export const DELTA: Record<Dir, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
export const OPPOSITE: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };

export interface Cell {
  c: number;
  r: number;
}
export interface Vec {
  x: number;
  y: number;
}
/** A rectangle given by its centre and half extents. */
export interface Box extends Vec {
  hw: number;
  hh: number;
}

/** The border tiles each door occupies. */
export const DOOR_CELLS: Record<Dir, readonly Cell[]> = {
  up: [{ c: 9, r: 0 }, { c: 10, r: 0 }],
  down: [{ c: 9, r: 10 }, { c: 10, r: 10 }],
  left: [{ c: 0, r: 5 }],
  right: [{ c: 19, r: 5 }],
};
/** The floor tiles just inside each door, which must always stay clear. */
export const APPROACH_CELLS: Record<Dir, readonly Cell[]> = {
  up: [{ c: 9, r: 1 }, { c: 10, r: 1 }],
  down: [{ c: 9, r: 9 }, { c: 10, r: 9 }],
  left: [{ c: 1, r: 5 }],
  right: [{ c: 18, r: 5 }],
};

export const cellKey = (c: number, r: number): number => r * COLS + c;
export const cellOf = (p: Vec): Cell => ({ c: Math.floor(p.x / TILE), r: Math.floor(p.y / TILE) });
export const centreOf = (cell: Cell): Vec => ({ x: cell.c * TILE + TILE / 2, y: cell.r * TILE + TILE / 2 });
export const overlaps = (a: Box, b: Box): boolean =>
  Math.abs(a.x - b.x) < a.hw + b.hw && Math.abs(a.y - b.y) < a.hh + b.hh;
export const cellBox = (cell: Cell): Box => ({ ...centreOf(cell), hw: TILE / 2, hh: TILE / 2 });
export const distance = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
export const towards = (a: Vec, b: Vec): Vec => {
  const d = distance(a, b) || 1;
  return { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
};
export const facingOf = (v: Vec, fallback: Dir): Dir => {
  if (Math.abs(v.x) < 0.01 && Math.abs(v.y) < 0.01) return fallback;
  if (Math.abs(v.x) > Math.abs(v.y)) return v.x < 0 ? 'left' : 'right';
  return v.y < 0 ? 'up' : 'down';
};
