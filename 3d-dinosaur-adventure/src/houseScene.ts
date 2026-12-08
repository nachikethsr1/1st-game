import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { disposeObject, mulberry32 } from './config';
import type { GameWorld, QualitySettings } from './config';
import { SkyDome, Tex, canvasTexture, instanceTrees, buildSkyEnvironment, instanceGrass, WIND } from './environmentBuilder';
import { drawMemory } from './cardSystem';
import type { ParticleManager } from './particleManager';

const Y = 2.8; // upper floor surface
export const HOUSE = {
  Y, sofaRoot: new THREE.Vector3(0, Y, 1.35), tvCenter: new THREE.Vector3(0, Y + 1.05, -3.58),
  eggRest: new THREE.Vector3(0.1, Y, -1.3), hole: new THREE.Vector3(0.1, 5.4, -1.3), window: new THREE.Vector3(-1.5, Y + 1.25, 4.0),
  door: new THREE.Vector3(1.5, 0, 4.0),
  runPath: [
    new THREE.Vector3(2.4, Y, -1.0), new THREE.Vector3(4.2, Y, -2.2), new THREE.Vector3(4.2, Y, -2.7), new THREE.Vector3(4.2, 0.1, 1.2),
    new THREE.Vector3(3.4, 0, 2.5), new THREE.Vector3(1.6, 0, 3.3), new THREE.Vector3(1.5, 0, 4.8), new THREE.Vector3(2.6, 0, 7.5), new THREE.Vector3(5, 0, 11),
  ],
};
/** Height of walkable surface along the stair run (for scripted movement). */
export function stairHeight(x: number, z: number) {
  if (x > 3.6 && x < 4.8 && z > -2.6 && z < 1.4) return Math.min(Y, Math.max(0, (Y * (1.4 - z)) / 4 + 0.08));
  return z < 4 && z > -4 && x > -5 && x < 5 ? 0 : 0;
}

export class HouseWorld implements GameWorld {
  readonly id = 'house' as const;
  readonly scene = new THREE.Scene();
  readonly sky: SkyDome;
  readonly sun: THREE.DirectionalLight;
  readonly tvScreen: THREE.Mesh;
  readonly tvLight: THREE.PointLight;
  readonly glass: THREE.Mesh[] = [];
  readonly frontGlass: THREE.Mesh;
  readonly doorMesh = new THREE.Group();
  private ceilingPatch = new THREE.Group();
  private brokenHole = new THREE.Group();
  private atticLight: THREE.Mesh;
  private holeLight: THREE.SpotLight;
  private curtains: Array<{ geo: THREE.PlaneGeometry; base: Float32Array; h: number }> = [];
  private lamps: THREE.PointLight[] = [];
  private envTex: THREE.Texture;
  private tvMat: THREE.MeshBasicMaterial;
  private matCache = new Map<string, THREE.MeshStandardMaterial>();
  private world = new THREE.Group();
  private ownedTex: THREE.Texture[] = [];

  constructor(renderer: THREE.WebGLRenderer, private q: QualitySettings, _particles?: ParticleManager) {
    this.sky = new SkyDome(0x3d73c0, 0xd2e0ec, 0xfff1d0, 16);
    this.sky.sunDir.set(0.45, 0.5, 0.75).normalize();
    this.scene.add(this.sky.group); this.scene.add(this.world);
    this.scene.fog = new THREE.FogExp2(0xc4d5e2, 0.0048);
    this.envTex = buildSkyEnvironment(renderer, this.sky);
    // blend sky IBL with a neutral interior environment
    const pm = new THREE.PMREMGenerator(renderer); const room = pm.fromScene(new RoomEnvironment(), 0.04); pm.dispose();
    this.scene.environment = room.texture; this.scene.environmentIntensity = 0.55;
    this.sun = new THREE.DirectionalLight(0xfff0d6, 3.4);
    this.sun.position.set(12, 15, 22); this.sun.target.position.set(0, 2, 0);
    this.sun.castShadow = q.shadows; this.sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
    const sc = this.sun.shadow.camera; sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 5; sc.far = 70; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(new THREE.HemisphereLight(0xcfe0f5, 0x8a7a66, 0.55));
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.12));

    this.buildGround(); this.buildShell(); this.buildUpstairs(); this.buildDownstairs(); this.buildNeighbourhood();

    // TV
    this.tvMat = new THREE.MeshBasicMaterial({ color: 0x111418, toneMapped: false });
    this.tvScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.9), this.tvMat); this.tvScreen.position.copy(HOUSE.tvCenter);
    this.world.add(this.tvScreen);
    this.tvLight = new THREE.PointLight(0x9fc4ff, 0.0, 6, 2); this.tvLight.position.set(0, Y + 1.1, -2.9); this.world.add(this.tvLight);
    // crash hole light + attic sky
    this.atticLight = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ color: 0xdff0ff, toneMapped: false }));
    this.atticLight.rotation.x = Math.PI / 2; this.atticLight.position.set(0.1, 6.9, -1.3); this.atticLight.visible = false; this.world.add(this.atticLight);
    this.holeLight = new THREE.SpotLight(0xdff0ff, 0, 14, 0.5, 0.8, 1.5); this.holeLight.position.set(0.1, 6.5, -1.3); this.holeLight.target.position.set(0.1, Y, -1.3); this.world.add(this.holeLight, this.holeLight.target);
    this.frontGlass = this.glass[0];
  }

  // ------------------------------------------------------------------ helpers
  private mat(key: string, color: number, rough = 0.8, metal = 0, map?: THREE.Texture) {
    let m = this.matCache.get(key);
    if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, map: map ?? null }); this.matCache.set(key, m); if (map) this.ownedTex.push(map); }
    return m;
  }
  private box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.world, rounded = 0) {
    const g = rounded ? new RoundedBoxGeometry(w, h, d, 3, rounded) : new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  }
  private wall(axis: 'x' | 'z', fixed: number, a0: number, a1: number, y0: number, y1: number, thick: number, m: THREE.Material, ops: Array<{ c: number; w: number; y0: number; y1: number }> = []) {
    const sorted = [...ops].sort((p, q) => p.c - q.c); let cur = a0;
    const piece = (s: number, e: number, ya: number, yb: number) => { if (e - s < 0.01 || yb - ya < 0.01) return; const len = e - s, mid = (s + e) / 2, my = (ya + yb) / 2; if (axis === 'z') this.box(len, yb - ya, thick, m, mid, my, fixed); else this.box(thick, yb - ya, len, m, fixed, my, mid); };
    for (const o of sorted) { piece(cur, o.c - o.w / 2, y0, y1); piece(o.c - o.w / 2, o.c + o.w / 2, y0, o.y0); piece(o.c - o.w / 2, o.c + o.w / 2, o.y1, y1); cur = o.c + o.w / 2; }
    piece(cur, a1, y0, y1);
  }
  private windowFrame(axis: 'x' | 'z', fixed: number, c: number, w: number, y0: number, y1: number, glassVisible = true) {
    const frame = this.mat('frame', 0xf2f0ea, 0.5); const t = 0.07, d = 0.26; const h = y1 - y0, my = (y0 + y1) / 2;
    const add = (ww: number, hh: number, a: number, yy: number) => { if (axis === 'z') this.box(ww, hh, d, frame, c + a, yy, fixed); else this.box(d, hh, ww, frame, fixed, yy, c + a); };
    add(w + 0.1, t, 0, y0); add(w + 0.1, t, 0, y1); add(t, h, -w / 2, my); add(t, h, w / 2, my); add(t * 0.6, h, 0, my);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshPhysicalMaterial({ color: 0xcfe6f5, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.16, envMapIntensity: 1.5, side: THREE.DoubleSide, depthWrite: false }));
    g.position.set(axis === 'z' ? c : fixed, my, axis === 'z' ? fixed : c); if (axis === 'x') g.rotation.y = Math.PI / 2; g.visible = glassVisible; this.world.add(g); this.glass.push(g); return g;
  }
  private poster(tex: number, x: number, y: number, z: number, rotY: number, w = 1.0) {
    const t = new THREE.CanvasTexture(drawMemory(tex, 420, 300)); t.colorSpace = THREE.SRGBColorSpace; this.ownedTex.push(t);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY;
    g.add(new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, w * 0.714 + 0.06, 0.03), this.mat('pframe', 0x1d1a17, 0.5)));
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.714), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 })); p.position.z = 0.017; g.add(p); this.world.add(g);
  }

  // ------------------------------------------------------------------ ground & street
  private buildGround() {
    const ts = this.q.textureSize;
    const grass = Tex.grass(Math.min(512, ts), [62, 104, 44], [104, 140, 58], 90);
    const gm = new THREE.MeshStandardMaterial({ map: grass, roughness: 1 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), gm); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; this.world.add(ground);
    const asphalt = Tex.asphalt(Math.min(512, ts)); asphalt.repeat.set(30, 3);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(500, 7.4), new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.9 })); road.rotation.x = -Math.PI / 2; road.position.set(0, 0.01, 13); road.receiveShadow = true; this.world.add(road);
    const line = new THREE.MeshStandardMaterial({ color: 0xe8c64a, roughness: 0.7 });
    for (let i = -20; i < 20; i++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.14), line); l.rotation.x = -Math.PI / 2; l.position.set(i * 5, 0.02, 13); this.world.add(l); }
    const conc = Tex.concrete(Math.min(512, ts)); conc.repeat.set(60, 1);
    const cm = new THREE.MeshStandardMaterial({ map: conc, roughness: 0.9 });
    const sw = new THREE.Mesh(new THREE.PlaneGeometry(500, 1.8), cm); sw.rotation.x = -Math.PI / 2; sw.position.set(0, 0.03, 9.1); sw.receiveShadow = true; this.world.add(sw);
    const dc = Tex.concrete(Math.min(512, ts)); dc.repeat.set(1, 3);
    const drive = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 6.8), new THREE.MeshStandardMaterial({ map: dc, roughness: 0.9 })); drive.rotation.x = -Math.PI / 2; drive.position.set(7.4, 0.03, 6.2); drive.receiveShadow = true; this.world.add(drive);
    const path = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 5), new THREE.MeshStandardMaterial({ map: dc, roughness: 0.9 })); path.rotation.x = -Math.PI / 2; path.position.set(1.5, 0.03, 6.5); path.receiveShadow = true; this.world.add(path);
    const rng = mulberry32(5);
    const gr: Array<{ x: number; y: number; z: number; s: number; r: number }> = [];
    const n = Math.floor(900 * this.q.vegetation);
    for (let i = 0; i < n; i++) { const x = (rng() - 0.5) * 70, z = 4.6 + rng() * 4; if (Math.abs(x - 1.5) < 1 || (x > 5.5 && x < 9.4)) continue; gr.push({ x, y: 0, z, s: 0.5 + rng() * 0.5, r: rng() * 6 }); }
    const g = instanceGrass(gr, 0x6c9a3c); this.world.add(g);
    // trees
    const items: Array<{ x: number; y: number; z: number; s: number; r: number }> = [];
    for (let i = 0; i < 16; i++) { const x = -36 + i * 5 + rng() * 2; items.push({ x, y: 0, z: 8.6 + rng() * 0.6 - 3.3 * (i % 2), s: 0.55 + rng() * 0.25, r: rng() * 6 }); }
    for (let i = 0; i < 40; i++) { const a = rng() * Math.PI * 2, d = 45 + rng() * 70; items.push({ x: Math.cos(a) * d, y: 0, z: Math.sin(a) * d - 10, s: 1 + rng() * 0.6, r: rng() * 6 }); }
    const filtered = items.filter((t) => !(Math.abs(t.z - 13) < 4.5) && !(t.z < 10 && t.z > 3 && Math.abs(t.x) < 12));
    this.world.add(instanceTrees('broad', filtered.slice(0, Math.floor(filtered.length * Math.max(0.5, this.q.vegetation))), ts, this.q.shadows));
    WIND.uAmp.value = 1;
  }

  private car(color: number, x: number, z: number, rot: number) {
    const g = new THREE.Group(); const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.25, metalness: 0.7 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x1b242b, roughness: 0.05, metalness: 0.9 });
    this.box(4.4, 0.62, 1.8, paint, 0, 0.62, 0, g, 0.2); this.box(2.3, 0.6, 1.62, glass, -0.1, 1.15, 0, g, 0.22);
    this.box(2.2, 0.08, 1.66, paint, -0.1, 1.5, 0, g, 0.03);
    const wm = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
    for (const [wx, wz] of [[1.4, 0.9], [1.4, -0.9], [-1.4, 0.9], [-1.4, -0.9]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 18), wm); w.rotation.x = Math.PI / 2; w.position.set(wx, 0.36, wz); w.castShadow = true; g.add(w); }
    const hl = new THREE.MeshBasicMaterial({ color: 0xfff4d0 }); for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.3), hl); l.position.set(2.2, 0.7, s * 0.6); g.add(l); }
    g.position.set(x, 0, z); g.rotation.y = rot; this.world.add(g);
  }
  private miniHouse(x: number, z: number, wallC: number, roofC: number, w = 9, d = 7) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    this.box(w, 5.4, d, this.mat('nh' + wallC, wallC, 0.9), 0, 2.7, 0, g);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0, 1, 1, 4, 1), this.mat('nr' + roofC, roofC, 0.9)); roof.scale.set(w * 0.78, 2.2, d * 0.78); roof.rotation.y = Math.PI / 4; roof.position.y = 6.4; roof.castShadow = true; g.add(roof);
    const win = this.mat('nwin', 0x2a3b4a, 0.1, 0.6); for (const wx of [-2.4, 2.4]) { this.box(1.5, 1.2, 0.1, win, wx, 1.6, d / 2 + 0.02, g); this.box(1.5, 1.2, 0.1, win, wx, 4.0, d / 2 + 0.02, g); }
    this.box(1, 2.1, 0.1, this.mat('ndoor', 0x6a3b2a, 0.7), 0, 1.05, d / 2 + 0.02, g);
    this.world.add(g);
  }
  private buildNeighbourhood() {
    this.miniHouse(-22, 0, 0xc9b99a, 0x4a4540); this.miniHouse(23, -1, 0x9fb3b8, 0x38393d); this.miniHouse(-40, 1, 0xd6c6a8, 0x5a3a2c); this.miniHouse(42, 0, 0xb9a99a, 0x3c3c40);
    this.miniHouse(-30, 52, 0xb8c2a8, 0x4a4540); this.miniHouse(6, 56, 0xd9cfc0, 0x504038); this.miniHouse(34, 52, 0xa8b2c0, 0x38393d);
    this.car(0xb02a2a, -8, 11.2, 0); this.car(0x2c4a7a, 14, 14.8, Math.PI); this.car(0xdadada, 7.4, 6.5, Math.PI / 2 + 0.1); this.car(0x2a2a2a, -30, 10.8, 0.03);
    // fence & mailbox & bushes
    const fm = this.mat('fence', 0xf3f1ea, 0.6);
    for (let i = 0; i < 40; i++) { const x = -9 + i * 0.5; if (Math.abs(x - 1.5) < 0.9 || (x > 5.6 && x < 9.2)) continue; this.box(0.07, 0.8, 0.04, fm, x, 0.4, 8.2); }
    this.box(19.5, 0.05, 0.04, fm, 0, 0.62, 8.2); this.box(19.5, 0.05, 0.04, fm, 0, 0.3, 8.2);
    const post = this.box(0.1, 1.0, 0.1, this.mat('mbp', 0x4a3a2a), 3.8, 0.5, 8.7); void post; this.box(0.35, 0.25, 0.6, this.mat('mb', 0x244a6a, 0.4, 0.4), 3.8, 1.12, 8.7);
    const bush = new THREE.MeshStandardMaterial({ color: 0x3e6a2e, roughness: 1 });
    for (const bx of [-4.6, -3.2, 3.4, 4.1, -1.2]) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 1), bush); b.scale.set(1.2, 0.9, 1); b.position.set(bx, 0.5, 4.5); b.castShadow = true; this.world.add(b); }
  }

  // ------------------------------------------------------------------ house shell
  private buildShell() {
    const ts = Math.min(512, this.q.textureSize);
    const wallM = this.mat('wall', 0xeee7da, 0.92, 0, Tex.paint(ts / 2, [255, 255, 255]));
    const accent = this.mat('accent', 0x5d7f84, 0.9, 0, Tex.paint(ts / 2, [255, 255, 255]));
    const outer = this.mat('outer', 0xd9d0c0, 0.95, 0, Tex.paint(ts / 2, [255, 255, 255]));
    const floorTex = Tex.woodFloor(ts, [158, 112, 72], 7); floorTex.repeat.set(2, 2);
    const floorM = this.mat('floor', 0xffffff, 0.45, 0, floorTex);
    const tileM = this.mat('floor0', 0xcfc6b8, 0.5, 0, floorTex);
    const ceilM = this.mat('ceil', 0xf6f3ec, 0.95);
    // ground floor
    this.box(10, 0.2, 8, tileM, 0, -0.1, 0);
    // walls ground
    this.wall('z', 4, -5, 5, 0, 2.7, 0.22, outer, [{ c: 1.5, w: 1.0, y0: 0, y1: 2.1 }, { c: -2.8, w: 2.0, y0: 0.9, y1: 2.2 }, { c: -0.2, w: 1.2, y0: 0.9, y1: 2.2 }]);
    this.windowFrame('z', 4, -2.8, 2.0, 0.9, 2.2); this.windowFrame('z', 4, -0.2, 1.2, 0.9, 2.2);
    this.wall('z', -4, -5, 5, 0, 2.7, 0.22, wallM, [{ c: -2.5, w: 1.6, y0: 1.0, y1: 2.1 }]); this.windowFrame('z', -4, -2.5, 1.6, 1.0, 2.1);
    this.wall('x', -5, -4, 4, 0, 2.7, 0.22, wallM); this.wall('x', 5, -4, 4, 0, 2.7, 0.22, wallM, [{ c: 0.5, w: 1.6, y0: 0.9, y1: 2.1 }]); this.windowFrame('x', 5, 0.5, 1.6, 0.9, 2.1);
    // upper floor slabs with stair opening
    const sy = Y - 0.13;
    this.box(8.7, 0.26, 8, floorM, -0.65, sy, 0); this.box(0.3, 0.26, 8, floorM, 4.85, sy, 0);
    this.box(1.0, 0.26, 1.4, floorM, 4.2, sy, -3.3); this.box(1.0, 0.26, 2.6, floorM, 4.2, sy, 2.7);
    // upper walls
    const T = Y + 2.6;
    this.wall('z', 4, -5, 5, Y, T, 0.22, outer, [{ c: -1.5, w: 2.6, y0: Y + 0.75, y1: Y + 2.0 }, { c: 3.2, w: 1.3, y0: Y + 0.85, y1: Y + 2.0 }]);
    this.windowFrame('z', 4, -1.5, 2.6, Y + 0.75, Y + 2.0); this.windowFrame('z', 4, 3.2, 1.3, Y + 0.85, Y + 2.0);
    this.wall('z', -4, -5, 5, Y, T, 0.22, accent); this.wall('x', -5, -4, 4, Y, T, 0.22, wallM, [{ c: 1.9, w: 1.4, y0: Y + 0.9, y1: Y + 2.0 }]); this.windowFrame('x', -5, 1.9, 1.4, Y + 0.9, Y + 2.0);
    this.wall('x', 5, -4, 4, Y, T, 0.22, wallM);
    // trim / skirting
    const trim = this.mat('trim', 0xf2f0ea, 0.5);
    this.box(9.8, 0.1, 0.03, trim, 0, Y + 0.05, 3.88); this.box(9.8, 0.1, 0.03, trim, 0, Y + 0.05, -3.88); this.box(0.03, 0.1, 7.8, trim, -4.88, Y + 0.05, 0); this.box(0.03, 0.1, 7.8, trim, 4.88, Y + 0.05, 0);
    // ceiling with physical damaged section: panels around hole + intact patch
    const cy = T + 0.06; const hx = HOUSE.hole.x, hz = HOUSE.hole.z, hs = 1.2;
    this.box(hx - hs + 5, 0.12, 8, ceilM, (hx - hs - 5) / 2, cy, 0); this.box(5 - (hx + hs), 0.12, 8, ceilM, (5 + hx + hs) / 2, cy, 0);
    this.box(2 * hs, 0.12, 4 - (hz + hs), ceilM, hx, cy, (4 + hz + hs) / 2); this.box(2 * hs, 0.12, hz - hs + 4, ceilM, hx, cy, (hz - hs - 4) / 2);
    this.box(2 * hs, 0.12, 2 * hs, ceilM, hx, cy, hz, this.ceilingPatch); this.world.add(this.ceilingPatch);
    // broken edge shards (hidden until crash)
    const shard = new THREE.MeshStandardMaterial({ color: 0xcdb99a, roughness: 0.9 });
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; const s = new THREE.Mesh(new THREE.ConeGeometry(0.12 + (i % 3) * 0.05, 0.5 + (i % 4) * 0.12, 4), shard); s.position.set(hx + Math.cos(a) * hs * 1.02 * (Math.abs(Math.cos(a)) > 0.7 ? 1 : 0.9), cy - 0.2, hz + Math.sin(a) * hs * 1.02); s.rotation.set(Math.PI + Math.sin(a) * 0.4, a, Math.cos(a) * 0.4); this.brokenHole.add(s); }
    for (let i = 0; i < 5; i++) { const b = this.box(0.12, 0.14, 1.2, this.mat('beam', 0x6b4d33, 0.8), hx - 0.8 + i * 0.4, cy + 0.2, hz + (i % 2 ? 0.2 : -0.1), this.brokenHole); b.rotation.set((i - 2) * 0.1, 0, (i % 2 ? 0.3 : -0.25)); }
    this.brokenHole.visible = false; this.world.add(this.brokenHole);
    // roof
    const roofM = new THREE.MeshStandardMaterial({ color: 0x4a4744, roughness: 0.85, map: Tex.asphalt(256) });
    (roofM.map as THREE.Texture).repeat.set(6, 4); this.ownedTex.push(roofM.map as THREE.Texture);
    const ang = Math.atan2(2.1, 5.6), len = Math.hypot(5.6, 2.1) + 0.3;
    for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(len, 0.2, 9), roofM); r.position.set(s * 2.9, T + 1.17, 0); r.rotation.z = -s * ang; r.castShadow = true; r.receiveShadow = true; this.world.add(r); }
    const gable = new THREE.Shape(); gable.moveTo(-5.4, 0); gable.lineTo(5.4, 0); gable.lineTo(0, 2.15); gable.closePath();
    for (const z of [-4.02, 4.02]) { const m = new THREE.Mesh(new THREE.ShapeGeometry(gable), outer); m.position.set(0, T + 0.08, z); if (z < 0) m.rotation.y = Math.PI; this.world.add(m); }
    // attic floor (visible through hole): dark boards
    this.box(10, 0.1, 8, this.mat('attic', 0x3a2f26, 0.95), 0, T + 0.2, 0).visible = true;
    // door
    const doorM = this.mat('door', 0x6b3d2a, 0.55); this.doorMesh.position.set(1.0, 0, 4.0);
    const dm = this.box(1.0, 2.1, 0.07, doorM, 0.5, 1.05, 0, this.doorMesh); void dm; this.box(0.06, 0.06, 0.12, this.mat('knob', 0xc8b070, 0.3, 1), 0.88, 1.0, 0.0, this.doorMesh);
    this.world.add(this.doorMesh);
  }

  // ------------------------------------------------------------------ upstairs furniture
  private buildUpstairs() {
    const ts = Math.min(256, this.q.textureSize);
    const fabricTeal = Tex.fabric(ts, [255, 255, 255], 40);
    const sofaM = this.mat('sofa', 0x486a72, 0.95, 0, fabricTeal);
    const cushion = this.mat('cush', 0xd9a441, 0.95, 0, Tex.fabric(ts, [255, 255, 255], 30));
    const wood = this.mat('wood', 0x7a5236, 0.5, 0, Tex.woodFloor(256, [150, 105, 70], 3));
    const dark = this.mat('darkm', 0x22262a, 0.4, 0.6);
    const white = this.mat('whitef', 0xf4f2ee, 0.6);
    const sx = 0, sz = 1.35;
    // sofa (faces -z)
    this.box(2.2, 0.32, 0.95, sofaM, sx, Y + 0.28, sz + 0.2, this.world, 0.08);
    this.box(2.2, 0.62, 0.22, sofaM, sx, Y + 0.64, sz + 0.62, this.world, 0.08);
    for (const s of [-1, 1]) this.box(0.2, 0.55, 0.98, sofaM, s * 1.1, Y + 0.45, sz + 0.2, this.world, 0.07);
    this.box(0.98, 0.14, 0.78, sofaM, -0.5, Y + 0.45, sz + 0.1, this.world, 0.06); this.box(0.98, 0.14, 0.78, sofaM, 0.5, Y + 0.45, sz + 0.1, this.world, 0.06);
    const pil = this.box(0.42, 0.4, 0.14, cushion, -0.85, Y + 0.7, sz + 0.5, this.world, 0.06); pil.rotation.set(-0.25, 0.3, 0.1);
    // rug + table
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.4), new THREE.MeshStandardMaterial({ map: Tex.fabric(ts, [160, 90, 70], 20), roughness: 1 })); rug.rotation.x = -Math.PI / 2; rug.position.set(0, Y + 0.012, 0.3); rug.receiveShadow = true; this.world.add(rug);
    this.box(1.1, 0.04, 0.6, wood, -2.1, Y + 0.42, 0.9); for (const [lx, lz] of [[-2.55, 0.65], [-1.65, 0.65], [-2.55, 1.15], [-1.65, 1.15]]) this.box(0.05, 0.4, 0.05, dark, lx, Y + 0.2, lz);
    // table items: mug, remote
    this.box(0.08, 0.1, 0.08, this.mat('mug', 0xd6d2c8, 0.4), -2.0, Y + 0.49, 0.9); this.box(0.05, 0.02, 0.18, dark, -2.3, Y + 0.45, 0.85);
    // TV unit + TV frame
    this.box(2.4, 0.5, 0.48, wood, 0, Y + 0.25, -3.62, this.world, 0.02);
    this.box(0.5, 0.05, 0.25, dark, 0, Y + 0.52, -3.6); this.box(1.72, 1.0, 0.07, dark, 0, Y + 1.05, -3.7, this.world, 0.015);
    // desk & computer
    this.box(0.75, 0.05, 1.9, wood, -4.5, Y + 0.76, 1.0); for (const dz of [0.15, 1.85]) this.box(0.7, 0.72, 0.05, dark, -4.5, Y + 0.38, dz);
    const scr = canvasTexture(256, 160, (c, w, h) => { c.fillStyle = '#0d1b22'; c.fillRect(0, 0, w, h); c.font = '10px monospace'; for (let i = 0; i < 14; i++) { c.fillStyle = ['#6fe3d8', '#ffb347', '#9ad06a', '#b6c3ff'][i % 4]; c.fillRect(8 + (i % 3) * 14, 10 + i * 10, 20 + ((i * 37) % 120), 5); } c.fillStyle = '#c9d1d9'; c.fillText('raptor_gait.py', 160, 150); });
    this.ownedTex.push(scr);
    const mon = this.box(0.04, 0.36, 0.6, dark, -4.78, Y + 1.08, 1.0, this.world, 0.01); void mon; const ms = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.32), new THREE.MeshBasicMaterial({ map: scr, toneMapped: false })); ms.position.set(-4.755, Y + 1.08, 1.0); ms.rotation.y = Math.PI / 2; this.world.add(ms);
    this.box(0.04, 0.06, 0.1, dark, -4.7, Y + 0.84, 1.0); this.box(0.22, 0.02, 0.55, dark, -4.2, Y + 0.795, 1.0); 
    // chair
    this.box(0.5, 0.08, 0.5, dark, -3.55, Y + 0.48, 1.0, this.world, 0.03); this.box(0.06, 0.45, 0.5, dark, -3.33, Y + 0.76, 1.0, this.world, 0.03); this.box(0.06, 0.45, 0.06, dark, -3.55, Y + 0.24, 1.0);
    // desk lamp
    const dl = new THREE.PointLight(0xffd9a0, 1.2, 4, 2); dl.position.set(-4.3, Y + 1.2, 1.6); this.world.add(dl); this.lamps.push(dl); this.box(0.1, 0.3, 0.1, dark, -4.3, Y + 0.93, 1.6);
    // bookshelves left wall + divider
    const bookM = new THREE.MeshStandardMaterial({ roughness: 0.7 }); const books = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.28, 0.2), bookM, 140); const d = new THREE.Object3D(); const rng = mulberry32(9); const col = new THREE.Color(); let bi = 0;
    const shelf = (x: number, z: number, rotY: number, w: number, rows: number, withBooks: boolean) => {
      const g = new THREE.Group(); g.position.set(x, Y, z); g.rotation.y = rotY; g.updateMatrix(); this.world.add(g);
      this.box(w, rows * 0.4 + 0.1, 0.03, wood, 0, (rows * 0.4 + 0.1) / 2, -0.17, g); for (const s of [-1, 1]) this.box(0.04, rows * 0.4 + 0.1, 0.36, wood, s * w / 2, (rows * 0.4 + 0.1) / 2, 0, g);
      for (let r = 0; r <= rows; r++) { this.box(w, 0.03, 0.36, wood, 0, 0.05 + r * 0.4, 0, g); if (r < rows && withBooks) { let x0 = -w / 2 + 0.07; while (x0 < w / 2 - 0.1 && bi < 140) { const bw = 0.03 + rng() * 0.04; d.position.set(x0 + bw / 2, 0.05 + r * 0.4 + 0.16, 0); d.rotation.set(0, 0, (rng() < 0.08 ? 0.2 : 0)); d.scale.set(bw / 0.05, 0.8 + rng() * 0.4, 1); d.updateMatrix(); d.matrix.premultiply(g.matrix); books.setMatrixAt(bi, d.matrix); books.setColorAt(bi, col.setHSL(rng(), 0.35 + rng() * 0.3, 0.3 + rng() * 0.25)); bi++; x0 += bw + 0.004; } } }
      return g;
    };
    g_updateMatrix(this.world);
    shelf(-4.82, -1.4, Math.PI / 2, 1.5, 4, true); shelf(-4.82, -2.9, Math.PI / 2, 1.2, 4, true);
    // divider shelf between sleeping areas
    const div = shelf(1.75, -2.6, Math.PI / 2, 1.5, 4, true); void div;
    for (let i = bi; i < 140; i++) { d.scale.setScalar(0); d.updateMatrix(); books.setMatrixAt(i, d.matrix); }
    books.instanceMatrix.needsUpdate = true; if (books.instanceColor) books.instanceColor.needsUpdate = true; books.castShadow = true; this.world.add(books);
    // beds
    const bedF = this.mat('bedf', 0x5a4030, 0.6); const linen = this.mat('linen', 0xe6e9ee, 0.95, 0, Tex.fabric(ts, [255, 255, 255], 50)); const blanket = this.mat('blank', 0x6f8f9a, 0.95, 0, fabricTeal);
    this.box(2.1, 0.3, 1.6, bedF, -3.7, Y + 0.2, -3.0, this.world, 0.03); this.box(2.0, 0.22, 1.5, linen, -3.7, Y + 0.46, -3.0, this.world, 0.08); this.box(1.4, 0.07, 1.54, blanket, -3.3, Y + 0.6, -3.0, this.world, 0.03);
    this.box(0.2, 0.9, 1.7, bedF, -4.75, Y + 0.6, -3.0); this.box(0.5, 0.12, 0.7, white, -4.4, Y + 0.64, -3.4, this.world, 0.05); this.box(0.5, 0.12, 0.7, white, -4.4, Y + 0.64, -2.6, this.world, 0.05);
    this.box(1.3, 0.28, 1.5, bedF, 3.0, Y + 0.19, -3.15, this.world, 0.03); this.box(1.2, 0.2, 1.4, linen, 3.0, Y + 0.43, -3.15, this.world, 0.06);
    // posters + notes + models
    this.poster(0, -4.86, Y + 1.7, -0.3 + 3.2, Math.PI / 2, 0.9); this.poster(1, 4.87, Y + 1.5, 1.3, -Math.PI / 2, 1.1); this.poster(2, 4.87, Y + 1.5, -1.2, -Math.PI / 2, 1.0); this.poster(3, -2.2, Y + 1.7, -3.86, 0, 0.9); this.poster(1, 2.6, Y + 1.7, -3.86, 0, 0.9);
    for (let i = 0; i < 6; i++) { const n = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.28), new THREE.MeshStandardMaterial({ color: 0xf2eed8, roughness: 0.9 })); n.position.set(-4.865, Y + 1.5 + (i % 2) * 0.35, 0.3 + (i % 3) * 0.3); n.rotation.set(0, Math.PI / 2, (i - 2) * 0.05); this.world.add(n); }
    // skull model + globe + figurines
    const bone = this.mat('bone', 0xe3d8bc, 0.55); const skull = new THREE.Group(); skull.position.set(-4.62, Y + 0.8, 0.45);
    const sk = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), bone); sk.scale.set(1.6, 0.9, 0.8); skull.add(sk); const jw = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), bone); jw.scale.set(1.8, 0.4, 0.7); jw.position.set(0.03, -0.045, 0); skull.add(jw);
    skull.rotation.y = Math.PI / 2 - 0.4; skull.children.forEach((c) => (c.castShadow = true)); this.world.add(skull);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 14), new THREE.MeshStandardMaterial({ color: 0x3f7fb0, roughness: 0.4 })); globe.position.set(-2.4, Y + 1.7 - 0.06 + 0.0, -3.5); this.box(0.04, 0.5, 0.04, dark, -2.4, Y + 1.35, -3.5).visible = false; globe.position.set(1.9, Y + 1.78, -2.6); this.world.add(globe);
    for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.08, 4, 8), new THREE.MeshStandardMaterial({ color: [0x6a8f3a, 0xb4682a, 0x6a7fb0][i], roughness: 0.6 })); f.position.set(0.5 + i * 0.12, Y + 0.57, -3.6); f.rotation.z = 1.2; this.world.add(f); }
    // plants
    for (const [px, pz] of [[-4.3, 3.4], [4.4, 3.3], [3.3, -0.2]]) { const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.12, 0.3, 14), this.mat('pot', 0xb8744a, 0.8)); pot.position.set(px, Y + 0.15, pz); pot.castShadow = true; this.world.add(pot);
      const lm = new THREE.MeshStandardMaterial({ color: 0x3f7a3a, roughness: 0.7, side: THREE.DoubleSide }); for (let i = 0; i < 9; i++) { const l = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.6, 4), lm); const a = (i / 9) * 6.28; l.position.set(px + Math.cos(a) * 0.1, Y + 0.6, pz + Math.sin(a) * 0.1); l.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); l.castShadow = true; this.world.add(l); } }
    // floor lamp by sofa
    this.box(0.04, 1.5, 0.04, dark, 1.6, Y + 0.75, 2.3); const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.28, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xf3dcb0, emissive: 0xffc070, emissiveIntensity: 0.6, side: THREE.DoubleSide })); sh.position.set(1.6, Y + 1.55, 2.3); this.world.add(sh);
    const fl = new THREE.PointLight(0xffc98a, 2.2, 7, 2); fl.position.set(1.6, Y + 1.5, 2.3); this.world.add(fl); this.lamps.push(fl);
    const ceilLight = new THREE.PointLight(0xfff0dd, 1.4, 10, 2); ceilLight.position.set(-1.5, Y + 2.3, 0); this.world.add(ceilLight);
    // curtains
    const curtM = new THREE.MeshStandardMaterial({ map: Tex.fabric(ts, [255, 255, 255], 18), color: 0xe9d9b8, roughness: 0.95, side: THREE.DoubleSide });
    for (const [cx, s] of [[-3.15, 1], [0.15, -1]] as Array<[number, number]>) { const geo = new THREE.PlaneGeometry(0.9, 2.2, 8, 14); const m = new THREE.Mesh(geo, curtM); m.position.set(cx - s * 0.02, Y + 1.4, 3.8); m.castShadow = true; this.world.add(m); this.curtains.push({ geo, base: (geo.attributes.position.array as Float32Array).slice(), h: 2.2 }); }
    this.box(3.6, 0.04, 0.04, dark, -1.5, Y + 2.52, 3.8);
    // frame sun shaft
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 1.6, 6, 4, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff1cf, transparent: true, opacity: 0.045, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    shaft.geometry.translate(0, -3, 0); shaft.position.set(-1.5, Y + 2.0, 3.8); shaft.rotation.set(-0.95, 0.35, 0); shaft.scale.set(1.1, 1, 0.5); shaft.renderOrder = 4; this.world.add(shaft);
    void sx;
  }

  private buildDownstairs() {
    const wood = this.mat('wood', 0x7a5236, 0.5); const cab = this.mat('cab', 0xe4dfd3, 0.6); const dark = this.mat('darkm', 0x22262a, 0.4, 0.6); const top = this.mat('counter', 0x3a3d40, 0.25, 0.2);
    // stairs
    for (let k = 0; k < 14; k++) { const topY = ((k + 1) * Y) / 14; const z1 = 1.4 - k * (4 / 14), z0 = z1 - 4 / 14; this.box(1.0, topY, z1 - z0, wood, 4.2, topY / 2, (z0 + z1) / 2); }
    this.box(0.05, 0.9, 4.2, dark, 3.68, 2.0, -0.6).rotation.x = 0.0; 
    // kitchen
    this.box(5.0, 0.9, 0.62, cab, -2.3, 0.45, -3.62); this.box(5.0, 0.05, 0.66, top, -2.3, 0.93, -3.6); this.box(0.9, 0.9, 1.9, cab, -2.4, 0.45, -1.2); this.box(1.0, 0.05, 2.0, top, -2.4, 0.93, -1.2);
    this.box(0.8, 1.9, 0.7, this.mat('fridge', 0xcfd3d6, 0.3, 0.8), -4.5, 0.95, -3.55); this.box(5.0, 0.7, 0.35, cab, -2.3, 1.95, -3.78);
    // dining
    this.box(1.8, 0.06, 0.95, wood, 2.0, 0.76, -1.6); for (const [lx, lz] of [[1.2, -1.2], [2.8, -1.2], [1.2, -2.0], [2.8, -2.0]]) this.box(0.07, 0.74, 0.07, wood, lx, 0.37, lz);
    for (const [cx, cz] of [[1.5, -0.8], [2.5, -0.8], [1.5, -2.4], [2.5, -2.4]]) { this.box(0.42, 0.05, 0.42, wood, cx, 0.46, cz); this.box(0.42, 0.45, 0.05, wood, cx, 0.7, cz + (cz > -1.6 ? 0.2 : -0.2)); }
    // living area sofa + tv
    this.box(2.0, 0.45, 0.9, this.mat('sofa0', 0x8a7a66, 0.95), -2.5, 0.28, 1.2); this.box(2.0, 0.5, 0.2, this.mat('sofa0', 0x8a7a66, 0.95), -2.5, 0.6, 1.62);
    this.box(0.3, 0.5, 2.0, wood, -4.7, 0.25, 1.0); this.box(0.06, 0.8, 1.4, dark, -4.78, 1.4, 1.0);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(3, 2), new THREE.MeshStandardMaterial({ color: 0x8a5a4a, roughness: 1 })); rug.rotation.x = -Math.PI / 2; rug.position.set(-2.5, 0.01, 0.8); this.world.add(rug);
    const l = new THREE.PointLight(0xffe2b8, 1.4, 9, 2); l.position.set(-0.5, 2.3, 0.0); this.world.add(l); const l2 = new THREE.PointLight(0xffe2b8, 1.0, 8, 2); l2.position.set(2.5, 2.3, -2); this.world.add(l2);
  }

  // ------------------------------------------------------------------ crash & interactions
  /** The ceiling patch shatters: swap intact ceiling for the damaged opening. */
  crash() {
    this.ceilingPatch.visible = false; this.brokenHole.visible = true; this.atticLight.visible = true; this.holeLight.intensity = 90;
  }
  setTV(tex: THREE.Texture | null, on: boolean) { this.tvMat.map = tex; this.tvMat.color.set(on ? 0xffffff : 0x111418); this.tvMat.needsUpdate = true; }
  openDoor() { const s = { a: 0 }; import('gsap').then(({ default: gsap }) => gsap.to(s, { a: 1.7, duration: 0.7, ease: 'power2.out', onUpdate: () => (this.doorMesh.rotation.y = -s.a) })); }
  getHeight(x: number, z: number) { return stairHeight(x, z); }
  update(dt: number, t: number) {
    WIND.uTime.value = t;
    this.sky.update(dt, this.scene.position);
    for (const c of this.curtains) {
      const p = c.geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { const bx = c.base[i * 3], by = c.base[i * 3 + 1]; const k = 1 - (by + c.h / 2) / c.h; p.setZ(i, Math.sin(t * 1.1 + by * 2.2 + bx * 3) * 0.05 * (1 - k * 0.8) + Math.sin(bx * 12) * 0.02); p.setX(i, bx + Math.sin(t * 0.8 + by) * 0.015); }
      p.needsUpdate = true;
    }
    this.lamps.forEach((l, i) => { l.intensity += (Math.sin(t * 1.3 + i) * 0.01); });
    this.tvLight.position.y = Y + 1.1;
  }
  /** Flicker the TV glow based on its content brightness. */
  tvGlow(level: number, t: number) { this.tvLight.intensity = level * (1.2 + Math.sin(t * 17) * 0.12 + Math.sin(t * 3.1) * 0.2); }
  dispose() {
    disposeObject(this.world); this.sky.dispose(); this.envTex.dispose(); this.ownedTex.forEach((t) => t.dispose()); this.matCache.forEach((m) => m.dispose()); (this.scene.environment as THREE.Texture | null)?.dispose();
  }
}
function g_updateMatrix(o: THREE.Object3D) { o.updateMatrixWorld(true); }
