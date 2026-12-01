import { DOG_MAP } from '../data/dogs.js';
import { weaponStats } from '../data/weapons.js';
import { freshJack } from '../data/gamble.js';
import { masteryBonus } from '../data/progression.js';
import { collideCircle, zoneAt } from './mapgen.js';

export const DODGE_TIME = 0.26;
export const DODGE_SPEED = 260;
export const DODGE_CD = 0.85;
export const PLAYER_R = 6;

// Recalcula atributos a partir do cachorro, cartas (mods), melhorias permanentes (perm) e evento.
// Teto do total acumulado de cada atributo vindo das cartas da partida (equilíbrio).
export const CARD_CAPS = { dmg: 1.2, speed: 0.35, rate: 0.9, range: 0.5, hp: 0.8, regen: 3, proj: 2, crit: 0.3, critDmg: 1, luck: 1.5,
  magnet: 2, pierce: 3, cdr: 0.4, dodgeCdr: 0.45, lifesteal: 4, thorns: 60, armor: 0.3, gold: 1, explosive: 0.24, freeze: 0.18, psize: 0.8, abilityPow: 0.8, reviveSpeed: 1 };

export function computeStats(p, ev = {}) {
  const dog = DOG_MAP[p.dogId] || DOG_MAP.dachshund;
  const raw = p.mods, perm = p.perm || {};
  const m = {};
  for (const k in raw) m[k] = CARD_CAPS[k] !== undefined ? Math.min(raw[k], CARD_CAPS[k]) : raw[k];
  // prêmios da Roleta do Risco somam por cima dos tetos das cartas
  const jack = p.jack || {};
  for (const k in jack) if (k !== 'cdr' && m[k] !== undefined) m[k] += jack[k];
  // sinergias de cartas (também por cima dos tetos)
  const syn = p.syn || {};
  for (const k in syn) if (m[k] !== undefined) m[k] += syn[k];
  p.capMods = m;
  const oldMax = p.maxHp || 0;
  const mb = masteryBonus(p.mastery || 1);
  p.maxHp = Math.round(dog.hp * (1 + m.hp + mb.hp + (perm.hp || 0) * 0.06) * (ev.hpMul || 1));
  if (oldMax && p.maxHp > oldMax) p.hp += p.maxHp - oldMax;
  p.hp = Math.min(p.hp ?? p.maxHp, p.maxHp);
  p.speed = dog.speed * (1 + m.speed + (perm.speed || 0) * 0.03) * (ev.playerSpeedMul || 1);
  p.dmgMul = dog.dmg * (1 + m.dmg + mb.dmg + (perm.dmg || 0) * 0.05) * (ev.dmgMul || 1);
  p.rateMul = dog.fireRate * (1 + m.rate + (perm.rate || 0) * 0.04);
  p.rangeMul = 1 + m.range;
  p.weapon = weaponStats(p.weaponId, p.weaponLevel, p.evolved.includes(p.weaponId));
  p.crit = Math.min(0.6 + (jack.crit || 0), 0.05 + m.crit + (p.weapon.crit || 0));
  p.critDmg = 1.75 + m.critDmg;
  p.regen = m.regen + (perm.regen || 0) * 0.3;
  p.luck = m.luck + (perm.luck || 0) * 0.08;
  p.magnet = 42 * (1 + m.magnet + (perm.magnet || 0) * 0.12);
  p.cdMul = Math.max(0.5, 1 - m.cdr - (perm.cdr || 0) * 0.04) * (1 - (jack.cdr || 0)) * (1 - mb.cdr);
  p.dodgeCdMul = Math.max(0.55, 1 - m.dodgeCdr);
  p.armor = m.armor;
  p.gold = 1 + m.gold + (perm.gold || 0) * 0.08;
  p.abilityMax = dog.ability.cd * p.cdMul;
  p.r = PLAYER_R;
}

export function playerSpeed(p, map, world) {
  let s = p.speed * 1.1;
  if (p.buffs.speed > 0) s *= p.buffs.speedMul || 1.2;
  if (p.firing && p.weapon && p.weapon.slowMove) s *= p.weapon.slowMove;
  if (world && world.storm) s *= 0.85;
  const z = zoneAt(map, p.x, p.y);
  if (z) {
    if (z.kind === 'water') s *= 0.6;
    else if (z.kind === 'quicksand') s *= 0.45;
    else if (z.kind === 'cheese') s *= 0.7;
  }
  return s;
}

// Timers (rodam no cliente e no servidor)
export function tickPlayerTimers(p, dt) {
  p.dodgeT = Math.max(0, p.dodgeT - dt);
  p.dodgeCd = Math.max(0, p.dodgeCd - dt);
  p.dashT = Math.max(0, p.dashT - dt);
  p.invulnT = Math.max(0, p.invulnT - dt);
  p.flashT = Math.max(0, p.flashT - dt);
  p.jumpT = Math.max(0, p.jumpT - dt);
  p.vortexT = Math.max(0, p.vortexT - dt);
  p.spinT = Math.max(0, p.spinT - dt);
  p.shieldT = Math.max(0, p.shieldT - dt);
  for (const k in p.buffs) if (typeof p.buffs[k] === 'number' && !k.endsWith('Mul')) p.buffs[k] = Math.max(0, p.buffs[k] - dt);
}

// Integra a posição. input: { mx, my } vetor de movimento normalizado; dodge iniciado fora daqui.
export function movePlayer(p, input, dt, map, world) {
  if (p.down || p.dead) { p.vx = 0; p.vy = 0; p.moving = false; return; }
  let tvx, tvy;
  if (p.dashT > 0) {
    tvx = p.dashDir.x * p.dashSpeed; tvy = p.dashDir.y * p.dashSpeed;
    p.vx = tvx; p.vy = tvy;
  } else if (p.dodgeT > 0) {
    p.vx = p.dodgeDir.x * DODGE_SPEED; p.vy = p.dodgeDir.y * DODGE_SPEED;
  } else {
    const s = playerSpeed(p, map, world);
    tvx = input.mx * s; tvy = input.my * s;
    const k = 1 - Math.exp(-dt * 22);
    p.vx += (tvx - p.vx) * k; p.vy += (tvy - p.vy) * k;
  }
  const z = zoneAt(map, p.x, p.y);
  let px = 0, py = 0;
  if (z && z.kind === 'conveyor') { px = z.dx * 70; py = z.dy * 70; }
  p.x += (p.vx + px) * dt; p.y += (p.vy + py) * dt;
  const hit = collideCircle(map, p, p.r);
  if (hit && p.dashT > 0 && p.dashStopOnWall) p.dashT = Math.min(p.dashT, 0.02);
  p.moving = Math.hypot(p.vx, p.vy) > 10;
  if (p.firing) p.facing = Math.cos(p.aim) < 0 ? -1 : 1;
  else if (Math.abs(p.vx) > 10) p.facing = p.vx < 0 ? -1 : 1;
  else p.facing = Math.cos(p.aim) < 0 ? -1 : 1;
}

export function tryDodge(p, input) {
  if (p.down || p.dead || p.dodgeCd > 0 || p.dashT > 0) return false;
  let dx = input.mx, dy = input.my;
  if (Math.hypot(dx, dy) < 0.1) { dx = Math.cos(p.aim); dy = Math.sin(p.aim); }
  const l = Math.hypot(dx, dy) || 1;
  p.dodgeDir = { x: dx / l, y: dy / l };
  p.dodgeT = DODGE_TIME;
  p.dodgeCd = DODGE_CD * p.dodgeCdMul;
  return true;
}

export function newPlayer(id, loadout) {
  return {
    id, name: (loadout.name || 'Cão').slice(0, 14), dogId: DOG_MAP[loadout.dogId] ? loadout.dogId : 'dachshund',
    weaponId: loadout.weaponId || 'sausage_launcher', weaponLevel: loadout.weaponLevel || 1,
    skin: loadout.skin || 0, hat: loadout.hat || 'none', collar: loadout.collar || '#e03030',
    perm: loadout.perm || {}, mastery: Math.max(1, Math.min(10, loadout.mastery | 0 || 1)), goldCoat: !!loadout.gold, mods: null, evolved: [], x: 0, y: 0, vx: 0, vy: 0, r: PLAYER_R, aim: 0, facing: 1,
    hp: undefined, maxHp: 0, moving: false, firing: false, fireCd: 0, spin: 0, burstLeft: 0, burstT: 0, dualSide: 1,
    abilityCd: 0, abilityMax: 1, dodgeT: 0, dodgeCd: 0, dodgeDir: { x: 1, y: 0 }, dashT: 0, dashSpeed: 0, dashDir: { x: 1, y: 0 },
    invulnT: 0, flashT: 0, jumpT: 0, vortexT: 0, spinT: 0, shieldT: 0, hoseT: 0, trailT: 0, buffs: {},
    down: false, downT: 0, reviveP: 0, dead: false, xp: 0, level: 1, xpNext: 8, pendingPicks: 0, cards: null, taken: [],
    kills: 0, killsByType: {}, dmgDealt: 0, bones: 0, score: 0, abilitiesUsed: 0, dodges: 0, revives: 0, bossKills: 0,
    bosses: 0, queenKills: 0, evolutions: 0, tp: 0, regenAcc: 0, connected: true,
    jack: freshJack(), spunWave: 0, spins: 0, spinBosses: 0, dance: null,
  };
}
