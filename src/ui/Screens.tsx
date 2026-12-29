import { POWERS } from '../run/powers';
import type { PowerId } from '../sim/types';
import type { Snapshot } from '../store';
import { KEY_NAMES, Minimap } from './Hud';
import { Icon } from './Icon';

interface Props {
  state: Snapshot;
  choose: (index: number) => void;
  highlight: (index: number) => void;
}

function Menu({ state, choose, highlight, className = 'menu' }: Props & { className?: string }) {
  return (
    <nav className={className}>
      {state.menu.map((item, i) => (
        <button key={i} type="button" tabIndex={-1} aria-disabled={item.disabled}
          className={`${i === state.menuIndex ? 'on' : ''} ${item.disabled ? 'off' : ''}`}
          onMouseEnter={() => highlight(i)} onClick={() => choose(i)}>
          {item.icon && <span className="picture"><Icon name={item.icon} zoom={1.5} /></span>}
          <b>{item.label}</b>
          {item.detail && <small>{item.detail}</small>}
          {item.price !== undefined && <span className="price"><Icon name="coin" zoom={0.8} /> {item.price}</span>}
        </button>
      ))}
    </nav>
  );
}

function Controls({ state }: { state: Snapshot }) {
  const keys = KEY_NAMES[state.device];
  return (
    <dl className="controls">
      {([['move', 'Move'], ['attack', 'Sword'], ['roll', 'Roll'], ['interact', 'Interact'], ['pause', 'Pause']] as const).map(
        ([id, label]) => <div key={id}><dt><kbd>{keys[id]}</kbd></dt><dd>{label}</dd></div>,
      )}
    </dl>
  );
}

/** Each power once, with how many times it is held. */
function Powers({ ids }: { ids: PowerId[] }) {
  if (!ids.length) return null;
  return (
    <ul className="powers" aria-label="Powers">
      {[...new Set(ids)].map((id) => {
        const n = ids.filter((x) => x === id).length;
        return <li key={id}><Icon name={`power-${id}`} zoom={0.6} label={POWERS[id].name} />{n > 1 && ` x${n}`}</li>;
      })}
    </ul>
  );
}

const Wallet = ({ coins }: { coins: number }) => <p className="wallet" data-testid="wallet"><Icon name="coin" /> {coins}</p>;

function clock(steps: number): string {
  const seconds = Math.floor(steps / 60);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function Screens(props: Props) {
  const { state } = props;
  const { play, records, end } = state;
  switch (state.screen) {
    case 'playing':
    case 'loading':
      return null;
    case 'error':
      return <section className="screen solid"><h2>The game could not start</h2><p>Reload the page. If that does not help, check that WebGL is turned on in your browser.</p></section>;
    case 'title':
      return (
        <section className="screen solid">
          <h1>Jim's Temples</h1>
          <div className="hero"><Icon name="slime-down-0" zoom={2} /><Icon name="jim-down-0" zoom={3} /><Icon name="eye-down-0" zoom={2} /></div>
          <Menu {...props} />
          <Controls state={state} />
          {records.templesCleared > 0 && (
            <p className="quiet">
              Temples cleared: {records.templesCleared} · Furthest: temple {records.best}
              {records.fastest !== null && ` · Runs won: ${records.wins} · Fastest: ${clock(records.fastest)}`}
            </p>
          )}
          {state.unsaved && <p className="quiet">This browser is not letting the game save.</p>}
        </section>
      );
    case 'upgrades':
      return (
        <section className="screen solid">
          <h2>Before you go</h2>
          <Wallet coins={state.wallet} />
          <Menu {...props} className="menu list" />
          <p className="quiet">Upgrades are permanent. Dying costs half your coins.</p>
        </section>
      );
    case 'reward':
      return (
        <section className="screen solid">
          <h2>Choose a power</h2>
          <Menu {...props} className="menu cards" />
          <p className="quiet">It lasts until Jim falls. Next stop: the shop.</p>
        </section>
      );
    case 'paused':
      return play && (
        <section className="screen">
          <h2>Paused</h2>
          {!play.shop && <Minimap rooms={play.map} whole />}
          <Menu {...props} />
          <Powers ids={play.powers} />
          <Controls state={state} />
          <p className="quiet">{play.shop ? `Before temple ${play.temple}` : `Temple ${play.temple}`} · Seed {play.seed}</p>
        </section>
      );
    case 'found':
      return play?.found && (
        <section className="screen">
          <p>You found a power</p>
          <Icon name={`power-${play.found}`} zoom={2} />
          <h2>{POWERS[play.found].name}</h2>
          <p>{POWERS[play.found].text}</p>
          <Menu {...props} />
        </section>
      );
    case 'dead':
      return end && (
        <section className="screen">
          <h2>Jim has fallen</h2>
          <p>He made it to temple {end.temple}.</p>
          <p>{end.coinsLost ? `He dropped ${end.coinsLost} coins and keeps ${state.wallet}.` : `He keeps ${state.wallet} coins.`}</p>
          <Menu {...props} />
        </section>
      );
    case 'won':
      return end && (
        <section className="screen">
          <h2>You beat all five temples!</h2>
          <p>Time: {clock(end.steps)}{records.fastest === end.steps && records.wins > 1 && ', your fastest yet'}</p>
          <Wallet coins={state.wallet} />
          <Menu {...props} />
        </section>
      );
  }
}
