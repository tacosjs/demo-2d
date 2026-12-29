import { describe, expect, it } from 'vitest';
import { afterClear, afterDeath, afterWin, buyUpgrade, walletAfterDeath } from '../../src/run/economy';
import { heroStats, POWER_IDS } from '../../src/run/powers';
import { afterTemple, chooseReward, guardianOf, newRun, shopOf, templeOf, type Run } from '../../src/run/run';
import { loadProfile, newProfile, saveProfile, type Profile } from '../../src/run/save';
import { NO_UPGRADES, UPGRADES } from '../../src/run/upgrades';
import { cellsOf } from '../../src/sim/room';
import { World } from '../../src/sim/world';
import { Bot } from './bot';

const at = (temple: number, over: Partial<Run> = {}): Run => ({ ...newRun(7, NO_UPGRADES), temple, ...over });

describe('a run', () => {
  it('meets three different bosses, one of them again in its hard form, then the final boss', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const g = [1, 2, 3, 4, 5].map((temple) => guardianOf({ ...newRun(seed, NO_UPGRADES), temple }));
      expect(new Set(g.slice(0, 3).map((x) => x.kind))).toEqual(new Set(['raccoon', 'slime', 'bamboo']));
      expect(g.slice(0, 3).some((x) => x.hard)).toBe(false);
      expect(g[3].hard).toBe(true);
      expect(g[3].kind).not.toBe('samurai');
      expect(g[4]).toEqual({ kind: 'samurai', hard: false });
      expect(guardianOf({ ...newRun(seed, NO_UPGRADES), temple: 6 }).hard).toBe(true);
    }
  });
  it('offers three different powers after a boss and adds the chosen one', () => {
    const run = afterTemple(at(1), { powers: ['damage'], hp: 3, steps: 600 }, NO_UPGRADES);
    expect(run).toMatchObject({ temple: 2, hp: 7, steps: 600, powers: ['damage'] });
    expect(new Set(run.reward).size).toBe(3);
    const chosen = chooseReward({ ...run, reward: ['heart', 'speed', 'reach'] }, 0, NO_UPGRADES);
    expect(chosen).toMatchObject({ reward: null, powers: ['damage', 'heart'], hp: 9 });
  });
  it('starts with a power once that upgrade is bought', () => {
    expect(newRun(3, NO_UPGRADES).powers).toHaveLength(0);
    expect(newRun(3, { ...NO_UPGRADES, starter: 1 }).powers).toHaveLength(1);
  });
  it('still generates temples deep into endless mode', () => {
    for (const temple of [6, 7, 12, 30]) expect(templeOf(at(temple, { endless: true })).rooms.length).toBeGreaterThan(17);
  });
});

describe('the shop', () => {
  const visit = (run: Run, coins: number) => {
    const { temple, offers } = shopOf(run);
    return new World(temple, { coins, offers, powers: run.powers, hp: run.hp });
  };
  const buy = (w: World, item: string) => new Bot(w, true).useOn(w.offers.find((o) => o.item === item)!, { interact: true });

  it('sells health and two different powers, the same ones every time', () => {
    const { offers } = shopOf(at(2));
    expect(offers.map((o) => o.item).slice(0, 2)).toEqual(['heartRefill', 'potion']);
    expect(POWER_IDS).toEqual(expect.arrayContaining(offers.slice(2).map((o) => o.item)));
    expect(offers[2].item).not.toBe(offers[3].item);
    expect(shopOf(at(2))).toEqual(shopOf(at(2)));
    expect(cellsOf(shopOf(at(2)).temple.rooms[0].grid, 'O')).toHaveLength(offers.length);
  });
  it('takes coins, hands over the goods, and runs out', () => {
    const w = visit(at(2), 100);
    const { item, price } = w.offers[2];
    buy(w, item);
    expect(w.powers).toEqual([item]);
    expect(w.player.coins).toBe(100 - price);
    buy(w, item);
    expect(w.powers, 'sold out').toHaveLength(1);
    expect(w.player.coins).toBe(100 - price);
  });
  it('heals, but refuses when health is full or coins are short', () => {
    const w = visit(at(2, { hp: 5 }), 5);
    buy(w, 'potion');
    expect(w.player).toMatchObject({ hp: 5, coins: 5 });
    buy(w, 'heartRefill');
    expect(w.player).toMatchObject({ hp: 7, coins: 1 });
    const full = visit(at(2), 50);
    buy(full, 'heartRefill');
    expect(full.player.coins).toBe(50);
  });
  it('remembers what was already bought when the run is resumed', () => {
    expect(shopOf(at(2, { stock: [1, 0, 0, 1] })).offers.map((o) => o.stock)).toEqual([1, 0, 0, 1]);
  });
});

describe('coins, upgrades and records', () => {
  it('halves the wallet on death, in favour of Jim', () => {
    expect([0, 1, 7, 10].map(walletAfterDeath)).toEqual([0, 1, 4, 5]);
  });
  it('keeps upgrades and records on death, and ends the run', () => {
    const before: Profile = { ...newProfile(), coins: 3, upgrades: { ...NO_UPGRADES, heart: 2 }, run: at(3) };
    expect(afterDeath(before, 21)).toEqual({ ...before, coins: 11, run: null });
  });
  it('charges rising prices for upgrades, up to the cap', () => {
    let p: Profile = { ...newProfile(), coins: 1000 };
    for (const price of UPGRADES.heart.prices) {
      const next = buyUpgrade(p, 'heart')!;
      expect(next.coins).toBe(p.coins - price);
      p = next;
    }
    expect(buyUpgrade(p, 'heart')).toBeNull();
    expect(heroStats([], p.upgrades).maxHp).toBe(14);
    expect(buyUpgrade({ ...newProfile(), coins: 29 }, 'heart')).toBeNull();
  });
  it('records clears and the fastest win', () => {
    const p = afterWin(afterWin(afterClear(newProfile(), 12, 5), 9000), 12000);
    expect(p).toMatchObject({ coins: 12, records: { wins: 2, best: 5, templesCleared: 1, fastest: 9000 } });
  });
});

describe('saving', () => {
  const store = (text?: string) => {
    const data = new Map(text === undefined ? [] : [['jims-temples', text]]);
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  };
  const full: Profile = {
    version: 2, coins: 12, upgrades: { heart: 1, damage: 2, speed: 0, starter: 1 },
    records: { wins: 1, templesCleared: 6, best: 5, fastest: 50_000 },
    run: { ...at(3), powers: ['heart', 'heart'], stock: [3, 1, 0, 1], hp: 9 },
  };
  it('survives a round trip', () => {
    const s = store();
    expect(saveProfile(s, full)).toBe(true);
    expect(loadProfile(s)).toEqual(full);
  });
  it('carries over coins from the first version', () => {
    expect(loadProfile(store('{"version":1,"coins":9,"templesCleared":2}'))).toMatchObject({ coins: 9, records: { templesCleared: 2 }, run: null });
  });
  it('drops a damaged run but keeps the rest', () => {
    for (const run of [{ ...full.run, powers: ['nope'] }, { ...full.run, stock: 'x' }, { ...full.run, seed: null }, 5]) {
      expect(loadProfile(store(JSON.stringify({ ...full, run })))).toEqual({ ...full, run: null });
    }
  });
  it('starts fresh from unreadable data', () => {
    for (const text of ['{oops', 'null', '{"version":9}']) expect(loadProfile(store(text))).toEqual(newProfile());
  });
});
