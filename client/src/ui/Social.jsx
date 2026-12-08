// Social: chat (lobby e partida), jogadores online na praça, cartão do jogador e convites de party.
import React, { useEffect, useRef, useState } from 'react';
import { ui, useStore } from '../state/store.js';
import { chatStore } from '../state/chat.js';
import { plazaState, invitePlayer, acceptInvite, declineInvite } from '../game/plaza.js';
import { netState } from '../game/net.js';
import { DOG_MAP } from '../../../shared/data/dogs.js';
import { Btn, Portrait } from './common.jsx';
import { sfx } from '../game/audio.js';
import { touchStore } from '../game/input.js';

export function Social({ engine }) {
  const screen = useStore(ui, s => s.screen);
  return (
    <>
      <ChatBox engine={engine} />
      {screen === 'hub' && <OnlinePanel />}
      <PlayerCard />
      <Invites />
    </>
  );
}

// ------------------------------------------------------------ CHAT
const SHOW_MS = 12000;
function ChatBox({ engine }) {
  const open = useStore(ui, s => !!s.chatOpen);
  const screen = useStore(ui, s => s.screen);
  const log = useStore(chatStore, s => s.log);
  const isTouch = useStore(touchStore, t => !!t.shown);
  // cartas, roleta, pausa e fim de jogo cobrem a tela: o chat sai da frente (a não ser que esteja digitando)
  const covered = useStore(ui, s => !!(s.cards || s.paused || s.over || s.victory));
  const [text, setText] = useState('');
  const [, tick] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  // re-renderiza de tempos em tempos para as mensagens antigas sumirem
  useEffect(() => { const iv = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(iv); }, []);
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 0); }, [open]);
  useEffect(() => { if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; }, [log.length, open]);
  const now = Date.now();
  // no celular as mensagens que aparecem sozinhas ficam em 3 (não cobrem os controles)
  const visible = open ? log.slice(-14) : log.filter(m => now - m.at < SHOW_MS).slice(isTouch ? -3 : -5);
  const close = () => { ui.set({ chatOpen: false }); setText(''); inputRef.current?.blur(); };
  const submit = () => {
    const t = text.trim();
    if (t) { engine?.sendChat(t); sfx('click'); }
    close();
  };
  const hint = screen === 'game' ? 'party' : 'lobby';
  if (covered && !open) return null;
  return (
    <div className={`chat ${open ? 'open' : ''} ${isTouch ? 'touch' : ''} ${screen === 'game' ? 'in-game' : ''}`}>
      {visible.length > 0 && (
        <div className="chat-log" ref={listRef}>
          {visible.map(m => (
            <div key={m.id} className={`chat-line ${m.scope} ${m.mine ? 'mine' : ''}`} style={{ opacity: open ? 1 : Math.max(0.25, Math.min(1, (SHOW_MS - (now - m.at)) / 3000)) }}>
              <span className="chat-tag">{m.scope === 'party' ? '[PARTY]' : m.scope === 'local' ? '[VOCÊ]' : '[LOBBY]'}</span>
              <b>{m.name}:</b> {m.text}
            </div>
          ))}
        </div>
      )}
      {open ? (
        <div className="chat-input">
          <input ref={inputRef} value={text} maxLength={100} placeholder={`Mensagem para o ${hint}...`} enterKeyHint="send" autoComplete="off"
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') submit(); else if (e.key === 'Escape') close(); }}
            onBlur={() => { if (!text.trim()) setTimeout(() => { if (document.activeElement !== inputRef.current) ui.set({ chatOpen: false }); }, 150); }} />
          <button className="chat-send" onMouseDown={e => e.preventDefault()} onClick={submit}>ENVIAR</button>
          {isTouch && <button className="chat-close" onMouseDown={e => e.preventDefault()} onClick={close} aria-label="Fechar chat">✕</button>}
        </div>
      ) : (
        <button className="chat-open" onClick={() => { sfx('click'); ui.set({ chatOpen: true }); }}>💬 {isTouch ? 'CHAT' : 'CHAT (Enter)'}</button>
      )}
    </div>
  );
}

// ------------------------------------------------------------ JOGADORES ONLINE NA PRAÇA
function statusOf(p, room) {
  if (room && p.room === room.code) return { txt: 'na sua party', c: '#60ff90' };
  if (p.st === 'game') return { txt: 'em partida', c: '#ffb040' };
  if (p.room) return { txt: 'numa party', c: '#80d0ff' };
  return { txt: 'no lobby', c: '#b8a8cc' };
}

function OnlinePanel() {
  const pz = useStore(plazaState);
  const room = useStore(netState, s => s.room);
  const [open, setOpen] = useState(true);
  const others = pz.players.filter(p => p.id !== pz.myId);
  return (
    <div className="online-panel frame-mini">
      <button className="op-head" onClick={() => { sfx('click'); setOpen(!open); }}>
        <span className={`dot ${pz.status === 'on' ? 'on' : pz.status === 'connecting' ? 'wait' : ''}`} />
        {pz.status === 'on' ? `ONLINE: ${others.length + 1}` : pz.status === 'connecting' ? 'CONECTANDO...' : 'OFFLINE'}
        <span className="op-arrow">{open ? '▾' : '▸'}</span>
      </button>
      {open && pz.status === 'on' && (
        <div className="op-list">
          {others.length === 0 && <div className="op-empty">Ninguém mais na praça agora. Chame um amigo!</div>}
          {others.map(p => {
            const s = statusOf(p, room);
            return (
              <div key={p.id} className="op-row" onClick={() => { sfx('click'); ui.set({ playerCard: p.id }); }} title="Clique para ver / convidar">
                <Portrait id={p.look?.dogId || 'dachshund'} size={30} />
                <div className="op-info"><b>{p.name}</b><span style={{ color: s.c }}>{s.txt}</span></div>
                <span className="op-inv">+</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------ CARTÃO DO JOGADOR (clicou nele)
function PlayerCard() {
  const id = useStore(ui, s => s.playerCard);
  const pz = useStore(plazaState);
  const room = useStore(netState, s => s.room);
  const [busy, setBusy] = useState(false);
  if (!id) return null;
  const p = pz.players.find(q => q.id === id);
  const close = () => ui.set({ playerCard: null });
  if (!p) { setTimeout(close, 0); return null; }
  const s = statusOf(p, room);
  const same = room && p.room === room.code;
  const dog = DOG_MAP[p.look?.dogId] || DOG_MAP.dachshund;
  return (
    <div className="pcard-back" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="pcard frame">
        <button className="x" onClick={close}>✕</button>
        <Portrait id={dog.id} size={84} />
        <div className="pcard-info">
          <b>{p.name}</b>
          <div>{dog.name}</div>
          <div style={{ color: s.c }}>● {s.txt}</div>
        </div>
        <div className="pcard-btns">
          <Btn color="green" disabled={busy || same || p.st === 'game' || (room && room.state === 'game')}
            onClick={async () => { setBusy(true); await invitePlayer(p.id); setBusy(false); close(); }}>
            {same ? 'JÁ ESTÁ NA PARTY' : p.st === 'game' ? 'ESTÁ EM PARTIDA' : busy ? 'CONVIDANDO...' : 'CONVIDAR PARA A PARTY'}
          </Btn>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------ CONVITES RECEBIDOS
const NONE = [];
function Invites() {
  const invites = useStore(ui, s => s.invites || NONE);
  const screen = useStore(ui, s => s.screen);
  // convites expiram em 40 s
  useEffect(() => {
    if (!invites.length) return undefined;
    const iv = setInterval(() => {
      const cur = ui.get().invites || [];
      const keep = cur.filter(i => Date.now() - i.at < 40000);
      if (keep.length !== cur.length) ui.set({ invites: keep });
    }, 1000);
    return () => clearInterval(iv);
  }, [invites.length]);
  if (!invites.length) return null;
  return (
    <div className="invites">
      {invites.map(inv => (
        <div key={inv.from + inv.at} className="invite frame-mini">
          <Portrait id={inv.look?.dogId || 'dachshund'} size={44} />
          <div className="inv-text"><b>{inv.name}</b> te convidou para a party!
            {screen === 'game' && <div className="note">Aceitar tira você da partida atual.</div>}
          </div>
          <div className="inv-btns">
            <Btn small color="green" onClick={() => { if (screen === 'game') { engineQuit(); } acceptInvite(inv); }}>ACEITAR</Btn>
            <Btn small color="red" onClick={() => declineInvite(inv)}>RECUSAR</Btn>
          </div>
        </div>
      ))}
    </div>
  );
}

function engineQuit() { if (window.dogwars) window.dogwars.quitGame(); }
