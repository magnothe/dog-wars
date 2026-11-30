// Exército felino. Cada raça tem atributos, comportamento (behavior) e aparência
// (look) para o gerador procedural. Para criar uma raça nova: adicione aqui e,
// se o comportamento for novo, implemente-o em shared/sim/enemies.js.
//
// behavior:
//   chase   persegue em linha (via campo de fluxo)
//   zigzag  persegue em zigue-zague, rápido
//   tank    lento e resistente
//   ranged  mantém distância e atira bolas de pelo
//   erratic movimentos imprevisíveis + rajadas
//   pounce  prepara e salta no jogador
//   blink   some e reaparece perto do jogador
//   roller  vira uma bola e rola ricocheteando
//   healer  cura gatos próximos
//   sniper  atira de muito longe com mira anunciada
//   charger avança em linha reta após anunciar
//   bomber  arremessa novelos explosivos (área anunciada)
//   swarm   pequenos e em bando
//   flop    se joga no chão (invulnerável por instantes)
//   splitter ao morrer vira dois gatinhos

export const CATS = [
  { id: 'laranja', name: 'Gato Laranja', hp: 22, speed: 44, dmg: 9, r: 6, behavior: 'chase', xp: 1, bones: 0.5, score: 10,
    desc: 'O soldado raso. Um neurônio, compartilhado com todos os gatos laranjas do mundo.',
    look: { size: 1, fur: '#f0892a', fur2: '#b85c14', belly: '#ffd2a0', pattern: 'tabby', ear: 'point', eye: '#7cd04a' } },
  { id: 'malhado', name: 'Gato Malhado', hp: 12, speed: 58, dmg: 6, r: 5, behavior: 'swarm', xp: 1, bones: 0.35, score: 6,
    desc: 'Pequeno, rápido, vem sempre em gangue.',
    look: { size: 0.8, fur: '#9a8a74', fur2: '#4a3e30', belly: '#d8cbb4', pattern: 'tabby', ear: 'point', eye: '#e8d040' } },
  { id: 'siames', name: 'Gato Siamês', hp: 18, speed: 88, dmg: 8, r: 5, behavior: 'zigzag', xp: 2, bones: 0.6, score: 16, minWave: 3,
    desc: 'Velocíssimo e escorregadio. Grita "MÃÃÃÃO" enquanto corre.',
    look: { size: 0.95, fur: '#efe4cf', fur2: '#4a3424', belly: '#fff6e8', pattern: 'colorpoint', ear: 'big', eye: '#4aa8ff' } },
  { id: 'maine_coon', name: 'Maine Coon', hp: 120, speed: 30, dmg: 16, r: 10, behavior: 'tank', xp: 5, bones: 2, score: 40, minWave: 4,
    desc: 'Um urso disfarçado de gato. Absorve tiros como uma esponja.',
    look: { size: 1.55, fur: '#7a5a3e', fur2: '#3e2a1a', belly: '#d8c0a0', pattern: 'tabby', ear: 'tuft', eye: '#e8c040', fluff: 2 } },
  { id: 'persa', name: 'Gato Persa', hp: 34, speed: 34, dmg: 10, r: 7, behavior: 'ranged', xp: 3, bones: 1, score: 22, minWave: 2,
    desc: 'Nobre demais para lutar de perto. Cospe bolas de pelo de longe.',
    look: { size: 1.1, fur: '#f2eef0', fur2: '#c8c0c8', belly: '#ffffff', pattern: 'solid', ear: 'small', eye: '#f0a030', fluff: 2, flat: 1 } },
  { id: 'bengal', name: 'Gato Bengal', hp: 38, speed: 52, dmg: 14, r: 7, behavior: 'pounce', xp: 3, bones: 1, score: 24, minWave: 5,
    desc: 'Mini leopardo. Mira, rebola e salta. Muito dramático.',
    look: { size: 1.1, fur: '#e0a04a', fur2: '#4a2a10', belly: '#fff0d0', pattern: 'spots', ear: 'point', eye: '#60d060' } },
  { id: 'preto', name: 'Gato Preto', hp: 30, speed: 50, dmg: 12, r: 6, behavior: 'blink', xp: 3, bones: 1, score: 26, minWave: 6,
    desc: 'Dá azar só de olhar. Some na sombra e reaparece atrás de você.',
    look: { size: 1, fur: '#24202a', fur2: '#141018', belly: '#2e2a34', pattern: 'solid', ear: 'point', eye: '#f0e040' } },
  { id: 'sphynx', name: 'Gato Sphynx', hp: 42, speed: 56, dmg: 11, r: 6, behavior: 'erratic', xp: 4, bones: 1.2, score: 30, minWave: 7,
    desc: 'Pelado, enrugado e imprevisível. Dispara rajadas psíquicas.',
    look: { size: 1, fur: '#e8b4a8', fur2: '#c88a80', belly: '#f4cac0', pattern: 'hairless', ear: 'huge', eye: '#80f0d0' } },
  { id: 'scottish', name: 'Scottish Fold', hp: 40, speed: 60, dmg: 12, r: 6, behavior: 'roller', xp: 3, bones: 1, score: 26, minWave: 8,
    desc: 'Orelhas dobradas, corpo redondo. Vira uma bola de boliche viva.',
    look: { size: 1, fur: '#b4b8c4', fur2: '#6a7080', belly: '#e0e4ec', pattern: 'tabby', ear: 'fold', eye: '#f0b030' } },
  { id: 'angora', name: 'Angorá', hp: 36, speed: 40, dmg: 8, r: 6, behavior: 'healer', xp: 4, bones: 1.4, score: 34, minWave: 9,
    desc: 'Enfermeira do exército felino. Lambe as feridas dos colegas.',
    look: { size: 1, fur: '#fafafa', fur2: '#e0dce8', belly: '#ffffff', pattern: 'solid', ear: 'point', eye: '#4ab0ff', eye2: '#f0b030', fluff: 1 } },
  { id: 'azul_russo', name: 'Azul Russo', hp: 30, speed: 38, dmg: 22, r: 6, behavior: 'sniper', xp: 4, bones: 1.4, score: 34, minWave: 11,
    desc: 'Atirador de elite com mira laser. Só erra quando quer.',
    look: { size: 1, fur: '#6c7e94', fur2: '#46566a', belly: '#8a9cb0', pattern: 'solid', ear: 'point', eye: '#60e060' } },
  { id: 'british', name: 'British Shorthair', hp: 90, speed: 36, dmg: 20, r: 9, behavior: 'charger', xp: 5, bones: 2, score: 42, minWave: 10,
    desc: 'Um rinoceronte de pelúcia. Avisa antes de atropelar, por educação.',
    look: { size: 1.4, fur: '#7a8494', fur2: '#525a68', belly: '#9aa4b4', pattern: 'solid', ear: 'small', eye: '#f0a020', chubby: 1 } },
  { id: 'branco', name: 'Gato Branco', hp: 32, speed: 36, dmg: 18, r: 6, behavior: 'bomber', xp: 4, bones: 1.4, score: 32, minWave: 12,
    desc: 'Parece um anjo. Arremessa novelos explosivos com precisão de artilharia.',
    look: { size: 1, fur: '#f8f8fa', fur2: '#d8d8e0', belly: '#ffffff', pattern: 'solid', ear: 'point', eye: '#4aa0ff', eye2: '#f0c030' } },
  { id: 'ragdoll', name: 'Ragdoll', hp: 70, speed: 40, dmg: 12, r: 8, behavior: 'flop', xp: 4, bones: 1.5, score: 34, minWave: 13,
    desc: 'Se joga no chão do nada e fica imune a tudo. Depois levanta e te morde.',
    look: { size: 1.25, fur: '#f2ece2', fur2: '#6a5444', belly: '#ffffff', pattern: 'colorpoint', ear: 'point', eye: '#4a90ff', fluff: 1 } },
  { id: 'tricolor', name: 'Gata Tricolor', hp: 46, speed: 46, dmg: 10, r: 7, behavior: 'splitter', xp: 4, bones: 1.2, score: 30, minWave: 14,
    desc: 'Quando cai, vira duas. Ninguém sabe como.',
    look: { size: 1.1, fur: '#fafaf6', fur2: '#2a2420', belly: '#ffffff', pattern: 'calico', ear: 'point', eye: '#7cd04a', patch2: '#e0882a' } },
  { id: 'robo', name: 'Gato-Robô', hp: 80, speed: 44, dmg: 14, r: 7, behavior: 'ranged', xp: 6, bones: 2.2, score: 50, minWave: 16, labOnly: false,
    desc: 'Experimento do Laboratório Felino. Atira lasers e não sabe ronronar.',
    look: { size: 1.15, fur: '#a8b4c4', fur2: '#5a6678', belly: '#d0d8e4', pattern: 'robot', ear: 'point', eye: '#ff3040' } },
];

// Chefes e mini-chefes. `attacks` são os padrões usados em shared/sim/bosses.js.
export const BOSSES = [
  { id: 'gato_de_beco', name: 'GATO DE BECO GIGANTE', title: 'Mini-chefe', hp: 680, speed: 44, dmg: 18, r: 15, mini: true,
    attacks: ['pounce3', 'claw_ring', 'summon_small'], bones: 25, xp: 30, score: 500,
    look: { size: 2.2, fur: '#e0a04a', fur2: '#4a2a10', belly: '#fff0d0', pattern: 'spots', ear: 'point', eye: '#ff4040', acc: 'scar' } },
  { id: 'persa_gordo', name: 'DUQUE PERSA', title: 'Mini-chefe', hp: 720, speed: 28, dmg: 14, r: 14, mini: true,
    attacks: ['hairball_fan', 'hairball_ring', 'summon_small'], bones: 25, xp: 30, score: 500,
    look: { size: 2.4, fur: '#f2eef0', fur2: '#c8c0c8', belly: '#ffffff', pattern: 'solid', ear: 'small', eye: '#f0a030', fluff: 2, flat: 1, acc: 'monocle' } },
  { id: 'siames_sombra', name: 'SIAMÊS SOMBRA', title: 'Mini-chefe', hp: 560, speed: 80, dmg: 16, r: 11, mini: true,
    attacks: ['dash_line', 'clone', 'claw_ring'], bones: 25, xp: 30, score: 500,
    look: { size: 2, fur: '#4a4050', fur2: '#120e16', belly: '#6a6070', pattern: 'colorpoint', ear: 'big', eye: '#c040ff', acc: 'mask' } },
  { id: 'rei_maine', name: 'REI MAINE COON', title: 'Senhor das Patas', hp: 2600, speed: 34, dmg: 24, r: 20,
    attacks: ['paw_slam', 'summon', 'charge', 'paw_slam'], bones: 80, xp: 80, score: 2500,
    look: { size: 3.4, fur: '#7a5a3e', fur2: '#3e2a1a', belly: '#d8c0a0', pattern: 'tabby', ear: 'tuft', eye: '#e8c040', fluff: 2, acc: 'crown' } },
  { id: 'gato_imperial', name: 'GATO IMPERIAL', title: 'Imperador Cósmico', hp: 3600, speed: 40, dmg: 20, r: 17,
    attacks: ['orb_ring', 'aimed_volley', 'aoe_rings', 'teleport', 'orb_spiral'], bones: 120, xp: 110, score: 4000,
    look: { size: 3, fur: '#f4e8c8', fur2: '#7a5aa8', belly: '#fff8e8', pattern: 'colorpoint', ear: 'big', eye: '#40f0ff', acc: 'imperial' } },
  { id: 'tanque_felino', name: 'TANQUE FELINO', title: 'Blindado Miau-XL', hp: 5200, speed: 26, dmg: 28, r: 24, armored: true,
    attacks: ['cannon', 'missiles', 'machinegun', 'cannon', 'charge'], bones: 160, xp: 140, score: 6000,
    look: { size: 2.6, fur: '#f0892a', fur2: '#b85c14', belly: '#ffd2a0', pattern: 'tabby', ear: 'point', eye: '#ff3030', acc: 'tank' } },
  { id: 'rainha', name: 'RAINHA DOS GATOS', title: 'Soberana de Todos os Telhados', hp: 8000, speed: 44, dmg: 26, r: 18, phases: 3,
    attacks: ['royal_fan', 'summon_guard', 'aoe_rings', 'spiral', 'laser_sweep', 'dash_line'], bones: 300, xp: 220, score: 12000,
    look: { size: 3.1, fur: '#f8f4fa', fur2: '#b090d0', belly: '#ffffff', pattern: 'solid', ear: 'point', eye: '#ff50a0', fluff: 2, acc: 'queen' } },
];

export const CAT_MAP = Object.fromEntries(CATS.map(c => [c.id, c]));
export const BOSS_MAP = Object.fromEntries(BOSSES.map(b => [b.id, b]));
// índice compacto para snapshots de rede
export const ENEMY_TYPES = [...CATS.map(c => c.id), ...BOSSES.map(b => b.id), 'gatinho', 'clone', 'guarda'];
export const ENEMY_INDEX = Object.fromEntries(ENEMY_TYPES.map((id, i) => [id, i]));
// pequenos invocados
export const MINIONS = {
  gatinho: { id: 'gatinho', name: 'Gatinho', hp: 8, speed: 62, dmg: 5, r: 4, behavior: 'swarm', xp: 0.5, bones: 0.15, score: 3,
    look: { size: 0.65, fur: '#f0892a', fur2: '#b85c14', belly: '#ffd2a0', pattern: 'tabby', ear: 'point', eye: '#7cd04a' } },
  clone: { id: 'clone', name: 'Clone Sombrio', hp: 20, speed: 76, dmg: 10, r: 6, behavior: 'zigzag', xp: 0.5, bones: 0, score: 4,
    look: { size: 1, fur: '#4a4050', fur2: '#120e16', belly: '#6a6070', pattern: 'colorpoint', ear: 'big', eye: '#c040ff' } },
  guarda: { id: 'guarda', name: 'Guarda Real', hp: 70, speed: 46, dmg: 14, r: 8, behavior: 'chase', xp: 2, bones: 0.5, score: 20,
    look: { size: 1.3, fur: '#f8f4fa', fur2: '#b090d0', belly: '#ffffff', pattern: 'solid', ear: 'point', eye: '#ff50a0', acc: 'helmet' } },
};

export function enemyDef(id) { return CAT_MAP[id] || BOSS_MAP[id] || MINIONS[id]; }
