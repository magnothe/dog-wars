// Habilidades especiais exclusivas de cada cachorro.
// Cada função recebe (world, player, pow) — pow é o multiplicador de poder da habilidade.
import { DOGS } from '../data/dogs.js';

const dirOf = a => ({ x: Math.cos(a), y: Math.sin(a) });

export const ABILITIES = {
  sausage_rush(w, p, pow) {
    p.dashT = 0.5; p.dashSpeed = 400; p.dashDir = dirOf(p.aim); p.dashStopOnWall = false;
    p.dashHit = new Set(); p.dashDmg = 45 * pow; p.dashKind = 'rush';
    p.invulnT = Math.max(p.invulnT, 0.55);
    w.emit({ type: 'sfx', s: 'rush', x: p.x, y: p.y });
  },
  tiny_fury(w, p, pow) {
    p.buffs.frenzy = 4 * Math.min(1.6, pow);
    w.emit({ type: 'sfx', s: 'yip', x: p.x, y: p.y });
  },
  scent_mark(w, p, pow) {
    for (const e of w.enemiesNear(p.x, p.y, 240)) e.markT = 6 * pow;
    for (const k of w.pickups) if (k.kind === 'bone' || k.kind === 'xp') k.magnetTo = p.id;
    w.addZone({ kind: 'ring', x: p.x, y: p.y, r: 240, t: 0.6, color: '#ff4040' });
    w.emit({ type: 'sfx', s: 'sniff', x: p.x, y: p.y });
  },
  snort_cloud(w, p, pow) {
    for (let i = 0; i < 5; i++) {
      const d = 22 + i * 16, a = p.aim + (i % 2 ? 0.25 : -0.25) * (i ? 1 : 0);
      w.addZone({ kind: 'fart', x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, r: 18 + i * 3, t: 3.2, dps: 22 * pow, slow: 0.5, pid: p.id, color: '#b0d040' });
    }
    w.emit({ type: 'sfx', s: 'snort', x: p.x, y: p.y });
  },
  royal_butt(w, p, pow) {
    p.jumpT = 0.45; p.invulnT = Math.max(p.invulnT, 0.5); p.jumpPow = pow;
    w.emit({ type: 'sfx', s: 'jump', x: p.x, y: p.y });
  },
  style_burst(w, p, pow) {
    w.explodeAt(p.x, p.y, 92, 70 * pow, p, { knock: 170, color: '#ff80d0', style: true });
    w.emit({ type: 'sfx', s: 'sparkle_big', x: p.x, y: p.y });
  },
  tactics(w, p, pow) {
    for (const q of w.alivePlayers()) if (q === p || Math.hypot(q.x - p.x, q.y - p.y) < 150) {
      q.buffs.rate = 6 * Math.min(1.5, pow); q.buffs.rateMul = 1.8;
      q.buffs.speed = 6; q.buffs.speedMul = 1.2;
    }
    w.addZone({ kind: 'ring', x: p.x, y: p.y, r: 150, t: 0.5, color: '#40c0ff' });
    w.emit({ type: 'sfx', s: 'whistle', x: p.x, y: p.y });
  },
  brutal_charge(w, p, pow) {
    p.dashT = 0.36; p.dashSpeed = 330; p.dashDir = dirOf(p.aim); p.dashStopOnWall = true;
    p.dashHit = new Set(); p.dashDmg = 30 * pow; p.dashKind = 'charge'; p.dashPow = pow;
    p.invulnT = Math.max(p.invulnT, 0.45);
    w.emit({ type: 'sfx', s: 'growl', x: p.x, y: p.y });
  },
  frost_storm(w, p, pow) {
    for (const e of w.enemiesNear(p.x, p.y, 155)) {
      e.frozenT = Math.max(e.frozenT, e.boss ? 1.0 : 3 * Math.min(1.5, pow));
      w.damageEnemy(e, 20 * pow, p, { noCrit: true });
    }
    w.addZone({ kind: 'frost', x: p.x, y: p.y, r: 155, t: 0.8 });
    w.emit({ type: 'sfx', s: 'freeze', x: p.x, y: p.y });
  },
  best_friend(w, p, pow) {
    for (const q of w.players) {
      if (q.dead) continue;
      if (q === p || Math.hypot(q.x - p.x, q.y - p.y) < 160) {
        if (!q.down) w.healPlayer(q, q.maxHp * 0.4 * Math.min(1.5, pow));
        q.buffs.dmg = 6; q.buffs.dmgMul = 1.4;
      }
    }
    w.addZone({ kind: 'ring', x: p.x, y: p.y, r: 160, t: 0.6, color: '#ffd040' });
    w.emit({ type: 'sfx', s: 'heal', x: p.x, y: p.y });
  },
  fire_hose(w, p, pow) {
    p.hoseT = 2.6; p.hoseA = p.aim; p.hosePow = pow; p.hoseAcc = 0;
    w.emit({ type: 'sfx', s: 'water', x: p.x, y: p.y });
  },
  attack_command(w, p, pow) {
    for (let i = 0; i < 3; i++) {
      const a = p.aim + (i - 1) * 0.9;
      w.addAlly({ kind: 'shepherd', x: p.x + Math.cos(a) * 16, y: p.y + Math.sin(a) * 16, t: 9, owner: p.id, dmg: 14 * pow, speed: 135 });
    }
    w.emit({ type: 'sfx', s: 'bark_big', x: p.x, y: p.y });
  },
  devastating_bite(w, p, pow) {
    let best = null, bestScore = -1;
    for (const e of w.enemiesNear(p.x, p.y, 220)) {
      if (e.invis) continue;
      const a = Math.atan2(e.y - p.y, e.x - p.x);
      let da = Math.abs(((a - p.aim + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const score = (da < 0.7 ? 2 : 0.5) * (e.hp + 10) / (1 + Math.hypot(e.x - p.x, e.y - p.y) / 200);
      if (score > bestScore) { bestScore = score; best = e; }
    }
    if (best) {
      const a = Math.atan2(p.y - best.y, p.x - best.x);
      w.teleportPlayer(p, best.x + Math.cos(a) * (best.r + 8), best.y + Math.sin(a) * (best.r + 8));
      w.damageEnemy(best, 220 * pow * p.dmgMul, p, { forceCrit: true });
      best.stunT = Math.max(best.stunT, best.boss ? 0.4 : 1.2);
      w.addZone({ kind: 'bite', x: best.x, y: best.y, r: best.r + 6, t: 0.35 });
      p.invulnT = Math.max(p.invulnT, 0.5);
    } else {
      p.dashT = 0.2; p.dashSpeed = 320; p.dashDir = dirOf(p.aim); p.dashHit = new Set(); p.dashDmg = 60 * pow; p.dashKind = 'rush';
    }
    w.emit({ type: 'sfx', s: 'bite', x: p.x, y: p.y });
  },
  lightspeed(w, p, pow) {
    p.buffs.speed = 5; p.buffs.speedMul = 1.9; p.trailT = 5; p.trailPow = pow; p.trailAcc = 0;
    w.emit({ type: 'sfx', s: 'zap', x: p.x, y: p.y });
  },
  sentry(w, p, pow) {
    w.addAlly({ kind: 'turret', x: p.x + Math.cos(p.aim) * 14, y: p.y + Math.sin(p.aim) * 14, t: 12, owner: p.id, dmg: 9 * pow, cd: 0 });
    w.emit({ type: 'sfx', s: 'build', x: p.x, y: p.y });
  },
  samurai_spin(w, p, pow) {
    p.spinT = 0.9; p.spinHits = 0; p.spinPow = pow;
    w.emit({ type: 'sfx', s: 'slash', x: p.x, y: p.y });
  },
  canine_rescue(w, p, pow) {
    w.healPlayer(p, p.maxHp * 0.5 * Math.min(1.5, pow));
    for (const q of w.players) {
      if (q.dead) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (q === p || d < 150) {
        if (q.down) w.revivePlayer(q, p, 0.5);
        q.shieldT = 4 * Math.min(1.5, pow);
      }
    }
    w.addZone({ kind: 'ring', x: p.x, y: p.y, r: 150, t: 0.6, color: '#ffffff' });
    w.emit({ type: 'sfx', s: 'heal', x: p.x, y: p.y });
  },
  fluff_vortex(w, p, pow) {
    p.vortexT = 3; p.vortexPow = pow; p.invulnT = Math.max(p.invulnT, 3);
    w.emit({ type: 'sfx', s: 'vortex', x: p.x, y: p.y });
  },
  such_luck(w, p, pow) {
    p.buffs.crit = 7; p.buffs.gold2 = 7;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      w.spawnProj({ owner: 'p', pid: p.id, kind: 'coin', x: p.x, y: p.y - 3, vx: Math.cos(a) * 210, vy: Math.sin(a) * 210, dmg: 22 * pow,
        life: 0.9, r: 3, explode: { r: 20, dmg: 16 * pow, color: '#ffd040' } });
    }
    w.emit({ type: 'sfx', s: 'coins', x: p.x, y: p.y });
  },
  jeitinho(w, p, pow) {
    const pool = DOGS.filter(d => d.ability.id !== 'jeitinho');
    const pick = pool[Math.floor(w.rng() * pool.length)];
    ABILITIES[pick.ability.id](w, p, pow * 1.3);
    w.emit({ type: 'msg', pid: p.id, text: `JEITINHO: ${pick.ability.name.toUpperCase()}!`, color: '#ffb040' });
  },
};

// Efeitos contínuos das habilidades (rodam a cada tick no servidor/simulação)
export function tickAbilities(w, p, dt) {
  if (p.dashT > 0 && p.dashHit) {
    for (const e of w.enemiesNear(p.x, p.y, p.r + 16)) {
      if (p.dashHit.has(e.id) || e.invis) continue;
      if (Math.hypot(e.x - p.x, e.y - p.y) > p.r + e.r + 5) continue;
      p.dashHit.add(e.id);
      w.damageEnemy(e, p.dashDmg * p.dmgMul, p, {});
      const side = (Math.random() < 0.5 ? 1 : -1);
      w.knock(e, -p.dashDir.y * side * 160 + p.dashDir.x * 80, p.dashDir.x * side * 160 + p.dashDir.y * 80);
    }
  }
  if (p.dashKind === 'charge' && p.dashT <= 0 && p.dashHit) {
    w.explodeAt(p.x, p.y, 62, 60 * (p.dashPow || 1), p, { knock: 190, color: '#d0a060', dust: true });
    w.emit({ type: 'shake', v: 5 });
    p.dashKind = null; p.dashHit = null;
  } else if (p.dashT <= 0 && p.dashHit) { p.dashHit = null; p.dashKind = null; }

  if (p.jumpPow && p.jumpT <= 0) {
    const pow = p.jumpPow; p.jumpPow = 0;
    w.explodeAt(p.x, p.y, 82, 50 * pow, p, { knock: 150, color: '#ffe0a0', dust: true });
    for (const e of w.enemiesNear(p.x, p.y, 82)) e.stunT = Math.max(e.stunT, e.boss ? 0.3 : 1.3);
    w.emit({ type: 'shake', v: 6 });
    w.emit({ type: 'sfx', s: 'slam', x: p.x, y: p.y });
  }
  if (p.hoseT > 0) {
    p.hoseT -= dt; p.hoseA += dt * 7; p.hoseAcc += dt;
    while (p.hoseAcc > 0.04) {
      p.hoseAcc -= 0.04;
      for (const off of [0, Math.PI]) {
        const a = p.hoseA + off;
        w.spawnProj({ owner: 'p', pid: p.id, kind: 'water', x: p.x, y: p.y - 3, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260,
          dmg: 6 * p.hosePow * p.dmgMul, life: 0.45, r: 3, pierce: 2, knock: 110 });
      }
    }
  }
  if (p.trailT > 0) {
    p.trailT -= dt; p.trailAcc += dt;
    if (p.trailAcc > 0.06) {
      p.trailAcc = 0;
      w.addZone({ kind: 'spark', x: p.x, y: p.y, r: 10, t: 0.8, dps: 32 * p.trailPow * p.dmgMul, pid: p.id });
    }
  }
  if (p.vortexT > 0) {
    for (const e of w.enemiesNear(p.x, p.y, 135)) {
      const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
      const pull = e.boss ? 25 : 130;
      e.x += dx / d * pull * dt; e.y += dy / d * pull * dt;
      if (d < 34) w.damageEnemy(e, 45 * p.vortexPow * p.dmgMul * dt, p, { noCrit: true, silent: true, dot: true });
    }
  }
  if (p.spinT > 0) {
    const elapsed = 0.9 - p.spinT;
    if (p.spinHits < 3 && elapsed >= p.spinHits * 0.3) {
      p.spinHits++;
      for (const e of w.enemiesNear(p.x, p.y, 62)) {
        w.damageEnemy(e, 40 * p.spinPow * p.dmgMul, p, {});
        const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1;
        w.knock(e, dx / d * 90, dy / d * 90);
      }
      w.addZone({ kind: 'slash', x: p.x, y: p.y, r: 62, t: 0.22, a: p.spinHits * 2.1 });
      w.emit({ type: 'sfx', s: 'slash', x: p.x, y: p.y });
    }
  }
}
