import { readJSON, writeJSON, ID_RE, enabled, body, send } from './_lib/store.js';

// Ranking global: guarda a melhor partida de cada perfil (top 50).
export default async function handler(req, res) {
  if (!enabled()) return send(res, 200, { ok: false });
  if (req.method !== 'POST') return send(res, 405, { error: 'use POST' });
  try {
    const b = await body(req);
    if (!ID_RE.test(String(b.profile || ''))) return send(res, 400, { error: 'perfil inválido' });
    const rows = (await readJSON('leaderboard.json')) || [];
    const row = { profile: b.profile, name: String(b.name || 'Cão').slice(0, 20), wave: b.wave | 0, score: b.score | 0, map: String(b.map || ''), dog: String(b.dog || ''), coop: b.coop ? 1 : 0 };
    const i = rows.findIndex(r => r.profile === row.profile);
    if (i >= 0) { if (row.wave > rows[i].wave || (row.wave === rows[i].wave && row.score > rows[i].score)) rows[i] = row; }
    else rows.push(row);
    rows.sort((a, c) => c.wave - a.wave || c.score - a.score);
    await writeJSON('leaderboard.json', rows.slice(0, 50));
    return send(res, 200, { ok: true });
  } catch (e) {
    return send(res, 500, { error: String(e.message || e) });
  }
}
