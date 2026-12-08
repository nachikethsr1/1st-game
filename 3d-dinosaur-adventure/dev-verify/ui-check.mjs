/* jsdom wiring test for fix #4 (mobile CARD button) + #6's complete-panel input restore.
   Run: npx tsx dev-verify/ui-check.mjs */
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!DOCTYPE html><html><body><div id="app"></div></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' });
for (const k of ['window', 'document', 'navigator', 'location', 'HTMLElement', 'MouseEvent', 'Event', 'CustomEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  try { Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true }); } catch { /* read-only globals */ }
}
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
// canvas 2d stub (jsdom has no canvas backend)
const fakeCtx = () => new Proxy({ canvas: null, measureText: () => ({ width: 10 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createPattern: () => null, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true });
dom.window.HTMLCanvasElement.prototype.getContext = fakeCtx;

const { UIManager } = await import('../src/uiManager.ts');
const { MobileControls } = await import('../src/mobileControls.ts');
const { InputManager } = await import('../src/inputManager.ts');
const { CARDS } = await import('../src/cardSystem.ts');
let fails = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (!ok) fails++; };

const app = dom.window.document.getElementById('app');
const canvas = dom.window.document.createElement('canvas'); app.appendChild(canvas);
const input = new InputManager(canvas);
const ui = new UIManager(app);
const mob = new MobileControls(app, input);

// ---- replicate game.ts wiring for the inventory toggle (mode === 'gameplay')
let mode = 'gameplay';
const toggleInventory = () => {
  const open = ui.isPanelOpen('inventory');
  if (open) { ui.panel('inventory', false); input.enabled = true; }
  else { ui.showInventory([CARDS.triceratops]); input.enabled = false; }
};
ui.onInventoryToggle = () => toggleInventory();
ui.onCompleteClose = () => { if (mode === 'gameplay') { input.enabled = true; } };
mob.onCards = () => { if (mode === 'gameplay') toggleInventory(); };
mob.setEnabled(true);
mob.setContext(false, true); // gameplay: WIND visible in activator context

const tbF = app.querySelector('#tbF'), tbW = app.querySelector('#tbW'), tbA = app.querySelector('#tbA');
const tap = (el) => el.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true, cancelable: true }));

// ---- #4: CARD button opens/closes the inventory
input.enabled = true;
tap(tbF);
check('CARD tap opens inventory panel', ui.isPanelOpen('inventory') && app.querySelector('#inventory').classList.contains('show'));
check('opening pauses input (modal)', input.enabled === false);
check('inventory shows collected cards', app.querySelectorAll('#invCards .card').length === 1);
tap(tbF);
check('CARD tap again closes inventory', !ui.isPanelOpen('inventory'));
check('closing restores input', input.enabled === true);

// ---- no duplicate listeners: one tap → exactly one toggle
let calls = 0; mob.onCards = () => { calls++; };
tap(tbF); tap(tbF); tap(tbF);
check('single listener per tap (no duplicates)', calls === 3, `got ${calls}`);

// ---- WIND button drives the KeyF action, not CARD
mob.onCards = () => { if (mode === 'gameplay') toggleInventory(); };
input.enabled = true;
tap(tbW);
check('WIND tap emits KeyF (wind charge)', input.consume('KeyF') === true);
check('WIND tap does NOT open inventory', !ui.isPanelOpen('inventory'));
tap(tbA);
check('USE tap emits KeyE', input.consume('KeyE') === true);

// ---- PC parity: Tab path is game-side; #invBtn and #invClose fire the same toggle
app.querySelector('#invBtn').dispatchEvent(new dom.window.Event('click', { bubbles: true }));
check('#invBtn opens inventory', ui.isPanelOpen('inventory'));
app.querySelector('#invClose').dispatchEvent(new dom.window.Event('click', { bubbles: true }));
check('#invClose closes inventory + restores input', !ui.isPanelOpen('inventory') && input.enabled === true);

// ---- card selection (tap highlight)
app.querySelector('#invBtn').dispatchEvent(new dom.window.Event('click', { bubbles: true }));
const card = app.querySelector('#invCards .card');
card.dispatchEvent(new dom.window.Event('click', { bubbles: true }));
check('cards are selectable', card.classList.contains('sel'));
card.dispatchEvent(new dom.window.Event('click', { bubbles: true }));
check('card deselects on second tap', !card.classList.contains('sel'));
app.querySelector('#invClose').dispatchEvent(new dom.window.Event('click', { bubbles: true }));

// ---- #4c: mission-complete panel must restore input when closed
input.enabled = false; // the broken silent-unpause state
ui.showComplete('done', []);
app.querySelector('#completeBtn').dispatchEvent(new dom.window.Event('click', { bubbles: true }));
check('complete-panel close restores input', input.enabled === true && !ui.isPanelOpen('complete'));

// ---- CARD also works after the "mission complete" scenario
tap(tbF);
check('CARD works after mission complete', ui.isPanelOpen('inventory'));
tap(tbF);

// ---- CARD unavailable during cinematics (button hidden)
mode = 'cinematic'; mob.setEnabled(false);
tap(tbF);
check('CARD inert while touch controls disabled (cinematic)', !ui.isPanelOpen('inventory'));
mode = 'gameplay'; mob.setEnabled(true); mob.setContext(true, false);
check('USE shows with interaction prompt', tbA.classList.contains('show'));
check('WIND hidden outside activator context', !tbW.classList.contains('show'));
check('CARD always visible during gameplay', tbF.classList.contains('show'));

// ---- static CSS stacking check: touch layer must sit below the HUD buttons
import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const touchZ = Number((css.match(/#touch\s*\{\s*z-index:\s*(\d+)/) || [])[1]);
const hudZ = Number((css.match(/\.hud\s*\{[^}]*z-index:\s*(\d+)/) || [])[1]);
check('touch layer below HUD (z-index)', touchZ < hudZ, `#touch z=${touchZ} vs .hud z=${hudZ}`);

console.log(fails ? `\n${fails} FAILED` : '\nALL UI CHECKS PASSED');
process.exit(fails ? 1 : 0);
