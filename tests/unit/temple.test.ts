import { describe, expect, it } from 'vitest';
import { generateTemple } from '../../src/gen/temple';
import { findProblem } from '../../src/gen/validate';

describe('generated temples', () => {
  it('is the same for the same seed, and different for another', () => {
    expect(generateTemple(42, 2)).toEqual(generateTemple(42, 2));
    expect(generateTemple(42, 2)).not.toEqual(generateTemple(43, 2));
  });
  it('is rejected when a key sits behind the only lock', () => {
    const temple = structuredClone(generateTemple(7, 1));
    for (const room of temple.rooms) room.hasKey = room.kind === 'boss';
    expect(findProblem(temple)).toBe('can run out of keys');
  });
});
