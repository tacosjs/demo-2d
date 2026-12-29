import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Game } from '../game';
import { Hud } from './Hud';
import { IconContext } from './Icon';
import { Screens } from './Screens';

const WIDTH = 320;
const HEIGHT = 192;
const scaleNow = () => Math.max(1, Math.floor(Math.min(innerWidth / WIDTH, innerHeight / HEIGHT)));

function useScale(): number {
  const [scale, setScale] = useState(scaleNow);
  useEffect(() => {
    const update = () => setScale(scaleNow());
    addEventListener('resize', update);
    return () => removeEventListener('resize', update);
  }, []);
  return scale;
}

export function App({ game }: { game: Game }) {
  const host = useRef<HTMLDivElement>(null);
  const state = useSyncExternalStore(game.store.subscribe, game.store.get);
  const scale = useScale();
  useEffect(() => {
    void game.mount(host.current!);
    return () => game.destroy();
  }, [game]);

  return (
    <IconContext value={game.renderer.pictures}>
      <main className="frame" style={{ '--px': `${scale}px` } as React.CSSProperties}>
        {state.play && <Hud play={state.play} device={state.device} active={state.screen === 'playing'} />}
        <div className="stage" ref={host} style={{ visibility: state.play ? 'visible' : 'hidden' }} />
        <Screens state={state} choose={game.choose} highlight={game.highlight} />
      </main>
    </IconContext>
  );
}
