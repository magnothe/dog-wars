// Validação dos dados sociais (aparência na praça e texto do chat), usada no servidor e no navegador.
import { DOG_MAP } from '../data/dogs.js';
import { WEAPON_MAP } from '../data/weapons.js';
import { HAT_MAP } from '../data/meta.js';

export function sanitizeLook(l = {}) {
  l = l || {};
  return {
    dogId: DOG_MAP[l.dogId] ? l.dogId : 'dachshund',
    skin: Math.max(0, Math.min(5, l.skin | 0)),
    hat: HAT_MAP[l.hat] ? l.hat : 'none',
    collar: /^#[0-9a-fA-F]{6}$/.test(l.collar || '') ? l.collar : '#e03030',
    weaponId: WEAPON_MAP[l.weaponId] ? l.weaponId : 'sausage_launcher',
    wl: Math.max(1, Math.min(5, l.wl | 0 || 1)),
    gc: l.gc ? 1 : 0,
  };
}

// texto de chat: uma linha, sem caracteres de controle, até 100 caracteres
export function cleanText(t) {
  return String(t || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
}
