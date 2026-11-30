// Rede do multiplayer cooperativo com dois transportes:
//  - 'ws'  : servidor Node próprio (WebSocket) — simulação roda no servidor.
//  - 'p2p' : quando hospedado sem servidor (ex.: Vercel) — conexão direta entre navegadores (WebRTC/PeerJS);
//            o navegador do anfitrião roda o MESMO hub/simulação do servidor (shared/net/hub.js).
// O resto do jogo só usa send()/on() e não sabe qual transporte está ativo.
import { createStore, toast } from '../state/store.js';
import { profile, loadout } from '../state/profile.js';

export const netState = createStore({ status: 'offline', id: null, room: null, error: null, ping: 0, mode: null, host: false });

let mode = null;           // 'ws' | 'p2p'
let ws = null;
let pingTimer = null;
let reconnectTimer = null;
let transportSend = null;  // função que envia uma mensagem (objeto) ao "servidor"
const listeners = new Map();

// P2P
let peer = null, conn = null, hub = null, hostClients = [];
const PEER_PREFIX = 'dogwars-v1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function on(type, fn) {
  if (!listeners.has(type)) listeners.set(type, new Set());
  listeners.get(type).add(fn);
  return () => listeners.get(type).delete(fn);
}
function emit(type, msg) { const s = listeners.get(type); if (s) for (const fn of s) fn(msg); }

export async function detectMode() {
  const q = new URLSearchParams(location.search).get('net');
  if (q === 'p2p' || q === 'ws') { mode = q; netState.set({ mode }); return mode; }
  try {
    const r = await fetch('/api/health', { cache: 'no-store' });
    if (r.ok && (r.headers.get('content-type') || '').includes('application/json')) {
      const j = await r.json();
      mode = j.ws === false ? 'p2p' : 'ws';
    } else {
      mode = 'p2p';
    }
  } catch { mode = 'p2p'; }
  netState.set({ mode });
  return mode;
}
export const netMode = () => mode;

// ------------------------------------------------------------ mensagens recebidas (comum)
function onMessage(msg) {
  switch (msg.t) {
    case 'welcome': netState.set({ id: msg.id }); break;
    case 'pong': { const ms = Math.round(performance.now() - msg.ts); netState.set({ ping: ms }); send({ t: 'rtt', ms }); break; }
    case 'room': netState.set({ room: msg }); break;
    case 'left': netState.set({ room: null }); break;
    case 'error': netState.set({ error: msg.msg }); toast(msg.msg, '#ff6060'); break;
    default: break;
  }
  emit(msg.t, msg);
}
function onMessageStr(s) { let m; try { m = JSON.parse(s); } catch { return; } onMessage(m); }

function startPing() {
  clearInterval(pingTimer);
  pingTimer = setInterval(() => send({ t: 'ping', ts: performance.now() }), 2000);
}

export function send(msg) { if (transportSend) transportSend(msg); }
export const isOnline = () => netState.get().status === 'online';

// ------------------------------------------------------------ conexão
export function connect() {
  if (mode === 'p2p') { netState.set({ status: 'online', error: null }); return; }
  if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
  clearTimeout(reconnectTimer);
  netState.set({ status: 'connecting', error: null });
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  try { ws = new WebSocket(`${proto}://${location.host}/ws`); }
  catch { netState.set({ status: 'offline', error: 'Não foi possível conectar ao servidor.' }); return; }
  ws.onopen = () => {
    netState.set({ status: 'online' });
    transportSend = m => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
    const p = profile.get();
    send({ t: 'hello', name: p.name || 'Cão', profileId: p.id });
    startPing();
  };
  ws.onmessage = ev => onMessageStr(ev.data);
  ws.onclose = () => {
    clearInterval(pingTimer);
    transportSend = null;
    const hadRoom = !!netState.get().room;
    netState.set({ status: 'offline', room: null });
    emit('disconnect', {});
    if (hadRoom) { toast('Conexão perdida. Tentando reconectar...', '#ff8040'); reconnectTimer = setTimeout(connect, 1500); }
  };
  ws.onerror = () => netState.set({ error: 'Servidor multiplayer indisponível.' });
}

// ------------------------------------------------------------ P2P (WebRTC)
async function loadPeer() { const m = await import('peerjs'); return m.Peer || m.default; }
const randomCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');

function closeP2P() {
  try { if (conn) conn.close(); } catch { /* */ }
  try { if (peer) peer.destroy(); } catch { /* */ }
  conn = null; peer = null; hub = null; hostClients = [];
  clearInterval(pingTimer);
  transportSend = null;
}

async function p2pHost(tries = 0) {
  closeP2P();
  netState.set({ status: 'connecting', error: null });
  const Peer = await loadPeer();
  const code = randomCode();
  peer = new Peer(PEER_PREFIX + code, { debug: 0 });
  peer.on('error', e => {
    if (e.type === 'unavailable-id' && tries < 4) { p2pHost(tries + 1); return; }
    netState.set({ status: 'online', error: 'Falha na conexão P2P: ' + (e.type || e.message) });
    toast('Não foi possível abrir a sala (' + (e.type || 'erro') + ').', '#ff6060');
  });
  peer.on('open', async () => {
    hub = await import('../../../shared/net/hub.js');
    const p = profile.get();
    // o próprio anfitrião é um "cliente" local do hub
    const me = { id: hub.newClientId(), ws: { readyState: 1, send: s => queueMicrotask(() => onMessageStr(s)) }, room: null, name: p.name, profileId: p.id };
    transportSend = m => hub.handleMessage(me, m);
    netState.set({ status: 'online', host: true });
    send({ t: 'hello', name: p.name || 'Cão', profileId: p.id });
    send({ t: 'create', code, loadout: loadout() });
    startPing();
  });
  peer.on('connection', c => {
    c.on('open', () => {
      const client = { id: hub.newClientId(), ws: { get readyState() { return c.open ? 1 : 3; }, send: s => { try { c.send(s); } catch { /* */ } } }, room: null };
      hostClients.push(client);
      c.on('data', d => { let m; try { m = typeof d === 'string' ? JSON.parse(d) : d; } catch { return; } try { hub.handleMessage(client, m); } catch (e) { console.error(e); } });
      c.on('close', () => { try { hub.handleClose(client); } catch { /* */ } });
    });
  });
}

async function p2pJoin(code) {
  closeP2P();
  netState.set({ status: 'connecting', error: null });
  const Peer = await loadPeer();
  peer = new Peer({ debug: 0 });
  peer.on('error', e => {
    const msg = e.type === 'peer-unavailable' ? 'Sala não encontrada. Confira o código (o anfitrião precisa estar com o jogo aberto).' : 'Falha na conexão P2P: ' + (e.type || e.message);
    netState.set({ status: 'online', error: msg });
    toast(msg, '#ff6060');
  });
  peer.on('open', () => {
    conn = peer.connect(PEER_PREFIX + code, { reliable: true, serialization: 'raw' });
    conn.on('open', () => {
      transportSend = m => { try { conn.send(JSON.stringify(m)); } catch { /* */ } };
      netState.set({ status: 'online', host: false });
      const p = profile.get();
      send({ t: 'hello', name: p.name || 'Cão', profileId: p.id });
      send({ t: 'join', code, loadout: loadout() });
      startPing();
    });
    conn.on('data', d => onMessageStr(typeof d === 'string' ? d : new TextDecoder().decode(d)));
    conn.on('close', () => {
      const hadRoom = !!netState.get().room;
      netState.set({ room: null });
      transportSend = null;
      clearInterval(pingTimer);
      emit('disconnect', {});
      if (hadRoom) toast('O anfitrião saiu ou a conexão caiu.', '#ff8040');
    });
  });
}

// ------------------------------------------------------------ API usada pela interface
export function createRoom() { if (mode === 'p2p') p2pHost(); else send({ t: 'create', loadout: loadout() }); }
export function joinRoom(code) { if (mode === 'p2p') p2pJoin(code); else send({ t: 'join', code, loadout: loadout() }); }
export function leaveRoom() {
  send({ t: 'leave' });
  netState.set({ room: null, host: false });
  if (mode === 'p2p') setTimeout(closeP2P, 150);
}
export function setReady(r) { send({ t: 'ready', ready: r }); }
export function setRoomMap(mapId, eventId) { send({ t: 'map', mapId, eventId }); }
export function startRoom() { send({ t: 'start' }); }
export function pushLoadout() { if (netState.get().room) send({ t: 'loadout', loadout: loadout(), name: profile.get().name }); }
