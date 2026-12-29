import { DELTA, DIRS, OPPOSITE, type Dir } from '../sim/geometry';
import type { Rng } from '../sim/rng';
import { PUZZLE_KINDS, type Door, type RoomKind } from '../sim/types';
import { baseRoomCount } from '../run/scaling';

export interface Node {
  id: number;
  gx: number;
  gy: number;
  kind: RoomKind;
  back: Dir | null;
  doors: Partial<Record<Dir, Door>>;
  hasKey: boolean;
}
export interface Graph {
  nodes: Node[];
  start: number;
  boss: number;
}

/** Builds the room tree: a main path to the boss, side branches, then locks, keys and room kinds. */
export function buildGraph(rng: Rng, temple: number): Graph | null {
  const count = baseRoomCount(temple) + rng.int(0, 2);
  const nodes: Node[] = [];
  const taken = new Set<string>();

  const add = (from: Node | null, dir: Dir | null): Node | null => {
    const gx = from && dir ? from.gx + DELTA[dir].x : 0;
    const gy = from && dir ? from.gy + DELTA[dir].y : 0;
    if (taken.has(`${gx},${gy}`)) return null;
    taken.add(`${gx},${gy}`);
    const node: Node = {
      id: nodes.length, gx, gy, kind: 'monster', back: dir && OPPOSITE[dir], doors: {}, hasKey: false,
    };
    nodes.push(node);
    if (from && dir) {
      from.doors[dir] = { to: node.id, lock: null };
      node.doors[OPPOSITE[dir]] = { to: from.id, lock: null };
    }
    return node;
  };
  const grow = (from: Node): Node | null => {
    for (const dir of rng.shuffle(DIRS)) {
      const node = add(from, dir);
      if (node) return node;
    }
    return null;
  };

  const start = add(null, null)!;
  start.kind = 'start';
  const path = [start];
  const pathLength = Math.ceil(count * 0.55);
  while (path.length < pathLength) {
    const node = grow(path[path.length - 1]);
    if (!node) return null;
    path.push(node);
  }
  const boss = path[path.length - 1];
  boss.kind = 'boss';
  const sides: Node[] = [];
  for (let tries = 0; nodes.length < count; tries++) {
    if (tries > 200) return null;
    const node = grow(rng.pick([...path.slice(0, -1), ...sides]));
    if (node) sides.push(node);
  }

  const parentOf = (n: Node): Node => nodes[n.doors[n.back!]!.to];
  const isLeaf = (n: Node) => Object.keys(n.doors).length === 1;
  const lockInto = (n: Node, lock: number) => {
    n.doors[n.back!]!.lock = lock;
    parentOf(n).doors[OPPOSITE[n.back!]]!.lock = lock;
  };

  const vaults = sides.filter(isLeaf);
  if (!vaults.length) return null;
  const vault = rng.pick(vaults);
  vault.kind = 'treasure';

  lockInto(boss, 0);
  let locks = 1;
  if (count >= 12) lockInto(vault, locks++);

  // Every key lies in front of every lock, so no order of spending keys can strand the player.
  const behindLock = (n: Node): boolean =>
    n.back !== null && (n.doors[n.back]!.lock !== null || behindLock(parentOf(n)));
  const plain = rng.shuffle(nodes.filter((n) => n.kind === 'monster' && !behindLock(n)));
  if (plain.length < locks + 3) return null;
  // Prefer keys in side rooms, so finding them means exploring.
  plain.sort((a, b) => Number(path.includes(a)) - Number(path.includes(b)));
  for (const node of plain.splice(0, locks)) node.hasKey = true;

  const puzzles = 3 + (count >= 13 ? 1 : 0);
  const kinds: RoomKind[] = [...rng.shuffle(PUZZLE_KINDS), rng.pick(PUZZLE_KINDS)];
  rng.shuffle(plain).slice(0, puzzles).forEach((n, i) => (n.kind = kinds[i]));

  return { nodes, start: start.id, boss: boss.id };
}
