import crypto from 'node:crypto';
import { readJSON, writeJSON, accountPath, profilePath, hashPw, ID_RE, USER_RE, enabled, body, send } from '../_lib/store.js';

export default async function handler(req, res) {
  if (!enabled()) return send(res, 503, { error: 'Contas indisponíveis neste servidor.' });
  if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
  try {
    const b = await body(req);
    const user = String(b.username || '').trim(), pw = String(b.password || '');
    if (!USER_RE.test(user)) return send(res, 400, { error: 'Usuário inválido (3 a 20 letras, números, _ . -).' });
    if (pw.length < 4 || pw.length > 100) return send(res, 400, { error: 'A senha precisa ter pelo menos 4 caracteres.' });
    const action = req.query.action;
    if (action === 'register') {
      if (!b.data || !ID_RE.test(String(b.data.id || ''))) return send(res, 400, { error: 'Perfil inválido.' });
      if (await readJSON(accountPath(user))) return send(res, 409, { error: 'Esse nome de usuário já existe.' });
      const prof = await readJSON(profilePath(b.data.id));
      if (prof && prof.token) return send(res, 409, { error: 'Este progresso já está ligado a outra conta.' });
      const salt = crypto.randomBytes(16).toString('hex');
      const token = crypto.randomBytes(24).toString('hex');
      await writeJSON(accountPath(user), { username: user, salt, hash: hashPw(pw, salt), profileId: b.data.id, token, created: Date.now() });
      await writeJSON(profilePath(b.data.id), { data: { ...b.data, account: null }, updated: Number(b.data.updatedAt) || Date.now(), token });
      return send(res, 200, { ok: true, username: user, token, profileId: b.data.id });
    }
    if (action === 'login') {
      const a = await readJSON(accountPath(user));
      if (!a) return send(res, 401, { error: 'Usuário ou senha incorretos.' });
      const h = hashPw(pw, a.salt);
      if (!crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(a.hash, 'hex'))) return send(res, 401, { error: 'Usuário ou senha incorretos.' });
      const p = await readJSON(profilePath(a.profileId));
      return send(res, 200, { ok: true, username: a.username, token: a.token, profileId: a.profileId, data: p ? p.data : null, updated: p ? p.updated : 0 });
    }
    return send(res, 404, { error: 'ação desconhecida' });
  } catch (e) {
    return send(res, 500, { error: String(e.message || e) });
  }
}
