// Prévia offline da nitidez (sem navegador): simula o desenho do jogo numa tela 1080p (zoom ~3.8)
// e compara com um atlas antigo. Uso: node tools/sharpness-preview.mjs <pasta-do-atlas-antigo> <atlas-antigo.json>
import sharp from 'sharp';
import fs from 'node:fs';

const Z = 3.8;
const [oldDir, oldJson] = process.argv.slice(2);
const NEW = JSON.parse(fs.readFileSync('client/src/game/atlas.json', 'utf8'));
const OLD = oldJson ? JSON.parse(fs.readFileSync(oldJson, 'utf8')) : null;

async function crop(A, dir, key) {
  const f = A.frames[key];
  if (!f) return null;
  const file = `${dir}/${A.pages[f[0]].split('/')[1]}`;
  return sharp(file).extract({ left: f[1], top: f[2], width: f[3], height: f[4] }).png().toBuffer();
}
// desenha "como o jogo": altura no mundo * zoom; nearest se ampliado >= 1.4, senão suave
async function asGame(buf, worldH, crisp) {
  const m = await sharp(buf).metadata();
  const h = Math.round(worldH * Z);
  const k = h / m.height;
  return sharp(buf).resize({ height: h, kernel: crisp && k >= 1.4 ? 'nearest' : 'lanczos3' }).png().toBuffer();
}

async function scene(A, dir, crisp) {
  const comps = [];
  // piso: ladrilho de grama (22 unidades) e praça do lobby (40 unidades)
  const grass = await crop(A, dir, 'park/grass/0');
  const gT = Math.round(22 * Z);
  const gTile = await sharp(grass).resize(gT, gT, { kernel: crisp ? 'nearest' : 'lanczos3' }).png().toBuffer();
  for (let y = 0; y < 3; y++) for (let x = 0; x < 6; x++) comps.push({ input: gTile, left: x * gT, top: y * gT });
  const plaza = await crop(A, dir, 'hub/plaza/0');
  const pT = Math.round(40 * Z);
  const pTile = await sharp(plaza).resize(pT, pT, { kernel: crisp ? 'nearest' : 'lanczos3' }).png().toBuffer();
  for (let x = 0; x < 4; x++) comps.push({ input: pTile, left: x * pT, top: gT * 3 });
  const shop = await crop(A, dir, 'hub/shop/0');
  const shopImg = await sharp(shop).resize({ width: Math.round(140 * Z * 0.55), kernel: crisp ? 'nearest' : 'lanczos3' }).png().toBuffer();
  comps.push({ input: shopImg, left: 20, top: gT * 3 + 10 });
  // personagens
  const chars = [['dachshund/run/0', 15], ['german_shepherd/run/0', 20], ['golden/run/0', 19], ['laranja/run/0', 16.2], ['siames/run/0', 13.5], ['maine_coon/run/0', 27]];
  let x = 20;
  for (const [k, wh] of chars) {
    const b = await crop(A, dir, k);
    if (!b) continue;
    const g = await asGame(b, wh, crisp);
    const m = await sharp(g).metadata();
    comps.push({ input: g, left: x, top: 30 });
    x += m.width + 16;
  }
  // armas na mão (comprimento ~ len * 0.62 unidades)
  x = 20;
  for (const [id, len] of [['pistol', 11], ['ak47', 21], ['shotgun', 19], ['banana_gun', 15], ['fart_launcher', 18], ['minigun', 20]]) {
    const b = (crisp && await crop(A, dir, `${id}/g_comum/0`)) || await crop(A, dir, `${id}/comum/0`);
    if (!b) continue;
    const g = await sharp(b).resize({ width: Math.round(len * 0.62 * Z * 1.6), kernel: 'lanczos3' }).png().toBuffer();
    const m = await sharp(g).metadata();
    comps.push({ input: g, left: x, top: gT * 2 + 20 });
    x += m.width + 18;
  }
  return sharp({ create: { width: gT * 6, height: gT * 3 + pT, channels: 4, background: '#305028' } }).composite(comps).png().toBuffer();
}

const parts = [];
if (OLD) parts.push(await scene(OLD, oldDir, false));
parts.push(await scene(NEW, 'client/public/assets', true));
const metas = await Promise.all(parts.map(p => sharp(p).metadata()));
const W = metas.reduce((a, m) => a + m.width + 10, 0), H = Math.max(...metas.map(m => m.height));
let x = 0; const comps = [];
for (let i = 0; i < parts.length; i++) { comps.push({ input: parts[i], left: x, top: 0 }); x += metas[i].width + 10; }
await sharp({ create: { width: W, height: H, channels: 4, background: '#000' } }).composite(comps).png().toFile('assets_src/debug/sharpness.png');
console.log('ok', W, H);
