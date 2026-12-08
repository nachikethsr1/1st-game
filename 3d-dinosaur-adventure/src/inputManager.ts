/** Unified keyboard / mouse / touch input. Mobile controls write into the same state. */
export class InputManager {
  readonly move = { x: 0, y: 0 }; // x: right, y: forward
  readonly look = { dx: 0, dy: 0 };
  run = false;
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private pad = { x: 0, y: 0 };
  enabled = false;
  mobileRun = false;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private el: HTMLElement;
  private disposers: Array<() => void> = [];
  onEscape: (() => void) | null = null;

  constructor(el: HTMLElement) {
    this.el = el;
    const on = <K extends keyof WindowEventMap>(t: K, f: (e: WindowEventMap[K]) => void) => {
      window.addEventListener(t, f as EventListener);
      this.disposers.push(() => window.removeEventListener(t, f as EventListener));
    };
    on('keydown', (e) => {
      if (e.code === 'Escape') { if (!e.repeat) this.onEscape?.(); return; }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && this.enabled) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    on('keyup', (e) => this.keys.delete(e.code));
    on('blur', () => this.keys.clear());
    const down = (e: MouseEvent) => {
      if (e.button !== 0 && e.button !== 2) return;
      this.dragging = true; this.lastX = e.clientX; this.lastY = e.clientY;
      if (this.enabled && document.pointerLockElement !== this.el && e.target === this.el.querySelector('canvas')) {
        try { (this.el.querySelector('canvas') as HTMLCanvasElement).requestPointerLock?.(); } catch { /* ignore */ }
      }
    };
    const mv = (e: MouseEvent) => {
      if (!this.enabled) return;
      if (document.pointerLockElement) { this.look.dx += e.movementX; this.look.dy += e.movementY; }
      else if (this.dragging) { this.look.dx += e.clientX - this.lastX; this.look.dy += e.clientY - this.lastY; }
      this.lastX = e.clientX; this.lastY = e.clientY;
    };
    on('mousedown', down);
    on('mousemove', mv);
    on('mouseup', () => (this.dragging = false));
  }

  /** Called by the touch joystick. */
  setPad(x: number, y: number) { this.pad.x = x; this.pad.y = y; }
  addLook(dx: number, dy: number) { this.look.dx += dx; this.look.dy += dy; }
  press(code: string) { this.pressed.add(code); }
  releasePointer() { if (document.pointerLockElement) document.exitPointerLock?.(); }

  /** Poll once per frame. */
  update() {
    let x = 0, y = 0;
    if (this.enabled) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
      x += this.pad.x; y += this.pad.y;
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
    }
    this.move.x = x; this.move.y = y;
    this.run = this.enabled && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.mobileRun || Math.hypot(this.pad.x, this.pad.y) > 0.92);
  }
  consume(code: string) {
    if (!this.enabled) { this.pressed.delete(code); return false; }
    return this.pressed.delete(code);
  }
  endFrame() { this.look.dx = 0; this.look.dy = 0; this.pressed.clear(); }
  reset() { this.keys.clear(); this.pressed.clear(); this.pad.x = 0; this.pad.y = 0; this.look.dx = 0; this.look.dy = 0; }
  dispose() { this.disposers.forEach((d) => d()); this.disposers.length = 0; }
}
