// Inteligência dos gatos comuns. Bosses ficam em bosses.js.
import { flowDir, collideCircle, zoneAt } from './mapgen.js';

const TAU = Math.PI * 2;

function steerToTarget(w, e, t, dist) {
  // perto e com visão livre: vai direto; senão segue o campo de fluxo
  if (dist < 48) { const d = dist || 1; return { x: (t.x - e.x) / d, y: (t.y - e.y) / d }; }
  const f = w.flow && flowDir(w.map, w.flow, e.x, e.y);
  if (f) return f;
  const d = dist || 1;
  return { x: (t.x - e.x) / d, y: (t.y - e.y) / d };
}

export function updateEnemy(w, e, dt) {
  const def = e.def;
  e.t += dt;
  e.atkCd -= dt; e.shotCd -= dt; e.skillCd -= dt;
  e.flashT = Math.max(0, e.flashT - dt);
  e.markT = Math.max(0, e.markT - dt);
  // dano contínuo
  if (e.burnT > 0) { e.burnT -= dt; w.damageEnemy(e, e.burnDps * dt, e.burnBy, { noCrit: true, silent: true, dot: true }); if (e.dead) return; }
  const z = zoneAt(w.map, e.x, e.y);
  if (z) {
    if (z.kind === 'toxic') e.hp = Math.min(e.maxHp, e.hp + 5 * dt);
    else if (z.kind === 'lava' && !e.boss) { w.damageEnemy(e, 6 * dt, null, { noCrit: true, silent: true, dot: true }); if (e.dead) return; }
  }
  // controle de grupo
  if (e.frozenT > 0 || e.bubbleT > 0 || e.slipT > 0 || e.stunT > 0) {
    e.frozenT = Math.max(0, e.frozenT - dt); e.bubbleT = Math.max(0, e.bubbleT - dt);
    e.slipT = Math.max(0, e.slipT - dt); e.stunT = Math.max(0, e.stunT - dt);
    if (e.bubbleT > 0) { e.y -= 6 * dt; }
    applyKnock(w, e, dt);
    if (e.state !== 'vanish') e.state = 'stun';
    return;
  }
  if (e.state === 'stun') e.state = 'move';

  const t = w.enemyTarget ? w.enemyTarget(e) : w.nearestPlayer(e.x, e.y);
  const sp = e.speed * (w.storm ? 0.85 : 1) * (e.flopBoost > 0 ? 1.6 : 1) * (z && (z.kind === 'water' || z.kind === 'quicksand') ? 0.6 : 1) * (z && z.kind === 'cheese' ? 0.45 : 1);
  e.flopBoost = Math.max(0, (e.flopBoost || 0) - dt);
  let mvx = 0, mvy = 0;
  if (!t) {
    // ninguém vivo: vagueia
    mvx = Math.cos(e.t + e.id) * 0.4; mvy = Math.sin(e.t * 0.7 + e.id) * 0.4;
  } else {
    const dx = t.x - e.x, dy = t.y - e.y, dist = Math.hypot(dx, dy);
    const toT = { x: dx / (dist || 1), y: dy / (dist || 1) };
    switch (def.behavior) {
      case 'chase': case 'swarm': case 'tank': case 'splitter': {
        const d = steerToTarget(w, e, t, dist); mvx = d.x; mvy = d.y; e.state = 'move'; break;
      }
      case 'zigzag': {
        const d = steerToTarget(w, e, t, dist);
        const s = Math.sin(e.t * 7 + e.id) * 0.85;
        mvx = d.x - d.y * s; mvy = d.y + d.x * s; e.state = 'move'; break;
      }
      case 'ranged': {
        const pref = e.type === 'robo' ? 150 : 135;
        if (dist > pref + 30) { const d = steerToTarget(w, e, t, dist); mvx = d.x; mvy = d.y; }
        else if (dist < pref - 35) { mvx = -toT.x; mvy = -toT.y; }
        else { const s = Math.sin(e.t * 0.8 + e.id) > 0 ? 1 : -1; mvx = -toT.y * s * 0.6; mvy = toT.x * s * 0.6; }
        e.state = 'move';
        if (e.shotCd <= 0 && dist < 260 && w.hasLOS(e.x, e.y, t.x, t.y)) {
          e.shotCd = (e.type === 'robo' ? 1.6 : 2.1) * w.atkMul;
          const a = Math.atan2(dy, dx);
          if (e.type === 'robo') {
            for (const o of [-0.12, 0.12]) w.enemyShot(e, 'laser', a + o, 210, e.dmg * 0.8);
            w.emit({ type: 'sfx', s: 'laser_e', x: e.x, y: e.y });
          } else {
            w.enemyShot(e, 'hairball', a, 135, e.dmg);
            w.emit({ type: 'sfx', s: 'hack', x: e.x, y: e.y });
          }
        }
        break;
      }
      case 'erratic': {
        if (e.skillCd <= 0) {
          e.skillCd = 0.5 + w.rng() * 0.8;
          const a = Math.atan2(dy, dx) + (w.rng() - 0.5) * 2.6;
          e.wander = { x: Math.cos(a), y: Math.sin(a) };
          if (w.rng() < 0.25) { // salto psíquico curto
            const ox = e.x, oy = e.y;
            e.x += e.wander.x * 46; e.y += e.wander.y * 46; collideCircle(w.map, e, e.r);
            w.emit({ type: 'puff', x: ox, y: oy, c: '#c080ff' });
          }
        }
        mvx = e.wander ? e.wander.x : toT.x; mvy = e.wander ? e.wander.y : toT.y;
        e.state = 'move';
        if (e.shotCd <= 0 && dist < 200) {
          e.shotCd = 2.4 * w.atkMul;
          const a = Math.atan2(dy, dx);
          for (let i = -1; i <= 1; i++) w.enemyShot(e, 'orb', a + i * 0.3, 120, e.dmg * 0.8);
          w.emit({ type: 'sfx', s: 'psy', x: e.x, y: e.y });
        }
        break;
      }
      case 'pounce': {
        if (e.state === 'crouch') {
          e.stateT -= dt;
          if (e.stateT <= 0) { e.state = 'leap'; e.stateT = 0.38; w.emit({ type: 'meow', x: e.x, y: e.y, k: 'angry' }); }
        } else if (e.state === 'leap') {
          e.stateT -= dt;
          e.x += e.leapDir.x * 300 * dt; e.y += e.leapDir.y * 300 * dt;
          if (collideCircle(w.map, e, e.r)) e.stateT = 0;
          if (e.stateT <= 0) { e.state = 'move'; e.skillCd = 1.8 * w.atkMul; }
          contact(w, e, 1.2);
          return;
        } else {
          const d = steerToTarget(w, e, t, dist); mvx = d.x; mvy = d.y; e.state = 'move';
          if (dist < 120 && e.skillCd <= 0 && w.hasLOS(e.x, e.y, t.x, t.y)) {
            e.state = 'crouch'; e.stateT = 0.55; e.leapDir = toT;
            w.addZone({ kind: 'warn_line', x: e.x, y: e.y, a: Math.atan2(dy, dx), len: 114, wdt: 10, t: 0.55, cosmetic: true });
          }
        }
        if (e.state === 'crouch') { mvx = 0; mvy = 0; }
        break;
      }
      case 'blink': {
        if (e.state === 'vanish') {
          e.stateT -= dt;
          if (e.stateT <= 0) {
            const a = w.rng() * TAU;
            e.x = t.x + Math.cos(a) * 55; e.y = t.y + Math.sin(a) * 55; collideCircle(w.map, e, e.r);
            e.invis = false; e.state = 'move'; e.skillCd = (4 + w.rng() * 2.5) * w.atkMul;
            e.atkCd = 0.35;
            w.emit({ type: 'puff', x: e.x, y: e.y, c: '#40304a' });
            w.emit({ type: 'meow', x: e.x, y: e.y, k: 'sly' });
          }
          return;
        }
        const d = steerToTarget(w, e, t, dist); mvx = d.x; mvy = d.y; e.state = 'move';
        if (e.skillCd <= 0 && dist < 260) {
          e.state = 'vanish'; e.stateT = 0.9; e.invis = true;
          w.emit({ type: 'puff', x: e.x, y: e.y, c: '#40304a' });
          return;
        }
        break;
      }
      case 'roller': {
        if (e.state === 'roll') {
          e.stateT -= dt;
          const ox = e.x, oy = e.y;
          e.x += e.rollV.x * dt; e.y += e.rollV.y * dt;
          if (collideCircle(w.map, e, e.r)) {
            // ricocheteia
            const mx = e.x - (ox + e.rollV.x * dt), my = e.y - (oy + e.rollV.y * dt);
            if (Math.abs(mx) > Math.abs(my)) e.rollV.x *= -1; else e.rollV.y *= -1;
            w.emit({ type: 'sfx', s: 'bonk', x: e.x, y: e.y });
          }
          contact(w, e, 1.4);
          if (e.stateT <= 0) { e.state = 'move'; e.skillCd = 2.6 * w.atkMul; }
          return;
        }
        const d = steerToTarget(w, e, t, dist); mvx = d.x; mvy = d.y; e.state = 'move';
        if (dist < 170 && e.skillCd <= 0) {
          e.state = 'roll'; e.stateT = 2.2; e.rollV = { x: toT.x * 150, y: toT.y * 150 };
        }
        break;
      }
      case 'healer': {
        if (dist > 95) { const d = steerToTarget(w, e, t, dist); mvx = d.x; mvy = d.y; }
        else if (dist < 70) { mvx = -toT.x; mvy = -toT.y; }
        e.state = 'move';
        if (e.skillCd <= 0) {
          e.skillCd = 2.6 * w.atkMul;
          let healed = 0;
          for (const o of w.enemiesNear(e.x, e.y, 75)) {
            if (o === e || o.hp >= o.maxHp) continue;
            o.hp = Math.min(o.maxHp, o.hp + o.maxHp * (o.boss ? 0.02 : 0.25)); healed++;
            w.emit({ type: 'heal', x: o.x, y: o.y });
          }
          if (healed) { w.addZone({ kind: 'ring', x: e.x, y: e.y, r: 75, t: 0.5, color: '#60ff90' }); w.emit({ type: 'meow', x: e.x, y: e.y, k: 'soft' }); }
        }
        break;
      }
      case 'sniper': {
        if (e.state === 'aim') {
          e.stateT -= dt;
          e.aimA = Math.atan2(dy, dx);
          if (e.aimZone) { e.aimZone.a = e.aimA; e.aimZone.x = e.x; e.aimZone.y = e.y; }
          if (e.stateT <= 0) {
            w.enemyShot(e, 'needle', e.aimA, 440, e.dmg);
            w.emit({ type: 'sfx', s: 'snipe_e', x: e.x, y: e.y });
            e.state = 'move'; e.shotCd = 3.4 * w.atkMul; e.aimZone = null;
          }
          return;
        }
        if (dist > 260) { const d = steerToTarget(w, e, t, dist); mvx = d.x; mvy = d.y; }
        else if (dist < 170) { mvx = -toT.x; mvy = -toT.y; }
        e.state = 'move';
        if (e.shotCd <= 0 && dist < 320 && w.hasLOS(e.x, e.y, t.x, t.y)) {
          e.state = 'aim'; e.stateT = 1.0;
          e.aimZone = w.addZone({ kind: 'aim_line', x: e.x, y: e.y, a: Math.atan2(dy, dx), len: 330, wdt: 1, t: 1.0, cosmetic: true });
        }
        break;
      }
      case 'charger': {
        if (e.state === 'windup') {
          e.stateT -= dt;
          if (e.stateT <= 0) { e.state = 'charge'; e.stateT = 0.65; w.emit({ type: 'meow', x: e.x, y: e.y, k: 'angry' }); }
          applyKnock(w, e, dt);
          return;
        }
        if (e.state === 'charge') {
          e.stateT -= dt;
          e.x += e.leapDir.x * 290 * dt; e.y += e.leapDir.y * 290 * dt;
          if (collideCircle(w.map, e, e.r)) { e.stateT = 0; w.emit({ type: 'shake', v: 2 }); w.emit({ type: 'sfx', s: 'bonk', x: e.x, y: e.y }); }
          contact(w, e, 1.5);
          if (e.stateT <= 0) { e.state = 'move'; e.skillCd = 3 * w.atkMul; }
          return;
        }
        const d = steerToTarget(w, e, t, dist); mvx = d.x; mvy = d.y; e.state = 'move';
        if (dist < 160 && e.skillCd <= 0 && w.hasLOS(e.x, e.y, t.x, t.y)) {
          e.state = 'windup'; e.stateT = 0.75; e.leapDir = toT;
          w.addZone({ kind: 'warn_line', x: e.x, y: e.y, a: Math.atan2(dy, dx), len: 190, wdt: e.r * 2, t: 0.75, cosmetic: true });
          return;
        }
        break;
      }
      case 'bomber': {
        if (dist > 200) { const d = steerToTarget(w, e, t, dist); mvx = d.x; mvy = d.y; }
        else if (dist < 140) { mvx = -toT.x; mvy = -toT.y; }
        e.state = 'move';
        if (e.shotCd <= 0 && dist < 250) {
          e.shotCd = 3.3 * w.atkMul;
          const tx = t.x + t.vx * 0.5, ty = t.y + t.vy * 0.5;
          w.lob(e, tx, ty, 1.05, 26, e.dmg);
          w.emit({ type: 'sfx', s: 'throw', x: e.x, y: e.y });
        }
        break;
      }
      case 'flop': {
        if (e.state === 'flop') {
          e.stateT -= dt;
          if (e.stateT <= 0) { e.state = 'move'; e.flopBoost = 1.6; e.skillCd = (3 + w.rng() * 2.5) * w.atkMul; }
          applyKnock(w, e, dt);
          return;
        }
        const d = steerToTarget(w, e, t, dist); mvx = d.x; mvy = d.y; e.state = 'move';
        if (e.skillCd <= 0 && dist < 200) { e.state = 'flop'; e.stateT = 1.3; w.emit({ type: 'meow', x: e.x, y: e.y, k: 'lazy' }); }
        break;
      }
      default: { const d = steerToTarget(w, e, t, dist); mvx = d.x; mvy = d.y; }
    }
  }
  // integra movimento + separação
  const sep = w.separation(e);
  e.vx = mvx * sp + sep.x; e.vy = mvy * sp + sep.y;
  e.x += e.vx * dt; e.y += e.vy * dt;
  applyKnock(w, e, dt);
  const zc = zoneAt(w.map, e.x, e.y);
  if (zc && zc.kind === 'conveyor') { e.x += zc.dx * 70 * dt; e.y += zc.dy * 70 * dt; }
  collideCircle(w.map, e, e.r);
  if (Math.abs(e.vx) > 3) e.facing = e.vx < 0 ? -1 : 1;
  contact(w, e, 1);
}

function applyKnock(w, e, dt) {
  if (Math.abs(e.kx) + Math.abs(e.ky) < 1) { e.kx = 0; e.ky = 0; return; }
  e.x += e.kx * dt; e.y += e.ky * dt;
  const k = Math.exp(-dt * 9);
  e.kx *= k; e.ky *= k;
  collideCircle(w.map, e, e.r);
}

export function contact(w, e, mul) {
  if (e.atkCd > 0 || e.invis) return;
  for (const p of w.players) {
    if (p.down || p.dead) continue;
    const d = Math.hypot(p.x - e.x, p.y - e.y);
    if (d < p.r + e.r + 1) {
      e.atkCd = 0.85;
      if (w.damagePlayer(p, e.dmg * mul, e)) {
        if (e.vamp) e.hp = Math.min(e.maxHp, e.hp + e.dmg * mul * 2);
        if ((p.capMods || p.mods).thorns) w.damageEnemy(e, (p.capMods || p.mods).thorns, p, { noCrit: true });
        const dd = d || 1;
        w.knock(e, (e.x - p.x) / dd * 90, (e.y - p.y) / dd * 90);
        if (w.rng() < 0.3) w.emit({ type: 'meow', x: e.x, y: e.y, k: 'hiss' });
      }
      break;
    }
  }
  // Defesa da Casinha: gatos encostados na casinha arranham ela
  const h = w.house;
  if (h && h.hp > 0 && e.atkCd <= 0 && Math.hypot(h.x - e.x, h.y - e.y) < h.r + e.r + 3) {
    e.atkCd = 0.85;
    w.damageHouse(e.dmg * mul * 0.6, e);
  }
}
