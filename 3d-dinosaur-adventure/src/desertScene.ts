import * as THREE from 'three';
import { disposeObject, TAU } from './config';
import type { GameWorld, QualitySettings } from './config';
import { SkyDome, Tex, buildTerrain, buildSkyEnvironment, canvasTexture, fbm } from './environmentBuilder';
import { Human } from './characterAnimator';
import { DinosaurSystem } from './dinosaurSystem';
import { addDesertCamp } from './act1Sets';

/** Remote desert with the dimensional gateway — used for the news footage. */
export class DesertWorld implements GameWorld {
  readonly id = 'desert' as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 800);
  private sky = new SkyDome(0x3c78c8, 0xf0dcc0, 0xfff0d0, 8);
  private portalMat: THREE.ShaderMaterial;
  private scientists: Human[] = [];
  private dinos: DinosaurSystem;
  private root = new THREE.Group();
  private shotT = 0; private shotIdx = 0;
  private env: THREE.Texture;
  constructor(renderer: THREE.WebGLRenderer, q: QualitySettings) {
    this.scene.add(this.sky.group, this.root);
    this.sky.sunDir.set(0.3, 0.7, 0.2).normalize();
    this.scene.fog = new THREE.FogExp2(0xe6d6bd, 0.006);
    this.env = buildSkyEnvironment(renderer, this.sky); this.scene.environment = this.env; this.scene.environmentIntensity = 0.7;
    const sun = new THREE.DirectionalLight(0xfff0d0, 3.2); sun.position.set(30, 40, 20); this.scene.add(sun, new THREE.HemisphereLight(0xcfe0ff, 0xc9a070, 0.7));
    const hf = (x: number, z: number) => (fbm(x * 0.02, z * 0.02, 4, 4) - 0.4) * 9 + Math.sin(x * 0.06 + z * 0.02) * 1.5 - 1.5 * Math.exp(-((x * x + (z + 15) * (z + 15)) / 900)) * 0 ;
    this.hf = (x, z) => hf(x, z) * (1 - Math.exp(-((x * x + (z + 20) * (z + 20)) / 700))) ;
    const sand = new THREE.MeshStandardMaterial({ map: Tex.sand(256), roughness: 1, color: 0xf4e2c0 });
    this.root.add(buildTerrain(300, 90, this.hf, () => new THREE.Color(1, 1, 1), sand));
    // gateway: ring + swirling energy disc
    const g = new THREE.Group(); g.position.set(0, 5.2, -22);
    const ringM = new THREE.MeshStandardMaterial({ color: 0x4b5258, metalness: 0.85, roughness: 0.35 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(5, 0.45, 12, 64), ringM); g.add(ring);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; const s = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.2, 0.7), ringM); s.position.set(Math.cos(a) * 5, Math.sin(a) * 5, 0); s.rotation.z = a; g.add(s); }
    this.portalMat = new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: { uTime: { value: 0 }, uBoost: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float uTime; uniform float uBoost; void main(){ vec2 p=vUv-0.5; float r=length(p)*2.0; float a=atan(p.y,p.x); float s=sin(a*5.0+r*9.0-uTime*2.2)*0.5+0.5; float s2=sin(a*3.0-r*14.0+uTime*1.7)*0.5+0.5; vec3 c=mix(vec3(0.1,0.35,0.55),vec3(0.55,0.9,1.0),s*s2); c+=vec3(0.7,0.4,0.9)*pow(1.0-r,3.0)*0.8; float alpha=smoothstep(1.0,0.85,r)*(0.55+0.4*s)*uBoost; gl_FragColor=vec4(c*1.4*uBoost,alpha); }` });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(4.7, 48), this.portalMat); g.add(disc); this.root.add(g);
    const glow = new THREE.PointLight(0x8fd8ff, 80, 40, 2); glow.position.set(0, 5.2, -20); this.scene.add(glow); this.portalGlow = glow;
    // camp: tents and crates
    const tent = new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.9 });
    [[-9, -10], [9, -9], [12, -14]].forEach(([x, z], i) => { const t = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2.2, 4), tent); t.position.set(x, this.hf(x, z) + 1.1, z); t.rotation.y = Math.PI / 4 + i; t.castShadow = true; this.root.add(t); });
    const crate = new THREE.MeshStandardMaterial({ color: 0x4a5a3a, roughness: 0.8 });
    for (let i = 0; i < 6; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), crate); c.position.set(-4 + i * 1.1, this.hf(-4 + i, -9) + 0.35, -9 - (i % 2) * 0.5); c.castShadow = true; this.root.add(c); }
    // scientists in protective gear
    [[-3, -12, 0.3, 'standThink'], [3, -13, -0.5, 'standExamine'], [0.5, -9, 3.0, 'stand']].forEach(([x, z, r, p]) => {
      const h = new Human('scientist'); h.root.position.set(x as number, this.hf(x as number, z as number), z as number); h.root.rotation.y = r as number; h.body.snapTo(p as 'stand'); h.express('curious'); h.body.lookAt(new THREE.Vector3(0, 3, -22), 0.6); this.root.add(h.root); this.scientists.push(h);
    });
    // friendly herbivores
    this.dinos = new DinosaurSystem(256);
    this.dinos.spawn('parasaur', new THREE.Vector3(7, 0, -6), this.root, this.hf, { scale: 1, wander: 5, id: 'p1' });
    this.dinos.spawn('parasaur', new THREE.Vector3(-8, 0, -4), this.root, this.hf, { scale: 0.9, wander: 5, id: 'p2' });
    this.dinos.spawn('triceratops', new THREE.Vector3(2.2, 0, -5), this.root, this.hf, { scale: 0.8, wander: 3, id: 't1' });
    this.dinos.spawn('sauropod', new THREE.Vector3(-26, 0, -44), this.root, this.hf, { scale: 1, wander: 6, id: 's1' });
    // expedition infrastructure: landing strip, buildings, vehicles, barriers, cables
    addDesertCamp(this.root, (x, z) => this.hf(x, z), { stripAt: [30, 6], portalAt: [0, -22] });
    void q;
  }
  private hf: (x: number, z: number) => number;
  private portalGlow!: THREE.PointLight;
  /** Boost the gateway energy (1 = idle news footage, higher = active gateway). */
  setPortalPower(v: number) {
    this.portalMat.uniforms.uBoost.value = v;
    this.portalGlow.intensity = 80 * v;
  }
  getHeight(x: number, z: number) { return this.hf(x, z); }
  /** Footage shots: slow drifting cameras. */
  setShot(i: number) { this.shotIdx = i; this.shotT = 0; }
  private shots = [
    { a: [-14, 6, 18], b: [-6, 5, 10], la: [0, 5, -22], lb: [0, 5, -22], fov: 38 }, // wide dunes + gateway
    { a: [6, 3, 4], b: [2, 3.5, -2], la: [0, 5, -22], lb: [0, 5, -22], fov: 30 }, // telephoto portal
    { a: [-5, 1.7, -2], b: [-2, 1.9, -6], la: [3, 2, -13], lb: [3, 2, -13], fov: 40 }, // scientists
    { a: [12, 1.5, -1], b: [8, 1.7, -3], la: [4, 2, -6], lb: [3, 2, -6], fov: 34 }, // dinos
    { a: [-2, 1.6, -2.5], b: [-0.5, 1.7, -3.2], la: [2, 1.8, -5.2], lb: [2.2, 1.9, -5.2], fov: 36 }, // friendly trike
  ];
  update(dt: number, t: number) {
    this.portalMat.uniforms.uTime.value = t;
    this.sky.update(dt, this.camera.position);
    this.scientists.forEach((s) => s.update(dt, t));
    this.dinos.update(dt, t, null, 0);
    this.shotT += dt;
    const s = this.shots[this.shotIdx % this.shots.length]; const k = Math.min(1, this.shotT / 14); const e = k * k * (3 - 2 * k);
    this.camera.position.set(s.a[0] + (s.b[0] - s.a[0]) * e, s.a[1] + (s.b[1] - s.a[1]) * e, s.a[2] + (s.b[2] - s.a[2]) * e);
    this.camera.lookAt(s.la[0] + (s.lb[0] - s.la[0]) * e, s.la[1] + (s.lb[1] - s.la[1]) * e, s.la[2] + (s.lb[2] - s.la[2]) * e);
    if (this.camera.fov !== s.fov) { this.camera.fov = s.fov; this.camera.updateProjectionMatrix(); }
  }
  dispose() { this.dinos.dispose(); this.scientists.forEach((s) => s.dispose()); disposeObject(this.root); this.sky.dispose(); this.env.dispose(); }
}

/** News studio with the lip-synced anchor. */
export class StudioWorld implements GameWorld {
  readonly id = 'studio' as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 60);
  readonly anchor = new Human('anchor');
  private root = new THREE.Group();
  private screenTex: THREE.CanvasTexture;
  constructor() {
    this.scene.background = new THREE.Color(0x0b1626); this.scene.add(this.root);
    this.scene.add(new THREE.HemisphereLight(0x9fb8ff, 0x203040, 0.9));
    const key = new THREE.DirectionalLight(0xfff0e0, 2.6); key.position.set(2, 3, 5); this.scene.add(key);
    const rim = new THREE.PointLight(0x4f8cff, 25, 12, 2); rim.position.set(-3, 2.5, -1); this.scene.add(rim);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), new THREE.MeshStandardMaterial({ color: 0x10161e, roughness: 0.15, metalness: 0.6 })); floor.rotation.x = -Math.PI / 2; this.root.add(floor);
    this.screenTex = canvasTexture(1024, 512, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#0d2a5c'); g.addColorStop(1, '#14102e'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(120,180,255,0.25)'; for (let i = 0; i < 20; i++) { c.beginPath(); c.arc(w * 0.75, h * 0.5, 30 + i * 22, 0, TAU); c.stroke(); }
      c.fillStyle = '#fff'; c.font = 'bold 84px sans-serif'; c.fillText('GNN', 60, 180); c.fillStyle = '#ff3b3b'; c.fillRect(60, 210, 360, 14); c.fillStyle = '#9fc4ff'; c.font = '34px sans-serif'; c.fillText('WORLD NEWS · 24 HOURS', 60, 280);
    });
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.5), new THREE.MeshBasicMaterial({ map: this.screenTex })); bg.position.set(0, 2.2, -2.8); this.root.add(bg);
    const desk = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.78, 0.8), new THREE.MeshStandardMaterial({ color: 0xe8ecf2, roughness: 0.3, metalness: 0.3 })); desk.position.set(0, 0.39, 0.55); this.root.add(desk);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.82, 0.04, 0.82), new THREE.MeshBasicMaterial({ color: 0xff3b3b })); strip.position.set(0, 0.8, 0.55); this.root.add(strip);
    const chair = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.5), new THREE.MeshStandardMaterial({ color: 0x1a1d22 })); chair.position.set(0, 0.21, -0.08); this.root.add(chair);
    this.anchor.root.position.set(0, 0, 0); this.anchor.body.snapTo('sitUpright'); this.anchor.express('relaxed'); this.anchor.body.lookAt(new THREE.Vector3(0, 1.4, 6), 1); this.root.add(this.anchor.root);
    this.camera.position.set(0.1, 1.35, 4.2); this.camera.lookAt(0, 1.2, 0);
  }
  getHeight() { return 0; }
  update(dt: number, t: number) { this.anchor.update(dt, t); }
  dispose() { this.anchor.dispose(); disposeObject(this.root); this.screenTex.dispose(); }
}

export type BroadcastMode = 'off' | 'regular' | 'static' | 'studio' | 'desert' | 'montage';

/** Renders the studio/desert worlds to a texture and draws broadcast graphics, like an actual TV feed. */
export class NewsBroadcast {
  readonly rt: THREE.WebGLRenderTarget;
  readonly desert: DesertWorld; readonly studio: StudioWorld;
  readonly overlay: THREE.CanvasTexture; private cv: HTMLCanvasElement; private ctx: CanvasRenderingContext2D;
  mode: BroadcastMode = 'off'; headline = 'BREAKING NEWS'; sub = ''; bid = 0; montageStep = 0; bigNumber = false;
  private t = 0; private drawT = 0;
  constructor(renderer: THREE.WebGLRenderer, q: QualitySettings) {
    this.rt = new THREE.WebGLRenderTarget(q.tier === 'low' ? 480 : 640, q.tier === 'low' ? 270 : 360, { type: THREE.HalfFloatType });
    this.desert = new DesertWorld(renderer, q); this.studio = new StudioWorld();
    this.cv = document.createElement('canvas'); this.cv.width = 640; this.cv.height = 360; this.ctx = this.cv.getContext('2d')!;
    this.overlay = new THREE.CanvasTexture(this.cv); this.overlay.colorSpace = THREE.SRGBColorSpace;
  }
  get feedTexture() { return this.rt.texture; }
  get showsFeed() { return this.mode === 'studio' || this.mode === 'desert'; }
  setMode(m: BroadcastMode) { this.mode = m; this.drawT = 0; }
  update(dt: number, t: number, renderer: THREE.WebGLRenderer) {
    this.t = t;
    if (this.mode === 'studio') this.studio.update(dt, t);
    if (this.mode === 'desert') this.desert.update(dt, t);
    if (this.mode === 'studio' || this.mode === 'desert') {
      const sc = this.mode === 'studio' ? this.studio : this.desert;
      const prev = renderer.getRenderTarget(); renderer.setRenderTarget(this.rt); renderer.render(sc.scene, sc.camera); renderer.setRenderTarget(prev);
    }
    this.drawT -= dt; if (this.drawT <= 0) { this.drawT = 1 / 14; this.drawOverlay(); this.overlay.needsUpdate = true; }
  }
  private drawOverlay() {
    const c = this.ctx, w = 640, h = 360, t = this.t;
    c.clearRect(0, 0, w, h);
    if (this.mode === 'off') { c.fillStyle = '#050607'; c.fillRect(0, 0, w, h); return; }
    if (this.mode === 'static') { const img = c.createImageData(160, 90); for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; } const tmp = document.createElement('canvas'); tmp.width = 160; tmp.height = 90; tmp.getContext('2d')!.putImageData(img, 0, 0); c.imageSmoothingEnabled = false; c.drawImage(tmp, 0, 0, w, h); return; }
    if (this.mode === 'regular') {
      const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#f6d9a8'); g.addColorStop(1, '#e98e6a'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 6; i++) { c.fillStyle = `rgba(255,255,255,${0.15 + i * 0.03})`; c.beginPath(); c.arc(100 + i * 100 + Math.sin(t + i) * 30, 180 + Math.cos(t * 0.7 + i) * 60, 50 + i * 6, 0, TAU); c.fill(); }
      c.fillStyle = '#7a2e1a'; c.font = 'bold 40px sans-serif'; c.fillText('HOME & KITCHEN HOUR', 50, 100); c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(0, 290, w, 50); c.fillStyle = '#fff'; c.font = '24px sans-serif'; c.fillText('Today: The Perfect Tomato Sauce', 30, 324); return;
    }
    if (this.mode === 'montage') { this.drawMontage(c, w, h, t); return; }
    // studio / desert lower-thirds over live feed
    c.fillStyle = '#c4161c'; c.fillRect(0, 262, 170, 34); c.fillStyle = '#fff'; c.font = 'bold 22px sans-serif'; c.fillText('BREAKING', 14, 286);
    c.fillStyle = 'rgba(8,16,40,0.9)'; c.fillRect(170, 262, w - 170, 34); c.fillStyle = '#fff'; c.font = 'bold 20px sans-serif'; c.fillText(this.headline, 184, 286);
    c.fillStyle = 'rgba(255,255,255,0.92)'; c.fillRect(0, 300, w, 30); c.fillStyle = '#10204a'; c.font = '17px sans-serif'; const ticker = '  ◆  DIMENSIONAL GATEWAY DETECTED IN REMOTE DESERT  ◆  SCIENTISTS CONFIRM ANCIENT ERA BEYOND PORTAL  ◆  GOVERNMENTS AND PRIVATE BIDDERS RACE FOR ACCESS  ◆  MARKETS REACT  ';
    c.save(); c.beginPath(); c.rect(0, 300, w, 30); c.clip(); c.fillText(ticker + ticker, -((t * 70) % (c.measureText(ticker).width)), 322); c.restore();
    c.fillStyle = '#fff'; c.font = 'bold 26px sans-serif'; c.fillText('GNN', 20, 40); c.fillStyle = '#ff3b3b'; c.beginPath(); c.arc(590, 30, 6 + (Math.sin(t * 4) > 0 ? 1 : 0), 0, TAU); c.fill(); c.fillStyle = '#fff'; c.font = 'bold 15px sans-serif'; c.fillText('LIVE', 550, 36);
    if (this.mode === 'desert') { c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(20, 52, 250, 22); c.fillStyle = '#ffd36b'; c.font = '14px monospace'; c.fillText(`GATEWAY SITE ALPHA  ${new Date(0).toISOString().slice(11, 19)}`.replace('00:00:00', `14:${String(Math.floor(t) % 60).padStart(2, '0')}:${String(Math.floor(t * 10) % 60).padStart(2, '0')}`), 26, 68); }
  }
  private drawMontage(c: CanvasRenderingContext2D, w: number, h: number, t: number) {
    const bg = c.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#0a1530'); bg.addColorStop(1, '#190a24'); c.fillStyle = bg; c.fillRect(0, 0, w, h);
    if (this.bigNumber) {
      const pulse = 1 + Math.sin(t * 6) * 0.015; c.save(); c.translate(w / 2, h / 2); c.scale(pulse, pulse);
      c.fillStyle = '#c4161c'; c.fillRect(-300, -120, 600, 40); c.fillStyle = '#fff'; c.font = 'bold 24px sans-serif'; c.textAlign = 'center'; c.fillText('UNITED STATES GOVERNMENT — OFFICIAL BID', 0, -92);
      c.fillStyle = '#ffd36b'; c.font = 'bold 68px sans-serif'; c.fillText('$2,000,000,000,000', 0, 10); c.fillStyle = '#9fc4ff'; c.font = '26px sans-serif'; c.fillText('TWO TRILLION DOLLARS', 0, 60); c.restore(); c.textAlign = 'left'; return;
    }
    const tiles = [['GNN', '#c4161c'], ['WORLD 7', '#1b5fc4'], ['BIZ·LIVE', '#118a5c'], ['ARENA TV', '#a8561b'], ['EURO NEWS', '#6a2bc0'], ['PACIFIC 1', '#c4a21b']];
    const cur = Math.floor(t * 1.4 + this.montageStep) % tiles.length;
    for (let i = 0; i < 6; i++) { const x = 20 + (i % 3) * 205, y = 20 + Math.floor(i / 3) * 120; c.fillStyle = tiles[i][1]; c.globalAlpha = i === cur ? 1 : 0.55; c.fillRect(x, y, 195, 110); c.globalAlpha = 1; c.fillStyle = '#fff'; c.font = 'bold 22px sans-serif'; c.fillText(tiles[i][0], x + 10, y + 30);
      c.strokeStyle = 'rgba(255,255,255,0.7)'; c.beginPath(); for (let k = 0; k < 12; k++) { const yy = y + 100 - (Math.sin(t * 2 + i + k * 0.6) * 0.5 + 0.5) * 55 - k * 2; k === 0 ? c.moveTo(x + 10, yy) : c.lineTo(x + 10 + k * 14.5, yy); } c.stroke(); }
    const bid = Math.floor(120000000 + (t * 37000000) % 900000000);
    c.fillStyle = 'rgba(0,0,0,0.7)'; c.fillRect(0, 262, w, 98); c.fillStyle = '#ffd36b'; c.font = 'bold 20px sans-serif'; c.fillText('GATEWAY ACCESS AUCTION · LIVE BIDDING', 20, 292); c.fillStyle = '#fff'; c.font = 'bold 44px monospace'; c.fillText(`$${bid.toLocaleString('en-US')}`, 20, 338);
  }
  dispose() { this.desert.dispose(); this.studio.dispose(); this.rt.dispose(); this.overlay.dispose(); }
}
