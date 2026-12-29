import type { Drop, Enemy, Hazard, Projectile } from './entities';
import { cellOf, centreOf, COLS, ROWS, type Box, type Cell, type Dir, type Vec } from './geometry';
import { findMirrors, traceBeams, type BeamResult, type Mirror } from './puzzles/beam';
import { isRaised } from './puzzles/crystal';
import type { Colour, RoomDef } from './types';

export interface Block extends Cell {
  /** Where it was pushed from, and steps left in the slide (visual only). */
  from: Cell;
  slide: number;
}

/** The changing state of one room. */
export interface RoomState {
  def: RoomDef;
  visited: boolean;
  done: boolean;
  enemies: Enemy[];
  projectiles: Projectile[];
  drops: Drop[];
  hazards: Hazard[];
  blocks: Block[];
  raised: Colour;
  mirrors: Mirror[];
  beams: BeamResult;
  chestOpen: boolean;
  /** Centre of the way out, once it is open. */
  portal: Vec | null;
}

export function newRoom(def: RoomDef): RoomState {
  const room: RoomState = {
    def, visited: false, done: def.kind === 'start' || def.kind === 'treasure' || def.kind === 'shop',
    enemies: [], projectiles: [], drops: [], hazards: [], blocks: [], raised: def.raised, mirrors: [],
    beams: { steps: [], lit: new Set(), eyes: 0 }, chestOpen: false, portal: null,
  };
  resetPuzzle(room);
  return room;
}

export function resetPuzzle(room: RoomState): void {
  const { def } = room;
  room.blocks = cellsOf(def.grid, 'B').map((c) => ({ ...c, from: c, slide: 0 }));
  room.raised = def.raised;
  room.mirrors = findMirrors(def.grid).map((m, i) => ({ ...m, shape: def.mirrors[i] ?? m.shape }));
  room.beams = traceBeams(def.grid, room.mirrors);
}

export function cellsOf(grid: readonly string[], tile: string): Cell[] {
  return grid.flatMap((row, r) => [...row].flatMap((ch, c) => (ch === tile ? [{ c, r }] : [])));
}

const SOLID = new Set(['#', 'C', 'T', '/', '\\', '>', '<', '^', 'v', 'S', 'O', 'K']);

/** Barriers all stay down once the puzzle is solved, so the way back is free. */
export const barrierUp = (room: RoomState, tile: string): boolean => !room.done && isRaised(tile, room.raised);

/** Whether a tile blocks movement. Doors are decided by the caller. */
export function isSolid(room: RoomState, c: number, r: number, doorOpen: (c: number, r: number) => boolean): boolean {
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return false;
  const tile = room.def.grid[r][c];
  if (tile === 'D') return !doorOpen(c, r);
  if (SOLID.has(tile) || barrierUp(room, tile)) return true;
  return room.blocks.some((b) => b.c === c && b.r === r);
}

export type SolidAt = (c: number, r: number) => boolean;

export function boxHitsSolid(box: Box, solid: SolidAt): boolean {
  const a = cellOf({ x: box.x - box.hw, y: box.y - box.hh });
  const b = cellOf({ x: box.x + box.hw - 0.001, y: box.y + box.hh - 0.001 });
  for (let r = a.r; r <= b.r; r++) for (let c = a.c; c <= b.c; c++) if (solid(c, r)) return true;
  return false;
}

/** Moves in small steps, one axis at a time, stopping at walls. Returns true when something was hit. */
export function moveBox(box: Box, dx: number, dy: number, solid: SolidAt): boolean {
  let hit = false;
  for (const [axis, amount] of [['x', dx], ['y', dy]] as const) {
    const steps = Math.ceil(Math.abs(amount));
    for (let i = 0; i < steps; i++) {
      const before = box[axis];
      box[axis] += amount / steps;
      if (boxHitsSolid(box, solid)) {
        box[axis] = before;
        hit = true;
        break;
      }
    }
  }
  return hit;
}

/** Whether nothing solid lies between two points, ignoring the cell of the second one. */
export function clearLine(from: Box | { x: number; y: number }, to: Cell, solid: SolidAt): boolean {
  const end = centreOf(to);
  for (let i = 1; i < 12; i++) {
    const cell = cellOf({ x: from.x + ((end.x - from.x) * i) / 12, y: from.y + ((end.y - from.y) * i) / 12 });
    if (cell.c === to.c && cell.r === to.r) return true;
    if (solid(cell.c, cell.r)) return false;
  }
  return true;
}

export const doorDirAt = (c: number, r: number): Dir =>
  r === 0 ? 'up' : r === ROWS - 1 ? 'down' : c === 0 ? 'left' : 'right';
