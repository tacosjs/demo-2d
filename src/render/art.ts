import { POWER_IDS } from '../run/powers';
import type { Dir } from '../sim/geometry';
import { BOSS_KINDS, type BossKind } from '../sim/types';

/**
 * Cuts the game's pictures out of the Ninja Adventure sheets in public/assets, and draws the few
 * puzzle pieces the pack lacks (mirrors, light source, lowered barriers, reset plate) to match.
 */
export type Pictures = Map<string, HTMLCanvasElement>;
type Paint = (x: CanvasRenderingContext2D) => void;

export const assetUrl = (path: string): string => `${import.meta.env.BASE_URL}assets/${path}`;

const SHEETS = {
  jim: 'actors/jim', keeper: 'actors/keeper',
  slime: 'actors/slime', eye: 'actors/eye', beast: 'actors/beast', slime2: 'actors/slime2', eye2: 'actors/eye2', beast2: 'actors/beast2',
  sword: 'items/sword', key: 'items/key', coin: 'items/coin', chest: 'items/chest',
  shield: 'items/shield', double: 'items/double', speed: 'items/speed',
  dungeon: 'tiles/dungeon', walls: 'tiles/walls', floor: 'tiles/floor', element: 'tiles/element',
  fireball: 'fx/fireball', rock: 'fx/rock', spikes: 'fx/spikes', smoke: 'fx/smoke', hearts: 'ui/hearts',
} as const;
type Sheet = keyof typeof SHEETS;

/** Animations of each boss, with their frame counts. The hard version uses the same files with a 2. */
const BOSS_FRAMES: Record<BossKind, Record<string, number>> = {
  raccoon: { idle: 6, charge: 2, jump: 5, attack: 4 },
  slime: { idle: 5, jump: 13 },
  bamboo: { idle: 6, walk: 12, charge: 3, attack: 5 },
  samurai: { idle: 6, walk: 6, chargeleft: 3, chargeright: 3, attackleft: 4, attackright: 4 },
};

/** Tile positions of a look: the corner of its wall frame, three floor tiles, and the big floor pattern. */
interface Theme {
  walls: [number, number];
  floors: [number, number][];
  rug: [number, number];
}
export const THEMES: readonly Theme[] = [
  { walls: [5, 6], floors: [[12, 7], [11, 10], [14, 11]], rug: [15, 6] },
  { walls: [0, 0], floors: [[12, 1], [11, 4], [14, 5]], rug: [15, 0] },
  { walls: [0, 6], floors: [[1, 13], [2, 13], [1, 13]], rug: [4, 12] },
  { walls: [5, 0], floors: [[1, 1], [2, 1], [1, 1]], rug: [4, 0] },
  { walls: [0, 6], floors: [[12, 13], [13, 13], [12, 13]], rug: [15, 12] },
  { walls: [5, 0], floors: [[1, 7], [2, 7], [1, 7]], rug: [4, 6] },
];
export const SHOP_THEME = 5;

/** Column order of every character and monster sheet. */
const VIEWS: readonly Dir[] = ['down', 'up', 'left', 'right'];
const INK = '#141b1b';

function canvasOf(w: number, h: number, paint: Paint): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const x = canvas.getContext('2d', { willReadFrequently: true })!;
  x.imageSmoothingEnabled = false;
  paint(x);
  return canvas;
}

function editPixels(source: HTMLCanvasElement, edit: (rgba: Uint8ClampedArray, i: number) => void): HTMLCanvasElement {
  return canvasOf(source.width, source.height, (x) => {
    x.drawImage(source, 0, 0);
    const image = x.getImageData(0, 0, source.width, source.height);
    for (let i = 0; i < image.data.length; i += 4) edit(image.data, i);
    x.putImageData(image, 0, 0);
  });
}
const redToGreen = (c: HTMLCanvasElement) => editPixels(c, (d, i) => ([d[i], d[i + 1]] = [d[i + 1] * 0.9, d[i] * 0.78]));
/** Cuts off empty edges, so an item's centre is the centre of what is visible. */
function trim(source: HTMLCanvasElement): HTMLCanvasElement {
  const { width: w, height: h } = source;
  const { data } = source.getContext('2d')!.getImageData(0, 0, w, h);
  let [left, top, right, bottom] = [w, h, 0, 0];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!data[(y * w + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  return canvasOf(right - left, bottom - top, (x) => x.drawImage(source, -left, -top));
}

const RESET = [
  '..kkkkkkkkkkkk..', '.kccccccccccccCk', '.kccccccccccccCk', '.kcccwwwwwccccCk', '.kccwcccccwcccCk', '.kccwcccccwwwcCk',
  '.kccwccccccwccCk', '.kcwwwccccccccCk', '.kccwccccccwccCk', '.kcccwccccwcccCk', '.kccccwwwwccccCk', '.kccccccccccccCk',
  '.kCCCCCCCCCCCCCk', '..kkkkkkkkkkkkk.',
];
const RESET_COLOURS: Record<string, string> = { k: INK, c: '#4a98b8', C: '#2f6d8c', w: '#f4f0ea' };

async function load(path: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = assetUrl(`${path}.png`);
  await image.decode();
  return image;
}

export async function loadPictures(out: Pictures): Promise<void> {
  const names = Object.keys(SHEETS) as Sheet[];
  const images = await Promise.all(names.map((n) => load(SHEETS[n])));
  const sheet = Object.fromEntries(names.map((n, i) => [n, images[i]])) as Record<Sheet, HTMLImageElement>;

  const cut = (s: Sheet, x: number, y: number, w: number, h: number) =>
    canvasOf(w, h, (c) => c.drawImage(sheet[s], x, y, w, h, 0, 0, w, h));
  const tile = (s: Sheet, c: number, r: number) => cut(s, c * 16, r * 16, 16, 16);
  const whole = (s: Sheet) => cut(s, 0, 0, sheet[s].width, sheet[s].height);
  const strip = (name: string, s: Sheet, frames: number) => {
    const w = sheet[s].width / frames;
    for (let i = 0; i < frames; i++) out.set(`${name}-${i}`, cut(s, i * w, 0, w, sheet[s].height));
  };
  const own = (name: string, paint: Paint, w = 16, h = 16) => out.set(name, canvasOf(w, h, paint));

  // Characters
  for (const s of ['jim', 'slime', 'eye', 'beast', 'slime2', 'eye2', 'beast2'] as const) {
    VIEWS.forEach((dir, c) => {
      for (let r = 0; r < 4; r++) out.set(`${s}-${dir}-${r}`, tile(s, c, r));
    });
  }
  VIEWS.forEach((dir, c) => out.set(`jim-swing-${dir}`, tile('jim', c, 4)));
  for (let r = 0; r < 2; r++) out.set(`keeper-${r}`, tile('keeper', 0, r));
  await Promise.all(BOSS_KINDS.flatMap((kind) => ['', '2'].flatMap((hard) =>
    Object.entries(BOSS_FRAMES[kind]).map(async ([anim, frames]) => {
      const image = await load(`bosses/${kind}${hard}-${anim}`);
      const w = image.width / frames;
      for (let i = 0; i < frames; i++) {
        out.set(`${kind}${hard}-${anim}-${i}`, canvasOf(w, image.height, (x) => x.drawImage(image, -i * w, 0)));
      }
    }),
  )));
  await Promise.all([...POWER_IDS.filter((id) => id !== 'heart'), 'potion'].map(async (id) => {
    const image = await load(`powers/${id}`);
    out.set(`power-${id}`, trim(canvasOf(image.width, image.height, (x) => x.drawImage(image, 0, 0))));
  }));

  // Items and effects
  for (const s of ['sword', 'key', 'shield', 'double', 'speed'] as const) out.set(s, trim(whole(s)));
  strip('coin', 'coin', 4);
  out.set('coin', out.get('coin-0')!);
  strip('chest', 'chest', 2);
  strip('fireball', 'fireball', 4);
  strip('rock', 'rock', 4);
  strip('smoke', 'smoke', 6);
  // Only the tall spike of each frame: the small ones beside it would sit outside the spot that hurts.
  for (let i = 0; i < 10; i++) out.set(`spikes-${i}`, cut('spikes', i * 54 + 1, 0, 26, 48));
  own('swoosh', (x) => {
    // A crescent opening to the right, for the final boss's sweep.
    for (let py = 0; py < 44; py++) for (let px = 0; px < 44; px++) {
      const outer = Math.hypot(px - 22, py - 22);
      const inner = Math.hypot(px - 30, py - 22);
      if (outer > 21.5 || inner < 20) continue;
      x.fillStyle = outer > 19 ? '#6fb3c9' : '#f4f0ea';
      x.fillRect(px, py, 1, 1);
    }
  }, 44, 44);
  out.set('heartEmpty', tile('hearts', 0, 0));
  out.set('heartHalf', tile('hearts', 2, 0));
  out.set('heartFull', tile('hearts', 4, 0));
  const heart = trim(out.get('heartFull')!);
  out.set('heart', heart);
  out.set('power-heartRefill', heart);
  // The power that adds a heart is golden, to tell it from one that only heals.
  out.set('power-heart', editPixels(heart, (d, i) => {
    if (d[i] > 120 && d[i + 1] < 200) [d[i], d[i + 1], d[i + 2]] = [255, 165 + d[i + 1] * 0.35, 60];
  }));

  // The room itself
  const frame = { nw: [0, 0], n: [3, 0], ne: [4, 0], w: [0, 1], e: [4, 1], sw: [0, 4], s: [3, 4], se: [4, 4] };
  THEMES.forEach((theme, t) => {
    const [wc, wr] = theme.walls;
    for (const [name, [c, r]] of Object.entries(frame)) out.set(`wall${t}-${name}`, tile('walls', wc + c, wr + r));
    theme.floors.forEach(([c, r], i) => out.set(`floor${t}-${i}`, tile('floor', c, r)));
    out.set(`rug${t}`, cut('floor', theme.rug[0] * 16, theme.rug[1] * 16, 64, 64));
  });
  out.set('doorShut', tile('element', 1, 11));
  out.set('doorLocked', tile('dungeon', 1, 0));

  // Puzzle pieces from the pack
  const stone = tile('dungeon', 8, 3);
  out.set('pillar', stone);
  out.set('block', tile('dungeon', 2, 1));
  out.set('plate', tile('dungeon', 0, 1));
  out.set('goal', redToGreen(tile('dungeon', 0, 1)));
  out.set('plateDone', redToGreen(tile('dungeon', 1, 1)));
  out.set('redUp', tile('dungeon', 0, 3));
  out.set('blueUp', tile('dungeon', 0, 2));
  out.set('crystalRed', tile('dungeon', 6, 2));
  out.set('crystalBlue', tile('dungeon', 4, 2));

  // Puzzle pieces drawn to match
  for (const [name, light, dark] of [['redDown', '#e2683a', '#a8392f'], ['blueDown', '#7ab8d6', '#3f7d9c']] as const) {
    own(name, (x) => {
      x.fillStyle = INK;
      x.fillRect(1, 1, 14, 14);
      x.fillStyle = dark;
      x.fillRect(2, 2, 12, 12);
      x.fillStyle = light;
      x.fillRect(2, 12, 12, 2);
      x.clearRect(4, 4, 8, 8);
      x.fillStyle = INK;
      x.fillRect(4, 4, 8, 1);
    });
  }
  for (const [name, slash] of [['mirrorSlash', true], ['mirrorBack', false]] as const) {
    own(name, (x) => {
      x.drawImage(stone, 0, 0);
      for (let i = 0; i < 12; i++) {
        const c = slash ? 13 - i : 2 + i;
        for (const [dx, colour] of [[-2, INK], [2, INK], [-1, '#7ab8d6'], [1, '#7ab8d6'], [0, '#ffffff']] as const) {
          x.fillStyle = colour;
          x.fillRect(c + dx, 2 + i, 1, 1);
        }
      }
    });
  }
  // Points right; turned for other directions.
  own('emitter', (x) => {
    x.drawImage(stone, 0, 0);
    for (const [colour, ...r] of [[INK, 4, 4, 12, 8], ['#f6b34a', 5, 5, 11, 6], ['#fff3b0', 7, 7, 9, 2]] as const) {
      x.fillStyle = colour;
      x.fillRect(...(r as [number, number, number, number]));
    }
  });
  for (const [name, edge, face, core] of [
    ['eyeLit', '#d9822b', '#ffd34d', '#ffffff'], ['eyeDark', '#2f3b37', '#4b5a54', '#2f3b37'],
  ] as const) {
    own(name, (x) => {
      x.drawImage(stone, 0, 0);
      const rects: [string, number, number, number, number][] = [
        [edge, 7, 1, 2, 14], [edge, 1, 7, 14, 2], [edge, 3, 3, 2, 2], [edge, 11, 3, 2, 2], [edge, 3, 11, 2, 2], [edge, 11, 11, 2, 2],
        [edge, 4, 5, 8, 6], [edge, 5, 4, 6, 8], [face, 5, 5, 6, 6], [core, 7, 7, 2, 2],
      ];
      for (const [colour, ...r] of rects) {
        x.fillStyle = colour;
        x.fillRect(...r);
      }
    });
  }
  // Steps leading out into the dark. Points up; turned for other directions.
  own('doorOpen', (x) => {
    ['#1d2725', '#2c3a36', '#3d4f48', '#4f635a'].forEach((colour, i) => {
      x.fillStyle = colour;
      x.fillRect(0, i * 4, 16, 4);
      x.fillStyle = '#ffffff14';
      x.fillRect(0, i * 4, 16, 1);
    });
  });
  own('reset', (x) => {
    RESET.forEach((row, r) => [...row].forEach((ch, c) => {
      if (!RESET_COLOURS[ch]) return;
      x.fillStyle = RESET_COLOURS[ch];
      x.fillRect(c, r + 1, 1, 1);
    }));
  });
  for (const [name, colour] of [['shadow', '#000'], ['marker', '#fff']] as const) {
    own(name, (x) => {
      x.fillStyle = colour;
      x.fillRect(3, 1, 10, 6);
      x.fillRect(1, 2, 14, 4);
    }, 16, 8);
  }
  own('portal', (x) => {
    for (const [radius, colour] of [[15, INK], [14, '#2f6d8c'], [11, '#7ab8d6'], [7, '#c9ecf2'], [3, '#ffffff']] as const) {
      x.fillStyle = colour;
      for (let y = -radius; y < radius; y++) {
        const w = Math.round(Math.sqrt(radius * radius - (y + 0.5) ** 2));
        x.fillRect(16 - w, 16 + y, w * 2, 1);
      }
    }
  }, 32, 32);
  own('pixel', (x) => {
    x.fillStyle = '#fff';
    x.fillRect(0, 0, 1, 1);
  }, 1, 1);
}
