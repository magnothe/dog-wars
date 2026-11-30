// Cartas de melhoria escolhidas durante a partida (entre ondas e ao subir de nível).
// `apply(p)` altera os modificadores do jogador (p.mods). Todas acumulam, com tetos
// definidos em shared/sim/world.js -> computeStats para manter o equilíbrio.

export const CARDS = [
  { id: 'dmg', name: 'Dentes Afiados', rarity: 'comum', icon: 'fang', desc: '+20% de dano', apply: m => { m.dmg += 0.20; } },
  { id: 'dmg2', name: 'Mandíbula de Aço', rarity: 'rara', icon: 'fang', desc: '+35% de dano', apply: m => { m.dmg += 0.35; } },
  { id: 'speed', name: 'Patas Ligeiras', rarity: 'comum', icon: 'paw', desc: '+15% de velocidade de movimento', apply: m => { m.speed += 0.15; } },
  { id: 'rate', name: 'Gatilho Nervoso', rarity: 'comum', icon: 'bolt', desc: '+20% de velocidade de disparo', apply: m => { m.rate += 0.20; } },
  { id: 'rate2', name: 'Cafeína Canina', rarity: 'rara', icon: 'bolt', desc: '+35% de velocidade de disparo', apply: m => { m.rate += 0.35; } },
  { id: 'range', name: 'Focinho Longo', rarity: 'comum', icon: 'eye', desc: '+25% de alcance', apply: m => { m.range += 0.25; } },
  { id: 'hp', name: 'Ração Reforçada', rarity: 'comum', icon: 'heart', desc: '+20% de vida máxima (e cura o bônus)', apply: (m, p) => { m.hp += 0.20; p._healPct = 0.2; } },
  { id: 'heal', name: 'Petisco Mágico', rarity: 'comum', icon: 'heart', desc: 'Recupera 60% da vida agora', apply: (m, p) => { p._healPct = 0.6; } },
  { id: 'regen', name: 'Lambida Curativa', rarity: 'incomum', icon: 'heart', desc: 'Regenera +1.2 de vida por segundo', apply: m => { m.regen += 1.2; } },
  { id: 'proj', name: 'Tiro Múltiplo', rarity: 'epica', icon: 'multi', desc: '+1 projétil por disparo', apply: m => { m.proj += 1; } },
  { id: 'crit', name: 'Olho de Águia', rarity: 'incomum', icon: 'star', desc: '+10% de chance de crítico', apply: m => { m.crit += 0.10; } },
  { id: 'critdmg', name: 'Golpe Brutal', rarity: 'rara', icon: 'star', desc: '+50% de dano crítico', apply: m => { m.critDmg += 0.5; } },
  { id: 'luck', name: 'Trevo de 4 Patas', rarity: 'incomum', icon: 'clover', desc: '+30% de sorte (itens e cartas mais raros)', apply: m => { m.luck += 0.3; } },
  { id: 'magnet', name: 'Focinho Magnético', rarity: 'comum', icon: 'magnet', desc: '+60% de raio para coletar ossinhos', apply: m => { m.magnet += 0.6; } },
  { id: 'pierce', name: 'Projéteis Perfurantes', rarity: 'rara', icon: 'arrow', desc: 'Projéteis atravessam +1 gato', apply: m => { m.pierce += 1; } },
  { id: 'cdr', name: 'Treinamento Intenso', rarity: 'incomum', icon: 'clock', desc: '-20% de recarga da habilidade', apply: m => { m.cdr += 0.2; } },
  { id: 'dodge', name: 'Rolamento Ninja', rarity: 'incomum', icon: 'wind', desc: '-30% de recarga da esquiva', apply: m => { m.dodgeCdr += 0.3; } },
  { id: 'lifesteal', name: 'Vampiro Canino', rarity: 'rara', icon: 'drop', desc: 'Cada gato derrotado cura 2 de vida', apply: m => { m.lifesteal += 2; } },
  { id: 'thorns', name: 'Coleira de Espinhos', rarity: 'incomum', icon: 'spike', desc: 'Gatos que te tocam levam 25 de dano', apply: m => { m.thorns += 25; } },
  { id: 'armor', name: 'Colete Canino', rarity: 'incomum', icon: 'shield', desc: '-12% de dano recebido', apply: m => { m.armor += 0.12; } },
  { id: 'gold', name: 'Osso de Ouro', rarity: 'incomum', icon: 'bone', desc: '+30% de ossinhos ganhos', apply: m => { m.gold += 0.3; } },
  { id: 'explosive', name: 'Munição Explosiva', rarity: 'epica', icon: 'boom', desc: '15% de chance de o projétil explodir', apply: m => { m.explosive += 0.15; } },
  { id: 'freeze', name: 'Munição Gelada', rarity: 'rara', icon: 'snow', desc: '10% de chance de congelar o gato por 1.5s', apply: m => { m.freeze += 0.10; } },
  { id: 'size', name: 'Calibre Grosso', rarity: 'incomum', icon: 'multi', desc: 'Projéteis 30% maiores e +10% dano', apply: m => { m.psize += 0.3; m.dmg += 0.1; } },
  { id: 'abilitydmg', name: 'Fúria Ancestral', rarity: 'rara', icon: 'paw', desc: '+40% de poder da habilidade especial', apply: m => { m.abilityPow += 0.4; } },
  { id: 'revive', name: 'Faro de Resgate', rarity: 'incomum', icon: 'heart', desc: 'Revive aliados 50% mais rápido e com mais vida', apply: m => { m.reviveSpeed += 0.5; }, coopOnly: true },
];

export const CARD_MAP = Object.fromEntries(CARDS.map(c => [c.id, c]));

export function freshMods() {
  return { dmg: 0, speed: 0, rate: 0, range: 0, hp: 0, regen: 0, proj: 0, crit: 0, critDmg: 0, luck: 0, magnet: 0,
    pierce: 0, cdr: 0, dodgeCdr: 0, lifesteal: 0, thorns: 0, armor: 0, gold: 0, explosive: 0, freeze: 0, psize: 0,
    abilityPow: 0, reviveSpeed: 0 };
}
