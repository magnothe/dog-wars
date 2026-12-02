// Modos de jogo e mutadores (modificadores escolhidos antes da partida).
import { hashString } from '../sim/rng.js';

export const MODES = [
  { id: 'classic', name: 'Clássico', icon: '🐾', desc: 'Sobreviva às ondas. Vença na onda 20 ou continue no modo sem fim.', victoryWave: 20, solo: true, online: true },
  { id: 'bossrush', name: 'Modo Chefão', icon: '👑', desc: 'Só chefes, um atrás do outro, com uma carta entre cada. Vença os 8 chefes!', victoryWave: 8, solo: true, online: true },
  { id: 'defense', name: 'Defesa da Casinha', icon: '🏠', desc: 'Os gatos querem destruir a casinha no meio do mapa. Se ela cair, acabou! Vença na onda 15.', victoryWave: 15, solo: true, online: true },
  { id: 'race', name: 'Corrida de Ossos', icon: '🦴', desc: '3 minutos para juntar mais ossinhos que os amigos. Cada um fica com o que pegar!', timeLimit: 180, solo: true, online: true },
  { id: 'daily', name: 'Desafio Diário', icon: '📅', desc: 'Mesmo mapa e mutadores para todo mundo hoje. Vá o mais longe que puder e entre no ranking do dia!', solo: true, online: false },
  { id: 'catboss', name: 'Seja o Chefão', icon: '😾', desc: 'Uma pessoa controla um Gato Chefão gigante (anda, mira e solta poderes) para caçar e matar os cachorros! Jogue com amigos ou solo contra matilha IA.', victoryWave: 5, solo: true, online: true },
  { id: 'versus', name: 'Versus: Rei dos Gatos', icon: '😼', desc: 'O anfitrião vira o Rei dos Gatos e escolhe quais gatos soltar. Os cachorros vencem se aguentarem 10 rodadas.', victoryWave: 10, solo: false, online: true, minPlayers: 2 },
];
export const MODE_MAP = Object.fromEntries(MODES.map(m => [m.id, m]));
export const cleanMode = m => (MODE_MAP[m] ? m : 'classic');

// Mutadores: deixam a partida mais difícil em troca de mais ossinhos
export const MUTATORS = [
  { id: 'fast', name: 'Gatos Turbinados', icon: '💨', desc: 'Gatos 40% mais rápidos', bonus: 0.3, mods: { enemySpeedMul: 1.4 } },
  { id: 'horde', name: 'Horda', icon: '🐈', desc: '60% mais gatos por onda', bonus: 0.4, mods: { countMul: 1.6 } },
  { id: 'tanky', name: 'Gatos Parrudos', icon: '🛡️', desc: 'Gatos com 50% mais vida', bonus: 0.35, mods: { enemyHpMul: 1.5 } },
  { id: 'glass', name: 'Canhão de Vidro', icon: '💥', desc: 'Você causa +50% de dano, mas tem metade da vida', bonus: 0.3, mods: { dmgMul: 1.5, hpMul: 0.5 } },
  { id: 'noheal', name: 'Sem Petiscos', icon: '🚫', desc: 'Nenhuma cura (corações, regeneração e cartas de cura)', bonus: 0.4, mods: { noHeal: true } },
  { id: 'bossy', name: 'Chefes Toda Hora', icon: '😾', desc: 'Um chefe a cada 3 ondas', bonus: 0.5, mods: { bossEvery: 3 } },
  { id: 'dark', name: 'Apagão', icon: '🌑', desc: 'O mapa fica bem escuro', bonus: 0.15, mods: { ambient: 0.62 } },
];
export const MUTATOR_MAP = Object.fromEntries(MUTATORS.map(m => [m.id, m]));
export const cleanMutators = list => [...new Set((Array.isArray(list) ? list : []).filter(id => MUTATOR_MAP[id]))].slice(0, MUTATORS.length);

// junta os mods dos mutadores nos mods da partida (multiplicando os que são multiplicadores)
export function applyMutators(ev, list) {
  let bonus = 0;
  for (const id of cleanMutators(list)) {
    const m = MUTATOR_MAP[id];
    bonus += m.bonus;
    for (const [k, v] of Object.entries(m.mods)) {
      if (typeof v === 'number' && k.endsWith('Mul')) ev[k] = (ev[k] || 1) * v;
      else if (k === 'ambient') ev[k] = Math.max(ev[k] || 0, v);
      else ev[k] = v;
    }
  }
  if (bonus) ev.boneMul = (ev.boneMul || 1) * (1 + bonus);
  return bonus;
}

// ---------------------------------------------------------------- Desafio Diário
export function dayKeyUTC(d = new Date()) { return d.toISOString().slice(0, 10); }
// mapa, semente e 2 mutadores iguais para todo mundo no mesmo dia
export function dailySetup(day = dayKeyUTC(), mapIds = ['park', 'city', 'factory', 'desert', 'lab', 'castle']) {
  const h = hashString('dogwars-daily-' + day) >>> 0;
  const mapId = mapIds[h % mapIds.length];
  const pool = MUTATORS.filter(m => m.id !== 'dark').map(m => m.id);
  const a = pool[(h >>> 4) % pool.length];
  let b = pool[(h >>> 9) % pool.length];
  if (b === a) b = pool[(pool.indexOf(a) + 1) % pool.length];
  return { day, seed: h % 1000000000, mapId, mutators: [a, b] };
}

// ordem dos chefes no Modo Chefão
export const BOSS_RUSH = ['gato_de_beco', 'rei_maine', 'persa_gordo', 'gato_imperial', 'siames_sombra', 'tanque_felino', 'gato_de_beco', 'rainha'];

// ---------------------------------------------------------------- Versus: Rei dos Gatos
// custo em energia de cada gato (energia por rodada: 40 + 12 x rodada)
export const kingCost = c => Math.max(2, Math.round(c.score / 3));
// gatos liberados para o Rei na rodada n (um pouco à frente da progressão normal)
export const kingUnlocked = (c, n) => (c.minWave || 1) <= n + 2;
export const KING_BOSSES = (n) => (n < 6 ? ['gato_de_beco', 'persa_gordo', 'siames_sombra'] : n < 9 ? ['rei_maine', 'gato_imperial', 'tanque_felino'] : ['rei_maine', 'gato_imperial', 'tanque_felino', 'rainha']);

// ---------------------------------------------------------------- Seja o Chefão: chefes controláveis pelo jogador
export const PLAYABLE_BOSSES = [
  { id: 'rei_maine', name: 'Rei Maine Coon', role: 'Colosso Brutal', fireCd: 0.44, speed: 68, hpMul: 1.05,
    primary: 'Garra Tripla', s1: { name: 'Patada Sísmica', cd: 5.5, atk: 'paw_slam' }, s2: { name: 'Investida Real', cd: 5.0, atk: 'charge' }, s3: { name: 'Chamar Gangue', cd: 10.5, atk: 'summon' } },
  { id: 'rainha', name: 'Rainha dos Gatos', role: 'Soberana Letal', fireCd: 0.42, speed: 76, hpMul: 1.0,
    primary: 'Leque Real', s1: { name: 'Lasers Reais', cd: 7.0, atk: 'laser_sweep' }, s2: { name: 'Rasante Real', cd: 4.5, atk: 'dash_line' }, s3: { name: 'Guarda Real', cd: 11.0, atk: 'summon_guard' } },
  { id: 'tanque_felino', name: 'Tanque Felino', role: 'Blindado Pesado', fireCd: 0.14, speed: 58, hpMul: 1.15,
    primary: 'Metralhadora', s1: { name: 'Canhão Duplo', cd: 5.5, atk: 'cannon' }, s2: { name: 'Atropelar', cd: 5.5, atk: 'charge' }, s3: { name: 'Chuva de Mísseis', cd: 10.0, atk: 'missiles' } },
  { id: 'gato_imperial', name: 'Gato Imperial', role: 'Mago Cósmico', fireCd: 0.4, speed: 72, hpMul: 0.95,
    primary: 'Rajada Cósmica', s1: { name: 'Anéis Astrais', cd: 6.0, atk: 'aoe_rings' }, s2: { name: 'Teleporte', cd: 5.0, atk: 'player_tp' }, s3: { name: 'Espiral Cósmica', cd: 10.5, atk: 'orb_spiral' } },
  { id: 'siames_sombra', name: 'Siamês Sombra', role: 'Assassino Veloz', fireCd: 0.28, speed: 98, hpMul: 0.82,
    primary: 'Agulhas Sombrias', s1: { name: 'Anel de Garras', cd: 4.8, atk: 'claw_ring' }, s2: { name: 'Corte Sombra', cd: 3.6, atk: 'dash_line' }, s3: { name: 'Clones Sombrios', cd: 9.5, atk: 'clone' } },
  { id: 'persa_gordo', name: 'Duque Persa', role: 'Artilheiro Real', fireCd: 0.46, speed: 62, hpMul: 1.0,
    primary: 'Bolas de Pelo', s1: { name: 'Anel de Pelo', cd: 5.2, atk: 'hairball_ring' }, s2: { name: 'Investida Fofa', cd: 5.0, atk: 'charge' }, s3: { name: 'Servos Felinos', cd: 9.5, atk: 'summon_small' } },
  { id: 'gato_de_beco', name: 'Gato de Beco', role: 'Brutamontes', fireCd: 0.34, speed: 80, hpMul: 0.92,
    primary: 'Garras de Rua', s1: { name: 'Salto Triplo', cd: 5.8, atk: 'pounce3' }, s2: { name: 'Arrancada', cd: 4.2, atk: 'dash_line' }, s3: { name: 'Gangue do Beco', cd: 9.5, atk: 'summon' } },
];
export const PLAYABLE_BOSS_MAP = Object.fromEntries(PLAYABLE_BOSSES.map(b => [b.id, b]));
export const cleanBossType = id => (PLAYABLE_BOSS_MAP[id] ? id : 'rei_maine');
