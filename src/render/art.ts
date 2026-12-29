import type { Dir } from '../sim/geometry';

/**
 * Cuts the game's pictures out of the Ninja Adventure sheets in public/assets, and draws the few
 * puzzle pieces the pack lacks (mirrors, light source, lowered barriers, reset plate) to match.
 */
export type Pictures = Map<string, HTMLCanvasElement>;
type Paint = (x: CanvasRenderingContext2D) => void;

export const assetUrl = (path: string): string => `${import.meta.env.BASE_URL}assets/${path}`;

const SHEETS = {
  jim: 'actors/jim', slime: 'actors/slime', eye: 'actors/eye', beast: 'actors/beast',
  idle: 'actors/raccoon-idle', charge: 'actors/raccoon-charge', jump: 'actors/raccoon-jump', attack: 'actors/raccoon-attack',
  sword: 'items/sword', key: 'items/key', coin: 'items/coin', chest: 'items/chest', heart: 'items/heart',
  shield: 'items/shield', double: 'items/double', speed: 'items/speed',
  dungeon: 'tiles/dungeon', walls: 'tiles/walls', floor: 'tiles/floor', element: 'tiles/element',
  fireball: 'fx/fireball', rock: 'fx/rock', smoke: 'fx/smoke', hearts: 'ui/hearts',
} as const;
type Sheet = keyof typeof SHEETS;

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
  for (const s of ['jim', 'slime', 'eye', 'beast'] as const) {
    VIEWS.forEach((dir, c) => {
      for (let r = 0; r < 4; r++) out.set(`${s}-${dir}-${r}`, tile(s, c, r));
    });
  }
  VIEWS.forEach((dir, c) => out.set(`jim-swing-${dir}`, tile('jim', c, 4)));
  strip('raccoon-idle', 'idle', 6);
  strip('raccoon-charge', 'charge', 2);
  strip('raccoon-jump', 'jump', 5);
  strip('raccoon-attack', 'attack', 4);

  // Items and effects
  for (const s of ['sword', 'key', 'heart', 'shield', 'double', 'speed'] as const) out.set(s, trim(whole(s)));
  strip('coin', 'coin', 4);
  out.set('coin', out.get('coin-0')!);
  strip('chest', 'chest', 2);
  strip('fireball', 'fireball', 4);
  strip('rock', 'rock', 4);
  strip('smoke', 'smoke', 6);
  out.set('heartEmpty', tile('hearts', 0, 0));
  out.set('heartHalf', tile('hearts', 2, 0));
  out.set('heartFull', tile('hearts', 4, 0));

  // The room itself
  const walls = { nw: [5, 6], n: [8, 6], ne: [9, 6], w: [5, 7], e: [9, 7], sw: [5, 10], s: [8, 10], se: [9, 10] };
  for (const [name, [c, r]] of Object.entries(walls)) out.set(`wall-${name}`, tile('walls', c, r));
  out.set('floor0', tile('floor', 12, 7));
  out.set('floor1', tile('floor', 11, 10));
  out.set('floor2', tile('floor', 14, 11));
  out.set('rug', cut('floor', 15 * 16, 6 * 16, 64, 64));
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
