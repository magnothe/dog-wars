import { useSyncExternalStore } from 'react';

export function createStore(initial) {
  let state = initial;
  const subs = new Set();
  return {
    get: () => state,
    set(patch) {
      state = typeof patch === 'function' ? patch(state) : { ...state, ...patch };
      for (const fn of subs) fn();
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}

export function useStore(store, sel = s => s) {
  return useSyncExternalStore(store.subscribe, () => sel(store.get()));
}

// estado da interface (HUD, menus, avisos)
export const ui = createStore({
  screen: 'loading', // loading | name | hub | game
  menu: null,        // nome do menu aberto no lobby
  prompt: null,      // dica de interação no lobby
  hud: null,
  cards: null,
  victory: null,
  gamble: null,
  dancePick: false,
  paused: false,
  over: null,
  banner: null,
  toasts: [],
  mode: null,        // solo | online
  loadError: null,
});

let toastId = 1;
export function toast(text, color = '#ffd040', ms = 2600) {
  const id = toastId++;
  ui.set(s => ({ ...s, toasts: [...s.toasts, { id, text, color }].slice(-5) }));
  setTimeout(() => ui.set(s => ({ ...s, toasts: s.toasts.filter(t => t.id !== id) })), ms);
}

export function banner(title, sub = '', color = '#ffd040', ms = 2200) {
  const id = toastId++;
  ui.set({ banner: { id, title, sub, color } });
  setTimeout(() => { if (ui.get().banner && ui.get().banner.id === id) ui.set({ banner: null }); }, ms);
}
