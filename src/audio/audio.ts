import { assetUrl } from '../render/art';
import type { GameEvent } from '../sim/types';

const NAMES = [
  'blocked', 'bossDead', 'buy', 'charge', 'chest', 'coin', 'crit', 'crystal', 'denied', 'doors', 'enemyDead', 'heart', 'hit',
  'hurt', 'key', 'menuAccept', 'menuMove', 'mirror', 'plate', 'playerDead', 'powerUp', 'push', 'reset', 'roll', 'shoot',
  'slam', 'solved', 'swing', 'unlock', 'won',
] as const;
export type SoundName = (typeof NAMES)[number];

const EVENTS: Partial<Record<GameEvent['type'], SoundName>> = {
  swing: 'swing', roll: 'roll', hit: 'hit', crit: 'crit', enemyDead: 'enemyDead', hurt: 'hurt', blocked: 'blocked',
  playerDead: 'playerDead', push: 'push', plate: 'plate', reset: 'reset', crystal: 'crystal', denied: 'denied',
  needKey: 'denied', mirror: 'mirror', solved: 'solved', doorsOpen: 'doors', doorsShut: 'doors', unlock: 'unlock',
  chest: 'chest', shoot: 'shoot', charge: 'charge', slam: 'slam', bossDead: 'bossDead', won: 'won',
  spikes: 'push', slash: 'swing', buy: 'buy', noCoins: 'denied',
};
/** Quieter for sounds heard constantly; everything else plays at 1. */
const VOLUME: Partial<Record<SoundName, number>> = { swing: 0.6, shoot: 0.5, push: 0.7, doors: 0.7, enemyDead: 0.7, menuMove: 0.6 };

export type Track = 'title' | 'temple' | 'dungeon' | 'shop' | 'boss' | 'final';
/** Evens out the tracks, which are recorded at different loudness. */
const MUSIC_VOLUME: Record<Track, number> = { title: 0.95, temple: 0.3, dungeon: 0.32, shop: 0.42, boss: 0.5, final: 0.32 };

export class Audio {
  muted = false;
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private readonly files = new Map<SoundName, Promise<ArrayBuffer>>();
  private readonly sounds = new Map<SoundName, AudioBuffer>();
  private readonly music = new window.Audio();
  private track: Track | null = null;

  constructor() {
    this.music.loop = true;
    this.music.preload = 'auto';
    for (const name of NAMES) {
      const file = fetch(assetUrl(`sounds/${name}.wav`)).then((r) => {
        if (!r.ok) throw new Error(`Sound ${name}: ${r.status}`);
        return r.arrayBuffer();
      });
      // A missing sound must not stop the game; it is reported when decoded.
      file.catch(() => {});
      this.files.set(name, file);
    }
  }

  /** Browsers allow sound only after a key press or click, so this is called on the first one. */
  unlock(): void {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext());
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(ctx.destination);
      for (const [name, file] of this.files) {
        file.then((data) => ctx.decodeAudioData(data)).then((b) => this.sounds.set(name, b)).catch((e) => console.warn(e));
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
    if (this.track && this.music.paused) void this.music.play().catch(() => {});
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.music.muted = muted;
    if (this.ctx) this.master.gain.value = muted ? 0 : 0.9;
  }

  react(event: GameEvent): void {
    if (event.type === 'pickup') {
      this.play(event.what === 'coin' || event.what === 'heart' || event.what === 'key' ? event.what : 'powerUp');
    } else if (EVENTS[event.type]) this.play(EVENTS[event.type]!);
  }

  play(name: SoundName): void {
    const buffer = this.sounds.get(name);
    if (!this.ctx || !buffer) return;
    const source = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = VOLUME[name] ?? 1;
    source.connect(gain).connect(this.master);
    source.start();
  }

  setTrack(track: Track | null): void {
    if (track === this.track) return;
    this.track = track;
    this.music.pause();
    if (!track) return;
    this.music.src = assetUrl(`music/${track}.ogg`);
    this.music.volume = MUSIC_VOLUME[track];
    if (this.ctx) void this.music.play().catch(() => {});
  }

  destroy(): void {
    this.music.pause();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
