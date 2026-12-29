/** Dying costs half the wallet, rounded in Jim's favour. */
export const walletAfterDeath = (coins: number): number => Math.ceil(coins / 2);
