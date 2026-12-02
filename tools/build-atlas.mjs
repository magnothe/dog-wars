// Recorta as sprite sheets conforme tools/manifest.mjs e empacota em atlas PNG + JSON.
// Uso: node tools/build-atlas.mjs
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { loadRGB, keyBackground, components, isBg } from './sheetlib.mjs';
import { SHEETS, DANCE_ANIMS } from './manifest.mjs';

const SRC = 'assets_src/sheets';
const OUT_IMG = 'client/public/assets';
const OUT_JSON = 'client/src/game/atlas.json';
const SCALE = 1;        // escala dos quadros no atlas (1 = nativa, sem reamostrar)
const PAGE = 2048;
const PAD = 2;
fs.mkdirSync(OUT_IMG, { recursive: true });

const isNumBox = a => Array.isArray(a) && a.length === 4 && a.every(n => typeof n === 'number');
function normSpecs(spec) {
  if (isNumBox(spec)) return [{ box: spec }];
  if (Array.isArray(spec)) return spec.flatMap(normSpecs);
  return [spec];
}
const boxesOf = s => (isNumBox(s.box) ? [s.box] : s.box);
const inBox = (b, x, y) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];

// recorte opaco
function cropRaw(img, b) {
  const [x0, y0, x1, y1] = b.map(Math.round);
  const w = x1 - x0, h = y1 - y0;
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const si = ((y0 + y) * img.w + x0 + x) * 3, di = (y * w + x) * 4;
    out[di] = img.data[si]; out[di + 1] = img.data[si + 1]; out[di + 2] = img.data[si + 2]; out[di + 3] = 255;
  }
  return { w, h, data: out };
}

// Retrato com fundo magenta (folhas novas): tudo que não é o bloco principal vira a cor `bg`
// e o retrato é completado até ficar quadrado (a interface desenha retratos sempre quadrados).
function portraitFill(pr, lab, subW, big, bg) {
  const c = [1, 3, 5].map(i => parseInt(bg.slice(i, i + 2), 16));
  for (let y = 0; y < pr.h; y++) for (let x = 0; x < pr.w; x++) {
    if (lab[(big.y + y) * subW + big.x + x] === big.id) continue;
    const di = (y * pr.w + x) * 4;
    pr.data[di] = c[0]; pr.data[di + 1] = c[1]; pr.data[di + 2] = c[2]; pr.data[di + 3] = 255;
  }
  if (pr.w === pr.h) return pr;
  const n = Math.max(pr.w, pr.h), ox = (n - pr.w) >> 1, oy = n - pr.h;
  const out = Buffer.alloc(n * n * 4);
  for (let i = 0; i < n * n; i++) { out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = 255; }
  for (let y = 0; y < pr.h; y++) pr.data.copy(out, ((oy + y) * n + ox) * 4, y * pr.w * 4, (y + 1) * pr.w * 4);
  return { w: n, h: n, data: out };
}

// recorte com remoção do fundo amostrado nas bordas da região
function cropKeyed(img, b, noHue, opt = {}) {
  const [x0, y0, x1, y1] = b.map(Math.round);
  const w = x1 - x0, h = y1 - y0;
  const sub = { w, h, data: Buffer.alloc(w * h * 3) };
  for (let y = 0; y < h; y++) img.data.copy(sub.data, y * w * 3, ((y0 + y) * img.w + x0) * 3, ((y0 + y) * img.w + x1) * 3);
  const extra = [];
  if (opt.weapon) {
    // agrupa pixels de toda a borda e usa apenas as cores de fundo dominantes,
    // protegendo o contorno escuro (pixel art) para nunca vazar para dentro da arma.
    const bins = new Map();
    let total = 0;
    const addBorder = (x, y) => {
      const o = (y * w + x) * 3, r = sub.data[o], g = sub.data[o + 1], bl = sub.data[o + 2];
      const k = `${(r / 20) | 0},${(g / 20) | 0},${(bl / 20) | 0}`;
      const cur = bins.get(k) || { n: 0, r: 0, g: 0, b: 0 };
      cur.n++; cur.r += r; cur.g += g; cur.b += bl;
      bins.set(k, cur); total++;
    };
    for (let x = 0; x < w; x++) { addBorder(x, 0); addBorder(x, h - 1); }
    for (let y = 1; y < h - 1; y++) { addBorder(0, y); addBorder(w - 1, y); }
    for (const c of bins.values()) {
      if (c.n < Math.max(4, total * 0.04)) continue;
      const mr = Math.round(c.r / c.n), mg = Math.round(c.g / c.n), mb = Math.round(c.b / c.n);
      const mx = Math.max(mr, mg, mb);
      if (mx < 30) continue; // ignora pedaços de contorno preto encostados na borda
      const minOut = mx > 180 ? 95 : 26; // protege pixels escuros da arma
      extra.push([mr, mg, mb, mx > 180 ? 44 : 33, minOut]);
    }
  } else {
    const sample = (x, y) => { const o = (y * w + x) * 3; extra.push([sub.data[o], sub.data[o + 1], sub.data[o + 2], 34]); };
    const ns = opt.global ? 40 : 12;
    for (let i = 0; i < ns; i++) { const t = i / (ns - 1); sample(Math.round(t * (w - 1)), 0); sample(Math.round(t * (w - 1)), h - 1); sample(0, Math.round(t * (h - 1))); sample(w - 1, Math.round(t * (h - 1))); }
    if (opt.global) for (const e of extra) e[3] = 16;
  }
  let fg = keyBackground(sub, { extra, hueKey: false, global: !!opt.global, strictMagenta: !!opt.weapon });
  if (opt.open) { // abertura morfológica: remove linhas finas de grade
    const er = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      let ok = 1; for (let dy = -1; dy <= 1 && ok; dy++) for (let dx = -1; dx <= 1; dx++) if (!fg[(y + dy) * w + x + dx]) { ok = 0; break; }
      er[y * w + x] = ok;
    }
    const op = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (!fg[y * w + x]) continue;
      let ok = 0; for (let dy = -1; dy <= 1 && !ok; dy++) for (let dx = -1; dx <= 1; dx++) if (er[(y + dy) * w + x + dx]) { ok = 1; break; }
      op[y * w + x] = ok;
    }
    fg = op;
  }
  if (!opt.keepAll && (opt.open || opt.global || opt.weapon)) { // fica só com o bloco principal da arma (remove restos de texto/grade)
    const r = components(fg, w, h, opt.weapon ? 3 : 2, 10);
    if (r.comps.length) { const big = r.comps.reduce((a, c) => (c.area > a.area ? c : a)); fg = fg.map((v, i) => (r.lab[i] === big.id ? v : 0)); }
  }
  if (opt.noTrim) {
    const out = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      if (!fg[i]) continue;
      out[i * 4] = sub.data[i * 3]; out[i * 4 + 1] = sub.data[i * 3 + 1]; out[i * 4 + 2] = sub.data[i * 3 + 2]; out[i * 4 + 3] = 255;
    }
    return { w, h, data: out, ox: 0, oy: 0 };
  }
  return trimFrame(sub, fg, null, 0);
}

// Prédios/salas do lobby (vistos de cima) desenhados sobre magenta + grade escura.
// mode 'room': o piso que ficou em magenta dentro da sala vira piso de verdade (cor do piso da sala) e a
//              grade vira rejunte -> sala sólida, sem buracos nem tracejados.
// mode 'cut' : fundo e grade ficam transparentes (objetos soltos: barraca, mural, portal, medalhão).
function cropRoom(img, b, mode = 'room', floorHex, keep = []) {
  const [x0, y0, x1, y1] = b.map(Math.round);
  const w = x1 - x0, h = y1 - y0, N = w * h;
  const C = new Uint8Array(N * 3);
  for (let y = 0; y < h; y++) img.data.copy(C, y * w * 3, ((y0 + y) * img.w + x0) * 3, ((y0 + y) * img.w + x1) * 3);
  // 0 = arte, 1 = magenta, 2 = linha da grade
  const cls = new Uint8Array(N);
  // áreas protegidas (arte rosa/roxa de propósito, ex.: cristal do portal): só o magenta puro sai
  const kept = new Uint8Array(N);
  for (const k of keep) for (let y = Math.max(0, k[1] - y0); y < Math.min(h, k[3] - y0); y++) for (let x = Math.max(0, k[0] - x0); x < Math.min(w, k[2] - x0); x++) kept[y * w + x] = 1;
  for (let i = 0; i < N; i++) {
    const r = C[i * 3], g = C[i * 3 + 1], bl = C[i * 3 + 2], mn = Math.min(r, bl);
    if (kept[i]) { if (r > 225 && bl > 225 && g < 25) cls[i] = 1; continue; }
    if (r > 150 && bl > 150 && g < 0.55 * mn) cls[i] = 1;
    else if (r > 35 && bl > 35 && g < 0.62 * mn) cls[i] = 2;
  }
  // franjas de 1px entre magenta e grade/arte (JPEG): pixel cercado de fundo nos dois lados vira fundo
  for (let pass = 0; pass < 2; pass++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (cls[i]) continue;
    const L = cls[i - 1], R = cls[i + 1], U = cls[i - w], D = cls[i + w];
    if ((L && R) || (U && D)) cls[i] = (L === 1 || R === 1 || U === 1 || D === 1) && !(L === 2 || R === 2 || U === 2 || D === 2) ? 1 : 2;
  }
  // objetos soltos: só é fundo o que se liga à borda do recorte (o roxo do vórtice do portal fica)
  if (mode === 'cut') {
    const seen = new Uint8Array(N), st = [];
    for (let x = 0; x < w; x++) { st.push(x, (h - 1) * w + x); }
    for (let y = 0; y < h; y++) { st.push(y * w, y * w + w - 1); }
    while (st.length) {
      const i = st.pop();
      if (seen[i] || !cls[i]) continue;
      seen[i] = 1;
      const x = i % w;
      if (x > 0) st.push(i - 1); if (x < w - 1) st.push(i + 1); if (i >= w) st.push(i - w); if (i + w < N) st.push(i + w);
    }
    for (let i = 0; i < N; i++) {
      if (!cls[i] || seen[i]) continue;
      const r = C[i * 3], g = C[i * 3 + 1], bl = C[i * 3 + 2];
      if (!(r > 215 && bl > 215 && g < 45)) cls[i] = 0; // magenta puro preso (entre correntes da placa) sai mesmo assim
    }
  }
  // franja/manchas rosadas (mistura do magenta com a arte) encostadas no fundo
  for (let pass = 0; pass < 40; pass++) {
    const add = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (cls[i] || kept[i]) continue;
      const r = C[i * 3], g = C[i * 3 + 1], bl = C[i * 3 + 2];
      if (r - g > 45 && bl - g > 40 && (cls[i - 1] || cls[i + 1] || cls[i - w] || cls[i + w])) add.push(i);
    }
    for (const i of add) cls[i] = 1;
    if (!add.length) break;
  }
  // pedacinhos soltos de arte (letras da legenda, ruído) somem
  const art = cls.map(v => (v ? 0 : 1));
  const cc = components(art, w, h, 0, 1);
  const areaOf = new Map(cc.comps.map(c => [c.id, c.area]));
  const bigA = Math.max(...cc.comps.map(c => c.area));
  for (let i = 0; i < N; i++) if (art[i] && (areaOf.get(cc.lab[i]) || 0) < Math.max(25, bigA * 0.004)) cls[i] = 1;
  // área da sala: colunas/linhas majoritariamente cobertas de arte
  let fx0 = 0, fx1 = -1, fy0 = 0, fy1 = -1;
  if (mode === 'room') {
    const colOk = x => { let n = 0; for (let y = 0; y < h; y++) if (!cls[y * w + x]) n++; return n / h > 0.42; };
    const rowOk = y => { let n = 0; for (let x = 0; x < w; x++) if (!cls[y * w + x]) n++; return n / w > 0.42; };
    fx0 = 0; while (fx0 < w && !colOk(fx0)) fx0++;
    fx1 = w - 1; while (fx1 > fx0 && !colOk(fx1)) fx1--;
    fy0 = 0; while (fy0 < h && !rowOk(fy0)) fy0++;
    fy1 = h - 1; while (fy1 > fy0 && !rowOk(fy1)) fy1--;
  }
  const inRoom = (x, y) => x >= fx0 && x <= fx1 && y >= fy0 && y <= fy1;
  // cor do piso: a mais comum na metade de baixo da sala (ignorando contornos escuros)
  let floor = null;
  if (mode === 'room') {
    if (floorHex) floor = [1, 3, 5].map(k => parseInt(floorHex.slice(k, k + 2), 16));
    else {
      const bins = new Map();
      for (let y = Math.round(fy0 + (fy1 - fy0) * 0.5); y <= fy1; y++) for (let x = fx0; x <= fx1; x++) {
        const i = y * w + x; if (cls[i]) continue;
        const r = C[i * 3], g = C[i * 3 + 1], bl = C[i * 3 + 2];
        if (r * 0.3 + g * 0.59 + bl * 0.11 < 55) continue;
        const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (bl >> 4);
        const e = bins.get(k) || [0, 0, 0, 0]; e[0]++; e[1] += r; e[2] += g; e[3] += bl; bins.set(k, e);
      }
      const best = [...bins.values()].sort((a, c) => c[0] - a[0])[0];
      floor = best ? [best[1] / best[0], best[2] / best[0], best[3] / best[0]].map(Math.round) : [110, 100, 96];
    }
  }
  const seam = floor && floor.map(v => Math.round(v * 0.7));
  const out = Buffer.alloc(N * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = i * 4;
    if (!cls[i]) { out[o] = C[i * 3]; out[o + 1] = C[i * 3 + 1]; out[o + 2] = C[i * 3 + 2]; out[o + 3] = 255; continue; }
    if (mode !== 'room' || !inRoom(x, y)) continue;
    const c = cls[i] === 2 ? seam : floor;
    out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
  }
  const f = trimRGBA({ w, h, data: out });
  f.noDespill = true;
  return f;
}

// Limpa caixas de texto de exemplo dentro de molduras de UI/cartas preservando toda a borda pixel art
function applyWipes(f, wipes) {
  if (!f || !wipes) return f;
  const { w, h, data } = f;
  for (const [rx0, ry0, rx1, ry1, hex] of wipes) {
    const x0 = Math.max(0, Math.round(rx0 * w)), x1 = Math.min(w, Math.round(rx1 * w));
    const y0 = Math.max(0, Math.round(ry0 * h)), y1 = Math.min(h, Math.round(ry1 * h));
    if (hex === 'clear') {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const di = (y * w + x) * 4;
        data[di] = 0; data[di + 1] = 0; data[di + 2] = 0; data[di + 3] = 0;
      }
    } else {
      const c = hex.replace('#', '');
      const r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const di = (y * w + x) * 4;
        data[di] = r; data[di + 1] = g; data[di + 2] = b; data[di + 3] = 255;
      }
    }
  }
  return f;
}

function trimFrame(img, mask, lab, id) {
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  const ok = i => (lab ? lab[i] === id && mask[i] : mask[i]);
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (ok(y * img.w + x)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y0 + y) * img.w + x0 + x;
    if (!ok(i)) continue;
    const di = (y * w + x) * 4;
    out[di] = img.data[i * 3]; out[di + 1] = img.data[i * 3 + 1]; out[di + 2] = img.data[i * 3 + 2]; out[di + 3] = 255;
  }
  return { w, h, data: out, ox: x0, oy: y0 };
}

// Fecha furos internos em armas (qualquer pixel transparente cercado pela silhueta recupera a cor original)
// Armas desenhadas sobre um painel com grade: remove (em toda a região) as cores dominantes da borda
// do painel — fundo e linhas da grade — e fica só com o maior bloco. Não repreenche buracos.
function stripPanel(f, img, box) {
  const [x0, y0, x1, y1] = box.map(Math.round);
  const bins = new Map();
  const add = (x, y) => {
    const o = (y * img.w + x) * 3, r = img.data[o], g = img.data[o + 1], b = img.data[o + 2];
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const e = bins.get(k) || { n: 0, r: 0, g: 0, b: 0 };
    e.n++; e.r += r; e.g += g; e.b += b; bins.set(k, e);
  };
  for (let x = x0; x < x1; x++) { add(x, y0); add(x, y1 - 1); add(x, y0 + 1); add(x, y1 - 2); }
  for (let y = y0; y < y1; y++) { add(x0, y); add(x1 - 1, y); add(x0 + 1, y); add(x1 - 2, y); }
  const total = [...bins.values()].reduce((a, e) => a + e.n, 0);
  const bg = [...bins.values()].filter(e => e.n / total > 0.06).map(e => [e.r / e.n, e.g / e.n, e.b / e.n]);
  const { w, h, data } = f;
  const ox = x0 + (f.ox || 0), oy = y0 + (f.oy || 0);
  const keep = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!data[i * 4 + 3]) continue;
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    const isPanel = bg.some(c => Math.max(Math.abs(r - c[0]), Math.abs(g - c[1]), Math.abs(b - c[2])) <= 8);
    if (!isPanel) keep[i] = 1;
  }
  void ox; void oy;
  // abertura 3x3: apaga fiapos de 1-2px (linhas da grade) sem comer a arma
  const er = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    let ok = 1;
    for (let dy = -1; dy <= 1 && ok; dy++) for (let dx = -1; dx <= 1; dx++) if (!keep[(y + dy) * w + x + dx]) { ok = 0; break; }
    er[y * w + x] = ok;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!keep[i]) continue;
    let near = 0;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && er[yy * w + xx]) { near = 1; break; } }
    keep[i] = near;
  }
  const r = components(keep, w, h, 1, 10);
  if (!r.comps.length) return f;
  const big = r.comps.reduce((a, c) => (c.area > a.area ? c : a));
  for (let i = 0; i < w * h; i++) if (!(keep[i] && r.lab[i] === big.id)) data[i * 4 + 3] = 0;
  return { w, h, data, ox: f.ox, oy: f.oy }; // sem aparar: preserva o deslocamento para fillWeaponHoles
}

function fillWeaponHoles(f, img, baseX, baseY) {
  if (!f) return f;
  const { w, h, data } = f;
  // fechamento de 1px na máscara opaca para impedir vazamento por falhas de 1px no contorno
  const solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (data[i * 4 + 3] > 0) solid[i] = 1;
  const closed = new Uint8Array(solid);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (solid[i]) continue;
    if ((solid[i - 1] && solid[i + 1]) || (solid[i - w] && solid[i + w])) closed[i] = 1;
  }
  const ext = new Uint8Array(w * h);
  const st = new Int32Array(w * h);
  let sp = 0;
  const push = i => { if (!ext[i] && !closed[i]) { ext[i] = 1; st[sp++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (sp) {
    const i = st[--sp], x = i % w, y = (i / w) | 0;
    if (x > 0) push(i - 1); if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w); if (y < h - 1) push(i + w);
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (ext[i] || data[i * 4 + 3] > 0) continue;
    const sx = Math.min(img.w - 1, Math.max(0, baseX + x)), sy = Math.min(img.h - 1, Math.max(0, baseY + y));
    const si = (sy * img.w + sx) * 3, di = i * 4;
    if (isBg(img.data[si], img.data[si + 1], img.data[si + 2], null, true)) continue;
    data[di] = img.data[si]; data[di + 1] = img.data[si + 1]; data[di + 2] = img.data[si + 2]; data[di + 3] = 255;
  }
  return f;
}

// Quadros colados na folha (ex.: bigodes/cauda encostando no vizinho): recorta a máscara global
// dentro da caixa e descarta os pedaços que encostam nas laterais (restos do quadro vizinho),
// mantendo o bloco principal e efeitos soltos dentro da caixa (fumaça, estrelinhas).
function clipFromMask(img, fg, box) {
  const [x0, y0, x1, y1] = box.map(Math.round);
  const w = x1 - x0, h = y1 - y0;
  const sub = { w, h, data: Buffer.alloc(w * h * 3) };
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    img.data.copy(sub.data, y * w * 3, ((y0 + y) * img.w + x0) * 3, ((y0 + y) * img.w + x1) * 3);
    for (let x = 0; x < w; x++) m[y * w + x] = fg[(y0 + y) * img.w + x0 + x];
  }
  const { comps, lab } = components(m, w, h, 1, 6);
  if (!comps.length) return null;
  const big = comps.reduce((a, c) => (c.area > a.area ? c : a));
  const keep = new Set(comps.filter(c => c === big || (c.x > 0 && c.x + c.w < w && c.area >= 12)).map(c => c.id));
  return trimFrame(sub, m.map((v, i) => (v && keep.has(lab[i]) ? 1 : 0)), null, 0);
}

function frameFromComp(img, fg, lab, c, fillSolid = false, fgClean = null) {
  // componente só com seus pixels (para armas, usa máscara sem hueKey para preservar roxo/rosa internos)
  let x0 = c.x, y0 = c.y;
  const out = Buffer.alloc(c.w * c.h * 4);
  const mask = fgClean || fg;
  for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) {
    const i = (y0 + y) * img.w + x0 + x;
    if (!mask[i]) continue;
    if (!fgClean && lab[i] !== c.id) continue;
    if (fgClean && lab[i] !== c.id) {
      // aceita pixels roxos internos adjacentes ao componente detectado
      let near = false;
      for (let dy = -3; dy <= 3 && !near; dy++) for (let dx = -3; dx <= 3 && !near; dx++) {
        const nx = x0 + x + dx, ny = y0 + y + dy;
        if (nx >= 0 && nx < img.w && ny >= 0 && ny < img.h && lab[ny * img.w + nx] === c.id) near = true;
      }
      if (!near) continue;
    }
    const di = (y * c.w + x) * 4;
    out[di] = img.data[i * 3]; out[di + 1] = img.data[i * 3 + 1]; out[di + 2] = img.data[i * 3 + 2]; out[di + 3] = 255;
  }
  const f = { w: c.w, h: c.h, data: out };
  return fillSolid ? fillWeaponHoles(f, img, x0, y0) : f;
}

function splitFrame(f, n) {
  if (n <= 1) return [f];
  // procura colunas com menos pixels perto dos cortes ideais
  const colCount = new Array(f.w).fill(0);
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) if (f.data[(y * f.w + x) * 4 + 3]) colCount[x]++;
  const cuts = [0];
  for (let k = 1; k < n; k++) {
    const ideal = Math.round(f.w * k / n), r = Math.round(f.w / n * 0.25);
    let best = ideal, bv = Infinity;
    for (let x = Math.max(1, ideal - r); x < Math.min(f.w - 1, ideal + r); x++) if (colCount[x] < bv) { bv = colCount[x]; best = x; }
    cuts.push(best);
  }
  cuts.push(f.w);
  const out = [];
  for (let k = 0; k < n; k++) {
    const a = cuts[k], b = cuts[k + 1], w = b - a;
    const d = Buffer.alloc(w * f.h * 4);
    for (let y = 0; y < f.h; y++) f.data.copy(d, y * w * 4, (y * f.w + a) * 4, (y * f.w + b) * 4);
    const t = trimRGBA({ w, h: f.h, data: d });
    if (t) out.push(t);
  }
  return out;
}

function trimRGBA(f) {
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) if (f.data[(y * f.w + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, d = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) f.data.copy(d, y * w * 4, ((y0 + y) * f.w + x0) * 4, ((y0 + y) * f.w + x0 + w) * 4);
  return { w, h, data: d };
}

async function rotateFrame(f, deg) {
  const { data, info } = await sharp(f.data, { raw: { width: f.w, height: f.h, channels: 4 } })
    .rotate(deg, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).raw().toBuffer({ resolveWithObject: true });
  for (let i = 3; i < data.length; i += 4) data[i] = data[i] < 110 ? 0 : 255;
  return trimRGBA({ w: info.width, h: info.height, data });
}

async function scaleFrame(f, s) {
  const w = Math.max(1, Math.round(f.w * s)), h = Math.max(1, Math.round(f.h * s));
  const data = await sharp(f.data, { raw: { width: f.w, height: f.h, channels: 4 } }).resize(w, h, { kernel: 'lanczos3' }).raw().toBuffer();
  // limpa semitransparência excessiva (bordas mais nítidas)
  for (let i = 3; i < data.length; i += 4) data[i] = data[i] < 70 ? 0 : data[i] > 200 ? 255 : data[i];
  return { w, h, data };
}

const frames = []; // { key, f }
const report = [];
for (const [num, entry] of Object.entries(SHEETS)) {
  const file = path.join(SRC, num + '.jpg');
  if (!fs.existsSync(file)) { console.warn('faltando', file); continue; }
  const img = await loadRGB(file);
  const isWep = entry.kind === 'weapon';
  const fg = keyBackground(img, entry.tightBg ? { hueKey: false, tight: true, global: true } : { hueKey: !entry.noHue });
  const fgWep = isWep && !entry.keepHue ? keyBackground(img, { hueKey: false, strictMagenta: !!entry.strictBg }) : null;
  const { comps, lab } = components(fg, img.w, img.h, 3, 30);
  for (const [anim, spec] of Object.entries(entry.anims)) {
    const out = [];
    const solidWep = isWep && !['proj', 'flame', 'explosion', 'explosion2', 'explosion3', 'fx', 'icon'].includes(anim);
    for (const s of normSpecs(spec)) {
      if (s.tile) { const [a, c, d, e] = s.box; const k = s.inset ?? 4; out.push(cropRaw(img, [a + k, c + k, d - k, e - k])); continue; }
      if (s.clip) { const f = clipFromMask(img, fg, s.box); if (f) out.push(f); continue; }
      if (s.crop) {
        if (s.room) { const f = cropRoom(img, s.box, s.room, s.floor, s.keep); if (f) out.push(f); continue; }
        let f = cropKeyed(img, s.box, entry.noHue, { global: s.global, open: s.open, weapon: solidWep || !!s.strictCrop, keepAll: s.keepAll, noTrim: s.noTrim });
        if (f && s.panel) {
          f = stripPanel(f, img, s.box);
          // armas cinza-escuro (quase da cor do painel): repõe o miolo cercado pela arma
          if (s.fill) f = fillWeaponHoles(f, img, Math.round(s.box[0]) + (f.ox || 0), Math.round(s.box[1]) + (f.oy || 0));
          f = trimRGBA(f);
        }
        else if (f && solidWep && !s.rot) f = fillWeaponHoles(f, img, Math.round(s.box[0]) + (f.ox || 0), Math.round(s.box[1]) + (f.oy || 0));
        if (f && s.rot) f = await rotateFrame(f, s.rot);
        if (f && s.wipe) f = applyWipes(f, s.wipe);
        if (f) out.push(...splitFrame(f, s.split || 1));
        continue;
      }
      const bx = boxesOf(s);
      let sel = comps.filter(c => bx.some(b => inBox(b, c.x + c.w / 2, c.y + c.h / 2)));
      if (!sel.length) { report.push(`${num}/${entry.id}/${anim}: nada encontrado`); continue; }
      if (s.one && anim.startsWith('portrait')) {
        const bb = bx[0];
        const sub = { w: bb[2] - bb[0], h: bb[3] - bb[1], data: Buffer.alloc((bb[2] - bb[0]) * (bb[3] - bb[1]) * 3) };
        for (let y = 0; y < sub.h; y++) img.data.copy(sub.data, y * sub.w * 3, ((bb[1] + y) * img.w + bb[0]) * 3, ((bb[1] + y) * img.w + bb[2]) * 3);
        const sfg = new Uint8Array(sub.w * sub.h);
        for (let y = 0; y < sub.h; y++) for (let x = 0; x < sub.w; x++) sfg[y * sub.w + x] = fg[(bb[1] + y) * img.w + bb[0] + x];
        const r = components(sfg, sub.w, sub.h, 0, 30);
        const big = r.comps.reduce((a, c) => (c.area > a.area ? c : a));
        // retratos são opacos: recorta o retângulo do bloco principal
        const pr = cropRaw(img, [bb[0] + big.x, bb[1] + big.y, bb[0] + big.x + big.w, bb[1] + big.y + big.h]);
        out.push(s.bg ? portraitFill(pr, r.lab, sub.w, big, s.bg) : pr); continue;
      }
      if (s.one) sel = [sel.reduce((a, b) => (b.area > a.area ? b : a))];
      else {
        const maxA = Math.max(...sel.map(c => c.area));
        sel = sel.filter(c => c.area >= maxA * 0.22);
        // ordena por linhas e depois x
        sel.sort((a, b) => (Math.abs((a.y + a.h / 2) - (b.y + b.h / 2)) > Math.min(a.h, b.h) * 0.5 ? (a.y - b.y) : (a.x - b.x)));
      }
      const ws = sel.map(c => c.w).sort((a, b) => a - b), med = ws[Math.floor(ws.length / 2)];
      for (const c of sel) {
        let f = frameFromComp(img, fg, lab, c, solidWep, solidWep ? fgWep : null);
        if (f && s.wipe) f = applyWipes(f, s.wipe);
        let n = s.split || 1;
        if (!s.split && sel.length >= 3 && c.w > med * 1.65) n = Math.round(c.w / med);
        out.push(...splitFrame(f, n));
      }
    }
    out.forEach((f, i) => frames.push({ key: `${entry.id}/${anim}/${i}`, f, kind: entry.kind, tile: !!normSpecs(spec)[0].tile }));
    report.push(`${entry.id}/${anim}: ${out.length}`);
  }
}

// ---------------------------------------------------------------- nitidez
// Personagens e armas são reduzidos para a resolução em que aparecem no jogo (calculada pelo tamanho
// no mundo), com filtro de alta qualidade + nitidez + borda sem semitransparência + contorno.
// No jogo eles são desenhados SEM suavização, então ficam nítidos (ver art.js / renderer.js).
const PX_PER_UNIT = 2;
const artSrc = fs.readFileSync('client/src/game/art.js', 'utf8');
const readTable = name => { const m = artSrc.match(new RegExp(`const ${name} = (\{[^;]*?\});`)); return m ? Function('return ' + m[1])() : {}; };
const DOG_H = readTable('DOG_H');
const WEAPON_LEN = readTable('WEAPON_LEN');
const { CATS, BOSSES } = await import('../shared/data/cats.js');
const catR = Object.fromEntries([...CATS, ...BOSSES].map(c => [c.id, c]));
const catWorldH = id => { const d = catR[id]; if (!d) return 0; const r = d.r; return d.attacks ? r * (id === 'tanque_felino' ? 2.3 : id === 'rainha' ? 2.9 : 2.7) : r * 2.7; };
const frameByKey = new Map(frames.map(fr => [fr.key, fr.f]));
const charFactor = {};
for (const [, e] of Object.entries(SHEETS)) {
  if (!['dog', 'cat', 'boss'].includes(e.kind)) continue;
  const ref = frameByKey.get(e.id + '/run/0') || frameByKey.get(e.id + '/idle/0');
  const wh = e.kind === 'dog' ? DOG_H[e.id] : catWorldH(e.id);
  if (ref && wh && !e.dance) charFactor[e.id] = Math.min(1, (wh * PX_PER_UNIT) / ref.h);
}
// Danças: o Gemini desenhou os cachorros maiores que nas folhas originais. Iguala a escala usando um quadro
// do cachorro em pé de lado (danceRef) contra a corrida original (+8%: em pé é um pouco mais alto que correndo).
const danceFactor = {};
for (const [, e] of Object.entries(SHEETS)) {
  if (!e.dance) continue;
  const [r, c] = e.danceRef;
  const ref = frameByKey.get(`${e.id}/${DANCE_ANIMS[r]}/${c}`), run = frameByKey.get(e.id + '/run/0');
  if (ref && run && charFactor[e.id]) {
    let k = Math.min(1, charFactor[e.id] * (run.h * 1.08) / ref.h);
    // nenhum quadro de dança passa de 1,6x a altura da corrida (cachorros em pé ficariam gigantes perto dos outros)
    let hmax = 0;
    for (const an of DANCE_ANIMS) for (let i = 0; frameByKey.has(`${e.id}/${an}/${i}`); i++) hmax = Math.max(hmax, frameByKey.get(`${e.id}/${an}/${i}`).h);
    if (hmax) k = Math.min(k, charFactor[e.id] * run.h * 1.6 / hmax);
    danceFactor[e.id] = k;
  } else report.push(`${e.id}: sem referência de escala para as danças`);
}
const UI_ANIMS = /^(portrait|icon)/;
const NO_SCALE_WEAPON_ANIMS = new Set(['proj', 'flame', 'explosion', 'explosion2', 'explosion3', 'fx', 'icon', 'evo']);
const weaponLenFor = (id, anim) => (anim.startsWith('r_') ? WEAPON_LEN.rocket_launcher : WEAPON_LEN[id]) || 15;

async function crispScale(f, factor, outline) {
  const w = Math.max(2, Math.round(f.w * factor)), h = Math.max(2, Math.round(f.h * factor));
  const { data } = await sharp(f.data, { raw: { width: f.w, height: f.h, channels: 4 } })
    .resize(w, h, { kernel: 'lanczos3' }).sharpen({ sigma: 0.55, m1: 0.6, m2: 1.4 }).raw().toBuffer({ resolveWithObject: true });
  for (let i = 3; i < data.length; i += 4) data[i] = data[i] < 128 ? 0 : 255;
  let out = { w, h, data };
  if (outline) out = addOutlineIfNeeded(out);
  return out;
}

// contorno de 1px só se a silhueta ainda não tiver borda escura (cachorros não têm; a maioria dos gatos tem)
function addOutlineIfNeeded(f) {
  const { w, h, data } = f;
  const op = (x, y) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 0;
  let edge = 0, dark = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!op(x, y) || (op(x - 1, y) && op(x + 1, y) && op(x, y - 1) && op(x, y + 1))) continue;
    edge++;
    const i = (y * w + x) * 4;
    if (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11 < 70) dark++;
  }
  if (!edge || dark / edge > 0.55) return f;
  const W = w + 2, H = h + 2, out = Buffer.alloc(W * H * 4);
  for (let y = 0; y < h; y++) data.copy(out, ((y + 1) * W + 1) * 4, y * w * 4, (y + 1) * w * 4);
  const o2 = (x, y) => x >= 0 && y >= 0 && x < W && y < H && out[(y * W + x) * 4 + 3] > 0;
  const add = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!o2(x, y) && (o2(x - 1, y) || o2(x + 1, y) || o2(x, y - 1) || o2(x, y + 1))) add.push(y * W + x);
  for (const i of add) { out[i * 4] = 22; out[i * 4 + 1] = 14; out[i * 4 + 2] = 30; out[i * 4 + 3] = 255; }
  return { w: W, h: H, data: out };
}

// Restos do fundo magenta da folha (sombras rosadas sob os pés, franjas nas placas).
// Não se aplica às folhas cuja arte é roxa/rosa de propósito (noHue).
const noHueIds = new Set(Object.values(SHEETS).filter(e => e.noHue).map(e => e.id));
function despill(f) {
  const { w, h, data } = f;
  let n = 0;
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (!data[o + 3]) continue;
    const r = data[o], g = data[o + 1], b = data[o + 2];
    if (r - g > 50 && b - g > 45 && Math.abs(r - b) < 90) { data[o + 3] = 0; n++; }
  }
  return n;
}

// escala e empacota (prateleiras)
const scaled = [];
const extra = [];
for (const fr of frames) {
  const [id, anim] = fr.key.split('/');
  let f = fr.f;
  if (!fr.tile && !f.noDespill && !noHueIds.has(id) && !UI_ANIMS.test(anim) && ['dog', 'cat', 'boss', 'tiles', 'weapon'].includes(fr.kind)) despill(f);
  if (!fr.tile && id === 'hub') {
    // prédios do lobby aparecem ~2x maiores que a arte original: amplia com filtro bom + realce forte
    // (bordas definidas) para o jogo desenhá-los perto de 1:1 em vez de esticar pixels borrados
    const { data } = await sharp(f.data, { raw: { width: f.w, height: f.h, channels: 4 } })
      .resize(f.w * 2, f.h * 2, { kernel: 'lanczos3' }).sharpen({ sigma: 1.0, m1: 1.0, m2: 3 }).raw().toBuffer({ resolveWithObject: true });
    for (let i = 3; i < data.length; i += 4) data[i] = data[i] < 128 ? 0 : 255;
    f = { w: f.w * 2, h: f.h * 2, data };
  } else if (!fr.tile && charFactor[id] && !UI_ANIMS.test(anim) && !anim.startsWith('fx_')) {
    f = await crispScale(f, anim.startsWith('dance_') ? (danceFactor[id] || charFactor[id]) : charFactor[id], true);
  } else if (!fr.tile && fr.kind === 'weapon' && !NO_SCALE_WEAPON_ANIMS.has(anim)) {
    // a versão em resolução cheia continua para a interface; o jogo usa a "g_" no tamanho da mão do cachorro
    const tw = Math.round(weaponLenFor(id, anim) * 2.6);
    if (f.w > tw) extra.push({ ...fr, key: `${id}/g_${anim}/${fr.key.split('/')[2]}`, f: await crispScale(f, tw / f.w, false) });
  }
  scaled.push({ ...fr, f });
}
scaled.push(...extra);
scaled.sort((a, b) => b.f.h - a.f.h);
const pages = [];
let page = null;
const newPage = () => { page = { buf: Buffer.alloc(PAGE * PAGE * 4), x: PAD, y: PAD, rowH: 0, used: 0 }; pages.push(page); };
newPage();
const atlas = { scale: SCALE, pages: [], frames: {}, anims: {} };
for (const fr of scaled) {
  const { w, h, data } = fr.f;
  if (page.x + w + PAD > PAGE) { page.x = PAD; page.y += page.rowH + PAD; page.rowH = 0; }
  if (page.y + h + PAD > PAGE) newPage();
  for (let y = 0; y < h; y++) data.copy(page.buf, ((page.y + y) * PAGE + page.x) * 4, y * w * 4, (y + 1) * w * 4);
  atlas.frames[fr.key] = [pages.length - 1, page.x, page.y, w, h];
  const [id, anim] = fr.key.split('/');
  atlas.anims[id] = atlas.anims[id] || {};
  atlas.anims[id][anim] = (atlas.anims[id][anim] || 0) + 1;
  page.x += w + PAD; page.rowH = Math.max(page.rowH, h); page.used = Math.max(page.used, page.y + page.rowH);
}
for (const old of fs.readdirSync(OUT_IMG)) if (/^atlas\d+\.(png|webp)$/.test(old)) fs.unlinkSync(path.join(OUT_IMG, old));
for (let i = 0; i < pages.length; i++) {
  const p = pages[i];
  const hgt = Math.min(PAGE, p.used + PAD);
  const name = `atlas${i}.webp`;
  await sharp(p.buf.subarray(0, PAGE * hgt * 4), { raw: { width: PAGE, height: hgt, channels: 4 } }).webp({ nearLossless: true, quality: 60, effort: 6 }).toFile(path.join(OUT_IMG, name));
  atlas.pages.push(`assets/${name}`);
}
atlas.kinds = Object.fromEntries(Object.values(SHEETS).map(e => [e.id, e.kind]));
// versão para o cache do navegador: muda sempre que alguma imagem do atlas muda (ver client/src/game/atlas.js)
{
  const h = crypto.createHash('sha1');
  for (const p of atlas.pages) h.update(fs.readFileSync(path.join('client/public', p)));
  h.update(JSON.stringify(atlas.frames));
  atlas.ver = h.digest('hex').slice(0, 10);
}
fs.writeFileSync(OUT_JSON, JSON.stringify(atlas));
fs.writeFileSync('assets_src/atlas-report.txt', report.join('\n'));
console.log(`quadros: ${frames.length}, páginas: ${pages.length}`);
console.log(report.filter(r => /nada|: 0$/.test(r)).join('\n') || 'todas as animações encontradas');
