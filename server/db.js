// Banco de dados (SQLite nativo do Node) para perfis de jogadores e ranking.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

const dir = path.resolve(process.cwd(), 'data');
fs.mkdirSync(dir, { recursive: true });
const db = new DatabaseSync(path.join(dir, 'dogwars.sqlite'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY, name TEXT, data TEXT NOT NULL, updated INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, profile TEXT, name TEXT, wave INTEGER, score INTEGER,
    map TEXT, dog TEXT, coop INTEGER, at INTEGER
  );
  CREATE INDEX IF NOT EXISTS runs_wave ON runs (wave DESC, score DESC);
  CREATE TABLE IF NOT EXISTS accounts (
    username TEXT PRIMARY KEY, display TEXT, salt TEXT, hash TEXT, profile TEXT, token TEXT, created INTEGER
  );
`);
const qAcc = db.prepare('SELECT * FROM accounts WHERE username = ?');
const qAccByProfile = db.prepare('SELECT token FROM accounts WHERE profile = ?');
const qAccIns = db.prepare('INSERT INTO accounts (username, display, salt, hash, profile, token, created) VALUES (?, ?, ?, ?, ?, ?, ?)');

const qGet = db.prepare('SELECT data, updated FROM profiles WHERE id = ?');
const qPut = db.prepare(`INSERT INTO profiles (id, name, data, updated) VALUES (?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET name = excluded.name, data = excluded.data, updated = excluded.updated`);
const qRun = db.prepare('INSERT INTO runs (profile, name, wave, score, map, dog, coop, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
const qTop = db.prepare(`SELECT name, MAX(wave) AS wave, MAX(score) AS score, map, dog, coop FROM runs
  GROUP BY profile ORDER BY wave DESC, score DESC LIMIT 20`);
const qTopMap = db.prepare(`SELECT name, MAX(wave) AS wave, MAX(score) AS score, map, dog, coop FROM runs WHERE map = ?
  GROUP BY profile ORDER BY wave DESC, score DESC LIMIT 20`);

export const ID_RE = /^[a-zA-Z0-9-]{8,64}$/;

export function getProfile(id) {
  const row = qGet.get(id);
  if (!row) return null;
  try { return { data: JSON.parse(row.data), updated: row.updated }; } catch { return null; }
}

export function saveProfile(id, data) {
  const name = String(data?.name || '').slice(0, 20);
  const updated = Number(data?.updatedAt) || Date.now();
  qPut.run(id, name, JSON.stringify(data), updated);
  return updated;
}

export function recordRun(r) {
  qRun.run(String(r.profile || ''), String(r.name || 'Cão').slice(0, 20), r.wave | 0, r.score | 0, String(r.map || ''), String(r.dog || ''), r.coop ? 1 : 0, Date.now());
}

export function leaderboard(map) {
  return map ? qTopMap.all(map) : qTop.all();
}

// ------------------------------------------------------------ contas (usuário + senha)
export const USER_RE = /^[a-zA-Z0-9_.-]{3,20}$/;
const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');

export function registerAccount(username, password, profileId) {
  const key = username.toLowerCase();
  if (qAcc.get(key)) return { error: 'Esse nome de usuário já existe.' };
  const salt = crypto.randomBytes(16).toString('hex');
  const token = crypto.randomBytes(24).toString('hex');
  qAccIns.run(key, username, salt, hashPw(password, salt), profileId, token, Date.now());
  return { username, token, profileId };
}

export function loginAccount(username, password) {
  const a = qAcc.get(String(username).toLowerCase());
  if (!a) return { error: 'Usuário ou senha incorretos.' };
  const h = hashPw(password, a.salt);
  if (!crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(a.hash, 'hex'))) return { error: 'Usuário ou senha incorretos.' };
  return { username: a.display, token: a.token, profileId: a.profile };
}

// perfil ligado a uma conta só aceita gravação com o token da conta
export function profileToken(id) { const r = qAccByProfile.get(id); return r ? r.token : null; }
