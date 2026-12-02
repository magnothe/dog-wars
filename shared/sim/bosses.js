// Chefes e mini-chefes: máquina de estados de ataques, sempre anunciados visualmente
// (zonas warn_circle / warn_line) para que os jogadores possam desviar.
import { collideCircle, flowDir } from './mapgen.js';

const TAU = Math.PI * 2;

export function updateBoss(w, b, dt) {
  b.t += dt;
  b.flashT = Math.max(0, b.flashT - dt);
  b.atkCd -= dt;
  if (b.frozenT > 0 || b.stunT > 0) {
    b.frozenT = Math.max(0, b.frozenT - dt); b.stunT = Math.max(0, b.stunT - dt);
    return;
  }
  if (b.burnT > 0) { b.burnT -= dt; w.damageEnemy(b, b.burnDps * dt, b.burnBy, { noCrit: true, silent: true, dot: true }); if (b.dead) return; }
  b.markT = Math.max(0, b.markT - dt);

  // fases (Rainha) e blindagem (Tanque)
  const frac = b.hp / b.maxHp;
  if (b.def.phases) {
    const ph = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
    if (ph !== b.phase) {
      b.phase = ph;
      w.emit({ type: 'phase', n: ph, name: b.def.name });
      w.emit({ type: 'shake', v: 8 });
      w.explodeAt(b.x, b.y, 80, 0, null, { knock: 260, color: '#ff60c0', enemyOnly: false, pushPlayers: true });
      b.atk = null; b.gap = 1.2;
      summon(w, b, 'guarda', 2 + ph);
    }
  }
  if (b.def.armored && b.armor && frac < 0.5) {
    b.armor = false;
    w.emit({ type: 'msg', text: 'A BLINDAGEM QUEBROU!', color: '#ffb040' });
    w.explodeAt(b.x, b.y, 70, 0, null, { color: '#a0a0a0', dust: true });
    w.emit({ type: 'shake', v: 10 });
    b.speed *= 1.5;
  }
  const rage = (b.def.phases ? [1, 1, 0.8, 0.6][b.phase] : 1) * (b.def.armored && !b.armor ? 0.7 : 1) * w.atkMul;

  const t = w.nearestPlayer(b.x, b.y);
  if (!b.atk) {
    // movimento entre ataques
    if (t) {
      const dx = t.x - b.x, dy = t.y - b.y, d = Math.hypot(dx, dy) || 1;
      let mx = dx / d, my = dy / d;
      const f = w.flow && d > 60 ? flowDir(w.map, w.flow, b.x, b.y) : null;
      if (f) { mx = f.x; my = f.y; }
      const want = b.def.mini ? 40 : 80;
      const sgn = d > want ? 1 : -0.4;
      b.vx = mx * b.speed * sgn; b.vy = my * b.speed * sgn;
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (Math.abs(b.vx) > 2) b.facing = b.vx < 0 ? -1 : 1;
      b.state = 'move';
    }
    collideCircle(w.map, b, b.r);
    bossContact(w, b);
    b.gap -= dt;
    if (b.gap <= 0 && t) startAttack(w, b, t);
    return;
  }
  runAttack(w, b, dt, t, rage);
  collideCircle(w.map, b, b.r);
  bossContact(w, b);
}

function bossContact(w, b) {
  if (b.atkCd > 0) return;
  for (const p of w.players) {
    if (p.down || p.dead) continue;
    if (Math.hypot(p.x - b.x, p.y - b.y) < p.r + b.r) {
      b.atkCd = 0.8;
      if (w.damagePlayer(p, b.dmg * 0.8, b)) {
        const d = Math.hypot(p.x - b.x, p.y - b.y) || 1;
        w.pushPlayer(p, (p.x - b.x) / d * 160, (p.y - b.y) / d * 160);
      }
    }
  }
}

function pool(b) {
  const list = b.def.attacks;
  if (!b.def.phases) return list;
  if (b.phase === 1) return list.slice(0, 3);
  if (b.phase === 2) return list.slice(0, 5);
  return list;
}

function startAttack(w, b, t) {
  const list = pool(b);
  b.atkIdx = (b.atkIdx + 1 + (w.rng() < 0.3 ? 1 : 0)) % list.length;
  const name = list[b.atkIdx];
  b.atk = { name, t: 0, step: 0, tx: t.x, ty: t.y, a: Math.atan2(t.y - b.y, t.x - b.x) };
  b.state = 'cast';
  if (name === 'charge' || name === 'dash_line') {
    b.atk.dur = name === 'charge' ? 0.9 : 0.55;
    w.addZone({ kind: 'warn_line', x: b.x, y: b.y, a: b.atk.a, len: name === 'charge' ? 300 : 240, wdt: b.r * 2, t: b.atk.dur, cosmetic: true });
  }
  if (name === 'pounce3') b.atk.count = 0;
  w.emit({ type: 'boss_atk', name });
}

function endAttack(b, gap) { b.atk = null; b.gap = gap; b.state = 'move'; }

function summon(w, b, type, n) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + w.rng();
    w.spawnEnemy(type, b.x + Math.cos(a) * (b.r + 14), b.y + Math.sin(a) * (b.r + 14), { summoned: true });
  }
  w.emit({ type: 'puff', x: b.x, y: b.y, c: '#ffffff', big: true });
  w.emit({ type: 'meow', x: b.x, y: b.y, k: 'boss' });
}

function ring(w, b, n, speed, kind, off = 0, dmgMul = 0.7) {
  for (let i = 0; i < n; i++) w.enemyShot(b, kind, off + (i / n) * TAU, speed, b.dmg * dmgMul);
}

function runAttack(w, b, dt, t, rage) {
  const A = b.atk;
  A.t += dt;
  const tgt = t || { x: A.tx, y: A.ty };
  switch (A.name) {
    case 'paw_slam': {
      if (A.step < 3 && A.t > A.step * 0.5) {
        const p = t || tgt;
        w.warnCircle(p.x + (p.vx || 0) * 0.3, p.y + (p.vy || 0) * 0.3, 36, 0.85, b.dmg, { fx: 'paw' });
        A.step++;
      }
      if (A.t > 2.3) endAttack(b, 1.3 * rage);
      break;
    }
    case 'summon': case 'summon_small': case 'summon_guard': case 'clone': {
      if (A.step === 0 && A.t > 0.6) {
        A.step = 1;
        if (A.name === 'summon') summon(w, b, w.rng() < 0.5 ? 'laranja' : 'malhado', 4 + Math.min(6, Math.floor(w.wave / 8)));
        else if (A.name === 'summon_small') summon(w, b, 'gatinho', 4);
        else if (A.name === 'summon_guard') summon(w, b, 'guarda', 3);
        else summon(w, b, 'clone', 3);
      }
      if (A.t > 1.2) endAttack(b, 1.4 * rage);
      break;
    }
    case 'charge': case 'dash_line': {
      if (A.t < A.dur) { b.state = 'windup'; break; }
      b.state = 'dash';
      const sp = A.name === 'charge' ? 380 : 460;
      b.x += Math.cos(A.a) * sp * dt; b.y += Math.sin(A.a) * sp * dt;
      b.facing = Math.cos(A.a) < 0 ? -1 : 1;
      const hit = collideCircle(w.map, b, b.r);
      for (const p of w.players) {
        if (p.down || p.dead) continue;
        if (Math.hypot(p.x - b.x, p.y - b.y) < p.r + b.r + 2 && w.damagePlayer(p, b.dmg * 1.2, b)) {
          w.pushPlayer(p, -Math.sin(A.a) * 200, Math.cos(A.a) * 200);
        }
      }
      if (hit || A.t > A.dur + (A.name === 'charge' ? 0.75 : 0.5)) {
        if (hit) { w.emit({ type: 'shake', v: 7 }); w.explodeAt(b.x, b.y, 50, 0, null, { dust: true, color: '#c0a080' }); }
        endAttack(b, 1.1 * rage);
      }
      break;
    }
    case 'orb_ring': {
      if (A.step < 3 && A.t > A.step * 0.45) { ring(w, b, 18, 105, 'orb', A.step * 0.17); A.step++; w.emit({ type: 'sfx', s: 'orb', x: b.x, y: b.y }); }
      if (A.t > 1.6) endAttack(b, 1.2 * rage);
      break;
    }
    case 'aimed_volley': case 'royal_fan': case 'hairball_fan': {
      const n = A.name === 'royal_fan' ? 9 : A.name === 'hairball_fan' ? 7 : 5;
      const kind = A.name === 'hairball_fan' ? 'hairball' : A.name === 'royal_fan' ? 'star' : 'orb';
      if (A.step < 3 && A.t > A.step * 0.4) {
        const a = Math.atan2(tgt.y - b.y, tgt.x - b.x);
        for (let i = 0; i < n; i++) w.enemyShot(b, kind, a + (i - (n - 1) / 2) * 0.16, 150, b.dmg * 0.6);
        A.step++; w.emit({ type: 'sfx', s: 'orb', x: b.x, y: b.y });
      }
      if (A.t > 1.5) endAttack(b, 1.1 * rage);
      break;
    }
    case 'hairball_ring': case 'claw_ring': {
      if (A.step < 2 && A.t > A.step * 0.5) { ring(w, b, A.name === 'claw_ring' ? 14 : 16, 120, A.name === 'claw_ring' ? 'needle' : 'hairball', A.step * 0.2); A.step++; }
      if (A.t > 1.3) endAttack(b, 1.2 * rage);
      break;
    }
    case 'aoe_rings': {
      if (A.step === 0) {
        A.step = 1;
        for (const p of w.alivePlayers()) {
          w.warnCircle(p.x, p.y, 30, 1.0, b.dmg, { fx: 'energy' });
          for (let i = 0; i < 4; i++) {
            const a = w.rng() * TAU, d = 40 + w.rng() * 50;
            w.warnCircle(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 28, 1.0 + i * 0.18, b.dmg, { fx: 'energy' });
          }
        }
      }
      if (A.t > 1.8) endAttack(b, 1.0 * rage);
      break;
    }
    case 'teleport': {
      if (A.step === 0) { A.step = 1; b.invis = true; w.emit({ type: 'puff', x: b.x, y: b.y, c: '#40f0ff', big: true }); }
      if (A.step === 1 && A.t > 0.8) {
        A.step = 2;
        let best = null, bd = -1;
        for (let i = 0; i < 8; i++) {
          const x = 80 + w.rng() * (w.map.w - 160), y = 80 + w.rng() * (w.map.h - 160);
          const p = w.nearestPlayer(x, y); const d = p ? Math.hypot(p.x - x, p.y - y) : 0;
          if (d > 110 && d < 260 && d > bd) { bd = d; best = { x, y }; }
        }
        if (best) { b.x = best.x; b.y = best.y; collideCircle(w.map, b, b.r); }
        b.invis = false;
        w.emit({ type: 'puff', x: b.x, y: b.y, c: '#40f0ff', big: true });
        ring(w, b, 20, 115, 'orb', 0);
      }
      if (A.t > 1.4) endAttack(b, 0.9 * rage);
      break;
    }
    case 'orb_spiral': case 'spiral': {
      A.acc = (A.acc || 0) + dt;
      const arms = A.name === 'spiral' ? 3 : 2;
      while (A.acc > 0.09) {
        A.acc -= 0.09; A.step++;
        for (let k = 0; k < arms; k++) w.enemyShot(b, A.name === 'spiral' ? 'yarn' : 'orb', A.step * 0.32 + k * TAU / arms, 110, b.dmg * 0.55);
      }
      if (A.t > 2.6) endAttack(b, 1.2 * rage);
      break;
    }
    case 'cannon': {
      if (A.step === 0) { A.step = 1; w.lob(b, tgt.x, tgt.y, 1.2, 50, b.dmg * 1.3, 'shell'); w.emit({ type: 'sfx', s: 'cannon', x: b.x, y: b.y }); }
      if (A.step === 1 && A.t > 0.8) { A.step = 2; const p = w.nearestPlayer(b.x, b.y) || tgt; w.lob(b, p.x, p.y, 1.2, 50, b.dmg * 1.3, 'shell'); }
      if (A.t > 2.0) endAttack(b, 1.0 * rage);
      break;
    }
    case 'missiles': {
      if (A.step < 8 && A.t > A.step * 0.16) {
        const ps = w.alivePlayers(); const p = ps[A.step % Math.max(1, ps.length)] || tgt;
        const a = w.rng() * TAU, d = w.rng() * 50;
        w.lob(b, p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 1.1, 30, b.dmg * 0.9, 'rocket');
        A.step++;
      }
      if (A.t > 2.4) endAttack(b, 1.2 * rage);
      break;
    }
    case 'machinegun': {
      A.acc = (A.acc || 0) + dt;
      while (A.acc > 0.08) {
        A.acc -= 0.08;
        const a = Math.atan2(tgt.y - b.y, tgt.x - b.x) + (w.rng() - 0.5) * 0.35;
        w.enemyShot(b, 'shell', a, 210, b.dmg * 0.35);
      }
      if (A.t > 2.0) endAttack(b, 1.1 * rage);
      break;
    }
    case 'pounce3': {
      if (A.sub === 'leap') {
        b.x += Math.cos(A.la) * 340 * dt; b.y += Math.sin(A.la) * 340 * dt;
        A.lt -= dt;
        const hit = collideCircle(w.map, b, b.r);
        for (const p of w.players) if (!p.down && !p.dead && Math.hypot(p.x - b.x, p.y - b.y) < p.r + b.r) w.damagePlayer(p, b.dmg, b);
        if (A.lt <= 0 || hit) { A.sub = null; A.count++; A.next = A.t + 0.35; if (A.count >= 3) endAttack(b, 1.3 * rage); }
      } else if (A.sub === 'crouch') {
        if (A.t > A.ct) { A.sub = 'leap'; A.lt = 0.4; b.state = 'dash'; }
      } else if (!A.next || A.t > A.next) {
        A.la = Math.atan2(tgt.y - b.y, tgt.x - b.x); A.sub = 'crouch'; A.ct = A.t + 0.5; b.state = 'windup';
        b.facing = Math.cos(A.la) < 0 ? -1 : 1;
        w.addZone({ kind: 'warn_line', x: b.x, y: b.y, a: A.la, len: 136, wdt: b.r * 2, t: 0.5, cosmetic: true });
      }
      break;
    }
    case 'laser_sweep': {
      if (A.step === 0) {
        A.step = 1; A.base = w.rng() * TAU;
        for (let i = 0; i < 4; i++) w.addZone({ kind: 'warn_line', x: b.x, y: b.y, a: A.base + i * TAU / 4, len: 420, wdt: 12, t: 0.9, cosmetic: true });
      }
      if (A.step === 1 && A.t > 0.9) {
        A.step = 2;
        for (let i = 0; i < 4; i++) w.addZone({ kind: 'laser', x: b.x, y: b.y, a: A.base + i * TAU / 4, len: 420, wdt: 12, t: 0.45, dps: b.dmg * 2.2, owner: 'e' });
        w.emit({ type: 'sfx', s: 'laser_big', x: b.x, y: b.y }); w.emit({ type: 'shake', v: 6 });
      }
      if (A.step === 2 && A.t > 1.5) {
        A.step = 3;
        for (let i = 0; i < 4; i++) w.addZone({ kind: 'warn_line', x: b.x, y: b.y, a: A.base + TAU / 8 + i * TAU / 4, len: 420, wdt: 12, t: 0.8, cosmetic: true });
      }
      if (A.step === 3 && A.t > 2.3) {
        A.step = 4;
        for (let i = 0; i < 4; i++) w.addZone({ kind: 'laser', x: b.x, y: b.y, a: A.base + TAU / 8 + i * TAU / 4, len: 420, wdt: 12, t: 0.45, dps: b.dmg * 2.2, owner: 'e' });
        w.emit({ type: 'sfx', s: 'laser_big', x: b.x, y: b.y }); w.emit({ type: 'shake', v: 6 });
      }
      if (A.t > 3.0) endAttack(b, 1.0 * rage);
      break;
    }
    default: endAttack(b, 1);
  }
}

// ---------------------------------------------------------------- Gato Chefão controlado por um jogador (modo "Seja o Chefão")
export function triggerPlayerBossSkill(w, b, cb, slot, kit) {
  if (!b || b.dead || b.atk) return false;
  const cdKey = slot === 1 ? 'cd1' : slot === 2 ? 'cd2' : 'cd3';
  const sk = slot === 1 ? kit.s1 : slot === 2 ? kit.s2 : kit.s3;
  if (!sk || cb[cdKey] > 0) return false;
  cb[cdKey] = sk.cd;
  const aim = cb.inp.aim || 0;
  const tx = b.x + Math.cos(aim) * 145, ty = b.y + Math.sin(aim) * 145;
  if (sk.atk === 'player_tp') {
    w.emit({ type: 'puff', x: b.x, y: b.y, c: '#40f0ff', big: true });
    let dx = cb.inp.mx || 0, dy = cb.inp.my || 0;
    if (Math.hypot(dx, dy) < 0.15) { dx = Math.cos(aim); dy = Math.sin(aim); }
    const l = Math.hypot(dx, dy) || 1;
    b.x = Math.max(24, Math.min(w.map.w - 24, b.x + (dx / l) * 150));
    b.y = Math.max(24, Math.min(w.map.h - 24, b.y + (dy / l) * 150));
    collideCircle(w.map, b, b.r);
    cb.tp = (cb.tp || 0) + 1;
    w.emit({ type: 'puff', x: b.x, y: b.y, c: '#40f0ff', big: true });
    ring(w, b, 14, 125, 'orb', 0, 0.65);
    w.emit({ type: 'sfx', s: 'orb', x: b.x, y: b.y });
    return true;
  }
  b.atk = { name: sk.atk, t: 0, step: 0, tx, ty, a: aim };
  b.facing = Math.cos(aim) < 0 ? -1 : 1;
  b.state = 'cast';
  if (sk.atk === 'charge' || sk.atk === 'dash_line') {
    b.atk.dur = sk.atk === 'charge' ? 0.55 : 0.35;
    w.addZone({ kind: 'warn_line', x: b.x, y: b.y, a: aim, len: sk.atk === 'charge' ? 280 : 230, wdt: b.r * 2, t: b.atk.dur, cosmetic: true });
  }
  if (sk.atk === 'pounce3') b.atk.count = 0;
  w.emit({ type: 'boss_atk', name: sk.atk });
  return true;
}

export function updatePlayerBoss(w, b, cb, kit, dt) {
  b.t += dt;
  b.flashT = Math.max(0, b.flashT - dt);
  b.atkCd = Math.max(0, b.atkCd - dt);
  cb.fireCd = Math.max(0, cb.fireCd - dt);
  cb.cd1 = Math.max(0, cb.cd1 - dt);
  cb.cd2 = Math.max(0, cb.cd2 - dt);
  cb.cd3 = Math.max(0, cb.cd3 - dt);
  b.castAnimT = Math.max(0, (b.castAnimT || 0) - dt);
  if (b.burnT > 0) { b.burnT -= dt; w.damageEnemy(b, b.burnDps * dt, b.burnBy, { noCrit: true, silent: true, dot: true }); if (b.dead) return; }
  b.markT = Math.max(0, b.markT - dt);
  if (b.frozenT > 0) b.frozenT = Math.max(0, b.frozenT - dt);
  if (b.stunT > 0) b.stunT = Math.max(0, b.stunT - dt);

  const frac = b.hp / b.maxHp;
  if (b.def.phases) {
    const ph = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
    if (ph !== b.phase) {
      b.phase = ph;
      w.emit({ type: 'phase', n: ph, name: b.def.name });
      w.emit({ type: 'shake', v: 6 });
      w.explodeAt(b.x, b.y, 75, 0, null, { knock: 220, color: '#ff60c0', enemyOnly: false, pushPlayers: true });
    }
  }
  if (b.def.armored && b.armor && frac < 0.5) {
    b.armor = false;
    w.emit({ type: 'msg', text: 'A BLINDAGEM DO TANQUE QUEBROU!', color: '#ffb040', big: true });
    w.explodeAt(b.x, b.y, 65, 0, null, { color: '#a0a0a0', dust: true });
    b.speed *= 1.3;
  }

  const aim = cb.inp.aim || 0;
  const aimTarget = w.nearestPlayer(b.x + Math.cos(aim) * 110, b.y + Math.sin(aim) * 110) || { x: b.x + Math.cos(aim) * 140, y: b.y + Math.sin(aim) * 140, vx: 0, vy: 0 };

  if (b.atk) {
    const wasAtk = b.atk;
    runAttack(w, b, dt, { x: b.x + Math.cos(aim) * 140, y: b.y + Math.sin(aim) * 140, vx: aimTarget.vx || 0, vy: aimTarget.vy || 0 }, 0.7);
    collideCircle(w.map, b, b.r);
    bossContact(w, b);
    if (wasAtk && !b.atk) cb.tp = (cb.tp || 0) + 1;
    return;
  }

  const slow = b.frozenT > 0 ? 0.65 : 1;
  if (cb.clientAuth && Number.isFinite(cb.inp.x) && Number.isFinite(cb.inp.y)) {
    b.x = Math.max(b.r, Math.min(w.map.w - b.r, cb.inp.x));
    b.y = Math.max(b.r, Math.min(w.map.h - b.r, cb.inp.y));
    b.vx = cb.inp.vx || 0; b.vy = cb.inp.vy || 0;
  } else {
    const sp = b.speed * slow;
    const k = 1 - Math.exp(-dt * 18);
    b.vx += ((cb.inp.mx || 0) * sp - b.vx) * k;
    b.vy += ((cb.inp.my || 0) * sp - b.vy) * k;
    b.x += b.vx * dt; b.y += b.vy * dt;
  }
  collideCircle(w.map, b, b.r);
  if (cb.inp.firing) b.facing = Math.cos(aim) < 0 ? -1 : 1;
  else if (Math.abs(b.vx) > 6) b.facing = b.vx < 0 ? -1 : 1;
  b.state = b.castAnimT > 0 ? 'cast' : 'move';
  bossContact(w, b);

  // Disparo primário contínuo mirando nos cachorros
  if (cb.inp.firing && cb.fireCd <= 0) {
    cb.fireCd = kit.fireCd * (b.phase >= 2 ? 0.85 : 1);
    b.castAnimT = 0.22;
    b.state = 'cast';
    switch (b.type) {
      case 'tanque_felino':
        w.enemyShot(b, 'shell', aim + (w.rng() - 0.5) * 0.22, 235, b.dmg * 0.42);
        break;
      case 'rainha':
        for (let i = -2; i <= 2; i++) w.enemyShot(b, 'star', aim + i * 0.14, 185, b.dmg * 0.55);
        w.emit({ type: 'sfx', s: 'orb', x: b.x, y: b.y });
        break;
      case 'gato_imperial':
        for (let i = -2; i <= 2; i++) w.enemyShot(b, 'orb', aim + i * 0.13, 175, b.dmg * 0.52);
        w.emit({ type: 'sfx', s: 'orb', x: b.x, y: b.y });
        break;
      case 'siames_sombra':
        for (let i = -1; i <= 1; i++) w.enemyShot(b, 'needle', aim + i * 0.11, 225, b.dmg * 0.5);
        break;
      case 'persa_gordo':
        for (let i = -2; i <= 2; i++) w.enemyShot(b, 'hairball', aim + i * 0.16, 165, b.dmg * 0.55);
        break;
      case 'gato_de_beco':
        for (let i = -1; i <= 1; i++) w.enemyShot(b, 'needle', aim + i * 0.18, 195, b.dmg * 0.62);
        break;
      default: // rei_maine
        for (let i = -1; i <= 1; i++) w.enemyShot(b, 'orb', aim + i * 0.16, 180, b.dmg * 0.65);
        w.emit({ type: 'sfx', s: 'orb', x: b.x, y: b.y });
        break;
    }
  }
}
