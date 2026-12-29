import { COLS, DOOR_CELLS, type Dir } from '../sim/geometry';
import { beamSolved, findMirrors, flip, traceBeams } from '../sim/puzzles/beam';
import type { Rng } from '../sim/rng';
import type { MirrorShape, MonsterKind, MonsterSpawn, RoomDef } from '../sim/types';
import type { Node } from './graph';
import { templatesFor, type Template } from './templates';

const FLIP_H: Record<string, string> = { '/': '\\', '\\': '/', '>': '<', '<': '>' };
const FLIP_V: Record<string, string> = { '/': '\\', '\\': '/', '^': 'v', v: '^' };

/** Mirrors a layout left-right and/or top-bottom, turning mirrors and light sources with it. */
export function reflect(rows: readonly string[], h: boolean, v: boolean): string[] {
  let out = [...rows];
  if (h) out = out.map((l) => [...l].reverse().map((ch) => FLIP_H[ch] ?? ch).join(''));
  if (v) out = out.reverse().map((l) => [...l].map((ch) => FLIP_V[ch] ?? ch).join(''));
  return out;
}

/** Adds the outer walls, with D where doors are. */
export function withWalls(rows: readonly string[], doors: readonly Dir[]): string[] {
  const grid = [
    '#'.repeat(COLS).split(''),
    ...rows.map((l) => ['#', ...l, '#']),
    '#'.repeat(COLS).split(''),
  ];
  for (const dir of doors) for (const { c, r } of DOOR_CELLS[dir]) grid[r][c] = 'D';
  return grid.map((l) => l.join(''));
}

/** Random starting mirrors that leave the puzzle unsolved. */
export function scrambleMirrors(grid: readonly string[], rng: Rng): MirrorShape[] {
  const mirrors = findMirrors(grid);
  if (!mirrors.length) return [];
  for (let tries = 0; tries < 50; tries++) {
    const mixed = mirrors.map((m) => ({ ...m, shape: rng.chance(0.5) ? m.shape : flip(m.shape) }));
    if (!beamSolved(traceBeams(grid, mixed))) return mixed.map((m) => m.shape);
  }
  return mirrors.map((m) => flip(m.shape));
}

function pickSpawns(grid: readonly string[], rng: Rng, temple: number, hasKey: boolean): MonsterSpawn[] {
  const spots = grid.flatMap((row, r) => [...row].flatMap((ch, c) => (ch === 'M' ? [{ c, r }] : [])));
  const count = Math.min(spots.length, rng.int(2, 4) + Math.floor(temple / 2) + (hasKey ? 1 : 0));
  const kinds: MonsterKind[] = ['chaser', 'chaser', 'shooter', 'charger'];
  return rng.shuffle(spots).slice(0, count).map((s) => ({ ...s, kind: rng.pick(kinds) }));
}

export function populate(node: Node, rng: Rng, temple: number, used: Set<string>): RoomDef {
  const all = templatesFor(node.kind);
  const fresh = all.filter((x) => !used.has(x.name));
  const template: Template = rng.pick(fresh.length ? fresh : all);
  used.add(template.name);
  const marked = withWalls(reflect(template.rows, rng.chance(0.5), rng.chance(0.5)), Object.keys(node.doors) as Dir[]);
  return {
    ...node,
    template: template.name,
    grid: marked.map((l) => l.replaceAll('M', '.')),
    spawns: pickSpawns(marked, rng, temple, node.hasKey),
    raised: 'red',
    mirrors: scrambleMirrors(marked, rng),
  };
}

