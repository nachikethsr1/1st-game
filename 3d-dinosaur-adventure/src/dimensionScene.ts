import * as THREE from 'three';
import gsap from 'gsap';
import { disposeObject, mulberry32, smoothstep, TAU } from './config';
import type { GameWorld, QualitySettings } from './config';
import { SkyDome, Tex, buildSkyEnvironment, buildTerrain, fbm, instanceFerns, instanceGrass, instanceRocks, instanceTrees, makeLightShafts, makeWater, WIND } from './environmentBuilder';
import type { Item } from './environmentBuilder';
import { DinosaurSystem } from './dinosaurSystem';
import type { WildDino } from './dinosaurSystem';
import type { CollisionManager } from './collisionManager';
import type { ParticleManager } from './particleManager';
import type { Landmarks } from './missionSystem';
import { Card3D } from './activatorSystem';
import { CARDS } from './cardSystem';

const riverZ = (x: number) => -14 + Math.sin(x * 0.045) * 9 + x * 0.05;
const cx = (z: number) => Math.sin(z * 0.025) * 14;

/** The first prehistoric valley: terrain, river, waterfall, vegetation, wild dinosaurs and the expedition gate. */
export class DimensionWorld implements GameWorld {
  readonly id = 'dimension' as const;
  readonly scene = new THREE.Scene();
  readonly sky: SkyDome;
  readonly sun: THREE.DirectionalLight;
  readonly dinos: DinosaurSystem;
  readonly landmarks: Landmarks;
  readonly spawn = new THREE.Vector3();
  private root = new THREE.Group();
  private water: { mesh: THREE.Mesh; tick: (t: number) => void };
  private fallMat: THREE.ShaderMaterial;
  private fallPos = new THREE.Vector3();
  private portalMat: THREE.ShaderMaterial;
  private birds: Array<{ g: THREE.Group; wl: THREE.Mesh; wr: THREE.Mesh; r: number; s: number; a: number; h: number; c: THREE.Vector3 }> = [];
  private cardObj: Card3D;
  private cardGlow: THREE.PointLight;
  private cardBeam: THREE.Mesh;
  private cardBaseY = 0;
  private cardPT = 0;
  private cardPos = new THREE.Vector3();
  private shafts: { group: THREE.Group; tick: (t: number) => void };
  private env: THREE.Texture;
  cardVisible = false;
  hf: (x: number, z: number) => number;

  constructor(renderer: THREE.WebGLRenderer, q: QualitySettings, collisions: CollisionManager, private particles: ParticleManager) {
    this.sky = new SkyDome(0x3a79c9, 0xe3e6d6, 0xfff0c8, 18);
    this.sky.sunDir.set(-0.5, 0.62, 0.45).normalize();
    this.scene.add(this.sky.group, this.root);
    this.scene.fog = new THREE.FogExp2(0xc8d9d0, 0.0072);
    this.env = buildSkyEnvironment(renderer, this.sky); this.scene.environment = this.env; this.scene.environmentIntensity = 0.65;
    this.sun = new THREE.DirectionalLight(0xfff0cc, 3.5); this.sun.castShadow = q.shadows; this.sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
    const sc = this.sun.shadow.camera; sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 10; sc.far = 200; this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target, new THREE.HemisphereLight(0xcfe6ff, 0x6a7a40, 0.75));
    const ts = q.textureSize;

    // ---- height field
    const hf = (x: number, z: number) => {
      const d = Math.abs(x - cx(z));
      const r = Math.hypot(x, z + 10);
      let h = (fbm(x * 0.03, z * 0.03, 4, 4) - 0.45) * 6 * (0.4 + 0.6 * smoothstep(0, 40, d));
      h += smoothstep(42, 95, d) * (16 + 30 * fbm(x * 0.012 + 3, z * 0.012, 3, 8)) + smoothstep(98, 128, r) * 42;
      const rd = Math.abs(z - riverZ(x));
      const ford = 1 - 0.88 * Math.exp(-(((x - 12) / 10) ** 2));
      h -= (1 - smoothstep(0, 7, rd)) * 3.4 * ford;
      h += smoothstep(30, 14, Math.hypot(x + 46, z + 54)) * 17;
      const pr = Math.hypot(x, z - 62);
      h = h + (1.0 - h) * smoothstep(34, 14, pr);
      return h;
    };
    this.hf = hf;
    collisions.clear(); collisions.setHeightFn(hf); collisions.setBounds(0, -10, 104);

    const grassMat = new THREE.MeshStandardMaterial({ map: Tex.grass(Math.min(512, ts), [56, 100, 42], [98, 138, 56], 70), roughness: 1, vertexColors: true });
    const c1 = new THREE.Color(), grassC = new THREE.Color(0.9, 1, 0.8), rockC = new THREE.Color(0.62, 0.58, 0.52), sandC = new THREE.Color(1.1, 1.0, 0.8);
    const terrain = buildTerrain(262, q.terrainSegments, hf, (x, z, h, slope) => {
      const n = fbm(x * 0.05, z * 0.05, 3, 11);
      c1.copy(grassC).multiplyScalar(0.8 + n * 0.5);
      c1.lerp(rockC, smoothstep(0.18, 0.5, slope) + smoothstep(22, 40, h) * 0.5);
      c1.lerp(sandC, (1 - smoothstep(0.5, 3.5, Math.abs(z - riverZ(x)))) * 0.7 * (h < 0 ? 1 : 0.5));
      return c1;
    }, grassMat);
    this.root.add(terrain);

    // ---- vegetation (instanced) + colliders
    const rng = mulberry32(77);
    const slopeAt = (x: number, z: number) => Math.hypot(hf(x + 1.5, z) - hf(x - 1.5, z), hf(x, z + 1.5) - hf(x, z - 1.5)) / 3;
    const CARD_X = 37.2, CARD_Z = -55.8;
    const ok = (x: number, z: number, maxSlope = 0.55, clear = 0) => { if (Math.abs(z - riverZ(x)) < 6.5) return false; if (Math.hypot(x, z - 62) < 15 && z > 50) return false; if (Math.hypot(x, z - 52) < 5) return false; if (clear && Math.hypot(x - CARD_X, z - CARD_Z) < clear) return false; return slopeAt(x, z) < maxSlope && Math.hypot(x, z + 10) < 112; };
    const pick = (n: number, minR: number, maxR: number, dens: number, s0: number, s1: number, slope = 0.55, clear = 6.5) => {
      const out: Item[] = []; let tries = 0;
      while (out.length < n * q.vegetation && tries++ < n * 14) { const a = rng() * TAU, r = minR + Math.sqrt(rng()) * (maxR - minR); const x = Math.cos(a) * r, z = Math.sin(a) * r - 10; if (!ok(x, z, slope, clear)) continue; if (fbm(x * 0.04, z * 0.04, 3, 21) < dens) continue; out.push({ x, y: hf(x, z), z, s: s0 + rng() * (s1 - s0), r: rng() * 6 }); }
      return out;
    };
    const cycads = pick(150, 6, 100, 0.42, 0.8, 1.5), broad = pick(110, 15, 105, 0.5, 0.9, 1.6), conifers = pick(220, 30, 108, 0.35, 1.0, 1.9, 0.9);
    for (const t of [...cycads, ...broad, ...conifers]) collisions.addCircle(t.x, t.z, 0.38 * t.s);
    this.root.add(instanceTrees('cycad', cycads, ts, q.shadows), instanceTrees('broad', broad, ts, q.shadows), instanceTrees('conifer', conifers, ts, q.shadows));
    this.root.add(instanceFerns(pick(900, 0, 100, 0.3, 0.5, 1.4, 0.7)));
    const gp = pick(9000, 0, 78, 0.28, 0.6, 1.5, 0.6, 2.2); this.root.add(instanceGrass(gp, 0x72a03e));
    const rocks = pick(100, 5, 100, 0.2, 0.4, 1.6, 1.2); rocks.forEach((r) => { if (r.s > 0.9) collisions.addCircle(r.x, r.z, r.s * 0.85); });
    this.root.add(instanceRocks(rocks.map((r) => ({ ...r, y: r.y - 0.15 })), ts, [128, 120, 108]));
    // ancient rock formation near the hidden card
    const form: Item[] = [];
    [[40, -66, 5.5], [46, -63, 4.2], [37, -71, 4.8], [48, -70, 6.2], [43, -58, 3.2], [33, -63, 3.0], [50, -57, 3.5]].forEach(([x, z, s]) => { form.push({ x, y: hf(x, z) + s * 0.25, z, s, r: x }); collisions.addCircle(x, z, s * 0.8); });
    const spires: Item[] = [];
    [[-12, -40, 3], [-16, -36, 4.2], [24, -2, 2.5]].forEach(([x, z, s]) => { spires.push({ x, y: hf(x, z) + s, z, s, r: z }); collisions.addCircle(x, z, s * 0.7); });
    this.root.add(instanceRocks(form, ts, [138, 126, 110], 3), instanceRocks(spires.map((s) => ({ ...s })), ts, [150, 130, 112], 3));
    const spireMesh = this.root.children[this.root.children.length - 1] as THREE.InstancedMesh; const dm = new THREE.Object3D();
    spires.forEach((s, i) => { dm.position.set(s.x, s.y, s.z); dm.rotation.set(0, s.r ?? 0, 0); dm.scale.set(s.s * 0.8, s.s * 2.6, s.s * 0.8); dm.updateMatrix(); spireMesh.setMatrixAt(i, dm.matrix); });
    // distant mountains
    const mm = new THREE.MeshStandardMaterial({ color: 0x75868c, roughness: 1, flatShading: true });
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU + rng() * 0.2, d = 175 + rng() * 60; const m = new THREE.Mesh(new THREE.ConeGeometry(55 + rng() * 40, 70 + rng() * 70, 7), mm); m.position.set(Math.cos(a) * d, 25, Math.sin(a) * d - 10); this.root.add(m); }

    // ---- water, waterfall, mist
    this.water = makeWater(262, 262, ts); this.water.mesh.position.set(0, -1.45, 0); this.root.add(this.water.mesh);
    const fx = -36, fz = -47; this.fallPos.set(fx, hf(fx, fz), fz);
    this.fallMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec2 vUv; uniform float uTime; float h(float n){return fract(sin(n)*43758.5453);} void main(){ float x=vUv.x; float s=0.0; for(int i=0;i<5;i++){ float fi=float(i); s+=smoothstep(0.55,1.0,sin(vUv.y*(20.0+fi*7.0)+uTime*(6.0+fi*1.7)+x*(12.0+fi*5.0)+h(fi)*6.0))*0.25; } float edge=smoothstep(0.0,0.2,x)*smoothstep(1.0,0.8,x); gl_FragColor=vec4(vec3(0.82,0.93,0.97)*(0.7+s), edge*(0.45+s*0.5)); }' });
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 17), this.fallMat); fall.position.set(fx, this.fallPos.y - 1 + 1.45 - 1.45 + 6.3, fz); fall.rotation.y = Math.atan2(-0.6, 0.8) + Math.PI / 2 + 0.3; fall.rotation.y = -0.9; this.root.add(fall);
    this.fallPos.y = -1.2;

    // ---- gate (expedition entrance)
    const gate = new THREE.Group(); const gy = hf(0, 68); gate.position.set(0, gy, 68);
    const stone = new THREE.MeshStandardMaterial({ map: Tex.rock(256, [120, 118, 110]), roughness: 0.9 });
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.5, 7.5, 1.6), stone); p.position.set(s * 4.2, 3.75, 0); p.castShadow = true; gate.add(p); }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(11, 1.4, 1.8), stone); lintel.position.y = 8.2; lintel.castShadow = true; gate.add(lintel);
    this.portalMat = new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec2 vUv; uniform float uTime; void main(){ vec2 p=vUv-0.5; float r=length(p)*2.0; float a=atan(p.y,p.x); float s=sin(a*4.0+r*8.0-uTime*2.0)*0.5+0.5; vec3 c=mix(vec3(0.15,0.4,0.6),vec3(0.6,0.95,1.0),s); gl_FragColor=vec4(c*1.2,0.55*smoothstep(1.0,0.7,max(abs(p.x)*2.0,abs(p.y)*2.0)));}' });
    const pd = new THREE.Mesh(new THREE.PlaneGeometry(6.9, 7.5), this.portalMat); pd.position.y = 3.75; gate.add(pd);
    const gl = new THREE.PointLight(0x8fd8ff, 14, 22, 2); gl.position.set(0, 4, 1); gate.add(gl);
    this.root.add(gate); collisions.addBox(-5.2, -3.4, 66.8, 69.2); collisions.addBox(3.4, 5.2, 66.8, 69.2);
    const tentM = new THREE.MeshStandardMaterial({ color: 0xe6dcc4, roughness: 0.9 });
    [[-12, 60], [13, 58]].forEach(([x, z], i) => { const t = new THREE.Mesh(new THREE.ConeGeometry(2.8, 2.4, 4), tentM); t.position.set(x, hf(x, z) + 1.2, z); t.rotation.y = Math.PI / 4 + i; t.castShadow = true; this.root.add(t); collisions.addCircle(x, z, 2.2); });

    // ---- mission card + wildlife (card on a stone platform in the open, with a glowing beacon)
    this.cardObj = new Card3D(CARDS.triceratops); this.cardObj.group.scale.setScalar(4.5); this.cardObj.group.visible = false; this.root.add(this.cardObj.group);
    this.cardGlow = new THREE.PointLight(0xffc766, 0, 9, 2); this.root.add(this.cardGlow);
    const cardPos = new THREE.Vector3(CARD_X, hf(CARD_X, CARD_Z) + 0.62, CARD_Z);
    this.cardPos.copy(cardPos); this.cardBaseY = cardPos.y;
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.7, 0.3, 18), new THREE.MeshStandardMaterial({ map: Tex.rock(128, [128, 120, 106]), roughness: 0.9 }));
    plat.position.set(CARD_X, hf(CARD_X, CARD_Z) + 0.11, CARD_Z); plat.receiveShadow = true; this.root.add(plat);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.95, 4.4, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd873, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.set(CARD_X, cardPos.y + 2.0, CARD_Z); this.cardBeam = beam; this.root.add(beam);
    this.cardObj.group.position.copy(cardPos); this.cardGlow.position.copy(cardPos).add(new THREE.Vector3(0, 0.35, 0));
    this.dinos = new DinosaurSystem(Math.min(512, ts));
    const G = (id: string, kind: 'triceratops' | 'parasaur' | 'sauropod', x: number, z: number, o: { scale?: number; territorial?: boolean; wander?: number; heading?: number } = {}) => { const w = this.dinos.spawn(kind, new THREE.Vector3(x, 0, z), this.root, hf, { id, ...o }); collisionsDino.push(w); return w; };
    const collisionsDino: WildDino[] = [];
    G('p1', 'parasaur', 15, -34, { wander: 9 }); G('p2', 'parasaur', 21, -30, { scale: 0.92, wander: 9 }); G('p3', 'parasaur', 10, -39, { scale: 1.05, wander: 8 }); G('p4', 'parasaur', -20, -20, { wander: 10 });
    G('s1', 'sauropod', -62, -78, { wander: 5, scale: 1.1 }); G('s2', 'sauropod', -52, -86, { wander: 5 }); G('s3', 'sauropod', 70, -20, { wander: 4, scale: 0.9 });
    const trike = G('trike', 'triceratops', 33, -57, { territorial: true, wander: 3, scale: 1.0, heading: 2.2 });
    this.landmarks = {
      explore: new THREE.Vector3(4, hf(4, 40), 40), valley: new THREE.Vector3(8, hf(8, 8), 8), observe: new THREE.Vector3(12, hf(12, -24), -24),
      herd: [new THREE.Vector3(15, 0, -34), new THREE.Vector3(21, 0, -30), new THREE.Vector3(10, 0, -39)], trike, card: cardPos, gate: new THREE.Vector3(0, gy, 66),
    };
    this.spawn.set(0, hf(0, 58), 58);
    // birds
    const bm = new THREE.MeshBasicMaterial({ color: 0x2a2e30, side: THREE.DoubleSide, fog: true });
    const wg = new THREE.PlaneGeometry(1.1, 0.35); wg.translate(0.55, 0, 0);
    for (let i = 0; i < 9; i++) { const g = new THREE.Group(); const wl = new THREE.Mesh(wg, bm), wr = new THREE.Mesh(wg, bm); wr.scale.x = -1; g.add(wl, wr); this.root.add(g); this.birds.push({ g, wl, wr, r: 25 + rng() * 60, s: 0.15 + rng() * 0.2, a: rng() * TAU, h: 28 + rng() * 25, c: new THREE.Vector3((rng() - 0.5) * 80, 0, -20 + (rng() - 0.5) * 80) }); }
    this.shafts = makeLightShafts(10, 60, 40, 0xfff2c8, 17); this.shafts.group.position.set(0, 0, -20); this.root.add(this.shafts.group);
    particles.setMotes(new THREE.Vector3(0, 3, 40), new THREE.Vector3(40, 8, 40), 10, 0xfff3c8);
  }

  setCardVisible(v: boolean) {
    this.cardVisible = v; this.cardObj.group.visible = v; this.cardBeam.visible = v;
    this.cardGlow.intensity = v ? 2.8 : 0;
    if (v) { this.cardObj.group.position.copy(this.cardPos); this.cardObj.group.scale.setScalar(4.5); this.cardObj.group.rotation.set(0, 0, 0); }
  }
  /** Follow the player with the shadow frustum. */
  setFocus(p: THREE.Vector3) {
    this.sun.target.position.copy(p); this.sun.position.copy(p).addScaledVector(this.sky.sunDir, 90);
    this.particles.setMotes(new THREE.Vector3(p.x, p.y + 3, p.z), new THREE.Vector3(36, 8, 36), 10, 0xfff3c8);
  }
  getHeight(x: number, z: number) { return this.hf(x, z); }
  update(dt: number, t: number) {
    WIND.uTime.value = t; WIND.uAmp.value = 1.2;
    this.sky.update(dt, this.scene.position); this.water.tick(t); this.fallMat.uniforms.uTime.value = t; this.portalMat.uniforms.uTime.value = t; this.shafts.tick(t);
    for (const b of this.birds) { b.a += dt * b.s; b.g.position.set(b.c.x + Math.cos(b.a) * b.r, b.h + Math.sin(b.a * 3) * 2, b.c.z + Math.sin(b.a) * b.r); b.g.rotation.y = -b.a; const f = Math.sin(t * 7 + b.r) * 0.6; b.wl.rotation.z = f; b.wr.rotation.z = -f; }
    if (this.cardVisible) { this.cardObj.group.rotation.y += dt * 1.6; this.cardObj.group.position.y = this.cardGlow.position.y + Math.sin(t * 2) * 0.08; if (Math.random() < 0.6) this.particles.glow.emit({ pos: this.cardGlow.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, (Math.random() - 0.4) * 0.6, (Math.random() - 0.5) * 0.6)), vel: new THREE.Vector3(0, 0.4, 0), life: 1.4, size: 0.08, color: 0xfff0a0, alpha: 0.9, drag: 0.5 }); }
    if (Math.random() < dt * 14) this.particles.dust.emit({ pos: new THREE.Vector3(this.fallPos.x + 2 + Math.random() * 2, -1, this.fallPos.z + 2 + Math.random() * 2), vel: new THREE.Vector3(0.3, 0.8, 0.3), spread: 1.5, life: 3, size: 1.2, sizeGrow: 2, color: 0xeaf6fa, alpha: 0.18, drag: 0.5 });
  }
  /** Wild behaviour + mission-critical events. */
  tick(dt: number, t: number, player: THREE.Vector3, speed: number, onEvent: (e: string, w: WildDino) => void) {
    this.dinos.update(dt, t, player, speed, onEvent);
    if (this.cardVisible) {
      const g = this.cardObj.group;
      g.rotation.y = t * 0.5;
      g.position.y = this.cardBaseY + Math.sin(t * 1.25) * 0.07;
      const d = Math.hypot(player.x - this.cardPos.x, player.z - this.cardPos.z);
      const near = 1 - smoothstep(2.6, 8, d); // stronger glow on approach
      this.cardGlow.intensity = 2.2 + 0.6 * Math.sin(t * 2.1) + near * 1.8;
      (this.cardBeam.material as THREE.MeshBasicMaterial).opacity = 0.09 + 0.03 * Math.sin(t * 1.7) + near * 0.11;
      this.cardPT += dt;
      if (this.cardPT > 0.5) { // slow floating motes
        this.cardPT = 0;
        this.particles.burstGlow(this.cardPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, -0.1, (Math.random() - 0.5) * 0.7)), 2, 0.22, 0.018, 0xffd873, 1.6, 0.1);
      }
    }
  }
  collectCard() { gsap.to(this.cardObj.group.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.5, onComplete: () => this.setCardVisible(false) }); this.particles.burstGlow(this.cardGlow.position, 40, 3, 0.1, 0xfff0a0, 1.2); }
  dispose() { this.dinos.dispose(); this.cardObj.dispose(); this.particles.stopMotes(); disposeObject(this.root); this.sky.dispose(); this.env.dispose(); }
}
