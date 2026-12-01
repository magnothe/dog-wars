// Salas multiplayer: lobby cooperativo + partida com simulação autoritativa.
// Roda no servidor Node (WebSocket) e também no navegador do anfitrião (co-op P2P na Vercel).
import { World } from '../sim/world.js';
import { makeSnapshot } from '../sim/snapshot.js';
import { DOG_MAP } from '../data/dogs.js';
import { WEAPON_MAP } from '../data/weapons.js';
import { HAT_MAP, PERMS, currentEvent } from '../data/meta.js';
import { MAP_MAP } from '../data/maps.js';
import { cleanText } from './social.js';

const hooks = { recordRun: null };
export function setHubHooks(h) { Object.assign(hooks, h); }
const recordRun = r => { if (hooks.recordRun) hooks.recordRun(r); };

export const MAX_PLAYERS = 4;
const TICK = 1 / 30;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rooms = new Map();
let nextClient = 1;

export function newClientId() { return 'c' + (nextClient++).toString(36); }

function makeCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 5; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    if (!rooms.has(c)) return c;
  }
}

function send(ws, msg) {
  if (ws && ws.readyState === 1) ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
}

export function sanitizeLoadout(l = {}) {
  const perm = {};
  for (const p of PERMS) perm[p.id] = Math.max(0, Math.min(p.max, (l.perm && l.perm[p.id]) | 0));
  return {
    dogId: DOG_MAP[l.dogId] ? l.dogId : 'dachshund',
    weaponId: WEAPON_MAP[l.weaponId] ? l.weaponId : 'sausage_launcher',
    weaponLevel: Math.max(1, Math.min(5, l.weaponLevel | 0 || 1)),
    skin: Math.max(0, Math.min(5, l.skin | 0)),
    hat: HAT_MAP[l.hat] ? l.hat : 'none',
    collar: /^#[0-9a-fA-F]{6}$/.test(l.collar || '') ? l.collar : '#e03030',
    perm,
  };
}

class Room {
  constructor(host, code) {
    this.code = code && !rooms.has(code) ? code : makeCode();
    this.hostId = host.id;
    this.players = new Map();
    this.state = 'lobby';
    this.mapId = 'park';
    this.eventId = null;
    this.world = null;
    this.timer = null;
    this.tick = 0;
    this.created = Date.now();
    rooms.set(this.code, this);
  }

  info() {
    return {
      t: 'room', code: this.code, hostId: this.hostId, state: this.state, mapId: this.mapId, eventId: this.eventId, max: MAX_PLAYERS,
      players: [...this.players.values()].map(p => ({
        id: p.id, name: p.name, ready: p.ready, ping: p.ping, connected: p.connected, loadout: p.loadout, hub: p.hub,
      })),
    };
  }

  broadcast(msg, exceptId) {
    const s = JSON.stringify(msg);
    for (const p of this.players.values()) if (p.id !== exceptId) send(p.ws, s);
  }

  sync() { this.broadcast(this.info()); }

  add(client, name, profileId, loadout) {
    const p = { id: client.id, ws: client.ws, name: String(name || 'Cão').slice(0, 14), profileId, loadout: sanitizeLoadout(loadout),
      ready: false, ping: 0, connected: true, hub: { x: 0, y: 0, f: 1, m: 0 }, leftAt: 0 };
    this.players.set(p.id, p);
    client.room = this;
    this.sync();
    return p;
  }

  remove(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    if (this.world) this.world.removePlayer(id);
    if (this.hostId === id) {
      const next = [...this.players.values()].find(q => q.connected) || [...this.players.values()][0];
      this.hostId = next ? next.id : null;
    }
    if (!this.players.size) return this.destroy();
    if (this.state === 'game' && this.world && !this.world.players.length) { this.endGame(); }
    this.sync();
  }

  destroy() {
    clearInterval(this.timer); this.timer = null;
    rooms.delete(this.code);
  }

  start(byId) {
    if (byId !== this.hostId) return 'Só o anfitrião pode iniciar.';
    if (this.state !== 'lobby') return 'A partida já começou.';
    const notReady = [...this.players.values()].filter(p => p.id !== this.hostId && !p.ready && p.connected);
    if (notReady.length) return `Aguardando: ${notReady.map(p => p.name).join(', ')} ficar(em) pronto(s).`;
    const seed = (Math.random() * 1e9) | 0;
    this.world = new World({ mapId: this.mapId, seed, eventId: this.eventId, online: true });
    for (const p of this.players.values()) {
      if (!p.connected) continue;
      this.world.addPlayer(p.id, { ...p.loadout, name: p.name, clientAuth: true });
    }
    this.state = 'game';
    this.tick = 0;
    this.lastTime = performance.now();
    this.broadcast({ t: 'start', mapId: this.mapId, seed, eventId: this.eventId, players: this.world.players.map(p => ({ id: p.id, x: p.x, y: p.y })) });
    this.sync();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.step(), TICK * 1000);
    return null;
  }

  step() {
    const w = this.world;
    if (!w) return;
    const now = performance.now();
    let dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    dt = Math.min(0.1, Math.max(0.001, dt));
    // sub-passos para manter a simulação estável se o servidor atrasar
    const steps = Math.ceil(dt / (TICK * 1.5));
    for (let i = 0; i < steps; i++) w.update(dt / steps);
    this.tick++;
    // remove quem ficou desconectado por muito tempo
    for (const p of this.players.values()) {
      if (!p.connected && p.leftAt && Date.now() - p.leftAt > 45000) this.remove(p.id);
    }
    if (!this.world) return;
    if (this.tick % 2 === 0 || w.over) {
      const snap = makeSnapshot(w);
      const ev = w.drainEvents();
      this.broadcast({ t: 'snap', s: snap, ev });
    }
    if (this.tick % 60 === 0) this.sync();
    if (w.over) this.endGame();
  }

  endGame() {
    const w = this.world;
    clearInterval(this.timer); this.timer = null;
    if (w) {
      const team = w.players.map(p => ({ id: p.id, name: p.name, dogId: p.dogId, kills: p.kills, score: Math.round(p.score), revives: p.revives, dmg: Math.round(p.dmgDealt) }));
      for (const p of w.players) {
        const rp = this.players.get(p.id);
        const summary = w.summaryFor(p);
        if (rp) send(rp.ws, { t: 'over', summary, team });
        try { recordRun({ profile: rp?.profileId, name: p.name, wave: summary.wave, score: summary.score, map: w.mapId, dog: p.dogId, coop: true }); } catch { /* ignora */ }
      }
    }
    this.world = null;
    this.state = 'lobby';
    for (const p of this.players.values()) p.ready = false;
    this.sync();
  }
}

// ------------------------------------------------------------ mensagens
export function handleMessage(client, msg) {
  const room = client.room;
  switch (msg.t) {
    case 'hello': {
      client.name = String(msg.name || 'Cão').slice(0, 14);
      client.profileId = String(msg.profileId || '').slice(0, 64);
      // reconexão: encontra a vaga do jogador numa sala ativa
      for (const r of rooms.values()) {
        for (const p of r.players.values()) {
          if (p.profileId && p.profileId === client.profileId && !p.connected) {
            r.players.delete(p.id);
            p.id = client.id; p.ws = client.ws; p.connected = true; p.leftAt = 0;
            r.players.set(p.id, p);
            client.room = r;
            if (r.world) {
              const wp = r.world.players.find(q => q.profileKey === client.profileId);
              if (wp) { r.world.inputs.set(client.id, r.world.inputs.get(wp.id) || { mx: 0, my: 0, aim: 0, firing: false }); r.world.inputs.delete(wp.id); wp.id = client.id; wp.connected = true; }
            }
            if (r.hostId === null) r.hostId = p.id;
            send(client.ws, { t: 'welcome', id: client.id, reconnected: true });
            r.sync();
            if (r.state === 'game' && r.world) send(client.ws, { t: 'start', mapId: r.world.mapId, seed: r.world.seed, eventId: r.eventId, rejoin: true, players: r.world.players.map(q => ({ id: q.id, x: q.x, y: q.y })) });
            return;
          }
        }
      }
      send(client.ws, { t: 'welcome', id: client.id });
      break;
    }
    case 'create': {
      if (room) room.remove(client.id);
      const r = new Room(client, typeof msg.code === 'string' ? msg.code.toUpperCase().slice(0, 8) : null);
      const p = r.add(client, client.name, client.profileId, msg.loadout);
      p.ready = true;
      r.sync();
      break;
    }
    case 'join': {
      const code = String(msg.code || '').toUpperCase().trim();
      const r = rooms.get(code);
      if (!r) return send(client.ws, { t: 'error', msg: 'Sala não encontrada. Confira o código.' });
      if (r === room) return;
      if ([...r.players.values()].filter(p => p.connected).length >= MAX_PLAYERS) return send(client.ws, { t: 'error', msg: 'A sala está cheia.' });
      if (r.state === 'game') return send(client.ws, { t: 'error', msg: 'A partida dessa sala já começou. Aguarde ela terminar.' });
      if (room) room.remove(client.id);
      r.add(client, client.name, client.profileId, msg.loadout);
      break;
    }
    case 'leave': {
      if (room) { room.remove(client.id); client.room = null; }
      send(client.ws, { t: 'left' });
      break;
    }
    case 'loadout': {
      const p = room && room.players.get(client.id);
      if (p && room.state === 'lobby') { p.loadout = sanitizeLoadout(msg.loadout); if (msg.name) p.name = String(msg.name).slice(0, 14); room.sync(); }
      break;
    }
    case 'ready': {
      const p = room && room.players.get(client.id);
      if (p && room.state === 'lobby') { p.ready = !!msg.ready; room.sync(); }
      break;
    }
    case 'map': {
      if (room && room.hostId === client.id && room.state === 'lobby') {
        if (MAP_MAP[msg.mapId]) room.mapId = msg.mapId;
        room.eventId = msg.eventId && msg.eventId === currentEvent().id ? msg.eventId : null;
        room.sync();
      }
      break;
    }
    case 'start': {
      if (!room) return;
      const err = room.start(client.id);
      if (err) send(client.ws, { t: 'error', msg: err });
      break;
    }
    case 'in': {
      if (room && room.world) room.world.setInput(client.id, msg);
      break;
    }
    case 'act': {
      if (room && room.world) room.world.action(client.id, String(msg.a), msg.i);
      break;
    }
    case 'admin': {
      if (room && room.world) room.world.adminCmd(client.id, String(msg.cmd), msg.arg);
      break;
    }
    case 'hub': {
      const p = room && room.players.get(client.id);
      if (p) {
        p.hub = { x: +msg.x || 0, y: +msg.y || 0, f: msg.f < 0 ? -1 : 1, m: msg.m ? 1 : 0 };
        room.broadcast({ t: 'hub', id: client.id, ...p.hub }, client.id);
      }
      break;
    }
    case 'chat': {
      const p = room && room.players.get(client.id);
      const text = cleanText(msg.text);
      const now = Date.now();
      if (!p || !text || now - (p.chatAt || 0) < 600) break;
      p.chatAt = now;
      room.broadcast({ t: 'chat', id: client.id, name: p.name, text });
      break;
    }
    case 'emote': {
      if (room) room.broadcast({ t: 'emote', id: client.id, e: String(msg.e || '').slice(0, 12) });
      break;
    }
    case 'ping': send(client.ws, { t: 'pong', ts: msg.ts }); break;
    case 'rtt': {
      const p = room && room.players.get(client.id);
      if (p) p.ping = Math.max(0, Math.min(9999, msg.ms | 0));
      break;
    }
    default: break;
  }
}

export function handleClose(client) {
  const room = client.room;
  if (!room) return;
  const p = room.players.get(client.id);
  if (!p) return;
  if (room.state === 'game') {
    p.connected = false; p.leftAt = Date.now(); p.ws = null;
    const wp = room.world && room.world.getPlayer(client.id);
    if (wp) { wp.connected = false; wp.profileKey = p.profileId; room.world.setInput(client.id, { mx: 0, my: 0, firing: false }); }
    if ([...room.players.values()].every(q => !q.connected)) { room.endGame(); room.destroy(); return; }
    room.sync();
  } else room.remove(client.id);
}

export function roomStats() { return { rooms: rooms.size, players: [...rooms.values()].reduce((s, r) => s + r.players.size, 0) }; }
