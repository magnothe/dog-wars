// Loop principal e cenas: lobby (hub), partida solo e partida online.
import { Renderer } from './renderer.js';
import { Input } from './input.js';
import { MapView, buildHubMap, HUB_BUILDINGS, drawLaunchPad } from './mapRender.js';
import { drawText } from './pixel.js';
import { initAudio, playMusic, sfx, setVolumes } from './audio.js';
import { World } from '../../../shared/sim/world.js';
import { CELL, buildGrid, computeFlow, flowDir, generateMap, pointBlocked, collideCircle } from '../../../shared/sim/mapgen.js';
import { newPlayer, computeStats, movePlayer, tickPlayerTimers, tryDodge } from '../../../shared/sim/player.js';
import { freshMods } from '../../../shared/data/upgrades.js';
import { MAP_MAP } from '../../../shared/data/maps.js';
import { DOG_MAP } from '../../../shared/data/dogs.js';
import { WEAPON_MAP, weaponStats } from '../../../shared/data/weapons.js';
import { BOSS_MAP } from '../../../shared/data/cats.js';
import { GAMBLE_SLICES } from '../../../shared/data/gamble.js';
import { cleanDance } from '../../../shared/data/dances.js';
import { MODE_MAP, MUTATOR_MAP, PLAYABLE_BOSS_MAP } from '../../../shared/data/modes.js';
import { EVENTS } from '../../../shared/data/meta.js';
import { readEnemies, decorateEnemies, readProjectiles, readPickups, readZones, readAllies, PHASES } from '../../../shared/sim/snapshot.js';
import { ui, toast, banner } from '../state/store.js';
import { profile, loadout, applyRun, setSetting, pendingClaims, isAdmin } from '../state/profile.js';
import { netState, on, send, netMode } from './net.js';
import { startPlaza, plazaState, plazaPos, plazaSendPos, plazaSetStatus, plazaChat, plazaOnline, onPlaza } from './plaza.js';
import { cleanText } from '../../../shared/net/social.js';
import { mgUpdate, mgDrawFloor, mgDrawOverlay } from './minigames.js';
import { pushChat } from '../state/chat.js';

const STEP = 1 / 60;

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.input = new Input(canvas);
    this.scene = null;
    this.time = 0;
    this.last = performance.now();
    this.hudT = 0;
    this.input.onKey = (k) => this.onKey(k);
    this.input.onWorldTap = (sx, sy) => this.onWorldTap(sx, sy);
    addEventListener('resize', () => this.renderer.resize());
    addEventListener('orientationchange', () => setTimeout(() => this.renderer.resize(), 120));
    window.visualViewport?.addEventListener('resize', () => this.renderer.resize());
    this.applySettings();
    profile.subscribe(() => this.applySettings());
    on('start', msg => this.startOnline(msg));
    on('snap', msg => { if (this.scene && this.scene.kind === 'online') this.scene.onSnap(msg); });
    on('over', msg => { if (this.scene && this.scene.kind === 'online') this.scene.onOver(msg); });
    on('hub', msg => { if (this.scene && this.scene.kind === 'hub') this.scene.onHub(msg); });
    // chat: da praça (lobby) e da sala (party/partida)
    onPlaza('chat', m => this.onChat('plaza', m));
    on('chat', m => this.onChat('room', m));
    requestAnimationFrame(t => this.loop(t));
  }

  applySettings() {
    const s = profile.get().settings;
    setVolumes({ master: s.master, music: s.music, sfx: s.sfx });
    this.renderer.settings.shake = s.shake;
    this.renderer.settings.lights = s.lights;
    this.renderer.setQuality(s.quality || 'auto');
  }

  onKey(k) {
    initAudio();
    if ((k === 'Enter' || k === 'NumpadEnter') && ['hub', 'game'].includes(ui.get().screen) && !ui.get().menu) {
      ui.set({ chatOpen: true });
      return;
    }
    if (k === 'Escape') {
      const st = ui.get();
      if (st.adminHud) { ui.set({ adminHud: false }); return; }
      if (st.screen === 'game' && !st.over) ui.set({ paused: !st.paused });
      else if (st.menu) ui.set({ menu: null });
    }
    if (k === 'KeyB') {
      const st = ui.get();
      if (['hub', 'game'].includes(st.screen) && !st.menu && !st.paused && !st.cards && !st.over && !st.victory && !st.chatOpen) ui.set({ dancePick: !st.dancePick });
    }
    if (k === 'KeyF' && ui.get().screen === 'game') {
      this.cycleFireMode();
    }
    if (k === 'F2' && ui.get().screen === 'game' && isAdmin()) {
      sfx('click');
      ui.set({ adminHud: !ui.get().adminHud });
    }
  }

  adminCmd(cmd, arg) {
    if (!isAdmin() || !this.scene) return;
    sfx('click');
    if (this.scene.kind === 'solo') this.scene.world.adminCmd('me', cmd, arg);
    else if (this.scene.kind === 'online') send({ t: 'admin', cmd, arg });
  }

  cycleFireMode() {
    const cur = profile.get().settings.fireMode || 'manual';
    const next = FIRE_MODES[(FIRE_MODES.indexOf(cur) + 1) % FIRE_MODES.length];
    setSetting('fireMode', next);
    sfx('click');
    toast('Modo de tiro: ' + FIRE_LABEL[next], '#80d0ff', 1600);
  }

  // Mensagem de chat recebida: entra no histórico e aparece num balão em cima do pet de quem mandou
  onChat(scope, m) {
    const sc = this.scene;
    const inHub = sc && sc.kind === 'hub';
    if (scope === 'plaza' && !inHub) return; // conversa da praça não atrapalha quem está em partida
    let key = m.id;
    if (scope === 'plaza') key = m.id === plazaState.get().myId ? 'me' : 'pz:' + m.id;
    else if (inHub) key = m.id === netState.get().id ? 'me' : m.id;
    const mine = key === 'me' || (sc && sc.kind === 'online' && m.id === sc.myId);
    pushChat({ name: m.name, text: m.text, scope: scope === 'plaza' ? 'lobby' : 'party', mine });
    this.renderer.say(key, m.text);
    if (!mine) sfx('click');
  }

  sendChat(raw) {
    const text = cleanText(raw);
    if (!text) return;
    const sc = this.scene;
    if (!sc) return;
    if (sc.kind === 'online') { send({ t: 'chat', text }); return; }
    if (sc.kind === 'hub') {
      if (plazaOnline()) { plazaChat(text); return; }
      if (netState.get().room) { send({ t: 'chat', text }); return; }
    }
    // sozinho (partida solo ou sem conexão): só aparece para você
    pushChat({ name: profile.get().name, text, scope: 'local', mine: true });
    this.renderer.say('me', text);
  }

  // Jogador da praça na posição de tela (sx, sy)? (para clicar e convidar)
  plazaPlayerAt(sx, sy) {
    const sc = this.scene;
    if (!sc || sc.kind !== 'hub' || !sc.plazaView) return null;
    const w = this.renderer.screenToWorld(sx, sy);
    let best = null, bd = 1e9;
    for (const p of sc.plazaView) {
      const dx = w.x - p.x, dy = w.y - (p.y - 8);
      if (Math.abs(dx) < 13 && dy > -14 && dy < 12) { const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = p; } }
    }
    return best;
  }

  onWorldTap(sx, sy, pointer = 'touch') {
    initAudio();
    const st = ui.get();
    if (st.screen === 'hub' && !st.menu && this.scene && this.scene.kind === 'hub') {
      const hit = this.plazaPlayerAt(sx, sy);
      if (hit) { sfx('click'); ui.set({ playerCard: hit.pzId }); return true; }
      if (pointer !== 'touch') return false;
      const w = this.renderer.screenToWorld(sx, sy);
      for (const b of HUB_BUILDINGS) {
        if (w.x >= b.x - 10 && w.x <= b.x + b.w + 10 && w.y >= b.y - 16 && w.y <= b.y + b.h + 16) {
          sfx('click');
          ui.set({ menu: b.id });
          return;
        }
      }
      const pad = this.scene.map.launchPad;
      if (Math.hypot(w.x - pad.x, (w.y - pad.y) * 1.3) < pad.r + 14) {
        sfx('click');
        ui.set({ menu: 'play' });
      }
    } else if (pointer === 'touch' && st.screen === 'game' && !st.paused && !st.cards && !st.over && this.scene && this.scene.me) {
      const w = this.renderer.screenToWorld(sx, sy);
      const me = this.scene.me;
      this.input.lastAimAngle = Math.atan2(w.y - (me.y - 6), w.x - me.x);
    }
  }

  loop(t) {
    // monitores de 120/144 Hz: no máximo ~75 quadros por segundo (metade do custo de desenho, mesma jogabilidade)
    if (t - this.last < 1000 / 75) { requestAnimationFrame(tt => this.loop(tt)); return; }
    const dt = Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    this.time += dt;
    try { if (this.scene) this.scene.frame(dt); } catch (e) { console.error(e); }
    this.input.clearEdges();
    requestAnimationFrame(tt => this.loop(tt));
  }

  startTitle() {
    this.scene = new TitleScene(this);
    ui.set({ screen: 'title', menu: null, over: null, cards: null, victory: null, gamble: null, dancePick: false, paused: false, hud: null, mode: null, prompt: null, adminHud: false });
    playMusic('lobby');
  }

  startHub() {
    startPlaza();
    plazaSetStatus('hub');
    this.scene = new HubScene(this);
    ui.set({ screen: 'hub', over: null, cards: null, victory: null, gamble: null, dancePick: false, paused: false, hud: null, mode: null, adminHud: false });
    playMusic('lobby');
  }

  startSolo(mapId, eventId = null, opts = {}) {
    initAudio();
    plazaSetStatus('game');
    this.lastSolo = { mapId, eventId, opts };
    this.scene = new LocalGame(this, mapId, eventId, opts);
    ui.set({ screen: 'game', menu: null, prompt: null, over: null, cards: null, victory: null, gamble: null, dancePick: false, paused: false, mode: 'solo', adminHud: false });
    playMusic('battle');
  }

  startOnline(msg) {
    initAudio();
    plazaSetStatus('game');
    this.scene = new OnlineGame(this, msg);
    ui.set({ screen: 'game', menu: null, prompt: null, over: null, cards: null, victory: null, gamble: null, dancePick: false, paused: false, mode: 'online', adminHud: false });
    playMusic('battle');
    if (msg.rejoin) toast('Reconectado à partida!', '#60ff90');
  }

  spinGamble() { if (this.scene && this.scene.spinGamble) this.scene.spinGamble(); }
  pickBossType(t) { if (this.scene && this.scene.pickBossType) this.scene.pickBossType(t); }

  dance(id) {
    ui.set({ dancePick: false });
    const d = cleanDance(id);
    if (d && this.scene && this.scene.dance) { this.scene.dance(d); sfx('click'); }
  }

  voteVictory(choice) {
    const v = ui.get().victory;
    if (v) ui.set({ victory: { ...v, mine: choice } });
    if (this.scene && this.scene.voteVictory) this.scene.voteVictory(choice);
  }

  chooseCard(i) {
    sfx('click');
    if (this.scene && this.scene.chooseCard) this.scene.chooseCard(i);
  }

  quitGame() {
    if (this.scene && this.scene.kind === 'online') { /* continua na sala; volta ao lobby */ }
    this.startHub();
  }

  // eventos de jogo comuns às duas modalidades
  gameEvent(e, meId) {
    switch (e.type) {
      case 'wave': banner(`ONDA ${e.n}`, e.boss ? 'UM CHEFE SE APROXIMA!' : 'Os gatos estão chegando!', e.boss ? '#ff5050' : '#ffd040'); sfx('wave'); break;
      case 'wave_clear': banner('ONDA CONCLUÍDA!', `+${e.bonus} ossinhos de bônus`, '#60ff90'); sfx('clear'); playMusic('battle'); break;
      case 'boss': banner(e.name, e.title, '#ff4040', 3000); sfx('boss'); if (!e.mini) playMusic('boss'); break;
      case 'boss_dead': banner('CHEFE DERROTADO!', e.name, '#ffd040', 2600); playMusic('battle'); break;
      case 'phase': banner(`FASE ${e.n}`, e.name + ' ficou furiosa!', '#ff60c0'); break;
      case 'cards': if (e.pid === meId) ui.set({ cards: e.cards }); break;
      case 'picked': if (e.pid === meId) ui.set({ cards: null }); break;
      case 'gamble':
        if (e.pid === meId) ui.set({ gamble: { ...e, t: Date.now() } });
        else toast(e.boss ? `🎰 ${e.name} girou a roleta e tirou CHEFE!${e.summoned ? ' Ele vem na próxima onda!' : ''}` : `🎰 ${e.name} girou a roleta e ganhou ${GAMBLE_SLICES[e.slice].name}!`, e.boss ? '#ff6060' : '#ffd040');
        break;
      case 'victory': ui.set({ victory: { wave: e.wave, c: e.c, l: e.l, voters: e.voters, mine: null } }); sfx('levelup'); break;
      case 'victory_votes': { const v = ui.get().victory; if (v) ui.set({ victory: { ...v, c: e.c, l: e.l, voters: e.voters } }); break; }
      case 'endless': ui.set({ victory: null }); banner('MODO SEM FIM', 'Até onde vocês aguentam?', '#ff80c0', 3000); break;
      case 'gameover': ui.set({ victory: null }); break;
      case 'levelup': if (e.pid === meId) toast(`NÍVEL ${e.lv}! +1 carta de melhoria no fim da onda`, '#80ffb0'); break;
      case 'down': toast(e.pid === meId ? 'Você caiu! Peça ajuda ao seu amigo!' : `${e.name} caiu! Fique perto para reviver!`, '#ff6060'); break;
      case 'revived': toast(`${e.name} voltou para a briga!`, '#60ff90'); break;
      case 'storm': toast(e.on ? 'TEMPESTADE DE AREIA!' : 'A tempestade passou.', '#e8c070'); break;
      case 'msg':
        if (!e.pid) {
          if (e.big) {
            const bang = String(e.text || '').indexOf('!');
            const title = bang > 0 && bang < e.text.length - 2 ? e.text.slice(0, bang + 1) : e.text;
            const sub = bang > 0 && bang < e.text.length - 2 ? e.text.slice(bang + 1).trim() : '';
            banner(title, sub, e.color || '#ffd040', 3000);
          } else toast(e.text, e.color || '#ffd040');
        }
        break;
      default: break;
    }
  }
}

// ======================================================================= TELA INICIAL (cena animada)
const TITLE_DOGS = ['dachshund', 'golden', 'husky', 'bulldog', 'chihuahua', 'poodle', 'border_collie', 'german_shepherd', 'rottweiler', 'saint_bernard'];
const TITLE_GUNS = ['sausage_launcher', 'banana_gun', 'rocket_launcher', 'shotgun', 'ball_gun', 'bubble_gun', 'ak47', 'minigun', 'revolver', 'cheese_cannon'];
const TITLE_CATS = ['laranja', 'siames', 'maine_coon', 'persa', 'bengal', 'preto', 'malhado', 'british', 'branco', 'azul_russo', 'ragdoll', 'sphynx'];
class TitleScene {
  constructor(engine) {
    this.kind = 'title';
    this.engine = engine;
    this.map = generateMap('park', 11);
    this.mapView = new MapView(this.map, 'park');
    this.t = 0;
    this.shots = [];
    this.shotId = 1;
    this.cam = { x: 380, y: 300 };
    engine.renderer.corpses = []; engine.renderer.fx = []; engine.renderer.particles = [];
    engine.renderer.follow(this.cam, this.map, 0, true);
  }
  frame(dt) {
    const { engine } = this;
    const r = engine.renderer;
    this.t += dt;
    const t = this.t;
    const vw = r.vw / r.zoom, vh = r.vh / r.zoom;
    this.cam.x = 320 + Math.sin(t * 0.04) * 85; this.cam.y = 260 + Math.sin(t * 0.03) * 30;
    r.follow(this.cam, this.map, dt);
    const L = vw + 420, x0 = r.cam.x - 200;
    const laneY = r.cam.y + vh * 0.62;
    const speed = 46;
    const players = TITLE_DOGS.map((d, i) => {
      const x = x0 + ((t * speed + i * 34) % L);
      const y = laneY + (i % 2 ? 12 : -4) + Math.sin(t * 3 + i) * 2;
      return { id: 'td' + i, dogId: d, name: '', x, y, facing: 1, moving: true, aim: Math.PI + Math.sin(t * 2 + i) * 0.25, weaponId: TITLE_GUNS[i], wl: 1 + (i % 5), buffs: {}, hat: i === 0 ? 'crown' : 'none', hp: 1, maxHp: 1, vx: speed, vy: 0 };
    });
    const enemies = TITLE_CATS.map((c, i) => {
      const lead = x0 + ((t * speed - 70 - i * 26) % L + L) % L;
      return { id: 900 + i, type: c, x: lead, y: laneY + ((i * 7) % 3 - 1) * 10, facing: 1, state: 'move', hp: 100, maxHp: 100, r: 7, flashT: 0 };
    });
    // tiros de mentira para trás, nos gatos
    if (Math.random() < dt * 9) {
      const p = players[Math.floor(Math.random() * players.length)];
      this.shots.push({ id: this.shotId++, kind: ['sausage', 'banana', 'bullet', 'tennis', 'pellet', 'hotdog'][Math.floor(Math.random() * 6)], owner: 'p', x: p.x - 8, y: p.y, vx: -220, vy: (Math.random() - 0.5) * 40, life: 1, maxLife: 1, r: 3 });
    }
    for (const s of this.shots) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
      const hit = enemies.find(e => Math.abs(e.x - s.x) < 9 && Math.abs(e.y - s.y) < 12);
      if (hit && s.life > 0) { s.life = 0; hit.flashT = 0.1; r.onEvent({ type: 'hit', x: hit.x, y: hit.y - 10, v: 5 + Math.floor(Math.random() * 40), c: Math.random() < 0.15 ? 1 : 0 }, { players }, null); }
    }
    this.shots = this.shots.filter(s => s.life > 0);
    if (Math.random() < dt * 0.25) { const e = enemies[Math.floor(Math.random() * enemies.length)]; r.onEvent({ type: 'meow', x: e.x, y: e.y, k: 'angry' }, { players }, null); }
    r.mouse = { ...engine.input.mouse };
    r.draw({ players, enemies, projectiles: this.shots, pickups: [], zones: [], allies: [] }, this.mapView, { dt, time: engine.time, me: null, meId: null, showNames: false, crosshair: false, ambient: 0 });
  }
}

// ======================================================================= LOBBY (Vila Canina animada + treino)
const HUB_NPCS = [
  { id: 'npc1', dogId: 'golden', name: 'Bolinha', hat: 'bandana', collar: '#3070e0', weaponId: 'tennis_launcher', x: 190, y: 136 },
  { id: 'npc2', dogId: 'husky', name: 'Thor', hat: 'glasses', collar: '#30c050', weaponId: 'shotgun', x: 430, y: 136 },
  { id: 'npc3', dogId: 'poodle', name: 'Mel', hat: 'party', collar: '#ff80c0', weaponId: 'bubble_gun', x: 522, y: 370 },
  { id: 'npc4', dogId: 'bulldog', name: 'Brutus', hat: 'viking', collar: '#e03030', weaponId: 'minigun', x: 96, y: 376 },
  { id: 'npc5', dogId: 'chihuahua', name: 'Pipoca', hat: 'cowboy', collar: '#f0c020', weaponId: 'dual_pistols', x: 256, y: 192 },
  { id: 'npc6', dogId: 'border_collie', name: 'Luna', hat: 'crown', collar: '#c040e0', weaponId: 'assault_rifle', x: 364, y: 224 },
];
const HUB_CHAT = ['AU AU!', 'Bora caçar gatos!', 'Passou no Arsenal?', 'Miau aqui não!', 'Ossinhos!!', 'Testa a arma no alvo!', 'Pronto pra onda!'];
const HUB_SPOTS = [
  { x: 78, y: 136 }, { x: 190, y: 136 }, { x: 310, y: 170 }, { x: 430, y: 136 }, { x: 542, y: 134 },
  { x: 140, y: 196 }, { x: 256, y: 192 }, { x: 364, y: 192 }, { x: 480, y: 196 },
  { x: 310, y: 244 }, { x: 310, y: 286 },
  { x: 96, y: 376 }, { x: 216, y: 376 }, { x: 310, y: 376 }, { x: 404, y: 370 }, { x: 522, y: 370 },
  { x: 150, y: 428 }, { x: 310, y: 428 }, { x: 470, y: 428 },
];

class HubScene {
  constructor(engine) {
    this.kind = 'hub';
    this.engine = engine;
    this.map = buildHubMap();
    this.mapView = new MapView(this.map, 'hub');
    const lo = loadout();
    this.me = newPlayer('me', lo);
    this.me.mods = freshMods();
    computeStats(this.me);
    this.me.speed = 102;
    this.me.x = this.map.playerSpawn.x; this.me.y = this.map.playerSpawn.y;
    this.others = new Map();
    this.sendT = 0;
    this.fireCd = 0;
    this.shots = [];
    this.shotId = 1;
    // Bonecos de treino felinos na praça para testar armas e alcance!
    this.dummies = [
      { id: 801, type: 'malhado', label: 'ALVO', x: 98, y: 196, homeX: 98, homeY: 196, facing: 1, state: 'idle', hp: 500, maxHp: 500, r: 9, flashT: 0, kx: 0, ky: 0 },
      { id: 802, type: 'persa', label: 'ALVO', x: 522, y: 196, homeX: 522, homeY: 196, facing: -1, state: 'idle', hp: 500, maxHp: 500, r: 10, flashT: 0, kx: 0, ky: 0 },
    ];
    buildGrid(this.map, 9, this.dummies.map(d => ({ t: 'circ', x: d.homeX, y: d.homeY, r: d.r })));
    // Cães recrutas passeando pela vila
    this.npcs = HUB_NPCS.map((n, i) => {
      const npc = {
        ...n, r: 7, skin: 0, wl: 1 + (i % 3), facing: i % 2 ? -1 : 1, moving: false,
        aim: 0, buffs: {}, hp: 1, maxHp: 0, vx: 0, vy: 0,
        tx: n.x, ty: n.y, waitT: (i % 3) * 0.35, stuckT: 0, chatCd: 2 + i * 1.8, flow: null,
      };
      this.pickNpcTarget(npc);
      return npc;
    });
    engine.renderer.corpses = []; engine.renderer.fx = []; engine.renderer.particles = [];
    engine.renderer.follow(this.me, this.map, 0, true);
    this.unsub = profile.subscribe(() => this.refreshLook());
  }

  pickNpcTarget(n) {
    const { map } = this;
    for (let k = 0; k < 28; k++) {
      const sp = HUB_SPOTS[Math.floor(Math.random() * HUB_SPOTS.length)];
      const tx = sp.x + (Math.random() - 0.5) * 10;
      const ty = sp.y + (Math.random() - 0.5) * 8;
      if (Math.hypot(tx - n.x, ty - n.y) < 48) continue;
      const gx = Math.floor(tx / CELL), gy = Math.floor(ty / CELL);
      if (gx < 0 || gy < 0 || gx >= map.gw || gy >= map.gh || map.grid[gy * map.gw + gx]) continue;
      const flow = computeFlow(map, [{ x: tx, y: ty }], n.flow);
      const hx = Math.max(0, Math.min(map.gw - 1, Math.floor(n.x / CELL)));
      const hy = Math.max(0, Math.min(map.gh - 1, Math.floor(n.y / CELL)));
      if (flow[hy * map.gw + hx] === 65535) continue;
      n.tx = tx; n.ty = ty; n.flow = flow; n.stuckT = 0;
      return;
    }
  }

  refreshLook() {
    const lo = loadout();
    Object.assign(this.me, { dogId: lo.dogId, skin: lo.skin, hat: lo.hat, collar: lo.collar, weaponId: lo.weaponId, wl: lo.weaponLevel, goldCoat: !!lo.gold });
    computeStats(this.me);
    this.me.speed = 102;
  }

  dance(id) { this.me.dance = id; }

  onHub(msg) {
    const o = this.others.get(msg.id) || { x: msg.x, y: msg.y };
    o.tx = msg.x; o.ty = msg.y; o.facing = msg.f; o.moving = msg.m; o.dance = cleanDance(msg.d);
    this.others.set(msg.id, o);
  }

  firePractice() {
    const { me, engine } = this;
    const w = weaponStats(me.weaponId, me.wl || 1, false);
    const count = w.count || 1;
    const range = w.range * (me.rangeMul || 1);
    for (let i = 0; i < count; i++) {
      let a = me.aim;
      if (count > 1) a += (Math.random() - 0.5) * (w.spread || 0.2) * 2;
      else a += (Math.random() - 0.5) * (w.spread || 0) * 2;
      const sp = w.speed * (0.95 + Math.random() * 0.1);
      this.shots.push({
        id: this.shotId++, owner: 'p', kind: w.kind,
        x: me.x + Math.cos(me.aim) * 10, y: me.y - 3 + Math.sin(me.aim) * 10,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        dmg: w.dmg, life: range / w.speed, maxLife: range / w.speed,
        r: 3 * (w.size || 1), pierce: w.pierce || 0, explode: w.explode || null,
        boomerang: !!w.boomerang, returning: false, hitSet: new Set(), rar: w.rarity,
      });
    }
    engine.renderer.onEvent({ type: 'shoot', pid: 'me', w: me.weaponId, x: me.x, y: me.y, a: me.aim, ev: 0 }, { players: [me] }, 'me');
    return 1 / Math.max(0.5, w.rate);
  }

  updateNpcsAndPractice(dt) {
    const { engine, map, me } = this;
    const r = engine.renderer;
    // NPCs passeando entre as lojas (com campo de fluxo para desviar de prédios, bancos e arbustos)
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      n.chatCd -= dt;
      if (n.chatCd <= 0) {
        n.chatCd = 6 + Math.random() * 9;
        if (Math.hypot(n.x - me.x, n.y - me.y) < 190 && r.bubbles.length < 4) {
          r.bubbles.push({ x: n.x, y: n.y - 20, str: HUB_CHAT[Math.floor(Math.random() * HUB_CHAT.length)], t: 1.5 });
        }
      }
      if (n.waitT > 0) {
        n.waitT -= dt;
        n.vx = 0; n.vy = 0; n.moving = false;
        if (Math.hypot(me.x - n.x, me.y - n.y) < 48) {
          n.facing = me.x < n.x ? -1 : 1;
          n.aim = Math.atan2(me.y - n.y, me.x - n.x);
        }
        if (n.waitT <= 0) this.pickNpcTarget(n);
        continue;
      }
      const dx = n.tx - n.x, dy = n.ty - n.y, dist = Math.hypot(dx, dy);
      if (dist < 8) {
        n.waitT = 1.0 + Math.random() * 1.8;
        n.vx = 0; n.vy = 0; n.moving = false;
        continue;
      }
      const fd = dist > 20 && n.flow ? flowDir(map, n.flow, n.x, n.y) : null;
      let ux = fd ? fd.x : dx / dist, uy = fd ? fd.y : dy / dist;
      // separação suave entre NPCs para não empilharem
      for (let j = 0; j < this.npcs.length; j++) {
        if (i === j) continue;
        const m = this.npcs[j];
        const sx = n.x - m.x, sy = n.y - m.y, sd = Math.hypot(sx, sy);
        if (sd > 0.1 && sd < 15) { const w = (15 - sd) / 15 * 0.55; ux += (sx / sd) * w; uy += (sy / sd) * w; }
      }
      const ul = Math.hypot(ux, uy) || 1;
      ux /= ul; uy /= ul;
      const sp = 48;
      const k = 1 - Math.exp(-dt * 14);
      n.vx += (ux * sp - n.vx) * k;
      n.vy += (uy * sp - n.vy) * k;
      const prevX = n.x, prevY = n.y;
      n.x += n.vx * dt; n.y += n.vy * dt;
      collideCircle(map, n, n.r);
      for (const d of this.dummies) {
        const bx = n.x - d.x, by = n.y - d.y, bd = Math.hypot(bx, by), minD = n.r + d.r;
        if (bd > 0.01 && bd < minD) { n.x = d.x + (bx / bd) * minD; n.y = d.y + (by / bd) * minD; }
      }
      const moved = Math.hypot(n.x - prevX, n.y - prevY);
      const curSpd = Math.hypot(n.vx, n.vy);
      if (curSpd > 16 && moved < curSpd * dt * 0.45) {
        n.stuckT = (n.stuckT || 0) + dt;
        const side = i % 2 ? 1 : -1;
        n.x += -uy * side * sp * dt * 0.75; n.y += ux * side * sp * dt * 0.75;
        collideCircle(map, n, n.r);
        if (n.stuckT > 0.45) this.pickNpcTarget(n);
      } else n.stuckT = Math.max(0, (n.stuckT || 0) - dt * 3);
      n.moving = curSpd > 8 && (n.stuckT || 0) < 0.18;
      if (Math.abs(n.vx) > 8 && n.moving) n.facing = n.vx < 0 ? -1 : 1;
      if (n.moving) n.aim = Math.atan2(n.vy, n.vx);
    }

    // Bonecos de treino (mola de impacto e regeneração)
    for (const d of this.dummies) {
      d.flashT = Math.max(0, d.flashT - dt);
      d.x += (d.homeX - d.x) * Math.min(1, dt * 12) + d.kx * dt;
      d.y += (d.homeY - d.y) * Math.min(1, dt * 12) + d.ky * dt;
      d.kx *= Math.pow(0.02, dt); d.ky *= Math.pow(0.02, dt);
      if (d.hp < d.maxHp && d.flashT <= 0) d.hp = Math.min(d.maxHp, d.hp + dt * 180);
      d.facing = me.x < d.x ? -1 : 1;
    }

    // Projéteis de treino no lobby
    for (const s of this.shots) {
      s.life -= dt;
      if (s.boomerang && !s.returning && s.life < s.maxLife * 0.5) { s.returning = true; s.hitSet.clear(); }
      if (s.returning) {
        const a = Math.atan2(me.y - 4 - s.y, me.x - s.x);
        const sp = Math.hypot(s.vx, s.vy);
        s.vx = Math.cos(a) * sp; s.vy = Math.sin(a) * sp;
        if (Math.hypot(me.x - s.x, me.y - 4 - s.y) < 10) s.life = 0;
      }
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (pointBlocked(map, s.x, s.y)) {
        if (s.explode) r.explosion(s.x, s.y, s.explode.r * 0.7, s.explode.color);
        s.life = 0;
        continue;
      }
      for (const d of this.dummies) {
        if (s.hitSet.has(d.id)) continue;
        if (Math.hypot(d.x - s.x, d.y - 4 - s.y) < d.r + s.r + 3) {
          s.hitSet.add(d.id);
          const crit = Math.random() < 0.15;
          const dmg = Math.max(1, Math.round(s.dmg * (crit ? 1.8 : 1)));
          d.hp = Math.max(25, d.hp - dmg);
          d.flashT = 0.12;
          d.kx += Math.sign(s.vx || 1) * 38;
          r.onEvent({ type: 'hit', x: d.x, y: d.y - 10, v: dmg, c: crit ? 1 : 0 }, { players: [me] }, 'me');
          if (s.explode) r.explosion(s.x, s.y, s.explode.r * 0.75, s.explode.color);
          if (Math.random() < 0.14 && r.bubbles.length < 5) {
            r.bubbles.push({ x: d.x, y: d.y - 20, str: ['MIAU!', 'AI!', 'HSSS!'][Math.floor(Math.random() * 3)], t: 0.75 });
          }
          if (s.pierce > 0) s.pierce--; else { s.life = 0; break; }
        }
      }
    }
    this.shots = this.shots.filter(s => s.life > 0);

    // Partículas mágicas no portal da Arena, Portal Online e vaga-lumes na praça
    const pad = map.launchPad;
    if (Math.random() < dt * 12) {
      const a = Math.random() * Math.PI * 2, rad = Math.random() * pad.r;
      r.part({ x: pad.x + Math.cos(a) * rad, y: pad.y + Math.sin(a) * rad * 0.6, vx: (Math.random() - 0.5) * 8, vy: -14 - Math.random() * 16, life: 0.9, color: Math.random() < 0.35 ? '#80e8ff' : '#ffe070', size: 1.5, drag: 0.5 });
    }
    if (Math.random() < dt * 5) {
      r.part({ x: 310 + (Math.random() - 0.5) * 54, y: 112, vx: (Math.random() - 0.5) * 10, vy: -12 - Math.random() * 10, life: 0.8, color: '#80e8ff', size: 1.3, drag: 0.5 });
    }
    if (Math.random() < dt * 4) {
      r.part({ x: 40 + Math.random() * (map.w - 80), y: 120 + Math.random() * 240, vx: (Math.random() - 0.5) * 12, vy: -6 - Math.random() * 8, life: 1.4, color: '#c8ff90', size: 1.2, drag: 0.3 });
    }
  }

  frame(dt) {
    const { engine, me, map } = this;
    const inp = engine.input;
    const st = ui.get();
    const busy = !!st.menu || st.screen !== 'hub' || !!st.playerCard;
    const mv = busy ? { mx: 0, my: 0 } : inp.move();
    engine.renderer.touchActive = inp.isTouch;
    if (inp.isTouch) {
      if (inp.touchAim !== null) me.aim = inp.touchAim;
      else if (Math.hypot(mv.mx, mv.my) > 0.1) me.aim = Math.atan2(mv.my, mv.mx);
      else me.aim = inp.lastAimAngle || 0;
    } else {
      const mw = engine.renderer.screenToWorld(inp.mouse.x, inp.mouse.y);
      me.aim = Math.atan2(mw.y - (me.y - 6), mw.x - me.x);
    }
    tickPlayerTimers(me, dt);
    if (!busy && (inp.pressed('ShiftLeft') || inp.pressed('ShiftRight') || inp.pressed('Mouse2'))) {
      if (tryDodge(me, mv)) sfx('dodge');
    }
    if (!busy && inp.pressed('Space')) {
      sfx('bark');
      me.jumpT = 0.36;
      engine.renderer.bubbles.push({ x: me.x, y: me.y - 22, str: 'AU AU!', t: 0.85 });
    }
    const wantFire = !busy && (inp.isTouch ? inp.touchFiring : inp.mouse.down);
    if (me.dance && (Math.hypot(mv.mx, mv.my) > 0.1 || wantFire || me.dodgeT > 0 || me.jumpT > 0)) me.dance = null;

    me.firing = wantFire;
    movePlayer(me, mv, dt, map, null);

    // disparo livre no lobby (para testar armas/alcance nos alvos!)
    this.fireCd = Math.max(0, this.fireCd - dt);
    if (wantFire && this.fireCd <= 0) {
      this.fireCd = this.firePractice();
    }

    this.updateNpcsAndPractice(dt);

    // interação com estabelecimentos
    let near = null, nearDist = 34;
    for (const b of HUB_BUILDINGS) {
      if (!b.door) continue;
      const d = Math.hypot(me.x - b.door.x, me.y - b.door.y);
      if (d < nearDist) { nearDist = d; near = b; }
    }
    const pad = map.launchPad;
    const onPad = Math.hypot(me.x - pad.x, (me.y - pad.y) * 1.4) < pad.r + 6;
    const prompt = near ? { id: near.id, name: near.name } : onPad ? { id: 'play', name: 'JOGAR (ESCOLHER ARENA)' } : null;
    if ((prompt && prompt.id) !== (st.prompt && st.prompt.id)) ui.set({ prompt });
    if (!busy && prompt && inp.pressed('KeyE')) { ui.set({ menu: prompt.id }); sfx('click'); }
    // outros jogadores: todos da praça online (ou, sem praça, só os da sala) + recrutas da vila
    const room = netState.get().room;
    const myNet = netState.get().id;
    const view = { players: [me, ...this.npcs], zones: [], pickups: [], enemies: this.dummies, projectiles: this.shots, allies: [] };
    const pz = plazaState.get();
    this.plazaView = [];
    if (pz.status === 'on') {
      const myPid = profile.get().id;
      for (const p of pz.players) {
        if (p.id === pz.myId || p.st !== 'hub' || (p.pid && p.pid === myPid)) continue;
        const pos = plazaPos.get(p.id);
        if (!pos) continue;
        let o = this.others.get('pz:' + p.id);
        if (!o) { o = { x: pos.x, y: pos.y, vx: 0, vy: 0 }; this.others.set('pz:' + p.id, o); }
        const k = Math.min(1, dt * 10);
        o.vx = (pos.x - o.x) * 8; o.vy = (pos.y - o.y) * 8;
        o.x += (pos.x - o.x) * k; o.y += (pos.y - o.y) * k;
        const lo = p.look || {};
        const party = room && p.room === room.code;
        const vp = { id: 'pz:' + p.id, pzId: p.id, name: (party ? '★ ' : '') + p.name, nameColor: party ? '#60ff90' : '#80d0ff', x: o.x, y: o.y, vx: o.vx, vy: o.vy,
          dogId: lo.dogId || 'dachshund', skin: lo.skin || 0, hat: lo.hat || 'none', collar: lo.collar, weaponId: lo.weaponId || 'sausage_launcher', wl: lo.wl || 1,
          facing: pos.f || 1, moving: !!pos.m, aim: (pos.f || 1) < 0 ? Math.PI : 0, buffs: {}, hp: 1, maxHp: 0, gc: lo.gc ? 1 : 0, dance: cleanDance(pos.d) };
        view.players.push(vp);
        this.plazaView.push(vp);
      }
      plazaSendPos(me.x, me.y, me.facing < 0 ? -1 : 1, me.moving ? 1 : 0, me.dance || 0);
    } else plazaSendPos(me.x, me.y, me.facing < 0 ? -1 : 1, me.moving ? 1 : 0, me.dance || 0);
    if (room && pz.status !== 'on') {
      for (const p of room.players) {
        if (p.id === myNet) continue;
        let o = this.others.get(p.id);
        if (!o) { o = { x: p.hub?.x || map.playerSpawn.x + 20, y: p.hub?.y || map.playerSpawn.y, tx: p.hub?.x, ty: p.hub?.y, facing: 1, vx: 0, vy: 0 }; this.others.set(p.id, o); }
        if (o.tx !== undefined && o.tx) {
          o.vx = (o.tx - o.x) * 8; o.vy = (o.ty - o.y) * 8;
          o.x += (o.tx - o.x) * Math.min(1, dt * 10); o.y += (o.ty - o.y) * Math.min(1, dt * 10);
        }
        const lo = p.loadout;
        view.players.push({ id: p.id, name: p.name, x: o.x, y: o.y, vx: o.vx || 0, vy: o.vy || 0, dogId: lo.dogId, skin: lo.skin, hat: lo.hat, collar: lo.collar, weaponId: lo.weaponId, wl: lo.weaponLevel,
          facing: o.facing || 1, moving: !!o.moving, aim: (o.facing || 1) < 0 ? Math.PI : 0, connected: p.connected ? 1 : 0, buffs: {}, goldCoat: !!lo.gold, dance: o.dance || cleanDance(p.hub?.d) });
      }
    }
    if (room) {
      this.sendT -= dt;
      if (this.sendT <= 0) { this.sendT = 0.1; send({ t: 'hub', x: Math.round(me.x), y: Math.round(me.y), f: me.facing, m: me.moving ? 1 : 0, d: me.dance || 0 }); }
    }
    // minigames do Parquinho
    mgUpdate(dt, me, this.plazaView || []);
    // mouse em cima de outro jogador: destaca (clique para convidar)
    const hover = !busy && !inp.isTouch ? engine.plazaPlayerAt(inp.mouse.x, inp.mouse.y) : null;
    engine.renderer.mouse = { ...inp.mouse };
    engine.renderer.follow(me, map, dt, false);
    const time = engine.time;
    const useTouchHint = inp.isTouch;
    const claims = pendingClaims();
    engine.renderer.draw(view, this.mapView, {
      dt, time, me, meId: 'me', showNames: true, crosshair: !busy && !inp.isTouch,
      extraFloor: (ctx, t) => { drawLaunchPad(ctx, pad, t); mgDrawFloor(ctx, t); },
      overlayWorld: (ctx) => {
        mgDrawOverlay(ctx, time, id => (id === pz.myId ? me : (this.plazaView || []).find(v => v.pzId === id)));
        for (const d of this.dummies) {
          ctx.save(); ctx.translate(d.x, d.y + 12); ctx.scale(0.65, 0.65);
          drawText(ctx, 'TREINO', 0, 0, '#ffd890', 1, '#120a18', 'center');
          ctx.restore();
        }
        for (const b of HUB_BUILDINGS) {
          const hl = near === b;
          const bob = hl ? Math.sin(time * 7) * 1.8 : Math.sin(time * 2.2 + b.x * 0.05) * 0.6;
          ctx.save(); ctx.translate(b.x + b.w / 2, b.y - 2 + bob); ctx.scale(0.85, 0.85);
          drawText(ctx, b.name, 0, 0, hl ? '#ffd040' : '#ffffff', 1, '#120a18', 'center');
          ctx.restore();
          if (b.id === 'missions' && claims > 0) {
            ctx.save(); ctx.translate(b.x + b.w / 2, b.y - 12 + Math.sin(time * 6) * 2); ctx.scale(0.75, 0.75);
            drawText(ctx, `! ${claims} PRÊMIO(S)`, 0, 0, '#60ff90', 1, '#120a18', 'center');
            ctx.restore();
          }
          if (hl) {
            ctx.save(); ctx.translate(b.door.x, b.door.y - 4 + Math.sin(time * 6) * 1.5); ctx.scale(0.8, 0.8);
            drawText(ctx, useTouchHint ? 'TOQUE P/ ENTRAR' : '[E] ENTRAR', 0, 0, '#ffd040', 1, '#120a18', 'center');
            ctx.restore();
          }
        }
        if (hover) {
          ctx.save(); ctx.translate(hover.x, hover.y + 9); ctx.scale(0.6, 0.6);
          drawText(ctx, 'CLIQUE P/ CONVIDAR', 0, 0, '#ffd040', 1, '#120a18', 'center');
          ctx.restore();
        }
        ctx.save(); ctx.translate(pad.x, pad.y - 26 + Math.sin(time * 4) * 1.5); ctx.scale(0.85, 0.85);
        drawText(ctx, onPad ? (useTouchHint ? 'TOQUE P/ JOGAR!' : '[E] JOGAR!') : '★ ARENA ★', 0, 0, onPad ? '#ffd040' : '#ffe0a0', 1, '#120a18', 'center');
        ctx.restore();
      },
      ambient: 0.08,
    });
  }
}

// ======================================================================= HUD comum
function buildHud(view, me, extra) {
  const dog = DOG_MAP[me.dogId];
  const boss = view.bossInfo;
  return {
    hp: Math.max(0, Math.round(me.hp)), maxHp: me.maxHp, xp: me.xp, xpNext: me.xpNext, level: me.level,
    weaponId: me.weaponId, wl: me.wl || me.weaponLevel || 1, evolved: (me.ev || me.evolved || []).includes(me.weaponId),
    abilityCd: me.abilityCd, abilityMax: me.abilityMax || dog.ability.cd, abilityName: dog.ability.name, dogId: me.dogId,
    dodgeCd: me.dodgeCd, dodgeMax: 1.1 * (me.dodgeCdMul || 1),
    wave: view.wave, phase: view.phase, countdown: view.countdown, remaining: view.remaining, killed: view.totalKilled,
    myKills: me.kills, bones: Math.round(me.bones), spunWave: Math.max(me.spunWave || 0, me.sw || 0),
    // quem já girou a roleta nesta onda (só uma aposta por onda para o time todo)
    gambler: (view.players.find(p => p !== me && Math.max(p.spunWave || 0, p.sw || 0) === view.wave) || {}).name || null,
    score: Math.round(view.score), time: view.time, pend: me.pendingPicks ?? me.pend ?? 0,
    down: !!me.down, dead: !!me.dead, downT: me.downT, buffs: me.buffs || {}, taken: me.tk && me.tk.length ? me.tk : me.taken || [],
    boss: boss ? { name: BOSS_MAP[boss.type]?.name || '', title: BOSS_MAP[boss.type]?.title || '', hp: boss.hp, maxHp: boss.maxHp, phase: boss.phase, armor: boss.armor, type: boss.type } : null,
    players: view.players.map(p => ({ id: p.id, name: p.name, rc: p.rc || 0, dogId: p.dogId, hp: Math.round(p.hp), maxHp: p.maxHp, down: !!p.down, dead: !!p.dead, connected: p.connected !== 0 && p.connected !== false, me: p === me })),
    crate: extra.crate, storm: !!view.storm, ping: extra.ping, online: extra.online, mapName: extra.mapName, eventName: extra.eventName,
    fireMode: profile.get().settings.fireMode || 'manual',
    modeInfo: extra.modeInfo ? { ...extra.modeInfo, house: view.house ? { hp: Math.round(view.house.hp), maxHp: view.house.maxHp } : null,
      race: extra.modeInfo.mode === 'race' ? view.players.map(p => ({ id: p.id, name: p.name, bones: Math.round(p.bones || 0), me: p === me })).sort((a, b) => b.bones - a.bones) : null } : null,
    godMode: !!(me.godMode || me.god), superDmg: !!(me.superDmg || me.sdmg), noCd: !!(me.noCd || me.nocd),
  };
}

function nearestCrate(pickups, p) {
  let best = null, bd = 26;
  for (const k of pickups) if (k.kind === 'crate') { const d = Math.hypot(k.x - p.x, k.y - p.y); if (d < bd) { bd = d; best = k; } }
  return best ? { wid: best.wid, name: WEAPON_MAP[best.wid]?.name, rarity: WEAPON_MAP[best.wid]?.rarity } : null;
}

export const FIRE_MODES = ['manual', 'smart', 'always'];
export const FIRE_LABEL = { manual: 'MANUAL', smart: 'AUTOMÁTICO (só com gato no alcance)', always: 'SEMPRE ATIRANDO' };

function losClear(map, x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 10);
  for (let i = 1; i < n; i++) if (pointBlocked(map, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)) return false;
  return true;
}

// Mira e disparo conforme o modo escolhido (suporta mouse + joystick direito de toque).
// smart: procura o gato visível mais próximo dentro do alcance da arma; atira e mira sozinho nele.
function fireControl(engine, me, enemies, map, blocked) {
  const s = profile.get().settings;
  const mode = s.fireMode || 'manual';
  const inp = engine.input;
  engine.renderer.touchActive = inp.isTouch;
  const touchFiring = inp.touchFiring && inp.touchAim !== null;
  const mouseDown = inp.mouse.down;
  const mw = engine.renderer.screenToWorld(inp.mouse.x, inp.mouse.y);
  const baseAim = inp.isTouch ? (inp.touchAim ?? inp.lastAimAngle ?? 0) : Math.atan2(mw.y - (me.y - 6), mw.x - me.x);
  const baseLook = inp.isTouch ? { x: me.x + Math.cos(baseAim) * 70, y: me.y + Math.sin(baseAim) * 70 } : mw;
  if (blocked) return { aim: baseAim, look: baseLook, firing: false };
  if (touchFiring) {
    const a = inp.touchAim;
    return { aim: a, look: { x: me.x + Math.cos(a) * 85, y: me.y + Math.sin(a) * 85 }, firing: true };
  }
  let target = null;
  if (mode === 'smart' || s.autoAim || (inp.isTouch && mode === 'always')) {
    const w = WEAPON_MAP[me.weaponId];
    const range = (w ? w.range : 220) * (me.rangeMul || 1) + 8;
    let bd = range * range;
    for (const e of enemies) {
      if (e.invis || e.dead) continue;
      const d = (e.x - me.x) ** 2 + (e.y - me.y) ** 2;
      if (d < bd && losClear(map, me.x, me.y - 4, e.x, e.y - 4)) { bd = d; target = e; }
    }
  }
  const targetAim = target ? Math.atan2(target.y - 4 - (me.y - 6), target.x - me.x) : null;
  let aim = baseAim, firing = false;
  if (mode === 'manual') {
    firing = !inp.isTouch && mouseDown;
    if (s.autoAim && targetAim !== null) aim = targetAim;
  } else if (mode === 'always') {
    firing = true;
    if ((s.autoAim || inp.isTouch) && targetAim !== null) aim = targetAim;
  } else { // smart: mouse ou analógico direito têm prioridade
    if (!inp.isTouch && mouseDown) { firing = true; }
    else if (targetAim !== null) { firing = true; aim = targetAim; }
  }
  const look = inp.isTouch ? { x: me.x + Math.cos(aim) * 65, y: me.y + Math.sin(aim) * 65 } : mw;
  return { aim, look, firing };
}

// ======================================================================= SOLO
class LocalGame {
  constructor(engine, mapId, eventId, opts = {}) {
    this.kind = 'solo';
    this.engine = engine;
    this.opts = opts;
    this.world = new World({ mapId, seed: opts.seed ?? ((Math.random() * 1e9) | 0), eventId, mode: opts.mode, mutators: opts.mutators });
    this.isCatBoss = this.world.mode === 'catboss';
    const lo = loadout();
    if (this.isCatBoss) {
      this.world.setCatBossPlayer('me', lo.name, opts.bossType || 'rei_maine', false);
      this.world.spawnAiDogPack();
      this.me = newPlayer('me', lo);
      this.me.mods = freshMods();
      computeStats(this.me);
      this.me.isCam = true;
      this.me.x = this.world.map.playerSpawn.x; this.me.y = this.world.map.playerSpawn.y;
    } else {
      this.me = this.world.addPlayer('me', lo);
    }
    this.mapView = new MapView(this.world.map, this.world.mapDef.layout);
    this.acc = 0;
    this.ended = false;
    engine.renderer.follow(this.me, this.world.map, 0, true);
    engine.renderer.corpses = []; engine.renderer.fx = []; engine.renderer.particles = [];
    this.event = eventId ? EVENTS.find(e => e.id === eventId) : null;
  }

  chooseCard(i) { this.world.action('me', 'card', i); }
  voteVictory(choice) { this.world.action('me', 'victory', choice); }
  spinGamble() { this.world.action('me', 'gamble'); }
  dance(id) { this.world.action('me', 'dance', id); }
  pickBossType(t) { this.world.action('me', 'boss_type', t); }

  frame(dt) {
    const { engine, world, me } = this;
    const st = ui.get();
    const inp = engine.input;
    const paused = st.paused || !!st.cards && false;
    const blocked = st.paused || !!st.cards || !!st.over || !!st.victory;
    const mv = blocked ? { mx: 0, my: 0 } : inp.move();
    const aimTargets = this.isCatBoss ? world.players : world.enemies;
    const { aim, look, firing } = fireControl(engine, me, aimTargets, world.map, blocked);
    if (!st.paused) {
      world.setInput('me', { mx: mv.mx, my: mv.my, aim, firing });
      if (!blocked) {
        if (inp.pressed('Space')) world.action('me', 'ability');
        if (inp.pressed('ShiftLeft') || inp.pressed('ShiftRight') || inp.pressed('Mouse2')) world.action('me', 'dodge');
        if (inp.pressed('KeyE')) world.action('me', 'interact');
      }
      this.acc += dt;
      let n = 0;
      while (this.acc >= STEP && n++ < 4) { world.update(STEP); this.acc -= STEP; }
      if (this.acc > STEP * 2) this.acc = 0; // aparelho lento: não acumula atraso (evita a "bola de neve" de travadas)
      if (this.isCatBoss && world.catBoss) {
        const be = world.enemies.find(e => e.id === world.catBoss.eid && !e.dead);
        if (be) { me.x = be.x; me.y = be.y; me.hp = be.hp; me.maxHp = be.maxHp; }
        else { me.x = world.catBoss.lastX || me.x; me.y = world.catBoss.lastY || me.y; }
      }
      for (const e of world.drainEvents()) { engine.renderer.onEvent(e, world, 'me'); engine.gameEvent(e, 'me'); }
    }
    if (world.over && !this.ended) {
      this.ended = true;
      const sum = this.isCatBoss ? world.catBossSummary(me.dogId, me.weaponId, false) : world.summaryFor(me);
      if (this.opts.mode === 'daily') sum.daily = this.opts.day;
      const res = applyRun(sum);
      setTimeout(() => ui.set({ over: { summary: sum, result: res, team: null } }), 1200);
    }
    const cb = world.catBoss;
    const cbe = cb ? world.enemies.find(e => e.id === cb.eid && !e.dead) : null;
    const cbInfo = cb ? {
      id: cb.id, n: cb.name, t: cb.type, nt: cb.nextType || cb.type, eid: cb.eid,
      hp: cbe ? Math.round(cbe.hp) : 0, mhp: cbe ? cbe.maxHp : cb.maxHp || 1, ph: cbe ? cbe.phase || 1 : 1, arm: cbe && cbe.armor ? 1 : 0,
      c1: cb.cd1, m1: cb.max1, c2: cb.cd2, m2: cb.max2, c3: cb.cd3, m3: cb.max3, kl: cb.kills || 0, dmg: Math.round(cb.dmgDealt || 0),
    } : null;
    const view = {
      players: world.players, enemies: world.enemies, projectiles: world.projectiles, pickups: world.pickups, zones: world.zones, allies: world.allies,
      wave: world.wave, phase: world.phase, countdown: world.countdown, remaining: world.spawnQueue.reduce((a, q) => a + q.group, 0) + world.enemies.length,
      totalKilled: world.totalKilled, score: world.score, time: world.time, storm: world.storm,
      house: world.house ? { ...world.house, hit: world.house.hitT > 0 } : null,
      modeInfo: { mode: world.mode, tl: world.timeLimit ? Math.max(0, world.timeLimit - world.time) : null, mutators: world.mutators, king: null, catBoss: cbInfo },
      bossInfo: world.boss && !world.boss.dead ? { type: world.boss.type, hp: world.boss.hp, maxHp: world.boss.maxHp, phase: world.boss.phase, armor: world.boss.armor } : null,
    };
    engine.renderer.mouse = { ...inp.mouse };
    engine.renderer.follow(me, world.map, dt, false, look);
    const amb = Math.max(world.mapDef.ambient, (this.event && this.event.mods.ambient) || 0, world.ev.ambient || 0);
    engine.renderer.draw(view, this.mapView, { dt: st.paused ? 0 : dt, time: engine.time, me, meId: 'me', showNames: this.isCatBoss, crosshair: !blocked, ambient: amb, storm: world.storm, lowHp: me.maxHp && me.hp / me.maxHp < 0.3 && !me.dead, allyMarkers: this.isCatBoss });
    engine.hudT -= dt;
    if (engine.hudT <= 0) {
      engine.hudT = engine.renderer.low ? 0.15 : 0.08; // HUD (React) atualiza menos vezes no modo leve
      const hud = buildHud(view, me, { crate: this.isCatBoss ? null : nearestCrate(world.pickups, me), online: false, mapName: world.mapDef.name, eventName: this.event?.name, modeInfo: view.modeInfo });
      hud.isCatBoss = this.isCatBoss;
      ui.set({ hud });
    }
    void paused;
  }
}

// ======================================================================= ONLINE
const INTERP = 0.11;
class OnlineGame {
  constructor(engine, msg) {
    this.kind = 'online';
    this.engine = engine;
    this.mapId = msg.mapId;
    this.mapDef = MAP_MAP[msg.mapId];
    this.map = generateMap(this.mapDef.layout, msg.seed);
    this.mapView = new MapView(this.map, this.mapDef.layout);
    this.myId = netState.get().id;
    const lo = loadout();
    this.me = newPlayer(this.myId, lo);
    this.me.mods = freshMods();
    computeStats(this.me);
    const sp = (msg.players || []).find(p => p.id === this.myId);
    if (sp) { this.me.x = sp.x; this.me.y = sp.y; } else { this.me.x = this.map.playerSpawn.x; this.me.y = this.map.playerSpawn.y; }
    this.snaps = [];
    this.offset = null;
    this.sendT = 0;
    this.lastTp = null; this.lastDash = null;
    this.ended = false;
    this.event = msg.eventId ? EVENTS.find(e => e.id === msg.eventId) : null;
    this.mode = msg.mode || 'classic';
    // Versus: o Rei dos Gatos não tem cachorro; "me" vira só a câmera que ele move pelo mapa
    this.isKing = !!msg.kingId && msg.kingId === this.myId;
    this.isCatBoss = !!msg.catBossId && msg.catBossId === this.myId;
    if (this.isKing) { this.me.speed = 190; this.me.isCam = true; ui.set({ kingSel: null }); }
    if (this.isCatBoss) {
      const kit = PLAYABLE_BOSS_MAP[msg.bossType] || PLAYABLE_BOSS_MAP.rei_maine;
      this.me.speed = kit.speed / 1.1;
      this.me.r = BOSS_MAP[kit.id]?.r || 18;
      this.me.isCam = true;
    }
    this.lastBossTp = null;
    this.view = { players: (this.isKing || this.isCatBoss) ? [] : [this.me], enemies: [], projectiles: [], pickups: [], zones: [], allies: [] };
    engine.renderer.follow(this.me, this.map, 0, true);
    engine.renderer.corpses = []; engine.renderer.fx = []; engine.renderer.particles = [];
  }

  onSnap(msg) {
    const now = performance.now() / 1000;
    const s = msg.s;
    const off = s.t - now;
    this.offset = this.offset === null ? off : this.offset + (off - this.offset) * 0.08;
    if (off > this.offset) this.offset += (off - this.offset) * 0.3;
    this.snaps.push({ t: s.t, s, E: decorateEnemies(readEnemies(s.E), s.EL), A: readAllies(s.A), recv: now });
    if (this.snaps.length > 30) this.snaps.shift();
    const latest = this.snaps[this.snaps.length - 1];
    this.latest = latest;
    for (const e of msg.ev) { this.engine.renderer.onEvent(e, this.view, this.myId); this.engine.gameEvent(e, this.myId); }
  }

  onOver(msg) {
    if (this.ended) return;
    this.ended = true;
    const res = applyRun(msg.summary, netMode() === 'p2p');
    setTimeout(() => ui.set({ over: { summary: msg.summary, result: res, team: msg.team } }), 1000);
  }

  chooseCard(i) { send({ t: 'act', a: 'card', i }); }
  voteVictory(choice) { send({ t: 'act', a: 'victory', i: choice }); }
  spinGamble() { send({ t: 'act', a: 'gamble' }); }
  dance(id) { if (this.me.down || this.me.dead) return; this.me.dance = id; send({ t: 'act', a: 'dance', i: id }); }
  pickBossType(t) { send({ t: 'act', a: 'boss_type', i: t }); }

  frame(dt) {
    const { engine, me, map } = this;
    const inp = engine.input;
    const st = ui.get();
    const L = this.latest;
    const blocked = !!st.paused || !!st.cards || !!st.over || !!st.victory;
    const mv = blocked ? { mx: 0, my: 0 } : inp.move();
    const aimTargets = this.isCatBoss ? this.view.players : this.view.enemies;
    const { aim, look, firing } = this.isKing ? { aim: 0, look: null, firing: false } : fireControl(engine, me, aimTargets, map, blocked);
    me.aim = aim;
    me.firing = firing;
    // Rei dos Gatos: clique no mapa solta o gato escolhido no painel
    if (this.isKing && !blocked && inp.pressed('Mouse0')) {
      const sel = ui.get().kingSel;
      if (sel) { const wp = engine.renderer.screenToWorld(inp.mouse.x, inp.mouse.y); send({ t: 'act', a: 'summon', i: { t: sel.t, boss: !!sel.boss, x: Math.round(wp.x), y: Math.round(wp.y) } }); sfx('click'); if (sel.boss) ui.set({ kingSel: null }); }
    }
    if (me.dance && (Math.hypot(mv.mx, mv.my) > 0.1 || firing || me.down || me.dead)) me.dance = null;
    // estado autoritativo do servidor para o meu cachorro ou Gato Chefão
    const serverCb = L && L.s.md && L.s.md.cb;
    if (L && this.isCatBoss && serverCb) {
      me.speed = (serverCb.sp || 68) / 1.1;
      me.r = serverCb.r || 18;
      me.hp = serverCb.hp;
      me.maxHp = serverCb.mhp;
      if (serverCb.atk || this.lastBossTp === null || serverCb.tp !== this.lastBossTp) {
        me.x = serverCb.x; me.y = serverCb.y;
        this.lastBossTp = serverCb.tp;
      }
    } else if (L) {
      const P = L.s.P.find(p => p.id === this.myId);
      if (P) {
        for (const k of ['hp', 'maxHp', 'down', 'dead', 'level', 'xp', 'xpNext', 'bones', 'kills', 'score', 'pend', 'abilityCd', 'abilityMax', 'shieldT', 'jumpT',
          'vortexT', 'spinT', 'hoseT', 'trailT', 'flashT', 'invulnT', 'downT', 'reviveP', 'weaponId', 'wl', 'ev', 'speed', 'dodgeCdMul', 'buffs', 'dogId', 'skin', 'hat', 'collar', 'name', 'god', 'sdmg', 'nocd', 'sw', 'tk']) me[k] = P[k];
        me.down = !!P.down; me.dead = !!P.dead;
        me.weapon = me.weapon || {}; me.weapon.slowMove = WEAPON_MAP[P.weaponId]?.slowMove;
        if (this.lastTp !== null && P.tp !== this.lastTp) { me.x = P.x; me.y = P.y; }
        this.lastTp = P.tp;
        if (this.lastDash !== null && P.dashSeq !== this.lastDash && P.dashDir) { me.dashT = P.dashT; me.dashDir = P.dashDir; me.dashSpeed = P.dashSpeed; }
        this.lastDash = P.dashSeq;
        if (me.down || me.dead) { me.x += (P.x - me.x) * 0.5; me.y += (P.y - me.y) * 0.5; }
      }
    }
    // predição local do movimento
    const dodgeT = me.dodgeT, dashT = me.dashT;
    tickPlayerTimers(me, dt);
    me.dodgeT = Math.max(0, dodgeT - dt); me.dashT = Math.max(0, dashT - dt);
    if (!blocked && !this.isKing) {
      if (this.isCatBoss) {
        if (inp.pressed('Space')) send({ t: 'act', a: 'ability' });
        if (inp.pressed('ShiftLeft') || inp.pressed('ShiftRight') || inp.pressed('Mouse2')) send({ t: 'act', a: 'dodge' });
        if (inp.pressed('KeyE')) send({ t: 'act', a: 'interact' });
      } else {
        if (inp.pressed('ShiftLeft') || inp.pressed('ShiftRight') || inp.pressed('Mouse2')) { if (tryDodge(me, mv)) send({ t: 'act', a: 'dodge' }); }
        if (inp.pressed('Space')) send({ t: 'act', a: 'ability' });
        if (inp.pressed('KeyE')) send({ t: 'act', a: 'interact' });
      }
    }
    if (!this.isCatBoss || !(serverCb && serverCb.atk)) {
      movePlayer(me, mv, dt, map, { storm: !this.isCatBoss && L && L.s.storm });
    }
    this.sendT -= dt;
    if (this.sendT <= 0 && !this.isKing) {
      this.sendT = 1 / 30;
      send({ t: 'in', mx: +mv.mx.toFixed(3), my: +mv.my.toFixed(3), aim: +aim.toFixed(3), firing, x: +me.x.toFixed(1), y: +me.y.toFixed(1), vx: Math.round(me.vx), vy: Math.round(me.vy), moving: me.moving });
    }
    // monta a visão interpolada
    const view = this.view;
    if (L) {
      const now = performance.now() / 1000;
      const rt = now + this.offset - INTERP;
      let a = null, b = null;
      for (let i = this.snaps.length - 1; i >= 0; i--) if (this.snaps[i].t <= rt) { a = this.snaps[i]; b = this.snaps[i + 1] || a; break; }
      if (!a) { a = this.snaps[0]; b = a; }
      const k = b.t > a.t ? Math.max(0, Math.min(1, (rt - a.t) / (b.t - a.t))) : 1;
      const bMap = new Map(b.E.map(e => [e.id, e]));
      view.enemies = a.E.map(e => { const e2 = bMap.get(e.id); if (!e2) return e; return { ...e2, x: e.x + (e2.x - e.x) * k, y: e.y + (e2.y - e.y) * k }; });
      for (const e of b.E) if (!a.E.find(q => q.id === e.id)) view.enemies.push(e);
      if (this.isCatBoss && serverCb && !serverCb.atk) {
        const myBoss = view.enemies.find(e => e.id === serverCb.eid);
        if (myBoss) {
          myBoss.x = me.x; myBoss.y = me.y;
          if (firing) myBoss.facing = Math.cos(aim) < 0 ? -1 : 1;
          else if (Math.abs(me.vx) > 6) myBoss.facing = me.vx < 0 ? -1 : 1;
        }
      }
      const bA = new Map(b.A.map(x => [x.id, x]));
      view.allies = a.A.map(x => { const y = bA.get(x.id); return y ? { ...y, x: x.x + (y.x - x.x) * k, y: x.y + (y.y - x.y) * k } : x; });
      // projéteis: extrapolados a partir do snapshot mais recente
      const since = Math.min(0.12, now - L.recv);
      view.projectiles = readProjectiles(L.s.Pr).map(p => (p.lob ? p : { ...p, x: p.x + p.vx * since, y: p.y + p.vy * since }));
      view.pickups = readPickups(L.s.K);
      view.zones = readZones(L.s.Z);
      const pa = new Map(a.s.P.map(p => [p.id, p]));
      view.players = L.s.P.map(P => {
        if (P.id === this.myId) return me;
        const p0 = pa.get(P.id) || P;
        const pb = b.s.P.find(q => q.id === P.id) || P;
        return { ...P, x: p0.x + (pb.x - p0.x) * k, y: p0.y + (pb.y - p0.y) * k };
      });
      if (!view.players.includes(me) && !this.isKing && !this.isCatBoss) view.players.push(me);
      const bi = L.s.boss;
      view.bossInfo = bi;
      if (bi) for (const e of view.enemies) if (e.type === bi.type) { e.phase = bi.phase; e.armor = bi.armor; }
      if (PHASES[L.s.ph] === 'victory' && !ui.get().victory && !this.ended) ui.set({ victory: { wave: L.s.wave, c: 0, l: 0, voters: L.s.P.length, mine: null } });
      view.wave = L.s.wave; view.phase = PHASES[L.s.ph]; view.countdown = L.s.cd; view.remaining = L.s.rem; view.totalKilled = L.s.kl;
      view.score = L.s.sc; view.time = L.s.t; view.storm = L.s.storm;
      const md = L.s.md || {};
      view.house = md.h ? { x: md.h[0], y: md.h[1], hp: md.h[2], maxHp: md.h[3], hit: !!md.h[4] } : null;
      view.modeInfo = { mode: md.m || 'classic', tl: md.tl ?? null, mutators: md.mu || [], king: md.k || null, catBoss: md.cb || null };
    }
    engine.renderer.mouse = { ...inp.mouse };
    engine.renderer.follow(me, map, dt, false, look);
    const amb = Math.max(this.mapDef.ambient, (this.event && this.event.mods.ambient) || 0, ...(view.modeInfo?.mutators || []).map(id => MUTATOR_MAP[id]?.mods.ambient || 0));
    engine.renderer.draw(view, this.mapView, { dt, time: engine.time, me, meId: this.myId, showNames: profile.get().settings.showNames, crosshair: !blocked, ambient: amb, storm: view.storm, lowHp: me.maxHp && me.hp / me.maxHp < 0.3 && !me.dead, allyMarkers: true });
    engine.hudT -= dt;
    if (engine.hudT <= 0 && L) {
      engine.hudT = engine.renderer.low ? 0.15 : 0.08; // HUD (React) atualiza menos vezes no modo leve
      const roomPlayers = netState.get().room?.players || [];
      const hud = buildHud(view, me, { crate: this.isCatBoss ? null : nearestCrate(view.pickups, me), ping: netState.get().ping, online: true, mapName: this.mapDef.name, eventName: this.event?.name, modeInfo: view.modeInfo });
      hud.isKing = this.isKing;
      hud.isCatBoss = this.isCatBoss;
      for (const hp of hud.players) { const rp = roomPlayers.find(r => r.id === hp.id); hp.ping = rp ? rp.ping : 0; if (rp) hp.connected = rp.connected; }
      ui.set({ hud });
    }
  }
}
