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
  const clearR = 90; // área livre no centro

  const overlaps = (x, y, w, h, pad = 6) => {
    if (Math.abs(x + w / 2 - cx) < w / 2 + clearR && Math.abs(y + h / 2 - cy) < h / 2 + clearR) return true;
    if (x < 24 || y < 24 || x + w > WORLD_W - 24 || y + h > WORLD_H - 24) return true;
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
    const pond = { kind: 'water', x: rng.pick([110, 760]), y: rng.pick([90, 520]), w: 220, h: 140 };
    m.zones.push(pond);
    // brinquedos
    const px = pond.x < cx ? 760 : 140, py = pond.y < cy ? 560 : 110;
    addRect(px, py, 44, 18, 'slide');
    addRect(px + 80, py + 10, 40, 14, 'swing');
    addRect(px + 30, py + 60, 26, 26, 'sandbox', false);
    scatter(34, () => {
      const x = rng.range(40, WORLD_W - 40), y = rng.range(40, WORLD_H - 40);
      if (inZone(x, y, ['path', 'water'], 14)) return false;
      return addCirc(x, y, rng.pick([9, 10, 11]), rng.chance(0.25) ? 'pine' : 'tree');
    });
    scatter(10, () => {
      const x = rng.range(40, WORLD_W - 60), y = rng.range(40, WORLD_H - 40);
      if (!inZone(x, y, ['path'], 22) || inZone(x, y, ['path'], 0)) return false;
      return addRect(x, y, 22, 8, 'bench', false);
    });
    scatter(12, () => {
      const x = rng.range(40, WORLD_W - 40), y = rng.range(40, WORLD_H - 40);
      if (inZone(x, y, ['path', 'water'], 10)) return false;
      return addCirc(x, y, 6, 'bush', false);
    });
    addCirc(cx + 120, cy - 80, 5, 'hydrant', false);
    decor(260, ['flower', 'grass', 'grass', 'stone', 'flower2'], ['path', 'water']);
  } else if (layout === 'city') {
    const roadsY = [250, 560], roadsX = [360, 760];
    for (const y of roadsY) { m.zones.push({ kind: 'road', x: 0, y: y - 22, w: WORLD_W, h: 44, horiz: true }); m.roads.push({ horiz: true, y }); }
    for (const x of roadsX) { m.zones.push({ kind: 'road', x: x - 22, y: 0, w: 44, h: WORLD_H, horiz: false }); m.roads.push({ horiz: false, x }); }
    // quarteirões
    const xs = [0, ...roadsX, WORLD_W], ys = [0, ...roadsY, WORLD_H];
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
      const bx0 = xs[i] + (i ? 34 : 30), bx1 = xs[i + 1] - (i < xs.length - 2 ? 34 : 30);
      const by0 = ys[j] + (j ? 34 : 30), by1 = ys[j + 1] - (j < ys.length - 2 ? 34 : 30);
      let x = bx0;
      while (x < bx1 - 40) {
        const w = Math.min(rng.int(50, 90), bx1 - x);
        const h = rng.int(48, Math.max(50, Math.min(110, by1 - by0 - 50)));
        const y = rng.chance(0.5) ? by0 : by1 - h;
        if (w > 36) addRect(x, y, w, h, 'building', true, { v: rng.int(0, 4) });
        x += w + rng.int(26, 44); // becos
      }
    }
    scatter(18, () => {
      const x = rng.range(40, WORLD_W - 40), y = rng.range(40, WORLD_H - 40);
      if (inZone(x, y, ['road'], 6)) return false;
      return rng.chance(0.5) ? addRect(x, y, 10, 12, 'trash', false) : addCirc(x, y, 4, 'hydrant', false);
    });
    scatter(8, () => {
      const x = rng.range(40, WORLD_W - 40), y = rng.range(40, WORLD_H - 40);
      if (inZone(x, y, ['road'], 6)) return false;
      return addRect(x, y, 26, 14, 'car_parked', false, { v: rng.int(0, 3) });
    });
    decor(120, ['crack', 'manhole', 'paper', 'crack'], ['road']);
    for (const z of m.zones) if (z.kind === 'road') { /* faixas desenhadas no render */ }
    for (let i = 0; i < 10; i++) m.lights.push({ x: rng.range(40, WORLD_W - 40), y: rng.range(40, WORLD_H - 40), r: 50, color: '#ffe0a0' });
  } else if (layout === 'factory') {
    const belts = [
      { kind: 'conveyor', x: 80, y: 150, w: 380, h: 26, dx: 1, dy: 0 },
      { kind: 'conveyor', x: 660, y: 620, w: 380, h: 26, dx: -1, dy: 0 },
      { kind: 'conveyor', x: 900, y: 120, w: 26, h: 300, dx: 0, dy: 1 },
      { kind: 'conveyor', x: 190, y: 400, w: 26, h: 300, dx: 0, dy: -1 },
    ];
    m.zones.push(...belts);
    scatter(9, () => {
      const x = rng.range(40, WORLD_W - 120), y = rng.range(40, WORLD_H - 100);
      if (inZone(x, y, ['conveyor'], 60)) return false;
      return addRect(x, y, rng.int(50, 80), rng.int(36, 56), 'machine', true, { v: rng.int(0, 2) });
    });
    scatter(18, () => {
      const x = rng.range(40, WORLD_W - 40), y = rng.range(40, WORLD_H - 40);
      if (inZone(x, y, ['conveyor'], 14)) return false;
      return addRect(x, y, 16, 16, 'crate', false);
    });
    scatter(8, () => {
      const x = rng.range(40, WORLD_W - 40), y = rng.range(40, WORLD_H - 40);
      if (inZone(x, y, ['conveyor'], 18)) return false;
      return addCirc(x, y, 12, 'kibble_pile', false);
    });
    scatter(6, () => addCirc(rng.range(60, WORLD_W - 60), rng.range(60, WORLD_H - 60), 8, 'barrel', false));
    decor(90, ['oil', 'bolt', 'kibble', 'grate'], ['conveyor']);
    for (let i = 0; i < 8; i++) m.lights.push({ x: 140 + i * 120, y: rng.pick([80, 720]), r: 70, color: '#ffd080' });
  } else if (layout === 'desert') {
    scatter(30, () => {
      const x = rng.range(40, WORLD_W - 40), y = rng.range(40, WORLD_H - 40);
      return addCirc(x, y, 7, 'cactus', true, { hurt: 6 });
    });
    scatter(14, () => addCirc(rng.range(40, WORLD_W - 40), rng.range(40, WORLD_H - 40), rng.pick([10, 13, 16]), 'rock'));
    scatter(3, () => addRect(rng.range(60, WORLD_W - 140), rng.range(60, WORLD_H - 100), 70, 44, 'ruin'));
    m.zones.push({ kind: 'quicksand', x: rng.pick([140, 820]), y: rng.pick([120, 580]), w: 120, h: 80 });
    decor(160, ['dune', 'skull', 'tumble', 'pebble', 'dune'], []);
  } else if (layout === 'lab') {
    scatter(12, () => {
      const x = rng.range(40, WORLD_W - 100), y = rng.range(40, WORLD_H - 60);
      return addRect(x, y, rng.int(44, 70), 22, 'labtable', true, { v: rng.int(0, 2) });
    });
    scatter(10, () => addCirc(rng.range(50, WORLD_W - 50), rng.range(50, WORLD_H - 50), 11, 'tank', true, { v: rng.int(0, 2) }));
    scatter(7, () => {
      const x = rng.range(40, WORLD_W - 100), y = rng.range(40, WORLD_H - 80);
      if (Math.hypot(x - cx, y - cy) < 120) return false;
      if (m.obstacles.some(o => Math.abs((o.x) - x) < 70 && Math.abs(o.y - y) < 60)) return false;
      m.zones.push({ kind: 'toxic', x, y, w: rng.int(50, 80), h: rng.int(36, 56) });
      return true;
    });
    decor(120, ['tile_crack', 'paper', 'vial', 'pipe'], ['toxic']);
    for (const o of m.obstacles) if (o.s === 'tank') m.lights.push({ x: o.x, y: o.y, r: 46, color: o.v ? '#80ffb0' : '#80c0ff' });
    for (const z of m.zones) m.lights.push({ x: z.x + z.w / 2, y: z.y + z.h / 2, r: 50, color: '#80ff80' });
  } else if (layout === 'castle') {
    // trono e pilares simétricos
    addRect(cx - 50, 36, 100, 40, 'throne', true);
    for (let i = 0; i < 4; i++) {
      for (const side of [-1, 1]) {
        const x = cx + side * (180 + i * 0), y = 140 + i * 160;
        addCirc(cx + side * 200, y, 13, 'pillar');
        addCirc(cx + side * 420, y + 60, 13, 'pillar');
        void x;
      }
    }
    scatter(6, () => {
      const x = rng.range(40, WORLD_W - 140), y = rng.range(110, WORLD_H - 80);
      if (Math.hypot(x - cx, y - cy) < 160) return false;
      m.zones.push({ kind: 'lava', x, y, w: rng.int(60, 120), h: rng.int(16, 26) });
      return true;
    });
    m.zones.push({ kind: 'carpet', x: cx - 26, y: 76, w: 52, h: WORLD_H - 76 });
    scatter(10, () => addRect(rng.range(40, WORLD_W - 60), rng.range(110, WORLD_H - 50), 18, 14, 'statue', true));
    decor(100, ['bones_decor', 'crack', 'banner', 'tile_crack'], ['lava', 'carpet']);
    for (const o of m.obstacles) if (o.s === 'pillar') m.lights.push({ x: o.x, y: o.y - 10, r: 60, color: '#ffa040', torch: true });
    for (const z of m.zones) if (z.kind === 'lava') m.lights.push({ x: z.x + z.w / 2, y: z.y + z.h / 2, r: 60, color: '#ff6020' });
    m.lights.push({ x: cx, y: 60, r: 120, color: '#ff80c0' });
  }

  // pontos de surgimento nas bordas
  for (let x = 40; x < WORLD_W - 30; x += 70) { m.spawns.push({ x, y: 14 }); m.spawns.push({ x, y: WORLD_H - 14 }); }
  for (let y = 40; y < WORLD_H - 30; y += 70) { m.spawns.push({ x: 14, y }); m.spawns.push({ x: WORLD_W - 14, y }); }

  buildGrid(m);
  return m;
}

// Grade de colisão para o campo de fluxo (pathfinding dos gatos)
function buildGrid(m) {
  const gw = Math.ceil(m.w / CELL), gh = Math.ceil(m.h / CELL);
  const grid = new Uint8Array(gw * gh);
  const pad = 5;
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const px = gx * CELL + CELL / 2, py = gy * CELL + CELL / 2;
    for (const o of m.obstacles) {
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
  if (best === here || here === 65535) return null;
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

export function zoneAt(m, x, y) {
  for (const z of m.zones) if (x > z.x && x < z.x + z.w && y > z.y && y < z.y + z.h) return z;
  return null;
}
