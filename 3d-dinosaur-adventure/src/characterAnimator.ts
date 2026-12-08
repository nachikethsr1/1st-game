import * as THREE from 'three';
import gsap from 'gsap';
import { clamp, damp, lerp, smoothstep, TAU } from './config';
import type { Expression } from './config';
import { buildHumanoid, DIMS } from './humanoidBuilder';
import type { HumanKind, HumanRig } from './humanoidBuilder';
import { FacialAnimator } from './facialAnimator';

type PoseData = Record<string, number>;
const DEF: PoseData = {
  hipsY: 0.95, hipsZ: 0, spineX: 0.02, spineZ: 0, spineY: 0, chestX: 0, neckX: -0.02, headX: 0, shrug: 0,
  fLx: 0.1, fLz: 0.02, fLy: 0, fRx: -0.1, fRz: -0.02, fRy: 0,
  Lsx: 0.05, Lsz: 0.1, Lsy: 0, Lex: 0.25, Ley: 0, Lwx: 0, Lwz: 0, Lc: 0.35,
  Rsx: 0.05, Rsz: 0.1, Rsy: 0, Rex: 0.25, Rey: 0, Rwx: 0, Rwz: 0, Rc: 0.35,
};
const P = (o: PoseData): PoseData => ({ ...DEF, ...o });
const arms = (sx: number, sz: number, ex: number, c = 0.4, extra: PoseData = {}): PoseData => ({
  Lsx: sx, Lsz: sz, Lex: ex, Lc: c, Rsx: sx, Rsz: sz, Rex: ex, Rc: c, ...extra,
});
export type PoseName =
  | 'stand' | 'sitRelaxed' | 'sitUpright' | 'sitLean' | 'sitSlump' | 'standSurprised' | 'standExcited' | 'standDisappointed'
  | 'standThink' | 'kneel' | 'bendDown' | 'standHandsUp' | 'standArmsCrossed' | 'standExamine' | 'standStartled' | 'standAwe';

const POSES: Record<PoseName, PoseData> = {
  stand: P({}),
  sitRelaxed: P({ hipsY: 0.52, hipsZ: -0.13, spineX: -0.12, chestX: -0.03, neckX: 0.12, fLx: 0.15, fLz: 0.44, fRx: -0.15, fRz: 0.4, ...arms(0.3, 0.22, 0.95, 0.45, { Rsx: 0.62, Rsz: 0.12, Rex: 1.35, Rwx: 0.15, Rc: 0.55, Lsz: 0.3 }) }),
  sitUpright: P({ hipsY: 0.52, hipsZ: -0.12, spineX: 0.1, neckX: -0.06, fLx: 0.15, fLz: 0.44, fRx: -0.15, fRz: 0.4, ...arms(0.5, 0.15, 1.0, 0.4) }),
  sitLean: P({ hipsY: 0.52, hipsZ: -0.05, spineX: 0.5, chestX: 0.18, neckX: -0.4, fLx: 0.15, fLz: 0.44, fRx: -0.15, fRz: 0.4, ...arms(0.7, 0.2, 1.5, 0.5) }),
  sitSlump: P({ hipsY: 0.5, hipsZ: -0.12, spineX: 0.28, chestX: 0.12, neckX: 0.05, shrug: -0.15, fLx: 0.15, fLz: 0.44, fRx: -0.15, fRz: 0.4, ...arms(0.28, 0.2, 0.85, 0.35) }),
  standSurprised: P({ spineX: -0.1, neckX: 0.05, shrug: 0.15, ...arms(0.35, 0.38, 1.0, 0.3) }),
  standStartled: P({ spineX: -0.16, chestX: -0.06, neckX: 0.1, shrug: 0.3, hipsY: 0.93, ...arms(0.5, 0.5, 1.2, 0.5) }),
  standExcited: P({ spineX: 0.04, ...arms(0.95, 0.35, 1.4, 0.85) }),
  standDisappointed: P({ spineX: 0.14, chestX: 0.1, neckX: 0.22, shrug: -0.15, ...arms(0.02, 0.07, 0.15, 0.25) }),
  standThink: P({ spineX: 0.03, Rsx: 0.95, Rsz: 0.0, Rex: 2.15, Rwx: -0.25, Rc: 0.5, Lsx: 0.5, Lsz: 0.0, Lex: 1.55, Lc: 0.4 }),
  standHandsUp: P({ spineX: -0.04, ...arms(0.7, 0.55, 1.1, 0.2) }),
  standArmsCrossed: P({ ...arms(0.65, -0.1, 1.95, 0.5) }),
  standExamine: P({ spineX: 0.12, neckX: 0.2, ...arms(0.55, 0.1, 1.55, 0.5) }),
  standAwe: P({ spineX: -0.04, neckX: 0.05, shrug: 0.05, ...arms(0.25, 0.2, 0.7, 0.3) }),
  kneel: P({ hipsY: 0.52, hipsZ: 0.02, spineX: 0.38, chestX: 0.1, neckX: -0.3, fLx: 0.12, fLz: 0.44, fRx: -0.1, fRz: -0.4, fRy: 0.26, ...arms(0.7, 0.18, 1.2, 0.5) }),
  bendDown: P({ hipsY: 0.76, hipsZ: -0.16, spineX: 0.85, chestX: 0.15, neckX: -0.5, fLx: 0.11, fLz: 0.05, fRx: -0.11, fRz: -0.02, ...arms(1.15, 0.15, 0.35, 0.5) }),
};

const GESTURES: Record<string, PoseData> = {
  open: { Rsx: 0.8, Rsz: 0.3, Rex: 1.25, Rwx: -0.1, Rc: 0.2, Lsx: 0.55, Lsz: 0.25, Lex: 1.2, Lc: 0.25 },
  emphR: { Rsx: 0.92, Rsz: 0.12, Rex: 1.0, Rwx: 0.2, Rc: 0.5 },
  emphL: { Lsx: 0.92, Lsz: 0.12, Lex: 1.0, Lwx: 0.2, Lc: 0.5 },
  shrug: { Lsx: 0.35, Lsz: 0.45, Lex: 1.5, Lc: 0.2, Rsx: 0.35, Rsz: 0.45, Rex: 1.5, Rc: 0.2, shrug: 0.35 },
  chest: { Rsx: 0.78, Rsz: -0.05, Rex: 2.0, Rc: 0.15 },
  point: { Rsx: 1.35, Rsz: 0.1, Rex: 0.35, Rc: 1 },
  think: { Rsx: 0.95, Rsz: 0, Rex: 2.15, Rwx: -0.25, Rc: 0.5, Lsx: 0.5, Lsz: 0, Lex: 1.55, Lc: 0.4 },
  headScratch: { Rsx: 1.5, Rsz: 0.5, Rex: 1.9, Rwx: -0.2, Rc: 0.5 },
  wave: { Rsx: 1.4, Rsz: 0.55, Rex: 0.8, Rc: 0.1 },
};
const TALK_GESTURES = ['open', 'emphR', 'emphL', 'open', 'chest', 'shrug', 'emphR'];

type HandMode = 'default' | 'open' | 'point' | 'hold' | 'pinch' | 'fist' | 'remote';
const MODES: Record<Exclude<HandMode, 'default'>, number[]> = {
  open: [0.05, 0.02, 0.02, 0.04, 0.06], point: [0.5, 0.0, 0.95, 0.95, 0.95], hold: [0.5, 0.55, 0.6, 0.6, 0.62],
  pinch: [0.5, 0.5, 0.28, 0.22, 0.2], fist: [0.75, 0.95, 0.95, 0.95, 0.95], remote: [0.4, 0.4, 0.62, 0.72, 0.72],
};
const FINGER_BIAS = [0, 0, 0.04, 0.1, 0.16];

export interface IKState { target: (() => THREE.Vector3) | null; weight: number; pole: THREE.Vector3 }

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _e = new THREE.Euler();

/** Pose-blended skeletal animation with procedural locomotion, leg/arm IK, look-at and secondary motion. */
export class CharacterAnimator {
  private cur: PoseData = { ...DEF };
  private target: PoseData = { ...DEF };
  private lambda = 4;
  poseName: PoseName = 'stand';
  private gest: { pose: PoseData; t: number; dur: number } | null = null;
  private gestCool = 1.5;
  talking = false;
  private speedTarget = 0; private spd = 0; private turn = 0; private turnS = 0;
  private phase = 0; private wb = 0; private rb = 0;
  private lookTarget: (() => THREE.Vector3) | null = null; private lookW = 0; private lookWTarget = 0;
  private hYaw = 0; private hPitch = 0; private eYaw = 0; private ePitch = 0;
  readonly ik: [IKState, IKState] = [
    { target: null, weight: 0, pole: new THREE.Vector3(0.5, -0.7, -0.5) },
    { target: null, weight: 0, pole: new THREE.Vector3(-0.5, -0.7, -0.5) },
  ];
  private modes: [HandMode, HandMode] = ['default', 'default'];
  private curl: [Float32Array, Float32Array] = [new Float32Array(5).fill(0.35), new Float32Array(5).fill(0.35)];
  onFootstep: ((side: 0 | 1) => void) | null = null;
  private lastStepCount: [number, number] = [0, 0];
  private breathRate = 1.25;
  private hairVel = 0; private prevHeadPitch = 0;

  constructor(private rig: HumanRig, private face: FacialAnimator) {
    rig.upperArm.forEach((u) => (u.rotation.order = 'XZY'));
    rig.thigh.forEach((u) => (u.rotation.order = 'ZXY'));
    this.snapTo('stand');
  }

  /** Blend to a named pose. `seconds` controls how long the transition takes. */
  setPose(name: PoseName, seconds = 0.8) {
    this.poseName = name; this.target = { ...POSES[name] }; this.lambda = 3.2 / Math.max(0.05, seconds);
  }
  snapTo(name: PoseName) { this.poseName = name; this.target = { ...POSES[name] }; this.cur = { ...POSES[name] }; }
  gesture(name: keyof typeof GESTURES | string, dur = 1.5) {
    const g = GESTURES[name]; if (!g) return;
    this.gest = { pose: g, t: 0, dur };
    if (name === 'point') this.setHandMode(1, 'point');
  }
  setHandMode(side: 0 | 1, mode: HandMode) { this.modes[side] = mode; }
  setLocomotion(speed: number, turn = 0) { this.speedTarget = speed; this.turn = turn; }
  get speed() { return this.spd; }
  lookAt(target: (() => THREE.Vector3) | THREE.Vector3 | null, weight = 1) {
    this.lookTarget = target ? (typeof target === 'function' ? target : () => target) : null;
    this.lookWTarget = target ? weight : 0;
  }
  /** Reach a hand toward a world-space target (IK). Weight is tweened. */
  reach(side: 0 | 1, target: (() => THREE.Vector3) | THREE.Vector3 | null, weight = 1, dur = 0.7) {
    const ik = this.ik[side];
    if (target) ik.target = typeof target === 'function' ? target : () => target;
    gsap.killTweensOf(ik);
    gsap.to(ik, { weight, duration: dur, ease: 'power2.inOut', onComplete: () => { if (weight === 0) ik.target = null; } });
  }
  releaseHands(dur = 0.6) { this.reach(0, null, 0, dur); this.reach(1, null, 0, dur); }
  setBreathRate(r: number) { this.breathRate = r; }

  worldHand(side: 0 | 1, out = new THREE.Vector3()) { return this.rig.hand[side].grip.getWorldPosition(out); }

  update(dt: number, t: number) {
    const rig = this.rig;
    // ---- gesture overlay & auto talk gestures
    let gw = 0;
    if (this.gest) {
      this.gest.t += dt;
      const k = this.gest.t / this.gest.dur;
      gw = k < 0.25 ? smoothstep(0, 0.25, k) : 1 - smoothstep(0.7, 1, k);
      if (k >= 1) { this.gest = null; this.modes = this.modes.map((m) => (m === 'point' ? 'default' : m)) as [HandMode, HandMode]; }
    } else if (this.talking && this.face.isSpeaking && this.wb < 0.2 && this.ik[0].weight + this.ik[1].weight < 0.1) {
      this.gestCool -= dt;
      if (this.gestCool <= 0) { this.gesture(TALK_GESTURES[Math.floor(Math.random() * TALK_GESTURES.length)], 1.1 + Math.random() * 0.8); this.gestCool = 0.5 + Math.random() * 1.4; }
    }
    // ---- pose blending
    const lam = this.lambda;
    for (const k of Object.keys(this.target)) {
      let tv = this.target[k];
      if (gw > 0 && this.gest && k in this.gest.pose) tv = lerp(tv, this.gest.pose[k], gw);
      this.cur[k] = damp(this.cur[k], tv, k.startsWith('sp') || k === 'hipsY' ? lam : lam * 1.2, dt);
    }
    const c = this.cur;

    // ---- locomotion
    this.spd = damp(this.spd, this.speedTarget, this.speedTarget > this.spd ? 5 : 7, dt);
    if (this.spd < 0.02 && this.speedTarget === 0) this.spd = 0;
    this.wb = smoothstep(0.05, 0.55, this.spd); this.rb = smoothstep(2.8, 4.4, this.spd);
    this.turnS = damp(this.turnS, this.turn, 6, dt);
    const D = lerp(1.4, 3.1, this.rb);
    this.phase += (this.spd * dt) / D;
    const wb = this.wb, rb = this.rb;
    const uL = ((this.phase % 1) + 1) % 1, uR = (((this.phase + 0.5) % 1) + 1) % 1;
    const stanceF = lerp(0.62, 0.4, rb);
    const A = (stanceF * D) / 2;
    const swingH = lerp(0.075, 0.17, rb);
    const footFor = (u: number) => {
      let z: number, lift = 0, toe = 0;
      if (u < stanceF) { z = A - (2 * A * u) / stanceF; toe = 0.5 * smoothstep(0.8, 1, u / stanceF); }
      else { const s = (u - stanceF) / (1 - stanceF); z = -A + 2 * A * smoothstep(0, 1, s); lift = Math.sin(Math.PI * s) * swingH; toe = (1 - smoothstep(0, 0.35, s)) * 0.55 - smoothstep(0.78, 1, s) * 0.3; }
      return { z, lift, toe, n: z / A };
    };
    const fl = footFor(uL), fr = footFor(uR);
    if (wb > 0.25 && this.onFootstep) {
      const cl = Math.floor(this.phase), cr = Math.floor(this.phase + 0.5);
      if (cl !== this.lastStepCount[0]) { this.lastStepCount[0] = cl; this.onFootstep(0); }
      if (cr !== this.lastStepCount[1]) { this.lastStepCount[1] = cr; this.onFootstep(1); }
    } else { this.lastStepCount[0] = Math.floor(this.phase); this.lastStepCount[1] = Math.floor(this.phase + 0.5); }

    const bob = Math.cos(TAU * 2 * (uL - 0.3)) * lerp(0.018, 0.045, rb) * wb;
    const hipsY = c.hipsY + bob - wb * 0.02;
    const hipsZ = c.hipsZ;
    rig.hips.position.set(0, hipsY, hipsZ);
    const sway = Math.sin(this.phase * TAU);
    rig.hips.rotation.set(0, sway * 0.1 * wb, Math.sin(this.phase * TAU * 2) * 0.02 * wb - this.turnS * 0.02);

    // ---- torso / breathing
    const br = Math.sin(t * this.breathRate * 1.6) * 0.5 + 0.5;
    const lean = (0.04 + 0.22 * rb) * wb;
    rig.spine.rotation.set(c.spineX + lean + br * 0.006, -sway * 0.07 * wb + c.spineY, c.spineZ - this.turnS * 0.05);
    rig.chest.rotation.set(c.chestX + br * 0.012, -sway * 0.06 * wb, 0);
    rig.chest.scale.set(1 + br * 0.006, 1 + br * 0.008, 1 + br * 0.012);

    // ---- look-at (head follows eyes with lag)
    this.lookW = damp(this.lookW, this.lookWTarget, 3, dt);
    let ty = 0, tp = 0;
    if (this.lookTarget && this.lookW > 0.01) {
      rig.head.getWorldPosition(_a);
      _b.copy(this.lookTarget());
      rig.root.worldToLocal(_b); rig.root.worldToLocal(_a);
      _b.sub(_a);
      // counter the sitting/stand yaw in body (root-local); yaw 0 = forward
      ty = clamp(Math.atan2(_b.x, _b.z), -1.5, 1.5);
      tp = clamp(Math.atan2(_b.y, Math.hypot(_b.x, _b.z)), -0.7, 0.7);
      if (Math.abs(ty) > 1.5) ty = 0;
    }
    ty *= this.lookW; tp *= this.lookW;
    const idleY = Math.sin(t * 0.37) * 0.04 + Math.sin(t * 0.91) * 0.02, idleP = Math.sin(t * 0.53 + 1) * 0.025;
    this.hYaw = damp(this.hYaw, clamp(ty * 0.78, -0.9, 0.9) + idleY, 4.2, dt);
    this.hPitch = damp(this.hPitch, tp * 0.7 + idleP, 4.2, dt);
    const pitchRate = (this.hPitch - this.prevHeadPitch) / Math.max(dt, 1e-4); this.prevHeadPitch = this.hPitch;
    this.hairVel = damp(this.hairVel, -pitchRate, 7, dt);
    this.eYaw = clamp(ty - this.hYaw * 0.9, -0.55, 0.55); this.ePitch = clamp(tp - this.hPitch * 0.9, -0.4, 0.4) + tp * 0.1;
    this.face.setEyes(this.eYaw, this.ePitch);
    rig.neck.rotation.set(c.neckX - this.hPitch * 0.45, this.hYaw * 0.4, -this.hYaw * 0.05 + this.turnS * 0.03);
    rig.head.rotation.set(c.headX - this.hPitch * 0.55, this.hYaw * 0.6, 0);
    rig.spine.rotation.y += this.hYaw * 0.1;
    rig.hairFringe.rotation.set(this.hairVel * 0.012 + Math.sin(t * 2.3) * 0.01 - spdLag(this.spd) * 0.06, 0, Math.sin(t * 1.7) * 0.01);
    if (rig.hairBack) rig.hairBack.rotation.set(this.hairVel * 0.02 + this.spd * 0.03, 0, Math.sin(t * 1.3) * 0.02);
    rig.shirtFlap.rotation.set(-this.spd * 0.025 + Math.sin(t * 1.9 + this.phase * 6) * 0.01 * (0.4 + wb), 0, 0);

    // ---- shoulders / arms FK
    const swing = lerp(0.32, 0.65, rb) * wb, elbowAdd = wb * (0.12 + rb * 1.0);
    for (const side of [0, 1] as const) {
      const s = side === 0 ? 1 : -1; const p = side === 0 ? 'L' : 'R';
      const nz = side === 0 ? fl.n : -fl.n; // opposite arm to same-side leg: left arm forward when left foot back
      const sx = c[p + 'sx'] - nz * swing * (1 - this.ik[side].weight * 0.9);
      const sz = c[p + 'sz'] + wb * 0.02;
      const shr = c.shrug + Math.max(0, sx) * 0.08 + br * 0.015;
      rig.clav[side].rotation.set(0, 0, s * shr * 0.35);
      rig.upperArm[side].rotation.set(-sx, s * c[p + 'sy'], s * sz);
      rig.foreArm[side].rotation.set(-(c[p + 'ex'] + elbowAdd + Math.max(0, nz) * 0.0), s * c[p + 'ey'], 0);
      rig.hand[side].wrist.rotation.set(c[p + 'wx'], 0, s * c[p + 'wz']);
      // fingers
      const mode = this.modes[side]; const arr = this.curl[side]; const base = c[p + 'c'];
      for (let f = 0; f < 5; f++) {
        const tgt = mode === 'default' ? clamp(base + FINGER_BIAS[f] + (f === 0 ? -0.1 : 0), 0, 1) : MODES[mode][f];
        arr[f] = damp(arr[f], tgt, 14, dt);
        const ch = rig.hand[side].fingers[f]; const cu = arr[f];
        if (f === 0) {
          ch[0].rotation.set(-0.55 + cu * 0.15, 0, -s * (0.1 + cu * 0.85));
          ch[1].rotation.set(0, 0, -s * cu * 0.7);
        } else {
          ch[0].rotation.z = -s * cu * 1.3; ch[1].rotation.z = -s * cu * 1.55; ch[2].rotation.z = -s * cu * 1.0;
          ch[0].rotation.x = (f - 2.5) * 0.04 * (1 - cu);
        }
      }
    }

    // ---- leg IK
    const stand = { x: 1, y: 1 };
    void stand;
    const lx = lerp(c.fLx, 0.075, wb), rx = lerp(c.fRx, -0.075, wb);
    const lz = lerp(c.fLz, fl.z, wb), rz = lerp(c.fRz, fr.z, wb);
    const ly = DIMS.ankle + c.fLy + fl.lift * wb, ry = DIMS.ankle + c.fRy + fr.lift * wb;
    this.legIK(0, lx, ly, lz, hipsY, hipsZ, fl.toe * wb);
    this.legIK(1, rx, ry, rz, hipsY, hipsZ, fr.toe * wb);

    // ---- arm IK (hand contact)
    if (this.ik[0].weight > 0.001 || this.ik[1].weight > 0.001) {
      rig.root.updateMatrixWorld(true);
      this.armIK(0); this.armIK(1);
    }
  }

  private legIK(i: 0 | 1, tx: number, ty: number, tz: number, hipY: number, hipZ: number, toe: number) {
    const rig = this.rig; const th = rig.thigh[i], sh = rig.shin[i], ft = rig.foot[i];
    const L1 = DIMS.thigh, L2 = DIMS.shin;
    const dx = tx - th.position.x, dy = ty - (hipY - 0.01), dz = tz - hipZ;
    const lat = Math.max(0.02, Math.hypot(dx, dy));
    const abd = Math.atan2(dx, Math.max(0.02, -dy));
    const d = clamp(Math.hypot(lat, dz), 0.1, L1 + L2 - 0.003);
    const f0 = Math.atan2(dz, lat);
    const a = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
    const f = f0 + a;
    const interior = Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
    const k = Math.PI - interior;
    th.rotation.set(-f, 0, abd);
    sh.rotation.set(k, 0, 0);
    ft.rotation.set(f - k + toe, 0, -abd);
  }

  private armIK(side: 0 | 1) {
    const ik = this.ik[side]; if (!ik.target || ik.weight < 0.001) return;
    const rig = this.rig; const ua = rig.upperArm[side], fa = rig.foreArm[side];
    const L1 = DIMS.upperArm * rig.scale, L2 = DIMS.foreArm * rig.scale;
    ua.getWorldPosition(_a); // shoulder S
    const T = _b.copy(ik.target());
    _c.copy(T).sub(_a); let d = _c.length(); const dir = _c.normalize();
    d = clamp(d, 0.05, L1 + L2 - 0.005);
    const aa = (L1 * L1 - L2 * L2 + d * d) / (2 * d); const h = Math.sqrt(Math.max(L1 * L1 - aa * aa, 0));
    // pole vector in world space
    _d.copy(ik.pole).applyQuaternion(rig.root.getWorldQuaternion(_q3));
    const perp = _d.sub(_x.copy(dir).multiplyScalar(_d.dot(dir))).normalize();
    const E = new THREE.Vector3().copy(_a).addScaledVector(dir, aa).addScaledVector(perp, h);
    const wq = ua.parent!.getWorldQuaternion(_q2);
    // upper arm
    _y.copy(E).sub(_a).normalize().multiplyScalar(-1);
    _z.copy(perp).multiplyScalar(-1); _z.sub(_x.copy(_y).multiplyScalar(_z.dot(_y))).normalize();
    _x.crossVectors(_y, _z).normalize();
    _m.makeBasis(_x, _y, _z); _q.setFromRotationMatrix(_m);
    _q.premultiply(wq.clone().invert());
    ua.quaternion.slerp(_q, ik.weight);
    ua.updateMatrixWorld(true);
    // forearm
    const uq = ua.getWorldQuaternion(_q2);
    _y.copy(T).sub(E).normalize().multiplyScalar(-1);
    _z.copy(perp).multiplyScalar(-1); _z.sub(_x.copy(_y).multiplyScalar(_z.dot(_y))).normalize();
    _x.crossVectors(_y, _z).normalize();
    _m.makeBasis(_x, _y, _z); _q.setFromRotationMatrix(_m);
    _q.premultiply(uq.clone().invert());
    fa.quaternion.slerp(_q, ik.weight);
    void _e;
  }
}
const spdLag = (s: number) => clamp(s * 0.15, 0, 0.4);

/** A complete human actor: rig + body animation + facial animation. */
export class Human {
  readonly rig: HumanRig;
  readonly face: FacialAnimator;
  readonly body: CharacterAnimator;
  constructor(readonly kind: HumanKind) {
    this.rig = buildHumanoid(kind);
    this.face = new FacialAnimator(this.rig);
    this.body = new CharacterAnimator(this.rig, this.face);
  }
  get root() { return this.rig.root; }
  express(e: Expression, intensity = 1) { this.face.setExpression(e, intensity); }
  update(dt: number, t: number) { this.body.update(dt, t); this.face.update(dt, t); }
  /** Release tweens and listeners. */
  dispose() { gsap.killTweensOf(this.body.ik[0]); gsap.killTweensOf(this.body.ik[1]); }
}
