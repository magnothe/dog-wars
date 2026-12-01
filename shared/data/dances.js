// Danças (compradas com ossinhos na loja). Cada dança usa uma animação desenhada para cada cachorro
// (folhas assets_src/sheets/dance_<cachorro>.jpg -> anims dance_* no atlas). Qualquer movimento ou tiro interrompe.

export const DANCES = [
  { id: 'step', name: 'Passinho', anim: 'dance_step', fps: 7, price: 0, icon: '🐾', desc: 'Um passinho animado de um lado pro outro.' },
  { id: 'wiggle', name: 'Rebolado', anim: 'dance_wiggle', fps: 8, price: 400, icon: '🍑', desc: 'Abaixa a frente e rebola o bumbum sem vergonha nenhuma.' },
  { id: 'point', name: 'Febre da Discoteca', anim: 'dance_point', fps: 5, price: 800, icon: '🕺', desc: 'Pata pro céu, pata pro chão. Clássico das pistas!' },
  { id: 'spin', name: 'Breakdance', anim: 'dance_spin', fps: 8, price: 1500, icon: '🌀', desc: 'Gira de cabeça pra baixo e termina fazendo pose.' },
];

export const DANCE_MAP = Object.fromEntries(DANCES.map(d => [d.id, d]));
export const DEFAULT_DANCES = ['step'];
export const MAX_DANCE_SLOTS = 6;

// id de dança vindo da rede: só aceita ids conhecidos
export function cleanDance(d) { return typeof d === 'string' && DANCE_MAP[d] ? d : null; }
