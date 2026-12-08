import * as THREE from 'three';
import gsap from 'gsap';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { ParticleManager } from './particleManager';
import type { AudioManager } from './audioManager';
import type { CinematicCamera } from './cameraController';
import { softGlowTexture } from './environmentBuilder';
import { TAU } from './config';
import type { QualitySettings } from './config';

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 1.0 }, uSat: { value: 1.0 }, uGrain: { value: 0.03 }, uWarp: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uFlash: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform float uVig; uniform float uSat; uniform float uGrain; uniform float uWarp; uniform vec3 uTint; uniform float uFlash; varying vec2 vUv;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))+uTime)*43758.5453); }
  void main(){
    vec2 uv=vUv; vec2 c=uv-0.5; float d=length(c);
    if(uWarp>0.0){ float w=sin(d*38.0-uTime*9.0)*0.0045*uWarp*smoothstep(0.75,0.0,d); uv+=normalize(c+vec2(1e-5))*w; }
    vec3 col=texture2D(tDiffuse,uv).rgb;
    if(uWarp>0.0){ col.r=texture2D(tDiffuse,uv+c*0.004*uWarp).r; col.b=texture2D(tDiffuse,uv-c*0.004*uWarp).b; }
    float l=dot(col,vec3(0.2126,0.7152,0.0722)); col=mix(vec3(l),col,uSat);
    col*=uTint;
    float vig=smoothstep(0.95,0.28,d*uVig*1.25); col*=mix(1.0,vig,0.6);
    col+=(hash(uv*vec2(1920.0,1080.0))-0.5)*uGrain;
    col+=vec3(uFlash);
    gl_FragColor=vec4(col,1.0);
  }`,
};

/** Post-processing: bloom, colour grade, vignette, grain and the summoning distortion pulse. */
export class PostFX {
  private composer: EffectComposer; private renderPass: RenderPass; private bloom: UnrealBloomPass; private grade: ShaderPass; private output: OutputPass;
  enabled: boolean;
  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, q: QualitySettings) {
    this.enabled = q.postFX;
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.28, 0.65, 0.92); this.bloom.enabled = q.bloom;
    this.grade = new ShaderPass(GradeShader); this.output = new OutputPass();
    this.composer.addPass(this.renderPass); this.composer.addPass(this.bloom); this.composer.addPass(this.grade); this.composer.addPass(this.output);
  }
  setScene(scene: THREE.Scene, camera: THREE.Camera) { this.renderPass.scene = scene; this.renderPass.camera = camera; }
  setSize(w: number, h: number, pr: number) { this.composer.setPixelRatio(pr); this.composer.setSize(w, h); }
  setGrade(o: { tint?: [number, number, number]; sat?: number; vig?: number; grain?: number; bloom?: number }) {
    const u = this.grade.uniforms;
    if (o.tint) u.uTint.value.set(...o.tint); if (o.sat !== undefined) u.uSat.value = o.sat; if (o.vig !== undefined) u.uVig.value = o.vig; if (o.grain !== undefined) u.uGrain.value = o.grain;
    if (o.bloom !== undefined) this.bloom.strength = o.bloom;
  }
  get warp() { return this.grade.uniforms.uWarp.value as number; }
  set warp(v: number) { this.grade.uniforms.uWarp.value = v; }
  set flash(v: number) { this.grade.uniforms.uFlash.value = v; }
  render(dt: number, t: number, scene: THREE.Scene, camera: THREE.Camera) {
    if (!this.enabled) { this.renderer.render(scene, camera); return; }
    this.grade.uniforms.uTime.value = t % 100;
    this.composer.render(dt);
  }
  dispose() { this.composer.dispose(); }
}

/** High-level, pooled visual effects for the story beats. */
export class EffectManager {
  private root = new THREE.Group();
  private rings: THREE.Mesh[] = []; private column: THREE.Mesh; private flashSprite: THREE.Sprite; private summonLight: THREE.PointLight;
  private streaks: Array<{ m: THREE.Mesh; life: number }> = []; private streakHead = 0;
  private beam: THREE.Mesh;
  private spiral: { on: boolean; pos: THREE.Vector3; t: number; radius: number; rise: number } = { on: false, pos: new THREE.Vector3(), t: 0, radius: 3, rise: 1 };
  private aura: { root: THREE.Object3D | null; t: number } = { root: null, t: 0 };
  private tmp = new THREE.Vector3(); private tmp2 = new THREE.Vector3();
  private glowTex = softGlowTexture(128);
  constructor(private particles: ParticleManager, private audio: AudioManager, private cam: CinematicCamera, readonly post: PostFX) {
    const rm = () => new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.025, 8, 64), rm()); r.rotation.x = Math.PI / 2; r.visible = false; r.renderOrder = 6; this.root.add(r); this.rings.push(r); }
    const cg = new THREE.CylinderGeometry(1, 1, 8, 32, 1, true); cg.translate(0, 4, 0);
    this.column = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: 0xbff4ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.column.visible = false; this.column.renderOrder = 6; this.root.add(this.column);
    this.flashSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xdff8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.flashSprite.visible = false; this.flashSprite.renderOrder = 7; this.root.add(this.flashSprite);
    this.summonLight = new THREE.PointLight(0x9fe8ff, 0, 18, 2); this.root.add(this.summonLight);
    const sg = new THREE.PlaneGeometry(0.05, 1.6); sg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); m.visible = false; this.root.add(m); this.streaks.push({ m, life: 0 }); }
    this.beam = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.004), new THREE.MeshBasicMaterial({ color: 0x8ffff0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.beam.visible = false;
  }
  attach(scene: THREE.Scene) { scene.add(this.root); }
  detach() { this.root.removeFromParent(); }
  reset() { gsap.killTweensOf(this.post); this.post.warp = 0; this.post.flash = 0; this.spiral.on = false; this.aura.root = null; this.rings.forEach((r) => (r.visible = false)); this.column.visible = false; this.flashSprite.visible = false; this.summonLight.intensity = 0; this.streaks.forEach((s) => { s.life = 0; s.m.visible = false; }); this.beam.removeFromParent(); }

  /** Ceiling impact: dust, debris, camera shake and sound. */
  ceilingCrash(hole: THREE.Vector3, floorY: number) {
    this.audio.sfx('impact', 1); this.audio.sfx('wood_break', 1); this.audio.sfx('debris', 0.9);
    this.cam.shake(1.0, 2.6);
    const p = hole.clone();
    this.particles.burstDust(p, 40, 2.4, 0.9, 0xcfc6b8, 4.5, 0.2);
    this.particles.burstDebris(p, 70, floorY, 1.8);
    gsap.delayedCall(0.5, () => { this.particles.burstDust(p.clone().setY(floorY + 0.2), 25, 1.6, 0.8, 0xcfc6b8, 5, 0.3); this.audio.sfx('thud', 0.9); this.cam.shake(0.5, 1.2); });
    gsap.delayedCall(1.4, () => this.particles.burstDebris(p, 25, floorY, 1.2));
  }

  /** Scanning beam sweeping over a card on the device. */
  scanBeam(parent: THREE.Object3D, dur = 1.6): Promise<void> {
    this.audio.sfx('scan');
    parent.add(this.beam); this.beam.visible = true; this.beam.position.set(0, 0.0, 0.01);
    const m = this.beam.material as THREE.MeshBasicMaterial; m.opacity = 0.95;
    return new Promise((res) => {
      const tl = gsap.timeline({ onComplete: () => { this.beam.visible = false; this.beam.removeFromParent(); res(); } });
      tl.fromTo(this.beam.position, { y: 0.045 }, { y: 0.135, duration: dur / 2, ease: 'sine.inOut' }).to(this.beam.position, { y: 0.045, duration: dur / 2, ease: 'sine.inOut' });
      tl.to(m, { opacity: 0, duration: 0.2 }, '>-0.2');
    });
  }

  /** The signature Velociraptor summoning: wind, rings, light column, flash and distortion. `onPeak` fires at the flash. */
  summon(pos: THREE.Vector3, floorY: number, onPeak: () => void): Promise<void> {
    const base = new THREE.Vector3(pos.x, floorY + 0.03, pos.z);
    this.root.position.copy(base);
    this.audio.sfx('summon');
    this.spiral.on = true; this.spiral.pos.copy(base); this.spiral.t = 0;
    this.particles.blowLeaves(base, 40, 3.5, floorY);
    this.particles.burstDust(base, 22, 3, 0.9, 0xb9a58a, 3.5, 0.15);
    this.column.visible = true; this.column.scale.set(0.05, 1, 0.05); (this.column.material as THREE.MeshBasicMaterial).opacity = 0;
    this.summonLight.position.set(0, 1.2, 0);
    const tl = gsap.timeline();
    const cm = this.column.material as THREE.MeshBasicMaterial;
    this.rings.forEach((r, i) => { r.visible = true; r.scale.setScalar(0.2); (r.material as THREE.MeshBasicMaterial).opacity = 0; const d = i * 0.7;
      tl.fromTo(r.scale, { x: 3.2, y: 3.2, z: 3.2 }, { x: 0.35, y: 0.35, z: 0.35, duration: 2.6, ease: 'power1.in' }, d)
        .fromTo((r.material as THREE.MeshBasicMaterial), { opacity: 0 }, { opacity: 0.85, duration: 1.4 }, d)
        .to(r.position, { y: 0.1 + i * 0.5, duration: 2.6 }, d); });
    tl.to(this.summonLight, { intensity: 40, duration: 3.2, ease: 'power2.in' }, 0)
      .to(cm, { opacity: 0.35, duration: 3.0 }, 0).to(this.column.scale, { x: 0.7, z: 0.7, duration: 3.0, ease: 'power2.in' }, 0)
      .to(this.post, { warp: 1, duration: 2.8 }, 0.2)
      .add(() => { this.cam.shake(0.25, 3); }, 0.5)
      .add(() => {
        // PEAK: flash, burst, shake
        onPeak();
        this.audio.sfx('swell', 0.5);
        this.cam.shake(0.9, 1.8);
        this.particles.burstGlow(this.tmp.copy(base).setY(floorY + 1), 90, 7, 0.16, 0xbff4ff, 1.8, -0.5);
        this.particles.burstDust(base, 40, 5.5, 1.2, 0xb9a58a, 3.5, 0.2);
        this.particles.blowLeaves(base, 80, 7, floorY);
        this.rings.forEach((r) => { r.visible = true; (r.material as THREE.MeshBasicMaterial).opacity = 0.9; });
        this.spiral.on = false;
      }, 3.2)
      .to(this.rings.map((r) => r.scale), { x: 6, y: 6, z: 6, duration: 1.4, ease: 'power2.out' }, 3.2)
      .to(this.rings.map((r) => r.material), { opacity: 0, duration: 1.4 }, 3.2)
      .to(this.summonLight, { intensity: 90, duration: 0.15 }, 3.2).to(this.summonLight, { intensity: 0, duration: 2.0, ease: 'power2.out' }, 3.4)
      .to(cm, { opacity: 0.9, duration: 0.15 }, 3.2).to(cm, { opacity: 0, duration: 1.8 }, 3.4).to(this.column.scale, { x: 1.6, z: 1.6, duration: 1.8 }, 3.2)
      .add(() => { this.flashSprite.visible = true; this.flashSprite.position.set(0, 1.0, 0); this.flashSprite.scale.setScalar(2); (this.flashSprite.material as THREE.SpriteMaterial).opacity = 1; }, 3.2)
      .to(this.flashSprite.scale, { x: 12, y: 12, duration: 1.6, ease: 'power2.out' }, 3.2).to(this.flashSprite.material, { opacity: 0, duration: 1.6 }, 3.25)
      .fromTo(this.post, { flash: 0.9 }, { flash: 0, duration: 0.9, ease: 'power2.out' }, 3.2)
      .to(this.post, { warp: 0, duration: 1.4 }, 3.4)
      .add(() => { this.column.visible = false; this.rings.forEach((r) => (r.visible = false)); this.flashSprite.visible = false; }, 5.4);
    return new Promise((res) => tl.eventCallback('onComplete', () => res()));
  }

  windAura(root: THREE.Object3D | null) { this.aura.root = root; }
  /** Called each frame while the Wind Charge runs. */
  windChargeTick(pos: THREE.Vector3, dir: THREE.Vector3, floorY: number) {
    const side = this.tmp2.set(-dir.z, 0, dir.x);
    for (let i = 0; i < 3; i++) {
      this.tmp.copy(pos).addScaledVector(side, (Math.random() - 0.5) * 1.2).setY(floorY + 0.15 + Math.random() * 1.1);
      this.particles.glow.emit({ pos: this.tmp, vel: new THREE.Vector3().copy(dir).multiplyScalar(-2), spread: 0.1, life: 0.6, size: 0.14, color: 0xcff8ff, alpha: 0.55, drag: 2 });
    }
    this.tmp.copy(pos).setY(floorY + 0.1);
    this.particles.dust.emit({ pos: this.tmp, vel: new THREE.Vector3(-dir.x * 1.2, 0.5, -dir.z * 1.2), spread: 0.6, velSpread: 1, life: 1.2, size: 0.4, sizeGrow: 0.9, color: 0xb9a58a, alpha: 0.28, drag: 1.4 });
    if (Math.random() < 0.55) this.particles.blowLeaves(pos, 1, 3, floorY);
    const s = this.streaks[this.streakHead]; this.streakHead = (this.streakHead + 1) % this.streaks.length;
    s.m.position.copy(pos).addScaledVector(side, (Math.random() - 0.5) * 1.4).setY(floorY + 0.2 + Math.random() * 1.2).addScaledVector(dir, -0.6);
    s.m.rotation.set(0, Math.atan2(dir.x, dir.z), 0); s.m.scale.set(1, 1, 0.6 + Math.random() * 1.2); s.m.position.sub(this.root.position); s.life = 0.35; s.m.visible = true;
  }
  windImpact(pos: THREE.Vector3, floorY: number) {
    this.particles.burstDust(pos, 26, 4, 0.9, 0xb9a58a, 2.2, 0.4); this.particles.burstGlow(this.tmp.copy(pos).setY(floorY + 0.5), 40, 5, 0.12, 0xcff8ff, 0.9);
    this.particles.blowLeaves(pos, 40, 6, floorY); this.cam.shake(0.25, 0.6);
  }

  update(dt: number, t: number) {
    if (this.spiral.on) {
      this.spiral.t += dt;
      const k = Math.min(1, this.spiral.t / 3.2);
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * TAU, r = (1 - k * 0.8) * (1.5 + Math.random() * 2.2);
        this.tmp.set(this.spiral.pos.x + Math.cos(a) * r, this.spiral.pos.y + Math.random() * 0.4, this.spiral.pos.z + Math.sin(a) * r);
        const tang = new THREE.Vector3(-Math.sin(a), 0.9 + k, Math.cos(a));
        this.particles.glow.emit({ pos: this.tmp, vel: tang.multiplyScalar(1.5 + k * 2), life: 1.6, size: 0.08 + Math.random() * 0.06, color: Math.random() > 0.5 ? 0xbff4ff : 0xfff0c0, alpha: 0.8, drag: 0.3 });
      }
      if (Math.random() < 0.6) { const a = Math.random() * TAU; this.tmp.set(this.spiral.pos.x + Math.cos(a) * 3.5, this.spiral.pos.y, this.spiral.pos.z + Math.sin(a) * 3.5); this.particles.dust.emit({ pos: this.tmp, vel: new THREE.Vector3(-Math.cos(a) * 1.6, 0.3, -Math.sin(a) * 1.6), life: 2, size: 0.5, sizeGrow: 1, color: 0xb9a58a, alpha: 0.25, drag: 0.6 }); }
      if (Math.random() < 0.5) this.particles.blowLeaves(this.spiral.pos, 1, -1.5, this.spiral.pos.y - 0.03);
    }
    if (this.aura.root) {
      const r = this.aura.root; r.getWorldPosition(this.tmp);
      const a = t * 6;
      for (let i = 0; i < 2; i++) { this.tmp2.set(this.tmp.x + Math.cos(a + i * 3.1) * 0.7, this.tmp.y + 0.2 + ((t * 0.8 + i * 0.5) % 1) * 1.0, this.tmp.z + Math.sin(a + i * 3.1) * 0.7); this.particles.glow.emit({ pos: this.tmp2, vel: new THREE.Vector3(0, 0.4, 0), life: 0.7, size: 0.1, color: 0xcff8ff, alpha: 0.7, drag: 1 }); }
    }
    for (const s of this.streaks) { if (s.life > 0) { s.life -= dt; (s.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, s.life / 0.35) * 0.7; if (s.life <= 0) s.m.visible = false; } }
    this.column.rotation.y += dt * 2;
  }
  dispose() { this.post.dispose(); this.glowTex.dispose(); this.root.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); }); }
}
