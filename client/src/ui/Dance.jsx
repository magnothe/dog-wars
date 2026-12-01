import React, { useEffect, useRef } from 'react';
import { ui, useStore } from '../state/store.js';
import { profile, ownedDances } from '../state/profile.js';
import { DANCE_MAP } from '../../../shared/data/dances.js';
import { dogFrame } from '../game/art.js';
import { has } from '../game/atlas.js';

// Prévia animada do cachorro dançando (loja e seletor)
export function DancePreview({ dogId, skin = 0, danceId, size = 160 }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    const d = DANCE_MAP[danceId];
    let raf = 0;
    const t0 = performance.now();
    const draw = now => {
      ctx.clearRect(0, 0, c.width, c.height);
      const anim = d && has(dogId, d.anim) ? d.anim : 'idle';
      const fi = Math.floor(((now - t0) / 1000) * (d ? d.fps : 4));
      const f = dogFrame(dogId, anim, fi, skin);
      if (f) {
        // escala inteira (pixel art nítida), cabendo no quadro, apoiado no chão
        const s = Math.max(1, Math.floor(Math.min((c.width * 0.8) / f.w, (c.height * 0.8) / f.h)));
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath(); ctx.ellipse(c.width / 2, c.height * 0.92, f.w * s * 0.36, 5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.drawImage(f.img, f.sx, f.sy, f.w, f.h, Math.round(c.width / 2 - (f.w * s) / 2), Math.round(c.height * 0.92 - f.h * s), f.w * s, f.h * s);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [dogId, skin, danceId]);
  return <canvas ref={ref} width={size} height={size} className="dance-preview" />;
}

// Seletor rápido (tecla B ou botão DANÇAR no celular): 1-6 escolhe, ESC/B fecha
export function DancePicker({ engine }) {
  const open = useStore(ui, s => s.dancePick);
  const dancesRaw = useStore(profile, p => p.dances);
  const owned = ownedDances({ dances: dancesRaw });
  useEffect(() => {
    if (!open) return;
    const fn = e => {
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= owned.length) { e.preventDefault(); engine && engine.dance(owned[n - 1]); }
      else if (e.key === 'Escape') ui.set({ dancePick: false });
    };
    addEventListener('keydown', fn);
    return () => removeEventListener('keydown', fn);
  }, [open, owned, engine]);
  if (!open) return null;
  return (
    <div className="dance-pick">
      <div className="dance-pick-title">💃 DANÇAR <span>(andar ou atirar para parar)</span></div>
      <div className="dance-pick-list">
        {owned.slice(0, 6).map((id, i) => {
          const d = DANCE_MAP[id];
          return (
            <button key={id} className="dance-pick-btn" onClick={() => engine && engine.dance(id)}>
              <span className="dk">{i + 1}</span><span className="di">{d.icon}</span><span className="dn">{d.name}</span>
            </button>
          );
        })}
      </div>
      {owned.length < Object.keys(DANCE_MAP).length && <div className="dance-pick-hint">Mais danças na Loja do Seu Zé!</div>}
    </div>
  );
}
