// Progressão permanente: melhorias da Academia, cosméticos, missões, conquistas e eventos.

// Melhorias permanentes (compradas com ossinhos na Academia)
export const PERMS = [
  { id: 'hp', name: 'Vida Base', desc: '+6% de vida máxima por nível', max: 10, cost: 300, grow: 1.45, icon: 'heart' },
  { id: 'dmg', name: 'Força Canina', desc: '+5% de dano por nível', max: 10, cost: 350, grow: 1.5, icon: 'fang' },
  { id: 'speed', name: 'Treino de Corrida', desc: '+3% de velocidade por nível', max: 8, cost: 300, grow: 1.45, icon: 'paw' },
  { id: 'rate', name: 'Reflexos', desc: '+4% de cadência por nível', max: 8, cost: 350, grow: 1.5, icon: 'bolt' },
  { id: 'regen', name: 'Metabolismo', desc: '+0.3 de vida/s por nível', max: 5, cost: 500, grow: 1.6, icon: 'drop' },
  { id: 'gold', name: 'Cofrinho', desc: '+8% de ossinhos por nível', max: 10, cost: 400, grow: 1.5, icon: 'bone' },
  { id: 'luck', name: 'Pata da Sorte', desc: '+8% de sorte por nível', max: 8, cost: 450, grow: 1.55, icon: 'clover' },
  { id: 'magnet', name: 'Faro de Ossinho', desc: '+12% de raio de coleta por nível', max: 5, cost: 250, grow: 1.4, icon: 'magnet' },
  { id: 'cdr', name: 'Concentração', desc: '-4% de recarga da habilidade por nível', max: 6, cost: 500, grow: 1.6, icon: 'clock' },
  { id: 'startCard', name: 'Preparação', desc: 'Começa a partida com +1 carta de melhoria por nível', max: 3, cost: 1500, grow: 2.2, icon: 'star' },
];
export const PERM_MAP = Object.fromEntries(PERMS.map(p => [p.id, p]));
export function permCost(perm, level) { return Math.round(perm.cost * Math.pow(perm.grow, level)); }

// Chapéus / acessórios (Salão de Beleza / Loja)
export const HATS = [
  { id: 'none', name: 'Nenhum', price: 0 },
  { id: 'cap', name: 'Boné Vermelho', price: 300 },
  { id: 'bandana', name: 'Bandana', price: 300 },
  { id: 'party', name: 'Chapéu de Festa', price: 500 },
  { id: 'cowboy', name: 'Chapéu de Cowboy', price: 800 },
  { id: 'glasses', name: 'Óculos Escuros', price: 700 },
  { id: 'chef', name: 'Chapéu de Chef', price: 900 },
  { id: 'viking', name: 'Capacete Viking', price: 1400 },
  { id: 'tophat', name: 'Cartola', price: 1600 },
  { id: 'halo', name: 'Auréola', price: 3000 },
  { id: 'crown', name: 'Coroa Real', price: 5000 },
];
export const HAT_MAP = Object.fromEntries(HATS.map(h => [h.id, h]));

export const COLLARS = ['#e03030', '#3070e0', '#30c050', '#f0c020', '#c040e0', '#202020', '#f0f0f0', '#ff80c0'];

// Baús da loja (sorteiam armas). pesos por raridade
export const CHESTS = [
  { id: 'chest_basic', name: 'Caixote de Papelão', price: 800, desc: 'Sorteia uma arma. Mais chance de comum/incomum.', weights: { comum: 50, incomum: 35, rara: 12, epica: 3 } },
  { id: 'chest_gold', name: 'Baú Dourado', price: 3500, desc: 'Sorteia uma arma rara ou melhor.', weights: { rara: 55, epica: 30, lendaria: 12, mitica: 3 } },
  { id: 'chest_myth', name: 'Baú Cósmico', price: 12000, desc: 'Garantia de arma épica, lendária ou mítica.', weights: { epica: 50, lendaria: 38, mitica: 12 } },
];
// Arma repetida no baú vira ossinhos de volta
export const DUPLICATE_REFUND = 0.45;

// ---------------- Missões diárias ----------------
// stat: chave do resumo de partida (ver client/src/state/profile.js -> applyRun)
export const MISSION_POOL = [
  { id: 'kill_any', text: 'Derrote {n} gatos', stat: 'kills', goals: [60, 120, 200], reward: [300, 550, 900] },
  { id: 'kill_laranja', text: 'Derrote {n} Gatos Laranja', stat: 'kill_laranja', goals: [30, 60], reward: [250, 450] },
  { id: 'kill_siames', text: 'Derrote {n} Gatos Siameses', stat: 'kill_siames', goals: [15, 30], reward: [300, 500] },
  { id: 'kill_persa', text: 'Derrote {n} Gatos Persas', stat: 'kill_persa', goals: [10, 25], reward: [300, 500] },
  { id: 'kill_maine', text: 'Derrote {n} Maine Coons', stat: 'kill_maine_coon', goals: [6, 15], reward: [350, 600] },
  { id: 'wave', text: 'Alcance a onda {n}', stat: 'wave', goals: [5, 8, 12], reward: [300, 550, 900], max: true },
  { id: 'boss', text: 'Derrote {n} chefe(s) ou mini-chefe(s)', stat: 'bosses', goals: [1, 2], reward: [500, 900] },
  { id: 'ability', text: 'Use a habilidade especial {n} vezes', stat: 'abilities', goals: [10, 25], reward: [250, 450] },
  { id: 'bones', text: 'Colete {n} ossinhos em partidas', stat: 'bones', goals: [150, 400], reward: [250, 500] },
  { id: 'coop', text: 'Jogue {n} partida(s) cooperativa(s)', stat: 'coopRuns', goals: [1, 2], reward: [500, 900] },
  { id: 'revive', text: 'Reviva um aliado {n} vez(es)', stat: 'revives', goals: [1, 3], reward: [400, 700] },
  { id: 'time', text: 'Sobreviva {n} minutos no total', stat: 'minutes', goals: [5, 12], reward: [300, 600] },
  { id: 'dodge', text: 'Esquive {n} vezes', stat: 'dodges', goals: [30, 80], reward: [200, 400] },
  { id: 'upgrades', text: 'Escolha {n} cartas de melhoria', stat: 'cards', goals: [8, 20], reward: [250, 450] },
];

// ---------------- Conquistas ----------------
// stat: chave em profile.stats (acumulado)
export const ACHIEVEMENTS = [
  { id: 'first_blood', name: 'Primeira Mordida', desc: 'Derrote seu primeiro gato', stat: 'kills', goal: 1, reward: 100 },
  { id: 'kills_100', name: 'Caçador de Gatos', desc: 'Derrote 100 gatos', stat: 'kills', goal: 100, reward: 300 },
  { id: 'kills_1000', name: 'Pesadelo Felino', desc: 'Derrote 1.000 gatos', stat: 'kills', goal: 1000, reward: 1500 },
  { id: 'kills_10000', name: 'Extinção Miau', desc: 'Derrote 10.000 gatos', stat: 'kills', goal: 10000, reward: 8000 },
  { id: 'wave_5', name: 'Aquecendo', desc: 'Alcance a onda 5', stat: 'bestWave', goal: 5, reward: 200 },
  { id: 'wave_10', name: 'Sobrevivente', desc: 'Alcance a onda 10', stat: 'bestWave', goal: 10, reward: 600 },
  { id: 'wave_20', name: 'Veterano de Guerra', desc: 'Alcance a onda 20', stat: 'bestWave', goal: 20, reward: 1500 },
  { id: 'wave_30', name: 'Lenda Canina', desc: 'Alcance a onda 30', stat: 'bestWave', goal: 30, reward: 3000 },
  { id: 'wave_40', name: 'Fim da Revolta', desc: 'Alcance a onda 40', stat: 'bestWave', goal: 40, reward: 6000 },
  { id: 'boss_1', name: 'Derrubador de Reis', desc: 'Derrote um chefe principal', stat: 'bossKills', goal: 1, reward: 800 },
  { id: 'boss_10', name: 'Caçador de Chefes', desc: 'Derrote 10 chefes principais', stat: 'bossKills', goal: 10, reward: 4000 },
  { id: 'queen', name: 'Regicida', desc: 'Derrote a Rainha dos Gatos', stat: 'queenKills', goal: 1, reward: 10000 },
  { id: 'coop_1', name: 'Matilha', desc: 'Complete uma partida cooperativa', stat: 'coopRuns', goal: 1, reward: 500 },
  { id: 'coop_10', name: 'Melhores Amigos', desc: 'Complete 10 partidas cooperativas', stat: 'coopRuns', goal: 10, reward: 2500 },
  { id: 'revive_1', name: 'Bom Garoto', desc: 'Reviva um aliado', stat: 'revives', goal: 1, reward: 400 },
  { id: 'revive_25', name: 'Socorrista', desc: 'Reviva aliados 25 vezes', stat: 'revives', goal: 25, reward: 2500 },
  { id: 'dogs_5', name: 'Canil Crescendo', desc: 'Tenha 5 cachorros', stat: 'dogsOwned', goal: 5, reward: 1000 },
  { id: 'dogs_all', name: 'Colecionador', desc: 'Tenha todos os cachorros', stat: 'dogsOwned', goal: 20, reward: 20000 },
  { id: 'weapons_10', name: 'Arsenal Pesado', desc: 'Tenha 10 armas', stat: 'weaponsOwned', goal: 10, reward: 1500 },
  { id: 'evolve', name: 'Evolução!', desc: 'Evolua uma arma durante a partida', stat: 'evolutions', goal: 1, reward: 600 },
  { id: 'rich', name: 'Rei dos Ossinhos', desc: 'Ganhe 50.000 ossinhos no total', stat: 'bonesTotal', goal: 50000, reward: 5000 },
  { id: 'missions_10', name: 'Dever Cumprido', desc: 'Complete 10 missões', stat: 'missionsDone', goal: 10, reward: 1500 },
  { id: 'abilities_100', name: 'Mestre das Habilidades', desc: 'Use 100 habilidades especiais', stat: 'abilities', goal: 100, reward: 800 },
  { id: 'all_maps', name: 'Turista de Guerra', desc: 'Jogue em todos os 6 mapas', stat: 'mapsPlayed', goal: 6, reward: 2000 },
  { id: 'hour', name: 'Viciado em Ossinho', desc: 'Jogue por 60 minutos no total', stat: 'minutes', goal: 60, reward: 1500 },
  // troféus de chefe (primeira vitória contra cada um)
  { id: 'trophy_gato_de_beco', name: '🏆 Troféu: Gato de Beco', desc: 'Derrote o Gato de Beco Gigante', stat: 'kbt:gato_de_beco', goal: 1, reward: 300, trophy: true },
  { id: 'trophy_persa_gordo', name: '🏆 Troféu: Duque Persa', desc: 'Derrote o Duque Persa', stat: 'kbt:persa_gordo', goal: 1, reward: 300, trophy: true },
  { id: 'trophy_siames_sombra', name: '🏆 Troféu: Siamês Sombra', desc: 'Derrote o Siamês Sombra', stat: 'kbt:siames_sombra', goal: 1, reward: 300, trophy: true },
  { id: 'trophy_rei_maine', name: '🏆 Troféu: Rei Maine Coon', desc: 'Derrote o Rei Maine Coon', stat: 'kbt:rei_maine', goal: 1, reward: 600, trophy: true, item: { hat: 'cowboy' } },
  { id: 'trophy_gato_imperial', name: '🏆 Troféu: Gato Imperial', desc: 'Derrote o Gato Imperial', stat: 'kbt:gato_imperial', goal: 1, reward: 800, trophy: true, item: { hat: 'glasses' } },
  { id: 'trophy_tanque_felino', name: '🏆 Troféu: Tanque Felino', desc: 'Derrote o Tanque Felino', stat: 'kbt:tanque_felino', goal: 1, reward: 1000, trophy: true, item: { hat: 'chef' } },
  { id: 'trophy_rainha', name: '👑 Troféu: Rainha dos Gatos', desc: 'Derrote a Rainha dos Gatos', stat: 'kbt:rainha', goal: 1, reward: 1500, trophy: true, item: { hat: 'halo' } },
  // roleta
  { id: 'spins_10', name: 'Apostador', desc: 'Gire a Roleta do Risco 10 vezes', stat: 'spins', goal: 10, reward: 400 },
  { id: 'spins_50', name: 'Viciado na Roleta', desc: 'Gire a Roleta do Risco 50 vezes', stat: 'spins', goal: 50, reward: 1500, item: { dance: 'wiggle' } },
  { id: 'jackpot_1', name: 'Arma Suprema!', desc: 'Tire a Arma Suprema na roleta', stat: 'jackpots', goal: 1, reward: 500 },
  { id: 'jackpot_3', name: 'Sortudo Demais', desc: 'Tire a Arma Suprema 3 vezes', stat: 'jackpots', goal: 3, reward: 2000 },
  { id: 'spinboss_5', name: 'Brincando com Fogo', desc: 'Invoque 5 chefes pela roleta', stat: 'spinBosses', goal: 5, reward: 1200 },
  // modos
  { id: 'bossrush_win', name: 'Caçador de Chefes', desc: 'Vença o Modo Chefão', stat: 'bossrushWins', goal: 1, reward: 2000 },
  { id: 'defense_win', name: 'Guardião da Casinha', desc: 'Vença a Defesa da Casinha', stat: 'defenseWins', goal: 1, reward: 1500 },
  { id: 'victory_20', name: 'Salvador do Bairro', desc: 'Vença uma partida clássica (onda 20)', stat: 'classicWins', goal: 1, reward: 1500 },
  { id: 'daily_5', name: 'Rotina de Campeão', desc: 'Jogue 5 Desafios Diários', stat: 'dailyRuns', goal: 5, reward: 1000 },
];

// ---------------- Eventos semanais ----------------
// Modificadores aplicados na simulação (ver shared/sim/world.js -> applyEvent)
export const EVENTS = [
  { id: 'orange_invasion', name: 'Invasão Laranja', desc: 'Só aparecem Gatos Laranja... MUITOS. Ossinhos x2.',
    mods: { only: ['laranja', 'malhado'], countMul: 1.8, boneMul: 2 }, reward: 1500, goalWave: 10 },
  { id: 'dark_night', name: 'Noite Sombria', desc: 'Escuridão total e Gatos Pretos por toda parte. Ossinhos x1.6.',
    mods: { ambient: 0.62, bias: { preto: 4 }, boneMul: 1.6 }, reward: 1800, goalWave: 10 },
  { id: 'boss_rush', name: 'Chuva de Chefes', desc: 'Um chefe ou mini-chefe a cada 3 ondas. Ossinhos x1.8.',
    mods: { bossEvery: 3, boneMul: 1.8 }, reward: 2500, goalWave: 9 },
  { id: 'banana_fest', name: 'Festival da Banana', desc: 'Todos usam a Banana Gun já evoluída! Gatos escorregam muito.',
    mods: { forceWeapon: 'banana_gun', forceEvo: true, boneMul: 1.4 }, reward: 1500, goalWave: 12 },
  { id: 'glass_cannon', name: 'Canhão de Vidro', desc: 'Você causa o triplo de dano, mas tem metade da vida.',
    mods: { dmgMul: 3, hpMul: 0.5, boneMul: 1.5 }, reward: 2000, goalWave: 12 },
  { id: 'speedy', name: 'Gatos no Café', desc: 'Todos os gatos estão 40% mais rápidos. E você também.',
    mods: { enemySpeedMul: 1.4, playerSpeedMul: 1.3, boneMul: 1.5 }, reward: 1800, goalWave: 10 },
];

export function weekIndex(now = Date.now()) { return Math.floor(now / (7 * 86400000)); }
export function currentEvent(now = Date.now()) { return EVENTS[weekIndex(now) % EVENTS.length]; }
export function dayKey(now = Date.now()) { const d = new Date(now); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
