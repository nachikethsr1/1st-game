import * as THREE from 'three';
import gsap from 'gsap';
import { clamp, dampAngle, damp } from './config';
import type { CollisionManager } from './collisionManager';
import type { InputManager } from './inputManager';

type V3 = THREE.Vector3 | [number, number, number];
const toV = (v: V3) => (Array.isArray(v) ? new THREE.Vector3(v[0], v[1], v[2]) : v);

/** Director-controlled camera: rails, dollies, tracking, orbits, handheld motion and event shake. */
export class CinematicCamera {
  readonly pos = new THREE.Vector3(0, 2, 10);
  readonly look = new THREE.Vector3();
  fov = 45;
  handheld = 0.35;
  tracker: (() => void) | null = null;
  private shakeAmp = 0;
  private lastFov = -1;
  private noise = new THREE.Vector3();
  private lookNoise = new THREE.Vector3();
  private tweens: gsap.core.Tween[] = [];
  constructor(readonly camera: THREE.PerspectiveCamera) {}

  cut(p: V3, l: V3, fov?: number) {
    this.kill();
    this.pos.copy(toV(p)); this.look.copy(toV(l)); if (fov) this.fov = fov;
    this.tracker = null;
  }
  /** Smoothly move position / look target / fov. Resolves when finished. */
  move(o: { pos?: V3; look?: V3; fov?: number; dur: number; ease?: string; lookDur?: number }): Promise<void> {
    const ease = o.ease ?? 'power2.inOut';
    const ps: Array<Promise<void>> = [];
    const mk = (target: object, vars: gsap.TweenVars) => ps.push(new Promise<void>((res) => { this.tweens.push(gsap.to(target, { ...vars, ease, onComplete: res })); }));
    if (o.pos) { const p = toV(o.pos); mk(this.pos, { x: p.x, y: p.y, z: p.z, duration: o.dur }); }
    if (o.look) { const l = toV(o.look); mk(this.look, { x: l.x, y: l.y, z: l.z, duration: o.lookDur ?? o.dur }); }
    if (o.fov !== undefined) mk(this as unknown as object, { fov: o.fov, duration: o.dur });
    return ps.length ? Promise.all(ps).then(() => undefined) : Promise.resolve();
  }
  /** Orbit around a centre using polar interpolation. */
  orbit(center: V3, radius: number, a0: number, a1: number, height0: number, height1: number, dur: number, lookOffsetY = 0, ease = 'sine.inOut'): Promise<void> {
    const c = toV(center).clone(); const s = { a: a0, h: height0, r: radius };
    return new Promise<void>((res) => {
      this.tracker = null;
      this.tweens.push(gsap.to(s, {
        a: a1, h: height1, duration: dur, ease, onComplete: res,
        onUpdate: () => { this.pos.set(c.x + Math.sin(s.a) * s.r, c.y + s.h, c.z + Math.cos(s.a) * s.r); this.look.set(c.x, c.y + lookOffsetY, c.z); },
      }));
    });
  }
  shake(amp: number, dur: number) {
    this.shakeAmp = Math.max(this.shakeAmp, amp);
    const s = { v: amp };
    gsap.to(s, { v: 0, duration: dur, ease: 'power2.out', onUpdate: () => { this.shakeAmp = s.v; } });
  }
  kill() { this.tweens.forEach((t) => t.kill()); this.tweens.length = 0; gsap.killTweensOf(this); gsap.killTweensOf(this.pos); gsap.killTweensOf(this.look); this.shakeAmp = 0; }

  update(_dt: number, t: number) {
    if (this.tracker) this.tracker();
    const h = this.handheld * 0.012, s = this.shakeAmp;
    this.noise.set(Math.sin(t * 1.3) * h + Math.sin(t * 17.3) * s * 0.06 * Math.sign(Math.sin(t * 31)), Math.sin(t * 1.7 + 1) * h + Math.sin(t * 23.1) * s * 0.08, Math.sin(t * 0.9 + 2) * h);
    this.lookNoise.set(Math.sin(t * 1.1 + 3) * h * 2, Math.sin(t * 1.5) * h * 2, 0);
    const c = this.camera;
    c.position.copy(this.pos).add(this.noise);
    c.lookAt(this.look.x + this.lookNoise.x, this.look.y + this.lookNoise.y, this.look.z);
    if (s > 0.001) c.rotateZ(Math.sin(t * 40) * s * 0.012);
    if (this.fov !== this.lastFov) { c.fov = this.fov; c.updateProjectionMatrix(); this.lastFov = this.fov; }
  }
}

/** Third-person follow camera with mouse/touch orbit, auto re-centre and ground avoidance. */
export class GameplayCamera {
  yaw = Math.PI; pitch = 0.28; dist = 4.6;
  private curDist = 4.6; private idle = 0;
  private pos = new THREE.Vector3(); private look = new THREE.Vector3(); private ready = false;
  private tmp = new THREE.Vector3();
  constructor(readonly camera: THREE.PerspectiveCamera) {}
  snapBehind(heading: number, target: THREE.Vector3) { this.yaw = heading; this.pitch = 0.3; this.ready = false; this.update(0.016, null, target, heading, 0, null, true); }
  update(dt: number, input: InputManager | null, target: THREE.Vector3, heading: number, speed: number, col: CollisionManager | null, snap = false) {
    if (input) {
      const sens = 0.0024;
      const moved = Math.abs(input.look.dx) + Math.abs(input.look.dy) > 0.5;
      this.yaw -= input.look.dx * sens; this.pitch = clamp(this.pitch + input.look.dy * sens, -0.15, 1.15);
      this.idle = moved ? 0 : this.idle + dt;
    }
    if (speed > 0.5 && this.idle > 1.4) this.yaw = dampAngle(this.yaw, heading, 1.6, dt);
    const fwdSpeed = clamp(speed / 5.5, 0, 1);
    const desiredDist = this.dist + fwdSpeed * 0.8;
    const lookY = 1.35;
    const tx = target.x, ty = target.y + lookY, tz = target.z;
    // shorten boom if terrain would clip the camera
    let d = desiredDist;
    for (let k = 0; k < 6; k++) {
      this.tmp.set(tx - Math.sin(this.yaw) * Math.cos(this.pitch) * d, ty + Math.sin(this.pitch) * d, tz - Math.cos(this.yaw) * Math.cos(this.pitch) * d);
      if (!col || this.tmp.y > col.ground(this.tmp.x, this.tmp.z) + 0.45) break;
      d *= 0.8;
    }
    this.curDist = snap ? d : damp(this.curDist, d, 6, dt);
    const cd = this.curDist;
    const wx = tx - Math.sin(this.yaw) * Math.cos(this.pitch) * cd, wy = ty + Math.sin(this.pitch) * cd, wz = tz - Math.cos(this.yaw) * Math.cos(this.pitch) * cd;
    if (!this.ready || snap) { this.pos.set(wx, wy, wz); this.look.set(tx, ty + 0.1, tz); this.ready = true; }
    else { const k = 1 - Math.exp(-14 * dt); this.pos.x += (wx - this.pos.x) * k; this.pos.y += (wy - this.pos.y) * k; this.pos.z += (wz - this.pos.z) * k; this.look.x += (tx - this.look.x) * k; this.look.y += (ty + 0.1 - this.look.y) * k; this.look.z += (tz - this.look.z) * k; }
    if (col) col.clampCameraAboveGround(this.pos, 0.5);
    this.camera.position.copy(this.pos); this.camera.lookAt(this.look);
    if (Math.abs(this.camera.fov - 55) > 0.01) { this.camera.fov = 55; this.camera.updateProjectionMatrix(); }
  }
}
