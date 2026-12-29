import { memo } from 'react';
import type { MapRoom, Snapshot } from '../store';
import { Icon } from './Icon';

export const KEY_NAMES = {
  keyboard: { attack: 'J', roll: 'K', interact: 'E', pause: 'Esc', move: 'WASD' },
  gamepad: { attack: 'X', roll: 'A', interact: 'B', pause: 'Start', move: 'Stick' },
} as const;

export function Hud({ play, device, active }: { play: NonNullable<Snapshot['play']>; device: Snapshot['device']; active: boolean }) {
  const hearts = Array.from({ length: play.maxHp / 2 }, (_, i) => play.hp - i * 2);
  return (
    <>
      <header className="hud">
        <div className={hearts.length > 5 ? 'hearts many' : 'hearts'} role="img" aria-label={`Health ${play.hp / 2} of ${play.maxHp / 2}`}>
          {hearts.length > 8 ? <span className="count"><Icon name="heartFull" />{play.hp / 2}/{hearts.length}</span> : hearts.map((n, i) => <Icon key={i} name={n >= 2 ? 'heartFull' : n === 1 ? 'heartHalf' : 'heartEmpty'} />)}
        </div>
        {play.powerUps.map(({ kind, seconds }) => (
          <span className="count" key={kind} data-testid={`power-up-${kind}`}><Icon name={kind} label={kind} />{seconds}</span>
        ))}
        {!play.shop && <span className="count push"><Icon name="key" label="Keys" /><b data-testid="keys">{play.keys}</b></span>}
        <span className={play.shop ? 'count push' : 'count'}><Icon name="coin" label="Coins" /><b data-testid="coins">{play.coins}</b></span>
        {play.shop ? <span>Shop</span> : <Minimap rooms={play.map} />}
      </header>
      {play.tags.map((tag, i) => (
        <span key={i} className={tag.affordable ? 'tag' : 'tag dim'}
          style={{ left: `calc(var(--px) * ${tag.x})`, top: `calc(var(--px) * ${tag.y - 14})` }}>{tag.text}</span>
      ))}
      {play.prompt && active && (
        <div className="prompt">
          {play.goods && <p>{play.goods.name}: <small>{play.goods.text}</small></p>}
          <kbd>{KEY_NAMES[device].interact}</kbd> {play.prompt}
        </div>
      )}
      {play.boss && (
        <div className="boss-bar" role="img" aria-label={`${play.boss.name} health ${play.boss.percent}%`}>
          <span>{play.boss.name}</span>
          <i><b style={{ width: `${play.boss.percent}%` }} /></i>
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
