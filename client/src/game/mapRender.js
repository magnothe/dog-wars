// Renderização dos cenários a partir dos tilesets do atlas.
import { frame, frameCanvas, has } from './atlas.js';
import { makeCanvas, shade } from './pixel.js';
import { drawFrame, setSnap, crispFor } from './art.js';

// pixels do piso pré-renderizado por unidade de mundo: EXATAMENTE o zoom da tela, assim o piso é copiado
// pixel a pixel (1:1) para a tela, sem reamostrar — antes era arredondado e esticado, e ao andar os pixels
// do chão "tremiam" (aspecto borrado). Atualizado pelo Renderer.resize().
let RES = 4;
let resChangedAt = 0;
export function setFloorRes(z) {
  const r = Math.max(1, Math.min(5, z));
  if (Math.abs(r - RES) > 1e-4) { RES = r; resChangedAt = performance.now(); }
}

const THEME = {
  park: { set: 'park', floor: ['grass', 'grass', 'grass', 'grass_clover', 'grass_flowers'], tile: 22, path: 'dirt', bg: '#4f9a3c' },
  city: { set: 'city', floor: ['sidewalk'], tile: 34, bg: '#7a7a86' },
  factory: { set: 'factory', floor: ['floor', 'floor', 'floor', 'floor2', 'grate'], tile: 22, bg: '#5a5a64' },
  desert: { set: 'desert', floor: ['sand', 'sand', 'sand2'], tile: 34, bg: '#e8c070' },
  lab: { set: 'lab', floor: ['floor', 'floor', 'floor', 'floor2', 'floor3'], tile: 22, bg: '#8a96a4' },
  castle: { set: 'castle', floor: ['floor', 'floor', 'floor2', 'floor3'], tile: 26, bg: '#2a2630' },
  hub: { set: 'park', floor: ['grass', 'grass', 'grass_clover', 'grass_flowers'], tile: 24, bg: '#4f9a3c' },
};

const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ---------------------------------------------------------------- arte dos obstáculos
// [set, [nomes...], largura relativa, ancoragem] — 'w' = largura do retângulo, 'r' = raio * fator
const OBJ = {
  tree: ['park', ['tree_big', 'tree2', 'tree4', 'tree3'], { r: 4.4 }],
  pine: ['park', ['pine', 'tree_small'], { r: 3.4 }],
  bush: ['park', ['bush', 'bush2'], { r: 3.2 }],
  bench: ['park', ['bench', 'bench_red', 'bench2'], { w: 1.15 }],
  slide: ['park', ['doghouse_red', 'doghouse_orange'], { w: 0.75 }],
  swing: ['park', ['doghouse_blue', 'doghouse_brown'], { w: 0.85 }],
  hydrant: ['park', ['hydrant'], { r: 2.4 }],
  trash: ['city', ['trash', 'trash2'], { w: 1.4 }],
  machine: ['factory', ['machine', 'boiler', 'hopper'], { w: 1.05 }],
  crate: ['factory', ['crate', 'crate2'], { w: 1.15 }],
  kibble_pile: ['factory', ['bags', 'pallet', 'bag'], { r: 2.4 }],
  barrel: ['factory', ['barrel', 'barrel_red'], { r: 2.2 }],
  cactus: ['desert', ['cactus', 'cactus2', 'cactus3', 'cactus4'], { r: 3.6 }],
  rock: ['desert', ['rock', 'rocks', 'sausage_rock'], { r: 2.6 }],
  labtable: ['lab', ['terminal', 'console', 'server'], { w: 1.05 }],
  tank: ['lab', ['tube', 'tube2', 'tube_empty', 'tube_broken'], { r: 2.6 }],
  pillar: ['castle', ['pillar', 'pillar2'], { r: 2.4 }],
  throne: ['castle', ['throne'], { w: 1 }],
  statue: ['castle', ['pillar_broken'], { w: 1.2 }],
  ruin: ['castle', ['pillar_broken'], { w: 0.45 }],
};
const DECOR = {
  desert: ['skull', 'ribs', 'bone', 'jaw'],
  park: ['toy_bone', 'toy_ball', 'bowl'],
  factory: ['gear', 'bag'],
  lab: ['robot_arm'],
  castle: ['torch'],
  city: ['debris'],
  hub: ['toy_bone', 'toy_ball', 'bowl'],
};

function objFrame(o) {
  const def = OBJ[o.s];
  if (!def) return null;
  const [set, names] = def;
  const pick = names[Math.floor(hash(Math.round(o.x), Math.round(o.y)) * names.length)];
  return frame(set, pick, 0);
}

function objSize(o, f) {
  const def = OBJ[o.s];
  const spec = def[2];
  const w = spec.w ? o.w * spec.w : o.r * spec.r;
  return w / f.w; // escala
}

export class MapView {
  constructor(map, layout) {
    this.map = map;
    this.layout = layout;
    this.theme = THEME[layout] || THEME.park;
    this.tall = [];
    this.build();
  }

  build() {
    const { map, theme } = this;
    const W = map.w, H = map.h;
    this.res = RES;
    this.tall = [];
    const c = makeCanvas(Math.ceil(W * RES), Math.ceil(H * RES));
    const ctx = c.getContext('2d');
    // ladrilhos e objetos são ampliados: sem suavização = nítidos
    ctx.imageSmoothingEnabled = false;
    setSnap(RES);
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.scale(RES, RES);
    // ladrilhos do piso (variações aleatórias determinísticas)
    const T = theme.tile;
    for (let ty = 0; ty * T < H; ty++) for (let tx = 0; tx * T < W; tx++) {
      const names = theme.floor;
      const n = names[Math.floor(hash(tx, ty) * names.length)];
      const f = frameCanvas(theme.set, n, 0);
      if (f) ctx.drawImage(f, tx * T, ty * T, T + 0.5, T + 0.5);
    }
    // zonas
    for (const z of map.zones) this.drawZone(ctx, z);
    // decoração
    for (const d of map.decor) this.drawDecor(ctx, d);
    // obstáculos baixos ficam no piso; altos são desenhados com ordenação por y
    for (const o of map.obstacles) {
      if (o.s === 'building' || o.s === 'hubBuilding') { this.tall.push({ y: o.y + o.h, o }); continue; }
      const f = objFrame(o);
      if (!f) { this.drawProcObstacle(ctx, o); continue; }
      if (o.tall) { this.tall.push({ y: o.t === 'rect' ? o.y + o.h : o.y + o.r * 0.6, o, f }); continue; }
      const s = objSize(o, f);
      const bx = o.t === 'rect' ? o.x + o.w / 2 : o.x, by = o.t === 'rect' ? o.y + o.h + 2 : o.y + o.r * 0.9;
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath(); ctx.ellipse(bx, by - 1, f.w * s * 0.42, 3, 0, 0, Math.PI * 2); ctx.fill();
      drawFrame(ctx, f, bx, by, s);
    }
    // borda escura do mapa
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 6; ctx.strokeRect(0, 0, W, H);
    this.floor = c;
    setSnap(0);
    this.tall.sort((a, b) => a.y - b.y);
  }

  drawZone(ctx, z) {
    const set = this.theme.set;
    if (z.kind === 'path') {
      ctx.fillStyle = '#6a4a28'; roundRect(ctx, z.x - 1.5, z.y - 1.5, z.w + 3, z.h + 3, 7); ctx.fill();
      ctx.fillStyle = '#b07a48'; roundRect(ctx, z.x, z.y, z.w, z.h, 6); ctx.fill();
      for (let i = 0; i < (z.w * z.h) / 60; i++) { // pedrinhas e manchas
        const px = z.x + 2 + hash(i, z.x) * (z.w - 4), py = z.y + 2 + hash(z.y, i) * (z.h - 4);
        ctx.fillStyle = hash(i, 7) < 0.5 ? '#9a6a3c' : '#c48c58';
        ctx.fillRect(px, py, 1 + hash(i, 3) * 1.5, 1);
      }
    } else if (z.kind === 'water') {
      ctx.fillStyle = '#2e7fc8'; roundRect(ctx, z.x, z.y, z.w, z.h, 26); ctx.fill();
      ctx.strokeStyle = '#d8c890'; ctx.lineWidth = 4; ctx.stroke();
      ctx.fillStyle = '#4aa0e8'; roundRect(ctx, z.x + 8, z.y + 8, z.w - 16, z.h - 16, 20); ctx.fill();
    } else if (z.kind === 'road') {
      const f = frameCanvas('city', z.horiz ? 'road_h' : 'road_v', 0);
      if (f) {
        const p = ctx.createPattern(f, 'repeat');
        const sc = (z.horiz ? z.h / f.height : z.w / f.width);
        p.setTransform(new DOMMatrix().translate(z.x, z.y).scale(sc));
        ctx.fillStyle = p;
      } else ctx.fillStyle = '#34343c';
      ctx.fillRect(z.x, z.y, z.w, z.h);
    } else if (z.kind === 'conveyor') {
      ctx.fillStyle = '#2a2a30'; ctx.fillRect(z.x - 2, z.y - 2, z.w + 4, z.h + 4);
    } else if (z.kind === 'toxic') {
      const names = ['puddle', 'puddle2', 'puddle3'];
      const f = frame('lab', names[Math.floor(hash(z.x, z.y) * 3)], 0);
      if (f) ctx.drawImage(f.img, f.sx, f.sy, f.w, f.h, z.x - 6, z.y - 4, z.w + 12, z.h + 8);
      else { ctx.fillStyle = '#50e050'; ctx.fillRect(z.x, z.y, z.w, z.h); }
    } else if (z.kind === 'lava') {
      ctx.fillStyle = '#3a1410'; roundRect(ctx, z.x - 3, z.y - 3, z.w + 6, z.h + 6, 8); ctx.fill();
      ctx.fillStyle = '#e04a10'; roundRect(ctx, z.x, z.y, z.w, z.h, 6); ctx.fill();
    } else if (z.kind === 'carpet') {
      const f = frameCanvas('castle', 'carpet', 0);
      if (f) { const p = ctx.createPattern(f, 'repeat'); p.setTransform(new DOMMatrix().translate(z.x, z.y).scale(z.w / f.width)); ctx.fillStyle = p; }
      else ctx.fillStyle = '#a02030';
      ctx.fillRect(z.x, z.y, z.w, z.h);
    } else if (z.kind === 'quicksand') {
      const f = frameCanvas('desert', 'cracked', 0);
      if (f) { const p = ctx.createPattern(f, 'repeat'); p.setTransform(new DOMMatrix().scale(30 / f.width)); ctx.fillStyle = p; }
      else ctx.fillStyle = '#c89a50';
      roundRect(ctx, z.x, z.y, z.w, z.h, 20); ctx.fill();
    } else if (z.kind === 'plaza') {
      const f = frameCanvas('hub', z.v === 1 ? 'plaza_moss' : 'plaza2', 0);
      if (f) { const p = ctx.createPattern(f, 'repeat'); p.setTransform(new DOMMatrix().translate(z.x, z.y).scale(44 / f.width)); ctx.fillStyle = p; ctx.fillRect(z.x, z.y, z.w, z.h); }
    }
    void set;
  }

  drawDecor(ctx, d) {
    const names = DECOR[this.layout];
    if (!names || hash(d.x, d.y) > 0.35) return;
    const n = names[Math.floor(hash(d.y, d.x) * names.length)];
    const f = frame(this.theme.set, n, 0);
    if (!f) return;
    const s = (this.layout === 'desert' ? 22 : 10) / f.w;
    drawFrame(ctx, f, d.x, d.y, s, d.v % 2 === 1);
  }

  drawProcObstacle(ctx, o) {
    // carros estacionados e afins (sem arte específica)
    if (o.s === 'car_parked') {
      const cols = ['#d04040', '#3070d0', '#e0c040', '#40a060'];
      const c = cols[o.v % cols.length];
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; roundRect(ctx, o.x + 1, o.y + 3, o.w, o.h, 4); ctx.fill();
      ctx.fillStyle = c; roundRect(ctx, o.x, o.y, o.w, o.h, 4); ctx.fill();
      ctx.fillStyle = shade(c, 0.4); ctx.fillRect(o.x + 6, o.y + 2, o.w - 12, o.h - 4);
      ctx.fillStyle = '#9ad0f0'; ctx.fillRect(o.x + 7, o.y + 3, 4, o.h - 6); ctx.fillRect(o.x + o.w - 11, o.y + 3, 4, o.h - 6);
    } else if (o.s === 'sandbox') {
      ctx.fillStyle = '#9a6232'; ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.fillStyle = '#f0d890'; ctx.fillRect(o.x + 2, o.y + 2, o.w - 4, o.h - 4);
      const f = frame('park', 'toy_ball', 0); if (f) drawFrame(ctx, f, o.x + o.w / 2, o.y + o.h / 2 + 3, 7 / f.w);
    } else {
      ctx.fillStyle = '#6a6a74';
      if (o.t === 'rect') ctx.fillRect(o.x, o.y, o.w, o.h); else { ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2); ctx.fill(); }
    }
  }

  // piso + zonas animadas (em coordenadas de mundo)
  drawFloor(ctx, cam, vw, vh, time) {
    const x0 = Math.max(0, cam.x), y0 = Math.max(0, cam.y);
    const x1 = Math.min(this.map.w, cam.x + vw), y1 = Math.min(this.map.h, cam.y + vh);
    // tela mudou de tamanho: refaz o piso no novo zoom (com uma pequena espera enquanto a janela é redimensionada)
    if (Math.abs(this.res - RES) > 1e-4 && performance.now() - resChangedAt > 300) this.build();
    const R0 = this.res || RES;
    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    const m = ctx.getTransform();
    if (Math.abs(m.a - R0) < 1e-3 && m.b === 0 && m.c === 0) {
      // cópia 1:1 em pixels de tela (a câmera já está alinhada a pixels inteiros)
      const ox = Math.round(m.e), oy = Math.round(m.f);
      const cw = ctx.canvas.width, ch = ctx.canvas.height;
      const sx = Math.max(0, -ox), sy = Math.max(0, -oy);
      const sw = Math.min(this.floor.width, cw - ox) - sx, sh = Math.min(this.floor.height, ch - oy) - sy;
      if (sw > 0 && sh > 0) {
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(this.floor, sx, sy, sw, sh, sx + ox, sy + oy, sw, sh);
        ctx.restore();
      }
    } else if (x1 > x0 && y1 > y0) ctx.drawImage(this.floor, x0 * R0, y0 * R0, (x1 - x0) * R0, (y1 - y0) * R0, x0, y0, x1 - x0, y1 - y0);
    ctx.imageSmoothingEnabled = prevSmooth;
    for (const z of this.map.zones) {
      if (z.x > cam.x + vw || z.x + z.w < cam.x || z.y > cam.y + vh || z.y + z.h < cam.y) continue;
      if (z.kind === 'conveyor') {
        const f = frameCanvas('factory', 'belt', 0);
        if (f) {
          const p = ctx.createPattern(f, 'repeat');
          const horiz = z.dx !== 0;
          const sc = (horiz ? z.h : z.w) / f.height;
          const off = (time * 70) % (f.width * sc);
          let m = new DOMMatrix().translate(z.x, z.y);
          if (!horiz) m = m.translate(z.w, 0).rotate(90);
          m = m.translate((horiz ? z.dx : z.dy) * off, 0).scale(sc);
          p.setTransform(m);
          ctx.fillStyle = p; ctx.fillRect(z.x, z.y, z.w, z.h);
        }
      } else if (z.kind === 'water') {
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        for (let i = 0; i < 10; i++) {
          const px = z.x + 16 + ((hash(i, 3) * (z.w - 32) + time * 8 * (i % 2 ? 1 : -1)) % (z.w - 32) + (z.w - 32)) % (z.w - 32);
          const py = z.y + 16 + hash(i, 7) * (z.h - 32);
          ctx.fillRect(px, py + Math.sin(time * 2 + i) * 1.5, 6, 1);
        }
      } else if (z.kind === 'lava') {
        const g = 0.5 + Math.sin(time * 3 + z.x) * 0.25;
        ctx.fillStyle = `rgba(255,${160 + g * 80 | 0},40,${0.35 + g * 0.3})`;
        roundRect(ctx, z.x + 3, z.y + 3, z.w - 6, z.h - 6, 5); ctx.fill();
      } else if (z.kind === 'toxic') {
        ctx.fillStyle = 'rgba(180,255,120,0.6)';
        for (let i = 0; i < 4; i++) {
          const t = (time * 0.7 + hash(i, z.x)) % 1;
          ctx.beginPath(); ctx.arc(z.x + hash(i, 9) * z.w, z.y + hash(i, 5) * z.h, 1 + t * 3, 0, Math.PI * 2); ctx.globalAlpha = 1 - t; ctx.fill(); ctx.globalAlpha = 1;
        }
      }
    }
  }

  // itens altos para ordenação por profundidade junto com os personagens
  tallItems(cam, vw, vh) {
    const out = [];
    for (const t of this.tall) {
      const o = t.o;
      const ox = o.t === 'rect' ? o.x + o.w / 2 : o.x;
      if (ox < cam.x - 140 || ox > cam.x + vw + 140 || t.y < cam.y - 20 || t.y > cam.y + vh + 220) continue;
      out.push(t);
    }
    return out;
  }

  drawTall(ctx, t, playerNear) {
    const o = t.o;
    if (o.s === 'building') return this.drawBuilding(ctx, o, playerNear);
    if (o.s === 'hubBuilding') return drawHubBuilding(ctx, o, playerNear);
    const f = t.f;
    const s = objSize(o, f);
    const bx = o.t === 'rect' ? o.x + o.w / 2 : o.x, by = o.t === 'rect' ? o.y + o.h + 2 : o.y + o.r * 0.9;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(bx, by - 1, Math.min(f.w * s * 0.42, (o.r || o.w / 2) * 1.6), 3.5, 0, 0, Math.PI * 2); ctx.fill();
    // fica translúcido quando o jogador está atrás
    const h = f.h * s;
    const behind = playerNear && playerNear.x > bx - f.w * s * 0.45 && playerNear.x < bx + f.w * s * 0.45 && playerNear.y < by - 4 && playerNear.y > by - h;
    drawFrame(ctx, f, bx, by, s, false, behind ? 0.5 : 1);
  }

  drawBuilding(ctx, o, playerNear) {
    const roof = frameCanvas('city', o.v % 2 ? 'roof_red' : 'roof_blue', 0);
    const facades = ['facade1', 'facade2', 'facade3', 'facade4', 'wall_brick'];
    const fac = frameCanvas('city', facades[o.v % facades.length], 0);
    const lift = 26; // altura visual do prédio
    const behind = playerNear && playerNear.x > o.x && playerNear.x < o.x + o.w && playerNear.y < o.y + 4 && playerNear.y > o.y - lift;
    ctx.globalAlpha = behind ? 0.55 : 1;
    const facH = Math.min(o.h, 30);
    // telhado (topo do prédio)
    if (roof) { const p = ctx.createPattern(roof, 'repeat'); p.setTransform(new DOMMatrix().translate(o.x, o.y - lift).scale(28 / roof.width)); ctx.fillStyle = p; }
    else ctx.fillStyle = '#4060a0';
    ctx.fillRect(o.x, o.y - lift, o.w, o.h + lift - facH);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(o.x, o.y + o.h - facH - 2, o.w, 2);
    // fachada
    if (fac) { const p = ctx.createPattern(fac, 'repeat-x'); p.setTransform(new DOMMatrix().translate(o.x, o.y + o.h - facH).scale(facH / fac.height)); ctx.fillStyle = p; }
    else ctx.fillStyle = '#8a4a3a';
    ctx.fillRect(o.x, o.y + o.h - facH, o.w, facH);
    ctx.strokeStyle = 'rgba(10,6,16,0.8)'; ctx.lineWidth = 1; ctx.strokeRect(o.x + 0.5, o.y - lift + 0.5, o.w - 1, o.h + lift - 1);
    ctx.globalAlpha = 1;
  }
}

function drawHubBuilding(ctx, o, playerNear) {
  const f = frame('hub', o.art, 0);
  if (!f) return;
  const s = o.w / f.w;
  const h = f.h * s;
  const top = o.y + o.h - h;
  const behind = playerNear && playerNear.x > o.x && playerNear.x < o.x + o.w && playerNear.y < o.y + 2 && playerNear.y > top;
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(o.x + 4, o.y + o.h - 2, o.w - 4, 5);
  ctx.globalAlpha = behind ? 0.55 : 1;
  const prevSmooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = !crispFor(s);
  ctx.drawImage(f.img, f.sx, f.sy, f.w, f.h, o.x, top, o.w, h);
  ctx.imageSmoothingEnabled = prevSmooth;
  ctx.globalAlpha = 1;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---------------------------------------------------------------- layout do lobby (Vila Canina compacta e viva)
export const HUB_W = 620, HUB_H = 620;
export const HUB_BUILDINGS = [
  { id: 'shop', art: 'shop', name: 'LOJA', x: 24, y: 14, w: 108 },
  { id: 'arsenal', art: 'arsenal', name: 'ARSENAL', x: 140, y: 14, w: 104 },
  { id: 'multiplayer', art: 'portal', name: 'PORTAL ONLINE', x: 254, y: 8, w: 112 },
  { id: 'kennel', art: 'kennel', name: 'CANIL', x: 376, y: 14, w: 104 },
  { id: 'upgrades', art: 'upgrades', name: 'ACADEMIA', x: 490, y: 14, w: 106 },
  { id: 'missions', art: 'quests', name: 'MISSÕES', x: 44, y: 254, w: 106 },
  { id: 'stats', art: 'stats', name: 'TROFÉUS', x: 164, y: 254, w: 106 },
  { id: 'events', art: 'events', name: 'EVENTOS', x: 350, y: 254, w: 106 },
  { id: 'customize', art: 'salon', name: 'SALÃO', x: 470, y: 254, w: 106 },
];

export function buildHubMap() {
  const obstacles = [];
  const lights = [];
  for (const b of HUB_BUILDINGS) {
    const f = frame('hub', b.art, 0);
    const h = f ? f.h * (b.w / f.w) : 92;
    b.h = h;
    // colisão só na parte de baixo (dá para passar "atrás" do telhado)
    const ch = Math.round(h * 0.44);
    obstacles.push({ t: 'rect', s: 'hubBuilding', art: b.art, x: b.x, y: b.y + h - ch, w: b.w, h: ch, tall: true, b });
    b.door = { x: b.x + b.w / 2, y: b.y + h + 10 };
    lights.push({ x: b.door.x, y: b.door.y - 8, r: 44, color: b.id === 'multiplayer' ? '#80e8ff' : '#ffd890' });
  }
  const cx = HUB_W / 2;
  // praça central de pedra + trilhas aconchegantes ligando todas as portas
  const zones = [
    { kind: 'path', x: 36, y: 106, w: HUB_W - 72, h: 24 },
    { kind: 'path', x: 46, y: 350, w: HUB_W - 92, h: 22 },
    { kind: 'path', x: cx - 20, y: 106, w: 40, h: 266 },
    { kind: 'path', x: 84, y: 184, w: HUB_W - 168, h: 24 },
    { kind: 'plaza', x: cx - 96, y: 138, w: 192, h: 112, v: 0 },
    // trilha para o Parquinho (futebol, pista de dança e pega-pega)
    { kind: 'path', x: cx - 20, y: 370, w: 40, h: 72 },
    { kind: 'path', x: 30, y: 420, w: HUB_W - 60, h: 20 },
  ];
  // árvores, arbustos, bancos e hidrante ao redor da praça
  const trees = [[18, 196], [602, 196], [18, 392], [602, 392], [262, 398], [358, 398], [18, 600], [602, 600], [160, 612], [460, 612]];
  for (const [x, y] of trees) obstacles.push({ t: 'circ', s: 'tree', x, y, r: 9, tall: true });
  for (const [x, y] of [[204, 152], [416, 152], [204, 238], [416, 238]]) obstacles.push({ t: 'circ', s: 'bush', x, y, r: 6, tall: false });
  for (const [x, y] of [[150, 146], [446, 146]]) obstacles.push({ t: 'rect', s: 'bench', x, y, w: 24, h: 8, tall: false });
  obstacles.push({ t: 'circ', s: 'hydrant', x: 242, y: 234, r: 5, tall: false });

  // brinquedos e tigelas espalhados pela grama/praça
  const decor = [];
  for (let i = 0; i < 42; i++) {
    const x = Math.round(24 + hash(i, 11) * (HUB_W - 48));
    const y = Math.round(115 + hash(i, 29) * (420 - 135));
    decor.push({ s: 'toy_bone', x, y, v: i % 4 });
  }

  lights.push({ x: cx, y: 194, r: 78, color: '#ffe070' });
  const map = { w: HUB_W, h: HUB_H, obstacles, zones, decor, spawns: [], playerSpawn: { x: cx, y: 218 }, lights };
  map.launchPad = { x: cx, y: 192, r: 25 };
  return map;
}

export function drawLaunchPad(ctx, pad, time) {
  const pulse = 0.5 + Math.sin(time * 4.2) * 0.5;
  // brilho suave no chão
  const g = ctx.createRadialGradient(pad.x, pad.y, 4, pad.x, pad.y, pad.r * 1.65);
  g.addColorStop(0, `rgba(255, 224, 110, ${0.32 + pulse * 0.2})`);
  g.addColorStop(1, 'rgba(255, 180, 40, 0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(pad.x, pad.y, pad.r * 1.65, pad.r * 1.05, 0, 0, Math.PI * 2); ctx.fill();

  // medalhão de pedra redondo (recorte limpo, sem o quadrado de fundo), achatado na perspectiva do anel
  const f = frame('hub', 'circle', 0);
  if (f) {
    const dw = pad.r * 2.25, dh = dw * 0.64;
    ctx.drawImage(f.img, f.sx, f.sy, f.w, f.h, pad.x - dw / 2, pad.y - dh / 2, dw, dh);
  }

  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.scale(1, 0.62);
  ctx.strokeStyle = `rgba(255, 215, 70, ${0.55 + pulse * 0.35})`;
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(0, 0, pad.r, 0, Math.PI * 2); ctx.stroke();

  // anel rúnico girando
  ctx.rotate(time * 1.1);
  ctx.setLineDash([5, 6]);
  ctx.strokeStyle = `rgba(130, 235, 255, ${0.45 + (1 - pulse) * 0.35})`;
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, 0, pad.r * 0.76, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

export { RES, has };
