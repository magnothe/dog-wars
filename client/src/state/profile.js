// Perfil do jogador: progresso, economia (ossinhos), missões, conquistas e configurações.
// Salvo no navegador (localStorage) e sincronizado com o banco de dados do servidor.
import { createStore } from './store.js';
import { DOG_MAP, DOGS, DOG_CHALLENGES } from '../../../shared/data/dogs.js';
import { WEAPON_MAP, WEAPONS, weaponUpgradeCost, WEAPON_MAX_LEVEL } from '../../../shared/data/weapons.js';
import { PERM_MAP, permCost, HAT_MAP, CHESTS, DUPLICATE_REFUND, MISSION_POOL, ACHIEVEMENTS, currentEvent, weekIndex, dayKey } from '../../../shared/data/meta.js';
import { MAP_MAP, MAPS } from '../../../shared/data/maps.js';
import { RARITIES } from '../../../shared/data/rarity.js';
import { makeRng, hashString } from '../../../shared/sim/rng.js';

const KEY = 'dogwars_profile_v1';

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); });
}

export function freshProfile() {
  const isTouch = typeof window !== 'undefined' && (('ontouchstart' in window) || navigator.maxTouchPoints > 0);
  return {
    version: 1, id: uuid(), name: '', createdAt: Date.now(), updatedAt: Date.now(),
    bones: 300,
    dogs: ['dachshund'], dog: 'dachshund', skins: { dachshund: [0] }, skinSel: {},
    weapons: { sausage_launcher: 1, pistol: 1 }, weapon: 'sausage_launcher',
    perms: {}, hats: ['none'], hat: 'none', collar: '#e03030', maps: ['park'],
    stats: { kills: 0, killsByType: {}, runs: 0, bestWave: 0, bestWaveByMap: {}, bestScore: 0, bossKills: 0, queenKills: 0, bosses: 0,
      coopRuns: 0, revives: 0, abilities: 0, dodges: 0, minutes: 0, bonesTotal: 0, missionsDone: 0, evolutions: 0, mapsPlayed: 0,
      mapsSet: [], deaths: 0, cards: 0, dmgDealt: 0, dogRuns: {} },
    achievements: {}, daily: null, events: {},
    settings: { master: 0.8, music: 0.5, sfx: 0.8, fireMode: isTouch ? 'smart' : 'manual', autoAim: false, touchControls: 'auto', shake: true, lights: true, showNames: true },
  };
}

export const profile = createStore(load());
let syncTimer = null;
let serverOk = null;
let lastCloudSave = 0;
export const cloudState = createStore({ last: 0, ok: null, err: null, accounts: false });

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch { /* ignora */ }
  return freshProfile();
}

function migrate(p) {
  const f = freshProfile();
  const out = { ...f, ...p, stats: { ...f.stats, ...(p.stats || {}) }, settings: { ...f.settings, ...(p.settings || {}) } };
  out.dogs = (out.dogs || []).filter(d => DOG_MAP[d]); if (!out.dogs.includes('dachshund')) out.dogs.unshift('dachshund');
  if (!DOG_MAP[out.dog] || !out.dogs.includes(out.dog)) out.dog = 'dachshund';
  if (!out.weapons[out.weapon]) out.weapon = 'sausage_launcher';
  if (out.settings.autoFire !== undefined) { if (out.settings.autoFire) out.settings.fireMode = 'smart'; delete out.settings.autoFire; }
  if (!['manual', 'smart', 'always'].includes(out.settings.fireMode)) out.settings.fireMode = 'manual';
  return out;
}

export function save(p) {
  p.updatedAt = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* ignora */ }
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => pushServer(p), 1200);
}

export function update(fn) {
  const p = structuredClone(profile.get());
  const res = fn(p);
  checkAchievements(p);
  save(p);
  profile.set(p);
  return res;
}

async function pushServer(p) {
  if (serverOk === false) return;
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (p.account && p.account.token) headers['x-dw-token'] = p.account.token;
    const { account, ...data } = p;
    const r = await fetch(`/api/profile/${p.id}`, { method: 'PUT', headers, body: JSON.stringify({ data }) });
    serverOk = r.ok || r.status === 403;
    lastCloudSave = r.ok ? Date.now() : lastCloudSave;
    cloudState.set({ last: lastCloudSave, ok: r.ok, err: r.ok ? null : r.status === 403 ? 'Faça login novamente para salvar na nuvem.' : 'Falha ao salvar na nuvem.' });
  } catch { serverOk = false; }
}

// Carrega o perfil do servidor (se for mais novo que o local)
export async function syncFromServer() {
  const p = profile.get();
  try {
    const r = await fetch(`/api/profile/${p.id}`);
    serverOk = r.ok || r.status === 404;
    if (r.ok) {
      const { data, updated } = await r.json();
      if (data && updated > (p.updatedAt || 0)) { const m = migrate(data); profile.set(m); try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* */ } return 'server'; }
    }
    if (r.status === 404) pushServer(p);
  } catch { serverOk = false; }
  return serverOk ? 'local' : 'offline';
}
export const serverAvailable = () => serverOk;

// ------------------------------------------------------------ conta / save na nuvem
export async function checkAccounts() {
  try { const r = await fetch('/api/health', { cache: 'no-store' }); const j = await r.json(); cloudState.set({ accounts: !!j.accounts }); return !!j.accounts; }
  catch { cloudState.set({ accounts: false }); return false; }
}

async function postAccount(action, payload) {
  let r;
  try { r = await fetch(`/api/account/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }); }
  catch { return { error: 'Sem conexão com o servidor.' }; }
  let j = {};
  try { j = await r.json(); } catch { /* */ }
  if (!r.ok) return { error: j.error || `Erro ${r.status}` };
  return j;
}

// Liga o progresso atual a uma conta (usuário + senha) para recuperar em qualquer navegador.
export async function registerAccount(username, password) {
  const p = profile.get();
  const { account, ...data } = p;
  const r = await postAccount('register', { username, password, data: { ...data, updatedAt: Date.now() } });
  if (r.error) return r;
  update(q => { q.account = { username: r.username, token: r.token }; });
  return r;
}

// Entra numa conta e carrega o progresso dela (substitui o deste navegador).
export async function loginAccount(username, password) {
  const r = await postAccount('login', { username, password });
  if (r.error) return r;
  const data = r.data ? migrate(r.data) : { ...freshProfile(), id: r.profileId, name: username };
  data.id = r.profileId;
  data.account = { username: r.username, token: r.token };
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* */ }
  profile.set(data);
  return r;
}

export function logout() {
  const f = freshProfile();
  try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* */ }
  profile.set(f);
}

export function newGame(name) {
  const f = freshProfile();
  f.name = String(name || 'Salsicha').slice(0, 14);
  save(f);
  profile.set(f);
}

export function hasProgress(p = profile.get()) {
  return !!p.name && (p.stats.runs > 0 || p.dogs.length > 1 || Object.keys(p.weapons).length > 2 || p.bones !== 300);
}

// Código de save (texto) para copiar/colar e arquivo .json
export function exportSave() {
  const { account, ...data } = profile.get();
  const json = JSON.stringify(data);
  return 'DOGWARS1:' + btoa(unescape(encodeURIComponent(json)));
}
export function exportFile() {
  const { account, ...data } = profile.get();
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `dogwars-save-${(data.name || 'cao').replace(/[^a-z0-9]/gi, '_')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function importSave(text) {
  let data;
  try {
    const t = String(text).trim();
    const json = t.startsWith('DOGWARS1:') ? decodeURIComponent(escape(atob(t.slice(9)))) : t;
    data = JSON.parse(json);
  } catch { return { error: 'Código de save inválido.' }; }
  if (!data || typeof data !== 'object' || !data.stats || !Array.isArray(data.dogs)) return { error: 'Esse arquivo não é um save do DOG WARS.' };
  const m = migrate(data);
  m.account = null;
  m.updatedAt = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* */ }
  profile.set(m);
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => pushServer(m), 500);
  return { ok: true, name: m.name };
}

export function saveNow() { const p = profile.get(); save(p); clearTimeout(syncTimer); return pushServer(p); }

// ------------------------------------------------------------ economia
export function spend(cost) {
  if (profile.get().bones < cost) return false;
  update(p => { p.bones -= cost; });
  return true;
}

export function buyDog(id) {
  const d = DOG_MAP[id];
  if (!d || profile.get().dogs.includes(id)) return false;
  if (profile.get().bones < d.price) return false;
  update(p => { p.bones -= d.price; p.dogs.push(id); p.skins[id] = [0]; p.dog = id; });
  return true;
}

export function challengeDone(id) {
  const ch = DOG_CHALLENGES[id];
  if (!ch) return false;
  return (profile.get().stats[ch.stat] || 0) >= ch.goal;
}

export function claimDogChallenge(id) {
  if (!challengeDone(id) || profile.get().dogs.includes(id)) return false;
  update(p => { p.dogs.push(id); p.skins[id] = [0]; });
  return true;
}

export function buySkin(dogId, idx) {
  const d = DOG_MAP[dogId], s = d && d.skins[idx];
  if (!s) return false;
  const p0 = profile.get();
  if ((p0.skins[dogId] || []).includes(idx)) { update(p => { p.skinSel[dogId] = idx; }); return true; }
  if (p0.bones < (s.price || 0)) return false;
  update(p => { p.bones -= s.price || 0; p.skins[dogId] = [...(p.skins[dogId] || [0]), idx]; p.skinSel[dogId] = idx; });
  return true;
}

export function buyWeapon(id) {
  const w = WEAPON_MAP[id];
  if (!w || profile.get().weapons[id]) return false;
  if (profile.get().bones < w.price) return false;
  update(p => { p.bones -= w.price; p.weapons[id] = 1; p.weapon = id; });
  return true;
}

export function upgradeWeapon(id) {
  const lv = profile.get().weapons[id];
  if (!lv || lv >= WEAPON_MAX_LEVEL) return false;
  const cost = weaponUpgradeCost(WEAPON_MAP[id], lv);
  if (profile.get().bones < cost) return false;
  update(p => { p.bones -= cost; p.weapons[id] = lv + 1; });
  return true;
}

export function buyPerm(id) {
  const perm = PERM_MAP[id];
  const lv = profile.get().perms[id] || 0;
  if (!perm || lv >= perm.max) return false;
  const cost = permCost(perm, lv);
  if (profile.get().bones < cost) return false;
  update(p => { p.bones -= cost; p.perms[id] = lv + 1; });
  return true;
}

export function buyHat(id) {
  const h = HAT_MAP[id];
  if (!h) return false;
  if (profile.get().hats.includes(id)) { update(p => { p.hat = id; }); return true; }
  if (profile.get().bones < h.price) return false;
  update(p => { p.bones -= h.price; p.hats.push(id); p.hat = id; });
  return true;
}

export function buyMap(id) {
  const m = MAP_MAP[id];
  if (!m || mapUnlocked(id)) return false;
  if (profile.get().bones < m.price) return false;
  update(p => { p.bones -= m.price; p.maps.push(id); });
  return true;
}

export function mapUnlocked(id) {
  const m = MAP_MAP[id], p = profile.get();
  return !!m && (p.maps.includes(id) || p.stats.bestWave >= m.unlockWave);
}

// Baú: sorteia uma arma pela tabela de pesos
export function openChest(chestId) {
  const ch = CHESTS.find(c => c.id === chestId);
  if (!ch || profile.get().bones < ch.price) return null;
  const rng = makeRng(Date.now() ^ (Math.random() * 1e9));
  const tiers = Object.entries(ch.weights);
  const rar = rng.weighted(tiers);
  const pool = WEAPONS.filter(w => w.rarity === rar);
  const w = pool[Math.floor(rng() * pool.length)] || WEAPONS[0];
  let dup = false, refund = 0;
  update(p => {
    p.bones -= ch.price;
    if (p.weapons[w.id]) { dup = true; refund = Math.round(Math.max(w.price, 300) * DUPLICATE_REFUND); p.bones += refund; if (p.weapons[w.id] < WEAPON_MAX_LEVEL && rng() < 0.5) p.weapons[w.id]++; }
    else p.weapons[w.id] = 1;
  });
  return { weapon: w, dup, refund };
}

// ------------------------------------------------------------ missões diárias
export function ensureDaily() {
  const today = dayKey();
  const p = profile.get();
  if (p.daily && p.daily.day === today) return;
  const rng = makeRng(hashString(today + p.id));
  const pool = [...MISSION_POOL];
  const missions = [];
  for (let i = 0; i < 3 && pool.length; i++) {
    const m = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    const k = Math.floor(rng() * m.goals.length);
    missions.push({ id: m.id, text: m.text.replace('{n}', m.goals[k]), stat: m.stat, goal: m.goals[k], reward: m.reward[k], progress: 0, max: !!m.max, claimed: false });
  }
  update(q => { q.daily = { day: today, missions }; });
}

export function claimMission(i) {
  const m = profile.get().daily?.missions[i];
  if (!m || m.claimed || m.progress < m.goal) return false;
  update(p => { const mm = p.daily.missions[i]; mm.claimed = true; p.bones += mm.reward; p.stats.missionsDone++; p.stats.bonesTotal += mm.reward; });
  return true;
}

// ------------------------------------------------------------ conquistas
function achStat(p, stat) {
  if (stat === 'dogsOwned') return p.dogs.length;
  if (stat === 'weaponsOwned') return Object.keys(p.weapons).length;
  return p.stats[stat] || 0;
}
export function achievementProgress(a, p = profile.get()) { return Math.min(a.goal, achStat(p, a.stat)); }
function checkAchievements(p) {
  for (const a of ACHIEVEMENTS) if (!p.achievements[a.id] && achStat(p, a.stat) >= a.goal) p.achievements[a.id] = 'ready';
}
export function claimAchievement(id) {
  const a = ACHIEVEMENTS.find(x => x.id === id);
  if (!a || profile.get().achievements[id] !== 'ready') return false;
  update(p => { p.achievements[id] = 'claimed'; p.bones += a.reward; p.stats.bonesTotal += a.reward; });
  return true;
}
export function pendingClaims() {
  const p = profile.get();
  return (p.daily?.missions || []).filter(m => !m.claimed && m.progress >= m.goal).length + Object.values(p.achievements).filter(v => v === 'ready').length
    + (eventClaimable() ? 1 : 0);
}

// ------------------------------------------------------------ eventos
export function eventState() {
  const ev = currentEvent();
  const wk = weekIndex();
  const st = profile.get().events[wk] || { best: 0, claimed: false };
  return { ev, wk, ...st };
}
export function eventClaimable() { const s = eventState(); return !s.claimed && s.best >= s.ev.goalWave; }
export function claimEvent() {
  const s = eventState();
  if (s.claimed || s.best < s.ev.goalWave) return false;
  update(p => { p.events[s.wk] = { best: s.best, claimed: true }; p.bones += s.ev.reward; p.stats.bonesTotal += s.ev.reward; });
  return true;
}

// ------------------------------------------------------------ fim de partida
export function applyRun(sum, postCoop = false) {
  const waveBonus = sum.waveCleared * 8;
  const coopBonus = sum.coop ? Math.round((sum.bones + waveBonus) * 0.25) : 0;
  const total = Math.round(sum.bones + waveBonus + coopBonus);
  const result = { collected: sum.bones, waveBonus, coopBonus, total, newBest: false, missions: [] };
  update(p => {
    const s = p.stats;
    p.bones += total;
    s.bonesTotal += total;
    s.runs++;
    s.kills += sum.kills;
    for (const [k, v] of Object.entries(sum.killsByType || {})) s.killsByType[k] = (s.killsByType[k] || 0) + v;
    if (sum.wave > s.bestWave) { s.bestWave = sum.wave; result.newBest = true; }
    s.bestWaveByMap[sum.mapId] = Math.max(s.bestWaveByMap[sum.mapId] || 0, sum.wave);
    s.bestScore = Math.max(s.bestScore, sum.score);
    s.bossKills += sum.bossKills; s.queenKills += sum.queenKills; s.bosses += sum.bosses;
    if (sum.coop) s.coopRuns++;
    s.revives += sum.revives; s.abilities += sum.abilities; s.dodges += sum.dodges; s.cards += sum.cards;
    s.minutes += sum.time / 60; s.evolutions += sum.evolutions; s.deaths++; s.dmgDealt += sum.dmgDealt || 0;
    s.dogRuns[sum.dogId] = (s.dogRuns[sum.dogId] || 0) + 1;
    if (!s.mapsSet.includes(sum.mapId)) s.mapsSet.push(sum.mapId);
    s.mapsPlayed = s.mapsSet.length;
    // missões
    if (p.daily) for (const m of p.daily.missions) {
      if (m.claimed) continue;
      let v = 0;
      if (m.stat === 'kills') v = sum.kills;
      else if (m.stat.startsWith('kill_')) v = (sum.killsByType || {})[m.stat.slice(5)] || 0;
      else if (m.stat === 'wave') v = sum.wave;
      else if (m.stat === 'bosses') v = sum.bosses;
      else if (m.stat === 'abilities') v = sum.abilities;
      else if (m.stat === 'bones') v = sum.bones;
      else if (m.stat === 'coopRuns') v = sum.coop ? 1 : 0;
      else if (m.stat === 'revives') v = sum.revives;
      else if (m.stat === 'minutes') v = sum.time / 60;
      else if (m.stat === 'dodges') v = sum.dodges;
      else if (m.stat === 'cards') v = sum.cards;
      const before = m.progress;
      m.progress = m.max ? Math.max(m.progress, v) : Math.min(m.goal, m.progress + v);
      m.progress = Math.min(m.goal, Math.round(m.progress * 10) / 10);
      if (before < m.goal && m.progress >= m.goal) result.missions.push(m.text);
    }
    // evento semanal
    if (sum.eventId && sum.eventId === currentEvent().id) {
      const wk = weekIndex();
      const st = p.events[wk] || { best: 0, claimed: false };
      st.best = Math.max(st.best, sum.wave);
      p.events[wk] = st;
    }
  });
  // ranking global (só registra; ignora falhas)
  const p = profile.get();
  if (!sum.coop || postCoop) fetch('/api/run', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile: p.id, name: p.name, wave: sum.wave, score: sum.score, map: sum.mapId, dog: sum.dogId, coop: !!sum.coop }) }).catch(() => {});
  return result;
}

// Loadout enviado para a simulação
export function loadout() {
  const p = profile.get();
  return {
    name: p.name || 'Cão', dogId: p.dog, weaponId: p.weapon, weaponLevel: p.weapons[p.weapon] || 1,
    skin: p.skinSel[p.dog] || 0, hat: p.hat, collar: p.collar, perm: { ...p.perms },
  };
}

export function setSetting(k, v) { update(p => { p.settings[k] = v; }); }
export function setName(n) { update(p => { p.name = String(n).slice(0, 14); }); }

export function dogStatus(id) {
  const p = profile.get();
  if (p.dogs.includes(id)) return 'owned';
  if (challengeDone(id)) return 'challenge';
  return 'locked';
}

export const ALL = { DOGS, WEAPONS, MAPS, RARITIES };
