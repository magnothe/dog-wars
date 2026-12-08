// Composição das ondas e curva de dificuldade.
import { CATS, BOSSES } from '../data/cats.js';

const MAIN_BOSSES = ['rei_maine', 'gato_imperial', 'tanque_felino', 'rainha'];
const MINI_BOSSES = ['gato_de_beco', 'persa_gordo', 'siames_sombra'];

// peso base de cada raça na composição das ondas
const BASE_WEIGHT = {
  laranja: 10, malhado: 6, siames: 6, persa: 5, maine_coon: 3, bengal: 4, preto: 4, sphynx: 3, scottish: 4,
  angora: 2, azul_russo: 2, british: 2, branco: 2.5, ragdoll: 3, tricolor: 3, robo: 2,
};

// heat = "cheiro de sorte": prêmios bons da Roleta do Risco (por jogador) deixam as ondas seguintes mais fortes
export function scaling(n, players, heat = 0) {
  const k = n - 1;
  const np = Math.max(1, players);
  const h = Math.max(0, Math.min(15, heat)); // limite para o modo sem fim não virar impossível
  const dmg = (1 + 0.06 * k) * (1 + 0.05 * h);
  const m = Math.max(0, n - 4);
  return {
    hp: (1 + 0.13 * k + 0.008 * k * k) * (1 + 0.55 * (np - 1)) * (1 + 0.12 * h),
    dmg,
    speed: Math.min(1.5, 1 + 0.014 * k),
    atk: Math.max(0.5, 1 - 0.015 * k - 0.01 * h),
    count: (1 + 0.5 * (np - 1)) * (1 + 0.06 * h),
    // Chefes resistentes e crescendo desde as primeiras ondas (1.505 = 2.15 com 30% a menos de vida).
    // A "escada" de vida entre chefes (world.spawnEnemy) parte deste valor, então todo chefe fica 30% mais fraco.
    bossHp: 1.505 * (1 + 0.25 * k + 0.018 * k * k) * (1 + 0.85 * (np - 1)) * (1 + 0.1 * h), // sorte da roleta pesa menos na vida dos chefes
    bossDmg: dmg * 1.2,
  };
}

export function bossForWave(n, mapDef, ev) {
  const every = ev.bossEvery || mapDef.bossEvery || 0;
  if (every && every !== 10) {
    if (n % every !== 0) return null;
    const idx = n / every;
    if (idx % 2 === 1 && every < 5) return MINI_BOSSES[Math.floor(idx / 2) % MINI_BOSSES.length];
    return MAIN_BOSSES[Math.floor((idx - 1) / (every < 5 ? 2 : 1)) % MAIN_BOSSES.length];
  }
  if (n % 10 === 0) return MAIN_BOSSES[(n / 10 - 1) % MAIN_BOSSES.length];
  if (n % 10 === 5) return MINI_BOSSES[Math.floor(n / 10) % MINI_BOSSES.length];
  return null;
}

// Retorna { queue: [{ type, at, group }], boss, duration }
export function buildWave(n, mapDef, ev, players, rng, heat = 0) {
  const sc = scaling(n, players, heat);
  const boss = bossForWave(n, mapDef, ev);
  let budget = (12 + n * 6.2 + n * n * 0.2) * sc.count * (ev.countMul || 1);
  if (boss) budget *= BOSSES.find(b => b.id === boss)?.mini ? 0.55 : 0.4;

  let pool;
  if (ev.only) pool = CATS.filter(c => ev.only.includes(c.id));
  else if (n === 1) pool = CATS.filter(c => c.id === 'laranja');
  else if (n === 2) pool = CATS.filter(c => c.id === 'laranja' || c.id === 'malhado');
  else pool = CATS.filter(c => (c.minWave || 1) <= n && !(c.id === 'robo' && n < 16 && mapDef.id !== 'lab'));
  if (mapDef.id === 'lab' && n >= 6 && !pool.find(c => c.id === 'robo')) pool.push(CATS.find(c => c.id === 'robo'));

  const weights = pool.map(c => {
    let wgt = BASE_WEIGHT[c.id] || 2;
    if ((c.minWave || 1) === n) wgt *= 3.5; // raça recém-introduzida em destaque
    if (mapDef.bias && mapDef.bias[c.id]) wgt *= mapDef.bias[c.id];
    if (ev.bias && ev.bias[c.id]) wgt *= ev.bias[c.id];
    if (c.id === 'laranja' && n > 12) wgt *= 0.6;
    return [c, wgt];
  });

  const queue = [];
  const duration = Math.min(55, 16 + n * 1.4);
  // garante a introdução das raças novas exigidas pela progressão
  const intro = { 3: 'siames', 4: 'maine_coon' }[n];
  while (budget > 0) {
    let c = intro && !queue.find(q => q.type === intro) ? pool.find(p => p.id === intro) : rng.weighted(weights);
    if (!c) c = pool[0];
    const cost = Math.max(0.6, c.score / 10);
    const group = c.behavior === 'swarm' ? rng.int(3, 6) : (c.hp > 80 ? 1 : rng.int(1, 3));
    const at = Math.pow(rng(), 1.25) * duration;
    queue.push({ type: c.id, at, group });
    budget -= cost * group;
  }
  queue.sort((a, b) => a.at - b.at);
  return { queue, boss, duration };
}

// Onda em que a partida é "vencida" (depois dá para continuar no modo sem fim)
export const VICTORY_WAVE = 20;

export function xpForLevel(level) { return Math.round(6 + level * 4 + Math.pow(level, 1.7)); }
