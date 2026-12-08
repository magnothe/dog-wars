import React, { useEffect, useRef, useState } from 'react';
import { ui, useStore } from '../state/store.js';
import { profile } from '../state/profile.js';
import { touchStore } from '../game/input.js';
import { Icon, Portrait, WeaponIcon } from './common.jsx';
import { PLAYABLE_BOSS_MAP } from '../../../shared/data/modes.js';
import { initAudio, sfx } from '../game/audio.js';

// Analógico virtual flutuante (multi-toque isolado por touch identifier / pointerId).
// Usa refs para os callbacks para NUNCA reiniciar o estado durante atualizações do HUD!
function VirtualStick({ side, label, radius = 46, onMove, onRelease }) {
  const padRef = useRef(null);
  const baseRef = useRef(null);
  const cbRef = useRef({ onMove, onRelease });
  cbRef.current.onMove = onMove;
  cbRef.current.onRelease = onRelease;

  const stateRef = useRef({ touchId: null, pointerId: null, ox: 0, oy: 0 });
  const [vis, setVis] = useState({ active: false, bx: 0, by: 0, kx: 0, ky: 0 });

  useEffect(() => {
    const el = padRef.current;
    if (!el) return;

    const startAt = (cx, cy) => {
      const padRect = el.getBoundingClientRect();
      stateRef.current.ox = cx;
      stateRef.current.oy = cy;
      setVis({
        active: true,
        bx: cx - padRect.left,
        by: cy - padRect.top,
        kx: 0,
        ky: 0,
      });
    };

    const moveAt = (cx, cy) => {
      const st = stateRef.current;
      const padRect = el.getBoundingClientRect();
      let dx = cx - st.ox;
      let dy = cy - st.oy;
      const dist = Math.hypot(dx, dy);
      // se arrastar muito além do raio, a base acompanha suavemente o polegar
      if (dist > radius * 1.45) {
        const pull = dist - radius * 1.45;
        st.ox += (dx / dist) * pull;
        st.oy += (dy / dist) * pull;
        dx = cx - st.ox;
        dy = cy - st.oy;
      }
      const cl = Math.min(radius, Math.hypot(dx, dy));
      const ang = dist > 0.001 ? Math.atan2(dy, dx) : 0;
      const kx = Math.cos(ang) * cl;
      const ky = Math.sin(ang) * cl;
      setVis({
        active: true,
        bx: st.ox - padRect.left,
        by: st.oy - padRect.top,
        kx,
        ky,
      });
      cbRef.current.onMove(kx / radius, ky / radius, Math.min(1, dist / radius), ang);
    };

    const reset = () => {
      stateRef.current.touchId = null;
      stateRef.current.pointerId = null;
      setVis({ active: false, bx: 0, by: 0, kx: 0, ky: 0 });
      cbRef.current.onRelease();
    };

    // --- Touch Events (iOS Safari, Android Chrome, tablets) ---
    const onTouchStart = e => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      initAudio();
      if (stateRef.current.touchId !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      stateRef.current.touchId = t.identifier;
      startAt(t.clientX, t.clientY);
    };

    const onTouchMove = e => {
      if (stateRef.current.touchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === stateRef.current.touchId) {
          if (e.cancelable) e.preventDefault();
          moveAt(t.clientX, t.clientY);
          return;
        }
      }
    };

    const onTouchEnd = e => {
      if (stateRef.current.touchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === stateRef.current.touchId) {
          reset();
          return;
        }
      }
    };

    // --- Pointer Events fallback (caneta/stylus, Windows touch, mouse quando forçado nas opções) ---
    const onPointerDown = e => {
      if (e.pointerType === 'touch') return; // tratado por TouchEvents acima
      if (e.button !== 0 || e.target.closest('button')) return;
      e.preventDefault();
      initAudio();
      if (stateRef.current.pointerId !== null) return;
      stateRef.current.pointerId = e.pointerId;
      try { el.setPointerCapture(e.pointerId); } catch { /* ignora */ }
      startAt(e.clientX, e.clientY);
    };

    const onPointerMove = e => {
      if (stateRef.current.pointerId !== e.pointerId) return;
      moveAt(e.clientX, e.clientY);
    };

    const onPointerUp = e => {
      if (stateRef.current.pointerId !== e.pointerId) return;
      reset();
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: false });
    window.addEventListener('touchcancel', onTouchEnd, { passive: false });
    el.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      reset();
    };
  }, [radius]);

  const floatingStyle = vis.active
    ? { left: `${vis.bx}px`, top: `${vis.by}px`, bottom: 'auto', right: 'auto', transform: 'translate(-50%, -50%)' }
    : undefined;

  return (
    <div ref={padRef} className={`vstick-pad vstick-pad-${side} ${vis.active ? 'active' : ''}`}>
      <div ref={baseRef} className={`vstick-anchor vstick-${side}`} style={floatingStyle}>
        <div className="vstick-base">
          <div className="vstick-ring" />
          <div className="vstick-knob" style={{ transform: `translate(${vis.kx}px, ${vis.ky}px)` }} />
        </div>
        {!vis.active && <div className="vstick-label">{label}</div>}
      </div>
    </div>
  );
}

// Botões de ação na partida assinam o HUD separadamente para não re-renderizar os analógicos
function BattleTouchActions({ inp }) {
  const hud = useStore(ui, s => s.hud);
  const abReady = hud ? hud.abilityCd <= 0 : true;
  const abPct = hud && hud.abilityMax ? 1 - hud.abilityCd / hud.abilityMax : 1;
  const dgPct = hud && hud.dodgeMax ? 1 - hud.dodgeCd / hud.dodgeMax : 1;

  const fire = code => e => {
    e.preventDefault();
    e.stopPropagation();
    initAudio();
    inp.trigger(code);
  };

  if (hud?.isCatBoss) {
    const cb = hud.modeInfo?.catBoss;
    const kit = PLAYABLE_BOSS_MAP[cb?.t] || PLAYABLE_BOSS_MAP.rei_maine;
    const bossArt = cb?.t === 'persa_gordo' ? 'persa' : cb?.t === 'siames_sombra' ? 'siames' : (cb?.t || 'rei_maine');
    const c1 = cb?.c1 || 0, m1 = cb?.m1 || kit.s1.cd;
    const c2 = cb?.c2 || 0, m2 = cb?.m2 || kit.s2.cd;
    const c3 = cb?.c3 || 0, m3 = cb?.m3 || kit.s3.cd;
    return (
      <div className="touch-arc">
        <div className="touch-cell">
          <button type="button" className={`touch-btn touch-dodge ${c3 <= 0.05 ? 'ready' : ''}`} onTouchStart={fire('KeyE')} onPointerDown={e => { if (e.pointerType !== 'touch') fire('KeyE')(e); }}>
            <span className="t-emoji">💥</span>
            <div className="cd-cover" style={{ height: `${Math.min(100, Math.max(0, (c3 / m3) * 100))}%` }} />
            {c3 > 0.05 && <div className="cd-num">{Math.ceil(c3)}</div>}
          </button>
          <span className="t-lbl">PODER 3</span>
        </div>
        <div className="touch-cell">
          <button type="button" className={`touch-btn touch-skill ${c1 <= 0.05 ? 'ready' : ''}`} onTouchStart={fire('Space')} onPointerDown={e => { if (e.pointerType !== 'touch') fire('Space')(e); }}>
            <Portrait id={bossArt} size={40} />
            <div className="cd-cover" style={{ height: `${Math.min(100, Math.max(0, (c1 / m1) * 100))}%` }} />
            {c1 > 0.05 && <div className="cd-num">{Math.ceil(c1)}</div>}
          </button>
          <span className="t-lbl">PODER 1</span>
        </div>
        <div className="touch-cell">
          <button type="button" className={`touch-btn touch-dodge ${c2 <= 0.05 ? 'ready' : ''}`} onTouchStart={fire('ShiftLeft')} onPointerDown={e => { if (e.pointerType !== 'touch') fire('ShiftLeft')(e); }}>
            <Icon name="wind" size={26} />
            <div className="cd-cover" style={{ height: `${Math.min(100, Math.max(0, (c2 / m2) * 100))}%` }} />
            {c2 > 0.05 && <div className="cd-num">{Math.ceil(c2)}</div>}
          </button>
          <span className="t-lbl">INVESTIDA</span>
        </div>
      </div>
    );
  }

  return (
    <div className="touch-arc">
      {hud?.crate && (
        <div className="touch-cell">
          <button type="button" className="touch-btn touch-crate pulse" onTouchStart={fire('KeyE')} onPointerDown={e => { if (e.pointerType !== 'touch') fire('KeyE')(e); }}>
            <WeaponIcon id={hud.crate.wid} size={32} />
          </button>
          <span className="t-lbl">PEGAR</span>
        </div>
      )}
      <div className="touch-cell">
        <button type="button" className={`touch-btn touch-skill ${abReady ? 'ready' : ''}`} onTouchStart={fire('Space')} onPointerDown={e => { if (e.pointerType !== 'touch') fire('Space')(e); }}>
          {hud && <Portrait id={hud.dogId} anim="special" size={42} />}
          <div className="cd-cover" style={{ height: `${(1 - Math.min(1, Math.max(0, abPct))) * 100}%` }} />
          {!abReady && hud && <div className="cd-num">{Math.ceil(hud.abilityCd)}</div>}
        </button>
        <span className="t-lbl">ESPECIAL</span>
      </div>
      <div className="touch-cell">
        <button type="button" className="touch-btn touch-dodge touch-dance" onTouchStart={e => { e.preventDefault(); e.stopPropagation(); ui.set({ dancePick: !ui.get().dancePick }); }} onPointerDown={e => { if (e.pointerType !== 'touch') ui.set({ dancePick: !ui.get().dancePick }); }}>
          <span className="t-emoji">💃</span>
        </button>
        <span className="t-lbl">DANÇAR</span>
      </div>
      <div className="touch-cell">
        <button type="button" className={`touch-btn touch-dodge ${dgPct >= 1 ? 'ready' : ''}`} onTouchStart={fire('ShiftLeft')} onPointerDown={e => { if (e.pointerType !== 'touch') fire('ShiftLeft')(e); }}>
          <Icon name="wind" size={26} />
          <div className="cd-cover" style={{ height: `${(1 - Math.min(1, Math.max(0, dgPct))) * 100}%` }} />
        </button>
        <span className="t-lbl">ESQUIVA</span>
      </div>
    </div>
  );
}

function HubTouchActions({ inp }) {
  const prompt = useStore(ui, s => s.prompt);
  const dodge = e => {
    e.preventDefault();
    e.stopPropagation();
    initAudio();
    inp.trigger('ShiftLeft');
  };
  const enter = e => {
    e.preventDefault();
    e.stopPropagation();
    if (!prompt) return;
    sfx('click');
    ui.set({ menu: prompt.id });
  };
  return (
    <div className="touch-hub-actions">
      {prompt && (
        <button type="button" className="touch-btn touch-interact pulse" onTouchStart={enter} onClick={enter}>
          <span>ENTRAR</span>
          <b>{prompt.name}</b>
        </button>
      )}
      <div className="touch-cell">
        <button type="button" className="touch-btn touch-dodge touch-dance" onTouchStart={e => { e.preventDefault(); e.stopPropagation(); ui.set({ dancePick: !ui.get().dancePick }); }} onPointerDown={e => { if (e.pointerType !== 'touch') ui.set({ dancePick: !ui.get().dancePick }); }} title="Dançar">
          <span className="t-emoji">💃</span>
        </button>
        <span className="t-lbl">DANÇAR</span>
      </div>
      <div className="touch-cell">
        <button type="button" className="touch-btn touch-dodge" onTouchStart={dodge} onPointerDown={e => { if (e.pointerType !== 'touch') dodge(e); }} title="Esquivar">
          <Icon name="wind" size={26} />
        </button>
        <span className="t-lbl">ESQUIVA</span>
      </div>
    </div>
  );
}

export function TouchControls() {
  const screen = useStore(ui, s => s.screen);
  const menu = useStore(ui, s => s.menu);
  const paused = useStore(ui, s => s.paused);
  const cards = useStore(ui, s => s.cards);
  const over = useStore(ui, s => s.over);
  const touchPref = useStore(profile, p => p.settings.touchControls || 'auto');
  const detected = useStore(touchStore, t => t.detected);

  // Lê a instância viva do motor diretamente (evita engineRef.current nulo no primeiro render!)
  const engine = typeof window !== 'undefined' ? window.dogwars : null;
  // (antes: qualquer janela com menos de 920px de altura — quase todo notebook — virava "celular")
  const show = touchPref === 'on' || (touchPref === 'auto' && detected);
  const active = show && (screen === 'hub' || screen === 'game') && !menu && !paused && !cards && !over && !!engine;
  // avisa o resto do jogo (chat, ícones de aliados) que os controles de toque estão na tela
  useEffect(() => {
    if (touchStore.get().shown !== show) touchStore.set({ shown: show });
    document.documentElement.classList.toggle('touch-ui', show); // CSS de celular só vale com toque
  }, [show]);

  useEffect(() => {
    if (!active && window.dogwars?.input) {
      window.dogwars.input.setTouchMove(0, 0);
      window.dogwars.input.setTouchAim(null, false);
    }
  }, [active, screen]);

  if (!active) return null;
  const inp = engine.input;

  return (
    <div className="touch-layer">
      <VirtualStick
        key="left-move"
        side="left"
        label="ANDAR"
        onMove={(nx, ny) => inp.setTouchMove(nx, ny)}
        onRelease={() => inp.setTouchMove(0, 0)}
      />

      {screen === 'game' && (
        <VirtualStick
          key="right-aim"
          side="right"
          label="MIRAR / ATIRAR"
          onMove={(_nx, _ny, mag, ang) => {
            if (mag > 0.14) inp.setTouchAim(ang, true);
            else inp.setTouchAim(null, false);
          }}
          onRelease={() => inp.setTouchAim(null, false)}
        />
      )}

      {screen === 'hub' ? <HubTouchActions inp={inp} /> : <BattleTouchActions inp={inp} />}
    </div>
  );
}
