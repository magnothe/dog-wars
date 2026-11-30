// Arenas. O layout é gerado de forma determinística em shared/sim/mapgen.js a partir
// do `layout` e de uma semente — cliente e servidor geram exatamente o mesmo mapa.

export const MAPS = [
  { id: 'park', name: 'Parque dos Cachorros', unlockWave: 0, price: 0, layout: 'park', ambient: 0.0, music: 'battle',
    desc: 'Grama, árvores, bancos, um lago e brinquedos. Onde tudo começou.',
    floor: { a: '#5fae4a', b: '#56a443', c: '#6dbb55', path: '#d8c08a', pathB: '#cbb07a' },
    hazard: 'Lago: água deixa todos mais lentos.', bias: {} },
  { id: 'city', name: 'Cidade dos Gatos', unlockWave: 5, price: 2500, layout: 'city', ambient: 0.18, music: 'battle',
    desc: 'Ruas, prédios e becos dominados pelos felinos. Cuidado com o trânsito!',
    floor: { a: '#6c6f7a', b: '#666974', c: '#757884', path: '#4a4c55', pathB: '#f0d040' },
    hazard: 'Trânsito: carros anunciados atravessam as ruas atropelando todos.', bias: { preto: 1.8, siames: 1.4 } },
  { id: 'factory', name: 'Fábrica de Ração', unlockWave: 10, price: 5000, layout: 'factory', ambient: 0.28, music: 'battle',
    desc: 'Máquinas, esteiras e montanhas de ração. Os gatos querem o estoque.',
    floor: { a: '#8a8478', b: '#827c70', c: '#958f82', path: '#5a5650', pathB: '#e0a030' },
    hazard: 'Esteiras empurram quem pisa nelas.', bias: { maine_coon: 1.5, british: 1.5, robo: 1.3 } },
  { id: 'desert', name: 'Deserto das Salsichas', unlockWave: 15, price: 8000, layout: 'desert', ambient: 0.0, music: 'battle',
    desc: 'Areia, cactos e tempestades de areia. Quente como uma chapa de hot-dog.',
    floor: { a: '#e8c47a', b: '#e0ba6e', c: '#f0cf88', path: '#d4a85a', pathB: '#c89a4e' },
    hazard: 'Cactos espetam. Tempestades de areia reduzem a visão e a velocidade.', bias: { bengal: 1.8, sphynx: 1.6 } },
  { id: 'lab', name: 'Laboratório Felino', unlockWave: 20, price: 12000, layout: 'lab', ambient: 0.38, music: 'battle',
    desc: 'Experimentos proibidos, poças tóxicas e gatos geneticamente modificados.',
    floor: { a: '#c8d4dc', b: '#bcc8d2', c: '#d4dee6', path: '#8a9aa8', pathB: '#60e0a0' },
    hazard: 'Poças tóxicas ferem cachorros e curam gatos.', bias: { sphynx: 2.2, robo: 2.5, azul_russo: 1.4 } },
  { id: 'castle', name: 'Castelo dos Gatos', unlockWave: 25, price: 18000, layout: 'castle', ambient: 0.42, music: 'boss',
    desc: 'O trono da Rainha. Lava, tochas e a guarda real. Chefes a cada 5 ondas.',
    floor: { a: '#6a5a6e', b: '#625266', c: '#74647a', path: '#8a2a3a', pathB: '#b03a4a' },
    hazard: 'Rachaduras de lava queimam. Chefe a cada 5 ondas.', bias: { british: 1.4, angora: 1.4 }, bossEvery: 5 },
];

export const MAP_MAP = Object.fromEntries(MAPS.map(m => [m.id, m]));
export const WORLD_W = 1120;
export const WORLD_H = 800;
