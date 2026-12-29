import { MENUS, type Command } from '../game';
import { POWERS } from '../run/powers';
import type { Snapshot } from '../store';
import { KEY_NAMES, Minimap } from './Hud';
import { Icon } from './Icon';

interface Props {
  state: Snapshot;
  run: (command: Command) => void;
  highlight: (index: number) => void;
}

function Menu({ state, run, highlight }: Props) {
  return (
    <nav className="menu">
      {MENUS[state.screen]?.map((item, i) => (
        <button key={item.label} type="button" tabIndex={-1} className={i === state.menuIndex ? 'on' : ''}
          onMouseEnter={() => highlight(i)} onClick={() => run(item.command)}>
          {item.command === 'mute' ? `Sound: ${state.muted ? 'off' : 'on'}` : item.label}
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

const Powers = ({ state }: { state: Snapshot }) =>
  state.powers.length ? (
    <ul className="powers">{state.powers.map((id, i) => <li key={i}><b>{POWERS[id].name}</b> {POWERS[id].text}</li>)}</ul>
  ) : null;

export function Screens(props: Props) {
  const { state } = props;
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
          {state.wallet > 0 && <p className="wallet"><Icon name="coin" /> {state.wallet}</p>}
        </section>
      );
    case 'paused':
      return (
        <section className="screen">
          <h2>Paused</h2>
          <Minimap rooms={state.map} whole />
          <Menu {...props} />
          <Powers state={state} />
          <Controls state={state} />
          <p className="quiet">Temple seed {state.seed}</p>
        </section>
      );
    case 'found':
      return state.found && (
        <section className="screen">
          <p>You found a power</p>
          <h2>{POWERS[state.found].name}</h2>
          <p>{POWERS[state.found].text}</p>
          <Menu {...props} />
        </section>
      );
    case 'dead':
      return (
        <section className="screen">
          <h2>Jim has fallen</h2>
          <p>{state.coinsLost ? `He dropped ${state.coinsLost} coins and keeps ${state.wallet}.` : `He keeps ${state.wallet} coins.`}</p>
          <Menu {...props} />
        </section>
      );
    case 'won':
      return (
        <section className="screen">
          <h2>Temple cleared!</h2>
          <p>Jim leaves with {state.wallet} coins.</p>
          <Menu {...props} />
        </section>
      );
  }
}
