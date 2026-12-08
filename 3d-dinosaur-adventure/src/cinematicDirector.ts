import * as THREE from 'three';
import gsap from 'gsap';
import { angleDiff, dampAngle, GAME } from './config';
import type { Expression, VoiceKind } from './config';
import type { Human } from './characterAnimator';
import type { Game } from './game';
import { HOUSE } from './houseScene';
import { Card3D } from './activatorSystem';
import { CARDS } from './cardSystem';

const SKIP = Symbol('skip');
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const Y = HOUSE.Y;
type Driver = { fn: (dt: number) => boolean | void; persistent?: boolean; dead?: boolean };
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3();

/** Scripted ~9 minute opening: every beat is awaited, cancellable and cleans up after itself. */
export class CinematicDirector {
  private abortRes!: () => void;
  private abort = new Promise<void>((r) => (this.abortRes = r));
  private drivers: Driver[] = [];
  private timers: gsap.core.Tween[] = [];
  private skipped = false;
  running = false; elapsed = 0; private startedAt = 0;
  private wall() { return (performance.now() - this.startedAt) / 1000; }
  constructor(private g: Game) {}

  /* ---------------------------------------------------------------- infrastructure */
  private step<T>(p: Promise<T>): Promise<T> { const r = Promise.race([p, this.abort.then(() => { throw SKIP; })]) as Promise<T>; r.catch(() => undefined); return r; }
  private W = (s: number) => this.step(new Promise<void>((r) => { this.timers.push(gsap.delayedCall(s, r)); }));
  private C = (p: Promise<unknown>) => this.step(p);
  private say = (actor: Human | null, who: string, text: string, expr: Expression | undefined, voice: VoiceKind, o: { after?: number; tone?: 'normal' | 'tv' | 'sys'; min?: number; silent?: boolean } = {}) =>
    this.step(this.g.dialogue.say({ who, text, voice, actor, expr, ...o }));
  private hero = (text: string, expr?: Expression, after = 0.4) => this.say(this.g.hero, 'ELI', text, expr, 'hero', { after });
  private anchor = (text: string, after = 0.3) => this.say(this.g.broadcast.mode === 'studio' ? this.g.broadcast.studio.anchor : null, 'NEWS ANCHOR', text, undefined, 'anchor', { tone: 'tv', after });
  private stranger = (text: string, expr?: Expression, after = 0.4) => this.say(this.g.stranger, 'STRANGER', text, expr, 'stranger', { after });

  update(dt: number) {
    if (!this.running) return;
    this.elapsed += dt;
    if (this.wall() > GAME.skipLockSeconds && !this.skipped) this.g.ui.showSkip(true);
    for (const d of this.drivers) if (!d.dead && d.fn(dt)) d.dead = true;
    this.drivers = this.drivers.filter((d) => !d.dead);
  }
  skip() { if (!this.running || this.skipped || this.wall() < GAME.skipLockSeconds) return; this.skipped = true; this.g.ui.showSkip(false); this.abortRes(); }

  /** Move an actor along waypoints (y interpolated). Speed follows the animator so feet never slide. */
  private walk(a: Human, pts: THREE.Vector3[], speed: number, endRadius = 0.12): Promise<void> {
    return this.step(new Promise<void>((res) => {
      let i = 0; const p = a.root.position;
      this.drivers.push({ fn: (dt) => {
        const t = pts[i]; const dx = t.x - p.x, dz = t.z - p.z; const d = Math.hypot(dx, dz); const last = i === pts.length - 1;
        if (d < (last ? endRadius : 0.55)) { if (last) { a.body.setLocomotion(0); res(); return true; } i++; return false; }
        a.body.setLocomotion(speed);
        const v = Math.max(a.body.speed, 0.0); const stepLen = Math.min(d, v * dt);
        const prev = i > 0 ? pts[i - 1] : null; const y0 = prev ? prev.y : p.y;
        p.x += (dx / d) * stepLen; p.z += (dz / d) * stepLen;
        const segLen = prev ? Math.hypot(t.x - prev.x, t.z - prev.z) : d + stepLen; const k = prev ? 1 - Math.min(1, d / Math.max(segLen, 0.01)) : 1 - d / (d + stepLen + 0.001);
        p.y = prev ? y0 + (t.y - y0) * k : p.y + (t.y - p.y) * 0.1;
        a.root.rotation.y = dampAngle(a.root.rotation.y, Math.atan2(dx, dz), 8, dt);
        return false;
      } });
    }));
  }
  private turn(a: Human, yaw: number, dur = 0.8) { const from = a.root.rotation.y; const to = from + angleDiff(from, yaw); return this.C(new Promise<void>((r) => gsap.to(a.root.rotation, { y: to, duration: dur, ease: 'sine.inOut', onComplete: r }))); }
  private faceTowards(a: Human, p: THREE.Vector3, dur = 0.8) { return this.turn(a, Math.atan2(p.x - a.root.position.x, p.z - a.root.position.z), dur); }
  /** Keep a prop in a hand: world transform follows the hand grip (no popping, no floating). */
  private hold(a: Human, side: 0 | 1, obj: THREE.Object3D, off: THREE.Vector3, eul: THREE.Euler): () => void {
    const d: Driver = { persistent: true, fn: () => {
      a.root.getWorldQuaternion(_q); a.body.worldHand(side, _v);
      obj.position.copy(_v).add(this.tmpOff.copy(off).applyQuaternion(_q));
      obj.quaternion.copy(_q).multiply(_q2.setFromEuler(eul));
    } };
    this.drivers.push(d);
    return () => { d.dead = true; };
  }
  private tmpOff = new THREE.Vector3();
  private cardHold: (() => void) | null = null;
  private mvHold: (() => void) | null = null;
  private rootPoint(a: Human, x: number, y: number, z: number) { return () => a.root.localToWorld(new THREE.Vector3(x, y, z)); }
  /** Camera that follows a point with smoothing. */
  private track(fn: () => { pos: THREE.Vector3; look: THREE.Vector3 }, k = 6) {
    const c = this.g.cine; const first = fn(); c.pos.copy(first.pos); c.look.copy(first.look);
    c.tracker = () => { const r = fn(); const a = 1 - Math.exp(-k * 0.016); c.pos.lerp(r.pos, a); c.look.lerp(r.look, a); };
  }
  /** Like track(), but eases in from the current camera pose — no teleports. */
  private trackSmooth(fn: () => { pos: THREE.Vector3; look: THREE.Vector3 }, k = 5, dur = 1.3) {
    const c = this.g.cine;
    const p0 = c.pos.clone(), l0 = c.look.clone();
    let t = 0;
    c.tracker = () => {
      const r = fn();
      if (t < 1) {
        t = Math.min(1, t + 0.016 / dur);
        const e = t * t * (3 - 2 * t);
        c.pos.copy(p0).lerp(r.pos, e); c.look.copy(l0).lerp(r.look, e);
      } else {
        const a = 1 - Math.exp(-k * 0.016);
        c.pos.lerp(r.pos, a); c.look.lerp(r.look, a);
      }
    };
  }
  /** Root-local euler so a held card's artwork faces the given root-local camera point. */
  private faceCam(camLocal: THREE.Vector3, handLocal: THREE.Vector3): THREE.Euler {
    const z = camLocal.clone().sub(handLocal).normalize();
    const x = new THREE.Vector3().crossVectors(V(0, 1, 0), z).normalize();
    const y = new THREE.Vector3().crossVectors(z, x);
    return new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z), 'XYZ');
  }

  /* ---------------------------------------------------------------- main script */
  async play() {
    this.running = true; this.elapsed = 0; this.startedAt = performance.now(); this.skipped = false; this.abort = new Promise<void>((r) => (this.abortRes = r));
    const g = this.g;
    try {
      await this.scene1(); await this.scene2(); await this.scene3(); await this.scene4(); await this.scene5(); await this.scene6(); await this.scene7(); await this.scene8(); await this.ending();
    } catch (e) { if (e !== SKIP) { console.error(e); } }
    const wasSkipped = this.skipped;
    this.running = false; this.cleanup();
    await g.beginGameplay(wasSkipped);
  }

  private cleanup() {
    const g = this.g;
    this.timers.forEach((t) => t.kill()); this.timers.length = 0; this.drivers.length = 0;
    g.dialogue.cancel(); g.ui.clearMemory(); g.ui.clearDevice(); g.ui.hideTitleCard(); g.ui.showSkip(false);
    gsap.killTweensOf(g.hero.root.position); gsap.killTweensOf(g.hero.root.rotation); gsap.killTweensOf(g.stranger.root.position); gsap.killTweensOf(g.stranger.root.rotation);
    g.cine.kill(); g.cine.tracker = null; g.effects.reset(); g.effects.post.warp = 0; g.effects.post.flash = 0;
  }

  /* ------------------------------------------------ SCENE 1: ESTABLISHING THE HOUSE (0:00 - 0:40) */
  private async scene1() {
    const g = this.g, c = g.cine, h = g.house!;
    g.showWorld(h); g.setBroadcast('regular');
    h.setTV(null, true);
    g.placeHeroSeated();
    g.audio.setAmbience('street', 3); g.audio.setMusic('calm', 4);
    c.handheld = 0.2; c.cut(V(-32, 14, 54), V(0, 3.5, 0), 38);
    g.ui.letterbox(true); g.ui.hud(false);
    g.ui.fade(0, 3);
    await this.W(1.5); g.ui.caption('SUBURBAN COLORADO  ·  SATURDAY, 4:12 PM', 5);
    const approach = c.move({ pos: V(-10, 6.0, 20), look: V(-1.2, 4.2, 4), fov: 34, dur: 21, ease: 'sine.inOut' });
    // a van passing, subtle ambience beats
    this.timers.push(gsap.delayedCall(9, () => g.audio.sfx('whoosh', 0.25)));
    await this.C(approach);
    await this.C(c.move({ pos: V(-1.8, Y + 1.45, 6.0), look: V(-0.4, Y + 1.2, 1.5), fov: 40, dur: 9, ease: 'power2.inOut' }));
    h.frontGlass.visible = false; g.audio.sfx('whoosh', 0.5);
    await this.C(c.move({ pos: V(-1.2, Y + 1.45, 2.6), look: V(0.0, Y + 1.15, -3.0), fov: 42, dur: 6.5, ease: 'power1.inOut' }));
  }

  /* ------------------------------------------------ SCENE 2: THE NEWS (0:40 - 2:50) */
  private async scene2() {
    const g = this.g, c = g.cine, hero = g.hero, tvPos = HOUSE.tvCenter.clone(), bc = g.broadcast;
    // over-the-shoulder
    c.cut(V(0.65, Y + 1.68, 3.0), V(0, Y + 0.95, -3.0), 42);
    const push = c.move({ pos: V(0.45, Y + 1.62, 2.55), dur: 9, ease: 'sine.inOut' });
    await this.W(2.2); hero.body.lookAt(tvPos, 1); g.audio.sfx('cloth', 0.6);
    await this.hero('Another slow Saturday... and still no laboratory.', 'relaxed', 1.0);
    hero.body.gesture('shrug', 1.6); await this.W(1.8);
    await this.C(push);
    // regular programming interrupted
    g.audio.setMusic('tension', 2); g.audio.sfx('tv_static'); g.setBroadcast('static'); await this.W(0.7); g.audio.sfx('news_sting', 0.8);
    g.setBroadcast('studio', 'MYSTERIOUS GATEWAY APPEARS IN DESERT');
    hero.body.setPose('sitUpright', 1.1); hero.express('curious');
    c.cut(V(2.4, Y + 1.22, 0.7), V(0.1, Y + 1.22, 1.35), 36);
    c.move({ pos: V(2.2, Y + 1.22, 0.9), dur: 9, ease: 'sine.inOut' });
    await this.W(1.2);
    await this.anchor('Breaking news! A mysterious dimensional gateway has appeared in a remote desert.', 0.5);
    g.setBroadcast('desert', 'GATEWAY LEADS TO ANOTHER ERA OF EARTH'); bc.desert.setShot(0);
    c.cut(V(0.6, Y + 1.68, 3.0), V(0, Y + 0.95, -3.0), 38); c.move({ pos: V(0.4, Y + 1.62, 2.5), dur: 12, ease: 'sine.inOut' });
    await this.anchor('Scientists have confirmed that this gateway leads to a completely different era of Earth.', 0.7);
    bc.desert.setShot(3); g.ui.caption('', 0);
    await this.anchor('An era inhabited by living dinosaurs!', 0.8);
    // hero reacts
    hero.express('shocked');
    c.cut(V(0.25, Y + 1.27, 0.55), V(0, Y + 1.22, 1.4), 30); c.move({ pos: V(0.2, Y + 1.27, 0.7), dur: 4, ease: 'sine.out' });
    g.audio.sfx('gasp', 0.7); hero.body.setPose('sitLean', 0.7);
    await this.hero('WAIT... DINOSAURS?! REAL DINOSAURS?!', 'surprised', 0.4);
    c.cut(V(2.3, Y + 1.15, 0.4), V(-0.1, Y + 1.15, 0.7), 40);
    gsap.to(hero.root.position, { z: HOUSE.sofaRoot.z - 0.3, duration: 1.4, ease: 'power2.inOut' }); g.audio.sfx('sofa', 0.7);
    hero.body.lookAt(tvPos, 1); hero.express('amazed');
    g.setBroadcast('desert', 'FRIENDLY HERBIVORES APPROACH RESEARCHERS'); bc.desert.setShot(4);
    await this.anchor('Even more astonishing, several dinosaurs appear friendly towards humans.', 0.7);
    // montage
    g.setBroadcast('montage', 'AUCTION'); g.audio.sfx('news_sting', 0.5);
    c.cut(V(0.5, Y + 1.66, 2.9), V(0, Y + 0.95, -3.0), 40); c.move({ pos: V(0.25, Y + 1.6, 2.3), dur: 9, ease: 'sine.inOut' });
    hero.express('worried'); hero.body.setPose('sitUpright', 0.8);
    await this.anchor('Governments, billionaires and private organisations are competing to acquire exclusive access to this discovery.', 0.6);
    // thinking about money
    c.cut(V(-1.7, Y + 1.3, 1.9), V(0.0, Y + 1.2, 1.3), 34); hero.express('curious'); hero.body.gesture('think', 3.5);
    hero.body.lookAt(V(-4.6, Y + 1.0, 1.0), 0.9);
    await this.hero('My house is worth around seven hundred thousand...', 'curious', 0.5);
    hero.body.lookAt(V(-1.2, Y + 1.8, 3.9), 0.9); await this.W(0.3);
    await this.hero('My savings and everything else...', 'curious', 0.6);
    c.cut(V(0.3, Y + 1.28, 0.6), V(0, Y + 1.2, 1.4), 30); hero.body.lookAt(null); hero.body.lookAt(V(0.2, Y + 1.5, 0.0), 1);
    hero.body.setPose('sitLean', 0.6); g.audio.sfx('beep_ok', 0.4);
    await this.hero('One million dollars!', 'excited', 0.5);
    c.cut(V(2.1, Y + 1.5, 0.2), V(0, Y + 1.1, 1.3), 42);
    hero.body.setPose('sitUpright', 0.5); hero.body.gesture('emphR', 1.2); hero.body.setHandMode(0, 'fist');
    await this.hero('I CAN ACTUALLY BID!', 'excited', 0.7);
    hero.body.setHandMode(0, 'default');
    // two trillion
    g.setBroadcast('montage', 'US BID'); bc.bigNumber = true; g.audio.sfx('news_sting', 1);
    c.cut(V(0.5, Y + 1.66, 2.9), V(0, Y + 0.95, -3.0), 38);
    const lineDone = this.anchor('Breaking update! The United States government has entered the competition with an unprecedented bid of TWO TRILLION DOLLARS!', 0.2);
    this.timers.push(gsap.delayedCall(3.6, () => g.audio.setMusic('silence', 1.5)));
    await lineDone;
    hero.body.gesture('open', 0.01); hero.body.lookAt(tvPos, 1); hero.body.setPose('sitUpright', 1.4); hero.body.talking = false;
    hero.express('shocked'); hero.face.holdEyesWide(3);
    c.cut(V(0.18, Y + 1.26, 0.7), V(0, Y + 1.22, 1.45), 26); c.move({ pos: V(0.13, Y + 1.25, 0.95), dur: 9, ease: 'sine.inOut' });
    await this.W(3.0);
    await this.hero('...Two trillion?', 'shocked', 3.2);
    hero.body.setPose('sitSlump', 2.2); hero.express('disappointed'); g.audio.setMusic('stranger', 5);
    await this.W(1.5);
    await this.hero("Yeah. I'm never seeing a real dinosaur, am I?", 'disappointed', 1.0);
    c.cut(V(0.8, Y + 1.25, 1.2), V(0, Y + 1.1, 1.4), 32); c.move({ pos: V(0.55, Y + 1.2, 0.9), dur: 6, ease: 'sine.inOut' });
    g.setBroadcast('studio', 'MARKETS REACT'); bc.bigNumber = false;
    await this.W(5.5);
    g.setBroadcast('off'); g.audio.sfx('tv_static', 0.3); g.house!.tvGlow(0, 0);
  }

  /* ------------------------------------------------ SCENE 3: THE MYSTERIOUS CRASH (2:50 - 3:35) */
  private async scene3() {
    const g = this.g, c = g.cine, hero = g.hero, h = g.house!, egg = g.egg;
    g.audio.setMusic('none', 4);
    c.cut(V(-2.4, Y + 1.15, 2.4), V(0, Y + 1.0, 0.6), 38); c.move({ pos: V(-1.8, Y + 1.15, 2.0), dur: 12, ease: 'sine.inOut' });
    hero.body.lookAt(V(-1.2, Y + 1.3, 3.9), 0.7);
    await this.W(5);
    g.audio.setAmbience('house', 2); await this.W(4);
    // hero hears something
    egg.group.visible = true; egg.group.position.set(HOUSE.eggRest.x, Y + 7, HOUSE.eggRest.z); h.scene.add(egg.group);
    g.audio.sfx('thud', 0.2); hero.body.lookAt(null); hero.body.lookAt(V(0.1, Y + 3.5, -1.3), 0.8); hero.express('curious');
    await this.W(1.8);
    // CRASH
    c.cut(V(0.9, Y + 1.0, 1.8), V(0.1, Y + 2.2, -1.3), 52);
    gsap.fromTo(egg.group.position, { y: Y + 5.6 }, { y: Y, duration: 0.42, ease: 'power2.in', onComplete: () => { g.audio.sfx('impact', 1); g.effects.ceilingCrash(V(0.1, Y + 2.4, -1.3), Y); g.particles.burstDust(V(0.1, Y + 0.1, -1.3), 30, 3.2, 0.9, 0xcfc6b8, 5, 0.3); gsap.to(egg.group.position, { y: Y + 0.05, duration: 0.15, yoyo: true, repeat: 1 }); } });
    this.timers.push(gsap.delayedCall(0.05, () => { h.crash(); g.audio.setMusic('tension', 1); }));
    hero.body.setPose('standStartled', 0.28); hero.express('shocked'); g.audio.sfx('gasp', 0.8);
    this.timers.push(gsap.delayedCall(0.25, () => { gsap.to(hero.root.position, { x: 0.1, z: 0.7, duration: 1.0, ease: 'power2.out' }); gsap.to(hero.root.rotation, { y: Math.PI, duration: 0.3 }); hero.body.setLocomotion(2.2); this.timers.push(gsap.delayedCall(0.9, () => hero.body.setLocomotion(0))); }));
    g.audio.sfx('cloth', 0.7);
    await this.W(1.8);
    c.cut(V(0.2, Y + 0.3, 0.7), V(0.1, Y + 2.7, -1.3), 58); c.move({ pos: V(0.1, Y + 0.35, 0.95), look: V(0.1, Y + 3.3, -1.3), fov: 48, dur: 5, ease: 'sine.out' });
    hero.body.lookAt(V(0.1, Y + 3.2, -1.3), 1);
    await this.hero('WHAT THE HECK WAS THAT?!', 'shocked', 1.0);
    // room wide, debris settling
    c.cut(V(3.6, Y + 1.8, 3.6), V(0.1, Y + 1.2, -1.0), 44); c.move({ pos: V(3.1, Y + 1.6, 3.2), dur: 6, ease: 'sine.inOut' });
    hero.body.lookAt(null); hero.body.lookAt(HOUSE.eggRest.clone().setY(Y + 0.3), 0.9); hero.body.setPose('standAwe', 1.0);
    g.particles.setMotes(V(0.1, Y + 1.8, -1.3), V(4, 3, 4), 14, 0xfff1cf);
    await this.W(3.5);
    // egg close up
    g.audio.sfx('hum', 0.6); egg.setSeamGlow(0.3);
    c.cut(V(0.65, Y + 0.45, -0.55), V(0.1, Y + 0.3, -1.3), 34); c.move({ pos: V(0.4, Y + 0.38, -0.78), dur: 9, ease: 'sine.inOut' });
    await this.W(5);
    hero.express('curious');
  }

  /* ------------------------------------------------ SCENE 4: OPENING THE EGG (3:35 - 4:40) */
  private async scene4() {
    const g = this.g, c = g.cine, hero = g.hero, egg = g.egg, act = g.activator;
    const eggTop = V(HOUSE.eggRest.x, Y + 0.58, HOUSE.eggRest.z);
    g.audio.setMusic('mystery', 4);
    hero.body.lookAt(null); hero.body.lookAt(eggTop, 1);
    this.track(() => ({ pos: hero.root.localToWorld(V(0.55, 1.45, -1.8)), look: hero.root.localToWorld(V(0, 1.0, 1.5)) }), 3);
    hero.body.setPose('stand', 1.0); g.hideRemote();
    await this.walk(hero, [V(0.1, Y, -0.1), V(0.1, Y, -0.62)], 1.3, 0.1);
    await this.turn(hero, Math.PI, 0.5);
    await this.W(0.6);
    hero.body.setPose('kneel', 1.3); hero.body.setBreathRate(1.0); g.audio.sfx('cloth', 0.8);
    await this.W(1.4);
    c.tracker = null; c.cut(V(-0.8, Y + 0.7, -0.4), V(0.1, Y + 0.35, -1.25), 36); c.move({ pos: V(-0.45, Y + 0.62, -0.8), dur: 5, ease: 'sine.inOut' });
    hero.body.reach(1, eggTop, 0.95, 1.2); hero.body.setHandMode(1, 'open');
    await this.W(1.6);
    g.audio.sfx('mech_click', 1); egg.setSeamGlow(1.0); hero.face.blinkNow();
    await this.W(0.5); hero.body.reach(1, null, 0, 0.5); hero.body.setPose('kneel', 0.5); hero.body.lookAt(null); hero.body.lookAt(eggTop, 1);
    hero.express('amazed');
    g.audio.sfx('mech_open', 1); g.audio.sfx('hum', 0.8);
    g.particles.burstGlow(V(HOUSE.eggRest.x, Y + 0.4, HOUSE.eggRest.z), 30, 1.5, 0.05, 0x9ff4ee, 2, -0.1);
    c.cut(V(0.7, Y + 0.7, -0.4), V(0.1, Y + 0.35, -1.3), 32); c.move({ pos: V(0.45, Y + 0.85, -0.7), dur: 6, ease: 'sine.inOut' });
    await this.C(egg.open(3.2));
    g.particles.burstDust(V(HOUSE.eggRest.x, Y + 0.3, HOUSE.eggRest.z), 12, 0.8, 0.3, 0xcfc6b8, 2, 0.4);
    // items rise
    const card = new Card3D(CARDS.velociraptor); g.card = card; act.group.visible = true;
    card.group.position.set(HOUSE.eggRest.x + 0.03, Y + 0.4, HOUSE.eggRest.z + 0.03); act.group.position.set(HOUSE.eggRest.x - 0.05, Y + 0.38, HOUSE.eggRest.z + 0.04);
    card.group.rotation.set(0, 0.4, 0.1); act.group.rotation.set(-0.5, 0.3, 0.2); g.house!.scene.add(card.group, act.group);
    g.audio.sfx('glow_rise', 0.7);
    gsap.to(card.group.position, { y: Y + 0.78, duration: 1.8, ease: 'power2.out' }); gsap.to(act.group.position, { y: Y + 0.62, duration: 1.8, ease: 'power2.out' });
    const floatDrv: Driver = { persistent: true, fn: (dt) => { card.group.rotation.y += dt * 0.7; act.group.rotation.y -= dt * 0.5; } }; this.drivers.push(floatDrv);
    await this.W(2.2);
    c.cut(V(-0.5, Y + 0.95, -0.5), V(0.1, Y + 0.7, -1.3), 34);
    // pick up the card (right hand), then the activator (left hand)
    hero.body.setPose('kneel', 0.6); hero.body.setHandMode(1, 'pinch');
    hero.body.reach(1, () => card.group.position.clone().add(V(0, -0.02, 0)), 1, 0.9);
    await this.W(1.1);
    floatDrv.dead = true; g.audio.sfx('pickup', 0.8);
    const cardFace = this.faceCam(V(-1.05, 1.66, 1.45), V(-0.12, 1.0, 0.32));
    const relCard = this.hold(hero, 1, card.group, V(0, 0.0, -0.01), cardFace);
    hero.body.reach(1, () => card.group.position.clone().add(V(0, -0.0, 0)), 0.9, 0.2);
    await this.W(0.3);
    hero.body.reach(1, this.rootPoint(hero, -0.12, 1.0, 0.32), 0.9, 1.0);
    hero.body.setHandMode(0, 'hold'); hero.body.reach(0, () => act.group.position.clone().add(V(0, -0.03, 0)), 1, 0.8);
    await this.W(1.0); g.audio.sfx('pickup', 0.8);
    const relAct = this.hold(hero, 0, act.group, V(0.0, 0.03, 0.0), new THREE.Euler(-0.3, Math.PI, 0));
    void relAct; hero.body.reach(0, this.rootPoint(hero, 0.14, 1.08, 0.3), 0.9, 1.0);
    await this.W(0.8);
    // stand
    hero.body.lookAt(null); hero.body.setPose('stand', 1.5); g.audio.sfx('cloth', 0.7);
    await this.W(1.6);
    hero.body.reach(1, this.rootPoint(hero, -0.1, 1.3, 0.34), 0.95, 0.9);
    hero.body.setPose('standExamine', 0.8);
    // card examine close-up: three-quarter front-side — face partially visible, both hands + card art
    this.trackSmooth(() => ({ pos: hero.root.localToWorld(V(-1.05, 1.66, 1.45)), look: hero.root.localToWorld(V(-0.04, 1.3, 0.32)) }), 5);
    c.fov = 38; hero.body.lookAt(() => card.group.position, 1); hero.express('amazed');
    await this.W(1.2);
    await this.hero('No way...', 'amazed', 0.8);
    await this.hero('Velociraptor...', 'amazed', 0.9);
    c.tracker = null; c.cut(hero.root.localToWorld(V(0.0, 1.62, 1.1)), hero.root.localToWorld(V(0, 1.58, 0)), 30);
    await this.hero("I've studied dinosaurs my entire life.", 'happy', 0.4);
    g.audio.setMusic('calm', 3);
    const memory = g.ui.memory(4, 6.5); await this.W(0.5);
    hero.body.lookAt(null); hero.body.lookAt(() => card.group.position, 0.8); hero.express('happy');
    await this.C(memory);
    // examine device
    hero.body.reach(0, this.rootPoint(hero, 0.1, 1.2, 0.32), 0.95, 0.8); hero.body.lookAt(() => act.group.position, 1); hero.express('curious');
    // examine device: close-up on the activator — device, card slot and screen visible with the face above
    this.trackSmooth(() => ({ pos: hero.root.localToWorld(V(-0.78, 1.52, 1.1)), look: hero.root.localToWorld(V(0.12, 1.12, 0.3)) }), 5);
    c.fov = 34;
    g.audio.sfx('beep', 0.7); act.screen(['DINO ACTIVATOR', 'READY', '> INSERT CARD'], '#6fe3d8'); act.setGlow(0.5);
    await this.W(2.5);
    // insert card in slot like an ATM card
    hero.body.reach(1, () => act.slot.getWorldPosition(new THREE.Vector3()).add(V(0, 0.09, 0.015)), 1, 1.0);
    await this.W(1.3);
    relCard(); await this.C(act.insert(card, 1.0)); g.audio.sfx('card_slide', 1); await this.W(0.2); g.audio.sfx('beep_ok', 1);
    hero.body.reach(1, this.rootPoint(hero, -0.18, 1.0, 0.25), 0.7, 0.8);
    act.screen(['CARD RECOGNISED', 'VELOCIRAPTOR', 'SYNC AVAILABLE'], '#9ad06a'); act.setGlow(1); act.setLed(0x9ad06a);
    g.ui.deviceMessage(['CARD RECOGNISED', 'SPECIES: VELOCIRAPTOR', 'SYNCHRONISATION AVAILABLE'], false, 4.2);
    hero.express('excited'); g.audio.setMusic('build', 3);
    await this.W(3.3);
    act.screen(['WARNING', 'SUMMONING NEEDS', 'AN OPEN AREA'], '#ffb347'); act.setLed(0xffb347); g.audio.sfx('beep', 1); this.timers.push(gsap.delayedCall(0.3, () => g.audio.sfx('beep', 1)));
    g.ui.deviceMessage(['WARNING:', 'SUMMONING REQUIRES AN OPEN AREA.'], true, 4);
    hero.express('worried'); hero.body.setPose('standStartled', 0.5);
    await this.W(1.6);
    await this.hero('OH NO. If this actually summons a dinosaur, my entire house is going to disappear!', 'shocked', 0.3);
    // grab the activator, take card back, run downstairs
    hero.body.setPose('stand', 0.5); hero.express('determined');
    hero.body.reach(1, () => act.slot.getWorldPosition(new THREE.Vector3()).add(V(0, 0.09, 0.015)), 1, 0.5);
    await this.W(0.5);
    await this.C(act.eject(0.5)); act.clearCard(); card.group.removeFromParent();
    g.house!.scene.add(card.group); card.group.position.copy(act.slot.getWorldPosition(new THREE.Vector3()).add(V(0, 0.08, 0.015)));
    this.cardHold = this.hold(hero, 1, card.group, V(0, 0, -0.01), this.faceCam(V(-0.72, 1.56, 0.95), V(-0.12, 1.0, 0.32))); g.audio.sfx('pickup', 0.6);
    hero.body.reach(1, this.rootPoint(hero, -0.15, 1.05, 0.28), 0.85, 0.5); hero.body.reach(0, this.rootPoint(hero, 0.15, 1.1, 0.28), 0.85, 0.5);
    g.audio.setMusic('build', 1);
    g.house!.openDoor();
    // tracking camera behind him as he runs through the house
    this.track(() => ({ pos: hero.root.localToWorld(V(0.6, 1.9, -2.6)), look: hero.root.localToWorld(V(0, 1.2, 1.2)) }), 4.5);
    c.fov = 48; g.audio.sfx('door', 0.5);
    g.footSurface = 'wood';
    const path = HOUSE.runPath.map((p) => p.clone());
    this.timers.push(gsap.delayedCall(5.5, () => { g.footSurface = 'stone'; }));
    await this.walk(hero, path.slice(0, -2), 4.6, 0.2);
    c.tracker = null; c.cut(V(-3, 3.5, 12.5), V(2, 1.4, 6), 36);
    c.move({ pos: V(-1, 2.2, 13), look: V(5, 1.2, 9), dur: 3.0, ease: 'sine.inOut' });
    await this.walk(hero, [path[path.length - 2], path[path.length - 1]], 5.0, 0.3);
  }

  /* ------------------------------------------------ SCENE 5: THE FOREST CLEARING (4:40 - 5:30) */
  private async scene5() {
    const g = this.g, c = g.cine, hero = g.hero, f = await g.buildForest();
    await this.C(g.ui.fade(1, 0.7));
    g.audio.setAmbience('forest', 2); g.audio.setMusic('calm', 3); g.footSurface = 'grass';
    g.releaseHouse();
    g.showWorld(f); g.particles.setMotes(V(0, 2, 0), V(30, 6, 30), 16, 0xfff0c0);
    g.place(hero, f.runIn.x, f.runIn.z, Math.atan2(-3 - f.runIn.x, 2 - f.runIn.z)); hero.body.snapTo('stand'); hero.body.setLocomotion(0);
    hero.body.reach(0, this.rootPoint(hero, 0.15, 1.1, 0.28), 0.85, 0.01); hero.body.reach(1, this.rootPoint(hero, -0.15, 1.05, 0.28), 0.85, 0.01); hero.body.lookAt(null);
    g.ui.caption('THE QUIET CLEARING  ·  JUST BEYOND THE NEIGHBOURHOOD', 5);
    // wide establishing crane
    c.cut(V(-30, 3.5, 24), V(-4, 2.2, 4), 40); c.handheld = 0.15;
    g.ui.fade(0, 1.6);
    const crane = c.move({ pos: V(-24, 8.5, 12), look: V(-3, 1.8, 3), dur: 9, ease: 'sine.inOut' });
    await this.W(2.5);
    const run = this.walk(hero, [V(-12, f.ground(-12, 10), 8.5), V(-4.2, f.ground(-4.2, 2.8), 2.4), V(-3, f.ground(-3, 2), 2)], 4.8, 0.25);
    await this.C(crane);
    this.track(() => ({ pos: hero.root.localToWorld(V(1.4, 1.7, -3.4)), look: hero.root.localToWorld(V(0, 1.2, 1.5)) }), 3.2);
    await this.C(run);
    c.tracker = null;
    await this.turn(hero, Math.PI / 2, 1.0); hero.body.setPose('standAwe', 1.0); g.audio.sfx('cloth', 0.6);
    // checks that nobody is nearby
    c.cut(V(-1.2, 1.55, 5.4), V(-3, 1.55, 2), 38);
    hero.body.lookAt(V(-12, 1.6, -4), 1); await this.W(1.3); hero.body.lookAt(V(-8, 1.6, 12), 1); await this.W(1.3); hero.body.lookAt(V(9, 1.6, 8), 1); await this.W(1.2);
    hero.express('curious'); hero.body.lookAt(() => g.activator.group.position, 1);
    // device close-up for the insertion: slot, screen, scan effect and activation indicator
    this.trackSmooth(() => ({ pos: hero.root.localToWorld(V(-0.62, 1.38, 0.92)), look: hero.root.localToWorld(V(0.14, 1.06, 0.3)) }), 5);
    c.fov = 32; hero.body.setPose('standExamine', 0.9);
    await this.hero("Okay... let's see if this actually works.", 'determined', 0.8);
  }

  /* ------------------------------------------------ SCENE 6: FIRST VELOCIRAPTOR SUMMONING (5:30 - 6:45) */
  private async scene6() {
    const g = this.g, c = g.cine, hero = g.hero, f = g.forest!, act = g.activator, card = g.card!, rap = g.raptor;
    g.audio.setMusic('mystery', 2);
    const H = hero.root.position; const S = V(H.x + 5, 0, H.z); S.y = f.ground(S.x, S.z);
    rap.root.visible = false; g.ai.place(S, -Math.PI / 2);
    // insert the card
    hero.body.reach(1, () => act.slot.getWorldPosition(new THREE.Vector3()).add(V(0, 0.09, 0.015)), 1, 1.0);
    await this.W(1.2);
    this.cardHold?.(); this.cardHold = null; card.group.removeFromParent();
    g.forest!.scene.add(card.group); await this.C(act.insert(card, 0.9)); g.audio.sfx('card_slide');
    hero.body.reach(1, null, 0, 0.5);
    await this.W(0.3); g.audio.sfx('beep_ok'); act.setGlow(1);
    // scanning beam
    act.screen(['SCANNING...', 'VELOCIRAPTOR', ''], '#6fe3d8', 0.1);
    const sc = g.effects.scanBeam(act.group, 2.2);
    for (let i = 1; i <= 5; i++) this.timers.push(gsap.delayedCall(i * 0.4, () => act.screen(['SCANNING...', 'VELOCIRAPTOR', ''], '#6fe3d8', i / 5)));
    g.particles.burstGlow(act.slot.getWorldPosition(new THREE.Vector3()), 20, 0.7, 0.012, 0x8ffff0, 1.5);
    await this.C(sc); act.screen(['SYNC COMPLETE', 'VELOCIRAPTOR', 'ACTIVATE?'], '#9ad06a'); g.audio.sfx('activate'); act.setLed(0x9ad06a);
    g.ui.deviceMessage(['SYNC COMPLETE', 'PRESS ACTIVATE'], false, 2.5);
    await this.W(0.9);
    // swipe + button
    hero.body.setHandMode(1, 'point'); const sw = V(0, 0, 0); const swipe = { t: 0 };
    hero.body.reach(1, () => act.group.localToWorld(sw.set(0.07 - swipe.t * 0.14, 0.02, 0.05)), 1, 0.6);
    await this.W(0.7); await this.C(new Promise<void>((r) => gsap.to(swipe, { t: 1, duration: 0.5, ease: 'power1.inOut', onComplete: r })));
    g.audio.sfx('beep_ok'); await this.C(act.pressButton());
    hero.body.reach(1, null, 0, 0.5); hero.body.setHandMode(1, 'default');
    // the summoning: camera slowly rotates around the area
    hero.body.setPose('stand', 0.8); hero.body.lookAt(S.clone().setY(S.y + 1.2), 1); hero.express('amazed'); hero.body.setBreathRate(1.6);
    c.tracker = null; c.fov = 42;
    const orb = c.orbit(S.clone().setY(S.y + 1.3), 8.5, Math.PI * 1.15, Math.PI * 1.55, 1.2, 1.6, 7.2, 0.1);
    g.audio.setMusic('build', 2);
    const sum = g.effects.summon(S, S.y, () => {
      rap.root.visible = true; g.ai.place(S, -Math.PI / 2); rap.play('curious', 2.5);
      g.audio.setMusic('reveal', 0.6); hero.body.setPose('standStartled', 0.25); hero.express('shocked'); hero.body.lookAt(() => rap.root.position.clone().setY(S.y + 1), 1);
      g.audio.sfx('dino_chirp', 0.8);
    });
    await this.C(orb);
    await this.C(sum);
    g.effects.windAura(null);
    c.cut(V(H.x - 1.0, 1.55, H.z + 1.3), V(S.x, S.y + 0.9, S.z), 36);
    c.move({ pos: V(H.x + 0.6, 1.5, H.z + 2.2), look: V(S.x - 0.6, S.y + 0.9, S.z), dur: 9, ease: 'sine.inOut' });
    hero.body.setPose('standAwe', 1.4); hero.face.holdEyesWide(2);
    await this.W(3.4);
    c.cut(hero.root.localToWorld(V(-0.2, 1.62, 0.9)), hero.root.localToWorld(V(0, 1.6, 0)), 28);
    await this.hero("...You're real.", 'amazed', 1.2);
    // raptor approaches cautiously
    const near = V(H.x + 2.0, 0, H.z + 0.25);
    c.cut(V(S.x - 1.5, 0.9, S.z + 3.2), V(S.x - 1.8, 0.8, S.z), 38);
    rap.lookAt(() => hero.root.position.clone().setY(hero.root.position.y + 1.5)); rap.play('curious', 2.4); await this.W(1.6);
    this.track(() => ({ pos: V(rap.root.position.x - 1.2, 0.8, rap.root.position.z + 2.8), look: V((rap.root.position.x + H.x) / 2, 0.9, H.z) }), 2.5);
    g.ai.goTo(near, 0.85, 0.2);
    await this.W(3.2); rap.play('sniff', 1.8); await this.W(2.4);
    // hand extended
    c.tracker = null; c.cut(hero.root.localToWorld(V(-0.6, 1.5, -1.2)), V(H.x + 1.4, 1.1, H.z + 0.2), 34);
    hero.body.setPose('standAwe', 0.6); hero.body.setHandMode(1, 'open'); hero.express('happy');
    hero.body.reach(1, hero.root.localToWorld(V(-0.1, 1.15, 0.7)).clone(), 0.95, 1.2);
    await this.W(1.4);
    rap.lookAt(() => hero.body.worldHand(1, new THREE.Vector3())); g.ai.faceTo(hero.root.position);
    rap.play('nuzzle', 3.0); g.ai.goTo(V(H.x + 1.4, 0, H.z + 0.2), 0.5, 0.1);
    await this.W(1.6); g.audio.sfx('dino_purr', 0.8);
    c.move({ pos: V(H.x + 0.9, 1.3, H.z + 1.7), look: V(H.x + 1.0, 1.15, H.z + 0.1), fov: 28, dur: 3.2, ease: 'sine.inOut' });
    await this.W(2.4);
    hero.body.reach(1, null, 0, 0.8); hero.body.lookAt(() => rap.root.position.clone().setY(1.0), 1);
    // joy
    c.cut(hero.root.localToWorld(V(0.3, 1.55, 2.4)), hero.root.localToWorld(V(0, 1.55, 0)), 40);
    hero.body.setPose('standExcited', 0.5); hero.express('excited'); g.audio.setMusic('reveal', 1); rap.play('happy', 2.6);
    await this.hero('I... I ACTUALLY DID IT!', 'excited', 0.2);
    gsap.fromTo(hero.root.position, { y: hero.root.position.y }, { y: hero.root.position.y + 0.35, duration: 0.28, yoyo: true, repeat: 1, ease: 'power2.out' });
    await this.hero('I HAVE A REAL DINOSAUR!', 'excited', 0.5);
    // memorable shot beside the raptor
    c.cut(V(H.x + 1.2, 0.5, H.z + 3.6), V(H.x + 0.7, 1.15, H.z + 0.1), 32);
    await this.C(c.orbit(V(H.x + 0.6, 0.0, H.z + 0.1), 3.6, 0.2, 1.1, 0.7, 1.3, 7.0, 1.2, 'sine.inOut').then(() => undefined));
  }

  /* ------------------------------------------------ SCENE 7: THE MYSTERIOUS STRANGER (6:45 - 7:55) */
  private async scene7() {
    const g = this.g, c = g.cine, hero = g.hero, f = g.forest!, st = g.stranger, rap = g.raptor;
    const H = hero.root.position;
    g.audio.setMusic('stranger', 3);
    // staging
    g.ai.goTo(V(H.x + 1.4, 0, H.z + 1.3), 0.7, 0.2); hero.body.setPose('stand', 0.9); hero.express('happy'); hero.body.lookAt(null);
    st.root.visible = true; g.place(st, f.strangerStart.x, f.strangerStart.z, Math.atan2(-1, -0.5)); st.body.snapTo('stand'); st.express('determined');
    const P = V(H.x + 3.7, 0, H.z + 0.3); P.y = f.ground(P.x, P.z);
    c.cut(V(H.x - 2.5, 1.5, H.z - 3.0), V(H.x + 1.5, 1.2, H.z + 0.5), 38);
    await this.W(2.0);
    const approach = this.walk(st, [V(14, f.ground(14, 5), 5), P], 1.55, 0.2);
    // someone has been watching: hero & raptor notice
    this.timers.push(gsap.delayedCall(4, () => { const lk = () => st.root.position.clone().setY(1.6); hero.body.lookAt(lk, 1); rap.lookAt(lk); hero.express('curious'); rap.play('warn', 1.6); }));
    c.move({ pos: V(H.x - 1.0, 1.4, H.z + 2.8), look: V(H.x + 3.5, 1.4, H.z + 0.4), dur: 9, ease: 'sine.inOut' });
    await this.C(approach);
    await this.faceTowards(hero, st.root.position, 0.6);
    st.body.setPose('stand', 0.5);
    // dialogue — shot / reverse shot
    const shotStr = () => { c.cut(hero.root.localToWorld(V(-0.35, 1.62, -0.7)), st.root.localToWorld(V(0, 1.62, 0)), 32); };
    const shotHero = () => { c.cut(st.root.localToWorld(V(0.35, 1.6, -0.8)), hero.root.localToWorld(V(0, 1.6, 0)), 32); };
    this.faceTowards(st, hero.root.position, 0.4); st.body.lookAt(() => hero.root.position.clone().setY(1.6), 1);
    shotStr(); st.body.gesture('point', 1.4);
    await this.stranger('Hey! Where did you get that device?', 'determined', 0.4);
    shotHero(); hero.body.lookAt(() => st.root.position.clone().setY(1.6), 1); hero.express('worried');
    await this.hero('Why?', 'worried', 0.5);
    // grab attempt
    c.cut(V(H.x + 1.4, 1.1, H.z - 3.5), V(H.x + 1.9, 1.1, H.z + 0.3), 40);
    const actPos = () => g.activator.group.getWorldPosition(new THREE.Vector3());
    st.body.reach(1, actPos, 0.9, 0.5); st.body.reach(0, actPos, 0.9, 0.5); st.body.setPose('standStartled', 0.4);
    const lunge = this.walk(st, [hero.root.position.clone().add(V(0.9, 0, 0.3))], 2.6, 0.3);
    await this.W(0.9);
    // raptor reacts and pushes him away
    rap.play('warn', 1.0); g.audio.sfx('dino_roar', 0.9); c.shake(0.35, 0.8);
    await this.C(g.ai.goTo(st.root.position.clone().add(V(-0.7, 0, 0)), 5.5, 0.55));
    const away = V(f.treePos.x - 1.0, st.root.position.y, f.treePos.z + 0.3);
    rap.play('roar', 1.6); st.body.reach(0, null, 0, 0.1); st.body.reach(1, null, 0, 0.1); st.body.setLocomotion(0);
    gsap.to(st.root.position, { x: away.x, z: away.z, duration: 0.7, ease: 'power3.out' }); gsap.to(st.root.rotation, { x: -1.15, duration: 0.55, ease: 'power2.out' });
    g.particles.burstDust(st.root.position, 20, 2.2, 0.8, 0x9a8b6c, 2, 0.5); g.audio.sfx('thud', 0.8); c.cut(V(H.x + 3.5, 1.6, H.z - 4.0), V(away.x - 1.5, 0.9, away.z), 36);
    await this.W(0.5); void lunge;
    await this.stranger("OKAY! OKAY! I WON'T STEAL IT!", 'shocked', 0.4);
    g.ai.goTo(hero.root.position.clone().add(V(1.4, 0, 1.2)), 2.0, 0.2); rap.lookAt(() => st.root.position.clone().setY(1.2));
    gsap.to(st.root.rotation, { x: 0, duration: 0.9, ease: 'power2.inOut' }); st.body.setPose('stand', 0.9); g.audio.sfx('cloth', 0.8);
    await this.W(1.2);
    await this.faceTowards(st, hero.root.position, 0.4);
    const stand = this.walk(st, [P.clone().add(V(0.9, 0, 0.2))], 1.2, 0.2);
    await this.C(stand);
    st.express('worried'); this.faceTowards(st, hero.root.position, 0.4); st.body.lookAt(() => hero.root.position.clone().setY(1.6), 1);
    shotStr();
    await this.stranger("Listen. I don't want to steal it. I want to BUY it.", 'happy', 0.5);
    shotHero(); await this.hero('Buy what?', 'confused', 0.4);
    shotStr(); await this.stranger('That card. And that machine.', 'determined', 0.5);
    shotHero(); await this.hero('How much?', 'curious', 0.6);
    c.cut(V(H.x + 1.9, 1.5, H.z - 1.0), V(st.root.position.x, 1.6, st.root.position.z), 34);
    await this.stranger('ONE TRILLION DOLLARS.', 'determined', 0.3);
    // hero shock close-up with brief pause
    hero.body.setPose('standSurprised', 0.5); c.cut(hero.root.localToWorld(V(-0.15, 1.6, 0.85)), hero.root.localToWorld(V(0, 1.58, 0)), 26); hero.face.holdEyesWide(2); g.audio.sfx('gasp', 0.6);
    hero.express('shocked'); await this.W(1.3);
    await this.hero('WHAT?! ONE TRILLION?!', 'shocked', 0.8);
    c.cut(hero.root.localToWorld(V(0.3, 1.55, 1.2)), hero.root.localToWorld(V(0, 1.6, 0)), 34); hero.body.gesture('think', 3.2); hero.express('confused');
    await this.hero("Wait. That's still not enough. The gateway is worth two trillion!", 'confused', 0.4);
    shotStr(); st.body.gesture('open', 1.4); await this.W(0.5); st.express('happy');
    await this.stranger("You're competing for the gateway?", 'happy', 0.8);
    st.express('worried'); st.body.gesture('emphR', 1.8); g.hero.body.setPose('stand', 0.8);
    await this.stranger("I don't want to enter that dimension myself. It's dangerous. Finding dinosaur cards inside is extremely difficult.", 'worried', 0.5);
    st.body.gesture('shrug', 1.6);
    await this.stranger("Most of the dinosaurs there aren't friendly.", 'worried', 0.5);
    c.cut(V(H.x + 3.0, 0.9, H.z + 3.6), V(rap.root.position.x, 0.8, rap.root.position.z), 36); st.body.lookAt(() => rap.root.position.clone().setY(0.9), 1); rap.lookAt(() => st.root.position.clone().setY(1.2)); st.express('amazed');
    await this.stranger('But you have something special.', 'amazed', 0.7);
    shotStr(); st.body.lookAt(() => hero.root.position.clone().setY(1.6), 1); st.body.gesture('point', 1.6); st.express('determined');
    await this.stranger("Find me several dinosaur cards from that dimension. I'll use my money and connections to bid for the gateway on your behalf.", 'determined', 0.5);
    shotHero(); hero.body.lookAt(() => st.root.position.clone().setY(1.6), 1); hero.express('curious'); hero.body.gesture('think', 2.6);
    await this.hero('Wait... So I collect the cards, and you handle the bidding?', 'curious', 0.4);
    shotStr(); await this.stranger('Exactly.', 'happy', 0.6);
    c.cut(hero.root.localToWorld(V(-0.3, 1.5, 1.1)), hero.root.localToWorld(V(0, 1.6, 0)), 30); hero.express('determined'); hero.body.gesture('emphR', 1.2);
    await this.hero('Deal.', 'determined', 0.5);
  }

  /* ------------------------------------------------ SCENE 8: THE FIRST MOVE CARD (7:55 - 8:50) */
  private async scene8() {
    const g = this.g, c = g.cine, hero = g.hero, st = g.stranger, rap = g.raptor, act = g.activator, f = g.forest!;
    const H = hero.root.position;
    // orange move card appears
    const mv = new Card3D(CARDS.wind_charge); g.moveCard = mv; f.scene.add(mv.group);
    // orange card reveal: three-quarter front of the stranger — his face and the card artwork close-up
    this.trackSmooth(() => ({ pos: st.root.localToWorld(V(-1.15, 1.55, 1.22)), look: st.root.localToWorld(V(-0.17, 1.4, 0.32)) }), 5);
    c.fov = 38;
    st.body.setHandMode(1, 'pinch'); st.body.reach(1, st.root.localToWorld(V(-0.2, 1.3, 0.3)), 1, 1.0);
    const rel = this.hold(st, 1, mv.group, V(0, 0, 0), this.faceCam(V(-1.15, 1.55, 1.22), V(-0.2, 1.3, 0.3)));
    g.audio.sfx('pickup', 0.8); g.audio.setMusic('mystery', 3);
    await this.W(1.6);
    g.ui.toast('MOVE CARD · WIND CHARGE', 3);
    await this.stranger('Your dinosaur has a wind attribute.', 'happy', 0.5);
    await this.stranger('This is a Wind Charge.', 'determined', 0.4);
    await this.stranger('Move cards can activate special abilities in dinosaurs that are compatible with their attributes.', 'happy', 0.6);
    // he hands it over — two-shot: both faces visible with the orange card between them
    this.trackSmooth(() => {
      const a = hero.root.position, b = st.root.position;
      const side = new THREE.Vector3().subVectors(b, a).setY(0).normalize();
      const perp = new THREE.Vector3().crossVectors(V(0, 1, 0), side).normalize();
      const mid = hero.root.localToWorld(V(-0.05, 1.42, 0.45))
        .lerp(V((a.x + b.x) / 2, 1.55, (a.z + b.z) / 2), 0.4);
      return { pos: mid.clone().add(perp.multiplyScalar(2.0)).add(V(0, 0.15, 0)), look: mid };
    }, 5);
    c.fov = 36;
    st.body.reach(1, hero.root.localToWorld(V(-0.1, 1.25, 0.5)), 1, 0.7); await this.W(0.9);
    hero.body.setHandMode(1, 'pinch'); hero.body.reach(1, hero.root.localToWorld(V(-0.1, 1.25, 0.5)), 0.9, 0.5); await this.W(0.5);
    rel(); this.mvHold = this.hold(hero, 1, mv.group, V(0, 0, 0), this.faceCam(V(-0.95, 1.66, 1.3), V(-0.12, 1.25, 0.36))); st.body.reach(1, null, 0, 0.6); g.audio.sfx('card_slide', 0.6);
    hero.body.reach(1, this.rootPoint(hero, -0.12, 1.25, 0.36), 0.9, 0.7); hero.express('amazed');
    // receive close-up: orange card in hand with the hero's face above it
    this.trackSmooth(() => ({ pos: hero.root.localToWorld(V(-0.95, 1.66, 1.3)), look: hero.root.localToWorld(V(-0.04, 1.36, 0.35)) }), 5);
    c.fov = 36;
    await this.W(1.4);
    // insert into the activator
    hero.body.reach(1, () => act.slot.getWorldPosition(new THREE.Vector3()).add(V(0, 0.09, 0.015)), 1, 0.8);
    await this.W(1.0);
    this.mvHold?.(); this.mvHold = null; mv.group.removeFromParent(); f.scene.add(mv.group);
    const act2 = g.activator; act2.clearCard(); await this.C(act2.insert(mv, 0.8)); g.audio.sfx('card_slide', 1); g.audio.sfx('beep_ok');
    act2.screen(['MOVE CARD', 'WIND CHARGE', 'ATTR: WIND ✓'], '#ffb347'); act2.setLed(0xffb347);
    g.ui.deviceMessage(['MOVE CARD: WIND CHARGE', 'ATTRIBUTE MATCH: WIND', 'ABILITY READY'], false, 3.5);
    hero.body.reach(1, null, 0, 0.6);
    // wind aura around the raptor
    c.tracker = null; c.cut(V(H.x + 3.2, 1.0, H.z + 4.0), V(rap.root.position.x, 0.9, rap.root.position.z), 36);
    g.effects.windAura(rap.root); g.audio.sfx('glow_rise', 0.6); rap.play('curious', 1.8); g.audio.setMusic('build', 2);
    await this.W(2.4);
    // activation close-up: device, slot and the indicator as the button is pressed
    this.trackSmooth(() => ({ pos: hero.root.localToWorld(V(-0.6, 1.38, 0.88)), look: hero.root.localToWorld(V(0.14, 1.05, 0.3)) }), 5);
    c.fov = 32;
    hero.express('determined'); hero.body.reach(1, () => act.group.localToWorld(V(0.062, -0.012, 0.03)), 0.95, 0.7); hero.body.setHandMode(1, 'point');
    await this.W(1.2); await this.C(act.pressButton()); g.audio.sfx('beep_ok', 1); act.setGlow(1);
    hero.body.reach(1, null, 0, 0.5); hero.body.setHandMode(1, 'default');
    // the charge
    const dir = V(0.85, 0, -0.52);
    c.tracker = null; this.track(() => ({ pos: rap.root.position.clone().add(V(-3.4, 2.2, 5.2)), look: rap.root.position.clone().add(V(2.0, 0.7, -1.2)) }), 3);
    c.fov = 44;
    await this.W(0.5);
    await this.C(g.ai.charge(dir, 10.5));
    g.ai.idle(); g.effects.windAura(null);
    c.tracker = null; c.cut(hero.root.localToWorld(V(-0.4, 1.6, 0.9)), V(H.x + 5, 1.1, H.z - 2), 36);
    hero.body.setPose('standExcited', 0.4); hero.express('excited'); hero.body.lookAt(() => rap.root.position.clone().setY(1.0), 1);
    await this.hero('THIS IS INSANE!', 'excited', 0.7);
    // final warning
    c.cut(st.root.localToWorld(V(0.3, 1.55, -0.8)), st.root.localToWorld(V(0, 1.6, 0.2)), 33); st.body.lookAt(() => hero.root.position.clone().setY(1.6), 1); st.express('worried');
    g.audio.setMusic('stranger', 3);
    await this.stranger('Remember. Not every dinosaur in that dimension is friendly. Some are extremely difficult to approach.', 'worried', 0.5);
    await this.stranger("You'll need to earn their trust.", 'determined', 0.8);
    st.body.reach(1, st.root.localToWorld(V(-0.1, 1.2, 0.5)), 0.9, 0.7); st.body.setHandMode(1, 'pinch'); await this.W(0.6);
    g.ui.toast('EXPEDITION ACCESS PASS RECEIVED · COORDINATES SYNCED', 4.5); g.audio.sfx('success', 0.7); g.audio.sfx('beep_ok', 0.7);
    act.screen(['EXPEDITION PASS', 'GATEWAY ACCESS', 'COORDS: SYNCED'], '#6fe3d8');
    await this.W(2.2); st.body.reach(1, null, 0, 0.5); st.body.setHandMode(1, 'default');
  }

  /* ------------------------------------------------ END OF CINEMATIC (8:50 - 9:00) */
  private async ending() {
    const g = this.g, c = g.cine, hero = g.hero, st = g.stranger, rap = g.raptor;
    const H = hero.root.position;
    g.audio.setMusic('adventure', 3);
    hero.body.lookAt(null); hero.body.setPose('stand', 1.0); hero.express('happy'); hero.body.reach(0, null, 0, 0.6); hero.body.reach(1, null, 0, 0.6);
    g.ai.goTo(V(H.x + 1.3, 0, H.z + 1.2), 1.2, 0.2); await this.faceTowards(hero, V(H.x + 10, 0, H.z - 3), 0.9);
    st.body.lookAt(null); this.faceTowards(st, V(30, 0, 12), 0.8);
    c.cut(hero.root.localToWorld(V(0.4, 1.8, -3.4)), hero.root.localToWorld(V(0, 1.3, 3)), 40);
    this.walk(st, [V(14, f2(g, 14, 6), 6), V(26, f2(g, 26, 9), 9)], 1.5, 0.3);
    await this.C(c.move({ pos: hero.root.localToWorld(V(0.2, 1.65, -2.2)), look: hero.root.localToWorld(V(0.5, 1.3, 3)), dur: 6, ease: 'sine.inOut' }));
    void rap;
    await this.C(g.ui.fade(1, 1.6));
    g.ui.letterbox(false); g.ui.setFadeInstant(1);
    await this.C(g.ui.titleCard('THE LOST DIMENSION', 'YOUR JOURNEY BEGINS.', 3.0));
  }
}
function f2(g: Game, x: number, z: number) { return g.forest!.ground(x, z); }
