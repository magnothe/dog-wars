// Ligação entre as entidades do jogo e a arte do atlas: tamanhos no mundo, animações e substitutos.
import { has, count, frame, frameCanvas } from './atlas.js';
import { enemyDef } from '../../../shared/data/cats.js';
import { RARITY_ORDER } from '../../../shared/data/rarity.js';

// Altura no mundo (unidades) de cada cachorro em pé
const DOG_H = { dachshund: 15, chihuahua: 14, golden: 19, poodle: 17, border_collie: 18, bulldog: 17, husky: 19, german_shepherd: 20, rottweiler: 20, saint_bernard: 22 };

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
const snap = v => (SNAP ? Math.round(v * SNAP) / SNAP : v);

// Desenha um quadro do atlas (ou canvas) ancorado na base, centro horizontal.
export function drawFrame(ctx, f, x, y, scale, flip = false, alpha = 1, ay = 1) {
  if (!f) return;
  const w = snap(f.w * scale), h = snap(f.h * scale);
  x = snap(x); y = snap(y);
  if (alpha !== 1) ctx.globalAlpha = alpha;
  if (flip) {
    ctx.save(); ctx.translate(x, y); ctx.scale(-1, 1);
    ctx.drawImage(f.img || f, f.sx || 0, f.sy || 0, f.w, f.h, -w / 2, -h * ay, w, h);
    ctx.restore();
  } else ctx.drawImage(f.img || f, f.sx || 0, f.sy || 0, f.w, f.h, x - w / 2, y - h * ay, w, h);
  if (alpha !== 1) ctx.globalAlpha = 1;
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

export function weaponFrame(wid, level = 1, evolved = false) {
  const sub = WEAPON_SUB[wid];
  let id = wid, v = weaponVariant(level, evolved);
  if (sub) { id = sub.id; if (sub.fixed) v = sub.fixed; if (sub.prefix) v = sub.prefix + v; }
  if (wid === 'banana_gun' && evolved && has('banana_gun', 'evo')) return frame('banana_gun', 'evo', 0);
  return frame(id, v, 0) || frame(id, sub && sub.prefix ? sub.prefix + 'comum' : 'comum', 0);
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
