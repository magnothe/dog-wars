// Rede do multiplayer cooperativo com dois transportes:
//  - 'ws'  : servidor Node próprio (WebSocket) — simulação roda no servidor.
//  - 'p2p' : quando hospedado sem servidor (ex.: Vercel) — conexão direta entre navegadores (WebRTC/PeerJS);
//            o navegador do anfitrião roda o MESMO hub/simulação do servidor (shared/net/hub.js).
// O resto do jogo só usa send()/on() e não sabe qual transporte está ativo.
import { createStore, toast } from '../state/store.js';
import { profile, loadout } from '../state/profile.js';

// Servidor dedicado (ex.: Render). Com ele configurado, TODOS os links do jogo (Firebase, Vercel...) usam o
// mesmo servidor de partidas por WebSocket: sem P2P, sem TURN, e a queda de um jogador não derruba a sala.
//   VITE_SERVER_URL=https://dog-wars-va.onrender.com
// (Virgínia: a região do Render mais perto do Brasil, ~150-170 ms; o antigo no Oregon dava ~230-250 ms)
const DEFAULT_SERVER = 'https://dog-wars-va.onrender.com';
const isLocal = typeof location !== 'undefined' && /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname);
// em qualquer link publicado (Firebase, Vercel, Render) todos usam o MESMO servidor; rodando local, usa o servidor local
const SERVER_URL = String(((import.meta && import.meta.env) || {}).VITE_SERVER_URL || (isLocal ? '' : DEFAULT_SERVER)).trim().replace(/\/+$/, '');
export const dedicatedServer = () => SERVER_URL;

export const netState = createStore({ status: 'offline', id: null, room: null, error: null, ping: 0, mode: null, host: false, reconnecting: null });

let mode = null;           // 'ws' | 'p2p'
let ws = null;
let pingTimer = null;
let reconnectTimer = null;
let transportSend = null;  // função que envia uma mensagem (objeto) ao "servidor"
const listeners = new Map();

// P2P
let peer = null, conn = null, hub = null, hostClients = [];

// ------------------------------------------------------------ servidores ICE (atravessar NAT de celular/4G)
// STUN acha o endereço público; TURN retransmite quando a conexão direta é impossível (comum no 4G).
// Para máxima confiabilidade, configure um TURN próprio (ex.: Metered, grátis até 50 GB/mês):
//   VITE_METERED_APP=seuapp VITE_METERED_KEY=suachave   (busca credenciais automaticamente)
//   ou VITE_TURN_URLS=turn:host:3478,turns:host:443?transport=tcp VITE_TURN_USER=... VITE_TURN_PASS=...
const ENV = (import.meta && import.meta.env) || {};
let iceCache = null;
async function iceServers() {
  if (iceCache) return iceCache;
  const list = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
  ];
  if (ENV.VITE_METERED_APP && ENV.VITE_METERED_KEY) {
    try {
      // no máximo 4s: se o Metered estiver lento, segue com os servidores de reserva
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const to = ctl ? setTimeout(() => ctl.abort(), 4000) : null;
      const r = await fetch(`https://${ENV.VITE_METERED_APP}.metered.live/api/v1/turn/credentials?apiKey=${ENV.VITE_METERED_KEY}`, ctl ? { signal: ctl.signal } : undefined);
      clearTimeout(to);
      if (r.ok) { const arr = await r.json(); if (Array.isArray(arr)) list.push(...arr); }
    } catch (e) { console.warn('[rede] TURN Metered indisponível', e); }
  }
  if (ENV.VITE_TURN_URLS) list.push({ urls: String(ENV.VITE_TURN_URLS).split(',').map(s => s.trim()).filter(Boolean), username: ENV.VITE_TURN_USER || '', credential: ENV.VITE_TURN_PASS || '' });
  // TURNs públicos de reserva (porta 443/TCP passa pela maioria dos firewalls e redes móveis)
  list.push({ urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' });
  list.push({ urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' });
  iceCache = list;
  return list;
}
async function makePeer(id) {
  const Peer = await loadPeer();
  const opts = { debug: 0, config: { iceServers: await iceServers(), sdpSemantics: 'unified-plan' } };
  const pr = id ? new Peer(id, opts) : new Peer(opts);
  // perdeu só o servidor de sinalização (as conexões já abertas continuam): tenta religar
  pr.on('disconnected', () => { try { if (!pr.destroyed) pr.reconnect(); } catch { /* */ } });
  return pr;
}

// ------------------------------------------------------------ reconexão automática
// Enquanto estamos numa sala, uma queda (Wi-Fi/4G, tela bloqueada) tenta voltar sozinha por até 5 minutos.
// O anfitrião guarda a vaga e devolve o jogador no meio da partida.
export const RECONNECT_WINDOW_MS = 5 * 60 * 1000;
let session = null;  // { code, since, attempt, timer }
function setSession(code) { if (code) session = { code, since: 0, attempt: 0, timer: null }; }
function clearSession() { if (session) clearTimeout(session.timer); session = null; netState.set({ reconnecting: null }); }
function scheduleReconnect(reason) {
  if (!session) return;
  if (!session.since) session.since = Date.now();
  if (Date.now() - session.since > RECONNECT_WINDOW_MS) {
    toast('Não foi possível voltar para a sala.', '#ff6060');
    clearSession(); return;
  }
  session.attempt++;
  const delay = Math.min(8000, 800 * session.attempt);
  netState.set({ reconnecting: { since: session.since, attempt: session.attempt, code: session.code, reason } });
  clearTimeout(session.timer);
  session.timer = setTimeout(tryReconnect, delay);
}
function tryReconnect() {
  if (!session) return;
  if (mode === 'p2p') p2pJoin(session.code, true);
  else connect();
}
// voltou para o app (celular desbloqueou): tenta na hora
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && session && netState.get().reconnecting) { clearTimeout(session.timer); tryReconnect(); }
});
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
  if (SERVER_URL) {
    // sempre o mesmo modo para todos (senão amigos ficariam em redes diferentes); a chamada só "acorda" o servidor
    fetch(SERVER_URL + '/api/health', { cache: 'no-store', mode: 'cors' }).catch(() => {});
    mode = 'ws'; netState.set({ mode }); return mode;
  }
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
    case 'room': {
      const wasReconnecting = !!netState.get().reconnecting;
      netState.set({ room: msg, reconnecting: null });
      if (!netState.get().host) { setSession(msg.code); if (session) session.since = 0; }
      if (wasReconnecting) toast('Reconectado! De volta à sala.', '#60ff90');
      break;
    }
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
  const url = SERVER_URL ? SERVER_URL.replace(/^http/, 'ws') + '/ws' : `${proto}://${location.host}/ws`;
  try { ws = new WebSocket(url); }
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
    const hadRoom = !!netState.get().room || !!session;
    netState.set({ status: 'offline', room: null });
    emit('disconnect', {});
    if (hadRoom && session) scheduleReconnect('ws');
    else if (hadRoom) reconnectTimer = setTimeout(connect, 1500);
  };
  ws.onerror = () => netState.set({ error: SERVER_URL ? 'Servidor multiplayer acordando ou indisponível... tentando de novo.' : 'Servidor multiplayer indisponível.' });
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
  const code = randomCode();
  peer = await makePeer(PEER_PREFIX + code);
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

async function p2pJoin(code, rejoin = false, attempt = 0) {
  closeP2P();
  netState.set({ status: 'connecting', error: null });
  if (!rejoin) setSession(code);
  peer = await makePeer();
  const myPeer = peer;
  let opened = false;
  const fail = (msg, retry) => {
    if (opened || myPeer !== peer) return;
    clearTimeout(timer);
    if (rejoin) { scheduleReconnect(msg); return; }
    if (retry && attempt < 2) { toast(`Conexão demorando... tentando de novo (${attempt + 2}/3)`, '#ff9a50'); p2pJoin(code, false, attempt + 1); return; }
    clearSession();
    netState.set({ status: 'online', error: msg });
    toast(msg, '#ff6060', 7000);
  };
  // WebRTC às vezes fica "conectando" para sempre (NAT do 4G): desiste e tenta de novo
  const timer = setTimeout(() => fail('Não foi possível conectar ao anfitrião. Se estiver no 4G, tente o Wi-Fi (ou peça para alguém no PC criar a sala).', true), 15000);
  myPeer.on('error', e => {
    if (e.type === 'peer-unavailable') fail(rejoin ? 'anfitrião fora do ar' : 'Sala não encontrada. Confira o código (o anfitrião precisa estar com o jogo aberto).', false);
    else fail('Falha na conexão: ' + (e.type || e.message), true);
  });
  myPeer.on('open', () => {
    conn = myPeer.connect(PEER_PREFIX + code, { reliable: true, serialization: 'raw' });
    const myConn = conn;
    try {
      myConn.peerConnection && myConn.peerConnection.addEventListener('iceconnectionstatechange', () => {
        const st = myConn.peerConnection.iceConnectionState;
        if (st === 'failed') fail('A rede bloqueou a conexão direta com o anfitrião.', true);
      });
    } catch { /* */ }
    myConn.on('open', () => {
      opened = true; clearTimeout(timer);
      transportSend = m => { try { myConn.send(JSON.stringify(m)); } catch { /* */ } };
      netState.set({ status: 'online', host: false, error: null });
      const p = profile.get();
      // "hello" com o id do perfil: se havia uma vaga guardada, o anfitrião devolve o jogador nela (até no meio da partida)
      send({ t: 'hello', name: p.name || 'Cão', profileId: p.id });
      send({ t: 'join', code, loadout: loadout() });
      startPing();
    });
    myConn.on('data', d => onMessageStr(typeof d === 'string' ? d : new TextDecoder().decode(d)));
    myConn.on('close', () => {
      if (myConn !== conn) return;
      netState.set({ room: null });
      transportSend = null;
      clearInterval(pingTimer);
      emit('disconnect', {});
      if (session) { toast('Conexão com a sala caiu. Reconectando...', '#ff8040'); scheduleReconnect('queda'); }
    });
  });
}

// ------------------------------------------------------------ API usada pela interface
export function createRoom() { if (mode === 'p2p') p2pHost(); else send({ t: 'create', loadout: loadout() }); }
export function joinRoom(code) { code = String(code || '').toUpperCase().trim(); if (mode === 'p2p') p2pJoin(code); else { setSession(code); send({ t: 'join', code, loadout: loadout() }); } }
export function cancelReconnect() { clearSession(); if (mode === 'p2p') closeP2P(); }
export function leaveRoom() {
  clearSession();
  send({ t: 'leave' });
  netState.set({ room: null, host: false });
  if (mode === 'p2p') setTimeout(closeP2P, 150);
}
export function setReady(r) { send({ t: 'ready', ready: r }); }
export function setRoomMap(mapId, eventId, mode, mutators, bossId, bossType) { send({ t: 'map', mapId, eventId, mode, mutators, bossId, bossType }); }
export function setRoomBossType(bossType) { send({ t: 'boss_pick', bossType }); }
export function startRoom() { send({ t: 'start' }); }
export function pushLoadout() { if (netState.get().room) send({ t: 'loadout', loadout: loadout(), name: profile.get().name }); }
