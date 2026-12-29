import { Application, Container, Sprite, Texture } from 'pixi.js';
import type { Enemy } from '../sim/entities';
import { centreOf, COLS, DELTA, ROOM_H, ROOM_W, ROWS, TILE, type Dir } from '../sim/geometry';
import { ROLL_STEPS, SWING_STEPS } from '../sim/player';
import { EMITTERS } from '../sim/puzzles/beam';
import { barrierColour } from '../sim/puzzles/crystal';
import { barrierUp, doorDirAt, type RoomState } from '../sim/room';
import type { GameEvent } from '../sim/types';
import { SLIDE_STEPS, TRANSITION_STEPS, type World } from '../sim/world';
import { loadPictures, type Pictures } from './art';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  tint: number;
}
interface Options {
  /** Place the picture's centre, rather than its top left corner, at x, y. */
  centre?: boolean;
  rotation?: number;
  flip?: boolean;
  alpha?: number;
  tint?: number;
  w?: number;
  h?: number;
  anchorY?: number;
  add?: boolean;
}
const ANGLE: Record<Dir, number> = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };

/**
 * Draws the world each frame from its state, reusing a pool of sprites.
 * Reads the world and never changes it.
 */
export class Renderer {
  readonly app = new Application();
  readonly pictures: Pictures = new Map();
  private textures = new Map<string, Texture>();
  private stage = new Container();
  private pool: Sprite[] = [];
  private used = 0;
  private particles: Particle[] = [];
  private smoke: { x: number; y: number; age: number }[] = [];
  private shake = 0;
  private flash = 0;
  private frame = 0;

  async init(): Promise<void> {
    await loadPictures(this.pictures);
    await this.app.init({
      width: ROOM_W, height: ROOM_H, background: '#141b1b', antialias: false, resolution: 1,
      roundPixels: true, autoStart: false, preference: 'webgl',
    });
    for (const [name, canvas] of this.pictures) {
      const texture = Texture.from(canvas);
      texture.source.scaleMode = 'nearest';
      this.textures.set(name, texture);
    }
    this.app.stage.addChild(this.stage);
  }

  destroy(): void {
    this.app.destroy(true, { children: true, texture: true });
  }

  clearEffects(): void {
    this.particles = [];
    this.smoke = [];
    this.shake = this.flash = 0;
  }

  /** Turns game events into sparks, shakes and flashes. */
  react(e: GameEvent): void {
    const burst = (n: number, tint: number, speed: number, size = 2) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.4 + Math.random() * 0.6);
        const max = 14 + Math.random() * 14;
        this.particles.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: max, max, size, tint });
      }
    };
    switch (e.type) {
      case 'hit': burst(6, 0xfbf7ee, 1.6); break;
      case 'crit': burst(12, 0xffd34d, 2.2); this.shake = 4; break;
      case 'enemyDead': this.smoke.push({ x: e.x, y: e.y, age: 0 }); break;
      case 'hurt': burst(8, 0xe0484f, 1.6); this.shake = 7; this.flash = 6; break;
      case 'blocked': burst(6, 0x8df0f5, 1.5); break;
      case 'pickup': burst(5, 0xffd34d, 0.9, 1); break;
      case 'roll': burst(5, 0xa8a2ba, 0.7); break;
      case 'plate': case 'mirror': case 'crystal': burst(8, 0x8df0f5, 1.2); break;
      case 'solved': burst(26, 0x6fc455, 2.2); break;
      case 'unlock': case 'chest': burst(16, 0xffd34d, 1.6); break;
      case 'slam': burst(20, 0x8b8577, 2.4, 3); this.shake = 11; break;
      case 'bossDead': burst(80, 0xffd34d, 3.4, 3); this.shake = 26;
        for (let i = 0; i < 6; i++) this.smoke.push({ x: e.x - 24 + i * 10, y: e.y - 16 + (i % 3) * 14, age: -i * 6 });
        break;
      case 'doorsShut': this.shake = 4; break;
    }
  }

  render(world: World, advance: boolean): void {
    if (advance) this.stepEffects();
    this.used = 0;
    const { transition } = world;
    if (transition) {
      const t = 1 - transition.left / TRANSITION_STEPS;
      const eased = t * t * (3 - 2 * t);
      const d = DELTA[transition.dir];
      this.room(world, transition.from, -d.x * ROOM_W * eased, -d.y * ROOM_H * eased);
      const ox = d.x * ROOM_W * (1 - eased);
      const oy = d.y * ROOM_H * (1 - eased);
      this.room(world, world.room, ox, oy);
      this.jim(world, ox, oy);
    } else {
      this.room(world, world.room, 0, 0, () => this.jim(world, 0, 0));
    }
    this.effects();
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].visible = false;
    this.stage.x = this.shake ? Math.round(Math.sin(this.frame * 1.9) * this.shake * 0.35) : 0;
    this.stage.y = this.shake ? Math.round(Math.cos(this.frame * 2.3) * this.shake * 0.35) : 0;
    this.app.render();
  }

  private stepEffects(): void {
    this.frame++;
    if (this.shake) this.shake--;
    if (this.flash) this.flash--;
    this.smoke = this.smoke.filter((s) => ++s.age < 24);
    this.particles = this.particles.filter((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.93;
      p.vy *= 0.93;
      return --p.life > 0;
    });
  }

  private draw(name: string, x: number, y: number, o: Options = {}): void {
    let s = this.pool[this.used];
    if (!s) {
      s = new Sprite();
      this.pool.push(s);
      this.stage.addChild(s);
    }
    this.used++;
    const texture = this.textures.get(name);
    if (!texture) throw new Error(`Missing picture ${name}`);
    s.texture = texture;
    s.visible = true;
    const turned = o.centre || o.rotation !== undefined || o.flip;
    s.anchor.set(turned ? 0.5 : 0, o.anchorY ?? (turned ? 0.5 : 0));
    s.scale.set(1);
    if (o.w !== undefined) s.width = o.w;
    if (o.h !== undefined) s.height = o.h;
    if (o.flip) s.scale.x *= -1;
    s.rotation = o.rotation ?? 0;
    s.position.set(x, y);
    s.alpha = o.alpha ?? 1;
    s.tint = o.tint ?? 0xffffff;
    s.blendMode = o.add ? 'add' : 'normal';
  }

  private room(world: World, room: RoomState, ox: number, oy: number, drawJim?: () => void): void {
    const { grid } = room.def;
    const rug = room.def.kind === 'start' || room.def.kind === 'boss';
    const raised: { r: number; draw: () => void }[] = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const x = ox + c * TILE;
        const y = oy + r * TILE;
        const tile = grid[r][c];
        const edge = r === 0 || c === 0 || r === ROWS - 1 || c === COLS - 1;
        if (tile === '#' && edge) {
          const side = `${r === 0 ? 'n' : r === ROWS - 1 ? 's' : ''}${c === 0 ? 'w' : c === COLS - 1 ? 'e' : ''}`;
          this.draw(`wall-${side}`, x, y);
          continue;
        }
        if (tile === 'D') {
          const dir = doorDirAt(c, r);
          const state = world.doorState(dir, room);
          const name = state === 'locked' ? 'doorLocked' : state === 'shut' ? 'doorShut' : 'doorOpen';
          this.draw(name, x + 8, y + 8, { rotation: state === 'locked' ? 0 : ANGLE[dir] + Math.PI / 2 });
          continue;
        }
        this.draw(`floor${[0, 0, 1, 0, 0, 2, 0, 1, 0, 0, 0][(c * 5 + r * 13 + c * r) % 11]}`, x, y);
        if (rug && r === 9 && c === 18) this.draw('rug', ox + ROOM_W / 2 - 32, oy + ROOM_H / 2 - 32);
        const on = (name: string, o?: Options) => this.draw(name, o?.rotation !== undefined ? x + 8 : x, o?.rotation !== undefined ? y + 8 : y, o);
        switch (tile) {
          case '#': on('pillar'); break;
          case 'P': on(room.blocks.some((b) => b.c === c && b.r === r) || room.done ? 'plateDone' : 'plate'); break;
          case 'R': on('reset', { alpha: room.done ? 0.4 : 1 }); break;
          case 'G': on(room.done ? 'plateDone' : 'goal'); break;
          case 'T': on(room.chestOpen ? 'chest-1' : 'chest-0'); break;
          case 'C': on(room.raised === 'red' ? 'crystalRed' : 'crystalBlue'); break;
          case 'r': case 'b': on(`${barrierColour(tile)}${barrierUp(room, tile) ? 'Up' : 'Down'}`); break;
          case 'S': on(room.beams.lit.has(r * COLS + c) || room.done ? 'eyeLit' : 'eyeDark'); break;
          case '>': case '<': case '^': case 'v': on('emitter', { rotation: ANGLE[EMITTERS[tile]] }); break;
        }
      }
    }
    for (const m of room.mirrors) this.draw(m.shape === '/' ? 'mirrorSlash' : 'mirrorBack', ox + m.c * TILE, oy + m.r * TILE);
    this.beams(room, ox, oy);
    if (room.portal) {
      const pulse = 1 + Math.sin(this.frame / 9) * 0.08;
      this.draw('portal', ox + ROOM_W / 2, oy + ROOM_H / 2, { rotation: this.frame / 20, w: 30 * pulse, h: 30 * pulse });
    }
    for (const b of room.blocks) {
      const t = b.slide / SLIDE_STEPS;
      const x = b.c + (b.from.c - b.c) * t;
      const y = b.r + (b.from.r - b.r) * t;
      this.draw('block', ox + x * TILE, oy + y * TILE);
    }
    for (const d of room.drops) {
      // Blink-free: drops never expire. They bounce once, then bob gently.
      const lift = d.age < 16 ? Math.sin((d.age / 16) * Math.PI) * 12 : 1 + Math.sin(this.frame / 14 + d.id) * 1.2;
      this.draw('shadow', ox + d.x, oy + d.y + 5, { centre: true, w: 8, h: 4, alpha: 0.3 });
      this.draw(d.kind === 'coin' ? `coin-${Math.floor(this.frame / 8 + d.id) % 4}` : d.kind, ox + d.x, oy + d.y - lift, { centre: true });
    }
    for (const e of room.enemies) raised.push({ r: e.y, draw: () => this.enemy(e, ox, oy) });
    if (drawJim) raised.push({ r: world.player.y, draw: drawJim });
    raised.sort((a, b) => a.r - b.r).forEach((x) => x.draw());
    for (const s of room.projectiles) {
      // The boss kicks up rocks; everything else spits fire.
      const name = room.def.kind === 'boss' ? 'rock' : 'fireball';
      this.draw(`${name}-${Math.floor(this.frame / 5) % 4}`, ox + s.x, oy + s.y, { centre: true });
    }
  }

  private beams(room: RoomState, ox: number, oy: number): void {
    const glow = 0.75 + Math.sin(this.frame / 6) * 0.2;
    const line = (x: number, y: number, dir: Dir, from: number, to: number) => {
      const d = DELTA[dir];
      const mid = (from + to) / 2;
      const len = to - from;
      for (const [w, tint, alpha] of [[6, 0xffb52e, 0.3 * glow], [2, 0xfff3b0, glow]] as const) {
        this.draw('pixel', ox + x + d.x * mid, oy + y + d.y * mid, {
          centre: true, w: d.x ? len : w, h: d.y ? len : w, tint, alpha, add: true,
        });
      }
    };
    for (const s of room.beams.steps) {
      const { x, y } = centreOf(s);
      line(x, y, s.into, -8, 0);
      line(x, y, s.out, 0, 8);
    }
  }

  private enemy(e: Enemy, ox: number, oy: number): void {
    const x = ox + e.x;
    const y = oy + e.y;
    const big = e.kind === 'raccoon';
    this.draw('shadow', x, y + (big ? 13 : 6), { centre: true, w: big ? 40 : 13, h: big ? 11 : 5, alpha: 0.35 });
    if (big && e.state === 'jump') {
      this.draw('marker', ox + e.aim.x, oy + e.aim.y + 8, { centre: true, w: 44, h: 18, tint: 0xe0392f, alpha: 0.55 });
    }
    const dizzy = e.state === 'stunned';
    const jitter = e.state === 'windup' || e.state === 'crouch' ? (this.frame % 4 < 2 ? 1 : -1) : 0;
    const bob = e.kind === 'shooter' ? Math.sin(this.frame / 12 + e.id) * 2 - 3 : 0;
    this.draw(big ? this.raccoon(e) : this.monster(e), x + jitter, y - (big ? 14 : 3) - e.z + bob, {
      centre: true,
      flip: big && e.state === 'charge' && e.aim.x < 0,
      tint: e.flash ? 0xff7a7a : dizzy ? 0xa9b8ff : e.state === 'aim' && this.frame % 8 < 4 ? 0xffd34d : 0xffffff,
    });
    if (dizzy) {
      for (let i = 0; i < 3; i++) {
        const a = this.frame / 9 + (i * Math.PI * 2) / 3;
        this.draw('pixel', x + Math.cos(a) * (big ? 16 : 9), y - (big ? 40 : 13) + Math.sin(a) * 3, { centre: true, w: 2, h: 2, tint: 0xffd34d });
      }
    }
  }

  private monster(e: Enemy): string {
    const sheet = { chaser: 'slime', shooter: 'eye', charger: 'beast', raccoon: '' }[e.kind];
    const still = e.state === 'wait' || e.state === 'stunned' || e.state === 'windup';
    const pace = e.state === 'charge' ? 3 : 7;
    return `${sheet}-${e.facing}-${still ? 0 : Math.floor(this.frame / pace + e.id) % 4}`;
  }

  private raccoon(e: Enemy): string {
    const angry = e.hp <= e.maxHp / 2;
    switch (e.state) {
      case 'crouch': return 'raccoon-jump-0';
      case 'jump': return `raccoon-jump-${e.timer > 26 ? 1 : e.timer > 12 ? 2 : 3}`;
      case 'windup': case 'call': return `raccoon-charge-${Math.floor(this.frame / 6) % 2}`;
      case 'charge': return `raccoon-attack-${Math.floor(this.frame / 4) % 4}`;
      default: return `raccoon-idle-${Math.floor(this.frame / (angry ? 5 : 8)) % 6}`;
    }
  }

  private jim(world: World, ox: number, oy: number): void {
    const { player: p } = world;
    if (world.phase === 'dead') return;
    const x = ox + p.x;
    const y = oy + p.y;
    this.draw('shadow', x, y + 5, { centre: true, w: 12, h: 5, alpha: 0.35 });
    const swing = p.swing > 0;
    if (swing && p.facing === 'up') this.sword(world, x, y);
    const step = p.moving || world.transition ? Math.floor(this.frame / 6) % 4 : 0;
    const blink = p.hurt > 0 && !p.powerUp && this.frame % 8 < 3;
    this.draw(swing ? `jim-swing-${p.facing}` : `jim-${p.facing}-${step}`, x, y - 3 + (p.roll ? 2 : 0), {
      centre: true,
      rotation: p.roll ? (1 - p.roll / ROLL_STEPS) * Math.PI * 2 * (p.rollDir.x < 0 ? -1 : 1) : 0,
      alpha: blink ? 0.35 : 1,
    });
    if (swing && p.facing !== 'up') this.sword(world, x, y);
    if (p.powerUp && (p.powerUp.left > 120 || this.frame % 10 < 6)) {
      const tint = { speed: 0xfff3b0, double: 0xe0392f, shield: 0x4c8df0 }[p.powerUp.kind];
      for (let i = 0; i < 4; i++) {
        const a = this.frame / 10 + (i * Math.PI) / 2;
        this.draw('pixel', x + Math.cos(a) * 11, y - 3 + Math.sin(a) * 9, { centre: true, w: 2, h: 2, tint });
      }
    }
  }

  private sword(world: World, x: number, y: number): void {
    const { player: p } = world;
    const t = Math.min(1, (SWING_STEPS - p.swing) / 9);
    const d = DELTA[p.facing];
    const angle = ANGLE[p.facing] + Math.PI / 2 + (t - 0.5) * 2.4;
    const length = world.stats.reach;
    this.draw('sword', x + d.x * 4, y - 1 + d.y * 4, { rotation: angle, anchorY: 1, h: length, w: 7 });
  }

  private effects(): void {
    for (const s of this.smoke) if (s.age >= 0) this.draw(`smoke-${Math.floor(s.age / 4)}`, s.x, s.y - 3, { centre: true });
    for (const p of this.particles) {
      this.draw('pixel', p.x, p.y, { centre: true, w: p.size, h: p.size, tint: p.tint, alpha: Math.min(1, (p.life / p.max) * 1.6) });
    }
    if (this.flash) this.draw('pixel', 0, 0, { w: ROOM_W, h: ROOM_H, tint: 0xe0484f, alpha: this.flash * 0.04 });
  }
}
