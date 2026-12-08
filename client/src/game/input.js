// Teclado, mouse e controles de toque (mobile/tablet). Ações de "borda" ficam numa fila consumida a cada quadro.
import { createStore } from '../state/store.js';

// Só conta como celular/tablet quando o ponteiro PRINCIPAL é o dedo. Antes, qualquer notebook Windows que
// "suporta" toque (maxTouchPoints > 0) caía no layout de celular. Se a pessoa tocar na tela, vira toque na hora.
const mq = q => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(q).matches;
const coarseInit = typeof window !== 'undefined' && (mq('(pointer: coarse)') || (mq('(hover: none)') && navigator.maxTouchPoints > 0));

export const touchStore = createStore({ detected: coarseInit });

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.edges = new Set();
    this.mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false };
    this.touchMove = { mx: 0, my: 0 };
    this.touchAim = null;
    this.touchFiring = false;
    this.lastAimAngle = 0;
    this.isTouch = coarseInit;
    this.enabled = true;
    this.canvas = canvas;
    this.onKey = null;
    this.onWorldTap = null;

    let lastTouchTime = 0;
    const markTouch = () => {
      lastTouchTime = performance.now();
      if (!this.isTouch) {
        this.isTouch = true;
        touchStore.set({ detected: true });
      }
    };

    const isTyping = e => ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName);
    addEventListener('keydown', e => {
      if (isTyping(e)) return;
      const k = e.code;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ShiftLeft'].includes(k)) e.preventDefault();
      if (!this.keys.has(k)) this.edges.add(k);
      this.keys.add(k);
      if (this.onKey) this.onKey(k, e);
    });
    addEventListener('keyup', e => { this.keys.delete(e.code); });
    addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.down = false;
      this.touchMove = { mx: 0, my: 0 };
      this.touchAim = null;
      this.touchFiring = false;
    });

    addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') markTouch();
    }, { passive: true });
    addEventListener('touchstart', () => markTouch(), { passive: true });

    canvas.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') { markTouch(); return; }
      if (performance.now() - lastTouchTime < 1500) return;
      this.isTouch = false;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
    });
    // mexeu um mouse de verdade (notebook com tela de toque, tablet com mouse): volta para o layout de PC
    addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || performance.now() - lastTouchTime < 1500) return;
      if (Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0) < 2) return;
      if (touchStore.get().detected) { this.isTouch = false; touchStore.set({ detected: false }); }
    }, { passive: true });
    addEventListener('mousemove', e => {
      if (this.isTouch || performance.now() - lastTouchTime < 1500) return;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
    });
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        markTouch();
        if (this.onWorldTap) this.onWorldTap(e.clientX, e.clientY);
        return;
      }
      if (performance.now() - lastTouchTime < 1500) return;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      // clique em algo do mundo (ex.: outro jogador no lobby) não vira tiro
      if (e.button === 0 && this.onWorldTap && this.onWorldTap(e.clientX, e.clientY, 'mouse') === true) return;
      if (e.button === 0) { this.mouse.down = true; this.edges.add('Mouse0'); }
      if (e.button === 2) this.edges.add('Mouse2');
    });
    addEventListener('pointerup', e => {
      if (e.pointerType === 'touch') return;
      if (e.button === 0) this.mouse.down = false;
    });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
  }

  trigger(code) {
    this.edges.add(code);
    if (this.onKey) this.onKey(code, null);
  }

  setTouchMove(mx, my) {
    this.touchMove.mx = mx;
    this.touchMove.my = my;
    if (Math.hypot(mx, my) > 0.18) this.lastAimAngle = Math.atan2(my, mx);
  }

  setTouchAim(angle, firing) {
    this.touchAim = angle;
    this.touchFiring = !!firing;
    if (angle !== null && angle !== undefined) this.lastAimAngle = angle;
  }

  move() {
    if (!this.enabled) return { mx: 0, my: 0 };
    let kx = 0, ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;
    if (kx || ky) {
      const l = Math.hypot(kx, ky);
      const nx = kx / l, ny = ky / l;
      this.lastAimAngle = Math.atan2(ny, nx);
      return { mx: nx, my: ny };
    }
    const tx = this.touchMove.mx, ty = this.touchMove.my;
    const tl = Math.hypot(tx, ty);
    if (tl > 0.04) {
      const s = Math.min(1, tl);
      return { mx: (tx / tl) * s, my: (ty / tl) * s };
    }
    return { mx: 0, my: 0 };
  }

  pressed(code) { if (this.edges.has(code)) { this.edges.delete(code); return true; } return false; }
  clearEdges() { this.edges.clear(); }
}
