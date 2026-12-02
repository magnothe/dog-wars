// Serialização compacta do estado do mundo para a rede (servidor -> clientes)
// e reconstrução no cliente com os mesmos nomes de campos usados pelo renderizador.
import { ENEMY_TYPES, ENEMY_INDEX, enemyDef } from '../data/cats.js';
import { PROJECTILE_KINDS, PROJ_INDEX, WEAPON_IDS } from '../data/weapons.js';
import { RARITY_ORDER } from '../data/rarity.js';

export const PHASES = ['cards', 'countdown', 'combat', 'victory'];
export const ESTATES = ['move', 'stun', 'crouch', 'leap', 'vanish', 'roll', 'aim', 'windup', 'charge', 'flop', 'cast', 'dash'];
const ESTATE_INDEX = Object.fromEntries(ESTATES.map((s, i) => [s, i]));
export const PICKUP_KINDS = ['bone', 'xp', 'heart', 'crate', 'magnet'];
const PICK_INDEX = Object.fromEntries(PICKUP_KINDS.map((s, i) => [s, i]));
const WEAPON_INDEX = Object.fromEntries(WEAPON_IDS.map((s, i) => [s, i]));
const R = v => Math.round(v);

const PLAYER_FIELDS = ['dodgeT', 'dashT', 'jumpT', 'vortexT', 'spinT', 'shieldT', 'flashT', 'invulnT', 'hoseT', 'trailT', 'downT', 'reviveP', 'abilityCd', 'abilityMax', 'dodgeCd', 'spin'];

export function makeSnapshot(w) {
  const E = [];
  for (const e of w.enemies) {
    if (e.dead) continue;
    let f = 0;
    if (e.frozenT > 0) f |= 1; if (e.bubbleT > 0) f |= 2; if (e.stunT > 0 || e.slipT > 0) f |= 4; if (e.markT > 0) f |= 8;
    if (e.flashT > 0) f |= 16; if (e.elite) f |= 32; if (e.invis) f |= 64; if (e.burnT > 0) f |= 128; if (e.facing < 0) f |= 256;
    if (e.slipT > 0) f |= 512;
    E.push(e.id, ENEMY_INDEX[e.type], R(e.x), R(e.y), Math.ceil(e.hp / e.maxHp * 100), f, ESTATE_INDEX[e.state] || 0);
  }
  const Pr = [];
  for (const p of w.projectiles) {
    const fl = (p.owner === 'e' ? 1 : 0) | (p.lob ? 2 : 0) | ((RARITY_ORDER.indexOf(p.rar) + 1) << 2) | (p.child ? 64 : 0) | (p.blue ? 128 : 0);
    Pr.push(p.id, PROJ_INDEX[p.kind] ?? 0, R(p.x), R(p.y), R(p.vx), R(p.vy), fl, R(p.r * 10), R(p.life / (p.maxLife || 1) * 100));
  }
  const K = [];
  for (const k of w.pickups) K.push(k.id, PICK_INDEX[k.kind], R(k.x), R(k.y), k.kind === 'crate' ? WEAPON_INDEX[k.wid] : k.v);
  const Z = w.zones.map(z => {
    const o = { i: z.id, k: z.kind, x: R(z.x), y: R(z.y), p: R(z.t / (z.max || 1) * 100) };
    if (z.r) o.r = R(z.r); if (z.a !== undefined) o.a = +z.a.toFixed(3); if (z.len) o.l = R(z.len); if (z.wdt) o.wd = R(z.wdt);
    if (z.w) o.w = R(z.w); if (z.h) o.h = R(z.h); if (z.color) o.c = z.color; if (z.fx) o.fx = z.fx; if (z.v !== undefined) o.v = z.v;
    if (z.dx !== undefined) { o.dx = R(z.dx); o.dy = R(z.dy); }
    return o;
  });
  const A = [];
  for (const a of w.allies) A.push(a.id, a.kind === 'turret' ? 1 : 0, R(a.x), R(a.y), a.facing, R((a.aim || 0) * 100), a.moving ? 1 : 0, R(a.t / a.max * 100), a.owner);
  const P = w.players.map(p => {
    const o = {
      id: p.id, name: p.name, dogId: p.dogId, skin: p.skin, hat: p.hat, collar: p.collar, weaponId: p.weaponId,
      x: +p.x.toFixed(1), y: +p.y.toFixed(1), vx: R(p.vx), vy: R(p.vy), aim: +p.aim.toFixed(3), facing: p.facing, moving: p.moving ? 1 : 0, firing: p.firing ? 1 : 0,
      hp: R(p.hp), maxHp: p.maxHp, down: p.down ? 1 : 0, dead: p.dead ? 1 : 0, level: p.level, xp: R(p.xp), xpNext: p.xpNext,
      bones: R(p.bones), kills: p.kills, score: R(p.score), pend: p.pendingPicks, cards: p.cards, tp: p.tp, dashSeq: p.dashSeq || 0,
      dashSpeed: p.dashSpeed, dashDir: p.dashT > 0 ? p.dashDir : null, ev: p.evolved, buffs: compactBuffs(p.buffs), speed: R(p.speed),
      dodgeCdMul: p.dodgeCdMul, connected: p.connected ? 1 : 0, rc: !p.connected && p.leftAt ? Math.max(0, 300 - Math.floor((Date.now() - p.leftAt) / 1000)) : 0, wl: p.weaponLevel, taken: p.taken.length, sw: p.spunWave || 0, tk: p.taken, gc: p.goldCoat ? 1 : 0, dn: p.dance && !p.down && !p.dead ? p.dance : 0,
      shield: p.shieldT > 0 ? 1 : 0, god: p.godMode ? 1 : 0, sdmg: p.superDmg ? 1 : 0, nocd: p.noCd ? 1 : 0,
    };
    for (const f of PLAYER_FIELDS) o[f] = +(p[f] || 0).toFixed(2);
    return o;
  });
  // inimigos especiais (elite com nome, gato dourado) e estado do modo
  const EL = [];
  for (const e of w.enemies) if (!e.dead && (e.named || e.golden)) EL.push({ i: e.id, n: e.eliteName || null, c: e.affixColor || null, g: e.golden ? 1 : 0 });
  const md = { m: w.mode };
  if (w.house) md.h = [R(w.house.x), R(w.house.y), R(w.house.hp), w.house.maxHp, w.house.hitT > 0 ? 1 : 0];
  if (w.timeLimit) md.tl = Math.max(0, +(w.timeLimit - w.time).toFixed(1));
  if (w.king) md.k = { id: w.king.id, n: w.king.name, e: Math.floor(w.king.energy), mx: w.king.max, b: w.king.boss ? 1 : 0 };
  if (w.catBoss) {
    const cb = w.catBoss, be = w.enemies.find(e => e.id === cb.eid && !e.dead);
    md.cb = {
      id: cb.id, n: cb.name, t: cb.type, nt: cb.nextType || cb.type, eid: cb.eid, tp: cb.tp || 0,
      x: be ? +be.x.toFixed(1) : cb.lastX || 0, y: be ? +be.y.toFixed(1) : cb.lastY || 0,
      hp: be ? R(be.hp) : 0, mhp: be ? be.maxHp : cb.maxHp || 1, sp: be ? R(be.speed) : 68, r: be ? be.r : 18,
      atk: be && be.atk ? 1 : 0, arm: be && be.armor ? 1 : 0, ph: be ? be.phase || 1 : 1,
      c1: +cb.cd1.toFixed(1), m1: cb.max1, c2: +cb.cd2.toFixed(1), m2: cb.max2, c3: +cb.cd3.toFixed(1), m3: cb.max3,
      kl: cb.kills || 0, dmg: R(cb.dmgDealt || 0),
    };
  }
  if (w.mutators.length) md.mu = w.mutators;
  return {
    EL, md,
    t: +w.time.toFixed(3), wave: w.wave, ph: PHASES.indexOf(w.phase), cd: +w.countdown.toFixed(2),
    rem: w.spawnQueue.reduce((s, q) => s + q.group, 0) + w.enemies.length, kl: w.totalKilled, sc: R(w.score),
    storm: w.storm ? 1 : 0, over: w.over ? 1 : 0, endless: w.endless ? 1 : 0,
    boss: w.boss && !w.boss.dead ? { type: w.boss.type, hp: R(w.boss.hp), maxHp: w.boss.maxHp, phase: w.boss.phase, armor: w.boss.armor ? 1 : 0 } : null,
    P, E, Pr, K, Z, A,
  };
}

function compactBuffs(b) {
  const o = {};
  for (const k in b) if (b[k] > 0) o[k] = +b[k].toFixed(2);
  return o;
}

// ------------------------------------------------------------ cliente
// aplica nome/cor dos elites e o gato dourado na lista de inimigos lida
export function decorateEnemies(list, EL) {
  if (!EL || !EL.length) return list;
  const m = new Map(EL.map(o => [o.i, o]));
  for (const e of list) { const o = m.get(e.id); if (o) { e.eliteName = o.n; e.affixColor = o.c; e.golden = !!o.g; e.named = !!o.n; } }
  return list;
}

export function readEnemies(arr) {
  const out = [];
  for (let i = 0; i < arr.length; i += 7) {
    const type = ENEMY_TYPES[arr[i + 1]], def = enemyDef(type), f = arr[i + 5];
    out.push({
      id: arr[i], type, def, x: arr[i + 2], y: arr[i + 3], hp: arr[i + 4], maxHp: 100,
      frozenT: f & 1 ? 1 : 0, bubbleT: f & 2 ? 1 : 0, stunT: f & 4 ? 1 : 0, markT: f & 8 ? 1 : 0, flashT: f & 16 ? 1 : 0,
      elite: !!(f & 32), invis: !!(f & 64), burnT: f & 128 ? 1 : 0, facing: f & 256 ? -1 : 1, slipT: f & 512 ? 1 : 0,
      state: ESTATES[arr[i + 6]], boss: !!def.attacks, mini: !!def.mini, r: def.r * (f & 32 ? 1.25 : 1),
    });
  }
  return out;
}

export function readProjectiles(arr) {
  const out = [];
  for (let i = 0; i < arr.length; i += 9) {
    const fl = arr[i + 6];
    out.push({
      id: arr[i], kind: PROJECTILE_KINDS[arr[i + 1]], x: arr[i + 2], y: arr[i + 3], vx: arr[i + 4], vy: arr[i + 5],
      owner: fl & 1 ? 'e' : 'p', lob: fl & 2 ? true : null, rar: RARITY_ORDER[((fl >> 2) & 15) - 1] || null, child: !!(fl & 64), blue: !!(fl & 128),
      r: arr[i + 7] / 10, life: arr[i + 8] / 100, maxLife: 1,
    });
  }
  return out;
}

export function readPickups(arr) {
  const out = [];
  for (let i = 0; i < arr.length; i += 5) {
    const kind = PICKUP_KINDS[arr[i + 1]];
    out.push({ id: arr[i], kind, x: arr[i + 2], y: arr[i + 3], v: kind === 'crate' ? 1 : arr[i + 4], wid: kind === 'crate' ? WEAPON_IDS[arr[i + 4]] : null });
  }
  return out;
}

export function readZones(arr) {
  return arr.map(o => ({ id: o.i, kind: o.k, x: o.x, y: o.y, r: o.r || 0, a: o.a || 0, len: o.l || 0, wdt: o.wd || 0, w: o.w || 0, h: o.h || 0,
    t: o.p / 100, max: 1, color: o.c, fx: o.fx, v: o.v, dx: o.dx || 0, dy: o.dy || 0 }));
}

export function readAllies(arr) {
  const out = [];
  for (let i = 0; i < arr.length; i += 9) out.push({ id: arr[i], kind: arr[i + 1] ? 'turret' : 'shepherd', x: arr[i + 2], y: arr[i + 3], facing: arr[i + 4], aim: arr[i + 5] / 100, moving: !!arr[i + 6], t: arr[i + 7] / 100, max: 1, owner: arr[i + 8] });
  return out;
}
