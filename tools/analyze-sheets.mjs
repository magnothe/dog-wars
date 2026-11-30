// Gera imagens de depuração com os quadros detectados numerados (assets_src/debug).
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { loadRGB, keyBackground, components } from './sheetlib.mjs';

const SRC = 'assets_src/sheets', OUT = 'assets_src/debug';
fs.mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
const files = fs.readdirSync(SRC).filter(f => f.endsWith('.jpg')).filter(f => !only.length || only.includes(path.basename(f, '.jpg')));

for (const f of files) {
  const img = await loadRGB(path.join(SRC, f));
  const fg = keyBackground(img, { hueKey: !['27', '29'].includes(path.basename(f, '.jpg')) });
  const { comps } = components(fg, img.w, img.h, 3, 80);
  const rgba = Buffer.alloc(img.w * img.h * 4);
  for (let i = 0; i < img.w * img.h; i++) {
    if (fg[i]) { rgba[i * 4] = img.data[i * 3]; rgba[i * 4 + 1] = img.data[i * 3 + 1]; rgba[i * 4 + 2] = img.data[i * 3 + 2]; }
    else { const c = ((i % img.w >> 3) + ((i / img.w | 0) >> 3)) % 2 ? 70 : 90; rgba[i * 4] = c; rgba[i * 4 + 1] = c; rgba[i * 4 + 2] = c; }
    rgba[i * 4 + 3] = 255;
  }
  const svg = `<svg width="${img.w}" height="${img.h}" xmlns="http://www.w3.org/2000/svg">${comps.map((c, k) =>
    `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" fill="none" stroke="#00ff66" stroke-width="1"/>` +
    `<text x="${c.x + 1}" y="${c.y + 11}" font-size="12" font-family="Arial" font-weight="bold" fill="#ffff00" stroke="#000" stroke-width="0.6">${k}</text>`).join('')}</svg>`;
  const name = path.basename(f, '.jpg');
  await sharp(rgba, { raw: { width: img.w, height: img.h, channels: 4 } }).composite([{ input: Buffer.from(svg) }]).png().toFile(path.join(OUT, name + '.png'));
  fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify(comps.map((c, k) => ({ k, x: c.x, y: c.y, w: c.w, h: c.h, a: c.area }))));
  console.log(name, comps.length);
}
