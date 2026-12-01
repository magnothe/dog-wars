// Praça online do lado do cliente: quem está com o jogo aberto aparece na Vila Canina,
// dá para conversar no chat e convidar qualquer um para a party com um clique.
//  - modo 'ws' : a praça roda no servidor Node (mesma conexão WebSocket das salas).
//  - modo 'p2p': o primeiro navegador a pegar o ID fixo da praça no PeerJS vira o "líder" e repassa
//                as mensagens; se ele sair, os outros disputam o ID de novo (o primeiro que conseguir assume).
import { createStore, toast, ui } from '../state/store.js';
import { profile, loadout } from '../state/profile.js';
import { netState, netMode, send as netSend, on as netOn, connect as netConnect, createRoom, joinRoom, leaveRoom } from './net.js';
import { Plaza } from '../../../shared/net/plaza.js';
import { sfx } from './audio.js';
import { mgOnMsg, mgBind } from './minigames.js';

export const plazaState = createStore({ status: 'off', myId: null, players: [], leader: false });
// posições ficam fora do store (mudam várias vezes por segundo e não precisam re-renderizar a interface)
export const plazaPos = new Map(); // id -> { x, y, f, m, t }

const PLAZA_PREFIX = 'dogwars-v1-plaza-';
const MAX_SHARD = 4;
const handlers = new Map();
export function onPlaza(type, fn) {
  if (!handlers.has(type)) handlers.set(type, new Set());
  handlers.get(type).add(fn);
  return () => handlers.get(type).delete(fn);
}
const emit = (type, msg) => { const s = handlers.get(type); if (s) for (const fn of s) { try { fn(msg); } catch (e) { console.error(e); } } };

let started = false;
let status = 'hub';
let transport = null; // função (msg) => void
let retryTimer = null;

export function lookOf() {
  const lo = loadout();
  return { dogId: lo.dogId, skin: lo.skin, hat: lo.hat, collar: lo.collar, weaponId: lo.weaponId, wl: lo.weaponLevel, gc: lo.gold ? 1 : 0 };
}

function joinMsg() {
  const p = profile.get();
  return { t: 'pz_join', name: p.name || 'Cão', pid: p.id, look: lookOf(), st: status, room: netState.get().room?.code || null, x: lastPos.x, y: lastPos.y, f: lastPos.f };
}

function psend(msg) { if (transport) transport(msg); }

// ------------------------------------------------------------ mensagens recebidas
function onMsg(m) {
  switch (m.t) {
    case 'pz_welcome': { plazaState.set({ status: 'on', myId: m.id }); const snd = msg => psend(msg); snd.online = true; mgBind(snd, m.id); break; }
    case 'pz_full': emit('full', m); break;
    case 'pz_roster': {
      const now = performance.now();
      const ids = new Set();
      for (const p of m.players) {
        ids.add(p.id);
        const o = plazaPos.get(p.id);
        if (!o) plazaPos.set(p.id, { x: p.x, y: p.y, f: p.f, m: p.m, d: p.d || 0, t: now });
      }
      for (const id of [...plazaPos.keys()]) if (!ids.has(id)) plazaPos.delete(id);
      plazaState.set({ players: m.players });
      break;
    }
    case 'pz_p': {
      const o = plazaPos.get(m.id) || {};
      Object.assign(o, { x: m.x, y: m.y, f: m.f, m: m.m, d: m.d || 0, t: performance.now() });
      plazaPos.set(m.id, o);
      break;
    }
    case 'pz_chat': emit('chat', m); break;
    case 'pz_ball': case 'pz_mg': mgOnMsg(m); break;
    case 'pz_invite': {
      const inv = ui.get().invites || [];
      if (inv.some(i => i.from === m.from)) break;
      ui.set({ invites: [...inv, { from: m.from, name: m.name, code: m.code, look: m.look, at: Date.now() }].slice(-3) });
      sfx('bark');
      break;
    }
    case 'pz_answer': toast(m.ok ? `${m.name} aceitou o convite! Entrando na sua party...` : `${m.name} recusou o convite.`, m.ok ? '#60ff90' : '#ff8040'); break;
    default: break;
  }
}

function resetLocal() {
  mgBind(null, 'me');
  plazaState.set({ status: 'off', myId: null, players: [], leader: false });
  plazaPos.clear();
  transport = null;
}

// ------------------------------------------------------------ início
export function startPlaza() {
  if (started) { if (plazaState.get().status === 'off') reconnect(1000); return; }
  started = true;
  // mudanças de sala/loadout/nome vão para a praça
  let lastRoom = netState.get().room?.code || null;
  netState.subscribe(() => {
    const code = netState.get().room?.code || null;
    if (code !== lastRoom) { lastRoom = code; psend({ t: 'pz_update', room: code }); }
  });
  let lastLook = JSON.stringify([profile.get().name, lookOf()]);
  profile.subscribe(() => {
    const cur = JSON.stringify([profile.get().name, lookOf()]);
    if (cur !== lastLook) { lastLook = cur; psend({ t: 'pz_update', name: profile.get().name, look: lookOf() }); }
  });
  if (netMode() === 'p2p') { onPlaza('full', () => { shard = Math.min(MAX_SHARD, shard + 1); p2pReset(); p2pStart(); }); p2pStart(); }
  else wsStart();
}

function reconnect(ms) {
  clearTimeout(retryTimer);
  // continua tentando (ex.: servidor gratuito do Render "acordando", ~1 min): mostra CONECTANDO, não OFFLINE
  plazaState.set({ status: 'connecting' });
  retryTimer = setTimeout(() => { if (netMode() === 'p2p') p2pStart(); else netConnect(); }, ms);
}

// ------------------------------------------------------------ modo WebSocket (servidor Node)
function wsStart() {
  for (const t of ['pz_welcome', 'pz_full', 'pz_roster', 'pz_p', 'pz_chat', 'pz_invite', 'pz_answer', 'pz_ball', 'pz_mg']) netOn(t, onMsg);
  const join = () => { transport = netSend; plazaState.set({ status: 'connecting' }); psend(joinMsg()); };
  netOn('welcome', join);
  netOn('disconnect', () => { resetLocal(); reconnect(3000); });
  if (netState.get().status === 'online' && netState.get().id) join();
  else { plazaState.set({ status: 'connecting' }); netConnect(); }
}

// ------------------------------------------------------------ modo P2P (líder eleito pelo ID fixo do PeerJS)
let shard = 0;
let peer = null, conn = null, hub = null, hubClients = [], openTimer = null;
async function loadPeer() { const m = await import('peerjs'); return m.Peer || m.default; }

function p2pReset() {
  clearTimeout(openTimer);
  try { if (conn) conn.close(); } catch { /* */ }
  try { if (peer) peer.destroy(); } catch { /* */ }
  peer = null; conn = null; hub = null; hubClients = [];
  resetLocal();
}

async function p2pStart() {
  p2pReset();
  plazaState.set({ status: 'connecting' });
  const Peer = await loadPeer();
  const myPeer = new Peer(PLAZA_PREFIX + shard, { debug: 0 });
  peer = myPeer;
  myPeer.on('open', () => { if (peer === myPeer) becomeLeader(myPeer); });
  myPeer.on('error', e => {
    if (peer !== myPeer) return;
    if (e.type === 'unavailable-id') { try { myPeer.destroy(); } catch { /* */ } joinLeader(Peer); return; }
    if (hub) return; // erros de conexões individuais com clientes não derrubam a praça
    p2pReset(); reconnect(5000 + Math.random() * 3000);
  });
}

function becomeLeader(myPeer) {
  hub = new Plaza();
  const me = { id: 'L' + Math.random().toString(36).slice(2, 8), ws: { readyState: 1, send: s => queueMicrotask(() => { try { onMsg(JSON.parse(s)); } catch { /* */ } }) } };
  transport = m => hub && hub.handle(me, m);
  plazaState.set({ leader: true });
  psend(joinMsg());
  myPeer.on('connection', c => {
    const client = { id: 'P' + Math.random().toString(36).slice(2, 9), ws: { get readyState() { return c.open ? 1 : 3; }, send: s => { try { c.send(s); } catch { /* */ } } } };
    c.on('open', () => { hubClients.push(client); });
    c.on('data', d => {
      if (!hub) return;
      let m; try { m = JSON.parse(typeof d === 'string' ? d : new TextDecoder().decode(d)); } catch { return; }
      try { hub.handle(client, m); } catch (e) { console.error(e); }
    });
    const bye = () => { if (hub) hub.leave(client); hubClients = hubClients.filter(x => x !== client); };
    c.on('close', bye);
    c.on('error', bye);
  });
  myPeer.on('disconnected', () => { try { myPeer.reconnect(); } catch { /* */ } });
}

function joinLeader(Peer) {
  const myPeer = new Peer({ debug: 0 });
  peer = myPeer;
  myPeer.on('error', e => {
    if (peer !== myPeer) return;
    // líder sumiu: tenta assumir a praça (com atraso aleatório para não brigar com os outros)
    p2pReset();
    reconnect(e.type === 'peer-unavailable' ? 300 + Math.random() * 1200 : 4000 + Math.random() * 3000);
  });
  myPeer.on('open', () => {
    if (peer !== myPeer) return;
    const c = myPeer.connect(PLAZA_PREFIX + shard, { reliable: true, serialization: 'raw' });
    conn = c;
    openTimer = setTimeout(() => { if (conn === c && !c.open) { p2pReset(); reconnect(500 + Math.random() * 1500); } }, 9000);
    c.on('open', () => {
      clearTimeout(openTimer);
      transport = m => { try { c.send(JSON.stringify(m)); } catch { /* */ } };
      psend(joinMsg());
    });
    c.on('data', d => { try { onMsg(JSON.parse(typeof d === 'string' ? d : new TextDecoder().decode(d))); } catch { /* */ } });
    c.on('close', () => {
      if (conn !== c) return;
      p2pReset();
      reconnect(250 + Math.random() * 1500);
    });
  });
}

// ------------------------------------------------------------ API usada pelo jogo e pela interface
const lastPos = { x: 0, y: 0, f: 1, m: 0, d: 0, sent: 0 };
export function plazaSendPos(x, y, f, m, d = 0) {
  x = Math.round(x); y = Math.round(y); d = d || 0;
  const now = performance.now();
  const changed = x !== lastPos.x || y !== lastPos.y || f !== lastPos.f || m !== lastPos.m || d !== lastPos.d;
  if (!changed && now - lastPos.sent < 4000) return;
  if (changed && now - lastPos.sent < 140 && m && d === lastPos.d) return;
  Object.assign(lastPos, { x, y, f, m, d, sent: now });
  psend({ t: 'pz_pos', x, y, f, m, d });
}

export function plazaSetStatus(st) {
  if (st === status) return;
  status = st;
  psend({ t: 'pz_update', st });
}

export const plazaOnline = () => plazaState.get().status === 'on';
export function plazaChat(text) { psend({ t: 'pz_chat', text }); }
export function plazaAnswer(to, ok) { psend({ t: 'pz_answer', to, ok }); }

// Convida um jogador da praça: cria a sala se ainda não houver e manda o código.
export async function invitePlayer(id) {
  const target = plazaState.get().players.find(p => p.id === id);
  if (!target) { toast('Esse jogador saiu da praça.', '#ff8040'); return; }
  let room = netState.get().room;
  if (room && room.state === 'game') { toast('Espere a partida acabar para convidar.', '#ff8040'); return; }
  if (room && target.room === room.code) { toast(`${target.name} já está na sua party!`, '#80d0ff'); return; }
  if (room && room.players.filter(p => p.connected).length >= room.max) { toast('Sua party está cheia (máx. 4).', '#ff8040'); return; }
  if (!room) {
    if (netMode() !== 'p2p' && netState.get().status !== 'online') { toast('Sem conexão com o servidor.', '#ff6060'); return; }
    toast('Criando sua party...', '#80d0ff', 1500);
    createRoom();
    room = await waitFor(() => netState.get().room, 12000);
    if (!room) { toast('Não foi possível criar a party. Tente de novo.', '#ff6060'); return; }
  }
  psend({ t: 'pz_invite', to: id, code: room.code });
  toast(`Convite enviado para ${target.name}!`, '#60ff90');
}

export async function acceptInvite(inv) {
  ui.set({ invites: (ui.get().invites || []).filter(i => i !== inv) });
  const cur = netState.get().room;
  if (cur && cur.code === inv.code) return;
  plazaAnswer(inv.from, true);
  if (cur) { leaveRoom(); await new Promise(r => setTimeout(r, 400)); }
  if (netMode() !== 'p2p' && netState.get().status !== 'online') netConnect();
  joinRoom(inv.code);
  const room = await waitFor(() => netState.get().room, 12000);
  if (room) { toast(`Você entrou na party de ${inv.name}!`, '#60ff90'); ui.set({ menu: 'multiplayer' }); }
}

export function declineInvite(inv) {
  ui.set({ invites: (ui.get().invites || []).filter(i => i !== inv) });
  plazaAnswer(inv.from, false);
}

function waitFor(fn, ms) {
  return new Promise(resolve => {
    const v = fn(); if (v) return resolve(v);
    const t0 = Date.now();
    const iv = setInterval(() => { const x = fn(); if (x || Date.now() - t0 > ms) { clearInterval(iv); resolve(x || null); } }, 100);
  });
}
