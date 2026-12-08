import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { canvasTexture, Tex } from './environmentBuilder';

export type HumanKind = 'hero' | 'stranger' | 'anchor' | 'scientist';

export const DIMS = { thigh: 0.44, shin: 0.44, upperArm: 0.29, foreArm: 0.26, hipY: 0.95, ankle: 0.08, hand: 0.09 };

export interface HandRig { wrist: THREE.Group; fingers: THREE.Group[][]; grip: THREE.Group; side: 1 | -1 }
export interface FaceRig {
  browL: THREE.Group; browR: THREE.Group;
  lidUpL: THREE.Group; lidUpR: THREE.Group; lidLoL: THREE.Group; lidLoR: THREE.Group;
  eyeL: THREE.Group; eyeR: THREE.Group;
  cornerL: THREE.Mesh; cornerR: THREE.Mesh; lipUp: THREE.Mesh; lipLow: THREE.Mesh; mouthInner: THREE.Mesh;
  cheekL: THREE.Mesh; cheekR: THREE.Mesh; jaw: THREE.Group; teeth: THREE.Mesh;
}
export interface HumanRig {
  kind: HumanKind;
  root: THREE.Group; hips: THREE.Group; spine: THREE.Group; chest: THREE.Group; neck: THREE.Group; head: THREE.Group;
  clav: [THREE.Group, THREE.Group]; // [L, R]
  upperArm: [THREE.Group, THREE.Group]; foreArm: [THREE.Group, THREE.Group]; hand: [HandRig, HandRig];
  thigh: [THREE.Group, THREE.Group]; shin: [THREE.Group, THREE.Group]; foot: [THREE.Group, THREE.Group];
  face: FaceRig; hairFringe: THREE.Group; hairBack: THREE.Group | null; shirtFlap: THREE.Group;
  scale: number;
}

interface Style {
  skin: number; hair: number; top: number; topAlt: number; pants: number; shoe: number; iris: number;
  sleeveUpper: number; sleeveFore: number; shoeH: number; long: boolean; broad: number; height: number; hood: boolean; boot: boolean; jacket: boolean;
}
const STYLES: Record<HumanKind, Style> = {
  hero: { skin: 0xe2ae8c, hair: 0x2a1c13, top: 0x6c7b88, topAlt: 0x6c7b88, pants: 0x2b3446, shoe: 0x4b4d52, iris: 0x4a3122, sleeveUpper: 0.17, sleeveFore: 0, shoeH: 0.05, long: false, broad: 1, height: 1, hood: false, boot: false, jacket: false },
  stranger: { skin: 0xc88f69, hair: 0x18181a, top: 0x4d3425, topAlt: 0xe8e5dc, pants: 0x1b1c21, shoe: 0x2a2018, iris: 0x2b2a22, sleeveUpper: 0.29, sleeveFore: 0.26, shoeH: 0.09, long: false, broad: 1.1, height: 1.04, hood: false, boot: true, jacket: true },
  anchor: { skin: 0xebbfa2, hair: 0x6a3a1c, top: 0x1b3a6b, topAlt: 0xf4f1ea, pants: 0x1b3a6b, shoe: 0x141414, iris: 0x3a5a7a, sleeveUpper: 0.29, sleeveFore: 0.26, shoeH: 0.06, long: true, broad: 0.88, height: 0.95, hood: false, boot: false, jacket: true },
  scientist: { skin: 0xd9a888, hair: 0xf0f0ee, top: 0xe9e9e3, topAlt: 0xe9e9e3, pants: 0xe9e9e3, shoe: 0x3b3b3b, iris: 0x3a2a1a, sleeveUpper: 0.29, sleeveFore: 0.26, shoeH: 0.08, long: false, broad: 1.12, height: 1, hood: true, boot: true, jacket: true },
};

const geoCache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry) { let g = geoCache.get(key); if (!g) { g = make(); geoCache.set(key, g); } return g; }

function lathe(profile: Array<[number, number]>, mat: THREE.Material, segs = 16, sx = 1, sz = 1) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segs);
  const m = new THREE.Mesh(g, mat); m.scale.set(sx, 1, sz); m.castShadow = true; m.receiveShadow = true; return m;
}
function limb(len: number, r0: number, r1: number, mat: THREE.Material, bulge = 0.12) {
  const pts: Array<[number, number]> = [[0, 0.004], [r0 * 0.7, 0.0]];
  for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([(r0 + (r1 - r0) * t) * (1 + bulge * Math.sin(Math.PI * Math.min(1, t * 1.15))), -len * (0.03 + 0.94 * t)]); }
  pts.push([r1 * 0.7, -len], [0, -len - 0.004]);
  return lathe(pts, mat, 14);
}
function sphere(r: number, mat: THREE.Material, sx = 1, sy = 1, sz = 1, ws = 14, hs = 10) {
  const m = new THREE.Mesh(cached(`s${ws}${hs}`, () => new THREE.SphereGeometry(1, ws, hs)), mat);
  m.scale.set(r * sx, r * sy, r * sz); m.castShadow = true; return m;
}
const grp = (name: string, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); return g; };

function hairTexture() {
  return canvasTexture(128, 128, (c, w, h) => {
    c.fillStyle = '#888'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) { const v = 70 + Math.random() * 130; c.strokeStyle = `rgb(${v},${v},${v})`; c.lineWidth = 0.6; c.beginPath(); const x = Math.random() * w; c.moveTo(x, 0); c.lineTo(x + (Math.random() - 0.5) * 6, h); c.stroke(); }
  });
}
function skinTexture() {
  return canvasTexture(128, 128, (c, w, h) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const v = 235 + Math.random() * 20; c.fillStyle = `rgb(${v},${v - 6},${v - 8})`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  });
}

export function buildHumanoid(kind: HumanKind): HumanRig {
  const S = STYLES[kind];
  const skinTex = skinTexture();
  const skin = new THREE.MeshStandardMaterial({ color: S.skin, roughness: 0.55, map: skinTex, emissive: 0x2a0e06, emissiveIntensity: 0.1 });
  const lipMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(S.skin).lerp(new THREE.Color(0x8a2e3a), 0.2), roughness: 0.45 });
  const hTex = hairTexture();
  const hairMat = new THREE.MeshStandardMaterial({ color: S.hair, roughness: kind === 'scientist' ? 0.7 : 0.55, map: hTex, bumpMap: hTex, bumpScale: 0.4 });
  const fab = Tex.fabric(128, [255, 255, 255], 36); fab.repeat.set(2, 2);
  const topMat = new THREE.MeshStandardMaterial({ color: S.top, roughness: 0.85, map: fab });
  const altMat = new THREE.MeshStandardMaterial({ color: S.topAlt, roughness: 0.85, map: fab });
  const pantsMat = new THREE.MeshStandardMaterial({ color: S.pants, roughness: 0.82, map: fab });
  const shoeMat = new THREE.MeshStandardMaterial({ color: S.shoe, roughness: kind === 'stranger' ? 0.45 : 0.8 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.9 });
  const sockMat = new THREE.MeshStandardMaterial({ color: 0xe9e9e9, roughness: 0.9 });
  const eyeWhite = new THREE.MeshStandardMaterial({ color: 0xf3f0ea, roughness: 0.2 });
  const irisMat = new THREE.MeshStandardMaterial({ color: S.iris, roughness: 0.25 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x050505 });
  const innerMat = new THREE.MeshBasicMaterial({ color: 0x1e0708 });
  const teethMat = new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.3 });

  const b = S.broad;
  const root = grp('humanRoot'); root.scale.setScalar(S.height);
  const hips = grp('hips', 0, DIMS.hipY, 0); root.add(hips);
  hips.add(sphere(0.115, pantsMat, 1.35 * b, 0.95, 0.95));
  const spine = grp('spine', 0, 0.07, 0); hips.add(spine);
  const bodyMat = S.jacket ? topMat : topMat;
  spine.add(lathe([[0.001, 0], [0.145, 0.0], [0.152, 0.07], [0.146, 0.14], [0.158, 0.21]], bodyMat, 18, 1.12 * b, 0.78));
  const chest = grp('chest', 0, 0.2, 0); spine.add(chest);
  chest.add(lathe([[0.001, -0.005], [0.158, 0], [0.178, 0.07], [0.195, 0.16], [0.2, 0.235], [0.16, 0.285], [0.07, 0.315], [0.001, 0.32]], bodyMat, 20, 1.14 * b, 0.76));
  // shirt hem flap (secondary motion)
  const shirtFlap = grp('shirtFlap', 0, 0.02, 0); spine.add(shirtFlap);
  shirtFlap.add(lathe([[0.15, 0], [0.165, -0.1], [0.16, -0.16]], kind === 'anchor' ? pantsMat : bodyMat, 18, 1.18 * b, 0.82));
  if (S.jacket && kind !== 'scientist') { const tee = sphere(0.05, altMat, 1.4, 1.1, 0.8); tee.position.set(0, 0.255, 0.085); chest.add(tee); }
  const neck = grp('neck', 0, 0.31, 0); chest.add(neck);
  const neckMesh = limb(0.095, 0.047, 0.043, skin, 0.02); neckMesh.scale.y = -1; neckMesh.position.y = -0.01; neck.add(neckMesh);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.014, 8, 20), kind === 'hero' ? topMat : altMat); collar.rotation.x = Math.PI / 2; collar.position.y = 0.005; collar.scale.set(1.1, 1, 0.9); neck.add(collar);
  const head = grp('head', 0, 0.085, 0); head.scale.setScalar(1.1); neck.add(head);

  // ---- head ----
  const skullGeo = cached('skull', () => {
    const g = new THREE.SphereGeometry(1, 28, 20); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < 0) { const k = 1 + y * 0.18; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * (1 + y * 0.05)); } }
    g.computeVertexNormals(); return g;
  });
  const skull = new THREE.Mesh(skullGeo, skin); skull.scale.set(0.082, 0.104, 0.097); skull.position.set(0, 0.1, -0.004); skull.castShadow = true; head.add(skull);
  const muzzle = sphere(1, skin, 0.044, 0.041, 0.036); muzzle.position.set(0, 0.033, 0.038); head.add(muzzle);
  for (const s of [1, -1]) { const ear = sphere(0.019, skin, 0.5, 1.1, 0.8); ear.position.set(s * 0.081, 0.09, -0.005); head.add(ear); }
  const noseG = grp('nose', 0, 0, 0); head.add(noseG);
  const bridge = new THREE.Mesh(cached('nb', () => new RoundedBoxGeometry(0.011, 0.03, 0.013, 2, 0.005)), skin); bridge.position.set(0, 0.086, 0.086); bridge.rotation.x = 0.3; noseG.add(bridge);
  const tip = sphere(0.0085, skin, 1, 0.9, 1); tip.position.set(0, 0.0675, 0.094); noseG.add(tip);
  for (const s of [1, -1]) { const w = sphere(0.005, skin, 1, 0.9, 1); w.position.set(s * 0.0082, 0.0655, 0.0885); noseG.add(w); }
  const cheekL = sphere(0.015, skin, 1, 0.8, 0.32); cheekL.position.set(0.0335, 0.053, 0.0635); head.add(cheekL);
  const cheekR = sphere(0.015, skin, 1, 0.8, 0.32); cheekR.position.set(-0.0335, 0.053, 0.0635); head.add(cheekR);

  // eyes + lids + brows
  const mkEye = (s: 1 | -1) => {
    const eye = grp('eye', s * 0.034, 0.105, 0.078); head.add(eye);
    const ball = sphere(0.0125, eyeWhite, 1, 1, 1, 14, 10); eye.add(ball);
    const pivot = grp('eyePivot'); eye.add(pivot);
    const iris = new THREE.Mesh(cached('iris', () => new THREE.CircleGeometry(0.0067, 16)), irisMat); iris.position.z = 0.0119; pivot.add(iris);
    const pupil = new THREE.Mesh(cached('pupil', () => new THREE.CircleGeometry(0.0032, 12)), pupilMat); pupil.position.z = 0.0122; pivot.add(pupil);
    const lidGeo = cached('lid', () => new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2));
    const up = grp('lidUp', s * 0.034, 0.105, 0.078); const um = new THREE.Mesh(lidGeo, skin); um.scale.setScalar(0.0138); up.add(um); head.add(up);
    const lo = grp('lidLo', s * 0.034, 0.105, 0.078); const lm = new THREE.Mesh(lidGeo, skin); lm.scale.setScalar(0.0136); lm.rotation.x = Math.PI; lo.add(lm); head.add(lo);
    const brow = grp('brow', s * 0.034, 0.131, 0.086); const bm = new THREE.Mesh(cached('brow', () => { const g = new THREE.CapsuleGeometry(0.0027, 0.026, 3, 6); g.rotateZ(Math.PI / 2); return g; }), hairMat); bm.scale.set(1, 1, 1.15); brow.add(bm); head.add(brow);
    return { eye: pivot, up, lo, brow };
  };
  const eL = mkEye(1), eR = mkEye(-1);
  // mouth
  const jaw = grp('jaw', 0, 0.052, 0); head.add(jaw);
  const jawMesh = sphere(1, skin, 0.0465, 0.032, 0.0465); jawMesh.position.set(0, -0.032, 0.038); jaw.add(jawMesh);
  const chin = sphere(0.011, skin, 1.15, 0.85, 0.6); chin.position.set(0, -0.0455, 0.0725); jaw.add(chin);
  const lipGeo = cached('lip', () => { const g = new THREE.CapsuleGeometry(0.0024, 0.016, 3, 8); g.rotateZ(Math.PI / 2); return g; });
  const lipUp = new THREE.Mesh(lipGeo, lipMat); lipUp.position.set(0, 0.0365, 0.0735); head.add(lipUp);
  const lipLow = new THREE.Mesh(lipGeo, lipMat); lipLow.position.set(0, -0.0115, 0.0745); lipLow.scale.set(0.95, 1.1, 1); jaw.add(lipLow);
  const mouthInner = new THREE.Mesh(cached('mi', () => new THREE.SphereGeometry(1, 10, 8)), innerMat); mouthInner.scale.set(0.013, 0.0025, 0.005); mouthInner.position.set(0, 0.027, 0.0715); head.add(mouthInner);
  const teeth = new THREE.Mesh(cached('teeth', () => new RoundedBoxGeometry(0.022, 0.005, 0.005, 1, 0.002)), teethMat); teeth.position.set(0, 0.0335, 0.0715); head.add(teeth);
  const cornerGeo = cached('corner', () => new THREE.SphereGeometry(1, 8, 6));
  const cornerL = new THREE.Mesh(cornerGeo, lipMat); cornerL.scale.setScalar(0.0022); cornerL.position.set(0.0185, 0.0305, 0.0685); head.add(cornerL);
  const cornerR = new THREE.Mesh(cornerGeo, lipMat); cornerR.scale.setScalar(0.0022); cornerR.position.set(-0.0185, 0.0305, 0.0685); head.add(cornerR);

  // hair
  const hairFringe = grp('hairFringe', 0, 0.1, 0); head.add(hairFringe);
  let hairBack: THREE.Group | null = null;
    const capGeo = cached(`cap${S.hood}`, () => {
    const g = new THREE.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, S.hood ? Math.PI * 0.7 : Math.PI * 0.62); const p = g.attributes.position;
    const hl = S.hood ? 0.2 : 0.5;
    for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (z > 0.3 && y < hl) { y = hl; const k = Math.sqrt(Math.max(0.0001, 1 - y * y) / Math.max(0.0001, x * x + z * z)); x *= k; z *= k; p.setXYZ(i, x, y, z); } }
    g.computeVertexNormals(); return g;
  });
  const cap = new THREE.Mesh(capGeo, hairMat); cap.scale.set(0.088, 0.108, 0.1); cap.position.set(0, 0.1, -0.006); cap.rotation.x = -0.1; cap.castShadow = true; head.add(cap);
  if (kind === 'hero') {
    for (let i = 0; i < 9; i++) {
      const t = i / 8 - 0.5; const tuft = sphere(0.02, hairMat, 1.0, 0.7, 2.2);
      tuft.position.set(t * 0.1, 0.072 + Math.cos(t * 3) * 0.006, 0.058 - Math.abs(t) * 0.05); tuft.rotation.set(0.6 + Math.abs(t) * 0.4, t * -0.6, t * 0.5 + (i % 2 ? 0.2 : -0.1)); hairFringe.add(tuft);
    }
    for (const s of [1, -1]) { const side = sphere(0.02, hairMat, 0.6, 1.4, 1.6); side.position.set(s * 0.074, 0.115, -0.025); head.add(side); }
    const topTuft = sphere(0.04, hairMat, 1.1, 0.5, 1.4); topTuft.position.set(0.01, 0.2, 0.0); topTuft.rotation.z = 0.2; head.add(topTuft);
  } else if (kind === 'stranger') {
    const quiff = sphere(0.04, hairMat, 1.4, 0.6, 1.5); quiff.position.set(0.005, 0.2, 0.035); quiff.rotation.x = 0.3; head.add(quiff);
    for (const s of [1, -1]) { const side = sphere(0.02, hairMat, 0.5, 1.4, 1.4); side.position.set(s * 0.075, 0.115, -0.02); head.add(side); }
    const stubble = sphere(1, new THREE.MeshStandardMaterial({ color: 0x20170f, roughness: 1, transparent: true, opacity: 0.35 }), 0.047, 0.0325, 0.042); stubble.position.set(0, -0.033, 0.034); jaw.add(stubble);
  } else if (kind === 'anchor') {
    hairBack = grp('hairBack', 0, 0.12, -0.03); head.add(hairBack);
    const back = sphere(0.1, hairMat, 0.95, 1.9, 0.7); back.position.set(0, -0.1, -0.04); hairBack.add(back);
    for (const s of [1, -1]) { const side = sphere(0.03, hairMat, 0.6, 2.2, 1.4); side.position.set(s * 0.078, 0.06, -0.01); head.add(side); }
    for (let i = 0; i < 5; i++) { const t = i / 4 - 0.5; const f = sphere(0.022, hairMat, 1, 0.6, 2); f.position.set(t * 0.1 + 0.015, 0.072, 0.058); f.rotation.set(0.7, 0, -t * 0.8); hairFringe.add(f); }
  } else {
    const goggle = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 6, 16), new THREE.MeshStandardMaterial({ color: 0x333a40 })); goggle.position.set(0, 0.105, 0.09); goggle.scale.set(2.2, 0.9, 1); head.add(goggle);
  }

  // ---- arms ----
  const sleeveFor = (len: number, mat: THREE.Material, r0: number, r1: number) => { const m = limb(len, r0, r1, mat, 0.08); return m; };
  const clav: THREE.Group[] = [], upperArm: THREE.Group[] = [], foreArm: THREE.Group[] = [], hands: HandRig[] = [];
  for (const s of [1, -1] as const) {
    const cl = grp('clav', s * 0.105 * b, 0.268, 0); chest.add(cl); clav.push(cl);
    const ua = grp('upperArm', s * 0.1 * b, 0, 0); cl.add(ua); upperArm.push(ua);
    ua.add(sphere(0.05, S.sleeveUpper > 0 ? topMat : skin, 1, 1, 1));
    ua.add(limb(DIMS.upperArm, 0.05, 0.042, skin, 0.1));
    if (S.sleeveUpper > 0) ua.add(sleeveFor(S.sleeveUpper, topMat, 0.06, 0.057));
    const fa = grp('foreArm', 0, -DIMS.upperArm, 0); ua.add(fa); foreArm.push(fa);
    fa.add(sphere(0.037, S.sleeveFore > 0 ? topMat : skin));
    fa.add(limb(DIMS.foreArm, 0.041, 0.03, skin, 0.1));
    if (S.sleeveFore > 0) { fa.add(sleeveFor(S.sleeveFore, topMat, 0.048, 0.045)); }
    const wrist = grp('hand', 0, -DIMS.foreArm, 0); fa.add(wrist);
    wrist.add(sphere(0.026, skin));
    const palm = sphere(1, skin, 0.034, 0.047, 0.016); palm.position.set(0, -0.045, 0); wrist.add(palm);
    const fingers: THREE.Group[][] = [];
    const defs: Array<{ z: number; x: number; len: number }> = [
      { z: 0.026, x: 0, len: 1 }, { z: 0.009, x: 0, len: 1.08 }, { z: -0.009, x: 0, len: 1.0 }, { z: -0.026, x: 0, len: 0.8 },
    ];
    for (const d of defs) {
      const chain: THREE.Group[] = []; let parent: THREE.Object3D = wrist; let first = true;
      for (const [seg, rad] of [[0.036, 0.0078], [0.024, 0.0072], [0.02, 0.0066]]) {
        const L = seg * d.len; const j = grp('finger', first ? d.x : 0, first ? -0.086 : -(chain.length === 1 ? 0.036 * d.len : 0.024 * d.len), first ? d.z : 0);
        const m = new THREE.Mesh(cached(`fing${L.toFixed(3)}${rad}`, () => { const g = new THREE.CapsuleGeometry(rad, L - rad * 2, 2, 6); g.translate(0, -L / 2, 0); return g; }), skin);
        m.castShadow = false; j.add(m); parent.add(j); parent = j; chain.push(j); first = false;
      }
      fingers.push(chain);
    }
    // thumb
    const thumb: THREE.Group[] = []; let tp: THREE.Object3D = wrist;
    [[0.032, 0.0092], [0.026, 0.0082]].forEach(([L, rad], i) => {
      const j = grp('thumb', i === 0 ? -s * 0.03 : 0, i === 0 ? -0.03 : -0.032, i === 0 ? 0.012 : 0);
      const m = new THREE.Mesh(cached(`thumb${L}${rad}`, () => { const g = new THREE.CapsuleGeometry(rad, L - rad * 2, 2, 6); g.translate(0, -L / 2, 0); return g; }), skin);
      j.add(m); tp.add(j); tp = j; thumb.push(j);
    });
    fingers.unshift(thumb);
    const grip = grp('grip', -s * 0.012, -0.065, 0.012); wrist.add(grip);
    hands.push({ wrist, fingers, grip, side: s });
  }

  // ---- legs ----
  const thigh: THREE.Group[] = [], shin: THREE.Group[] = [], foot: THREE.Group[] = [];
  for (const s of [1, -1] as const) {
    const th = grp('thigh', s * 0.09 * b, -0.01, 0); hips.add(th); thigh.push(th);
    th.add(limb(DIMS.thigh, 0.082, 0.056, pantsMat, 0.1));
    const sh = grp('shin', 0, -DIMS.thigh, 0); th.add(sh); shin.push(sh);
    sh.add(sphere(0.054, pantsMat));
    sh.add(limb(DIMS.shin, 0.055, 0.04, pantsMat, 0.08));
    if (S.boot) { const bt = limb(0.13, 0.05, 0.05, shoeMat, 0); bt.position.y = -DIMS.shin + 0.1; sh.add(bt); }
    const ft = grp('foot', 0, -DIMS.shin, 0); sh.add(ft); foot.push(ft);
    ft.add(sphere(0.04, kind === 'hero' ? sockMat : shoeMat));
    const shoe = new THREE.Mesh(cached(`shoe${S.shoeH}`, () => new RoundedBoxGeometry(0.098, 0.038 + S.shoeH * 0.6, 0.275, 3, 0.02)), shoeMat);
    shoe.position.set(0, -0.058 + (S.shoeH * 0.6 - 0.02) * 0.2, 0.06); shoe.castShadow = true; ft.add(shoe);
    const sole = new THREE.Mesh(cached('sole', () => new RoundedBoxGeometry(0.1, 0.014, 0.28, 2, 0.006)), soleMat); sole.position.set(0, -0.072, 0.06); ft.add(sole);
    if (kind === 'hero') { const sock = limb(0.06, 0.041, 0.041, sockMat, 0); sock.position.y = 0.0; ft.add(sock); }
  }

  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return {
    kind, root, hips, spine, chest, neck, head, shirtFlap, hairFringe, hairBack, scale: S.height,
    clav: [clav[0], clav[1]], upperArm: [upperArm[0], upperArm[1]], foreArm: [foreArm[0], foreArm[1]], hand: [hands[0], hands[1]],
    thigh: [thigh[0], thigh[1]], shin: [shin[0], shin[1]], foot: [foot[0], foot[1]],
    face: {
      browL: eL.brow, browR: eR.brow, lidUpL: eL.up, lidUpR: eR.up, lidLoL: eL.lo, lidLoR: eR.lo, eyeL: eL.eye, eyeR: eR.eye,
      cornerL, cornerR, lipUp, lipLow, mouthInner, cheekL, cheekR, jaw, teeth,
    },
  };
}
