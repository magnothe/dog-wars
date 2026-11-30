// Recorta as sprite sheets conforme tools/manifest.mjs e empacota em atlas PNG + JSON.
// Uso: node tools/build-atlas.mjs
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { loadRGB, keyBackground, components } from './sheetlib.mjs';
import { SHEETS } from './manifest.mjs';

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

// recorte com remoção do fundo amostrado nas bordas da região
function cropKeyed(img, b, noHue, opt = {}) {
  const [x0, y0, x1, y1] = b.map(Math.round);
  const w = x1 - x0, h = y1 - y0;
  const sub = { w, h, data: Buffer.alloc(w * h * 3) };
  for (let y = 0; y < h; y++) img.data.copy(sub.data, y * w * 3, ((y0 + y) * img.w + x0) * 3, ((y0 + y) * img.w + x1) * 3);
  const extra = [];
  const sample = (x, y) => { const o = (y * w + x) * 3; extra.push([sub.data[o], sub.data[o + 1], sub.data[o + 2], 34]); };
  const ns = opt.global ? 40 : 12;
  for (let i = 0; i < ns; i++) { const t = i / (ns - 1); sample(Math.round(t * (w - 1)), 0); sample(Math.round(t * (w - 1)), h - 1); sample(0, Math.round(t * (h - 1))); sample(w - 1, Math.round(t * (h - 1))); }
  if (opt.global) for (const e of extra) e[3] = 16;
  let fg = keyBackground(sub, { extra, hueKey: false, global: !!opt.global });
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
    const r = components(fg, w, h, 2, 10);
    if (r.comps.length) { const big = r.comps.reduce((a, c) => (c.area > a.area ? c : a)); fg = fg.map((v, i) => (r.lab[i] === big.id ? v : 0)); }
  }
  if (opt.global) { // fica só com o maior bloco
    const r = components(fg, w, h, 1, 10);
    if (r.comps.length) { const big = r.comps.reduce((a, c) => (c.area > a.area ? c : a)); fg = fg.map((v, i) => (r.lab[i] === big.id ? v : 0)); }
  }
  return trimFrame(sub, fg, null, 0);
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
  return { w, h, data: out };
}

function frameFromComp(img, fg, lab, c) {
  // componente só com seus pixels
  let x0 = c.x, y0 = c.y;
  const out = Buffer.alloc(c.w * c.h * 4);
  for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) {
    const i = (y0 + y) * img.w + x0 + x;
    if (!fg[i] || lab[i] !== c.id) continue;
    const di = (y * c.w + x) * 4;
    out[di] = img.data[i * 3]; out[di + 1] = img.data[i * 3 + 1]; out[di + 2] = img.data[i * 3 + 2]; out[di + 3] = 255;
  }
  return { w: c.w, h: c.h, data: out };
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
  const fg = keyBackground(img, { hueKey: !entry.noHue });
  const { comps, lab } = components(fg, img.w, img.h, 3, 30);
  for (const [anim, spec] of Object.entries(entry.anims)) {
    const out = [];
    for (const s of normSpecs(spec)) {
      if (s.tile) { const [a, c, d, e] = s.box; const k = s.inset ?? 4; out.push(cropRaw(img, [a + k, c + k, d - k, e - k])); continue; }
      if (s.crop) { let f = cropKeyed(img, s.box, entry.noHue, { global: s.global, open: s.open }); if (f && s.rot) f = await rotateFrame(f, s.rot); if (f) out.push(...splitFrame(f, s.split || 1)); continue; }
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
        out.push(cropRaw(img, [bb[0] + big.x, bb[1] + big.y, bb[0] + big.x + big.w, bb[1] + big.y + big.h])); continue;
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
        const f = frameFromComp(img, fg, lab, c);
        let n = s.split || 1;
        if (!s.split && sel.length >= 3 && c.w > med * 1.65) n = Math.round(c.w / med);
        out.push(...splitFrame(f, n));
      }
    }
    out.forEach((f, i) => frames.push({ key: `${entry.id}/${anim}/${i}`, f, kind: entry.kind, tile: !!normSpecs(spec)[0].tile }));
    report.push(`${entry.id}/${anim}: ${out.length}`);
  }
}

// escala e empacota (prateleiras)
const scaled = [];
for (const fr of frames) scaled.push({ ...fr, f: fr.tile || SCALE === 1 ? fr.f : await scaleFrame(fr.f, SCALE) });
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
for (let i = 0; i < pages.length; i++) {
  const p = pages[i];
  const hgt = Math.min(PAGE, p.used + PAD);
  const name = `atlas${i}.png`;
  await sharp(p.buf.subarray(0, PAGE * hgt * 4), { raw: { width: PAGE, height: hgt, channels: 4 } }).png({ compressionLevel: 9, palette: true, quality: 95, effort: 8, dither: 0.3 }).toFile(path.join(OUT_IMG, name));
  atlas.pages.push(`assets/${name}`);
}
atlas.kinds = Object.fromEntries(Object.values(SHEETS).map(e => [e.id, e.kind]));
fs.writeFileSync(OUT_JSON, JSON.stringify(atlas));
fs.writeFileSync('assets_src/atlas-report.txt', report.join('\n'));
console.log(`quadros: ${frames.length}, páginas: ${pages.length}`);
console.log(report.filter(r => /nada|: 0$/.test(r)).join('\n') || 'todas as animações encontradas');
