import React, { useEffect, useRef, useState } from 'react';
import { ui, useStore, toast } from './state/store.js';
import { profile, syncFromServer, ensureDaily, setName, pendingClaims, isAdmin } from './state/profile.js';
import { loadAtlas } from './game/atlas.js';
import { Engine } from './game/engine.js';
import { initAudio, sfx } from './game/audio.js';
import { Hud } from './ui/Hud.jsx';
import { Menus } from './ui/Menus.jsx';
import { TouchControls } from './ui/TouchControls.jsx';
import { touchStore } from './game/input.js';
import { Bones, Icon, Portrait, WeaponIcon } from './ui/common.jsx';
import { netState, detectMode, cancelReconnect, RECONNECT_WINDOW_MS } from './game/net.js';
import { TitleScreen } from './ui/Title.jsx';
import { Social } from './ui/Social.jsx';
import { DancePicker } from './ui/Dance.jsx';
import { mgState, mgHeart } from './game/minigames.js';
import { DOG_MAP } from '../../shared/data/dogs.js';
import { WEAPON_MAP } from '../../shared/data/weapons.js';
import { frameURL } from './game/atlas.js';

export default function App() {
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const screen = useStore(ui, s => s.screen);
  const menu = useStore(ui, s => s.menu);
  const loadError = useStore(ui, s => s.loadError);
  const isTouch = useStore(touchStore, t => t.detected);

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        await loadAtlas();
        await syncFromServer();
        ensureDaily();
        if (dead) return;
        await detectMode();
        engineRef.current = new Engine(canvasRef.current);
        window.dogwars = engineRef.current; // acesso para depuração pelo console
        window.dogwarsUi = ui;
        engineRef.current.startTitle();
      } catch (e) {
        console.error(e);
        ui.set({ loadError: String(e.message || e) });
      }
    })();
    return () => { dead = true; };
  }, []);

  return (
    <div className="app" onMouseDown={() => initAudio()} onTouchStart={() => initAudio()}>
      <canvas ref={canvasRef} className={`game-canvas ${(screen === 'game' || screen === 'hub') && !isTouch && !menu ? 'nocursor' : ''}`} />
      {screen === 'loading' && <Loading error={loadError} />}
      {screen === 'title' && <TitleScreen engine={engineRef.current} />}
      {screen === 'hub' && <HubOverlay isTouch={isTouch} />}
      {screen === 'hub' && <StagePanel />}
      {screen === 'game' && <Hud engine={engineRef.current} />}
      <TouchControls engine={engineRef.current} />
      {(screen === 'hub' || screen === 'game') && <Social engine={engineRef.current} />}
      {(screen === 'hub' || screen === 'game') && <Menus engine={engineRef.current} />}
      {(screen === 'hub' || screen === 'game') && <DancePicker engine={engineRef.current} />}
      <ReconnectOverlay />
      <Banner />
      <Toasts />
    </div>
  );
}

function Loading({ error }) {
  return (
    <div className="title-screen">
      <Logo />
      {error ? <div className="err">Erro ao carregar: {error}</div> : <div className="loading">CARREGANDO<span className="dots">...</span></div>}
    </div>
  );
}

function Logo() {
  return (
    <div className="logo">
      <div className="logo-main">DOG WARS</div>
      <div className="logo-sub">A REVOLTA DOS GATOS</div>
    </div>
  );
}

function NameScreen({ onDone }) {
  const [name, setNm] = useState('');
  const go = () => { initAudio(); sfx('bark'); setName(name.trim() || 'Salsicha'); onDone(); };
  return (
    <div className="title-screen">
      <Logo />
      <div className="intro frame">
        <img src={frameURL('dachshund', 'run', 0, 200)} alt="" className="intro-dog" />
        <p>O mundo dos cachorros está sendo invadido por um exército de gatos organizados em facções!</p>
        <p>Você começa como um <b>Dachshund</b> — baixinho, comprido e muito corajoso. Sobreviva às ondas, derrote os chefes, desbloqueie novas raças e armas absurdas e acabe com a revolta felina.</p>
        <label>Como você quer ser chamado?</label>
        <input autoFocus value={name} maxLength={14} placeholder="Seu nome" onChange={e => setNm(e.target.value)} onKeyDown={e => e.key === 'Enter' && go()} />
        <button className="btn btn-gold big" onClick={go}>COMEÇAR A AVENTURA</button>
      </div>
    </div>
  );
}

const TOP = [
  ['kennel', 'Cachorros', 'paw'], ['arsenal', 'Armas', 'sword'], ['upgrades', 'Melhorias', 'star'], ['shop', 'Loja', 'coin'],
  ['missions', 'Missões', 'scroll'], ['stats', 'Estatísticas', 'trophy'], ['multiplayer', 'Multiplayer', 'globe'],
  ['events', 'Eventos', 'clover'], ['season', 'Passe', 'star'], ['clans', 'Matilhas', 'paw'], ['customize', 'Salão', 'hat'], ['settings', 'Config.', 'gear'],
];

function HubOverlay({ isTouch }) {
  const p = useStore(profile);
  const prompt = useStore(ui, s => s.prompt);
  const menu = useStore(ui, s => s.menu);
  const room = useStore(netState, s => s.room);
  const claims = pendingClaims();
  void p;
  return (
    <>
      <div className="topbar">
        <div className="tb-logo">DOG WARS</div>
        <div className="tb-player">
          <Portrait id={p.dog} size={40} />
          <div><b>{p.name}</b>{isAdmin(p) && <span className="admin-tag">👑 ADMIN</span>}<div className="tb-sub">{DOG_MAP[p.dog].name} • <WeaponIcon id={p.weapon} size={18} /> {WEAPON_MAP[p.weapon].name}</div></div>
        </div>
        <Bones n={p.bones} big />
        <div className="tb-buttons">
          {TOP.map(([id, label, icon]) => (
            <button key={id} className={`tb-btn ${menu === id ? 'on' : ''}`} onClick={() => { sfx('click'); ui.set({ menu: id }); }} title={label}>
              <Icon name={icon} size={22} /><span>{label}</span>
              {id === 'missions' && claims > 0 && <i className="badge">{claims}</i>}
              {id === 'multiplayer' && room && <i className="badge green">{room.players.length}</i>}
            </button>
          ))}
          {isAdmin(p) && (
            <button className={`tb-btn admin-tb-btn ${menu === 'admin' ? 'on' : ''}`} onClick={() => { sfx('click'); ui.set({ menu: 'admin' }); }} title="Painel Admin">
              <span style={{ fontSize: 18, lineHeight: 1 }}>👑</span><span>Admin</span>
            </button>
          )}
        </div>
        <button className="btn btn-gold play-btn" onClick={() => { sfx('click'); ui.set({ menu: 'play' }); }}>JOGAR</button>
      </div>
      {room && !menu && (
        <div className="room-mini frame-mini" onClick={() => ui.set({ menu: 'multiplayer' })}>
          <b>SALA {room.code}</b> — {room.players.length} jogador(es) • toque/clique para abrir a sala
        </div>
      )}
      {prompt && !menu && (
        <button type="button" className="prompt prompt-btn" onClick={() => { sfx('click'); ui.set({ menu: prompt.id }); }}>
          {isTouch ? <>Toque para entrar: <b>{prompt.name}</b></> : <>Pressione <b>E</b> (ou clique) para entrar: <b>{prompt.name}</b></>}
        </button>
      )}
      {!menu && !isTouch && <div className="hub-hint">Ande com <b>WASD</b>, entre nas lojas com <b>E</b>, converse com <b>Enter</b> e <b>clique num jogador</b> para chamá-lo para a party!</div>}
    </>
  );
}

function Banner() {
  const b = useStore(ui, s => s.banner);
  if (!b) return null;
  return (
    <div className="banner" key={b.id}>
      <div className="banner-title" style={{ color: b.color }}>{b.title}</div>
      {b.sub && <div className="banner-sub">{b.sub}</div>}
    </div>
  );
}

function Toasts() {
  const t = useStore(ui, s => s.toasts);
  return <div className="toasts">{t.map(x => <div key={x.id} className="toast" style={{ borderColor: x.color, color: x.color }}>{x.text}</div>)}</div>;
}

export { toast };

// concurso da pista de dança: perto da pista, dá para mandar corações para quem está dançando
function StagePanel() {
  const dancers = useStore(mgState, s => s.stageDancers);
  const hearts = useStore(mgState, s => s.hearts);
  if (!dancers || !dancers.length) return null;
  return (
    <div className="stage-panel">
      <b>💃 PISTA DE DANÇA</b> <span>Mande um coração para quem dança melhor!</span>
      <div>{dancers.map(d => <button key={d.id} onClick={() => { mgHeart(d.id); sfx('click'); }}>❤ {d.name} <i>{(hearts || {})[d.id] || 0}</i></button>)}</div>
    </div>
  );
}

// queda de conexão: tenta voltar sozinho e mostra quanto tempo a vaga ainda fica guardada
function ReconnectOverlay() {
  const rc = useStore(netState, s => s.reconnecting);
  const [, tick] = useState(0);
  useEffect(() => { if (!rc) return; const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, [rc]);
  if (!rc) return null;
  const left = Math.max(0, Math.ceil((RECONNECT_WINDOW_MS - (Date.now() - rc.since)) / 1000));
  return (
    <div className="reconnect-overlay">
      <div className="frame reconnect-box">
        <div className="rc-spin">📶</div>
        <b>CONEXÃO CAIU — RECONECTANDO...</b>
        <span>Tentativa {rc.attempt} • sala {rc.code}</span>
        <span>Sua vaga e seu cachorro ficam guardados na partida por mais <b>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b>. Não feche o jogo!</span>
        <span className="note">Dica: se estiver no 4G, tente o Wi-Fi.</span>
        <button className="btn btn-gray small" onClick={() => cancelReconnect()}>DESISTIR E VOLTAR AO LOBBY</button>
      </div>
    </div>
  );
}
