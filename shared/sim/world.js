// Simulação completa de uma partida. Roda no navegador (solo) e no servidor (co-op online).
import { makeRng } from './rng.js';
import { generateMap, computeFlow, collideCircle, pointBlocked, zoneAt } from './mapgen.js';
import { MAP_MAP } from '../data/maps.js';
import { DOG_MAP } from '../data/dogs.js';
import { WEAPON_MAP, WEAPONS } from '../data/weapons.js';
import { enemyDef, BOSSES } from '../data/cats.js';
import { GAMBLE_SLICES, GAMBLE_MIN_WAVE, gambleCost } from '../data/gamble.js';
import { cleanDance } from '../data/dances.js';
import { MODE_MAP, cleanMode, cleanMutators, applyMutators, BOSS_RUSH, kingCost, kingUnlocked, KING_BOSSES, PLAYABLE_BOSS_MAP, cleanBossType } from '../data/modes.js';
import { CATS } from '../data/cats.js';
import { synergiesFor, ELITE_NAMES, ELITE_AFFIXES } from '../data/synergies.js';
import { CARDS, CARD_MAP, freshMods } from '../data/upgrades.js';
import { RARITIES } from '../data/rarity.js';
import { EVENTS } from '../data/meta.js';
import { newPlayer, computeStats, tickPlayerTimers, movePlayer, tryDodge } from './player.js';
import { ABILITIES, tickAbilities } from './abilities.js';
import { updateEnemy } from './enemies.js';
import { updateBoss, updatePlayerBoss, triggerPlayerBossSkill } from './bosses.js';
import { buildWave, scaling, xpForLevel, VICTORY_WAVE } from './waves.js';

const TAU = Math.PI * 2;
const GRID = 32;

export class World {
  constructor({ mapId = 'park', seed = 1, eventId = null, online = false, mode = 'classic', mutators = [] } = {}) {
    this.mapId = MAP_MAP[mapId] ? mapId : 'park';
    this.mapDef = MAP_MAP[this.mapId];
    this.seed = seed;
    this.rng = makeRng(seed ^ 0x5bd1e995);
    this.map = generateMap(this.mapDef.layout, seed);
    this.event = eventId ? EVENTS.find(e => e.id === eventId) || null : null;
    this.ev = this.event ? { ...this.event.mods } : {};
    // modo de jogo e mutadores
    this.mode = cleanMode(mode);
    this.modeDef = MODE_MAP[this.mode];
    this.mutators = cleanMutators(mutators);
    this.mutBonus = applyMutators(this.ev, this.mutators);
    this.victoryWave = this.modeDef.victoryWave || 0;
    this.timeLimit = this.modeDef.timeLimit || 0;
    this.house = null;        // Defesa da Casinha
    this.midEventT = 30;      // eventos no meio da onda (gato dourado, chuva de petiscos, sorveteiro)
    this.king = null;         // Versus: { id, name, energy, max, boss }
    this.catBoss = null;      // Seja o Chefão: { id, name, type, nextType, eid, ... }
    this.online = online;
    this.players = [];
    this.enemies = [];
    this.projectiles = [];
    this.pickups = [];
    this.zones = [];
    this.allies = [];
    this.events = [];
    this.nextId = 1;
    this.time = 0;
    this.wave = 0;
    this.phase = 'cards'; // cards -> countdown -> combat -> cards ...
    this.phaseT = 0;
    this.countdown = 1.2;
    this.spawnQueue = [];
    this.waveT = 0;
    this.waveDuration = 0;
    this.totalKilled = 0;
    this.score = 0;
    this.over = false;
    this.won = false;      // escolheu voltar ao lobby após vencer a onda 20
    this.endless = false;  // continuou jogando depois da vitória
    this.votes = new Map();
    this.lastBossHp = { main: 0, mini: 0 };
    this.gambleBoss = null; // chefe invocado pela Roleta do Risco para a próxima onda
    this.luckHeat = 0;      // prêmios bons da roleta somados: deixam as próximas ondas mais fortes
    this.boss = null;
    this.storm = false;
    this.stormT = 30;
    this.trafficT = 8;
    this.flow = null;
    this.flowT = 0;
    this.atkMul = 1;
    this.grid = new Map();
    this.inputs = new Map();
    this.sc = scaling(1, 1);
    if (this.mode === 'defense') {
      const s = this.map.playerSpawn;
      this.house = { x: s.x, y: s.y - 30, r: 13, hp: 4000, maxHp: 4000, hitT: 0 };
    }
  }

  // ------------------------------------------------------------ alvo dos gatos (casinha na Defesa)
  enemyTarget(e) {
    const t = this.nearestPlayer(e.x, e.y);
    const h = this.house;
    if (!h || h.hp <= 0) return t;
    if (!t) return h;
    const dp = Math.hypot(t.x - e.x, t.y - e.y), dh = Math.hypot(h.x - e.x, h.y - e.y);
    // 2 de cada 3 gatos vão atrás da casinha, a não ser que um cachorro esteja bem do lado
    if (e.id % 3 !== 0 && dp > 46) return h;
    return dp < dh ? t : h;
  }

  damageHouse(amount, src) {
    const h = this.house;
    if (!h || h.hp <= 0 || this.over) return;
    h.hp = Math.max(0, h.hp - amount);
    h.hitT = 0.15;
    this.emit({ type: 'house_hit', x: h.x, y: h.y, v: Math.round(amount) });
    if (h.hp <= 0) { this.emit({ type: 'msg', text: 'A CASINHA FOI DESTRUÍDA!', color: '#ff5050', big: true }); this.endGame(); }
  }

  // ------------------------------------------------------------ sinergias de cartas
  updateSynergies(p) {
    const list = synergiesFor(p.taken);
    const syn = {}, flags = {};
    for (const s of list) {
      for (const [k, v] of Object.entries(s.bonus)) syn[k] = (syn[k] || 0) + v;
      if (s.flag) flags[s.flag] = true;
      if (!(p.synergies || []).includes(s.id)) {
        this.emit({ type: 'msg', pid: p.id, text: `SINERGIA: ${s.name.toUpperCase()}!`, color: '#80ffd0', big: true });
        this.emit({ type: 'synergy', pid: p.id, id: s.id, name: p.name });
        this.emit({ type: 'sfx', s: 'evolve', x: p.x, y: p.y });
      }
    }
    p.synergies = list.map(s => s.id);
    p.syn = syn; p.synFlags = flags;
    computeStats(p, this.ev);
  }

  // ------------------------------------------------------------ jogadores
  addPlayer(id, loadout = {}) {
    const p = newPlayer(id, loadout);
    if (this.ev.forceWeapon) { p.weaponId = this.ev.forceWeapon; if (this.ev.forceEvo) p.evolved.push(p.weaponId); }
    if (!WEAPON_MAP[p.weaponId]) p.weaponId = 'sausage_launcher';
    p.mods = freshMods();
    computeStats(p, this.ev);
    p.hp = p.maxHp;
    const a = this.players.length * 1.6;
    p.x = this.map.playerSpawn.x + Math.cos(a) * 18 * Math.min(1, this.players.length);
    p.y = this.map.playerSpawn.y + Math.sin(a) * 18 * Math.min(1, this.players.length);
    p.pendingPicks = Math.min(3, (p.perm && p.perm.startCard) || 0);
    p.xpNext = xpForLevel(1);
    p.clientAuth = !!loadout.clientAuth;
    this.players.push(p);
    this.inputs.set(id, { mx: 0, my: 0, aim: 0, firing: false });
    if (p.pendingPicks > 0) this.offerCards(p);
    return p;
  }

  removePlayer(id) {
    this.players = this.players.filter(p => p.id !== id);
    this.inputs.delete(id);
    this.allies = this.allies.filter(a => a.owner !== id);
  }

  getPlayer(id) { return this.players.find(p => p.id === id); }
  alivePlayers() { return this.players.filter(p => !p.down && !p.dead && p.connected !== false); }

  setInput(id, input) {
    if (this.catBoss && id === this.catBoss.id) {
      const ci = this.catBoss.inp;
      ci.mx = clampNum(input.mx, -1, 1); ci.my = clampNum(input.my, -1, 1);
      const l = Math.hypot(ci.mx, ci.my); if (l > 1) { ci.mx /= l; ci.my /= l; }
      if (Number.isFinite(input.aim)) ci.aim = input.aim;
      ci.firing = !!input.firing;
      if (this.catBoss.clientAuth && Number.isFinite(input.x) && Number.isFinite(input.y)) {
        ci.x = clampNum(input.x, 0, this.map.w); ci.y = clampNum(input.y, 0, this.map.h);
        ci.vx = clampNum(input.vx || 0, -600, 600); ci.vy = clampNum(input.vy || 0, -600, 600);
      }
      return;
    }
    const cur = this.inputs.get(id);
    if (!cur) return;
    const p = this.getPlayer(id);
    cur.mx = clampNum(input.mx, -1, 1); cur.my = clampNum(input.my, -1, 1);
    const l = Math.hypot(cur.mx, cur.my); if (l > 1) { cur.mx /= l; cur.my /= l; }
    if (Number.isFinite(input.aim)) cur.aim = input.aim;
    cur.firing = !!input.firing;
    if (p && p.dance && (l > 0.1 || cur.firing)) p.dance = null; // andar ou atirar interrompe a dança
    if (p && p.clientAuth && Number.isFinite(input.x) && Number.isFinite(input.y) && !p.down && !p.dead) {
      p.x = clampNum(input.x, 0, this.map.w); p.y = clampNum(input.y, 0, this.map.h);
      p.vx = clampNum(input.vx || 0, -500, 500); p.vy = clampNum(input.vy || 0, -500, 500);
      p.moving = !!input.moving;
    }
  }

  // ------------------------------------------------------------ Seja o Chefão (jogador controla um Gato Boss)
  setCatBossPlayer(id, name, bossType = 'rei_maine', clientAuth = false) {
    const t = cleanBossType(bossType);
    const kit = PLAYABLE_BOSS_MAP[t];
    this.catBoss = {
      id, name: String(name || 'Chefão').slice(0, 14), type: t, nextType: t,
      eid: 0, fireCd: 0, cd1: 0, max1: kit.s1.cd, cd2: 0, max2: kit.s2.cd, cd3: 0, max3: kit.s3.cd,
      tp: 0, lastX: this.map.playerSpawn.x, lastY: this.map.playerSpawn.y, maxHp: 3000,
      dmgDealt: 0, kills: 0, clientAuth: !!clientAuth, inp: { mx: 0, my: 0, aim: 0, firing: false },
    };
  }

  spawnAiDogPack() {
    const squad = [
      { id: 'bot1', name: 'Bolinha', dogId: 'golden', weaponId: 'tennis_launcher', weaponLevel: 2, hat: 'bandana' },
      { id: 'bot2', name: 'Thor', dogId: 'husky', weaponId: 'shotgun', weaponLevel: 2, hat: 'glasses' },
      { id: 'bot3', name: 'Luna', dogId: 'border_collie', weaponId: 'assault_rifle', weaponLevel: 2, hat: 'crown' },
    ];
    for (const b of squad) {
      const p = this.addPlayer(b.id, b);
      p.isBot = true;
      p.botOrbit = this.rng() < 0.5 ? 1 : -1;
      p.botT = this.rng() * 6;
    }
  }

  updateBotDog(p, dt) {
    const inp = this.inputs.get(p.id);
    if (!inp) return;
    p.botT = (p.botT || 0) + dt;
    // Prioridade 1: reviver aliado caído
    const downed = this.players.find(q => q !== p && q.down && !q.dead);
    const boss = this.enemies.find(e => e.playerCtrl && !e.dead) || this.enemies.find(e => e.boss && !e.dead);
    let target = boss;
    if (!target) {
      let bd = Infinity;
      for (const e of this.enemies) { if (e.dead || e.invis) continue; const d = (e.x - p.x) ** 2 + (e.y - p.y) ** 2; if (d < bd) { bd = d; target = e; } }
    }
    let mx = 0, my = 0;
    if (downed) {
      const dx = downed.x - p.x, dy = downed.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (d > 16) { mx = dx / d; my = dy / d; }
    } else if (target) {
      const dx = target.x - p.x, dy = target.y - p.y, d = Math.hypot(dx, dy) || 1;
      const want = target.boss ? 128 : 90;
      const radial = d > want + 24 ? 0.85 : d < want - 22 ? -0.95 : 0;
      const strafe = 0.72 * (p.botOrbit || 1) * (Math.sin(p.botT * 0.9) > -0.6 ? 1 : -1);
      mx = (dx / d) * radial + (-dy / d) * strafe;
      my = (dy / d) * radial + (dx / d) * strafe;
    }
    // Desvia de zonas perigosas (warn_circle / laser)
    for (const z of this.zones) {
      if (z.kind === 'warn_circle') {
        const dx = p.x - z.x, dy = p.y - z.y, d = Math.hypot(dx, dy) || 1;
        if (d < z.r + 16) { mx += (dx / d) * 2.2; my += (dy / d) * 2.2; if (p.dodgeCd <= 0 && z.t < 0.35) this.action(p.id, 'dodge'); }
      }
    }
    // Evita encostar nas bordas da arena
    if (p.x < 45) mx += 1.2; else if (p.x > this.map.w - 45) mx -= 1.2;
    if (p.y < 45) my += 1.2; else if (p.y > this.map.h - 45) my -= 1.2;
    const ml = Math.hypot(mx, my);
    inp.mx = ml > 0.05 ? mx / Math.max(1, ml) : 0;
    inp.my = ml > 0.05 ? my / Math.max(1, ml) : 0;
    if (target) {
      inp.aim = Math.atan2(target.y - p.y, target.x - p.x) + Math.sin(p.botT * 3.1) * 0.08;
      inp.firing = Math.hypot(target.x - p.x, target.y - p.y) < 230;
      if (p.abilityCd <= 0 && Math.hypot(target.x - p.x, target.y - p.y) < 150) this.useAbility(p);
    } else inp.firing = false;
  }

  // ------------------------------------------------------------ Versus: Rei dos Gatos
  setKing(id, name) { this.king = { id, name: String(name || 'Rei').slice(0, 14), energy: 0, max: 0, boss: false, summoned: 0 }; }

  kingAction(a, arg) {
    const k = this.king;
    if (!k || this.over || this.phase !== 'combat' || a !== 'summon' || !arg) return;
    const x = +arg.x || 0, y = +arg.y || 0;
    // ponto de nascimento mais perto do clique, mas longe dos cachorros
    let best = null, bd = Infinity;
    for (const s of this.map.spawns) {
      if (this.alivePlayers().some(q => Math.hypot(q.x - s.x, q.y - s.y) < 90)) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) { bd = d; best = s; }
    }
    if (!best) best = this.farSpawn(90);
    if (arg.boss) {
      if (!k.boss || !KING_BOSSES(this.wave).includes(arg.t)) return;
      k.boss = false;
      this.spawnEnemy(arg.t, best.x, best.y);
      this.emit({ type: 'msg', text: `${k.name} invocou um CHEFE!`, color: '#ff5050', big: true });
      return;
    }
    const c = CATS.find(q => q.id === arg.t);
    if (!c || !kingUnlocked(c, this.wave)) return;
    const cost = kingCost(c);
    if (k.energy < cost) return;
    k.energy -= cost; k.summoned++;
    const group = c.behavior === 'swarm' ? 3 : 1;
    for (let i = 0; i < group; i++) this.spawnEnemy(c.id, best.x + (this.rng() - 0.5) * 20, best.y + (this.rng() - 0.5) * 20);
    this.emit({ type: 'king_summon', x: best.x, y: best.y, t: c.id });
  }

  action(id, a, arg) {
    if (this.catBoss && id === this.catBoss.id) {
      if (a === 'boss_type') {
        const nt = cleanBossType(arg);
        this.catBoss.nextType = nt;
        if (this.phase !== 'combat') this.catBoss.type = nt;
        return;
      }
      if (this.over || this.phase !== 'combat') return;
      const b = this.enemies.find(e => e.id === this.catBoss.eid && !e.dead);
      const kit = PLAYABLE_BOSS_MAP[this.catBoss.type];
      if (!b || !kit) return;
      if (a === 'ability') triggerPlayerBossSkill(this, b, this.catBoss, 1, kit);
      else if (a === 'dodge') triggerPlayerBossSkill(this, b, this.catBoss, 2, kit);
      else if (a === 'interact') triggerPlayerBossSkill(this, b, this.catBoss, 3, kit);
      return;
    }
    if (this.king && id === this.king.id) return this.kingAction(a, arg);
    const p = this.getPlayer(id);
    if (!p || this.over) return;
    if (a === 'dance') { const d = cleanDance(arg); p.dance = d && !p.down && !p.dead ? d : null; return; }
    if (a === 'ability' || a === 'dodge') p.dance = null;
    if (a === 'ability') this.useAbility(p);
    else if (a === 'dodge') { if (tryDodge(p, this.inputs.get(id))) { p.dodges++; p.invulnT = Math.max(p.invulnT, 0.26); this.emit({ type: 'sfx', s: 'dodge', x: p.x, y: p.y }); } }
    else if (a === 'interact') this.interact(p);
    else if (a === 'card') this.chooseCard(p, arg | 0);
    else if (a === 'victory') this.voteVictory(p, arg === 'continue' ? 'continue' : 'lobby');
    else if (a === 'gamble') this.spinGamble(p);
  }

  // ------------------------------------------------------------ Roleta do Risco
  spinGamble(p) {
    if (this.phase !== 'cards' || this.wave < GAMBLE_MIN_WAVE || p.dead || p.down) return;
    if (p.spunWave === this.wave) return;
    // só UMA aposta por onda para o time todo: o primeiro que girar fica com a vez
    const other = this.players.find(o => o !== p && o.spunWave === this.wave);
    if (other) { this.emit({ type: 'msg', pid: p.id, text: `${other.name} já apostou nesta onda!`, color: '#ff6060' }); return; }
    const cost = gambleCost(this.wave);
    if (p.bones < cost) { this.emit({ type: 'msg', pid: p.id, text: 'Ossinhos insuficientes para girar!', color: '#ff6060' }); return; }
    p.bones -= cost;
    p.spunWave = this.wave;
    p.spins++;
    const idx = this.rng.weighted(GAMBLE_SLICES.map((s, i) => [i, s.weight]));
    const sl = GAMBLE_SLICES[idx];
    const ev = { type: 'gamble', pid: p.id, name: p.name, slice: idx, prize: sl.id, boss: !!sl.boss, cost };
    const J = p.jack;
    switch (sl.id) {
      case 'jackpot': {
        p.jackpots = (p.jackpots || 0) + 1;
        const w = WEAPON_MAP[p.weaponId];
        const canEvo = w.evo && !p.evolved.includes(p.weaponId);
        if (p.weaponLevel >= 5 && !canEvo) { J.dmg += 0.4; J.proj += 1; ev.extra = 'Arma já no máximo: +40% de dano e +1 projétil!'; }
        else {
          p.weaponLevel = 5;
          if (canEvo) { p.evolved.push(p.weaponId); p.evolutions++; }
        }
        break;
      }
      case 'fury': J.dmg += 0.5; break;
      case 'multi': J.proj += 1; J.rate += 0.2; break;
      case 'titan': J.hp += 0.4; J.armor += 0.1; p._healPct = 1; break;
      case 'storm': J.rate += 0.35; J.cdr = 1 - (1 - J.cdr) * 0.7; break;
      case 'lucky': J.crit += 0.12; J.critDmg += 0.5; break;
      case 'pot': p.bones += cost * 3; break;
      case 'boss': {
        p.spinBosses++;
        // no máximo 1 chefe extra por onda; quem tirar CHEFE ganha uma carta comum de consolação
        if (!this.gambleBoss) { this.gambleBoss = this.pickGambleBoss(this.wave + 1); ev.summoned = true; ev.bossName = enemyDef(this.gambleBoss).name; }
        const pool = CARDS.filter(c => (c.rarity === 'comum' || c.rarity === 'incomum') && !(c.coopOnly && this.players.length < 2));
        const c = this.rng.pick(pool);
        c.apply(p.mods, p); p.taken.push(c.id);
        ev.consolation = c.name;
        this.updateSynergies(p);
        break;
      }
      default: break;
    }
    // sorte tem preço: cada giro da roleta (inclusive tirar CHEFE!) deixa as próximas ondas e chefes mais fortes
    this.luckHeat += sl.boss ? 0.8 : sl.id === 'jackpot' ? 2 : sl.id === 'pot' ? 0.5 : 1;
    ev.heat = true;
    computeStats(p, this.ev);
    if (p._healPct) { this.healPlayer(p, p.maxHp * p._healPct); p._healPct = 0; }
    this.emit(ev);
    this.emit({ type: 'sfx', s: sl.boss ? 'boss' : 'evolve', x: p.x, y: p.y });
  }

  pickGambleBoss(n) {
    const pool = BOSSES.filter(b => (n < 10 ? b.mini : !b.mini) && (b.id !== 'rainha' || n >= 25));
    return this.rng.pick(pool).id;
  }

  // ------------------------------------------------------------ vitória (onda 20)
  voteVictory(p, choice) {
    if (this.phase !== 'victory') return;
    this.votes.set(p.id, choice);
    const tally = this.victoryTally();
    this.emit({ type: 'victory_votes', c: tally.c, l: tally.l, voters: tally.n });
    if (tally.c + tally.l >= tally.n) this.resolveVictory();
  }

  victoryTally() {
    const voters = this.players.filter(p => p.connected !== false);
    let c = 0, l = 0;
    for (const p of voters) { const v = this.votes.get(p.id); if (v === 'continue') c++; else if (v === 'lobby') l++; }
    return { c, l, n: Math.max(1, voters.length) };
  }

  resolveVictory() {
    const { c, l } = this.victoryTally();
    this.votes.clear();
    if (c > 0 && c >= l) {
      this.endless = true;
      this.phase = 'cards';
      this.phaseT = 0;
      this.emit({ type: 'endless' });
    } else {
      this.won = true;
      this.endGame();
    }
  }

  adminCmd(id, cmd, arg) {
    const p = this.getPlayer(id);
    if (!p || this.over) return;
    switch (cmd) {
      case 'god':
        p.godMode = !p.godMode;
        this.emit({ type: 'msg', pid: p.id, text: p.godMode ? '👑 MODO DEUS ATIVADO!' : 'Modo Deus desativado', color: '#ffd040' });
        break;
      case 'superDmg':
        p.superDmg = !p.superDmg;
        this.emit({ type: 'msg', pid: p.id, text: p.superDmg ? '👑 SUPER DANO (12X) ATIVADO!' : 'Super Dano desativado', color: '#ff8040' });
        break;
      case 'noCd':
        p.noCd = !p.noCd;
        if (p.noCd) { p.abilityCd = 0; p.dodgeCd = 0; }
        this.emit({ type: 'msg', pid: p.id, text: p.noCd ? '👑 HABILIDADE INFINITA ATIVADA!' : 'Recarga normal', color: '#80e8ff' });
        break;
      case 'heal':
        for (const q of this.players) {
          if (q.down || q.dead) this.revivePlayer(q, p, 1);
          else this.healPlayer(q, q.maxHp);
        }
        this.emit({ type: 'msg', pid: p.id, text: '👑 VIDA 100% RESTAURADA!', color: '#60ff90' });
        break;
      case 'evolve': {
        const w = WEAPON_MAP[p.weaponId];
        if (w?.evo && !p.evolved.includes(p.weaponId)) {
          p.evolved.push(p.weaponId);
          p.evolutions++;
          computeStats(p, this.ev);
          this.emit({ type: 'msg', pid: p.id, text: `👑 EVOLUÇÃO: ${w.evo.name.toUpperCase()}!`, color: '#ff4f8b', big: true });
          this.emit({ type: 'sfx', s: 'evolve', x: p.x, y: p.y });
        }
        break;
      }
      case 'card':
        p.pendingPicks++;
        this.offerCards(p);
        break;
      case 'nuke':
        for (const e of [...this.enemies]) if (!e.dead) this.killEnemy(e, p);
        this.emit({ type: 'shake', v: 12 });
        break;
      case 'skipWave':
        this.spawnQueue = [];
        for (const e of [...this.enemies]) if (!e.dead) this.killEnemy(e, p);
        if (this.phase === 'countdown') this.countdown = 0;
        else if (this.phase === 'combat') this.clearWave();
        break;
      case 'jump5':
        this.wave += 4;
        this.spawnQueue = [];
        for (const e of [...this.enemies]) if (!e.dead) this.killEnemy(e, p);
        if (this.phase === 'combat') this.clearWave();
        else { this.phase = 'countdown'; this.countdown = 0.1; }
        break;
      case 'spawnBoss': {
        const bType = String(arg || 'rei_maine');
        const s = this.farSpawn(100);
        this.spawnEnemy(bType, s.x, s.y);
        break;
      }
      case 'setWeapon':
        if (WEAPON_MAP[arg]) {
          p.weaponId = arg;
          p.weaponLevel = 5;
          computeStats(p, this.ev);
          p.fireCd = 0;
          this.emit({ type: 'msg', pid: p.id, text: `👑 ARMA: ${WEAPON_MAP[arg].name.toUpperCase()} ★5`, color: '#ffd040' });
        }
        break;
      case 'setDog':
        if (DOG_MAP[arg]) {
          p.dogId = arg;
          computeStats(p, this.ev);
          p.hp = p.maxHp;
          p.abilityCd = 0;
          this.emit({ type: 'msg', pid: p.id, text: `👑 RAÇA: ${DOG_MAP[arg].name.toUpperCase()}`, color: '#80ffb0' });
        }
        break;
      default: break;
    }
  }

  useAbility(p) {
    if (p.down || p.dead || p.abilityCd > 0) return false;
    const dog = DOG_MAP[p.dogId];
    const fn = ABILITIES[dog.ability.id];
    if (!fn) return false;
    const hadDash = p.dashT > 0;
    fn(this, p, 1 + (p.capMods || p.mods).abilityPow);
    if (p.dashT > 0 && !hadDash) p.dashSeq = (p.dashSeq || 0) + 1;
    p.abilityCd = p.abilityMax;
    p.abilitiesUsed++;
    this.emit({ type: 'ability', pid: p.id, ab: dog.ability.id, name: dog.ability.name, x: p.x, y: p.y });
    return true;
  }

  interact(p) {
    let best = null, bd = 26;
    for (const k of this.pickups) {
      if (k.kind !== 'crate') continue;
      const d = Math.hypot(k.x - p.x, k.y - p.y);
      if (d < bd) { bd = d; best = k; }
    }
    if (!best) return;
    const old = p.weaponId;
    p.weaponId = best.wid;
    best.wid = old; best.t = 40;
    best.rar = WEAPON_MAP[old].rarity;
    computeStats(p, this.ev);
    p.fireCd = 0.2;
    this.emit({ type: 'msg', pid: p.id, text: `NOVA ARMA: ${WEAPON_MAP[p.weaponId].name.toUpperCase()}`, color: RARITIES[WEAPON_MAP[p.weaponId].rarity].color });
    this.emit({ type: 'sfx', s: 'equip', x: p.x, y: p.y });
  }

  teleportPlayer(p, x, y) {
    p.x = x; p.y = y; collideCircle(this.map, p, p.r);
    p.tp = (p.tp || 0) + 1;
  }

  pushPlayer(p, vx, vy) {
    p.x += vx * 0.08; p.y += vy * 0.08; collideCircle(this.map, p, p.r);
    p.tp = (p.tp || 0) + 1;
  }

  healPlayer(p, amt) {
    if (p.dead || p.down) return;
    if (this.ev.noHeal) return;
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + amt);
    if (p.hp - before >= 1) this.emit({ type: 'healnum', x: p.x, y: p.y - 10, v: Math.round(p.hp - before) });
  }

  damagePlayer(p, amount, src) {
    if (p.down || p.dead || this.over || p.godMode || p.connected === false) return false;
    if (p.invulnT > 0 || p.dodgeT > 0 || p.vortexT > 0 || p.jumpT > 0) return false;
    if (p.shieldT > 0) { this.emit({ type: 'shield', x: p.x, y: p.y }); p.invulnT = 0.3; return false; }
    const dmg = amount * (1 - p.armor);
    p.hp -= dmg;
    if (this.catBoss) this.catBoss.dmgDealt += dmg;
    p.invulnT = 0.55; p.flashT = 0.2;
    this.emit({ type: 'hurt', pid: p.id, x: p.x, y: p.y, v: Math.round(dmg) });
    if (p.hp <= 0) {
      p.hp = 0;
      if (this.catBoss) this.catBoss.kills++;
      const others = this.players.filter(q => q !== p && !q.down && !q.dead);
      if (others.length) {
        p.down = true; p.downT = 25; p.reviveP = 0;
        this.emit({ type: 'down', pid: p.id, name: p.name, x: p.x, y: p.y });
      } else {
        p.dead = true;
        this.emit({ type: 'dead', pid: p.id, x: p.x, y: p.y });
        // quem estava caído também cai de vez
        for (const q of this.players) if (q.down) { q.down = false; q.dead = true; }
      }
    }
    return true;
  }

  revivePlayer(q, by, pct = 0.4) {
    q.down = false; q.dead = false; q.reviveP = 0;
    q.hp = Math.max(1, q.maxHp * pct);
    q.invulnT = 2;
    if (by && by !== q) by.revives++;
    this.emit({ type: 'revived', pid: q.id, by: by ? by.id : null, x: q.x, y: q.y, name: q.name });
  }

  // ------------------------------------------------------------ inimigos
  spawnEnemy(type, x, y, opts = {}) {
    const def = enemyDef(type);
    if (!def) return null;
    // invocados (chefes, gatos que se dividem) ignoravam o limite da onda e chegavam a 250+ gatos:
    // travava o servidor e o celular. Limite duro para eles.
    if (opts.summoned && this.enemies.length >= 150 + 20 * Math.max(0, this.players.length - 1)) return null;
    const sc = this.sc;
    const isBoss = !!def.attacks;
    const elite = !isBoss && !opts.summoned && opts.elite;
    const hpMul = isBoss ? sc.bossHp : sc.hp;
    const e = {
      id: this.nextId++, type, def, x, y, vx: 0, vy: 0, kx: 0, ky: 0,
      r: def.r * (elite ? 1.25 : 1), hp: 0, maxHp: Math.round(def.hp * hpMul * (elite ? 3 : 1)),
      speed: def.speed * sc.speed * (this.ev.enemySpeedMul || 1) * (isBoss ? 1 : (0.92 + this.rng() * 0.16)),
      dmg: def.dmg * (isBoss ? (sc.bossDmg || sc.dmg) : sc.dmg) * (elite ? 1.3 : 1),
      t: this.rng() * 10, atkCd: 0.5, shotCd: 0.8 + this.rng() * 1.5, skillCd: 1 + this.rng() * 2,
      state: 'move', stateT: 0, facing: 1, flashT: 0,
      frozenT: 0, bubbleT: 0, slipT: 0, stunT: 0, markT: 0, burnT: 0, burnDps: 0, burnBy: null,
      elite, boss: isBoss, mini: !!def.mini, invis: false, summoned: !!opts.summoned,
    };
    if (this.ev.enemyHpMul) e.maxHp = Math.round(e.maxHp * this.ev.enemyHpMul);
    if (elite && this.rng() < 0.35) {
      const af = ELITE_AFFIXES[Math.floor(this.rng() * ELITE_AFFIXES.length)];
      e.eliteName = ELITE_NAMES[Math.floor(this.rng() * ELITE_NAMES.length)];
      e.affix = af.id; e.affixColor = af.color;
      if (af.speed) e.speed *= af.speed;
      if (af.hp) e.maxHp = Math.round(e.maxHp * af.hp);
      if (af.r) e.r *= af.r;
      if (af.regen) e.regen = af.regen;
      if (af.vamp) e.vamp = true;
      if (af.boomOnDeath) e.boomOnDeath = true;
      e.named = true;
      this.emit({ type: 'msg', text: `${e.eliteName} (${af.name}) apareceu!`, color: af.color });
    }
    if (opts.golden) { e.golden = true; e.goldT = 11; e.maxHp = Math.round(e.maxHp * 1.6); e.speed *= 1.35; }
    if (isBoss) {
      // Chefes (inclusive os invocados na Roleta do Risco!) sobem de vida a cada aparição
      const tier = def.mini ? 'mini' : 'main';
      if (opts.gamble) {
        // chefe da Roleta: mais forte a cada vez, pelo menos igual ao último chefe do mesmo tipo,
        // mas NÃO entra na "escada" — senão cada roleta inflava todos os chefes seguintes (bola de neve)
        // Vida bem menor que um chefe da onda: ele vem JUNTO com a onda normal (às vezes até com outro chefe).
        // Começa em 55% da vida base e sobe só 5% por roleta (máx. 80%); sem piso do último chefe,
        // que fazia o chefe da roleta nascer com a vida inflada pela "escada" dos chefes.
        this.gambleBossCount = (this.gambleBossCount || 0) + 1;
        e.maxHp = Math.round(e.maxHp * Math.min(0.8, 0.55 + 0.05 * (this.gambleBossCount - 1)));
        if (this.lastBossHp[tier]) e.maxHp = Math.min(e.maxHp, Math.round(this.lastBossHp[tier] * 0.7));
      } else {
        const stepMul = def.mini ? 1.25 : 1.3;
        e.maxHp = Math.max(e.maxHp, Math.round(this.lastBossHp[tier] * stepMul));
        this.lastBossHp[tier] = e.maxHp;
      }
    }
    e.hp = e.maxHp;
    if (isBoss) {
      e.atk = null; e.atkIdx = -1; e.gap = 2; e.phase = 1; e.armor = !!def.armored;
      this.boss = e;
      this.emit({ type: 'boss', name: def.name, title: def.title, id: type, mini: !!def.mini });
    }
    this.enemies.push(e);
    return e;
  }

  enemiesNear(x, y, r) {
    const out = [];
    const r2 = r * r;
    const x0 = Math.floor((x - r) / GRID), x1 = Math.floor((x + r) / GRID);
    const y0 = Math.floor((y - r) / GRID), y1 = Math.floor((y + r) / GRID);
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
      const cell = this.grid.get(gx * 1000 + gy);
      if (!cell) continue;
      for (const e of cell) {
        if (e.dead) continue;
        const dx = e.x - x, dy = e.y - y, rr = r + e.r;
        if (dx * dx + dy * dy <= Math.max(r2, rr * rr)) out.push(e);
      }
    }
    return out;
  }

  rebuildGrid() {
    this.grid.clear();
    for (const e of this.enemies) {
      if (e.dead) continue;
      // inimigos grandes entram em várias células
      const x0 = Math.floor((e.x - e.r) / GRID), x1 = Math.floor((e.x + e.r) / GRID);
      const y0 = Math.floor((e.y - e.r) / GRID), y1 = Math.floor((e.y + e.r) / GRID);
      for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
        const k = gx * 1000 + gy;
        let c = this.grid.get(k);
        if (!c) { c = []; this.grid.set(k, c); }
        c.push(e);
      }
    }
  }

  separation(e) {
    let sx = 0, sy = 0;
    const gx = Math.floor(e.x / GRID), gy = Math.floor(e.y / GRID);
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const c = this.grid.get((gx + ox) * 1000 + gy + oy);
      if (!c) continue;
      for (const o of c) {
        if (o === e || o.dead) continue;
        const dx = e.x - o.x, dy = e.y - o.y, rr = e.r + o.r;
        const d2 = dx * dx + dy * dy;
        if (d2 < rr * rr && d2 > 0.001) {
          const d = Math.sqrt(d2), f = (rr - d) / rr;
          const w = o.boss ? 2.5 : 1;
          sx += dx / d * f * 60 * w; sy += dy / d * f * 60 * w;
        }
      }
    }
    return { x: sx, y: sy };
  }

  nearestPlayer(x, y) {
    let best = null, bd = Infinity;
    for (const p of this.players) {
      if (p.down || p.dead || p.connected === false) continue;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  hasLOS(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 12);
    for (let i = 1; i < n; i++) if (pointBlocked(this.map, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)) return false;
    return true;
  }

  knock(e, kx, ky) {
    const res = e.boss ? 0.08 : e.def.behavior === 'tank' || e.r > 8 ? 0.45 : 1;
    e.kx += kx * res; e.ky += ky * res;
  }

  damageEnemy(e, amount, p, o = {}) {
    if (e.dead || amount <= 0) return;
    if (e.invis && !o.dot) return;
    let dmg = amount;
    let crit = false;
    if (p && !o.noCrit) {
      const cc = p.crit + (p.buffs.crit > 0 ? 0.5 : 0) + (o.extraCrit || 0);
      if (o.forceCrit || this.rng() < cc) { crit = true; dmg *= p.critDmg; }
    }
    if (e.markT > 0) dmg *= 1.6;
    if (e.state === 'flop') dmg *= 0.1;
    if (e.boss && e.armor) dmg *= 0.4;
    if (e.frozenT > 0 && !e.boss) dmg *= 1.25;
    e.hp -= dmg;
    e.flashT = 0.09;
    if (p) p.dmgDealt += dmg;
    if (!o.silent) this.emit({ type: 'hit', x: e.x, y: e.y - e.r, v: Math.round(dmg), c: crit ? 1 : 0, pid: p ? p.id : 0 });
    else if (o.dot) { e._dotAcc = (e._dotAcc || 0) + dmg; if (e._dotAcc > 8) { this.emit({ type: 'hit', x: e.x, y: e.y - e.r, v: Math.round(e._dotAcc), c: 0, dot: 1 }); e._dotAcc = 0; } }
    if (e.hp <= 0) this.killEnemy(e, p);
  }

  killEnemy(e, p) {
    if (e.dead) return;
    e.dead = true;
    this.totalKilled++;
    const def = e.def;
    if (e.golden) {
      const v = 15 + this.wave * 6;
      for (let i = 0; i < 10; i++) this.addPickup('bone', e.x, e.y, v, 30);
      this.addPickup('heart', e.x, e.y, 1);
      this.emit({ type: 'msg', text: `${p ? p.name : 'Alguém'} pegou o GATO DOURADO!`, color: '#ffd040', big: true });
    }
    if (e.boomOnDeath) this.explodeAt(e.x, e.y, 34, 0, null, { color: '#ff6040' }), this.explodeHurtPlayers(e.x, e.y, 34, e.dmg * 1.2);
    const waveMul = 1 + this.wave * 0.02;
    const pts = Math.round(def.score * waveMul * (e.elite ? 3 : 1));
    this.score += pts;
    if (p) {
      p.kills++; p.score += pts;
      p.killsByType[e.type] = (p.killsByType[e.type] || 0) + 1;
      if ((p.capMods || p.mods).lifesteal) this.healPlayer(p, (p.capMods || p.mods).lifesteal);
    }
    // drops
    const boneVal = def.bones * (1 + this.wave * 0.035) * (e.elite ? 4 : 1);
    let nb = Math.floor(boneVal) + (this.rng() < boneVal % 1 ? 1 : 0);
    if (e.boss) nb = Math.round(def.bones * (1 + this.wave * 0.02));
    const chunks = Math.min(nb, e.boss ? 14 : 4);
    for (let i = 0; i < chunks; i++) {
      const v = Math.floor(nb / chunks) + (i < nb % chunks ? 1 : 0);
      if (v > 0) this.addPickup('bone', e.x, e.y, v, e.boss ? 60 : 20);
    }
    const xpv = (def.xp || 1) * (e.elite ? 4 : 1);
    this.addPickup('xp', e.x, e.y, xpv, 0);
    const luck = p ? p.luck : 0;
    if (this.rng() < 0.025 * (1 + luck)) this.addPickup('heart', e.x, e.y, 25, 0);
    if (e.boss || e.elite || this.rng() < 0.006 * (1 + luck)) this.dropCrate(e.x, e.y, luck + (e.boss ? 1.5 : e.elite ? 0.6 : 0));
    if (e.elite && this.rng() < 0.3) this.addPickup('magnet', e.x + 6, e.y, 1, 0);
    // tricolor: se divide
    if (def.behavior === 'splitter' && !e.summoned) {
      for (let i = 0; i < 2; i++) this.spawnEnemy('gatinho', e.x + (i ? 6 : -6), e.y, { summoned: true });
    }
    if (e.boss) {
      this.emit({ type: 'boss_dead', name: def.name, x: e.x, y: e.y, mini: !!def.mini });
      for (const q of this.players) { q.bosses++; q.bossTypes = q.bossTypes || {}; q.bossTypes[e.type] = (q.bossTypes[e.type] || 0) + 1; if (!def.mini) q.bossKills++; if (e.type === 'rainha') q.queenKills++; }
      this.explodeAt(e.x, e.y, def.mini ? 28 : 40, 0, null, { color: '#ffe0a0' });
      this.emit({ type: 'shake', v: def.mini ? 3 : 5 });
      if (this.boss === e) this.boss = this.enemies.find(o => o.boss && !o.dead && o !== e) || null;
      // morte do chefe derruba os invocados
      for (const o of this.enemies) if (o.summoned && !o.dead) { o.dead = true; this.emit({ type: 'kill', x: o.x, y: o.y, t: o.type }); }
    }
    this.emit({ type: 'kill', x: e.x, y: e.y, t: e.type, el: e.elite ? 1 : 0, pid: p ? p.id : 0, f: e.facing < 0 ? -1 : 1 });
  }

  dropCrate(x, y, luck) {
    const entries = WEAPONS.filter(w => !this.ev.forceWeapon).map(w => {
      const r = RARITIES[w.rarity];
      return [w, r.weight * (1 + luck * r.tier * 0.6)];
    });
    if (!entries.length) return;
    const w = this.rng.weighted(entries);
    this.pickups.push({ id: this.nextId++, kind: 'crate', x, y, v: 1, wid: w.id, rar: w.rarity, t: 40, vx: 0, vy: 0 });
  }

  addPickup(kind, x, y, v, t) {
    const a = this.rng() * TAU, s = 30 + this.rng() * 60;
    this.pickups.push({ id: this.nextId++, kind, x, y, v, t: t || (kind === 'bone' ? 25 : 0), vx: Math.cos(a) * s, vy: Math.sin(a) * s, magnetTo: null });
  }

  // ------------------------------------------------------------ projéteis
  spawnProj(o) {
    const pr = {
      id: this.nextId++, owner: o.owner, pid: o.pid || 0, kind: o.kind, x: o.x, y: o.y, vx: o.vx, vy: o.vy,
      dmg: o.dmg, life: o.life, maxLife: o.life, r: o.r || 3, pierce: o.pierce || 0, bounce: o.bounce || 0,
      explode: o.explode || null, slip: o.slip || 0, bubble: o.bubble || 0, boomerang: !!o.boomerang, cloud: o.cloud || null,
      burn: o.burn || null, homing: o.homing || 0, knock: o.knock || 0, split: o.split || null, accel: o.accel || 0,
      grow: o.grow || 0, stun: o.stun || 0, trail: o.trail || null, trailAcc: 0, hitExplode: o.hitExplode || null,
      freeze: o.freeze || 0, explosive: o.explosive || 0, child: !!o.child, hit: null, returning: false, target: null, retarget: 0,
      rar: o.rar || null, extraCrit: o.extraCrit || 0, lob: o.lob || null,
    };
    this.projectiles.push(pr);
    return pr;
  }

  enemyShot(e, kind, a, speed, dmg) {
    this.spawnProj({ owner: 'e', kind, x: e.x, y: e.y - 2, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, dmg, life: 3.2, r: kind === 'orb' || kind === 'yarn' ? 4 : 3 });
  }

  // projétil em arco com aviso no chão (gato branco, tanque)
  lob(e, tx, ty, delay, r, dmg, kind = 'yarn') {
    this.warnCircle(tx, ty, r, delay, dmg, { fx: kind === 'shell' || kind === 'rocket' ? 'boom' : 'yarn' });
    this.spawnProj({ owner: 'e', kind, x: e.x, y: e.y - 4, vx: (tx - e.x) / delay, vy: (ty - e.y) / delay, dmg: 0, life: delay, r: 3,
      lob: { sx: e.x, sy: e.y, tx, ty, d: delay } });
  }

  warnCircle(x, y, r, t, dmg, extra = {}) {
    return this.addZone({ kind: 'warn_circle', x, y, r, t, dmg, owner: 'e', ...extra });
  }

  addZone(z) {
    z.id = this.nextId++; z.max = z.t;
    this.zones.push(z);
    return z;
  }

  addAlly(a) {
    a.id = this.nextId++; a.facing = 1; a.cd = a.cd || 0; a.max = a.t;
    this.allies.push(a);
  }

  explodeAt(x, y, r, dmg, p, o = {}) {
    if (dmg > 0 || o.knock) {
      for (const e of this.enemiesNear(x, y, r)) {
        const dx = e.x - x, dy = e.y - y, d = Math.hypot(dx, dy) || 1;
        if (dmg > 0) this.damageEnemy(e, dmg * (1 - 0.4 * Math.min(1, d / r)), p, { noCrit: !p });
        if (o.knock) this.knock(e, dx / d * o.knock, dy / d * o.knock);
        if (o.bubble && !e.boss) e.bubbleT = Math.max(e.bubbleT, o.bubble);
        if (o.freeze && !e.boss) e.frozenT = Math.max(e.frozenT, o.freeze);
      }
    }
    if (o.pushPlayers) for (const q of this.alivePlayers()) {
      const dx = q.x - x, dy = q.y - y, d = Math.hypot(dx, dy) || 1;
      if (d < r * 1.6) this.pushPlayer(q, dx / d * (o.knock || 200), dy / d * (o.knock || 200));
    }
    this.emit({ type: 'explode', x, y, r, c: o.color || '#ffa030', st: o.style ? 1 : 0, du: o.dust ? 1 : 0 });
  }

  firePlayer(p) {
    const w = p.weapon;
    const extra = (p.capMods || p.mods).proj;
    const count = (w.count || 1) + extra;
    const dmgMul = p.dmgMul * (p.buffs.dmg > 0 ? (p.buffs.dmgMul || 1.4) : 1) * (p.superDmg ? 12 : 1);
    const range = w.range * p.rangeMul;
    const size = (w.size || 1) * (1 + (p.capMods || p.mods).psize);
    const baseA = p.aim;
    let side = 0;
    if (w.dual) { p.dualSide = -p.dualSide; side = p.dualSide * 4; }
    for (let i = 0; i < count; i++) {
      let a = baseA;
      if (w.count > 1 || (w.spread > 0.3 && count > 1)) a += (this.rng() - 0.5) * w.spread * 2 * (w.count > 1 ? 1 : 0.5) + (w.count > 1 ? 0 : (i - (count - 1) / 2) * 0.14);
      else if (count > 1) a += (i - (count - 1) / 2) * Math.max(0.12, (w.spread || 0) * 1.4) + (this.rng() - 0.5) * (w.spread || 0);
      else a += (this.rng() - 0.5) * (w.spread || 0) * 2;
      if (p.buffs.frenzy > 0) a += (this.rng() - 0.5) * 0.12;
      const speed = w.speed * (0.94 + this.rng() * 0.12);
      const ox = Math.cos(baseA) * 10 - Math.sin(baseA) * side, oy = Math.sin(baseA) * 10 + Math.cos(baseA) * side - 3;
      this.spawnProj({
        owner: 'p', pid: p.id, kind: w.kind, x: p.x + ox, y: p.y + oy, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        dmg: w.dmg * dmgMul, life: range / w.speed, r: 3 * size, pierce: (w.pierce || 0) + (p.capMods || p.mods).pierce, bounce: w.bounce || 0,
        explode: w.explode ? { ...w.explode, dmg: w.explode.dmg * dmgMul } : null, slip: w.slip, bubble: w.bubble, boomerang: w.boomerang,
        cloud: w.cloud ? { ...w.cloud, dps: w.cloud.dps * dmgMul } : null, burn: w.burn ? { ...w.burn, dps: w.burn.dps * dmgMul } : null,
        homing: w.homing, knock: w.knock, split: w.split, accel: w.accel, grow: w.grow, stun: w.stun, trail: w.trail,
        hitExplode: w.hitExplode, freeze: (p.capMods || p.mods).freeze, explosive: (p.capMods || p.mods).explosive, rar: w.rarity, blue: w.blue,
      });
    }
    this.emit({ type: 'shoot', pid: p.id, w: p.weaponId, x: p.x, y: p.y, a: baseA, ev: w.evolved ? 1 : 0 });
  }

  projImpact(pr, x, y, atEnd) {
    if (pr.explode) {
      const p = this.getPlayer(pr.pid);
      this.explodeAt(x, y, pr.explode.r, pr.explode.dmg, p, { color: pr.explode.color, bubble: pr.explode.bubble });
      this.emit({ type: 'sfx', s: 'boom', x, y, small: pr.explode.r < 30 ? 1 : 0 });
    }
    if (pr.cloud) this.addZone({ kind: 'fart', x, y, r: pr.cloud.r, t: pr.cloud.t, dps: pr.cloud.dps, pull: pr.cloud.pull || 0, pid: pr.pid, color: pr.cloud.pull ? '#80ff40' : '#a0c040' });
    if (pr.split && !pr.child) {
      const s = pr.split, n = s.n;
      const off = this.rng() * TAU;
      for (let i = 0; i < n; i++) {
        const a = off + (i / n) * TAU, sp = 200;
        this.spawnProj({ owner: 'p', pid: pr.pid, kind: s.kind || pr.kind, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg: s.dmg,
          life: 0.45, r: 2.5, child: true, explode: s.explode || null, homing: s.homing || 0, pierce: s.pierce || 0, rar: pr.rar });
      }
    }
  }

  updateProjectiles(dt) {
    const map = this.map;
    for (const pr of this.projectiles) {
      if (pr.dead) continue;
      pr.life -= dt;
      if (pr.lob) { // projétil em arco: só visual, o dano vem da zona de aviso
        pr.x += pr.vx * dt; pr.y += pr.vy * dt;
        if (pr.life <= 0) pr.dead = true;
        continue;
      }
      if (pr.accel) {
        const sp = Math.hypot(pr.vx, pr.vy), ns = Math.min(sp + pr.accel * dt, 600);
        pr.vx *= ns / sp; pr.vy *= ns / sp;
      }
      if (pr.grow) pr.r = Math.min(pr.r + pr.grow * dt * 8, 18);
      if (pr.homing && pr.owner === 'p') {
        pr.retarget -= dt;
        if (pr.retarget <= 0 || (pr.target && pr.target.dead)) {
          pr.retarget = 0.2;
          let best = null, bd = 170 * 170;
          for (const e of this.enemiesNear(pr.x, pr.y, 170)) {
            if (e.invis || (pr.hit && pr.hit.has(e.id))) continue;
            const d = (e.x - pr.x) ** 2 + (e.y - pr.y) ** 2;
            if (d < bd) { bd = d; best = e; }
          }
          pr.target = best;
        }
        if (pr.target) {
          const sp = Math.hypot(pr.vx, pr.vy);
          const cur = Math.atan2(pr.vy, pr.vx), want = Math.atan2(pr.target.y - pr.y, pr.target.x - pr.x);
          let d = ((want - cur + Math.PI * 3) % TAU) - Math.PI;
          const turn = Math.max(-pr.homing * dt, Math.min(pr.homing * dt, d));
          pr.vx = Math.cos(cur + turn) * sp; pr.vy = Math.sin(cur + turn) * sp;
        }
      }
      if (pr.boomerang) {
        if (!pr.returning && pr.life < pr.maxLife * 0.5) { pr.returning = true; pr.hit = null; }
        if (pr.returning) {
          const o = this.getPlayer(pr.pid);
          if (o) {
            const sp = Math.hypot(pr.vx, pr.vy), dx = o.x - pr.x, dy = o.y - pr.y, d = Math.hypot(dx, dy) || 1;
            pr.vx += (dx / d * sp - pr.vx) * Math.min(1, dt * 6); pr.vy += (dy / d * sp - pr.vy) * Math.min(1, dt * 6);
            if (d < 10) { pr.dead = true; continue; }
            pr.life = Math.max(pr.life, 0.1);
          }
        }
      }
      const x0 = pr.x, y0 = pr.y;
      pr.x += pr.vx * dt; pr.y += pr.vy * dt;
      if (pr.trail) {
        pr.trailAcc += dt;
        if (pr.trailAcc > 0.12) { pr.trailAcc = 0; this.addZone({ kind: 'cheese', x: pr.x, y: pr.y, r: pr.trail.r, t: pr.trail.t, dps: pr.trail.dps, pid: pr.pid, slow: pr.trail.slow }); }
      }
      if (pr.x < -20 || pr.y < -20 || pr.x > map.w + 20 || pr.y > map.h + 20) { pr.dead = true; continue; }
      if (pointBlocked(map, pr.x, pr.y) && pr.kind !== 'sonic') {
        if (pr.boomerang && !pr.returning) { pr.returning = true; pr.hit = null; continue; }
        if (pr.owner === 'p') this.projImpact(pr, x0, y0, true);
        this.emit({ type: 'spark', x: x0, y: y0, k: pr.kind });
        pr.dead = true; continue;
      }
      if (pr.owner === 'p') this.projHitEnemies(pr, x0, y0);
      else this.projHitPlayers(pr);
      if (!pr.dead && pr.life <= 0) {
        if (pr.owner === 'p' && (pr.explode || pr.cloud || pr.split)) this.projImpact(pr, pr.x, pr.y, true);
        pr.dead = true;
      }
    }
    this.projectiles = this.projectiles.filter(p => !p.dead);
  }

  projHitEnemies(pr, x0, y0) {
    const mx = (x0 + pr.x) / 2, my = (y0 + pr.y) / 2;
    const segLen = Math.hypot(pr.x - x0, pr.y - y0);
    const cands = this.enemiesNear(mx, my, segLen / 2 + pr.r + 4);
    if (!cands.length) return;
    const p = this.getPlayer(pr.pid);
    // ordena pelo mais próximo da origem para perfuração correta
    if (cands.length > 1) cands.sort((a, b) => ((a.x - x0) ** 2 + (a.y - y0) ** 2) - ((b.x - x0) ** 2 + (b.y - y0) ** 2));
    for (const e of cands) {
      if (pr.dead) break;
      if (e.dead || e.invis) continue;
      if (pr.hit && pr.hit.has(e.id)) continue;
      if (segCircle(x0, y0, pr.x, pr.y, e.x, e.y, e.r + pr.r)) {
        if (!pr.hit) pr.hit = new Set();
        pr.hit.add(e.id);
        this.damageEnemy(e, pr.dmg, p, { extraCrit: pr.extraCrit });
        if (pr.knock && !e.dead) { const sp = Math.hypot(pr.vx, pr.vy) || 1; this.knock(e, pr.vx / sp * pr.knock, pr.vy / sp * pr.knock); }
        if (!e.dead) {
          if (pr.slip && this.rng() < pr.slip && !e.boss) { e.slipT = 0.9; this.emit({ type: 'slip', x: e.x, y: e.y }); }
          if (pr.bubble && !e.boss) e.bubbleT = Math.max(e.bubbleT, pr.bubble);
          if (pr.burn) { e.burnT = pr.burn.t; e.burnDps = pr.burn.dps; e.burnBy = p; }
          if (pr.stun && !e.boss) e.stunT = Math.max(e.stunT, pr.stun);
          if (pr.freeze && this.rng() < pr.freeze) e.frozenT = Math.max(e.frozenT, e.boss ? 0.4 : 1.5);
        }
        if (pr.hitExplode) this.explodeAt(e.x, e.y, pr.hitExplode.r, pr.hitExplode.dmg * (p ? p.dmgMul : 1), p, { color: '#80c0ff' });
        if (pr.explosive && this.rng() < pr.explosive) this.explodeAt(e.x, e.y, 24, pr.dmg * 0.8, p, p && p.synFlags && p.synFlags.frostboom ? { color: '#80e0ff', freeze: 1.2 } : { color: '#ff9040' });
        if (pr.bounce > 0) {
          pr.bounce--;
          let best = null, bd = 160 * 160;
          for (const o of this.enemiesNear(e.x, e.y, 160)) {
            if (o === e || o.invis || pr.hit.has(o.id)) continue;
            const d = (o.x - e.x) ** 2 + (o.y - e.y) ** 2;
            if (d < bd) { bd = d; best = o; }
          }
          if (best) {
            const sp = Math.hypot(pr.vx, pr.vy), d = Math.sqrt(bd) || 1;
            pr.x = e.x; pr.y = e.y;
            pr.vx = (best.x - e.x) / d * sp; pr.vy = (best.y - e.y) / d * sp;
            pr.life = Math.max(pr.life, d / sp + 0.15);
            this.emit({ type: 'sfx', s: 'boing_s', x: e.x, y: e.y });
            break;
          }
        }
        if (pr.pierce > 0) { pr.pierce--; continue; }
        this.projImpact(pr, pr.x, pr.y, false);
        pr.dead = true;
      }
    }
  }

  projHitPlayers(pr) {
    for (const p of this.players) {
      if (p.down || p.dead) continue;
      const d = Math.hypot(p.x - pr.x, p.y - pr.y);
      if (d < p.r + pr.r) {
        if (p.dodgeT > 0 || p.vortexT > 0 || p.jumpT > 0) continue; // atravessa durante a esquiva
        if (this.damagePlayer(p, pr.dmg, null) || p.shieldT > 0 || p.invulnT > 0) {
          pr.dead = true;
          this.emit({ type: 'spark', x: pr.x, y: pr.y, k: pr.kind });
        }
        return;
      }
    }
  }

  // ------------------------------------------------------------ zonas, aliados, coletáveis
  updateZones(dt) {
    for (const z of this.zones) {
      z.t -= dt;
      if (z.kind === 'heal') {
        for (const q of this.alivePlayers()) if (Math.hypot(q.x - z.x, q.y - z.y) < z.r) { const pr = this.ev.noHeal; this.ev.noHeal = false; this.healPlayer(q, q.maxHp * 0.07 * dt); this.ev.noHeal = pr; }
        continue;
      }
      if (z.kind === 'warn_circle') {
        if (z.t <= 0) {
          for (const p of this.alivePlayers()) if (Math.hypot(p.x - z.x, p.y - z.y) < z.r + p.r * 0.5) this.damagePlayer(p, z.dmg, null);
          this.emit({ type: 'explode', x: z.x, y: z.y, r: z.r, c: z.fx === 'energy' ? '#40f0ff' : z.fx === 'yarn' ? '#ff80c0' : z.fx === 'paw' ? '#c09060' : '#ff7030', du: z.fx === 'paw' ? 1 : 0, foe: 1 });
          if (z.fx === 'paw' || z.fx === 'boom') this.emit({ type: 'shake', v: 3 });
        }
      } else if (z.kind === 'fart' || z.kind === 'spark' || z.kind === 'cheese') {
        z.tick = (z.tick || 0) - dt;
        const p = this.getPlayer(z.pid);
        for (const e of this.enemiesNear(z.x, z.y, z.r)) {
          this.damageEnemy(e, z.dps * dt, p, { noCrit: true, silent: true, dot: true });
          if (z.pull) { const dx = z.x - e.x, dy = z.y - e.y, d = Math.hypot(dx, dy) || 1; e.x += dx / d * z.pull * dt; e.y += dy / d * z.pull * dt; }
        }
      } else if (z.kind === 'laser') {
        const ex = z.x + Math.cos(z.a) * z.len, ey = z.y + Math.sin(z.a) * z.len;
        for (const p of this.alivePlayers()) if (segCircle(z.x, z.y, ex, ey, p.x, p.y, p.r + z.wdt / 2)) this.damagePlayer(p, z.dps * 0.3, null);
      } else if (z.kind === 'car') {
        z.x += z.dx * dt; z.y += z.dy * dt;
        for (const p of this.alivePlayers()) if (Math.abs(p.x - z.x) < z.w / 2 + p.r && Math.abs(p.y - z.y) < z.h / 2 + p.r) {
          if (this.damagePlayer(p, 22, null)) {
            if (z.dx) this.pushPlayer(p, 0, (p.y < z.y ? -1 : 1) * 300); else this.pushPlayer(p, (p.x < z.x ? -1 : 1) * 300, 0);
          }
        }
        for (const e of this.enemiesNear(z.x, z.y, Math.max(z.w, z.h) / 2 + 4)) {
          if (Math.abs(e.x - z.x) < z.w / 2 + e.r && Math.abs(e.y - z.y) < z.h / 2 + e.r) {
            if (e._carHit !== z.id) {
              e._carHit = z.id; this.damageEnemy(e, 70, null, { noCrit: true });
              if (z.dx) this.knock(e, z.dx * 0.4, (e.y < z.y ? -1 : 1) * 200); else this.knock(e, (e.x < z.x ? -1 : 1) * 200, z.dy * 0.4);
            }
          }
        }
      } else if (z.kind === 'traffic_warn' && z.t <= 0) {
        const r = z.road;
        const car = r.horiz
          ? { kind: 'car', x: z.dir > 0 ? -40 : this.map.w + 40, y: r.y + (z.dir > 0 ? 10 : -10), dx: z.dir * 560, dy: 0, w: 34, h: 16, t: 3, v: z.v }
          : { kind: 'car', x: r.x + (z.dir > 0 ? -10 : 10), y: z.dir > 0 ? -40 : this.map.h + 40, dx: 0, dy: z.dir * 560, w: 16, h: 34, t: 3, v: z.v };
        this.addZone(car);
        this.emit({ type: 'sfx', s: 'car', x: this.map.w / 2, y: this.map.h / 2 });
      }
    }
    this.zones = this.zones.filter(z => z.t > 0);
  }

  updateAllies(dt) {
    for (const a of this.allies) {
      a.t -= dt; a.cd -= dt;
      if (a.kind === 'shepherd') {
        let best = null, bd = Infinity;
        for (const e of this.enemiesNear(a.x, a.y, 220)) { if (e.invis) continue; const d = (e.x - a.x) ** 2 + (e.y - a.y) ** 2; if (d < bd) { bd = d; best = e; } }
        if (!best) { const o = this.getPlayer(a.owner); if (o) best = { x: o.x + 14, y: o.y, r: 0, fake: true }; }
        if (best) {
          const dx = best.x - a.x, dy = best.y - a.y, d = Math.hypot(dx, dy) || 1;
          if (d > (best.r || 0) + 5) { a.x += dx / d * a.speed * dt; a.y += dy / d * a.speed * dt; }
          a.facing = dx < 0 ? -1 : 1; a.moving = d > 8;
          if (!best.fake && d < best.r + 9 && a.cd <= 0) {
            a.cd = 0.45;
            this.damageEnemy(best, a.dmg, this.getPlayer(a.owner), { noCrit: true });
            this.knock(best, dx / d * 60, dy / d * 60);
          }
          collideCircle(this.map, a, 5);
        }
      } else if (a.kind === 'turret') {
        let best = null, bd = 210 * 210;
        for (const e of this.enemiesNear(a.x, a.y, 210)) { if (e.invis) continue; const d = (e.x - a.x) ** 2 + (e.y - a.y) ** 2; if (d < bd) { bd = d; best = e; } }
        if (best) {
          a.aim = Math.atan2(best.y - a.y, best.x - a.x); a.facing = Math.cos(a.aim) < 0 ? -1 : 1;
          if (a.cd <= 0) {
            a.cd = 0.22;
            const o = this.getPlayer(a.owner);
            this.spawnProj({ owner: 'p', pid: a.owner, kind: 'treat', x: a.x, y: a.y - 6, vx: Math.cos(a.aim) * 320, vy: Math.sin(a.aim) * 320,
              dmg: a.dmg * (o ? o.dmgMul : 1), life: 0.75, r: 2.5 });
            this.emit({ type: 'sfx', s: 'turret', x: a.x, y: a.y });
          }
        }
      }
    }
    this.allies = this.allies.filter(a => a.t > 0);
  }

  updatePickups(dt) {
    for (const k of this.pickups) {
      if (k.t) { k.t -= dt; if (k.t <= 0) { k.dead = true; continue; } }
      k.vx *= Math.exp(-dt * 5); k.vy *= Math.exp(-dt * 5);
      k.x += k.vx * dt; k.y += k.vy * dt;
      if (k.kind === 'crate') continue;
      let target = k.magnetTo ? this.getPlayer(k.magnetTo) : null;
      if (target && (target.down || target.dead)) target = null;
      if (!target) {
        let bd = Infinity;
        for (const p of this.alivePlayers()) {
          const d = Math.hypot(p.x - k.x, p.y - k.y);
          if (d < p.magnet && d < bd) { bd = d; target = p; }
        }
      }
      if (target) {
        const dx = target.x - k.x, dy = target.y - k.y, d = Math.hypot(dx, dy) || 1;
        const sp = 160 + (k.magnetTo ? 260 : 0);
        k.x += dx / d * sp * dt; k.y += dy / d * sp * dt;
        if (d < 8) { this.collect(k, target); k.dead = true; }
      }
    }
    this.pickups = this.pickups.filter(k => !k.dead);
  }

  collect(k, p) {
    if (k.kind === 'bone') {
      // ossinhos são compartilhados com toda a equipe (na Corrida de Ossos, só quem pegou)
      for (const q of (this.mode === 'race' ? [p] : this.players)) {
        const mul = q.gold * (this.ev.boneMul || 1) * (q.buffs.gold2 > 0 ? 2 : 1);
        q.bones += k.v * mul;
      }
      this.emit({ type: 'pickup', k: 'bone', x: k.x, y: k.y, v: k.v, pid: p.id });
    } else if (k.kind === 'xp') {
      for (const q of this.players) this.giveXp(q, k.v);
      this.emit({ type: 'pickup', k: 'xp', x: k.x, y: k.y, pid: p.id });
    } else if (k.kind === 'heart') {
      this.healPlayer(p, p.maxHp * 0.25);
      this.emit({ type: 'pickup', k: 'heart', x: k.x, y: k.y, pid: p.id });
    } else if (k.kind === 'magnet') {
      for (const o of this.pickups) if (o.kind === 'bone' || o.kind === 'xp') o.magnetTo = p.id;
      this.emit({ type: 'pickup', k: 'magnet', x: k.x, y: k.y, pid: p.id });
    }
  }

  giveXp(p, v) {
    if (p.dead) return;
    p.xp += v;
    while (p.xp >= p.xpNext) {
      p.xp -= p.xpNext;
      p.level++;
      p.xpNext = xpForLevel(p.level);
      p.pendingPicks++;
      if (!p.down) this.healPlayer(p, p.maxHp * 0.1);
      this.emit({ type: 'levelup', pid: p.id, lv: p.level, x: p.x, y: p.y });
    }
  }

  // ------------------------------------------------------------ cartas
  offerCards(p) {
    if (p.cards || p.pendingPicks <= 0) return;
    const coop = this.players.length > 1;
    const entries = [];
    for (const c of CARDS) {
      if (c.coopOnly && !coop) continue;
      const r = RARITIES[c.rarity];
      entries.push([c, r.weight * (1 + p.luck * r.tier * 0.5)]);
    }
    const picks = [];
    const w = WEAPON_MAP[p.weaponId];
    if (w.evo && !p.evolved.includes(p.weaponId) && this.wave >= 3 && this.rng() < 0.4 + p.luck * 0.1) picks.push('evo');
    let guard = 0;
    while (picks.length < 3 && guard++ < 50) {
      const c = this.rng.weighted(entries);
      if (!picks.includes(c.id)) picks.push(c.id);
    }
    p.cards = picks;
    this.emit({ type: 'cards', pid: p.id, cards: picks });
  }

  chooseCard(p, idx) {
    if (!p.cards) return;
    const id = p.cards[Math.max(0, Math.min(p.cards.length - 1, idx))];
    if (id === 'evo') {
      p.evolved.push(p.weaponId);
      p.evolutions++;
      const w = WEAPON_MAP[p.weaponId];
      this.emit({ type: 'msg', pid: p.id, text: `EVOLUÇÃO: ${w.evo.name.toUpperCase()}!`, color: '#ff4f8b', big: true });
      this.emit({ type: 'sfx', s: 'evolve', x: p.x, y: p.y });
    } else {
      const c = CARD_MAP[id];
      c.apply(p.mods, p);
      p.taken.push(id);
    }
    this.updateSynergies(p);
    if (p._healPct) { if (!p.down && !p.dead) this.healPlayer(p, p.maxHp * p._healPct); p._healPct = 0; }
    p.cards = null;
    p.pendingPicks--;
    this.emit({ type: 'picked', pid: p.id, card: id });
    if (p.pendingPicks > 0) this.offerCards(p);
  }

  // ------------------------------------------------------------ ondas
  startWave() {
    this.wave++;
    // Modo Chefão: cada onda vale por ~2,5 ondas normais na força dos gatos
    const effWave = this.mode === 'bossrush' ? Math.round(this.wave * 2.5) + 2 : this.wave;
    const heat = this.luckHeat / Math.max(1, this.players.length);
    this.sc = scaling(effWave, this.players.length, heat);
    this.atkMul = this.sc.atk;
    const plan = buildWave(effWave, this.mapDef, this.ev, this.players.length, this.rng, heat);
    if (this.mode === 'bossrush') {
      plan.boss = BOSS_RUSH[(this.wave - 1) % BOSS_RUSH.length];
      plan.queue = plan.queue.filter((_, i) => i % 7 === 0); // só uma escolta pequena
    }
    if (this.king) { plan.queue = []; plan.duration = 45; this.king.energy = this.king.max = 40 + this.wave * 12; this.king.boss = this.wave % 3 === 0; plan.boss = null; }
    if (this.catBoss) {
      plan.boss = null;
      plan.queue = plan.queue.filter((_, i) => i % 5 === 0); // escolta leve para gerar XP/ossinhos aos cães
    }
    if (this.house && this.wave === 1) { const k = 1 + 0.5 * (this.players.length - 1); this.house.maxHp = Math.round(this.house.maxHp * k); this.house.hp = this.house.maxHp; }
    if (this.house && this.wave > 1) this.house.hp = Math.min(this.house.maxHp, this.house.hp + this.house.maxHp * 0.15); // conserto entre ondas
    this.spawnQueue = plan.queue;
    this.waveDuration = plan.duration;
    this.waveT = 0;
    this.phase = 'combat';
    this.emit({ type: 'wave', n: this.wave, boss: !!(plan.boss || this.catBoss) });
    if (this.catBoss) {
      const cb = this.catBoss;
      cb.type = cleanBossType(cb.nextType || cb.type);
      const kit = PLAYABLE_BOSS_MAP[cb.type];
      cb.max1 = kit.s1.cd; cb.max2 = kit.s2.cd; cb.max3 = kit.s3.cd;
      cb.cd1 = 0; cb.cd2 = 0; cb.cd3 = 0;
      const s = this.farSpawn(165);
      const b = this.spawnEnemy(cb.type, s.x, s.y);
      if (b) {
        const nDogs = Math.max(1, this.players.length);
        b.maxHp = Math.round((2300 + this.wave * 1350) * kit.hpMul * (1 + 0.72 * (nDogs - 1)));
        b.hp = b.maxHp;
        b.speed = kit.speed;
        b.dmg = Math.round((15 + this.wave * 3.5) * (b.def.dmg / 20));
        b.playerCtrl = true; b.ctrlId = cb.id;
        b.eliteName = '😾 ' + cb.name; b.affixColor = '#ff6080'; b.named = true;
        cb.eid = b.id; cb.maxHp = b.maxHp; cb.lastX = b.x; cb.lastY = b.y; cb.tp = (cb.tp || 0) + 1;
      }
    }
    if (plan.boss) {
      const s = this.farSpawn(135);
      this.spawnEnemy(plan.boss, s.x, s.y);
    }
    if (this.gambleBoss) {
      const s = this.farSpawn(135);
      const b = this.spawnEnemy(this.gambleBoss, s.x, s.y, { gamble: true });
      this.gambleBoss = null;
      if (b) this.emit({ type: 'msg', text: `🎰 A ROLETA INVOCOU: ${b.def.name}!`, color: '#ff5050' });
    }
    // jogadores mortos voltam no início da onda
    for (const p of this.players) if (p.dead || p.down) {
      if (this.alivePlayers().length) this.revivePlayer(p, null, 0.5);
    }
  }

  farSpawn(minDist = 115) {
    const sp = this.map.spawns;
    for (let i = 0; i < 20; i++) {
      const s = sp[Math.floor(this.rng() * sp.length)];
      let ok = true;
      for (const p of this.alivePlayers()) if (Math.hypot(p.x - s.x, p.y - s.y) < minDist) { ok = false; break; }
      if (ok) return s;
    }
    return sp[Math.floor(this.rng() * sp.length)];
  }

  updateWaves(dt) {
    if (this.phase === 'victory') {
      this.phaseT += dt;
      if (this.online && this.phaseT > 30) this.resolveVictory();
    } else if (this.phase === 'cards') {
      this.phaseT += dt;
      for (const p of this.players) {
        if (p.isBot) {
          while (p.cards || p.pendingPicks > 0) {
            if (!p.cards) this.offerCards(p);
            if (p.cards) this.chooseCard(p, 0); else break;
          }
        } else if (!p.cards && p.pendingPicks > 0) this.offerCards(p);
      }
      const waiting = this.players.some(p => !p.dead && !p.isBot && (p.cards || p.pendingPicks > 0));
      const minWait = this.catBoss && this.wave > 0 && this.players.every(p => p.isBot) ? 3.2 : 0;
      const timeout = this.online ? 35 : Infinity;
      if ((!waiting && this.phaseT >= minWait) || this.phaseT > timeout) {
        if (this.phaseT > timeout) for (const p of this.players) while (p.cards) this.chooseCard(p, 0);
        this.phase = 'countdown';
        this.countdown = this.wave === 0 ? 1.2 : 1.5;
      }
    } else if (this.phase === 'countdown') {
      this.countdown -= dt;
      if (this.countdown <= 0) this.startWave();
    } else if (this.phase === 'combat') {
      this.waveT += dt;
      const alive = this.enemies.length;
      this.updateMidEvents(dt);
      if (this.king) this.king.energy = Math.min(this.king.max * 1.5, this.king.energy + this.king.max * 0.012 * dt);
      const cap = 70 + 18 * (this.players.length - 1);
      while (this.spawnQueue.length && this.spawnQueue[0].at <= this.waveT && alive < cap) {
        const q = this.spawnQueue.shift();
        const s = this.farSpawn();
        const elite = this.wave >= 6 && this.rng() < 0.05 + this.wave * 0.0015;
        for (let i = 0; i < q.group; i++) {
          this.spawnEnemy(q.type, s.x + (this.rng() - 0.5) * 24, s.y + (this.rng() - 0.5) * 24, { elite: elite && i === 0 });
        }
      }
      // se tudo foi morto antes do tempo, adianta o restante da fila
      if (!this.enemies.some(e => !e.golden) && this.spawnQueue.length && this.waveT > 2) {
        const shift = this.spawnQueue[0].at - this.waveT;
        if (shift > 1.5) for (const q of this.spawnQueue) q.at -= shift - 1;
      }
      if (this.catBoss) {
        const bossAlive = this.enemies.some(e => e.playerCtrl && !e.dead);
        if (!bossAlive) {
          for (const e of this.enemies) e.dead = true;
          this.enemies = [];
          this.spawnQueue = [];
          this.clearWave();
        }
        return;
      }
      if (!this.spawnQueue.length && !this.enemies.some(e => !e.golden) && !(this.king && this.waveT < this.waveDuration)) {
        for (const e of this.enemies) if (e.golden) { e.dead = true; this.emit({ type: 'msg', text: 'O gato dourado fugiu!', color: '#c0a040' }); }
        this.enemies = this.enemies.filter(e => !e.dead);
        this.clearWave();
      }
    }
  }

  clearWave() {
    const bonus = 5 + this.wave * 2;
    this.score += 100 * this.wave;
    for (const p of this.players) {
      if (this.mode !== 'race') p.bones += bonus * p.gold * (this.ev.boneMul || 1);
      p.score += 100 * this.wave;
      if (!p.dead) p.pendingPicks++;
    }
    // aspira todos os coletáveis restantes
    for (const k of this.pickups) if (k.kind === 'bone' || k.kind === 'xp') { const p = this.alivePlayers()[0]; if (p) this.collect(k, p); k.dead = true; }
    this.pickups = this.pickups.filter(k => !k.dead);
    for (const p of this.players) if (p.down || p.dead) this.revivePlayer(p, null, 0.5);
    this.emit({ type: 'wave_clear', n: this.wave, bonus });
    this.phase = 'cards';
    this.phaseT = 0;
    if (this.victoryWave && this.wave === this.victoryWave && !this.endless) {
      if (this.mode === 'catboss' || this.mode === 'versus') {
        this.won = true;
        this.zones = [];
        this.projectiles = [];
        this.endGame();
        return;
      }
      this.phase = 'victory';
      this.votes.clear();
      const t = this.victoryTally();
      this.emit({ type: 'victory', wave: this.wave, c: t.c, l: t.l, voters: t.n });
    }
    this.zones = this.zones.filter(z => z.kind !== 'warn_circle' && z.kind !== 'laser');
    this.projectiles = this.projectiles.filter(p => p.owner === 'p');
  }

  // ------------------------------------------------------------ eventos do mapa
  updateMapHazards(dt) {
    const layout = this.mapDef.layout;
    if (layout === 'city' && this.phase === 'combat') {
      this.trafficT -= dt;
      if (this.trafficT <= 0) {
        this.trafficT = 9 + this.rng() * 6;
        const r = this.rng.pick(this.map.roads), dir = this.rng() < 0.5 ? 1 : -1;
        const z = r.horiz
          ? { kind: 'traffic_warn', x: 0, y: r.y + (dir > 0 ? 10 : -10), a: 0, len: this.map.w, wdt: 18, t: 1.5, road: r, dir, v: this.rng.int(0, 3) }
          : { kind: 'traffic_warn', x: r.x + (dir > 0 ? -10 : 10), y: 0, a: Math.PI / 2, len: this.map.h, wdt: 18, t: 1.5, road: r, dir, v: this.rng.int(0, 3) };
        this.addZone(z);
        this.emit({ type: 'sfx', s: 'honk', x: this.map.w / 2, y: this.map.h / 2 });
      }
    }
    if (layout === 'desert') {
      this.stormT -= dt;
      if (this.stormT <= 0) {
        this.storm = !this.storm;
        this.stormT = this.storm ? 10 : 30 + this.rng() * 15;
        this.emit({ type: 'storm', on: this.storm });
      }
    }
    // dano de zonas nos jogadores
    for (const p of this.alivePlayers()) {
      const z = zoneAt(this.map, p.x, p.y);
      if (z && (z.kind === 'toxic' || z.kind === 'lava')) {
        p.zoneAcc = (p.zoneAcc || 0) + dt * (z.kind === 'lava' ? 14 : 8);
        if (p.zoneAcc >= 4) { const v = p.zoneAcc; p.zoneAcc = 0; const inv = p.invulnT; p.invulnT = 0; this.damagePlayer(p, v, null); p.invulnT = Math.max(inv, 0.1); }
      }
      if (p._cactus) { this.damagePlayer(p, p._cactus, null); p._cactus = 0; }
    }
  }

  // ------------------------------------------------------------ loop principal
  update(dt) {
    if (this.over) return;
    this.time += dt;
    this.rebuildGrid();
    this.flowT -= dt;
    if (this.flowT <= 0) {
      this.flowT = 0.25;
      const ts = this.alivePlayers();
      if (this.house && this.house.hp > 0) ts.push(this.house);
      if (ts.length) this.flow = computeFlow(this.map, ts, this.flow);
    }

    for (const p of this.players) {
      const inp = this.inputs.get(p.id);
      tickPlayerTimers(p, dt);
      p.abilityCd = Math.max(0, p.abilityCd - dt);
      if (p.noCd) { p.abilityCd = 0; p.dodgeCd = 0; }
      if (p.down) {
        p.downT -= dt;
        // reviver: um aliado vivo encostado
        let reviver = null;
        for (const q of this.players) if (q !== p && !q.down && !q.dead && Math.hypot(q.x - p.x, q.y - p.y) < 28) { reviver = q; break; }
        if (reviver) {
          p.reviveP += dt / (2.6 / (1 + (reviver.capMods || reviver.mods).reviveSpeed));
          if (p.reviveP >= 1) this.revivePlayer(p, reviver, 0.4 + (reviver.capMods || reviver.mods).reviveSpeed * 0.2);
        } else p.reviveP = Math.max(0, p.reviveP - dt * 0.5);
        if (p.down && p.downT <= 0) { p.down = false; p.dead = true; this.emit({ type: 'dead', pid: p.id, x: p.x, y: p.y }); }
        continue;
      }
      if (p.dead) continue;
      if (p.isBot && this.phase === 'combat') this.updateBotDog(p, dt);
      p.aim = inp.aim;
      p.firing = !!inp.firing;
      if (!p.clientAuth) movePlayer(p, inp, dt, this.map, this);
      else { p.facing = Math.cos(p.aim) < 0 ? -1 : 1; collideCircle(this.map, p, p.r); }
      tickAbilities(this, p, dt);
      // regeneração
      if (p.regen > 0 && p.hp < p.maxHp) { p.regenAcc += p.regen * dt; if (p.regenAcc >= 1) { p.hp = Math.min(p.maxHp, p.hp + p.regenAcc); p.regenAcc = 0; } }
      // disparo
      const w = p.weapon;
      p.fireCd -= dt;
      if (w.spinup) p.spin = p.firing ? Math.min(1, p.spin + dt / w.spinup) : Math.max(0, p.spin - dt * 1.5);
      let rate = w.rate * p.rateMul * (p.buffs.rate > 0 ? (p.buffs.rateMul || 1.8) : 1) * (p.buffs.frenzy > 0 ? 3.2 : 1);
      if (w.spinup) rate *= 0.2 + 0.8 * p.spin;
      if (p.burstLeft > 0) {
        p.burstT -= dt;
        if (p.burstT <= 0) { this.firePlayer(p); p.burstLeft--; p.burstT = w.burst.gap; }
      } else if (p.firing && p.fireCd <= 0 && p.dashT <= 0 && p.vortexT <= 0) {
        this.firePlayer(p);
        if (w.burst) { p.burstLeft = w.burst.n - 1; p.burstT = w.burst.gap; }
        p.fireCd += 1 / rate;
        if (p.fireCd < -0.05) p.fireCd = 0;
      }
      if (p.fireCd < 0 && !p.firing) p.fireCd = 0;
    }

    for (const e of this.enemies) {
      if (e.dead) continue;
      if (e.golden) { this.updateGolden(e, dt); continue; }
      if (e.regen && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * e.regen * dt);
      if (e.playerCtrl && this.catBoss) {
        updatePlayerBoss(this, e, this.catBoss, PLAYABLE_BOSS_MAP[this.catBoss.type], dt);
        this.catBoss.lastX = e.x; this.catBoss.lastY = e.y;
      } else if (e.boss) updateBoss(this, e, dt);
      else updateEnemy(this, e, dt);
    }
    this.enemies = this.enemies.filter(e => !e.dead);
    this.updateProjectiles(dt);
    this.updateZones(dt);
    this.updateAllies(dt);
    this.updatePickups(dt);
    this.updateMapHazards(dt);
    this.updateWaves(dt);

    const active = this.players.filter(p => p.connected !== false);
    if (active.length && active.every(p => p.dead || p.down)) this.endGame();
    if (this.timeLimit && this.time >= this.timeLimit && !this.over) { this.won = true; this.emit({ type: 'msg', text: 'TEMPO ESGOTADO!', color: '#ffd040', big: true }); this.endGame(); }
    if (this.house && this.house.hitT > 0) this.house.hitT -= dt;
  }

  // ------------------------------------------------------------ gato dourado e eventos no meio da onda
  updateGolden(e, dt) {
    e.t += dt; e.goldT -= dt; e.flashT = Math.max(0, (e.flashT || 0) - dt);
    if (e.goldT <= 0) { e.dead = true; this.emit({ type: 'msg', text: 'O gato dourado fugiu!', color: '#c0a040' }); this.emit({ type: 'puff', x: e.x, y: e.y, c: '#ffd040' }); return; }
    const t = this.nearestPlayer(e.x, e.y);
    let mx = Math.cos(e.t * 1.3 + e.id), my = Math.sin(e.t * 1.1 + e.id);
    if (t) { const dx = e.x - t.x, dy = e.y - t.y, d = Math.hypot(dx, dy) || 1; if (d < 140) { mx = dx / d + mx * 0.3; my = dy / d + my * 0.3; } }
    const l = Math.hypot(mx, my) || 1;
    e.x += (mx / l) * e.speed * dt; e.y += (my / l) * e.speed * dt;
    e.facing = mx < 0 ? -1 : 1; e.state = 'move';
    e.x = Math.max(20, Math.min(this.map.w - 20, e.x)); e.y = Math.max(20, Math.min(this.map.h - 20, e.y));
    collideCircle(this.map, e, e.r);
  }

  updateMidEvents(dt) {
    if (this.wave < 3 || this.mode === 'bossrush' || this.king || this.catBoss) return;
    this.midEventT -= dt;
    if (this.midEventT > 0) return;
    this.midEventT = 32 + this.rng() * 18;
    const ps = this.alivePlayers();
    if (!ps.length) return;
    const roll = this.rng();
    if (roll < 0.4) {
      const s = this.farSpawn(120);
      this.spawnEnemy('laranja', s.x, s.y, { golden: true });
      this.emit({ type: 'msg', text: 'UM GATO DOURADO APARECEU! Pegue antes que ele fuja!', color: '#ffd040', big: true });
    } else if (roll < 0.7) {
      for (const q of ps) for (let i = 0; i < 4; i++) this.addPickup(i === 0 && !this.ev.noHeal ? 'heart' : 'bone', q.x + (this.rng() - 0.5) * 120, q.y + (this.rng() - 0.5) * 90, 6 + this.wave, 25);
      this.emit({ type: 'msg', text: 'CHUVA DE PETISCOS!', color: '#ffb0e0', big: true });
    } else {
      const q = ps[Math.floor(this.rng() * ps.length)];
      this.addZone({ kind: 'heal', x: q.x + (this.rng() - 0.5) * 60, y: q.y + (this.rng() - 0.5) * 40, r: 34, t: 10 });
      this.emit({ type: 'msg', text: 'O SORVETEIRO CHEGOU! Fique no círculo para se curar.', color: '#80ffd0', big: true });
    }
  }

  explodeHurtPlayers(x, y, r, dmg) {
    for (const q of this.alivePlayers()) if (Math.hypot(q.x - x, q.y - y) < r) this.damagePlayer(q, dmg, null);
  }

  endGame() {
    if (this.over) return;
    this.over = true;
    this.emit({ type: 'gameover', wave: this.wave, score: this.score, time: this.time, won: this.won });
  }

  catBossSummary(dogFallback = 'dachshund', weaponFallback = 'pistol', coop = false) {
    const cb = this.catBoss || {};
    const bossWon = !this.won;
    return {
      wave: this.wave, waveCleared: Math.max(0, this.wave - 1), kills: cb.kills || 0, killsByType: {},
      bones: (bossWon ? 260 : 80) + this.wave * 35, score: Math.round((cb.dmgDealt || 0) * 2 + (cb.kills || 0) * 400),
      teamScore: Math.round(this.score), time: Math.round(this.time), abilities: 0, dodges: 0, cards: 0, revives: 0,
      bosses: 0, bossKills: 0, queenKills: 0, evolutions: 0, mapId: this.mapId, coop,
      players: this.players.filter(p => !p.isBot).length + 1, dogId: dogFallback, weaponId: weaponFallback, level: Math.max(1, this.wave),
      dmgDealt: Math.round(cb.dmgDealt || 0), eventId: null, mode: 'catboss',
      catBoss: true, king: true, bossWon, kingWon: bossWon, won: bossWon, bossType: cb.type || 'rei_maine',
    };
  }

  summaryFor(p) {
    return {
      wave: this.wave, waveCleared: this.won ? this.wave : Math.max(0, this.wave - 1), kills: p.kills, killsByType: p.killsByType,
      bones: Math.round(p.bones), score: Math.round(p.score + this.score * 0.25), teamScore: Math.round(this.score), time: Math.round(this.time),
      abilities: p.abilitiesUsed, dodges: p.dodges, cards: p.taken.length + p.evolutions, revives: p.revives,
      bosses: p.bosses, bossKills: p.bossKills, queenKills: p.queenKills, evolutions: p.evolutions, mapId: this.mapId,
      coop: this.players.length > 1, players: this.players.length, dogId: p.dogId, weaponId: p.weaponId, level: p.level,
      dmgDealt: Math.round(p.dmgDealt), eventId: this.event ? this.event.id : null,
      bossTypes: p.bossTypes || {}, gold: !!p.goldCoat,
      won: this.won, endless: this.endless, spins: p.spins, spinBosses: p.spinBosses, mode: this.mode, mutators: this.mutators,
      jackpots: p.jackpots || 0, race: this.mode === 'race' ? this.players.map(q => ({ name: q.name, bones: Math.round(q.bones), me: q === p })).sort((x, y) => y.bones - x.bones) : null,
      house: this.house ? Math.round(this.house.hp / this.house.maxHp * 100) : null,
    };
  }

  emit(ev) { this.events.push(ev); }
  drainEvents() { const e = this.events; this.events = []; return e; }
}

function segCircle(x0, y0, x1, y1, cx, cy, r) {
  const dx = x1 - x0, dy = y1 - y0;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((cx - x0) * dx + (cy - y0) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const px = x0 + dx * t - cx, py = y0 + dy * t - cy;
  return px * px + py * py <= r * r;
}

function clampNum(v, lo, hi) { v = Number(v); if (!Number.isFinite(v)) return 0; return Math.max(lo, Math.min(hi, v)); }
