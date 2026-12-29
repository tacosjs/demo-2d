import { expect, it } from 'vitest';
import { generateTemple } from '../../src/gen/temple';
import { findProblem } from '../../src/gen/validate';
import { OPPOSITE, type Dir } from '../../src/sim/geometry';
import { beamSolved, findMirrors, traceBeams } from '../../src/sim/puzzles/beam';
import type { Door } from '../../src/sim/types';

/** One test file per temple number, so Vitest runs them in parallel. */
export function checkTemples(number: number): void {
  it(`temple ${number} can always be finished, over 1,000 seeds`, () => {
    for (let seed = 1; seed <= 1000; seed++) {
      const temple = generateTemple(seed, number);
      const { rooms } = temple;
      expect(findProblem(temple)).toBeNull();
      const min = 8 + 2 * (number - 1);
      expect(rooms.length).toBeGreaterThanOrEqual(min);
      expect(rooms.length).toBeLessThanOrEqual(min + 2);
      const kinds = new Set(rooms.map((r) => r.kind));
      for (const kind of ['start', 'monster', 'blocks', 'crystal', 'beam', 'treasure', 'boss'] as const) {
        expect(kinds.has(kind), `seed ${seed} has ${kind}`).toBe(true);
      }
      for (const room of rooms) {
        for (const [dir, door] of Object.entries(room.doors) as [Dir, Door][]) {
          expect(rooms[door.to].doors[OPPOSITE[dir]]).toEqual({ to: room.id, lock: door.lock });
        }
        if (room.hasKey) expect(room.spawns.length).toBeGreaterThan(0);
        if (room.kind === 'monster') expect(room.spawns.length).toBeGreaterThan(0);
        if (room.kind === 'beam') {
          const mirrors = findMirrors(room.grid).map((m, i) => ({ ...m, shape: room.mirrors[i] }));
          expect(beamSolved(traceBeams(room.grid, mirrors)), 'starts unsolved').toBe(false);
        }
      }
    }
  });
}
