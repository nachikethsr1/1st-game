import { clamp, damp, lerp } from './config';
import type { Expression } from './config';
import type { HumanRig } from './humanoidBuilder';

/** Parameter-driven facial rig (brows, lids, cheeks, lips, jaw, eyes) with blinking, saccades and text-driven lip-sync. */
interface FaceParams {
  browY: number; browAsym: number; inner: number; angle: number; open: number; squint: number;
  smile: number; wide: number; jaw: number; cheek: number;
}
const BASE: FaceParams = { browY: 0, browAsym: 0, inner: 0, angle: 0, open: 0.62, squint: 0, smile: 0.05, wide: 0, jaw: 0, cheek: 0 };
const PRESETS: Record<Expression, Partial<FaceParams>> = {
  relaxed: {},
  curious: { browY: 0.25, browAsym: 0.35, open: 0.72, smile: 0.08, squint: 0.0 },
  confused: { browY: 0.1, browAsym: 0.4, inner: 0.35, open: 0.66, smile: -0.2, wide: -0.2, jaw: 0.04 },
  surprised: { browY: 0.85, open: 1.02, smile: 0, jaw: 0.34, wide: -0.2 },
  shocked: { browY: 1.0, open: 1.12, smile: -0.1, jaw: 0.5, wide: -0.4, inner: 0.15 },
  disappointed: { browY: -0.1, inner: 0.7, open: 0.48, smile: -0.65, jaw: 0.03, wide: -0.1 },
  excited: { browY: 0.55, open: 0.98, smile: 0.95, jaw: 0.28, wide: 0.5, cheek: 0.6, squint: 0.15 },
  happy: { browY: 0.15, open: 0.62, smile: 1.0, jaw: 0.1, wide: 0.5, cheek: 1, squint: 0.45 },
  worried: { browY: 0.1, inner: 0.85, open: 0.78, smile: -0.4, wide: -0.1 },
  amazed: { browY: 0.7, open: 1.0, smile: 0.55, jaw: 0.3, wide: 0.1, cheek: 0.3 },
  determined: { browY: -0.2, angle: 0.75, open: 0.55, squint: 0.25, smile: -0.05, wide: -0.1 },
};

interface Viseme { jaw: number; wide: number; round: number; w: number }
function visemeFor(ch: string): Viseme {
  switch (ch.toLowerCase()) {
    case 'a': return { jaw: 0.8, wide: 0.15, round: 0, w: 1.4 };
    case 'e': return { jaw: 0.45, wide: 0.7, round: 0, w: 1.2 };
    case 'i': return { jaw: 0.3, wide: 0.9, round: 0, w: 1.1 };
    case 'o': return { jaw: 0.55, wide: 0, round: 0.8, w: 1.4 };
    case 'u': case 'w': return { jaw: 0.28, wide: 0, round: 1, w: 1.2 };
    case 'b': case 'm': case 'p': return { jaw: 0, wide: 0, round: 0.1, w: 0.7 };
    case 'f': case 'v': return { jaw: 0.1, wide: 0.2, round: 0, w: 0.6 };
    case ' ': return { jaw: 0.05, wide: 0, round: 0, w: 0.5 };
    case ',': case ';': case ':': return { jaw: 0, wide: 0, round: 0, w: 2.5 };
    case '.': case '?': case '!': return { jaw: 0, wide: 0, round: 0, w: 4 };
    case '-': return { jaw: 0, wide: 0, round: 0, w: 1 };
    default: return { jaw: 0.22, wide: 0.15, round: 0, w: 0.6 };
  }
}

export class FacialAnimator {
  private cur: FaceParams = { ...BASE };
  private tgt: FaceParams = { ...BASE };
  private expr: Expression = 'relaxed';
  private blinkT = 2 + Math.random() * 3;
  private blinkPhase = -1;
  private eyeYaw = 0; private eyePitch = 0; private eyeTY = 0; private eyeTP = 0;
  private sacT = 0; private sacY = 0; private sacP = 0;
  private visemes: Viseme[] = []; private visTotal = 0; private speakT = 0; private speakDur = 0; private speaking = false;
  private mJaw = 0; private mWide = 0; private mRound = 0;
  private blinkHold = 0;
  emphasis = 1;
  constructor(private rig: HumanRig) {}

  get isSpeaking() { return this.speaking; }
  get expression() { return this.expr; }
  setExpression(e: Expression, intensity = 1) {
    this.expr = e;
    const p = PRESETS[e];
    for (const k of Object.keys(BASE) as Array<keyof FaceParams>) this.tgt[k] = lerp(BASE[k], p[k] ?? BASE[k], intensity);
  }
  /** Eye direction in radians (yaw positive = character's left). */
  setEyes(yaw: number, pitch: number) { this.eyeTY = yaw; this.eyeTP = pitch; }
  blinkNow() { if (this.blinkPhase < 0) this.blinkPhase = 0; }
  holdEyesWide(sec: number) { this.blinkHold = sec; }

  startSpeech(text: string, duration: number) {
    this.visemes = []; this.visTotal = 0;
    for (const ch of text) { const v = visemeFor(ch); this.visemes.push(v); this.visTotal += v.w; }
    this.speakT = 0; this.speakDur = Math.max(0.3, duration); this.speaking = true;
  }
  stopSpeech() { this.speaking = false; }

  update(dt: number, t: number) {
    // blink
    this.blinkT -= dt;
    if (this.blinkT <= 0 && this.blinkPhase < 0) { this.blinkPhase = 0; this.blinkT = 2.2 + Math.random() * 4.5; if (Math.random() < 0.2) this.blinkT = 0.35; }
    let blink = 0;
    if (this.blinkPhase >= 0) { this.blinkPhase += dt / 0.16; blink = Math.sin(clamp(this.blinkPhase, 0, 1) * Math.PI); if (this.blinkPhase >= 1) this.blinkPhase = -1; }
    if (this.blinkHold > 0) { this.blinkHold -= dt; blink = 0; }

    // smooth params (eyes/lids faster)
    const c = this.cur, g = this.tgt;
    c.browY = damp(c.browY, g.browY, 9, dt); c.browAsym = damp(c.browAsym, g.browAsym, 7, dt); c.inner = damp(c.inner, g.inner, 8, dt); c.angle = damp(c.angle, g.angle, 8, dt);
    c.open = damp(c.open, g.open, 12, dt); c.squint = damp(c.squint, g.squint, 9, dt); c.smile = damp(c.smile, g.smile, 7, dt);
    c.wide = damp(c.wide, g.wide, 8, dt); c.jaw = damp(c.jaw, g.jaw, 9, dt); c.cheek = damp(c.cheek, g.cheek, 8, dt);

    // lip sync
    let sJaw = 0, sWide = 0, sRound = 0;
    if (this.speaking) {
      this.speakT += dt;
      if (this.speakT > this.speakDur) this.speaking = false;
      else {
        const target = (this.speakT / this.speakDur) * this.visTotal * 1.02; let acc = 0, idx = 0;
        for (; idx < this.visemes.length; idx++) { acc += this.visemes[idx].w; if (acc >= target) break; }
        const v = this.visemes[Math.min(idx, this.visemes.length - 1)];
        const prev = this.visemes[Math.max(0, idx - 1)];
        sJaw = (v.jaw * 0.7 + prev.jaw * 0.3) * this.emphasis; sWide = v.wide; sRound = v.round;
      }
    }
    const k = this.speaking ? 26 : 14;
    this.mJaw = damp(this.mJaw, sJaw, k, dt); this.mWide = damp(this.mWide, sWide, k, dt); this.mRound = damp(this.mRound, sRound, k, dt);

    // saccades & eye look
    this.sacT -= dt;
    if (this.sacT <= 0) { this.sacT = 0.4 + Math.random() * 1.6; this.sacY = (Math.random() - 0.5) * 0.06; this.sacP = (Math.random() - 0.5) * 0.04; }
    this.eyeYaw = damp(this.eyeYaw, this.eyeTY + this.sacY, 22, dt); this.eyePitch = damp(this.eyePitch, this.eyeTP + this.sacP, 22, dt);

    const f = this.rig.face;
    const jawOpen = clamp(c.jaw + this.mJaw * (1 - c.jaw * 0.5), 0, 1);
    const wide = clamp(c.wide + this.mWide * 0.6, -1, 1); const round = this.mRound;
    const breathe = Math.sin(t * 1.2) * 0.002;

    // brows (left side = +x)
    const bl = c.browY + c.browAsym, br = c.browY;
    f.browL.position.y = 0.131 + bl * 0.012 + breathe * 0; f.browR.position.y = 0.131 + br * 0.012;
    f.browL.rotation.z = c.angle * 0.38 - c.inner * 0.45; f.browR.rotation.z = -(c.angle * 0.38 - c.inner * 0.45);
    f.browL.position.x = 0.034 - c.angle * 0.004; f.browR.position.x = -0.034 + c.angle * 0.004;
    // lids
    const open = clamp(c.open * (1 - blink) * 1.0 - (this.speaking ? 0 : 0), 0, 1.2);
    const upRot = 0.52 - 1.22 * open + c.squint * 0.12;
    f.lidUpL.rotation.x = upRot; f.lidUpR.rotation.x = upRot - c.browAsym * 0.03;
    const loRot = 0.4 - c.squint * 0.35 - c.cheek * 0.12 - blink * 0.5;
    f.lidLoL.rotation.x = loRot; f.lidLoR.rotation.x = loRot;
    // eyes follow look; lids track vertical gaze a little
    f.eyeL.rotation.set(-this.eyePitch, this.eyeYaw, 0); f.eyeR.rotation.set(-this.eyePitch, this.eyeYaw, 0);
    f.lidUpL.rotation.x += -this.eyePitch * 0.35; f.lidUpR.rotation.x += -this.eyePitch * 0.35;
    // mouth
    const smile = c.smile;
    const cornerY = 0.0305 + smile * 0.009 - jawOpen * 0.011;
    const cornerX = 0.0185 + wide * 0.0045 + smile * 0.0025 - round * 0.0075;
    const cornerZ = 0.0685 + round * 0.006 - smile * 0.002;
    f.cornerL.position.set(cornerX, cornerY, cornerZ); f.cornerR.position.set(-cornerX, cornerY, cornerZ);
    f.jaw.rotation.x = jawOpen * 0.4;
    f.lipUp.position.y = 0.0365 + smile * 0.0018 + jawOpen * 0.002; f.lipUp.position.z = 0.0735 + round * 0.004;
    f.lipUp.scale.set(1 + wide * 0.22 - round * 0.35, 1 - smile * 0.05, 1 + round * 0.4);
    f.lipLow.scale.set(0.95 + wide * 0.2 - round * 0.35, 1.1 - smile * 0.1, 1 + round * 0.4);
    f.mouthInner.scale.set(0.013 * (1 + wide * 0.18 - round * 0.4), 0.0025 + jawOpen * 0.017, 0.005);
    f.mouthInner.position.y = 0.027 - jawOpen * 0.0055;
    f.teeth.visible = jawOpen > 0.1 || smile > 0.6; f.teeth.position.y = 0.0335 - jawOpen * 0.001;
    f.teeth.scale.x = 1 + wide * 0.2 - round * 0.4;
    // cheeks lift in smiles
    const ch = c.cheek * 0.7 + Math.max(0, smile) * 0.3;
    f.cheekL.position.y = f.cheekR.position.y = 0.053 + ch * 0.006; f.cheekL.scale.y = f.cheekR.scale.y = 0.012 * (0.9 + ch * 0.2);
  }
}
