// Atlas de sprites gerado por tools/build-atlas.mjs a partir das sprite sheets do jogo.
import ATLAS from './atlas.json';
import { makeCanvas } from './pixel.js';

const pages = [];
let loaded = false;

// Versão das imagens do atlas para o cache do navegador (elas são servidas como "imutáveis" por 1 ano).
// Calculada sozinha: o build grava o hash das imagens em atlas.json ("ver"); sem ele, usa um hash das
// posições dos quadros. Assim, sempre que o atlas é refeito, quem já jogou baixa as imagens novas
// (antes era uma versão manual e, esquecendo de trocar, o jogo misturava imagem velha com posições novas).
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
const ATLAS_VER = ATLAS.ver || 'f' + hashStr(JSON.stringify(ATLAS.pages) + JSON.stringify(ATLAS.frames));

export function loadAtlas() {
  return Promise.all(ATLAS.pages.map((src, i) => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => { pages[i] = img; res(); };
    img.onerror = () => rej(new Error('Falha ao carregar ' + src));
    img.src = '/' + src + '?' + ATLAS_VER;
  }))).then(() => { loaded = true; });
}

export const atlasReady = () => loaded;

export function count(id, anim) { return (ATLAS.anims[id] && ATLAS.anims[id][anim]) || 0; }
export function has(id, anim) { return count(id, anim) > 0; }

const frameCache = new Map();
// Retorna { img, sx, sy, w, h } ou null
export function frame(id, anim, i = 0) {
  const n = count(id, anim);
  if (!n) return null;
  const key = `${id}/${anim}/${((i % n) + n) % n}`;
  let f = frameCache.get(key);
  if (f) return f;
  const d = ATLAS.frames[key];
  if (!d || !pages[d[0]]) return null;
  f = { img: pages[d[0]], sx: d[1], sy: d[2], w: d[3], h: d[4] };
  frameCache.set(key, f);
  return f;
}

// Quadro como canvas independente (para padrões de ladrilho e tingimento)
const canvasCache = new Map();
export function frameCanvas(id, anim, i = 0, tint = null, tintA = 0.45) {
  const key = `${id}/${anim}/${i}/${tint}/${tintA}`;
  let c = canvasCache.get(key);
  if (c) return c;
  const f = frame(id, anim, i);
  if (!f) return null;
  c = makeCanvas(f.w, f.h);
  const ctx = c.getContext('2d');
  ctx.drawImage(f.img, f.sx, f.sy, f.w, f.h, 0, 0, f.w, f.h);
  if (tint) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = tintA;
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, f.w, f.h);
  }
  canvasCache.set(key, c);
  return c;
}

// Data URL para a interface React (retratos, ícones de arma)
const urlCache = new Map();
export function frameURL(id, anim, i = 0, maxSize = 160) {
  const key = `${id}/${anim}/${i}/${maxSize}`;
  let u = urlCache.get(key);
  if (u !== undefined) return u;
  const f = frame(id, anim, i);
  if (!f) { urlCache.set(key, null); return null; }
  // reduz suave quando grande; quando pequeno, amplia em múltiplo inteiro sem suavização (pixel art nítida)
  const fit = maxSize / Math.max(f.w, f.h);
  const s = fit < 1 ? fit : Math.max(1, Math.floor(fit));
  const c = makeCanvas(Math.round(f.w * s), Math.round(f.h * s));
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = s < 1;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(f.img, f.sx, f.sy, f.w, f.h, 0, 0, c.width, c.height);
  u = c.toDataURL();
  urlCache.set(key, u);
  return u;
}
