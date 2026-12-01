// Praça online (lobby global): todos que estão com o jogo aberto aparecem andando na Vila Canina,
// sem precisar estar numa sala. Também transporta o chat do lobby e os convites para a party.
// Roda no servidor Node (modo WebSocket) e no navegador "líder" da praça (modo P2P na Vercel).
// Não usa temporizadores: tudo é repassado na hora em que chega (abas em segundo plano têm timers lentos).
import { sanitizeLook, cleanText } from './social.js';
import { cleanDance } from '../data/dances.js';

export const PLAZA_MAX = 24;

function send(ws, msg) {
  if (ws && ws.readyState === 1) ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
}

const num = v => (Number.isFinite(+v) ? Math.round(+v) : 0);

export class Plaza {
  constructor(max = PLAZA_MAX) {
    this.max = max;
    // minigames do Parquinho
    this.mg = { ball: { x: 310, y: 519, vx: 0, vy: 0, seq: 0, by: null }, score: [0, 0], it: null, itAt: 0, hearts: {} };
    this.players = new Map(); // id -> { id, ws, name, pid, look, st, room, x, y, f, m, chatAt }
  }

  get size() { return this.players.size; }

  public(p) {
    return { id: p.id, name: p.name, pid: p.pid, look: p.look, st: p.st, room: p.room, x: p.x, y: p.y, f: p.f, m: p.m, d: p.d || 0 };
  }

  roster() { return { t: 'pz_roster', players: [...this.players.values()].map(p => this.public(p)) }; }

  broadcast(msg, exceptId) {
    const s = JSON.stringify(msg);
    for (const p of this.players.values()) if (p.id !== exceptId) send(p.ws, s);
  }

  // retorna true se a mensagem era da praça
  handle(client, msg) {
    if (!msg || typeof msg.t !== 'string' || !msg.t.startsWith('pz_')) return false;
    const me = this.players.get(client.id);
    switch (msg.t) {
      case 'pz_join': {
        if (!me && this.players.size >= this.max) { send(client.ws, { t: 'pz_full' }); return true; }
        const p = me || { id: client.id, ws: client.ws, chatAt: 0 };
        p.ws = client.ws;
        p.name = String(msg.name || 'Cão').slice(0, 14);
        p.pid = String(msg.pid || '').slice(0, 64);
        p.look = sanitizeLook(msg.look);
        p.st = msg.st === 'game' ? 'game' : 'hub';
        p.room = typeof msg.room === 'string' ? msg.room.slice(0, 8) : null;
        p.x = num(msg.x); p.y = num(msg.y); p.f = msg.f < 0 ? -1 : 1; p.m = 0;
        this.players.set(p.id, p);
        client.plaza = this;
        send(client.ws, { t: 'pz_welcome', id: p.id, max: this.max });
        send(client.ws, { t: 'pz_mg', score: this.mg.score, it: this.mg.it, hearts: this.mg.hearts, ball: this.mg.ball });
        this.broadcast(this.roster());
        return true;
      }
      case 'pz_leave': this.leave(client); return true;
      case 'pz_update': {
        if (!me) return true;
        if (msg.name !== undefined) me.name = String(msg.name || 'Cão').slice(0, 14);
        if (msg.look !== undefined) me.look = sanitizeLook(msg.look);
        if (msg.st !== undefined) me.st = msg.st === 'game' ? 'game' : 'hub';
        if (msg.room !== undefined) me.room = typeof msg.room === 'string' ? msg.room.slice(0, 8) : null;
        this.broadcast(this.roster());
        return true;
      }
      case 'pz_pos': {
        if (!me) return true;
        me.x = num(msg.x); me.y = num(msg.y); me.f = msg.f < 0 ? -1 : 1; me.m = msg.m ? 1 : 0; me.d = cleanDance(msg.d) || 0;
        this.broadcast({ t: 'pz_p', id: me.id, x: me.x, y: me.y, f: me.f, m: me.m, d: me.d }, me.id);
        return true;
      }
      case 'pz_chat': {
        if (!me) return true;
        const text = cleanText(msg.text);
        const now = Date.now();
        if (!text || now - me.chatAt < 600) return true;
        me.chatAt = now;
        this.broadcast({ t: 'pz_chat', id: me.id, name: me.name, text });
        return true;
      }
      case 'pz_invite': {
        const to = this.players.get(String(msg.to || ''));
        if (!me || !to || to === me) return true;
        const code = String(msg.code || '').toUpperCase().slice(0, 8);
        if (!code) return true;
        send(to.ws, { t: 'pz_invite', from: me.id, name: me.name, code, look: me.look });
        return true;
      }
      case 'pz_answer': {
        const to = this.players.get(String(msg.to || ''));
        if (!me || !to) return true;
        send(to.ws, { t: 'pz_answer', from: me.id, name: me.name, ok: !!msg.ok });
        return true;
      }
      // ------------------------------------------------ minigames
      case 'pz_ball': {
        if (!me) return true;
        const seq = msg.seq | 0;
        if (seq <= this.mg.ball.seq) return true;
        this.mg.ball = { x: num(msg.x), y: num(msg.y), vx: clampV(msg.vx), vy: clampV(msg.vy), seq, by: me.id };
        this.broadcast({ t: 'pz_ball', ...this.mg.ball }, me.id);
        return true;
      }
      case 'pz_goal': {
        if (!me || (msg.seq | 0) !== this.mg.ball.seq || this.mg.ball.by !== me.id) return true;
        const team = msg.team ? 1 : 0;
        this.mg.score[team]++;
        this.mg.ball = { x: 310, y: 519, vx: 0, vy: 0, seq: this.mg.ball.seq + 1, by: null };
        this.broadcast({ t: 'pz_mg', score: this.mg.score, ball: this.mg.ball, goal: me.name });
        return true;
      }
      case 'pz_itjoin': {
        if (!me || this.mg.it) return true;
        this.mg.it = me.id; this.mg.itAt = Date.now();
        this.broadcast({ t: 'pz_mg', it: me.id });
        return true;
      }
      case 'pz_tag': {
        const to = this.players.get(String(msg.to || ''));
        if (!me || !to || to === me || this.mg.it !== me.id || Date.now() - this.mg.itAt < 1500) return true;
        if (Math.hypot(to.x - me.x, to.y - me.y) > 60) return true; // posições conhecidas pela praça
        this.mg.it = to.id; this.mg.itAt = Date.now();
        this.broadcast({ t: 'pz_mg', it: to.id, tagger: me.name, tagged: to.name });
        return true;
      }
      case 'pz_heart': {
        const to = this.players.get(String(msg.to || ''));
        const now = Date.now();
        if (!me || !to || to === me || now - (me.heartAt || 0) < 1800) return true;
        me.heartAt = now;
        this.mg.hearts[to.id] = (this.mg.hearts[to.id] || 0) + 1;
        this.broadcast({ t: 'pz_mg', hearts: this.mg.hearts, heartTo: to.id });
        return true;
      }
      default: return true;
    }
  }

  leave(client) {
    if (!this.players.has(client.id)) return;
    this.players.delete(client.id);
    if (client.plaza === this) client.plaza = null;
    this.broadcast(this.roster());
    let ch = false;
    if (this.mg.it === client.id) { this.mg.it = null; ch = true; }
    if (this.mg.hearts[client.id]) { delete this.mg.hearts[client.id]; ch = true; }
    if (ch) this.broadcast({ t: 'pz_mg', it: this.mg.it, hearts: this.mg.hearts });
  }
}

function clampV(v) { v = Number(v) || 0; return Math.max(-400, Math.min(400, v)); }
