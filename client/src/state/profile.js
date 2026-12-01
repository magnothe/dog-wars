// Perfil do jogador: progresso, economia (ossinhos), missões, conquistas e configurações.
// Salvo no navegador (localStorage) e sincronizado com o Firebase (Auth + Cloud Firestore).
import { createStore } from './store.js';
import {
  auth,
  authReady,
  userToAccount,
  isAdminEmail,
  firebaseAuthError,
  signInGoogle,
  signUpEmail,
  signInEmail,
  resetPasswordEmail,
  signOutFirebase,
  loadCloudSave,
  writeCloudSave,
  submitCloudLeaderboardRun,
  fetchCloudLeaderboard,
} from './firebase.js';
import { DOG_MAP, DOGS, DOG_CHALLENGES } from '../../../shared/data/dogs.js';
import { WEAPON_MAP, WEAPONS, weaponUpgradeCost, WEAPON_MAX_LEVEL } from '../../../shared/data/weapons.js';
import { PERMS, PERM_MAP, permCost, HATS, HAT_MAP, CHESTS, DUPLICATE_REFUND, MISSION_POOL, ACHIEVEMENTS, currentEvent, weekIndex, dayKey } from '../../../shared/data/meta.js';
import { MAP_MAP, MAPS } from '../../../shared/data/maps.js';
import { DANCES, DANCE_MAP, DEFAULT_DANCES } from '../../../shared/data/dances.js';
import { SEASON_LEVELS, SEASON_XP_PER_LEVEL, SEASON_REWARDS, seasonId, runXp, masteryLevel, MASTERY_XP } from '../../../shared/data/progression.js';
import { submitDailyRun, setClanMember, cloudUserId } from './firebase.js';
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
    perms: {}, hats: ['none'], hat: 'none', collar: '#e03030', maps: ['park'], dances: [...DEFAULT_DANCES],
    stats: { kills: 0, killsByType: {}, runs: 0, bestWave: 0, bestWaveByMap: {}, bestScore: 0, bossKills: 0, queenKills: 0, bosses: 0,
      coopRuns: 0, revives: 0, abilities: 0, dodges: 0, minutes: 0, bonesTotal: 0, missionsDone: 0, evolutions: 0, mapsPlayed: 0,
      mapsSet: [], deaths: 0, cards: 0, dmgDealt: 0, dogRuns: {} },
    achievements: {}, daily: null, events: {},
    settings: { master: 0.8, music: 0.5, sfx: 0.8, fireMode: isTouch ? 'smart' : 'manual', autoAim: false, touchControls: 'auto', shake: true, lights: true, showNames: true },
  };
}

export const profile = createStore(load());
let syncTimer = null;
let serverOk = true;
let lastCloudSave = 0;
export const cloudState = createStore({ last: 0, ok: null, err: null, accounts: true, saving: false });

function defaultNameForUser(user) {
  const base = user?.displayName?.split(/\s+/)[0] || user?.email?.split('@')[0] || 'Salsicha';
  return String(base).slice(0, 14) || 'Salsicha';
}

export function isAdmin(p = profile.get()) {
  return !!(p?.account && (p.account.admin || isAdminEmail(p.account.email)));
}

function applyAdminUnlockToObj(p) {
  p.bones = Math.max(p.bones || 0, 999999);
  p.dogs = DOGS.map(d => d.id);
  p.skins = Object.fromEntries(DOGS.map(d => [d.id, d.skins.map((_, i) => i)]));
  p.weapons = Object.fromEntries(WEAPONS.map(w => [w.id, WEAPON_MAX_LEVEL]));
  p.perms = Object.fromEntries(PERMS.map(pm => [pm.id, pm.max]));
  p.hats = HATS.map(h => h.id);
  p.dances = DANCES.map(d => d.id);
  p.maps = MAPS.map(m => m.id);
  p.achievements = { ...Object.fromEntries(ACHIEVEMENTS.map(a => [a.id, 'claimed'])), ...(p.achievements || {}) };
  p.adminUnlocked = true;
}

export function adminUnlockAll() {
  if (!isAdmin()) return false;
  update(p => { applyAdminUnlockToObj(p); });
  saveNow();
  return true;
}

export function adminGiveBones(amount = 100000) {
  if (!isAdmin()) return false;
  update(p => { p.bones = Math.max(0, (p.bones || 0) + amount); p.stats.bonesTotal += Math.max(0, amount); });
  return true;
}

export function adminCompleteMissions() {
  if (!isAdmin()) return false;
  ensureDaily();
  update(p => {
    if (p.daily?.missions) {
      for (const m of p.daily.missions) m.progress = m.goal;
    }
  });
  return true;
}

export function adminResetTestMode() {
  if (!isAdmin()) return false;
  update(p => {
    const f = freshProfile();
    p.bones = 300;
    p.dogs = ['dachshund']; p.dog = 'dachshund'; p.skins = { dachshund: [0] }; p.skinSel = {};
    p.weapons = { sausage_launcher: 1, pistol: 1 }; p.weapon = 'sausage_launcher';
    p.perms = {}; p.hats = ['none']; p.hat = 'none'; p.maps = ['park']; p.dances = [...DEFAULT_DANCES];
    p.daily = f.daily;
    p.adminUnlocked = true; // mantém flag para não auto-sobrescrever até clicar em Desbloquear Tudo
  });
  saveNow();
  return true;
}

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
  syncTimer = setTimeout(() => pushServer(p), 1000);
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
  const user = auth.currentUser;
  if (!user) return false;
  cloudState.set({ saving: true, err: null });
  try {
    const savedAt = await writeCloudSave(user, p);
    serverOk = true;
    lastCloudSave = savedAt || Date.now();
    cloudState.set({ last: lastCloudSave, ok: true, err: null, saving: false });
    return true;
  } catch (e) {
    console.warn('[cloud] erro ao salvar no Firestore:', e);
    cloudState.set({ last: lastCloudSave, ok: false, err: 'Falha ao salvar na nuvem.', saving: false });
    return false;
  }
}

// Restaura sessão Firebase Auth e sincroniza save do Firestore
export async function syncFromServer() {
  const user = await authReady;
  const p = profile.get();
  if (!user) {
    if (p.account) {
      const m = { ...p, account: null };
      try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* */ }
      profile.set(m);
    }
    return 'local';
  }
  const acc = userToAccount(user);
  try {
    const cloud = await loadCloudSave(user.uid);
    if (cloud && cloud.data) {
      const sameUser = p.account?.uid === user.uid;
      if (!sameUser || cloud.updatedAt >= (p.updatedAt || 0)) {
        const m = migrate(cloud.data);
        m.id = user.uid;
        if (!m.name) m.name = defaultNameForUser(user);
        m.account = acc;
        const needGrant = acc.admin && !m.adminUnlocked;
        if (needGrant) { applyAdminUnlockToObj(m); m.updatedAt = Date.now(); }
        try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* */ }
        profile.set(m);
        if (needGrant) await pushServer(m);
        lastCloudSave = cloud.updatedAt || Date.now();
        cloudState.set({ last: lastCloudSave, ok: true, err: null, saving: false });
        return 'server';
      }
    }
    const m = { ...p, id: user.uid, account: acc, name: p.name || defaultNameForUser(user) };
    if (acc.admin && !m.adminUnlocked) { applyAdminUnlockToObj(m); m.updatedAt = Date.now(); }
    try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* */ }
    profile.set(m);
    await pushServer(m);
    return 'local';
  } catch (e) {
    console.warn('[cloud] falha ao sincronizar save inicial:', e);
    const m = { ...p, account: acc };
    profile.set(m);
    cloudState.set({ ok: false, err: 'Modo offline — progresso salvo neste navegador.' });
    return 'offline';
  }
}
export const serverAvailable = () => serverOk;

// ------------------------------------------------------------ conta / save na nuvem (Firebase Auth + Firestore)
export async function checkAccounts() {
  cloudState.set({ accounts: true });
  return true;
}

async function finalizeSignIn(user, mode = 'login') {
  const acc = userToAccount(user);
  const local = profile.get();
  let cloud = null;
  try {
    cloud = await loadCloudSave(user.uid);
  } catch (e) {
    console.warn('[cloud] erro ao ler save existente:', e);
  }

  const cloudHasProg = !!(cloud?.data && hasProgress(cloud.data));
  const localHasProg = hasProgress(local);
  const useCloud = !!(
    cloud?.data && (
      mode === 'login'
        ? (cloudHasProg || !localHasProg)
        : (cloudHasProg && (!localHasProg || (cloud.data.stats?.bestWave || 0) > (local.stats?.bestWave || 0) || (cloud.data.stats?.bonesTotal || 0) > (local.stats?.bonesTotal || 0)))
    )
  );

  if (useCloud) {
    const m = migrate(cloud.data);
    m.id = user.uid;
    if (!m.name) m.name = defaultNameForUser(user);
    m.account = acc;
    const needGrant = acc.admin && !m.adminUnlocked;
    if (needGrant) { applyAdminUnlockToObj(m); m.updatedAt = Date.now(); }
    try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* */ }
    profile.set(m);
    if (needGrant) await pushServer(m);
    lastCloudSave = cloud.updatedAt || Date.now();
    cloudState.set({ last: lastCloudSave, ok: true, err: null, saving: false });
    return { ok: true, username: acc.username, email: acc.email, loadedCloud: true };
  }

  const m = migrate(local);
  m.id = user.uid;
  if (!m.name) m.name = defaultNameForUser(user);
  m.account = acc;
  if (acc.admin && !m.adminUnlocked) applyAdminUnlockToObj(m);
  m.updatedAt = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* */ }
  profile.set(m);
  await pushServer(m);
  return { ok: true, username: acc.username, email: acc.email, loadedCloud: false };
}

// Cria conta com E-mail + Senha e salva o progresso atual no Firestore.
export async function registerAccount(email, password) {
  try {
    const p = profile.get();
    const user = await signUpEmail(String(email || '').trim(), password, p.name || '');
    return await finalizeSignIn(user, 'register');
  } catch (e) {
    return { error: firebaseAuthError(e) };
  }
}

// Entra com E-mail + Senha e carrega o progresso salvo no Firestore.
export async function loginAccount(email, password) {
  try {
    const user = await signInEmail(String(email || '').trim(), password);
    return await finalizeSignIn(user, 'login');
  } catch (e) {
    return { error: firebaseAuthError(e) };
  }
}

// Login / cadastro com 1 clique usando conta Google.
export async function loginWithGoogle(mode = 'login') {
  try {
    const user = await signInGoogle();
    return await finalizeSignIn(user, mode);
  } catch (e) {
    return { error: firebaseAuthError(e) };
  }
}

// Envia link de redefinição de senha por e-mail.
export async function resetPassword(email) {
  const clean = String(email || '').trim();
  if (!clean || !clean.includes('@')) return { error: 'Digite seu e-mail acima para recuperar a senha.' };
  try {
    await resetPasswordEmail(clean);
    return { ok: true };
  } catch (e) {
    return { error: firebaseAuthError(e) };
  }
}

export async function logout() {
  clearTimeout(syncTimer);
  try { await signOutFirebase(); } catch { /* */ }
  const f = freshProfile();
  try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* */ }
  cloudState.set({ last: 0, ok: null, err: null, saving: false });
  profile.set(f);
}

export function newGame(name) {
  clearTimeout(syncTimer);
  if (auth.currentUser) signOutFirebase().catch(() => {});
  const f = freshProfile();
  f.name = String(name || 'Salsicha').slice(0, 14);
  f.updatedAt = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* */ }
  cloudState.set({ last: 0, ok: null, err: null, saving: false });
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
  const user = auth.currentUser;
  m.id = user ? user.uid : m.id;
  m.account = user ? userToAccount(user) : null;
  m.updatedAt = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* */ }
  profile.set(m);
  clearTimeout(syncTimer);
  if (user) syncTimer = setTimeout(() => pushServer(m), 400);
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

// danças: perfis antigos não têm a lista -> começam com as grátis
export function ownedDances(p = profile.get()) {
  const own = new Set([...DEFAULT_DANCES, ...(p.dances || [])]);
  return DANCES.filter(d => own.has(d.id) || !d.price).map(d => d.id);
}

export function buyDance(id) {
  const d = DANCE_MAP[id];
  if (!d || ownedDances().includes(id)) return false;
  if (profile.get().bones < d.price) return false;
  update(p => { p.bones -= d.price; p.dances = [...ownedDances(p), id]; });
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
  if (stat.startsWith('kbt:')) { const k = stat.slice(4); return Math.max((p.stats.killsByType || {})[k] || 0, (p.stats.bossDefeated || {})[k] || 0); }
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
  update(p => { p.achievements[id] = 'claimed'; p.bones += a.reward; p.stats.bonesTotal += a.reward; grantItem(p, a.item); });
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

// ------------------------------------------------------------ progressão (passe, maestria, matilha, diário)
// tudo num campo só (o save na nuvem tem limite de campos de nível superior)
export function getProg(p = profile.get()) {
  const g = p.prog || {};
  const sid = seasonId();
  const season = g.season && g.season.id === sid ? g.season : { id: sid, xp: 0, claimed: [] };
  return { season, mastery: g.mastery || {}, clan: g.clan || null, daily: g.daily || null, goldOn: g.goldOn || {} };
}
function setProg(p, fn) { const g = getProg(p); fn(g); p.prog = g; }

function grantItem(p, item) {
  if (!item) return;
  if (item.hat && !p.hats.includes(item.hat)) p.hats.push(item.hat);
  if (item.dance) p.dances = [...new Set([...(p.dances || DEFAULT_DANCES), item.dance])];
  if (item.bones) { p.bones += item.bones; p.stats.bonesTotal += item.bones; }
}

export function seasonLevel(p = profile.get()) { return Math.min(SEASON_LEVELS, Math.floor(getProg(p).season.xp / SEASON_XP_PER_LEVEL)); }
export function claimSeasonReward(lv) {
  const p0 = profile.get();
  const g = getProg(p0);
  if (lv < 1 || lv > SEASON_LEVELS || lv > seasonLevel(p0) || g.season.claimed.includes(lv)) return false;
  update(p => setProg(p, gg => { gg.season.claimed = [...gg.season.claimed, lv]; grantItem(p, SEASON_REWARDS[lv - 1]); }));
  return true;
}

export function masteryOf(dogId, p = profile.get()) { const xp = getProg(p).mastery[dogId] || 0; return { xp, lv: masteryLevel(xp), next: MASTERY_XP[masteryLevel(xp)] ?? null }; }
export function toggleGoldSkin(dogId) { update(p => setProg(p, g => { g.goldOn = { ...g.goldOn, [dogId]: !g.goldOn[dogId] }; })); }

export function setClanLocal(clan) { update(p => setProg(p, g => { g.clan = clan ? { id: clan.id, name: clan.name, tag: clan.tag } : null; })); }

// ------------------------------------------------------------ fim de partida
export function applyRun(sum, postCoop = false) {
  const waveBonus = sum.waveCleared * 8;
  const coopBonus = sum.coop ? Math.round((sum.bones + waveBonus) * 0.25) : 0;
  const victoryBonus = sum.won ? 300 : 0;
  const total = Math.round(sum.bones + waveBonus + coopBonus + victoryBonus);
  const result = { collected: sum.bones, waveBonus, coopBonus, victoryBonus, total, newBest: false, missions: [], xp: runXp(sum), seasonUp: 0, masteryUp: 0 };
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
    s.minutes += sum.time / 60; s.evolutions += sum.evolutions; if (!sum.won) s.deaths++; s.dmgDealt += sum.dmgDealt || 0;
    s.dogRuns[sum.dogId] = (s.dogRuns[sum.dogId] || 0) + 1;
    s.bossDefeated = s.bossDefeated || {}; for (const [k, v] of Object.entries(sum.bossTypes || {})) s.bossDefeated[k] = (s.bossDefeated[k] || 0) + v;
    s.spins = (s.spins || 0) + (sum.spins || 0); s.jackpots = (s.jackpots || 0) + (sum.jackpots || 0); s.spinBosses = (s.spinBosses || 0) + (sum.spinBosses || 0);
    if (sum.won && sum.mode === 'bossrush') s.bossrushWins = (s.bossrushWins || 0) + 1;
    if (sum.won && sum.mode === 'defense') s.defenseWins = (s.defenseWins || 0) + 1;
    if (sum.won && (!sum.mode || sum.mode === 'classic')) s.classicWins = (s.classicWins || 0) + 1;
    if (sum.mode === 'daily') s.dailyRuns = (s.dailyRuns || 0) + 1;
    // passe de temporada e maestria
    setProg(p, g => {
      const before = Math.floor(g.season.xp / SEASON_XP_PER_LEVEL);
      g.season.xp += result.xp;
      result.seasonUp = Math.min(SEASON_LEVELS, Math.floor(g.season.xp / SEASON_XP_PER_LEVEL)) - Math.min(SEASON_LEVELS, before);
      if (!sum.king) {
        const lv0 = masteryLevel(g.mastery[sum.dogId] || 0);
        g.mastery = { ...g.mastery, [sum.dogId]: (g.mastery[sum.dogId] || 0) + result.xp };
        const lv1 = masteryLevel(g.mastery[sum.dogId]);
        result.masteryUp = lv1 - lv0;
        if (lv0 < 5 && lv1 >= 5) { p.bones += 500; s.bonesTotal += 500; }
      }
      if (sum.daily && (!g.daily || g.daily.day !== sum.daily || sum.wave > g.daily.wave || (sum.wave === g.daily.wave && sum.score > g.daily.score))) g.daily = { day: sum.daily, wave: sum.wave, score: sum.score };
    });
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
  // ranking global no Firestore (só registra; ignora falhas)
  const p = profile.get();
  if (!sum.coop || postCoop) {
    submitCloudLeaderboardRun({
      name: p.name,
      wave: sum.wave,
      score: sum.score,
      map: sum.mapId,
      dog: sum.dogId,
      coop: !!sum.coop,
    }).catch(() => {});
  }
  if (sum.daily && cloudUserId()) submitDailyRun({ day: sum.daily, wave: sum.wave, score: sum.score, name: profile.get().name, dog: sum.dogId }).catch(e => console.warn('[diário]', e));
  const clan = getProg().clan;
  if (clan && cloudUserId()) { const st = profile.get().stats; setClanMember(clan.id, { name: profile.get().name, bestWave: st.bestWave, score: st.bestScore }).catch(e => console.warn('[matilha]', e)); }
  return result;
}

export async function fetchLeaderboard(mapFilter) {
  try {
    return await fetchCloudLeaderboard(mapFilter);
  } catch (e) {
    console.warn('[cloud] falha ao buscar ranking:', e);
    try {
      const url = mapFilter ? `/api/leaderboard?map=${encodeURIComponent(mapFilter)}` : '/api/leaderboard';
      const r = await fetch(url);
      if (r.ok && (r.headers.get('content-type') || '').includes('application/json')) {
        const j = await r.json();
        return j.rows || [];
      }
    } catch { /* */ }
    return [];
  }
}

// Loadout enviado para a simulação
export function loadout() {
  const p = profile.get();
  return {
    name: p.name || 'Cão', dogId: p.dog, weaponId: p.weapon, weaponLevel: p.weapons[p.weapon] || 1,
    skin: p.skinSel[p.dog] || 0, hat: p.hat, collar: p.collar, perm: { ...p.perms },
    mastery: masteryLevel(getProg(p).mastery[p.dog] || 0), gold: !!(getProg(p).goldOn || {})[p.dog] && masteryLevel(getProg(p).mastery[p.dog] || 0) >= 10,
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
