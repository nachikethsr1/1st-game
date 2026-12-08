import * as THREE from 'three';
import gsap from 'gsap';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { canvasTexture } from './environmentBuilder';
import { cardTexture } from './cardSystem';
import type { CardData } from './cardSystem';

/** A physical collectible card prop. Faces +Z. */
export class Card3D {
  readonly group = new THREE.Group();
  readonly size = { w: 0.075, h: 0.11 };
  private tex: THREE.CanvasTexture;
  constructor(readonly data: CardData) {
    this.tex = cardTexture(data);
    const edge = new THREE.MeshStandardMaterial({ color: data.kind === 'move' ? 0xe0661a : 0xc9b78a, roughness: 0.4, metalness: 0.5 });
    const front = new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.35, metalness: 0.15 });
    const back = new THREE.MeshStandardMaterial({ color: data.kind === 'move' ? 0x6a2a0a : 0x0f2229, roughness: 0.5, metalness: 0.4 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(this.size.w, this.size.h, 0.002), [edge, edge, edge, edge, front, back]);
    m.castShadow = true; this.group.add(m);
  }
  dispose() { this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); }); this.tex.dispose(); }
}

/** The futuristic dinosaur activator: screen, card slot, activation button. */
export class Activator {
  readonly group = new THREE.Group();
  private canvas = document.createElement('canvas');
  private tex: THREE.CanvasTexture;
  private screenMat: THREE.MeshBasicMaterial;
  private led: THREE.Mesh; private button: THREE.Mesh; private slotGlow: THREE.Mesh;
  readonly slot = new THREE.Object3D();
  readonly light: THREE.PointLight;
  private inserted: Card3D | null = null;
  constructor() {
    this.canvas.width = 256; this.canvas.height = 128;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace;
    const metal = new THREE.MeshStandardMaterial({ color: 0x2b3238, roughness: 0.32, metalness: 0.85 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xb8c2c8, roughness: 0.25, metalness: 1 });
    const body = new THREE.Mesh(new RoundedBoxGeometry(0.17, 0.1, 0.028, 4, 0.008), metal); body.castShadow = true; this.group.add(body);
    const rim = new THREE.Mesh(new RoundedBoxGeometry(0.176, 0.016, 0.03, 3, 0.006), trim); rim.position.y = 0.05; this.group.add(rim);
    this.screenMat = new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.05), this.screenMat); screen.position.set(-0.02, -0.004, 0.0146); this.group.add(screen);
    const slotMat = new THREE.MeshBasicMaterial({ color: 0x021012 }); const slot = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.0045, 0.012), slotMat); slot.position.set(0, 0.0585, 0); this.group.add(slot);
    this.slotGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.0025), new THREE.MeshBasicMaterial({ color: 0x6fe3d8, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.slotGlow.position.set(0, 0.0585, 0.0062); this.group.add(this.slotGlow);
    this.button = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 0.006, 20), new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff5a00, emissiveIntensity: 0.4, roughness: 0.3 }));
    this.button.rotation.x = Math.PI / 2; this.button.position.set(0.062, -0.012, 0.016); this.group.add(this.button);
    this.led = new THREE.Mesh(new THREE.SphereGeometry(0.003, 8, 6), new THREE.MeshBasicMaterial({ color: 0x6fe3d8, toneMapped: false })); this.led.position.set(0.062, 0.025, 0.0145); this.group.add(this.led);
    this.slot.position.set(0, 0.0585, 0); this.group.add(this.slot);
    this.light = new THREE.PointLight(0x6fe3d8, 0.0, 1.2, 2); this.light.position.set(0, 0.05, 0.08); this.group.add(this.light);
    this.screen(['DINO ACTIVATOR', 'STANDBY', '— INSERT CARD —'], '#6fe3d8');
  }
  /** Draw lines on the device screen. */
  screen(lines: string[], color = '#6fe3d8', bar = -1) {
    const c = this.canvas.getContext('2d')!; c.fillStyle = '#031417'; c.fillRect(0, 0, 256, 128);
    c.strokeStyle = 'rgba(111,227,216,0.25)'; c.lineWidth = 1; for (let y = 0; y < 128; y += 8) { c.beginPath(); c.moveTo(0, y); c.lineTo(256, y); c.stroke(); }
    c.fillStyle = color; c.font = 'bold 20px "Share Tech Mono","Courier New",monospace'; c.textBaseline = 'top';
    lines.forEach((l, i) => c.fillText(l, 10, 10 + i * 28));
    if (bar >= 0) { c.strokeStyle = color; c.strokeRect(10, 104, 236, 12); c.fillRect(12, 106, 232 * bar, 8); }
    this.tex.needsUpdate = true;
  }
  setGlow(v: number) { this.light.intensity = v * 0.6; (this.slotGlow.material as THREE.MeshBasicMaterial).opacity = 0.25 + v * 0.7; }
  setLed(color: number) { (this.led.material as THREE.MeshBasicMaterial).color.setHex(color); }
  pressButton(): Promise<void> {
    return new Promise((res) => { gsap.to(this.button.position, { z: 0.0125, duration: 0.1, yoyo: true, repeat: 1, onComplete: res }); });
  }
  /** Slide a card into the slot like an ATM card. */
  insert(card: Card3D, dur = 1.1): Promise<void> {
    this.inserted = card; this.group.add(card.group);
    card.group.position.set(0, 0.125, 0.004); card.group.rotation.set(0, 0, 0);
    return new Promise((res) => gsap.to(card.group.position, { y: 0.05, duration: dur, ease: 'power2.inOut', onComplete: res }));
  }
  eject(dur = 0.8): Promise<Card3D | null> {
    const c = this.inserted; if (!c) return Promise.resolve(null);
    return new Promise((res) => gsap.to(c.group.position, { y: 0.125, duration: dur, ease: 'power2.out', onComplete: () => { this.inserted = null; res(c); } }));
  }
  get card() { return this.inserted; }
  clearCard() { if (this.inserted) { this.group.remove(this.inserted.group); this.inserted = null; } }
  update(_dt: number, t: number) { (this.led.material as THREE.MeshBasicMaterial).opacity = 1; this.led.scale.setScalar(1 + Math.sin(t * 5) * 0.2); }
  dispose() { this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); }); this.tex.dispose(); }
}

/** The mysterious metallic egg with unlocking panels. */
export class MysteryEgg {
  readonly group = new THREE.Group();
  readonly core = new THREE.Group();
  private petals: Array<{ pivot: THREE.Group; axis: THREE.Vector3 }> = [];
  private coreMat: THREE.MeshBasicMaterial;
  private seamMat: THREE.MeshStandardMaterial;
  private coreLight: THREE.PointLight;
  opened = false;
  constructor() {
    const H = 0.56, R = 0.215;
    const prof: THREE.Vector2[] = [];
    for (let i = 0; i <= 28; i++) { const y = (i / 28) * H; const t = (y / H) * 2 - 1; const asym = 1 + 0.18 * (t * -1) * 0.5; prof.push(new THREE.Vector2(Math.max(0.001, R * Math.sqrt(Math.max(0, 1 - t * t)) * asym), y)); }
    const tex = canvasTexture(256, 256, (c, w, h) => {
      c.fillStyle = '#888e96'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 400; i++) { c.fillStyle = `rgba(${150 + Math.random() * 60},${150 + Math.random() * 60},${160 + Math.random() * 60},0.2)`; c.fillRect(Math.random() * w, Math.random() * h, 3, 1); }
      c.strokeStyle = 'rgba(20,24,30,0.7)'; c.lineWidth = 2;
      for (let i = 0; i < 6; i++) { const y = (i + 1) * (h / 7); c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
      c.strokeStyle = 'rgba(111,227,216,0.9)'; c.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) { const x = (i + 0.5) * (w / 4); c.beginPath(); c.moveTo(x - 10, 40); c.lineTo(x, 60); c.lineTo(x + 10, 40); c.moveTo(x, 70); c.lineTo(x, 150); c.arc(x, 170, 12, 0, 6.3); c.stroke(); }
    });
    const em = canvasTexture(256, 256, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.strokeStyle = '#fff'; c.lineWidth = 2; for (let i = 0; i < 4; i++) { const x = (i + 0.5) * (w / 4); c.beginPath(); c.moveTo(x - 10, 40); c.lineTo(x, 60); c.lineTo(x + 10, 40); c.moveTo(x, 70); c.lineTo(x, 150); c.arc(x, 170, 12, 0, 6.3); c.stroke(); } for (let x = 0; x < 4; x++) c.fillRect(x * (w / 4) - 1, 0, 3, h); });
    this.seamMat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: em, emissive: 0x6fe3d8, emissiveIntensity: 0.15, metalness: 0.95, roughness: 0.28, side: THREE.DoubleSide });
    const baseGeo = new THREE.LatheGeometry(prof.filter((p) => p.y <= 0.075), 24); const base = new THREE.Mesh(baseGeo, this.seamMat); base.castShadow = true; this.group.add(base);
    const pivY = 0.07;
    for (let i = 0; i < 4; i++) {
      const phi0 = (i * Math.PI) / 2; const pc = phi0 + Math.PI / 4;
      const geo = new THREE.LatheGeometry(prof.filter((p) => p.y >= 0.07), 16, phi0, Math.PI / 2);
      const rB = prof.find((p) => p.y >= pivY)!.x;
      const piv = new THREE.Group(); piv.position.set(Math.sin(pc) * rB, pivY, Math.cos(pc) * rB);
      geo.translate(-piv.position.x, -pivY, -piv.position.z);
      const m = new THREE.Mesh(geo, this.seamMat); m.castShadow = true; piv.add(m); this.group.add(piv);
      this.petals.push({ pivot: piv, axis: new THREE.Vector3(Math.cos(pc), 0, -Math.sin(pc)) });
    }
    this.coreMat = new THREE.MeshBasicMaterial({ color: 0x9ff4ee, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, toneMapped: false });
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), this.coreMat); orb.position.y = 0.26; this.core.add(orb);
    this.core.position.y = 0; this.group.add(this.core);
    this.coreLight = new THREE.PointLight(0x7ff0e8, 0, 2.5, 2); this.coreLight.position.y = 0.3; this.group.add(this.coreLight);
  }
  setSeamGlow(v: number) { this.seamMat.emissiveIntensity = 0.15 + v * 1.6; }
  /** Panels unlock and swing open with an inner glow. */
  open(dur = 3): Promise<void> {
    this.opened = true;
    const s = { a: 0 };
    return new Promise((res) => {
      const tl = gsap.timeline({ onComplete: res });
      tl.to(this.seamMat, { emissiveIntensity: 1.8, duration: dur * 0.3 })
        .to(s, { a: 1, duration: dur * 0.7, ease: 'power2.inOut', onUpdate: () => { this.petals.forEach((p, i) => { const a = Math.max(0, Math.min(1, s.a * 1.2 - i * 0.05)); p.pivot.quaternion.setFromAxisAngle(p.axis, a * 1.22); }); } }, '>-0.1')
        .to(this.coreMat, { opacity: 0.55, duration: dur * 0.6 }, '<')
        .to(this.coreLight, { intensity: 1.8, duration: dur * 0.6 }, '<');
    });
  }
  update(_dt: number, t: number) { if (this.opened) { this.coreLight.intensity = 1.6 + Math.sin(t * 3) * 0.3; this.coreMat.opacity = 0.45 + Math.sin(t * 3) * 0.08; } }
  dispose() { this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); }); this.seamMat.dispose(); this.coreMat.dispose(); }
}
