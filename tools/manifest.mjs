// Mapa das sprite sheets (assets_src/sheets/N.jpg, 1376x768) -> animações.
// Cada animação é uma caixa [x0,y0,x1,y1] (ou lista de caixas): pega os componentes cujo centro cai
// dentro dela, descarta fragmentos pequenos e ordena da esquerda p/ direita (linha a linha).
// Opções: { box, take:[índices], split:N (divide em N quadros iguais), crop:true (recorta a região
//          inteira e remove o fundo amostrado das bordas), one:true (só o maior componente) }
// face: 1 = sprite olha para a direita (padrão), -1 = esquerda.
// noHue: não remover tons magenta internos (folhas com roxo/rosa no personagem).

const R = ['comum', 'incomum', 'rara', 'epica', 'lendaria', 'mitica'];
const one = box => ({ box, one: true });
// retrato com fundo magenta: o fundo vira roxo escuro e o retrato fica quadrado
const face = box => ({ box, one: true, bg: '#3a2348' });
const crop = box => ({ box, crop: true });
// quadro colado nos vizinhos: recorta só o que está na caixa, sem os restos encostados nas laterais
const clip = box => ({ box, clip: true });
// salas do lobby: piso magenta vira piso sólido ('room') ou fundo transparente sem grade ('cut')
const room = (box, mode = 'room', floor, keep) => ({ box, crop: true, room: mode, floor, keep });
const rar = boxes => Object.fromEntries(boxes.map((b, i) => [R[i], Array.isArray(b) ? one(b) : b]));

export const SHEETS = {
  // ------------------------------------------------------------ cachorros
  9: { id: 'german_shepherd', kind: 'dog', anims: {
    run: [250, 210, 1030, 300], attack: [270, 325, 850, 410], hurt: [260, 420, 660, 535], ko: [260, 565, 430, 625],
    special: [260, 640, 840, 750], ally: [905, 650, 1145, 740], portrait: one([20, 58, 152, 195]) } },
  10: { id: 'husky', kind: 'dog', anims: {
    run: [140, 180, 760, 275], attack: [140, 290, 745, 380], hurt: [140, 405, 405, 490], ko: [300, 530, 445, 595],
    special: [270, 620, 680, 750], fx_storm: one([700, 540, 955, 750]), portrait: one([1125, 505, 1345, 725]) } },

  // ------------------------------------------------------------ gatos
  11: { id: 'laranja', kind: 'cat', anims: {
    idle: [130, 20, 600, 135], run: [125, 145, 1115, 255], attack: [120, 265, 995, 385], hurt: [125, 395, 600, 500],
    die: [125, 520, 1120, 625], frozen: [120, 635, 640, 765], portrait: one([1140, 55, 1362, 265]) } },
  12: { id: 'siames', kind: 'cat', anims: {
    run: [450, 95, 1025, 210], attack: [230, 220, 1205, 335], hurt: [255, 335, 670, 470], die: [235, 475, 1220, 590],
    frozen: [230, 600, 855, 755], portrait: one([1180, 55, 1350, 228]) } },
  13: { id: 'maine_coon', kind: 'cat', anims: {
    idle: [10, 38, 775, 152], run: [10, 192, 1140, 305], attack: [10, 325, 1360, 482], hurt: [95, 520, 560, 625],
    die: [clip([10, 628, 188, 755]), clip([188, 628, 351, 755]), clip([351, 628, 514, 755]), clip([514, 628, 720, 755])], frozen: [748, 565, 1366, 765], portrait: one([1158, 25, 1370, 262]) } },
  14: { id: 'persa', kind: 'cat', anims: {
    run: [515, 40, 1000, 170], attack: [175, 210, 1160, 345], hurt: [620, 400, 1150, 530], die: [20, 600, 760, 740],
    frozen: [815, 595, 1345, 755], portrait: one([1170, 10, 1360, 190]),
    proj_hairball: [45, 405, 345, 505], fx_hairball: one([415, 445, 515, 525]) } },
  15: { id: 'sphynx', kind: 'cat', noHue: true, tightBg: true, anims: {
    run: [130, 50, 895, 155], attack: [130, 350, 1260, 445], hurt: [130, 495, 455, 595], die: [570, 520, 1030, 590],
    frozen: { box: [125, 630, 470, 750], one: true, split: 3 }, portrait: one([1155, 35, 1355, 260]) } },
  16: { id: 'bengal', kind: 'cat', anims: {
    run: [20, 70, 1130, 165], attack: [20, 195, 1160, 310], hurt: [20, 330, 615, 455], die: [25, 490, 910, 595],
    frozen: [30, 630, 710, 748], portrait: one([1175, 30, 1345, 180]) } },
  17: { id: 'preto', kind: 'cat', noHue: true, anims: {
    run: [20, 75, 950, 175], attack: [25, 245, 960, 360], hurt: [25, 428, 470, 552], die: [585, 450, 1345, 555],
    vanish: [30, 615, 1000, 745], portrait: one([1145, 15, 1357, 230]) } },
  18: { id: 'ragdoll', kind: 'cat', anims: {
    run: [250, 68, 1330, 195], attack: [240, 215, 1160, 330], hurt: [245, 350, 690, 465], die: [245, 480, 1080, 600],
    frozen: [235, 600, 920, 755], portrait: one([1128, 520, 1352, 745]) } },
  19: { id: 'scottish', kind: 'cat', anims: {
    run: [295, 45, 670, 145], attack: one([390, 195, 545, 295]), hurt: one([395, 345, 520, 450]), die: [420, 525, 900, 600],
    frozen: [230, 615, 890, 765], portrait: one([1120, 85, 1350, 310]) } },
  20: { id: 'angora', kind: 'cat', anims: {
    run: { box: [[180, 70, 315, 192], [820, 65, 1075, 192]] }, attack: [180, 195, 950, 330], hurt: [180, 345, 565, 470],
    die: [180, 485, 960, 610], frozen: [180, 612, 820, 750], portrait: one([1170, 25, 1355, 190]) } },
  21: { id: 'azul_russo', kind: 'cat', anims: {
    idle: [118, 22, 582, 132], run: [110, 148, 1118, 253], attack: [110, 265, 1118, 378], hurt: [118, 390, 708, 502],
    die: [125, 520, 1125, 628], frozen: [105, 632, 728, 765], portrait: one([1143, 10, 1355, 258]) } },
  22: { id: 'british', kind: 'cat', anims: {
    run: [155, 30, 1035, 152], attack: [160, 172, 1190, 312], hurt: [152, 328, 575, 448], die: [155, 470, 1180, 590],
    frozen: [158, 608, 810, 760], portrait: one([1180, 5, 1370, 182]) } },
  23: { id: 'branco', kind: 'cat', anims: {
    idle: [45, 30, 530, 130], run: [clip([22, 163, 145, 252]), [148, 160, 1100, 250]], attack: [155, 272, 962, 372], hurt: [165, 392, 665, 503],
    die: [165, 535, 1095, 622], frozen: [155, 632, 682, 757], portrait: one([1137, 8, 1350, 260]) } },
  24: { id: 'malhado', kind: 'cat', anims: {
    run: [128, 38, 1000, 148], attack: [126, 175, 1100, 302], hurt: [128, 328, 680, 445], die: [138, 475, 1108, 580],
    frozen: [118, 608, 690, 755], portrait: one([1133, 10, 1360, 265]) } },

  // ------------------------------------------------------------ chefes
  25: { id: 'gato_de_beco', kind: 'boss', anims: {
    run: [18, 40, 1000, 165], roar: [18, 180, 1020, 325], attack: [18, 335, 1170, 485], hurt: [18, 500, 505, 625],
    die: [15, 640, 1180, 755], portrait: one([1155, 10, 1360, 270]) } },
  26: { id: 'rei_maine', kind: 'boss', anims: {
    run: [113, 22, 985, 132], roar: [113, 138, 1095, 262], attack: [113, 268, 1360, 395], summon: [113, 400, 1070, 515],
    hurt: [113, 515, 690, 635], die: [113, 650, 1360, 760], portrait: one([1150, 12, 1362, 232]) } },
  27: { id: 'gato_imperial', kind: 'boss', noHue: true, anims: {
    run: [62, 40, 1008, 162], roar: [62, 200, 1062, 320], attack: [52, 350, 1230, 468], hurt: [780, 485, 1342, 600],
    die: [clip([52, 627, 192, 755]), [192, 625, 1355, 755]], portrait: one([1120, 8, 1365, 268]),
    proj_orb: [200, 515, 555, 582], fx_orb: one([600, 512, 672, 580]) } },
  28: { id: 'tanque_felino', kind: 'boss', anims: {
    // ataque: os clarões dos tiros grudam um tanque no outro, então cada quadro é recortado na sua caixa
    run: [clip([25, 25, 200, 135]), [200, 18, 1142, 135]], roar: [42, 140, 968, 256],
    attack: [clip([40, 262, 220, 382]), clip([220, 262, 414, 382]), clip([414, 262, 610, 382]), clip([610, 262, 803, 382]),
      clip([803, 262, 1004, 382]), clip([1004, 262, 1186, 382]), clip([1186, 262, 1360, 382])], missiles: [42, 390, 1168, 512],
    hurt: [42, 513, 982, 640], die: [42, 650, 1160, 760], portrait: one([1183, 5, 1358, 238]) } },
  29: { id: 'rainha', kind: 'boss', noHue: true, anims: {
    run: [25, 115, 410, 218], attack: [433, 120, 890, 218], hurt: [905, 118, 1178, 218], transform: [30, 262, 462, 398],
    run2: { box: [482, 262, 852, 378], one: true, split: 3 }, attack2: [865, 262, 1355, 405], die: [15, 628, 1170, 750],
    proj_orb: [612, 500, 778, 545], portrait: one([1220, 92, 1355, 240]), portrait2: one([1225, 615, 1350, 755]) } },

  // ------------------------------------------------------------ efeitos de aviso
  30: { id: 'telegraph', kind: 'fx', noHue: true, anims: {
    circle: [200, 75, 1225, 180], ring: [320, 190, 960, 300], lane: [185, 320, 1345, 400], cone: [195, 425, 1045, 525],
    arrow: [200, 565, 1350, 615], warn: [205, 650, 645, 755] } },

  // ------------------------------------------------------------ armas
  31: { id: 'duck_cannon', kind: 'weapon', anims: { ...rar([[70, 55, 190, 165], [285, 55, 415, 165], [505, 55, 635, 165], [735, 55, 848, 165], [945, 55, 1065, 165], [1185, 55, 1310, 165]]),
    icon: one([1120, 295, 1210, 385]), proj: [770, 640, 1080, 715] } },
  32: { id: 'pistol', kind: 'weapon', anims: { ...rar([
    { box: [52, 350, 218, 458], crop: true, open: true, panel: true, fill: true },
    { box: [266, 350, 444, 458], crop: true, open: true, panel: true },
    { box: [492, 352, 658, 458], crop: true, open: true, panel: true },
    { box: [702, 352, 862, 458], crop: true, open: true, panel: true },
    { box: [905, 358, 1092, 455], crop: true, open: true, panel: true },
    { box: [925, 598, 1070, 654], crop: true, open: true, panel: true }]),
    icon: { box: [1158, 380, 1320, 508], crop: true, panel: true } } },
  33: { id: 'dual_pistols', kind: 'weapon', anims: { ...rar([crop([835, 160, 935, 220]), [965, 155, 1058, 220], [1095, 155, 1192, 220], [1225, 155, 1325, 220], [965, 340, 1062, 405], [1222, 340, 1325, 405]]),
    icon: one([1015, 528, 1185, 692]) } },
  34: { id: 'revolver', kind: 'weapon', anims: { ...rar([[325, 218, 468, 308], [510, 218, 652, 308], [692, 218, 835, 308], [862, 218, 1003, 308], [1030, 218, 1175, 308], [1200, 218, 1340, 308]]),
  } },
  35: { id: 'shotgun', kind: 'weapon', keepHue: true, anims: { ...rar([[20, 425, 100, 470], [20, 488, 108, 535], [20, 548, 100, 600], [20, 618, 102, 672], [20, 688, 102, 746], [805, 685, 885, 745]]),
    icon: one([38, 205, 170, 362]) } },
  36: { id: 'smg', kind: 'weapon', anims: { ...rar([crop([648, 112, 736, 196]), crop([765, 112, 852, 196]), crop([882, 112, 968, 196]), crop([998, 112, 1084, 196]), crop([1115, 112, 1202, 196]), crop([1235, 112, 1322, 196])]),
    icon: one([915, 332, 1050, 470]) } },
  37: { id: 'ak47', kind: 'weapon', anims: { ...rar([[20, 250, 122, 296], [20, 340, 225, 392], [20, 428, 228, 485], [22, 515, 230, 570], [22, 602, 230, 658], [22, 676, 234, 742]]),
    icon: one([1088, 55, 1290, 272]) } },
  38: { id: 'assault_rifle', kind: 'weapon', anims: { ...rar([
    { box: [55, 350, 200, 480], crop: true, open: true, panel: true, fill: true },
    { box: [235, 350, 410, 480], crop: true, open: true, panel: true },
    { box: [440, 350, 615, 480], crop: true, open: true, panel: true },
    { box: [50, 575, 205, 705], crop: true, rot: 38, open: true, panel: true },
    { box: [233, 575, 410, 705], crop: true, rot: 38, open: true, panel: true },
    { box: [440, 575, 615, 705], crop: true, rot: 38, open: true, panel: true }]),
    icon: crop([950, 535, 1130, 710]) } },
  39: { id: 'sniper', kind: 'weapon', anims: { ...rar([crop([1018, 266, 1172, 315]), [1018, 350, 1165, 398], [1015, 430, 1165, 480], [1015, 515, 1165, 565], [1015, 598, 1165, 648], [1015, 680, 1165, 730]]),
    icon: one([312, 268, 425, 383]), proj: one([1255, 108, 1340, 134]) } },
  40: { id: 'minigun', kind: 'weapon', anims: { ...rar([[345, 360, 478, 425], [508, 360, 642, 425], [670, 360, 805, 425], [833, 360, 968, 425], [1000, 355, 1143, 430], [1175, 345, 1330, 438]]),
    icon: one([200, 620, 330, 735]) } },
  41: { id: 'flamethrower', kind: 'weapon', also: 'rocket_launcher', anims: { ...rar([[25, 55, 92, 97], [315, 55, 382, 97], [408, 55, 487, 100], [600, 55, 678, 100], [700, 55, 775, 100], [797, 55, 867, 100]]),
    r_comum: one([15, 280, 108, 322]), r_incomum: one([318, 280, 425, 322]), r_rara: one([218, 280, 308, 322]), r_epica: one([433, 280, 557, 322]), r_lendaria: one([695, 280, 775, 322]), r_mitica: one([785, 275, 880, 325]),
    flame: [510, 590, 830, 650], explosion: [935, 520, 1245, 585], explosion2: [935, 598, 1255, 660], explosion3: [945, 685, 1340, 735] } },
  42: { id: 'banana_gun', kind: 'weapon', strictBg: true, anims: { ...rar([crop([306, 290, 422, 350]), crop([465, 290, 603, 350]), crop([645, 290, 762, 350]), crop([815, 290, 928, 350]), crop([982, 290, 1100, 350]), crop([1167, 286, 1290, 350])]),
    evo: one([295, 415, 447, 495]), icon: one([310, 60, 378, 125]), proj: one([1000, 220, 1055, 258]) } },
  43: { id: 'sausage_launcher', kind: 'weapon', anims: { ...rar([[545, 85, 645, 170], [728, 85, 828, 170], [893, 85, 990, 170], [540, 268, 642, 360], [727, 268, 830, 360], [897, 268, 1000, 360]]),
    icon: crop([1110, 120, 1315, 280]), proj: one([718, 512, 792, 545]) } },
  44: { id: 'hotdog_bazooka', kind: 'weapon', anims: { ...rar([[410, 428, 542, 500], [636, 428, 770, 500], [878, 428, 1008, 500], [1140, 428, 1275, 500], [382, 580, 556, 684], [1148, 585, 1320, 688]]),
    icon: one([612, 145, 748, 235]), proj: one([1137, 160, 1187, 190]), fx: one([1225, 125, 1340, 225]) } },
  45: { id: 'ball_gun', kind: 'weapon', anims: { ...rar([[518, 38, 602, 85], [518, 95, 602, 147], [518, 155, 602, 207], [518, 215, 602, 268], [512, 280, 606, 330], [518, 338, 600, 388]]),
    icon: one([45, 530, 265, 695]) } },
  46: { id: 'kibble_cannon', kind: 'weapon', anims: { ...rar([[62, 540, 190, 652], [285, 540, 415, 652], [510, 540, 640, 652], [735, 540, 862, 652], [955, 540, 1085, 652], [1175, 540, 1305, 652]]),
    icon: one([457, 105, 545, 202]), proj: one([980, 318, 1028, 372]) } },
  47: { id: 'tennis_launcher', kind: 'weapon', anims: { ...rar([[40, 85, 172, 188], [235, 85, 375, 188], [435, 85, 570, 188], [635, 85, 762, 188], [828, 85, 962, 188], [1025, 85, 1155, 188]]),
    icon: one([930, 280, 1020, 375]), proj: [762, 785, 1010, 832] } },
  48: { id: 'bubble_gun', kind: 'weapon', anims: { ...rar([[58, 75, 187, 178], [265, 72, 402, 180], crop([482, 70, 620, 183]), [708, 82, 830, 175], [930, 75, 1062, 178], crop([1150, 74, 1302, 181])]),
    icon: one([1135, 262, 1228, 352]), proj: [778, 636, 1076, 700] } },
  49: { id: 'frisbee', kind: 'weapon', anims: { ...rar([[50, 73, 170, 148], [232, 73, 356, 148], [398, 73, 522, 148], [553, 73, 672, 148], [697, 73, 818, 148], [996, 78, 1112, 148]]),
    icon: one([1145, 285, 1230, 370]), proj: one([760, 645, 834, 692]), fx: one([1090, 648, 1160, 710]) } },
  50: { id: 'cheese_cannon', kind: 'weapon', anims: { ...rar([[55, 60, 195, 148], [275, 60, 420, 148], [500, 60, 640, 148], [728, 68, 860, 142], [945, 60, 1088, 148], [1172, 55, 1310, 148]]),
    icon: one([1115, 250, 1198, 330]), proj: one([880, 643, 934, 690]), fx: one([1075, 668, 1135, 725]) } },
  51: { id: 'fart_launcher', kind: 'weapon', anims: { ...rar([[35, 72, 178, 150], [218, 70, 366, 150], [408, 72, 552, 150], [598, 75, 733, 145], [780, 72, 924, 150], crop([955, 58, 1130, 158])]),
    icon: one([1180, 80, 1315, 148]), proj: [742, 620, 998, 725] } },
  52: { id: 'bone_boomerang', kind: 'weapon', anims: { ...rar([[55, 85, 168, 168], [235, 82, 352, 168], [415, 85, 532, 168], [602, 88, 712, 168], [783, 85, 898, 168], [952, 85, 1060, 168]]),
    icon: one([1140, 62, 1228, 152]), proj: one([536, 628, 617, 688]) } },
  53: { id: 'projectiles', kind: 'fx', anims: {
    banana: [30, 8, 1350, 82], peel: [20, 105, 520, 180], sausage: [25, 212, 1350, 258], hotdog: [160, 295, 1350, 362],
    ball: [30, 386, 930, 457], tennis: [28, 563, 925, 630], bubble: [40, 650, 465, 752], bubble_cat: one([548, 645, 657, 755]) } },

  // ------------------------------------------------------------ cachorros (folhas 1-8)
  1: { id: 'bulldog', kind: 'dog', anims: {
    run: { box: [[200, 170, 500, 255], [925, 170, 1075, 255]] }, attack: [200, 290, 990, 380], hurt: [265, 390, 715, 495],
    ko: one([240, 548, 410, 612]), special: [250, 645, 945, 745], portrait: one([1205, 10, 1362, 168]) } },
  2: { id: 'chihuahua', kind: 'dog', anims: {
    idle: [200, 12, 545, 105], run: [195, 120, 685, 212], attack: [200, 230, 700, 320], hurt: [200, 330, 410, 430],
    ko: [185, 455, 425, 535], special: [590, 570, 1040, 740], portrait: one([1098, 22, 1352, 265]) } },
  3: { id: 'golden', kind: 'dog', anims: {
    idle: one([838, 28, 958, 115]), run: [210, 155, 998, 242], attack: [215, 285, 850, 365], hurt: [230, 392, 825, 492],
    ko: [220, 550, 700, 612], special: { box: [[212, 625, 385, 742], [435, 645, 815, 735]] }, portrait: one([1098, 132, 1335, 378]) } },
  4: { id: 'poodle', kind: 'dog', anims: {
    run: [120, 145, 865, 220], attack: [235, 258, 590, 328], hurt: [255, 362, 620, 438], ko: [255, 460, 750, 535],
    special: [300, 585, 910, 672], portrait: one([20, 573, 205, 758]) } },
  5: { id: 'rottweiler', kind: 'dog', anims: {
    idle: [272, 25, 780, 122], run: [268, 140, 972, 232], attack: [265, 262, 840, 342], hurt: [275, 365, 812, 458],
    ko: [262, 518, 972, 572], special: { box: [[272, 620, 420, 732], [878, 628, 1165, 732]] }, fx_bite: one([425, 598, 862, 757]),
    portrait: one([1182, 12, 1350, 180]) } },
  6: { id: 'border_collie', kind: 'dog', anims: {
    idle: [248, 22, 768, 104], run: [248, 120, 682, 195], attack: [248, 215, 680, 292], hurt: [248, 312, 662, 390],
    ko: [245, 432, 527, 474], special: { box: [[250, 500, 575, 577], [440, 655, 735, 732]] }, fx_tactics: one([247, 590, 423, 745]),
    portrait: one([1182, 578, 1350, 742]) } },
  7: { id: 'saint_bernard', kind: 'dog', anims: {
    idle: [330, 62, 600, 175], run: [20, 225, 690, 312], attack: [20, 510, 690, 595], hurt: [715, 500, 1052, 598],
    ko: [20, 690, 500, 748], special: one([498, 648, 828, 745]), fx_shield: one([835, 625, 1005, 755]), portrait: one([18, 14, 178, 170]) } },
  8: { id: 'dachshund', kind: 'dog', anims: {
    idle: { box: [[275, 60, 390, 115], [560, 60, 682, 115]] }, run: [275, 150, 828, 215], attack: [265, 245, 828, 308],
    hurt: [275, 330, 673, 405], ko: [275, 448, 672, 498],
    special: [{ box: [882, 522, 1180, 598], one: true, split: 2 }, one([1195, 522, 1335, 598])], fx_dash: one([290, 522, 875, 600]),
    portrait: one([100, 645, 218, 752]) } },

  // ------------------------------------------------------------ cachorros (folhas 67-76)
  67: { id: 'beagle', kind: 'dog', anims: {
    run: [180, 35, 1085, 165], attack: [185, 185, 890, 305], hurt: [190, 325, 640, 455], ko: [190, 475, 855, 600],
    special: [195, 615, 1300, 750], portrait: face([1095, 35, 1345, 280]) } },
  68: { id: 'pug', kind: 'dog', anims: {
    run: [115, 65, 1045, 168], attack: [115, 212, 730, 312], hurt: [115, 330, 520, 456],
    ko: [clip([112, 503, 249, 592]), clip([249, 503, 388, 592]), clip([388, 503, 526, 592]), clip([526, 503, 682, 592])],
    special: [clip([112, 628, 252, 746]), clip([252, 628, 386, 746]), clip([386, 628, 528, 746]), clip([678, 628, 820, 746]), clip([820, 628, 955, 746]), clip([955, 628, 1094, 746])],
    portrait: face([1085, 15, 1357, 285]) } },
  69: { id: 'corgi', kind: 'dog', anims: {
    run: [165, 40, 915, 150], attack: [168, 170, 890, 280], hurt: [165, 293, 815, 405], ko: [155, 422, 1150, 527],
    special: [30, 590, 1165, 752], portrait: face([1165, 10, 1364, 210]) } },
  70: { id: 'dalmatian', kind: 'dog', anims: {
    run: [160, 45, 930, 165], attack: [180, 185, 1190, 315], hurt: [170, 325, 780, 460], ko: [170, 482, 1050, 590],
    special: [190, 596, 1355, 760], portrait: face([1148, 2, 1372, 236]) } },
  71: { id: 'greyhound', kind: 'dog', anims: {
    run: [clip([18, 50, 209, 170]), clip([209, 50, 386, 170]), clip([386, 50, 569, 170]), clip([569, 50, 750, 170]), clip([750, 50, 894, 170]), clip([894, 50, 1100, 170])],
    attack: [18, 222, 1085, 326], hurt: [25, 360, 695, 482], ko: [30, 508, 845, 615], special: [25, 643, 1360, 758],
    portrait: face([1128, 48, 1346, 264]) } },
  // Dobermann: o especial monta a torreta ao lado; fx_turret = a torreta sozinha (pequena, atirando, tripé)
  72: { id: 'doberman', kind: 'dog', anims: {
    run: [180, 25, 1095, 140], attack: [180, 150, 860, 275], hurt: [180, 280, 575, 410], ko: [180, 430, 705, 515],
    special: [clip([180, 524, 321, 645]), clip([321, 524, 482, 645]), clip([482, 524, 636, 645]), clip([636, 524, 790, 645]), clip([790, 524, 970, 645]), clip([970, 524, 1150, 645]), clip([1150, 524, 1340, 645])],
    fx_turret: [200, 660, 700, 755], portrait: face([1131, 10, 1366, 250]) } },
  73: { id: 'akita', kind: 'dog', anims: {
    run: [160, 50, 1075, 162], attack: [160, 170, 1125, 322], hurt: [155, 338, 875, 470], ko: [155, 494, 915, 606],
    special: [160, 625, 1135, 752], portrait: face([1165, 15, 1358, 222]) } },
  74: { id: 'pomeranian', kind: 'dog', anims: {
    run: [150, 30, 1060, 162], attack: [215, 175, 985, 310], hurt: [210, 322, 745, 455], ko: [215, 465, 1075, 600],
    special: [295, 612, 1325, 758], portrait: face([1082, 7, 1361, 285]) } },
  75: { id: 'shiba', kind: 'dog', anims: {
    run: [195, 22, 915, 150], attack: [195, 172, 930, 293], hurt: [195, 312, 795, 440], ko: [190, 456, 880, 578],
    special: [210, 580, 1140, 762], portrait: face([1170, 9, 1349, 222]) } },
  76: { id: 'caramelo', kind: 'dog', anims: {
    run: [30, 40, 960, 190], attack: [30, 222, 990, 372], hurt: [30, 402, 600, 555], ko: [675, 412, 1340, 548],
    special: [700, 586, 1340, 750], portrait: face([1059, 21, 1351, 320]) } },

  // ------------------------------------------------------------ projéteis e efeitos extras
  54: { id: 'projectiles2', kind: 'fx', anims: {
    frisbee: [5, 28, 1370, 80], cheese: [15, 112, 1360, 168], bone: [5, 192, 1372, 256], duck: [15, 288, 1360, 342],
    tracer: [35, 465, 1370, 498], flame: [200, 545, 1000, 622], rocket: [25, 692, 1012, 730] } },
  55: { id: 'fx', kind: 'fx', anims: {
    hairball: [55, 48, 420, 110], energy: [20, 148, 272, 214], shock: [60, 245, 890, 345], expl_s: [60, 368, 748, 448],
    expl_m: [30, 480, 885, 592], expl_n: [12, 620, 1060, 760] } },
  56: { id: 'fx2', kind: 'fx', anims: {
    fart: [10, 45, 530, 160], smoke: [700, 55, 950, 155], dust: [60, 258, 520, 320], muzzle: [870, 240, 1010, 320],
    ice: [25, 400, 680, 545], st_stun: crop([705, 420, 838, 555]), st_slip: crop([878, 420, 1010, 555]), st_heal: crop([1050, 420, 1182, 555]),
    st_crit: crop([1222, 420, 1355, 555]), st_revive: crop([705, 600, 838, 732]), st_poison: crop([878, 600, 1010, 732]),
    st_burn: crop([1050, 600, 1182, 732]), st_shield: crop([1222, 600, 1355, 732]) } },

  // ------------------------------------------------------------ cenários (tile:true = recorte opaco sem remover fundo)
  57: { id: 'city', kind: 'tiles', anims: {
    road_h: { box: [460, 108, 690, 192], tile: true }, road_v: { box: [140, 68, 278, 225], tile: true },
    sidewalk: { box: [142, 252, 272, 338], tile: true }, sidewalk2: { box: [278, 252, 412, 338], tile: true },
    wall_brick: { box: [142, 390, 455, 543], tile: true }, facade1: { box: [460, 365, 597, 545], tile: true },
    facade2: { box: [599, 365, 688, 545], tile: true }, facade3: { box: [690, 365, 782, 545], tile: true }, facade4: { box: [784, 365, 869, 545], tile: true },
    roof_blue: { box: [900, 368, 1030, 452], tile: true }, roof_red: { box: [900, 484, 1070, 543], tile: true },
    trash: one([155, 575, 198, 638]), trash2: one([212, 578, 268, 638]), dumpster: crop([278, 573, 366, 662]),
    lamp: one([700, 590, 745, 730]), lamp2: one([768, 590, 815, 730]), sign: one([875, 590, 962, 730]), crates: one([1125, 572, 1330, 730]),
    debris: one([965, 588, 1115, 655]) } },
  58: { id: 'factory', kind: 'tiles', anims: {
    floor: { box: [377, 82, 424, 131], tile: true }, floor2: { box: [317, 82, 366, 131], tile: true }, grate: { box: [87, 82, 134, 131], tile: true },
    hazard: { box: [87, 212, 134, 262], tile: true }, belt: { box: [87, 480, 193, 526], tile: true },
    machine: one([90, 588, 248, 722]), boiler: one([440, 588, 640, 722]), hopper: one([962, 588, 1192, 722]), pipes: one([322, 592, 432, 720]),
    gear: one([255, 598, 305, 652]), bag: one([90, 768, 130, 815]), bags: one([200, 765, 250, 822]), pallet: one([325, 756, 415, 882]),
    crate: crop([668, 762, 720, 815]), crate2: crop([725, 762, 780, 815]), barrel: one([962, 755, 1018, 880]), barrel_red: one([1080, 755, 1135, 880]) } },
  59: { id: 'desert', kind: 'tiles', anims: {
    sand: { box: [162, 70, 260, 176], tile: true }, sand2: { box: [484, 70, 583, 176], tile: true }, cracked: { box: [162, 184, 260, 288], tile: true },
    pebbles: { box: [1022, 184, 1118, 288], tile: true },
    skull: crop([162, 417, 260, 520]), ribs: crop([377, 417, 476, 520]), bone: crop([484, 417, 583, 520]), jaw: crop([698, 417, 797, 520]),
    rock: crop([162, 532, 260, 636]), rocks: crop([270, 532, 370, 636]), sausage_rock: crop([590, 532, 693, 636]),
    cactus: crop([807, 532, 908, 636]), cactus2: crop([914, 532, 1016, 636]), cactus3: crop([1022, 532, 1123, 636]), cactus4: crop([1132, 532, 1233, 636]),
    tornado: one([165, 658, 255, 742]) } },
  60: { id: 'lab', kind: 'tiles', anims: {
    floor: { box: [30, 72, 96, 133], tile: true }, floor2: { box: [350, 72, 408, 133], tile: true }, floor3: { box: [695, 72, 752, 133], tile: true },
    hazard: { box: [110, 218, 176, 278], tile: true },
    terminal: crop([207, 458, 343, 556]), server: one([350, 445, 405, 556]), console: one([415, 445, 515, 556]),
    tube: one([832, 443, 896, 572]), tube2: one([898, 443, 960, 572]), tube_empty: one([1198, 443, 1262, 572]), tube_broken: one([1040, 443, 1178, 572]),
    puddle: one([566, 584, 686, 656]), puddle2: one([690, 584, 822, 656]), puddle3: one([832, 584, 956, 656]),
    barrel: one([212, 668, 270, 757]), barrel2: one([348, 668, 402, 757]), crates: one([550, 663, 628, 757]), crate: one([742, 683, 820, 757]),
    robot_arm: one([962, 683, 1028, 757]) } },
  61: { id: 'castle', kind: 'tiles', anims: {
    floor: { box: [97, 57, 170, 130], tile: true }, floor2: { box: [180, 57, 256, 130], tile: true }, floor3: { box: [267, 57, 342, 130], tile: true },
    carpet: { box: [180, 224, 256, 296], tile: true }, carpet_paw: { box: [267, 224, 342, 296], tile: true },
    wall: { box: [695, 140, 1025, 212], tile: true },
    pillar: crop([98, 386, 168, 567]), pillar2: crop([183, 386, 252, 567]), pillar_broken: crop([268, 658, 335, 757]),
    torch: one([372, 478, 407, 542]), torch2: one([372, 562, 408, 660]), banner_red: crop([698, 393, 775, 643]), banner_purple: crop([783, 393, 862, 643]),
    crest: crop([876, 393, 960, 510]), throne: crop([1102, 393, 1362, 760]) } },
  62: { id: 'hub', kind: 'tiles', anims: {
    plaza: { box: [16, 36, 146, 166], tile: true }, plaza2: { box: [160, 36, 296, 166], tile: true }, plaza_moss: { box: [322, 34, 456, 168], tile: true },
    circle: room([322, 328, 413, 410], 'cut'), circle2: crop([482, 307, 618, 410]),
    shop: room([670, 58, 890, 262], 'cut'), arsenal: room([920, 58, 1122, 262]), kennel: room([1148, 58, 1352, 262]),
    upgrades: room([666, 308, 888, 502]), quests: room([920, 308, 1116, 502], 'cut'), stats: room([1148, 308, 1350, 502]),
    portal: room([686, 540, 836, 732], 'cut'), events: room([903, 540, 1112, 732]), salon: room([1148, 540, 1352, 732]) } },
  63: { id: 'park', kind: 'tiles', anims: {
    grass: { box: [215, 115, 260, 160], tile: true }, grass_flowers: { box: [265, 65, 310, 110], tile: true }, grass_clover: { box: [365, 115, 410, 160], tile: true },
    dirt: { box: [530, 115, 585, 160], tile: true },
    tree_big: crop([212, 532, 368, 738]), tree2: crop([370, 535, 505, 735]), tree3: crop([507, 532, 598, 645]), tree4: crop([712, 362, 848, 520]),
    pine: one([910, 368, 975, 465]), tree_small: one([852, 423, 902, 508]), bush: one([985, 423, 1027, 460]), bush2: one([1052, 412, 1103, 462]),
    bush3: crop([600, 705, 640, 748]), bench_red: one([1153, 420, 1240, 472]), bench: one([1257, 420, 1342, 472]), bench2: one([1040, 485, 1120, 522]),
    hydrant: crop([718, 603, 752, 652]), doghouse_red: one([918, 566, 990, 657]), doghouse_blue: one([1055, 566, 1123, 657]),
    doghouse_brown: one([918, 660, 990, 748]), doghouse_orange: one([1055, 660, 1123, 748]), toy_bone: one([1218, 612, 1260, 652]),
    toy_ball: one([1180, 572, 1207, 600]), bowl: one([1225, 710, 1262, 742]), fence: one([795, 68, 1112, 107]) } },

  // ------------------------------------------------------------ parte 7: itens, baús, UI, HUD e miras
  64: { id: 'items', kind: 'items', noHue: true, anims: {
    bone_sm: one([55, 48, 118, 86]), bone_md: one([202, 42, 295, 92]), bone_lg: one([372, 36, 474, 95]),
    bone_xl: one([526, 42, 654, 101]), bone_diag: one([758, 18, 854, 112]), bone_diag_lg: one([856, 12, 990, 115]),
    xp_sm: one([54, 139, 120, 203]), xp_md: one([210, 132, 290, 205]), xp_lg: one([378, 125, 470, 208]), xp_orb: one([632, 128, 712, 208]),
    medkit_sm: one([52, 238, 118, 300]), medkit: one([210, 236, 285, 304]), medkit_open: one([380, 226, 468, 312]),
    steak: one([520, 234, 605, 308]), steak_cooked: one([760, 234, 846, 308]), ham: one([890, 232, 984, 308]),
    crate_wood: one([45, 322, 125, 420]), crate_dark: one([382, 322, 465, 420]),
    chest_bronze: one([630, 328, 718, 420]), chest_gold: one([756, 330, 855, 416]), chest_royal: one([886, 330, 985, 416]),
    crate_open: one([380, 436, 466, 538]), chest_open_bronze: one([520, 436, 610, 540]),
    chest_open_gold: one([754, 428, 858, 550]), chest_open_royal: one([884, 428, 988, 550]) } },

  65: { id: 'ui', kind: 'ui', noHue: true, anims: {
    panel_blue: one([16, 14, 186, 216]), panel_sub: one([235, 25, 366, 190]), panel_inv: one([394, 18, 526, 192]),
    banner: { box: [810, 15, 1004, 67], one: true, wipe: [[0.22, 0.28, 0.78, 0.76, '#264f82']] },
    corner: one([952, 166, 1008, 224]), divider: one([755, 252, 1008, 308]),
    btn_close: { box: [870, 326, 1008, 378], one: true, wipe: [[0.14, 0.24, 0.68, 0.76, '#a83c32']] },
    coin: one([970, 396, 1004, 432]), heart: one([972, 498, 1000, 524]),
    card_comum: { box: [16, 322, 175, 524], one: true, wipe: [[0.28, 0.03, 0.72, 0.108, '#4b4c50'], [0.315, 0.182, 0.685, 0.435, '#47484c'], [0.095, 0.498, 0.905, 0.612, '#525358'], [0.10, 0.630, 0.90, 0.935, '#47484c']] },
    card_rara: { box: [192, 320, 352, 524], one: true, wipe: [[0.28, 0.03, 0.72, 0.108, '#174878'], [0.315, 0.182, 0.685, 0.435, '#16385c'], [0.095, 0.498, 0.905, 0.612, '#1b4875'], [0.10, 0.630, 0.90, 0.935, '#16385c']] },
    card_epica: { box: [376, 322, 530, 524], one: true, wipe: [[0.28, 0.03, 0.72, 0.108, '#3b1d5e'], [0.315, 0.182, 0.685, 0.435, '#2d1648'], [0.095, 0.498, 0.905, 0.612, '#3d1f61'], [0.10, 0.630, 0.90, 0.935, '#2d1648']] },
    card_lendaria: { box: [552, 320, 716, 524], one: true, wipe: [[0.26, 0.03, 0.74, 0.108, '#5e3214'], [0.315, 0.182, 0.685, 0.435, '#3d2010'], [0.095, 0.498, 0.905, 0.612, '#4f2a14'], [0.10, 0.630, 0.90, 0.935, '#341c10']] } } },

  66: { id: 'hud', kind: 'ui', noHue: true, anims: {
    hp_frame: { box: [18, 25, 324, 111], crop: true, strictCrop: true, wipe: [[0.09, 0.18, 0.91, 0.40, '#481628'], [0.068, 0.44, 0.932, 0.78, '#170e22']] },
    boss_frame: { box: [340, 25, 685, 116], crop: true, strictCrop: true, wipe: [[0.11, 0.15, 0.89, 0.37, '#2b223d'], [0.076, 0.415, 0.924, 0.75, '#1b0918']] },
    xp_frame: { box: [707, 30, 1007, 103], crop: true, strictCrop: true, wipe: [[0.078, 0.10, 0.922, 0.41, '#141026'], [0.078, 0.46, 0.922, 0.84, '#141026']] },
    ring_cd: { box: [346, 134, 426, 214], crop: true, global: true },
    cat_skull: one([30, 288, 98, 356]),
    hourglass: crop([194, 289, 273, 355]),
    wave_flag: crop([368, 287, 429, 356]),
    bone_coin: crop([524, 289, 585, 355]),
    wifi_ping: one([680, 285, 762, 356]),
    revive_active: crop([808, 282, 888, 359]),
    revive_inactive: crop([912, 282, 992, 359]),
    crosshair: [
      { box: [34, 435, 131, 529], crop: true, global: true, keepAll: true, noTrim: true },
      { box: [157, 435, 254, 529], crop: true, global: true, keepAll: true, noTrim: true },
      { box: [279, 435, 376, 529], crop: true, global: true, keepAll: true, noTrim: true },
      { box: [402, 435, 499, 529], crop: true, global: true, keepAll: true, noTrim: true },
      { box: [647, 435, 743, 529], crop: true, global: true, keepAll: true, noTrim: true },
      { box: [892, 435, 988, 529], crop: true, global: true, keepAll: true, noTrim: true },
    ] } },
};

// ------------------------------------------------------------ danças (folhas geradas no Gemini, 1376x768)
// 4 fileiras (uma dança cada) x 6 colunas. Pega o maior desenho de cada célula (descarta notinhas/brilhos soltos).
// danceRef = [fileira, coluna] de um quadro do cachorro em pé de lado: o build usa ele para igualar a escala
// das danças à da corrida da folha original (o Gemini desenha os cachorros maiores).
export const DANCE_ANIMS = ['dance_step', 'dance_wiggle', 'dance_point', 'dance_spin'];
const DANCE_ROWS = [[0, 190], [190, 380], [380, 578], [578, 768]];
const DANCE_REF = {
  german_shepherd: [0, 0], husky: [0, 2], dachshund: [3, 5], chihuahua: [0, 1], golden: [0, 0],
  poodle: [0, 0], rottweiler: [0, 0], border_collie: [0, 0], saint_bernard: [0, 0], bulldog: [0, 0],
};
// folhas novas: número de colunas varia (6 a 8) -> cada fileira é uma caixa e os quadros saem dos maiores desenhos
const DANCE_REF_ROWS = {
  beagle: [1, 4], pug: [1, 0], corgi: [0, 5], dalmatian: [1, 5], greyhound: [0, 0],
  doberman: [1, 0], akita: [3, 0], pomeranian: [3, 0], shiba: [1, 0], caramelo: [0, 0],
};
for (const [dog, ref] of Object.entries(DANCE_REF_ROWS)) {
  const anims = {};
  DANCE_ANIMS.forEach((anim, r) => { const [y0, y1] = DANCE_ROWS[r]; anims[anim] = [0, y0, 1376, y1]; });
  SHEETS['dance_' + dog] = { id: dog, kind: 'dog', dance: true, danceRef: ref, anims };
}
for (const [dog, ref] of Object.entries(DANCE_REF)) {
  const anims = {};
  DANCE_ANIMS.forEach((anim, r) => {
    const [y0, y1] = DANCE_ROWS[r];
    anims[anim] = Array.from({ length: 6 }, (_, c) => one([Math.round(c * 1376 / 6), y0, Math.round((c + 1) * 1376 / 6), y1]));
  });
  SHEETS['dance_' + dog] = { id: dog, kind: 'dog', dance: true, danceRef: ref, anims };
}
