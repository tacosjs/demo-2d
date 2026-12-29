/** How temple number changes size and difficulty. */
export const enemyHealthScale = (temple: number): number => 1 + 0.3 * (temple - 1);
export const enemyDamage = (base: number, temple: number): number => base + Math.floor((temple - 1) / 2);
/** Room count before random variation of 0 to 2. */
export const baseRoomCount = (temple: number): number => 8 + 2 * (temple - 1);
