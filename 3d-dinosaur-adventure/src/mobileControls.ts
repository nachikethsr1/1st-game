import type { InputManager } from './inputManager';

/** Landscape touch UI: left joystick, right camera zone, contextual buttons. Hidden on non-touch devices. */
export class MobileControls {
  readonly isTouch: boolean;
  private el: HTMLElement;
  private joy: HTMLElement; private knob: HTMLElement;
  private btnA: HTMLElement; private btnJ: HTMLElement; private btnF: HTMLElement; private btnR: HTMLElement; private btnW: HTMLElement;
  /** Invoked when the CARD button is tapped (opens/closes the card inventory). */
  onCards: (() => void) | null = null;
  private joyId = -1; private lookId = -1; private lastX = 0; private lastY = 0; private cx = 0; private cy = 0;
  private enabled = false;
  private runOn = false;
  constructor(root: HTMLElement, private input: InputManager) {
    this.isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0 || new URLSearchParams(location.search).has('touch');
    this.el = document.createElement('div'); this.el.id = 'touch';
    this.el.innerHTML = `<div class="look-zone"></div><div class="joy"><div class="knob"></div></div>
      <div class="tbtn" id="tbA">USE</div><div class="tbtn" id="tbJ">JUMP</div><div class="tbtn" id="tbF">CARD</div><div class="tbtn" id="tbW">WIND</div><div class="tbtn" id="tbR">RUN</div>`;
    root.appendChild(this.el);
    this.joy = this.el.querySelector('.joy') as HTMLElement; this.knob = this.el.querySelector('.knob') as HTMLElement;
    this.btnA = this.el.querySelector('#tbA') as HTMLElement; this.btnJ = this.el.querySelector('#tbJ') as HTMLElement; this.btnF = this.el.querySelector('#tbF') as HTMLElement; this.btnR = this.el.querySelector('#tbR') as HTMLElement; this.btnW = this.el.querySelector('#tbW') as HTMLElement;
    const zone = this.el.querySelector('.look-zone') as HTMLElement;
    this.joy.addEventListener('pointerdown', (e) => { if (this.joyId >= 0) return; this.joyId = e.pointerId; this.joy.setPointerCapture(e.pointerId); const r = this.joy.getBoundingClientRect(); this.cx = r.left + r.width / 2; this.cy = r.top + r.height / 2; this.moveJoy(e); });
    this.joy.addEventListener('pointermove', (e) => { if (e.pointerId === this.joyId) this.moveJoy(e); });
    const end = (e: PointerEvent) => { if (e.pointerId === this.joyId) { this.joyId = -1; this.knob.style.transform = ''; this.input.setPad(0, 0); } };
    this.joy.addEventListener('pointerup', end); this.joy.addEventListener('pointercancel', end);
    zone.addEventListener('pointerdown', (e) => { if (this.lookId >= 0) return; this.lookId = e.pointerId; zone.setPointerCapture(e.pointerId); this.lastX = e.clientX; this.lastY = e.clientY; });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId !== this.lookId) return; this.input.addLook((e.clientX - this.lastX) * 1.5, (e.clientY - this.lastY) * 1.5); this.lastX = e.clientX; this.lastY = e.clientY; });
    const endLook = (e: PointerEvent) => { if (e.pointerId === this.lookId) this.lookId = -1; };
    zone.addEventListener('pointerup', endLook); zone.addEventListener('pointercancel', endLook);
    const tap = (b: HTMLElement, code: string) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.input.press(code); });
    tap(this.btnA, 'KeyE'); tap(this.btnJ, 'Space'); tap(this.btnW, 'KeyF');
    this.btnF.addEventListener('pointerdown', (e) => { e.preventDefault(); this.onCards?.(); });
    this.btnR.addEventListener('pointerdown', (e) => { e.preventDefault(); this.runOn = !this.runOn; this.input.mobileRun = this.runOn; this.btnR.style.background = this.runOn ? 'rgba(111,227,216,0.5)' : ''; });
  }
  private moveJoy(e: PointerEvent) {
    let dx = e.clientX - this.cx, dy = e.clientY - this.cy; const max = 62; const l = Math.hypot(dx, dy);
    if (l > max) { dx = (dx / l) * max; dy = (dy / l) * max; }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const m = Math.hypot(dx, dy) / max; const dead = m < 0.12 ? 0 : m;
    this.input.setPad(dead ? (dx / max) : 0, dead ? -(dy / max) : 0);
  }
  /** Enable only during gameplay (never during cinematics). */
  setEnabled(on: boolean) {
    this.enabled = on && this.isTouch; this.el.classList.toggle('on', this.enabled);
    if (!on) { this.input.setPad(0, 0); this.joyId = -1; this.lookId = -1; this.knob.style.transform = ''; this.runOn = false; this.input.mobileRun = false; this.btnR.style.background = ''; }
    this.btnJ.classList.toggle('show', this.enabled); this.btnR.classList.toggle('show', this.enabled);
    this.btnF.classList.toggle('show', this.enabled); // CARD is available at any time during gameplay
    if (!this.enabled) { this.btnA.classList.remove('show'); this.btnW.classList.remove('show'); }
  }
  /** Contextual buttons appear only when needed. */
  setContext(interact: boolean, activator: boolean) {
    if (!this.enabled) return;
    this.btnA.classList.toggle('show', interact); this.btnW.classList.toggle('show', activator);
  }
}
