import * as THREE from 'three';
import type { WildDino } from './dinosaurSystem';
import type { UIManager } from './uiManager';
import type { AudioManager } from './audioManager';
import type { CardInventory } from './cardSystem';
import { damp, dampAngle } from './config';

/** Glowing yellow arrow above the player pointing at the active objective (+ arrival marker). */
export class ObjectiveArrow {
  readonly group = new THREE.Group();
  private arrow = new THREE.Group();
  private diamond: THREE.Mesh;
  private yaw = 0; private pitch = 0; private t = 0; private dist = 0; private snap = true;
  constructor(scene: THREE.Object3D) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffcf3f, toneMapped: false, depthTest: false, transparent: true, opacity: 0.95 });
    const glow = new THREE.MeshBasicMaterial({ color: 0xffcf3f, toneMapped: false, depthTest: false, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.1, 0.62), mat); shaft.position.z = -0.28;
    const tipG = new THREE.ConeGeometry(0.3, 0.56, 4); tipG.rotateX(Math.PI / 2);
    const tip = new THREE.Mesh(tipG, mat); tip.rotation.y = Math.PI / 4; tip.position.z = 0.26;
    const halo = new THREE.Mesh(tipG.clone(), glow); halo.scale.setScalar(1.45); halo.rotation.y = Math.PI / 4; halo.position.z = 0.26;
    this.arrow.rotation.order = 'YXZ';
    this.arrow.add(shaft, tip, halo);
    this.group.add(this.arrow);
    this.diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.34), new THREE.MeshBasicMaterial({ color: 0xffcf3f, toneMapped: false, depthTest: false, transparent: true, opacity: 0.75 }));
    this.diamond.visible = false;
    this.group.add(this.diamond);
    this.group.renderOrder = 900;
    scene.add(this.group);
  }
  /** New objective: keep the turn smooth but refresh the distance readout immediately. */
  retarget() { this.snap = true; }
  update(dt: number, player: THREE.Vector3, marker: THREE.Vector3 | null): number | null {
    if (!marker) { this.group.visible = false; return null; }
    this.group.visible = true;
    this.t += dt;
    const dx = marker.x - player.x, dy = marker.y - player.y, dz = marker.z - player.z;
    const horiz = Math.max(0.01, Math.hypot(dx, dz));
    this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 5, dt);
    this.pitch = damp(this.pitch, Math.max(-0.5, Math.min(0.5, -Math.atan2(dy, horiz) * 0.5)), 5, dt);
    this.dist = this.snap ? marker.distanceTo(player) : damp(this.dist, marker.distanceTo(player), 4, dt);
    this.snap = false;
    this.arrow.position.set(player.x, player.y + 2.25, player.z);
    this.arrow.rotation.set(this.pitch, this.yaw, 0);
    const near = this.dist < 10;
    this.arrow.scale.setScalar(1 + (near ? 0.1 * Math.sin(this.t * 6) : 0.03 * Math.sin(this.t * 2.6)));
    this.diamond.visible = near;
    this.diamond.position.set(marker.x, marker.y + 0.55 + Math.sin(this.t * 2.2) * 0.12, marker.z);
    this.diamond.rotation.y = this.t * 1.6;
    this.diamond.scale.setScalar(0.9 + 0.18 * Math.sin(this.t * 5));
    return this.dist;
  }
  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
  }
}

export interface Landmarks {
  explore: THREE.Vector3; valley: THREE.Vector3; observe: THREE.Vector3; herd: THREE.Vector3[];
  trike: WildDino | null; card: THREE.Vector3; gate: THREE.Vector3;
}
export const MISSION_NAME = 'THE FIRST EXPEDITION';
const STAGES = [
  { text: 'Explore the gateway area', hint: 'Follow the trail away from the gateway.' },
  { text: 'Discover the first prehistoric valley', hint: 'Head north toward the overlook.' },
  { text: 'Observe the dinosaurs in their natural habitat', hint: 'Stay near the herd and watch quietly.' },
  { text: 'Approach the wild Triceratops', hint: 'Walk slowly — never run toward a territorial dinosaur.' },
  { text: 'Search for the hidden dinosaur card', hint: 'Look for a glowing shimmer near the rocks.' },
  { text: 'Return to the expedition entrance', hint: 'The gateway is south of the valley.' },
];

/** First mission: linear objectives driven by player position and wild dinosaur states. */
export class MissionSystem {
  stage = -1; complete = false;
  private lm: Landmarks | null = null;
  private timer = 0; private warnT = 0;
  private arrow: ObjectiveArrow | null = null;
  onCardCollected: (() => void) | null = null;
  onComplete: (() => void) | null = null;
  cardTaken = false;
  constructor(private ui: UIManager, private audio: AudioManager, private inv: CardInventory) {}

  start(lm: Landmarks, scene?: THREE.Object3D) {
    this.lm = lm; this.stage = -1; this.complete = false; this.cardTaken = false;
    this.arrow?.dispose();
    this.arrow = scene ? new ObjectiveArrow(scene) : null;
    this.advance(0);
  }
  private advance(to: number) {
    this.stage = to; this.timer = 0; this.arrow?.retarget();
    if (to < STAGES.length) { this.ui.objective(MISSION_NAME, STAGES[to].text); if (to > 0) { this.ui.toast('OBJECTIVE COMPLETE', 2); this.audio.sfx('beep_ok', 0.6); } }
  }
  get marker(): THREE.Vector3 | null {
    const l = this.lm; if (!l || this.complete) return null;
    switch (this.stage) {
      case 0: return l.explore; case 1: return l.valley; case 2: return l.observe;
      case 3: return l.trike ? l.trike.dino.root.position : null; case 4: return l.card; case 5: return l.gate; default: return null;
    }
  }
  /** Contextual interaction prompt (returns null when nothing to interact with). */
  prompt(player: THREE.Vector3): string | null {
    const l = this.lm; if (!l) return null;
    if (this.stage === 4 && player.distanceTo(l.card) < 2.6) return 'E — COLLECT DINOSAUR CARD';
    return null;
  }
  interact(player: THREE.Vector3): boolean {
    const l = this.lm; if (!l) return false;
    if (this.stage === 4 && player.distanceTo(l.card) < 2.6) { this.cardTaken = true; this.inv.add('triceratops'); this.audio.sfx('pickup'); this.audio.sfx('success', 0.7); this.ui.toast('NEW CARD: TRICERATOPS', 3.5); this.onCardCollected?.(); this.advance(5); return true; }
    return false;
  }
  update(dt: number, player: THREE.Vector3, speed: number) {
    const l = this.lm; if (!l) return;
    const flat = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
    const m = this.complete ? null : this.marker;
    const shown = this.arrow ? this.arrow.update(dt, player, m) : (m ? player.distanceTo(m) : null);
    if (this.complete) return;
    this.timer += dt;
    this.ui.objectiveDistance(m ? (shown ?? player.distanceTo(m)) : null);
    switch (this.stage) {
      case 0: if (flat(player, l.explore) < 7) this.advance(1); break;
      case 1: if (flat(player, l.valley) < 7) { this.ui.toast('THE VALLEY OF FIRST LIGHT', 3.5); this.advance(2); } break;
      case 2: {
        const near = flat(player, l.observe) < 16 || l.herd.some((h) => flat(player, h) < 20);
        if (near && speed < 3.2) this.timer += 0; else if (!near) this.timer = 0;
        if (near && this.timer > 6) this.advance(3);
        else if (near) this.ui.objectiveDistance(null);
        break;
      }
      case 3: {
        const t = l.trike; if (!t) { this.advance(4); break; }
        this.warnT -= dt;
        if (t.state === 'alert' && this.warnT <= 0) { this.ui.toast('IT FEELS THREATENED — WALK SLOWLY', 2.6); this.warnT = 6; }
        if (t.state === 'calm') { this.ui.toast('THE TRICERATOPS TRUSTS YOU', 3.2); this.audio.sfx('dino_purr', 0.8); this.advance(4); }
        break;
      }
      case 5: if (flat(player, l.gate) < 6) { this.complete = true; this.ui.objectiveDistance(null); this.audio.sfx('success'); this.onComplete?.(); } break;
    }
  }
}
