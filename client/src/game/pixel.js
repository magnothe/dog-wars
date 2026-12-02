// Utilitários de pixel art: buffer de pixels, formas, contorno automático, sombreamento e fonte bitmap.

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c;
}

const colorCache = new Map();
export function rgba(hex, a = 255) {
  const key = hex + a;
  let v = colorCache.get(key);
  if (v !== undefined) return v;
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  v = ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
  colorCache.set(key, v);
  return v;
}

export function shade(hex, amt) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  let r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  if (amt >= 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
  else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
  const t = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return '#' + t(r) + t(g) + t(b);
}

export function mix(a, b, t) {
  const pa = rgba(a), pb = rgba(b);
  const ch = (v, s) => (v >> s) & 255;
  const m = s => Math.round(ch(pa, s) * (1 - t) + ch(pb, s) * t).toString(16).padStart(2, '0');
  return '#' + m(0) + m(8) + m(16);
}

export class PB {
  constructor(w, h) { this.w = w; this.h = h; this.d = new Uint32Array(w * h); this.tag = new Uint8Array(w * h); }
  set(x, y, c, tag = 0) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.d[y * this.w + x] = typeof c === 'string' ? rgba(c) : c;
    if (tag) this.tag[y * this.w + x] = tag;
  }
  get(x, y) { if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0; return this.d[y * this.w + x]; }
  getTag(x, y) { if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0; return this.tag[y * this.w + x]; }
  has(x, y) { return (this.get(x, y) >>> 24) > 0; }
  rect(x, y, w, h, c, tag) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c, tag); }
  // elipse preenchida; fn(dx,dy) pode devolver uma cor diferente por pixel
  ellipse(cx, cy, rx, ry, c, tag, fn) {
    const x0 = Math.floor(cx - rx), x1 = Math.ceil(cx + rx), y0 = Math.floor(cy - ry), y1 = Math.ceil(cy + ry);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1) this.set(x, y, fn ? fn(dx, dy, x, y) || c : c, tag);
    }
  }
  line(x0, y0, x1, y1, c, tag) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, c, tag);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  tri(x0, y0, x1, y1, x2, y2, c, tag) {
    const minX = Math.floor(Math.min(x0, x1, x2)), maxX = Math.ceil(Math.max(x0, x1, x2));
    const minY = Math.floor(Math.min(y0, y1, y2)), maxY = Math.ceil(Math.max(y0, y1, y2));
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) / area;
      const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 >= -0.01 && w1 >= -0.01 && w2 >= -0.01) this.set(x, y, c, tag);
    }
  }
  // luz de cima, sombra embaixo (só pixels marcados com tag de "corpo")
  lighting(amtHi = 0.14, amtLo = -0.2, tags = null) {
    const out = this.d.slice();
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const i = y * this.w + x;
      const v = this.d[i];
      if ((v >>> 24) === 0) continue;
      if (tags && !tags.includes(this.tag[i])) continue;
      const up = !this.has(x, y - 1), dn = !this.has(x, y + 1);
      if (up) out[i] = adjust(v, amtHi);
      else if (dn) out[i] = adjust(v, amtLo);
    }
    this.d = out;
  }
  outline(c = '#160f1e') {
    const col = rgba(c);
    const out = this.d.slice();
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.has(x, y)) continue;
      if (this.has(x - 1, y) || this.has(x + 1, y) || this.has(x, y - 1) || this.has(x, y + 1)) out[y * this.w + x] = col;
    }
    this.d = out;
  }
  toCanvas() {
    const c = makeCanvas(this.w, this.h);
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(this.w, this.h);
    new Uint32Array(img.data.buffer).set(this.d);
    ctx.putImageData(img, 0, 0);
    return c;
  }
}

function adjust(v, amt) {
  let r = v & 255, g = (v >> 8) & 255, b = (v >> 16) & 255;
  const a = v >>> 24;
  if (amt >= 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
  else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
  return ((a << 24) | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r)) >>> 0;
}

// Desenha arte ASCII: rows = ['..kk..'], pal = { k: '#000' }
export function fromAscii(rows, pal, scale = 1) {
  const h = rows.length, w = Math.max(...rows.map(r => r.length));
  const c = makeCanvas(w * scale, h * scale);
  const ctx = c.getContext('2d');
  for (let y = 0; y < h; y++) for (let x = 0; x < rows[y].length; x++) {
    const ch = rows[y][x];
    if (ch === '.' || ch === ' ' || !pal[ch]) continue;
    ctx.fillStyle = pal[ch];
    ctx.fillRect(x * scale, y * scale, scale, scale);
  }
  return c;
}

// Silhueta branca de um sprite (para o "flash" de dano)
const whiteCache = new WeakMap();
export function whiteOf(canvas) {
  let w = whiteCache.get(canvas);
  if (w) return w;
  w = makeCanvas(canvas.width, canvas.height);
  const ctx = w.getContext('2d');
  ctx.drawImage(canvas, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w.width, w.height);
  whiteCache.set(canvas, w);
  return w;
}

export function tinted(canvas, color, alpha = 0.6) {
  const w = makeCanvas(canvas.width, canvas.height);
  const ctx = w.getContext('2d');
  ctx.drawImage(canvas, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w.width, w.height);
  return w;
}

// ------------------------------------------------------------ fonte bitmap 3x5
const GLYPHS = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
  Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111',
  9: '111101111001110', '!': '010010010000010', '?': '110001010000010', '.': '000000000000010', ',': '000000000010100',
  ':': '000010000010000', '-': '000000111000000', '+': '000010111010000', '/': '001001010100100', "'": '010010000000000',
  '%': '101001010100101', '(': '010100100100010', ')': '010001001001010', '*': '000101010101000', '★': '010111111010101', '♥': '000101111111010', '·': '000000010000000', '#': '101111101111101',
  '<': '001010100010001', '>': '100010001010100', '=': '000111000111000', '_': '000000000000111', '"': '101101000000000',
  ' ': '000000000000000', 'x': '000101010101000',
};
const ACCENT = { 'Á': 'A', 'À': 'A', 'Â': 'A', 'Ã': 'A', 'É': 'E', 'Ê': 'E', 'Í': 'I', 'Ó': 'O', 'Ô': 'O', 'Õ': 'O', 'Ú': 'U', 'Ç': 'C' };
const fontCache = new Map();

function glyphCanvas(ch, color) {
  const key = ch + color;
  let c = fontCache.get(key);
  if (c) return c;
  const g = GLYPHS[ch] || GLYPHS['?'];
  c = makeCanvas(3, 5);
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  for (let i = 0; i < 15; i++) if (g[i] === '1') ctx.fillRect(i % 3, (i / 3) | 0, 1, 1);
  fontCache.set(key, c);
  return c;
}

export function textWidth(str, scale = 1) { return Math.max(4, String(str).length * 3.8) * scale; }

// Desenha texto direto em coordenadas inteiras de tela (1:1 com os pixels da janela),
// evitando o borrado de esticar glifos 3x5 sob imageSmoothingEnabled e preservando acentos.
export function drawText(ctx, str, x, y, color = '#fff', scale = 1, outline = '#120a18', align = 'left') {
  const s = String(str ?? '');
  if (!s) return;
  const m = ctx.getTransform();
  const wy = y + 2.5 * scale;
  const sx = Math.round(m.a * x + m.c * wy + m.e);
  const sy = Math.round(m.b * x + m.d * wy + m.f);
  const eff = Math.max(0.5, Math.hypot(m.a, m.b) * scale);
  const fs = Math.max(13, Math.round(eff * 6.8));
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.font = `700 ${fs}px 'VT323', monospace`;
  ctx.textAlign = align === 'center' ? 'center' : align === 'right' ? 'right' : 'left';
  ctx.textBaseline = 'middle';
  if (outline) {
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.lineWidth = Math.max(3, Math.round(fs * 0.24));
    ctx.strokeStyle = outline;
    ctx.strokeText(s, sx, sy + 1);
    ctx.strokeText(s, sx, sy);
  }
  ctx.fillStyle = color;
  ctx.fillText(s, sx, sy);
  ctx.restore();
}

// Sprite de luz radial (reutilizado pela iluminação)
const lightCache = new Map();
export function lightSprite(color = '#ffffff', size = 64) {
  const key = color + size;
  let c = lightCache.get(key);
  if (c) return c;
  c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, color);
  g.addColorStop(0.45, color + 'aa');
  g.addColorStop(1, color + '00');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  lightCache.set(key, c);
  return c;
}

// Silhueta tingida de uma cor (cache por canvas + cor)
const tintCache = new WeakMap();
export function tintOf(src, color) {
  let m = tintCache.get(src);
  if (!m) { m = new Map(); tintCache.set(src, m); }
  let c = m.get(color);
  if (c) return c;
  c = makeCanvas(src.width, src.height);
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  m.set(color, c);
  return c;
}
