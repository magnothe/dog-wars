// Roleta do Risco: aparece entre as ondas (a partir da onda 3). Custa ossinhos da partida
// e dá prêmios bem acima das cartas normais, mas ~40% das fatias invocam um CHEFE na próxima onda.
// Os bônus de prêmio vão em p.jack e somam POR CIMA dos tetos das cartas (CARD_CAPS).

export const GAMBLE_MIN_WAVE = 3;
export const gambleCost = wave => 50 + 10 * wave;

// peso = tamanho da fatia na roleta (soma 100 => peso vira % de chance)
export const GAMBLE_SLICES = [
  { id: 'jackpot', name: 'ARMA SUPREMA', desc: 'Sua arma vai para ★5 e evolui na hora!', color: '#ff4f8b', icon: '👑', weight: 5 },
  { id: 'boss', boss: true, name: 'CHEFE!', color: '#a01818', icon: '💀', weight: 10 },
  { id: 'fury', name: 'FÚRIA TOTAL', desc: '+50% de dano', color: '#ff7a1a', icon: '🔥', weight: 9 },
  { id: 'boss', boss: true, name: 'CHEFE!', color: '#a01818', icon: '💀', weight: 10 },
  { id: 'multi', name: 'CHUVA DE BALAS', desc: '+1 projétil e +20% de disparo', color: '#ffd040', icon: '🎯', weight: 9 },
  { id: 'boss', boss: true, name: 'CHEFE!', color: '#a01818', icon: '💀', weight: 10 },
  { id: 'titan', name: 'TITÃ', desc: '+40% de vida máxima, cura total e -10% de dano recebido', color: '#40d070', icon: '💪', weight: 10 },
  { id: 'boss', boss: true, name: 'CHEFE!', color: '#a01818', icon: '💀', weight: 10 },
  { id: 'storm', name: 'TURBO', desc: '+35% de disparo e -30% de recarga da habilidade', color: '#40b0ff', icon: '⚡', weight: 9 },
  { id: 'lucky', name: 'GOLPE DE SORTE', desc: '+12% de crítico e +50% de dano crítico', color: '#b070ff', icon: '🍀', weight: 9 },
  { id: 'pot', name: 'POTE DE OSSINHOS', desc: 'Devolve 3x o valor da aposta', color: '#e8c070', icon: '🦴', weight: 9 },
];

export const GAMBLE_BOSS_CHANCE = GAMBLE_SLICES.filter(s => s.boss).reduce((a, s) => a + s.weight, 0)
  / GAMBLE_SLICES.reduce((a, s) => a + s.weight, 0);

export function freshJack() {
  return { dmg: 0, rate: 0, hp: 0, proj: 0, crit: 0, critDmg: 0, cdr: 0, armor: 0 };
}
