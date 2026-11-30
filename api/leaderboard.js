import { readJSON, enabled, send } from './_lib/store.js';

export default async function handler(req, res) {
  if (!enabled()) return send(res, 200, { rows: [] });
  try {
    const rows = ((await readJSON('leaderboard.json')) || []).map(({ profile, ...r }) => r);
    const map = req.query.map;
    send(res, 200, { rows: (map ? rows.filter(r => r.map === map) : rows).slice(0, 20) });
  } catch (e) {
    send(res, 500, { error: String(e.message || e) });
  }
}
