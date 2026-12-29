import { createRoot } from 'react-dom/client';
import { Game } from './game';
import { App } from './ui/App';
import './ui/style.css';

const game = new Game();
createRoot(document.getElementById('root')!).render(<App game={game} />);

if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  // Lets the browser tests look at the running world.
  (window as unknown as { game: Game }).game = game;
}
import.meta.hot?.accept(() => location.reload());
