import React from 'react';
import { RARITIES } from '../../../shared/data/rarity.js';
import { frameURL } from '../game/atlas.js';
import { iconURL, itemURL } from '../game/sprites.js';
import { weaponIconKey, weaponArtKey } from '../game/art.js';
import { sfx } from '../game/audio.js';

export function Frame({ title, onClose, children, wide, className = '' }) {
  return (
    <div className="modal-back" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div className={`frame modal ${wide ? 'wide' : ''} ${className}`}>
        {title && <div className="frame-title"><span>{title}</span>{onClose && <button className="x" onClick={() => { sfx('click'); onClose(); }}>✕</button>}</div>}
        <div className="frame-body">{children}</div>
      </div>
    </div>
  );
}

export function Btn({ children, onClick, color = 'gold', disabled, small, title, className = '' }) {
  return (
    <button title={title} className={`btn btn-${color} ${small ? 'small' : ''} ${className}`} disabled={disabled}
      onClick={e => { if (disabled) return; sfx('click'); onClick && onClick(e); }}>{children}</button>
  );
}

export function Rarity({ r }) {
  const R = RARITIES[r] || RARITIES.comum;
  return <span className="rarity" style={{ color: R.color, borderColor: R.color }}>{R.name}</span>;
}

export function Bones({ n, big }) {
  return <span className={`bones ${big ? 'big' : ''}`}><img src={itemURL('bone', 4)} alt="" />{Math.floor(n).toLocaleString('pt-BR')}</span>;
}

export function Icon({ name, size = 28 }) {
  return <img className="px" src={iconURL(name, 4)} width={size} height={size} alt="" />;
}

export function Portrait({ id, anim = 'portrait', size = 64, className = '' }) {
  const u = frameURL(id, anim, 0, 220);
  return u ? <img className={`portrait ${className}`} src={u} width={size} height={size} alt="" /> : <div className={`portrait empty ${className}`} style={{ width: size, height: size }}>?</div>;
}

export function WeaponIcon({ id, size = 48, variant }) {
  const [wid, anim] = variant ? weaponArtKey(id, variant) : weaponIconKey(id);
  const u = frameURL(wid, anim, 0, 160) || frameURL(wid, 'comum', 0, 160);
  return u ? <img className="weapon-icon" src={u} style={{ width: size, height: size, objectFit: 'contain' }} alt="" /> : <div style={{ width: size, height: size }} />;
}

export function Bar({ value, max, color = '#50e070', h = 10, label, back = '#2a1830' }) {
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <div className="bar" style={{ height: h, background: back }}>
      <div className="bar-fill" style={{ width: `${pct * 100}%`, background: color }} />
      {label && <div className="bar-label">{label}</div>}
    </div>
  );
}

export function Stat({ label, value, max = 1, color = '#ffd040' }) {
  return (
    <div className="stat-row">
      <span>{label}</span>
      <div className="stat-pips">{Array.from({ length: 10 }, (_, i) => <i key={i} style={{ background: i < Math.round((value / max) * 10) ? color : '#3a2848' }} />)}</div>
    </div>
  );
}

export const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
