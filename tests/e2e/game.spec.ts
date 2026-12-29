import { expect, test, type Page } from '@playwright/test';
import { generateTemple } from '../../src/gen/temple';
import type { Dir } from '../../src/sim/geometry';
import type { Door } from '../../src/sim/types';

/** A temple whose start room leads straight to a monster room that always drops a key. */
function findSeed(): { seed: number; dir: Dir } {
  for (let seed = 1; seed < 5000; seed++) {
    const t = generateTemple(seed, 1);
    for (const [dir, door] of Object.entries(t.rooms[t.start].doors) as [Dir, Door][]) {
      const room = t.rooms[door.to];
      if (room.hasKey && room.spawns.every((s) => s.kind === 'chaser')) return { seed, dir };
    }
  }
  throw new Error('no seed');
}
const { seed, dir } = findSeed();

/** Fails the test on any browser error. */
function watch(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}

interface Pad {
  move(x: number, y: number): Promise<void>;
  press(button: 'attack' | 'pause'): Promise<void>;
}
const look = (page: Page) =>
  page.evaluate(() => {
    const w = (window as any).game.world;
    const p = w.player;
    return {
      room: w.room.def.id, phase: w.phase, x: p.x, y: p.y, facing: p.facing,
      enemies: w.room.enemies.map((e: any) => ({ x: e.x, y: e.y })),
      drops: w.room.drops.map((d: any) => ({ kind: d.kind, x: d.x, y: d.y })),
    };
  });

/** The game reacts on its next frame, so wait for it. */
const started = (page: Page) => page.waitForFunction(() => (window as any).game.world !== null);

/** Title, then the upgrade screen, then temple 1. */
async function begin(page: Page, confirm: () => Promise<void>): Promise<void> {
  await confirm();
  await expect(page.getByRole('heading', { name: 'Before you go' })).toBeVisible();
  await confirm();
}

async function playFirstFight(page: Page, pad: Pad): Promise<void> {
  await started(page);
  const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
  const start = (await look(page)).room;
  await pad.move(d[0], d[1]);
  await expect.poll(async () => (await look(page)).room, { timeout: 8000 }).not.toBe(start);
  await pad.move(0, 0);
  await expect.poll(async () => (await look(page)).phase).toBe('play');
  // The fight itself is real; only damage to Jim is switched off, so the test cannot lose.
  await page.evaluate(() => { (window as any).game.world.player.hurt = 1e9; });

  await expect(async () => {
    const s = await look(page);
    if (s.enemies.length) {
      // Chasers come to Jim: turn to the nearest and swing.
      const near = s.enemies.sort((a: any, b: any) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0];
      const [dx, dy] = [near.x - s.x, near.y - s.y];
      if (Math.abs(dx) > Math.abs(dy)) await pad.move(Math.sign(dx), 0);
      else await pad.move(0, Math.sign(dy));
      await pad.press('attack');
      await pad.move(0, 0);
    }
    expect(s.enemies).toHaveLength(0);
  }).toPass({ timeout: 30_000, intervals: [30] });

  await expect(async () => {
    const s = await look(page);
    const key = s.drops.find((x: any) => x.kind === 'key');
    if (key) {
      const [dx, dy] = [key.x - s.x, key.y - s.y];
      await pad.move(Math.abs(dx) > 4 ? Math.sign(dx) : 0, Math.abs(dy) > 4 ? Math.sign(dy) : 0);
    } else await pad.move(0, 0);
    await expect(page.getByTestId('keys')).toHaveText('1', { timeout: 10 });
  }).toPass({ timeout: 15_000, intervals: [30] });
  await pad.move(0, 0);
}

test('keyboard: enter a room, win the fight and walk over the key', async ({ page }) => {
  const errors = watch(page);
  await page.goto(`/?seed=${seed}`);
  await expect(page.getByRole('heading', { name: "Jim's Temples" })).toBeVisible();
  await begin(page, () => page.keyboard.press('Enter'));
  const held = new Set<string>();
  await playFirstFight(page, {
    async move(x, y) {
      const want = new Set([x < 0 ? 'a' : x > 0 ? 'd' : '', y < 0 ? 'w' : y > 0 ? 's' : ''].filter(Boolean));
      for (const k of held) if (!want.has(k)) { await page.keyboard.up(k); held.delete(k); }
      for (const k of want) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
    },
    press: (b) => page.keyboard.press(b === 'attack' ? 'j' : 'Escape'),
  });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await expect(page.getByText('Esc')).toBeVisible();
  expect(errors).toEqual([]);
});

test('gamepad: the same, with matching hints, and unplugging pauses', async ({ page }) => {
  const errors = watch(page);
  await page.addInitScript(() => {
    const pad = {
      connected: true, id: 'Test pad', index: 0, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: null,
    };
    (window as any).pad = pad;
    navigator.getGamepads = () => (pad.connected ? [pad] : []) as any;
  });
  const button = async (i: number) => {
    // Hold for two frames, so the game's own polling sees it.
    await page.evaluate((n) => new Promise<void>((done) => {
      const b = (window as any).pad.buttons[n];
      b.pressed = true;
      requestAnimationFrame(() => requestAnimationFrame(() => { b.pressed = false; requestAnimationFrame(() => done()); }));
    }), i);
  };
  await page.goto(`/?seed=${seed}`);
  await expect(page.getByRole('heading', { name: "Jim's Temples" })).toBeVisible();
  await begin(page, () => button(0));
  await playFirstFight(page, {
    move: (x, y) => page.evaluate(([ax, ay]) => { (window as any).pad.axes = [ax, ay, 0, 0]; }, [x, y]),
    press: (b) => button(b === 'attack' ? 2 : 9),
  });
  await page.evaluate(() => {
    (window as any).pad.connected = false;
    window.dispatchEvent(new Event('gamepaddisconnected'));
  });
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await expect(page.getByText('Start', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('dying costs half the coins, and the rest is still there after a reload', async ({ page }) => {
  const errors = watch(page);
  await page.goto(`/?seed=${seed}`);
  await expect(page.getByRole('heading', { name: "Jim's Temples" })).toBeVisible();
  await begin(page, () => page.keyboard.press('Enter'));
  await started(page);
  await page.evaluate(() => {
    const p = (window as any).game.world.player;
    p.coins = 9;
    p.hp = 0;
  });
  await expect(page.getByRole('heading', { name: 'Jim has fallen' })).toBeVisible();
  await expect(page.getByText('He dropped 4 coins and keeps 5.')).toBeVisible();
  await page.reload();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('wallet')).toHaveText('5');
  expect(errors).toEqual([]);
});

test('boss, reward, shop and resume: a run carries on where the last shop left it', async ({ page }) => {
  const errors = watch(page);
  await page.goto(`/?seed=${seed}`);
  await expect(page.getByRole('heading', { name: "Jim's Temples" })).toBeVisible();
  await begin(page, () => page.keyboard.press('Enter'));
  await started(page);
  // Skip the temple itself, which the unit tests play through: step into the open portal with 200 coins.
  await page.evaluate(() => {
    const { world } = (window as any).game;
    world.player.coins = 200;
    world.room.portal = { x: world.player.x, y: world.player.y };
  });
  await expect(page.getByRole('heading', { name: 'Choose a power' })).toBeVisible();
  await expect(page.locator('.cards button')).toHaveCount(3);
  await page.keyboard.press('d');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Shop', { exact: true })).toBeVisible();

  // Stand below the third pedestal and buy its power.
  await page.evaluate(() => {
    const { world } = (window as any).game;
    const offer = world.offers[2];
    Object.assign(world.player, { x: offer.c * 16 + 8, y: offer.r * 16 + 24, facing: 'up' });
  });
  await expect(page.getByText('Buy for 30')).toBeVisible();
  await page.keyboard.press('e');
  await expect(page.getByTestId('coins')).toHaveText('170');
  await expect(page.locator('.tag').nth(2)).toHaveText('Sold');

  await page.reload();
  await expect(page.getByText('Temple 2 is next')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('coins')).toHaveText('170');
  await expect(page.locator('.tag').nth(2)).toHaveText('Sold');
  expect(await page.evaluate(() => (window as any).game.world.powers.length)).toBe(2);

  // Through the shop's portal into temple 2.
  await page.evaluate(() => {
    const { world } = (window as any).game;
    Object.assign(world.player, world.room.portal);
  });
  await page.waitForFunction(() => (window as any).game.world.rooms.length > 1);
  expect(await page.evaluate(() => (window as any).game.world.temple.number)).toBe(2);
  expect(errors).toEqual([]);
});

test('two power-ups show at the same time', async ({ page }) => {
  await page.goto(`/?seed=${seed}`);
  await expect(page.getByRole('heading', { name: "Jim's Temples" })).toBeVisible();
  await begin(page, () => page.keyboard.press('Enter'));
  await started(page);
  await page.evaluate(() => {
    const { player, room } = (window as any).game.world;
    ['speed', 'shield'].forEach((kind, i) => room.drops.push({ id: 900 + i, kind, x: player.x, y: player.y, hw: 6, hh: 6, age: 0 }));
  });
  await expect(page.getByTestId('power-up-speed')).toBeVisible();
  await expect(page.getByTestId('power-up-shield')).toBeVisible();
});

test('after the final boss the run can go on into endless mode', async ({ page }) => {
  const errors = watch(page);
  await page.goto(`/?seed=${seed}`);
  await expect(page.getByRole('heading', { name: "Jim's Temples" })).toBeVisible();
  await begin(page, () => page.keyboard.press('Enter'));
  await started(page);
  await page.evaluate(() => {
    const { game } = window as any;
    game.run = { ...game.run, temple: 5 };
    game.enterTemple();
    game.world.room.portal = { x: game.world.player.x, y: game.world.player.y };
  });
  await expect(page.getByRole('heading', { name: 'You beat all five temples!' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Choose a power' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Shop', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Temple 6 is next')).toBeVisible();
  await expect(page.getByText('Runs won: 1')).toBeVisible();
  expect(errors).toEqual([]);
});
