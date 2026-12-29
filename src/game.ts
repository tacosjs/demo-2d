import { Audio } from './audio/audio';
import { Input } from './input/input';
import { Renderer } from './render/renderer';
import { afterClear, afterDeath, afterWin, buyUpgrade } from './run/economy';
import { POWERS } from './run/powers';
import { afterTemple, chooseReward, FINAL_TEMPLE, newRun, shopOf, templeOf, type Run } from './run/run';
import { loadProfile, saveProfile, type Profile } from './run/save';
import { nextPrice, UPGRADE_IDS, UPGRADES } from './run/upgrades';
import { centreOf, DELTA, type Dir } from './sim/geometry';
import { PUZZLE_KINDS, NO_INPUT, type BossKind, type Door, type GameEvent, type PowerUpKind } from './sim/types';
import { World } from './sim/world';
import { INITIAL, Store, type MapRoom, type MenuItem, type Screen, type Snapshot } from './store';

const STEP_MS = 1000 / 60;
/** Pause after dying or winning before the menu appears, so held buttons do not skip it. */
const END_DELAY = 50;

/** Normal and hard versions. */
const BOSS_NAMES: Record<BossKind, readonly [string, string]> = {
  raccoon: ['Giant Raccoon', 'Golden Raccoon'],
  slime: ['Giant Slime', 'Toxic Slime'],
  bamboo: ['Bamboo Beast', 'Withered Bamboo Beast'],
  samurai: ['Giant Samurai', 'Azure Samurai'],
};

const GOODS = {
  ...POWERS,
  heartRefill: { name: 'Heart', text: 'Heals one heart' },
  potion: { name: 'Potion', text: 'Heals every heart' },
};

type Action = MenuItem & { run: () => void };

const storage = {
  getItem: (k: string) => localStorage.getItem(k),
  setItem: (k: string, v: string) => localStorage.setItem(k, v),
};
const randomSeed = () => Math.floor(Math.random() * 1_000_000) + 1;

/** Connects input, rules, drawing, sound and the React screens. */
export class Game {
  readonly store = new Store();
  readonly input = new Input();
  readonly renderer = new Renderer();
  readonly audio = new Audio();
  world: World | null = null;
  private profile: Profile = loadProfile(storage);
  /** The run being played. The saved copy in the profile stays at the last shop. */
  private run: Run | null = null;
  private screen: Screen = 'loading';
  private menuIndex = 0;
  private end: Snapshot['end'] = null;
  private unsaved = false;
  private endTimer = 0;
  private raf = 0;
  private last = 0;
  private spare = 0;
  private destroyed = false;
  private readonly fixedSeed: number | null;

  constructor() {
    const seed = Number(new URLSearchParams(location.search).get('seed'));
    this.fixedSeed = Number.isInteger(seed) && seed > 0 ? seed : null;
    this.input.onBlur = this.input.onPadLost = () => this.pause();
  }

  async mount(host: HTMLElement): Promise<void> {
    try {
      await this.renderer.init();
    } catch (error) {
      console.error(error);
      this.show('error');
      return;
    }
    if (this.destroyed) {
      this.renderer.destroy();
      return;
    }
    host.appendChild(this.renderer.app.canvas);
    this.toTitle();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.input.destroy();
    this.audio.destroy();
    if (this.raf) this.renderer.destroy();
  }

  // ---- Menus ----

  /** The choices on the current screen. */
  private actions(): Action[] {
    const { run, profile } = this;
    switch (this.screen) {
      case 'title': {
        const saved = profile.run;
        const fresh: Action = { label: 'New run', detail: saved ? 'Gives up the saved one' : undefined, run: () => this.show('upgrades') };
        return saved
          ? [{ label: 'Continue run', detail: `Temple ${saved.temple} is next`, run: () => this.resume(saved) }, fresh]
          : [fresh];
      }
      case 'upgrades':
        return [
          { label: 'Enter temple 1', run: () => this.begin() },
          ...UPGRADE_IDS.map((id): Action => {
            const { name, text, prices } = UPGRADES[id];
            const price = nextPrice(profile.upgrades, id);
            return {
              label: `${name} ${profile.upgrades[id]}/${prices.length}`, detail: text, price: price ?? undefined,
              disabled: price === null || price > profile.coins,
              run: () => {
                const bought = buyUpgrade(this.profile, id);
                if (bought) this.save(bought);
              },
            };
          }),
          { label: 'Back', run: () => this.toTitle() },
        ];
      case 'reward':
        return (run?.reward ?? []).map((id, i) => ({
          label: POWERS[id].name, detail: POWERS[id].text, icon: `power-${id}`,
          run: () => {
            this.run = chooseReward(this.run!, i, profile.upgrades);
            this.enterShop();
          },
        }));
      case 'paused':
        return [
          { label: 'Resume', run: () => this.show('playing') },
          { label: `Sound: ${this.audio.muted ? 'off' : 'on'}`, run: () => this.audio.setMuted(!this.audio.muted) },
          { label: 'Quit to title', detail: profile.run ? 'Continue later from the last shop' : 'This run is not saved until the first shop', run: () => this.toTitle() },
        ];
      case 'found':
        return [{ label: 'Continue', run: () => { this.world?.acknowledge(); this.show('playing'); } }];
      case 'dead':
        return [{ label: 'New run', run: () => this.show('upgrades') }, { label: 'Title screen', run: () => this.toTitle() }];
      case 'won':
        return [
          { label: 'Keep going', detail: 'Endless temples, harder each time', run: () => this.goEndless() },
          { label: 'Finish here', run: () => this.toTitle() },
        ];
      default:
        return [];
    }
  }

  readonly choose = (index: number): void => {
    this.audio.unlock();
    const action = this.actions()[index];
    if (!action) return;
    this.menuIndex = index;
    this.audio.play(action.disabled ? 'denied' : action.price ? 'buy' : 'menuAccept');
    if (!action.disabled) action.run();
    this.publish();
  };
  readonly highlight = (index: number): void => {
    this.menuIndex = index;
  };

  private menu(): void {
    const pressed = this.input.takePressed();
    if (!pressed.size) return;
    this.audio.unlock();
    const count = this.actions().length;
    if (!count) return;
    if (this.screen === 'paused' && pressed.has('pause')) return this.show('playing');
    if (this.screen === 'upgrades' && pressed.has('pause')) return this.toTitle();
    const move = Number(pressed.has('down') || pressed.has('right')) - Number(pressed.has('up') || pressed.has('left'));
    // On a controller A confirms, as players expect; in play the same button rolls.
    const confirm = pressed.has('attack') || pressed.has('interact') || (this.input.device === 'gamepad' && pressed.has('roll'));
    if (move) {
      this.menuIndex = (this.menuIndex + move + count) % count;
      this.audio.play('menuMove');
    }
    // Not "else": a fast player can press both within one frame.
    if (confirm) this.choose(this.menuIndex);
  }

  private show(screen: Screen): void {
    this.screen = screen;
    this.menuIndex = 0;
    this.publish();
  }

  private pause(): void {
    if (this.screen === 'playing' && !this.endTimer) this.show('paused');
  }

  // ---- The run ----

  private save(profile: Profile): void {
    this.profile = profile;
    this.unsaved = !saveProfile(storage, profile);
  }

  /** Leaving a temple this way loses only what happened since the last shop. */
  private toTitle(): void {
    this.world = null;
    this.run = null;
    this.audio.setTrack('title');
    this.show('title');
  }

  private begin(): void {
    this.save({ ...this.profile, run: null });
    this.run = newRun(this.fixedSeed ?? randomSeed(), this.profile.upgrades);
    this.enterTemple();
  }

  private resume(run: Run): void {
    this.run = run;
    if (run.reward) this.show('reward');
    else this.enterShop();
  }

  private open(world: World, track: 'temple' | 'dungeon' | 'shop'): void {
    this.world = world;
    this.end = null;
    this.endTimer = this.spare = 0;
    this.renderer.clearEffects();
    this.audio.setTrack(track);
    this.show('playing');
  }

  private enterTemple(): void {
    const run = this.run!;
    const { coins, upgrades } = this.profile;
    this.open(new World(templeOf(run), { powers: run.powers, hp: run.hp, upgrades, coins }), run.temple % 2 ? 'temple' : 'dungeon');
  }

  private enterShop(): void {
    const { temple, offers } = shopOf(this.run!);
    const { coins, upgrades } = this.profile;
    this.open(new World(temple, { powers: this.run!.powers, hp: this.run!.hp, upgrades, coins, offers }), 'shop');
    this.saveShop();
  }

  /** The shop is the save point: every purchase is stored together with the coins it cost. */
  private saveShop(): void {
    const { player, powers, offers } = this.world!;
    this.run = { ...this.run!, powers: [...powers], hp: player.hp, stock: offers.map((o) => o.stock) };
    this.save({ ...this.profile, coins: player.coins, run: this.run });
  }

  private clearTemple(): void {
    const { player, powers, steps } = this.world!;
    const run = this.run!;
    const cleared = afterClear(this.profile, player.coins, run.temple);
    if (run.temple === FINAL_TEMPLE) {
      const total = run.steps + steps;
      this.end = { temple: run.temple, coinsLost: 0, steps: total };
      this.save({ ...afterWin(cleared, total), run: null });
      this.show('won');
      return;
    }
    this.run = afterTemple(run, { powers, hp: player.hp, steps }, this.profile.upgrades);
    this.save({ ...cleared, run: this.run });
    this.show('reward');
  }

  private goEndless(): void {
    const { player, powers, steps } = this.world!;
    this.run = afterTemple({ ...this.run!, endless: true }, { powers, hp: player.hp, steps }, this.profile.upgrades);
    this.save({ ...this.profile, run: this.run });
    this.show('reward');
  }

  // ---- Every frame ----

  private readonly frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    // After a long gap, such as a background tab, carry on rather than catch up.
    this.spare = Math.min(this.spare + now - this.last, STEP_MS * 5);
    this.last = now;
    this.input.poll();
    let stepped = false;
    if (this.screen !== 'playing') {
      this.menu();
      this.spare = 0;
      stepped = true;
    } else {
      while (this.spare >= STEP_MS && this.screen === 'playing') {
        this.spare -= STEP_MS;
        this.step();
        stepped = true;
      }
    }
    this.publish();
    if (this.world) this.renderer.render(this.world, stepped && this.screen !== 'paused');
  };

  private step(): void {
    const world = this.world!;
    const pressed = this.input.takePressed();
    if (this.endTimer) {
      world.step(NO_INPUT);
      if (--this.endTimer === 0) {
        if (world.phase === 'won') this.clearTemple();
        else this.show('dead');
      }
      return;
    }
    if (pressed.has('pause')) return this.pause();
    for (const event of world.step(this.input.actions(pressed))) this.react(event, world);
    if (world.phase === 'found') this.show('found');
  }

  private react(event: GameEvent, world: World): void {
    const shop = world.room.def.kind === 'shop';
    if (!(shop && event.type === 'won')) this.audio.react(event);
    this.renderer.react(event);
    switch (event.type) {
      case 'hurt': this.input.rumble(0.7, 160); break;
      case 'slam': this.input.rumble(0.9, 220); break;
      case 'crit': this.input.rumble(0.3, 70); break;
      case 'enterBoss': this.audio.setTrack(world.temple.guardian.kind === 'samurai' ? 'final' : 'boss'); break;
      case 'bossDead': this.input.rumble(1, 500); this.audio.setTrack(null); break;
      case 'buy': this.saveShop(); break;
      case 'playerDead':
        // Saved at once, so closing the tab now does not undo the loss.
        this.end = { temple: world.temple.number, coinsLost: world.player.coins, steps: 0 };
        this.save(afterDeath(this.profile, world.player.coins));
        this.end.coinsLost -= this.profile.coins;
        this.endTimer = END_DELAY;
        this.audio.setTrack(null);
        break;
      case 'won':
        if (shop) this.enterTemple();
        else this.endTimer = END_DELAY;
        break;
    }
  }

  private publish(): void {
    this.store.set({
      ...INITIAL,
      screen: this.screen,
      device: this.input.device,
      menu: this.actions().map(({ run: _, ...item }) => item),
      menuIndex: this.menuIndex,
      wallet: this.profile.coins,
      records: this.profile.records,
      unsaved: this.unsaved,
      play: this.world && this.screen !== 'title' && this.screen !== 'upgrades' ? describe(this.world) : null,
      end: this.end,
    });
  }
}

function describe(w: World): Snapshot['play'] {
  const p = w.player;
  const { boss } = w;
  const { kind, hard } = w.temple.guardian;
  return {
    seed: w.temple.seed,
    temple: w.temple.number,
    shop: w.room.def.kind === 'shop',
    hp: p.hp,
    maxHp: w.stats.maxHp,
    coins: p.coins,
    keys: p.keys,
    powerUps: (Object.entries(p.powerUps) as [PowerUpKind, number][]).map(([k, left]) => ({ kind: k, seconds: Math.ceil(left / 60) })),
    powers: [...w.powers],
    found: w.found,
    prompt: w.prompt,
    goods: w.offer && w.offer.stock ? GOODS[w.offer.item] : null,
    boss: boss && { name: BOSS_NAMES[kind][Number(hard)], percent: Math.max(0, Math.round((boss.hp / boss.maxHp) * 100)) },
    map: mapOf(w),
    tags: w.offers.map((o) => ({
      ...centreOf(o), text: o.stock ? `${o.price}` : 'Sold', affordable: o.stock > 0 && o.price <= p.coins,
    })),
  };
}

/** Visited rooms, plus the rooms their doors lead to. */
function mapOf(w: World): MapRoom[] {
  const known = new Set<number>();
  for (const r of w.rooms) if (r.visited) for (const d of Object.values(r.def.doors) as Door[]) known.add(d.to);
  return w.rooms
    .filter((r) => r.visited || known.has(r.def.id))
    .map(({ def, visited }) => ({
      id: def.id,
      gx: def.gx,
      gy: def.gy,
      seen: visited ? 'visited' : 'known',
      kind: def.kind === 'boss' || def.kind === 'treasure' ? def.kind
        : visited && (PUZZLE_KINDS as readonly string[]).includes(def.kind) ? 'puzzle' : 'plain',
      here: w.room.def.id === def.id,
      links: visited
        ? (Object.entries(def.doors) as [Dir, Door][]).map(([dir, door]) => ({
            dx: DELTA[dir].x, dy: DELTA[dir].y, locked: door.lock !== null && !w.opened.has(door.lock),
          }))
        : [],
    }));
}
