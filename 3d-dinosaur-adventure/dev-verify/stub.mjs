/* Minimal DOM stub so the game's procedural-texture code runs headless in Node. */
const noop = () => {};
function makeCtx(canvas) {
  const store = { canvas, fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, font: '10px sans-serif', textBaseline: 'alphabetic', globalAlpha: 1, globalCompositeOperation: 'source-over' };
  return new Proxy(store, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createImageData') return (w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h) * 4), width: w, height: h ?? w });
      if (k === 'getImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h) * 4), width: w, height: h });
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') return () => ({ addColorStop: noop });
      return noop;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
class FakeCanvas {
  constructor(w = 300, h = 150) { this.width = w; this.height = h; this.style = {}; this._ctx = null; }
  getContext() { if (!this._ctx) this._ctx = makeCtx(this); return this._ctx; }
  toDataURL() { return 'data:,'; }
  addEventListener() {} removeEventListener() {}
}
const listeners = new Map();
const win = {
  innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
  addEventListener: (t, f) => { const s = listeners.get(t) || new Set(); s.add(f); listeners.set(t, s); },
  removeEventListener: (t, f) => { listeners.get(t)?.delete(f); },
  matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
  requestAnimationFrame: (f) => setTimeout(() => f(Date.now()), 16),
  cancelAnimationFrame: (h) => clearTimeout(h),
  AudioContext: undefined, webkitAudioContext: undefined,
};
const doc = {
  createElement: (tag) => (tag === 'canvas' ? new FakeCanvas() : { style: {}, setAttribute: noop, appendChild: noop, addEventListener: noop, removeEventListener: noop, classList: { add: noop, remove: noop, toggle: noop }, innerHTML: '', textContent: '' }),
  createElementNS: () => new FakeCanvas(),
  getElementById: () => null,
  addEventListener: noop, removeEventListener: noop,
  hidden: false, pointerLockElement: null, exitPointerLock: noop,
  body: { appendChild: noop, style: {} },
};
globalThis.window = win;
globalThis.document = doc;
Object.defineProperty(globalThis, 'navigator', { value: { maxTouchPoints: 0, userAgent: 'node' }, configurable: true });
globalThis.location = { search: '', href: 'http://localhost/' };
globalThis.requestAnimationFrame = win.requestAnimationFrame;
globalThis.cancelAnimationFrame = win.cancelAnimationFrame;
export { doc as document, win as window };
