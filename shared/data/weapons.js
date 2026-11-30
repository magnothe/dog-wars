// Arsenal completo. Cada arma descreve o projétil e seus efeitos; a simulação
// (shared/sim/world.js) interpreta as flags genéricas, então criar uma arma nova
// geralmente é só combinar flags existentes.
//
// dmg      dano por projétil          rate   disparos por segundo
// speed    velocidade (px/s)          range  alcance (px)
// spread   dispersão (rad)            count  projéteis por disparo
// pierce   gatos atravessados         bounce ricochetes até o gato mais próximo
// explode  {r, dmg} explosão no impacto/fim        cloud {r, dps, t} nuvem tóxica
// slip     chance de escorregar       bubble prende em bolha (s)
// boomerang volta ao dono             burn {dps, t} queimadura
// homing   força de perseguição       knock  empurrão
// burst    {n, gap} rajada            spinup aquecimento (minigun)
// split    {n, dmg} ao acertar espalha mini projéteis   slowMove multiplicador de movimento ao atirar
// evo      evolução desbloqueada por carta durante a partida

export const PROJECTILE_KINDS = [
  'bullet', 'banana', 'sausage', 'hotdog', 'pellet', 'kibble', 'tennis', 'bubble', 'frisbee', 'cheese',
  'fart', 'bone', 'duck', 'rocket', 'flame', 'sniper', 'sonic', 'star', 'hairball', 'orb', 'laser', 'yarn',
  'coin', 'treat', 'water', 'mini_banana', 'shell', 'needle',
];
export const PROJ_INDEX = Object.fromEntries(PROJECTILE_KINDS.map((k, i) => [k, i]));

export const WEAPONS = [
  // ---------------- criativas ----------------
  { id: 'sausage_launcher', name: 'Lança-Salsichas', rarity: 'comum', price: 0, type: 'criativa', kind: 'sausage',
    desc: 'Arma oficial do Dachshund. Dispara salsichas em alta velocidade.',
    dmg: 12, rate: 3.6, speed: 360, range: 152, spread: 0.05, pierce: 1, sound: 'squish',
    evo: { name: 'Salsichão Infinito', desc: 'Salsichas gigantes que atravessam 6 gatos e voam mais rápido.', patch: { pierce: 6, speed: 460, size: 2, dmg: 18 } } },
  { id: 'banana_gun', name: 'Banana Gun', rarity: 'comum', price: 300, type: 'criativa', kind: 'banana',
    desc: 'Dispara bananas giratórias. Gatos atingidos podem escorregar e ficar tontos.',
    dmg: 10, rate: 2.8, speed: 240, range: 142, spread: 0.06, slip: 0.4, sound: 'boing',
    evo: { name: 'Banana Nuclear', desc: 'Cada banana explode numa chuva de 6 mini-bananas radioativas.', patch: { split: { n: 6, dmg: 7, kind: 'mini_banana' }, explode: { r: 26, dmg: 14, color: '#f8e040' }, slip: 0.7 } } },
  { id: 'ball_gun', name: 'Metralhadora de Bolinhas', rarity: 'incomum', price: 900, type: 'criativa', kind: 'pellet',
    desc: 'Uma chuva de bolinhas coloridas. Não para nunca.',
    dmg: 4.5, rate: 13, speed: 290, range: 130, spread: 0.13, sound: 'tick',
    evo: { name: 'Bolinhas Saltitantes', desc: 'As bolinhas ricocheteiam entre 2 gatos.', patch: { bounce: 2, dmg: 5.5 } } },
  { id: 'tennis_launcher', name: 'Lançador de Bolas de Tênis', rarity: 'incomum', price: 1100, type: 'criativa', kind: 'tennis',
    desc: 'Bolas que ricocheteiam de gato em gato. Buscar nunca foi tão útil.',
    dmg: 14, rate: 2.2, speed: 280, range: 170, spread: 0.03, bounce: 3, sound: 'thwack',
    evo: { name: 'Grand Slam', desc: 'Ricocheteia 8 vezes, mais rápido e mais forte.', patch: { bounce: 8, speed: 350, dmg: 18 } } },
  { id: 'bone_boomerang', name: 'Bumerangue de Osso', rarity: 'incomum', price: 1300, type: 'criativa', kind: 'bone',
    desc: 'Vai, acerta todo mundo, e volta. Como um bom cachorro.',
    dmg: 16, rate: 1.5, speed: 230, range: 118, pierce: 99, boomerang: true, sound: 'whoosh',
    evo: { name: 'Osso Triplo', desc: 'Lança 3 bumerangues em leque.', patch: { count: 3, spread: 0.5, dmg: 18 } } },
  { id: 'kibble_cannon', name: 'Canhão de Ração', rarity: 'rara', price: 2400, type: 'criativa', kind: 'kibble',
    desc: 'Uma quantidade irresponsável de ração em alta velocidade.',
    dmg: 4.5, rate: 1.4, speed: 290, range: 95, spread: 0.6, count: 10, knock: 40, sound: 'shotgun',
    evo: { name: 'Ração Premium', desc: '16 grãos, e cada um se divide ao acertar.', patch: { count: 16, split: { n: 2, dmg: 3, kind: 'kibble' } } } },
  { id: 'hotdog_bazooka', name: 'Bazuca de Cachorro-Quente', rarity: 'rara', price: 2800, type: 'criativa', kind: 'hotdog',
    desc: 'Cachorros-quentes explosivos com mostarda extra.',
    dmg: 22, rate: 1.0, speed: 210, range: 190, explode: { r: 34, dmg: 30, color: '#ffb030' }, sound: 'thump',
    evo: { name: 'Combo Família', desc: 'A explosão solta 4 mini-cachorros-quentes explosivos.', patch: { split: { n: 4, dmg: 10, kind: 'hotdog', explode: { r: 20, dmg: 14 } } } } },
  { id: 'bubble_gun', name: 'Arma de Bolhas', rarity: 'rara', price: 2600, type: 'criativa', kind: 'bubble',
    desc: 'Prende os gatos em bolhas de sabão. Eles odeiam banho.',
    dmg: 6, rate: 2.6, speed: 150, range: 132, spread: 0.1, bubble: 2.2, sound: 'bubble',
    evo: { name: 'Bolha Gigante', desc: 'Bolhas enormes que prendem gatos em área ao estourar.', patch: { size: 2, explode: { r: 30, dmg: 10, color: '#90e0ff', bubble: 2 } } } },
  { id: 'frisbee', name: 'Frisbee Explosivo', rarity: 'epica', price: 5200, type: 'criativa', kind: 'frisbee',
    desc: 'Atravessa todos os gatos e explode no fim do voo.',
    dmg: 18, rate: 1.5, speed: 250, range: 180, pierce: 99, explode: { r: 38, dmg: 26, color: '#ff5050', atEnd: true }, sound: 'whoosh',
    evo: { name: 'Frisbee Fractal', desc: 'Ao explodir, divide-se em 3 frisbees menores.', patch: { split: { n: 3, dmg: 12, kind: 'frisbee', pierce: 99 } } } },
  { id: 'cheese_cannon', name: 'Canhão de Queijo', rarity: 'epica', price: 5600, type: 'criativa', kind: 'cheese',
    desc: 'Bolas gigantes de queijo que atropelam fileiras de gatos.',
    dmg: 42, rate: 0.95, speed: 170, range: 180, pierce: 4, knock: 120, size: 2, sound: 'thump',
    evo: { name: 'Fondue Fatal', desc: 'Deixa poças de queijo derretido que grudam e queimam os gatos.', patch: { pierce: 99, trail: { kind: 'cheese', r: 16, dps: 14, t: 2.5, slow: 0.5 } } } },
  { id: 'fart_launcher', name: 'Lança-Peidos', rarity: 'epica', price: 6000, type: 'criativa', kind: 'fart',
    desc: 'Cria nuvens tóxicas que fazem os gatos chorarem. E desmaiarem.',
    dmg: 6, rate: 1.3, speed: 130, range: 88, cloud: { r: 32, dps: 20, t: 3.2 }, sound: 'fart',
    evo: { name: 'Peido Nuclear', desc: 'Nuvens gigantes, radioativas e que puxam os gatos.', patch: { cloud: { r: 56, dps: 38, t: 4, pull: 40 } } } },
  { id: 'duck_cannon', name: 'Canhão de Patinhos', rarity: 'lendaria', price: 11000, type: 'criativa', kind: 'duck',
    desc: 'Patinhos de borracha teleguiados que explodem com um QUACK.',
    dmg: 18, rate: 2.0, speed: 200, range: 200, homing: 3.5, explode: { r: 32, dmg: 30, color: '#ffe040' }, sound: 'squeak',
    evo: { name: 'Patinho Rei', desc: 'Cada explosão libera 3 patinhos teleguiados.', patch: { split: { n: 3, dmg: 12, kind: 'duck', homing: 5, explode: { r: 22, dmg: 16 } } } } },
  { id: 'sonic_bark', name: 'Latido Sônico', rarity: 'mitica', price: 24000, type: 'criativa', kind: 'sonic',
    desc: 'Um AU tão alto que vira onda de choque. Atravessa tudo e cresce no caminho.',
    dmg: 30, rate: 2.4, speed: 250, range: 165, pierce: 99, grow: 2.2, knock: 70, sound: 'bark_big',
    evo: { name: 'Uivo Supremo', desc: 'Três ondas em leque que atordoam os gatos.', patch: { count: 3, spread: 0.55, stun: 0.6 } } },
  { id: 'rainbow_staff', name: 'Cajado Arco-Íris', rarity: 'mitica', price: 26000, type: 'criativa', kind: 'star',
    desc: 'Estrelas arco-íris que perseguem gatos e saltam em corrente.',
    dmg: 16, rate: 5, speed: 250, range: 205, homing: 6, bounce: 2, spread: 0.3, sound: 'sparkle',
    evo: { name: 'Supernova Fofa', desc: 'Dispara 2 estrelas e cada uma explode ao fim.', patch: { count: 2, explode: { r: 24, dmg: 14, color: '#ff80ff', atEnd: true } } } },
  // ---------------- reais (cartunescas) ----------------
  { id: 'pistol', name: 'Pistola', rarity: 'comum', price: 0, type: 'real', kind: 'bullet',
    desc: 'Confiável e simples. Todo herói começa em algum lugar.',
    dmg: 11, rate: 3.2, speed: 340, range: 148, spread: 0.04, sound: 'pistol',
    evo: { name: 'Pistola Dourada', desc: '+30% de chance crítica e balas que atravessam 2 gatos.', patch: { crit: 0.3, pierce: 2, dmg: 14 } } },
  { id: 'dual_pistols', name: 'Pistolas Duplas', rarity: 'incomum', price: 1000, type: 'real', kind: 'bullet',
    desc: 'Duas pistolas, o dobro de estilo. Alterna os tiros entre as patas.',
    dmg: 8.5, rate: 6, speed: 340, range: 135, spread: 0.07, dual: true, sound: 'pistol',
    evo: { name: 'Akimbo Tempestade', desc: 'Cada disparo sai das duas pistolas ao mesmo tempo.', patch: { count: 2, spread: 0.12, rate: 6.5 } } },
  { id: 'revolver', name: 'Revólver', rarity: 'incomum', price: 1200, type: 'real', kind: 'bullet',
    desc: 'Seis tiros, muito dano. Faroeste canino.',
    dmg: 30, rate: 1.7, speed: 400, range: 175, spread: 0.02, pierce: 1, knock: 40, sound: 'revolver',
    evo: { name: 'Six Shooter', desc: 'As balas ricocheteiam em 3 gatos.', patch: { bounce: 3, dmg: 34 } } },
  { id: 'smg', name: 'Submetralhadora', rarity: 'incomum', price: 1500, type: 'real', kind: 'bullet',
    desc: 'Rápida e barulhenta. Precisão é opcional.',
    dmg: 6, rate: 11, speed: 330, range: 125, spread: 0.15, sound: 'smg',
    evo: { name: 'Vespa', desc: 'Balas levemente teleguiadas.', patch: { homing: 3, spread: 0.1, dmg: 7 } } },
  { id: 'shotgun', name: 'Espingarda', rarity: 'rara', price: 2600, type: 'real', kind: 'pellet',
    desc: 'De perto, resolve qualquer discussão com gatos.',
    dmg: 8, rate: 1.25, speed: 320, range: 92, spread: 0.45, count: 6, knock: 60, sound: 'shotgun',
    evo: { name: 'Bafo de Dragão', desc: 'Chumbos incendiários que queimam os gatos.', patch: { count: 8, burn: { dps: 10, t: 3 } } } },
  { id: 'ak47', name: 'AK-47', rarity: 'rara', price: 3000, type: 'real', kind: 'bullet',
    desc: 'Um clássico. Coice forte, dano forte.',
    dmg: 13, rate: 8, speed: 380, range: 185, spread: 0.09, sound: 'rifle',
    evo: { name: 'AK Dourada', desc: 'Balas douradas: +dano e atravessam 2 gatos.', patch: { dmg: 17, pierce: 2 } } },
  { id: 'assault_rifle', name: 'Rifle de Assalto', rarity: 'rara', price: 3200, type: 'real', kind: 'bullet',
    desc: 'Rajadas de 3 tiros extremamente precisas.',
    dmg: 14, rate: 2.6, speed: 420, range: 210, spread: 0.03, burst: { n: 3, gap: 0.07 }, sound: 'rifle',
    evo: { name: 'Rajada Tática', desc: 'Rajadas de 5 tiros perfurantes.', patch: { burst: { n: 5, gap: 0.06 }, pierce: 1 } } },
  { id: 'sniper', name: 'Rifle de Precisão', rarity: 'epica', price: 6000, type: 'real', kind: 'sniper',
    desc: 'Um tiro, vários gatos. Atravessa fileiras inteiras.',
    dmg: 75, rate: 0.9, speed: 720, range: 295, pierce: 5, knock: 50, crit: 0.15, sound: 'sniper',
    evo: { name: 'Canhão Gauss', desc: 'Atravessa tudo e explode cada gato atingido.', patch: { pierce: 99, dmg: 90, hitExplode: { r: 22, dmg: 25 } } } },
  { id: 'minigun', name: 'Minigun', rarity: 'epica', price: 7000, type: 'real', kind: 'bullet',
    desc: 'BRRRRRRT. Precisa aquecer, depois não para mais.',
    dmg: 6.5, rate: 22, speed: 360, range: 155, spread: 0.17, spinup: 0.7, slowMove: 0.65, sound: 'minigun',
    evo: { name: 'Minigun Laser', desc: 'Sem dispersão, mais dano e sem lentidão.', patch: { kind: 'laser', spread: 0.04, dmg: 8, slowMove: 0.9 } } },
  { id: 'flamethrower', name: 'Lança-Chamas', rarity: 'epica', price: 6500, type: 'real', kind: 'flame',
    desc: 'Gato tostado. Curto alcance, atravessa tudo e queima.',
    dmg: 3.5, rate: 24, speed: 165, range: 68, spread: 0.32, pierce: 99, burn: { dps: 8, t: 2.5 }, sound: 'flame',
    evo: { name: 'Chama Azul', desc: 'Chamas azuis com mais alcance e o dobro de queimadura.', patch: { range: 115, dmg: 5, burn: { dps: 16, t: 3 }, blue: true } } },
  { id: 'rocket_launcher', name: 'Lançador de Foguetes', rarity: 'lendaria', price: 12000, type: 'real', kind: 'rocket',
    desc: 'Foguetes que aceleram e fazem crateras.',
    dmg: 40, rate: 0.85, speed: 140, accel: 520, range: 235, explode: { r: 46, dmg: 55, color: '#ff7030' }, sound: 'rocket',
    evo: { name: 'Enxame', desc: 'Dispara 4 mini-foguetes teleguiados.', patch: { count: 4, spread: 0.5, homing: 4, dmg: 22, explode: { r: 32, dmg: 30, color: '#ff7030' } } } },
];

export const WEAPON_MAP = Object.fromEntries(WEAPONS.map(w => [w.id, w]));
export const WEAPON_IDS = WEAPONS.map(w => w.id);
export const WEAPON_MAX_LEVEL = 5;

// Custo de melhoria no Arsenal (nível atual -> próximo)
export function weaponUpgradeCost(w, level) {
  const base = { comum: 250, incomum: 400, rara: 650, epica: 1000, lendaria: 1600, mitica: 2500 }[w.rarity] || 300;
  return Math.round(base * Math.pow(1.75, level - 1));
}

// Stats finais de uma arma considerando nível do Arsenal e evolução da partida.
export function weaponStats(id, level = 1, evolved = false) {
  const base = WEAPON_MAP[id] || WEAPON_MAP.pistol;
  const s = { ...base };
  if (evolved && base.evo) Object.assign(s, base.evo.patch);
  const lv = Math.max(1, Math.min(WEAPON_MAX_LEVEL, level));
  s.dmg = s.dmg * (1 + 0.15 * (lv - 1));
  s.rate = s.rate * (1 + 0.05 * (lv - 1));
  if (s.explode) s.explode = { ...s.explode, dmg: s.explode.dmg * (1 + 0.15 * (lv - 1)) };
  s.level = lv;
  s.evolved = !!evolved;
  return s;
}
