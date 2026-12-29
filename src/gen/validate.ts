import type { Door, Temple } from '../sim/types';

/**
 * Plays out every order in which keys could be spent. Returns a reason when some order leaves
 * a room out of reach, or null when the temple can always be finished.
 */
export function findProblem(temple: Temple): string | null {
  const { rooms } = temple;
  if (rooms.filter((r) => r.kind === 'boss').length !== 1) return 'needs exactly one boss room';
  if (rooms[temple.boss]?.kind !== 'boss') return 'boss room not marked';
  if (!rooms.some((r) => r.kind === 'treasure')) return 'no treasure room';

  const explore = (opened: ReadonlySet<number>): string | null => {
    const seen = new Set([temple.start]);
    const frontier = new Set<number>();
    const queue = [temple.start];
    while (queue.length) {
      for (const door of Object.values(rooms[queue.pop()!].doors) as Door[]) {
        if (door.lock !== null && !opened.has(door.lock)) frontier.add(door.lock);
        else if (!seen.has(door.to)) {
          seen.add(door.to);
          queue.push(door.to);
        }
      }
    }
    if (!frontier.size) return seen.size === rooms.length ? null : 'some rooms are not connected';
    const keys = rooms.filter((r) => r.hasKey && seen.has(r.id)).length - opened.size;
    if (keys <= 0) return 'can run out of keys';
    for (const lock of frontier) {
      const problem = explore(new Set([...opened, lock]));
      if (problem) return problem;
    }
    return null;
  };
  return explore(new Set());
}
