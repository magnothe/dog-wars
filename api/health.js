import { enabled, send } from './_lib/store.js';

// Na Vercel não há servidor WebSocket: o co-op usa conexão direta entre navegadores (P2P),
// com o navegador do anfitrião rodando a mesma simulação do servidor.
export default function handler(req, res) {
  send(res, 200, { ok: true, ws: false, p2p: true, accounts: enabled() });
}
