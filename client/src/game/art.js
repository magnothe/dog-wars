// Ligação entre as entidades do jogo e a arte do atlas: tamanhos no mundo, animações e substitutos.
import { has, count, frame, frameCanvas } from './atlas.js';
import { makeCanvas } from './pixel.js';
import { enemyDef } from '../../../shared/data/cats.js';
import { DOG_MAP } from '../../../shared/data/dogs.js';
import { RARITY_ORDER } from '../../../shared/data/rarity.js';

// Altura no mundo (unidades) de cada cachorro em pé
const DOG_H = {
  dachshund: 15, chihuahua: 14, golden: 19, poodle: 17, border_collie: 18, bulldog: 17, husky: 19, german_shepherd: 20, rottweiler: 20, saint_bernard: 22,
  beagle: 16, pug: 15, corgi: 15, dalmatian: 19, greyhound: 19, doberman: 20, akita: 19, pomeranian: 14, shiba: 17, caramelo: 18,
};

// Gatos sem folha própria usam a arte de outra raça, tingida
const CAT_SUB = {
  tricolor: { id: 'branco', tint: '#e08a30', a: 0.25 },
  robo: { id: 'azul_russo', tint: '#b0c8e0', a: 0.45 },
  gatinho: { id: 'laranja', scale: 0.62 },
  clone: { id: 'preto', tint: '#a040ff', a: 0.35 },
  guarda: { id: 'angora', tint: '#ffd0f0', a: 0.2, scale: 1.25 },
  persa_gordo: { id: 'persa', scale: 1 },
  siames_sombra: { id: 'siames', tint: '#301040', a: 0.5 },
};

export function catArt(type) {
  const sub = CAT_SUB[type];
  return sub ? { id: sub.id, tint: sub.tint || null, a: sub.a || 0, scale: sub.scale || 1 } : { id: type, tint: null, a: 0, scale: 1 };
}

const scaleCache = new Map();
// escala (unidades de mundo por pixel do atlas) para um personagem
export function charScale(id, kind, worldH) {
  const key = id + ':' + worldH;
  let s = scaleCache.get(key);
  if (s) return s;
  const f = frame(id, has(id, 'run') ? 'run' : 'idle', 0);
  s = f ? worldH / f.h : 0.25;
  scaleCache.set(key, s);
  return s;
}

export function dogWorldH(dogId) { return DOG_H[dogId] || 17; }
export function dogHasArt(dogId) { return has(dogId, 'run'); }

export function catWorldH(type) {
  const def = enemyDef(type);
  const r = def ? def.r : 6;
  if (def && def.attacks) return r * (type === 'tanque_felino' ? 2.3 : type === 'rainha' ? 2.9 : 2.7);
  return r * 2.7;
}

// Alinhamento ao pixel da tela (evita sprites "borrados" quando se movem em posições fracionadas)
let SNAP = 0;
export function setSnap(z) { SNAP = z; }
// Sprites ampliados (>= 1.4 px de tela por px do atlas) são desenhados sem suavização = pixel art nítida;
// reduzidos continuam suaves (evita serrilhado).
export const CRISP_MIN = 1.4;
export function crispFor(scale) { return scale * (SNAP || 1) >= CRISP_MIN; }
const snap = v => (SNAP ? Math.round(v * SNAP) / SNAP : v);

// Desenha um quadro do atlas (ou canvas) ancorado na base, centro horizontal.
export function drawFrame(ctx, f, x, y, scale, flip = false, alpha = 1, ay = 1) {
  if (!f) return;
  const w = snap(f.w * scale), h = snap(f.h * scale);
  x = snap(x); y = snap(y);
  const prevSmooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = !crispFor(scale);
  if (alpha !== 1) ctx.globalAlpha = alpha;
  if (flip) {
    ctx.save(); ctx.translate(x, y); ctx.scale(-1, 1);
    ctx.drawImage(f.img || f, f.sx || 0, f.sy || 0, f.w, f.h, -w / 2, -h * ay, w, h);
    ctx.restore();
  } else ctx.drawImage(f.img || f, f.sx || 0, f.sy || 0, f.w, f.h, x - w / 2, y - h * ay, w, h);
  if (alpha !== 1) ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = prevSmooth;
}

// Quadro de gato (com substituto tingido quando preciso)
export function catFrame(type, anim, i) {
  const a = catArt(type);
  let an = anim;
  if (!has(a.id, an)) an = has(a.id, 'run') ? 'run' : 'idle';
  const n = count(a.id, an);
  const idx = ((i % n) + n) % n;
  if (a.tint) {
    const c = frameCanvas(a.id, an, idx, a.tint, a.a);
    return c ? { img: c, sx: 0, sy: 0, w: c.width, h: c.height } : null;
  }
  return frame(a.id, an, idx);
}

// ---------------------------------------------------------------- skins de cachorro
const hexRgb = h => {
  const s = (h || '#888888').replace('#', '');
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
};
const dogSkinCache = new Map();
export function dogFrame(dogId, anim, fi = 0, skinIdx = 0) {
  const n = count(dogId, anim);
  if (!n) return null;
  const idx = ((fi % n) + n) % n;
  const base = frame(dogId, anim, idx);
  if (!base || !skinIdx) return base;
  const d = DOG_MAP[dogId];
  const s1 = d && d.skins && d.skins[skinIdx];
  if (!s1) return base;
  const key = `${dogId}/${anim}/${idx}/${skinIdx}`;
  let cached = dogSkinCache.get(key);
  if (cached) return cached;
  const c = makeCanvas(base.w, base.h);
  const ctx = c.getContext('2d');
  ctx.drawImage(base.img, base.sx, base.sy, base.w, base.h, 0, 0, base.w, base.h);
  const im = ctx.getImageData(0, 0, base.w, base.h);
  const px = im.data;
  const s0 = d.skins[0] || s1;
  const [f0r, f0g, f0b] = hexRgb(s0.fur);
  const baseLum = Math.max(0.18, Math.min(0.82, (0.299 * f0r + 0.587 * f0g + 0.114 * f0b) / 255));
  const cDark = hexRgb(s1.fur2 || s1.fur);
  const cMid = hexRgb(s1.fur);
  const cHi = hexRgb(s1.belly || s1.fur);
  const merle = s1.pattern === 'merle';
  const tan = s1.pattern === 'tan';
  for (let y = 0; y < base.h; y++) {
    for (let x = 0; x < base.w; x++) {
      const i = (y * base.w + x) * 4;
      if (px[i + 3] < 20) continue;
      const r = px[i], g = px[i + 1], b = px[i + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      // preserva contorno preto, pupilas e focinho escuro
      if (mx < 44) continue;
      // preserva brilho branco puro do olho
      if (mn > 244 && x > base.w * 0.55 && y < base.h * 0.45) continue;
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const rel = Math.max(0, Math.min(1, 0.5 + (lum - baseLum) * 1.35));
      let tr, tg, tb;
      if (tan && (y > base.h * 0.62 || (x > base.w * 0.62 && y > base.h * 0.36 && rel > 0.48))) {
        tr = cHi[0]; tg = cHi[1]; tb = cHi[2];
      } else if (merle && ((((x >> 2) * 73) ^ ((y >> 2) * 151)) & 7) < 2) {
        tr = cDark[0]; tg = cDark[1]; tb = cDark[2];
      } else if (rel < 0.5) {
        const k = rel / 0.5;
        tr = cDark[0] + (cMid[0] - cDark[0]) * k;
        tg = cDark[1] + (cMid[1] - cDark[1]) * k;
        tb = cDark[2] + (cMid[2] - cDark[2]) * k;
      } else {
        const k = (rel - 0.5) / 0.5;
        tr = cMid[0] + (cHi[0] - cMid[0]) * k;
        tg = cMid[1] + (cHi[1] - cMid[1]) * k;
        tb = cMid[2] + (cHi[2] - cMid[2]) * k;
      }
      const shade = 0.65 + lum * 0.55;
      px[i] = Math.max(0, Math.min(255, Math.round(tr * shade * 0.82 + r * 0.18)));
      px[i + 1] = Math.max(0, Math.min(255, Math.round(tg * shade * 0.82 + g * 0.18)));
      px[i + 2] = Math.max(0, Math.min(255, Math.round(tb * shade * 0.82 + b * 0.18)));
      px[i + 3] = 255;
    }
  }
  ctx.putImageData(im, 0, 0);
  cached = { img: c, sx: 0, sy: 0, w: c.width, h: c.height };
  dogSkinCache.set(key, cached);
  return cached;
}

// ---------------------------------------------------------------- armas
const WEAPON_LEN = {
  pistol: 11, dual_pistols: 12, revolver: 13, smg: 13, shotgun: 19, ak47: 21, assault_rifle: 20, sniper: 25, minigun: 20,
  flamethrower: 17, rocket_launcher: 22, sausage_launcher: 15, banana_gun: 15, ball_gun: 15, tennis_launcher: 16, bone_boomerang: 11,
  kibble_cannon: 15, hotdog_bazooka: 19, bubble_gun: 14, frisbee: 16, cheese_cannon: 18, fart_launcher: 18, duck_cannon: 16,
  sonic_bark: 16, rainbow_staff: 17,
};
// armas sem folha própria usam outra arte com variante especial
const WEAPON_SUB = { rocket_launcher: { id: 'flamethrower', prefix: 'r_' }, sonic_bark: { id: 'sausage_launcher', fixed: 'mitica' }, rainbow_staff: { id: 'ball_gun', fixed: 'mitica' } };

// variante de raridade conforme o nível no Arsenal (1..5) e evolução
export function weaponVariant(level = 1, evolved = false) {
  if (evolved) return 'mitica';
  return RARITY_ORDER[Math.max(0, Math.min(4, (level | 0) - 1))];
}

// Pré-processa o sprite da arma em canvas 100% opaco com contorno escuro nítido (evita aspecto transparente ao reduzir/rotacionar)
const weaponSpriteCache = new Map();
export function weaponFrame(wid, level = 1, evolved = false) {
  const sub = WEAPON_SUB[wid];
  let id = wid, v = weaponVariant(level, evolved);
  if (sub) { id = sub.id; if (sub.fixed) v = sub.fixed; if (sub.prefix) v = sub.prefix + v; }
  const isBananaEvo = wid === 'banana_gun' && evolved && has('banana_gun', 'evo');
  const cacheKey = isBananaEvo ? 'banana_gun:evo' : `${id}:${v}`;
  let out = weaponSpriteCache.get(cacheKey);
  if (out) return out;
  // "g_" = versão já reduzida para o tamanho da mão do cachorro (tools/build-atlas.mjs); a cheia fica para a interface
  const rf = isBananaEvo ? frame('banana_gun', 'evo', 0)
    : (frame(id, 'g_' + v, 0) || frame(id, v, 0) || frame(id, 'g_' + (sub && sub.prefix ? sub.prefix + 'comum' : 'comum'), 0) || frame(id, sub && sub.prefix ? sub.prefix + 'comum' : 'comum', 0));
  if (!rf) return null;
  const targetW = Math.min(rf.w, Math.max(48, Math.round((WEAPON_LEN[wid] || 15) * 4.2)));
  const s = targetW / rf.w;
  const w = Math.max(4, Math.round(rf.w * s)) + 2, h = Math.max(4, Math.round(rf.h * s)) + 2;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(rf.img, rf.sx, rf.sy, rf.w, rf.h, 1, 1, w - 2, h - 2);
  const im = ctx.getImageData(0, 0, w, h);
  const d = im.data;
  const solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = d[i * 4 + 3];
    if (a >= 75) {
      // desfaz pré-multiplicação de borda e força alfa 100% opaco
      if (a < 255) {
        const k = 255 / a;
        d[i * 4] = Math.min(255, Math.round(d[i * 4] * k));
        d[i * 4 + 1] = Math.min(255, Math.round(d[i * 4 + 1] * k));
        d[i * 4 + 2] = Math.min(255, Math.round(d[i * 4 + 2] * k));
      }
      d[i * 4 + 3] = 255;
      solid[i] = 1;
    } else {
      d[i * 4 + 3] = 0;
    }
  }
  // contorno escuro de 1px ao redor da silhueta para destacar sobre grama/areia
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (solid[i]) continue;
      if ((x > 0 && solid[i - 1]) || (x < w - 1 && solid[i + 1]) || (y > 0 && solid[i - w]) || (y < h - 1 && solid[i + w])) {
        d[i * 4] = 18; d[i * 4 + 1] = 10; d[i * 4 + 2] = 24; d[i * 4 + 3] = 255;
      }
    }
  }
  ctx.putImageData(im, 0, 0);
  out = { img: c, sx: 0, sy: 0, w, h };
  weaponSpriteCache.set(cacheKey, out);
  return out;
}

export function weaponScale(wid, f) { return f ? (WEAPON_LEN[wid] || 15) / f.w : 0.2; }

export function weaponIconKey(wid) {
  const sub = WEAPON_SUB[wid];
  if (sub) return sub.prefix ? [sub.id, sub.prefix + 'lendaria'] : [sub.id, sub.fixed];
  if (has(wid, 'icon')) return [wid, 'icon'];
  return [wid, 'comum'];
}

// ---------------------------------------------------------------- projéteis (anim do atlas + tamanho no mundo)
export const PROJ_ART = {
  banana: ['projectiles', 'banana', 9, true], mini_banana: ['projectiles', 'banana', 6, true], sausage: ['sausage_launcher', 'proj', 11, false],
  hotdog: ['projectiles', 'hotdog', 13, true], pellet: ['projectiles', 'ball', 4, false], tennis: ['projectiles', 'tennis', 6, true],
  bubble: ['bubble_gun', 'proj', 9, true], frisbee: ['projectiles2', 'frisbee', 11, true], cheese: ['projectiles2', 'cheese', 12, true],
  bone: ['projectiles2', 'bone', 12, true], duck: ['projectiles2', 'duck', 10, true], rocket: ['projectiles2', 'rocket', 16, false],
  flame: ['projectiles2', 'flame', 12, true], sniper: ['sniper', 'proj', 20, false], hairball: ['fx', 'hairball', 8, true],
  orb: ['fx', 'energy', 11, false], fart: ['fart_launcher', 'proj', 12, true], kibble: ['kibble_cannon', 'proj', 5, false],
  yarn: ['persa', 'proj_hairball', 8, true], laser: ['projectiles2', 'tracer', 14, false], needle: ['projectiles2', 'tracer', 12, false],
  star: ['gato_imperial', 'proj_orb', 8, true], sonic: ['fx', 'shock', 14, true], shell: ['projectiles2', 'rocket', 10, false],
};

// [idDoAtlas, animação] da variante de raridade de uma arma (resolve substitutos)
export function weaponArtKey(wid, rarity) {
  const sub = WEAPON_SUB[wid];
  if (!sub) return [wid, rarity];
  if (sub.fixed) return [sub.id, sub.fixed];
  return [sub.id, sub.prefix + rarity];
}
