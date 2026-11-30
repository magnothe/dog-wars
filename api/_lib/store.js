// Armazenamento dos saves na Vercel: Blob privado usado como chave-valor (JSON).
import { put, get } from '@vercel/blob';
import crypto from 'node:crypto';

export const ID_RE = /^[a-zA-Z0-9-]{8,64}$/;
export const USER_RE = /^[a-zA-Z0-9_.-]{3,20}$/;
export const enabled = () => !!process.env.BLOB_READ_WRITE_TOKEN;

export async function readJSON(path) {
  const r = await get(path, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) return null;
  const text = await new Response(r.stream).text();
  try { return JSON.parse(text); } catch { return null; }
}

export async function writeJSON(path, obj) {
  await put(path, JSON.stringify(obj), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });
}

export const accountPath = u => `accounts/${crypto.createHash('sha256').update(String(u).toLowerCase()).digest('hex')}.json`;
export const profilePath = id => `profiles/${id}.json`;
export const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');

export async function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return {}; } }
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 512 * 1024) throw new Error('muito grande'); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return {}; }
}

export function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}
