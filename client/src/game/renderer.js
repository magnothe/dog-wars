// Renderizador do mundo (lobby e partidas). Trabalha com uma "view" que tem os mesmos campos
// do World da simulação — serve tanto para o modo solo quanto para os snapshots da rede.
import { frame, frameCanvas, count, has } from './atlas.js';
import { drawText, lightSprite, makeCanvas, whiteOf, tintOf } from './pixel.js';
import { getHat, getItem, getCrate, getDog } from './sprites.js';
import { charScale, dogWorldH, catWorldH, drawFrame, dogFrame, catFrame, weaponFrame, weaponScale, PROJ_ART, catArt, setSnap, crispFor } from './art.js';
import { setFloorRes } from './mapRender.js';
import { RARITIES } from '../../../shared/data/rarity.js';

// Os sprites de aviso (telegraph) vieram com fundo roxo opaco (~rgb 104,20,91) no atlas.
// Remove esse fundo uma vez por quadro e guarda o resultado em cache.
const keyedCache = new Map();
function keyedTelegraph(anim, fi) {
  const k = anim + '/' + fi;
  if (keyedCache.has(k)) return keyedCache.get(k);
  const f = frame('telegraph', anim, fi);
  if (!f) return null;
  const c = makeCanvas(f.w, f.h);
  const g = c.getContext('2d');
  g.drawImage(f.img, f.sx, f.sy, f.w, f.h, 0, 0, f.w, f.h);
  try {
    const im = g.getImageData(0, 0, f.w, f.h), d = im.data;
    const BR = 104, BG = 20, BB = 91;
    for (let o = 0; o < d.length; o += 4) {
      if (d[o + 3] === 0) continue;
      // o desenho é vermelho/laranja/amarelo (azul ~0); o fundo é o único tom com muito azul e pouco verde
      if (d[o + 1] > 90) continue;
      const a = Math.max(0, Math.min(1, 1 - d[o + 2] / BB));
      if (a < 0.4) { d[o + 3] = 0; continue; }
      d[o] = Math.min(255, (d[o] - BR * (1 - a)) / a);
      d[o + 1] = Math.max(0, Math.min(255, (d[o + 1] - BG * (1 - a)) / a));
      d[o + 2] = 0;
      d[o + 3] = Math.round(d[o + 3] * a);
    }
    g.putImageData(im, 0, 0);
  } catch { /* canvas contaminado: usa como está */ }
  const out = { img: c, sx: 0, sy: 0, w: f.w, h: f.h };
  keyedCache.set(k, out);
  return out;
}
import { WEAPON_MAP } from '../../../shared/data/weapons.js';
import { enemyDef } from '../../../shared/data/cats.js';
import { DANCE_MAP } from '../../../shared/data/dances.js';
import { sfx, setListener } from './audio.js';
import { touchStore } from './input.js';

const TAU = Math.PI * 2;
// Resolução inicial: telas de toque / aparelhos com pouca CPU ou memória começam mais leves.
const IS_TOUCH = typeof window !== 'undefined' && (matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);
const WEAK = typeof navigator !== 'undefined' && ((navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4);
function defaultScale() {
  if (typeof window === 'undefined') return 1;
  const big = Math.max(window.innerWidth, window.innerHeight) > 1400; // tela grande = muitos pixels
  if (IS_TOUCH) return WEAK ? 0.625 : 0.75;
  if (WEAK) return big ? 0.75 : 0.875;
  return 1;
}
const hueCache = new WeakMap(); // agulhas inimigas recoloridas uma vez (ctx.filter por quadro é caríssimo)
function hueShifted(f) {
  let m = hueCache.get(f.img);
  if (!m) { m = new Map(); hueCache.set(f.img, m); }
  const k = f.sx + ',' + f.sy;
  let c = m.get(k);
  if (!c) {
    c = makeCanvas(f.w, f.h);
    const g = c.getContext('2d');
    g.filter = 'hue-rotate(160deg)';
    g.drawImage(f.img, f.sx, f.sy, f.w, f.h, 0, 0, f.w, f.h);
    m.set(k, c);
  }
  return c;
}
const idHash = id => { let h = 0; const s = String(id); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };

// Quadros de morte aproveitáveis de cada folha. null = quadros quebrados na folha -> usa a morte própria do renderizador.
const DIE_FRAMES = {
  malhado: [0, 1, 2, 3, 5, 6], // quadro 4 veio em pedaços
  gato_imperial: [1, 2, 3, 4, 5, 6, 7], // quadro 0 tem o texto "DEFEATED"
  rainha: [1, 2, 3, 4],      // quadro 0 tem o texto "DEFEAT"
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = { x: 0, y: 0 };
    this.zoom = 3;
    this.shake = 0;
    this.particles = [];
    this.fx = [];        // efeitos de sprite
    this.texts = [];     // números de dano e textos flutuantes
    this.corpses = [];
    this.bubbles = [];   // balões de fala ("MIAU!")
    this.speech = new Map(); // chat: id do jogador -> { text, t }
    this.heads = new Map();  // posição (mundo) acima da cabeça de cada jogador no quadro atual
    this.markerAt = new Map(); // posição (tela) do ícone de aliado fora da tela
    this.lastShot = new Map();
    this.lightCanvas = makeCanvas(16, 16);
    this.mouse = { x: 0, y: 0, down: false };
    this.fireKick = 0;
    this.settings = { shake: true, lights: true, quality: 'auto' };
    // Escala de renderização (resolução interna do canvas / tamanho na tela). Em celular e PC fraco o jogo
    // desenha menos pixels e o navegador estica o canvas — bem mais leve. No modo "auto" ela se ajusta
    // sozinha conforme o FPS medido.
    this.rs = defaultScale();
    this.low = this.rs < 1;  // efeitos reduzidos (menos partículas, suavização barata)
    this.perf = { acc: 0, frames: 0, goodT: 0, cool: 0 };
    this.resize();
  }

  setQuality(q) {
    q = q || 'auto';
    if (q === this.settings.quality && this._qInit) return;
    this.settings.quality = q; this._qInit = true;
    const rs = q === 'high' ? 1 : q === 'low' ? 0.5 : defaultScale();
    this.low = q === 'low' || (q === 'auto' && rs < 1);
    this.perf = { acc: 0, frames: 0, goodT: 0, cool: 0 };
    if (rs !== this.rs) { this.rs = rs; this.resize(); }
  }

  // Mede o FPS e, no modo auto, baixa a resolução quando o jogo engasga (e sobe devagar quando sobra).
  perfTick(dt) {
    if (this.settings.quality !== 'auto' || !(dt > 0)) return;
    const P = this.perf;
    if (document.hidden) { P.acc = 0; P.frames = 0; return; }
    P.acc += dt; P.frames++; P.cool = Math.max(0, P.cool - dt);
    if (P.acc < 1.5) return;
    const fps = P.frames / P.acc;
    P.acc = 0; P.frames = 0;
    if (P.cool > 0) return;
    if (fps < 45 && this.rs > 0.5) {
      this.rs = Math.max(0.5, Math.round((this.rs - 0.125) * 1000) / 1000);
      this.low = true; P.goodT = 0; P.cool = 2;
      this.resize();
    } else if (fps < 50 && !this.low) {
      this.low = true; P.cool = 2;
    } else if (fps > 58) {
      P.goodT += 1.5;
      // só sobe depois de bastante tempo estável (evita ficar alternando)
      if (P.goodT >= 12 && this.rs < defaultScale()) {
        this.rs = Math.min(defaultScale(), this.rs + 0.125);
        if (this.rs >= 1) this.low = false;
        P.goodT = 0; P.cool = 4;
        this.resize();
      }
    } else P.goodT = 0;
  }

  resize() {
    const vv = window.visualViewport;
    const w = Math.round(vv ? vv.width : window.innerWidth);
    const h = Math.round(vv ? vv.height : window.innerHeight);
    const rs = this.rs || 1;
    this.canvas.width = Math.max(1, Math.round(w * rs)); this.canvas.height = Math.max(1, Math.round(h * rs));
    this.vw = w; this.vh = h; // tamanho lógico (CSS); o canvas real é vw*rs x vh*rs
    this.zoom = Math.max(1.2, Math.min(4.2, Math.min(h / 285, w / 350)));
    setFloorRes(this.zoom * rs);
    this.lightCanvas.width = Math.max(1, Math.ceil(w / 4));
    this.lightCanvas.height = Math.max(1, Math.ceil(h / 4));
  }

  screenToWorld(sx, sy) { return { x: this.cam.x + sx / this.zoom, y: this.cam.y + sy / this.zoom }; }

  follow(target, map, dt, instant = false, look = null) {
    const vw = this.vw / this.zoom, vh = this.vh / this.zoom;
    let tx = target.x - vw / 2, ty = target.y - vh / 2 - 6;
    if (look) { tx += (look.x - target.x) * 0.12; ty += (look.y - target.y) * 0.12; }
    if (map.w > vw) tx = Math.max(-20, Math.min(map.w - vw + 20, tx)); else tx = (map.w - vw) / 2;
    if (map.h > vh) ty = Math.max(-30, Math.min(map.h - vh + 20, ty)); else ty = (map.h - vh) / 2;
    if (instant) { this.cam.x = tx; this.cam.y = ty; }
    else { const k = 1 - Math.exp(-dt * 9); this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k; }
    setListener(target.x, target.y);
  }

  // mensagem de chat em cima do pet (id = id do jogador na cena)
  say(id, text) { this.speech.set(id, { text: String(text), t: Math.min(9, 4 + String(text).length * 0.06) }); }

  // tremor suave: teto baixo e só substitui pelo maior valor (não acumula explosões em sequência)
  addShake(v) { if (this.settings.shake) this.shake = Math.min(5, Math.max(this.shake, v)); }

  // ================================================================ EFEITOS
  part(o) {
    // modo leve: bem menos partículas (descarta metade e limita o total)
    if (this.low && (this.particles.length >= 260 || Math.random() < 0.5)) return;
    if (this.particles.length < 900) this.particles.push({ vx: 0, vy: 0, g: 0, life: 0.5, max: 0.5, size: 1.5, color: '#fff', shape: 'sq', drag: 3, ...o, max: o.life || 0.5 }); }
  sprite(id, anim, x, y, o = {}) {
    const n = count(id, anim);
    if (!n) return;
    this.fx.push({ id, anim, x, y, t: 0, dur: o.dur || 0.45, n, w: o.w || 30, rot: o.rot || 0, alpha: o.alpha ?? 1, add: !!o.add, ay: o.ay ?? 0.5, flip: !!o.flip, z: o.z || 0 });
  }
  text(str, x, y, color = '#fff', scale = 1, life = 0.8, vy = -22) { this.texts.push({ str, x, y, color, scale, life, max: life, vy }); }

  burst(x, y, color, n = 8, speed = 60, life = 0.45, size = 1.6) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = speed * (0.4 + Math.random() * 0.8);
      this.part({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: life * (0.6 + Math.random() * 0.6), color, size: size * (0.6 + Math.random() * 0.8) });
    }
  }

  // Explosão simples: sprite pequeno/médio (sem cogumelo), poucas faíscas e um clarão discreto
  explosion(x, y, r, color, dust) {
    const anim = r > 32 ? 'expl_m' : 'expl_s';
    const w = Math.min(r * 2, 90);
    if (dust) this.sprite('fx2', 'dust', x, y, { w: Math.min(r * 2, 90), dur: 0.45, ay: 0.7 });
    else this.sprite('fx', anim, x, y, { w, dur: 0.45, ay: 0.55 });
    this.burst(x, y, color || '#ffa030', Math.min(12, 4 + r / 6), Math.min(r * 1.6, 90), 0.4, 1.6);
    this.flashes = (this.flashes || []);
    this.flashes.push({ x, y, r: Math.min(r * 1.3, 70), t: 0.14, c: color || '#ffa040' });
  }

  // eventos vindos da simulação
  onEvent(e, view, meId) {
    switch (e.type) {
      case 'shoot': {
        this.lastShot.set(e.pid, performance.now());
        const w = WEAPON_MAP[e.w];
        if (w) {
          sfx(w.sound === 'pistol' && e.w === 'dual_pistols' ? 'pistol' : w.sound, { x: e.x, y: e.y });
          const len = 12;
          const mx = e.x + Math.cos(e.a) * len, my = e.y - 6 + Math.sin(e.a) * len;
          if (!['flame', 'fart', 'whoosh', 'bubble'].includes(w.sound)) this.sprite('fx2', 'muzzle', mx, my, { w: 9, dur: 0.07, rot: e.a, ay: 0.5 });
          if (w.type === 'real' && !['flamethrower', 'rocket_launcher'].includes(e.w)) {
            this.part({ x: e.x, y: e.y - 6, vx: -Math.cos(e.a) * 30 + (Math.random() - 0.5) * 30, vy: -40 - Math.random() * 20, g: 160, life: 0.5, color: '#e8c040', size: 1.2 });
          }
          if (e.pid === meId && ['sniper', 'rocket_launcher', 'hotdog_bazooka', 'cheese_cannon'].includes(e.w)) this.addShake(0.8);
          if (e.pid === meId) this.fireKick = 1;
        }
        break;
      }
      case 'hit': {
        const col = e.c ? '#ffd040' : e.dot ? '#c0ff80' : '#ffffff';
        this.text(e.v, e.x + (Math.random() - 0.5) * 6, e.y - 4, col, e.c ? 1.6 : 1, e.c ? 0.9 : 0.6);
        if (!e.dot) this.burst(e.x, e.y + 4, '#ffffff', 3, 40, 0.2, 1.2);
        if (e.c) this.sprite('fx2', 'st_crit', e.x, e.y - 10, { w: 8, dur: 0.5 });
        break;
      }
      case 'kill': {
        this.corpses.push({ type: e.t, x: e.x, y: e.y, t: 0, flip: e.f ? e.f < 0 : Math.random() < 0.5, el: e.el, boss: !!(enemyDef(e.t) && enemyDef(e.t).attacks) });
        this.burst(e.x, e.y, '#f8f0e0', 8, 70, 0.5, 2);
        if (Math.random() < 0.18) { this.bubbles.push({ x: e.x, y: e.y - 18, str: ['MIAU!', 'MIAAAU', 'HSSS!', 'NÃÃO!', 'MRRR...'][Math.floor(Math.random() * 5)], t: 1 }); sfx('meow', { x: e.x, y: e.y, k: 'normal' }); }
        break;
      }
      case 'explode': this.explosion(e.x, e.y, e.r, e.c, e.du); sfx('boom', { x: e.x, y: e.y, small: e.r < 40 }); if (!e.foe && e.r >= 40) this.addShake(Math.min(2, e.r / 30)); break;
      case 'puff': this.sprite(e.c === '#40304a' ? 'preto' : 'fx2', e.c === '#40304a' ? 'vanish' : 'smoke', e.x, e.y, { w: e.big ? 50 : 22, dur: 0.6, ay: 0.7 }); break;
      case 'spark': this.burst(e.x, e.y, '#ffe080', 4, 50, 0.18, 1.2); break;
      case 'pickup':
        if (e.k === 'bone') { sfx('coin', e); this.burst(e.x, e.y, '#fff4c0', 3, 30, 0.3, 1.2); }
        else if (e.k === 'xp') sfx('xp', e);
        else if (e.k === 'heart') { sfx('heart', e); this.sprite('fx2', 'st_heal', e.x, e.y - 12, { w: 9, dur: 0.6 }); }
        else if (e.k === 'magnet') { sfx('coins', e); this.text('ÍMÃ!', e.x, e.y - 10, '#80d8ff'); }
        break;
      case 'levelup': sfx('levelup'); this.text('NÍVEL!', e.x, e.y - 26, '#80ffb0', 1.4, 1.2, -16); this.burst(e.x, e.y, '#80ffb0', 16, 70, 0.6); break;
      case 'hurt': sfx('hurt', e); this.burst(e.x, e.y - 6, '#ff5050', 8, 60, 0.4); if (e.pid === meId) { this.addShake(1.2); this.hurtFlash = 0.22; } break;
      case 'healnum': this.text('+' + e.v, e.x, e.y, '#60ff80', 1.1, 0.8); break;
      case 'heal': this.burst(e.x, e.y - 6, '#60ff90', 5, 30, 0.5); break;
      case 'shield': this.burst(e.x, e.y - 8, '#80d0ff', 8, 50, 0.3); sfx('shield', e); break;
      case 'slip': this.sprite('projectiles', 'peel', e.x, e.y + 2, { w: 9, dur: 0.8, ay: 1 }); break;
      case 'meow': sfx('meow', { x: e.x, y: e.y, k: e.k }); if (e.k === 'angry' || e.k === 'boss') this.bubbles.push({ x: e.x, y: e.y - 20, str: e.k === 'boss' ? 'MIIAAAAUUU!!' : 'MIAU!', t: 0.8 }); break;
      case 'ability': {
        sfx('bark', e);
        const p = view.players.find(q => q.id === e.pid);
        this.text(e.name.toUpperCase() + '!', e.x, e.y - 28, '#ffd040', 1, 1.1, -14);
        // toca a animação "special" da folha do cachorro uma vez (habilidades sem investida/giro também mostram a pose)
        if (!this._abAnim) this._abAnim = new Map();
        this._abAnim.set(e.pid, performance.now());
        if (e.ab === 'sausage_rush' && p) this.sprite('dachshund', 'fx_dash', e.x, e.y, { w: 60, dur: 0.5, ay: 0.8, flip: p.facing < 0 });
        if (e.ab === 'frost_storm') this.sprite('husky', 'fx_storm', e.x, e.y, { w: 130, dur: 0.9, ay: 0.7, alpha: 0.9 });
        if (e.ab === 'tactics') this.sprite('border_collie', 'fx_tactics', e.x, e.y, { w: 40, dur: 0.6, ay: 0.85 });
        if (e.ab === 'devastating_bite') this.sprite('rottweiler', 'fx_bite', e.x, e.y, { w: 60, dur: 0.45, ay: 0.8, flip: p && p.facing < 0 });
        if (e.ab === 'canine_rescue') this.sprite('saint_bernard', 'fx_shield', e.x, e.y, { w: 40, dur: 0.7, ay: 0.85 });
        break;
      }
      case 'sfx': sfx(e.s, e); break;
      case 'shake': this.addShake(e.v * 0.3); break;
      case 'msg':
        // Avisos globais grandes (ex.: Sorveteiro, Gato Dourado, Chuva de Petiscos) aparecem no Banner HTML nítido
        if (e.big && !e.pid) break;
        if (!e.pid || e.pid === meId) { const p = view.players.find(q => q.id === (e.pid || meId)); if (p) this.text(e.text, p.x, p.y - 34, e.color || '#fff', e.big ? 1.3 : 1, 1.9, -10); }
        break;
      case 'down': sfx('down'); break;
      case 'revived': sfx('revive'); this.burst(e.x, e.y, '#80ffa0', 20, 80, 0.7); this.sprite('fx2', 'st_revive', e.x, e.y - 22, { w: 12, dur: 1 }); break;
      case 'boss_dead': this.burst(e.x, e.y - 8, '#fff4c0', 10, 60, 0.6, 1.8); break;
      case 'house_hit': this.burst(e.x + (Math.random() - 0.5) * 20, e.y - 14, '#c08050', 3, 40, 0.35, 1.4); if (Math.random() < 0.3) this.text('-' + e.v, e.x, e.y - 30, '#ff7050', 0.9, 0.6); break;
      case 'king_summon': this.sprite('fx2', 'smoke', e.x, e.y, { w: 26, dur: 0.6, ay: 0.7 }); this.burst(e.x, e.y - 6, '#ff9a50', 6, 50, 0.4); break;
      case 'synergy': this.burst((view.players.find(q => q.id === e.pid) || {}).x || 0, ((view.players.find(q => q.id === e.pid) || {}).y || 0) - 10, '#80ffd0', 18, 80, 0.7); break;
      default: break;
    }
  }

  // ================================================================ DESENHO
  draw(view, mapView, opts) {
    const { ctx } = this;
    const dt = opts.dt;
    const time = opts.time;
    this.time = time;
    this.perfTick(dt);
    const RS = this.rs;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#120c18';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    // câmera com tremor
    let sx = 0, sy = 0;
    if (this.shake > 0.05) { sx = (Math.random() - 0.5) * this.shake; sy = (Math.random() - 0.5) * this.shake; this.shake *= Math.exp(-dt * 14); }
    const Z = this.zoom * RS; // escala real em pixels do canvas
    const camX = this.cam.x + sx * 0.5, camY = this.cam.y + sy * 0.5;
    ctx.setTransform(Z, 0, 0, Z, -Math.round(camX * Z), -Math.round(camY * Z));
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = this.low ? 'low' : 'high';
    const vw = this.vw / this.zoom, vh = this.vh / this.zoom;
    const cam = { x: camX, y: camY };
    setSnap(Z);

    this.heads.clear();
    this.markerAt.clear();
    mapView.drawFloor(ctx, cam, vw, vh, time);
    if (opts.extraFloor) opts.extraFloor(ctx, time);

    // zonas (avisos, nuvens etc.)
    for (const z of view.zones || []) this.drawZone(ctx, z, time);
    // coletáveis
    for (const k of view.pickups || []) this.drawPickup(ctx, k, time);

    // ordenação por profundidade
    const items = [];
    const me = opts.me;
    for (const t of mapView.tallItems(cam, vw, vh)) items.push({ y: t.y, k: 0, o: t });
    for (const c of this.corpses) items.push({ y: c.y - 0.5, k: 4, o: c });
    for (const a of view.allies || []) items.push({ y: a.y, k: 3, o: a });
    for (const e of view.enemies || []) {
      if (e.x < cam.x - 80 || e.x > cam.x + vw + 80 || e.y < cam.y - 60 || e.y > cam.y + vh + 120) continue;
      items.push({ y: e.y, k: 2, o: e });
    }
    for (const p of view.players || []) items.push({ y: p.y, k: 1, o: p });
    if (view.house) items.push({ y: view.house.y + 6, k: 5, o: view.house });
    this.syncDances(ctx, view.players || [], time);
    items.sort((a, b) => a.y - b.y);
    for (const it of items) {
      if (it.k === 0) mapView.drawTall(ctx, it.o, me);
      else if (it.k === 1) this.drawDog(ctx, it.o, time, it.o.id === opts.meId, opts);
      else if (it.k === 2) this.drawEnemy(ctx, it.o, time);
      else if (it.k === 3) this.drawAlly(ctx, it.o, time);
      else if (it.k === 5) this.drawHouse(ctx, it.o, time);
      else this.drawCorpse(ctx, it.o, dt);
    }
    this.corpses = this.corpses.filter(c => c.t < (c.boss ? 2.2 : 1.1));

    // projéteis
    for (const pr of view.projectiles || []) this.drawProj(ctx, pr, time);

    // efeitos de sprite
    for (const f of this.fx) {
      f.t += dt;
      const fr = frame(f.id, f.anim, Math.min(f.n - 1, Math.floor((f.t / f.dur) * f.n)));
      if (!fr) continue;
      const s = f.w / fr.w;
      ctx.save();
      ctx.translate(f.x, f.y);
      if (f.rot) ctx.rotate(f.rot);
      if (f.flip) ctx.scale(-1, 1);
      if (f.add) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = f.alpha * (f.t > f.dur * 0.75 ? Math.max(0, 1 - (f.t - f.dur * 0.75) / (f.dur * 0.25)) : 1);
      ctx.drawImage(fr.img, fr.sx, fr.sy, fr.w, fr.h, f.rot ? 0 : -fr.w * s / 2, -fr.h * s * f.ay, fr.w * s, fr.h * s);
      ctx.restore();
    }
    this.fx = this.fx.filter(f => f.t < f.dur);

    // partículas
    for (const p of this.particles) {
      p.life -= dt;
      p.vy += p.g * dt;
      const k = Math.exp(-dt * p.drag);
      p.vx *= k; p.vy *= k;
      p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.max * 1.5));
      ctx.fillStyle = p.color;
      if (p.shape === 'c' && !this.low) { ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill(); }
      else if (p.shape === 'note') { // notinha musical (cabeça + haste + bandeirinha), com contorno escuro
        const s = p.size, sw = Math.sin((p.max - p.life) * 9) * 1.2;
        ctx.save(); ctx.translate(p.x + sw, p.y);
        ctx.fillStyle = '#1a0e20';
        ctx.beginPath(); ctx.ellipse(0, 0, s * 0.95, s * 0.75, -0.4, 0, TAU); ctx.fill();
        ctx.fillRect(s * 0.45, -s * 3.1, s * 0.75, s * 3.2); ctx.fillRect(s * 0.45, -s * 3.1, s * 1.9, s * 0.9);
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.ellipse(0, 0, s * 0.65, s * 0.45, -0.4, 0, TAU); ctx.fill();
        ctx.fillRect(s * 0.6, -s * 2.95, s * 0.42, s * 2.95); ctx.fillRect(s * 0.6, -s * 2.95, s * 1.6, s * 0.55);
        ctx.restore();
      }
      else ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    this.particles = this.particles.filter(p => p.life > 0);

    // números/textos flutuantes
    for (const t of this.texts) {
      t.life -= dt; t.y += t.vy * dt; t.vy *= Math.exp(-dt * 2);
      const pop = t.max - t.life < 0.08 ? 1.3 : 1;
      ctx.save(); ctx.translate(t.x, t.y); ctx.scale(0.75 * t.scale * pop, 0.75 * t.scale * pop);
      ctx.globalAlpha = Math.min(1, t.life / (t.max * 0.4));
      drawText(ctx, t.str, 0, 0, t.color, 1, '#120a18', 'center');
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    this.texts = this.texts.filter(t => t.life > 0);
    for (const b of this.bubbles) {
      b.t -= dt;
      ctx.globalAlpha = Math.min(1, b.t * 3);
      const w = (b.str.length * 3.8 + 7) * 0.68;
      ctx.fillStyle = '#120a18'; roundRect(ctx, b.x - w / 2 - 0.8, b.y - 7.3, w + 1.6, 8.6, 2.2); ctx.fill();
      ctx.fillStyle = '#ffffff'; roundRect(ctx, b.x - w / 2, b.y - 6.5, w, 7, 1.8); ctx.fill();
      ctx.save(); ctx.translate(b.x, b.y - 4.6); ctx.scale(0.62, 0.62); drawText(ctx, b.str, 0, 0, '#a02040', 1, null, 'center'); ctx.restore();
    }
    ctx.globalAlpha = 1;
    this.bubbles = this.bubbles.filter(b => b.t > 0);

    if (opts.overlayWorld) opts.overlayWorld(ctx, time);

    setSnap(0);
    // iluminação
    ctx.setTransform(this.rs, 0, 0, this.rs, 0, 0);
    const amb = opts.ambient || 0;
    if (amb > 0.02 && this.settings.lights) this.drawLights(view, mapView, cam, amb, opts);
    // clarões aditivos
    ctx.setTransform(Z, 0, 0, Z, -Math.round(camX * Z), -Math.round(camY * Z));
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.flashes || []) {
      f.t -= dt;
      ctx.globalAlpha = Math.max(0, f.t * 2);
      const l = lightSprite(f.c.length === 7 ? f.c : '#ffa040', 64);
      ctx.drawImage(l, f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    this.flashes = (this.flashes || []).filter(f => f.t > 0);

    ctx.setTransform(this.rs, 0, 0, this.rs, 0, 0);
    if (opts.storm) {
      ctx.fillStyle = 'rgba(220,170,90,0.35)'; ctx.fillRect(0, 0, this.vw, this.vh);
      const f = frame('desert', 'tornado', 0);
      if (f) for (let i = 0; i < 3; i++) {
        const x = ((time * 90 + i * 400) % (this.vw + 300)) - 150, y = this.vh * (0.25 + i * 0.25);
        ctx.globalAlpha = 0.5; ctx.drawImage(f.img, f.sx, f.sy, f.w, f.h, x, y - 60, 90, 90); ctx.globalAlpha = 1;
      }
    }
    if (this.hurtFlash > 0) {
      this.hurtFlash -= dt;
      const g = ctx.createRadialGradient(this.vw / 2, this.vh / 2, this.vh * 0.3, this.vw / 2, this.vh / 2, this.vh * 0.8);
      g.addColorStop(0, 'rgba(255,0,0,0)'); g.addColorStop(1, `rgba(255,0,0,${this.hurtFlash})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, this.vw, this.vh);
    }
    if (opts.lowHp) {
      const a = 0.18 + Math.sin(time * 6) * 0.08;
      const g = ctx.createRadialGradient(this.vw / 2, this.vh / 2, this.vh * 0.35, this.vw / 2, this.vh / 2, this.vh * 0.85);
      g.addColorStop(0, 'rgba(160,0,0,0)'); g.addColorStop(1, `rgba(160,0,0,${a})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, this.vw, this.vh);
    }
    if (opts.allyMarkers) this.drawAllyMarkers(ctx, view, opts, camX, camY, time);
    this.drawSpeech(ctx, dt, camX, camY);
    if (opts.crosshair) this.drawCrosshair(ctx, dt);
  }

  // Balões do chat (em pixels de tela, para o texto ficar nítido) presos à cabeça do pet
  drawSpeech(ctx, dt, camX, camY) {
    if (!this.speech.size) return;
    const Z = this.zoom;
    const fs = Math.round(Math.max(16, Math.min(22, Z * 5.2)));
    ctx.save();
    ctx.setTransform(this.rs, 0, 0, this.rs, 0, 0);
    ctx.font = `${fs}px 'VT323', monospace`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const maxW = Math.min(260, this.vw * 0.6);
    for (const [id, b] of this.speech) {
      b.t -= dt;
      if (b.t <= 0) { this.speech.delete(id); continue; }
      const h = this.heads.get(id);
      if (!h) continue;
      if (!b.lines || b.fs !== fs) { b.lines = wrapText(ctx, b.text, maxW); b.fs = fs; b.w = Math.max(...b.lines.map(l => ctx.measureText(l).width)); }
      let sx = (h.x - camX) * Z, sy = (h.y - camY) * Z;
      if (sx < 0 || sx > this.vw || sy < 0 || sy > this.vh + 20) { // fora da tela: balão vai junto do ícone do aliado
        const m = this.markerAt.get(id);
        if (!m) continue;
        sx = m.x; sy = m.y;
      }
      const lh = fs, bw = b.w + 16, bh = b.lines.length * lh + 6;
      const x = Math.max(bw / 2 + 4, Math.min(this.vw - bw / 2 - 4, sx));
      const y = Math.max(bh + 12, sy - 8);
      ctx.globalAlpha = Math.min(1, b.t * 3);
      ctx.fillStyle = 'rgba(12,6,18,0.92)';
      roundRect(ctx, x - bw / 2 - 2, y - bh - 2, bw + 4, bh + 4, 7); ctx.fill();
      ctx.fillStyle = '#ffffff';
      roundRect(ctx, x - bw / 2, y - bh, bw, bh, 6); ctx.fill();
      // rabinho apontando para o pet
      const tx = Math.max(x - bw / 2 + 10, Math.min(x + bw / 2 - 10, sx));
      ctx.beginPath(); ctx.moveTo(tx - 6, y + 1); ctx.lineTo(tx + 6, y + 1); ctx.lineTo(tx, y + 8); ctx.closePath();
      ctx.fillStyle = 'rgba(12,6,18,0.92)'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(tx - 4, y - 1); ctx.lineTo(tx + 4, y - 1); ctx.lineTo(tx, y + 5); ctx.closePath();
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.fillStyle = '#1a0e24';
      b.lines.forEach((l, i) => ctx.fillText(l, x, y - bh + 3 + lh * (i + 0.5) + 1));
    }
    ctx.restore();
  }

  // Ícone dos amigos fora do campo de visão: retrato na borda da tela com seta apontando para eles
  drawAllyMarkers(ctx, view, opts, camX, camY, time) {
    const Z = this.zoom;
    const me = opts.me;
    // margens: longe do HUD de cima e, no celular, acima dos joysticks/botões de baixo
    const MX = 46, MT = 76, MB = this.touchActive || touchStore.get().shown ? 180 : 96;
    for (const p of view.players || []) {
      if (!p || p.id === opts.meId || p === me) continue;
      const sx = (p.x - camX) * Z, sy = (p.y - 8 - camY) * Z;
      if (sx > -10 && sx < this.vw + 10 && sy > -10 && sy < this.vh + 10) continue;
      const cx = this.vw / 2, cy = (MT + this.vh - MB) / 2;
      const dx = sx - cx, dy = sy - cy;
      const k = Math.min((this.vw / 2 - MX) / Math.max(1e-3, Math.abs(dx)), (dy < 0 ? cy - MT : this.vh - MB - cy) / Math.max(1e-3, Math.abs(dy)));
      const x = cx + dx * k, y = cy + dy * k;
      const labelUp = y > (MT + this.vh - MB) / 2; // metade de baixo: nome em cima do ícone
      this.markerAt.set(p.id, { x, y: y - (labelUp ? 44 : 26) });
      const a = Math.atan2(dy, dx);
      const down = !!p.down, dead = !!p.dead;
      const col = dead ? '#808080' : down ? (Math.floor(time * 4) % 2 ? '#ff4040' : '#ffd040') : '#60c8ff';
      ctx.save();
      ctx.setTransform(this.rs, 0, 0, this.rs, 0, 0);
      ctx.globalAlpha = dead ? 0.6 : 0.95;
      ctx.translate(x, y);
      // seta
      ctx.save(); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(32, 0); ctx.lineTo(20, -10); ctx.lineTo(20, 10); ctx.closePath();
      ctx.fillStyle = '#120a18'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(29, 0); ctx.lineTo(21.5, -6); ctx.lineTo(21.5, 6); ctx.closePath();
      ctx.fillStyle = col; ctx.fill();
      ctx.restore();
      // retrato redondo
      const R = 19;
      ctx.beginPath(); ctx.arc(0, 0, R + 3, 0, TAU); ctx.fillStyle = '#120a18'; ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, R + 1.5, 0, TAU); ctx.fillStyle = col; ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fillStyle = '#2a1a3c'; ctx.fill();
      const pf = frame(p.dogId, 'portrait', 0);
      if (pf) {
        ctx.save(); ctx.beginPath(); ctx.arc(0, 0, R - 1, 0, TAU); ctx.clip();
        if (dead) ctx.filter = 'grayscale(1)';
        ctx.imageSmoothingEnabled = true;
        const s = (R * 2.2) / Math.max(pf.w, pf.h);
        ctx.drawImage(pf.img, pf.sx, pf.sy, pf.w, pf.h, -pf.w * s / 2, -pf.h * s / 2, pf.w * s, pf.h * s);
        ctx.restore();
      }
      // nome e distância
      const dist = me ? Math.round(Math.hypot(p.x - me.x, p.y - me.y) / 12) : 0;
      ctx.font = "16px 'VT323', monospace"; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      const label = `${p.name || ''}${dead ? ' (fora)' : down ? ' CAÍDO!' : ''} • ${dist}m`;
      const ly = labelUp ? -R - 21 : R + 5;
      ctx.lineWidth = 3; ctx.strokeStyle = '#120a18'; ctx.strokeText(label, 0, ly);
      ctx.fillStyle = down ? '#ff9090' : '#ffffff'; ctx.fillText(label, 0, ly);
      ctx.restore();
    }
  }

  drawLights(view, mapView, cam, amb, opts) {
    const lc = this.lightCanvas, l = lc.getContext('2d');
    const k = this.zoom / 4;
    l.globalCompositeOperation = 'source-over';
    l.clearRect(0, 0, lc.width, lc.height);
    l.fillStyle = `rgba(14,8,30,${amb})`;
    l.fillRect(0, 0, lc.width, lc.height);
    l.globalCompositeOperation = 'destination-out';
    const ls = lightSprite('#ffffff', 64);
    const hole = (x, y, r, a = 1) => { l.globalAlpha = a; l.drawImage(ls, (x - cam.x - r) * k, (y - cam.y - r) * k, r * 2 * k, r * 2 * k); };
    for (const p of view.players || []) if (!p.dead) hole(p.x, p.y - 6, 95);
    if (opts.me && opts.me.isCam) hole(opts.me.x, opts.me.y - 6, 110);
    for (const L of mapView.map.lights || []) hole(L.x, L.y, L.r * (L.torch ? 1 + Math.sin(this.time * 9 + L.x) * 0.06 : 1), 0.85);
    for (const pr of view.projectiles || []) if (pr.owner === 'e' || (pr.rar && RARITIES[pr.rar].tier >= 2)) hole(pr.x, pr.y, 18, 0.6);
    for (const f of this.flashes || []) hole(f.x, f.y, f.r, Math.min(1, f.t * 4));
    for (const z of view.zones || []) if (z.kind === 'warn_circle' || z.kind === 'laser' || z.kind === 'fart') hole(z.x, z.y, (z.r || 20) * 1.4, 0.6);
    l.globalAlpha = 1;
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.drawImage(lc, 0, 0, this.vw, this.vh);
    // brilho colorido das luzes do mapa
    const Z = this.zoom * this.rs;
    this.ctx.setTransform(Z, 0, 0, Z, -cam.x * Z, -cam.y * Z);
    this.ctx.globalCompositeOperation = 'lighter';
    this.ctx.globalAlpha = 0.18;
    for (const L of mapView.map.lights || []) this.ctx.drawImage(lightSprite(L.color, 64), L.x - L.r * 0.7, L.y - L.r * 0.7, L.r * 1.4, L.r * 1.4);
    this.ctx.globalAlpha = 1; this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.setTransform(this.rs, 0, 0, this.rs, 0, 0);
    void opts;
  }

  drawCrosshair(ctx, dt) {
    if (this.touchActive) return;
    this.fireKick = Math.max(0, this.fireKick - dt * 8);
    const x = Math.round(this.mouse.x), y = Math.round(this.mouse.y);
    let fi = Math.floor((this.time || 0) * 3) % 2;
    if (this.fireKick > 0.22) fi = 4;
    else if (this.mouse.down) fi = 3;
    const cf = frame('hud', 'crosshair', fi);
    if (cf) {
      const sz = Math.round((36 + this.fireKick * 12) * Math.max(0.85, Math.min(1.25, this.zoom / 3)));
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(cf.img, cf.sx, cf.sy, cf.w, cf.h, Math.round(x - sz / 2), Math.round(y - sz / 2), sz, sz);
      ctx.imageSmoothingEnabled = true;
      ctx.restore();
      return;
    }
    const g = 5 + this.fireKick * 5;
    ctx.fillStyle = '#120a18';
    for (const [dx, dy, w, h] of [[-g - 7, -2, 8, 4], [g - 1, -2, 8, 4], [-2, -g - 7, 4, 8], [-2, g - 1, 4, 8]]) ctx.fillRect(x + dx, y + dy, w, h);
    ctx.fillStyle = this.mouse.down ? '#ffd040' : '#ffffff';
    for (const [dx, dy, w, h] of [[-g - 6, -1, 6, 2], [g, -1, 6, 2], [-1, -g - 6, 2, 6], [-1, g, 2, 6]]) ctx.fillRect(x + dx, y + dy, w, h);
    ctx.fillRect(x - 1, y - 1, 2, 2);
  }

  // ---------------------------------------------------------------- cachorro (com inclinação direcional W/S/A/D, giro suave e cambalhota)
  drawDog(ctx, p, time, isMe, opts) {
    const dt = opts.dt || 0.016;
    const id = p.dogId;
    const ws = dogWorldH(id);
    const h = idHash(p.id);
    const recentShot = performance.now() - (this.lastShot.get(p.id) || 0) < 180;
    const vx = p.vx || 0, vy = p.vy || 0;
    const spd = Math.hypot(vx, vy);
    const moving = !!(p.moving || spd > 10);
    // Estado visual suave por personagem
    if (!this._dogAnim) this._dogAnim = new Map();
    let st = this._dogAnim.get(p.id);
    if (!st) {
      st = { tilt: 0, turnHop: 0, dustT: 0, lastDir: p.facing < 0 ? -1 : 1, lastVySign: 0, gait: 0 };
      this._dogAnim.set(p.id, st);
    }
    // Para onde o cachorro olha: a direção em que ANDA. Parado e atirando, vira para a mira.
    // (Antes seguia sempre a mira e ficava virando de lado o tempo todo com o tiro automático.)
    let targetDir = st.lastDir;
    if (moving && Math.abs(vx) > 18) targetDir = vx < 0 ? -1 : 1;
    else if (!moving && (recentShot || p.firing)) targetDir = Math.cos(p.aim || 0) < 0 ? -1 : 1;
    else if (!isMe && !moving && p.facing) targetDir = p.facing < 0 ? -1 : 1;
    const backpedaling = false;

    let anim = 'idle', fi = 0;
    if (p.dead || p.down) { anim = 'ko'; fi = Math.max(0, count(id, 'ko') - 1); }
    else if (p.dashT > 0 || p.spinT > 0 || p.vortexT > 0 || p.jumpT > 0 || p.hoseT > 0) { anim = 'special'; fi = Math.floor(time * 12); }
    else if (p.flashT > 0.05) { anim = 'hurt'; fi = Math.floor(time * 10); }
    else if (moving) {
      anim = 'run';
      const runRate = 12 + (p.buffs && p.buffs.speed ? 6 : 0);
      fi = Math.floor((backpedaling ? -time : time) * runRate + h);
    }
    else if (recentShot && has(id, 'attack')) { anim = 'attack'; fi = Math.floor(time * 10); }
    else { anim = has(id, 'idle') ? 'idle' : 'run'; fi = has(id, 'idle') ? Math.floor(time * 3.5 + h) : 0; }
    // Galgo em Velocidade da Luz: corre com os quadros elétricos do especial
    if (anim === 'run' && moving && p.trailT > 0 && id === 'greyhound' && has(id, 'special')) {
      const n = count(id, 'special');
      anim = 'special'; fi = 2 + (Math.abs(Math.floor(time * 12 + h)) % Math.max(1, n - 2));
    }
    // acabou de usar a habilidade: mostra a animação especial uma vez (~10 quadros/s)
    const abAt = this._abAnim && this._abAnim.get(p.id);
    if (abAt && anim !== 'ko' && anim !== 'special' && has(id, 'special')) {
      const n = count(id, 'special'), el = (performance.now() - abAt) / 1000;
      if (el < n / 10) { anim = 'special'; fi = Math.floor(el * 10); } else this._abAnim.delete(p.id);
    }
    // dança (só parado, em pé e sem outra ação em andamento)
    const danceDef = DANCE_MAP[p.dance || p.dn];
    const idleNow = anim === 'idle' || (anim === 'run' && !moving);
    const dancing = !!danceDef && idleNow && has(id, danceDef.anim);
    if (dancing) {
      if (st.danceId !== danceDef.id) { st.danceId = danceDef.id; st.danceT0 = time; }
      anim = danceDef.anim;
      fi = Math.floor((time - st.danceT0) * danceDef.fps);
    } else st.danceId = null;
    if (!has(id, anim)) anim = 'run';

    let f = dogFrame(id, anim, fi, p.skin || 0);
    let sc = charScale(id, 'dog', ws);
    let isProc = false;
    if (!f) {
      // fallback procedural para raças extras (ex.: Caramelo, Corgi, Pug, Beagle)
      const expr = p.dead || p.down ? 'hurt' : moving || recentShot ? 'angry' : 'happy';
      const proc = getDog(id, p.skin || 0, moving ? Math.abs(fi) % 4 : 0, expr, null);
      if (!proc || !proc.c) return;
      f = { img: proc.c, sx: 0, sy: 0, w: proc.c.width, h: proc.c.height };
      sc = ws / f.h;
      isProc = true;
    }

    if (st.lastDir !== targetDir && !p.down && !p.dead) {
      st.lastDir = targetDir;
      st.turnHop = 1;
      if (moving) this.part({ x: p.x, y: p.y, vx: -targetDir * 24, vy: -10, life: 0.28, color: '#e2d2b5', size: 2, shape: 'c' });
    }
    const vySign = vy < -25 ? -1 : vy > 25 ? 1 : 0;
    if (vySign && vySign !== st.lastVySign && !p.down && !p.dead) {
      st.lastVySign = vySign;
      this.part({ x: p.x + (Math.random() - 0.5) * 4, y: p.y, vx: (Math.random() - 0.5) * 18, vy: -vySign * 16, life: 0.26, color: '#e2d2b5', size: 1.9, shape: 'c' });
    } else if (!vySign) st.lastVySign = 0;

    // Virada instantânea (sem espremer o sprite) com um pulinho elástico
    st.turnHop = Math.max(0, st.turnHop - dt * 7);
    const vertical = moving && Math.abs(vy) > Math.abs(vx) * 1.2;
    st.gait += dt * (moving ? (vertical ? 15 : 13) + (p.buffs && p.buffs.speed ? 5 : 0) : 0);

    // Inclinação direcional no espaço local do cão (+X = focinho, -Y = cima/W, +Y = baixo/S):
    // W (vy < 0) gira focinho p/ cima (ângulo negativo); S (vy > 0) gira focinho p/ baixo (ângulo positivo)!
    let wantTilt = 0;
    if (!p.down && !p.dead) {
      if (moving) {
        const refSpd = Math.max(60, p.speed || 85);
        const ny = Math.max(-1, Math.min(1, vy / refSpd));
        const nx = Math.max(-1, Math.min(1, (vx * targetDir) / refSpd));
        // Forte rotação vertical ao apertar W ou S, suave nas diagonais + leve inclinação de corrida
        // Inclinação leve para cima/baixo + o corpo "empina" um pouco a cada passada do galope
        wantTilt = ny * 0.16 + (nx > 0.2 ? 0.04 : 0);
        wantTilt += Math.sin(st.gait) * 0.05;
      } else {
        // Leve balanço vivo em repouso (nunca fica "congelado")
        wantTilt = Math.sin(time * 2.4 + h) * 0.02;
      }
    }
    st.tilt += (wantTilt - st.tilt) * (1 - Math.exp(-dt * 18));

    // Cambalhota 360° durante esquiva (Shift / Botão Direito)
    const dodgeRoll = p.dodgeT > 0 ? (1 - p.dodgeT / 0.26) * TAU : 0;
    const totalLocalRot = st.tilt + dodgeRoll;

    // Poeira sutil das patinhas ao correr
    if (moving && !p.down && !p.dead) {
      st.dustT -= dt;
      if (st.dustT <= 0) {
        st.dustT = 0.13 + Math.random() * 0.07;
        this.part({
          x: p.x - (vx / (spd || 1)) * 5 + (Math.random() - 0.5) * 4,
          y: p.y + (Math.random() - 0.5) * 2,
          vx: -vx * 0.14 + (Math.random() - 0.5) * 10,
          vy: -6 - Math.random() * 8,
          life: 0.28, color: '#dfd0b2', size: 1.6, shape: 'c',
        });
      }
    }

    const flip = targetDir < 0;
    let y = p.y, x = p.x, alpha = 1;
    if (p.jumpT > 0) y -= Math.sin((1 - p.jumpT / 0.45) * Math.PI) * 16;
    if (p.dead) alpha = 0.45;
    if (p.connected === 0 || p.connected === false) alpha *= 0.4;
    if (p.invulnT > 0 && !p.dashT && Math.floor(time * 20) % 2 === 0 && p.flashT <= 0) alpha *= 0.55;

    const fw = f.w * sc, fh = f.h * sc;
    // notinhas musicais saindo do cachorro enquanto dança
    if (dancing && Math.random() < dt * 2.2) {
      this.part({ shape: 'note', x: x + (Math.random() - 0.5) * fw * 0.9, y: y - fh * 0.85, vx: (Math.random() - 0.5) * 8, vy: -22, drag: 0.6, life: 1.2, size: 1.5,
        color: ['#ffd040', '#ff80c0', '#80d8ff', '#a0ff90'][Math.floor(Math.random() * 4)] });
    }
    const hopLift = Math.sin(st.turnHop * Math.PI) * 2.6 + (p.dodgeT > 0 ? Math.sin((1 - p.dodgeT / 0.26) * Math.PI) * 5.5 : 0);
    // galope: pulinhos visíveis (maiores andando na vertical, onde o sprite de lado não mostra as patas)
    const gallop = moving && !p.down ? Math.abs(Math.sin(st.gait)) * (vertical ? 2.2 : 1.3) : 0;
    const bob = gallop + hopLift;

    // Squash & stretch orgânico (galope + respiração quando parado)
    let sx = 1, sy = 1;
    if (!p.down && !p.dead) {
      if (moving) {
        // estica no ar, achata ao tocar o chão (acompanha o pulinho do galope)
        const air = Math.abs(Math.sin(st.gait));
        sx = 1 - air * 0.04 + (1 - air) * 0.05;
        sy = 1 + air * 0.05 - (1 - air) * 0.05;
      } else if (!dancing) {
        const breath = Math.sin(time * 4.2 + h);
        sx = 1 - breath * 0.03;
        sy = 1 + breath * 0.035;
      }
    }

    // Sombra dinâmica (acompanha altura do pulo/galope)
    const shadowScale = Math.max(0.65, 1 - bob * 0.04);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 0.5, fw * 0.36 * shadowScale, 2.8 * shadowScale, 0, 0, TAU); ctx.fill();
    // Anel do jogador local / aliados
    if (!p.dead) {
      ctx.strokeStyle = isMe ? 'rgba(255,220,80,0.72)' : 'rgba(100,200,255,0.7)';
      ctx.lineWidth = 0.85;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 0.5, 9, 3.6, 0, 0, TAU); ctx.stroke();
    }
    // Rastro da esquiva / corrida especial
    if (p.dodgeT > 0 || p.dashT > 0) {
      for (let i = 1; i <= 3; i++) drawFrame(ctx, f, x - vx * 0.018 * i, y - vy * 0.018 * i, sc, flip, 0.18 * (4 - i));
      if (Math.random() < 0.55) this.part({ x: p.x, y: p.y, vx: -vx * 0.12, vy: -8, life: 0.38, color: '#e6d6b8', size: 2.4, shape: 'c' });
    }

    // Pontos de referência lidos do próprio sprite (topo da cabeça e dorso), em coordenadas locais do corpo.
    const pivotY0 = fh * 0.45;
    const anc = this.dogAnchors(f, `${id}:${anim}:${fi}:${p.skin || 0}:${isProc ? 'p' : 'a'}`);
    const toLocal = (px, py) => ({ x: -fw / 2 + (px / f.w) * fw, y: -fh + pivotY0 + (py / f.h) * fh });
    const headL = toLocal(anc.headX, anc.headY), backL = toLocal(anc.backX, anc.backY);
    // Arma montada em cima do cachorro (no dorso), desenhada por cima do corpo: nunca tampa os olhos.
    let drawGun = () => {};
    if (!p.down && !p.dead && p.dashT <= 0 && p.vortexT <= 0 && !dancing) {
      const wf = weaponFrame(p.weaponId, p.wl || p.weaponLevel || 1, (p.ev || p.evolved || []).includes(p.weaponId));
      if (wf) {
        const wantGunAim = (!p.firing && !recentShot && moving)
          ? Math.atan2(vy * 0.85, Math.abs(vx) < 8 ? targetDir * 24 : vx)
          : (p.aim || 0);
        if (st.gunAim === undefined || p.firing || recentShot) st.gunAim = wantGunAim;
        else { const da = ((wantGunAim - st.gunAim + Math.PI * 3) % TAU) - Math.PI; st.gunAim += da * (1 - Math.exp(-dt * 20)); }
        const drawAim = st.gunAim + (p.dodgeT > 0 ? dodgeRoll * targetDir : 0);
        // comprimento: ~60% do original, nunca maior que 75% do corpo do cachorro
        const baseS = weaponScale(p.weaponId, wf);
        const len = Math.min(wf.w * baseS * 0.62, fw * 0.75);
        const gs = len / wf.w;
        const gw = wf.w * gs, gh = wf.h * gs;
        const kick = recentShot ? 1.1 : 0;
        // dorso do cachorro, um pouco acima da silhueta
        const px0 = x + targetDir * backL.x, py0 = y - bob - pivotY0 + backL.y - 1.6;
        const PZ = this.zoom * this.rs, hx = Math.round(px0 * PZ) / PZ, hy = Math.round(py0 * PZ) / PZ;
        drawGun = () => {
          ctx.save();
          ctx.globalAlpha = 1;
          ctx.translate(hx, hy);
          ctx.rotate(drawAim);
          if (Math.cos(drawAim) < 0) ctx.scale(1, -1);
          // empunhadura (~30% do comprimento) presa no ponto do dorso
          ctx.drawImage(wf.img, wf.sx, wf.sy, wf.w, wf.h, -gw * 0.3 - kick, -gh * 0.6, gw, gh);
          if (p.weaponId === 'dual_pistols') ctx.drawImage(wf.img, wf.sx, wf.sy, wf.w, wf.h, -gw * 0.3 - kick - 1, -gh * 0.6 + 2.5, gw, gh);
          ctx.restore();
        };
      }
    }

    // Desenho unificado (corpo + flash + coleira + chapéu giram juntos com W/S/A/D e cambalhota!)
    const pivotY = fh * 0.45;
    const flipMag = targetDir * (1 + Math.sin(st.turnHop * Math.PI) * 0.08);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y - bob - pivotY);
    ctx.scale(flipMag * sx, sy);
    ctx.rotate(totalLocalRot);

    ctx.imageSmoothingEnabled = !crispFor(sc); // pixel art nítida quando ampliada (restaurado no ctx.restore)
    ctx.drawImage(f.img || f, f.sx || 0, f.sy || 0, f.w, f.h, -fw / 2, -fh + pivotY, fw, fh);

    if ((p.goldCoat || p.gc) && !isProc) { // Maestria 10: pelagem dourada com brilho passando
      const cnt = count(id, anim);
      const c = cnt ? frameCanvas(id, anim, ((fi % cnt) + cnt) % cnt) : null;
      if (c) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * (0.32 + 0.14 * Math.sin(time * 3 + h));
        ctx.drawImage(tintOf(c, '#ffb000'), -fw / 2, -fh + pivotY, fw, fh);
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = alpha;
      }
      if (Math.random() < 0.08) this.part({ x: x + (Math.random() - 0.5) * fw, y: y - Math.random() * fh, vy: -12, life: 0.5, color: '#fff0a0', size: 1.1 });
    }
    if (p.flashT > 0.05 && !isProc) {
      const cnt = count(id, anim);
      const c = cnt ? frameCanvas(id, anim, ((fi % cnt) + cnt) % cnt) : null;
      if (c) {
        const wfCanvas = whiteOf(c);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * 0.6;
        ctx.drawImage(wfCanvas, -fw / 2, -fh + pivotY, fw, fh);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = alpha;
      }
    }

    // Chapéu (acompanha inclinação da cabeça!)
    if (p.hat && p.hat !== 'none' && !p.down && !p.dead && !dancing) {
      const hat = getHat(p.hat);
      if (hat) {
        // apoiado no topo da cabeça (ponto mais alto da frente do sprite), proporcional ao cachorro
        const hw = Math.max(6, Math.min(9, fw * 0.3)), hh = hw * (hat.height / hat.width);
        ctx.save();
        ctx.translate(headL.x, headL.y + hh * 0.18);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(hat, -hw / 2, -hh, hw, hh);
        ctx.imageSmoothingEnabled = true;
        ctx.restore();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    drawGun();
    // efeitos de habilidade sobre o cachorro
    if (p.shieldT > 0 || p.shield) {
      const sf = frame('saint_bernard', 'fx_shield', 0);
      ctx.globalAlpha = 0.5 + Math.sin(time * 8) * 0.15;
      if (sf) drawFrame(ctx, sf, x, y + 3, (fw * 1.5) / sf.w);
      ctx.globalAlpha = 1;
    }
    if (p.vortexT > 0) {
      ctx.save(); ctx.translate(x, y - fh / 2); ctx.rotate(time * 14);
      ctx.strokeStyle = 'rgba(255,200,120,0.8)'; ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, 12 + i * 6, i, i + 2.2); ctx.stroke(); }
      ctx.restore();
    }
    if (p.spinT > 0) {
      ctx.strokeStyle = 'rgba(200,230,255,0.85)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y - 6, 26 + (0.9 - p.spinT) * 30, time * 20, time * 20 + 3.5); ctx.stroke();
    }
    if (p.buffs && (p.buffs.rate > 0 || p.buffs.frenzy > 0) && Math.random() < 0.3) this.part({ x: x + (Math.random() - 0.5) * fw, y: y - Math.random() * fh, vy: -20, life: 0.4, color: '#60d0ff', size: 1.2 });
    if (p.buffs && p.buffs.dmg > 0 && Math.random() < 0.3) this.part({ x: x + (Math.random() - 0.5) * fw, y: y - Math.random() * fh, vy: -20, life: 0.4, color: '#ffd040', size: 1.2 });
    if (p.trailT > 0 && Math.random() < 0.6) this.part({ x, y: y - 3, life: 0.35, color: '#80e0ff', size: 2, shape: 'c' });
    // caído: ícone de reviver co-op (folha 66) e barra de progresso
    if (p.down) {
      const activeRev = (p.reviveP || 0) > 0.02 || Math.floor(time * 3) % 2 === 0;
      const st = frame('hud', activeRev ? 'revive_active' : 'revive_inactive', 0) || frame('fx2', 'st_revive', 0);
      if (st) drawFrame(ctx, st, x, y - fh - 4 + Math.sin(time * 4) * 1.5, 13 / st.w);
      ctx.fillStyle = '#120a18'; ctx.fillRect(x - 12, y + 4, 24, 3.5);
      ctx.fillStyle = '#ff5050'; ctx.fillRect(x - 11.5, y + 4.5, 23 * Math.max(0, (p.downT || 0) / 25), 1.2);
      ctx.fillStyle = '#60ff80'; ctx.fillRect(x - 11.5, y + 5.8, 23 * (p.reviveP || 0), 1.2);
    }
    // nome e vida dos outros jogadores
    this.heads.set(p.id, { x, y: y - fh - (!isMe && opts.showNames ? 15 : 4) });
    if (!isMe && opts.showNames) {
      ctx.save(); ctx.translate(x, y - fh - 10); ctx.scale(0.6, 0.6);
      drawText(ctx, p.name || '', 0, 0, p.connected === 0 ? '#888' : p.nameColor || '#80d0ff', 1, '#120a18', 'center');
      ctx.restore();
      if (!p.dead && p.maxHp) {
        ctx.fillStyle = '#120a18'; ctx.fillRect(x - 10, y - fh - 4, 20, 3);
        ctx.fillStyle = '#50e070'; ctx.fillRect(x - 9.5, y - fh - 3.5, 19 * Math.max(0, p.hp / p.maxHp), 2);
      }
    }
  }

  // ---------------------------------------------------------------- gato
  drawEnemy(ctx, e, time) {
    const art = catArt(e.type);
    const wh = catWorldH(e.type) * art.scale * (e.elite ? 1.25 : 1);
    const sc = charScale(art.id, 'cat', wh);
    const h = e.id * 7;
    let anim = 'run', fi = Math.floor(time * 10 + h);
    const st = e.state;
    if (e.boss) {
      const p2 = e.type === 'rainha' && e.phase >= 2;
      if (st === 'windup') anim = 'roar';
      else if (st === 'cast' || st === 'dash') anim = e.type === 'rei_maine' && st === 'cast' && Math.floor(time) % 2 ? 'summon' : 'attack';
      if (e.type === 'tanque_felino' && !e.armor && anim === 'run') anim = 'hurt';
      if (p2) anim = anim === 'run' || anim === 'roar' ? 'run2' : 'attack2';
      if (e.flashT > 0 && Math.random() < 0.15) anim = p2 ? anim : 'hurt';
      fi = Math.floor(time * 9);
    } else if (e.frozenT > 0 && has(art.id, 'frozen')) { anim = 'frozen'; fi = 0; }
    else if (st === 'vanish' || e.invis) { anim = has(art.id, 'vanish') ? 'vanish' : 'run'; fi = Math.floor(time * 10); }
    else if (e.stunT > 0 || e.slipT > 0 || st === 'stun') { anim = 'hurt'; fi = Math.floor(time * 6); }
    else if (['crouch', 'leap', 'windup', 'charge', 'aim', 'roll', 'flop', 'cast'].includes(st)) { anim = 'attack'; fi = st === 'crouch' || st === 'windup' || st === 'aim' ? 0 : Math.floor(time * 12); }
    else if (e.flashT > 0 && Math.random() < 0.3) anim = 'hurt';
    const f = catFrame(e.type, anim, fi);
    if (!f) return;
    const flip = e.facing < 0;
    let x = e.x, y = e.y, alpha = 1;
    if (e.invis) alpha = e.boss ? 0.15 : 0.12;
    if (st === 'leap' || st === 'dash') y -= 3;
    if (e.bubbleT > 0) y -= 4 + Math.sin(time * 4 + h) * 1.5;
    const fw = f.w * sc, fh = f.h * sc;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(e.x, e.y + 0.5, Math.min(fw * 0.4, e.r * 1.8), Math.max(2.4, e.r * 0.45), 0, 0, TAU); ctx.fill();
    if (e.golden) { // gato dourado: brilho forte e faíscas
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55 + Math.sin(time * 9 + h) * 0.2;
      ctx.drawImage(lightSprite('#ffe060', 64), x - fw, y - fh * 1.4, fw * 2, fh * 2);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      if (Math.random() < 0.35) this.part({ x: x + (Math.random() - 0.5) * fw, y: y - Math.random() * fh, vy: -18, life: 0.5, color: '#fff2a0', size: 1.3 });
    }
    if (e.elite && !e.invis) { // aura dourada
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.35 + Math.sin(time * 5 + h) * 0.15;
      ctx.drawImage(lightSprite('#ffd040', 64), x - fw * 0.7, y - fh * 1.1, fw * 1.4, fh * 1.4);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    const roll = st === 'roll';
    if (roll) { ctx.save(); ctx.translate(x, y - fh / 2); ctx.rotate(time * 14 * (flip ? -1 : 1)); drawFrame(ctx, f, 0, fh / 2, sc, flip, alpha); ctx.restore(); }
    else if (st === 'flop') { ctx.save(); ctx.translate(x, y); ctx.rotate(flip ? -1.4 : 1.4); drawFrame(ctx, f, 0, fh * 0.2, sc, flip, alpha); ctx.restore(); }
    else drawFrame(ctx, f, x, y, sc, flip, alpha);
    if (e.golden && f.img) { // banho de ouro por cima do sprite
      const c = f.img instanceof HTMLCanvasElement ? f.img : frameCanvas(art.id, anim, ((fi % count(art.id, anim)) + count(art.id, anim)) % count(art.id, anim));
      if (c) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; drawFrame(ctx, tintOf(c, '#c89000'), x, y, sc, flip, 0.75); ctx.restore(); }
    }
    if (e.eliteName && !e.invis) {
      ctx.save(); ctx.translate(x, y - fh - 9); ctx.scale(0.5, 0.5);
      drawText(ctx, e.eliteName, 0, 0, e.affixColor || '#ffd040', 1, '#120a18', 'center');
      ctx.restore();
    }
    if (e.flashT > 0 && !e.invis && f.img) {
      const c = f.img instanceof HTMLCanvasElement ? f.img : frameCanvas(art.id, anim, ((fi % count(art.id, anim)) + count(art.id, anim)) % count(art.id, anim));
      if (c) { ctx.globalCompositeOperation = 'lighter'; drawFrame(ctx, whiteOf(c), x, y, sc, flip, 0.55); ctx.globalCompositeOperation = 'source-over'; }
    }
    // congelado sem animação própria (chefes): tinge só a silhueta do sprite de azul-gelo (antes era um retângulo)
    if (e.frozenT > 0 && !has(art.id, 'frozen') && !e.invis && f.img) {
      const c = f.img instanceof HTMLCanvasElement ? f.img : frameCanvas(art.id, anim, ((fi % count(art.id, anim)) + count(art.id, anim)) % count(art.id, anim));
      if (c) drawFrame(ctx, tintOf(c, '#8cd2ff'), x, y, sc, flip, 0.45);
    }
    if (e.bubbleT > 0) {
      const b = frame('projectiles', 'bubble', 2);
      if (b) drawFrame(ctx, b, x, y + 4, (Math.max(fw, fh) * 1.25) / b.w, false, 0.75);
    }
    if (e.burnT > 0 && Math.random() < 0.35) this.part({ x: x + (Math.random() - 0.5) * fw * 0.6, y: y - Math.random() * fh * 0.7, vy: -25, life: 0.35, color: Math.random() < 0.5 ? '#ff8020' : '#ffd040', size: 1.6 });
    // ícones de status
    const top = y - fh - 3;
    let icon = null;
    if (e.stunT > 0 && !e.slipT) icon = 'st_stun'; else if (e.slipT > 0) icon = 'st_slip'; else if (e.burnT > 0) icon = 'st_burn';
    if (icon && !e.boss) { const sf = frame('fx2', icon, 0); if (sf) drawFrame(ctx, sf, x, top + Math.sin(time * 5) * 1, 7 / sf.w); }
    if (e.markT > 0) {
      ctx.strokeStyle = 'rgba(255,60,60,0.9)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.arc(x, y - fh / 2, Math.max(fw, fh) * 0.45, time * 3, time * 3 + 4.5); ctx.stroke();
    }
    // barra de vida (inimigos comuns feridos)
    if (!e.boss && e.hp < e.maxHp && !e.invis) {
      const w = Math.max(12, e.r * 2.4), pct = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = '#120a18'; ctx.fillRect(x - w / 2 - 0.5, top - 3, w + 1, 2.5);
      ctx.fillStyle = e.elite ? '#ffd040' : pct > 0.5 ? '#ff5a5a' : '#ff8a30'; ctx.fillRect(x - w / 2, top - 2.5, w * pct, 1.5);
    }
  }

  // casinha da Defesa (usa a arte do canil do lobby)
  drawHouse(ctx, h, time) {
    // casinha de cachorro em pixel art: paredes de madeira, telhado vermelho, porta em arco e plaquinha
    const shakeX = h.hit ? (Math.random() - 0.5) * 2 : 0;
    const w = 40, X = Math.round(h.x + shakeX), Y = Math.round(h.y + 6);
    const dmg = 1 - h.hp / h.maxHp;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(h.x, Y, w * 0.6, 5, 0, 0, TAU); ctx.fill();
    // paredes
    ctx.fillStyle = '#5a3418'; ctx.fillRect(X - 17, Y - 24, 34, 24);
    ctx.fillStyle = '#b8743c'; ctx.fillRect(X - 16, Y - 23, 32, 22);
    ctx.fillStyle = '#9c5e2c'; for (let i = 0; i < 4; i++) ctx.fillRect(X - 16, Y - 20 + i * 5, 32, 1);
    // porta em arco
    ctx.fillStyle = '#2a160a';
    ctx.beginPath(); ctx.moveTo(X - 6, Y - 1); ctx.lineTo(X - 6, Y - 11); ctx.arc(X, Y - 11, 6, Math.PI, 0); ctx.lineTo(X + 6, Y - 1); ctx.closePath(); ctx.fill();
    // telhado
    ctx.fillStyle = '#6a1414';
    ctx.beginPath(); ctx.moveTo(X - 22, Y - 22); ctx.lineTo(X, Y - 40); ctx.lineTo(X + 22, Y - 22); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d03a30';
    ctx.beginPath(); ctx.moveTo(X - 19, Y - 23); ctx.lineTo(X, Y - 38); ctx.lineTo(X + 19, Y - 23); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f06050'; ctx.fillRect(X - 2, Y - 37, 4, 3);
    // plaquinha com ossinho
    ctx.fillStyle = '#e8d8b0'; ctx.fillRect(X - 7, Y - 31, 14, 5);
    ctx.fillStyle = '#7a5a30'; ctx.fillRect(X - 4, Y - 29, 8, 1); ctx.fillRect(X - 5, Y - 30, 2, 3); ctx.fillRect(X + 3, Y - 30, 2, 3);
    // tigela na frente
    ctx.fillStyle = '#3070c0'; ctx.fillRect(X + 10, Y - 3, 7, 3); ctx.fillStyle = '#c08040'; ctx.fillRect(X + 11, Y - 4, 5, 1);
    // rachaduras conforme apanha
    if (dmg > 0.3) { ctx.fillStyle = '#3a1e0c'; ctx.fillRect(X - 12, Y - 18, 1, 6); ctx.fillRect(X - 11, Y - 13, 3, 1); }
    if (dmg > 0.6) { ctx.fillStyle = '#3a1e0c'; ctx.fillRect(X + 9, Y - 21, 1, 8); ctx.fillRect(X + 7, Y - 15, 3, 1); ctx.fillStyle = '#4a1010'; ctx.fillRect(X - 8, Y - 30, 4, 3); }
    if (h.hit) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,60,60,0.3)'; ctx.fillRect(X - 22, Y - 40, 44, 40); ctx.globalCompositeOperation = 'source-over'; }
    const pct = Math.max(0, h.hp / h.maxHp), bw = 40, top = Y - 48;
    ctx.fillStyle = '#120a18'; ctx.fillRect(h.x - bw / 2 - 1, top - 1, bw + 2, 5);
    ctx.fillStyle = pct > 0.5 ? '#60e070' : pct > 0.25 ? '#ffb030' : '#ff4040'; ctx.fillRect(h.x - bw / 2, top, bw * pct, 3);
    ctx.save(); ctx.translate(h.x, top - 6); ctx.scale(0.5, 0.5); drawText(ctx, 'CASINHA', 0, 0, '#ffe0a0', 1, '#120a18', 'center'); ctx.restore();
  }

  // Danças sincronizadas: 2+ cachorros dançando a MESMA dança perto um do outro entram no mesmo ritmo
  // e ganham uma pista de dança colorida no chão.
  syncDances(ctx, players, time) {
    const dancers = players.filter(p => (p.dance || p.dn) && !p.dead && !p.down);
    if (dancers.length < 2) return;
    if (!this._danceSync) this._danceSync = new Map();
    const used = new Set();
    for (const a of dancers) {
      if (used.has(a)) continue;
      const id = a.dance || a.dn;
      const group = dancers.filter(b => (b.dance || b.dn) === id && Math.hypot(b.x - a.x, b.y - a.y) < 70);
      if (group.length < 2) continue;
      group.forEach(g => used.add(g));
      // mesmo início de dança para todos do grupo => passos iguais
      let t0 = Infinity;
      for (const g of group) { const st = this._dogAnim && this._dogAnim.get(g.id); if (st && st.danceT0 !== undefined && st.danceId === id) t0 = Math.min(t0, st.danceT0); }
      if (t0 !== Infinity) for (const g of group) { const st = this._dogAnim && this._dogAnim.get(g.id); if (st && st.danceId === id) st.danceT0 = t0; }
      // pista de dança: ladrilhos coloridos piscando no ritmo
      const cx = group.reduce((s, g) => s + g.x, 0) / group.length, cy = group.reduce((s, g) => s + g.y, 0) / group.length;
      const span = Math.max(...group.map(g => Math.hypot(g.x - cx, g.y - cy))) + 22;
      const cols = ['#ff4f8b', '#ffd040', '#40d0ff', '#80ff70', '#b070ff'];
      const beat = Math.floor(time * 4);
      ctx.save();
      ctx.globalAlpha = 0.32;
      const T = 8;
      for (let gx = -span; gx <= span; gx += T) for (let gy = -span * 0.7; gy <= span * 0.7; gy += T) {
        if ((gx * gx) / (span * span) + (gy * gy) / (span * span * 0.49) > 1) continue;
        const k = (Math.floor(gx / T) * 7 + Math.floor(gy / T) * 13 + beat) % cols.length;
        ctx.fillStyle = cols[(k + cols.length) % cols.length];
        ctx.fillRect(Math.round(cx + gx), Math.round(cy + gy), T - 1, T - 1);
      }
      ctx.restore();
      if (Math.random() < 0.15) this.part({ x: cx + (Math.random() - 0.5) * span * 2, y: cy - 30 - Math.random() * 20, vy: 20, vx: (Math.random() - 0.5) * 20, g: 30, life: 1.2, color: cols[Math.floor(Math.random() * cols.length)], size: 1.4 });
    }
  }

  // Topo da cabeça e dorso de um quadro de cachorro (sprites olham para a direita), cache por quadro.
  dogAnchors(f, key) {
    if (!this._anchors) this._anchors = new Map();
    let a = this._anchors.get(key);
    if (a) return a;
    a = { headX: f.w * 0.78, headY: f.h * 0.12, backX: f.w * 0.42, backY: f.h * 0.35 };
    try {
      const c = makeCanvas(f.w, f.h), cx = c.getContext('2d');
      cx.drawImage(f.img || f, f.sx || 0, f.sy || 0, f.w, f.h, 0, 0, f.w, f.h);
      const d = cx.getImageData(0, 0, f.w, f.h).data;
      const top = new Array(f.w).fill(f.h);
      for (let x = 0; x < f.w; x++) for (let y = 0; y < f.h; y++) if (d[(y * f.w + x) * 4 + 3] > 100) { top[x] = y; break; }
      // cabeça: coluna mais alta na metade da frente
      let best = f.h, sumX = 0, n = 0;
      for (let x = Math.floor(f.w * 0.5); x < f.w; x++) if (top[x] < best) best = top[x];
      for (let x = Math.floor(f.w * 0.5); x < f.w; x++) if (top[x] <= best + 1) { sumX += x; n++; }
      if (n && best < f.h) { a.headX = sumX / n; a.headY = best; }
      // dorso: mediana do topo no meio do corpo
      const mid = [];
      for (let x = Math.floor(f.w * 0.25); x < Math.floor(f.w * 0.55); x++) if (top[x] < f.h) mid.push(top[x]);
      if (mid.length) { mid.sort((p, q) => p - q); a.backY = mid[Math.floor(mid.length / 2)]; a.backX = f.w * 0.4; }
    } catch { /* usa padrão */ }
    this._anchors.set(key, a);
    return a;
  }

  // Cor do pelo de cada raça: mediana dos pixels médios (sem contorno escuro nem brilho) do sprite de corrida.
  pawColor(dogId) {
    if (!this._pawColors) this._pawColors = new Map();
    let c = this._pawColors.get(dogId);
    if (c) return c;
    c = '#b07040';
    const cv = frameCanvas(dogId, 'run', 0) || frameCanvas(dogId, 'idle', 0);
    if (cv) {
      try {
        const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        const px = [];
        for (let i = 0; i < d.length; i += 16) {
          if (d[i + 3] < 200) continue;
          const lum = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
          if (lum > 55 && lum < 235) px.push([lum, d[i], d[i + 1], d[i + 2]]);
        }
        if (px.length) { px.sort((a, b) => a[0] - b[0]); const m = px[Math.floor(px.length / 2)]; c = `rgb(${m[1]},${m[2]},${m[3]})`; }
      } catch { /* canvas protegido: usa cor padrão */ }
    }
    this._pawColors.set(dogId, c);
    return c;
  }

  drawCorpse(ctx, c, dt) {
    c.t += dt;
    const art = catArt(c.type);
    const wh = catWorldH(c.type) * art.scale * (c.el ? 1.25 : 1);
    const sc = charScale(art.id, 'cat', wh);
    const fade = Math.min(1, c.boss ? Math.max(0, 1 - (c.t - 1.6) / 0.6) : Math.max(0, 1 - (c.t - 0.75) / 0.35));
    const n = count(art.id, 'die');
    const list = Object.prototype.hasOwnProperty.call(DIE_FRAMES, art.id) ? DIE_FRAMES[art.id] : Array.from({ length: n }, (_, i) => i);
    if (list && list.length) {
      const dur = c.boss ? 1.4 : 0.55;
      const idx = list[Math.min(list.length - 1, Math.floor((c.t / dur) * list.length))];
      const f = catFrame(c.type, 'die', idx);
      if (f) { drawFrame(ctx, f, c.x, c.y, sc, c.flip, fade); return; }
    }
    // Morte própria (folhas sem quadros de morte utilizáveis):
    // achata com o golpe -> pula girando -> cai de barriga pra cima com "x_x" e some em fumaça.
    const f = catFrame(c.type, 'hurt', 0) || catFrame(c.type, 'run', 0);
    if (!f) return;
    if (!c.puffed) { c.puffed = true; this.sprite('fx2', 'smoke', c.x, c.y, { w: wh * 1.6, dur: 0.6, ay: 0.8, alpha: 0.8 }); }
    const fw = f.w * sc, fh = f.h * sc;
    const t = c.t;
    const dir = c.flip ? -1 : 1;
    let sx = 1, sy = 1, rot = 0, lift = 0;
    if (t < 0.1) { const k = t / 0.1; sx = 1 + 0.25 * k; sy = 1 - 0.25 * k; }
    else if (t < 0.42) { const k = (t - 0.1) / 0.32; const e = 1 - (1 - k) * (1 - k); sx = 1.25 - 0.25 * e; sy = 0.75 + 0.25 * e; rot = e * Math.PI * dir; lift = Math.sin(k * Math.PI) * wh * 0.55; }
    else { rot = Math.PI * dir; const k = Math.min(1, (t - 0.42) / 0.12); sx = 1 + 0.12 * (1 - k); sy = 1 - 0.12 * (1 - k); }
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(c.x, c.y - fh * 0.45 - lift);
    ctx.rotate(rot);
    ctx.scale((c.flip ? -1 : 1) * sx, sy);
    ctx.imageSmoothingEnabled = !crispFor(sc);
    ctx.drawImage(f.img, f.sx || 0, f.sy || 0, f.w, f.h, -fw / 2, -fh / 2, fw, fh);
    if (t < 0.12) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = fade * 0.7; const wc = f.img instanceof HTMLCanvasElement ? f.img : null; if (wc) ctx.drawImage(whiteOf(wc), -fw / 2, -fh / 2, fw, fh); ctx.globalCompositeOperation = 'source-over'; }
    ctx.restore();
    if (t > 0.42) { // olhinhos x_x flutuando
      ctx.save(); ctx.globalAlpha = fade; ctx.translate(c.x, c.y - fh - 4 - (t - 0.42) * 8); ctx.scale(0.6, 0.6);
      drawText(ctx, 'X_X', 0, 0, '#ffffff', 1, '#120a18', 'center'); ctx.restore();
    }
  }

  drawAlly(ctx, a, time) {
    if (a.kind === 'shepherd') {
      const f = frame('german_shepherd', 'ally', Math.floor(time * 8 + a.id)) || frame('german_shepherd', 'run', Math.floor(time * 10));
      if (!f) return;
      const sc = 14 / f.h;
      ctx.globalAlpha = Math.min(1, (a.t || 1) * 4) * 0.9;
      drawFrame(ctx, f, a.x, a.y, sc, a.facing < 0);
      ctx.globalAlpha = 1;
    } else if (frame('doberman', 'fx_turret', 2)) {
      // torreta de petiscos do Dobermann (desenhada na folha dele): tripé, vira para o alvo
      const f = frame('doberman', 'fx_turret', 2);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(a.x, a.y + 0.5, 7, 2.2, 0, 0, TAU); ctx.fill();
      drawFrame(ctx, f, a.x, a.y + 1, 14 / f.h, Math.cos(a.aim || 0) < 0);
      const pct = (a.t || 0) / (a.max || 1);
      ctx.fillStyle = '#120a18'; ctx.fillRect(a.x - 6, a.y + 3, 12, 2); ctx.fillStyle = '#60d0ff'; ctx.fillRect(a.x - 6, a.y + 3, 12 * pct, 2);
    } else {
      // torreta de petiscos (sem arte)
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(a.x, a.y + 1, 7, 2.5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#5a5a68'; ctx.fillRect(a.x - 5, a.y - 6, 10, 7);
      ctx.fillStyle = '#8a8a9c'; ctx.fillRect(a.x - 4, a.y - 9, 8, 4);
      ctx.fillStyle = '#e03030'; ctx.fillRect(a.x - 1, a.y - 8, 2, 2);
      const wf = weaponFrame('pistol', 3);
      if (wf) {
        ctx.save(); ctx.translate(a.x, a.y - 8); ctx.rotate(a.aim || 0); if (Math.cos(a.aim || 0) < 0) ctx.scale(1, -1);
        const s = 10 / wf.w; ctx.drawImage(wf.img, wf.sx, wf.sy, wf.w, wf.h, 0, -wf.h * s / 2, wf.w * s, wf.h * s); ctx.restore();
      }
      const pct = (a.t || 0) / (a.max || 1);
      ctx.fillStyle = '#120a18'; ctx.fillRect(a.x - 6, a.y + 3, 12, 2); ctx.fillStyle = '#60d0ff'; ctx.fillRect(a.x - 6, a.y + 3, 12 * pct, 2);
    }
  }

  // ---------------------------------------------------------------- projéteis
  drawProj(ctx, pr, time) {
    let x = pr.x, y = pr.y - 5;
    const ang = Math.atan2(pr.vy, pr.vx);
    const spec = PROJ_ART[pr.kind];
    if (pr.lob) { // arco
      const t = 1 - Math.max(0, Math.min(1, pr.life / (pr.maxLife || 1)));
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x, y + 5, 3, 1.5, 0, 0, TAU); ctx.fill();
      y -= Math.sin(t * Math.PI) * 34;
    }
    // brilho de raridade
    const tier = pr.rar ? RARITIES[pr.rar].tier : 0;
    if (pr.owner === 'e' || tier >= 2) {
      const col = pr.owner === 'e' ? (pr.kind === 'orb' ? '#60c0ff' : pr.kind === 'star' ? '#ff60c0' : '#ff5040') : RARITIES[pr.rar].color;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = pr.owner === 'e' ? 0.55 : 0.3;
      const r = Math.min((pr.r || 3) * 3.2, 16); // não cresce junto com ondas/projéteis grandes
      ctx.drawImage(lightSprite(col, 64), x - r, y - r, r * 2, r * 2);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    if (!spec) { // bala comum procedural
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.fillStyle = pr.owner === 'e' ? '#ff5050' : pr.kind === 'treat' ? '#b07030' : pr.kind === 'coin' ? '#ffd040' : pr.kind === 'water' ? '#80d0ff' : '#ffe070';
      const len = pr.kind === 'bullet' ? 5 : 3;
      ctx.fillRect(-len, -0.9, len + 1.5, 1.8);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, -0.6, 1.5, 1.2);
      ctx.restore();
      return;
    }
    const [id, anim, ww, animated] = spec;
    const n = count(id, anim);
    let fi = animated ? Math.floor(time * 16 + pr.id) : 0;
    if (pr.kind === 'pellet') fi = pr.id;
    if (pr.kind === 'orb' && pr.owner === 'e') fi = 1;
    const f = frame(id, anim, fi % Math.max(1, n));
    if (!f) return;
    // onda sônica cresce só um pouco (antes crescia ao quadrado e cobria a tela)
    const w = pr.kind === 'sonic' ? Math.min(42, ww * (0.8 + (pr.r || 3) / 12)) : ww * Math.max(0.7, (pr.r || 3) / 3);
    const s = w / f.w;
    ctx.save();
    ctx.translate(x, y);
    if (!animated || pr.kind === 'flame' || pr.kind === 'fart' || pr.kind === 'sonic') ctx.rotate(ang);
    if (pr.kind === 'needle' || pr.kind === 'laser') { ctx.globalCompositeOperation = 'lighter'; }
    if (pr.kind === 'sonic') ctx.globalAlpha = 0.75;
    if (pr.kind === 'needle' && pr.owner === 'e') ctx.drawImage(hueShifted(f), 0, 0, f.w, f.h, -f.w * s / 2, -f.h * s / 2, f.w * s, f.h * s);
    else ctx.drawImage(f.img, f.sx, f.sy, f.w, f.h, -f.w * s / 2, -f.h * s / 2, f.w * s, f.h * s);
    ctx.restore();
    if (pr.kind === 'rocket' && Math.random() < 0.7) this.part({ x: x - Math.cos(ang) * 6, y: y - Math.sin(ang) * 6, life: 0.4, color: '#c0c0c0', size: 2.4, shape: 'c', vy: -8 });
  }

  // ---------------------------------------------------------------- zonas
  drawZone(ctx, z, time) {
    const prog = 1 - Math.max(0, Math.min(1, z.t / (z.max || 1)));
    switch (z.kind) {
      case 'warn_circle': {
        // anel de aviso desenhado em vetor: só o círculo, nítido em qualquer zoom
        const rx = z.r;
        const pulse = 0.5 + 0.5 * Math.sin(time * (10 + prog * 14));
        const ell = (r, k = 1) => { ctx.beginPath(); ctx.ellipse(z.x, z.y, r, r * 0.85 * k, 0, 0, TAU); };
        ctx.save();
        // área de perigo (bem leve) + preenchimento que cresce até o impacto
        ctx.fillStyle = `rgba(255,70,40,${0.07 + prog * 0.06})`; ell(rx); ctx.fill();
        ctx.fillStyle = `rgba(255,80,30,${0.16 + prog * 0.22})`; ell(rx * prog); ctx.fill();
        // brilho do anel
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(255,90,30,${0.22 + 0.18 * pulse})`; ctx.lineWidth = 3.2; ell(rx); ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
        // anel principal nítido
        ctx.strokeStyle = `rgba(255,${150 + Math.round(pulse * 70)},70,${0.75 + prog * 0.25})`; ctx.lineWidth = 1.3; ell(rx); ctx.stroke();
        // borda interna do progresso
        if (prog > 0.05) { ctx.strokeStyle = `rgba(255,200,90,${0.35 + prog * 0.4})`; ctx.lineWidth = 0.8; ell(rx * prog); ctx.stroke(); }
        ctx.restore();
        break;
      }
      case 'heal': {
        const pulse = 0.5 + 0.5 * Math.sin(time * 5);
        ctx.save();
        ctx.fillStyle = `rgba(120,255,190,${0.12 + pulse * 0.08})`;
        ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r, z.r * 0.85, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = `rgba(160,255,210,${0.6 + pulse * 0.3})`; ctx.lineWidth = 1.2; ctx.setLineDash([3, 2]);
        ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r, z.r * 0.85, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        ctx.font = '14px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🍦', z.x, z.y + 4 + Math.sin(time * 3) * 1.5);
        if (Math.random() < 0.2) this.part({ x: z.x + (Math.random() - 0.5) * z.r * 1.6, y: z.y + (Math.random() - 0.5) * z.r, vy: -14, life: 0.6, color: '#a0ffd0', size: 1.2 });
        ctx.restore();
        break;
      }
      case 'warn_line': case 'traffic_warn': {
        const anim = z.kind === 'traffic_warn' ? 'arrow' : 'lane';
        const n = count('telegraph', anim);
        const f = keyedTelegraph(anim, Math.min(n - 1, Math.floor(prog * n)));
        ctx.save(); ctx.translate(z.x, z.y); ctx.rotate(z.a || 0);
        ctx.globalAlpha = 0.75;
        if (f) ctx.drawImage(f.img, f.sx, f.sy, f.w, f.h, 0, -(z.wdt || 10) / 2, z.len, z.wdt || 10);
        else { ctx.fillStyle = 'rgba(255,60,40,0.4)'; ctx.fillRect(0, -(z.wdt || 10) / 2, z.len, z.wdt || 10); }
        ctx.restore(); ctx.globalAlpha = 1;
        break;
      }
      case 'aim_line': {
        ctx.save(); ctx.translate(z.x, z.y - 5); ctx.rotate(z.a);
        ctx.fillStyle = `rgba(255,40,40,${0.35 + prog * 0.5})`; ctx.fillRect(0, -0.4, z.len, 0.8);
        ctx.restore();
        break;
      }
      case 'laser': {
        ctx.save(); ctx.translate(z.x, z.y - 6); ctx.rotate(z.a);
        ctx.globalCompositeOperation = 'lighter';
        const w = (z.wdt || 12) * (0.8 + Math.sin(time * 40) * 0.2);
        ctx.fillStyle = 'rgba(200,80,255,0.6)'; ctx.fillRect(0, -w / 2, z.len, w);
        ctx.fillStyle = 'rgba(255,240,255,0.9)'; ctx.fillRect(0, -w / 5, z.len, w / 2.5);
        ctx.restore();
        break;
      }
      case 'car': {
        const cols = ['#e04040', '#3070e0', '#e0c030', '#40b060'];
        const c = cols[(z.v || 0) % cols.length];
        ctx.save(); ctx.translate(z.x, z.y);
        if (z.dy) ctx.rotate(Math.PI / 2 * Math.sign(z.dy)); else if (z.dx < 0) ctx.rotate(Math.PI);
        ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-17, -6, 34, 15);
        ctx.fillStyle = c; ctx.fillRect(-17, -8, 34, 16);
        ctx.fillStyle = '#9ad0f0'; ctx.fillRect(4, -6, 6, 12); ctx.fillRect(-12, -6, 5, 12);
        ctx.fillStyle = '#ffffa0'; ctx.fillRect(16, -7, 2, 3); ctx.fillRect(16, 4, 2, 3);
        ctx.restore();
        break;
      }
      case 'fart': {
        // translúcida, do tamanho da área de dano, com entrada/saída suaves e tufinhos flutuando
        const fadeIn = Math.min(1, prog / 0.08), fadeOut = Math.min(1, (1 - prog) / 0.35);
        const a = fadeIn * fadeOut;
        const nuke = (z.pull || 0) > 0;
        // marca no chão = área que machuca
        ctx.fillStyle = nuke ? `rgba(140,255,60,${0.16 * a})` : `rgba(150,200,60,${0.14 * a})`;
        ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r, z.r * 0.62, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = `rgba(170,255,90,${0.35 * a})`; ctx.lineWidth = 0.8;
        ctx.setLineDash([2, 2]); ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r, z.r * 0.62, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        const n = count('fx2', 'fart');
        if (n) {
          const puffs = nuke ? 4 : 3;
          for (let i = 0; i < puffs; i++) {
            const f = frame('fx2', 'fart', (Math.floor(time * 4 + z.id + i * 2)) % n);
            if (!f) continue;
            const ang = time * (0.6 + i * 0.15) + i * (TAU / puffs) + z.id;
            const dist = i === 0 ? 0 : z.r * 0.42;
            const size = z.r * (i === 0 ? 1.25 : 0.72) * (1 + Math.sin(time * 3 + i) * 0.06);
            const sc = size / f.w;
            ctx.globalAlpha = a * (i === 0 ? 0.42 : 0.34);
            ctx.drawImage(f.img, f.sx, f.sy, f.w, f.h,
              z.x + Math.cos(ang) * dist - f.w * sc / 2, z.y + Math.sin(ang) * dist * 0.6 - f.h * sc * 0.65 - prog * 4, f.w * sc, f.h * sc);
          }
          ctx.globalAlpha = 1;
        }
        if (Math.random() < 0.25 * a) this.part({ x: z.x + (Math.random() - 0.5) * z.r * 1.4, y: z.y + (Math.random() - 0.5) * z.r * 0.8, vy: -12, life: 0.6, color: nuke ? '#b8ff60' : '#a8d850', size: 1.4, shape: 'c' });
        break;
      }
      case 'cheese': {
        ctx.fillStyle = `rgba(255,210,60,${0.6 * (1 - prog)})`;
        ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r, z.r * 0.6, 0, 0, TAU); ctx.fill();
        break;
      }
      case 'spark': {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(120,220,255,${0.5 * (1 - prog)})`;
        ctx.beginPath(); ctx.arc(z.x, z.y - 2, z.r * (0.6 + Math.random() * 0.4), 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        break;
      }
      case 'ring': {
        ctx.strokeStyle = z.color || '#fff'; ctx.globalAlpha = 1 - prog; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r * (0.3 + prog * 0.7), z.r * (0.3 + prog * 0.7) * 0.8, 0, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
        break;
      }
      case 'frost': {
        const f = frame('fx2', 'ice', Math.min(count('fx2', 'ice') - 1, Math.floor(prog * 4)));
        if (f) for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; ctx.globalAlpha = 1 - prog; drawFrame(ctx, f, z.x + Math.cos(a) * z.r * 0.6, z.y + Math.sin(a) * z.r * 0.5, 22 / f.w); }
        ctx.globalAlpha = 1;
        break;
      }
      case 'slash': {
        ctx.strokeStyle = 'rgba(220,240,255,0.9)'; ctx.lineWidth = 3 * (1 - prog);
        ctx.beginPath(); ctx.arc(z.x, z.y - 6, z.r * 0.8, z.a, z.a + 4); ctx.stroke();
        break;
      }
      case 'bite': {
        ctx.fillStyle = `rgba(255,255,255,${1 - prog})`;
        for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(z.x - 8 + i * 4, z.y - z.r - 4 + prog * 6); ctx.lineTo(z.x - 6 + i * 4, z.y - z.r + 2 + prog * 6); ctx.lineTo(z.x - 4 + i * 4, z.y - z.r - 4 + prog * 6); ctx.fill(); }
        break;
      }
      default: break;
    }
  }

  // ---------------------------------------------------------------- coletáveis
  drawPickup(ctx, k, time) {
    const bob = Math.sin(time * 5 + k.id) * 1.2;
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.beginPath(); ctx.ellipse(k.x, k.y + 2, k.kind === 'crate' ? 6.5 : 4.2, k.kind === 'crate' ? 2.4 : 1.6, 0, 0, TAU); ctx.fill();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (k.kind === 'bone') {
      const anim = k.v >= 12 ? 'bone_xl' : k.v >= 5 ? 'bone_lg' : k.v >= 2 ? 'bone_md' : 'bone_sm';
      const bf = frame('items', anim, 0);
      if (bf) {
        const w = k.v >= 12 ? 12 : k.v >= 5 ? 10 : k.v >= 2 ? 8.5 : 7;
        drawFrame(ctx, bf, k.x, k.y + 1.5 + bob, w / bf.w);
      } else {
        ctx.imageSmoothingEnabled = false;
        const img = getItem(k.v >= 5 ? 'bone_big' : 'bone');
        const s = k.v >= 5 ? 1.1 : 1.3;
        ctx.drawImage(img, k.x - img.width * s / 2, k.y - 4 + bob, img.width * s, img.height * s);
      }
    } else if (k.kind === 'xp') {
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45;
      ctx.drawImage(lightSprite('#40e0ff', 64), k.x - 6, k.y - 8 + bob, 12, 12);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      const anim = (k.v || 1) >= 8 ? 'xp_lg' : (k.v || 1) >= 3 ? 'xp_md' : 'xp_sm';
      const xf = frame('items', anim, 0);
      if (xf) drawFrame(ctx, xf, k.x, k.y + 1.5 + bob, ((k.v || 1) >= 8 ? 8.5 : 6.8) / xf.w);
      else { ctx.imageSmoothingEnabled = false; const img = getItem('xp'); ctx.drawImage(img, k.x - 2.5, k.y - 4 + bob, 5, 5); }
    } else if (k.kind === 'heart') {
      const kinds = ['medkit', 'steak', 'ham'];
      const hf = frame('items', kinds[Math.abs(k.id || 0) % 3], 0);
      if (hf) drawFrame(ctx, hf, k.x, k.y + 2 + bob, 9.5 / hf.w);
      else { ctx.imageSmoothingEnabled = false; const img = getItem('heart'); ctx.drawImage(img, k.x - 3.5, k.y - 6 + bob, 7, 7); }
    } else if (k.kind === 'magnet') {
      ctx.imageSmoothingEnabled = false;
      const img = getItem('magnet'); ctx.drawImage(img, k.x - 3.5, k.y - 6 + bob, 7, 7);
    } else if (k.kind === 'crate') {
      const rar = WEAPON_MAP[k.wid] ? WEAPON_MAP[k.wid].rarity : 'comum';
      const tier = RARITIES[rar]?.tier || 0;
      const col = RARITIES[rar].color;
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45 + Math.sin(time * 4) * 0.15;
      ctx.drawImage(lightSprite(col, 64), k.x - 15, k.y - 18, 30, 30);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      const crateAnim = tier >= 4 ? 'chest_royal' : tier >= 2 ? 'chest_gold' : 'crate_wood';
      const cf = frame('items', crateAnim, 0);
      if (cf) drawFrame(ctx, cf, k.x, k.y + 2, 15 / cf.w);
      else { ctx.imageSmoothingEnabled = false; const img = getCrate(col); ctx.drawImage(img, k.x - 7, k.y - 10, 14, 12); ctx.imageSmoothingEnabled = true; }
      const wf = weaponFrame(k.wid, 1);
      if (wf) { const s = 13 / wf.w; ctx.drawImage(wf.img, wf.sx, wf.sy, wf.w, wf.h, k.x - 6.5, k.y - 21 + bob, 13, wf.h * s); }
    }
    ctx.imageSmoothingEnabled = true;
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}

function wrapText(ctx, text, maxW) {
  const words = String(text).split(' ');
  const lines = [];
  let cur = '';
  for (let w of words) {
    while (ctx.measureText(w).width > maxW && w.length > 1) { // palavra enorme: quebra no meio
      let i = w.length;
      while (i > 1 && ctx.measureText(w.slice(0, i)).width > maxW) i--;
      if (cur) { lines.push(cur); cur = ''; }
      lines.push(w.slice(0, i)); w = w.slice(i);
    }
    const t = cur ? cur + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 4);
}
