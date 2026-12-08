import * as THREE from 'three';

export type CardKind = 'dino' | 'move' | 'pass';
export interface CardData {
  id: string; kind: CardKind; name: string; attribute: string; rarity: string; art: 'raptor' | 'trike' | 'wind'; desc: string; number: string; stats?: string;
}
export const CARDS: Record<string, CardData> = {
  velociraptor: { id: 'velociraptor', kind: 'dino', name: 'VELOCIRAPTOR', attribute: 'WIND', rarity: 'RARE', art: 'raptor', number: 'D-001', desc: 'Swift pack hunter. Feathered, agile and unusually curious about humans.', stats: 'SPD 92 · ATK 61 · BOND 40' },
  triceratops: { id: 'triceratops', kind: 'dino', name: 'TRICERATOPS', attribute: 'EARTH', rarity: 'EPIC', art: 'trike', number: 'D-014', desc: 'Armoured herbivore. Fiercely protective, but loyal once trust is earned.', stats: 'DEF 95 · ATK 70 · BOND 12' },
  wind_charge: { id: 'wind_charge', kind: 'move', name: 'WIND CHARGE', attribute: 'WIND', rarity: 'MOVE', art: 'wind', number: 'M-007', desc: 'A high-speed wind-powered charge. Compatible with WIND attribute dinosaurs.' },
};

/* ------------------------------------------------------------------ illustration helpers */
function raptorPath(c: CanvasRenderingContext2D, x: number, y: number, s: number, flip = false) {
  c.save(); c.translate(x, y); c.scale(flip ? -s : s, s);
  c.beginPath();
  c.moveTo(-95, 28); c.bezierCurveTo(-60, 20, -35, 5, -10, -6);
  c.bezierCurveTo(5, -14, 22, -30, 38, -38); // back to neck
  c.bezierCurveTo(46, -52, 54, -62, 62, -64); // neck to head
  c.bezierCurveTo(72, -68, 86, -64, 96, -56); // snout top
  c.bezierCurveTo(88, -52, 78, -50, 70, -50); // jaw
  c.bezierCurveTo(62, -44, 58, -36, 54, -24);
  c.bezierCurveTo(48, -6, 36, 8, 20, 14); // chest/belly
  c.bezierCurveTo(26, 30, 24, 46, 14, 58); // leg front
  c.lineTo(26, 66); c.lineTo(2, 66); c.lineTo(-6, 52); // foot
  c.bezierCurveTo(-8, 36, -14, 24, -26, 18);
  c.bezierCurveTo(-50, 26, -72, 32, -95, 28);
  c.closePath(); c.fill();
  c.restore();
}
function windSwirl(c: CanvasRenderingContext2D, cx: number, cy: number, r: number, col: string) {
  c.save(); c.strokeStyle = col; c.lineCap = 'round';
  for (let i = 0; i < 5; i++) { c.lineWidth = 6 - i; c.beginPath(); for (let a = 0; a < 4.6; a += 0.1) { const rr = r * (0.2 + a / 5 + i * 0.06); const x = cx + Math.cos(a + i * 1.2) * rr, y = cy + Math.sin(a + i * 1.2) * rr * 0.7; a === 0 ? c.moveTo(x, y) : c.lineTo(x, y); } c.stroke(); }
  c.restore();
}
function tricerPath(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
  c.save(); c.translate(x, y); c.scale(s, s); c.beginPath();
  c.moveTo(-90, 30); c.bezierCurveTo(-60, -10, -20, -30, 20, -22); c.bezierCurveTo(36, -26, 44, -48, 60, -62); c.lineTo(66, -40); c.bezierCurveTo(80, -34, 94, -22, 100, -8);
  c.lineTo(84, -2); c.bezierCurveTo(70, 4, 60, 10, 50, 18); c.lineTo(50, 52); c.lineTo(32, 52); c.lineTo(30, 28); c.lineTo(-50, 28); c.lineTo(-52, 52); c.lineTo(-70, 52); c.lineTo(-68, 34); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(48, -20); c.lineTo(38, -62); c.lineTo(70, -44); c.closePath(); c.fill();
  c.restore();
}

/** Draw a collectible card. Dinosaur cards (teal/ivory sci-fi frame) and move cards (orange, diagonal motif) are clearly distinct. */
export function drawCard(card: CardData, w = 320, h = 470): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d')!;
  const move = card.kind === 'move';
  const r = 22;
  const rr = (x: number, y: number, ww: number, hh: number, rad: number) => { c.beginPath(); c.moveTo(x + rad, y); c.arcTo(x + ww, y, x + ww, y + hh, rad); c.arcTo(x + ww, y + hh, x, y + hh, rad); c.arcTo(x, y + hh, x, y, rad); c.arcTo(x, y, x + ww, y, rad); c.closePath(); };
  // base
  const g = c.createLinearGradient(0, 0, w, h);
  if (move) { g.addColorStop(0, '#ff9a2e'); g.addColorStop(0.55, '#e0661a'); g.addColorStop(1, '#8d3a0f'); } else { g.addColorStop(0, '#1d3a44'); g.addColorStop(0.55, '#10242c'); g.addColorStop(1, '#0a1419'); }
  rr(2, 2, w - 4, h - 4, r); c.fillStyle = g; c.fill();
  c.save(); rr(2, 2, w - 4, h - 4, r); c.clip();
  // pattern
  c.globalAlpha = 0.12; c.strokeStyle = move ? '#fff2d0' : '#6fe3d8'; c.lineWidth = 1;
  if (move) { for (let i = -h; i < w + h; i += 18) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + h * 0.6, h); c.stroke(); } }
  else { for (let y = 0; y < h; y += 14) for (let x = (y / 14) % 2 ? 0 : 12; x < w; x += 24) { c.beginPath(); c.arc(x, y, 7, 0, 6.3); c.stroke(); } }
  c.globalAlpha = 1; c.restore();
  // frame
  rr(2, 2, w - 4, h - 4, r); c.lineWidth = 5; c.strokeStyle = move ? '#ffe3b0' : '#c9b78a'; c.stroke();
  rr(12, 12, w - 24, h - 24, 14); c.lineWidth = 1.5; c.strokeStyle = move ? 'rgba(255,240,210,0.7)' : 'rgba(111,227,216,0.6)'; c.stroke();
  // header
  c.fillStyle = move ? '#2b1204' : '#e8efe9'; c.font = `bold ${Math.round(w * 0.075)}px "Rajdhani","Segoe UI",sans-serif`; c.textBaseline = 'middle';
  c.fillText(card.name, 28, 38);
  // attribute orb
  const ox = w - 44, oy = 38; const og = c.createRadialGradient(ox - 4, oy - 4, 2, ox, oy, 18);
  const attrCol = card.attribute === 'WIND' ? ['#e9fffb', '#4fd6c8'] : ['#f0e2b8', '#a2803a'];
  og.addColorStop(0, attrCol[0]); og.addColorStop(1, attrCol[1]); c.fillStyle = og; c.beginPath(); c.arc(ox, oy, 18, 0, 6.3); c.fill();
  if (card.attribute === 'WIND') windSwirl(c, ox, oy, 8, '#06504a');
  // art window
  const ax = 24, ay = 62, aw = w - 48, ah = h * 0.46;
  c.save(); rr(ax, ay, aw, ah, 10); c.clip();
  const ag = c.createLinearGradient(0, ay, 0, ay + ah);
  if (card.art === 'raptor') { ag.addColorStop(0, '#f3c78a'); ag.addColorStop(0.55, '#9fc7b4'); ag.addColorStop(1, '#2f5a45'); }
  else if (card.art === 'trike') { ag.addColorStop(0, '#e9d3a0'); ag.addColorStop(0.6, '#b0b27c'); ag.addColorStop(1, '#53603a'); }
  else { ag.addColorStop(0, '#fff2c9'); ag.addColorStop(1, '#ff8a2a'); }
  c.fillStyle = ag; c.fillRect(ax, ay, aw, ah);
  if (card.art !== 'wind') {
    const sun = c.createRadialGradient(ax + aw * 0.78, ay + ah * 0.28, 4, ax + aw * 0.78, ay + ah * 0.28, 70); sun.addColorStop(0, 'rgba(255,248,220,0.95)'); sun.addColorStop(1, 'rgba(255,248,220,0)'); c.fillStyle = sun; c.fillRect(ax, ay, aw, ah);
    c.fillStyle = 'rgba(30,60,40,0.55)'; c.beginPath(); c.moveTo(ax, ay + ah); for (let x = 0; x <= aw; x += 12) c.lineTo(ax + x, ay + ah * (0.7 + 0.08 * Math.sin(x * 0.04))); c.lineTo(ax + aw, ay + ah); c.fill();
    c.fillStyle = '#1c130c'; c.shadowColor = 'rgba(0,0,0,0.5)'; c.shadowBlur = 8;
    if (card.art === 'raptor') raptorPath(c, ax + aw * 0.5, ay + ah * 0.52, aw / 230); else tricerPath(c, ax + aw * 0.48, ay + ah * 0.5, aw / 230);
    c.shadowBlur = 0; c.fillStyle = 'rgba(255,230,180,0.5)';
    c.beginPath(); c.arc(ax + aw * 0.5 + (card.art === 'raptor' ? 56 : 40) * aw / 230, ay + ah * 0.52 - (card.art === 'raptor' ? 52 : 36) * aw / 230, 3, 0, 6.3); c.fill();
  } else {
    windSwirl(c, ax + aw / 2, ay + ah / 2, aw * 0.38, '#fff7e0'); windSwirl(c, ax + aw * 0.35, ay + ah * 0.65, aw * 0.2, 'rgba(255,255,255,0.7)');
    c.fillStyle = '#3a1604'; c.shadowColor = 'rgba(0,0,0,0.4)'; c.shadowBlur = 6; raptorPath(c, ax + aw * 0.58, ay + ah * 0.5, aw / 380, true); c.shadowBlur = 0;
    c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 2; for (let i = 0; i < 7; i++) { const yy = ay + 20 + i * (ah / 7); c.beginPath(); c.moveTo(ax + 6, yy); c.lineTo(ax + 30 + (i % 3) * 25, yy); c.stroke(); }
  }
  c.restore(); rr(ax, ay, aw, ah, 10); c.lineWidth = 2; c.strokeStyle = move ? '#ffe3b0' : '#c9b78a'; c.stroke();
  // info
  let y = ay + ah + 20;
  c.fillStyle = move ? '#2b1204' : '#6fe3d8'; c.font = `bold ${Math.round(w * 0.045)}px "Rajdhani","Segoe UI",sans-serif`;
  c.fillText(move ? `MOVE · ATTRIBUTE: ${card.attribute}` : `ATTRIBUTE: ${card.attribute}   ·   ${card.rarity}`, 28, y); y += 22;
  c.font = `${Math.round(w * 0.04)}px "Rajdhani","Segoe UI",sans-serif`; c.fillStyle = move ? '#3c1a06' : '#d9e4dc';
  const words = card.desc.split(' '); let line = '';
  for (const wd of words) { const t = line + wd + ' '; if (c.measureText(t).width > w - 56) { c.fillText(line, 28, y); y += 18; line = wd + ' '; } else line = t; }
  c.fillText(line, 28, y);
  if (card.stats) { c.fillStyle = move ? '#3c1a06' : '#c9b78a'; c.font = `bold ${Math.round(w * 0.036)}px "Rajdhani",sans-serif`; c.fillText(card.stats, 28, h - 34); }
  c.fillStyle = move ? 'rgba(43,18,4,0.7)' : 'rgba(201,183,138,0.8)'; c.font = `${Math.round(w * 0.034)}px "Rajdhani",sans-serif`; c.fillText(card.number, w - 78, h - 34);
  return cv;
}

export function cardTexture(card: CardData) {
  const t = new THREE.CanvasTexture(drawCard(card, 320, 470)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** Pencil sketches / book pages for the childhood memory montage. */
export function drawMemory(kind: number, w = 420, h = 300): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d')!;
  c.fillStyle = '#efe6cf'; c.fillRect(0, 0, w, h);
  c.strokeStyle = 'rgba(120,90,50,0.15)'; for (let y = 24; y < h; y += 22) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
  c.strokeStyle = '#3b2e22'; c.fillStyle = '#3b2e22'; c.lineWidth = 2; c.lineCap = 'round';
  if (kind === 0) { // skeleton sketch
    c.beginPath(); c.arc(120, 100, 26, 0, 6.3); c.stroke(); for (let i = 0; i < 14; i++) { c.beginPath(); c.moveTo(140 + i * 16, 120 + Math.sin(i / 2) * 12); c.lineTo(140 + i * 16, 150 + Math.sin(i / 2) * 12); c.stroke(); }
    c.beginPath(); c.moveTo(140, 120); for (let i = 0; i < 14; i++) c.lineTo(140 + i * 16, 120 + Math.sin(i / 2) * 12); c.stroke();
    c.font = 'italic 16px serif'; c.fillText('Tyrannosaurus — ribs & spine, age 9', 40, 250);
  } else if (kind === 1) { c.save(); c.fillStyle = '#4b3b2a'; raptorPath(c, 210, 140, 1.3); c.restore(); c.font = 'italic 16px serif'; c.fillText('"One day I will meet one." — me', 80, 270); }
  else if (kind === 2) { c.strokeRect(40, 40, 160, 120); c.beginPath(); c.moveTo(60, 140); c.lineTo(100, 70); c.lineTo(140, 140); c.stroke(); c.font = '14px serif'; ['Late Cretaceous', 'Hell Creek Fm.', 'Fig. 3 — pelvis'].forEach((t, i) => c.fillText(t, 230, 80 + i * 26)); }
  else { c.font = 'bold 28px serif'; c.fillText('MY DINOSAUR NOTEBOOK', 50, 90); c.font = '16px serif'; ['1. Raptors had feathers!', '2. Build a lab. Someday.', '3. Find a living one.'].forEach((t, i) => c.fillText(t, 60, 140 + i * 30)); }
  return cv;
}

/** Collection of the player's cards. */
export class CardInventory {
  readonly owned: CardData[] = [];
  onChange: (() => void) | null = null;
  add(id: string) { if (this.owned.some((c) => c.id === id)) return; this.owned.push(CARDS[id]); this.onChange?.(); }
  has(id: string) { return this.owned.some((c) => c.id === id); }
  get dinoCount() { return this.owned.filter((c) => c.kind === 'dino').length; }
  clear() { this.owned.length = 0; this.onChange?.(); }
}
