import { readJSON, writeJSON, profilePath, ID_RE, enabled, body, send } from '../_lib/store.js';

export default async function handler(req, res) {
  if (!enabled()) return send(res, 503, { error: 'Armazenamento indisponível' });
  const id = String(req.query.id || '');
  if (!ID_RE.test(id)) return send(res, 400, { error: 'id inválido' });
  try {
    const rec = await readJSON(profilePath(id));
    if (req.method === 'GET') return rec ? send(res, 200, { data: rec.data, updated: rec.updated }) : send(res, 404, { error: 'não encontrado' });
    if (req.method === 'PUT') {
      if (rec && rec.token && req.headers['x-dw-token'] !== rec.token) return send(res, 403, { error: 'Progresso protegido por conta. Faça login.' });
      const b = await body(req);
      if (!b || typeof b.data !== 'object') return send(res, 400, { error: 'dados inválidos' });
      const updated = Number(b.data.updatedAt) || Date.now();
      await writeJSON(profilePath(id), { data: { ...b.data, account: null }, updated, token: rec ? rec.token || null : null });
      return send(res, 200, { ok: true, updated });
    }
    return send(res, 405, { error: 'método não suportado' });
  } catch (e) {
    return send(res, 500, { error: String(e.message || e) });
  }
}
