import { createContext, useContext } from 'react';

export const IconContext = createContext<Map<string, HTMLCanvasElement>>(new Map());
const urls = new WeakMap<HTMLCanvasElement, string>();

/** A game picture at the game's pixel size. */
export function Icon({ name, label = '', zoom = 1 }: { name: string; label?: string; zoom?: number }) {
  const canvas = useContext(IconContext).get(name);
  if (!canvas) return null;
  let url = urls.get(canvas);
  if (!url) urls.set(canvas, (url = canvas.toDataURL()));
  const px = (n: number) => `calc(var(--px) * ${n * zoom})`;
  return <img className="icon" src={url} alt={label} style={{ width: px(canvas.width), height: px(canvas.height) }} />;
}
