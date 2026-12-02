import React, { useEffect, useRef, useState } from 'react';
import { ui, useStore } from '../state/store.js';
import { profile, setSetting, isAdmin } from '../state/profile.js';
import { CARD_MAP } from '../../../shared/data/upgrades.js';
import { WEAPON_MAP, WEAPONS } from '../../../shared/data/weapons.js';
import { DOG_MAP, DOGS } from '../../../shared/data/dogs.js';
import { RARITIES } from '../../../shared/data/rarity.js';
import { GAMBLE_SLICES, GAMBLE_MIN_WAVE, GAMBLE_BOSS_CHANCE, gambleCost } from '../../../shared/data/gamble.js';
import { MODE_MAP, MUTATOR_MAP, kingCost, kingUnlocked, KING_BOSSES, PLAYABLE_BOSSES, PLAYABLE_BOSS_MAP } from '../../../shared/data/modes.js';
import { CATS, BOSS_MAP, BOSSES } from '../../../shared/data/cats.js';
import { synergyHint, SYNERGY_MAP } from '../../../shared/data/synergies.js';
import { DailyResult } from './Progress.jsx';
import { Bar, Bones, Btn, Frame, Icon, Portrait, Rarity, WeaponIcon, fmtTime } from './common.jsx';
import { frameURL, frameCanvas } from '../game/atlas.js';
import { catArt, weaponArtKey } from '../game/art.js';
import { leaveRoom } from '../game/net.js';
import { FIRE_MODES, FIRE_LABEL } from '../game/engine.js';

const FIRE_SHORT = { manual: 'MANUAL', smart: 'AUTO', always: 'SEMPRE' };
const CARD_FRAME = { comum: 'card_comum', incomum: 'card_comum', rara: 'card_rara', epica: 'card_epica', lendaria: 'card_lendaria', mitica: 'card_epica' };
// Incomum e Mítica não têm moldura própria: recolorimos uma existente (multiplicação de cor preserva o sombreamento).
const CARD_TINT = { incomum: '#4fd860', mitica: '#ff4f8b' };
const cardBgCache = {};
function cardBgURL(rar) {
  if (cardBgCache[rar] !== undefined) return cardBgCache[rar];
  const tint = CARD_TINT[rar];
  if (!tint) return (cardBgCache[rar] = frameURL('ui', CARD_FRAME[rar] || 'card_comum', 0, 420));
  const src = frameCanvas('ui', CARD_FRAME[rar], 0);
  if (!src) return (cardBgCache[rar] = null);
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = rar === 'mitica' ? 'hue' : 'multiply';
  ctx.fillStyle = tint; ctx.fillRect(0, 0, c.width, c.height);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(src, 0, 0);
  return (cardBgCache[rar] = c.toDataURL());
}

// Escala do HUD conforme a tela: tudo é desenhado no tamanho de referência e escalado como um bloco,
// assim os painéis nunca se sobrepõem em resoluções diferentes.
function hudLayout() {
  const w = window.innerWidth, h = window.innerHeight;
  const portrait = h > w * 1.1;
  const scale = portrait ? Math.max(0.5, Math.min(0.8, w / 700)) : Math.max(0.55, Math.min(1.2, Math.min(w / 1280, h / 760)));
  return { scale, portrait };
}
function useHudLayout() {
  const [l, setL] = useState(hudLayout);
  useEffect(() => {
    const on = () => setL(hudLayout());
    addEventListener('resize', on); addEventListener('orientationchange', on);
    return () => { removeEventListener('resize', on); removeEventListener('orientationchange', on); };
  }, []);
  return l;
}

export function Hud({ engine }) {
  const layout = useHudLayout();
  const hud = useStore(ui, s => s.hud);
  const mode = useStore(ui, s => s.mode);
  const adminHud = useStore(ui, s => s.adminHud);
  const p = useStore(profile);
  const admin = isAdmin(p);
  if (!hud) return null;
  const w = WEAPON_MAP[hud.weaponId];
  const abReady = hud.abilityCd <= 0;
  const abPct = hud.abilityMax ? 1 - hud.abilityCd / hud.abilityMax : 1;
  const dgPct = hud.dodgeMax ? 1 - hud.dodgeCd / hud.dodgeMax : 1;
  const hpPct = hud.maxHp > 0 ? Math.max(0, Math.min(1, hud.hp / hud.maxHp)) : 0;
  const xpPct = hud.xpNext > 0 ? Math.max(0, Math.min(1, hud.xp / hud.xpNext)) : 0;
  const hpFrameUrl = frameURL('hud', 'hp_frame', 0, 420);
  const xpFrameUrl = frameURL('hud', 'xp_frame', 0, 420);
  const bossFrameUrl = frameURL('hud', 'boss_frame', 0, 560);
  const ringUrl = frameURL('hud', 'ring_cd', 0, 128);
  const trigger = code => () => engine?.input?.trigger(code);
  return (
    <div className={`hud ${layout.portrait ? 'hud-portrait' : 'hud-landscape'} ${hud.isKing ? 'hud-king' : ''} ${hud.isCatBoss ? 'hud-catboss' : ''}`} style={{ '--hs': layout.scale }}>
      {/* canto superior esquerdo: jogador cão (oculto se for Rei ou Gato Chefão) */}
      {!hud.isCatBoss && <div className="hud-tl">
      <div className="hud-player frame-mini">
        <Portrait id={hud.dogId} size={62} />
        <div className="hud-bars">
          {hpFrameUrl ? (
            <div className="ornate-hp" style={{ backgroundImage: `url(${hpFrameUrl})` }}>
              <div className="ornate-hp-head">{DOG_MAP[hud.dogId]?.name}</div>
              <div className="ornate-hp-track">
                <div className="ornate-hp-fill" style={{ width: `${hpPct * 100}%`, background: hpPct < 0.3 ? 'linear-gradient(180deg,#ff5050,#a81424)' : 'linear-gradient(180deg,#ff5a78,#c41e44)' }} />
                <div className="ornate-hp-txt">{hud.hp} / {hud.maxHp}</div>
              </div>
            </div>
          ) : (
            <>
              <div className="hud-name">{DOG_MAP[hud.dogId]?.name} <span className="lv">NV {hud.level}</span></div>
              <Bar value={hud.hp} max={hud.maxHp} color={hpPct < 0.3 ? '#ff4a4a' : '#4ae070'} h={14} label={`${hud.hp} / ${hud.maxHp}`} />
            </>
          )}
          {xpFrameUrl ? (
            <div className="ornate-xp" style={{ backgroundImage: `url(${xpFrameUrl})` }}>
              <div className="ornate-xp-top"><span>XP • NV {hud.level}</span></div>
              <div className="ornate-xp-track">
                <div className="ornate-xp-fill" style={{ width: `${xpPct * 100}%` }} />
                <div className="ornate-xp-txt">{Math.floor(hud.xp)} / {hud.xpNext}</div>
              </div>
            </div>
          ) : (
            <Bar value={hud.xp} max={hud.xpNext} color="#40b8ff" h={7} />
          )}
          <div className="hud-buffs">
            {hud.buffs.rate > 0 && <span className="buff" style={{ color: '#60d0ff' }}>CADÊNCIA</span>}
            {hud.buffs.dmg > 0 && <span className="buff" style={{ color: '#ffd040' }}>DANO+</span>}
            {hud.buffs.speed > 0 && <span className="buff" style={{ color: '#80ff80' }}>VELOC.</span>}
            {hud.buffs.frenzy > 0 && <span className="buff" style={{ color: '#ff8040' }}>FÚRIA</span>}
            {hud.buffs.crit > 0 && <span className="buff" style={{ color: '#ff60c0' }}>SORTE</span>}
            {hud.pend > 0 && <span className="buff" style={{ color: '#ffd040' }}>+{hud.pend} CARTA{hud.pend > 1 ? 'S' : ''}</span>}
          </div>
        </div>
      </div>
      {/* arma + habilidades */}
      <div className="hud-loadout">
        <div className="hud-weapon frame-mini" style={{ borderColor: RARITIES[w?.rarity]?.color }}>
          <WeaponIcon id={hud.weaponId} size={52} />
          <div>
            <div className="wname">{hud.evolved ? w?.evo?.name : w?.name}</div>
            <div className="wlv">{'★'.repeat(hud.wl)}{hud.evolved ? ' EVO' : ''}</div>
          </div>
        </div>
        <div className={`hud-skill frame-mini ${abReady ? 'ready' : ''}`} title={hud.abilityName} onClick={trigger('Space')} style={{ cursor: 'pointer' }}>
          <Portrait id={hud.dogId} anim="special" size={46} />
          {ringUrl && abReady && <img className="skill-ring" src={ringUrl} alt="" />}
          <div className="cd-cover" style={{ height: `${(1 - abPct) * 100}%` }} />
          {!abReady && <div className="cd-num">{Math.ceil(hud.abilityCd)}</div>}
          <div className="key">ESPAÇO</div>
        </div>
        <div className={`hud-skill small frame-mini ${dgPct >= 1 ? 'ready' : ''}`} title="Esquiva" onClick={trigger('ShiftLeft')} style={{ cursor: 'pointer' }}>
          <Icon name="wind" size={30} />
          <div className="cd-cover" style={{ height: `${(1 - Math.min(1, dgPct)) * 100}%` }} />
          <div className="key">SHIFT</div>
        </div>
      </div>
      </div>}
      {hud.isCatBoss && <CatBossHud engine={engine} hud={hud} trigger={trigger} />}
      {/* centro: onda + chefe empilhados */}
      <div className="hud-tc">
      <div className="hud-wave">
        <div className="wave-n"><Icon name="flag" size={26} /> ONDA {hud.wave || 0}</div>
        {hud.phase === 'combat' && <div className="wave-sub">Gatos restantes: <b>{hud.remaining}</b></div>}
        {hud.phase === 'countdown' && <div className="wave-sub">Próxima onda em <b>{Math.ceil(hud.countdown)}s</b></div>}
        {hud.phase === 'cards' && <div className="wave-sub">Escolhendo melhorias...</div>}
        {hud.storm && <div className="wave-sub" style={{ color: '#e8c070' }}>TEMPESTADE DE AREIA</div>}
        {hud.eventName && <div className="wave-sub" style={{ color: '#ff80c0' }}>EVENTO: {hud.eventName}</div>}
        <ModeInfo mi={hud.modeInfo} />
      </div>
      {/* chefe */}
      {hud.boss && (
        <div className={`boss-bar ${bossFrameUrl ? 'ornate-boss' : ''}`} style={bossFrameUrl ? { backgroundImage: `url(${bossFrameUrl})` } : undefined}>
          <Portrait id={hud.boss.type === 'rainha' && hud.boss.phase >= 2 ? 'rainha' : bossArt(hud.boss.type)} anim={hud.boss.type === 'rainha' && hud.boss.phase >= 2 ? 'portrait2' : 'portrait'} size={54} />
          <div className="boss-inner" style={{ flex: 1 }}>
            <div className="boss-name">{hud.boss.name} <span>{hud.boss.title}{hud.boss.phase > 1 ? ` — FASE ${hud.boss.phase}` : ''}{hud.boss.armor ? ' — BLINDADO' : ''}</span></div>
            <Bar value={hud.boss.hp} max={hud.boss.maxHp} color="linear-gradient(180deg,#ff6078,#b81430)" h={16} label={`${Math.ceil(hud.boss.hp)} / ${hud.boss.maxHp}`} />
          </div>
        </div>
      )}
      </div>
      {/* placar + botões rápidos p/ mobile e desktop */}
      <div className="hud-right-top">
        <div className="hud-quick">
          {admin && (
            <button type="button" className={`hud-qbtn admin-qbtn ${adminHud ? 'on' : ''}`} onClick={() => ui.set({ adminHud: !adminHud })} title="Console Admin da Partida (F2)">
              👑 ADMIN
            </button>
          )}
          <button type="button" className="hud-qbtn" onClick={() => engine?.cycleFireMode()} title="Alternar modo de tiro (F)">
            TIRO: <b>{FIRE_SHORT[hud.fireMode] || 'AUTO'}</b>
          </button>
          <button type="button" className="hud-qbtn pause-qbtn" onClick={() => ui.set({ paused: true })} title="Menu / Pausa (ESC)">
            ⏸ MENU
          </button>
        </div>
        <div className="hud-score frame-mini">
          <div><Icon name="skull" size={22} /> {hud.killed}</div>
          <div><Bones n={hud.bones} /></div>
          <div><Icon name="trophy" size={20} /> {hud.score.toLocaleString('pt-BR')}</div>
          <div><Icon name="clock" size={22} /> {fmtTime(hud.time || 0)}</div>
          {hud.online && <div className="ping" style={{ color: hud.ping < 80 ? '#60ff80' : hud.ping < 160 ? '#ffd040' : '#ff6060' }}><Icon name="wifi" size={18} /> {hud.ping}ms</div>}
        </div>
        {mode === 'online' && hud.players.length > 1 && (
          <div className="hud-team">
            {hud.players.filter(p => !p.me).map(p => (
              <div key={p.id} className={`team-row ${p.down ? 'down' : ''} ${p.dead ? 'dead' : ''}`}>
                <Portrait id={p.dogId} size={30} />
                <div style={{ flex: 1 }}>
                  <div className="tname">{p.name} {!p.connected && <span className="reconn">⏳ reconectando{p.rc ? ` (${p.rc}s)` : '...'}</span>} {p.down && <span style={{ color: '#ff6060' }}><Icon name="revive" size={16} /> CAÍDO!</span>}</div>
                  <Bar value={p.hp} max={p.maxHp} h={6} color="#4ae070" />
                </div>
                <span className="ping-sm" style={{ color: (p.ping || 0) < 80 ? '#60ff80' : (p.ping || 0) < 160 ? '#ffd040' : '#ff6060' }}>{signal(p.ping || 0)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      {hud.crate && (
        <div className="crate-prompt frame-mini" style={{ borderColor: RARITIES[hud.crate.rarity]?.color, cursor: 'pointer' }} onClick={trigger('KeyE')}>
          <WeaponIcon id={hud.crate.wid} size={40} />
          <span><b>[E / TOQUE]</b> Pegar <b style={{ color: RARITIES[hud.crate.rarity]?.color }}>{hud.crate.name}</b></span>
        </div>
      )}
      {hud.down && <div className="down-msg"><Icon name="revive" size={32} /> VOCÊ CAIU! Um aliado pode te reviver ({Math.ceil(hud.downT || 0)}s)</div>}
      <div className="hud-hint">
        {hud.isCatBoss
          ? <>WASD mover Chefão • Segure Mouse p/ atacar • <b>ESPAÇO</b> poder 1 • <b>SHIFT / Botão Dir.</b> investida • <b>E</b> poder 3 • ESC menu</>
          : <>WASD mover • Mouse mirar/atirar • ESPAÇO habilidade • SHIFT esquivar • E interagir • F modo de tiro: <b style={{ color: '#80d0ff' }}>{FIRE_LABEL[hud.fireMode]}</b> • ESC menu</>}
      </div>
      <Cards engine={engine} />
      {hud.isKing && <KingPanel engine={engine} hud={hud} />}
      {admin && adminHud && <AdminHudPanel engine={engine} hud={hud} />}
      <Pause engine={engine} />
      <Victory engine={engine} />
      <GameOver engine={engine} />
    </div>
  );
}

const bossArt = t => (t === 'persa_gordo' ? 'persa' : t === 'siames_sombra' ? 'siames' : t);
const signal = ms => (ms < 80 ? '▂▄▆█' : ms < 160 ? '▂▄▆' : ms < 300 ? '▂▄' : '▂');

function Cards({ engine }) {
  const cards = useStore(ui, s => s.cards);
  const hud = useStore(ui, s => s.hud);
  useEffect(() => {
    if (!cards) return;
    const fn = e => { const n = parseInt(e.key, 10); if (n >= 1 && n <= cards.length) engine.chooseCard(n - 1); };
    addEventListener('keydown', fn);
    return () => removeEventListener('keydown', fn);
  }, [cards, engine]);
  if (!cards || ui.get().over) return null;
  return (
    <div className="cards-back">
      <div className="cards-title">ESCOLHA UMA MELHORIA {hud && hud.pend > 1 ? `(${hud.pend} restantes)` : ''}</div>
      <div className="cards">
        {cards.map((id, i) => {
          const evo = id === 'evo';
          const c = evo ? null : CARD_MAP[id];
          const w = hud && WEAPON_MAP[hud.weaponId];
          const rar = evo ? 'mitica' : c.rarity;
          const bgUrl = cardBgURL(rar);
          return (
            <button key={i} className={`card ${evo ? 'evo' : ''} ${bgUrl ? 'card-art' : ''}`} style={{ '--rc': RARITIES[rar].color, ...(bgUrl ? { backgroundImage: `url(${bgUrl})` } : {}) }} onClick={() => engine.chooseCard(i)}>
              <div className="card-key">{i + 1}</div>
              <div className={`card-rar-top rar-${rar}`}>{RARITIES[rar].name.toUpperCase()}</div>
              <div className="card-icon">{evo ? <WeaponIcon id={hud.weaponId} variant="mitica" size={62} /> : <Icon name={c.icon} size={50} />}</div>
              <div className="card-name">{evo ? `EVOLUÇÃO: ${w?.evo?.name}` : c.name}</div>
              {!bgUrl && <Rarity r={rar} />}
              <div className="card-desc">{evo ? w?.evo?.desc : c.desc}</div>
              {!evo && (() => { const sy = synergyHint(hud && hud.taken, id); return sy ? <div className="card-syn">{sy.icon} completa <b>{sy.name}</b>: {sy.desc}</div> : null; })()}
            </button>
          );
        })}
      </div>
      <Roulette engine={engine} hud={hud} />
    </div>
  );
}

// ---------------------------------------------------------------- informações do modo de jogo
function ModeInfo({ mi }) {
  if (!mi) return null;
  const md = MODE_MAP[mi.mode];
  return (
    <>
      {md && mi.mode !== 'classic' && <div className="wave-sub mode-tag">{md.icon} {md.name}</div>}
      {mi.house && (
        <div className="mode-house">
          <span>🏠 CASINHA</span>
          <Bar value={mi.house.hp} max={mi.house.maxHp} color={mi.house.hp / mi.house.maxHp > 0.5 ? '#60e070' : mi.house.hp / mi.house.maxHp > 0.25 ? '#ffb030' : '#ff4040'} h={10} label={`${mi.house.hp} / ${mi.house.maxHp}`} />
        </div>
      )}
      {mi.tl != null && <div className={'wave-sub mode-timer' + (mi.tl < 20 ? ' hurry' : '')}>⏱ {Math.floor(mi.tl / 60)}:{String(Math.floor(mi.tl % 60)).padStart(2, '0')}</div>}
      {mi.race && (
        <div className="mode-race">
          {mi.race.slice(0, 4).map((r, i) => <div key={r.id} className={r.me ? 'me' : ''}>{i + 1}º {r.name} <b>🦴 {r.bones}</b></div>)}
        </div>
      )}
      {mi.mutators && mi.mutators.length > 0 && <div className="mode-muts">{mi.mutators.map(id => <span key={id} title={MUTATOR_MAP[id]?.desc}>{MUTATOR_MAP[id]?.icon}</span>)}</div>}
      {mi.king && <div className="wave-sub" style={{ color: '#ff9a50' }}>😼 Rei dos Gatos: {mi.king.n}</div>}
      {mi.catBoss && <div className="wave-sub" style={{ color: '#ff6080' }}>😾 Chefão: <b>{mi.catBoss.n}</b> ({PLAYABLE_BOSS_MAP[mi.catBoss.t]?.name})</div>}
    </>
  );
}

// ---------------------------------------------------------------- HUD do jogador que controla o Gato Chefão
function CatBossHud({ engine, hud, trigger }) {
  const cb = hud.modeInfo && hud.modeInfo.catBoss;
  if (!cb) return null;
  const kit = PLAYABLE_BOSS_MAP[cb.t] || PLAYABLE_BOSS_MAP.rei_maine;
  const nextType = cb.nt || cb.t;
  const skills = [
    { key: 'ESPAÇO', code: 'Space', name: kit.s1.name, cd: cb.c1 || 0, max: cb.m1 || kit.s1.cd },
    { key: 'SHIFT', code: 'ShiftLeft', name: kit.s2.name, cd: cb.c2 || 0, max: cb.m2 || kit.s2.cd },
    { key: 'TECLA E', code: 'KeyE', name: kit.s3.name, cd: cb.c3 || 0, max: cb.m3 || kit.s3.cd },
  ];
  return (
    <>
      <div className="hud-tl catboss-tl">
        <div className="hud-player frame-mini catboss-card">
          <Portrait id={bossArt(cb.t)} size={62} />
          <div className="hud-bars">
            <div className="hud-name" style={{ color: '#ff7090' }}>😾 {kit.name} <span className="lv">{kit.role}</span></div>
            <Bar value={cb.hp} max={Math.max(1, cb.mhp)} color="linear-gradient(180deg,#ff6080,#a81430)" h={14} label={cb.hp > 0 ? `${cb.hp} / ${cb.mhp}` : 'RENASCENDO NA PRÓX. RODADA'} />
            <div className="hud-buffs">
              <span className="buff" style={{ color: '#ffd040' }}>TIRO: {kit.primary.toUpperCase()}</span>
              <span className="buff" style={{ color: '#ff9090' }}>CÃES DERRUBADOS: {cb.kl || 0}</span>
            </div>
          </div>
        </div>
        <div className="catboss-skills">
          {skills.map(sk => {
            const ready = sk.cd <= 0.05;
            const pct = sk.max ? Math.max(0, Math.min(1, 1 - sk.cd / sk.max)) : 1;
            return (
              <button key={sk.key} type="button" className={`catboss-sk frame-mini ${ready ? 'ready' : ''}`} onClick={trigger(sk.code)}>
                <div className="cd-cover" style={{ height: `${(1 - pct) * 100}%` }} />
                <b>{sk.name}</b>
                {!ready && <span className="cb-cd">{sk.cd.toFixed(1)}s</span>}
                <small>{sk.key}</small>
              </button>
            );
          })}
        </div>
      </div>
      {hud.phase !== 'combat' && (
        <div className="catboss-switch frame-mini">
          <div className="cbs-title">😾 ESCOLHA SEU GATO CHEFÃO PARA A RODADA {(hud.wave || 0) + 1}:</div>
          <div className="cbs-list">
            {PLAYABLE_BOSSES.map(b => (
              <button key={b.id} type="button" className={`cbs-item ${nextType === b.id ? 'sel' : ''}`} onClick={() => engine.pickBossType(b.id)}>
                <Portrait id={bossArt(b.id)} size={36} />
                <span>{b.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Versus: painel do Rei dos Gatos
function KingPanel({ hud }) {
  const sel = useStore(ui, s => s.kingSel);
  const k = hud.modeInfo && hud.modeInfo.king;
  if (!k) return null;
  const wave = hud.wave || 1;
  const cats = CATS.filter(c => kingUnlocked(c, wave));
  const combat = hud.phase === 'combat';
  return (
    <div className="king-panel">
      <div className="king-title">😼 VOCÊ É O REI DOS GATOS <span>Escolha um gato e clique no mapa para soltá-lo (nasce no ponto mais perto, longe dos cachorros)</span></div>
      <Bar value={k.e} max={Math.max(1, k.mx)} color="linear-gradient(180deg,#ffb060,#c05010)" h={12} label={`Energia ${k.e} / ${k.mx}`} />
      <div className="king-cats">
        {cats.map(c => {
          const cost = kingCost(c);
          const can = combat && k.e >= cost;
          return (
            <button key={c.id} className={`king-cat ${sel && sel.t === c.id ? 'sel' : ''} ${can ? '' : 'off'}`} onClick={() => ui.set({ kingSel: { t: c.id } })} title={c.name}>
              <Portrait id={c.id} size={34} /><span>{cost}</span>
            </button>
          );
        })}
        {k.b === 1 && KING_BOSSES(wave).map(b => (
          <button key={b} className={`king-cat boss ${sel && sel.t === b ? 'sel' : ''}`} onClick={() => ui.set({ kingSel: { t: b, boss: true } })} title={BOSS_MAP[b]?.name}>
            <Portrait id={b === 'persa_gordo' ? 'persa' : b === 'siames_sombra' ? 'siames' : b} size={34} /><span>CHEFE</span>
          </button>
        ))}
      </div>
      {!combat && <div className="note">Aguardando a próxima rodada...</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Roleta do Risco
const SLICE_TOTAL = GAMBLE_SLICES.reduce((a, s) => a + s.weight, 0);
const SLICE_ANG = (() => { let a = 0; return GAMBLE_SLICES.map(s => { const a0 = a; a += s.weight / SLICE_TOTAL * 360; return [a0, a]; }); })();
const SPIN_MS = 3600;
const BOSS_SLICES = GAMBLE_SLICES.map((s, i) => (s.boss ? i : -1)).filter(i => i >= 0);

// chefes que a roleta pode invocar na próxima onda (mesma regra de pickGambleBoss em shared/sim/world.js)
function gambleBossPool(wave) {
  const n = wave + 1;
  return BOSSES.filter(b => (n < 10 ? b.mini : !b.mini) && (b.id !== 'rainha' || n >= 25));
}
const bossPortrait = id => frameURL(catArt(id).id, 'portrait', 0, 160);

// Imagem real do jogo para cada prêmio (nada de emoji)
function prizeImage(s, i, hud) {
  switch (s.id) {
    case 'jackpot': { const [wid, anim] = weaponArtKey(hud.weaponId, 'mitica'); return frameURL(wid, anim, 0, 160) || frameURL(wid, 'mitica', 0, 160); }
    case 'boss': { const pool = gambleBossPool(hud.wave); const b = pool[BOSS_SLICES.indexOf(i) % pool.length]; return b ? bossPortrait(b.id) : null; }
    case 'fury': return frameURL('fx2', 'st_burn', 0, 128);
    case 'multi': return frameURL('projectiles2', 'rocket', 0, 128);
    case 'titan': return frameURL('items', 'steak', 0, 128);
    case 'storm': return frameURL('fx', 'energy', 0, 128);
    case 'lucky': return frameURL('fx2', 'st_crit', 0, 128);
    case 'pot': return frameURL('items', 'bone_xl', 0, 128);
    default: return null;
  }
}

const R = 150; // raio da roda (SVG 320x320, centro 160)
const polar = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return [160 + Math.cos(a) * r, 160 + Math.sin(a) * r]; };
function slicePath(a0, a1) {
  const [x0, y0] = polar(a0, R), [x1, y1] = polar(a1, R);
  return `M160 160 L${x0.toFixed(2)} ${y0.toFixed(2)} A${R} ${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
}

function Wheel({ hud, rot, spinning }) {
  const hubImg = frameURL('items', 'chest_gold', 0, 128);
  return (
    <div className={`wheel-wrap ${spinning ? 'spinning' : ''}`}>
      <svg className="wheel-pointer" viewBox="0 0 40 46" width="40" height="46">
        <path d="M4 4 H36 L20 42 Z" fill="#ffd040" stroke="#3a1a08" strokeWidth="4" strokeLinejoin="round" />
        <path d="M11 9 H29 L20 31 Z" fill="#fff6b0" />
      </svg>
      <div className="wheel-lights">
        {Array.from({ length: 20 }, (_, i) => <span key={i} className={i % 2 ? 'b' : 'a'} style={{ transform: `rotate(${i * 18}deg) translateY(-171px)` }} />)}
      </div>
      <svg className="wheel" viewBox="0 0 320 320" style={{ transform: `rotate(${rot}deg)`, transition: spinning ? `transform ${SPIN_MS}ms cubic-bezier(.12,.7,.12,1)` : 'none' }}>
        <defs>
          <radialGradient id="wshade" cx="50%" cy="50%" r="50%">
            <stop offset="55%" stopColor="#fff" stopOpacity="0" />
            <stop offset="100%" stopColor="#000" stopOpacity="0.35" />
          </radialGradient>
          <clipPath id="wclip"><circle cx="160" cy="160" r={R} /></clipPath>
        </defs>
        <circle cx="160" cy="160" r={R + 8} fill="#2a1420" stroke="#ffd040" strokeWidth="4" />
        <g clipPath="url(#wclip)">
          {GAMBLE_SLICES.map((s, i) => (
            <path key={i} d={slicePath(SLICE_ANG[i][0], SLICE_ANG[i][1])} fill={s.color} stroke="#1a0a12" strokeWidth="2.5" />
          ))}
          <circle cx="160" cy="160" r={R} fill="url(#wshade)" />
        </g>
        {GAMBLE_SLICES.map((s, i) => {
          const [a0, a1] = SLICE_ANG[i];
          const mid = (a0 + a1) / 2;
          const arc = (a1 - a0) * Math.PI / 180 * R * 0.66;
          const sz = Math.max(26, Math.min(50, arc * 0.92));
          const [cx, cy] = polar(mid, R * 0.66);
          const src = prizeImage(s, i, hud);
          if (!src) return null;
          return (
            <g key={i} transform={`translate(${cx.toFixed(2)} ${cy.toFixed(2)}) rotate(${mid.toFixed(2)})`}>
              <circle r={sz * 0.6} fill="rgba(10,4,14,.45)" />
              <image href={src} x={-sz / 2} y={-sz / 2} width={sz} height={sz} preserveAspectRatio="xMidYMid meet"
                style={{ imageRendering: s.id === 'boss' ? 'auto' : 'pixelated' }} />
            </g>
          );
        })}
        <circle cx="160" cy="160" r="30" fill="#2a1420" stroke="#ffd040" strokeWidth="4" />
        {hubImg && <image href={hubImg} x="138" y="138" width="44" height="44" style={{ imageRendering: 'pixelated' }} />}
      </svg>
    </div>
  );
}

function Roulette({ engine, hud }) {
  const gamble = useStore(ui, s => s.gamble);
  const [open, setOpen] = useState(false);
  const [rot, setRot] = useState(0);
  const [phase, setPhase] = useState(() => (gamble && hud && hud.spunWave === hud.wave ? 'done' : 'idle')); // idle -> waiting -> spinning -> done
  const [seenT, setSeenT] = useState(gamble ? gamble.t : 0);
  const seenRef = useRef(gamble ? gamble.t : 0);
  const timer = useRef(null);
  // Resultado chegou: gira até a fatia sorteada. O timer fica num ref — antes ele era cancelado pela
  // própria atualização de estado do efeito e a roleta ficava presa em "girando" (sem poder fechar).
  useEffect(() => {
    if (!gamble || gamble.t === seenRef.current) return;
    seenRef.current = gamble.t;
    setSeenT(gamble.t);
    setOpen(true);
    const [a0, a1] = SLICE_ANG[gamble.slice];
    const target = a0 + (a1 - a0) * (0.2 + Math.random() * 0.6);
    setRot(r => r + 360 * 6 + ((((-target - r) % 360) + 360) % 360));
    setPhase('spinning');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPhase('done'), SPIN_MS + 150);
  }, [gamble]);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Esc fecha (menos no meio do giro)
  useEffect(() => {
    if (!open) return undefined;
    const onKey = e => { if (e.key === 'Escape' && phase !== 'spinning') { e.stopPropagation(); setOpen(false); } };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, [open, phase]);
  if (!hud || hud.wave < GAMBLE_MIN_WAVE || hud.phase !== 'cards') return null;
  const cost = gambleCost(hud.wave);
  const spun = hud.spunWave === hud.wave;
  const taken = !spun && hud.gambler; // outro jogador já apostou nesta onda
  const poor = hud.bones < cost;
  const pct = Math.round(GAMBLE_BOSS_CHANCE * 100);
  const spinning = phase === 'spinning';
  const busy = phase === 'waiting' || spinning;
  const spin = () => {
    if (spun || taken || poor || busy) return;
    setPhase('waiting');
    engine.spinGamble();
    setTimeout(() => setPhase(p => (p === 'waiting' ? 'idle' : p)), 2500);
  };
  const res = gamble && gamble.t === seenT ? GAMBLE_SLICES[gamble.slice] : null;
  const resImg = res && (res.boss && gamble.bossName
    ? (() => { const b = BOSSES.find(q => q.name === gamble.bossName); return b ? bossPortrait(b.id) : prizeImage(res, gamble.slice, hud); })()
    : prizeImage(res, gamble.slice, hud));
  const legend = GAMBLE_SLICES.map((s, i) => [s, i]).filter(([s], i, a) => a.findIndex(([o]) => o.id === s.id) === i);
  const close = () => { if (!spinning) setOpen(false); };
  return (
    <>
      <div className="roulette-bar">
        <span className="rb-title">ROLETA DO RISCO</span>
        <span className="rb-info">Prêmios muito fortes, mas <b>{pct}%</b> de chance de invocar um <b className="rb-boss">CHEFE</b> — e cada prêmio deixa as próximas ondas mais fortes</span>
        <Btn color={spun ? 'blue' : 'red'} small disabled={!spun && (taken || poor)} onClick={() => setOpen(true)}>
          {spun ? 'VER RESULTADO' : taken ? `${hud.gambler.toUpperCase()} JÁ APOSTOU` : poor ? <>PRECISA DE <Bones n={cost} /></> : <>APOSTAR <Bones n={cost} /></>}
        </Btn>
      </div>
      {open && (
        <div className="roulette-back" onClick={e => { if (e.target === e.currentTarget) close(); }}>
          <div className="frame roulette">
            <div className="go-title win">ROLETA DO RISCO</div>
            <Wheel hud={hud} rot={rot} spinning={spinning} />
            {phase === 'done' && res ? (
              <div className={'wheel-result ' + (res.boss ? 'bad' : 'good')}>
                {resImg && <img className={res.boss ? 'wr-img boss' : 'wr-img'} src={resImg} alt="" />}
                <div className="wr-text">
                  <b>{res.boss ? (gamble.summoned ? `CHEFE! ${gamble.bossName} vem na próxima onda!` : 'CHEFE! (um chefe extra já foi invocado para esta onda)') : res.name}</b>
                  <span>{res.boss ? `Consolação: ${gamble.consolation}` : gamble.extra || res.desc}</span>
                  {gamble.heat && <span className="wr-heat">Os gatos sentiram o cheiro da sua sorte: as próximas ondas ficaram mais fortes!</span>}
                </div>
              </div>
            ) : (
              <div className="wheel-legend">
                {legend.map(([s, i]) => {
                  const src = prizeImage(s, i, hud);
                  return (
                    <div key={s.id} className="wl-row" style={{ '--c': s.color }}>
                      {src ? <img src={src} alt="" className={s.boss ? 'boss' : ''} /> : <i />}
                      <span className="wl-name">{s.name}</span>
                      <span className="wl-desc">{s.boss ? `${pct}% • ganha uma carta de consolação` : `${s.weight}% • ${s.desc}`}</span>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="go-buttons">
              {!spun && phase !== 'done' && <Btn color="red" disabled={taken || poor || phase !== 'idle'} onClick={spin}>{taken && phase === 'idle' ? `${hud.gambler.toUpperCase()} JÁ APOSTOU` : phase === 'idle' ? <>GIRAR <Bones n={cost} /></> : 'GIRANDO...'}</Btn>}
              <Btn color="blue" disabled={spinning} onClick={close}>{phase === 'done' ? 'OK' : 'VOLTAR ÀS CARTAS'}</Btn>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Pause({ engine }) {
  const paused = useStore(ui, s => s.paused);
  const mode = useStore(ui, s => s.mode);
  const settings = useStore(profile, p => p.settings);
  if (!paused) return null;
  const quit = () => { if (mode === 'online') leaveRoom(); ui.set({ paused: false }); engine.quitGame(); };
  return (
    <Frame title={mode === 'online' ? 'MENU (a partida continua!)' : 'PAUSADO'} onClose={() => ui.set({ paused: false })}>
      <div className="pause">
        <Btn onClick={() => ui.set({ paused: false })}>CONTINUAR</Btn>
        <VolumeSliders settings={settings} />
        <FireModePicker value={settings.fireMode} />
        <label className="check"><input type="checkbox" checked={settings.autoAim} onChange={e => setSetting('autoAim', e.target.checked)} /> Mira automática</label>
        <Btn color="red" onClick={quit}>{mode === 'online' ? 'SAIR DA SALA' : 'ABANDONAR PARTIDA'}</Btn>
      </div>
    </Frame>
  );
}

export function FireModePicker({ value }) {
  return (
    <div className="fire-modes">
      <b>Modo de tiro (tecla F)</b>
      {FIRE_MODES.map(m => (
        <label key={m} className="check"><input type="radio" name="firemode" checked={(value || 'manual') === m} onChange={() => setSetting('fireMode', m)} /> {FIRE_LABEL[m]}</label>
      ))}
    </div>
  );
}

export function VolumeSliders({ settings }) {
  return (
    <div className="sliders">
      {[['master', 'Volume geral'], ['music', 'Música'], ['sfx', 'Efeitos']].map(([k, l]) => (
        <label key={k}>{l}<input type="range" min="0" max="1" step="0.05" value={settings[k]} onChange={e => setSetting(k, +e.target.value)} /><span>{Math.round(settings[k] * 100)}%</span></label>
      ))}
    </div>
  );
}

function Victory({ engine }) {
  const v = useStore(ui, s => s.victory);
  const mode = useStore(ui, s => s.mode);
  if (!v) return null;
  const online = mode === 'online' && v.voters > 1;
  return (
    <div className="modal-back">
      <div className="frame modal gameover victory">
        <div className="go-title win">VITÓRIA!</div>
        <div className="go-sub">Vocês sobreviveram a {v.wave} ondas e salvaram o bairro dos gatos!</div>
        <div className="go-sub">Voltar ao lobby agora garante <b style={{ color: '#ffd040' }}>+300 ossinhos de bônus</b>. No modo sem fim as ondas continuam ficando mais difíceis.</div>
        {online && <div className="go-votes">Votos: <b>{v.c}</b> continuar • <b>{v.l}</b> lobby (de {v.voters}) — empate continua</div>}
        <div className="go-buttons">
          <Btn color="green" disabled={!!v.mine} onClick={() => engine.voteVictory('lobby')}>{v.mine === 'lobby' ? 'AGUARDANDO...' : 'VOLTAR AO LOBBY'}</Btn>
          <Btn color="blue" disabled={!!v.mine} onClick={() => engine.voteVictory('continue')}>{v.mine === 'continue' ? 'AGUARDANDO...' : 'CONTINUAR (MODO SEM FIM)'}</Btn>
        </div>
      </div>
    </div>
  );
}

// títulos da tela final por modo
function goTitle(s) {
  if (s.catBoss) return s.bossWon ? 'O CHEFÃO ESMAGOU A MATILHA!' : 'OS CACHORROS RESISTIRAM!';
  if (s.mode === 'catboss') return s.won ? 'VITÓRIA DA MATILHA!' : 'O GATO CHEFÃO VENCEU!';
  if (s.king) return s.kingWon ? 'O REI VENCEU!' : 'O REI CAIU!';
  if (s.mode === 'race') return 'FIM DA CORRIDA!';
  if (s.won) return 'VITÓRIA!';
  if (s.endless) return 'FIM DO MODO SEM FIM';
  if (s.mode === 'defense' && s.house === 0) return 'A CASINHA CAIU!';
  return 'FIM DE JOGO';
}
function goSub(s) {
  if (s.catBoss) return s.bossWon ? `Você caçou e derrubou todos os cachorros na rodada ${s.wave}!` : `Os cachorros sobreviveram às ${s.wave} rodadas contra você.`;
  if (s.mode === 'catboss') return s.won ? `Vocês sobreviveram às ${s.wave} rodadas contra o Gato Chefão!` : `O Gato Chefão derrubou toda a matilha na rodada ${s.wave}!`;
  if (s.king) return s.kingWon ? `Seus gatos derrubaram todos os cachorros na rodada ${s.wave}!` : `Os cachorros aguentaram as ${s.wave} rodadas.`;
  if (s.mode === 'race') return s.race && s.race[0] ? `${s.race[0].name} juntou mais ossinhos!` : 'Tempo esgotado!';
  if (s.won && s.mode === 'bossrush') return 'Vocês derrotaram todos os chefes!';
  if (s.won && s.mode === 'defense') return 'A casinha resistiu a todas as ondas!';
  if (s.won) return 'O bairro está a salvo dos gatos!';
  if (s.endless) return `Vocês venceram e ainda aguentaram até a onda ${s.wave}!`;
  if (s.mode === 'daily') return `Você chegou na onda ${s.wave} no desafio de hoje.`;
  return 'Os gatos venceram... desta vez.';
}
// MVP: quem causou mais dano (desempate: abates, depois revives)
function mvpOf(team) {
  if (!team || team.length < 2) return null;
  return [...team].sort((a, b) => b.dmg - a.dmg || b.kills - a.kills || b.revives - a.revives)[0].id;
}

function GameOver({ engine }) {
  const over = useStore(ui, s => s.over);
  const mode = useStore(ui, s => s.mode);
  if (!over) return null;
  const { summary: s, result: r, team } = over;
  return (
    <div className="modal-back">
      <div className="frame modal gameover">
        <div className={'go-title' + (s.won || s.endless ? ' win' : '')}>{goTitle(s)}</div>
        <div className="go-sub">{goSub(s)}</div>
        {s.mode && s.mode !== 'classic' && <div className="go-mode">{MODE_MAP[s.mode]?.icon} {MODE_MAP[s.mode]?.name}{s.mutators && s.mutators.length ? ` • ${s.mutators.map(m => MUTATOR_MAP[m]?.icon).join(' ')}` : ''}</div>}
        {s.race && (
          <div className="go-race">
            {s.race.map((r, i) => <div key={i} className={r.me ? 'me' : ''}><b>{['🥇', '🥈', '🥉'][i] || `${i + 1}º`}</b> {r.name} <span>🦴 {r.bones}</span></div>)}
          </div>
        )}
        {s.daily && <DailyResult s={s} />}
        <div className="go-grid">
          <div><span>Onda alcançada</span><b>{s.wave}</b></div>
          <div><span>Gatos derrotados</span><b>{s.kills}</b></div>
          <div><span>Pontuação</span><b>{s.score.toLocaleString('pt-BR')}</b></div>
          <div><span>Tempo</span><b>{fmtTime(s.time)}</b></div>
          <div><span>Chefes</span><b>{s.bosses}</b></div>
          <div><span>Nível</span><b>{s.level}</b></div>
        </div>
        {r.newBest && <div className="go-best">NOVO RECORDE DE ONDA!</div>}
        <div className="go-rewards frame-mini">
          <div>Ossinhos coletados <Bones n={r.collected} /></div>
          <div>Bônus de ondas <Bones n={r.waveBonus} /></div>
          {r.coopBonus > 0 && <div>Bônus cooperativo (+25%) <Bones n={r.coopBonus} /></div>}
          {r.victoryBonus > 0 && <div>Bônus de vitória <Bones n={r.victoryBonus} /></div>}
          {r.xp > 0 && <div className="go-xp">+{r.xp} XP de temporada e maestria{r.seasonUp > 0 ? ` • PASSE: +${r.seasonUp} nível!` : ''}{r.masteryUp > 0 ? ` • MAESTRIA +${r.masteryUp}!` : ''}</div>}
          <div className="total">TOTAL <Bones n={r.total} big /></div>
        </div>
        {r.missions.length > 0 && <div className="go-missions">Missões concluídas: {r.missions.join(' • ')} — resgate no Mural de Missões!</div>}
        {team && (
          <div className="go-team">
            {team.map(t => (
              <div key={t.id} className={'team-row' + (mvpOf(team) === t.id ? ' mvp' : '')}>
                {mvpOf(team) === t.id && <span className="mvp-tag">⭐ MVP</span>}<Portrait id={t.dogId} size={30} /><b>{t.name}</b><span>{t.kills} abates</span><span>{t.dmg.toLocaleString('pt-BR')} dano</span><span>{t.revives} reviveu</span></div>
            ))}
          </div>
        )}
        <div className="go-buttons">
          {mode === 'solo' && <Btn onClick={() => { const l = engine.lastSolo; if (l && l.opts && l.opts.mode === 'daily') engine.startSolo(l.mapId, null, l.opts); else if (l) engine.startSolo(l.mapId, l.eventId, l.opts); else engine.startSolo(s.mapId, s.eventId); }}>JOGAR DE NOVO</Btn>}
          <Btn color="blue" onClick={() => engine.startHub()}>{mode === 'online' ? 'VOLTAR AO LOBBY DA SALA' : 'VOLTAR AO LOBBY'}</Btn>
        </div>
      </div>
    </div>
  );
}

export { frameURL };

function AdminHudPanel({ engine, hud }) {
  const cmd = (c, arg) => engine?.adminCmd(c, arg);
  return (
    <div className="admin-hud-panel frame" onMouseDown={e => e.stopPropagation()}>
      <div className="frame-title">
        <span>👑 PODERES ADMIN (F2)</span>
        <button className="x" onClick={() => ui.set({ adminHud: false })}>✕</button>
      </div>
      <div className="admin-hud-body">
        <div className="admin-hud-row">
          <Btn small color={hud.godMode ? 'gold' : 'gray'} onClick={() => cmd('god')}>
            {hud.godMode ? '★ MODO DEUS: ON' : 'MODO DEUS: OFF'}
          </Btn>
          <Btn small color={hud.superDmg ? 'gold' : 'gray'} onClick={() => cmd('superDmg')}>
            {hud.superDmg ? '★ DANO 12X: ON' : 'DANO 12X: OFF'}
          </Btn>
          <Btn small color={hud.noCd ? 'gold' : 'gray'} onClick={() => cmd('noCd')}>
            {hud.noCd ? '★ SEM RECARGA: ON' : 'SEM RECARGA: OFF'}
          </Btn>
        </div>
        <div className="admin-hud-row">
          <Btn small color="green" onClick={() => cmd('heal')}>CURAR / REVIVER</Btn>
          <Btn small color="blue" onClick={() => cmd('evolve')}>★ EVOLUIR ARMA</Btn>
          <Btn small color="blue" onClick={() => cmd('card')}>+1 CARTA</Btn>
        </div>
        <div className="admin-hud-row">
          <Btn small color="red" onClick={() => cmd('nuke')}>EXTERMINAR TELA</Btn>
          <Btn small color="gold" onClick={() => cmd('skipWave')}>PRÓX. ONDA (+1)</Btn>
          <Btn small color="gold" onClick={() => cmd('jump5')}>AVANÇAR +5 ONDAS</Btn>
        </div>
        <div className="admin-hud-selects">
          <select value={hud.weaponId} onChange={e => cmd('setWeapon', e.target.value)} title="Trocar arma em tempo real">
            {WEAPONS.map(w => <option key={w.id} value={w.id}>Arma: {w.name} ★5</option>)}
          </select>
          <select value={hud.dogId} onChange={e => cmd('setDog', e.target.value)} title="Trocar cachorro em tempo real">
            {DOGS.map(d => <option key={d.id} value={d.id}>Cão: {d.name}</option>)}
          </select>
        </div>
        <div className="admin-hud-row">
          <Btn small color="red" onClick={() => cmd('spawnBoss', 'rei_maine')}>+ REI MAINE</Btn>
          <Btn small color="red" onClick={() => cmd('spawnBoss', 'tanque_felino')}>+ TANQUE</Btn>
          <Btn small color="red" onClick={() => cmd('spawnBoss', 'rainha')}>+ RAINHA</Btn>
        </div>
      </div>
    </div>
  );
}
