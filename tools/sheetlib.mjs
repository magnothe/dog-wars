// Biblioteca de recorte de sprite sheets (fundo magenta -> transparente, detecção de quadros).
import sharp from 'sharp';

export async function loadRGB(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

// Pixel "magenta-ish" (fundo das folhas, células e linhas de grade)
export function isBg(r, g, b, extra, strictMagenta = false) {
  if (strictMagenta === 'tight') {
    // folhas cujo personagem é rosado (ex.: Sphynx): só magenta "puro" (r ≈ b, verde bem baixo) é fundo
    if (Math.abs(r - b) < 30 && r - g > 85 && b - g > 85) return true;
  } else if (strictMagenta) {
    if (r > 135 && b > 108 && r - g > 65 && b - g > 48 && b - r < 24) return true;
  } else {
    if (r - g > 55 && b - g > 35 && r > 110 && b > 85 && Math.abs(r - b) < 120) return true;
  }
  if (extra) {
    const mx = Math.max(r, g, b);
    for (const c of extra) {
      if (c[4] && mx < c[4]) continue; // protege contorno escuro da pixel art
      if (Math.abs(r - c[0]) + Math.abs(g - c[1]) + Math.abs(b - c[2]) < (c[3] || 40)) return true;
    }
  }
  return false;
}
function isFringe(r, g, b, strict) {
  if (strict === 'tight') return Math.abs(r - b) < 36 && r - g > 60 && b - g > 60;
  return strict ? (r > 120 && b > 95 && r - g > 45 && b - g > 30 && b - r < 28) : (r - g > 30 && b - g > 15 && r > 90);
}

// Retorna alpha mask (Uint8Array 0/1) com fundo removido por flood fill a partir das bordas.
export function keyBackground(img, opts = {}) {
  const { data, w, h } = img;
  const n = w * h;
  const bg = new Uint8Array(n);
  const st = new Int32Array(n);
  const strict = opts.tight ? 'tight' : !!opts.strictMagenta;
  let sp = 0;
  const tryPush = i => {
    if (bg[i]) return;
    const o = i * 3;
    if (isBg(data[o], data[o + 1], data[o + 2], opts.extra, strict)) { bg[i] = 1; st[sp++] = i; }
  };
  if (opts.global) {
    // remove todo pixel de fundo, mesmo cercado (para folhas com células)
    for (let i = 0; i < n; i++) { const o = i * 3; if (isBg(data[o], data[o + 1], data[o + 2], opts.extra, strict)) bg[i] = 1; }
  } else {
    for (let x = 0; x < w; x++) { tryPush(x); tryPush((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { tryPush(y * w); tryPush(y * w + w - 1); }
    while (sp) {
      const i = st[--sp], x = i % w, y = (i / w) | 0;
      if (x > 0) tryPush(i - 1); if (x < w - 1) tryPush(i + 1);
      if (y > 0) tryPush(i - w); if (y < h - 1) tryPush(i + w);
    }
  }
  // remove também áreas magenta fechadas (entre pernas, sombras magenta)
  if (opts.hueKey !== false) {
    const [h0, h1] = opts.hueRange || [282, 328];
    for (let i = 0; i < n; i++) {
      if (bg[i]) continue;
      const o = i * 3;
      const r = data[o] / 255, g = data[o + 1] / 255, b = data[o + 2] / 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
      if (mx < 0.33 || d / mx < 0.5) continue;
      let hh;
      if (mx === r) hh = 60 * (((g - b) / d) % 6); else if (mx === g) hh = 60 * ((b - r) / d + 2); else hh = 60 * ((r - g) / d + 4);
      if (hh < 0) hh += 360;
      if (hh >= h0 && hh <= h1) bg[i] = 1;
    }
  }
  // franja rosada do JPG nas bordas
  for (let pass = 0; pass < 2; pass++) {
    const kill = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (bg[i]) continue;
      if (!(bg[i - 1] || bg[i + 1] || bg[i - w] || bg[i + w])) continue;
      const o = i * 3;
      if (isFringe(data[o], data[o + 1], data[o + 2], strict)) kill.push(i);
    }
    for (const i of kill) bg[i] = 1;
  }
  const fg = new Uint8Array(n);
  for (let i = 0; i < n; i++) fg[i] = bg[i] ? 0 : 1;
  return fg;
}

// Componentes conectados com tolerância de distância (gap) — junta efeitos soltos ao corpo.
export function components(fg, w, h, gap = 3, minArea = 60) {
  const n = w * h;
  // dilatação separável
  let dil = fg;
  if (gap > 0) {
    const tmp = new Uint8Array(n);
    for (let y = 0; y < h; y++) {
      let last = -1e9;
      for (let x = 0; x < w; x++) { if (fg[y * w + x]) last = x; if (x - last <= gap) tmp[y * w + x] = 1; }
      last = 1e9;
      for (let x = w - 1; x >= 0; x--) { if (fg[y * w + x]) last = x; if (last - x <= gap) tmp[y * w + x] = 1; }
    }
    dil = new Uint8Array(n);
    for (let x = 0; x < w; x++) {
      let last = -1e9;
      for (let y = 0; y < h; y++) { if (tmp[y * w + x]) last = y; if (y - last <= gap) dil[y * w + x] = 1; }
      last = 1e9;
      for (let y = h - 1; y >= 0; y--) { if (tmp[y * w + x]) last = y; if (last - y <= gap) dil[y * w + x] = 1; }
    }
  }
  const lab = new Int32Array(n);
  const st = new Int32Array(n);
  const comps = [];
  let next = 1;
  for (let i = 0; i < n; i++) {
    if (!dil[i] || lab[i]) continue;
    let sp = 0; st[sp++] = i; lab[i] = next;
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, area = 0;
    while (sp) {
      const j = st[--sp], x = j % w, y = (j / w) | 0;
      if (fg[j]) { area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const nb = [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1];
      for (const k of nb) if (k >= 0 && dil[k] && !lab[k]) { lab[k] = next; st[sp++] = k; }
    }
    if (area >= minArea) comps.push({ id: next, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, area });
    next++;
  }
  return { comps, lab };
}

// Agrupa componentes em linhas (por sobreposição vertical)
export function rows(comps) {
  const sorted = [...comps].sort((a, b) => (a.y + a.h / 2) - (b.y + b.h / 2));
  const out = [];
  for (const c of sorted) {
    const cy = c.y + c.h / 2;
    let row = out.find(r => cy > r.y0 && cy < r.y1);
    if (!row) { row = { y0: c.y, y1: c.y + c.h, items: [] }; out.push(row); }
    row.items.push(c);
    row.y0 = Math.min(row.y0, c.y + c.h * 0.25); row.y1 = Math.max(row.y1, c.y + c.h * 0.75);
  }
  for (const r of out) r.items.sort((a, b) => a.x - b.x);
  return out;
}
