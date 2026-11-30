// Raridades usadas por cachorros, armas, cartas e itens.
export const RARITIES = {
  comum:    { id: 'comum',    name: 'Comum',    color: '#c8c8c8', glow: null,      tier: 0, weight: 100 },
  incomum:  { id: 'incomum',  name: 'Incomum',  color: '#5fd35f', glow: null,      tier: 1, weight: 55 },
  rara:     { id: 'rara',     name: 'Rara',     color: '#4aa3ff', glow: '#4aa3ff', tier: 2, weight: 26 },
  epica:    { id: 'epica',    name: 'Épica',    color: '#b55cff', glow: '#b55cff', tier: 3, weight: 11 },
  lendaria: { id: 'lendaria', name: 'Lendária', color: '#ffb020', glow: '#ffb020', tier: 4, weight: 4 },
  mitica:   { id: 'mitica',   name: 'Mítica',   color: '#ff4f8b', glow: '#ff4f8b', tier: 5, weight: 1.2 },
};

export const RARITY_ORDER = ['comum', 'incomum', 'rara', 'epica', 'lendaria', 'mitica'];

export function rarityTier(r) { return RARITIES[r]?.tier ?? 0; }
