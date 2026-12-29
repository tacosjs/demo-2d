import { memo } from 'react';
import type { MapRoom, Snapshot } from '../store';
import { Icon } from './Icon';

export const KEY_NAMES = {
  keyboard: { attack: 'J', roll: 'K', interact: 'E', pause: 'Esc', move: 'WASD' },
  gamepad: { attack: 'X', roll: 'A', interact: 'B', pause: 'Start', move: 'Stick' },
} as const;

export function Hud({ state }: { state: Snapshot }) {
  const hearts = Array.from({ length: state.maxHp / 2 }, (_, i) => state.hp - i * 2);
  return (
    <>
      <header className="hud">
        <div className="hearts" role="img" aria-label={`Health ${state.hp / 2} of ${state.maxHp / 2}`}>
          {hearts.map((n, i) => <Icon key={i} name={n >= 2 ? 'heartFull' : n === 1 ? 'heartHalf' : 'heartEmpty'} />)}
        </div>
        {state.powerUp && (
          <span className="count" data-testid="power-up"><Icon name={state.powerUp.kind} label={state.powerUp.kind} />{state.powerUp.seconds}</span>
        )}
        <span className="count push"><Icon name="key" label="Keys" /><b data-testid="keys">{state.keys}</b></span>
        <span className="count"><Icon name="coin" label="Coins" /><b data-testid="coins">{state.coins}</b></span>
        <Minimap rooms={state.map} />
      </header>
      {state.prompt && state.screen === 'playing' && (
        <div className="prompt"><kbd>{KEY_NAMES[state.device].interact}</kbd> {state.prompt}</div>
      )}
      {state.bossHp !== null && (
        <div className="boss-bar" role="img" aria-label={`Giant Raccoon health ${state.bossHp}%`}>
          <span>Giant Raccoon</span>
          <i><b style={{ width: `${state.bossHp}%` }} /></i>
        </div>
      )}
    </>
  );
}

export const Minimap = memo(function Minimap({ rooms, whole = false }: { rooms: MapRoom[]; whole?: boolean }) {
  const here = rooms.find((r) => r.here);
  if (!here) return null;
  // In the HUD: centred on the current room, three rooms to each side. On the pause screen: everything known.
  const xs = rooms.map((r) => r.gx * 8);
  const ys = rooms.map((r) => r.gy * 5);
  const [left, top] = [Math.min(...xs) - 6, Math.min(...ys) - 4];
  const viewBox = whole
    ? `${left} ${top} ${Math.max(...xs) + 6 - left} ${Math.max(...ys) + 4 - top}`
    : `${here.gx * 8 - 28} ${here.gy * 5 - 8} 56 16`;
  return (
    <svg className={whole ? 'minimap whole' : 'minimap'} viewBox={viewBox} role="img" aria-label="Map">
      <g>
        {rooms.flatMap((r) => r.links.map((l) => (
          <line key={`${r.id}:${l.dx},${l.dy}`} x1={r.gx * 8} y1={r.gy * 5} x2={(r.gx + l.dx) * 8} y2={(r.gy + l.dy) * 5}
            className={l.locked ? 'locked' : ''} />
        )))}
        {rooms.map((r) => (
          <rect key={r.id} x={r.gx * 8 - 3} y={r.gy * 5 - 1.5} width="6" height="3"
            className={`${r.seen} ${r.kind} ${r.here ? 'here' : ''}`} />
        ))}
      </g>
    </svg>
  );
});
