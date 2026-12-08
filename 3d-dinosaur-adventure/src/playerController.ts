import * as THREE from 'three';
import { GAME, angleDiff, damp, dampAngle } from './config';
import type { Human } from './characterAnimator';
import type { InputManager } from './inputManager';
import type { CollisionManager } from './collisionManager';
import type { AudioManager } from './audioManager';
import type { ParticleManager } from './particleManager';

const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _d = new THREE.Vector3();

/** Third-person character controller with smooth acceleration, natural turning and jumping. */
export class PlayerController {
  heading = Math.PI;
  readonly vel = new THREE.Vector3();
  private vy = 0; grounded = true;
  speed = 0;
  private prevHeading = Math.PI;
  surface: 'wood' | 'grass' | 'stone' = 'grass';
  constructor(readonly human: Human, private audio: AudioManager, private particles: ParticleManager) {
    human.body.onFootstep = () => {
      if (this.speed < 0.5 || !this.grounded) return;
      this.audio.footstep(this.surface, Math.min(1, 0.4 + this.speed * 0.12));
      if (this.speed > 4) this.particles.burstDust(this.human.root.position, 1, 0.5, 0.25, 0x9a8b6c, 0.9, 0.5);
    };
  }
  get position() { return this.human.root.position; }
  teleport(p: THREE.Vector3, heading: number) { this.human.root.position.copy(p); this.heading = this.prevHeading = heading; this.vel.set(0, 0, 0); this.vy = 0; this.human.root.rotation.set(0, heading, 0); this.speed = 0; }

  update(dt: number, input: InputManager, camYaw: number, col: CollisionManager) {
    const root = this.human.root; const p = root.position;
    _f.set(Math.sin(camYaw), 0, Math.cos(camYaw)); _r.set(-Math.cos(camYaw), 0, Math.sin(camYaw));
    const mag = Math.min(1, Math.hypot(input.move.x, input.move.y));
    _d.set(0, 0, 0).addScaledVector(_f, input.move.y).addScaledVector(_r, input.move.x);
    if (_d.lengthSq() > 0) _d.normalize();
    const target = (input.run ? GAME.runSpeed : GAME.walkSpeed) * mag;
    const k = target > this.speed ? 7 : 9;
    this.vel.x = damp(this.vel.x, _d.x * target, k, dt); this.vel.z = damp(this.vel.z, _d.z * target, k, dt);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    if (this.speed > 0.25) this.heading = dampAngle(this.heading, Math.atan2(this.vel.x, this.vel.z), this.speed > 3 ? 9 : 12, dt);
    p.x += this.vel.x * dt; p.z += this.vel.z * dt;
    col.resolve(p, GAME.playerRadius);
    const g = col.ground(p.x, p.z);
    if (this.grounded && input.consume('Space')) { this.vy = 5.2; this.grounded = false; this.audio.sfx('cloth', 0.6); }
    if (!this.grounded) { this.vy -= 14 * dt; p.y += this.vy * dt; if (p.y <= g) { p.y = g; this.vy = 0; this.grounded = true; this.audio.sfx('footstep_grass', 0.9); } }
    else p.y = damp(p.y, g, 22, dt);
    const turn = angleDiff(this.prevHeading, this.heading) / Math.max(dt, 1e-3); this.prevHeading = this.heading;
    root.rotation.y = this.heading;
    this.human.body.setLocomotion(this.grounded ? this.speed : this.speed * 0.4, Math.max(-3, Math.min(3, turn)));
    this.human.express(this.speed > 4 ? 'determined' : 'relaxed', 0.7);
  }
}
