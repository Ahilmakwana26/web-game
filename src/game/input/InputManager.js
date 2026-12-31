/**
 * Input manager: keyboard state + pointer lock for mouse look.
 * Call update(dt) once per frame before reading movement vectors.
 */
export class InputManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.locked = false;

    // Single-press events (consumed each frame).
    this.pressed = new Set();

    this._bind();
  }

  _bind() {
    window.addEventListener('keydown', (e) => {
      if (!['KeyL','KeyR'].includes(e.code) && e.target instanceof Element && e.target.closest('input, select, button, summary')) return;
      const code = e.code;
      if (!this.keys.has(code)) this.pressed.add(code);
      this.keys.add(code);
      // Prevent page scroll on space/arrows while playing.
      if (
        ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)
      ) {
        e.preventDefault();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur',()=>{this.keys.clear();this.pressed.clear();});

    // Pointer lock.
    this.canvas.addEventListener('click', () => {
      if (!this.locked) this.canvas.requestPointerLock();
    });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      document.body.classList.toggle('pointer-locked', this.locked);
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
  }

  /** Movement vector in camera space (x = strafe, z = forward), normalized. */
  getMoveVector() {
    let x = 0;
    let z = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    const len = Math.hypot(x, z);
    if (len > 0) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  isRun() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  isJumpPressed() {
    return this.consume('Space');
  }

  /** Returns true once when a key is first pressed (clears the flag). */
  consume(code) {
    if (this.pressed.has(code)) {
      this.pressed.delete(code);
      return true;
    }
    return false;
  }

  /** Consume accumulated mouse delta (called by CameraRig). */
  consumeMouse() {
    const d = { x: this.mouseDX, y: this.mouseDY };
    this.mouseDX = 0;
    this.mouseDY = 0;
    return d;
  }

  /** Call at the end of each frame to clear single-press flags. */
  endFrame() {
    this.pressed.clear();
  }
}
