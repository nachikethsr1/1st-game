import * as THREE from 'three';
import { clamp, dampAngle, TAU } from './config';
import type { Velociraptor } from './dinosaurSystem';
import type { AudioManager } from './audioManager';
import type { EffectManager } from './effectManager';
import type { CollisionManager } from './collisionManager';

type Mode = 'idle' | 'follow' | 'goto' | 'charge' | 'scripted';
const _v = new THREE.Vector3(), _dir = new THREE.Vector3();

/** Behaviour for the player's Velociraptor: companion following, scripted moves and the Wind Charge. */
export class RaptorAI {
  mode: Mode = 'idle';
  heading = 0;
  private target = new THREE.Vector3(); private stopDist = 0.5; private speedWant = 1.4;
  private arrive: (() => void) | null = null;
  private chargeDir = new THREE.Vector3(); private chargeLeft = 0; private chargeDone: (() => void) | null = null;
  private idleT = 8 + Math.random() * 8;
  ground: (x: number, z: number) => number = () => 0;
  col: CollisionManager | null = null;
  followTarget: THREE.Object3D | null = null;
  followSpeed = 0;
  private soundT = 0;
  constructor(readonly dino: Velociraptor, private audio: AudioManager, private fx: EffectManager) {
    dino.onAction = (a) => {
      if (a === 'roar') this.audio.sfx('dino_roar', 0.9);
      else if (a === 'sniff') this.audio.sfx('dino_sniff', 0.8);
      else if (a === 'curious' || a === 'happy') this.audio.sfx('dino_chirp', 0.8);
      else if (a === 'warn') this.audio.sfx('dino_hiss', 0.8);
      else if (a === 'nuzzle') this.audio.sfx('dino_purr', 0.7);
    };
  }
  get pos() { return this.dino.root.position; }
  place(p: THREE.Vector3, heading: number) { this.dino.root.position.set(p.x, this.ground(p.x, p.z), p.z); this.heading = heading; this.dino.root.rotation.y = heading; this.dino.setMotion(0); }
  idle() { this.mode = 'idle'; this.dino.setMotion(0); }
  follow(t: THREE.Object3D) { this.followTarget = t; this.mode = 'follow'; }
  /** Walk/run to a point; resolves on arrival. */
  goTo(p: THREE.Vector3, speed = 1.4, stop = 0.4): Promise<void> {
    this.target.copy(p); this.speedWant = speed; this.stopDist = stop; this.mode = 'goto';
    return new Promise((res) => { this.arrive = res; });
  }
  faceTo(p: THREE.Vector3) { this.heading = Math.atan2(p.x - this.pos.x, p.z - this.pos.z); }
  /** Wind Charge: a powerful dash along `dir`. */
  charge(dir: THREE.Vector3, dist = 16): Promise<void> {
    this.mode = 'charge'; this.chargeDir.copy(dir).setY(0).normalize(); this.chargeLeft = dist; this.heading = Math.atan2(this.chargeDir.x, this.chargeDir.z);
    this.dino.play('charge', dist / 11 + 0.9); this.audio.sfx('wind_charge', 1);
    return new Promise((res) => { this.chargeDone = res; });
  }
  get charging() { return this.mode === 'charge'; }

  update(dt: number) {
    const d = this.dino; const p = d.root.position;
    let speed = 0;
    switch (this.mode) {
      case 'follow': {
        const o = this.followTarget; if (!o) break;
        _v.copy(o.position).sub(p); _v.y = 0; const dist = _v.length();
        const want = Math.atan2(_v.x, _v.z);
        if (dist > 3.6) { speed = clamp((dist - 2.4) * 1.5, 0.9, 6.8); this.heading = dampAngle(this.heading, want, 5, dt); d.lookAt(null); this.idleT = 6; }
        else if (dist < 1.8) { speed = 0; this.heading = dampAngle(this.heading, want, 3, dt); }
        else { speed = this.followSpeed > 0.5 ? Math.max(0.8, this.followSpeed * 0.9) : 0; this.heading = dampAngle(this.heading, want, this.followSpeed > 0.5 ? 4 : 1.5, dt); }
        if (speed === 0) { d.lookAt(o.position.clone().add(_v.set(0, 1.5, 0))); this.idleT -= dt; if (this.idleT <= 0 && !d.acting) { this.idleT = 9 + Math.random() * 10; d.play(Math.random() < 0.5 ? 'sniff' : 'curious', 1.8); } }
        break;
      }
      case 'goto': {
        _v.copy(this.target).sub(p); _v.y = 0; const dist = _v.length();
        this.heading = dampAngle(this.heading, Math.atan2(_v.x, _v.z), 4, dt);
        speed = dist > this.stopDist ? Math.min(this.speedWant, Math.max(0.5, dist * 1.5)) : 0;
        if (dist <= this.stopDist) { this.mode = 'scripted'; const a = this.arrive; this.arrive = null; a?.(); }
        break;
      }
      case 'charge': {
        speed = 11; _dir.copy(this.chargeDir);
        this.heading = dampAngle(this.heading, Math.atan2(_dir.x, _dir.z), 14, dt);
        this.fx.windChargeTick(p, _dir, p.y);
        this.chargeLeft -= 11 * dt;
        if (this.chargeLeft <= 0) { this.fx.windImpact(p, p.y); this.mode = 'scripted'; const c = this.chargeDone; this.chargeDone = null; this.audio.sfx('dino_roar', 0.5); c?.(); }
        break;
      }
      default: break;
    }
    d.setMotion(speed, 0);
    d.root.rotation.y = this.heading;
    d.update(dt, performance.now() / 1000);
    p.x += Math.sin(this.heading) * d.speed * dt; p.z += Math.cos(this.heading) * d.speed * dt;
    if (this.col) this.col.resolve(p, d.radius * 0.8);
    p.y = this.ground(p.x, p.z);
    this.soundT -= dt; void TAU;
  }
}
