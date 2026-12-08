import { makeRng } from './rng.js';
import { WORLD_W, WORLD_H } from '../data/maps.js';

export const CELL = 16;

// Gera o layout de uma arena. Obstáculos:
//   { t:'rect', x, y, w, h, s:sprite, tall }  { t:'circ', x, y, r, s:sprite, tall }
// Zonas (sem colisão): { kind, x, y, w, h, dx, dy } -> água, esteira, tóxico, lava, estrada
// Decoração: { s, x, y, v }
export function generateMap(layout, seed = 1) {
  const rng = makeRng(seed * 7919 + layout.length * 31);
  const m = {
    layout, w: WORLD_W, h: WORLD_H, obstacles: [], zones: [], decor: [], lights: [], spawns: [],
    playerSpawn: { x: WORLD_W / 2, y: WORLD_H / 2 }, roads: [],
  };
  const cx = WORLD_W / 2, cy = WORLD_H / 2;
  const clearR = 72; // área livre no centro

  const overlaps = (x, y, w, h, pad = 6) => {
    if (Math.abs(x + w / 2 - cx) < w / 2 + clearR && Math.abs(y + h / 2 - cy) < h / 2 + clearR) return true;
    if (x < 22 || y < 22 || x + w > WORLD_W - 22 || y + h > WORLD_H - 22) return true;
    for (const o of m.obstacles) {
      if (o.t === 'rect') {
        if (x < o.x + o.w + pad && x + w + pad > o.x && y < o.y + o.h + pad && y + h + pad > o.y) return true;
      } else {
        const nx = Math.max(x - pad, Math.min(o.x, x + w + pad)), ny = Math.max(y - pad, Math.min(o.y, y + h + pad));
        if ((nx - o.x) ** 2 + (ny - o.y) ** 2 < (o.r + pad) ** 2) return true;
      }
    }
    return false;
  };
  const inZone = (x, y, kinds, pad = 0) => m.zones.some(z => kinds.includes(z.kind) && x > z.x - pad && x < z.x + z.w + pad && y > z.y - pad && y < z.y + z.h + pad);
  const addRect = (x, y, w, h, s, tall = true, extra = {}) => { if (overlaps(x, y, w, h)) return false; m.obstacles.push({ t: 'rect', x, y, w, h, s, tall, ...extra }); return true; };
  const addCirc = (x, y, r, s, tall = true, extra = {}) => { if (overlaps(x - r, y - r, r * 2, r * 2, 4)) return false; m.obstacles.push({ t: 'circ', x, y, r, s, tall, ...extra }); return true; };
  const scatter = (n, fn, tries = 40) => { for (let i = 0; i < n; i++) for (let k = 0; k < tries; k++) if (fn()) break; };
  const decor = (n, kinds, avoid = []) => {
    for (let i = 0; i < n; i++) {
      const x = rng.range(10, WORLD_W - 10), y = rng.range(10, WORLD_H - 10);
      if (avoid.length && inZone(x, y, avoid, 4)) continue;
      m.decor.push({ s: rng.pick(kinds), x: Math.round(x), y: Math.round(y), v: rng.int(0, 3) });
    }
  };

  if (layout === 'park') {
    m.zones.push({ kind: 'path', x: 0, y: cy - 14, w: WORLD_W, h: 28 });
    m.zones.push({ kind: 'path', x: cx - 14, y: 0, w: 28, h: WORLD_H });
    const pond = { kind: 'water', x: rng.pick([80, 540]), y: rng.pick([65, 395]), w: 175, h: 110 };
    m.zones.push(pond);
    // brinquedos
    const px = pond.x < cx ? 545 : 95, py = pond.y < cy ? 405 : 80;
    addRect(px, py, 44, 18, 'slide');
    addRect(px + 74, py + 10, 40, 14, 'swing');
    addRect(px + 28, py + 54, 26, 26, 'sandbox', false);
    scatter(22, () => {
      const x = rng.range(36, WORLD_W - 36), y = rng.range(36, WORLD_H - 36);
      if (inZone(x, y, ['path', 'water'], 14)) return false;
      return addCirc(x, y, rng.pick([9, 10, 11]), rng.chance(0.25) ? 'pine' : 'tree');
    });
    scatter(7, () => {
      const x = rng.range(36, WORLD_W - 56), y = rng.range(36, WORLD_H - 36);
      if (!inZone(x, y, ['path'], 22) || inZone(x, y, ['path'], 0)) return false;
      return addRect(x, y, 22, 8, 'bench', false);
    });
    scatter(9, () => {
      const x = rng.range(36, WORLD_W - 36), y = rng.range(36, WORLD_H - 36);
      if (inZone(x, y, ['path', 'water'], 10)) return false;
      return addCirc(x, y, 6, 'bush', false);
    });
    addCirc(cx + 95, cy - 64, 5, 'hydrant', false);
    decor(160, ['flower', 'grass', 'grass', 'stone', 'flower2'], ['path', 'water']);
  } else if (layout === 'city') {
    const roadsY = [190, 395], roadsX = [265, 535];
    for (const y of roadsY) { m.zones.push({ kind: 'road', x: 0, y: y - 20, w: WORLD_W, h: 40, horiz: true }); m.roads.push({ horiz: true, y }); }
    for (const x of roadsX) { m.zones.push({ kind: 'road', x: x - 20, y: 0, w: 40, h: WORLD_H, horiz: false }); m.roads.push({ horiz: false, x }); }
    // quarteirões
    const xs = [0, ...roadsX, WORLD_W], ys = [0, ...roadsY, WORLD_H];
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
      const bx0 = xs[i] + (i ? 30 : 26), bx1 = xs[i + 1] - (i < xs.length - 2 ? 30 : 26);
      const by0 = ys[j] + (j ? 30 : 26), by1 = ys[j + 1] - (j < ys.length - 2 ? 30 : 26);
      let x = bx0;
      while (x < bx1 - 38) {
        const w = Math.min(rng.int(46, 78), bx1 - x);
        const h = rng.int(42, Math.max(44, Math.min(86, by1 - by0 - 40)));
        const y = rng.chance(0.5) ? by0 : by1 - h;
        if (w > 34) addRect(x, y, w, h, 'building', true, { v: rng.int(0, 4) });
        x += w + rng.int(24, 38); // becos
      }
    }
    scatter(12, () => {
      const x = rng.range(36, WORLD_W - 36), y = rng.range(36, WORLD_H - 36);
      if (inZone(x, y, ['road'], 6)) return false;
      return rng.chance(0.5) ? addRect(x, y, 10, 12, 'trash', false) : addCirc(x, y, 4, 'hydrant', false);
    });
    scatter(6, () => {
      const x = rng.range(36, WORLD_W - 36), y = rng.range(36, WORLD_H - 36);
      if (inZone(x, y, ['road'], 6)) return false;
      return addRect(x, y, 26, 14, 'car_parked', false, { v: rng.int(0, 3) });
    });
    decor(80, ['crack', 'manhole', 'paper', 'crack'], ['road']);
    for (let i = 0; i < 8; i++) m.lights.push({ x: rng.range(36, WORLD_W - 36), y: rng.range(36, WORLD_H - 36), r: 50, color: '#ffe0a0' });
  } else if (layout === 'factory') {
    const belts = [
      { kind: 'conveyor', x: 60, y: 110, w: 260, h: 24, dx: 1, dy: 0 },
      { kind: 'conveyor', x: 480, y: 446, w: 260, h: 24, dx: -1, dy: 0 },
      { kind: 'conveyor', x: 650, y: 85, w: 24, h: 210, dx: 0, dy: 1 },
      { kind: 'conveyor', x: 126, y: 285, w: 24, h: 210, dx: 0, dy: -1 },
    ];
    m.zones.push(...belts);
    scatter(6, () => {
      const x = rng.range(36, WORLD_W - 100), y = rng.range(36, WORLD_H - 84);
      if (inZone(x, y, ['conveyor'], 46)) return false;
      return addRect(x, y, rng.int(48, 72), rng.int(34, 50), 'machine', true, { v: rng.int(0, 2) });
    });
    scatter(12, () => {
      const x = rng.range(36, WORLD_W - 36), y = rng.range(36, WORLD_H - 36);
      if (inZone(x, y, ['conveyor'], 14)) return false;
      return addRect(x, y, 16, 16, 'crate', false);
    });
    scatter(6, () => {
      const x = rng.range(36, WORLD_W - 36), y = rng.range(36, WORLD_H - 36);
      if (inZone(x, y, ['conveyor'], 18)) return false;
      return addCirc(x, y, 12, 'kibble_pile', false);
    });
    scatter(5, () => addCirc(rng.range(50, WORLD_W - 50), rng.range(50, WORLD_H - 50), 8, 'barrel', false));
    decor(64, ['oil', 'bolt', 'kibble', 'grate'], ['conveyor']);
    for (let i = 0; i < 6; i++) m.lights.push({ x: 100 + i * 120, y: rng.pick([65, 515]), r: 65, color: '#ffd080' });
  } else if (layout === 'desert') {
    scatter(20, () => {
      const x = rng.range(36, WORLD_W - 36), y = rng.range(36, WORLD_H - 36);
      return addCirc(x, y, 7, 'cactus', true, { hurt: 6 });
    });
    scatter(10, () => addCirc(rng.range(36, WORLD_W - 36), rng.range(36, WORLD_H - 36), rng.pick([10, 13, 15]), 'rock'));
    scatter(2, () => addRect(rng.range(50, WORLD_W - 120), rng.range(50, WORLD_H - 90), 64, 40, 'ruin'));
    m.zones.push({ kind: 'quicksand', x: rng.pick([95, 585]), y: rng.pick([85, 415]), w: 110, h: 72 });
    decor(110, ['dune', 'skull', 'tumble', 'pebble', 'dune'], []);
  } else if (layout === 'lab') {
    scatter(8, () => {
      const x = rng.range(36, WORLD_W - 90), y = rng.range(36, WORLD_H - 56);
      return addRect(x, y, rng.int(42, 64), 22, 'labtable', true, { v: rng.int(0, 2) });
    });
    scatter(7, () => addCirc(rng.range(46, WORLD_W - 46), rng.range(46, WORLD_H - 46), 11, 'tank', true, { v: rng.int(0, 2) }));
    scatter(5, () => {
      const x = rng.range(36, WORLD_W - 90), y = rng.range(36, WORLD_H - 72);
      if (Math.hypot(x - cx, y - cy) < 96) return false;
      if (m.obstacles.some(o => Math.abs((o.x) - x) < 64 && Math.abs(o.y - y) < 54)) return false;
      m.zones.push({ kind: 'toxic', x, y, w: rng.int(46, 72), h: rng.int(32, 48) });
      return true;
    });
    decor(85, ['tile_crack', 'paper', 'vial', 'pipe'], ['toxic']);
    for (const o of m.obstacles) if (o.s === 'tank') m.lights.push({ x: o.x, y: o.y, r: 46, color: o.v ? '#80ffb0' : '#80c0ff' });
    for (const z of m.zones) m.lights.push({ x: z.x + z.w / 2, y: z.y + z.h / 2, r: 50, color: '#80ff80' });
  } else if (layout === 'castle') {
    // trono e pilares simétricos
    addRect(cx - 46, 30, 92, 36, 'throne', true);
    for (let i = 0; i < 3; i++) {
      for (const side of [-1, 1]) {
        const y = 120 + i * 145;
        addCirc(cx + side * 145, y, 12, 'pillar');
        addCirc(cx + side * 295, y + 42, 12, 'pillar');
      }
    }
    scatter(5, () => {
      const x = rng.range(36, WORLD_W - 120), y = rng.range(95, WORLD_H - 65);
      if (Math.hypot(x - cx, y - cy) < 120) return false;
      m.zones.push({ kind: 'lava', x, y, w: rng.int(52, 96), h: rng.int(15, 24) });
      return true;
    });
    m.zones.push({ kind: 'carpet', x: cx - 24, y: 66, w: 48, h: WORLD_H - 66 });
    scatter(7, () => addRect(rng.range(36, WORLD_W - 56), rng.range(95, WORLD_H - 46), 18, 14, 'statue', true));
    decor(72, ['bones_decor', 'crack', 'banner', 'tile_crack'], ['lava', 'carpet']);
    for (const o of m.obstacles) if (o.s === 'pillar') m.lights.push({ x: o.x, y: o.y - 10, r: 56, color: '#ffa040', torch: true });
    for (const z of m.zones) if (z.kind === 'lava') m.lights.push({ x: z.x + z.w / 2, y: z.y + z.h / 2, r: 56, color: '#ff6020' });
    m.lights.push({ x: cx, y: 54, r: 105, color: '#ff80c0' });
  }

  // pontos de surgimento nas bordas
  for (let x = 36; x < WORLD_W - 26; x += 60) { m.spawns.push({ x, y: 14 }); m.spawns.push({ x, y: WORLD_H - 14 }); }
  for (let y = 36; y < WORLD_H - 26; y += 60) { m.spawns.push({ x: 14, y }); m.spawns.push({ x: WORLD_W - 14, y }); }

  buildGrid(m);
  return m;
}

// Grade de colisão para o campo de fluxo (pathfinding dos gatos e NPCs)
export function buildGrid(m, pad = 5, extra = []) {
  const gw = Math.ceil(m.w / CELL), gh = Math.ceil(m.h / CELL);
  const grid = new Uint8Array(gw * gh);
  const obs = extra.length ? [...m.obstacles, ...extra] : m.obstacles;
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const px = gx * CELL + CELL / 2, py = gy * CELL + CELL / 2;
    if (px < pad || px > m.w - pad || py < pad || py > m.h - pad) { grid[gy * gw + gx] = 1; continue; }
    for (const o of obs) {
      if (o.t === 'rect') {
        if (px > o.x - pad && px < o.x + o.w + pad && py > o.y - pad && py < o.y + o.h + pad) { grid[gy * gw + gx] = 1; break; }
      } else if ((px - o.x) ** 2 + (py - o.y) ** 2 < (o.r + pad) ** 2) { grid[gy * gw + gx] = 1; break; }
    }
  }
  m.gw = gw; m.gh = gh; m.grid = grid;
}

// BFS multi-origem a partir dos jogadores; retorna distâncias por célula.
export function computeFlow(m, targets, out) {
  const { gw, gh, grid } = m;
  const n = gw * gh;
  const dist = out && out.length === n ? out : new Uint16Array(n);
  dist.fill(65535);
  const queue = new Int32Array(n);
  let qh = 0, qt = 0;
  for (const t of targets) {
    const gx = Math.max(0, Math.min(gw - 1, Math.floor(t.x / CELL))), gy = Math.max(0, Math.min(gh - 1, Math.floor(t.y / CELL)));
    const i = gy * gw + gx;
    if (dist[i] !== 0) { dist[i] = 0; queue[qt++] = i; }
  }
  while (qh < qt) {
    const i = queue[qh++];
    const x = i % gw, y = (i / gw) | 0, d = dist[i] + 1;
    if (x > 0) { const j = i - 1; if (!grid[j] && dist[j] > d) { dist[j] = d; queue[qt++] = j; } }
    if (x < gw - 1) { const j = i + 1; if (!grid[j] && dist[j] > d) { dist[j] = d; queue[qt++] = j; } }
    if (y > 0) { const j = i - gw; if (!grid[j] && dist[j] > d) { dist[j] = d; queue[qt++] = j; } }
    if (y < gh - 1) { const j = i + gw; if (!grid[j] && dist[j] > d) { dist[j] = d; queue[qt++] = j; } }
  }
  return dist;
}

// Direção de descida no campo de fluxo (inclui diagonais quando livres)
export function flowDir(m, dist, x, y) {
  const { gw, gh, grid } = m;
  const gx = Math.floor(x / CELL), gy = Math.floor(y / CELL);
  if (gx < 0 || gy < 0 || gx >= gw || gy >= gh) return null;
  const here = dist[gy * gw + gx];
  let best = here, bx = 0, by = 0;
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
    if (!ox && !oy) continue;
    const nx = gx + ox, ny = gy + oy;
    if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
    const j = ny * gw + nx;
    if (grid[j]) continue;
    if (ox && oy && (grid[gy * gw + nx] || grid[ny * gw + gx])) continue; // não corta quina
    const d = dist[j] + (ox && oy ? 0.4 : 0);
    if (d < best) { best = d; bx = ox; by = oy; }
  }
  if (best === here || best >= 65535) return null;
  const len = Math.hypot(bx, by);
  return { x: bx / len, y: by / len };
}

// Resolve colisão de um círculo contra os obstáculos e as bordas do mundo.
export function collideCircle(m, e, r) {
  let hit = false;
  for (let pass = 0; pass < 2; pass++) {
    for (const o of m.obstacles) {
      if (o.t === 'rect') {
        if (e.x + r < o.x || e.x - r > o.x + o.w || e.y + r < o.y || e.y - r > o.y + o.h) continue;
        const nx = Math.max(o.x, Math.min(e.x, o.x + o.w)), ny = Math.max(o.y, Math.min(e.y, o.y + o.h));
        let dx = e.x - nx, dy = e.y - ny;
        let d2 = dx * dx + dy * dy;
        if (d2 >= r * r) continue;
        if (d2 < 0.0001) { // centro dentro do retângulo: empurra pela menor saída
          const l = e.x - o.x, rr = o.x + o.w - e.x, t = e.y - o.y, b = o.y + o.h - e.y;
          const mn = Math.min(l, rr, t, b);
          if (mn === l) e.x = o.x - r; else if (mn === rr) e.x = o.x + o.w + r; else if (mn === t) e.y = o.y - r; else e.y = o.y + o.h + r;
        } else {
          const d = Math.sqrt(d2), push = r - d;
          e.x += dx / d * push; e.y += dy / d * push;
        }
        hit = true;
      } else {
        const dx = e.x - o.x, dy = e.y - o.y, rr = r + o.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2) || 0.01;
        e.x = o.x + dx / d * rr; e.y = o.y + dy / d * rr;
        hit = true;
        if (o.hurt) e._cactus = o.hurt;
      }
    }
  }
  if (e.x < r) e.x = r; if (e.y < r) e.y = r;
  if (e.x > m.w - r) e.x = m.w - r; if (e.y > m.h - r) e.y = m.h - r;
  return hit;
}

// Teste de linha de visão (projéteis contra obstáculos altos)
export function pointBlocked(m, x, y) {
  for (const o of m.obstacles) {
    if (!o.tall) continue;
    if (o.t === 'rect') { if (x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h) return true; }
    else if ((x - o.x) ** 2 + (y - o.y) ** 2 < o.r * o.r * 0.8) return true;
  }
  return false;
}

// Zonas do mapa são fixas: uma grade de 32 px guarda quais zonas tocam cada célula, assim cada gato
// testa só 0-1 zona em vez de todas (era ~27% do tempo de CPU do servidor com muitos gatos).
const ZCELL = 32;
function zoneGrid(m) {
  const g = m._zg;
  if (g && g.n === m.zones.length) return g;
  const cw = Math.ceil((m.w || 800) / ZCELL) + 1, ch = Math.ceil((m.h || 600) / ZCELL) + 1;
  const cells = new Array(cw * ch).fill(null);
  m.zones.forEach(z => {
    const x0 = Math.max(0, Math.floor(z.x / ZCELL)), x1 = Math.min(cw - 1, Math.floor((z.x + z.w) / ZCELL));
    const y0 = Math.max(0, Math.floor(z.y / ZCELL)), y1 = Math.min(ch - 1, Math.floor((z.y + z.h) / ZCELL));
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) (cells[gy * cw + gx] ||= []).push(z);
  });
  // mantém a ordem original das zonas (a primeira que contém o ponto vence, como antes)
  for (const c of cells) if (c) c.sort((a, b) => m.zones.indexOf(a) - m.zones.indexOf(b));
  Object.defineProperty(m, '_zg', { value: { n: m.zones.length, cw, ch, cells }, configurable: true, writable: true, enumerable: false });
  return m._zg;
}

export function zoneAt(m, x, y) {
  if (!m.zones.length) return null;
  const g = zoneGrid(m);
  const gx = Math.floor(x / ZCELL), gy = Math.floor(y / ZCELL);
  if (!(gx >= 0 && gy >= 0 && gx < g.cw && gy < g.ch)) {
    for (const z of m.zones) if (x > z.x && x < z.x + z.w && y > z.y && y < z.y + z.h) return z;
    return null;
  }
  const c = g.cells[gy * g.cw + gx];
  if (c) for (const z of c) if (x > z.x && x < z.x + z.w && y > z.y && y < z.y + z.h) return z;
  return null;
}
