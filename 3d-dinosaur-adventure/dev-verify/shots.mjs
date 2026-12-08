/* Headless verification: renders + numeric anatomy assertions for the fix list.
   Run: node dev-verify/shots.mjs   (writes dev-verify/out/*.png, prints PASS/FAIL) */
import './stub.mjs';
import * as THREE from 'three';
import { saveRender } from './render.mjs';
import { buildHumanoid } from '../src/humanoidBuilder.ts';
import { Herbivore, makeDinoMaterials } from '../src/dinosaurSystem.ts';
import { Card3D } from '../src/activatorSystem.ts';
import { CARDS } from '../src/cardSystem.ts';
import { fbm } from '../src/environmentBuilder.ts';
import { dampAngle, angleDiff, smoothstep } from '../src/config.ts';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, 'out');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const V = (x, y, z) => new THREE.Vector3(x, y, z);
let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!ok) failures++;
};
function cam(pos, look, fov = 40) {
  const c = new THREE.PerspectiveCamera(fov, 16 / 9, 0.05, 200);
  c.position.copy(pos); c.lookAt(look); return c;
}
/* same helper the game uses for held-prop orientation (duplicated for the test) */
function faceEuler(dir, up = V(0, 1, 0)) {
  const z = dir.clone().normalize();
  const x = new THREE.Vector3().crossVectors(up, z).normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  return new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z), 'XYZ');
}
async function settle(human, n = 40) {
  let t = 0;
  for (let i = 0; i < n; i++) { human.update(0.033, t); t += 0.033; await sleep(2); }
}
function bboxOf(obj, own = false) {
  const box = new THREE.Box3();
  obj.updateMatrixWorld(true);
  const visit = (o) => {
    if (o.isMesh && o.geometry) {
      const g = o.geometry; g.computeBoundingBox();
      const bb = g.boundingBox.clone();
      // skinned meshes deform; use bind pose bbox scaled — fine for relative anatomy checks
      bb.applyMatrix4(o.matrixWorld);
      box.union(bb);
    }
    if (!own) o.children.forEach(visit);
  };
  visit(obj);
  return box;
}

/* ============================ HUMAN FACES ============================ */
async function humanShots(tag) {
  for (const kind of ['hero', 'stranger']) {
    const scene = new THREE.Scene();
    const h = new (await import('../src/characterAnimator.ts')).Human(kind);
    scene.add(h.root);
    await settle(h);
    const hp = h.rig.head.getWorldPosition(new THREE.Vector3());
    const fc = cam(V(0, hp.y + 0.06, 0.85), V(0, hp.y - 0.02, 0.03), 32);
    await saveRender(path.join(OUT, `${tag}-face-${kind}.png`), scene, fc,
      { width: 960, height: 540 });
    // talking + happy expression regression
    h.express('happy'); h.face.startSpeech('Hello there friend', 3);
    await settle(h, 25);
    await saveRender(path.join(OUT, `${tag}-face-${kind}-talk.png`), scene, fc,
      { width: 960, height: 540 });
    // rig integrity: every FaceRig member still exists
    const f = h.rig.face;
    const all = ['browL', 'browR', 'lidUpL', 'lidUpR', 'lidLoL', 'lidLoR', 'eyeL', 'eyeR', 'cornerL', 'cornerR', 'lipUp', 'lipLow', 'mouthInner', 'cheekL', 'cheekR', 'jaw', 'teeth'];
    check(`face rig intact (${kind})`, all.every((k) => f[k] != null), all.filter((k) => f[k] == null).join(','));
    h.dispose();
  }
}

/* ============================ CARD FRAMING ============================ */
async function cardShots(tag) {
  const mk = async (cardEuler, camPos, camLook, file) => {
    const scene = new THREE.Scene();
    const h = new (await import('../src/characterAnimator.ts')).Human('hero');
    scene.add(h.root);
    h.body.snapTo('standExamine'); h.body.setHandMode(1, 'pinch');
    const card = new Card3D(CARDS.velociraptor); scene.add(card.group);
    h.body.reach(1, V(-0.12, 1.0, 0.32), 1, 0.01);
    await settle(h, 10);
    const g = h.body.worldHand(1, new THREE.Vector3());
    card.group.position.copy(g); card.group.quaternion.copy(h.root.quaternion).multiply(new THREE.Quaternion().setFromEuler(cardEuler));
    await settle(h, 25);
    g.copy(h.body.worldHand(1, new THREE.Vector3()));
    card.group.position.copy(g); card.group.quaternion.copy(h.root.quaternion).multiply(new THREE.Quaternion().setFromEuler(cardEuler));
    await saveRender(path.join(OUT, file), scene, cam(camPos, camLook, 38), { width: 960, height: 540 });
    h.dispose();
    return card;
  };
  await mk(new THREE.Euler(0.1, Math.PI, 0), V(0.28, 1.6, -0.55), V(-0.1, 1.28, 0.34), `${tag}-card-over-shoulder.png`);
  await mk(faceEuler(V(-0.93, 0.66, 1.13)), V(-1.05, 1.66, 1.45), V(-0.04, 1.3, 0.32), `${tag}-card-front-quarter.png`);
}

/* ============================ DINOSAURS ============================ */
function dinoScene(kind, scale = 1) {
  const scene = new THREE.Scene();
  const mats = makeDinoMaterials(64, 8, 1);
  const d = new Herbivore(kind, mats, scale);
  scene.add(d.root);
  return { scene, d };
}
async function dinoShots(tag) {
  // --- triceratops
  {
    const { scene, d } = dinoScene('triceratops');
    d.update(0.016, 0);
    await saveRender(path.join(OUT, `${tag}-trike-side.png`), scene,
      cam(V(4.4, 2.1, 1.4), V(0, 1.55, 0.5), 38), { width: 960, height: 540 });
    await saveRender(path.join(OUT, `${tag}-trike-front34.png`), scene,
      cam(V(2.4, 2.2, 4.8), V(0, 1.6, 1.1), 38), { width: 960, height: 540 });
    await saveRender(path.join(OUT, `${tag}-trike-head-close.png`), scene,
      cam(V(1.6, 2.1, 3.8), V(0, 1.8, 1.9), 32), { width: 960, height: 540 });
    // graze animation — head must stay out of the torso
    d.play('graze', 2.5);
    for (let i = 0; i < 45; i++) { d.update(0.033, i * 0.033); await sleep(1); }
    await saveRender(path.join(OUT, `${tag}-trike-graze.png`), scene,
      cam(V(3.4, 1.6, 4.2), V(0, 1.3, 1.2), 38), { width: 960, height: 540 });

    // numeric anatomy assertions (skull = first child of the head group)
    const head = findHead(d), skull = head.children[0];
    const torso = findTorso(d);
    const hb = bboxOf(head), sb = bboxOf(skull), tb = bboxOf(torso, true);
    check('trike whole head clears torso front', hb.min.z >= tb.max.z - 0.06,
      `head z0=${hb.min.z.toFixed(2)} vs torso z1=${tb.max.z.toFixed(2)}`);
    check('trike skull clears torso front', sb.min.z >= tb.max.z - 0.02,
      `skull z0=${sb.min.z.toFixed(2)} vs torso z1=${tb.max.z.toFixed(2)}`);
    check('trike head is substantial', (hb.max.z - hb.min.z) > 0.55 && (hb.max.y - hb.min.y) > 0.45,
      `head size ${(hb.max.z - hb.min.z).toFixed(2)}x${(hb.max.y - hb.min.y).toFixed(2)}`);
  }
  // --- parasaur
  {
    const { scene, d } = dinoScene('parasaur');
    d.update(0.016, 0);
    await saveRender(path.join(OUT, `${tag}-parasaur-34.png`), scene,
      cam(V(2.8, 3.2, 4.6), V(0, 2.1, 1.0), 36), { width: 960, height: 540 });
    await saveRender(path.join(OUT, `${tag}-parasaur-head.png`), scene,
      cam(V(1.5, 3.0, 3.4), V(0, 2.45, 1.55), 30), { width: 960, height: 540 });
    const head = findHead(d), skull = head.children[0], sb = bboxOf(skull);
    const w = sb.max.x - sb.min.x, ht = sb.max.y - sb.min.y;
    check('parasaur head clearly visible (not squeezed)', w > 0.24 && ht > 0.2, `skull ${w.toFixed(2)}x${ht.toFixed(2)}`);
  }
}
function findHead(d) {
  // Herbivore keeps its head group as the child of the last neck bone (private field, runtime-visible)
  return d.head;
}
function findTorso(d) {
  let found = null;
  d.root.traverse((o) => { if (o.isSkinnedMesh && !found) found = o; }); // first chain = torso
  return found;
}

/* ============================ CARD PLACEMENT ============================ */
const riverZ = (x) => -14 + Math.sin(x * 0.045) * 9 + x * 0.05;
const cx = (z) => Math.sin(z * 0.025) * 14;
const hf = (x, z) => {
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
const FORMATION = [[40, -66, 5.5], [46, -63, 4.2], [37, -71, 4.8], [48, -70, 6.2], [43, -58, 3.2], [33, -63, 3.0], [50, -57, 3.5]];

async function placementShot(tag, cardPos) {
  const scene = new THREE.Scene();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120, 60, 60), new THREE.MeshStandardMaterial({ color: 0x4a7a38, vertexColors: false }));
  ground.rotation.x = -Math.PI / 2;
  const p = ground.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = -p.getY(i); // plane local y → world -z after rotation
    p.setZ(i, hf(x, z) + 0.01);
  }
  ground.geometry.computeVertexNormals();
  scene.add(ground);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x7a7266 });
  for (const [x, z, s] of FORMATION) {
    const r = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), rockMat);
    r.scale.set(s * 0.85, s * 0.55, s * 0.85); r.position.set(x, hf(x, z) + s * 0.25, z);
    scene.add(r);
  }
  const card = new Card3D(CARDS.triceratops);
  card.group.scale.setScalar(4.5);
  card.group.position.copy(cardPos);
  card.group.rotation.y = 0.6;
  scene.add(card.group);
  await saveRender(path.join(OUT, `${tag}-card-area.png`), scene,
    cam(V(cardPos.x - 6, cardPos.y + 7, cardPos.z + 12), V(cardPos.x, cardPos.y, cardPos.z), 42), { width: 960, height: 540 });
  // clearance assertions vs the rock formation colliders (r = s*0.8)
  let minClear = Infinity, worst = '';
  for (const [x, z, s] of FORMATION) {
    const clear = Math.hypot(cardPos.x - x, cardPos.z - z) - s * 0.8 - 0.4;
    if (clear < minClear) { minClear = clear; worst = `rock(${x},${z})`; }
  }
  check('card clear of rock colliders', minClear > 0.5, `min clearance ${minClear.toFixed(2)}m ${worst}`);
  const slope = Math.hypot(hf(cardPos.x + 1.5, cardPos.z) - hf(cardPos.x - 1.5, cardPos.z), hf(cardPos.x, cardPos.z + 1.5) - hf(cardPos.x, cardPos.z - 1.5)) / 3;
  check('card on walkable ground', slope < 0.55, `slope ${slope.toFixed(2)}`);
}

/* ============================ main ============================ */
const tag = process.argv[2] ?? 'shot';
const oldCard = V(41.5, hf(41.5, -62) + 1.0, -61.5);
const newCard = (globalThis.__NEW_CARD_POS__ ?? V(37.2, hf(37.2, -55.8) + 0.62, -55.8));

await humanShots(tag);
await cardShots(tag);
await dinoShots(tag);
await placementShot(tag, tag === 'before' ? oldCard : newCard);
console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
