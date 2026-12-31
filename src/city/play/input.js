/** Keyboard, mouse look and gamepad. */
export class Input {
  constructor(canvas) {
    this.k = new Set(); this.once = new Set(); this.mx = this.my = this.wheel = 0; this.c = canvas; this.drag = false; addEventListener('keydown', e => { if (e.target instanceof HTMLInputElement) return; if (!e.repeat) this.once.add(e.code); this.k.add(e.code); if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'F1', 'F2', 'F3'].includes(e.code)) e.preventDefault(); }); addEventListener('keyup', e => this.k.delete(e.code)); addEventListener('blur', () => this.k.clear());
    canvas.addEventListener('mousedown', () => { this.drag = true; if (document.pointerLockElement === canvas) this.once.add('Click'); if (this.lock && document.pointerLockElement !== canvas) canvas.requestPointerLock?.()?.catch?.(() => {}); }); addEventListener('mouseup', () => { this.drag = false; }); addEventListener('mousemove', e => { if (document.pointerLockElement === canvas || this.drag) { this.mx += e.movementX; this.my += e.movementY; } }); canvas.addEventListener('wheel', e => { this.wheel += Math.sign(e.deltaY); }, { passive: true }); this.pb = [];
  }
  hit(c) { if (this.once.has(c)) { this.once.delete(c); return true; } return false; } down(...c) { return c.some(x => this.k.has(x)); }
  poll() { const p = navigator.getGamepads?.()[0]; this.pad = p; if (!p) return; const map = { 3: 'KeyF', 2: 'KeyE', 8: 'KeyC', 9: 'Escape', 12: 'KeyQ', 5: 'KeyC' }; p.buttons.forEach((b, i) => { if (b.pressed && !this.pb[i] && map[i]) this.once.add(map[i]); this.pb[i] = b.pressed; }); const z = v => Math.abs(v) < .14 ? 0 : v; this.mx += z(p.axes[2]) * 14; this.my += z(p.axes[3]) * 8; }
  axes() { let x = (this.down('KeyD', 'ArrowRight') ? 1 : 0) - (this.down('KeyA', 'ArrowLeft') ? 1 : 0), y = (this.down('KeyW', 'ArrowUp') ? 1 : 0) - (this.down('KeyS', 'ArrowDown') ? 1 : 0); const p = this.pad; if (p) { if (Math.abs(p.axes[0]) > .12) x = p.axes[0]; const t = p.buttons[7].value - p.buttons[6].value; if (Math.abs(t) > .05) y = t; else if (Math.abs(p.axes[1]) > .15) y = y || -p.axes[1]; } return { x, y }; }
  end() { this.once.clear(); this.mx = this.my = this.wheel = 0; }
}
