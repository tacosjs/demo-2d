import { Audio } from './audio/audio';
import { generateTemple } from './gen/temple';
import { Input } from './input/input';
import { Renderer } from './render/renderer';
import { walletAfterDeath } from './run/economy';
import { loadProfile, saveProfile, type Profile } from './run/save';
import { DELTA, type Dir } from './sim/geometry';
import { PUZZLE_KINDS, NO_INPUT, type Door, type GameEvent } from './sim/types';
import { World } from './sim/world';
import { INITIAL, Store, type MapRoom, type Screen } from './store';

const STEP_MS = 1000 / 60;
/** Pause after dying or winning before the menu appears, so held buttons do not skip it. */
const END_DELAY = 50;

export type Command = 'start' | 'resume' | 'quit' | 'mute' | 'continue';
export const MENUS: Partial<Record<Screen, { label: string; command: Command }[]>> = {
  title: [{ label: 'Enter the temple', command: 'start' }],
  paused: [
    { label: 'Resume', command: 'resume' },
    { label: 'Sound on / off', command: 'mute' },
    { label: 'Abandon temple', command: 'quit' },
  ],
  found: [{ label: 'Continue', command: 'continue' }],
  dead: [{ label: 'Try a new temple', command: 'start' }, { label: 'Title screen', command: 'quit' }],
  won: [{ label: 'Enter another temple', command: 'start' }, { label: 'Title screen', command: 'quit' }],
};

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
  private screen: Screen = 'loading';
  private menuIndex = 0;
  private coinsLost = 0;
  private endTimer = 0;
  private raf = 0;
  private last = 0;
  private spare = 0;
  private destroyed = false;
  private fixedSeed: number | null;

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
    this.audio.setTrack('title');
    this.show('title');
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

  readonly run = (command: Command): void => {
    this.audio.unlock();
    switch (command) {
      case 'start': return this.start();
      case 'resume': return this.show('playing');
      case 'mute': return this.audio.setMuted(!this.audio.muted);
      case 'continue':
        this.world?.acknowledge();
        return this.show('playing');
      case 'quit':
        // Coins picked up in an abandoned temple are not banked.
        this.world = null;
        this.audio.setTrack('title');
        return this.show('title');
    }
  };
  readonly highlight = (index: number): void => {
    this.menuIndex = index;
  };

  private show(screen: Screen): void {
    this.screen = screen;
    this.menuIndex = 0;
    this.publish();
  }

  private pause(): void {
    if (this.screen === 'playing' && !this.endTimer) this.show('paused');
  }

  private start(): void {
    const seed = this.fixedSeed ?? randomSeed();
    this.world = new World(generateTemple(seed, 1), { coins: this.profile.coins });
    this.renderer.clearEffects();
    this.endTimer = this.coinsLost = this.spare = 0;
    this.audio.setTrack('temple');
    this.show('playing');
  }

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

  private menu(): void {
    const pressed = this.input.takePressed();
    if (!pressed.size) return;
    this.audio.unlock();
    const items = MENUS[this.screen];
    if (!items) return;
    if (this.screen === 'paused' && pressed.has('pause')) return this.run('resume');
    if (pressed.has('up')) this.menuIndex = (this.menuIndex + items.length - 1) % items.length;
    if (pressed.has('down')) this.menuIndex = (this.menuIndex + 1) % items.length;
    // On a controller A confirms, as players expect; in play the same button rolls.
    const confirm = pressed.has('attack') || pressed.has('interact') || (this.input.device === 'gamepad' && pressed.has('roll'));
    if (confirm) {
      this.audio.play('menuAccept');
      this.run(items[this.menuIndex].command);
    } else if (items.length > 1 && (pressed.has('up') || pressed.has('down'))) this.audio.play('menuMove');
  }

  private step(): void {
    const world = this.world!;
    const pressed = this.input.takePressed();
    if (this.endTimer) {
      world.step(NO_INPUT);
      if (--this.endTimer === 0) this.show(world.phase === 'won' ? 'won' : 'dead');
      return;
    }
    if (pressed.has('pause')) return this.pause();
    for (const event of world.step(this.input.actions(pressed))) this.react(event, world);
    if (world.phase === 'found') this.show('found');
  }

  private react(event: GameEvent, world: World): void {
    this.audio.react(event);
    this.renderer.react(event);
    switch (event.type) {
      case 'hurt': this.input.rumble(0.7, 160); break;
      case 'slam': this.input.rumble(0.9, 220); break;
      case 'crit': this.input.rumble(0.3, 70); break;
      case 'enterBoss': this.audio.setTrack('boss'); break;
      case 'bossDead': this.input.rumble(1, 500); this.audio.setTrack('temple'); break;
      case 'playerDead': {
        const kept = walletAfterDeath(world.player.coins);
        this.coinsLost = world.player.coins - kept;
        this.finish({ ...this.profile, coins: kept });
        break;
      }
      case 'won':
        this.finish({ ...this.profile, coins: world.player.coins, templesCleared: this.profile.templesCleared + 1 });
        break;
    }
  }

  private finish(profile: Profile): void {
    this.profile = profile;
    saveProfile(storage, profile);
    this.endTimer = END_DELAY;
    this.audio.setTrack(null);
  }

  private publish(): void {
    const w = this.world;
    const base = {
      ...INITIAL, screen: this.screen, device: this.input.device, muted: this.audio.muted,
      wallet: this.profile.coins, coinsLost: this.coinsLost, menuIndex: this.menuIndex,
    };
    if (!w) return this.store.set(base);
    const p = w.player;
    const boss = w.boss;
    this.store.set({
      ...base,
      seed: w.temple.seed,
      hp: p.hp,
      maxHp: w.stats.maxHp,
      coins: p.coins,
      keys: p.keys,
      powerUp: p.powerUp && { kind: p.powerUp.kind, seconds: Math.ceil(p.powerUp.left / 60) },
      powers: [...w.powers],
      found: w.found,
      prompt: w.prompt,
      bossHp: boss && Math.max(0, Math.round((boss.hp / boss.maxHp) * 100)),
      map: mapOf(w),
    });
  }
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
