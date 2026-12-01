// Progressão: Passe de Temporada (grátis), Maestria por cachorro e conquistas extras.

// ---------------------------------------------------------------- Passe de Temporada
// Uma temporada por mês. 30 níveis, 300 XP cada. XP vem das partidas.
export const SEASON_LEVELS = 30;
export const SEASON_XP_PER_LEVEL = 300;
export function seasonId(d = new Date()) { return d.toISOString().slice(0, 7); } // 'AAAA-MM'
export function seasonName(id) {
  const [y, m] = String(id).split('-').map(Number);
  const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  return `Temporada de ${meses[(m || 1) - 1]} ${y || ''}`.trim();
}
export function seasonEndsAt(d = new Date()) { return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); }

// recompensa de cada nível (1..30)
export const SEASON_REWARDS = Array.from({ length: SEASON_LEVELS }, (_, i) => {
  const lv = i + 1;
  const special = {
    5: { hat: 'party' }, 10: { dance: 'wiggle' }, 15: { hat: 'viking' }, 20: { dance: 'point' },
    25: { hat: 'tophat' }, 30: { dance: 'spin', bones: 3000 },
  }[lv];
  return { lv, ...(special || { bones: 100 + lv * 25 }) };
});

// XP de uma partida
export function runXp(sum) {
  let xp = 30 + (sum.waveCleared || 0) * 12 + Math.floor((sum.kills || 0) / 3) + (sum.bossKills || 0) * 40 + (sum.bosses || 0) * 10;
  if (sum.won) xp += 150;
  if (sum.mode === 'daily') xp += 60;
  if (sum.king) xp = 80 + (sum.wave || 0) * 15 + (sum.kingWon ? 150 : 0);
  return Math.min(1500, Math.round(xp));
}

// ---------------------------------------------------------------- Maestria por cachorro
// XP acumulado por cachorro -> nível 1..10
export const MASTERY_XP = [0, 200, 500, 900, 1400, 2000, 2800, 3800, 5000, 6500];
export const MASTERY_MAX = MASTERY_XP.length;
export function masteryLevel(xp = 0) { let lv = 1; for (let i = 0; i < MASTERY_XP.length; i++) if (xp >= MASTERY_XP[i]) lv = i + 1; return lv; }
export const MASTERY_PERKS = [
  { lv: 3, desc: '+3% de dano com este cachorro' },
  { lv: 5, desc: '+500 ossinhos' },
  { lv: 6, desc: '+5% de vida máxima com este cachorro' },
  { lv: 8, desc: '-8% de recarga da habilidade com este cachorro' },
  { lv: 10, desc: 'Pelagem DOURADA brilhante (ative no Canil)' },
];
// bônus em partida (vale no servidor também: só depende do nível enviado no loadout)
export function masteryBonus(lv = 1) {
  return { dmg: lv >= 3 ? 0.03 : 0, hp: lv >= 6 ? 0.05 : 0, cdr: lv >= 8 ? 0.08 : 0, gold: lv >= 10 };
}
