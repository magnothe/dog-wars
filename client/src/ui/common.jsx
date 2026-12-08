import React, { useEffect, useRef, useState } from 'react';
import { RARITIES } from '../../../shared/data/rarity.js';
import { frameURL, has } from '../game/atlas.js';
import { iconURL, itemURL, getHat } from '../game/sprites.js';
import { weaponIconKey, weaponArtKey, dogFrame, dogWorldH, charScale, drawFrame, weaponFrame, weaponScale } from '../game/art.js';
import { sfx } from '../game/audio.js';

const ATLAS_ICONS = {
  skull: ['hud', 'cat_skull'],
  clock: ['hud', 'hourglass'],
  bone: ['hud', 'bone_coin'],
  coin: ['ui', 'coin'],
  heart: ['items', 'medkit'],
  chest: ['items', 'chest_gold'],
  flag: ['hud', 'wave_flag'],
  wifi: ['hud', 'wifi_ping'],
  revive: ['hud', 'revive_active'],
  revive_off: ['hud', 'revive_inactive'],
};

// Celular em pé: a lista (cachorros, armas, itens) fica em cima e os detalhes embaixo. Ao tocar num item,
// rola sozinho até os detalhes — antes era preciso arrastar a janela toda para ver o que foi escolhido.
function scrollToDetail(e) {
  if (typeof window === 'undefined' || window.innerWidth > 900 || window.innerWidth > window.innerHeight) return;
  const tile = e.target.closest && e.target.closest('.grid .tile');
  if (!tile) return;
  const body = e.currentTarget;
  const split = tile.closest('.split');
  const detail = split && split.querySelector(':scope > .detail');
  if (!detail || !body.contains(detail)) return;
  setTimeout(() => {
    const top = detail.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 6;
    body.scrollTo({ top, behavior: 'smooth' });
  }, 60);
}

export function Frame({ title, onClose, children, wide, className = '' }) {
  const corner = frameURL('ui', 'corner', 0, 96);
  return (
    <div className="modal-back" onMouseDown={e => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div className={`frame modal ${wide ? 'wide' : ''} ${className}`}>
        {corner && <img className="frame-corner br" src={corner} alt="" />}
        {corner && <img className="frame-corner bl" src={corner} alt="" />}
        {title && <div className="frame-title"><span>{title}</span>{onClose && <button className="x" onClick={() => { sfx('click'); onClose(); }}>✕</button>}</div>}
        <div className="frame-body" onClick={scrollToDetail}>{children}</div>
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
  const boneSrc = frameURL('hud', 'bone_coin', 0, 96) || frameURL('items', 'bone_sm', 0, 96) || itemURL('bone', 4);
  return <span className={`bones ${big ? 'big' : ''}`}><img src={boneSrc} alt="" />{Math.floor(n).toLocaleString('pt-BR')}</span>;
}

export function Icon({ name, size = 28 }) {
  const map = ATLAS_ICONS[name];
  const u = map ? frameURL(map[0], map[1], 0, 128) : null;
  return <img className={u ? 'art-icon' : 'px'} src={u || iconURL(name, 4)} width={size} height={size} style={{ objectFit: 'contain' }} alt="" />;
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

// Preview animado ao vivo do pet (mostra raça, pelagem/skin, coleira, chapéu e arma antes de comprar)
export function PetPreview({
  dogId = 'dachshund', skin = 0, hat = 'none', collar = '#e03030',
  weaponId = null, weaponLevel = 1, size = 180, controls = true, badge = null,
}) {
  const canvasRef = useRef(null);
  const [moving, setMoving] = useState(false);
  const [flip, setFlip] = useState(false);
  const [showWep, setShowWep] = useState(!!weaponId);

  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const render = now => {
      const c = canvasRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      const W = c.width, H = c.height;
      const time = (now - t0) / 1000;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // fundo vitrine com tapete/pedestal
      const g = ctx.createRadialGradient(W / 2, H * 0.55, 8, W / 2, H * 0.55, W * 0.52);
      g.addColorStop(0, 'rgba(130, 80, 195, 0.45)');
      g.addColorStop(1, 'rgba(20, 12, 32, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);

      const Z = Math.max(3.2, Math.min(5.6, H / 38));
      const wx = (W / Z) / 2;
      const wy = (H / Z) * 0.74;
      ctx.save();
      ctx.scale(Z, Z);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // pedestal
      ctx.fillStyle = 'rgba(18, 10, 28, 0.55)';
      ctx.beginPath(); ctx.ellipse(wx, wy + 2.2, 15.5, 5.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3d2459';
      ctx.beginPath(); ctx.ellipse(wx, wy + 1.2, 14.5, 4.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffd040';
      ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.ellipse(wx, wy + 1.2, 13.5, 4.0, 0, 0, Math.PI * 2); ctx.stroke();

      const ws = dogWorldH(dogId);
      const sc = charScale(dogId, 'dog', ws);
      const anim = moving ? 'run' : (has(dogId, 'idle') ? 'idle' : 'run');
      const fi = moving ? Math.floor(time * 10) : (has(dogId, 'idle') ? Math.floor(time * 3) : 0);
      const f = dogFrame(dogId, anim, fi, skin || 0);
      if (f) {
        const bob = moving ? Math.abs(Math.sin(time * 12)) * 0.9 : Math.sin(time * 2.5) * 0.25;
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.beginPath(); ctx.ellipse(wx, wy + 0.6, f.w * sc * 0.38, 2.6, 0, 0, Math.PI * 2); ctx.fill();
        drawFrame(ctx, f, wx, wy - bob, sc, flip, 1);
        const fw = f.w * sc, fh = f.h * sc;
        const dir = flip ? -1 : 1;

        if (hat && hat !== 'none') {
          const hatImg = getHat(hat);
          if (hatImg) {
            const hx = wx + dir * fw * 0.3, hy = wy - fh * 0.95 - bob;
            ctx.save();
            ctx.translate(hx, hy);
            if (flip) ctx.scale(-1, 1);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(hatImg, -5, -5, 10, 7);
            ctx.imageSmoothingEnabled = true;
            ctx.restore();
          }
        }
        if (showWep && weaponId) {
          const wf = weaponFrame(weaponId, weaponLevel || 1, false);
          if (wf) {
            const s = weaponScale(weaponId, wf);
            const aim = flip ? Math.PI - Math.sin(time * 2) * 0.06 : Math.sin(time * 2) * 0.06;
            const hx = wx + dir * 2, hy = wy - fh * 0.42 - bob;
            ctx.save();
            ctx.translate(hx, hy);
            ctx.rotate(aim);
            if (Math.cos(aim) < 0) ctx.scale(1, -1);
            ctx.drawImage(wf.img, wf.sx, wf.sy, wf.w, wf.h, 3, -wf.h * s * 0.55, wf.w * s, wf.h * s);
            ctx.restore();
          }
        }
      }
      ctx.restore();
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [dogId, skin, hat, collar, weaponId, weaponLevel, moving, flip, showWep]);

  const w = Math.round(size * 1.32), h = Math.round(size * 1.05);
  return (
    <div className="pet-preview frame-mini">
      {badge && <div className="preview-badge">{badge}</div>}
      <canvas ref={canvasRef} width={w} height={h} style={{ width: w, height: h }} onClick={() => { sfx('click'); setFlip(v => !v); }} title="Toque para girar o pet" />
      {controls && (
        <div className="preview-ctrls">
          <button type="button" className={`pv-btn ${moving ? 'on' : ''}`} onClick={() => { sfx('click'); setMoving(v => !v); }}>{moving ? 'Correndo' : 'Parado'}</button>
          <button type="button" className="pv-btn" onClick={() => { sfx('click'); setFlip(v => !v); }}>Virar ↔</button>
          {weaponId && <button type="button" className={`pv-btn ${showWep ? 'on' : ''}`} onClick={() => { sfx('click'); setShowWep(v => !v); }}>Arma</button>}
        </div>
      )}
    </div>
  );
}

// Modal de confirmação de compra para evitar compras acidentais com 1 clique/toque
export function ConfirmModal({ info, bones, onCancel, onConfirm }) {
  if (!info) return null;
  const canAfford = bones >= info.price;
  const after = Math.max(0, bones - info.price);
  return (
    <div className="modal-back confirm-back" onMouseDown={e => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="frame modal dialog confirm-modal">
        <div className="frame-title">
          <span>CONFIRMAR COMPRA</span>
          <button className="x" onClick={() => { sfx('click'); onCancel(); }}>✕</button>
        </div>
        <div className="frame-body confirm-body">
          {info.preview && <div className="confirm-preview">{info.preview}</div>}
          <div className="confirm-title">{info.title}</div>
          {info.subtitle && <div className="confirm-sub">{info.subtitle}</div>}
          <div className="confirm-summary frame-mini">
            <div><span>Preço</span><Bones n={info.price} /></div>
            <div><span>Seus ossinhos</span><Bones n={bones} /></div>
            <div className="confirm-after"><span>Saldo após a compra</span>{canAfford ? <Bones n={after} /> : <b style={{ color: '#ff6060' }}>Ossinhos insuficientes</b>}</div>
          </div>
          <div className="confirm-actions">
            <Btn color="gray" onClick={onCancel}>CANCELAR</Btn>
            <Btn color="green" disabled={!canAfford} onClick={onConfirm}>{info.confirmLabel || 'CONFIRMAR COMPRA'}</Btn>
          </div>
        </div>
      </div>
    </div>
  );
}
