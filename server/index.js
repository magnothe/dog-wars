// Servidor do DOG WARS: arquivos do jogo, API de progresso e multiplayer em tempo real (WebSocket).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { getProfile, saveProfile, recordRun, leaderboard, ID_RE, USER_RE, registerAccount, loginAccount, profileToken } from './db.js';
import { handleMessage, handleClose, newClientId, roomStats } from './rooms.js';
import { Plaza } from '../shared/net/plaza.js';

// praças online (lobby global): enche uma e abre a próxima
const plazas = [];
function plazaFor(client) {
  if (client.plaza) return client.plaza;
  let pz = plazas.find(p => p.size < p.max);
  if (!pz) { pz = new Plaza(); plazas.push(pz); }
  return pz;
}

// Nunca derruba o servidor inteiro por causa de um erro: só registra no log (Render > Logs).
process.on('uncaughtException', e => console.error('[servidor] erro não tratado', e));
process.on('unhandledRejection', e => console.error('[servidor] promessa rejeitada', e));
// a cada 10 min registra memória e salas, para ver no log se o servidor está perto do limite (512 MB no grátis)
setInterval(() => {
  const m = process.memoryUsage();
  console.log(`[status] memória ${Math.round(m.rss / 1048576)} MB, heap ${Math.round(m.heapUsed / 1048576)} MB, salas ${JSON.stringify(roomStats())}`);
}, 10 * 60 * 1000).unref();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DEV = process.argv.includes('--dev');
const PORT = Number(process.env.PORT) || 3000;
const DIST = path.join(ROOT, 'client', 'dist');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function readBody(req, limit = 512 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

async function api(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean); // ['api', ...]
  try {
    if (parts[1] === 'health') res.setHeader('Access-Control-Allow-Origin', '*');
    if (parts[1] === 'health') return json(res, 200, { ok: true, ws: true, accounts: true, ...roomStats(), online: plazas.reduce((n, p) => n + p.size, 0) });
    if (parts[1] === 'account' && req.method === 'POST') {
      const b = await readBody(req);
      const user = String(b.username || '').trim(), pw = String(b.password || '');
      if (!USER_RE.test(user)) return json(res, 400, { error: 'Usuário inválido (3 a 20 letras, números, _ . -).' });
      if (pw.length < 4 || pw.length > 100) return json(res, 400, { error: 'A senha precisa ter pelo menos 4 caracteres.' });
      if (parts[2] === 'register') {
        if (!b.data || !ID_RE.test(String(b.data.id || ''))) return json(res, 400, { error: 'Perfil inválido.' });
        if (profileToken(b.data.id)) return json(res, 409, { error: 'Este progresso já está ligado a outra conta.' });
        const r = registerAccount(user, pw, b.data.id);
        if (r.error) return json(res, 409, r);
        saveProfile(b.data.id, { ...b.data, account: null });
        return json(res, 200, { ok: true, ...r });
      }
      if (parts[2] === 'login') {
        const r = loginAccount(user, pw);
        if (r.error) return json(res, 401, r);
        const p = getProfile(r.profileId);
        return json(res, 200, { ok: true, ...r, data: p ? p.data : null, updated: p ? p.updated : 0 });
      }
    }
    if (parts[1] === 'profile' && parts[2]) {
      const id = parts[2];
      if (!ID_RE.test(id)) return json(res, 400, { error: 'id inválido' });
      if (req.method === 'GET') {
        const p = getProfile(id);
        return p ? json(res, 200, p) : json(res, 404, { error: 'não encontrado' });
      }
      if (req.method === 'PUT') {
        const tok = profileToken(id);
        if (tok && req.headers['x-dw-token'] !== tok) return json(res, 403, { error: 'Progresso protegido por conta. Faça login.' });
        const body = await readBody(req);
        if (!body || typeof body.data !== 'object') return json(res, 400, { error: 'dados inválidos' });
        const updated = saveProfile(id, { ...body.data, account: null });
        return json(res, 200, { ok: true, updated });
      }
    }
    if (parts[1] === 'run' && req.method === 'POST') {
      const b = await readBody(req, 16 * 1024);
      if (!ID_RE.test(String(b.profile || ''))) return json(res, 400, { error: 'perfil inválido' });
      recordRun(b);
      return json(res, 200, { ok: true });
    }
    if (parts[1] === 'leaderboard') return json(res, 200, { rows: leaderboard(url.searchParams.get('map')) });
    return json(res, 404, { error: 'rota desconhecida' });
  } catch (e) {
    return json(res, 400, { error: String(e.message || e) });
  }
}

function serveStatic(req, res, url) {
  let file = path.normalize(path.join(DIST, decodeURIComponent(url.pathname)));
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
  if (!fs.existsSync(file)) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Build do cliente não encontrado. Rode "npm run build" (ou "npm run dev" para desenvolvimento).');
  }
  const ext = path.extname(file);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable' });
  fs.createReadStream(file).pipe(res);
}

let vite = null;
if (DEV) {
  const { createServer } = await import('vite');
  vite = await createServer({ configFile: path.join(ROOT, 'vite.config.js'), server: { middlewareMode: true, hmr: { port: 24679 } }, appType: 'spa' });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) return api(req, res, url);
  if (vite) return vite.middlewares(req, res);
  return serveStatic(req, res, url);
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/ws') return; // outros upgrades (ex.: HMR) seguem seu caminho
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
});

wss.on('connection', ws => {
  const client = { id: newClientId(), ws, room: null, name: 'Cão', profileId: '', alive: true };
  ws.on('message', data => {
    let msg;
    try { msg = JSON.parse(data.toString()); } catch { return; }
    if (!msg || typeof msg.t !== 'string') return;
    try {
      if (msg.t.startsWith('pz_')) plazaFor(client).handle(client, msg);
      else handleMessage(client, msg);
    } catch (e) { console.error('[ws] erro ao tratar mensagem', msg.t, e); }
  });
  ws.on('pong', () => { client.alive = true; });
  ws.on('close', () => {
    try { if (client.plaza) client.plaza.leave(client); } catch (e) { console.error('[ws] erro ao sair da praça', e); }
    try { handleClose(client); } catch (e) { console.error('[ws] erro ao fechar', e); }
  });
  ws.on('error', () => {});
});

// derruba conexões mortas
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws._dwDead) { ws.terminate(); continue; }
    ws._dwDead = true;
    ws.ping();
    ws.once('pong', () => { ws._dwDead = false; });
  }
}, 15000);

server.listen(PORT, () => {
  console.log(`\n  🐶 DOG WARS: A Revolta dos Gatos`);
  console.log(`  Servidor rodando em http://localhost:${PORT}  ${DEV ? '(modo desenvolvimento)' : ''}`);
  console.log(`  Multiplayer: compartilhe o endereço da sua máquina na rede (ex.: http://SEU-IP:${PORT})\n`);
});
