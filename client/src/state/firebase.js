// Integração Firebase (Authentication + Cloud Firestore) para login e saves na nuvem.
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  onAuthStateChanged,
  signOut,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  deleteDoc,
} from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyBz9qPNzPDLhK17hEmCkGGQlYt42EF9JqA',
  authDomain: 'dog-wars-magno.firebaseapp.com',
  projectId: 'dog-wars-magno',
  storageBucket: 'dog-wars-magno.firebasestorage.app',
  messagingSenderId: '1020519070871',
  appId: '1:1020519070871:web:9aeaa60b0a9d230a333dd2',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
auth.languageCode = 'pt-BR';
export const db = getFirestore(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let resolveInitialAuth;
export const authReady = new Promise(resolve => {
  resolveInitialAuth = resolve;
});

const authListeners = new Set();
onAuthStateChanged(auth, user => {
  if (resolveInitialAuth) {
    resolveInitialAuth(user);
    resolveInitialAuth = null;
  }
  for (const fn of authListeners) {
    try { fn(user); } catch (e) { console.error('[auth]', e); }
  }
});

export function onAuthChange(fn) {
  authListeners.add(fn);
  return () => authListeners.delete(fn);
}

export const ADMIN_EMAILS = ['magnothefilho@gmail.com'];
export function isAdminEmail(email) {
  return ADMIN_EMAILS.includes(String(email || '').trim().toLowerCase());
}

export function userToAccount(user) {
  if (!user) return null;
  const provider = user.providerData?.[0]?.providerId || 'password';
  const username = user.displayName || user.email || 'Jogador';
  return {
    uid: user.uid,
    email: user.email || null,
    username,
    photoURL: user.photoURL || null,
    provider,
    admin: isAdminEmail(user.email),
  };
}

export function firebaseAuthError(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Digite um e-mail válido.';
    case 'auth/user-disabled':
      return 'Esta conta foi desativada.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'E-mail ou senha incorretos.';
    case 'auth/email-already-in-use':
      return 'Este e-mail já possui conta. Clique em "Já tem conta? Entrar".';
    case 'auth/weak-password':
      return 'A senha precisa ter pelo menos 6 caracteres.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Login com Google cancelado.';
    case 'auth/popup-blocked':
      return 'O navegador bloqueou a janela do Google. Permita pop-ups para este site.';
    case 'auth/unauthorized-domain':
      return 'Este domínio ainda não está autorizado no Firebase Auth.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Aguarde um minuto e tente novamente.';
    case 'auth/network-request-failed':
      return 'Sem conexão com a internet.';
    default:
      return err?.message || 'Erro ao autenticar.';
  }
}

export async function signInGoogle() {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signUpEmail(email, password, displayName) {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  if (displayName) {
    try { await updateProfile(cred.user, { displayName: String(displayName).slice(0, 30) }); } catch { /* ignora */ }
  }
  return cred.user;
}

export async function signInEmail(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user;
}

export async function resetPasswordEmail(email) {
  await sendPasswordResetEmail(auth, email);
}

export async function signOutFirebase() {
  await signOut(auth);
}

// ------------------------------------------------------------ Cloud Firestore (saves + ranking)
function sanitizeProfileData(raw) {
  const { account, ...rest } = raw || {};
  return JSON.parse(JSON.stringify(rest));
}

export async function loadCloudSave(uid) {
  const snap = await getDoc(doc(db, 'saves', uid));
  if (!snap.exists()) return null;
  const d = snap.data();
  return {
    data: d.data || null,
    updatedAt: Number(d.updatedAt) || 0,
    displayName: d.displayName || '',
  };
}

export async function writeCloudSave(user, profileObj) {
  if (!user || !user.uid) throw new Error('Não autenticado');
  const clean = sanitizeProfileData(profileObj);
  const updatedAt = Math.max(1, Math.floor(Number(clean.updatedAt) || Date.now()));
  clean.updatedAt = updatedAt;
  const rawName = String(clean.name || user.displayName || user.email?.split('@')[0] || 'Salsicha').trim();
  const displayName = rawName.slice(0, 30) || 'Salsicha';
  const payload = {
    uid: user.uid,
    email: user.email ? String(user.email).slice(0, 254) : null,
    displayName,
    updatedAt,
    data: clean,
  };
  await setDoc(doc(db, 'saves', user.uid), payload);
  return updatedAt;
}

export async function submitCloudLeaderboardRun(entry) {
  const user = auth.currentUser;
  if (!user) return false;
  const wave = Math.max(0, Math.min(100000, entry.wave | 0));
  const score = Math.max(0, Math.min(2000000000, entry.score | 0));
  const ref = doc(db, 'leaderboard', user.uid);
  const prevSnap = await getDoc(ref);
  if (prevSnap.exists()) {
    const prev = prevSnap.data();
    const better = wave > (prev.wave | 0) || (wave === (prev.wave | 0) && score > (prev.score | 0));
    if (!better) return false;
  }
  const name = String(entry.name || user.displayName || user.email?.split('@')[0] || 'Cão').trim().slice(0, 20) || 'Cão';
  const map = String(entry.map || 'park').slice(0, 40) || 'park';
  const dog = String(entry.dog || 'dachshund').slice(0, 40) || 'dachshund';
  await setDoc(ref, {
    uid: user.uid,
    name,
    wave,
    score,
    map,
    dog,
    coop: Boolean(entry.coop),
    updatedAt: Date.now(),
  });
  return true;
}

export async function fetchCloudLeaderboard(mapFilter) {
  const col = collection(db, 'leaderboard');
  const q = mapFilter
    ? query(col, where('map', '==', mapFilter), orderBy('wave', 'desc'), orderBy('score', 'desc'), limit(20))
    : query(col, orderBy('wave', 'desc'), orderBy('score', 'desc'), limit(20));
  const snap = await getDocs(q);
  return snap.docs.map(d => d.data());
}

// ------------------------------------------------------------ Desafio Diário (ranking do dia)
// um documento por jogador por dia: daily/{dia}_{uid} (guarda só a melhor partida do dia)
export function cloudUserId() { return auth.currentUser ? auth.currentUser.uid : null; }

export async function submitDailyRun(entry) {
  const user = auth.currentUser;
  if (!user) return false;
  const day = String(entry.day).slice(0, 10);
  const ref = doc(db, 'daily', `${day}_${user.uid}`);
  const wave = Math.max(0, Math.min(100000, entry.wave | 0));
  const score = Math.max(0, Math.min(2000000000, entry.score | 0));
  const prev = await getDoc(ref);
  if (prev.exists()) {
    const p = prev.data();
    if (!(wave > (p.wave | 0) || (wave === (p.wave | 0) && score > (p.score | 0)))) return false;
  }
  await setDoc(ref, { uid: user.uid, day, name: String(entry.name || 'Cão').slice(0, 20) || 'Cão', wave, score, dog: String(entry.dog || 'dachshund').slice(0, 40), updatedAt: Date.now() });
  return true;
}

export async function fetchDailyRanking(day) {
  const snap = await getDocs(query(collection(db, 'daily'), where('day', '==', String(day).slice(0, 10)), limit(200)));
  return snap.docs.map(d => d.data()).sort((a, b) => b.wave - a.wave || b.score - a.score).slice(0, 30);
}

// ------------------------------------------------------------ Matilhas (clãs)
// clans/{código}: { id, name, tag, owner, createdAt }   clanMembers/{uid}: { uid, clanId, name, bestWave, score, updatedAt }
const CLAN_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export async function createClan(name, tag) {
  const user = auth.currentUser;
  if (!user) throw new Error('Faça login para criar uma matilha.');
  name = String(name || '').trim().slice(0, 20); tag = String(tag || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  if (name.length < 3) throw new Error('O nome precisa de pelo menos 3 letras.');
  if (tag.length < 2) throw new Error('A sigla precisa de 2 a 4 letras/números.');
  let id = '';
  for (let tries = 0; tries < 5; tries++) {
    id = Array.from({ length: 6 }, () => CLAN_CHARS[Math.floor(Math.random() * CLAN_CHARS.length)]).join('');
    if (!(await getDoc(doc(db, 'clans', id))).exists()) break;
  }
  await setDoc(doc(db, 'clans', id), { id, name, tag, owner: user.uid, createdAt: Date.now() });
  return { id, name, tag };
}

export async function getClan(id) {
  const snap = await getDoc(doc(db, 'clans', String(id || '').toUpperCase().slice(0, 6)));
  return snap.exists() ? snap.data() : null;
}

export async function setClanMember(clanId, stats) {
  const user = auth.currentUser;
  if (!user) throw new Error('Faça login para entrar em uma matilha.');
  await setDoc(doc(db, 'clanMembers', user.uid), {
    uid: user.uid, clanId: String(clanId).slice(0, 6), name: String(stats.name || 'Cão').slice(0, 20) || 'Cão',
    bestWave: Math.max(0, Math.min(100000, stats.bestWave | 0)), score: Math.max(0, Math.min(2000000000, stats.score | 0)), updatedAt: Date.now(),
  });
}

export async function leaveClanCloud() {
  const user = auth.currentUser;
  if (!user) return;
  await deleteDoc(doc(db, 'clanMembers', user.uid));
}

export async function fetchClanMembers(clanId) {
  const snap = await getDocs(query(collection(db, 'clanMembers'), where('clanId', '==', String(clanId).slice(0, 6)), limit(50)));
  return snap.docs.map(d => d.data()).sort((a, b) => b.score - a.score);
}

// ranking das matilhas: soma da pontuação dos membros
export async function fetchClanRanking() {
  const snap = await getDocs(query(collection(db, 'clanMembers'), limit(1000)));
  const by = new Map();
  for (const d of snap.docs) {
    const m = d.data();
    const c = by.get(m.clanId) || { clanId: m.clanId, members: 0, score: 0, bestWave: 0 };
    c.members++; c.score += m.score | 0; c.bestWave = Math.max(c.bestWave, m.bestWave | 0);
    by.set(m.clanId, c);
  }
  const top = [...by.values()].sort((a, b) => b.score - a.score).slice(0, 15);
  await Promise.all(top.map(async c => { const cl = await getClan(c.clanId); c.name = cl ? cl.name : '?'; c.tag = cl ? cl.tag : '?'; }));
  return top;
}
