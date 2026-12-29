import type { Colour } from '../types';

export const otherColour = (c: Colour): Colour => (c === 'red' ? 'blue' : 'red');
export const barrierColour = (tile: string): Colour | null =>
  tile === 'r' ? 'red' : tile === 'b' ? 'blue' : null;
/** A barrier blocks the way while its colour is the raised one. */
export const isRaised = (tile: string, raised: Colour): boolean => barrierColour(tile) === raised;
