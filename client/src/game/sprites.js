// Gerador procedural de sprites em pixel art (visão lateral 3/4 para mundo top-down).
import { PB, shade, makeCanvas, fromAscii, rgba } from './pixel.js';
import { DOG_MAP } from '../../../shared/data/dogs.js';
import { enemyDef } from '../../../shared/data/cats.js';

const OUT = '#160f1e';
const cache = new Map();
const hash = (x, y, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ============================================================ CACHORROS
export function dogLook(dogId, skin = 0) {
  const d = DOG_MAP[dogId] || DOG_MAP.dachshund;
  const s = d.skins[skin] || d.skins[0];
  return { ...d.look, ...s };
}

export function getDog(dogId, skin = 0, frame = 0, expr = 'normal', collar = '#e03030') {
  const key = `d:${dogId}:${skin}:${frame}:${expr}:${collar}`;
  let s = cache.get(key);
  if (!s) { s = buildDog(dogLook(dogId, skin), frame, expr, collar); cache.set(key, s); }
  return s;
}

function buildDog(L, frame, expr, collar) {
  const len = L.len, bh = L.h, leg = L.leg, hr = L.head, sn = L.snout;
  const fl = L.fluff || 0;
  const W = len + hr * 2 + sn + 14, H = bh + leg + hr * 2 + 9;
  const pb = new PB(W, H);
  const gy = H - 2;
  const bob = frame === 1 || frame === 3 ? -1 : 0;
  const cx = 5 + len / 2, cy = gy - leg - bh / 2 + 1 + bob;
  const rx = len / 2, ry = bh / 2;
  const fur = L.fur, fur2 = L.fur2, belly = L.belly;
  const legCol = L.pattern === 'tan' ? belly : fur;
  const farLeg = shade(legCol, -0.22);

  // ---- pernas (as de trás primeiro, mais escuras)
  const lw = len >= 15 || bh >= 9 ? 3 : 2;
  const cyc = [[1, -1], [0, 0], [-1, 1], [0, 0]][frame % 4];
  const lift = [[0, 1], [0, 0], [1, 0], [0, 0]][frame % 4];
  const legs = [
    { x: cx - rx + 2, far: true, ph: 1 }, { x: cx + rx - 3 - lw, far: true, ph: 0 },
    { x: cx - rx + 3, far: false, ph: 0 }, { x: cx + rx - 2 - lw, far: false, ph: 1 },
  ];
  for (const l of legs) {
    const off = cyc[l.ph] * (leg >= 4 ? 1.5 : 1);
    const lf = lift[l.ph];
    const top = Math.floor(cy + ry * 0.4);
    const x = Math.round(l.x + off + (l.far ? 1 : 0));
    const hgt = gy - top + 1 - lf;
    pb.rect(x, top, lw, hgt, l.far ? farLeg : legCol, 1);
    pb.rect(x, gy - lf, lw + (l.far ? 0 : 1), 1, l.far ? shade(farLeg, -0.1) : shade(legCol, -0.08), 1);
    if (fl === 2 && L.ear === 'curl') pb.ellipse(x + lw / 2, gy - lf - 1, lw * 0.9, 1.5, fur, 1); // pompom do poodle
  }

  // ---- rabo
  const bx = cx - rx + 1, by = cy - ry * 0.3;
  const wag = frame % 2 ? -1 : 0;
  const tc = L.pattern === 'tan' ? fur : fur;
  if (L.tail === 'straight') { pb.line(bx, by, bx - 3, by - 3 + wag, tc, 2); pb.line(bx, by + 1, bx - 3, by - 2 + wag, tc, 2); pb.set(bx - 3, by - 4 + wag, L.pattern === 'tan' || L.pattern === 'spots' ? '#ffffff' : tc, 2); }
  else if (L.tail === 'whip') { pb.line(bx, by, bx - 4, by - 2 + wag * 2, tc, 2); }
  else if (L.tail === 'curl') { pb.ellipse(bx + 1, by - 3, 2.6, 2.6, tc, 2); pb.set(bx + 1, by - 3, 0, 0); pb.d[(Math.round(by - 3)) * W + Math.round(bx + 1)] = 0; }
  else if (L.tail === 'stub') { pb.rect(bx - 2, by - 1 + wag, 2, 2, tc, 2); }
  else if (L.tail === 'fluffy') { pb.ellipse(bx - 3, by - 2 + wag, 3.5, 2.2, tc, 2); pb.ellipse(bx - 5, by - 3 + wag, 2, 1.6, shade(tc, 0.1), 2); }

  // ---- corpo
  const spots = [];
  if (L.pattern === 'spots' || L.pattern === 'merle') for (let i = 0; i < len * 0.9; i++) spots.push([hash(i, 1, len) * 2 - 1, hash(i, 2, bh) * 2 - 1, 0.12 + hash(i, 3) * 0.12]);
  const bodyFn = (dx, dy) => {
    if (L.pattern === 'saddle' && dy < 0.15 && dx > -0.85 && dx < 0.55) return fur2;
    if (L.pattern === 'patch' && ((dx + 0.25) ** 2 + (dy + 0.25) ** 2 < 0.22 || (dx - 0.6) ** 2 + (dy + 0.4) ** 2 < 0.08)) return fur2;
    if (L.pattern === 'tuxedo' && dx > 0.45 && dy > -0.4) return belly;
    for (const s of spots) if ((dx - s[0]) ** 2 + (dy - s[1]) ** 2 < s[2] * s[2] * (L.pattern === 'merle' ? 2.2 : 0.8)) return L.pattern === 'merle' ? (s[2] > 0.18 ? fur2 : shade(fur, 0.25)) : fur2;
    if (dy > 0.42) return belly;
    return fur;
  };
  pb.ellipse(cx, cy, rx, ry, fur, 3, bodyFn);
  if (fl) for (let x = Math.ceil(cx - rx + 2); x < cx + rx - 2; x += 2) { // tufos de pelo
    const top = Math.round(cy - ry * Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2)));
    pb.set(x, top - 1, bodyFn((x - cx) / rx, -0.9), 3);
    if (fl > 1) { pb.set(x + 1, top - 1, bodyFn((x - cx) / rx, -0.9), 3); pb.set(x, Math.round(cy + ry) + 1, belly, 3); }
  }

  // ---- cabeça
  const hx = cx + rx - 1 + hr * 0.25, hy = cy - ry - hr * 0.35 + 1;
  if (fl === 2 && L.ear !== 'curl') pb.ellipse(hx - 1, hy + 1, hr * 1.4, hr * 1.25, fur, 3); // juba (lulu)
  pb.ellipse(cx + rx - 2, cy - ry * 0.5, Math.max(2, hr * 0.6), ry * 0.9, L.pattern === 'tuxedo' ? belly : fur, 3); // pescoço
  // orelhas de trás
  const earC = L.pattern === 'mask' || L.pattern === 'saddle' || L.pattern === 'tan' ? fur2 === belly ? fur : (L.pattern === 'tan' ? fur : fur2) : (L.pattern === 'spots' || L.pattern === 'tuxedo' ? fur2 : shade(fur, -0.18));
  if (L.ear === 'point' || L.ear === 'bat') {
    const big = L.ear === 'bat' ? 1.5 : 1;
    pb.tri(hx - hr * 0.75, hy - hr * 0.4, hx - hr * 0.05, hy - hr * 0.75, hx - hr * 0.55, hy - hr * (1.45 * big), shade(earC, -0.15), 4);
  }
  const headFn = (dx, dy) => {
    if (L.pattern === 'mask' && L.extra !== 'wrinkles' && dy > -0.15 && dx > -0.3) return belly;
    if (L.pattern === 'mask' && L.extra === 'wrinkles' && dx > 0.1) return fur2;
    if (L.pattern === 'tan' && dy > 0.3 && dx > 0.2) return belly;
    if (L.pattern === 'tuxedo' && dx > 0.15 && dy > -0.1) return belly;
    if (L.pattern === 'patch' && dx < -0.1 && dy < 0.2) return fur2;
    if (L.pattern === 'tan' && L.saddle && dy < -0.2) return fur;
    return fur;
  };
  pb.ellipse(hx, hy, hr, hr * 0.92, fur, 3, headFn);
  if (L.ear === 'curl' && fl === 2) pb.ellipse(hx - 0.5, hy - hr * 0.95, hr * 0.7, hr * 0.5, fur, 3); // topete
  // focinho
  const snH = Math.max(2, Math.round(hr * 0.8));
  const snX = Math.round(hx + hr * 0.55), snY = Math.round(hy - snH * 0.1 + 0.5);
  const snCol = L.pattern === 'mask' ? (L.extra === 'wrinkles' ? fur2 : belly) : L.pattern === 'tan' ? belly : L.pattern === 'tuxedo' ? belly : fur;
  if (sn > 0) {
    pb.rect(snX, snY, sn + 1, snH, snCol, 3);
    pb.set(snX + sn + 1, snY + 1, snCol, 3);
  }
  const noseX = snX + Math.max(1, sn), noseY = snY;
  pb.set(noseX, noseY, '#1a1418', 5); pb.set(noseX + 1, noseY, '#1a1418', 5);
  if (hr >= 6) pb.set(noseX, noseY + 1, '#1a1418', 5);
  // boca
  pb.set(snX + 1, snY + snH - 1, shade(snCol, -0.45), 5);
  if (expr === 'angry' || expr === 'happy') { pb.set(snX + 2, snY + snH, '#e04060', 5); } // língua
  if (L.extra === 'wrinkles') { pb.set(Math.round(hx), Math.round(hy - hr * 0.5), shade(fur, -0.35), 5); pb.set(Math.round(hx + 1), Math.round(hy - hr * 0.45), shade(fur, -0.35), 5); pb.set(Math.round(hx - 1), Math.round(hy - hr * 0.4), shade(fur, -0.35), 5); }
  // orelhas da frente
  if (L.ear === 'flop' || L.ear === 'long') {
    const lng = L.ear === 'long' ? 1.25 : 0.95;
    pb.ellipse(hx - hr * 0.35, hy + hr * 0.15 * lng, hr * 0.42, hr * 0.62 * lng + 0.6, earC === fur ? shade(fur, -0.25) : earC, 4);
  } else if (L.ear === 'point' || L.ear === 'bat') {
    const big = L.ear === 'bat' ? 1.5 : 1;
    pb.tri(hx - hr * 0.55, hy - hr * 0.55, hx + hr * 0.25, hy - hr * 0.7, hx - hr * 0.2, hy - hr * (1.5 * big), earC, 4);
    pb.set(Math.round(hx - hr * 0.15), Math.round(hy - hr * (1.0 * big)), '#f0a0b0', 4);
  } else if (L.ear === 'tiny') {
    pb.tri(hx - hr * 0.6, hy - hr * 0.5, hx + hr * 0.05, hy - hr * 0.8, hx - hr * 0.6, hy - hr * 1.15, L.extra === 'wrinkles' ? fur2 : shade(fur, -0.2), 4);
  } else if (L.ear === 'curl') {
    pb.ellipse(hx - hr * 0.4, hy + 1, hr * 0.55, hr * 0.75, shade(fur, -0.06), 4, (dx, dy) => (hash(Math.round(dx * 5), Math.round(dy * 5)) > 0.6 ? shade(fur, -0.15) : null));
  }
  // olho
  const ex = Math.round(hx + hr * 0.2), ey = Math.round(hy - hr * 0.2);
  const eyeC = '#1a1418';
  if (expr === 'hurt' || expr === 'dead') {
    pb.set(ex - 1, ey - 1, eyeC, 5); pb.set(ex + 1, ey - 1, eyeC, 5); pb.set(ex, ey, eyeC, 5); pb.set(ex - 1, ey + 1, eyeC, 5); pb.set(ex + 1, ey + 1, eyeC, 5);
  } else if (expr === 'happy') {
    pb.set(ex - 1, ey, eyeC, 5); pb.set(ex, ey - 1, eyeC, 5); pb.set(ex + 1, ey, eyeC, 5);
    pb.set(ex, ey + 2, '#ff8090', 5);
  } else {
    pb.set(ex, ey, eyeC, 5); pb.set(ex, ey + 1, eyeC, 5);
    if (hr >= 5) { pb.set(ex + 1, ey, eyeC, 5); pb.set(ex + 1, ey + 1, eyeC, 5); pb.set(ex, ey, '#ffffff', 5); }
    else pb.set(ex, ey, '#ffffff', 5);
    if (expr === 'angry') { pb.set(ex - 1, ey - 2, eyeC, 5); pb.set(ex, ey - 1, eyeC, 5); pb.set(ex + 1, ey - 1, eyeC, 5); }
    if (L.pattern === 'tan') { pb.set(ex, ey - 2, belly, 5); }
  }
  // coleira (removida: só desenha se pedirem uma cor explícita)
  if (collar) {
  const colX = Math.round(cx + rx - 3), colTop = Math.round(cy - ry - 1), colBot = Math.round(cy - ry * 0.2);
  for (let y = colTop; y <= colBot; y++) { if (pb.has(colX, y)) pb.set(colX, y, collar, 6); if (pb.has(colX + 1, y)) pb.set(colX + 1, y, shade(collar, -0.2), 6); }
  pb.set(colX + 1, colBot + 1, '#ffd040', 6);
  }
  if (L.extra === 'barrel') { pb.rect(Math.round(cx + rx - 4), Math.round(cy - 1), 5, 4, '#a0642a', 7); pb.rect(Math.round(cx + rx - 4), Math.round(cy), 5, 1, '#5a3a1a', 7); }

  pb.lighting(0.16, -0.22, [1, 2, 3, 4, 7]);
  pb.outline(OUT);
  return {
    c: pb.toCanvas(), ax: Math.round(cx), ay: gy, w: W, h: H,
    hand: { x: Math.round(cx + rx * 0.35) - Math.round(cx), y: Math.round(cy + 1) - gy },
    head: { x: Math.round(hx) - Math.round(cx), y: Math.round(hy - hr) - gy, r: hr },
  };
}

// ============================================================ GATOS
export function getCat(type, frame = 0, expr = 'angry', variant = 0) {
  const key = `c:${type}:${frame}:${expr}:${variant}`;
  let s = cache.get(key);
  if (!s) {
    const def = enemyDef(type);
    const look = def ? def.look : { size: 1, fur: '#f08a2a', fur2: '#b85c14', belly: '#ffd2a0', pattern: 'tabby', ear: 'point', eye: '#7cd04a' };
    s = look.acc === 'tank' && variant === 0 ? buildTank(look, frame) : buildCat(look, frame, expr, variant);
    cache.set(key, s);
  }
  return s;
}

function buildCat(L, frame, expr, variant) {
  const s = L.size;
  const len = Math.round(11 * s), bh = Math.round(5.5 * s * (L.chubby ? 1.25 : 1)), leg = Math.max(2, Math.round(2.6 * s)), hr = Math.max(3, 3.4 * s);
  const fl = L.fluff || 0;
  const W = Math.ceil(len + hr * 2 + 16 * s + 6), H = Math.ceil(bh + leg + hr * 2 + 12 * s + 6);
  const pb = new PB(W, H);
  const gy = H - 2;
  const bob = frame === 1 || frame === 3 ? -1 : 0;
  const cx = Math.round(7 * s + 3 + len / 2), cy = gy - leg - bh / 2 + 1 + bob;
  const rx = len / 2, ry = bh / 2;
  const fur = L.fur, fur2 = L.fur2, belly = L.belly;
  const pt = L.pattern;
  const darkPts = pt === 'colorpoint';
  const legCol = darkPts ? fur2 : fur;

  // pernas
  const lw = Math.max(2, Math.round(1.6 * s));
  const cyc = [[1, -1], [0, 0], [-1, 1], [0, 0]][frame % 4];
  const lift = [[0, 1], [0, 0], [1, 0], [0, 0]][frame % 4];
  const legs = [{ x: cx - rx + 1.5, far: 1, ph: 1 }, { x: cx + rx - 2 - lw, far: 1, ph: 0 }, { x: cx - rx + 2.5, far: 0, ph: 0 }, { x: cx + rx - 1 - lw, far: 0, ph: 1 }];
  for (const l of legs) {
    const x = Math.round(l.x + cyc[l.ph] * Math.max(1, s * 0.8) + l.far);
    const top = Math.floor(cy + ry * 0.3);
    const lf = lift[l.ph];
    const col = l.far ? shade(legCol, -0.22) : legCol;
    pb.rect(x, top, lw, gy - top + 1 - lf, col, 1);
    pb.rect(x, gy - lf, lw + (l.far ? 0 : 1), 1, pt === 'calico' || pt === 'tuxedo' ? '#ffffff' : shade(col, 0.15), 1);
    if (pt === 'robot') pb.set(x, top + 1, '#e0e8f0', 1);
  }
  // rabo (curva em S para cima)
  const bx = cx - rx + 1, by = cy - ry * 0.2;
  const wag = [0, 1, 0, -1][frame % 4] * Math.max(1, s * 0.6);
  const tw = pt === 'hairless' ? 1 : fl ? Math.max(2, Math.round(1.8 * s)) : Math.max(1, Math.round(1.2 * s));
  const tpts = [[0, 0], [-2.5, -1], [-4.5, -3], [-5.2, -6], [-4.2 + wag * 0.5, -8.5], [-2.5 + wag, -10]];
  const tailC = darkPts ? fur2 : fur;
  for (let i = 0; i < tpts.length - 1; i++) {
    const [x0, y0] = tpts[i], [x1, y1] = tpts[i + 1];
    for (let k = 0; k < tw; k++) {
      const col = pt === 'tabby' && i % 2 === 1 ? fur2 : pt === 'calico' && i > 2 ? fur2 : tailC;
      pb.line(bx + x0 * s + k * 0.7, by + y0 * s, bx + x1 * s + k * 0.7, by + y1 * s, col, 2);
    }
  }
  // corpo
  const spots = [];
  for (let i = 0; i < 14; i++) spots.push([hash(i, 5, len) * 1.8 - 0.9, hash(i, 6, bh) * 1.4 - 0.9, 0.12 + hash(i, 7) * 0.14]);
  const bodyFn = (dx, dy, x) => {
    if (pt === 'robot') { if (Math.abs(dx - 0.1) < 0.06 || Math.abs(dy) < 0.08) return fur2; if (hash(x, 3) > 0.92) return '#e8eef4'; }
    if (pt === 'tabby' && dy < 0.3 && ((x + 1) % 3 === 0)) return fur2;
    if (pt === 'spots') for (const sp of spots) { const d = (dx - sp[0]) ** 2 + (dy - sp[1]) ** 2; if (d < sp[2] * sp[2]) return d < sp[2] * sp[2] * 0.3 ? shade(fur, -0.1) : fur2; }
    if (pt === 'calico') { if ((dx + 0.3) ** 2 + (dy + 0.4) ** 2 < 0.2) return L.patch2; if ((dx - 0.4) ** 2 + (dy + 0.3) ** 2 < 0.15) return fur2; }
    if (pt === 'hairless' && hash(x, Math.round(dy * 9)) > 0.86) return fur2;
    if (dy > 0.45 && pt !== 'robot') return belly;
    if (darkPts) return shade(fur, -0.03 - Math.max(0, -dx) * 0.08);
    return fur;
  };
  pb.ellipse(cx, cy, rx, ry, fur, 3, bodyFn);
  if (fl) for (let x = Math.ceil(cx - rx + 1); x < cx + rx; x += 2) {
    const top = Math.round(cy - ry * Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2)));
    pb.set(x, top - 1, bodyFn((x - cx) / rx, -0.95, x), 3);
    pb.set(x, Math.round(cy + ry) + (fl > 1 ? 1 : 0), belly, 3);
  }
  // capa (imperial / rainha) por trás da cabeça
  if (L.acc === 'imperial' || L.acc === 'queen') {
    const capeC = L.acc === 'imperial' ? '#6a2aa0' : '#e04890';
    pb.ellipse(cx - 1, cy - ry * 0.3, rx * 0.95, ry * 1.05, capeC, 8, (dx, dy) => (dy > 0.5 ? shade(capeC, -0.25) : dx < -0.6 ? shade(capeC, 0.1) : null));
    pb.rect(Math.round(cx - rx * 0.8), Math.round(cy + ry * 0.7), Math.round(rx * 1.4), 1, '#ffd040', 8);
  }
  // cabeça
  const hx = cx + rx - hr * 0.1, hy = cy - ry - hr * 0.25 + 1;
  if (fl === 2) pb.ellipse(hx - 0.5, hy + 1, hr * 1.35, hr * 1.2, fur, 3); // juba
  const headFn = (dx, dy, x) => {
    if (darkPts && (dx > -0.05 || dy > 0.45)) return dy > 0.3 && dx > 0.2 ? shade(fur2, 0.12) : fur2;
    if (pt === 'tabby' && dy < -0.35 && dx > -0.4 && dx < 0.5 && (x % 2 === 0)) return fur2;
    if (pt === 'calico' && dx < 0) return fur2;
    if (pt === 'calico' && dy < -0.3) return L.patch2;
    if (pt === 'robot' && Math.abs(dy + 0.1) < 0.1) return fur2;
    if (pt === 'hairless' && dy < -0.2 && (Math.round(dy * 8) % 2 === 0)) return fur2;
    if (dy > 0.35 && dx > 0.1 && pt !== 'robot') return belly;
    return fur;
  };
  // orelha de trás
  const earBig = L.ear === 'big' ? 1.35 : L.ear === 'huge' ? 1.8 : L.ear === 'small' ? 0.7 : L.ear === 'fold' ? 0.5 : 1;
  const earC = darkPts ? fur2 : pt === 'calico' ? fur2 : fur;
  pb.tri(hx - hr * 0.9, hy - hr * 0.35, hx - hr * 0.2, hy - hr * 0.8, hx - hr * 0.75, hy - hr * (0.8 + 0.75 * earBig), shade(earC, -0.2), 4);
  pb.ellipse(hx, hy, hr, hr * 0.9, fur, 3, headFn);
  // orelha da frente
  if (L.ear === 'fold') {
    pb.rect(Math.round(hx - hr * 0.2), Math.round(hy - hr * 1.0), Math.max(2, Math.round(hr * 0.6)), Math.max(1, Math.round(hr * 0.3)), shade(earC, -0.1), 4);
  } else {
    pb.tri(hx - hr * 0.35, hy - hr * 0.6, hx + hr * 0.5, hy - hr * 0.7, hx + hr * 0.05, hy - hr * (0.75 + 0.85 * earBig), earC, 4);
    pb.set(Math.round(hx + hr * 0.05), Math.round(hy - hr * (0.75 + 0.45 * earBig)), pt === 'robot' ? '#ff3040' : '#f090a8', 4);
    if (L.ear === 'tuft') pb.set(Math.round(hx + hr * 0.05), Math.round(hy - hr * (0.8 + 0.85 * earBig)) - 1, fur2, 4);
  }
  // focinho
  const mx = Math.round(hx + hr * 0.7), my = Math.round(hy + hr * 0.15);
  if (!L.flat) { pb.rect(mx - 1, my, Math.max(2, Math.round(hr * 0.45)), Math.max(2, Math.round(hr * 0.4)), pt === 'robot' ? fur2 : darkPts ? shade(fur2, 0.1) : belly, 3); }
  pb.set(mx + Math.max(1, Math.round(hr * 0.35)) - (L.flat ? 1 : 0), my, pt === 'robot' ? '#202020' : '#e86080', 5);
  // bigodes
  if (pt !== 'robot') { pb.set(mx + Math.round(hr * 0.5) + 1, my + 1, '#e8e8f0', 5); pb.set(mx + Math.round(hr * 0.5) + 2, my, '#e8e8f0', 5); pb.set(mx + Math.round(hr * 0.5) + 2, my + 2, '#e8e8f0', 5); }
  // olhos de gato
  const ex = Math.round(hx + hr * 0.28), ey = Math.round(hy - hr * 0.18);
  const big = hr >= 6;
  if (expr === 'dead') {
    pb.set(ex - 1, ey - 1, OUT, 5); pb.set(ex + 1, ey - 1, OUT, 5); pb.set(ex, ey, OUT, 5); pb.set(ex - 1, ey + 1, OUT, 5); pb.set(ex + 1, ey + 1, OUT, 5);
  } else if (expr === 'sleep') {
    pb.set(ex - 1, ey + 1, OUT, 5); pb.set(ex, ey + 1, OUT, 5); pb.set(ex + 1, ey + 1, OUT, 5);
  } else {
    const ec = pt === 'robot' ? '#ff3040' : L.eye;
    const w = big ? 3 : 2, hgt = big ? 3 : 2;
    pb.rect(ex - 1, ey, w, hgt, ec, 5);
    pb.set(ex - 1 + Math.floor(w / 2), ey, OUT, 5); pb.set(ex - 1 + Math.floor(w / 2), ey + 1, OUT, 5); if (big) pb.set(ex, ey + 2, OUT, 5);
    if (pt !== 'robot') { pb.line(ex - 2, ey - 2, ex + w - 1, ey - 1, OUT, 5); } // sobrancelha brava
    if (L.eye2) pb.set(ex - 2, ey + 1, L.eye2, 5);
  }
  // acessórios de chefe
  const top = Math.round(hy - hr);
  if (L.acc === 'crown' || L.acc === 'queen') {
    const cw = Math.round(hr * 1.2), cxL = Math.round(hx - cw / 2);
    const cyT = top - 3 - Math.round(s);
    pb.rect(cxL, cyT + 2, cw, 3, '#ffd040', 9);
    for (let i = 0; i < cw; i += 2) pb.set(cxL + i, cyT + 1, '#ffd040', 9);
    pb.set(cxL + Math.floor(cw / 2), cyT, '#ffd040', 9);
    pb.set(cxL + Math.floor(cw / 2), cyT + 3, L.acc === 'queen' ? '#ff50a0' : '#e03030', 9);
    pb.set(cxL + 1, cyT + 3, '#40a0ff', 9); pb.set(cxL + cw - 2, cyT + 3, '#40d060', 9);
  } else if (L.acc === 'imperial') {
    for (let i = -3; i <= 3; i++) { pb.set(Math.round(hx + i * hr * 0.25), top - 1 + Math.abs(i) * 0.5, '#ffd040', 9); pb.set(Math.round(hx + i * hr * 0.25), top - 2 + Math.abs(i) * 0.5, '#60c060', 9); }
    pb.ellipse(hx, top - 4, 1.5, 1.5, '#40f0ff', 9);
  } else if (L.acc === 'scar') {
    pb.line(ex - 2, ey - 3, ex + 2, ey + 3, '#c02030', 5);
  } else if (L.acc === 'monocle') {
    pb.ellipse(ex, ey + 1, 2.6, 2.6, '#ffd040', 5, (dx, dy) => (dx * dx + dy * dy < 0.45 ? 0x60ffffff : null));
    pb.line(ex - 1, ey + 3, ex - 3, ey + 8, '#ffd040', 5);
  } else if (L.acc === 'mask') {
    pb.rect(Math.round(hx - hr * 0.8), ey - 1, Math.round(hr * 1.9), 2, '#1a1020', 5);
    pb.rect(ex - 1, ey, 2, 1, L.eye, 5);
    pb.line(Math.round(hx - hr * 0.8), ey - 1, Math.round(hx - hr * 1.6), ey + 2, '#1a1020', 5);
  } else if (L.acc === 'helmet') {
    pb.ellipse(hx, top + 1, hr * 0.95, hr * 0.55, '#b8c0d0', 9, (dx, dy) => (dy > 0.5 ? '#7a8496' : null));
    pb.rect(Math.round(hx - 1), top - 3, 2, 3, '#e04060', 9);
  }
  if (L.acc === 'queen' || L.acc === 'imperial') pb.rect(Math.round(hx - hr * 0.6), Math.round(hy + hr * 0.75), Math.round(hr * 1.3), 1, '#ffd040', 9);
  if (variant === 1) { // tanque sem blindagem: capacete amassado
    pb.ellipse(hx, top + 1, hr * 0.9, hr * 0.5, '#5a6a4a', 9);
  }

  pb.lighting(0.15, -0.22, [1, 2, 3, 4, 8, 9]);
  pb.outline(OUT);
  return { c: pb.toCanvas(), ax: Math.round(cx), ay: gy, w: W, h: H, head: { x: Math.round(hx) - Math.round(cx), y: top - gy, r: hr } };
}

// Tanque Felino: gato laranja dentro de uma armadura com esteiras
function buildTank(L, frame) {
  const W = 72, H = 56;
  const pb = new PB(W, H);
  const gy = H - 3, cx = 34;
  const hull = '#5a6a4a', hullD = '#3e4a32', hullL = '#7a8a62';
  // esteiras
  pb.rect(cx - 30, gy - 10, 60, 11, '#2a2a30', 1);
  for (let i = 0; i < 12; i++) { const x = cx - 29 + ((i * 5 + frame * 2) % 58); pb.rect(x, gy - 10, 2, 1, '#5a5a64', 1); pb.rect(x, gy, 2, 1, '#5a5a64', 1); }
  for (let i = 0; i < 6; i++) pb.ellipse(cx - 24 + i * 9.6, gy - 5, 3.2, 3.2, '#4a4a52', 1, (dx, dy) => (dx * dx + dy * dy < 0.2 ? '#8a8a94' : null));
  // casco
  pb.rect(cx - 32, gy - 24, 64, 14, hull, 2);
  pb.rect(cx - 32, gy - 24, 64, 2, hullL, 2);
  pb.rect(cx - 32, gy - 12, 64, 2, hullD, 2);
  for (let i = 0; i < 7; i++) pb.set(cx - 28 + i * 9, gy - 18, '#a8b090', 2);
  // estrela de "patinha"
  pb.ellipse(cx - 16, gy - 18, 3, 3, '#f0d040', 2); pb.set(cx - 19, gy - 22, '#f0d040', 2); pb.set(cx - 13, gy - 22, '#f0d040', 2);
  // torre
  pb.ellipse(cx + 2, gy - 28, 16, 8, hull, 3, (dx, dy) => (dy < -0.5 ? hullL : dy > 0.5 ? hullD : null));
  // canhão
  pb.rect(cx + 16, gy - 31, 20, 5, hullD, 3); pb.rect(cx + 34, gy - 32, 4, 7, '#2a3020', 3);
  // gato na escotilha
  const cat = buildCat({ ...L, acc: 'helmet' }, 0, 'angry', 0);
  const ctx = makeCanvas(1, 1).getContext('2d'); void ctx;
  const head = cat.c;
  // copia a parte superior (cabeça) do gato para cima da torre
  const temp = makeCanvas(head.width, head.height);
  const tctx = temp.getContext('2d'); tctx.drawImage(head, 0, 0);
  const data = tctx.getImageData(0, 0, head.width, head.height).data;
  const hy0 = cat.ay + cat.head.y - 4, hx0 = cat.ax + cat.head.x;
  for (let y = 0; y < head.height; y++) for (let x = 0; x < head.width; x++) {
    const i = (y * head.width + x) * 4;
    if (data[i + 3] < 10) continue;
    const ry = y - hy0, rxx = x - hx0;
    if (ry > 13 || Math.abs(rxx) > 14) continue;
    pb.set(cx + rxx - 2, gy - 50 + ry + 6, rgba('#' + [data[i], data[i + 1], data[i + 2]].map(v => v.toString(16).padStart(2, '0')).join('')), 4);
  }
  pb.ellipse(cx - 2, gy - 34, 8, 2.5, hullD, 3);
  pb.outline(OUT);
  return { c: pb.toCanvas(), ax: cx, ay: gy, w: W, h: H, head: { x: -2, y: -50, r: 8 } };
}

// ============================================================ ARMAS (arte ASCII)
const WP = {
  k: '#1a1420', g: '#4a4a5a', G: '#8a8a9c', t: '#c8c8d4', w: '#ffffff', y: '#f8d838', Y: '#c09018', b: '#9a6232', B: '#5a3a1a',
  r: '#e03a3a', R: '#a02020', o: '#f08a2a', O: '#b85c14', p: '#f080b0', P: '#c05080', c: '#60c8ff', C: '#2a80c0', e: '#50c850',
  E: '#2a8a3a', v: '#b070ff', V: '#6a3ab0', s: '#d0703a', S: '#8a3a1a', m: '#f0e0b0', n: '#2a2a34', a: '#ffd040', l: '#e8e8f8', d: '#ff6a00',
};
const WEAPON_ART = {
  sausage_launcher: ['..........ss..', 'kkkkkkkkkksSsk', 'kGGGGGGGGkSSsk', 'kgggggggggkkk.', '.kkkgbbk......', '...kbbk.......', '...kkk........'],
  banana_gun: ['......kkk.....', '.....kyyyk....', 'kkkkkyyYyyk...', 'kyyyyyYYyyyk..', 'kkkYYbbkkkkkk.', '...kbbk.......', '...kkk........'],
  ball_gun: ['.kkkkkkkkkkk.', 'kpcyrkGGGGGGk', 'kryepkgggggggk', '.kkkkkkkkkkk.', '..kbbk.......', '..kkk........'],
  tennis_launcher: ['..kkk.........', '.keeyk........', 'kkyeekkkkkkkk.', 'kGGGGGGGGGGGGk', 'kgggggggggggkk', '.kkbbk........', '..kbbk........', '..kkk.........'],
  bone_boomerang: ['kk.......kk', 'klk.....klk', '.kllllllllk', 'klk.....klk', 'kk.......kk'],
  kibble_cannon: ['.kkkkkkkk....', 'kbbbbbbbbkkk.', 'kBbOObOObGGGk', 'kbbbbbbbbkkk.', '.kkkBBkkk....', '...kBBk......', '...kkk.......'],
  hotdog_bazooka: ['..kkkkkkkkkkkk..', '.kYYYYYYYYYYYYkk', 'kryyyyyyyyyyyyrk', 'kRRRRRRRRRRRRRRk', '.kkkkgggkkkkkkk.', '.....kgk........', '.....kkk........'],
  bubble_gun: ['....kkk.....', '...kcwck....', 'kkkkccckkkk.', 'kppppppppPPk', 'kPPPPPPPPPk.', '.kkkpPkkk...', '...kPPk.....', '...kkk......'],
  frisbee: ['..kkkkkk..', '.krrwwrrk.', 'krrrrrrrrk', 'kRRRRRRRRk', '.kkkkkkkk.'],
  cheese_cannon: ['.kkkkkkkkkk...', 'kyayyayyyyykk.', 'kyyyyyyyayyGGk', 'kYYYYYYYYYYkk.', '.kkkkbbkkkk...', '....kbbk......', '....kkk.......'],
  fart_launcher: ['..kkk.......', '.keeek......', 'keEeEekkkkk.', 'keeeeeGGGGGk', 'kEEEEEkkkkk.', '.kkkbbk.....', '...kbbk.....', '...kkk......'],
  duck_cannon: ['.......kkk...', '......kyyyk..', 'kkkkkkyykyokk', 'kGGGGGkyyyyk.', 'kgggggkyyyk..', '.kbbkkkkkk...', '.kbbk........', '.kkk.........'],
  sonic_bark: ['.....kkkkkk.', '..kkkvvvvvvk', 'kkVVVvlllvvk', 'kvvvvvvvvvvk', 'kkVVVvlllvvk', '..kkkvvvvvvk', '.....kkkkkk.'],
  rainbow_staff: ['...........kkk', '..........kyak', 'kkkkkkkkkkpyck', 'kbbbbbbbbbkvek', 'kkkkkkkkkk.kk.'],
  pistol: ['..kkkkkkkkk.', '.kGGGGGGGGGk', '.kgggggggggk', '.kkgggkkkkk.', '..kbbk......', '..kbbk......', '..kkkk......'],
  dual_pistols: ['.kkkkkkkk.', 'kttttttttk', 'kGGGGGGGGk', 'kkGGkkkkk.', '.kbbk.....', '.kkkk.....'],
  revolver: ['......kkkkkkkk', '.kkkkkGGGGGGGk', 'kGGGGGggggggk.', 'kggggkkkkkkk..', '.kkbbk........', '..kbbk........', '..kkk.........'],
  smg: ['.kkkkkkkkkkk..', 'kGGGGGGGGGGGkk', 'kgggggggggggkk', '.kkgkkgkkkkk..', '..kbk.kgk.....', '..kbk.kgk.....', '..kkk.kkk.....'],
  shotgun: ['kkkkkkkkkkkkkkkk.', 'kbbbbbGGGGGGGGGGk', 'kBBBBkgggggggggk.', 'kbbbkkkkkkkkkkk..', '.kkk.............'],
  ak47: ['kkk.kkkkkkkkkkkkk', 'kbbkGGGGGGGGGGGGk', 'kBbbgggggggggggk.', 'kkbkkgkkkbkkkk...', '..kk.kgk.kbk.....', '.....kgk..kbk....', '.....kkk...kk....'],
  assault_rifle: ['....kkk.........', 'kkkkkGkkkkkkkkkk', 'kGGGGGGGGGGGGGGk', 'kgggggggggggggk.', 'kkkkgkkgkkkkkk..', '...kgk.kgk......', '...kkk.kkk......'],
  sniper: ['....kkkkkk.........', '....kcCCCk.........', 'kkkkkkkkkkkkkkkkkkk', 'kbbbbGGGGGGGGGGGGGk', 'kBBBkgggggkkkkkkkk.', '.kkk.kgk...........', '.....kkk...........'],
  minigun: ['.kkkkkkkkkkkkk.', 'kgGtGtGtGtGtGtk', 'kGgGgGgGgGgGgGk', 'kgGtGtGtGtGtGtk', '.kkkkkkkkkkkkk.', '..kbbk.........', '..kkk..........'],
  flamethrower: ['.........kk.', '.kkkkkkkkdok', 'kRRRRRGGGGGk', 'krrrrkkkkkk.', 'kRRRk.kgk...', '.kkk..kgk...', '......kkk...'],
  rocket_launcher: ['.kkkkkkkkkkkkkk.', 'kEEEEEEEEEEEEEEk', 'kerreeeeeeeeeeek', 'kEEEEEEEEEEEEEEk', '.kkkkgkkkgkkkkk.', '.....kgk.kgk....', '.....kkk.kkk....'],
};
const weaponCache = new Map();
export function getWeapon(id, evolved = false) {
  const key = id + (evolved ? '+' : '');
  let c = weaponCache.get(key);
  if (c) return c;
  const art = WEAPON_ART[id] || WEAPON_ART.pistol;
  const pal = evolved ? { ...WP, G: '#ffe070', g: '#d0a020', t: '#fff4b0' } : WP;
  c = fromAscii(art, pal);
  weaponCache.set(key, c);
  return c;
}

// ============================================================ PROJÉTEIS / ITENS
const PA = { k: '#1a1420', y: '#f8e040', Y: '#c09018', w: '#ffffff', s: '#d0703a', S: '#8a3a1a', r: '#e04040', R: '#a02020', e: '#9ae040', E: '#5aa030',
  b: '#9a6232', B: '#5a3a1a', l: '#f4f0e8', o: '#ff9a30', c: '#80d8ff', C: '#3090d0', p: '#ff80c0', P: '#c04080', g: '#8a8a9c', a: '#ffd040', v: '#c080ff', n: '#3a3a48', m: '#e8d0a0' };
const PROJ_ART = {
  bullet: ['yyw', 'YYy'],
  banana: ['..yk', '.yyk', 'yyY.', 'Yk..'],
  mini_banana: ['.y', 'yY'],
  sausage: ['.ssss.', 'sSSSSs', '.ssss.'],
  hotdog: ['.mmmmm.', 'mrsrsrm', 'msssssm', '.mmmmm.'],
  pellet: ['ww', 'ww'],
  kibble: ['bB', 'BS'],
  tennis: ['.ee.', 'eewe', 'ewee', '.ee.'],
  frisbee: ['.rrrr.', 'rrwwrr', 'RRRRRR'],
  bone: ['l...l', 'lllll', 'l...l'],
  duck: ['..yy.', '.yykyo', 'yyyyy.', 'yyyy..', '.YY...'],
  rocket: ['.r....', 'rwgggo', 'rwggg.', '.r....'],
  sniper: ['wwwwwwy'],
  star: ['..a..', '.aya.', 'ayyya', '.aya.', 'a...a'],
  hairball: ['.mb.', 'mbmb', 'bmbm', '.bm.'],
  yarn: ['.pp.', 'pPpp', 'ppPp', '.pp.'],
  coin: ['.aa.', 'ayYa', 'aYya', '.aa.'],
  treat: ['b.b', 'bbb', 'b.b'],
  water: ['.cc', 'cCw', '.cc'],
  shell: ['nn', 'ng'],
  needle: ['ccccw'],
  laser: ['rrrrw'],
};
const projCache = new Map();
export function getProj(kind, blue) {
  const key = kind + (blue ? 'b' : '');
  let c = projCache.get(key);
  if (c !== undefined) return c;
  c = PROJ_ART[kind] ? fromAscii(PROJ_ART[kind], kind === 'laser' && blue ? { ...PA, r: '#40a0ff' } : PA) : null;
  projCache.set(key, c);
  return c;
}

const ITEM_ART = {
  bone: ['l..l', '.ll.', '.ll.', 'l..l'],
  bone_big: ['ll....ll', 'lllllll.', '.llllllll', 'll....ll'],
  xp: ['.c.', 'cwc', '.C.'],
  heart: ['.r.r.', 'rrwrr', 'rrrrr', '.rrr.', '..r..'],
  magnet: ['rr.cc', 'r...c', 'r...c', '.rcc.'],
};
export function getItem(kind) {
  const key = 'item:' + kind;
  let c = cache.get(key);
  if (!c) { c = fromAscii(ITEM_ART[kind] || ITEM_ART.bone, { ...PA, l: '#fff8e8' }); cache.set(key, c); }
  return c;
}

export function getCrate(color) {
  const key = 'crate:' + color;
  let c = cache.get(key);
  if (c) return c;
  const pb = new PB(14, 12);
  pb.rect(1, 2, 12, 9, '#9a6232'); pb.rect(1, 2, 12, 2, color); pb.rect(6, 2, 2, 9, color);
  pb.rect(1, 6, 12, 1, '#5a3a1a'); pb.set(6, 7, '#ffd040'); pb.set(7, 7, '#ffd040');
  pb.lighting(0.15, -0.25); pb.outline(OUT);
  c = pb.toCanvas(); cache.set(key, c);
  return c;
}

// ============================================================ CHAPÉUS
const HAT_ART = {
  cap: ['.rrrr..', 'rrrrrr.', 'RRRRRRR'],
  bandana: ['rrrrrr', 'RrRrRr', '....rr', '.....r'],
  party: ['...a', '..pv', '.vpp', 'ppvpv', 'vvvvvp'],
  cowboy: ['..bbb..', '.bbBbb.', 'bbbbbbbb'],
  glasses: ['kkk.kkk', 'kck.kck', '.kkkkk.'],
  chef: ['.lll.', 'lllll', 'lllll', '.ggg.'],
  viking: ['l.....l', 'l.ggg.l', '.ggggg.', 'gGgGgGg'],
  tophat: ['.kkkk.', '.kkkk.', '.krrk.', 'kkkkkk'],
  halo: ['.aaaa.', 'a....a', '.aaaa.'],
  crown: ['a.a.a', 'aaaaa', 'aprca'],
};
export function getHat(id) {
  if (!HAT_ART[id]) return null;
  const key = 'hat:' + id;
  let c = cache.get(key);
  if (!c) {
    const pb = new PB(10, 7);
    const art = HAT_ART[id];
    const pal = { ...PA, k: '#1a1420', l: '#fafafa', g: '#9a9aa8', G: '#6a6a78', R: '#a02020', b: '#9a6232', B: '#5a3a1a' };
    for (let y = 0; y < art.length; y++) for (let x = 0; x < art[y].length; x++) { const ch = art[y][x]; if (pal[ch]) pb.set(x + 1, y + 1, pal[ch]); }
    if (id !== 'glasses' && id !== 'halo') pb.outline(OUT);
    c = pb.toCanvas(); cache.set(key, c);
  }
  return c;
}

// ============================================================ ÍCONES 9x9 (UI e cartas)
const IC = { k: '#1a1420', w: '#ffffff', r: '#ff4a5a', R: '#b02030', y: '#ffd040', Y: '#c09018', c: '#60d0ff', C: '#2a80c0', e: '#60e070', E: '#2a9a3a',
  l: '#f4f0e8', g: '#9a9aa8', o: '#ff9a30', p: '#ff80c0', v: '#c080ff', b: '#a06a3a' };
const ICON_ART = {
  fang: ['.........', '.lllllll.', '.lklklkl.', '..l.l.l..', '..l...l..', '.........'],
  paw: ['.k.k.k...', 'kbkbkbk..', '.k.k.k...', '..kkk....', '.kbbbk...', '.kbbbk...', '..kkk....'],
  bolt: ['....yy...', '...yy....', '..yyyyy..', '....yy...', '...yy....', '..yy.....', '.y.......'],
  eye: ['.........', '..kkkkk..', '.kwwcwwk.', 'kwwcCcwwk', '.kwwcwwk.', '..kkkkk..'],
  heart: ['.rr..rr..', 'rwrrrrrr.', 'rrrrrrrr.', '.rrrrrr..', '..rrrr...', '...rr....'],
  multi: ['yy.......', 'yyyy.....', '...yy.yy.', '.....yyyy', '...yy.yy.', 'yyyy.....', 'yy.......'],
  star: ['....y....', '...yyy...', 'yyyywyyyy', '.yyyyyyy.', '..yyyyy..', '.yy...yy.', 'y.......y'],
  clover: ['..ee.ee..', '.eeeeeee.', '..eeEee..', '.eeeeeee.', '..ee.ee..', '....E....', '...E.....'],
  magnet: ['.rr..cc..', 'rr....cc.', 'r......c.', 'r......c.', 'rr....cc.', '.rrrccc..'],
  arrow: ['.....y...', '.....yy..', 'llllllyy.', 'lllllllyy', 'llllllyy.', '.....yy..', '.....y...'],
  clock: ['..kkkkk..', '.kwwwwwk.', 'kwwwkwwwk', 'kwwwkkwwk', 'kwwwwwwwk', '.kwwwwwk.', '..kkkkk..'],
  wind: ['.cccccc..', '.......c.', '.cccccc..', 'cccccccc.', '........c', '.ccccccc.'],
  drop: ['....r....', '...rrr...', '..rrwrr..', '.rrrrrrr.', '.rrrrrrr.', '..rrrrr..'],
  spike: ['y...y...y', 'yy.yyy.yy', 'ggggggggg', 'gkgkgkgkg', 'ggggggggg'],
  shield: ['ccccccccc', 'cwwccCCCc', 'cwccCCCCc', '.cccCCCc.', '..ccCCc..', '...cCc...', '....c....'],
  bone: ['ll.....ll', 'llllllll.', '.llllllll', 'll.....ll'],
  boom: ['o..y..o..', '.o.y.o...', '..oyyo...', 'yyyrryyy.', '..oyyo...', '.o.y.o...', 'o..y..o..'],
  snow: ['....c....', '.c..c..c.', '..c.c.c..', 'cccwwwccc', '..c.c.c..', '.c..c..c.', '....c....'],
  trophy: ['yyyyyyy..', 'yYyyyYy..', '.yyyyy...', '..yyy....', '...y.....', '..yyy....', '.YYYYY...'],
  sword: ['......ll.', '.....lll.', '....lll..', '.y.lll...', '..yll....', '..byy....', '.b..y....'],
  coin: ['..yyyy...', '.yYYYYy..', 'yYyyyyYy.', 'yYyyyyYy.', '.yYYYYy..', '..yyyy...'],
  scroll: ['.lllllll.', 'lbbbbbbbl', '.lkkkkkl.', '.lllllll.', '.lkkkkl..', '.lllllll.', 'lbbbbbbbl'],
  hat: ['...ppp...', '..ppvpp..', '..pvppp..', '.ppppvpp.', 'vvvvvvvvv'],
  globe: ['..ccccc..', '.ceecccc.', 'cceeeccec', 'ccceeccee', 'cccccceec', '.cccceec.', '..ccccc..'],
  chest: ['.bbbbbbb.', 'byyyyyyyb', 'bbbbybbbb', 'bbbbybbbb', 'bbbbbbbbb'],
  skull: ['..lllll..', '.lllllll.', 'lkkllkkll', 'lkkllkkll', '.lllllll.', '..lklkl..'],
  evo: ['....p....', '...ppp...', '..ppwpp..', '.ppppppp.', 'vvvpppvvv', '..v.p.v..', '....v....'],
  gear: ['.g.ggg.g.', 'gggggggg.', '.gg...gg.', 'ggg.k.ggg', '.gg...gg.', 'gggggggg.', '.g.ggg.g.'],
  sound: ['...g.....', '..gg..c..', 'gggg.c.c.', 'gggg.c.c.', '..gg..c..', '...g.....'],
};
const iconCache = new Map();
export function getIcon(name) {
  let c = iconCache.get(name);
  if (!c) { c = fromAscii(ICON_ART[name] || ICON_ART.star, IC); iconCache.set(name, c); }
  return c;
}

// ------------------------------------------------------------ data URLs para a interface React
const urlCache = new Map();
function scaledURL(key, src, scale, pad = 1) {
  let u = urlCache.get(key);
  if (u) return u;
  const c = makeCanvas((src.width + pad * 2) * scale, (src.height + pad * 2) * scale);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, pad * scale, pad * scale, src.width * scale, src.height * scale);
  u = c.toDataURL();
  urlCache.set(key, u);
  return u;
}
export function dogURL(dogId, skin = 0, collar = '#e03030', expr = 'happy', scale = 4) { return scaledURL(`du:${dogId}:${skin}:${collar}:${expr}:${scale}`, getDog(dogId, skin, 0, expr, collar).c, scale); }
export function catURL(type, scale = 4) { return scaledURL(`cu:${type}:${scale}`, getCat(type, 0, 'angry').c, scale); }
export function weaponURL(id, scale = 4, evolved = false) { return scaledURL(`wu:${id}:${scale}:${evolved}`, getWeapon(id, evolved), scale); }
export function iconURL(name, scale = 4) { return scaledURL(`iu:${name}:${scale}`, getIcon(name), scale, 0); }
export function hatURL(id, scale = 5) { const h = getHat(id); return h ? scaledURL(`hu:${id}:${scale}`, h, scale, 0) : null; }
export function itemURL(kind, scale = 4) { return scaledURL(`it:${kind}:${scale}`, getItem(kind), scale, 0); }
