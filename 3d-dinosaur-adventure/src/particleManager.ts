import * as THREE from 'three';

export interface EmitOpts {
  pos: THREE.Vector3;
  vel?: THREE.Vector3;
  spread?: number; // positional randomness
  velSpread?: number;
  life?: number;
  size?: number;
  sizeGrow?: number;
  color?: THREE.ColorRepresentation;
  alpha?: number;
  gravity?: number;
  drag?: number;
}

const VERT = /* glsl */ `
attribute float aSize; attribute vec4 aColor; varying vec4 vColor; uniform float uScale;
void main(){ vColor=aColor; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=max(aSize*uScale/max(0.1,-mv.z),0.0); gl_Position=projectionMatrix*mv; }`;
const FRAG = /* glsl */ `
varying vec4 vColor;
void main(){ float d=length(gl_PointCoord-0.5)*2.0; float a=smoothstep(1.0,0.0,d); gl_FragColor=vec4(vColor.rgb, vColor.a*a*a); if(gl_FragColor.a<0.003) discard; }`;

/** Fixed-capacity pooled point-sprite emitter (zero allocation per frame). */
export class ParticlePool {
  readonly points: THREE.Points;
  private geo = new THREE.BufferGeometry();
  private mat: THREE.ShaderMaterial;
  private pos: Float32Array; private size: Float32Array; private col: Float32Array;
  private vel: Float32Array; private life: Float32Array; private maxLife: Float32Array;
  private grav: Float32Array; private drag: Float32Array; private grow: Float32Array; private size0: Float32Array; private a0: Float32Array;
  private head = 0;
  private tmpC = new THREE.Color();
  constructor(readonly capacity: number, additive: boolean) {
    const n = capacity;
    this.pos = new Float32Array(n * 3); this.size = new Float32Array(n); this.col = new Float32Array(n * 4);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.maxLife = new Float32Array(n).fill(1);
    this.grav = new Float32Array(n); this.drag = new Float32Array(n); this.grow = new Float32Array(n); this.size0 = new Float32Array(n); this.a0 = new Float32Array(n);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uScale: { value: 600 } },
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
  }
  setScale(s: number) { this.mat.uniforms.uScale.value = s; }
  emit(o: EmitOpts) {
    const i = this.head; this.head = (this.head + 1) % this.capacity;
    const s = o.spread ?? 0, vs = o.velSpread ?? 0;
    this.pos[i * 3] = o.pos.x + (Math.random() - 0.5) * s; this.pos[i * 3 + 1] = o.pos.y + (Math.random() - 0.5) * s; this.pos[i * 3 + 2] = o.pos.z + (Math.random() - 0.5) * s;
    this.vel[i * 3] = (o.vel?.x ?? 0) + (Math.random() - 0.5) * vs; this.vel[i * 3 + 1] = (o.vel?.y ?? 0) + (Math.random() - 0.5) * vs; this.vel[i * 3 + 2] = (o.vel?.z ?? 0) + (Math.random() - 0.5) * vs;
    this.life[i] = this.maxLife[i] = (o.life ?? 1.5) * (0.7 + Math.random() * 0.6);
    this.size0[i] = (o.size ?? 0.2) * (0.7 + Math.random() * 0.6); this.size[i] = this.size0[i];
    this.grow[i] = o.sizeGrow ?? 0; this.grav[i] = o.gravity ?? 0; this.drag[i] = o.drag ?? 0.5;
    this.tmpC.set(o.color ?? 0xffffff);
    this.col[i * 4] = this.tmpC.r; this.col[i * 4 + 1] = this.tmpC.g; this.col[i * 4 + 2] = this.tmpC.b; this.a0[i] = o.alpha ?? 0.6;
  }
  update(dt: number) {
    const n = this.capacity;
    for (let i = 0; i < n; i++) {
      if (this.life[i] <= 0) { this.col[i * 4 + 3] = 0; this.size[i] = 0; continue; }
      this.life[i] -= dt;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= k; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - this.grav[i] * dt; this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const t = 1 - this.life[i] / this.maxLife[i];
      const fade = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
      this.col[i * 4 + 3] = this.a0[i] * Math.max(0, fade);
      this.size[i] = this.size0[i] + this.grow[i] * t;
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
  }
  clear() { this.life.fill(0); }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

/** Pooled instanced rigid pieces (leaves, debris). */
export class MeshPool {
  readonly mesh: THREE.InstancedMesh;
  private p: Float32Array; private v: Float32Array; private r: Float32Array; private w: Float32Array;
  private life: Float32Array; private sc: Float32Array; private grav: Float32Array; private floor: Float32Array;
  private head = 0;
  private dummy = new THREE.Object3D();
  private col = new THREE.Color();
  constructor(readonly capacity: number, geo: THREE.BufferGeometry, mat: THREE.Material, private bounce: boolean) {
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.castShadow = false;
    this.p = new Float32Array(capacity * 3); this.v = new Float32Array(capacity * 3); this.r = new Float32Array(capacity * 3); this.w = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity); this.sc = new Float32Array(capacity * 3); this.grav = new Float32Array(capacity); this.floor = new Float32Array(capacity);
    const d = this.dummy; d.scale.setScalar(0); d.updateMatrix();
    for (let i = 0; i < capacity; i++) { this.mesh.setMatrixAt(i, d.matrix); this.mesh.setColorAt(i, this.col.set(0xffffff)); }
  }
  emit(pos: THREE.Vector3, vel: THREE.Vector3, scale: THREE.Vector3, color: THREE.ColorRepresentation, life: number, gravity: number, floorY: number) {
    const i = this.head; this.head = (this.head + 1) % this.capacity;
    this.p[i * 3] = pos.x; this.p[i * 3 + 1] = pos.y; this.p[i * 3 + 2] = pos.z;
    this.v[i * 3] = vel.x; this.v[i * 3 + 1] = vel.y; this.v[i * 3 + 2] = vel.z;
    this.r[i * 3] = Math.random() * 6; this.r[i * 3 + 1] = Math.random() * 6; this.r[i * 3 + 2] = Math.random() * 6;
    this.w[i * 3] = (Math.random() - 0.5) * 8; this.w[i * 3 + 1] = (Math.random() - 0.5) * 8; this.w[i * 3 + 2] = (Math.random() - 0.5) * 8;
    this.sc[i * 3] = scale.x; this.sc[i * 3 + 1] = scale.y; this.sc[i * 3 + 2] = scale.z;
    this.life[i] = life; this.grav[i] = gravity; this.floor[i] = floorY;
    this.mesh.setColorAt(i, this.col.set(color)); if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt: number) {
    const d = this.dummy;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const i3 = i * 3;
      this.v[i3 + 1] -= this.grav[i] * dt;
      this.p[i3] += this.v[i3] * dt; this.p[i3 + 1] += this.v[i3 + 1] * dt; this.p[i3 + 2] += this.v[i3 + 2] * dt;
      if (this.p[i3 + 1] < this.floor[i] + 0.03) {
        this.p[i3 + 1] = this.floor[i] + 0.03;
        if (this.bounce && Math.abs(this.v[i3 + 1]) > 1) { this.v[i3 + 1] *= -0.3; this.v[i3] *= 0.6; this.v[i3 + 2] *= 0.6; this.w[i3] *= 0.5; this.w[i3 + 1] *= 0.5; this.w[i3 + 2] *= 0.5; }
        else { this.v[i3] *= 0.85; this.v[i3 + 1] = 0; this.v[i3 + 2] *= 0.85; this.w[i3] *= 0.8; this.w[i3 + 1] *= 0.8; this.w[i3 + 2] *= 0.8; }
      }
      this.r[i3] += this.w[i3] * dt; this.r[i3 + 1] += this.w[i3 + 1] * dt; this.r[i3 + 2] += this.w[i3 + 2] * dt;
      d.position.set(this.p[i3], this.p[i3 + 1], this.p[i3 + 2]);
      d.rotation.set(this.r[i3], this.r[i3 + 1], this.r[i3 + 2]);
      const fade = Math.min(1, this.life[i] * 1.5);
      if (this.life[i] <= 0) d.scale.setScalar(0); else d.scale.set(this.sc[i3] * fade, this.sc[i3 + 1] * fade, this.sc[i3 + 2] * fade);
      d.updateMatrix(); this.mesh.setMatrixAt(i, d.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() { this.life.fill(0); const d = this.dummy; d.scale.setScalar(0); d.updateMatrix(); for (let i = 0; i < this.capacity; i++) this.mesh.setMatrixAt(i, d.matrix); this.mesh.instanceMatrix.needsUpdate = true; }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Owns all pooled effects pools; attach to the active scene. */
export class ParticleManager {
  dust: ParticlePool; glow: ParticlePool; motes: ParticlePool;
  leaves: MeshPool; debris: MeshPool;
  private scene: THREE.Scene | null = null;
  private moteCfg: { center: THREE.Vector3; size: THREE.Vector3; rate: number; color: number; acc: number } | null = null;

  constructor(private quality: number) {
    const q = Math.max(0.4, quality);
    this.dust = new ParticlePool(Math.floor(500 * q), false);
    this.glow = new ParticlePool(Math.floor(700 * q), true);
    this.motes = new ParticlePool(Math.floor(260 * q), true);
    const lg = new THREE.PlaneGeometry(0.14, 0.09);
    const lm = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 });
    this.leaves = new MeshPool(Math.floor(160 * q), lg, lm, false);
    const bm = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    this.debris = new MeshPool(Math.floor(120 * q), new THREE.BoxGeometry(1, 1, 1), bm, true);
    this.debris.mesh.castShadow = true;
  }

  attach(scene: THREE.Scene) {
    this.detach();
    this.scene = scene;
    [this.dust.points, this.glow.points, this.motes.points, this.leaves.mesh, this.debris.mesh].forEach((o) => scene.add(o));
  }
  detach() {
    if (!this.scene) return;
    [this.dust.points, this.glow.points, this.motes.points, this.leaves.mesh, this.debris.mesh].forEach((o) => this.scene!.remove(o));
    this.scene = null;
  }
  clearAll() { this.dust.clear(); this.glow.clear(); this.motes.clear(); this.leaves.clear(); this.debris.clear(); this.moteCfg = null; }

  setViewport(heightPx: number, fovDeg: number) {
    const s = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
    this.dust.setScale(s); this.glow.setScale(s); this.motes.setScale(s);
  }

  /** Persistent floating dust motes within a box (sunlight dust, pollen). */
  setMotes(center: THREE.Vector3, size: THREE.Vector3, rate: number, color = 0xfff1cf) {
    this.moteCfg = { center: center.clone(), size: size.clone(), rate: rate * this.quality, color, acc: 0 };
  }
  stopMotes() { this.moteCfg = null; }

  burstDust(pos: THREE.Vector3, n: number, speed = 1.5, size = 0.5, color: THREE.ColorRepresentation = 0xb9a58a, life = 2.2, up = 0.6) {
    n = Math.ceil(n * this.quality);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      _v.set(Math.cos(a) * speed, up * speed * Math.random(), Math.sin(a) * speed);
      this.dust.emit({ pos, vel: _v, spread: 0.3, velSpread: speed * 0.5, life, size, sizeGrow: size * 2, color, alpha: 0.35, gravity: -0.05, drag: 1.2 });
    }
  }
  burstGlow(pos: THREE.Vector3, n: number, speed = 2, size = 0.12, color: THREE.ColorRepresentation = 0x9fe8ff, life = 1.2, gravity = 0) {
    n = Math.ceil(n * this.quality);
    for (let i = 0; i < n; i++) {
      _v.set(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.3 + Math.random()));
      this.glow.emit({ pos, vel: _v, life, size, color, alpha: 0.9, gravity, drag: 1.5 });
    }
  }
  burstDebris(pos: THREE.Vector3, n: number, floorY: number, spread = 1.2, color1 = 0xd8cfc0, color2 = 0x6b5338) {
    n = Math.ceil(n * Math.max(0.5, this.quality));
    for (let i = 0; i < n; i++) {
      _v.set(pos.x + (Math.random() - 0.5) * spread, pos.y, pos.z + (Math.random() - 0.5) * spread);
      _v2.set((Math.random() - 0.5) * 2, -Math.random() * 2, (Math.random() - 0.5) * 2);
      const s = 0.04 + Math.random() * 0.14;
      _s.set(s * (1 + Math.random() * 3), s * 0.5, s * (1 + Math.random() * 2));
      this.debris.emit(_v, _v2, _s, Math.random() > 0.45 ? color1 : color2, 14, 9.8, floorY);
    }
  }
  /** Leaves pushed outward from a point (wind). */
  blowLeaves(center: THREE.Vector3, n: number, speed: number, floorY: number) {
    n = Math.ceil(n * this.quality);
    const cols = [0x4f7a2e, 0x6e8f34, 0x8a7a2a, 0x3f6a2a];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      _v.set(center.x + Math.cos(a) * 0.5, floorY + 0.1 + Math.random() * 0.5, center.z + Math.sin(a) * 0.5);
      _v2.set(Math.cos(a) * speed * (0.5 + Math.random()), 1 + Math.random() * 2.5, Math.sin(a) * speed * (0.5 + Math.random()));
      _s.setScalar(0.8 + Math.random() * 0.8);
      this.leaves.emit(_v, _v2, _s, cols[i % cols.length], 3 + Math.random() * 2, 1.2, floorY);
    }
  }

  update(dt: number, camPos?: THREE.Vector3) {
    if (this.moteCfg) {
      const m = this.moteCfg; m.acc += dt * m.rate;
      while (m.acc >= 1) {
        m.acc -= 1;
        _v.set(m.center.x + (Math.random() - 0.5) * m.size.x, m.center.y + (Math.random() - 0.5) * m.size.y, m.center.z + (Math.random() - 0.5) * m.size.z);
        _v2.set((Math.random() - 0.5) * 0.05, 0.015 + Math.random() * 0.02, (Math.random() - 0.5) * 0.05);
        this.motes.emit({ pos: _v, vel: _v2, life: 9, size: 0.018 + Math.random() * 0.02, color: m.color, alpha: 0.7, drag: 0.1 });
      }
    }
    void camPos;
    this.dust.update(dt); this.glow.update(dt); this.motes.update(dt);
    this.leaves.update(dt); this.debris.update(dt);
  }
  dispose() { this.detach(); this.dust.dispose(); this.glow.dispose(); this.motes.dispose(); this.leaves.dispose(); this.debris.dispose(); }
}
