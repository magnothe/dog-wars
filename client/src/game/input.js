// Teclado e mouse. Ações de "borda" (pressionou agora) ficam numa fila consumida a cada quadro.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.edges = new Set();
    this.mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false };
    this.enabled = true;
    this.canvas = canvas;
    this.onKey = null;
    const isTyping = e => ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName);
    addEventListener('keydown', e => {
      if (isTyping(e)) return;
      const k = e.code;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ShiftLeft'].includes(k)) e.preventDefault();
      if (!this.keys.has(k)) this.edges.add(k);
      this.keys.add(k);
      if (this.onKey) this.onKey(k, e);
    });
    addEventListener('keyup', e => { this.keys.delete(e.code); });
    addEventListener('blur', () => { this.keys.clear(); this.mouse.down = false; });
    canvas.addEventListener('mousemove', e => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; });
    addEventListener('mousemove', e => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; });
    canvas.addEventListener('mousedown', e => { if (e.button === 0) this.mouse.down = true; if (e.button === 2) this.edges.add('Mouse2'); });
    addEventListener('mouseup', e => { if (e.button === 0) this.mouse.down = false; });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
  }
  move() {
    if (!this.enabled) return { mx: 0, my: 0 };
    let mx = 0, my = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my += 1;
    const l = Math.hypot(mx, my);
    return l ? { mx: mx / l, my: my / l } : { mx: 0, my: 0 };
  }
  pressed(code) { if (this.edges.has(code)) { this.edges.delete(code); return true; } return false; }
  clearEdges() { this.edges.clear(); }
}
