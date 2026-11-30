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
