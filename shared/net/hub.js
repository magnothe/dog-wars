// Salas multiplayer: lobby cooperativo + partida com simulação autoritativa.
// Roda no servidor Node (WebSocket) e também no navegador do anfitrião (co-op P2P na Vercel).
import { World } from '../sim/world.js';
import { makeSnapshot } from '../sim/snapshot.js';
import { DOG_MAP } from '../data/dogs.js';
import { WEAPON_MAP } from '../data/weapons.js';
import { HAT_MAP, PERMS, currentEvent } from '../data/meta.js';
import { MAP_MAP } from '../data/maps.js';
import { cleanDance } from '../data/dances.js';
import { MODE_MAP, cleanMode, cleanMutators, cleanBossType } from '../data/modes.js';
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
    mastery: Math.max(1, Math.min(10, l.mastery | 0 || 1)),
    gold: !!l.gold,
  };
}

// Quanto tempo a vaga de quem caiu fica guardada (na partida e no lobby da sala)
export const HOLD_GAME_MS = 5 * 60 * 1000;
export const HOLD_LOBBY_MS = 2 * 60 * 1000;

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
    // limpa vagas guardadas que passaram do tempo (também no lobby, onde não há o loop da partida)
    this.gc = setInterval(() => this.cleanup(), 5000);
  }

  cleanup() {
    const hold = this.state === 'game' ? HOLD_GAME_MS : HOLD_LOBBY_MS;
    for (const p of [...this.players.values()]) if (!p.connected && p.leftAt && Date.now() - p.leftAt > hold) this.remove(p.id);
  }

  info() {
    const effBossId = this.bossId && this.players.has(this.bossId) ? this.bossId : this.hostId;
    return {
      t: 'room', code: this.code, hostId: this.hostId, state: this.state, mapId: this.mapId, eventId: this.eventId, mode: this.mode || 'classic', mutators: this.mutators || [],
      bossId: effBossId, bossType: this.bossType || 'rei_maine', max: MAX_PLAYERS,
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
    clearInterval(this.gc); this.gc = null;
    rooms.delete(this.code);
  }

  start(byId) {
    if (byId !== this.hostId) return 'Só o anfitrião pode iniciar.';
    if (this.state !== 'lobby') return 'A partida já começou.';
    const notReady = [...this.players.values()].filter(p => p.id !== this.hostId && !p.ready && p.connected);
    if (notReady.length) return `Aguardando: ${notReady.map(p => p.name).join(', ')} ficar(em) pronto(s).`;
    const mode = cleanMode(this.mode);
    const md = MODE_MAP[mode];
    const conn = [...this.players.values()].filter(p => p.connected);
    if (!md.online) return 'Esse modo é só para jogar sozinho.';
    if (md.minPlayers && conn.length < md.minPlayers) return `${md.name} precisa de pelo menos ${md.minPlayers} jogadores.`;
    const seed = (Math.random() * 1e9) | 0;
    this.world = new World({ mapId: this.mapId, seed, eventId: this.eventId, online: true, mode, mutators: this.mutators || [] });
    const chosenBoss = mode === 'catboss' ? (conn.find(p => p.id === this.bossId) || conn.find(p => p.id === this.hostId) || conn[0]) : null;
    for (const p of conn) {
      // Versus: o anfitrião é o Rei dos Gatos (não entra como cachorro)
      if (mode === 'versus' && p.id === this.hostId) { this.world.setKing(p.id, p.name); continue; }
      // Seja o Chefão: o jogador escolhido entra controlando o Gato Chefão!
      if (mode === 'catboss' && chosenBoss && p.id === chosenBoss.id) {
        this.world.setCatBossPlayer(p.id, p.name, this.bossType || 'rei_maine', true);
        continue;
      }
      const wp = this.world.addPlayer(p.id, { ...p.loadout, name: p.name, clientAuth: true });
      if (wp) wp.profileKey = p.profileId;
    }
    // Se iniciou Seja o Chefão sozinho na sala, gera a matilha IA para enfrentar
    if (mode === 'catboss' && !this.world.players.length) this.world.spawnAiDogPack();
    this.state = 'game';
    this.tick = 0;
    this.lastTime = performance.now();
    this.broadcast({
      t: 'start', mapId: this.mapId, seed, eventId: this.eventId, mode, mutators: this.world.mutators,
      kingId: this.world.king ? this.world.king.id : null,
      catBossId: this.world.catBoss ? this.world.catBoss.id : null,
      bossType: this.world.catBoss ? this.world.catBoss.type : null,
      players: this.world.players.map(p => ({ id: p.id, x: p.x, y: p.y })),
    });
    this.sync();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.step(), TICK * 1000);
    return null;
  }

  step() {
    // Um erro aqui (dentro do setInterval) derrubava o processo inteiro do servidor = TODAS as salas caíam.
    try { this._step(); }
    catch (e) {
      console.error('[sala ' + this.code + '] erro na simulação', e);
      this.errors = (this.errors || 0) + 1;
      if (this.errors > 20) { // erro repetido: encerra só esta partida, sem derrubar ninguém
        this.broadcast({ t: 'error', msg: 'A partida teve um erro no servidor e foi encerrada. Desculpe!' });
        try { this.endGame(); } catch { this.world = null; this.state = 'lobby'; clearInterval(this.timer); this.timer = null; }
      }
    }
  }

  _step() {
    const w = this.world;
    if (!w) return;
    const now = performance.now();
    let dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    // Servidor atrasado (CPU fraca do plano grátis): a partida fica um pouco mais lenta em vez de
    // tentar recuperar o atraso com mais passos — isso virava bola de neve e travava tudo.
    dt = Math.min(TICK * 2, Math.max(0.001, dt));
    const steps = dt > TICK * 1.5 ? 2 : 1;
    for (let i = 0; i < steps; i++) w.update(dt / steps);
    this.tick++;
    const cost = performance.now() - now;
    this.load = (this.load || 0) * 0.9 + cost * 0.1; // média do custo de cada passo (ms)
    // remove quem ficou desconectado por muito tempo
    for (const p of this.players.values()) {
      if (!p.connected && p.leftAt && Date.now() - p.leftAt > HOLD_GAME_MS) this.remove(p.id);
    }
    if (!this.world) return;
    // envia o estado 15x/s; se o servidor estiver sobrecarregado, 10x/s (o cliente interpola)
    const every = this.load > TICK * 1000 * 0.5 ? 3 : 2;
    if (this.tick % every === 0 || w.over) {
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
      if (w.catBoss) team.unshift({ id: w.catBoss.id, name: `😾 ${w.catBoss.name}`, dogId: w.catBoss.type === 'persa_gordo' ? 'persa' : w.catBoss.type === 'siames_sombra' ? 'siames' : w.catBoss.type, kills: w.catBoss.kills || 0, score: 0, revives: 0, dmg: Math.round(w.catBoss.dmgDealt || 0), catBoss: true });
      for (const p of w.players) {
        if (p.isBot) continue;
        const rp = this.players.get(p.id);
        const summary = w.summaryFor(p);
        if (rp) send(rp.ws, { t: 'over', summary, team });
        try { recordRun({ profile: rp?.profileId, name: p.name, wave: summary.wave, score: summary.score, map: w.mapId, dog: p.dogId, coop: true }); } catch { /* ignora */ }
      }
      // Seja o Chefão: resumo do Gato Chefão
      if (w.catBoss) {
        const rb = this.players.get(w.catBoss.id);
        const summary = w.catBossSummary(rb?.loadout?.dogId || 'dachshund', rb?.loadout?.weaponId || 'pistol', true);
        if (rb) send(rb.ws, { t: 'over', summary, team });
      }
      // Versus: resumo do Rei dos Gatos
      if (w.king) {
        const rk = this.players.get(w.king.id);
        const kingWon = !w.won;
        const summary = { wave: w.wave, waveCleared: Math.max(0, w.wave - 1), kills: 0, killsByType: {}, bones: kingWon ? 150 + w.wave * 30 : 40 + w.wave * 10, score: 0, teamScore: 0,
          time: Math.round(w.time), abilities: 0, dodges: 0, cards: 0, revives: 0, bosses: 0, bossKills: 0, queenKills: 0, evolutions: 0, mapId: w.mapId, coop: true,
          players: w.players.length + 1, dogId: rk?.loadout?.dogId || 'dachshund', weaponId: rk?.loadout?.weaponId || 'pistol', level: 1, dmgDealt: 0, eventId: null,
          mode: 'versus', king: true, kingWon, won: kingWon, summoned: w.king.summoned };
        if (rk) send(rk.ws, { t: 'over', summary, team });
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
          if (p.profileId && p.profileId === client.profileId && (!p.connected || p.ws !== client.ws) && p.id !== client.id) {
            const oldId = p.id;
            r.players.delete(oldId);
            p.id = client.id; p.ws = client.ws; p.connected = true; p.leftAt = 0;
            r.players.set(p.id, p);
            client.room = r;
            if (r.hostId === oldId) r.hostId = p.id;
            if (r.world) {
              const wp = r.world.players.find(q => q.id === oldId || q.profileKey === client.profileId);
              if (wp) {
                r.world.inputs.set(client.id, r.world.inputs.get(wp.id) || { mx: 0, my: 0, aim: 0, firing: false }); r.world.inputs.delete(wp.id);
                wp.id = client.id; wp.connected = true; wp.leftAt = 0; wp.invulnT = Math.max(wp.invulnT || 0, 3); wp.tp = (wp.tp || 0) + 1;
              }
              if (r.world.king && r.world.king.id === oldId) r.world.king.id = client.id;
              if (r.world.catBoss && r.world.catBoss.id === oldId) r.world.catBoss.id = client.id;
              r.world.emit({ type: 'msg', text: `${p.name} voltou para a partida!`, color: '#60ff90' });
            }
            if (r.hostId === null) r.hostId = p.id;
            if (r.bossId === oldId) r.bossId = p.id;
            send(client.ws, { t: 'welcome', id: client.id, reconnected: true });
            r.sync();
            if (r.state === 'game' && r.world) send(client.ws, { t: 'start', mapId: r.world.mapId, seed: r.world.seed, eventId: r.eventId, mode: r.world.mode, mutators: r.world.mutators, kingId: r.world.king ? r.world.king.id : null, catBossId: r.world.catBoss ? r.world.catBoss.id : null, bossType: r.world.catBoss ? r.world.catBoss.type : null, rejoin: true, players: r.world.players.map(q => ({ id: q.id, x: q.x, y: q.y })) });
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
        if (msg.mode !== undefined) { const m = cleanMode(msg.mode); room.mode = MODE_MAP[m].online ? m : 'classic'; }
        if (msg.mutators !== undefined) room.mutators = cleanMutators(msg.mutators);
        if (msg.bossId !== undefined && room.players.has(msg.bossId)) room.bossId = msg.bossId;
        if (msg.bossType !== undefined) room.bossType = cleanBossType(msg.bossType);
        room.eventId = msg.eventId && msg.eventId === currentEvent().id ? msg.eventId : null;
        room.sync();
      }
      break;
    }
    case 'boss_pick': {
      if (room && room.state === 'lobby') {
        const effBoss = room.bossId && room.players.has(room.bossId) ? room.bossId : room.hostId;
        if (client.id === effBoss || client.id === room.hostId) {
          room.bossType = cleanBossType(msg.bossType);
          room.sync();
        }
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
        p.hub = { x: +msg.x || 0, y: +msg.y || 0, f: msg.f < 0 ? -1 : 1, m: msg.m ? 1 : 0, d: cleanDance(msg.d) || 0 };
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
    if (wp) { room.world.setInput(client.id, { mx: 0, my: 0, firing: false }); wp.connected = false; wp.profileKey = p.profileId; wp.leftAt = Date.now(); wp.dance = null; }
    if (room.world) room.world.emit({ type: 'msg', text: `${p.name} caiu da conexão... a vaga fica guardada por 5 min`, color: '#ff9a50' });
    if ([...room.players.values()].every(q => !q.connected)) { room.endGame(); room.destroy(); return; }
    room.sync();
  } else {
    // no lobby também guarda a vaga (celular que bloqueou a tela, troca de Wi-Fi para 4G...)
    p.connected = false; p.leftAt = Date.now(); p.ws = null; p.ready = false;
    if (room.hostId === client.id) {
      const next = [...room.players.values()].find(q => q.connected);
      if (next) room.hostId = next.id;
    }
    if ([...room.players.values()].every(q => !q.connected)) { room.destroy(); return; }
    room.sync();
  }
}

export function roomStats() { return { rooms: rooms.size, players: [...rooms.values()].reduce((s, r) => s + r.players.size, 0) }; }
