// Histórico do chat (lobby e party), mostrado no canto da tela.
import { createStore } from './store.js';

export const chatStore = createStore({ log: [] });
let nextId = 1;

export function pushChat({ name, text, scope = 'lobby', mine = false }) {
  const msg = { id: nextId++, name: String(name || ''), text: String(text || ''), scope, mine, at: Date.now() };
  chatStore.set(s => ({ log: [...s.log, msg].slice(-40) }));
}
