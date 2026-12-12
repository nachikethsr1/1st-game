import * as THREE from 'three';
import { disposeObject, mulberry32, smoothstep } from './config';
import type { GameWorld, QualitySettings } from './config';
import { SkyDome, Tex, buildTerrain, buildSkyEnvironment, fbm, instanceFerns, instanceGrass, instanceRocks, instanceTrees, makeLightShafts, WIND } from './environmentBuilder';
import type { Item } from './environmentBuilder';
import { buildSUV } from './act1Sets';

/** A sunlit forest clearing (the first summoning site). */
export class ForestWorld implements GameWorld {
  readonly id = 'forest' as const;
  readonly scene = new THREE.Scene();
  readonly sky: SkyDome;
  readonly sun: THREE.DirectionalLight;
  readonly center = new THREE.Vector3(0, 0, 0);
  readonly treePos = new THREE.Vector3(5.6, 0, 2.3);
  readonly strangerStart = new THREE.Vector3(23, 0, 9);
  readonly runIn = new THREE.Vector3(-17, 0, 14);
  private shafts: { group: THREE.Group; tick: (t: number) => void };
  private root = new THREE.Group();
  private env: THREE.Texture;
  private flowers: THREE.InstancedMesh;

  constructor(renderer: THREE.WebGLRenderer, q: QualitySettings) {
    this.sky = new SkyDome(0x4a86c8, 0xdbe6dc, 0xfff0cc, 12);
    this.sky.sunDir.set(-0.45, 0.55, 0.5).normalize();
    this.scene.add(this.sky.group, this.root);
    this.scene.fog = new THREE.FogExp2(0xa9c4a4, 0.0145);
    this.env = buildSkyEnvironment(renderer, this.sky); this.scene.environment = this.env; this.scene.environmentIntensity = 0.5;
    this.sun = new THREE.DirectionalLight(0xfff0cc, 3.6); this.sun.position.copy(this.sky.sunDir).multiplyScalar(40); this.sun.castShadow = q.shadows;
    this.sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize); const c = this.sun.shadow.camera; c.left = -22; c.right = 22; c.top = 22; c.bottom = -22; c.near = 5; c.far = 100; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(new THREE.HemisphereLight(0xbfe0c0, 0x4a5a30, 0.7));
    const ts = q.textureSize;
    const hf = (x: number, z: number) => { const r = Math.hypot(x, z); return (fbm(x * 0.03 + 7, z * 0.03 + 3, 4, 2) - 0.45) * 9 * smoothstep(9, 30, r) + Math.sin(x * 0.2) * Math.cos(z * 0.2) * 0.12 * smoothstep(3, 12, r); };
    this.hf = hf;
    const mat = new THREE.MeshStandardMaterial({ map: Tex.grass(Math.min(512, ts), [48, 92, 38], [92, 130, 52], 45), roughness: 1, vertexColors: true });
    const tint = new THREE.Color();
    const terrain = buildTerrain(170, Math.min(q.terrainSegments, 110), hf, (x, z, _h, slope) => { const n = fbm(x * 0.08, z * 0.08, 3, 5); tint.setRGB(0.75 + n * 0.5, 0.85 + n * 0.3, 0.7 + n * 0.2); tint.lerp(new THREE.Color(0.55, 0.5, 0.42), Math.min(1, slope * 3)); if (Math.hypot(x, z) < 9) tint.multiplyScalar(1.1); return tint; }, mat);
    this.root.add(terrain);
    const rng = mulberry32(31);
    const trees: Item[] = [], conifers: Item[] = [];
    const nT = Math.floor(330 * q.vegetation);
    for (let i = 0; i < nT; i++) { const a = rng() * 6.283, r = 13 + Math.pow(rng(), 0.7) * 70; const x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.hypot(x - 14, z - 17) < 4) continue; const it = { x, y: this.ground(x, z), z, s: 0.8 + rng() * 0.7, r: rng() * 6 }; (rng() < 0.55 ? conifers : trees).push(it); }
    this.root.add(instanceTrees('conifer', conifers, ts, q.shadows), instanceTrees('broad', trees, ts, q.shadows));
    const ferns: Item[] = [], grass: Item[] = [];
    for (let i = 0; i < 380 * q.vegetation; i++) { const a = rng() * 6.283, r = 7 + rng() * 40; const x = Math.cos(a) * r, z = Math.sin(a) * r; ferns.push({ x, y: this.ground(x, z), z, s: 0.5 + rng() * 0.9, r: rng() * 6 }); }
    for (let i = 0; i < 4200 * q.vegetation; i++) { const a = rng() * 6.283, r = 2 + Math.sqrt(rng()) * 32; const x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.hypot(x, z) < 3.5 && rng() < 0.85) continue; grass.push({ x, y: this.ground(x, z), z, s: 0.55 + rng() * 0.8, r: rng() * 6 }); }
    this.root.add(instanceFerns(ferns), instanceGrass(grass));
    const rocks: Item[] = [];
    for (let i = 0; i < 38; i++) { const a = rng() * 6.283, r = 9 + rng() * 30; const x = Math.cos(a) * r, z = Math.sin(a) * r; rocks.push({ x, y: this.ground(x, z) - 0.1, z, s: 0.3 + rng() * 0.9, r: rng() * 6 }); }
    rocks.push({ x: -6.5, y: this.ground(-6.5, 4) - 0.1, z: 4, s: 1.3, r: 1 }, { x: 5, y: this.ground(5, 8) - 0.1, z: 8, s: 0.9, r: 2 });
    this.root.add(instanceRocks(rocks, ts));
    // flowers
    const fg = new THREE.SphereGeometry(0.05, 6, 5); this.flowers = new THREE.InstancedMesh(fg, new THREE.MeshStandardMaterial({ roughness: 0.6 }), 260); const d = new THREE.Object3D(); const col = new THREE.Color();
    for (let i = 0; i < 260; i++) { const a = rng() * 6.283, r = 3 + rng() * 14; const x = Math.cos(a) * r, z = Math.sin(a) * r; d.position.set(x, this.ground(x, z) + 0.22 + rng() * 0.15, z); d.scale.setScalar(0.7 + rng()); d.updateMatrix(); this.flowers.setMatrixAt(i, d.matrix); this.flowers.setColorAt(i, col.set([0xfff2a8, 0xffffff, 0xc9a0ff, 0xff9e7a][i % 4])); }
    this.root.add(this.flowers);
    this.shafts = makeLightShafts(8, 18, 26, 0xfff0c0, 7);
    this.shafts.group.position.set(0, 0, 0); this.root.add(this.shafts.group);
    this.treePos.y = this.ground(this.treePos.x, this.treePos.z);
    this.root.add(instanceTrees('broad', [{ x: this.treePos.x, y: this.treePos.y, z: this.treePos.z, s: 1.1, r: 0.4 }], ts, q.shadows));
    // the stranger's premium vehicle, parked at the clearing edge
    this.suv = buildSUV(0x1c2126);
    this.suv.position.set(28, this.ground(28, 11.6), 11.6);
    this.suv.rotation.y = Math.atan2(8, 5.4);
    this.root.add(this.suv);
  }
  /** The stranger's parked vehicle (animated when he leaves). */
  readonly suv: THREE.Group;
  private hf: (x: number, z: number) => number;
  ground(x: number, z: number) { return this.hf(x, z); }
  getHeight(x: number, z: number) { return this.hf(x, z); }
  update(dt: number, t: number) { WIND.uTime.value = t; WIND.uAmp.value = 1; this.sky.update(dt, this.scene.position); this.shafts.tick(t); }
  dispose() { disposeObject(this.root); this.sky.dispose(); this.env.dispose(); }
}
