import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, smoothstep, TAU, mulberry32 } from './config';
import { makeScaleSet } from './environmentBuilder';
import type { ScaleSet } from './environmentBuilder';

/* ===================================================================== skinned tube builder */
interface ChainSpec {
  pts: number[][]; radii: number[]; ry?: number[]; sub?: number; seg?: number; mat: THREE.Material;
  topDir?: THREE.Vector3; color?: (top: number, t: number) => THREE.Color; tileSize?: number;
}
export interface Chain { mesh: THREE.SkinnedMesh; bones: THREE.Bone[]; bind(): void }

export function makeChain(s: ChainSpec): Chain {
  const n = s.pts.length;
  const P = s.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(P, false, 'centripetal');
  const sub = s.sub ?? 4, seg = s.seg ?? 12;
  const ref0 = s.topDir ?? new THREE.Vector3(0, 1, 0);
  interface Ring { c: THREE.Vector3; T: THREE.Vector3; rx: number; ry: number; i0: number; w0: number; i1: number; v: number; t: number }
  const rings: Ring[] = [];
  const total = curve.getLength();
  const rAt = (sIdx: number) => { const i = Math.min(Math.floor(sIdx), n - 2), f = sIdx - i; return [lerp(s.radii[i], s.radii[i + 1], f), lerp((s.ry ?? s.radii.map(() => 1))[i], (s.ry ?? s.radii.map(() => 1))[i + 1], f)]; };
  const R = (n - 1) * sub + 1;
  for (let k = 0; k < R; k++) {
    const sIdx = k / sub; const t = sIdx / (n - 1);
    const c = curve.getPoint(Math.min(1, t)); const T = curve.getTangent(Math.min(1, t));
    const [r, ryS] = rAt(sIdx); const i = Math.min(Math.floor(sIdx), n - 2);
    rings.push({ c, T, rx: r, ry: r * ryS, i0: i, w0: 1 - (sIdx - i), i1: i + 1, v: t * total, t });
  }
  const first = rings[0], last = rings[rings.length - 1];
  const capS: Ring[] = [
    { ...first, c: first.c.clone().addScaledVector(first.T, -first.rx * 0.35), rx: first.rx * 0.72, ry: first.ry * 0.72, i0: 0, w0: 1, i1: 1, v: first.v - first.rx * 0.3, t: 0 },
    { ...first, c: first.c.clone().addScaledVector(first.T, -first.rx * 0.65), rx: 0.0005, ry: 0.0005, i0: 0, w0: 1, i1: 1, v: first.v - first.rx * 0.6, t: 0 },
  ];
  const capE: Ring[] = [
    { ...last, c: last.c.clone().addScaledVector(last.T, last.rx * 0.35), rx: last.rx * 0.72, ry: last.ry * 0.72, i0: n - 2, w0: 0, i1: n - 1, v: last.v + last.rx * 0.3, t: 1 },
    { ...last, c: last.c.clone().addScaledVector(last.T, last.rx * 0.65), rx: 0.0005, ry: 0.0005, i0: n - 2, w0: 0, i1: n - 1, v: last.v + last.rx * 0.6, t: 1 },
  ];
  const all = [capS[1], capS[0], ...rings, capE[0], capE[1]];
  const nv = all.length * (seg + 1);
  const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3), si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
  const tile = s.tileSize ?? 0.5;
  const circ = TAU * Math.max(...s.radii) * 0.9;
  const kU = Math.max(1, Math.round(circ / tile));
  const X = new THREE.Vector3(), B = new THREE.Vector3(), ref = new THREE.Vector3();
  const tmpC = new THREE.Color(1, 1, 1);
  all.forEach((rg, ri) => {
    ref.copy(ref0); if (Math.abs(rg.T.dot(ref)) > 0.92) ref.set(1, 0, 0);
    B.copy(ref).addScaledVector(rg.T, -rg.T.dot(ref)).normalize();
    X.crossVectors(rg.T, B).normalize();
    for (let j = 0; j <= seg; j++) {
      const th = -Math.PI / 2 + (j / seg) * TAU; const cx = Math.cos(th), sy = Math.sin(th);
      const vi = ri * (seg + 1) + j;
      pos[vi * 3] = rg.c.x + cx * rg.rx * X.x + sy * rg.ry * B.x; pos[vi * 3 + 1] = rg.c.y + cx * rg.rx * X.y + sy * rg.ry * B.y; pos[vi * 3 + 2] = rg.c.z + cx * rg.rx * X.z + sy * rg.ry * B.z;
      uv[vi * 2] = (j / seg) * kU; uv[vi * 2 + 1] = rg.v / tile;
      const c = s.color ? s.color(sy, rg.t) : tmpC; col[vi * 3] = c.r; col[vi * 3 + 1] = c.g; col[vi * 3 + 2] = c.b;
      si[vi * 4] = rg.i0; si[vi * 4 + 1] = rg.i1; sw[vi * 4] = rg.w0; sw[vi * 4 + 1] = 1 - rg.w0;
    }
  });
  const idx: number[] = [];
  for (let r = 0; r < all.length - 1; r++) for (let j = 0; j < seg; j++) {
    const a = r * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setIndex(idx); g.computeVertexNormals();
  // average seam normals (belly seam)
  const nm = g.attributes.normal as THREE.BufferAttribute;
  for (let r = 0; r < all.length; r++) { const a = r * (seg + 1), b = a + seg; const nx = nm.getX(a) + nm.getX(b), ny = nm.getY(a) + nm.getY(b), nz = nm.getZ(a) + nm.getZ(b); const l = Math.hypot(nx, ny, nz) || 1; nm.setXYZ(a, nx / l, ny / l, nz / l); nm.setXYZ(b, nx / l, ny / l, nz / l); }
  const bones: THREE.Bone[] = [];
  for (let i = 0; i < n; i++) { const b = new THREE.Bone(); if (i === 0) b.position.copy(P[0]); else b.position.copy(P[i]).sub(P[i - 1]); if (i > 0) bones[i - 1].add(b); bones.push(b); }
  const mesh = new THREE.SkinnedMesh(g, s.mat);
  mesh.add(bones[0]); mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
  return { mesh, bones, bind() { mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones)); } };
}

function deformedHead(len: number, w: number, h: number, taper: number, flatBottom: number, upper = true) {
  const g = new THREE.SphereGeometry(1, 28, 18); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const zt = (z + 1) / 2; // 0 back .. 1 snout
    const k = 1 - taper * Math.pow(zt, 1.3);
    x *= w * k; y *= h * (1 - taper * 0.8 * Math.pow(zt, 1.6));
    if (upper ? y < 0 : y > 0) y *= flatBottom;
    p.setXYZ(i, x, y, z * len);
  }
  g.computeVertexNormals(); return g;
}

/* ===================================================================== shared dinosaur textures */
export interface DinoMaterials { scales: ScaleSet; skin: THREE.MeshStandardMaterial; feather: THREE.MeshStandardMaterial; claw: THREE.MeshStandardMaterial; eye: THREE.MeshStandardMaterial; teeth: THREE.MeshStandardMaterial; pupil: THREE.MeshBasicMaterial; dispose(): void }
export function makeDinoMaterials(texSize: number, cells = 44, seed = 1, featherColor = 0x8a4a2a): DinoMaterials {
  const w: [number, number, number] = [236, 236, 230];
  const scales = makeScaleSet(texSize, { back: w, belly: w, stripe: w, accent: w, cells }, seed);
  const skin = new THREE.MeshStandardMaterial({ map: scales.map, normalMap: scales.normalMap, normalScale: new THREE.Vector2(1.3, 1.3), roughnessMap: scales.roughnessMap, roughness: 1, aoMap: scales.aoMap, aoMapIntensity: 1, vertexColors: true, metalness: 0 });
  const feather = new THREE.MeshStandardMaterial({ color: featherColor, roughness: 0.75, side: THREE.DoubleSide, vertexColors: true });
  const claw = new THREE.MeshStandardMaterial({ color: 0x1d1814, roughness: 0.35 });
  const eye = new THREE.MeshStandardMaterial({ color: 0xe0a21e, roughness: 0.15, emissive: 0x3a2400, emissiveIntensity: 0.4 });
  const teeth = new THREE.MeshStandardMaterial({ color: 0xece4cf, roughness: 0.35 });
  const pupil = new THREE.MeshBasicMaterial({ color: 0x050505 });
  return { scales, skin, feather, claw, eye, teeth, pupil, dispose() { [scales.map, scales.normalMap, scales.roughnessMap, scales.aoMap].forEach((t) => t.dispose()); [skin, feather, claw, eye, teeth, pupil].forEach((m) => m.dispose()); } };
}

function featherGeo(len: number, w: number, c0: number, c1: number) {
  const g = new THREE.PlaneGeometry(w, len, 1, 4); g.translate(0, len / 2, 0);
  const p = g.attributes.position; const col = new Float32Array(p.count * 3); const a = new THREE.Color(c0), b = new THREE.Color(c1), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) / len; p.setX(i, p.getX(i) * Math.sin(Math.PI * (0.15 + t * 0.85)) * (1 - t * 0.5)); p.setZ(i, p.getZ(i) + t * t * len * 0.25); c.copy(a).lerp(b, t); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}

/* ===================================================================== base class */
export type DinoAction = 'roar' | 'sniff' | 'curious' | 'happy' | 'charge' | 'warn' | 'graze' | 'nuzzle';

export abstract class Dino {
  readonly root = new THREE.Group();
  radius = 0.5;
  speed = 0; protected speedT = 0; protected turn = 0;
  protected look: (() => THREE.Vector3) | null = null;
  protected action: { name: DinoAction; t: number; dur: number } | null = null;
  onStep: ((side: 0 | 1, world: THREE.Vector3) => void) | null = null;
  onAction: ((a: DinoAction) => void) | null = null;
  abstract readonly kind: string;
  setMotion(speed: number, turn = 0) { this.speedT = speed; this.turn = turn; }
  lookAt(f: THREE.Vector3 | (() => THREE.Vector3) | null) { this.look = f ? (typeof f === 'function' ? f : () => f) : null; }
  play(name: DinoAction, dur = 1.6) { this.action = { name, t: 0, dur }; this.onAction?.(name); }
  get acting() { return this.action !== null; }
  get actionName() { return this.action?.name ?? null; }
  abstract update(dt: number, t: number): void;
  abstract dispose(): void;
}

/* ===================================================================== VELOCIRAPTOR */
const LEG = { L1: 0.3, L2: 0.32, M: 0.27, f0: Math.PI / 4, g0: -Math.PI / 6, m0: (35 * Math.PI) / 180 };
const LEG_PTS = [[0, 0, 0], [0, -0.106, 0.106], [0, -0.212, 0.212], [0, -0.489, 0.052], [0, -0.71, 0.207]];
const LEG_BIND = [LEG.f0, LEG.f0, LEG.g0, LEG.m0, 0];

export class Velociraptor extends Dino {
  readonly kind = 'velociraptor';
  readonly pelvis = new THREE.Group();
  private upper = new THREE.Group();
  private torso: Chain; private tail: Chain; private neck: Chain; private armsC: Chain[] = [];
  private legs: Chain[] = [];
  private head = new THREE.Group(); private jaw = new THREE.Group();
  private lids: THREE.Group[] = []; private irises: THREE.Group[] = [];
  private feathersTail: THREE.Object3D[] = [];
  private mats: DinoMaterials; private ownsMats: boolean;
  private phase = 0; private wb = 0; private rb = 0; private turnS = 0;
  private hy = 0; private hp = 0; private hr = 0; private blinkT = 2; private blink = -1; private jawO = 0;
  private footPos: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  private stepCount: [number, number] = [0, 0];
  private crouch = 0; private pitchCur = 0;
  private baseH = 0.745;
  private geos: THREE.BufferGeometry[] = [];

  constructor(texSize: number, mats?: DinoMaterials) {
    super();
    this.mats = mats ?? makeDinoMaterials(texSize, 60, 3);
    this.ownsMats = !mats;
    this.radius = 0.55;
    const M = this.mats;
    const back = new THREE.Color(0x7b4f31), belly = new THREE.Color(0xd9c9a4), stripe = new THREE.Color(0x2a1c13);
    const c = new THREE.Color();
    const bodyColor = (top: number, t: number) => {
      const tp = smoothstep(-0.25, 0.5, top);
      c.copy(belly).lerp(back, tp);
      const band = smoothstep(0.35, 0.9, Math.sin(t * TAU * 5.5 + 0.8)) * tp * 0.7;
      c.lerp(stripe, band * 0.75);
      c.multiplyScalar(0.92 + 0.12 * Math.sin(t * 40 + top * 6));
      return c;
    };
    const tailColor = (top: number, t: number) => { const cc = bodyColor(top, t * 2.2); const k = smoothstep(0.1, 0.8, t); cc.lerp(stripe, k * 0.35 * smoothstep(-0.2, 0.6, top)); return cc; };
    this.root.add(this.pelvis); this.pelvis.add(this.upper);
    // torso (4 bones)
    this.torso = makeChain({ pts: [[0, 0, -0.2], [0, 0.0, 0.05], [0, 0.03, 0.32], [0, 0.07, 0.6]], radii: [0.125, 0.165, 0.17, 0.12], ry: [1.1, 1.18, 1.2, 1.1], mat: M.skin, color: bodyColor, sub: 5, tileSize: 0.5 });
    this.upper.add(this.torso.mesh);
    // tail
    this.tail = makeChain({ pts: [[0, 0.02, -0.18], [0, 0.04, -0.36], [0, 0.05, -0.56], [0, 0.05, -0.76], [0, 0.04, -0.95], [0, 0.03, -1.12], [0, 0.02, -1.28], [0, 0.0, -1.42]], radii: [0.115, 0.1, 0.082, 0.066, 0.051, 0.038, 0.026, 0.013], ry: [1.05, 1, 0.95, 0.9, 0.9, 0.85, 0.85, 0.8], mat: M.skin, color: tailColor, sub: 4, seg: 10, tileSize: 0.4 });
    this.upper.add(this.tail.mesh);
    // neck (S-curve) attached to chest bone
    this.neck = makeChain({ pts: [[0, 0, 0], [0, 0.08, 0.07], [0, 0.17, 0.11], [0, 0.26, 0.18], [0, 0.31, 0.27]], radii: [0.105, 0.083, 0.068, 0.059, 0.054], ry: [1.1, 1, 1, 1, 1], mat: M.skin, color: bodyColor, sub: 5, tileSize: 0.35 });
    this.torso.bones[3].add(this.neck.mesh); this.neck.mesh.position.set(0, 0.0, -0.02);
    // head
    this.neck.bones[4].add(this.head); this.head.position.set(0, 0.0, 0.03); this.head.scale.setScalar(1.22);
    const headMat = M.skin;
    const hc = new THREE.Color(0x8a5a38); const hcv = new THREE.Color(0xd9c9a4);
    const colorize = (g: THREE.BufferGeometry, fn: (y: number) => THREE.Color) => { const p = g.attributes.position; const cols = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const cc = fn(p.getY(i)); cols[i * 3] = cc.r; cols[i * 3 + 1] = cc.g; cols[i * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); };
    const upG = deformedHead(0.15, 0.052, 0.056, 0.55, 0.45, true); colorize(upG, (y) => new THREE.Color().copy(hc).lerp(hcv, smoothstep(0.0, -0.04, y)));
    const uvs = upG.attributes.uv; for (let i = 0; i < uvs.count; i++) uvs.setXY(i, uvs.getX(i) * 1, uvs.getY(i) * 1);
    const upper = new THREE.Mesh(upG, headMat); upper.position.set(0, 0.012, 0.085); upper.castShadow = true; this.head.add(upper); this.geos.push(upG);
    this.head.add(this.jaw); this.jaw.position.set(0, -0.014, 0.0);
    const loG = deformedHead(0.125, 0.036, 0.026, 0.5, 0.5, false); colorize(loG, () => new THREE.Color().copy(hcv).multiplyScalar(0.95));
    const lower = new THREE.Mesh(loG, headMat); lower.position.set(0, -0.02, 0.075); lower.castShadow = true; this.jaw.add(lower); this.geos.push(loG);
    // teeth
    const tG: THREE.BufferGeometry[] = []; const toothG = new THREE.ConeGeometry(0.0042, 0.017, 5); const tmp = new THREE.Matrix4();
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const g = toothG.clone(); g.rotateX(Math.PI); tmp.makeTranslation(s * (0.027 - i * 0.0012), 0.0, 0.065 + i * 0.0165 + 0.0); g.applyMatrix4(tmp); tG.push(g); }
    const upTeeth = new THREE.Mesh(mergeSimple(tG), M.teeth); upTeeth.position.set(0, -0.012, 0.0); this.head.add(upTeeth);
    const tL: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) { const g = toothG.clone(); g.scale(0.9, 0.9, 0.9); tmp.makeTranslation(s * (0.02 - i * 0.0008), 0.0, 0.05 + i * 0.0155); g.applyMatrix4(tmp); tL.push(g); }
    const loTeeth = new THREE.Mesh(mergeSimple(tL), M.teeth); loTeeth.position.set(0, -0.003, 0.0); this.jaw.add(loTeeth);
    // eyes
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0175, 14, 10), M.eye); eye.position.set(s * 0.046, 0.034, 0.05); this.head.add(eye);
      const ir = new THREE.Group(); ir.position.copy(eye.position); this.head.add(ir);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), M.pupil); pupil.scale.set(0.0022, 0.012, 0.004); pupil.position.set(0, 0, 0.0165); ir.add(pupil); this.irises.push(ir);
      const lid = new THREE.Group(); lid.position.copy(eye.position); const lm = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6, 0, TAU, 0, Math.PI / 2), M.skin); lm.scale.setScalar(0.0185); (lm.material as THREE.MeshStandardMaterial); lid.add(lm); this.head.add(lid); this.lids.push(lid);
      const ridge = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), M.skin); ridge.scale.set(0.02, 0.009, 0.03); ridge.position.set(s * 0.045, 0.058, 0.052); ridge.rotation.z = -s * 0.2; this.head.add(ridge);
      const nost = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 6, 6), M.pupil); nost.position.set(s * 0.011, 0.028, 0.232); this.head.add(nost);
    }
    // crest feathers on head & dorsal neck / tail
    const fG = featherGeo(0.11, 0.028, 0x5a3320, 0xc78a46); this.geos.push(fG);
    const fG2 = featherGeo(0.2, 0.04, 0x4a2a1a, 0xd29a58); this.geos.push(fG2);
    const rng = mulberry32(9);
    const addF = (parent: THREE.Object3D, geo: THREE.BufferGeometry, x: number, y: number, z: number, pitch: number, yaw: number, roll = 0) => {
      const f = new THREE.Mesh(geo, M.feather); f.position.set(x, y, z); f.rotation.order = 'YXZ'; f.rotation.set(pitch, yaw, roll); f.castShadow = true; parent.add(f); return f;
    };
    for (let i = 0; i < 5; i++) addF(this.head, fG, (i - 2) * 0.012, 0.055, 0.0 + i * 0.002, -1.2 - rng() * 0.2, (i - 2) * 0.12);
    for (let i = 1; i < 4; i++) for (const s of [-1, 1]) addF(this.neck.bones[i], fG, s * 0.014, 0.04, 0.0, -1.15 - rng() * 0.25, s * (0.2 + rng() * 0.25));
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) this.feathersTail.push(addF(this.tail.bones[i], fG2, s * 0.02, 0.06, 0, -1.25 - i * 0.04, s * (0.25 + i * 0.12), 0));
    for (let i = 1; i < 4; i++) for (const s of [-1, 1]) addF(this.torso.bones[i], fG, s * 0.07, 0.15, 0, -1.0 - rng() * 0.4, s * 0.5);
    // small arms
    for (const s of [-1, 1]) {
      const arm = makeChain({ pts: [[0, 0, 0], [0, -0.09, 0.05], [0, -0.115, 0.15], [0, -0.14, 0.2]], radii: [0.032, 0.022, 0.017, 0.014], mat: M.skin, color: bodyColor, sub: 3, seg: 8, tileSize: 0.3 });
      this.torso.bones[3].add(arm.mesh); arm.mesh.position.set(s * 0.1, -0.05, -0.1); this.armsC.push(arm);
      const claws = new THREE.Group(); arm.bones[3].add(claws);
      for (let k = -1; k <= 1; k++) { const cl = new THREE.Mesh(new THREE.ConeGeometry(0.005, 0.045, 5), M.claw); cl.position.set(k * 0.011, -0.02, 0.016); cl.rotation.x = 0.9; claws.add(cl); }
      for (let k = 0; k < 4; k++) addF(arm.bones[Math.min(3, k)], fG, s * 0.01, 0.005, 0.0, -0.4 - k * 0.1, s * (1.1 + k * 0.1), 0);
    }
    // legs
    for (const s of [-1, 1]) {
      const leg = makeChain({ pts: LEG_PTS, radii: [0.07, 0.088, 0.054, 0.029, 0.027], ry: [1.1, 1.05, 1, 1, 1], mat: M.skin, color: (top, t) => { const cc = bodyColor(top * 0.6 + 0.3, t); return cc.multiplyScalar(0.95); }, sub: 5, seg: 10, topDir: new THREE.Vector3(s, 0, 0), tileSize: 0.35 });
      this.pelvis.add(leg.mesh); leg.mesh.position.set(s * 0.115, 0, 0); this.legs.push(leg);
      const toes = leg.bones[4];
      const toeMat = M.skin;
      [-0.38, 0, 0.38].forEach((yaw, k) => {
        const len = k === 1 ? 0.115 : 0.095;
        const tg = new THREE.CylinderGeometry(0.014, 0.02, len, 6); tg.rotateX(Math.PI / 2); tg.translate(0, 0, len / 2); this.geos.push(tg);
        const tm = new THREE.Mesh(tg, toeMat); tm.rotation.y = yaw; tm.position.y = -0.012; tm.castShadow = true;
        const cg = new THREE.ConeGeometry(0.0085, 0.04, 6); cg.rotateX(Math.PI / 2); cg.translate(0, 0, len + 0.012); this.geos.push(cg);
        const cm = new THREE.Mesh(cg, M.claw); tm.add(cm); toes.add(tm);
        // vertex colour for toe (skin has vertexColors: set attribute)
        for (const g of [tg]) { const n = g.attributes.position.count; const cols = new Float32Array(n * 3).fill(0.4); g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); }
        { const g = cg; const n = g.attributes.position.count; g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); }
      });
      // sickle claw on inner toe, held up
      const sg = new THREE.ConeGeometry(0.014, 0.1, 7); sg.translate(0, 0.05, 0); this.geos.push(sg);
      const sc = new THREE.Mesh(sg, M.claw); sc.position.set(-s * 0.03, 0.0, 0.045); sc.rotation.x = 2.2; sc.rotation.z = -s * 0.2; toes.add(sc);
      for (const g of [sg]) { const n = g.attributes.position.count; g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); }
    }
    // finalize skinning
    this.root.updateMatrixWorld(true);
    [this.torso, this.tail, this.neck, ...this.armsC, ...this.legs].forEach((ch) => ch.bind());
    this.pelvis.position.y = this.baseH;
    this.snapPose();
  }

  private snapPose() { this.update(0.016, 0); }

  override update(dt: number, t: number) {
    dt = Math.min(dt, 0.05);
    this.speed = damp(this.speed, this.speedT, this.speedT > this.speed ? 5 : 8, dt);
    if (this.speedT === 0 && this.speed < 0.02) this.speed = 0;
    this.wb = smoothstep(0.05, 0.6, this.speed); this.rb = smoothstep(2.5, 5.5, this.speed);
    this.turnS = damp(this.turnS, this.turn, 6, dt);
    const D = lerp(0.82, 1.7, this.rb);
    this.phase += (this.speed * dt) / D;
    const wb = this.wb, rb = this.rb;
    // action envelope
    let aw = 0, an: DinoAction | null = null, ak = 0;
    if (this.action) { this.action.t += dt; ak = this.action.t / this.action.dur; an = this.action.name; aw = smoothstep(0, 0.15, ak) * (1 - smoothstep(0.8, 1, ak)); if (ak >= 1) this.action = null; }
    const is = (n: DinoAction) => (an === n ? aw : 0);
    const charge = is('charge'), roar = is('roar'), sniff = is('sniff'), curious = is('curious'), happy = is('happy'), warn = is('warn'), nuzzle = is('nuzzle');

    // legs: IK
    const stanceF = lerp(0.62, 0.4, rb); const A = (stanceF * D) / 2; const lift = lerp(0.09, 0.2, rb);
    const bobAmp = lerp(0.012, 0.04, rb) * wb;
    const bob = Math.cos(TAU * 2 * (this.phase % 1 - 0.3)) * bobAmp;
    this.crouch = damp(this.crouch, charge * 0.06 + roar * 0.03 + nuzzle * 0.08, 6, dt);
    const H = this.baseH + bob - wb * 0.012 - this.crouch;
    this.pelvis.position.y = H;
    const br = Math.sin(t * 1.9) * 0.5 + 0.5;
    for (let i = 0; i < 2; i++) {
      const u = (((this.phase + i * 0.5) % 1) + 1) % 1;
      let z: number, lf = 0, toe = 0, mAdd = 0;
      if (u < stanceF) { z = A - (2 * A * u) / stanceF; toe = 0.4 * smoothstep(0.82, 1, u / stanceF); }
      else { const s = (u - stanceF) / (1 - stanceF); z = -A + 2 * A * smoothstep(0, 1, s); lf = Math.sin(Math.PI * s) * lift; mAdd = Math.sin(Math.PI * s) * 0.55; toe = Math.sin(Math.PI * s) * 0.5; }
      const footZ = lerp(0.2, 0.2 + z, wb); const footLift = lf * wb;
      const dz = footZ - LEG.M * Math.sin(LEG.m0 + mAdd * wb);
      const dy = H - 0.025 - footLift - LEG.M * Math.cos(LEG.m0 + mAdd * wb);
      const d = clamp(Math.hypot(dz, dy), 0.12, LEG.L1 + LEG.L2 - 0.003);
      const f0 = Math.atan2(dz, dy);
      const a = Math.acos(clamp((LEG.L1 * LEG.L1 + d * d - LEG.L2 * LEG.L2) / (2 * LEG.L1 * d), -1, 1));
      const f = f0 + a;
      const k = Math.PI - Math.acos(clamp((LEG.L1 * LEG.L1 + LEG.L2 * LEG.L2 - d * d) / (2 * LEG.L1 * LEG.L2), -1, 1));
      const P = [f, f, f - k, LEG.m0 + mAdd * wb, toe * wb];
      const bones = this.legs[i].bones; let prevP = 0, prevB = 0;
      for (let b = 0; b < 5; b++) { bones[b].rotation.x = -((P[b] - prevP) - (LEG_BIND[b] - prevB)); prevP = P[b]; prevB = LEG_BIND[b]; }
      const cnt = Math.floor(this.phase + i * 0.5);
      if (wb > 0.3 && cnt !== this.stepCount[i]) { this.stepCount[i] = cnt; this.legs[i].mesh.getWorldPosition(this.footPos[i]); this.onStep?.(i as 0 | 1, this.footPos[i]); }
      else if (wb <= 0.3) this.stepCount[i] = cnt;
    }

    // body pose: pitch / roll / sway
    const pitchT = 0.1 * wb + 0.28 * rb + charge * 0.22 + nuzzle * 0.12 - roar * 0.12;
    this.pitchCur = damp(this.pitchCur, pitchT, 6, dt);
    this.upper.rotation.x = this.pitchCur; // forward lean (positive x = nose down)
    this.upper.rotation.z = -this.turnS * 0.08;
    this.upper.position.y = br * 0.004;
    // spine flex
    this.torso.bones.forEach((b, i) => { b.rotation.y = Math.sin(this.phase * TAU - i * 0.7) * 0.035 * wb; b.rotation.x = 0; b.scale.y = 1 + br * 0.012; });
    // tail: counterbalance + sway
    const tailUp = -(0.02 + 0.07 * wb + 0.08 * rb + charge * 0.1 + roar * 0.05);
    const wag = 0.07 + happy * 0.22 + warn * 0.12;
    this.tail.bones.forEach((b, i) => {
      const w = Math.sin(t * (1.4 + happy * 5 + wb * 2) - i * 0.55 + this.phase * TAU * 0.5);
      b.rotation.y = w * (wag * (0.5 + i * 0.12) + wb * 0.05) - this.turnS * 0.06 * (1 + i * 0.1) + (charge ? 0 : 0);
      b.rotation.x = i === 0 ? tailUp : tailUp * 0.5 + Math.sin(t * 0.9 - i * 0.4) * 0.012 + (charge ? 0 : 0);
    });
    // neck / head targeting
    let ty = 0, tp = 0;
    if (this.look) {
      const tgt = this.look();
      const hl = this.root.worldToLocal(this.head.getWorldPosition(tmpV3));
      this.root.worldToLocal(tmpV2.copy(tgt)); tmpV2.sub(hl);
      const rawY = Math.atan2(tmpV2.x, tmpV2.z);
      ty = clamp(rawY, -1.1, 1.1); tp = clamp(Math.atan2(tmpV2.y, Math.hypot(tmpV2.x, tmpV2.z)), -0.5, 0.6);
      if (Math.abs(rawY) > 2.2) { ty = 0; tp = 0; }
    }
    const idleY = Math.sin(t * 0.43) * 0.14 + Math.sin(t * 1.1) * 0.05, idleP = Math.sin(t * 0.61) * 0.05;
    const tgtY = ty + idleY * (this.look ? 0.3 : 1) + Math.sin(t * 7) * 0.05 * happy + curious * Math.sin(t * 2) * 0.1;
    const tgtP = tp + idleP + roar * 0.55 - sniff * (0.55 + Math.sin(t * 9) * 0.1) - charge * 0.3 - nuzzle * 0.4 + warn * 0.1;
    this.hy = dampAngle(this.hy, tgtY, 5, dt); this.hp = damp(this.hp, tgtP, 6, dt); this.hr = damp(this.hr, curious * 0.4 + sniff * Math.sin(t * 5) * 0.06, 6, dt);
    const nb = this.neck.bones;
    nb.forEach((b, i) => {
      const w = 0.2 + i * 0.1;
      b.rotation.set(-(this.hp) * w * 0.9 + (i === 0 ? 0.0 : 0), this.hy * w, this.hr * w);
    });
    this.head.rotation.set(-this.hp * 0.45 + 0.05, this.hy * 0.25, this.hr * 0.5);
    // jaw
    const jawT = roar * (0.55 + Math.sin(t * 22) * 0.12) + is('warn') * 0.35 + charge * 0.12 + happy * 0.1 * (Math.sin(t * 14) > 0.5 ? 1 : 0) + (Math.sin(t * 0.7) > 0.96 ? 0.1 : 0.0);
    this.jawO = damp(this.jawO, jawT, 14, dt); this.jaw.rotation.x = this.jawO * 0.9;
    // arms
    this.armsC.forEach((a, i) => { const s = i === 0 ? 1 : -1; a.bones[0].rotation.set(-0.55 - charge * 0.5 + Math.sin(t * 1.2 + i) * 0.04, 0, s * 0.12); a.bones[1].rotation.x = -0.8 + wb * Math.sin(this.phase * TAU + i * Math.PI) * 0.1; a.bones[2].rotation.x = -0.3; });
    // blink + eye look
    this.blinkT -= dt; if (this.blinkT <= 0 && this.blink < 0) { this.blink = 0; this.blinkT = 2 + Math.random() * 4; }
    let bl = 0; if (this.blink >= 0) { this.blink += dt / 0.2; bl = Math.sin(clamp(this.blink, 0, 1) * Math.PI); if (this.blink >= 1) this.blink = -1; }
    const wide = curious * 0.15 + roar * 0.1;
    this.lids.forEach((l) => { l.rotation.x = lerp(-0.62 - wide, 0.6, bl); });
    this.irises.forEach((ir) => ir.rotation.set(-tp * 0.4, ty * 0.4, 0));
    // ruffle feathers
    this.feathersTail.forEach((f, i) => { f.rotation.x = -1.25 - (i >> 1) * 0.04 + Math.sin(t * 2.2 + i) * 0.03 - wb * 0.15; });
  }

  override dispose() {
    this.geos.forEach((g) => g.dispose());
    this.root.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
    if (this.ownsMats) this.mats.dispose();
  }
}
const tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();

function mergeSimple(gs: THREE.BufferGeometry[]) {
  let nv = 0, ni = 0; gs.forEach((g) => { nv += g.attributes.position.count; ni += g.index ? g.index.count : 0; });
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx: number[] = []; let o = 0;
  gs.forEach((g) => {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.set([p.getX(i), p.getY(i), p.getZ(i)], (o + i) * 3); nor.set([n.getX(i), n.getY(i), n.getZ(i)], (o + i) * 3); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + o);
    o += p.count;
  });
  void ni;
  const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); m.setIndex(idx);
  return m;
}

/* ===================================================================== HERBIVORES */
export type HerbKind = 'triceratops' | 'parasaur' | 'sauropod';
interface HerbSpec {
  len: number; r: number; leg: number; legR: number; neck: number[][]; neckR: number[]; tail: number[][]; tailR: number[];
  back: number; belly: number; stripe: number; head: 'trike' | 'duck' | 'sauro'; radius: number; speed: number;
}
const HERB: Record<HerbKind, HerbSpec> = {
  triceratops: { len: 2.6, r: 0.62, leg: 0.95, legR: 0.19, neck: [[0, 0, 0], [0, 0.14, 0.38], [0, 0.26, 0.82]], neckR: [0.5, 0.42, 0.34], tail: [[0, 0, 0], [0, -0.05, -0.5], [0, -0.1, -1.0], [0, -0.14, -1.45]], tailR: [0.38, 0.26, 0.15, 0.05], back: 0x6a6a4a, belly: 0xb7a98a, stripe: 0x3a3a28, head: 'trike', radius: 1.5, speed: 1.0 },
  parasaur: { len: 2.1, r: 0.46, leg: 1.1, legR: 0.14, neck: [[0, 0, 0], [0, 0.22, 0.2], [0, 0.55, 0.35], [0, 0.85, 0.5], [0, 1.05, 0.78]], neckR: [0.26, 0.18, 0.13, 0.11, 0.1], tail: [[0, 0, 0], [0, 0.0, -0.55], [0, -0.05, -1.1], [0, -0.1, -1.7], [0, -0.14, -2.2]], tailR: [0.3, 0.22, 0.14, 0.07, 0.025], back: 0x4f6a63, belly: 0xd0c8a8, stripe: 0x9a4a28, head: 'duck', radius: 1.1, speed: 1.4 },
  sauropod: { len: 4.8, r: 1.05, leg: 2.2, legR: 0.4, neck: [[0, 0, 0], [0, 0.5, 0.6], [0, 1.3, 1.0], [0, 2.2, 1.3], [0, 3.1, 1.6], [0, 3.8, 2.0], [0, 4.2, 2.5], [0, 4.3, 3.0]], neckR: [0.62, 0.5, 0.38, 0.3, 0.24, 0.19, 0.15, 0.12], tail: [[0, 0, 0], [0, 0, -1.2], [0, -0.1, -2.4], [0, -0.3, -3.6], [0, -0.5, -4.8], [0, -0.6, -5.8]], tailR: [0.7, 0.5, 0.36, 0.22, 0.1, 0.03], back: 0x6f7a62, belly: 0xb8b399, stripe: 0x4a5040, head: 'sauro', radius: 2.4, speed: 0.8 },
};

export class Herbivore extends Dino {
  readonly kind: HerbKind;
  private spec: HerbSpec;
  private torso: Chain; private tail: Chain; private neck: Chain;
  private legsU: THREE.Group[] = []; private legsL: THREE.Group[] = [];
  private head = new THREE.Group();
  private phase = 0; private wb = 0; private hp = 0; private hy = 0;
  private geos: THREE.BufferGeometry[] = [];
  private mats: DinoMaterials;
  private bodyY: number;
  scale = 1;
  constructor(kind: HerbKind, mats: DinoMaterials, scale = 1) {
    super();
    this.kind = kind; this.spec = HERB[kind]; this.mats = mats; this.scale = scale; this.radius = this.spec.radius * scale;
    const S = this.spec; const M = mats;
    const back = new THREE.Color(S.back), belly = new THREE.Color(S.belly), stripe = new THREE.Color(S.stripe); const c = new THREE.Color();
    const col = (top: number, t: number) => { c.copy(belly).lerp(back, smoothstep(-0.3, 0.4, top)); c.lerp(stripe, smoothstep(0.4, 0.9, Math.sin(t * TAU * 6)) * smoothstep(0, 0.6, top) * 0.5); return c; };
    this.bodyY = S.leg + S.r * 0.75;
    const body = new THREE.Group(); body.position.y = this.bodyY; this.root.add(body); this.bodyG = body;
    const h = S.len / 2;
    this.torso = makeChain({ pts: [[0, 0, -h], [0, 0, -h * 0.35], [0, 0.03 * S.r, h * 0.35], [0, 0.05 * S.r, h]], radii: [S.r * 0.8, S.r, S.r, S.r * 0.85], ry: [1.05, 1.1, 1.1, 1.05], mat: M.skin, color: col, tileSize: 0.9, sub: 4, seg: 14 });
    body.add(this.torso.mesh);
    this.tail = makeChain({ pts: S.tail.map((p) => [p[0], p[1], p[2] - h + 0.1]), radii: S.tailR, mat: M.skin, color: col, tileSize: 0.9, sub: 4, seg: 10 });
    body.add(this.tail.mesh);
    this.neck = makeChain({ pts: S.neck, radii: S.neckR, mat: M.skin, color: col, tileSize: 0.9, sub: 4, seg: 10 });
    this.torso.bones[3].add(this.neck.mesh); this.neck.mesh.position.set(0, 0.0, -0.05);
    this.neck.bones[S.neck.length - 1].add(this.head);
    this.buildHead(S);
    // legs
    const legPos: Array<[number, number]> = [[1, 0.3], [-1, 0.3], [1, -0.32], [-1, -0.32]];
    const legMat = M.skin;
    for (const [sx, zf] of legPos) {
      const hip = new THREE.Group(); hip.position.set(sx * S.r * 0.72, -S.r * 0.35, zf * S.len); body.add(hip);
      const up = lathe(S.leg * 0.52, S.legR * 1.25, S.legR * 0.9, legMat, back, belly); this.geos.push(up.geometry);
      hip.add(up); this.legsU.push(hip);
      const knee = new THREE.Group(); knee.position.y = -S.leg * 0.5; hip.add(knee); this.legsL.push(knee);
      const lo = lathe(S.leg * 0.55, S.legR * 0.9, S.legR * 0.78, legMat, back, belly); this.geos.push(lo.geometry); knee.add(lo);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(S.legR * 1.2, S.legR * 1.35, S.legR * 0.6, 10), legMat); this.geos.push(foot.geometry);
      const fc = foot.geometry.attributes.position.count; foot.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(fc * 3).fill(0.5), 3));
      foot.position.y = -S.leg * 0.55 - S.legR * 0.1; foot.castShadow = true; knee.add(foot);
    }
    this.root.updateMatrixWorld(true);
    [this.torso, this.tail, this.neck].forEach((ch) => ch.bind());
    this.root.scale.setScalar(scale);
  }
  private bodyG: THREE.Group;

  private buildHead(S: HerbSpec) {
    const M = this.mats; const h = this.head;
    const colorize = (g: THREE.BufferGeometry, v: number) => { const n = g.attributes.position.count; g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(v), 3)); };
    const solid = (g: THREE.BufferGeometry, mat: THREE.Material) => { const m = new THREE.Mesh(g, mat); m.castShadow = true; this.geos.push(g); return m; };
    const bone = new THREE.MeshStandardMaterial({ color: 0xe0d6bc, roughness: 0.5, vertexColors: true });
    if (S.head === 'trike') {
      const g = deformedHead(0.42, 0.23, 0.235, 0.5, 0.6); colorize(g, 0.75); const sk = solid(g, M.skin); sk.position.set(0, -0.01, 0.24); h.add(sk);
      const beakG = new THREE.ConeGeometry(0.1, 0.22, 8); beakG.rotateX(Math.PI / 2); colorize(beakG, 0.9); const beak = solid(beakG, bone); beak.position.set(0, -0.07, 0.74); beak.scale.set(1, 0.9, 1); h.add(beak);
      const fr = new THREE.SphereGeometry(1, 20, 12); colorize(fr, 0.7); const frill = solid(fr, M.skin); frill.scale.set(0.52, 0.46, 0.05); frill.position.set(0, 0.3, -0.1); frill.rotation.x = -0.62; h.add(frill);
      // scalloped spike ring around the frill rim (frill-local transform applied manually)
      const frC = new THREE.Vector3(0, 0.3, -0.1), frR = new THREE.Euler(-0.62, 0, 0), out = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
      for (let i = 0; i < 13; i++) {
        const a = -0.18 * Math.PI + (i / 12) * 1.36 * Math.PI;
        out.set(Math.cos(a) * 0.52, Math.sin(a) * 0.46, 0).applyEuler(frR);
        const cg = new THREE.ConeGeometry(0.04, 0.12, 5); colorize(cg, 0.9); const cn = solid(cg, bone);
        cn.position.copy(frC).add(out);
        q.setFromUnitVectors(up, out.clone().normalize()); cn.quaternion.copy(q);
        h.add(cn);
      }
      for (const s of [-1, 1]) { const hg = new THREE.ConeGeometry(0.06, 0.66, 8); hg.translate(0, 0.33, 0); colorize(hg, 0.95); const hn = solid(hg, bone); hn.position.set(s * 0.155, 0.2, 0.3); hn.rotation.set(1.05, 0, -s * 0.14); h.add(hn); }
      const ng = new THREE.ConeGeometry(0.055, 0.22, 8); ng.translate(0, 0.11, 0); colorize(ng, 0.95); const nh = solid(ng, bone); nh.position.set(0, 0.1, 0.62); nh.rotation.x = 0.85; h.add(nh);
    } else if (S.head === 'duck') {
      const g = deformedHead(0.36, 0.155, 0.15, 0.45, 0.62); colorize(g, 0.8); const sk = solid(g, M.skin); sk.position.set(0, 0, 0.2); h.add(sk);
      const bg = new THREE.BoxGeometry(0.19, 0.05, 0.22); colorize(bg, 0.85); const bill = solid(bg, M.skin); bill.position.set(0, -0.025, 0.56); h.add(bill);
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.1, 0.12), new THREE.Vector3(0, 0.26, -0.14), new THREE.Vector3(0, 0.38, -0.5), new THREE.Vector3(0, 0.32, -0.82)]);
      const tg = new THREE.TubeGeometry(curve, 16, 0.05, 8); colorize(tg, 0.9); const crest = solid(tg, new THREE.MeshStandardMaterial({ color: 0xb85a30, roughness: 0.55, vertexColors: true })); h.add(crest);
    } else {
      const g = deformedHead(0.26, 0.09, 0.09, 0.5, 0.6); colorize(g, 0.8); const sk = solid(g, M.skin); sk.position.set(0, 0, 0.16); h.add(sk);
    }
    const eyeP = S.head === 'trike' ? [0.19, 0.075, 0.3] : S.head === 'duck' ? [0.115, 0.075, 0.28] : [0.075, 0.05, 0.17];
    for (const s of [-1, 1]) { const eg = new THREE.SphereGeometry(S.head === 'sauro' ? 0.03 : 0.032, 10, 8); const em = solid(eg, new THREE.MeshStandardMaterial({ color: 0x2a1c10, roughness: 0.2 })); em.position.set(s * eyeP[0], eyeP[1], eyeP[2]); h.add(em); }
  }

  override update(dt: number, t: number) {
    dt = Math.min(dt, 0.05);
    const S = this.spec;
    this.speed = damp(this.speed, this.speedT, 3, dt);
    if (this.speedT === 0 && this.speed < 0.02) this.speed = 0;
    this.wb = smoothstep(0.05, 0.4, this.speed);
    const D = S.leg * 1.5;
    this.phase += (this.speed * dt) / D;
    let aw = 0, an: DinoAction | null = null;
    if (this.action) { this.action.t += dt; const k = this.action.t / this.action.dur; an = this.action.name; aw = smoothstep(0, 0.15, k) * (1 - smoothstep(0.8, 1, k)); if (k >= 1) this.action = null; }
    const graze = an === 'graze' ? aw : 0, warn = an === 'warn' ? aw : 0, roar = an === 'roar' ? aw : 0;
    const offs = [0, 0.5, 0.5, 0];
    const amp = 0.4 * this.wb;
    for (let i = 0; i < 4; i++) {
      const s = Math.sin(TAU * (this.phase + offs[i]));
      const cs = Math.cos(TAU * (this.phase + offs[i]));
      this.legsU[i].rotation.x = s * amp + warn * (i < 2 ? (Math.sin(t * 8) > 0 ? -0.4 : 0) : 0) * (i === 0 ? 1 : 0);
      this.legsL[i].rotation.x = Math.max(0, cs) * amp * 1.5 * (1) + (i >= 2 ? -Math.max(0, -cs) * 0.0 : 0);
      if (this.wb > 0.3 && i === 0) { const c = Math.floor(this.phase); if (c !== this.stepC) { this.stepC = c; this.onStep?.(0, this.root.position); } }
    }
    const br = Math.sin(t * 1.1) * 0.5 + 0.5;
    this.bodyG.position.y = this.bodyY + Math.abs(Math.sin(TAU * this.phase)) * 0.03 * this.wb * S.r + br * 0.004;
    this.bodyG.rotation.z = Math.sin(TAU * this.phase) * 0.02 * this.wb;
    this.torso.bones.forEach((b, i) => { b.rotation.y = Math.sin(TAU * this.phase - i) * 0.03 * this.wb; });
    this.tail.bones.forEach((b, i) => { b.rotation.y = Math.sin(t * 0.8 - i * 0.6 + this.phase * TAU * 0.5) * (0.06 + 0.05 * this.wb); });
    // neck/head
    let ty = 0;
    if (this.look) { const tg = this.look(); const hl = this.root.worldToLocal(this.head.getWorldPosition(tmpV3)); this.root.worldToLocal(tmpV2.copy(tg)); tmpV2.sub(hl); ty = clamp(Math.atan2(tmpV2.x, tmpV2.z), -0.9, 0.9); }
    const hpT = graze * (this.kind === 'sauropod' ? 0.9 : 0.8) + Math.sin(t * 0.5) * 0.05 - roar * 0.3 + warn * 0.25 + (graze ? Math.sin(t * 3) * 0.04 : 0);
    this.hp = damp(this.hp, hpT, 4, dt); this.hy = damp(this.hy, ty + Math.sin(t * 0.3) * 0.12, 3, dt);
    const nb = this.neck.bones; const n = nb.length;
    nb.forEach((b) => { b.rotation.set(this.hp / n * 1.6, this.hy / n * 1.3, 0); });
    this.head.rotation.set(this.hp * 0.2 + (this.kind === 'sauropod' ? 0.2 : 0), 0, 0);
  }
  private stepC = 0;
  override dispose() {
    this.geos.forEach((g) => g.dispose());
    this.root.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
  }
}

function lathe(len: number, r0: number, r1: number, mat: THREE.Material, back: THREE.Color, belly: THREE.Color) {
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, 0.002)];
  for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(new THREE.Vector2(lerp(r0, r1, t) * (1 + 0.1 * Math.sin(Math.PI * t)), -len * t)); }
  pts.push(new THREE.Vector2(0, -len - 0.002));
  const g = new THREE.LatheGeometry(pts, 12);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * len * 2);
  const n = g.attributes.position.count; const c = new Float32Array(n * 3); const cc = new THREE.Color().copy(back).lerp(belly, 0.35);
  for (let i = 0; i < n; i++) { c[i * 3] = cc.r; c[i * 3 + 1] = cc.g; c[i * 3 + 2] = cc.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}

/* ===================================================================== wild herbivore AI & manager */
export interface WildDino {
  dino: Herbivore; home: THREE.Vector3; heading: number; state: 'graze' | 'wander' | 'alert' | 'calm' | 'flee';
  timer: number; target: THREE.Vector3; territorial: boolean; trust: number; id: string; wanderRadius: number; groundFn: (x: number, z: number) => number; fleeing?: boolean;
}

export class DinosaurSystem {
  readonly wild: WildDino[] = [];
  private mats: DinoMaterials;
  constructor(texSize: number) { this.mats = makeDinoMaterials(texSize, 36, 7); }
  spawn(kind: HerbKind, pos: THREE.Vector3, scene: THREE.Object3D, ground: (x: number, z: number) => number, opts: { scale?: number; territorial?: boolean; id?: string; wander?: number; heading?: number } = {}) {
    const d = new Herbivore(kind, this.mats, opts.scale ?? 1);
    d.root.position.set(pos.x, ground(pos.x, pos.z), pos.z); scene.add(d.root);
    const w: WildDino = { dino: d, home: pos.clone(), heading: opts.heading ?? Math.random() * TAU, state: 'graze', timer: 2 + Math.random() * 4, target: pos.clone(), territorial: !!opts.territorial, trust: 0, id: opts.id ?? kind + this.wild.length, wanderRadius: opts.wander ?? 8, groundFn: ground };
    d.root.rotation.y = w.heading; d.update(0.016, 0);
    this.wild.push(w); return w;
  }
  /** Update wild behaviour; `player` position and speed drive reactions. */
  update(dt: number, t: number, player: THREE.Vector3 | null, playerSpeed: number, onEvent?: (e: string, w: WildDino) => void) {
    for (const w of this.wild) {
      const d = w.dino; const p = d.root.position;
      const dx = player ? player.x - p.x : 1e9, dz = player ? player.z - p.z : 1e9; const dist = Math.hypot(dx, dz);
      w.timer -= dt;
      const threatR = d.radius * 3 + 4;
      if (w.territorial) {
        if (dist < threatR + 4 && w.state !== 'calm') {
          if (playerSpeed > 3.2 || dist < 3.2 && w.trust < 1) { if (w.state !== 'alert') { w.state = 'alert'; onEvent?.('warn', w); d.play('warn', 2.2); } w.trust = Math.max(0, w.trust - dt * 0.3); }
          else if (dist < threatR + 4) { w.trust += dt * (dist < 7 ? 0.28 : 0.1); if (w.state !== 'alert') w.state = 'wander'; }
          if (w.trust >= 1) { w.state = 'calm'; onEvent?.('calm', w); }
        } else if (dist > threatR + 8 && w.state === 'alert') { w.state = 'graze'; }
      } else if (dist < d.radius * 2 + 3 && playerSpeed > 4) { if (w.state !== 'flee') { w.state = 'flee'; w.timer = 3; w.target.set(p.x - dx * 4, 0, p.z - dz * 4); } }
      let speed = 0;
      if (w.state === 'alert') { w.heading = dampAngle(w.heading, Math.atan2(dx, dz), 3, dt); d.lookAt(player); if (!d.acting && Math.random() < dt * 0.4) d.play('warn', 2); }
      else if (w.state === 'calm') { d.lookAt(player); const target = Math.atan2(dx, dz); w.heading = dampAngle(w.heading, target, 2, dt); if (dist > 6) speed = d.kind === 'triceratops' ? 0.7 : 0.9; else if (dist < 3) speed = 0; else speed = 0; }
      else if (w.state === 'flee') { w.heading = dampAngle(w.heading, Math.atan2(w.target.x - p.x, w.target.z - p.z), 3, dt); speed = 2.8 * (this.spd(d)); if (w.timer < 0) w.state = 'graze'; d.lookAt(null); }
      else {
        d.lookAt(null);
        if (w.state === 'graze') { if (!d.acting && w.timer < 1.6 && w.timer > 0) d.play('graze', 3.5); if (w.timer < 0) { w.state = 'wander'; const a = Math.random() * TAU, r = Math.random() * w.wanderRadius; w.target.set(w.home.x + Math.cos(a) * r, 0, w.home.z + Math.sin(a) * r); w.timer = 8 + Math.random() * 6; } }
        else if (w.state === 'wander') {
          const tx = w.target.x - p.x, tz = w.target.z - p.z; const td = Math.hypot(tx, tz);
          w.heading = dampAngle(w.heading, Math.atan2(tx, tz), 1.6, dt); speed = 0.9 * this.spd(d);
          if (td < 1 || w.timer < 0) { w.state = 'graze'; w.timer = 4 + Math.random() * 6; }
        }
      }
      d.setMotion(speed);
      d.root.rotation.y = w.heading;
      const f = d.speed; p.x += Math.sin(w.heading) * f * dt; p.z += Math.cos(w.heading) * f * dt;
      p.y = damp(p.y, w.groundFn(p.x, p.z), 8, dt);
      d.update(dt, t);
    }
  }
  private spd(d: Herbivore) { return HERB[d.kind].speed; }
  find(id: string) { return this.wild.find((w) => w.id === id); }
  dispose() { this.wild.forEach((w) => { w.dino.root.removeFromParent(); w.dino.dispose(); }); this.wild.length = 0; this.mats.dispose(); }
}
