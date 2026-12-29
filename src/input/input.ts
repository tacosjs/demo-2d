import type { ActionState } from '../sim/types';

export type Device = 'keyboard' | 'gamepad';
export type Button = 'attack' | 'roll' | 'interact' | 'pause' | 'up' | 'down' | 'left' | 'right';

const KEYS: Record<string, Button> = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  KeyJ: 'attack', Space: 'attack', KeyK: 'roll', ShiftLeft: 'roll', ShiftRight: 'roll',
  KeyE: 'interact', Enter: 'interact', Escape: 'pause',
};
/** Button numbers of the "standard" gamepad layout. */
const PAD: Record<number, Button> = {
  0: 'roll', 1: 'interact', 2: 'attack', 9: 'pause', 12: 'up', 13: 'down', 14: 'left', 15: 'right',
};
const DEAD_ZONE = 0.28;
const MENU_THRESHOLD = 0.6;

/** Merges keyboard and gamepad into one state. Both work at the same time. */
export class Input {
  device: Device = 'keyboard';
  onPadLost: () => void = () => {};
  onBlur: () => void = () => {};
  private keysDown = new Set<string>();
  private padDown = new Set<Button>();
  private pressed = new Set<Button>();
  private stick = { x: 0, y: 0 };
  private stickMenu: Button | null = null;
  private readonly cleanup = new AbortController();

  constructor() {
    const { signal } = this.cleanup;
    window.addEventListener('keydown', (e) => {
      const button = KEYS[e.code];
      if (!button || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      this.device = 'keyboard';
      if (!e.repeat) this.pressed.add(button);
      this.keysDown.add(e.code);
    }, { signal });
    window.addEventListener('keyup', (e) => this.keysDown.delete(e.code), { signal });
    window.addEventListener('blur', () => {
      this.keysDown.clear();
      this.onBlur();
    }, { signal });
    document.addEventListener('visibilitychange', () => document.hidden && this.onBlur(), { signal });
    window.addEventListener('gamepaddisconnected', () => {
      this.padDown.clear();
      this.stick = { x: 0, y: 0 };
      if (this.device === 'gamepad') this.onPadLost();
    }, { signal });
  }

  destroy(): void {
    this.cleanup.abort();
  }

  /** Reads the gamepads. Call once per frame. */
  poll(): void {
    const pads = [...(navigator.getGamepads?.() ?? [])].filter((p): p is Gamepad => !!p?.connected);
    const now = new Set<Button>();
    let stick = { x: 0, y: 0 };
    for (const pad of pads) {
      pad.buttons.forEach((b, i) => b.pressed && PAD[i] && now.add(PAD[i]));
      const [x = 0, y = 0] = pad.axes;
      const len = Math.hypot(x, y);
      if (len > DEAD_ZONE) {
        // Rescale so movement starts from zero at the edge of the dead zone.
        const scale = Math.min(1, (len - DEAD_ZONE) / (0.95 - DEAD_ZONE)) / len;
        stick = { x: x * scale, y: y * scale };
      }
    }
    for (const b of now) if (!this.padDown.has(b)) this.pressed.add(b);
    const { x, y } = stick;
    const menu: Button | null =
      Math.max(Math.abs(x), Math.abs(y)) < MENU_THRESHOLD ? null
      : Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down';
    if (menu && menu !== this.stickMenu) this.pressed.add(menu);
    this.stickMenu = menu;
    if (now.size || x || y) this.device = 'gamepad';
    this.padDown = now;
    this.stick = stick;
  }

  /** Presses since the last call. */
  takePressed(): Set<Button> {
    const out = this.pressed;
    this.pressed = new Set();
    return out;
  }

  actions(pressed: ReadonlySet<Button>): ActionState {
    const held = (b: Button) => this.padDown.has(b) || [...this.keysDown].some((k) => KEYS[k] === b);
    const x = Number(held('right')) - Number(held('left')) || this.stick.x;
    const y = Number(held('down')) - Number(held('up')) || this.stick.y;
    return { x, y, attack: pressed.has('attack'), roll: pressed.has('roll'), interact: pressed.has('interact') };
  }

  rumble(strength: number, ms: number): void {
    if (this.device !== 'gamepad') return;
    for (const pad of navigator.getGamepads?.() ?? []) {
      void pad?.vibrationActuator
        ?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength })
        .catch(() => {});
    }
  }
}
