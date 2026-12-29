import { Rng } from '../sim/rng';
import type { Temple } from '../sim/types';
import { buildGraph } from './graph';
import { populate } from './populate';
import { findProblem } from './validate';

/** The same seed, number and guardian always give the same temple. */
export function generateTemple(seed: number, number: number, guardian: Temple['guardian'] = { kind: 'raccoon', hard: false }): Temple {
  for (let attempt = 0; attempt < 500; attempt++) {
    const rng = new Rng((seed + Math.imul(number, 7919) + Math.imul(attempt, 104729)) >>> 0);
    const graph = buildGraph(rng, number);
    if (!graph) continue;
    const used = new Set<string>();
    const rooms = graph.nodes.map((n) => populate(n, rng, number, used));
    const temple: Temple = { seed, number, rooms, start: graph.start, boss: graph.boss, guardian };
    if (!findProblem(temple)) return temple;
  }
  throw new Error(`No valid temple for seed ${seed}, number ${number}`);
}
