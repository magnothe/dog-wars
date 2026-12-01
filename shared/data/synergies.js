// Sinergias: pegar duas cartas que combinam libera um bônus escondido (soma por cima dos tetos das cartas).
// need = lista de grupos; o jogador precisa de pelo menos uma carta de cada grupo.

export const SYNERGIES = [
  { id: 'berserk', name: 'Fúria Canina', icon: '😤', need: [['dmg', 'dmg2'], ['rate', 'rate2']], desc: '+10% de dano e +10% de disparo', bonus: { dmg: 0.10, rate: 0.10 } },
  { id: 'frostboom', name: 'Explosão Congelante', icon: '❄️', need: [['freeze'], ['explosive']], desc: 'Explosões da munição congelam os gatos e +4% de chance de explodir', bonus: { explosive: 0.04 }, flag: 'frostboom' },
  { id: 'piercerain', name: 'Chuva Perfurante', icon: '🎯', need: [['proj'], ['pierce']], desc: '+1 perfuração e +10% de dano', bonus: { pierce: 1, dmg: 0.10 } },
  { id: 'deadeye', name: 'Precisão Letal', icon: '👁️', need: [['crit'], ['critdmg']], desc: '+8% de crítico e +30% de dano crítico', bonus: { crit: 0.08, critDmg: 0.30 } },
  { id: 'wolfblood', name: 'Sangue de Lobo', icon: '🩸', need: [['lifesteal'], ['regen', 'hp']], desc: '+1 de roubo de vida e +0.8 de regeneração', bonus: { lifesteal: 1, regen: 0.8 } },
  { id: 'hedgehog', name: 'Ouriço Blindado', icon: '🦔', need: [['thorns'], ['armor']], desc: '+20 de dano de espinhos e -5% de dano recebido', bonus: { thorns: 20, armor: 0.05 } },
  { id: 'ghost', name: 'Fantasma', icon: '👻', need: [['speed'], ['dodge']], desc: '+8% de velocidade e -10% de recarga da esquiva', bonus: { speed: 0.08, dodgeCdr: 0.10 } },
  { id: 'jackpot', name: 'Sorte Grande', icon: '🍀', need: [['luck'], ['gold']], desc: '+20% de ossinhos e +30% de sorte', bonus: { gold: 0.20, luck: 0.30 } },
];
export const SYNERGY_MAP = Object.fromEntries(SYNERGIES.map(s => [s.id, s]));

export function synergiesFor(taken) {
  const has = new Set(taken || []);
  return SYNERGIES.filter(s => s.need.every(g => g.some(id => has.has(id))));
}

// cartas que completariam uma sinergia ainda não ativa (para destacar na escolha)
export function synergyHint(taken, cardId) {
  const has = new Set(taken || []);
  const active = new Set(synergiesFor(taken).map(s => s.id));
  for (const s of SYNERGIES) {
    if (active.has(s.id)) continue;
    const missing = s.need.filter(g => !g.some(id => has.has(id)));
    if (missing.length === 1 && missing[0].includes(cardId)) return s;
  }
  return null;
}

// ---------------------------------------------------------------- gatos elite com nome
export const ELITE_NAMES = ['Bigodes, o Terrível', 'Dona Frufru', 'Sr. Patinhas', 'Mingau Sombrio', 'Garfield Jr.', 'Chaninho Malvado', 'Tigrão de Sofá', 'Lady Arranhão',
  'Felícia Fúria', 'Barão Miau', 'Bolinha de Pelo', 'Capitão Ronrom', 'Marquesa Unha', 'Fofucho Cruel', 'Tom Ruivo', 'Princesa Sibilo'];
export const ELITE_AFFIXES = [
  { id: 'veloz', name: 'Veloz', color: '#80e0ff', speed: 1.5 },
  { id: 'gigante', name: 'Gigante', color: '#ffb040', hp: 2, r: 1.3 },
  { id: 'regen', name: 'Regenerador', color: '#80ff90', regen: 0.04 },
  { id: 'explosivo', name: 'Explosivo', color: '#ff6040', boomOnDeath: true },
  { id: 'vampiro', name: 'Vampiro', color: '#ff4080', vamp: true },
];
export const ELITE_AFFIX_MAP = Object.fromEntries(ELITE_AFFIXES.map(a => [a.id, a]));
