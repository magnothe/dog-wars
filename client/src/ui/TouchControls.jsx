import React, { useEffect, useRef, useState } from 'react';
import { ui, useStore } from '../state/store.js';
import { profile } from '../state/profile.js';
import { touchStore } from '../game/input.js';
import { Icon, Portrait, WeaponIcon } from './common.jsx';
import { initAudio, sfx } from '../game/audio.js';

function VirtualStick({ side, label, radius = 48, onMove, onRelease }) {
  const zoneRef = useRef(null);
  const stateRef = useRef({ id: null, ox: 0, oy: 0, mouse: false });
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false });

  useEffect(() => {
    const el = zoneRef.current;
    if (!el) return;

    const updateFrom = (cx, cy) => {
      const st = stateRef.current;
      const dx = cx - st.ox, dy = cy - st.oy;
      const dist = Math.hypot(dx, dy);
      const cl = Math.min(radius, dist);
      const ang = dist > 0.001 ? Math.atan2(dy, dx) : 0;
      const kx = Math.cos(ang) * cl, ky = Math.sin(ang) * cl;
      setKnob({ x: kx, y: ky, active: true });
      onMove(kx / radius, ky / radius, dist / radius, ang);
    };

    const reset = () => {
      stateRef.current.id = null;
      stateRef.current.mouse = false;
      setKnob({ x: 0, y: 0, active: false });
      onRelease();
    };

    const onTouchStart = e => {
      e.preventDefault();
      initAudio();
      if (stateRef.current.id !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      const rect = el.getBoundingClientRect();
      stateRef.current.id = t.identifier;
      // centraliza na base visual do analógico (ou próximo ao toque)
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      stateRef.current.ox = cx + Math.max(-22, Math.min(22, t.clientX - cx));
      stateRef.current.oy = cy + Math.max(-22, Math.min(22, t.clientY - cy));
      updateFrom(t.clientX, t.clientY);
    };

    const onTouchMove = e => {
      if (stateRef.current.id === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === stateRef.current.id) {
          e.preventDefault();
          updateFrom(t.clientX, t.clientY);
          break;
        }
      }
    };

    const onTouchEnd = e => {
      if (stateRef.current.id === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === stateRef.current.id) {
          e.preventDefault();
          reset();
          break;
        }
      }
    };

    const onMouseDown = e => {
      if (e.button !== 0) return;
      e.preventDefault();
      initAudio();
      const rect = el.getBoundingClientRect();
      stateRef.current.mouse = true;
      stateRef.current.ox = rect.left + rect.width / 2;
      stateRef.current.oy = rect.top + rect.height / 2;
      updateFrom(e.clientX, e.clientY);
    };
    const onMouseMove = e => { if (stateRef.current.mouse) updateFrom(e.clientX, e.clientY); };
    const onMouseUp = () => { if (stateRef.current.mouse) reset(); };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: false });
    window.addEventListener('touchcancel', onTouchEnd, { passive: false });
    el.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      reset();
    };
  }, [radius, onMove, onRelease]);

  return (
    <div ref={zoneRef} className={`vstick-zone vstick-${side} ${knob.active ? 'active' : ''}`}>
      <div className="vstick-base">
        <div className="vstick-ring" />
        <div className="vstick-knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
      </div>
      <div className="vstick-label">{label}</div>
    </div>
  );
}

export function TouchControls({ engine }) {
  const screen = useStore(ui, s => s.screen);
  const menu = useStore(ui, s => s.menu);
  const paused = useStore(ui, s => s.paused);
  const cards = useStore(ui, s => s.cards);
  const over = useStore(ui, s => s.over);
  const prompt = useStore(ui, s => s.prompt);
  const hud = useStore(ui, s => s.hud);
  const touchPref = useStore(profile, p => p.settings.touchControls || 'auto');
  const detected = useStore(touchStore, t => t.detected);

  const show = touchPref === 'on' || (touchPref === 'auto' && detected);
  const active = show && (screen === 'hub' || screen === 'game') && !menu && !paused && !cards && !over && !!engine;

  useEffect(() => {
    if (!active && engine?.input) {
      engine.input.setTouchMove(0, 0);
      engine.input.setTouchAim(null, false);
    }
  }, [active, engine]);

  if (!active) return null;

  const inp = engine.input;
  const tapAct = (code) => e => {
    e.preventDefault();
    e.stopPropagation();
    initAudio();
    inp.trigger(code);
  };

  if (screen === 'hub') {
    return (
      <div className="touch-layer">
        <VirtualStick
          side="left"
          label="ANDAR"
          onMove={(nx, ny) => inp.setTouchMove(nx, ny)}
          onRelease={() => inp.setTouchMove(0, 0)}
        />
        <div className="touch-hub-actions">
          {prompt && (
            <button type="button" className="touch-btn touch-interact pulse" onTouchStart={e => { e.preventDefault(); sfx('click'); ui.set({ menu: prompt.id }); }} onClick={() => { sfx('click'); ui.set({ menu: prompt.id }); }}>
              <span>ENTRAR</span>
              <b>{prompt.name}</b>
            </button>
          )}
          <button type="button" className="touch-btn touch-dodge" onTouchStart={tapAct('ShiftLeft')} onClick={tapAct('ShiftLeft')} title="Esquivar">
            <Icon name="wind" size={28} />
            <span>ESQUIVA</span>
          </button>
        </div>
      </div>
    );
  }

  const abReady = hud ? hud.abilityCd <= 0 : true;
  const abPct = hud && hud.abilityMax ? 1 - hud.abilityCd / hud.abilityMax : 1;
  const dgPct = hud && hud.dodgeMax ? 1 - hud.dodgeCd / hud.dodgeMax : 1;

  return (
    <div className="touch-layer">
      <VirtualStick
        side="left"
        label="ANDAR"
        onMove={(nx, ny) => inp.setTouchMove(nx, ny)}
        onRelease={() => inp.setTouchMove(0, 0)}
      />

      <VirtualStick
        side="right"
        label="MIRAR / ATIRAR"
        onMove={(_nx, _ny, mag, ang) => {
          if (mag > 0.16) inp.setTouchAim(ang, true);
          else inp.setTouchAim(null, false);
        }}
        onRelease={() => inp.setTouchAim(null, false)}
      />

      <div className="touch-arc">
        {hud?.crate && (
          <button type="button" className="touch-btn touch-crate pulse" onTouchStart={tapAct('KeyE')} onClick={tapAct('KeyE')}>
            <WeaponIcon id={hud.crate.wid} size={34} />
            <span>PEGAR</span>
          </button>
        )}
        <button type="button" className={`touch-btn touch-skill ${abReady ? 'ready' : ''}`} onTouchStart={tapAct('Space')} onClick={tapAct('Space')}>
          {hud && <Portrait id={hud.dogId} anim="special" size={44} />}
          <div className="cd-cover" style={{ height: `${(1 - Math.min(1, Math.max(0, abPct))) * 100}%` }} />
          {!abReady && hud && <div className="cd-num">{Math.ceil(hud.abilityCd)}</div>}
          <span className="t-lbl">ESPECIAL</span>
        </button>
        <button type="button" className={`touch-btn touch-dodge ${dgPct >= 1 ? 'ready' : ''}`} onTouchStart={tapAct('ShiftLeft')} onClick={tapAct('ShiftLeft')}>
          <Icon name="wind" size={28} />
          <div className="cd-cover" style={{ height: `${(1 - Math.min(1, Math.max(0, dgPct))) * 100}%` }} />
          <span className="t-lbl">ESQUIVA</span>
        </button>
      </div>
    </div>
  );
}
