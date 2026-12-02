// Coleção de cachorros jogáveis. Para adicionar uma raça nova basta incluir um
// objeto aqui: o gerador de sprites usa o bloco `look` e a simulação usa `ability`.
//
// look: parâmetros do gerador procedural de pixel art
//   len     comprimento do corpo (px)     h      altura do corpo
//   leg     comprimento das pernas        head   raio da cabeça
//   snout   tamanho do focinho            ear    'flop' | 'point' | 'long' | 'curl' | 'bat' | 'tiny'
//   tail    'straight' | 'curl' | 'stub' | 'whip' | 'fluffy'
//   fur     cor base   fur2 cor secundária   belly cor da barriga
//   pattern 'solid' | 'saddle' | 'spots' | 'mask' | 'tan' | 'patch' | 'merle' | 'tuxedo'
//   fluff   pelagem volumosa (0..2)      extra  acessório ('barrel' | 'mohawk' | 'wrinkles')

export const DOGS = [
  {
    id: 'dachshund', name: 'Dachshund', nick: 'Salsicha', rarity: 'comum', price: 0,
    desc: 'Comprido, baixinho e absolutamente convencido de que é um lobo. Corre como um trem desgovernado.',
    hp: 100, speed: 82, dmg: 1.0, fireRate: 1.0, size: 7,
    ability: { id: 'sausage_rush', name: 'Corrida de Salsicha', cd: 6, desc: 'Dispara em linha reta, atropelando todos os gatos no caminho.' },
    look: { len: 18, h: 6, leg: 2, head: 4, snout: 3, ear: 'flop', tail: 'whip', fur: '#9a4a1e', fur2: '#6b2f10', belly: '#c46a33', pattern: 'solid', fluff: 0 },
    skins: [
      { name: 'Clássico', fur: '#9a4a1e', fur2: '#6b2f10', belly: '#c46a33' },
      { name: 'Preto e Fogo', fur: '#2a2220', fur2: '#1a1412', belly: '#c47a33', pattern: 'tan', price: 400 },
      { name: 'Arlequim', fur: '#9fa4b0', fur2: '#3d3f4a', belly: '#c9ccd4', pattern: 'merle', price: 900 },
    ],
  },
  {
    id: 'chihuahua', name: 'Chihuahua', nick: 'Pimentinha', rarity: 'comum', price: 600,
    desc: 'Pesa 2 kg, tem 200 kg de raiva. Treme de ódio, não de frio.',
    hp: 70, speed: 96, dmg: 0.85, fireRate: 1.25, size: 6,
    ability: { id: 'tiny_fury', name: 'Fúria do Pequeno', cd: 9, desc: 'Por 4s dispara uma sequência absurdamente rápida de ataques.' },
    look: { len: 10, h: 5, leg: 3, head: 5, snout: 2, ear: 'bat', tail: 'whip', fur: '#e2b47a', fur2: '#b8844a', belly: '#f3d6ac', pattern: 'solid', fluff: 0 },
    skins: [
      { name: 'Creme', fur: '#e2b47a', fur2: '#b8844a', belly: '#f3d6ac' },
      { name: 'Chocolate', fur: '#5a3420', fur2: '#3a1e10', belly: '#a06a40', price: 400 },
    ],
  },
  {
    id: 'beagle', name: 'Beagle', nick: 'Farejador', rarity: 'comum', price: 900,
    desc: 'Segue qualquer cheiro até o fim do mundo. Agora o cheiro é de gato.',
    hp: 105, speed: 84, dmg: 1.0, fireRate: 1.0, size: 7,
    ability: { id: 'scent_mark', name: 'Faro Infalível', cd: 10, desc: 'Marca todos os gatos próximos: recebem +60% de dano por 6s. Puxa ossinhos para você.' },
    look: { len: 13, h: 7, leg: 4, head: 5, snout: 3, ear: 'long', tail: 'straight', fur: '#f2f0ea', fur2: '#7a4a22', belly: '#ffffff', pattern: 'tan', fluff: 0, saddle: '#2a2018' },
    skins: [
      { name: 'Tricolor', fur: '#f2f0ea', fur2: '#7a4a22', belly: '#ffffff' },
      { name: 'Limão', fur: '#f4efe2', fur2: '#d9a84a', belly: '#ffffff', price: 450 },
    ],
  },
  {
    id: 'pug', name: 'Pug', nick: 'Bochecha', rarity: 'incomum', price: 1400,
    desc: 'Respira como um aspirador quebrado. Sua bufada é uma arma química certificada.',
    hp: 125, speed: 72, dmg: 1.05, fireRate: 0.95, size: 7,
    ability: { id: 'snort_cloud', name: 'Bufada Sufocante', cd: 8, desc: 'Solta um cone de bufada tóxica que causa dano contínuo e deixa gatos lentos.' },
    look: { len: 11, h: 8, leg: 3, head: 6, snout: 1, ear: 'tiny', tail: 'curl', fur: '#d9be8f', fur2: '#2a2220', belly: '#e8d2a8', pattern: 'mask', fluff: 0, extra: 'wrinkles' },
    skins: [
      { name: 'Fulvo', fur: '#d9be8f', fur2: '#2a2220', belly: '#e8d2a8' },
      { name: 'Preto', fur: '#2b2a2c', fur2: '#141314', belly: '#3a393c', price: 500 },
    ],
  },
  {
    id: 'corgi', name: 'Corgi', nick: 'Pão de Forma', rarity: 'incomum', price: 1800,
    desc: 'Patas de 3 cm, bumbum de realeza. Senta em problemas até eles sumirem.',
    hp: 115, speed: 80, dmg: 1.05, fireRate: 1.0, size: 7,
    ability: { id: 'royal_butt', name: 'Bumbum Real', cd: 7, desc: 'Salta e cai de bumbum, criando uma onda de choque que atordoa os gatos.' },
    look: { len: 15, h: 7, leg: 2, head: 5, snout: 3, ear: 'point', tail: 'stub', fur: '#e08a32', fur2: '#b8621a', belly: '#fff6e8', pattern: 'tuxedo', fluff: 1 },
    skins: [
      { name: 'Vermelho', fur: '#e08a32', fur2: '#b8621a', belly: '#fff6e8' },
      { name: 'Tricolor', fur: '#2a2420', fur2: '#c4782e', belly: '#fff6e8', price: 600 },
    ],
  },
  {
    id: 'poodle', name: 'Poodle', nick: 'Madame', rarity: 'incomum', price: 2200,
    desc: 'Frequenta salão toda semana. Explode de estilo — literalmente.',
    hp: 95, speed: 86, dmg: 1.1, fireRate: 1.0, size: 7,
    ability: { id: 'style_burst', name: 'Explosão de Estilo', cd: 8, desc: 'Cria uma explosão de energia fabulosa ao redor, empurrando e ferindo os gatos.' },
    look: { len: 12, h: 7, leg: 6, head: 5, snout: 3, ear: 'curl', tail: 'fluffy', fur: '#f6f0f4', fur2: '#d8c8d4', belly: '#ffffff', pattern: 'solid', fluff: 2 },
    skins: [
      { name: 'Branco', fur: '#f6f0f4', fur2: '#d8c8d4', belly: '#ffffff' },
      { name: 'Rosa Choque', fur: '#ff8ac4', fur2: '#d85a98', belly: '#ffc4e0', price: 700 },
      { name: 'Preto Gala', fur: '#2a2430', fur2: '#16121a', belly: '#3a3442', price: 700 },
    ],
  },
  {
    id: 'border_collie', name: 'Border Collie', nick: 'Professor', rarity: 'rara', price: 3200,
    desc: 'Já calculou 47 rotas de fuga e 12 planos de ataque enquanto você lia isso.',
    hp: 105, speed: 92, dmg: 1.0, fireRate: 1.1, size: 7,
    ability: { id: 'tactics', name: 'Inteligência Tática', cd: 11, desc: 'Por 6s: +80% de velocidade de ataque e +20% de movimento (aliados próximos também).' },
    look: { len: 14, h: 7, leg: 5, head: 5, snout: 3, ear: 'point', tail: 'fluffy', fur: '#1e1c22', fur2: '#0f0e12', belly: '#f4f4f4', pattern: 'tuxedo', fluff: 1 },
    skins: [
      { name: 'Preto e Branco', fur: '#1e1c22', fur2: '#0f0e12', belly: '#f4f4f4' },
      { name: 'Blue Merle', fur: '#8a94a8', fur2: '#2e3240', belly: '#f4f4f4', pattern: 'merle', price: 800 },
    ],
  },
  {
    id: 'bulldog', name: 'Bulldog', nick: 'Tijolo', rarity: 'rara', price: 3600,
    desc: 'Um tijolo com dentes. Não desvia de nada; as coisas é que desviam dele.',
    hp: 160, speed: 70, dmg: 1.15, fireRate: 0.9, size: 8,
    ability: { id: 'brutal_charge', name: 'Investida Brutal', cd: 8, desc: 'Avança com força total e termina com um impacto que empurra e fere tudo ao redor.' },
    look: { len: 13, h: 9, leg: 3, head: 6, snout: 1, ear: 'tiny', tail: 'stub', fur: '#f0e6da', fur2: '#c08a52', belly: '#ffffff', pattern: 'patch', fluff: 0, extra: 'wrinkles' },
    skins: [
      { name: 'Malhado', fur: '#f0e6da', fur2: '#c08a52', belly: '#ffffff' },
      { name: 'Tigrado', fur: '#7a5434', fur2: '#3e2814', belly: '#e8d8c4', price: 800 },
    ],
  },
  {
    id: 'husky', name: 'Husky Siberiano', nick: 'Drama', rarity: 'rara', price: 4200,
    desc: 'Grita mais que trabalha, mas quando trabalha, congela o inferno.',
    hp: 115, speed: 90, dmg: 1.05, fireRate: 1.0, size: 8,
    ability: { id: 'frost_storm', name: 'Tempestade Congelante', cd: 11, desc: 'Libera uma nevasca que congela todos os gatos próximos por 3s.' },
    look: { len: 15, h: 8, leg: 5, head: 5, snout: 3, ear: 'point', tail: 'curl', fur: '#6e7684', fur2: '#454b56', belly: '#f4f6fa', pattern: 'mask', fluff: 1 },
    skins: [
      { name: 'Cinza', fur: '#6e7684', fur2: '#454b56', belly: '#f4f6fa' },
      { name: 'Cobre', fur: '#b0663a', fur2: '#7a3e1e', belly: '#fbf4ee', price: 900 },
    ],
  },
  {
    id: 'golden', name: 'Golden Retriever', nick: 'Sol', rarity: 'rara', price: 4500,
    desc: 'Ama todo mundo. Até os gatos. Mas vai derrotá-los com carinho mesmo assim.',
    hp: 125, speed: 84, dmg: 1.0, fireRate: 1.0, size: 8,
    ability: { id: 'best_friend', name: 'Melhor Amigo', cd: 12, desc: 'Recupera 40% da vida (sua e dos aliados próximos) e concede +40% de dano por 6s.' },
    look: { len: 15, h: 8, leg: 5, head: 5, snout: 3, ear: 'flop', tail: 'fluffy', fur: '#e8b04a', fur2: '#c08a2a', belly: '#f6d68a', pattern: 'solid', fluff: 1 },
    skins: [
      { name: 'Dourado', fur: '#e8b04a', fur2: '#c08a2a', belly: '#f6d68a' },
      { name: 'Creme', fur: '#f2dcae', fur2: '#d4b67e', belly: '#fff0d0', price: 800 },
    ],
  },
  {
    id: 'dalmatian', name: 'Dálmata', nick: 'Bombeiro', rarity: 'rara', price: 5000,
    desc: 'Mascote oficial do Corpo de Bombeiros Canino. Apaga incêndios e gatos.',
    hp: 110, speed: 88, dmg: 1.05, fireRate: 1.0, size: 8,
    ability: { id: 'fire_hose', name: 'Mangueira de Bombeiro', cd: 9, desc: 'Gira jatos de água de alta pressão ao seu redor, empurrando gatos para longe.' },
    look: { len: 15, h: 7, leg: 6, head: 5, snout: 3, ear: 'flop', tail: 'straight', fur: '#f8f8f6', fur2: '#1a1a1c', belly: '#ffffff', pattern: 'spots', fluff: 0 },
    skins: [
      { name: 'Clássico', fur: '#f8f8f6', fur2: '#1a1a1c', belly: '#ffffff' },
      { name: 'Fígado', fur: '#f8f4ee', fur2: '#7a3a1e', belly: '#ffffff', price: 800 },
    ],
  },
  {
    id: 'german_shepherd', name: 'Pastor Alemão', nick: 'Sargento', rarity: 'epica', price: 7000,
    desc: 'Ex-sargento da K9. Grita ordens, e a matilha obedece.',
    hp: 135, speed: 88, dmg: 1.1, fireRate: 1.0, size: 8,
    ability: { id: 'attack_command', name: 'Comando de Ataque', cd: 14, desc: 'Invoca 3 cães aliados que caçam gatos por 9s.' },
    look: { len: 16, h: 8, leg: 6, head: 5, snout: 4, ear: 'point', tail: 'fluffy', fur: '#c08a42', fur2: '#22201e', belly: '#d8a862', pattern: 'saddle', fluff: 1 },
    skins: [
      { name: 'Clássico', fur: '#c08a42', fur2: '#22201e', belly: '#d8a862' },
      { name: 'Branco Suíço', fur: '#f4f2ec', fur2: '#d8d4c8', belly: '#ffffff', pattern: 'solid', price: 1000 },
    ],
  },
  {
    id: 'rottweiler', name: 'Rottweiler', nick: 'Mandíbula', rarity: 'epica', price: 7500,
    desc: 'A mordida dele tem patente registrada. Não faça amizade antes de ver os dentes.',
    hp: 150, speed: 80, dmg: 1.25, fireRate: 0.9, size: 8,
    ability: { id: 'devastating_bite', name: 'Mordida Devastadora', cd: 7, desc: 'Teleporta até o gato mais forte na mira e dá uma mordida de dano altíssimo.' },
    look: { len: 15, h: 9, leg: 5, head: 6, snout: 3, ear: 'flop', tail: 'stub', fur: '#1c1a1a', fur2: '#0e0c0c', belly: '#9a5a26', pattern: 'tan', fluff: 0 },
    skins: [
      { name: 'Clássico', fur: '#1c1a1a', fur2: '#0e0c0c', belly: '#9a5a26' },
      { name: 'Vermelho', fur: '#7a3a20', fur2: '#4a2010', belly: '#c4884a', price: 1000 },
    ],
  },
  {
    id: 'greyhound', name: 'Galgo', nick: 'Relâmpago', rarity: 'epica', price: 8000,
    desc: 'Chega antes de sair. Os gatos só veem o vento.',
    hp: 90, speed: 112, dmg: 1.0, fireRate: 1.05, size: 7,
    ability: { id: 'lightspeed', name: 'Velocidade da Luz', cd: 10, desc: 'Por 5s fica supersônico: +90% de velocidade e deixa um rastro elétrico que fere gatos.' },
    look: { len: 16, h: 6, leg: 7, head: 4, snout: 5, ear: 'tiny', tail: 'whip', fur: '#9aa0ac', fur2: '#6a707c', belly: '#d8dce4', pattern: 'solid', fluff: 0 },
    skins: [
      { name: 'Azul', fur: '#9aa0ac', fur2: '#6a707c', belly: '#d8dce4' },
      { name: 'Fulvo', fur: '#d8a46a', fur2: '#a8743a', belly: '#f2d4a8', price: 1000 },
    ],
  },
  {
    id: 'doberman', name: 'Dobermann', nick: 'Segurança', rarity: 'epica', price: 9000,
    desc: 'Chefe de segurança do bairro. Instala torretas antes de qualquer conversa.',
    hp: 130, speed: 86, dmg: 1.1, fireRate: 1.0, size: 8,
    ability: { id: 'sentry', name: 'Sentinela', cd: 15, desc: 'Instala uma torreta de petiscos que atira sozinha por 12s.' },
    look: { len: 15, h: 8, leg: 6, head: 5, snout: 4, ear: 'point', tail: 'stub', fur: '#1e1a1a', fur2: '#0e0c0c', belly: '#a8582a', pattern: 'tan', fluff: 0 },
    skins: [
      { name: 'Preto e Ferrugem', fur: '#1e1a1a', fur2: '#0e0c0c', belly: '#a8582a' },
      { name: 'Isabela', fur: '#a8988c', fur2: '#786a60', belly: '#d8b08a', price: 1100 },
    ],
  },
  {
    id: 'akita', name: 'Akita', nick: 'Samurai', rarity: 'epica', price: 9500,
    desc: 'Leal até o fim. Treinou 10 anos numa montanha só para este momento.',
    hp: 130, speed: 86, dmg: 1.2, fireRate: 0.95, size: 8,
    ability: { id: 'samurai_spin', name: 'Lâmina Samurai', cd: 8, desc: 'Gira com uma lâmina espiritual, cortando todos os gatos ao redor três vezes.' },
    look: { len: 15, h: 8, leg: 5, head: 6, snout: 3, ear: 'point', tail: 'curl', fur: '#d8743a', fur2: '#a8501e', belly: '#fff4e8', pattern: 'mask', fluff: 1 },
    skins: [
      { name: 'Vermelho', fur: '#d8743a', fur2: '#a8501e', belly: '#fff4e8' },
      { name: 'Branco', fur: '#f6f4ee', fur2: '#dcd8cc', belly: '#ffffff', price: 1100 },
    ],
  },
  {
    id: 'saint_bernard', name: 'São Bernardo', nick: 'Socorrista', rarity: 'lendaria', price: 12000,
    desc: 'Já resgatou 300 alpinistas. Carrega um barrilzinho de suco de osso.',
    hp: 190, speed: 70, dmg: 1.05, fireRate: 0.95, size: 9,
    ability: { id: 'canine_rescue', name: 'Resgate Canino', cd: 14, desc: 'Recupera 50% da vida, dá escudo de 4s a você e aliados próximos e revive instantaneamente aliados caídos ao lado.' },
    look: { len: 17, h: 10, leg: 5, head: 7, snout: 3, ear: 'flop', tail: 'fluffy', fur: '#f4ece2', fur2: '#a8521e', belly: '#ffffff', pattern: 'patch', fluff: 1, extra: 'barrel' },
    skins: [
      { name: 'Clássico', fur: '#f4ece2', fur2: '#a8521e', belly: '#ffffff' },
      { name: 'Neve', fur: '#ffffff', fur2: '#c8ccd8', belly: '#ffffff', price: 1400 },
    ],
  },
  {
    id: 'pomeranian', name: 'Lulu da Pomerânia', nick: 'Nuvem', rarity: 'lendaria', price: 13000,
    desc: 'Uma bola de pelo com olhos. Vira um tornado fofo e ninguém escapa do abraço.',
    hp: 95, speed: 90, dmg: 1.1, fireRate: 1.1, size: 6,
    ability: { id: 'fluff_vortex', name: 'Vórtice Fofo', cd: 12, desc: 'Vira uma bola de pelo invulnerável por 3s que puxa e fere os gatos ao redor.' },
    look: { len: 10, h: 8, leg: 2, head: 6, snout: 1, ear: 'tiny', tail: 'fluffy', fur: '#f0a040', fur2: '#c87820', belly: '#ffd48a', pattern: 'solid', fluff: 2 },
    skins: [
      { name: 'Laranja', fur: '#f0a040', fur2: '#c87820', belly: '#ffd48a' },
      { name: 'Algodão', fur: '#fafafa', fur2: '#dcdce4', belly: '#ffffff', price: 1400 },
    ],
  },
  {
    id: 'shiba', name: 'Shiba Inu', nick: 'Much Wow', rarity: 'lendaria', price: 15000,
    desc: 'Muito sorte. Tão moeda. Uau. Os gatos não entendem, mas sentem o poder.',
    hp: 115, speed: 90, dmg: 1.1, fireRate: 1.05, size: 7,
    ability: { id: 'such_luck', name: 'Muita Sorte', cd: 13, desc: 'Por 7s: +50% de chance crítica, ossinhos dobrados e uma chuva de moedas que explode nos gatos.' },
    look: { len: 13, h: 7, leg: 4, head: 5, snout: 3, ear: 'point', tail: 'curl', fur: '#e0943a', fur2: '#b86a1a', belly: '#fff4e4', pattern: 'mask', fluff: 1 },
    skins: [
      { name: 'Vermelho', fur: '#e0943a', fur2: '#b86a1a', belly: '#fff4e4' },
      { name: 'Gergelim', fur: '#7a5a3a', fur2: '#2a1e14', belly: '#f2dcc0', price: 1500 },
    ],
  },
  {
    id: 'caramelo', name: 'Vira-lata Caramelo', nick: 'Lenda Nacional', rarity: 'mitica', price: 30000,
    desc: 'Patrimônio nacional. Ninguém sabe a raça, ninguém sabe de onde veio, mas sabe fazer TUDO.',
    hp: 140, speed: 92, dmg: 1.2, fireRate: 1.1, size: 8,
    ability: { id: 'jeitinho', name: 'Jeitinho Caramelo', cd: 7, desc: 'Usa a habilidade de uma raça aleatória — com 30% mais força. Sempre dá um jeito.' },
    look: { len: 15, h: 8, leg: 5, head: 5, snout: 3, ear: 'flop', tail: 'curl', fur: '#d8964a', fur2: '#b06c26', belly: '#f2d0a0', pattern: 'solid', fluff: 0 },
    skins: [
      { name: 'Caramelo', fur: '#d8964a', fur2: '#b06c26', belly: '#f2d0a0' },
      { name: 'Pretinho', fur: '#2a2420', fur2: '#16120e', belly: '#d8a060', pattern: 'tan', price: 2000 },
    ],
  },
];

// Raças com sprite sheet desenhada (assets_src/sheets). As demais ficam na coleção como "em breve"
// e aparecem automaticamente quando uma folha nova for adicionada ao tools/manifest.mjs.
export const DOGS_WITH_ART = ['dachshund', 'chihuahua', 'golden', 'poodle', 'border_collie', 'bulldog', 'husky', 'german_shepherd', 'rottweiler', 'saint_bernard',
  'beagle', 'pug', 'corgi', 'dalmatian', 'greyhound', 'doberman', 'akita', 'pomeranian', 'shiba', 'caramelo'];
for (const d of DOGS) d.art = DOGS_WITH_ART.includes(d.id);
export const DOG_MAP = Object.fromEntries(DOGS.map(d => [d.id, d]));
export const DOG_IDS = DOGS.map(d => d.id);
// Desbloqueio alternativo por desafio (além da compra).
export const DOG_CHALLENGES = {
  saint_bernard: { stat: 'revives', goal: 10, text: 'Reviva aliados 10 vezes no co-op' },
  caramelo: { stat: 'missionsDone', goal: 15, text: 'Complete 15 missões' },
  german_shepherd: { stat: 'bossKills', goal: 3, text: 'Derrote 3 chefes' },
  greyhound: { stat: 'bestWave', goal: 20, text: 'Alcance a onda 20' },
};
